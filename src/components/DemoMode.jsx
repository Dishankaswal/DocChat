import { useState } from 'react';
import { buildCitedContext, extractCitationNumbers, formatCitationSource, retrieveLocally, withCitations } from '../../shared/rag.mjs';
import { buildDemoAnswer, DEMO_QUESTIONS, SAMPLE_DOCUMENT } from '../data/sampleDocument';

export default function DemoMode({ onExit }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');

  const ask = (question) => {
    const q = question.trim();
    if (!q) return;
    const cited = withCitations(retrieveLocally(q, [SAMPLE_DOCUMENT], 3));
    void buildCitedContext(cited); // same context builder as the real chat
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: q },
      { role: 'assistant', content: buildDemoAnswer(cited), citations: cited },
    ]);
    setInput('');
  };

  return (
    <div className="demo-mode">
      <header className="demo-header">
        <h1>DocChat guided demo</h1>
        <p>
          No sign-in needed. Ask questions about the sample lease and see
          cited answers, exactly like the real product. Nothing leaves
          your browser.
        </p>
        <button type="button" onClick={onExit}>Back to sign in</button>
      </header>
      <div className="sample-prompts">
        {DEMO_QUESTIONS.map((q) => (
          <button key={q} type="button" className="sample-prompt-btn" onClick={() => ask(q)}>
            {q}
          </button>
        ))}
      </div>
      <div className="messages-list" aria-live="polite">
        {messages.map((msg, i) => (
          <div key={i} className={`chat-message ${msg.role}`}>
            <div className="message-text">
              <p style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</p>
              {msg.citations?.length > 0 && (
                <div className="citation-list" aria-label="Sources">
                  {msg.citations
                    .filter((c) => extractCitationNumbers(msg.content).includes(c.citation))
                    .map((c) => (
                      <details key={c.citation} className="citation-item">
                        <summary>{formatCitationSource(c)}</summary>
                        <p>{c.content}</p>
                      </details>
                    ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <form
        className="input-wrapper"
        onSubmit={(e) => { e.preventDefault(); ask(input); }}
      >
        <input
          aria-label="Ask about the sample lease"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about the sample lease..."
        />
        <button type="submit" className="send-btn" aria-label="Send demo question">↑</button>
      </form>
    </div>
  );
}
