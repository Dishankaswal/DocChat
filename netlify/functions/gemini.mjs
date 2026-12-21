import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import {
  MAX_REQUEST_BYTES,
  createRateLimiter,
  validateContents,
} from './_lib/validation.mjs';

// Best-effort burst protection for the free Gemini quota (see validation.mjs).
const rateLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });

export default async function handler(request) {
  if (request.method !== 'POST') {
    return Response.json(
      { error: 'Method not allowed' },
      { status: 405 }
    );
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const supabaseKey = process.env.VITE_SUPABASE_KEY;

    if (!apiKey || !supabaseUrl || !supabaseKey) {
      return Response.json(
        { error: 'Server configuration error' },
        { status: 500 }
      );
    }

    // Verify Supabase authentication
    const authHeader = request.headers.get('authorization');

    if (!authHeader?.startsWith('Bearer ')) {
      return Response.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const token = authHeader.substring(7);

    const supabase = createClient(
      supabaseUrl,
      supabaseKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      }
    );

    const {
      data: { user },
      error
    } = await supabase.auth.getUser(token);

    if (error || !user || !user.email_confirmed_at) {
      return Response.json(
        { error: 'Unauthorized or unverified user' },
        { status: 401 }
      );
    }

    const rate = rateLimiter.check(user.id);
    if (!rate.allowed) {
      return Response.json(
        { error: 'Too many AI requests. Please wait a moment and try again.' },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        }
      );
    }

    const contentLength = Number(request.headers.get('content-length'));
    if (contentLength > MAX_REQUEST_BYTES) {
      return Response.json(
        { error: 'Request is too large' },
        { status: 413 }
      );
    }

    // Validate request shape, sizes and inline file types server-side.
    let contents;
    try {
      ({ contents } = await request.json());
    } catch {
      return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const validationError = validateContents(contents);
    if (validationError) {
      return Response.json({ error: validationError }, { status: 400 });
    }

    // Secure server-side Gemini client
    const ai = new GoogleGenAI({
      apiKey
    });

    const response = await ai.models.generateContentStream({
      model: 'gemini-3.5-flash-lite',
      contents,
      config: {
        maxOutputTokens: 8192
      }
    });

    // Stream AI responses to frontend
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of response) {
            if (chunk.text) {
              controller.enqueue(
                encoder.encode(chunk.text)
              );
            }
          }

          controller.close();
        } catch {
          console.error('Gemini streaming failed');
          controller.error(error);
        }
      }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    });

  } catch {
    console.error('Gemini request failed');

    return Response.json(
      { error: 'Unable to generate AI response' },
      { status: 500 }
    );
  }
}