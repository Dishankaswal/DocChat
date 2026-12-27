// Data-access layer: every Supabase query for documents/chats lives
// here so components render only and hooks orchestrate state. The
// client is injectable, which lets tests exercise query shapes and
// behaviour against a fake instead of a live project.
import type { SupabaseClient } from '@supabase/supabase-js';
import supabase from '../supabaseClient';
import type { Database, Json } from '../types/database';
import type {
  ChatMessage,
  ChatSummary,
  DocumentFile,
  ExtractionMethod,
  IngestionStatus,
} from '../types/domain';
import {
  messagesToSavePayload,
  rowToMessage,
} from '../utils/citationPersistence';
import { estimateTokens } from '../../shared/rag.mjs';

// The file list must never download document text: extracted_info can
// be ~200k characters per file. token_estimate is stored at upload
// time. Migrations are required: a missing column fails explicitly
// instead of silently degrading to a pre-migration shape.
export const FILE_LIST_COLUMNS =
  'id, file_name, file_type, file_size, token_estimate, indexed_at, index_truncated, chunk_count, storage_path, page_count, ingestion_status, ingestion_error, extraction_method, created_at';

export function fileTokenEstimate(
  file: Pick<DocumentFile, 'token_estimate' | 'file_size'> | null | undefined
): number {
  if (typeof file?.token_estimate === 'number' && Number.isFinite(file.token_estimate)) {
    return file.token_estimate;
  }
  // Rows without a stored estimate: rough estimate from size, never text.
  return estimateTokens('x'.repeat(file?.file_size || 0));
}

/** Blank every saved citation copied from a deleted document. */
export function blankCitationsForDocument(
  messages: ChatMessage[] | null | undefined,
  fileId: string
): ChatMessage[] {
  return (messages || []).map((msg) => ({
    ...msg,
    citations: (msg.citations || []).map((citation) =>
      citation.documentId === fileId
        ? { ...citation, content: '', fileName: 'Deleted document' }
        : citation
    ),
  }));
}

export interface SaveChatInput {
  userId: string;
  chatId: string | null;
  messages: ChatMessage[];
  selectedFiles: string[];
}

export interface LoadChatResult {
  title?: string;
  messages: ChatMessage[];
  selectedFiles: string[];
}

export interface InsertDocumentInput {
  userId: string;
  file: Pick<File, 'name' | 'type' | 'size'>;
  extractedInfo: string;
  storagePath?: string | null;
  status?: IngestionStatus;
  ingestionError?: string | null;
  extractionMethod?: ExtractionMethod | null;
}

export interface UpdateDocumentIngestionInput {
  extractedInfo?: string;
  status: IngestionStatus;
  error?: string | null;
  pageCount?: number | null;
  extractionMethod?: ExtractionMethod | null;
}

