import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type SVGProps } from 'react';
import './LandingPage.css';
import { useCursorRipple } from '../hooks/useCursorRipple';
import AnimatedLogo from './AnimatedLogo';
import { THEME_CHANGE_EVENT, resolvedTheme, setThemePreference } from '../utils/theme';

// Lucide outline icons (ISC), inlined like the rest of the app.
const ip: SVGProps<SVGSVGElement> = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
  strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
};
const I = {
  logo: (<svg {...ip} data-icon="file-text"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>),
  sun: (<svg {...ip} data-icon="sun"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>),
  moon: (<svg {...ip} data-icon="moon"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>),
  menu: (<svg {...ip} data-icon="menu"><path d="M4 6h16M4 12h16M4 18h16" /></svg>),
  x: (<svg {...ip} data-icon="x"><path d="M6 6l12 12M18 6 6 18" /></svg>),
  pen: (<svg {...ip} data-icon="square-pen"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.4 2.6a2.1 2.1 0 1 1 3 3L12 15l-4 1 1-4Z" /></svg>),
  search: (<svg {...ip} data-icon="search"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>),
  folder: (<svg {...ip} data-icon="folder-open"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.2 10H20a2 2 0 0 1 1.9 2.5l-1.5 6a2 2 0 0 1-2 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.7.9l.8 1.2a2 2 0 0 0 1.7.9H20a2 2 0 0 1 2 2v2" /></svg>),
  settings: (<svg {...ip} data-icon="settings"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1z" /></svg>),
  help: (<svg {...ip} data-icon="circle-help"><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>),
  fileSearch: (<svg {...ip} data-icon="file-search"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><circle cx="11.5" cy="14.5" r="2.5" /><path d="m13.3 16.3 1.7 1.7" /></svg>),
  book: (<svg {...ip} data-icon="book-open"><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2Z" /><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7Z" /></svg>),
  files: (<svg {...ip} data-icon="files"><path d="M20 7h-9a2 2 0 0 1-2-2V2" /><path d="M9 2h6l5 5v13a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" /><path d="M3 15H5a2 2 0 0 0 2-2" /></svg>),
  listChecks: (<svg {...ip} data-icon="list-checks"><path d="m3 6 2 2 4-4M3 12l2 2 4-4M3 18l2 2 4-4" /><path d="M13 6h8M13 12h8M13 18h8" /></svg>),
  message: (<svg {...ip} data-icon="message-square"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" /></svg>),
  panelRight: (<svg {...ip} data-icon="panel-right"><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M15 3v18" /></svg>),
  upload: (<svg {...ip} data-icon="cloud-upload"><path d="M12 16v-6M9.5 12.5 12 10l2.5 2.5" /><path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18.3 11 3.8 3.8 0 0 1 17.5 18Z" /></svg>),
  shield: (<svg {...ip} data-icon="shield-check"><path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>),
  chevron: (<svg {...ip} data-icon="chevron-down"><path d="m6 9 6 6 6-6" /></svg>),
  copy: (<svg {...ip} data-icon="copy"><rect width="14" height="14" x="8" y="8" rx="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>),
  check: (<svg {...ip} data-icon="check"><path d="M20 6 9 17l-5-5" /></svg>),
  plus: (<svg {...ip} data-icon="plus"><path d="M12 5v14M5 12h14" /></svg>),
  arrowUp: (<svg {...ip} data-icon="arrow-up"><path d="M12 19V5M5 12l7-7 7 7" /></svg>),
};

type IconName = keyof typeof I;

const FEATURES: [IconName, string, string][] = [
  ['fileSearch', 'Intelligent retrieval', 'Retrieve relevant document sections using semantic search.'],
  ['book', 'Verifiable answers', 'Follow inline citations to supporting document content.'],
  ['files', 'Document management', 'Upload, search, manage and index your files.'],
  ['listChecks', 'Controlled context', 'Choose exactly which documents the AI should use.'],
  ['message', 'Natural conversations', 'Explore your documents through follow-up questions.'],
  ['panelRight', 'Integrated source viewer', 'Inspect supporting content alongside your conversation.'],
];

const STEPS: [string, IconName, string, string][] = [
  ['01', 'upload', 'Upload your documents', 'Add PDFs, images or supported text files.'],
  ['02', 'listChecks', 'Choose your context', 'Select the documents for your conversation.'],
  ['03', 'message', 'Ask questions', 'Get answers using relevant retrieved content.'],
  ['04', 'book', 'Verify the answer', 'Open citations to inspect the supporting sources.'],
];

// Fictional sample tenancy agreement. Answers and excerpts match.
const DEMO = [
  {
    id: 'lease-end',
    question: 'When does my lease end?',
    answer: 'Your lease ends on 31 January 2028, according to Section 3 of your tenancy agreement.',
    sourceTitle: 'Sample Tenancy Agreement.pdf',
    sourceMeta: 'Section 3 · Term',
    excerpt: 'The term of this agreement begins on 1 February 2026 and ends on 31 January 2028, unless it is ended earlier under Section 8.',
  },
  {
    id: 'rent',
    question: 'How much is the monthly rent?',
    answer: 'The monthly rent is $2,400, payable on the first day of each month.',
    sourceTitle: 'Sample Tenancy Agreement.pdf',
    sourceMeta: 'Section 4 · Rent',
    excerpt: 'Rent is $2,400 per month, payable in advance on the first day of each calendar month by bank transfer.',
  },
  {
    id: 'notice',
    question: 'What is the notice period?',
    answer: "Either party must give 30 days' written notice to end the agreement early.",
    sourceTitle: 'Sample Tenancy Agreement.pdf',
    sourceMeta: 'Section 8 · Ending the agreement',
    excerpt: "Either party may end this agreement early by giving the other party at least 30 days' written notice.",
  },
];

const DATA_CARDS: [IconName, string, string][] = [
  ['listChecks', 'You choose the context', 'Select the documents used for each conversation.'],
  ['folder', 'Manage your files', 'View and remove uploaded documents.'],
  ['shield', 'Account and privacy controls', 'Manage your account and available data controls.'],
];

// Answers reuse the verified Help Centre facts.
const FAQS: [string, string][] = [
  ['What is DocChat?', 'DocChat is a document intelligence workspace. Upload your documents, select the ones a conversation should use, ask questions in natural language, and check every answer against its cited sources.'],
  ['Which file formats are supported?', 'PDF, PNG, JPG, JPEG, WebP and GIF files up to 4 MB each, plus TXT, Markdown and CSV files up to 1 MB each. Word documents are not supported, so export them to PDF first.'],
  ['How does DocChat generate answers?', 'DocChat uses retrieval-augmented generation. It searches your selected documents for the most relevant sections, then gives those sections to the language model as context so the answer is grounded in your files. Relevant document text is sent to Google Gemini to answer questions, so please do not upload sensitive documents.'],
  ['Can I chat with multiple documents?', 'Yes. Use the Documents selector in the composer to choose several files for one conversation. Selected documents appear as removable chips, and the selection is kept with the conversation.'],
  ['What does document indexing mean?', 'Indexing splits a document into sections and stores vector embeddings for them, which lets DocChat find relevant passages by meaning rather than exact words. Indexing is optional: a document that is not indexed is still searchable through local text search.'],
  ['How do citations work?', 'Numbers in an answer refer to the sections DocChat retrieved. Expand the Sources section to see them, and select a citation to open the source viewer with the cited excerpt. Citations help you verify an answer; they do not guarantee it is correct.'],
  ['Can I delete my documents and account?', 'Yes. Delete individual documents at any time in My Documents, or delete your whole account in Settings under Data & privacy. Account deletion asks you to type DELETE and re-enter your password, and it cannot be undone.'],
  ['Can I try DocChat without signing in?', 'Yes. The guided demo uses a fictional sample tenancy agreement and needs no account and no uploads.'],
];

function Logo({ size = 28, trigger }: { size?: number; trigger?: 'brand' | 'self' }) {
  return <AnimatedLogo className="lp-logo" style={{ width: size, height: size }} trigger={trigger} />;
}

function SectionHead({ label, title, description }: { label: string; title: string; description: string }) {
  return (
    <div className="lp-section-head" data-reveal>
      <p className="lp-label">{label}</p>
      <h2>{title}</h2>
      <p className="lp-section-desc">{description}</p>
    </div>
  );
}

function WorkspacePreview() {
  return (
    <div className="lp-preview" role="img" aria-label="Preview of the DocChat workspace answering a question about a sample tenancy agreement, with the cited source open beside the conversation">
      <aside className="lp-preview-sidebar" aria-hidden="true">
        <div className="lp-preview-brand"><Logo size={22} /><strong>DocChat</strong></div>
        <span className="lp-preview-nav is-strong">{I.pen} New Chat</span>
        <span className="lp-preview-nav">{I.search} Search Chats</span>
        <span className="lp-preview-nav">{I.folder} My Documents</span>
        <span className="lp-preview-history-label">Today</span>
        <span className="lp-preview-history is-active">Lease end date</span>
        <span className="lp-preview-history">Rent and notice period</span>
        <span className="lp-preview-history">Bond conditions</span>
        <span className="lp-preview-spacer" />
        <span className="lp-preview-nav">{I.settings} Settings</span>
        <span className="lp-preview-nav">{I.help} Help</span>
        <span className="lp-preview-account">
          <span className="lp-preview-avatar">S</span>
          <span className="lp-preview-account-text"><strong>Sample user</strong><small>Personal account</small></span>
        </span>
      </aside>
      <div className="lp-preview-main" aria-hidden="true">
        <div className="lp-preview-user">When does my lease end?</div>
        <p className="lp-preview-analysed">{I.fileSearch} Analysed 1 document</p>
        <p className="lp-preview-answer">
          Your lease ends on <strong>31 January 2028</strong>, according to Section 3 of your
          tenancy agreement. <span className="lp-citation">[1]</span>
        </p>
        <div className="lp-preview-sources">
          <span className="lp-preview-sources-head">Sources (1) {I.chevron}</span>
          <span className="lp-preview-source-chip">{I.logo} Sample Tenancy Agreement.pdf · Section 3</span>
        </div>
        <span className="lp-preview-spacer" />
        <div className="lp-preview-selected">
          <span className="lp-preview-doc-chip">{I.logo} Sample Tenancy Agreement.pdf {I.x}</span>
        </div>
        <div className="lp-preview-composer">
          <span className="lp-preview-composer-plus">{I.plus}</span>
          <span className="lp-preview-composer-placeholder">How can DocChat help you?</span>
          <span className="lp-preview-documents">Documents 1/1</span>
          <span className="lp-preview-send">{I.arrowUp}</span>
        </div>
      </div>
      <aside className="lp-preview-source" aria-hidden="true">
        <div className="lp-preview-source-head">
          <strong>Sample Tenancy Agreement.pdf</strong>
          <span>{I.x}</span>
        </div>
        <p className="lp-preview-source-meta">Section 3 · Term</p>
        <div className="lp-preview-source-page">
          <p><strong>3. Term</strong></p>
          <p>
            The term of this agreement begins on 1 February 2026 and{' '}
            <mark>ends on 31 January 2028</mark>, unless it is ended earlier under Section 8.
          </p>
          <p className="lp-preview-source-faint">Sample document shown for illustration.</p>
        </div>
      </aside>
    </div>
  );
}

function InteractiveDemo() {
  const [selectedId, setSelectedId] = useState(DEMO[0].id);
  const [sourcesOpen, setSourcesOpen] = useState(true);
  const [sourceOpen, setSourceOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const item = DEMO.find((entry) => entry.id === selectedId) || DEMO[0];

  const choose = (id: string) => {
    setSelectedId(id);
    setSourcesOpen(true);
    setSourceOpen(true);
    setCopied(false);
  };

  const copyAnswer = async () => {
    try {
      await navigator.clipboard.writeText(`${item.answer} [1]`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="lp-demo">
      <div className="lp-demo-questions" role="group" aria-label="Example questions">
        {DEMO.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={`lp-demo-question${entry.id === selectedId ? ' is-selected' : ''}`}
            aria-pressed={entry.id === selectedId}
            onClick={() => choose(entry.id)}
          >
            {entry.question}
          </button>
        ))}
        <p className="lp-demo-note">Guided sample demo with predefined answers from a fictional tenancy agreement. No live AI request is made.</p>
      </div>
      <div className="lp-demo-panel">
        <div className="lp-demo-chat">
          <div className="lp-preview-user">{item.question}</div>
          <p className="lp-demo-answer">
            {item.answer}{' '}
            <button
              type="button"
              className="lp-citation lp-citation-button"
              aria-label="Open citation 1 source preview"
              onClick={() => { setSourcesOpen(true); setSourceOpen(true); }}
            >
              [1]
            </button>
          </p>
          <div className="lp-demo-actions">
            <button type="button" className="lp-demo-copy" onClick={copyAnswer}>
              {copied ? I.check : I.copy} {copied ? 'Copied' : 'Copy answer'}
            </button>
            <span role="status" aria-live="polite" className="lp-visually-hidden">
              {copied ? 'Answer copied' : ''}
            </span>
          </div>
          <div className="lp-preview-sources">
            <button
              type="button"
              className="lp-preview-sources-head lp-sources-toggle"
              aria-expanded={sourcesOpen}
              onClick={() => setSourcesOpen((open) => !open)}
            >
              Sources (1) <span className={sourcesOpen ? 'lp-chevron-open' : ''}>{I.chevron}</span>
            </button>
            {sourcesOpen && (
              <button
                type="button"
                className="lp-preview-source-chip lp-source-chip-button"
                onClick={() => setSourceOpen(true)}
              >
                {I.logo} {item.sourceTitle} · {item.sourceMeta}
              </button>
            )}
          </div>
        </div>
        {sourceOpen && (
          <aside className="lp-demo-source" aria-label="Sample source preview">
            <div className="lp-preview-source-head">
              <strong>{item.sourceTitle}</strong>
              <button
                type="button"
                className="lp-icon-button"
                aria-label="Close source preview"
                onClick={() => setSourceOpen(false)}
              >
                {I.x}
              </button>
            </div>
            <p className="lp-preview-source-meta">{item.sourceMeta}</p>
            <div className="lp-preview-source-page">
              <p>{item.excerpt}</p>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function Faq() {
  const [openIndex, setOpenIndex] = useState(0);
  return (
    <div className="lp-faq">
      {FAQS.map(([question, answer], index) => {
        const open = openIndex === index;
        return (
          <div className="lp-faq-item" key={question}>
            <h3>
              <button
                type="button"
                className="lp-faq-button"
                aria-expanded={open}
                aria-controls={`lp-faq-panel-${index}`}
                id={`lp-faq-button-${index}`}
                onClick={() => setOpenIndex(open ? -1 : index)}
              >
                <span>{question}</span>
                <span className={open ? 'lp-chevron-open' : ''} aria-hidden="true">{I.chevron}</span>
              </button>
            </h3>
            <div
              className={`lp-faq-panel${open ? ' is-open' : ''}`}
              id={`lp-faq-panel-${index}`}
              role="region"
              aria-labelledby={`lp-faq-button-${index}`}
              aria-hidden={!open}
            >
              <div className="lp-faq-panel-inner"><p>{answer}</p></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface LandingPageProps {
  onSignIn?: () => void;
  onGetStarted?: () => void;
  onDemo?: () => void;
  animateEnter?: boolean;
  focusHeading?: boolean;
}

function LandingPage({ onSignIn, onGetStarted, onDemo, animateEnter = false, focusHeading = false }: LandingPageProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState(() => resolvedTheme());
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusHeading) headingRef.current?.focus({ preventScroll: true });
  }, [focusHeading]);

  useEffect(() => {
    const onThemeChange = () => setTheme(resolvedTheme());
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  // Blue click ripple, shared with the sign-in page.
  useCursorRipple(rootRef);

  // Scroll reveals: once only, opacity/transform, no replay.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const items = [...root.querySelectorAll('[data-reveal]')];
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof IntersectionObserver === 'undefined') {
      items.forEach((el) => el.classList.add('is-revealed'));
      return undefined;
    }
    root.classList.add('lp-motion-ready');
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
          window.setTimeout(() => { if (entry.target instanceof HTMLElement) entry.target.style.removeProperty('--reveal-delay'); }, 700);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    items.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const toggleTheme = () => {
    // Same shared preference as the app: light by default, explicit
    // dark choice persisted across landing, auth and the app.
    const next = theme === 'dark' ? 'light' : 'dark';
    setThemePreference(next);
    setTheme(next);
  };

  const handleAnchorClick = (event: MouseEvent<HTMLDivElement>) => {
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    if (!link) return;
    const id = link.getAttribute('href')?.slice(1);
    const target = id && document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    setMenuOpen(false);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    window.history.pushState(null, '', `#${id}`);
  };

  const year = new Date().getFullYear();

  return (
    <div className={animateEnter ? 'lp page-enter' : 'lp'} ref={rootRef} onClick={handleAnchorClick}>
      <a className="lp-skip" href="#landing-main">Skip to content</a>
      <header className="lp-nav">
        <div className="lp-nav-inner">
          <a className="lp-brand" href="#top" aria-label="DocChat home">
            <Logo /> <span>DocChat</span>
          </a>
          <nav className="lp-nav-links" aria-label="Landing page">
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#demo">Demo</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="lp-nav-actions">
            <button
              type="button"
              className="lp-icon-button lp-theme-toggle"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={theme === 'dark'}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? I.sun : I.moon}
            </button>
            <button type="button" className="lp-btn lp-btn-ghost lp-nav-signin" onClick={onSignIn}>Sign in</button>
            <button type="button" className="lp-btn lp-btn-primary lp-nav-cta" onClick={onGetStarted}>Get started</button>
            <button
              type="button"
              className="lp-icon-button lp-menu-button"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              aria-controls="lp-mobile-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? I.x : I.menu}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className="lp-mobile-menu" id="lp-mobile-menu" aria-label="Mobile">
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#demo">Demo</a>
            <a href="#faq">FAQ</a>
            <button type="button" className="lp-mobile-signin" onClick={onSignIn}>Sign in</button>
          </nav>
        )}
      </header>

      <main id="landing-main">
        <section className="lp-hero" id="top">
          <div className="lp-container lp-hero-inner">
            <p className="lp-hero-label lp-hero-enter" style={{ '--enter-delay': '0ms' }}>Your document intelligence workspace</p>
            <h1 ref={headingRef} tabIndex={-1} className="page-enter-heading">
              <span className="lp-hero-line" style={{ '--enter-delay': '80ms' }}>Your documents.</span>
              <span className="lp-hero-line" style={{ '--enter-delay': '160ms' }}>Your answers.</span>
              <span className="lp-hero-accent lp-hero-line" style={{ '--enter-delay': '240ms' }}>Backed by sources.</span>
            </h1>
            <p className="lp-hero-desc lp-hero-enter" style={{ '--enter-delay': '320ms' }}>
              Upload your documents, ask questions in natural language, and get answers you can actually verify.
            </p>
            <div className="lp-cta-row lp-hero-enter" style={{ '--enter-delay': '400ms' }}>
              <button type="button" className="lp-btn lp-btn-primary lp-btn-large" onClick={onGetStarted}>
                Get started free
              </button>
              <button type="button" className="lp-btn lp-btn-secondary lp-btn-large" onClick={onDemo}>
                Try the demo
              </button>
            </div>
            <p className="lp-hero-note lp-hero-enter" style={{ '--enter-delay': '440ms' }}>No account required for the demo.</p>
            <div className="lp-preview-wrap lp-hero-enter" style={{ '--enter-delay': '480ms' }}><WorkspacePreview /></div>
            <ul className="lp-capabilities" data-reveal aria-label="Capabilities">
              <li>{I.files}<span>Multiple file formats</span></li>
              <li>{I.book}<span>Source-grounded answers</span></li>
              <li>{I.panelRight}<span>Integrated source viewer</span></li>
            </ul>
          </div>
        </section>

        <section className="lp-section" id="features">
          <div className="lp-container">
            <SectionHead
              label="FEATURES"
              title="Built for clarity. Designed for trust."
              description="Everything you need to turn documents into useful answers."
            />
            <div className="lp-feature-grid">
              {FEATURES.map(([icon, title, text], index) => (
                <article className="lp-card" key={title} data-reveal style={{ '--reveal-delay': `${(index % 3) * 80}ms` }}>
                  <span className="lp-card-icon" aria-hidden="true">{I[icon]}</span>
                  <div className="lp-card-text">
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-section lp-section-alt" id="how-it-works">
          <div className="lp-container">
            <SectionHead
              label="HOW IT WORKS"
              title="From documents to answers."
              description="Four simple steps. No complicated setup."
            />
            <ol className="lp-steps">
              {STEPS.map(([number, icon, title, text], index) => (
                <li className="lp-step" key={number} data-reveal style={{ '--reveal-delay': `${index * 80}ms` }}>
                  <span className="lp-step-number" aria-hidden="true">{number}</span>
                  <span className="lp-card-icon" aria-hidden="true">{I[icon]}</span>
                  <div className="lp-card-text">
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="lp-section" id="demo">
          <div className="lp-container">
            <SectionHead
              label="INTERACTIVE DEMO"
              title="Experience DocChat yourself."
              description="Explore a sample document. No uploads or account needed."
            />
            <div data-reveal><InteractiveDemo /></div>
            <p className="lp-demo-full">
              Want the full guided demo?{' '}
              <button type="button" className="lp-text-button" onClick={onDemo}>Open the demo</button>
            </p>
          </div>
        </section>

        <section className="lp-section lp-section-alt" id="your-data">
          <div className="lp-container">
            <SectionHead
              label="YOUR DATA"
              title="Your documents. Your control."
              description="Understand what DocChat uses and manage your own workspace."
            />
            <div className="lp-data-grid">
              {DATA_CARDS.map(([icon, title, text], index) => (
                <article className="lp-data-card" key={title} data-reveal style={{ '--reveal-delay': `${index * 80}ms` }}>
                  <span className="lp-card-icon" aria-hidden="true">{I[icon]}</span>
                  <div className="lp-card-text">
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </article>
              ))}
            </div>
            <p className="lp-data-note" data-reveal>
              Your documents and chats are stored privately for your account. Relevant document
              text is sent to Google Gemini to answer questions, so please do not upload
              sensitive documents. You can delete a document, or your whole account, at any time.
            </p>
          </div>
        </section>

        <section className="lp-section" id="faq">
          <div className="lp-container lp-container-narrow">
            <SectionHead
              label="FAQ"
              title="Frequently asked questions."
              description="Everything you need to get started with DocChat."
            />
            <div data-reveal><Faq /></div>
          </div>
        </section>

        <section className="lp-final">
          <div className="lp-container lp-final-inner" data-reveal>
            <Logo size={44} trigger="self" />
            <h2>Stop searching. Start understanding.</h2>
            <p>Turn your documents into conversations, insights and answers you can verify.</p>
            <div className="lp-cta-row">
              <button type="button" className="lp-btn lp-btn-primary lp-btn-large" onClick={onGetStarted}>
                Get started free
              </button>
              <button type="button" className="lp-btn lp-btn-secondary lp-btn-large" onClick={onDemo}>
                Try the demo
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-grid">
            <div className="lp-footer-brand">
              <span className="lp-brand"><Logo /> <span>DocChat</span></span>
              <p>Your document intelligence workspace.</p>
            </div>
            <nav aria-label="Product">
              <h3>Product</h3>
              <a href="#features">Features</a>
              <a href="#how-it-works">How it works</a>
              <a href="#demo">Interactive demo</a>
              <button type="button" className="lp-footer-link-button" onClick={onGetStarted}>Get started</button>
            </nav>
            <nav aria-label="Resources">
              <h3>Resources</h3>
              <a href="/app/help">Help Centre</a>
              <a href="https://github.com/Dishankaswal/DocChat" target="_blank" rel="noreferrer">GitHub</a>
            </nav>
          </div>
          <div className="lp-footer-legal">
            <span>© {year} DocChat.</span>
            <span>Built for understanding.</span>
          </div>
          <svg
            className="lp-footer-wordmark"
            viewBox="0 0 1200 210"
            preserveAspectRatio="xMidYMax meet"
            aria-hidden="true"
            focusable="false"
          >
            <text x="600" y="196" textAnchor="middle" textLength="1176" lengthAdjust="spacingAndGlyphs">
              DocChat
            </text>
          </svg>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
