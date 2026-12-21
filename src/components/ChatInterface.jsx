import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useState, useEffect, useRef } from 'react';
import { generateGeminiStream } from '../utils/geminiClient';
import supabase from '../supabaseClient';
import {
  ACCEPTED_FILE_TYPES,
  truncateStoredText,
  validateFile,
} from '../utils/fileValidation';
import { indexDocument, retrieveSources } from '../utils/ragClient';
import {
  isMissingCitationsColumn,
  messageToRow,
  rowToMessage,
} from '../utils/citationPersistence';
import {
  buildCitedContext,
  extractCitationNumbers,
  formatCitationSource,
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
  const [savingChat, setSavingChat] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [indexedIds, setIndexedIds] = useState([]);
  const [indexingId, setIndexingId] = useState(null);
  const [toast, setToast] = useState('');
  const [theme, setTheme] = useState(
    () => localStorage.getItem('docchat-theme') || 'dark'
  );

  const showToast = (text) => {
    setToast(text);
    setTimeout(() => setToast(''), 3500);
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
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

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

  useEffect(() => {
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
      saveCurrentChat();
    }
    // Auto-save is driven by message changes only; including the saver
    // would retrigger saves in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const fetchUserFiles = async () => {
    const { data, error } = await supabase
      .from('file_uploads')
      .select('id, file_name, file_type, file_size, extracted_info, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (!error && data) {
      setFiles(data);
    }
  };

  const fetchUserChats = async () => {
    const { data, error } = await supabase
      .from('chats')
      .select('id, title, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);

    if (!error && data) {
      setChats(data);
    }
  };

  const saveCurrentChat = async () => {
    if (savingChat || messages.length === 0) return;

    setSavingChat(true);
    try {
      let chatId = currentChatId;

      // Create new chat if doesn't exist
      if (!chatId) {
        const title = messages[0]?.content.substring(0, 50) || 'New Chat';
        const { data: newChat, error: chatError } = await supabase
          .from('chats')
          .insert({
            user_id: userId,
            title: title,
            updated_at: new Date().toISOString()
          })
          .select()
          .single();

        if (chatError) throw chatError;
        chatId = newChat.id;
        setCurrentChatId(chatId);

        // Save selected files for this chat
        if (selectedFiles.length > 0) {
          const chatFiles = selectedFiles.map(fileId => ({
            chat_id: chatId,
            file_id: fileId
          }));
          await supabase.from('chat_files').insert(chatFiles);
        }
      } else {
        // Update existing chat timestamp
        await supabase
          .from('chats')
          .update({ updated_at: new Date().toISOString() })
          .eq('id', chatId);
      }

      // Delete old messages and insert new ones
      await supabase.from('chat_messages').delete().eq('chat_id', chatId);

      const chatMessages = messages.map((msg) => messageToRow(chatId, msg));

      const { error: insertError } = await supabase
        .from('chat_messages')
        .insert(chatMessages);
      if (insertError) {
        if (!isMissingCitationsColumn(insertError)) throw insertError;
        // Citations migration not run yet: save without the column so
        // chat history keeps working; sources remain session-only.
        const legacy = chatMessages.map(({ citations, ...rest }) => {
          void citations;
          return rest;
        });
        const { error: legacyError } = await supabase
          .from('chat_messages')
          .insert(legacy);
        if (legacyError) throw legacyError;
      }

      // Refresh chat list
      fetchUserChats();
    } catch (error) {
      console.error('Error saving chat:', error);
    } finally {
      setSavingChat(false);
    }
  };

  const loadChat = async (chatId) => {
    try {
      // Load messages
      let { data: messagesData, error: messagesError } = await supabase
        .from('chat_messages')
        .select('role, content, citations, created_at')
        .eq('chat_id', chatId)
        .order('created_at', { ascending: true })
        .limit(500);

      if (messagesError && isMissingCitationsColumn(messagesError)) {
        ({ data: messagesData, error: messagesError } = await supabase
          .from('chat_messages')
          .select('role, content, created_at')
          .eq('chat_id', chatId)
          .order('created_at', { ascending: true })
          .limit(500));
      }
      if (messagesError) throw messagesError;

      // Load selected files
      const { data: filesData, error: filesError } = await supabase
        .from('chat_files')
        .select('file_id')
        .eq('chat_id', chatId);

      if (filesError) throw filesError;

      setMessages(messagesData.map(rowToMessage));
      setSelectedFiles(filesData.map(f => f.file_id));
      setCurrentChatId(chatId);
    } catch (error) {
      console.error('Error loading chat:', error);
    }
  };

  const deleteChat = async (chatId, e) => {
    e.stopPropagation();
    if (!confirm('Delete this chat?')) return;

    try {
      await supabase.from('chats').delete().eq('id', chatId);

      if (currentChatId === chatId) {
        newChat();
      }

      fetchUserChats();
    } catch (error) {
      console.error('Error deleting chat:', error);
    }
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

    // On regenerate, history excludes both the old answer and the
    // question being re-asked (it is appended again as the prompt).
    const history = regenerate ? messages.slice(0, -2) : messages;

    if (!regenerate) {
      setMessages((prev) => [...prev, { role: 'user', content: question }]);
      setInput('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
    } else {
      // Drop the previous answer; a fresh one streams in its place.
      setMessages((prev) => prev.slice(0, -1));
    }
    setLoading(true);

    try {
      // Grounded retrieval: semantic search when pgvector is enabled,
      // local lexical ranking otherwise. Either way the model only sees
      // the most relevant sections, numbered for citation, instead of
      // whole documents. That keeps prompts small on free tiers.
      const selectedFilesData = files.filter((f) =>
        selectedFiles.includes(f.id)
      );
      let prompt = question;
      let citations = [];

      if (selectedFilesData.length > 0) {
        const { chunks } = await retrieveSources(question, selectedFilesData);
        if (chunks.length > 0) {
          const cited = buildCitedContext(chunks);
          citations = cited.cited;
          prompt = `${cited.context}

Question: ${question}`;
        } else {
          // No section matched; fall back to document summaries so the
          // assistant can still orient the user honestly.
          const summaries = selectedFilesData
            .map(
              (file) =>
                `File: ${file.file_name}
${(file.extracted_info || '').slice(0, 4000)}`
            )
            .join('\n\n');
          prompt = `Context from uploaded files:

${summaries}

User question: ${question}`;
        }
      }

      const contents = [
        ...history
          .filter((msg) => msg.content?.trim())
          .slice(-20)
          .map((msg) => ({
            role: msg.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: msg.content }],
          })),
        { role: 'user', parts: [{ text: prompt }] },
      ];

      const response = generateGeminiStream(contents);
      let fullText = '';
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: '', citations },
      ]);

      for await (const chunk of response) {
        fullText += chunk.text;
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { ...next[next.length - 1], content: fullText };
          return next;
        });
      }
    } catch (error) {
      console.error('Error:', error);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Error: ' + error.message },
      ]);
    } finally {
      setLoading(false);
    }
  };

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
      setUploadProgress(
        `✓ Indexed ${result.chunks} sections for semantic search`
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
  const parts = [];

  if (fileData.type === 'image' || fileData.type === 'pdf') {
    const promptText = fileData.type === 'image'
      ? 'Analyze this image and extract all relevant information including: objects, text, people, locations, dates, and any other important details. Provide a comprehensive structured summary.'
      : 'Analyze this PDF document thoroughly and extract ALL information including: main topics, key points, important dates, names, locations, data, tables, and any other relevant details. Provide a comprehensive structured summary of the ENTIRE document.';

    parts.push({ text: promptText });

    const base64Data = fileData.base64.split(',')[1];

    parts.push({
      inlineData: {
        mimeType: fileData.mimeType,
        data: base64Data
      }
    });

    const contents = [{
      role: 'user',
      parts: parts
    }];

    const response = generateGeminiStream(contents);

    let fullText = '';

    for await (const chunk of response) {
      fullText += chunk.text;
    }

    return fullText;

  } else {
    // For text documents, store the full content directly
    const contentPreview = fileData.content.substring(0, 10000);

    const prompt = `Provide a brief summary (2-3 sentences) of this document:\n\n${contentPreview}`;

    parts.push({ text: prompt });

    const contents = [{
      role: 'user',
      parts: parts
    }];

    const response = generateGeminiStream(contents);

    let summary = '';

    for await (const chunk of response) {
      summary += chunk.text;
    }

    // Return summary + full content
    return `SUMMARY:\n${summary}\n\n---\n\nFULL CONTENT:\n${fileData.content}`;
  }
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

    try {
      await supabase.from('file_uploads').delete().eq('id', fileId);
      setSelectedFiles(prev => prev.filter(id => id !== fileId));
      fetchUserFiles();
    } catch (error) {
      console.error('Error deleting file:', error);
    }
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
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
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
            <button
              type="button"
              aria-label="Send message"
              onClick={() => sendMessage()}
              disabled={loading || !input.trim()}
              className="send-btn"
            >
              {loading ? '⋯' : '↑'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ChatInterface;
