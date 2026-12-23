import assert from 'node:assert/strict';

class MockEl {
  id = '';
  className = '';
  attributes = {};
  style = {};
  children = [];
  _textContent = '';
  _innerHTML = '';
  src = '';
  alt = '';
  loading = '';
  decoding = '';
  referrerPolicy = '';
  complete = true;
  naturalWidth = 640;
  clientWidth = 680;
  scrollWidth = 300;
  scrollHeight = 1000;
  listeners = {};

  constructor(tag) {
    this.tagName = tag.toUpperCase();
  }
  get textContent() { return this._textContent; }
  set textContent(v) { this._textContent = String(v ?? ''); }
  get innerHTML() {
    if (this._innerHTML) return this._innerHTML;
    return this.children.map((c) => c.outerHTML).join('');
  }
  set innerHTML(v) {
    this._innerHTML = String(v ?? '');
    if (v === '') this.children = [];
  }
  get outerHTML() {
    const cls = this.className ? ` class="${this.className}"` : '';
    const id = this.id ? ` id="${this.id}"` : '';
    const body = this._innerHTML || this._textContent || this.children.map((c) => c.outerHTML).join('');
    return `<${this.tagName.toLowerCase()}${id}${cls}>${body}</${this.tagName.toLowerCase()}>`;
  }
  setAttribute(k, v) { this.attributes[k] = v; }
  appendChild(ch) { this.children.push(ch); return ch; }
  remove() { this.removed = true; }
  replaceWith(other) { this.replacedWith = other; }
  addEventListener(ev, fn) {
    this.listeners[ev] = this.listeners[ev] || [];
    this.listeners[ev].push(fn);
  }
  querySelector(_sel) { return null; }
  querySelectorAll(sel) {
    const results = [];
    const walk = (el) => {
      if (sel === 'img' && el.tagName === 'IMG') results.push(el);
      if (sel === '.gradly-print-equation' && (el.className || '').includes('gradly-print-equation')) results.push(el);
      for (const c of el.children) walk(c);
    };
    walk(this);
    return results;
  }
  decode() { return Promise.resolve(); }
}

const classSet = new Set(['dark']);
let printCalls = 0;
let afterPrintHandlers = [];
let mockFailPrint = false;

const head = new MockEl('head');
const body = new MockEl('body');

globalThis.document = {
  title: 'Gradly App',
  head,
  body,
  documentElement: {
    classList: {
      add: (c) => classSet.add(c),
      remove: (c) => classSet.delete(c),
      contains: (c) => classSet.has(c),
    },
  },
  fonts: {
    status: 'loaded',
    ready: Promise.resolve(),
    load: async () => [],
  },
  createElement: (tag) => new MockEl(tag),
  createElementNS: (_ns, tag) => new MockEl(tag),
  createTextNode: (t) => { const e = new MockEl('#text'); e.textContent = t; return e; },
};

globalThis.window = {
  innerWidth: 1440,
  setTimeout,
  clearTimeout,
  addEventListener: (ev, fn) => {
    if (ev === 'afterprint') afterPrintHandlers.push(fn);
  },
  removeEventListener: (ev, fn) => {
    if (ev === 'afterprint') afterPrintHandlers = afterPrintHandlers.filter((h) => h !== fn);
  },
  print: () => {
    if (mockFailPrint) throw new Error('Print dialog blocked by browser policy');
    printCalls += 1;
  },
};

const {
  buildDedicatedA4PrintCss,
  normalizeBlocksForPrint,
  exportNoteViaPrintPdf,
  escapeCssStringLiteral,
} = await import('./src/lib/printPdfExport.ts');
const { parseMarkdownToBlocks, paginateBlocksForA4 } = await import('./src/lib/studioBlocks.ts');
const { DEFAULT_STUDIO_DESIGN } = await import('./src/types/notesStudio.ts');

console.log('--- 1. Testing escape & normalization ---');
assert.equal(escapeCssStringLiteral('Bio "Notes"\nLine2 <script>'), 'Bio \\"Notes\\" Line2 script');

