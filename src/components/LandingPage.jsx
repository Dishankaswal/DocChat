import { useEffect, useRef } from 'react';
import './LandingPage.css';

const FEATURES = [
  ['📌', 'Answers you can check', 'Every answer points back to the page and section it came from, so you can verify it in seconds.'],
  ['🔎', 'Search by meaning', 'Ask in your own words. Semantic search finds the relevant passages, even when wording differs.'],
  ['🗂️', 'Many documents, one chat', 'Select several files and ask across all of them, including leases, papers, reports and notes together.'],
  ['🔐', 'Private by design', 'Your files live in a private bucket only your account can open, protected by row-level security.'],
  ['⚡', 'No sign-in demo', 'Try a guided sample document first. See cited answers working before you create an account.'],
  ['✨', 'Made for everyday use', 'Keyboard shortcuts, saved chats and citations that stay with your history.'],
];

const USE_CASES = [
  ['🎓', 'Students', 'Turn lecture notes and research papers into clear answers with sources for revision.'],
  ['🏠', 'Leases & contracts', 'Find dates, notice periods, amounts and obligations without reading every clause.'],
  ['💼', 'Work documents', 'Summarise reports and policies, then jump straight to the passage behind each point.'],
  ['🧾', 'Personal paperwork', 'Keep track of deadlines and details across the documents that matter to you.'],
  ['⚖️', 'Lawyers', 'Search case files and agreements faster, then check every answer against the cited clause.'],
  ['📊', 'Consultants', 'Read client reports and proposals quickly, pulling out key findings with their sources.'],
];

const FAQS = [
  ['What files can I upload?', 'PDFs, images and text-based files such as TXT, Markdown and CSV, up to 4 MB each on the free tier.'],
  ['How do citations work?', 'DocChat splits documents into sections, searches them by meaning, and shows the page and section behind each answer.'],
  ['Can I try it without an account?', 'Yes. The guided demo uses a sample lease and needs no sign-in.'],
  ['Is it safe for sensitive documents?', 'Your account is private, but answers use a free AI service. Please do not upload highly sensitive or confidential documents.'],
  ['Can I delete my data?', 'Yes. Delete individual documents at any time, or delete your whole account from the sidebar.'],
];

