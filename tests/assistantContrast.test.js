import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const tokens = readFileSync('src/styles/design-system.css', 'utf8');
const workspace = readFileSync('src/styles/workspace.css', 'utf8');
const legacy = readFileSync('src/index.css', 'utf8');

describe('assistant response theme contrast', () => {
  it('defines link and code tokens for both themes', () => {
    for (const token of [
      '--link: #2563EB;',
      '--code-background: #F7F7F8;',
      '--link: #93C5FD;',
      '--code-background: #1C1C1C;',
    ]) {
      expect(tokens).toContain(token);
    }
  });

  it('overrides legacy near-white assistant text at matching specificity', () => {
    // The legacy rule that caused invisible light-mode answers.
    expect(legacy).toContain(
      '.fullscreen-chat.docsgpt-layout .chat-message.assistant .message-text {\n  flex: 1 1 auto; background: transparent; color: #ececec;'
    );
    expect(workspace).toContain(
      '.fullscreen-chat.proposed-layout .chat-message.assistant .message-text {\n  background: transparent;\n  color: var(--foreground);'
    );
    expect(workspace).toContain(
      '.fullscreen-chat.proposed-layout .chat-message.assistant .message-text strong,'
    );
    expect(workspace).toContain('color: var(--link);');
    expect(workspace).toContain('background: var(--code-background);');
    expect(workspace).toContain('color: var(--muted-foreground);');
  });

  it('keeps response action icons as Lucide outlines, not filled', () => {
    expect(legacy).toContain('.docsgpt-layout .message-actions svg');
    expect(workspace).toContain(
      '.fullscreen-chat.proposed-layout .chat-message.assistant .message-actions svg {\n  fill: none;\n  stroke: currentColor;\n}'
    );
  });
});