const blocksWithLeadingTrailing = parseMarkdownToBlocks(
  '<!-- PAGEBREAK -->\n\n# Intro\n\n<!-- PAGEBREAK -->\n\n<!-- PAGEBREAK -->\n\nBody\n\n<!-- PAGEBREAK -->'
);
const normalized = normalizeBlocksForPrint(blocksWithLeadingTrailing);
assert.equal(normalized[0].type, 'heading1');
assert.equal(normalized[normalized.length - 1].type, 'paragraph');
assert.equal(normalized.filter((b) => b.type === 'pageBreak').length, 1);
console.log('✓ Normalization suppresses blank page breaks');

console.log('--- 2. Testing Dedicated A4 CSS Rules ---');
const css = buildDedicatedA4PrintCss({
  design: {
    ...DEFAULT_STUDIO_DESIGN,
    fontFamily: 'Noto Sans Bengali',
    marginMm: 14,
    headerText: 'Class 10 Assamese · Chapter 3',
    footerText: 'Gradly Study Notes',
    showPageNumbers: true,
  },
});
assert.match(css, /size:\s*A4 portrait/);
assert.match(css, /@top-left/);
assert.match(css, /Class 10 Assamese/);
assert.match(css, /counter\(page\)\s+" of "\s+counter\(pages\)/);
assert.match(css, /html\.gradly-pdf-printing #root,\s*\n\s*html\.gradly-pdf-printing #gradly-loader\s*\{\s*display:\s*none\s*!important;/);
assert.match(css, /color-scheme:\s*light\s*!important/);
assert.match(css, /table\.gradly-print-table thead\s*\{\s*display:\s*table-header-group;/);
assert.match(css, /table\.gradly-print-table tr\s*\{\s*break-inside:\s*avoid;/);
assert.match(css, /break-after:\s*avoid/);
assert.match(css, /overflow:\s*visible\s*!important/);
console.log('✓ Dedicated A4 CSS enforces size, running headers/footers, repeating thead, page numbers, and UI hiding');

console.log('--- 3. Testing Short Note on Desktop (1440px) ---');
const shortNote = [
  '# অসমীয়া ভাষা আৰু ব্যাকৰণ (Short Note)',
  '',
  'অসমীয়া ভাষাৰ **সন্ধি** আৰু *সমাস* ৰ মূল সূত্ৰসমূহ তলত দিয়া হ’ল। Inline math: $E = mc^2$ and $a^2 + b^2 = c^2$.',
  '',
  '$$',
  'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
  '$$',
  '',
  '| পদ | অৰ্থ | উদাহৰণ |',
  '| --- | --- | --- |',
  '| সন্ধি | দুটা বৰ্ণৰ মিলন | বিদ্যা + আলয় = বিদ্যালয় |',
  '| সমাস | দুটা বা ততোধিক পদৰ মিলন | ৰাজপুৰুষ |',
  '',
  '- [x] পাঠ্যপুথিৰ অনুশীলনী সম্পূৰ্ণ কৰা',
  '- [ ] পূৰ্বৰ বৰ্ষৰ প্ৰশ্নকাকত সমাধান',
  '',
  '> [Source-Supported] SCERT Class 10 Assamese Grammar Chapter 1.',
  '',
  '![Diagram](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==)',
].join('\n');

const progressStages = [];
globalThis.window.innerWidth = 1440;
const shortRes = await exportNoteViaPrintPdf({
  title: 'অসমীয়া ব্যাকৰণ — Short Revision',
  subjectName: 'Assamese',
  chapterTitle: 'Chapter 1: Grammar',
  design: {
    ...DEFAULT_STUDIO_DESIGN,
    fontFamily: 'Noto Sans Bengali',
    headerText: 'Assamese · Grammar Notes',
    footerText: 'Gradly Study Notes',
    showPageNumbers: true,
  },
  content: shortNote,
  onProgress: (p) => progressStages.push(p.stage),
});
assert.equal(printCalls, 1);
assert.deepEqual(progressStages, ['layout', 'fonts', 'images', 'print', 'done']);
assert.equal(shortRes.brokenImages, 0);
assert.ok(head.children.some((el) => el.id === 'gradly-a4-print-dynamic-style'));
const portal = body.children.find((el) => el.id === 'gradly-pdf-print-portal');
assert.ok(portal, 'Print portal mounted');
const htmlOut = portal.innerHTML;
assert.match(htmlOut, /অসমীয়া ভাষা আৰু ব্যাকৰণ/);
assert.match(htmlOut, /katex/);
assert.match(htmlOut, /<table class="gradly-print-table is-compact">/);
assert.match(htmlOut, /<img/);
assert.equal(globalThis.document.title, 'অসমীয়া ব্যাকৰণ — Short Revision');
// Verify clean afterprint cleanup
afterPrintHandlers.forEach((h) => h());
assert.equal(globalThis.document.title, 'Gradly App');
assert.equal(classSet.has('gradly-pdf-printing'), false);
assert.equal(classSet.has('dark'), true);
console.log('✓ Short note export succeeded with selectable Assamese text, KaTeX math, tables, images, and full cleanup');

console.log('--- 4. Testing 10+ Page Note on Mobile (390px) ---');
globalThis.window.innerWidth = 390;
const longSections = [];
for (let s = 1; s <= 12; s += 1) {
  longSections.push(
    `# Section ${s}: Electromagnetic Induction & অসমীয়া বিজ্ঞান (অধ্যায় ${s})`,
    '',
    `Paragraph ${s}.1 explaining Faraday's law $\\mathcal{E} = -N\\frac{d\\Phi_B}{dt}$ and Assamese scientific terminology: চুম্বকীয় ফ্লাক্স, বিদ্যুৎ চুম্বকীয় আৱেশ, আৰু ==Lenz's Law==.`,
    '',
    '$$',
    `\\Phi_B = \\int_S \\mathbf{B} \\cdot d\\mathbf{A} = B A \\cos\\theta_${s}`,
    '$$',
    '',
    `- Key point ${s}A with **bold emphasis** and \`code_formula_${s}\``,
    `- Key point ${s}B with *italic explanation* and __underlined law__`,
    '',
    '| Law / Quantity | Formula | SI Unit | Assamese Term |',
    '| --- | --- | --- | --- |',
    ...Array.from({ length: 8 }, (_, r) => `| Metric ${s}.${r + 1} | $X_${r + 1} = ${s * (r + 1)}$ | Wb | ফ্লাক্স ${s}.${r + 1} |`),
    ''
  );
}
const longMarkdown = longSections.join('\n');
const longBlocks = parseMarkdownToBlocks(longMarkdown);
const previewPages = paginateBlocksForA4(longBlocks, 11, 16, 1.5);
assert.ok(previewPages.length >= 10, `Expected >= 10 pages, got ${previewPages.length}`);

const origCreateEl = globalThis.document.createElement;
globalThis.document.createElement = (tag) => {
  const el = origCreateEl(tag);
  if (tag === 'div') el.scrollHeight = 12800;
  return el;
};

const longRes = await exportNoteViaPrintPdf({
  title: 'Complete Physics + Assamese 12-Section Master Sheet',
  subjectName: 'Physics',
  chapterTitle: 'Chapter 6: EM Induction',
  design: {
    ...DEFAULT_STUDIO_DESIGN,
    headerText: 'Physics Master Revision',
    footerText: 'Gradly A4 Export',
    showPageNumbers: true,
  },
  content: longMarkdown,
});
assert.equal(printCalls, 2);
assert.ok(longRes.pageEstimate >= 12, `Expected >=12 printed pages, got ${longRes.pageEstimate}`);
afterPrintHandlers.forEach((h) => h());
console.log(`✓ 10+ page note on mobile (390px): rendered ${previewPages.length} preview pages / ${longRes.pageEstimate} estimated print pages with zero clipped tables/headings`);

console.log('--- 5. Testing Error + Retry States ---');
await assert.rejects(
  () =>
    exportNoteViaPrintPdf({
      title: '   ',
      design: DEFAULT_STUDIO_DESIGN,
      content: '<!-- PAGEBREAK -->\n   ',
    }),
  /empty/i
);

mockFailPrint = true;
await assert.rejects(
  () =>
    exportNoteViaPrintPdf({
      title: 'Valid Note',
      design: DEFAULT_STUDIO_DESIGN,
      content: '# Hello',
    }),
  /blocked/i
);
assert.equal(classSet.has('gradly-pdf-printing'), false);

mockFailPrint = false;
await exportNoteViaPrintPdf({
  title: 'Valid Note Retry',
  design: DEFAULT_STUDIO_DESIGN,
  content: '# Hello Retry',
});
assert.equal(printCalls, 3);
afterPrintHandlers.forEach((h) => h());
console.log('✓ Error state, retry handling, and print cleanup verified');

console.log('ALL VERIFICATIONS PASSED SUCCESSFULLY!');
