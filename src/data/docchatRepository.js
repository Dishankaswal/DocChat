// Data-access layer: every Supabase query for documents/chats lives
// here so components render only and hooks orchestrate state. The
// client is injectable, which lets tests exercise query shapes and
// fallbacks against a fake instead of a live project.
import supabase from '../supabaseClient';
import {
  isMissingCitationsColumn,
  messageToRow,
  messagesToSavePayload,
  rowToMessage,
} from '../utils/citationPersistence';
import { estimateTokens } from '../../shared/rag.mjs';

// The file list must never download document text: extracted_info can
// be ~200k characters per file. token_estimate is stored at upload
// time (Phase B migration); before that migration the list falls back
// to estimating from file size, still without fetching the text.
export const FILE_LIST_COLUMNS =
  'id, file_name, file_type, file_size, token_estimate, indexed_at, index_truncated, chunk_count, storage_path, page_count, ingestion_status, ingestion_error, extraction_method, created_at';
const FILE_LIST_COLUMNS_NO_EXTRACTION =
  'id, file_name, file_type, file_size, token_estimate, indexed_at, index_truncated, chunk_count, storage_path, page_count, ingestion_status, ingestion_error, created_at';
const FILE_LIST_COLUMNS_PHASE_B =
  'id, file_name, file_type, file_size, token_estimate, indexed_at, index_truncated, chunk_count, created_at';
const FILE_LIST_COLUMNS_LEGACY =
  'id, file_name, file_type, file_size, indexed_at, index_truncated, chunk_count, created_at';
const FILE_LIST_COLUMNS_OLDEST =
  'id, file_name, file_type, file_size, created_at';

export function fileTokenEstimate(file) {
  if (Number.isFinite(file?.token_estimate)) return file.token_estimate;
  // Pre-migration rows: rough estimate from stored size, never text.
  return estimateTokens('x'.repeat(file?.file_size || 0));
}

/** Blank every saved citation copied from a deleted document. */
export function blankCitationsForDocument(messages, fileId) {
  return (messages || []).map((msg) => ({
    ...msg,
    citations: (msg.citations || []).map((citation) =>
      citation.documentId === fileId
        ? { ...citation, content: '', fileName: 'Deleted document' }
        : citation
    ),
  }));
}

