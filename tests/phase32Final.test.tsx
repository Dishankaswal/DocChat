// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/data/docchatRepository.ts', () => ({
  docChatRepository: { createSignedDocumentUrl: vi.fn(async () => null) },
}));

import DocumentViewer from '../src/components/chat/DocumentViewer.tsx';
import MessageList from '../src/components/chat/MessageList.tsx';
import { restoreFlattenedMarkdown } from '../src/utils/safeMarkdown.tsx';
import { domRect, must } from './helpers/dom.ts';

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(globalThis, 'ResizeObserver');
});

const file = { file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null, 
  id: 'f1', file_name: 'lion.png', file_type: 'image/png',
  storage_path: null, page_count: null,
};

function renderExcerpt(content: string) {
  render(
    <DocumentViewer
      file={file}
      citation={{ documentId: 'f1', chunkIndex: 0, content }}
      onClose={vi.fn()}
    />
  );
  return must(document.querySelector('.document-viewer-excerpt-body'));
}

describe('source excerpt markdown', () => {
  it('lion sentence renders as one paragraph with only prides emphasised', () => {
    const body = renderExcerpt(
      'Lions typically live in groups of 10 to 15 animals, which are called **prides**.'
    );
    const paragraphs = body.querySelectorAll('p');
    expect(paragraphs).toHaveLength(1);
    expect(paragraphs[0].textContent).toBe(
      'Lions typically live in groups of 10 to 15 animals, which are called prides.'
    );
    expect(must(body.querySelector('strong')).textContent).toBe('prides');
    expect(must(body.querySelector('strong')).parentElement).toBe(paragraphs[0]);
  });

  it('flattened heading running into body text does not bold the paragraph', () => {
    const flattened =
      '### Lion Facts Lions typically live in groups of 10 to 15 animals, which are called **prides**.';
    const restored = restoreFlattenedMarkdown(flattened);
    expect(restored).not.toContain('###');
    const body = renderExcerpt(flattened);
    expect(body.querySelector('h3')).toBeNull();
    expect(body.querySelectorAll('p')).toHaveLength(1);
    expect(must(body.querySelector('p')).textContent).toContain('Lion Facts Lions typically');
    expect(must(body.querySelector('strong')).textContent).toBe('prides');
    expect(body.textContent).not.toContain('**');
  });

  it('reliable flattened heading still splits before bold body', () => {
    expect(restoreFlattenedMarkdown('### Rent **Amount:** $450 per week.')).toBe(
      '### Rent\n\n**Amount:** $450 per week.'
    );
  });

  it('renders headings, emphasis, lists, nested lists, table and code', () => {
    const body = renderExcerpt([
      '# Lions',
      '',
      '## Habitat',
      '',
      'They live in *savannas* and use `pride` as a term.',
      '',
      '1. First point',
      '2. Second point',
      '',
      '- Outer',
      '  - Inner',
      '- Last',
      '',
      '| Trait | Value |',
      '| --- | --- |',
      '| Group | Pride |',
      '',
      '```js',
      'const group = "pride";',
      '```',
    ].join('\n'));
    expect(must(body.querySelector('h1')).textContent).toBe('Lions');
    expect(must(body.querySelector('h2')).textContent).toBe('Habitat');
    expect(must(body.querySelector('em')).textContent).toBe('savannas');
    expect(must(body.querySelector('code.inline-code')).textContent).toBe('pride');
    const ordered = must(body.querySelector('ol'));
    expect([...ordered.children].map((li) => li.textContent)).toEqual([
      'First point', 'Second point',
    ]);
    expect(must(body.querySelector('ul ul li')).textContent).toBe('Inner');
    expect(must(body.querySelector('table td')).textContent).toBe('Group');
    expect(must(body.querySelector('.code-block')).textContent).toContain('const group');
    expect(body.textContent).not.toContain('**');
  });

  it('recovers flattened numbered and bullet lists in sequence', () => {
    const numbered = restoreFlattenedMarkdown(
      'Key facts **follow** here. 1. Lions hunt together. 2. Cubs stay close. 3. Males guard territory.'
    );
    expect(numbered).toContain('\n\n1. Lions hunt together.\n2. Cubs stay close.\n3. Males');
    const bullets = restoreFlattenedMarkdown(
      '### Lion Facts - **Diet:** mostly herbivores - **Habitat:** savannas'
    );
    expect(bullets).toContain('- **Diet:**');
    expect(bullets).toContain('\n- **Habitat:**');
  });

  it('preserves literal markdown in code and drops only unpaired bold markers', () => {
    const body = renderExcerpt('Use `**stars**` literally. Lions are called **prides.');
    expect(must(body.querySelector('code.inline-code')).textContent).toBe('**stars**');
    expect(body.textContent).toContain('Lions are called prides.');
    expect(body.textContent.replace('**stars**', '')).not.toContain('**');
  });

  it('rejoins punctuation stranded on its own line and renders long excerpts', () => {
    const long = `${'Lions rest during the day. '.repeat(80)}\n\nCalled **prides**\n.`;
    const body = renderExcerpt(long);
    expect(body.textContent).toContain('Called prides.');
    expect(must(body.querySelector('strong')).textContent).toBe('prides');
  });

  it('excerpt typography keeps inline elements inline in both themes', () => {
    const workspace = readFileSync('src/styles/workspace.css', 'utf8');
    const design = readFileSync('src/styles/design-system.css', 'utf8');
    expect(workspace).toMatch(
      /\.document-viewer-excerpt strong \{\s*display: inline;/
    );
    expect(workspace).toMatch(
      /\.document-viewer-excerpt-body strong,[\s\S]*?code\.inline-code \{\s*display: inline;/
    );
    expect(workspace).toMatch(/\.document-viewer-excerpt-body \{\s*font-size: 14px;\s*font-weight: 400;\s*line-height: 1\.6;/);
    expect(workspace).toMatch(/\.document-viewer-excerpt-body h1 \{\s*font-size: 18px;/);
    expect(design).toContain('--viewer-background: #FAFAFA;');
    expect(design).toContain('--viewer-background: #151515;');
    expect(design).toContain('--excerpt-surface: #FFFFFF;');
    expect(design).toContain('--excerpt-surface: #0D0D0D;');
    expect(design).toContain('--info-surface: #F0F0F2;');
    expect(design).toContain('--info-surface: #202020;');
    expect(design).toContain('--citation-bg: #E8F0FE;');
    expect(design).toContain('--citation-bg: #1D293B;');
  });
});

describe('conversation scroll anchoring', () => {
  function setupConversation() {
    let resizeCallback: ResizeObserverCallback = () => {};
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) { resizeCallback = callback; }
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    const citation = { similarity: 0.9, 
      citation: 1, documentId: 'f1', fileName: 'lion.png', chunkIndex: 0,
      content: 'Lion excerpt.',
    };
    const messages = [
      { id: 'u1', role: 'user' as const, content: 'First question?' },
      { id: 'a1', role: 'assistant' as const, content: 'First answer [1].', citations: [citation] },
      { id: 'u2', role: 'user' as const, content: 'Second question?' },
      { id: 'a2', role: 'assistant' as const, content: 'Second answer [1].', citations: [citation] },
    ];
    render(
      <div className="chat-messages-area">
        <MessageList
          messages={messages}
          loading={false}
          onSendPrompt={vi.fn()}
          onCopy={vi.fn()}
          onRegenerate={vi.fn()}
          onOpenCitation={vi.fn()}
        />
      </div>
    );
    const scroller = must(document.querySelector('.chat-messages-area'));
    const elements = [...document.querySelectorAll('.chat-message')];
    const tops = [-500, -300, 20, 220];
    let width = 800;
    Object.defineProperties(scroller, {
      clientWidth: { configurable: true, get: () => width },
      clientHeight: { configurable: true, get: () => 500 },
      scrollHeight: { configurable: true, get: () => 2400 },
    });
    scroller.scrollTop = 600;
    scroller.getBoundingClientRect = () => domRect(0, 0, width, 500);
    elements.forEach((element, i) => {
      element.getBoundingClientRect = () => {
        const top = tops[i] - (scroller.scrollTop - 600);
        return domRect(0, top, width, 180);
      };
    });
    // Reader scrolled away from the tail: detached, anchor is u2 at 20px.
    fireEvent.wheel(scroller);
    fireEvent.scroll(scroller);
    return {
      scroller, tops,
      resizeTo(nextWidth: number, shift: number) {
        width = nextWidth;
        tops.forEach((top, i) => { tops[i] = top + shift; });
        resizeCallback([], {} as ResizeObserver);
      },
      shift(shift: number) {
        tops.forEach((top, i) => { tops[i] = top + shift; });
      },
    };
  }

  it('opening, resizing and closing the viewer preserve the visible anchor', () => {
    const { scroller, resizeTo } = setupConversation();
    // Viewer opens: conversation narrows, content above rewraps taller.
    resizeTo(500, 160);
    expect(scroller.scrollTop).toBe(760);
    // Divider drag: narrower again.
    resizeTo(420, 60);
    expect(scroller.scrollTop).toBe(820);
    // Viewer closes: width restored, content above shrinks back.
    resizeTo(800, -220);
    expect(scroller.scrollTop).toBe(600);
  });

  it('expanding Sources above the anchor restores its offset', async () => {
    const { scroller, shift } = setupConversation();
    const details = must(document.querySelector('.sources-section'));
    shift(90);
    details.dispatchEvent(new Event('toggle', { bubbles: true }));
    await waitFor(() => expect(scroller.scrollTop).toBe(690));
  });
});
