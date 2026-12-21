import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/index.css', 'utf8');

describe('chat layout legacy CSS regressions', () => {
  it('has no legacy white message card backgrounds', () => {
    expect(css).not.toContain('.chat-message.user { background: #ffffff');
    expect(css).not.toContain('.chat-message.assistant { background: #fbfcfd');
    expect(css).not.toContain('background: rgba(248,250,250,0.82)');
    expect(css).not.toContain(
      '.viewer-layout .chat-message.assistant .message-text { background: rgba(255,255,255,0.88)'
    );
  });

  it('keeps message wrappers transparent with a fit-content user bubble', () => {
    expect(css).toContain(
      '.fullscreen-chat.docsgpt-layout .messages-list .chat-message.user'
    );
    expect(css).toMatch(
      /\.fullscreen-chat\.docsgpt-layout \.chat-message\.user \.message-text \{[^}]*flex: 0 1 auto;[^}]*width: fit-content;[^}]*margin-left: auto;/s
    );
    expect(css).toMatch(
      /\.fullscreen-chat\.docsgpt-layout \.chat-message\.assistant \.message-text \{[^}]*background: transparent;[^}]*color: #ececec;/s
    );
  });

  it('stacks composer and disclaimer in a centred column', () => {
    expect(css).toMatch(
      /\.fullscreen-chat\.docsgpt-layout \.chat-input-area \{[^}]*flex-direction: column;[^}]*align-items: center;/s
    );
    expect(css).toMatch(
      /\.fullscreen-chat\.docsgpt-layout \.chat-input-area \.input-wrapper \{[^}]*width: min\(980px, 100%\);/s
    );
    expect(css).toMatch(
      /\.fullscreen-chat\.docsgpt-layout \.chat-input-area \.composer-hint \{[^}]*text-align: center;/s
    );
  });

  it('keeps the sidebar account name readable', () => {
    expect(css).toMatch(
      /\.fullscreen-chat\.docsgpt-layout \.sidebar-account \.user-name-sidebar \{ color: #ffffff; \}/
    );
  });
});