export function createDocChatRepository(client = supabase) {
  async function fetchFiles(userId) {
    for (const columns of [
      FILE_LIST_COLUMNS,
      FILE_LIST_COLUMNS_NO_EXTRACTION,
      FILE_LIST_COLUMNS_PHASE_B,
      FILE_LIST_COLUMNS_LEGACY,
      FILE_LIST_COLUMNS_OLDEST,
    ]) {
      const { data, error } = await client
        .from('file_uploads')
        .select(columns)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (!error) return data || [];
      // Only a missing-column error justifies the next fallback shape.
      if (!/column|schema cache/i.test(error.message || '')) throw error;
    }
    throw new Error('Could not load documents.');
  }

  async function fetchChats(userId) {
    const { data, error } = await client
      .from('chats')
      .select('id, title, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return data || [];
  }

  async function saveChat({ userId, chatId, messages, selectedFiles }) {
    let id = chatId;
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
    // Selection is per conversation and can change after creation:
    // sync chat_files on every save so reopening restores the exact
    // documents used, instead of the creation-time set.
    {
      const { error: clearError } = await client
        .from('chat_files')
        .delete()
        .eq('chat_id', id);
      if (clearError) throw clearError;
      if (selectedFiles.length > 0) {
        const { error: linkError } = await client.from('chat_files').insert(
          [...new Set(selectedFiles)].map((fileId) => ({ chat_id: id, file_id: fileId }))
        );
        if (linkError) throw linkError;
      }
    }

    // Atomic replace in Postgres: saving any number of times leaves
    // exactly N rows in send order, and a failed insert rolls back.
    const payload = messagesToSavePayload(messages);
    const { error: rpcError } = await client.rpc('replace_chat_messages', {
      p_chat_id: id,
      p_messages: payload,
    });
    if (rpcError) {
      // Pre-migration fallback that cannot duplicate: only insert
      // after verifying the delete actually removed the old rows.
      const { data: existing, error: countError } = await client
        .from('chat_messages')
        .select('id')
        .eq('chat_id', id);
      if (countError) throw countError;
      const { data: deleted, error: deleteError } = await client
        .from('chat_messages')
        .delete()
        .eq('chat_id', id)
        .select('id');
      if (deleteError) throw deleteError;
      if ((deleted?.length || 0) !== (existing?.length || 0)) {
        throw new Error(
          'Chat save needs the latest database migration; history was left unchanged to avoid duplicates.'
        );
      }
      const rows = payload.map((msg, i) => messageToRow(id, msg, i));
      let { error: insertError } = await client.from('chat_messages').insert(rows);
      if (insertError && isMissingCitationsColumn(insertError)) {
        const legacy = rows.map(({ citations, sequence, ...rest }) => {
          void citations; void sequence;
          return rest;
        });
        ({ error: insertError } = await client.from('chat_messages').insert(legacy));
      }
      if (insertError) throw insertError;
      const { error: touchError } = await client
        .from('chats')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', id);
      if (touchError) throw touchError;
    }
    return id;
    } catch (error) {
      // A newly created chat whose links/messages failed must not
      // linger as an orphan that the next save duplicates.
      if (createdHere && id) {
        await client.from('chats').delete().eq('id', id).then(() => {}, () => {});
      }
      throw error;
    }
  }

  async function loadChat(chatId, userId) {
    // An empty messages result is not proof a conversation exists:
    // RLS also returns no rows when the conversation is inaccessible.
    let title;
    if (userId) {
      const { data, error } = await client.from('chats')
        .select('id, title').eq('id', chatId).eq('user_id', userId).maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Conversation not found or unavailable.');
      title = data.title;
    }
    let { data: messagesData, error: messagesError } = await client
      .from('chat_messages')
      .select('role, content, citations, sequence, created_at')
      .eq('chat_id', chatId)
      .order('sequence', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(500);
    if (messagesError) {
      ({ data: messagesData, error: messagesError } = await client
        .from('chat_messages')
        .select('role, content, citations, created_at')
        .eq('chat_id', chatId)
        .order('created_at', { ascending: true })
        .limit(500));
    }
    if (messagesError && isMissingCitationsColumn(messagesError)) {
      ({ data: messagesData, error: messagesError } = await client
        .from('chat_messages')
        .select('role, content, created_at')
        .eq('chat_id', chatId)
        .order('created_at', { ascending: true })
        .limit(500));
    }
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

  async function renameChat(chatId, title) {
    const { error } = await client
      .from('chats')
      .update({ title })
      .eq('id', chatId);
    if (error) throw error;
  }

  async function deleteChat(chatId) {
    const { error } = await client.from('chats').delete().eq('id', chatId);
    if (error) throw error;
  }

  async function insertDocument({ userId, file, extractedInfo, storagePath = null, status = 'ready', ingestionError = null, extractionMethod = null }) {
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
    let { data, error } = await client
      .from('file_uploads')
      .insert(row)
      .select('id')
      .single();
    if (error && /token_estimate|storage_path|ingestion|extraction/i.test(error.message || '')) {
      // Phase B/C migration not run yet: retry without new columns.
      const { token_estimate, storage_path, ingestion_status, ingestion_error, extraction_method, ...legacy } = row;
      void token_estimate; void storage_path; void ingestion_status; void ingestion_error; void extraction_method;
      ({ data, error } = await client
        .from('file_uploads')
        .insert(legacy)
        .select('id')
        .single());
    }
    if (error) throw error;
    return data;
  }

  // Saved citations copy document excerpts into chat history, so
  // deleting a document must also blank those copies. The RPC does
  // it in one statement; the fallback walks the user's own chats
  // (RLS-scoped) when the Phase B migration has not been run.
  async function blankSavedCitations(userId, fileId) {
    const { error: rpcError } = await client.rpc('blank_document_citations', {
      p_file_id: fileId,
    });
    if (!rpcError) return;
    const { data: chats, error: chatsError } = await client
      .from('chats')
      .select('id')
      .eq('user_id', userId)
      .limit(500);
    if (chatsError) throw chatsError;
    const chatIds = (chats || []).map((chat) => chat.id);
    if (chatIds.length === 0) return;
    const { data: rows, error: rowsError } = await client
      .from('chat_messages')
      .select('id, citations')
      .in('chat_id', chatIds)
      .limit(2000);
    if (rowsError) throw rowsError;
    for (const row of rows || []) {
      const citations = Array.isArray(row.citations) ? row.citations : [];
      if (!citations.some((c) => c.documentId === fileId)) continue;
      const blanked = citations.map((c) =>
        c.documentId === fileId
          ? { ...c, content: '', fileName: 'Deleted document' }
          : c
      );
      const { error: updateError } = await client
        .from('chat_messages')
        .update({ citations: blanked })
        .eq('id', row.id);
      if (updateError) throw updateError;
    }
  }

  // Originals go to the private 'documents' bucket under the owner
  // folder. Graceful null when the bucket/migration is not set up:
  // extracted-text ingestion still works exactly as before.
  async function uploadOriginal(userId, file) {
    if (!client.storage) return null;
    const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-100);
    const path = `${userId}/${crypto.randomUUID()}-${safe}`;
    const { error } = await client.storage.from('documents')
      .upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (error) throw error;
    return path;
  }

  async function removeOriginal(storagePath) {
    if (!storagePath || !client.storage) return;
    const { error } = await client.storage.from('documents').remove([storagePath]);
    if (error) throw error;
  }

  async function createSignedDocumentUrl(storagePath, expiresIn = 3600) {
    if (!storagePath || !client.storage) return null;
    const { data, error } = await client.storage
      .from('documents')
      .createSignedUrl(storagePath, expiresIn);
    if (error) throw error;
    return data?.signedUrl || null;
  }

  async function downloadOriginal(storagePath) {
    const { data, error } = await client.storage.from('documents').download(storagePath);
    if (error) throw error;
    return data;
  }

  async function updateDocumentIngestion(fileId, { extractedInfo, status, error = null, pageCount = null, extractionMethod = null }) {
    const patch = { ingestion_status: status, ingestion_error: error };
    if (extractedInfo !== undefined) {
      patch.extracted_info = extractedInfo;
      patch.token_estimate = estimateTokens(extractedInfo);
    }
    if (pageCount) patch.page_count = pageCount;
    if (extractionMethod) patch.extraction_method = extractionMethod;
    let { error: updateError } = await client.from('file_uploads').update(patch).eq('id', fileId);
    if (updateError && /ingestion|page_count|token_estimate|extraction/i.test(updateError.message || '')) {
      const legacy = extractedInfo !== undefined ? { extracted_info: extractedInfo } : {};
      if (Object.keys(legacy).length)
        ({ error: updateError } = await client.from('file_uploads').update(legacy).eq('id', fileId));
      else return;
    }
    if (updateError) throw updateError;
  }

  async function deleteDocument(userId, fileId, storagePath = null) {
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
    let messages = [];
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
