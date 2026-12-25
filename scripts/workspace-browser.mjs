/* global window, getComputedStyle, document, MutationObserver */
// Run against the actual Vite app, using synthetic data intercepted at
// the network boundary. Never needs production credentials or user files.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.DOCCHAT_BROWSER_BASE || 'http://127.0.0.1:5173';
const output = process.env.DOCCHAT_BROWSER_OUTPUT || 'workspace-browser-results';
const captureOnly = process.env.DOCCHAT_CAPTURE_ONLY === '1';
const check = (condition, description) => {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${description}`);
  if (!captureOnly) assert.ok(condition, description);
};
const near = (a, b, tolerance = 2) => Math.abs(a - b) <= tolerance;
const pause = (page, ms = 350) => page.waitForTimeout(ms);
const time = '2026-01-01T00:00:00Z';
const files = ['Acceptance sample.pdf', 'Research notes.txt', 'A deliberately long filename for document selector truncation.txt'].map((file_name, i) => ({
  id: `fixture-file-${i}`, file_name, file_type: i ? 'text/plain' : 'application/pdf',
  file_size: 2048, token_estimate: 100, indexed_at: time, chunk_count: 1,
  created_at: time, ingestion_status: 'ready', storage_path: i ? null : 'fixture/acceptance.pdf',
  page_count: i ? null : 2,
}));
const citation = {
  citation: 1, documentId: files[0].id, fileName: files[0].file_name,
  chunkIndex: 0, pageNumber: 1,
  content: 'DocChat acceptance sample. '.repeat(18),
};
const messages = [
  { role: 'user', content: 'What is in the sample?', sequence: 0, created_at: time },
  { role: 'assistant', content: 'This is a synthetic acceptance sample [1].', citations: [citation], sequence: 1, created_at: time },
];

// Small, self-contained, two-page PDF with original fixture content.
function fixturePdf() {
  const stream = (page) => {
    const contents = `BT /F1 18 Tf 50 740 Td (DocChat acceptance sample - page ${page}) Tj ET\n`
      + Array.from({ length: 22 }, (_, i) => `50 ${710 - 24 * i} 480 1 re f\n`).join('');
    return `<< /Length ${Buffer.byteLength(contents)} >>\nstream\n${contents}endstream`;
  };
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>',
    stream(1), stream(2), '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const offset = Buffer.byteLength(body);
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    + offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body);
}

async function setup(context, theme, options = {}) {
  const now = Math.floor(Date.now() / 1000);
  const user = { id: 'fixture-user', email: 'tester@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { full_name: 'Test User' }, app_metadata: {}, created_at: time };
  const token = [Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url'), Buffer.from(JSON.stringify({ sub: user.id, session_id: 'fixture-session', exp: now + 3600, role: 'authenticated' })).toString('base64url'), 'fixture'].join('.');
  await context.addInitScript(({ theme, token, user, now }) => {
    if (!localStorage.getItem('sb-example-auth-token')) {
      localStorage.setItem('sb-example-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, user }));
      localStorage.setItem('docchat-theme', theme);
      localStorage.setItem('docchat-sidebar-open', 'true');
    }
  }, { theme, token, user, now });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, x-client-info, content-type, prefer, accept-profile, content-profile, x-upsert, x-supabase-api-version', 'access-control-allow-methods': '*' };
  await context.route('**/.netlify/functions/session', async (route) => route.fulfill({ json: { status: 'active', sessions: [], maxSessions: 2 } }));
  await context.route('https://example.supabase.co/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (path.includes('/storage/v1/object/sign/')) {
      if (req.method() === 'POST') return route.fulfill({ json: { signedURL: '/object/sign/documents/fixture/acceptance.pdf?token=fixture' }, headers: cors });
      return route.fulfill({ body: fixturePdf(), contentType: 'application/pdf', headers: cors });
    }
    const table = path.split('/').at(-1);
    const query = new URL(req.url()).searchParams;
    if (options.delay && ['file_uploads', 'chats', 'chat_messages', 'chat_files'].includes(table)) {
      await new Promise((resolve) => setTimeout(resolve, options.delay));
    }
    if (options.fail && table === 'chat_messages') return route.fulfill({ status: 400, json: { message: 'Fixture request failed' }, headers: cors });
    if (table === 'chats' && query.has('id') && query.get('id') !== 'eq.fixture-chat') {
      return route.fulfill({ json: [], headers: cors });
    }
    if (table === 'chat_files' && options.selected) {
      return route.fulfill({ json: files.slice(0, 2).map((file) => ({ file_id: file.id })), headers: cors });
    }
    const data = table === 'file_uploads' ? files : table === 'chats' ? [{ id: 'fixture-chat', title: 'Acceptance conversation', updated_at: time }] : table === 'chat_messages' ? messages : table === 'user' ? user : [];
    return route.fulfill({ json: data, headers: cors });
  });
}

async function selectorSequence(page, theme, suffix) {
  const composer = page.locator('.input-wrapper');
  const chips = page.locator('.selected-doc-chips');
  const trigger = page.getByRole('button', { name: /Documents, \d+ of 3/ });
  const panel = page.locator('#composer-documents-panel');
  const original = (await composer.boundingBox()).height;
  check((await chips.evaluate((el) => el.getBoundingClientRect().height)) < 1, `${theme} ${suffix}: empty strip has no height`);
  await page.screenshot({ path: `${output}/${theme}-${suffix}-empty.png` });
  await trigger.click();
  await pause(page);
  const checkGap = async () => {
    const a = await panel.boundingBox();
    const b = await composer.boundingBox();
    check(a && b && b.y - a.y - a.height >= 8 && b.y - a.y - a.height <= 12, `${theme} ${suffix}: selector gap 8–12px`);
  };
  await checkGap();
  await page.getByRole('checkbox', { name: /Select document Acceptance sample/ }).check();
  await pause(page);
  check((await composer.boundingBox()).height > original + 15, `${theme} ${suffix}: composer expands for chips`);
  await checkGap();
  await page.getByRole('checkbox', { name: /Select document Research notes/ }).check();
  await page.getByRole('checkbox', { name: /Select document A deliberately/ }).check();
  await pause(page);
  await page.screenshot({ path: `${output}/${theme}-${suffix}-multiple.png` });
  const row = panel.locator('.sources-item').first();
  check(await row.evaluate((el) => getComputedStyle(el).cursor.includes('pointer') && getComputedStyle(el).userSelect === 'none'), `${theme} ${suffix}: rows have pointer and nonselectable text`);
  await page.getByRole('button', { name: 'Remove Acceptance sample.pdf from selection' }).click();
  await pause(page);
  check(await panel.isVisible(), `${theme} ${suffix}: chip removal leaves selector open`);
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await pause(page);
  check(near((await composer.boundingBox()).height, original), `${theme} ${suffix}: last removal restores compact height`);
  await checkGap();
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached' });
  await trigger.click();
  await page.getByRole('searchbox', { name: 'Search documents' }).fill('Research');
  check(await panel.locator('.sources-item').count() === 1, `${theme} ${suffix}: search filters rows`);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await page.getByRole('checkbox', { name: /Select document Research notes/ }).check();
  await page.getByRole('checkbox', { name: /Select document Research notes/ }).uncheck();
  await page.getByRole('textbox', { name: 'Ask a question about your documents' }).click();
  await panel.waitFor({ state: 'detached' });
  await trigger.click();
  await page.getByRole('button', { name: 'Close document selector' }).click();
  await panel.waitFor({ state: 'detached' });
}

async function sidebarSequence(page, theme, withPdf) {
  const aside = page.locator('.minimalist-sidebar');
  const account = page.getByRole('button', { name: 'Account menu' });
  const viewer = page.locator('.document-viewer');
  const start = (await aside.boundingBox()).width;
  const width = withPdf ? (await viewer.boundingBox()).width : null;
  await account.hover();
  check(await account.getAttribute('data-tooltip') === null, `${theme}: full account name has no redundant tooltip`);
  const margins = await account.evaluate((el) => {
    const a = el.getBoundingClientRect();
    const b = el.closest('aside').getBoundingClientRect();
    return [a.left - b.left, b.right - a.right];
  });
  check(near(...margins), `${theme}: centered account hover margins`);
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  const middle = await aside.evaluate(async (el) => {
    await new Promise((resolve) => window.setTimeout(resolve, 65));
    return el.getBoundingClientRect().width;
  });
  check(middle > 58 && middle < start, `${theme}: sidebar width has an intermediate animation frame`);
  await pause(page);
  check(near((await aside.boundingBox()).width, 58), `${theme}: collapsed rail width`);
  if (withPdf) check(near((await viewer.boundingBox()).width, width), `${theme}: PDF width independent when collapsed`);
  await account.hover();
  await pause(page, 150);
  check(await account.getAttribute('data-tooltip') === 'Test User', `${theme}: collapsed account tooltip`);
  await page.mouse.move(800, 80);
  await pause(page, 200);
  check(await account.evaluate((el) => getComputedStyle(el, '::after').opacity === '0'), `${theme}: tooltip hides on leave`);
  await page.getByRole('button', { name: 'Expand sidebar' }).click();
  await pause(page);
  for (let i = 0; i < 4; i++) {
    await page.locator('.sidebar-topbar-toggle').evaluate((el) => el.click());
    await pause(page, 55);
  }
  if (!captureOnly) {
    await page.waitForFunction((target) => Math.abs(document.querySelector('.minimalist-sidebar').getBoundingClientRect().width - target) <= 2, start, { timeout: 2000 });
  } else await pause(page);
  check(near((await aside.boundingBox()).width, start), `${theme}: rapid toggles restore expanded width`);
  if (withPdf) check(near((await viewer.boundingBox()).width, width), `${theme}: PDF width survives rapid toggles`);
  const handle = page.getByRole('separator', { name: 'Resize sidebar' });
  const h = await handle.boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 + 35, h.y + h.height / 2, { steps: 9 });
  await page.mouse.up();
  await pause(page);
  check((await aside.boundingBox()).width > start + 20, `${theme}: manual sidebar resize`);
}

async function reloadSequence(context, page, theme, options) {
  const path = '/app/chat/fixture-chat?document=fixture-file-0&page=1&chunk=0&citation=1';
  const composer = page.locator('.input-wrapper');
  const sidebar = page.locator('.minimalist-sidebar');
  const canvas = page.locator('.pdf-page-canvas');
  const ready = async () => {
    await page.getByText('What is in the sample?', { exact: true }).waitFor();
    await page.getByRole('button', { name: /Documents, 2 of 3/ }).waitFor();
    await canvas.waitFor();
  };
  await context.addInitScript(() => {
    window.__reloadFrames = [];
    const sample = () => {
      const welcome = Boolean(document.querySelector('.chat-empty-state'));
      const empty = [...document.querySelectorAll('.no-chats-sidebar')].some((node) => node.textContent.includes('No chat history yet'));
      const count = document.querySelector('.documents-btn')?.getAttribute('aria-label');
      const theme = document.documentElement.dataset.theme;
      const landing = Boolean(document.querySelector('.public-shell'));
      if (welcome || empty || count || theme || landing) window.__reloadFrames.push({ welcome, empty, count, theme, landing });
    };
    new MutationObserver(sample).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await page.goto(base + path);
  await ready();
  await page.getByRole('combobox', { name: 'Zoom level' }).selectOption('150');
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await pause(page, 600);
  const initialSidebar = (await sidebar.boundingBox()).width;
  const initialViewer = (await page.locator('.document-viewer').boundingBox()).width;
  await page.screenshot({ path: `${output}/${theme}-reload-loaded.png` });
  options.delay = 1400;
  for (let i = 0; i < 2; i += 1) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await composer.waitFor();
    await pause(page, 300);
    await page.screenshot({ path: `${output}/${theme}-reload-pending-${i}.png` });
    if (!captureOnly) {
      check(await page.getByRole('status', { name: 'Loading conversation messages' }).isVisible(), `${theme}: pending messages use skeleton`);
      check(await page.getByRole('button', { name: 'Loading selected documents' }).isVisible(), `${theme}: pending selection uses placeholder`);
      check(near((await sidebar.boundingBox()).width, initialSidebar), `${theme}: collapsed sidebar preserved during reload`);
      check(near((await page.locator('.document-viewer').boundingBox()).width, initialViewer), `${theme}: PDF panel width reserved during reload`);
    }
    await ready();
    await pause(page, 300);
    const frames = await page.evaluate(() => window.__reloadFrames);
    check(!frames.some((frame) => frame.welcome || frame.empty || frame.landing || frame.count?.includes('0 of')), `${theme}: no welcome, empty history, landing or incorrect counts during reload`);
    check(!frames.some((frame) => frame.theme && frame.theme !== theme), `${theme}: correct theme throughout reload`);
    check(await page.getByRole('spinbutton', { name: 'Page number' }).inputValue() === '2', `${theme}: PDF page restored`);
    check(await page.getByRole('combobox', { name: 'Zoom level' }).inputValue() === '150', `${theme}: PDF zoom restored`);
    check(page.url().endsWith(path), `${theme}: citation URL preserved`);
    check(await page.locator('.document-viewer-excerpt').isVisible(), `${theme}: cited excerpt restored`);
  }
  await page.screenshot({ path: `${output}/${theme}-reload-restored.png` });
  if (captureOnly) return;
  options.delay = 0;
  await page.goto(base + '/app');
  await page.getByRole('heading', { name: 'Ready when you are.' }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: 'Ready when you are.' }).waitFor();
  const newCount = page.getByRole('button', { name: /Documents, 0 of 3/ });
  await newCount.waitFor();
  check(await newCount.isVisible(), `${theme}: new-chat reload shows genuine empty selection`);
  await page.goto(base + '/app/chat/invalid-chat');
  await page.getByRole('alert').filter({ hasText: 'Could not load this conversation' }).waitFor();
  check(!await page.locator('.chat-empty-state').count(), `${theme}: invalid URL has error not welcome`);
  options.fail = true;
  await page.goto(base + '/app/chat/fixture-chat');
  await page.getByRole('alert').filter({ hasText: 'Could not load this conversation' }).waitFor();
  options.fail = false;
  await page.getByRole('button', { name: 'Retry conversation' }).click();
  await page.getByText('What is in the sample?', { exact: true }).waitFor();
  check(!await page.locator('.chat-empty-state').count(), `${theme}: failed request recovers on retry`);
  await page.getByRole('button', { name: 'Expand sidebar' }).click();
  await pause(page);
  const expanded = (await sidebar.boundingBox()).width;
  options.delay = 1000;
  const cdp = await context.newCDPSession(page);
  await cdp.send('Page.reload', { ignoreCache: true });
  await page.getByRole('status', { name: 'Loading conversation messages' }).waitFor();
  check(near((await sidebar.boundingBox()).width, expanded), `${theme}: expanded sidebar width preserved on hard reload`);
  check(await page.getByRole('status', { name: 'Loading chat history' }).isVisible(), `${theme}: history pending has skeleton`);
  await page.getByText('What is in the sample?', { exact: true }).waitFor();
  check(!await page.locator('.document-viewer').count(), `${theme}: closed PDF stays closed`);
  await cdp.detach();
  options.delay = 0;
  await page.goto(base + '/app');
  await page.getByRole('button', { name: /Documents, 0 of 3/ }).click();
  await page.getByRole('checkbox', { name: /Select document Acceptance sample/ }).check();
  await page.getByRole('checkbox', { name: /Select document Research notes/ }).check();
  await page.getByRole('button', { name: /Documents, 2 of 3/ }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: /Documents, 2 of 3/ }).waitFor();
  check(await page.getByRole('heading', { name: 'Ready when you are.' }).isVisible(), `${theme}: unsent new-chat document selections survive reload`);
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: output, size: { width: 1440, height: 900 } } });
    try {
      const reloadOnly = process.env.DOCCHAT_RELOAD_ONLY === '1';
      const options = reloadOnly ? { selected: true, delay: 0 } : {};
      await setup(context, theme, options);
      const page = await context.newPage();
      page.on('pageerror', (error) => console.error('Browser page error:', error.message));
      page.on('console', (message) => { if (message.type() === 'error') console.error('Browser console:', message.text()); });
      page.setDefaultTimeout(12000);
      if (reloadOnly) { await reloadSequence(context, page, theme, options); continue; }
      await page.goto(`${base}/app`);
      await page.getByRole('button', { name: /Documents, 0 of 3/ }).waitFor();
      await pause(page);
      check(await page.locator('html').getAttribute('data-theme') === theme, `${theme}: correct theme`);
      await selectorSequence(page, theme, 'new');
      await sidebarSequence(page, theme, false);
      await page.goto(`${base}/app/chat/fixture-chat`);
      await page.getByRole('button', { name: /Documents, 0 of 3/ }).waitFor();
      await selectorSequence(page, theme, 'conversation-no-pdf');
      await page.locator('.sources-section summary').first().click();
      await page.locator('.citation-chip').first().click();
      const canvas = page.locator('.pdf-page-canvas');
      await canvas.waitFor();
      await pause(page, 700);
      check(await canvas.evaluate((el) => el.width > 300), `${theme}: embedded PDF renders`);
      await selectorSequence(page, theme, 'conversation');
      await page.getByRole('combobox', { name: 'Zoom level' }).selectOption('150');
      await page.getByRole('button', { name: 'Next page' }).click();
      await pause(page, 600);
      const stage = page.locator('.document-viewer-scroll');
      await stage.evaluate((el) => { el.scrollTop = 160; });
      const scroll = await stage.evaluate((el) => el.scrollTop);
      const viewer = page.locator('.document-viewer');
      const divider = page.getByRole('separator', { name: 'Resize source viewer' });
      const d = await divider.boundingBox();
      await page.mouse.move(d.x + d.width / 2, d.y + d.height / 2);
      await page.mouse.down();
      await page.mouse.move(d.x + d.width / 2 - 40, d.y + d.height / 2, { steps: 10 });
      await page.mouse.up();
      await pause(page);
      const preferred = (await viewer.boundingBox()).width;
      const excerpt = page.getByRole('separator', { name: 'Resize cited excerpt' });
      await excerpt.focus();
      await page.keyboard.press('ArrowDown');
      await pause(page);
      await sidebarSequence(page, theme, true);
      check(near((await viewer.boundingBox()).width, preferred), `${theme}: viewer retains user-selected width`);
      check(await page.getByRole('combobox', { name: 'Zoom level' }).inputValue() === '150', `${theme}: PDF zoom preserved`);
      check(await page.getByRole('spinbutton', { name: 'Page number' }).inputValue() === '2', `${theme}: PDF page preserved`);
      check(near(await stage.evaluate((el) => el.scrollTop), scroll), `${theme}: PDF scroll preserved`);
      await page.screenshot({ path: `${output}/${theme}-pdf.png` });
      await page.reload();
      await page.locator('.sources-section summary').first().click();
      await page.locator('.citation-chip').first().click();
      await pause(page);
      check(await page.locator('html').getAttribute('data-theme') === theme, `${theme}: theme survives refresh`);
      check(near((await viewer.boundingBox()).width, preferred), `${theme}: viewer width survives refresh`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
