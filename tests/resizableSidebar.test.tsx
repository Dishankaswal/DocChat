// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../src/supabaseClient.ts', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));
vi.mock('../src/hooks/useDocChat.ts', () => ({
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
} from '../src/components/ChatInterface.tsx';
import { sidebarTypeScale } from '../src/components/chat/Sidebar.tsx';
import { must } from './helpers/dom.ts';

function renderShell() {
  return render(
    <ChatInterface
      userId="u1" userDisplayName="Dishank Aswal" onLogout={vi.fn()}
      route={{ name: 'app', path: '/app', hash: '', view: 'home', chatId: null, params: new URLSearchParams() }}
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
    const aside = must(container.querySelector<HTMLElement>('.minimalist-sidebar'));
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
    const svg = must(expand.querySelector('svg'));
    expect(svg.getAttribute('stroke-width')).toBe('1.75');
    expect(svg.innerHTML).toContain('m14 9 3 3-3 3');
  });

  it('type scale is 1 at 236, 1.1 at 360, linear and clamped', () => {
    expect(sidebarTypeScale(218)).toBe(1);
    expect(sidebarTypeScale(236)).toBe(1);
    expect(sidebarTypeScale(298)).toBe(1.05);
    expect(sidebarTypeScale(360)).toBe(1.1);
    expect(sidebarTypeScale(999)).toBe(1.1);
    expect(sidebarTypeScale(Number.NaN)).toBe(1);
    // Monotonic with no jumps across the range.
    let previous = 1;
    for (let width = 237; width <= 360; width += 1) {
      const scale = sidebarTypeScale(width);
      expect(scale).toBeGreaterThanOrEqual(previous);
      expect(scale - previous).toBeLessThan(0.001);
      previous = scale;
    }
  });

  it('typography scale follows drag, persists, restores on narrow and collapse', () => {
    const { container } = renderShell();
    const aside = must(container.querySelector<HTMLElement>('.minimalist-sidebar'));
    const scale = () => aside.style.getPropertyValue('--sidebar-type-scale');
    expect(scale()).toBe('1');
    const handle = screen.getByRole('separator', { name: 'Resize sidebar' });
    act(() => handle.dispatchEvent(new window.MouseEvent('pointerdown', { clientX: 236, bubbles: true })));
    act(() => window.dispatchEvent(new window.MouseEvent('pointermove', { clientX: 298 })));
    expect(scale()).toBe('1.05');
    act(() => window.dispatchEvent(new window.MouseEvent('pointermove', { clientX: 999 })));
    expect(scale()).toBe('1.1');
    act(() => window.dispatchEvent(new window.MouseEvent('pointerup')));
    expect(localStorage.getItem('docchat-sidebar-width')).toBe('360');
    // Narrowing restores the original typography.
    fireEvent.keyDown(handle, { key: 'Home' });
    expect(scale()).toBe('1');
    fireEvent.keyDown(handle, { key: 'End' });
    expect(scale()).toBe('1.1');
    // Collapsed rail is unchanged; expanding restores the scale.
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(aside.style.getPropertyValue('--sidebar-type-scale')).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(aside.style.getPropertyValue('--sidebar-type-scale')).toBe('1.1');
  });

  it('css: scaled nav/history type, line height, icons and spacing, sidebar only', () => {
    const css = readFileSync('src/styles/sidebar.css', 'utf8');
    expect(css).toContain('font-size: calc(13px * var(--sidebar-type-scale, 1))');
    expect(css).toContain('font-size: calc(12px * var(--sidebar-type-scale, 1))');
    expect(css).toContain('line-height: calc(19.5px * var(--sidebar-type-scale, 1))');
    expect(css).toContain('line-height: calc(15.6px * var(--sidebar-type-scale, 1))');
    expect(css).toContain('width: calc(16px * var(--sidebar-type-scale, 1))');
    expect(css).toContain('width: calc(14px * var(--sidebar-type-scale, 1))');
    expect(css).toContain('gap: calc(10px * var(--sidebar-type-scale, 1))');
    expect(css).toContain('gap: calc(8px * var(--sidebar-type-scale, 1))');
    // Every scaled rule is scoped to the expanded sidebar.
    const scaled = css.split('\n').filter((line) => line.includes('--sidebar-type-scale, 1)'));
    expect(scaled.length).toBeGreaterThan(10);
    const block = css.slice(css.indexOf('Dynamic sidebar typography'));
    for (const selector of block.match(/^\.fullscreen[^{]+(?=\{)/gm) || []) {
      expect(selector).toContain('.minimalist-sidebar');
    }
    expect(block).toContain(':not(.collapsed)');
    expect(block).toContain('--sidebar-type-scale: 1 !important');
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
