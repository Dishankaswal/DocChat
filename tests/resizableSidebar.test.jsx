// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../src/supabaseClient.js', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));
vi.mock('../src/hooks/useDocChat.js', () => ({
  GEMINI_TOKEN_LIMIT: 200000,
  useDocChat: () => ({
    files: [], selectedFiles: [], setSelectedFiles: vi.fn(), messages: [],
    input: '', setInput: vi.fn(), loading: false, initialLoading: false,
    chats: [], currentChatId: null, uploadProgress: '', copiedId: null,
    indexedIds: [], indexingId: null, toast: '', failedQuestion: null,
    selectedTokens: 0, wouldExceedLimit: () => false, newChat: vi.fn(),
    loadChat: vi.fn(), renameChat: vi.fn(), deleteChat: vi.fn(),
    toggleFileSelection: vi.fn(), selectFiles: vi.fn(), downloadFile: vi.fn(),
    filesError: '', refreshFiles: vi.fn(), sendMessage: vi.fn(),
    stopGenerating: vi.fn(), regenerateLastAnswer: vi.fn(), copyAnswer: vi.fn(),
    indexFile: vi.fn(), uploadFile: vi.fn(), retryFile: vi.fn(), deleteFile: vi.fn(),
  }),
}));

import ChatInterface, {
  clampSidebarWidth, sidebarMaxWidth,
} from '../src/components/ChatInterface.jsx';

function renderShell() {
  return render(
    <ChatInterface
      userId="u1" userDisplayName="Dishank Aswal" onLogout={vi.fn()}
      route={{ view: 'home', chatId: null, params: new URLSearchParams() }}
      onNavigate={vi.fn()}
    />
  );
}

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
});
afterEach(() => cleanup());

describe('resizable sidebar', () => {
  it('clamps width to 218-360 and the available viewport', () => {
    expect(clampSidebarWidth(100, 1440)).toBe(218);
    expect(clampSidebarWidth(236, 1440)).toBe(236);
    expect(clampSidebarWidth(999, 1440)).toBe(360);
    expect(sidebarMaxWidth(800)).toBe(320);
    expect(clampSidebarWidth(999, 800)).toBe(320);
    expect(clampSidebarWidth('nope', 1440)).toBe(236);
  });

  it('defaults to 236, drags in real time, clamps and persists', () => {
    const { container } = renderShell();
    const handle = screen.getByRole('separator', { name: 'Resize sidebar' });
    expect(handle.getAttribute('aria-valuemin')).toBe('218');
    expect(handle.getAttribute('aria-valuemax')).toBe('360');
    expect(handle.getAttribute('aria-valuenow')).toBe('236');
    act(() => handle.dispatchEvent(new window.MouseEvent('pointerdown', { clientX: 236, bubbles: true })));
    expect(container.querySelector('.sidebar-resizing')).toBeTruthy();
    act(() => window.dispatchEvent(new window.MouseEvent('pointermove', { clientX: 300 })));
    expect(handle.getAttribute('aria-valuenow')).toBe('300');
    act(() => window.dispatchEvent(new window.MouseEvent('pointermove', { clientX: 999 })));
    expect(handle.getAttribute('aria-valuenow')).toBe('360');
    act(() => window.dispatchEvent(new window.MouseEvent('pointerup')));
    expect(container.querySelector('.sidebar-resizing')).toBeNull();
    expect(localStorage.getItem('docchat-sidebar-width')).toBe('360');
    const aside = container.querySelector('.minimalist-sidebar');
    expect(aside.style.getPropertyValue('--sidebar-expanded-width')).toBe('360px');
  });

  it('keyboard resize with arrows, shift, Home and End; restores after collapse', () => {
    localStorage.setItem('docchat-sidebar-width', '280');
    renderShell();
    const handle = screen.getByRole('separator', { name: 'Resize sidebar' });
    expect(handle.getAttribute('aria-valuenow')).toBe('280');
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(handle.getAttribute('aria-valuenow')).toBe('288');
    fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true });
    expect(handle.getAttribute('aria-valuenow')).toBe('264');
    fireEvent.keyDown(handle, { key: 'Home' });
    expect(handle.getAttribute('aria-valuenow')).toBe('218');
    fireEvent.keyDown(handle, { key: 'End' });
    expect(handle.getAttribute('aria-valuenow')).toBe('360');
    fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true });
    // Collapse hides the handle; expanding restores the chosen width.
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(screen.queryByRole('separator', { name: 'Resize sidebar' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(screen.getByRole('separator', { name: 'Resize sidebar' })
      .getAttribute('aria-valuenow')).toBe('336');
    expect(localStorage.getItem('docchat-sidebar-width')).toBe('336');
  });

  it('toggle uses PanelLeftClose expanded and PanelLeftOpen collapsed, single button', () => {
    const { container } = renderShell();
    const toggle = screen.getByRole('button', { name: 'Collapse sidebar' });
    expect(toggle.querySelector('[data-icon="panel-left-close"]')).toBeTruthy();
    expect(toggle.getAttribute('title')).toBe('Collapse sidebar');
    fireEvent.click(toggle);
    const expand = screen.getByRole('button', { name: 'Expand sidebar' });
    expect(expand.querySelector('[data-icon="panel-left-open"]')).toBeTruthy();
    expect(container.querySelectorAll('.sidebar-topbar-toggle')).toHaveLength(1);
    const svg = expand.querySelector('svg');
    expect(svg.getAttribute('stroke-width')).toBe('1.75');
    expect(svg.innerHTML).toContain('m14 9 3 3-3 3');
  });

  it('css: handle cursor/highlight, no transition or selection while dragging, rail 58', () => {
    const css = readFileSync('src/styles/sidebar.css', 'utf8');
    expect(css).toContain('width: var(--sidebar-expanded-width, 236px)');
    expect(css).toContain('cursor: ew-resize');
    expect(css).toContain('.sidebar-resize-handle:hover::after');
    expect(css).toContain('.sidebar-resize-handle:focus-visible::after');
    expect(css).toContain('user-select: none !important');
    expect(css).toMatch(/\.sidebar-resizing \.minimalist-sidebar \{\s*transition: none;/);
    expect(css).toMatch(/\.minimalist-sidebar\.collapsed \{\s*width: 58px;/);
  });
});
