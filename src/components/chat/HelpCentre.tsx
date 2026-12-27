import { useMemo, useRef, useState, type ReactElement } from 'react';
import { HELP_ARTICLES, HELP_CATEGORIES, searchHelpArticles } from './helpContent';
import { isMacPlatform, shortcutModifierLabel } from '../../hooks/useKeyboardShortcuts';

// Lucide outline icons (ISC), inlined like the rest of the app.
const iconProps = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
  strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
} as const;
const ICONS: Record<string, ReactElement> = {
  lifebuoy: (
    <svg {...iconProps} data-icon="life-buoy">
      <circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="4" />
      <path d="m4.9 4.9 4.2 4.2M14.9 14.9l4.2 4.2M14.9 9.1l4.2-4.2M4.9 19.1l4.2-4.2" />
    </svg>
  ),
  search: (
    <svg {...iconProps} data-icon="search"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
  ),
  x: (
    <svg {...iconProps} data-icon="x"><path d="M6 6l12 12M18 6 6 18" /></svg>
  ),
  upload: (
    <svg {...iconProps} data-icon="cloud-upload">
      <path d="M12 16v-6M9.5 12.5 12 10l2.5 2.5" />
      <path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18.3 11 3.8 3.8 0 0 1 17.5 18Z" />
    </svg>
  ),
  message: (
    <svg {...iconProps} data-icon="message-square">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
    </svg>
  ),
  book: (
    <svg {...iconProps} data-icon="book-open">
      <path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2Z" />
      <path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7Z" />
    </svg>
  ),
  user: (
    <svg {...iconProps} data-icon="user-round">
      <circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  ),
  chevron: (
    <svg {...iconProps} data-icon="chevron-down"><path d="m6 9 6 6 6-6" /></svg>
  ),
  arrow: (
    <svg {...iconProps} data-icon="arrow-right"><path d="M4 12h15M13 6l6 6-6 6" /></svg>
  ),
};

function ShortcutKeys({ keys, label }: { keys: string[]; label: string }) {
  return (
    <span className="help-shortcut-keys" role="img" aria-label={label}>
      {keys.map((key) => (
        <kbd key={key} className="help-kbd">{key}</kbd>
      ))}
    </span>
  );
}

export default function HelpCentre() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const searchRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);

  const searching = query.trim().length > 0;
  const results = useMemo(
    () => searchHelpArticles(query, category),
    [query, category]
  );
  const activeCategory = HELP_CATEGORIES.find((c) => c.id === category) || null;
  const modifier = shortcutModifierLabel(isMacPlatform());

  const clearAll = () => {
    setQuery('');
    setCategory(null);
  };

  const chooseCategory = (id: string) => {
    setCategory(id);
    // Reveal the filtered articles; focus moves to the results
    // heading so keyboard users land on the new content.
    requestAnimationFrame(() => resultsRef.current?.focus());
  };

  const toggleArticle = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const statusText = searching || category
    ? `${results.length} ${results.length === 1 ? 'article' : 'articles'} found${activeCategory ? ` in ${activeCategory.title}` : ''}`
    : `${HELP_ARTICLES.length} help articles`;

  return (
    <section className="help-centre" aria-labelledby="help-heading">
      <div className="help-hero">
        <span className="help-hero-icon" aria-hidden="true">{ICONS.lifebuoy}</span>
        <h1 id="help-heading">How can we help?</h1>
        <p>Learn how to get the most out of DocChat.</p>
        <div className="help-search">
          <span className="help-search-icon" aria-hidden="true">{ICONS.search}</span>
          <label className="sr-only" htmlFor="help-search-input">Search help articles</label>
          <input
            id="help-search-input"
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Search help articles..."
            autoComplete="off"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.preventDefault();
                setQuery('');
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="help-search-clear"
              aria-label="Clear search text"
              onClick={() => {
                setQuery('');
                searchRef.current?.focus();
              }}
            >
              {ICONS.x}
            </button>
          )}
        </div>
      </div>

      {!searching && !category && (
        <div className="help-section">
          <h2>Getting started</h2>
          <div className="help-cards">
            {HELP_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className="help-card"
                aria-label={`${cat.title}: ${cat.description}`}
                onClick={() => chooseCategory(cat.id)}
              >
                <span className="help-card-icon" aria-hidden="true">{ICONS[cat.icon]}</span>
                <span className="help-card-title">{cat.title}</span>
                <span className="help-card-desc">{cat.description}</span>
                <span className="help-card-action">
                  Learn more <span aria-hidden="true">{ICONS.arrow}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="help-section">
        <div className="help-section-head">
          <h2 ref={resultsRef} tabIndex={-1}>
            {activeCategory ? activeCategory.title : 'Frequently asked questions'}
          </h2>
          {(searching || category) && (
            <button type="button" className="help-back" onClick={clearAll}>
              View all help articles
            </button>
          )}
        </div>
        <p className="help-status" role="status" aria-live="polite">{statusText}</p>

        {results.length === 0 ? (
          <div className="help-empty">
            <p className="help-empty-title">No results found</p>
            <p>Try searching with a different keyword.</p>
            <button type="button" className="help-clear-btn" onClick={clearAll}>
              Clear search
            </button>
          </div>
        ) : (
          <div className="help-accordion">
            {results.map((article) => {
              const open = openIds.has(article.id);
              return (
                <div key={article.id} className={`help-item${open ? ' open' : ''}`}>
                  <h3 className="help-item-heading">
                    <button
                      type="button"
                      className="help-item-btn"
                      aria-expanded={open}
                      aria-controls={`help-panel-${article.id}`}
                      id={`help-btn-${article.id}`}
                      onClick={() => toggleArticle(article.id)}
                    >
                      <span>{article.question}</span>
                      <span className="help-chevron" aria-hidden="true">{ICONS.chevron}</span>
                    </button>
                  </h3>
                  <div
                    className="help-panel-wrap"
                    id={`help-panel-${article.id}`}
                    role="region"
                    aria-labelledby={`help-btn-${article.id}`}
                    aria-hidden={!open}
                  >
                    <div className="help-panel-inner">
                      <p>{article.answer}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="help-section">
        <h2>Keyboard shortcuts</h2>
        <ul className="help-shortcuts">
          <li>
            <span className="help-shortcut-text">
              <span className="help-shortcut-name">New chat</span>
              <span className="help-shortcut-desc">Start a fresh conversation</span>
            </span>
            <ShortcutKeys
              keys={[modifier, 'K']}
              label={`New chat shortcut: ${modifier === '⌘' ? 'Command' : modifier} plus K`}
            />
          </li>
          <li>
            <span className="help-shortcut-text">
              <span className="help-shortcut-name">Focus message input</span>
              <span className="help-shortcut-desc">Jump to the message box from anywhere</span>
            </span>
            <ShortcutKeys
              keys={[modifier, '/']}
              label={`Focus message input shortcut: ${modifier === '⌘' ? 'Command' : modifier} plus slash`}
            />
          </li>
        </ul>
      </div>

      <footer className="help-footer">
        DocChat · Your document intelligence workspace
      </footer>
    </section>
  );
}
