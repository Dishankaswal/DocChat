import { forwardRef } from 'react';

const Composer = forwardRef(function Composer(
  { input, loading, failedQuestion, lastRole, onInput, onSend, onStop, onRetry },
  textareaRef
) {
  const handleInput = (e) => {
    onInput(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
    }
  };

  return (
    <>
      {failedQuestion && !loading && (
        <div className="chat-input-area">
          <button
            type="button"
            className="sample-prompt-btn"
            onClick={() => onRetry(failedQuestion, lastRole === 'assistant')}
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
          {loading ? (
            <button
              type="button"
              aria-label="Stop generating"
              onClick={onStop}
              className="send-btn"
            >
              ■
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
