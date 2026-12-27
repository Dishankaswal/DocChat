// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import MessageList from '../src/components/chat/MessageList.tsx';
import { must } from './helpers/dom.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const props = {
  loading: false,
  copiedId: null,
  onSendPrompt: vi.fn(),
  onCopy: vi.fn(),
  onRegenerate: vi.fn(),
  onOpenCitation: vi.fn(),
};

const turns = [
  { id: 'u1', role: 'user' as const, content: 'First question' },
  { id: 'a1', role: 'assistant' as const, content: 'First answer', citations: [] },
  { id: 'u2', role: 'user' as const, content: 'Second question' },
  { id: 'a2', role: 'assistant' as const, content: 'Second answer', citations: [] },
];

describe('response action toolbars', () => {
  it('keeps each toolbar inside its own assistant message across turns', () => {
    const onCopy = vi.fn();
    const { container } = render(
      <MessageList {...props} onCopy={onCopy} messages={turns} />
    );
    const toolbars = container.querySelectorAll('.message-actions');
    expect(toolbars).toHaveLength(2);
    expect(toolbars[0].closest('[data-message-id="a1"]')).toBeTruthy();
    expect(toolbars[1].closest('[data-message-id="a2"]')).toBeTruthy();

    const copyButtons = screen.getAllByRole('button', { name: 'Copy answer' });
    expect(copyButtons).toHaveLength(2);
    fireEvent.click(copyButtons[0]);
    expect(onCopy).toHaveBeenCalledWith('First answer', 'a1');
    // Regenerate only on the latest answer.
    expect(screen.getAllByRole('button', { name: 'Regenerate answer' })).toHaveLength(1);
  });

  it('uses Lucide outline icons and swaps copy for a check when copied', () => {
    const { container, rerender } = render(
      <MessageList {...props} messages={turns} />
    );
    const copyIcon = must(container.querySelector('[data-icon="copy"]'));
    expect(copyIcon.getAttribute('fill')).toBe('none');
    expect(copyIcon.getAttribute('stroke')).toBe('currentColor');
    expect(copyIcon.getAttribute('stroke-width')).toBe('1.75');
    expect(container.querySelector('[data-icon="refresh-cw"]')).toBeTruthy();

    rerender(<MessageList {...props} copiedId="a1" messages={turns} />);
    const copiedButton = screen.getByRole('button', { name: 'Copied' });
    expect(copiedButton.dataset.tooltip).toBe('Copied');
    expect(copiedButton.querySelector('[data-icon="check"]')).toBeTruthy();
    expect(copiedButton.closest('[data-message-id="a1"]')).toBeTruthy();
  });

  it('reserves exactly enough space for the anchor target to be reachable', () => {
    const scrollTo = vi.fn();
    const { container, rerender } = render(
      <div className="chat-messages-area">
        <MessageList {...props} messages={turns.slice(0, 2)} />
      </div>
    );
    const scroller = container.querySelector('.chat-messages-area');
    Object.defineProperties(scroller, {
      scrollHeight: { value: 1000, configurable: true },
      clientHeight: { value: 600, configurable: true },
      scrollTop: { value: 0, writable: true, configurable: true },
      scrollTo: { value: scrollTo, configurable: true },
    });
    const spacer = must(container.querySelector<HTMLElement>('.message-scroller-spacer'));
    Object.defineProperty(spacer, 'offsetHeight', { value: 24, configurable: true });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const top = this.dataset?.messageAnchor ? 900 : 0;
      return { top, bottom: top + 40, left: 0, right: 0, width: 0, height: 40, x: 0, y: top, toJSON: () => {} };
    });

    rerender(
      <div className="chat-messages-area">
        <MessageList
          {...props}
          loading
          messages={[
            ...turns.slice(0, 2),
            { id: 'u3', role: 'user' as const, content: 'Third question' },
            { id: 'a3', role: 'assistant' as const, content: '', citations: [], status: 'pending' as const },
          ]}
        />
      </div>
    );
    // Target 900 - 24 = 876 needs scrollHeight >= 876 + 600 = 1476,
    // so the spacer grows by the 476px deficit instead of falling
    // short and leaving the previous action row at the top.
    expect(spacer.style.minHeight).toBe('500px');
    expect(scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ top: 876 })
    );
  });
});

describe('response action styling', () => {
  const css = readFileSync('src/styles/workspace.css', 'utf8');

  it('keeps the toolbar in flow with the approved dimensions and tokens', () => {
    const toolbar = must(css.match(/\.proposed-layout \.message-actions \{[^}]*\}/g)).pop();
    expect(toolbar).toContain('gap: 4px');
    expect(toolbar).toContain('margin-top: 10px');
    expect(toolbar).not.toMatch(/position:\s*(fixed|sticky)/);
    expect(css).toMatch(
      /\.proposed-layout \.message-actions button \{[^}]*width: 30px;[^}]*height: 30px;[^}]*border: 0;[^}]*border-radius: 6px;[^}]*background: transparent;[^}]*box-shadow: none;[^}]*color: var\(--icon\);/s
    );
    expect(css).toMatch(
      /\.proposed-layout \.message-actions button:hover \{[^}]*background: var\(--sidebar-hover\);[^}]*color: var\(--foreground\);/s
    );
    expect(css).toMatch(
      /\.proposed-layout \.message-actions button\.copied[^{]*\{[^}]*color: var\(--success\);/s
    );
    expect(css).toMatch(
      /\.proposed-layout \.message-actions svg \{[^}]*width: 16px;[^}]*height: 16px;/s
    );
  });
});
