// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authState = vi.hoisted(() => ({ session: null as { user: { id: string; email: string; user_metadata: { full_name: string } } } | null }));

vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      getSession: async () => ({ data: { session: authState.session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn(async () => {}),
    },
  },
}));

// Session gate: register resolves active so the workspace opens.
vi.mock('../src/utils/sessionLimit.ts', () => ({
  getCachedSessions: () => null,
  prefetchSessions: (client: { list: () => unknown }) => client.list(),
  invalidateSessionsCache: () => {},
  createSessionLimit: () => ({
    register: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    heartbeat: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    list: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    release: async () => ({ status: 'released', sessions: [], maxSessions: 2 }),
    revoke: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    revokeOthers: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
  }),
  decodeOwnSessionId: () => 'test-session',
  startSessionHeartbeat: () => () => {},
}));
vi.mock('../src/data/docchatRepository.ts', () => ({
  docChatRepository: {
    fetchFiles: async () => [{
      id: 'f1', file_name: 'lease.pdf', file_type: 'application/pdf',
      file_size: 2048, token_estimate: 120, page_count: 4,
      indexed_at: '2026-12-21', ingestion_status: 'ready', storage_path: null,
    }],
    fetchChats: async () => [
      { id: 'c0', title: 'Older chat', updated_at: '2026-12-20' },
      { id: 'c1', title: 'Lease questions', updated_at: '2026-12-21' },
    ],
    loadChat: async () => ({
      messages: [{ role: 'user', content: 'When does it end?' }],
      selectedFiles: ['f1'],
    }),
    saveChat: async () => 'c1',
  },
  blankCitationsForDocument: <T,>(messages: T) => messages,
  fileTokenEstimate: () => 120,
}));

import App from '../src/App.tsx';
import HelpCentre from '../src/components/chat/HelpCentre.tsx';
import { HELP_ARTICLES, searchHelpArticles } from '../src/components/chat/helpContent.ts';
import { isMacPlatform } from '../src/hooks/useKeyboardShortcuts.ts';

const session = {
  user: { id: 'u1', email: 'dishank@example.com', user_metadata: { full_name: 'Dishank Aswal' } },
};