export function createDocChatRepository(client: SupabaseClient<Database> = supabase) {
  async function fetchFiles(userId: string): Promise<DocumentFile[]> {
    const { data, error } = await client
      .from('file_uploads')
      .select(FILE_LIST_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return data || [];
  }

  async function fetchChats(userId: string): Promise<ChatSummary[]> {
    const { data, error } = await client
      .from('chats')
      .select('id, title, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return data || [];
  }

  async function saveChat({ userId, chatId, messages, selectedFiles }: SaveChatInput): Promise<string> {
    let id: string | null = chatId;
    const createdHere = !id;
    try {
    if (!id) {
      const title = messages[0]?.content.substring(0, 50) || 'New Chat';
      const { data: newChat, error: chatError } = await client
        .from('chats')
        .insert({ user_id: userId, title, updated_at: new Date().toISOString() })
        .select()
        .single();
      if (chatError) throw chatError;
      id = newChat.id;
    }
    const resolvedChatId: string = id;
    // Selection is per conversation and can change after creation:
    // sync chat_files on every save so reopening restores the exact
    // documents used, instead of the creation-time set.
    {
      const { error: clearError } = await client
        .from('chat_files')
        .delete()
        .eq('chat_id', resolvedChatId);
      if (clearError) throw clearError;
      if (selectedFiles.length > 0) {
        const { error: linkError } = await client.from('chat_files').insert(
          [...new Set(selectedFiles)].map((fileId) => ({ chat_id: resolvedChatId, file_id: fileId }))
        );
        if (linkError) throw linkError;
      }
    }

    // Atomic replace in Postgres: saving any number of times leaves
    // exactly N rows in send order, and a failed insert rolls back.
    const payload = messagesToSavePayload(messages);
    const { error: rpcError } = await client.rpc('replace_chat_messages', {
      p_chat_id: resolvedChatId,
      // SaveMessagePayload is plain JSON data; the RPC arg is Json.
      p_messages: payload as unknown as Json,
    });
    if (rpcError) throw rpcError;
    return resolvedChatId;
    } catch (error) {
      // A newly created chat whose links/messages failed must not
      // linger as an orphan that the next save duplicates.
      if (createdHere && id) {
        await client.from('chats').delete().eq('id', id).then(() => {}, () => {});
      }
      throw error;
    }
  }

  async function loadChat(chatId: string, userId?: string): Promise<LoadChatResult> {
    // An empty messages result is not proof a conversation exists:
    // RLS also returns no rows when the conversation is inaccessible.
    let title: string | undefined;
    if (userId) {
      const { data, error } = await client.from('chats')
        .select('id, title').eq('id', chatId).eq('user_id', userId).maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Conversation not found or unavailable.');
      title = data.title;
    }
    const { data: messagesData, error: messagesError } = await client
      .from('chat_messages')
      .select('role, content, citations, sequence, created_at')
      .eq('chat_id', chatId)
      .order('sequence', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(500);
    if (messagesError) throw messagesError;
    const { data: filesData, error: filesError } = await client
      .from('chat_files')
      .select('file_id')
      .eq('chat_id', chatId);
    if (filesError) throw filesError;
    return {
      ...(title ? { title } : {}),
      messages: (messagesData || []).map(rowToMessage),
      selectedFiles: (filesData || []).map((f) => f.file_id),
    };
  }

  async function renameChat(chatId: string, title: string): Promise<void> {
    const { error } = await client
      .from('chats')
      .update({ title })
      .eq('id', chatId);
    if (error) throw error;
  }

  async function deleteChat(chatId: string): Promise<void> {
    const { error } = await client.from('chats').delete().eq('id', chatId);
    if (error) throw error;
  }

  async function insertDocument({ userId, file, extractedInfo, storagePath = null, status = 'ready', ingestionError = null, extractionMethod = null }: InsertDocumentInput): Promise<{ id: string }> {
    const row = {
      user_id: userId,
      file_name: file.name,
      file_type: file.type,
      file_size: file.size,
      extracted_info: extractedInfo,
      token_estimate: estimateTokens(extractedInfo),
      storage_path: storagePath,
      ingestion_status: status,
      ingestion_error: ingestionError,
      extraction_method: extractionMethod,
      created_at: new Date().toISOString(),
    };
    const { data, error } = await client
      .from('file_uploads')
      .insert(row)
      .select('id')
      .single();
    if (error) throw error;
    return data;
  }

  // Saved citations copy document excerpts into chat history, so
  // deleting a document must also blank those copies via the RPC.
  async function blankSavedCitations(userId: string, fileId: string): Promise<void> {
    void userId;
    const { error } = await client.rpc('blank_document_citations', {
      p_file_id: fileId,
    });
    if (error) throw error;
  }

  // Originals go to the private 'documents' bucket under the owner
  // folder. Graceful null when the bucket/migration is not set up:
  // extracted-text ingestion still works exactly as before.
  async function uploadOriginal(userId: string, file: File): Promise<string | null> {
    if (!client.storage) return null;
    const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-100);
    const path = `${userId}/${crypto.randomUUID()}-${safe}`;
    const { error } = await client.storage.from('documents')
      .upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (error) throw error;
    return path;
  }

  async function removeOriginal(storagePath: string | null | undefined): Promise<void> {
    if (!storagePath || !client.storage) return;
    const { error } = await client.storage.from('documents').remove([storagePath]);
    if (error) throw error;
  }

  async function createSignedDocumentUrl(storagePath: string | null | undefined, expiresIn = 3600): Promise<string | null> {
    if (!storagePath || !client.storage) return null;
    const { data, error } = await client.storage
      .from('documents')
      .createSignedUrl(storagePath, expiresIn);
    if (error) throw error;
    return data?.signedUrl || null;
  }

  async function downloadOriginal(storagePath: string): Promise<Blob> {
    const { data, error } = await client.storage.from('documents').download(storagePath);
    if (error) throw error;
    return data;
  }

  async function updateDocumentIngestion(fileId: string, { extractedInfo, status, error = null, pageCount = null, extractionMethod = null }: UpdateDocumentIngestionInput): Promise<void> {
    const patch: Database['public']['Tables']['file_uploads']['Update'] = {
      ingestion_status: status,
      ingestion_error: error,
    };
    if (extractedInfo !== undefined) {
      patch.extracted_info = extractedInfo;
      patch.token_estimate = estimateTokens(extractedInfo);
    }
    if (pageCount) patch.page_count = pageCount;
    if (extractionMethod) patch.extraction_method = extractionMethod;
    const { error: updateError } = await client.from('file_uploads').update(patch).eq('id', fileId);
    if (updateError) throw updateError;
  }

  async function deleteDocument(userId: string, fileId: string, storagePath: string | null = null): Promise<void> {
    if (storagePath && client.storage) {
      const { error: storageError } = await client.storage.from('documents').remove([storagePath]);
      if (storageError) throw storageError;
    }
    const { error } = await client
      .from('file_uploads')
      .delete()
      .eq('id', fileId);
    if (error) throw error;
    await blankSavedCitations(userId, fileId);
  }

  async function exportUserData() {
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError || !user) throw new Error('Not signed in');
    const [files, chats] = await Promise.all([
      client.from('file_uploads').select('id,file_name,file_type,file_size,extracted_info,created_at').eq('user_id', user.id),
      client.from('chats').select('id,title,created_at,updated_at').eq('user_id', user.id),
    ]);
    if (files.error) throw files.error;
    if (chats.error) throw chats.error;
    const chatIds = (chats.data || []).map((c) => c.id);
    let messages: Array<Pick<Database['public']['Tables']['chat_messages']['Row'], 'chat_id' | 'role' | 'content' | 'citations' | 'sequence' | 'created_at'>> = [];
    if (chatIds.length) {
      const res = await client.from('chat_messages')
        .select('chat_id,role,content,citations,sequence,created_at').in('chat_id', chatIds);
      if (res.error) throw res.error;
      messages = res.data || [];
    }
    return { exportedAt: new Date().toISOString(), documents: files.data || [], chats: chats.data || [], messages };
  }

  return {
    exportUserData,
    fetchFiles,
    fetchChats,
    saveChat,
    loadChat,
    renameChat,
    deleteChat,
    insertDocument,
    uploadOriginal,
    removeOriginal,
    createSignedDocumentUrl,
    downloadOriginal,
    updateDocumentIngestion,
    deleteDocument,
    blankSavedCitations,
  };
}

export const docChatRepository = createDocChatRepository();

export type DocChatRepository = ReturnType<typeof createDocChatRepository>;
