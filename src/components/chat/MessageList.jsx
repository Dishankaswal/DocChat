import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { safeMarkdownComponents } from '../../utils/safeMarkdown.jsx';
import {
  extractCitationNumbers,
  formatCitationSource,
} from '../../../shared/rag.mjs';

export const SAMPLE_PROMPTS = [
  'Summarise the key points of my documents',
  'What dates or deadlines are mentioned?',
  'List the main names, amounts and obligations',
  'What should I pay attention to or follow up on?',
];

function MessageList({
  messages,
  files,
  selectedFiles,
  loading,
  copiedIndex,
  messagesEndRef,
  onSendPrompt,
  onCopy,
  onRegenerate,
  onOpenCitation,
}) {
  if (messages.length === 0) {
    return (
      <div className="chat-empty-state">
        <h1>Ready when you are.</h1>
        <p className="empty-hint">
          {files.length === 0
            ? 'Upload a PDF, image or text file to get started.'
            : selectedFiles.length === 0
              ? 'Select a document from Files, then ask a question. Answers cite the exact sections they came from.'
              : 'Ask anything about your selected documents. Answers cite the exact sections they came from.'}
        </p>
        {selectedFiles.length === 0 && (
          <label htmlFor="composer-attach-input" className="chat-upload-prompt">
            <span aria-hidden="true">⇪</span> Upload a document
          </label>
        )}
        <div className="sample-prompts">
          {SAMPLE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="sample-prompt-btn"
              onClick={() => onSendPrompt(prompt)}
              disabled={loading}
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="messages-list">
      {messages.map((msg, idx) => (
        <div key={idx} className={`chat-message ${msg.role}`}>
          <div className={`message-avatar ${msg.role}`} aria-hidden="true">
            {msg.role === 'user' ? (
              <svg viewBox="0 0 24 24"><path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4 0-7 2-7 4.5V21h14v-2.5C19 16 16 14 12 14z" /></svg>
            ) : (
              <svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm6 1.5V9h4.5zM9.5 13.5h5v2h-5zm0 4h5v2h-5z" /></svg>
            )}
          </div>
          <div className="message-text">
            <div className="message-author">{msg.role === 'user' ? 'You' : 'DocChat'}</div>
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
                      extractCitationNumbers(msg.content).includes(chunk.citation) ||
                      !msg.content
                  )
                  .map((chunk) => (
                    <span key={chunk.citation} className="citation-entry">
                      <button
                        type="button"
                        className="citation-chip"
                        onClick={() => onOpenCitation?.(chunk)}
                        aria-label={`Open source ${formatCitationSource(chunk)} in document viewer`}
                      >
                        <span aria-hidden="true">▤</span>
                        {chunk.fileName || chunk.file_name || 'Document'}
                        {(chunk.pageNumber ?? chunk.page_number)
                          ? ` · Page ${chunk.pageNumber ?? chunk.page_number}`
                          : ` · Section ${(chunk.chunkIndex ?? chunk.chunk_index ?? 0) + 1}`}
                        <span aria-hidden="true">↗</span>
                      </button>
                      <details className="citation-item">
                        <summary>{formatCitationSource(chunk)}</summary>
                        <p>{chunk.content || 'This source was removed when its document was deleted.'}</p>
                        {typeof chunk.similarity === 'number' && (
                          <p className="citation-score">
                            Relevance {(chunk.similarity * 100).toFixed(0)}%
                          </p>
                        )}
                      </details>
                    </span>
                  ))}
              </div>
            )}
            {msg.role === 'assistant' && msg.content && (
              <div className="message-actions">
                <button type="button" onClick={() => onCopy(msg.content, idx)}>
                  {copiedIndex === idx ? 'Copied ✓' : 'Copy'}
                </button>
                {idx === messages.length - 1 && (
                  <button type="button" onClick={onRegenerate} disabled={loading}>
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
  );
}

export default MessageList;
