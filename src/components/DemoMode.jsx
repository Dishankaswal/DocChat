import { useState } from 'react';
import { buildCitedContext, extractCitationNumbers, formatCitationSource, retrieveLocally, withCitations } from '../../shared/rag.mjs';
import { buildDemoAnswer, DEMO_QUESTIONS, SAMPLE_DOCUMENT } from '../data/sampleDocument';

const PREVIEW_LINES = SAMPLE_DOCUMENT.extracted_info
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean)
  .slice(0, 4);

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
        <div className="demo-header-text">
          <p className="demo-eyebrow">Guided demo · no sign-in</p>
          <h1>DocChat guided demo</h1>
          <p className="demo-subtitle">
            Ask questions about the sample lease and see cited answers,
            exactly like the real product. Nothing leaves your browser.
          </p>
          <ul className="demo-badges" aria-label="Demo highlights">
            <li>Runs in your browser</li>
            <li>Cited answers</li>
            <li>Fictional sample document</li>
          </ul>
        </div>
        <button type="button" className="demo-exit-btn" onClick={onExit}>
          Back to sign in
        </button>
      </header>

      <div className="demo-layout">
        <aside className="demo-doc-card" aria-label="Sample document preview">
          <div className="demo-doc-head">
            <span className="demo-doc-icon" aria-hidden="true">📄</span>
            <div>
              <p className="demo-doc-name">{SAMPLE_DOCUMENT.file_name}</p>
              <p className="demo-doc-meta">Residential lease · Sydney, NSW</p>
            </div>
          </div>
          <div className="demo-doc-preview" aria-hidden="true">
            {PREVIEW_LINES.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <p className="demo-doc-fade">Maintenance, pets, ending the lease…</p>
          </div>
          <ul className="demo-doc-facts">
            <li><span>Rent</span><strong>AUD 650 / week</strong></li>
            <li><span>Term</span><strong>Feb 2027 – Jan 2028</strong></li>
            <li><span>Bond</span><strong>AUD 2,600</strong></li>
          </ul>
        </aside>

        <section className="demo-chat-card" aria-label="Demo chat">
          <div className="sample-prompts demo-prompts">
            {DEMO_QUESTIONS.map((q) => (
              <button key={q} type="button" className="sample-prompt-btn" onClick={() => ask(q)}>
                {q}
              </button>
            ))}
          </div>

          <div className="messages-list demo-messages" aria-live="polite">
            {messages.length === 0 && (
              <div className="demo-empty">
                <span className="demo-empty-icon" aria-hidden="true">💬</span>
                <p className="demo-empty-title">Ask the sample lease anything</p>
                <p className="demo-empty-hint">
                  Pick a suggested question above, or type your own below.
                  Every answer cites the exact section it came from.
                </p>
              </div>
            )}
            {messages.map((msg, i) => (
              <div key={i} className={`chat-message demo-message ${msg.role}`}>
                <span className="demo-avatar" aria-hidden="true">
                  {msg.role === 'user' ? 'You' : 'D'}
                </span>
                <div className="message-text demo-bubble">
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
            className="input-wrapper demo-composer"
            onSubmit={(e) => { e.preventDefault(); ask(input); }}
          >
            <input
              aria-label="Ask about the sample lease"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about the sample lease..."
            />
            <button type="submit" className="send-btn demo-send-btn" aria-label="Send demo question">↑</button>
          </form>
        </section>
      </div>
    </div>
  );
}
