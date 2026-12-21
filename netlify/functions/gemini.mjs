import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import {
  MAX_REQUEST_BYTES,
  createRateLimiter,
  isRagNotConfigured,
  validateContents,
  validateRagRequest,
} from './_lib/validation.mjs';
import { embedQuery, embedTexts } from './_lib/embeddings.mjs';
import { MAX_RETRIEVED_CHUNKS, chunkText } from '../../shared/rag.mjs';

// Best-effort burst protection for the free Gemini quota (see validation.mjs).
const rateLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });

function jsonError(message, status, headers) {
  return Response.json({ error: message }, { status, headers });
}

/**
 * Index one document for semantic search: chunk its extracted text,
 * embed the chunks with Gemini, and store them in pgvector.
 * Re-indexing replaces the previous chunks, so it is idempotent.
 * Row Level Security (the client carries the user's token) ensures a
 * user can only index and read their own documents.
 */
async function indexDocument({ supabase, ai, user, documentId }) {
  const { data: document, error: documentError } = await supabase
    .from('file_uploads')
    .select('id, file_name, extracted_info')
    .eq('id', documentId)
    .eq('user_id', user.id)
    .single();

  if (documentError || !document) {
    return jsonError('Document not found', 404);
  }

  const chunks = chunkText(document.extracted_info);
  if (chunks.length === 0) {
    return Response.json({ indexed: false, reason: 'no_text', chunks: 0 });
  }

  let embeddings;
  try {
    embeddings = await embedTexts(
      ai,
      chunks.map((chunk) => chunk.content),
      { taskType: 'RETRIEVAL_DOCUMENT' }
    );
  } catch {
    // Embedding quota or service issue: the app falls back to local
    // lexical retrieval, so this is not fatal for the upload.
    return Response.json({
      indexed: false,
      reason: 'embedding_unavailable',
      chunks: 0,
    });
  }

  const { error: deleteError } = await supabase
    .from('document_chunks')
    .delete()
    .eq('document_id', documentId)
    .eq('user_id', user.id);

  if (deleteError) {
    if (isRagNotConfigured(deleteError)) {
      return Response.json({
        indexed: false,
        reason: 'rag_not_configured',
        chunks: 0,
      });
    }
    return jsonError('Unable to index document', 500);
  }

  const rows = chunks.map((chunk, i) => ({
    user_id: user.id,
    document_id: documentId,
    chunk_index: chunk.index,
    content: chunk.content,
    embedding: embeddings[i],
  }));

  const { error: insertError } = await supabase
    .from('document_chunks')
    .insert(rows);

  if (insertError) {
    if (isRagNotConfigured(insertError)) {
      return Response.json({
        indexed: false,
        reason: 'rag_not_configured',
        chunks: 0,
      });
    }
    return jsonError('Unable to index document', 500);
  }

  return Response.json({ indexed: true, chunks: rows.length });
}

/**
 * Retrieve the most relevant chunks for a question from the selected
 * documents. Any failure (migration not run yet, embedding quota)
 * returns fallback:true so the client can use local lexical retrieval
 * instead of failing the chat.
 */
async function retrieveChunks({ supabase, ai, query, documentIds, limit }) {
  let queryEmbedding;
  try {
    queryEmbedding = await embedQuery(ai, query);
  } catch {
    return Response.json({
      chunks: [],
      fallback: true,
      reason: 'embedding_unavailable',
    });
  }

  const { data, error } = await supabase.rpc('match_document_chunks', {
    query_embedding: queryEmbedding,
    match_count: limit || MAX_RETRIEVED_CHUNKS,
    filter_document_ids: documentIds,
  });

  if (error) {
    return Response.json({
      chunks: [],
      fallback: true,
      reason: isRagNotConfigured(error)
        ? 'rag_not_configured'
        : 'retrieval_failed',
    });
  }

  return Response.json({
    chunks: (data || []).map((row) => ({
      documentId: row.document_id,
      fileName: row.file_name,
      chunkIndex: row.chunk_index,
      content: row.content,
      similarity: row.similarity,
    })),
    fallback: false,
  });
}

export default async function handler(request) {
  if (request.method !== 'POST') {
    return jsonError('Method not allowed', 405);
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const supabaseKey = process.env.VITE_SUPABASE_KEY;

    if (!apiKey || !supabaseUrl || !supabaseKey) {
      return jsonError('Server configuration error', 500);
    }

    // Verify Supabase authentication
    const authHeader = request.headers.get('authorization');

    if (!authHeader?.startsWith('Bearer ')) {
      return jsonError('Unauthorized', 401);
    }

    const token = authHeader.substring(7);

    // The user's token is forwarded so Postgres Row Level Security
    // applies to every query this function makes on their behalf.
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        headers: { Authorization: `Bearer ${token}` },
      },
    });

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(token);

    if (error || !user || !user.email_confirmed_at) {
      return jsonError('Unauthorized or unverified user', 401);
    }

    const rate = rateLimiter.check(user.id);
    if (!rate.allowed) {
      return jsonError(
        'Too many AI requests. Please wait a moment and try again.',
        429,
        { 'Retry-After': String(rate.retryAfterSeconds) }
      );
    }

    const contentLength = Number(request.headers.get('content-length'));
    if (contentLength > MAX_REQUEST_BYTES) {
      return jsonError('Request is too large', 413);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonError('Invalid JSON body', 400);
    }

    // Secure server-side Gemini client
    const ai = new GoogleGenAI({ apiKey });

    // Retrieval actions (semantic search). Generation requests keep the
    // original { contents } shape for backward compatibility.
    if (body?.action) {
      const ragError = validateRagRequest(body);
      if (ragError) return jsonError(ragError, 400);

      if (body.action === 'index-document') {
        return indexDocument({
          supabase,
          ai,
          user,
          documentId: body.documentId,
        });
      }
      return retrieveChunks({
        supabase,
        ai,
        query: body.query.trim(),
        documentIds: body.documentIds,
        limit: body.limit,
      });
    }

    // Validate request shape, sizes and inline file types server-side.
    const validationError = validateContents(body?.contents);
    if (validationError) {
      return jsonError(validationError, 400);
    }

    const response = await ai.models.generateContentStream({
      model: 'gemini-3.5-flash-lite',
      contents: body.contents,
      config: {
        maxOutputTokens: 8192,
      },
    });

    // Stream AI responses to frontend
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of response) {
            if (chunk.text) {
              controller.enqueue(encoder.encode(chunk.text));
            }
          }
          controller.close();
        } catch (streamError) {
          console.error('Gemini streaming failed');
          controller.error(streamError);
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    console.error('Gemini request failed');
    return jsonError('Unable to generate AI response', 500);
  }
}
