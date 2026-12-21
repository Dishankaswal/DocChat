import { forwardRef, useLayoutEffect, useState } from 'react';

const MAX_TEXTAREA_HEIGHT = 128;

const Composer = forwardRef(function Composer(
  { input, loading, failedQuestion, onInput, onSend, onStop, onRetry },
  textareaRef
) {
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
    textarea.style.overflowY =
      textarea.scrollHeight > MAX_TEXTAREA_HEIGHT ? 'auto' : 'hidden';
  }, [input, textareaRef]);

  const [expanded, setExpanded] = useState(false);
  const handleInput = (e) => {
    onInput(e.target.value);
  };

  return (
    <>
      {failedQuestion && !loading && (
        <div className="chat-input-area">
          <button
            type="button"
            className="sample-prompt-btn"
            onClick={() => onRetry(failedQuestion)}
          >
            Retry last question
          </button>
        </div>
      )}
      <div className="chat-input-area">
        <div className={`input-wrapper${expanded ? ' expanded' : ''}`}>
          <textarea
            aria-label="Ask a question about your documents"
            ref={textareaRef}
            value={input}
            onChange={handleInput}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder="Ask me anything about your documents..."
            disabled={loading}
            rows={1}
          />
          <button
            type="button"
            className="composer-expand-btn"
            aria-label={expanded ? 'Shrink message box' : 'Expand message box'}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? '⤡' : '⤢'}
          </button>
          {loading ? (
            <button
              type="button"
              aria-label="Stop generating"
              onClick={onStop}
              className="send-btn stop-btn"
            >
              <span className="stop-icon" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Send message"
              onClick={() => onSend()}
              disabled={!input.trim()}
              className="send-btn"
            >
              ↑
            </button>
          )}
        </div>
      </div>
    </>
  );
});

export default Composer;
