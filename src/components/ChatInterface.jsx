import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useState, useEffect, useRef } from 'react';
import { analyzeDocument, streamChat } from '../utils/geminiClient';
import { safeMarkdownComponents } from '../utils/safeMarkdown.jsx';
import { initialTheme } from '../utils/theme';
import supabase from '../supabaseClient';
import {
  ACCEPTED_FILE_TYPES,
  truncateStoredText,
  validateFile,
} from '../utils/fileValidation';
import { indexDocument } from '../utils/ragClient';
import {
  isMissingCitationsColumn,
  messageToRow,
  messagesToSavePayload,
  rowToMessage,
} from '../utils/citationPersistence';
import {
  extractCitationNumbers,
  formatCitationSource,
  sanitizeAnswerCitations,
} from '../../shared/rag.mjs';

const SAMPLE_PROMPTS = [
  'Summarise the key points of my documents',
  'What dates or deadlines are mentioned?',
  'List the main names, amounts and obligations',
  'What should I pay attention to or follow up on?',
];

function ChatInterface({ userId, onLogout, userEmail }) {
  const [files, setFiles] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [chats, setChats] = useState([]);
  const [currentChatId, setCurrentChatId] = useState(null);
  const [uploadProgress, setUploadProgress] = useState('');
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [indexedIds, setIndexedIds] = useState([]);
  const [indexingId, setIndexingId] = useState(null);
  const [toast, setToast] = useState('');
  const [failedQuestion, setFailedQuestion] = useState(null);
  const abortRef = useRef(null);
  const savingRef = useRef(false);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const [theme, setTheme] = useState(initialTheme);

  const showToast = (text) => {
    setToast(text);
    setTimeout(() => setToast(''), 3500);
  };



  const GEMINI_TOKEN_LIMIT = 200000; // 200k tokens for Gemini

  // Estimate tokens (rough: ~1 token per 4 characters)
  const estimateTokens = (text) => {
    return Math.ceil((text || '').length / 4);
  };

  // Calculate total tokens for selected files
  const calculateSelectedTokens = () => {
    const selectedFilesData = files.filter(f => selectedFiles.includes(f.id));
    return selectedFilesData.reduce((sum, file) => {
      return sum + estimateTokens(file.extracted_info);
    }, 0);
  };

  // Check if adding a file would exceed token limit
  const wouldExceedLimit = (fileId) => {
    const file = files.find(f => f.id === fileId);
    if (!file) return false;

    const currentTokens = calculateSelectedTokens();
    const fileTokens = estimateTokens(file.extracted_info);
    return (currentTokens + fileTokens) > GEMINI_TOKEN_LIMIT;
  };




  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const fetchUserFiles = async () => {
    let { data, error } = await supabase
      .from('file_uploads')
      .select('id, file_name, file_type, file_size, extracted_info, indexed_at, index_truncated, chunk_count, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) {
      // Index-metadata columns arrive with the Phase A migration.
      ({ data, error } = await supabase
        .from('file_uploads')
        .select('id, file_name, file_type, file_size, extracted_info, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(100));
    }
    if (error) {
      showToast('Could not load your documents. Please refresh.');
      return;
    }
    setFiles(data || []);
    setIndexedIds((data || []).filter((f) => f.indexed_at).map((f) => f.id));
  };

  const fetchUserChats = async () => {
    const { data, error } = await supabase
      .from('chats')
      .select('id, title, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);
    if (error) {
      showToast('Could not load chat history. Please refresh.');
      return;
    }
    setChats(data || []);
  };

  const saveCurrentChat = async () => {
    if (savingRef.current || messages.length === 0) return;
    savingRef.current = true;
    try {
      let chatId = currentChatId;
      if (!chatId) {
        const title = messages[0]?.content.substring(0, 50) || 'New Chat';
        const { data: newChat, error: chatError } = await supabase
          .from('chats')
          .insert({ user_id: userId, title, updated_at: new Date().toISOString() })
          .select()
          .single();
        if (chatError) throw chatError;
        chatId = newChat.id;
        setCurrentChatId(chatId);
        if (selectedFiles.length > 0) {
          const { error: linkError } = await supabase.from('chat_files').insert(
            selectedFiles.map((fileId) => ({ chat_id: chatId, file_id: fileId }))
          );
          if (linkError) throw linkError;
        }
      }

      // Atomic replace in Postgres: saving any number of times leaves
      // exactly N rows in send order, and a failed insert rolls back.
      const payload = messagesToSavePayload(messages);
      const { error: rpcError } = await supabase.rpc('replace_chat_messages', {
        p_chat_id: chatId,
        p_messages: payload,
      });
      if (rpcError) {
        // Pre-migration fallback that cannot duplicate: only insert
        // after verifying the delete actually removed the old rows.
        const { data: existing, error: countError } = await supabase
          .from('chat_messages')
          .select('id')
          .eq('chat_id', chatId);
        if (countError) throw countError;
        const { data: deleted, error: deleteError } = await supabase
          .from('chat_messages')
          .delete()
          .eq('chat_id', chatId)
          .select('id');
        if (deleteError) throw deleteError;
        if ((deleted?.length || 0) !== (existing?.length || 0)) {
          throw new Error(
            'Chat save needs the latest database migration; history was left unchanged to avoid duplicates.'
          );
        }
        const rows = payload.map((msg, i) => messageToRow(chatId, msg, i));
        let { error: insertError } = await supabase.from('chat_messages').insert(rows);
        if (insertError && isMissingCitationsColumn(insertError)) {
          const legacy = rows.map(({ citations, sequence, ...rest }) => {
            void citations; void sequence;
            return rest;
          });
          ({ error: insertError } = await supabase.from('chat_messages').insert(legacy));
        }
        if (insertError) throw insertError;
        const { error: touchError } = await supabase
          .from('chats')
          .update({ updated_at: new Date().toISOString() })
          .eq('id', chatId);
        if (touchError) throw touchError;
      }
      fetchUserChats();
    } catch (error) {
      showToast(`Could not save chat: ${error.message}`);
    } finally {
      savingRef.current = false;
    }
  };

  const loadChat = async (chatId) => {
    try {
      let { data: messagesData, error: messagesError } = await supabase
        .from('chat_messages')
        .select('role, content, citations, sequence, created_at')
        .eq('chat_id', chatId)
        .order('sequence', { ascending: true })
        .order('created_at', { ascending: true })
        .limit(500);
      if (messagesError) {
        ({ data: messagesData, error: messagesError } = await supabase
          .from('chat_messages')
          .select('role, content, citations, created_at')
          .eq('chat_id', chatId)
          .order('created_at', { ascending: true })
          .limit(500));
      }
      if (messagesError && isMissingCitationsColumn(messagesError)) {
        ({ data: messagesData, error: messagesError } = await supabase
          .from('chat_messages')
          .select('role, content, created_at')
          .eq('chat_id', chatId)
          .order('created_at', { ascending: true })
          .limit(500));
      }
      if (messagesError) throw messagesError;
      const { data: filesData, error: filesError } = await supabase
        .from('chat_files')
        .select('file_id')
        .eq('chat_id', chatId);
      if (filesError) throw filesError;
      setMessages((messagesData || []).map(rowToMessage));
      setSelectedFiles((filesData || []).map((f) => f.file_id));
      setCurrentChatId(chatId);
    } catch (error) {
      showToast(`Could not load chat: ${error.message}`);
    }
  };

  const deleteChat = async (chatId, e) => {
    e.stopPropagation();
    if (!confirm('Delete this chat?')) return;
    const { error } = await supabase.from('chats').delete().eq('id', chatId);
    if (error) {
      showToast(`Could not delete chat: ${error.message}`);
      return;
    }
    if (currentChatId === chatId) newChat();
    fetchUserChats();
  };

  const toggleFileSelection = (fileId) => {
    setSelectedFiles(prev => {
      // If already selected, remove it
      if (prev.includes(fileId)) {
        return prev.filter(id => id !== fileId);
      }

      // Check if adding would exceed limit
      if (wouldExceedLimit(fileId)) {
        alert(`Cannot select this file. It would exceed the ${GEMINI_TOKEN_LIMIT.toLocaleString()} token limit for Gemini API.`);
        return prev;
      }

      // Add the file
      return [...prev, fileId];
    });
  };

  const sendMessage = async (questionOverride, { regenerate = false } = {}) => {
    const question = (questionOverride ?? input).trim();
    if (!question || loading) return;
    const history = (regenerate ? messages.slice(0, -2) : messages)
      .filter((msg) => msg.content?.trim())
      .slice(-10)
      .map((msg) => ({ role: msg.role, text: msg.content.slice(0, 2000) }));

    if (!regenerate) {
      setMessages((prev) => [...prev, { role: 'user', content: question }]);
      setInput('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
    } else {
      setMessages((prev) => prev.slice(0, -1));
    }
    setFailedQuestion(null);
    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;

    // The server retrieves, builds the grounded prompt with a system
    // instruction, and streams citations first, then answer deltas.
    let citations = [];
    let fullText = '';
    let bubbleAdded = false;
    try {
      for await (const event of streamChat(
        { question, documentIds: selectedFiles, history },
        { signal: controller.signal }
      )) {
        if (event.type === 'citations') {
          citations = event.citations || [];
          bubbleAdded = true;
          setMessages((prev) => [
            ...prev,
            { role: 'assistant', content: '', citations },
          ]);
        } else if (event.type === 'delta') {
          fullText += event.text;
          const snapshot = fullText;
          setMessages((prev) => {
            const next = [...prev];
            next[next.length - 1] = {
              ...next[next.length - 1],
              content: sanitizeAnswerCitations(snapshot, citations),
              citations,
            };
            return next;
          });
        }
      }
      if (!fullText.trim()) throw new Error('The AI returned an empty answer.');
    } catch (error) {
      const stopped = error.name === 'AbortError';
      // Never save an empty bubble or error text as a chat turn.
      if (bubbleAdded && !fullText.trim()) {
        setMessages((prev) => prev.slice(0, -1));
      }
      showToast(stopped ? 'Stopped.' : `AI request failed: ${error.message}`);
      if (!stopped) setFailedQuestion(question);
    } finally {
      abortRef.current = null;
      setLoading(false);
    }
  };

  const stopGenerating = () => abortRef.current?.abort();

  const regenerateLastAnswer = () => {
    const lastUser = [...messages].reverse().find((msg) => msg.role === 'user');
    if (lastUser && !loading) {
      sendMessage(lastUser.content, { regenerate: true });
    }
  };

  const copyAnswer = async (content, index) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(index);
      showToast('Answer copied');
      setTimeout(() => setCopiedIndex(null), 2000);
    } catch {
      setCopiedIndex(null);
    }
  };

  const handleIndexDocument = async (fileId) => {
    setIndexingId(fileId);
    const result = await indexDocument(fileId);
    setIndexingId(null);
    if (result.indexed) {
      setIndexedIds((prev) => [...new Set([...prev, fileId])]);
      setFiles((prev) => prev.map((f) => f.id === fileId
        ? { ...f, indexed_at: result.indexedAt || new Date().toISOString(), index_truncated: Boolean(result.truncated), chunk_count: result.chunks }
        : f));
      setUploadProgress(
        result.truncated
          ? `✓ Indexed first ${result.chunks} sections (document truncated for search)`
          : `✓ Indexed ${result.chunks} sections for semantic search`
      );
    } else if (result.reason === 'rag_not_configured') {
      setUploadProgress(
        'Semantic search is not enabled yet; local search still works.'
      );
    } else {
      setUploadProgress('Indexing unavailable right now; local search still works.');
    }
    setTimeout(() => setUploadProgress(''), 4000);
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleInput = (e) => {
    setInput(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
    }
  };

  const newChat = () => {
    setMessages([]);
    setSelectedFiles([]);
    setCurrentChatId(null);
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('docchat-theme', theme);
  }, [theme]);
  // Keyboard shortcuts: Cmd/Ctrl+K new chat, Cmd/Ctrl+/ focus input,
  // Cmd/Ctrl+Shift+L toggle theme.
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        newChat();
      } else if (e.key === '/') {
        e.preventDefault();
        textareaRef.current?.focus();
      } else if (e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    // Loading the signed-in user's data is an external-system sync.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchUserFiles();
    fetchUserChats();
    // Fetch helpers are recreated each render; refetch only per user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  useEffect(() => {
    scrollToBottom();
  }, [messages]);
  useEffect(() => {
    // Auto-save chat after messages change
    if (messages.length > 0 && !loading) {
      // Autosave persists to Supabase, an external system.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      saveCurrentChat();
    }
    // Auto-save is driven by message changes only; including the saver
    // would retrigger saves in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  const extractTextFromFile = async (file) => {
    const fileType = file.type;

    if (fileType.startsWith('image/') || fileType === 'application/pdf') {
      // For images and PDFs, convert to base64 for direct API upload
      return await convertToBase64(file);
    } else {
      // For text files, read as text
      const text = await file.text();
      return { type: 'document', content: text, name: file.name };
    }
  };

  const convertToBase64 = async (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        resolve({
          type: file.type.startsWith('image/') ? 'image' : 'pdf',
          base64: e.target.result,
          mimeType: file.type,
          name: file.name
        });
      };
      reader.readAsDataURL(file);
    });
  };

  const analyzeWithLLM = async (fileData) => {
    // The server builds the extraction prompt and verifies the file
    // signature; the browser only sends the file payload.
    if (fileData.type === 'image' || fileData.type === 'pdf') {
      return analyzeDocument({
        fileName: fileData.name,
        mimeType: fileData.mimeType,
        inlineData: fileData.base64.split(',')[1],
      });
    }
    const summary = await analyzeDocument({
      fileName: fileData.name,
      mimeType: 'text/plain',
      text: fileData.content,
    });
    return `SUMMARY:\n${summary}\n\n---\n\nFULL CONTENT:\n${fileData.content}`;
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const validation = validateFile(file);
    if (!validation.ok) {
      setUploadProgress('✗ ' + validation.error);
      setTimeout(() => setUploadProgress(''), 4000);
      e.target.value = '';
      return;
    }

    setUploadProgress('Processing file...');

    try {
      const fileData = await extractTextFromFile(file);

      setUploadProgress('Analyzing with AI...');

      const analysis = await analyzeWithLLM(fileData);

      const { data: inserted, error } = await supabase
        .from('file_uploads')
        .insert({
          user_id: userId,
          file_name: file.name,
          file_type: file.type,
          file_size: file.size,
          extracted_info: truncateStoredText(analysis),
          created_at: new Date().toISOString()
        })
        .select('id')
        .single();

      if (error) throw error;

      // Best-effort semantic indexing; chat works without it via
      // local retrieval, so a failure here never blocks the upload.
      if (inserted?.id) {
        const result = await indexDocument(inserted.id);
        if (result.indexed) {
          setIndexedIds((prev) => [...new Set([...prev, inserted.id])]);
          if (result.truncated) {
            showToast('Large document: only the first sections were indexed for search.');
          }
        }
      }

      setUploadProgress('✓ File uploaded successfully!');
      setTimeout(() => setUploadProgress(''), 2000);

      fetchUserFiles();
      e.target.value = '';
    } catch (error) {
      console.error('Error:', error);
      setUploadProgress('✗ Error: ' + error.message);
      setTimeout(() => setUploadProgress(''), 3000);
    }
  };

  const deleteFile = async (fileId, e) => {
    e.stopPropagation();
    if (!confirm('Delete this file?')) return;
    const { error } = await supabase
      .from('file_uploads')
      .delete()
      .eq('id', fileId);
    if (error) {
      showToast(`Could not delete document: ${error.message}`);
      return;
    }
    setSelectedFiles((prev) => prev.filter((id) => id !== fileId));
    fetchUserFiles();
  };

  return (
    <div className="fullscreen-chat">
      {/* Sidebar */}
      <div className={`chat-sidebar ${sidebarOpen ? 'open' : 'closed'}`}>
        <div className="sidebar-header">
          <button className="new-chat-btn" onClick={newChat}>
            <span>+</span> New chat
          </button>
        </div>

        <div className="sidebar-content">
          <div className="sidebar-section">
            <h3>Recent Chats</h3>
            <div className="sidebar-chats">
              {chats.length === 0 ? (
                <p className="no-chats-sidebar">No chat history yet</p>
              ) : (
                chats.map(chat => (
                  <div
                    key={chat.id}
                    className={`sidebar-chat-item ${currentChatId === chat.id ? 'active' : ''}`}
                    onClick={() => loadChat(chat.id)}
                  >
                    <div className="sidebar-chat-info">
                      <div className="sidebar-chat-title">{chat.title}</div>
                      <div className="sidebar-chat-date">
                        {new Date(chat.updated_at).toLocaleDateString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="delete-chat-btn"
                      aria-label={`Delete chat ${chat.title}`}
                      title="Delete chat"
                      onClick={(e) => deleteChat(chat.id, e)}
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="sidebar-section">
            <h3>Your Documents</h3>
            <div className="upload-section-sidebar">
              <input
                type="file"
                id="file-upload-input"
                onChange={handleFileUpload}
                accept={ACCEPTED_FILE_TYPES}
                style={{ display: 'none' }}
              />
              <label htmlFor="file-upload-input" className="upload-btn-sidebar">
                📎 Upload File
              </label>
              {uploadProgress && (
                <div className="upload-progress" role="status" aria-live="polite">
                  {uploadProgress}
                </div>
              )}
            </div>
            <div className="sidebar-files">
              {files.length === 0 ? (
                <p className="no-files-sidebar">No files uploaded yet</p>
              ) : (
                files.map(file => {
                  const fileTokens = estimateTokens(file.extracted_info);
                  const isSelected = selectedFiles.includes(file.id);
                  const canSelect = isSelected || !wouldExceedLimit(file.id);

                  return (
                    <div
                      key={file.id}
                      className={`sidebar-file-item ${isSelected ? 'selected' : ''} ${!canSelect ? 'disabled' : ''}`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select document ${file.file_name}`}
                        checked={isSelected}
                        onChange={() => toggleFileSelection(file.id)}
                        disabled={!canSelect && !isSelected}
                      />
                      <div
                        className="sidebar-file-info"
                        onClick={() => canSelect && toggleFileSelection(file.id)}
                      >
                        <div className="sidebar-file-name">{file.file_name}</div>
                        <div className="sidebar-file-meta">
                          <span className="sidebar-file-size">
                            {(file.file_size / 1024).toFixed(1)} KB
                          </span>
                          <span className="sidebar-file-tokens">
                            {fileTokens.toLocaleString()} tokens
                          </span>
                          {file.index_truncated && (
                            <span className="sidebar-file-tokens" title="Only the first sections are indexed for semantic search">
                              ⚠ truncated
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="index-file-btn"
                        aria-label={`Index ${file.file_name} for semantic search`}
                        title={
                          indexedIds.includes(file.id)
                            ? 'Indexed for semantic search'
                            : 'Index for semantic search'
                        }
                        disabled={indexingId === file.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleIndexDocument(file.id);
                        }}
                      >
                        {indexingId === file.id
                          ? '…'
                          : indexedIds.includes(file.id)
                            ? '✓'
                            : '⌕'}
                      </button>
                      <button
                        type="button"
                        className="delete-file-btn"
                        aria-label={`Delete document ${file.file_name}`}
                        title="Delete document"
                        onClick={(e) => deleteFile(file.id, e)}
                      >
                        ×
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Token Usage Display */}
            {files.length > 0 && (
              <div className="token-usage-display">
                <div className="token-usage-bar-container">
                  <div
                    className="token-usage-bar"
                    style={{
                      width: `${Math.min((calculateSelectedTokens() / GEMINI_TOKEN_LIMIT) * 100, 100)}%`,
                      backgroundColor: calculateSelectedTokens() > GEMINI_TOKEN_LIMIT * 0.9 ? '#e74c3c' :
                        calculateSelectedTokens() > GEMINI_TOKEN_LIMIT * 0.7 ? '#f39c12' : '#27ae60'
                    }}
                  />
                </div>
                <div className="token-usage-text">
                  <span className="token-current">{calculateSelectedTokens().toLocaleString()}</span>
                  <span className="token-separator">/</span>
                  <span className="token-limit">{GEMINI_TOKEN_LIMIT.toLocaleString()}</span>
                  <span className="token-label">tokens</span>
                </div>
                {calculateSelectedTokens() > GEMINI_TOKEN_LIMIT * 0.9 && (
                  <div className="token-warning">
                    ⚠️ Approaching token limit
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="sidebar-footer">
          <div className="user-info-sidebar">
            <div className="user-email-sidebar">{userEmail}</div>
            <button className="logout-btn-sidebar" onClick={onLogout}>
              Logout
            </button>
          </div>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="chat-main-area">
        <div className="chat-topbar">
          <button
            type="button"
            className="sidebar-toggle"
            aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            ☰
          </button>
          <button
            type="button"
            className="theme-toggle"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title="Toggle theme (Ctrl+Shift+L)"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
          {toast && (
            <div className="toast" role="status" aria-live="polite">
              {toast}
            </div>
          )}
          {selectedFiles.length > 0 && (
            <div className="topbar-info">
              <div className="selected-chips" aria-label="Selected documents">
                {files
                  .filter((file) => selectedFiles.includes(file.id))
                  .map((file) => (
                    <span key={file.id} className="document-chip">
                      <span className="document-chip-name">{file.file_name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${file.file_name} from this chat`}
                        onClick={() => toggleFileSelection(file.id)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                <button
                  type="button"
                  className="clear-selection-btn"
                  onClick={() => setSelectedFiles([])}
                >
                  Clear all
                </button>
              </div>
              <span className="selected-tokens-badge">
                {calculateSelectedTokens().toLocaleString()} / {GEMINI_TOKEN_LIMIT.toLocaleString()} tokens
              </span>
            </div>
          )}
        </div>

        <div className="chat-messages-area">
          {messages.length === 0 ? (
            <div className="chat-empty-state">
              <h1>Ready when you are.</h1>
              <p className="empty-hint">
                {files.length === 0
                  ? 'Upload a PDF, image or text file from the sidebar to get started.'
                  : selectedFiles.length === 0
                    ? 'Select documents from the sidebar, then ask a question. Answers cite the exact sections they came from.'
                    : 'Ask anything about your selected documents. Answers cite the exact sections they came from.'}
              </p>
              <div className="sample-prompts">
                {SAMPLE_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="sample-prompt-btn"
                    onClick={() => sendMessage(prompt)}
                    disabled={loading}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="messages-list">
              {messages.map((msg, idx) => (
                <div key={idx} className={`chat-message ${msg.role}`}>
                  <div className="message-avatar">
                    {msg.role === 'user' ? '👤' : '🤖'}
                  </div>
                  <div className="message-text">
                    {msg.role === 'assistant' ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]} components={safeMarkdownComponents}>
                        {msg.content}
                      </ReactMarkdown>
                      ) : (
                      msg.content
                      )}
                    {msg.role === 'assistant' && msg.citations?.length > 0 && (
                      <div className="citation-list" aria-label="Sources">
                        {msg.citations
                          .filter(
                            (chunk) =>
                              extractCitationNumbers(msg.content).includes(
                                chunk.citation
                              ) || !msg.content
                          )
                          .map((chunk) => (
                            <details key={chunk.citation} className="citation-item">
                              <summary>{formatCitationSource(chunk)}</summary>
                              <p>{chunk.content}</p>
                              {typeof chunk.similarity === 'number' && (
                                <p className="citation-score">
                                  Relevance {(chunk.similarity * 100).toFixed(0)}%
                                </p>
                              )}
                            </details>
                          ))}
                      </div>
                    )}
                    {msg.role === 'assistant' && msg.content && (
                      <div className="message-actions">
                        <button
                          type="button"
                          onClick={() => copyAnswer(msg.content, idx)}
                        >
                          {copiedIndex === idx ? 'Copied ✓' : 'Copy'}
                        </button>
                        {idx === messages.length - 1 && (
                          <button
                            type="button"
                            onClick={regenerateLastAnswer}
                            disabled={loading}
                          >
                            Regenerate
                          </button>
                        )}
                      </div>
                    )}
                    </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {failedQuestion && !loading && (
          <div className="chat-input-area">
            <button
              type="button"
              className="sample-prompt-btn"
              onClick={() => sendMessage(failedQuestion, { regenerate: messages[messages.length - 1]?.role === 'assistant' })}
            >
              Retry last question
            </button>
          </div>
        )}
        <div className="chat-input-area">
          <div className="input-wrapper">
            <textarea
              aria-label="Ask a question about your documents"
              ref={textareaRef}
              value={input}
              onChange={handleInput}
              onKeyPress={handleKeyPress}
              placeholder="Ask me anything about your documents..."
              disabled={loading}
              rows={1}
            />
            {loading ? (
              <button
                type="button"
                aria-label="Stop generating"
                onClick={stopGenerating}
                className="send-btn"
              >
                ■
              </button>
            ) : (
              <button
                type="button"
                aria-label="Send message"
                onClick={() => sendMessage()}
                disabled={!input.trim()}
                className="send-btn"
              >
                ↑
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ChatInterface;
