// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sidebarCss = readFileSync('src/styles/sidebar.css', 'utf8');
const workspaceCss = readFileSync('src/styles/workspace.css', 'utf8');

describe('final workspace polish', () => {
  it('centres the account row with equal margins and aligned parts', () => {
    expect(sidebarCss).toContain('.minimalist-sidebar .sidebar-account {\n  width: 100%;\n  margin-inline: auto;');
    expect(sidebarCss).toContain('.minimalist-sidebar.collapsed .sidebar-account {\n  width: 38px;\n  margin-inline: auto;\n  justify-content: center;');
    expect(sidebarCss).toContain('align-self: center');
    // Coordinated collapse/expand stays in the approved range and
    // manual dragging disables the transition.
    expect(sidebarCss).toContain('width 220ms cubic-bezier(0.2, 0.7, 0.2, 1)');
    expect(sidebarCss).toContain('.sidebar-resizing .minimalist-sidebar {\n  transition: none;');
    expect(sidebarCss).toContain('@keyframes sidebar-label-in');
  });

  it('uses one subtle scrollbar treatment across workspace scroll areas', () => {
    for (const area of [
      '.sidebar-content',
      '.chat-messages-area',
      '.document-selector .sources-list',
      '.document-viewer-excerpt-scroll',
      '.document-viewer-scroll',
      '.app-panel-scroll',
      '.documents-table-wrap',
    ]) {
      expect(workspaceCss).toContain(area);
      expect(workspaceCss).toContain(`${area}::-webkit-scrollbar`);
    }
    expect(workspaceCss).toContain('scrollbar-width: thin');
    expect(workspaceCss).toContain('scrollbar-color: var(--border) transparent');
  });
});