function LandingPage({ onSignIn, onGetStarted, onDemo }) {
  const rootRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const revealItems = root.querySelectorAll('[data-reveal]');
    if (reduced || !('IntersectionObserver' in window)) {
      revealItems.forEach((item) => item.classList.add('is-visible'));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
    );
    revealItems.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  const handleAnchorClick = (event) => {
    const link = event.target.closest?.('a[href^="#"]');
    if (!link) return;
    const id = link.getAttribute('href')?.slice(1);
    const target = id && document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    window.history.replaceState(null, '', `#${id}`);
  };

  return (
    <div className="landing" ref={rootRef} onClick={handleAnchorClick}>
      <a className="landing-skip" href="#landing-main">Skip to content</a>
      <header className="landing-nav">
        <a className="landing-brand" href="#top" aria-label="DocChat home">
          <span aria-hidden="true">📄</span> DocChat
        </a>
        <nav className="landing-links" aria-label="Landing page">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <a href="#demo">Demo</a>
          <a href="#privacy">Privacy</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="landing-nav-actions">
          <button type="button" className="landing-btn landing-btn-ghost" onClick={onSignIn}>Sign in</button>
          <button type="button" className="landing-btn landing-btn-light" onClick={onGetStarted}>Get started</button>
        </div>
      </header>

      <main id="landing-main">
        <section className="landing-hero" id="top">
          <div className="landing-hero-copy">
            <p className="landing-eyebrow"><i aria-hidden="true" /> AI document assistant with cited answers</p>
            <h1>Chat with your documents.<br /><span>Get answers with sources.</span></h1>
            <p className="landing-lede">
              Upload a document, ask in plain English, and see exactly which
              page and section every answer came from. No more scrolling
              through long files hunting for one detail.
            </p>
            <div className="landing-cta landing-cta-left">
              <button type="button" className="landing-btn landing-btn-violet landing-btn-large" onClick={onGetStarted}>
                Get started free
              </button>
              <button type="button" className="landing-btn landing-btn-outline-dark landing-btn-large" onClick={onDemo}>
                Try the guided demo
              </button>
            </div>
            <p className="landing-hero-note">No sign-in needed for the demo · Free to use · Delete your data anytime</p>
          </div>

          <div className="landing-mock" aria-label="Example cited answer">
            <div className="landing-mock-bar" aria-hidden="true">
              <i /><i /><i /><span>docchat · Sample Lease.pdf</span><em>indexed ✓</em>
            </div>
            <div className="landing-mock-body">
              <p className="landing-mock-prompt"><span aria-hidden="true">›</span> When does my lease end, and how much notice do I need to leave early?</p>
              <div className="landing-answer">
                <p>Your lease ends on <strong>31 January 2028</strong>. To end it early, either side must give <strong>28 days’ written notice</strong>. <sup>[1]</sup></p>
                <div className="landing-citation">
                  <strong>[1] Sample Lease, page 2, section 3</strong>
                  <span>“Either party may end this lease early by giving 28 days’ written notice…”</span>
                  <em>Relevance 94% · Open source passage</em>
                </div>
              </div>
              <div className="landing-typing" aria-hidden="true"><i /><i /><i /></div>
            </div>
          </div>
        </section>

        <section data-reveal className="landing-proof" aria-label="Highlights">
          <p>Built for people who read documents for a living, and everyone who would rather not.</p>
          <div className="landing-proof-grid">
            <article><strong>Page citations</strong><span>Every answer links to its source passage.</span></article>
            <article><strong>Semantic search</strong><span>Finds meaning, not just exact keywords.</span></article>
            <article><strong>Private storage</strong><span>Only your account can open your files.</span></article>
            <article><strong>Guided demo</strong><span>Try it first, with no account needed.</span></article>
          </div>
        </section>

        <section data-reveal className="landing-section" id="how">
          <p className="landing-kicker">How it works</p>
          <h2>From document to answer in four steps</h2>
          <ol className="landing-steps">
            <li><b>1</b><strong>Upload</strong><span>Add a PDF, image or text file.</span></li>
            <li><b>2</b><strong>We index it</strong><span>Sections are prepared for semantic search.</span></li>
            <li><b>3</b><strong>Ask anything</strong><span>Use plain English, just like a conversation.</span></li>
            <li><b>4</b><strong>Verify the source</strong><span>Open the cited page and section.</span></li>
          </ol>
        </section>

        <section data-reveal className="landing-section landing-section-alt" id="features">
          <p className="landing-kicker">Features</p>
          <h2>Built to make documents easier to trust</h2>
          <div className="landing-grid">
            {FEATURES.map(([icon, title, text], index) => (
              <article data-reveal className="landing-card" key={title} style={{ '--reveal-delay': `${index * 70}ms` }}>
                <span aria-hidden="true">{icon}</span><h3>{title}</h3><p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section data-reveal className="landing-section landing-demo" id="demo">
          <div>
            <p className="landing-kicker">Guided demo</p>
            <h2>See it work on a sample lease</h2>
            <p>Ask about rent, dates, pets or ending the lease. The demo answers from the sample document and shows its sources. No account is required.</p>
            <button type="button" className="landing-btn landing-btn-primary landing-btn-large" onClick={onDemo}>Open the demo</button>
          </div>
          <div className="landing-demo-card" aria-hidden="true">
            <span>🏠 Sample Lease</span>
            <p>“How much is the rent each week?”</p>
            <strong>$650 per week [1]</strong>
            <small>Page 1 · Term and rent · Relevance 97%</small>
          </div>
        </section>

        <section data-reveal className="landing-section landing-section-alt">
          <p className="landing-kicker">Use cases</p>
          <h2>Useful wherever documents pile up</h2>
          <div className="landing-grid landing-grid-six">
            {USE_CASES.map(([icon, title, text], index) => (
              <article data-reveal className="landing-card" key={title} style={{ '--reveal-delay': `${index * 70}ms` }}>
                <span aria-hidden="true">{icon}</span><h3>{title}</h3><p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section data-reveal className="landing-section landing-privacy" id="privacy">
          <p className="landing-kicker">Privacy</p>
          <h2>Privacy, in plain English</h2>
          <ul>
            <li>Your documents and chats are stored privately, and only your account can access them.</li>
            <li>Relevant document text is sent to Google Gemini to answer questions. This uses a free service, so please don’t upload sensitive documents.</li>
            <li>You can delete a document, or your whole account, at any time.</li>
          </ul>
          <div className="landing-security-grid">
            <article><span aria-hidden="true">🔐</span><h3>Private by default</h3><p>Files sit in a private bucket, guarded by row-level security on every table.</p></article>
            <article><span aria-hidden="true">🛡️</span><h3>Protected sign in</h3><p>Captcha checks, strong passwords and secure sessions keep accounts safe.</p></article>
            <article><span aria-hidden="true">🧹</span><h3>You stay in control</h3><p>Delete a document and its stored original, or remove your whole account.</p></article>
          </div>
        </section>

        <section data-reveal className="landing-section landing-section-alt" id="faq">
          <p className="landing-kicker">FAQ</p>
          <h2>Common questions</h2>
          <div className="landing-faq">
            {FAQS.map(([question, answer]) => (
              <details key={question}><summary>{question}</summary><p>{answer}</p></details>
            ))}
          </div>
        </section>

        <section data-reveal className="landing-final">
          <h2>Ready to ask your documents?</h2>
          <p>Start with the demo, or create a free account and upload your first file.</p>
          <div className="landing-cta">
            <button type="button" className="landing-btn landing-btn-violet landing-btn-large" onClick={onGetStarted}>Get started free</button>
            <button type="button" className="landing-btn landing-btn-outline-dark landing-btn-large" onClick={onDemo}>Try the demo</button>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-brand">
          <strong>📄 DocChat</strong>
          <p>Chat with your documents and check every answer against its source.</p>
          <span>Built by Dishank Aswal</span>
        </div>
        <nav aria-label="Product">
          <h3>Product</h3>
          <a href="#features">Features</a><a href="#how">How it works</a><a href="#demo">Demo</a>
        </nav>
        <nav aria-label="Resources">
          <h3>Resources</h3>
          <a href="#privacy">Privacy</a><a href="#faq">FAQ</a>
          <a href="https://github.com/Dishankaswal/DocChat" target="_blank" rel="noreferrer">GitHub</a>
        </nav>
        <div className="landing-footer-actions">
          <h3>Get started</h3>
          <button type="button" className="landing-btn landing-btn-violet" onClick={onGetStarted}>Create free account</button>
          <button type="button" className="landing-btn landing-btn-ghost" onClick={onSignIn}>Sign in to DocChat</button>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
