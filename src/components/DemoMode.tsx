import { useEffect, useRef, useState, type SVGProps } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { extractCitationNumbers, formatCitationSource } from '../../shared/rag.mjs';
import { answerDemoQuestion, DEMO_QUESTIONS, SAMPLE_DOCUMENT, SAMPLE_SECTIONS, type DemoAnswer, type DemoCitation } from '../data/sampleDocument';
import { useCursorRipple } from '../hooks/useCursorRipple';
import { THEME_CHANGE_EVENT, resolvedTheme, setThemePreference } from '../utils/theme';
import '../styles/demo.css';

const ip: SVGProps<SVGSVGElement> = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const I = {
  logo: (<svg {...ip}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>),
  sun: (<svg {...ip}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>),
  moon: (<svg {...ip}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>),
  file: (<svg {...ip}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>),
  wallet: (<svg {...ip}><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" /><path d="M3 5v14a2 2 0 0 0 2 2h16v-5" /><path d="M18 12a2 2 0 0 0 0 4h4v-4Z" /></svg>),
  calendar: (<svg {...ip}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>),
  paw: (<svg {...ip}><circle cx="11" cy="4" r="2" /><circle cx="18" cy="8" r="2" /><circle cx="20" cy="16" r="2" /><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" /></svg>),
  wrench: (<svg {...ip}><path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3 3.7-3.7Z" /></svg>),
  arrow: (<svg {...ip}><path d="M5 12h14M13 6l6 6-6 6" /></svg>),
  send: (<svg {...ip}><path d="M12 19V5M5 12l7-7 7 7" /></svg>),
  x: (<svg {...ip}><path d="M6 6l12 12M18 6 6 18" /></svg>),
  plus: (<svg {...ip}><path d="M12 5v14M5 12h14" /></svg>),
  book: (<svg {...ip}><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2Z" /><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7Z" /></svg>),
  panel: (<svg {...ip}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M15 3v18" /></svg>),
};
const CARDS = [
  { category: 'Rent and payments', icon: I.wallet },
  { category: 'Ending the lease', icon: I.calendar },
  { category: 'Pets', icon: I.paw },
  { category: 'Repairs', icon: I.wrench },
];

interface DemoMessage {
  role: 'user' | 'assistant';
  content: string;
  citations?: DemoCitation[];
}

function Answer({ msg, onCitation }: { msg: DemoMessage; onCitation: (citation: DemoCitation | undefined) => void }) {
  const used = extractCitationNumbers(msg.content);
  const citations = (msg.citations || []).filter((c) => used.includes(c.citation));
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const markdown = msg.content.replace(/\[(\d+)\]/g, (m, n) => (used.includes(Number(n)) ? `[\\[${n}\\]](#citation-${n})` : m));
  return (
    <div className="gd-answer">
      {citations.length > 0 && <p className="gd-analysed">Analysed 1 document</p>}
      <div className="gd-markdown">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
          a: ({ href, children }) => (href?.startsWith('#citation-')
            ? <button type="button" className="gd-citation" aria-label={`View source ${href.slice(10)}`} onClick={() => onCitation(citations.find((c) => c.citation === Number(href.slice(10))))}>{children}</button>
            : <a href={href} target="_blank" rel="noreferrer">{children}</a>),
        }}>{markdown}</ReactMarkdown>
      </div>
      {citations.length > 0 && (
        <div className="gd-sources">
          <button type="button" className="gd-sources-toggle" aria-expanded={sourcesOpen} onClick={() => setSourcesOpen((o) => !o)}>
            Sources ({citations.length}) <span aria-hidden="true">{sourcesOpen ? '⌃' : '⌄'}</span>
          </button>
          {sourcesOpen && citations.map((c) => (
            <button key={c.citation} type="button" className="gd-source-chip" onClick={() => onCitation(c)}>
              [{c.citation}] {formatCitationSource(c)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface DemoModeProps {
  onExit?: () => void;
  onHome?: () => void;
  onSignIn?: () => void;
  onGetStarted?: () => void;
  animateEnter?: boolean;
  focusHeading?: boolean;
}

export default function DemoMode({ onExit, onHome, onSignIn, onGetStarted, animateEnter = false, focusHeading = false }: DemoModeProps) {
  const [messages, setMessages] = useState<DemoMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ question: string } | null>(null);
  const [selected, setSelected] = useState<DemoCitation | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [theme, setTheme] = useState(() => resolvedTheme());
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useCursorRipple(rootRef, 'lp-ripple si-ripple');
  useEffect(() => { if (focusHeading) headingRef.current?.focus({ preventScroll: true }); }, [focusHeading]);
  useEffect(() => {
    const fn = () => setTheme(resolvedTheme());
    window.addEventListener(THEME_CHANGE_EVENT, fn);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, fn);
  }, []);
  useEffect(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [messages, loading]);

  const ask = async (question: string, replaceLast = false) => {
    const q = question.trim();
    if (!q || loading) return;
    const base = replaceLast ? messages.slice(0, -2) : messages;
    const history = base.slice(-4).map((m) => ({ role: m.role, text: m.content.slice(0, 500) }));
    setMessages([...base, { role: 'user', content: q }]);
    setInput(''); setLoading(true); setNotice(null);
    let answer: DemoAnswer;
    try {
      const response = await fetch('/.netlify/functions/gemini', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'demo', question: q, history }),
      });
      if (!response.ok) throw new Error(`Demo request failed (${response.status})`);
      const data: unknown = await response.json();
      const payload = data && typeof data === 'object'
        ? data as { answer?: unknown; citations?: unknown }
        : {};
      if (typeof payload.answer !== 'string' || !payload.answer) throw new Error('Empty demo answer');
      answer = {
        content: payload.answer,
        citations: Array.isArray(payload.citations) ? payload.citations as DemoCitation[] : [],
      };
    } catch {
      answer = answerDemoQuestion(q);
      setNotice({ question: q });
    }
    setMessages((prev) => [...prev, { role: 'assistant', ...answer }]);
    setLoading(false);
  };
  const newChat = () => { setMessages([]); setInput(''); setNotice(null); setSelected(null); };
  const openCitation = (c: DemoCitation | undefined) => { if (c) { setSelected(c); setPanelOpen(true); } };
  const toggleTheme = () => { const next = theme === 'dark' ? 'light' : 'dark'; setThemePreference(next); setTheme(next); };
  const section = selected ? SAMPLE_SECTIONS[selected.chunkIndex] : null;

  return (
    <div className={`gd-page${animateEnter ? ' page-enter' : ''}`} ref={rootRef}>
      <header className="gd-header"><div className="gd-header-inner">
        <button type="button" className="gd-brand" onClick={onHome || onExit} aria-label="DocChat home">
          <span className="gd-logo" aria-hidden="true">{I.logo}</span><span>DocChat</span>
          <span className="gd-demo-tag">Guided demo</span>
        </button>
        <nav className="gd-nav" aria-label="Demo">
          <button type="button" className="gd-nav-link" onClick={onHome || onExit}>Home</button>
          <button type="button" className="gd-theme" aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={theme === 'dark'} onClick={toggleTheme}>{theme === 'dark' ? I.sun : I.moon}</button>
          <button type="button" className="gd-nav-link" onClick={onSignIn}>Sign in</button>
          <button type="button" className="gd-primary" onClick={onGetStarted}>Get started</button>
        </nav>
      </div></header>

      <main className={`gd-main${panelOpen ? '' : ' gd-main-full'}`}>
        <section className="gd-chat" aria-label="Demo chat">
          <div className="gd-toolbar">
            <span className="gd-toolbar-title">Guided demo <span>· No account required</span></span>
            <span className="gd-toolbar-actions">
              {!panelOpen && <button type="button" className="gd-tool-btn" onClick={() => setPanelOpen(true)}>{I.panel} Document</button>}
              <button type="button" className="gd-tool-btn" onClick={newChat}>{I.plus} New chat</button>
            </span>
          </div>
          <div className="gd-messages" ref={listRef} aria-live="polite">
            {messages.length === 0 ? (
              <div className="gd-empty">
                <h1 className="gd-headline page-enter-heading" ref={headingRef} tabIndex={-1}>
                  <span>Explore a document.</span>
                  <span className="gd-headline-accent">Get answers you can verify.</span>
                </h1>
                <p className="gd-empty-sub">Try DocChat with a sample rental agreement. Select a question or ask your own.</p>
                <p className="gd-cards-label">Try a question</p>
                <div className="gd-cards">
                  {DEMO_QUESTIONS.map((q, i) => (
                    <button key={q} type="button" className="gd-card" disabled={loading} onClick={() => ask(q)}>
                      <span className="gd-card-icon" aria-hidden="true">{CARDS[i].icon}</span>
                      <span className="gd-card-text"><strong>{CARDS[i].category}</strong><span>{q}</span></span>
                      <span className="gd-card-arrow" aria-hidden="true">{I.arrow}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : messages.map((msg, i) => (
              <div key={i} className={`gd-message ${msg.role}`}>
                {msg.role === 'user'
                  ? <p className="gd-bubble">{msg.content}</p>
                  : <Answer msg={msg} onCitation={openCitation} />}
              </div>
            ))}
            {loading && <p className="gd-loading"><span className="gd-spinner" aria-hidden="true" /> Analysing sample document…</p>}
            {notice && !loading && (
              <p className="gd-notice" role="status">Live demo is unavailable right now, so this answer came from the sample document locally.
                <button type="button" onClick={() => ask(notice.question, true)}>Retry</button></p>
            )}
          </div>
          <form className="gd-composer-wrap" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
            <div className="gd-composer">
              <span className="gd-attachment">{I.file}<span>{SAMPLE_DOCUMENT.file_name}</span></span>
              <input aria-label="Ask about the sample lease" value={input} onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about the sample lease..." maxLength={500} />
              <span className="gd-doc-indicator">Documents 1/1</span>
              <button type="submit" className="gd-send" disabled={loading || !input.trim()} aria-label="Send demo question">{I.send}</button>
            </div>
            <p className="gd-disclaimer">DocChat can make mistakes. Please review critical information using the cited sources.</p>
          </form>
        </section>

        {panelOpen && (
          <aside className="gd-doc" aria-label={selected ? 'Source preview' : 'Sample document preview'}>
            <div className="gd-doc-head">
              <span className="gd-doc-icon" aria-hidden="true">{I.file}</span>
              <div className="gd-doc-title">
                <p>{SAMPLE_DOCUMENT.file_name}</p>
                <span>{selected ? 'Source preview' : 'Residential lease · Fictional sample · Sydney, NSW'}</span>
              </div>
              <button type="button" className="gd-icon-btn" aria-label="Close document panel" onClick={() => setPanelOpen(false)}>{I.x}</button>
            </div>
            {selected && section ? (
              <div className="gd-source-view">
                <p className="gd-source-label">{I.book} Cited excerpt · [{selected.citation}] {section.heading}</p>
                <h2>{section.heading}</h2>
                <p className="gd-excerpt"><mark>{section.text}</mark></p>
                <button type="button" className="gd-return" onClick={() => setSelected(null)}>Return to sample document</button>
              </div>
            ) : (
              <>
                <div className="gd-doc-body">
                  <h2>Residential Lease Agreement</h2>
                  {SAMPLE_SECTIONS.map((s) => (
                    <div key={s.heading}><h3>{s.heading}</h3><p>{s.text}</p></div>
                  ))}
                </div>
                <ul className="gd-facts">
                  <li><span>Rent</span><strong>AUD 650 / week</strong></li>
                  <li><span>Term</span><strong>Feb 2027 – Jan 2028</strong></li>
                  <li><span>Bond</span><strong>AUD 2,600</strong></li>
                </ul>
                <p className="gd-doc-hint">Ask a question, then select a citation to inspect the supporting excerpt here.</p>
              </>
            )}
          </aside>
        )}
      </main>
    </div>
  );
}