beforeEach(() => {
  authState.session = session;
  window.scrollTo = vi.fn();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => cleanup());

const shortcut = (key: string, opts: Record<string, unknown> = {}) =>
  fireEvent.keyDown(window, { key, metaKey: true, ...opts });

describe('help centre content and search', () => {
  it('renders hero, cards, faq, shortcuts and footer without fake links', () => {
    render(<HelpCentre />);
    expect(screen.getByRole('heading', { name: 'How can we help?' })).toBeTruthy();
    expect(screen.getByText('Learn how to get the most out of DocChat.')).toBeTruthy();
    for (const title of ['Upload documents', 'Chat with documents', 'Citations & sources', 'Account & preferences']) {
      expect(screen.getByRole('button', { name: new RegExp(title) })).toBeTruthy();
    }
    expect(screen.getByRole('heading', { name: 'Frequently asked questions' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeTruthy();
    expect(screen.getByText('DocChat · Your document intelligence workspace')).toBeTruthy();
    expect(document.querySelectorAll('kbd.help-kbd')).toHaveLength(4);
    expect(screen.queryByText(/Knowledge/)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('search is case-insensitive, trims, clears and shows empty state', () => {
    render(<HelpCentre />);
    const input = screen.getByLabelText<HTMLInputElement>('Search help articles');
    fireEvent.change(input, { target: { value: '  INDEXING  ' } });
    expect(screen.getByRole('button', { name: /What does document indexing mean/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /How do I delete my account/ })).toBeNull();
    expect(screen.getByRole('status').textContent).toMatch(/articles? found/);
    fireEvent.change(input, { target: { value: 'zzzznope' } });
    expect(screen.getByText('No results found')).toBeTruthy();
    expect(screen.getByText('Try searching with a different keyword.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByRole('heading', { name: 'Getting started' })).toBeTruthy();
    expect(input.value).toBe('');
  });

  it('category cards filter articles and view-all returns', () => {
    render(<HelpCentre />);
    fireEvent.click(screen.getByRole('button', { name: /Citations & sources/ }));
    expect(screen.getByRole('button', { name: /How do citations and sources work/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Which file formats/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'View all help articles' }));
    expect(screen.getByRole('button', { name: /Which file formats/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Getting started' })).toBeTruthy();
  });

  it('accordion toggles with aria-expanded', () => {
    render(<HelpCentre />);
    const btn = screen.getByRole('button', { name: /Which file formats are supported/ });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/up to 4 MB each/)).toBeTruthy();
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('article facts are verified and copy has no em dashes', () => {
    const all = HELP_ARTICLES.map((a) => `${a.question} ${a.answer}`).join(' ');
    expect(all).not.toContain('—');
    expect(all).toMatch(/200,000 tokens/);
    expect(all).toMatch(/not a monthly allowance/);
    expect(all).toMatch(/Indexing is optional/);
    expect(all).toMatch(/do not guarantee/);
    expect(all).toMatch(/type DELETE and re-enter your password/);
    expect(searchHelpArticles('TOKEN limit').map((a) => a.id)).toContain('document-context-limit');
    expect(searchHelpArticles('', 'account')).toHaveLength(3);
  });

  it('detects mac vs windows modifier', () => {
    expect(isMacPlatform({ platform: 'MacIntel', userAgent: '' })).toBe(true);
    expect(isMacPlatform({ platform: 'Win32', userAgent: '' })).toBe(false);
    expect(isMacPlatform({ platform: '', userAgent: '' })).toBeNull();
  });

  it('help css uses approved layout, tokens and responsive rules', () => {
    const css = readFileSync('src/styles/help.css', 'utf8');
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    expect(css).toContain('max-width: 920px');
    expect(css).toContain('max-width: 464px');
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(css).toContain('@media (max-width: 640px)');
    expect(css).toContain('grid-template-columns: minmax(0, 1fr)');
    expect(css).toContain('min-height: 47px');
    expect(css).toContain('height: 28px');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).toContain('overflow-y: auto');
    expect(css).not.toMatch(/#[0-9a-fA-F]{6}/);
    expect(tokens).toContain('--help-card: #151515');
    expect(tokens).toContain('--kbd-surface: #FAFAFA');
    expect(tokens).toContain('--kbd-surface: #202020');
  });
});

describe('functional keyboard shortcuts', () => {
  it('help route keeps chat history visible', async () => {
    window.history.replaceState(null, '', '/app/help');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'How can we help?' }, { timeout: 5000 })
    ).toBeTruthy();
    expect(await screen.findByText('Lease questions')).toBeTruthy();
  });

  it('Cmd+K from help starts new chat, focuses composer, keeps history', async () => {
    window.history.replaceState(null, '', '/app/help');
    render(<App />);
    await screen.findByRole('heading', { name: 'How can we help?' });
    shortcut('k');
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
    const box = await screen.findByPlaceholderText('How can DocChat help you?');
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect(await screen.findByText('Lease questions')).toBeTruthy();
  });

  it('Cmd+/ from documents returns to most recent chat preserving draft and selection', async () => {
    window.history.replaceState(null, '', '/app/chat/c1');
    render(<App />);
    const box = await screen.findByPlaceholderText('How can DocChat help you?');
    await screen.findByText('When does it end?');
    fireEvent.change(box, { target: { value: 'my draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'My documents' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app/documents'));
    shortcut('/');
    await waitFor(() => expect(window.location.pathname).toBe('/app/chat/c1'));
    const box2 = await screen.findByPlaceholderText<HTMLInputElement>('How can DocChat help you?');
    await waitFor(() => expect(document.activeElement).toBe(box2));
    expect(box2.value).toBe('my draft');
    await waitFor(() =>
      expect(screen.getByLabelText('Remove lease.pdf from selection')).toBeTruthy()
    );
  });

  it('Cmd+/ from direct-loaded help returns to most recent chat and focuses composer', async () => {
    window.history.replaceState(null, '', '/app/help');
    render(<App />);
    await screen.findByRole('heading', { name: 'How can we help?' });
    await waitFor(() => expect(screen.getByText('Lease questions')).toBeTruthy());
    shortcut('/');
    await waitFor(() => expect(window.location.pathname).toBe('/app/chat/c1'));
    const box = await screen.findByPlaceholderText('How can DocChat help you?');
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect(await screen.findByText('When does it end?')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByLabelText('Remove lease.pdf from selection')).toBeTruthy()
    );
  });

  it('Ctrl+/ from settings tabs and help returns to most recent chat', async () => {
    for (const path of ['/app/settings', '/app/settings?tab=account', '/app/settings?tab=privacy', '/app/help']) {
      window.history.replaceState(null, '', path);
      const { unmount } = render(<App />);
      await waitFor(() => expect(screen.getByText('Lease questions')).toBeTruthy());
      fireEvent.keyDown(window, { key: '/', ctrlKey: true });
      await waitFor(() => expect(window.location.pathname).toBe('/app/chat/c1'));
      const box = await screen.findByPlaceholderText('How can DocChat help you?');
      await waitFor(() => expect(document.activeElement).toBe(box));
      unmount();
    }
  });

  it('shortcuts work collapsed and with viewer open; repeat and IME ignored', async () => {
    window.history.replaceState(null, '', '/app/chat/c1?document=f1');
    render(<App />);
    await screen.findByText('When does it end?');
    shortcut('/', { repeat: true });
    expect(document.activeElement?.getAttribute?.('placeholder')).not.toBe('How can DocChat help you?');
    shortcut('/');
    const box = screen.getByPlaceholderText('How can DocChat help you?');
    await waitFor(() => expect(document.activeElement).toBe(box));
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    shortcut('k');
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
    await waitFor(() => expect(document.activeElement).toBe(box));
  });

  it('shortcuts do not fire inside delete account dialog', async () => {
    window.history.replaceState(null, '', '/app/settings?tab=privacy');
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
    expect(await screen.findByRole('alertdialog')).toBeTruthy();
    shortcut('k');
    shortcut('/');
    expect(window.location.pathname).toBe('/app/settings');
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });

  it('back and forward still work after shortcut navigation', async () => {
    window.history.replaceState(null, '', '/app/help');
    render(<App />);
    await screen.findByRole('heading', { name: 'How can we help?' });
    shortcut('k');
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
    window.history.back();
    await waitFor(() => expect(window.location.pathname).toBe('/app/help'));
    window.history.forward();
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
  });
});
