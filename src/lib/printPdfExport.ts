import type { StudioDesignConfig, StudioFontFamily } from '../types/notesStudio';
import {
  parseMarkdownToBlocks,
  renderDisplayMathHtml,
  renderInlineRichHtml,
  type StudioBlock,
} from './studioBlocks';

export type PdfExportStage = 'idle' | 'layout' | 'fonts' | 'images' | 'print' | 'done' | 'error';

export interface PdfExportProgress {
  stage: PdfExportStage;
  percent: number;
  message: string;
}

export interface PrintPdfExportOptions {
  title: string;
  subjectName?: string;
  chapterTitle?: string;
  design: StudioDesignConfig;
  content: string;
  onProgress?: (progress: PdfExportProgress) => void;
}

export interface PrintPdfExportResult {
  pageEstimate: number;
  blockCount: number;
  brokenImages: number;
  warnings: string[];
}

const PRINT_PORTAL_ID = 'gradly-pdf-print-portal';
const PRINT_STYLE_ID = 'gradly-a4-print-dynamic-style';
const PRINTING_HTML_CLASS = 'gradly-pdf-printing';

let activeCleanup: (() => void) | null = null;

export function resolvePrintCssFont(font: StudioFontFamily): string {
  switch (font) {
    case 'Noto Serif':
      return '"Noto Serif", "Noto Serif Bengali", "Kohinoor Bangla", "Bangla Sangam MN", Georgia, serif';
    case 'Noto Sans Bengali':
      return '"Noto Sans Bengali", "Noto Sans", "Kohinoor Bangla", "Bangla Sangam MN", "Lohit Assamese", sans-serif';
    case 'Noto Serif Bengali':
      return '"Noto Serif Bengali", "Noto Serif", "Kohinoor Bangla", "Bangla Sangam MN", serif';
    case 'Figtree':
      return '"Figtree", "Noto Sans Bengali", "Noto Sans", "Kohinoor Bangla", sans-serif';
    case 'Outfit':
      return '"Outfit", "Noto Sans Bengali", "Noto Sans", "Kohinoor Bangla", sans-serif';
    default:
      return '"Noto Sans", "Noto Sans Bengali", "Kohinoor Bangla", "Bangla Sangam MN", sans-serif';
  }
}

export function escapeCssStringLiteral(raw: string): string {
  return (raw ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .trim();
}

export function isSafePrintImageUrl(src: string): boolean {
  return /^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,|\/assets\/)/i.test(
    (src ?? '').trim()
  );
}

/**
 * Strips leading, consecutive, and trailing explicit pageBreaks so manual markers
 * never produce blank pages at the start, middle, or end of a PDF.
 */
export function normalizeBlocksForPrint(blocks: StudioBlock[]): StudioBlock[] {
  const out: StudioBlock[] = [];
  for (const b of blocks) {
    if (b.type === 'pageBreak') {
      if (out.length === 0) continue;
      if (out[out.length - 1]?.type === 'pageBreak') continue;
      out.push(b);
    } else {
      out.push(b);
    }
  }
  while (out.length > 0 && out[out.length - 1]?.type === 'pageBreak') {
    out.pop();
  }
  return out;
}

export function buildDedicatedA4PrintCss(options: {
  design: StudioDesignConfig;
}): string {
  const { design } = options;
  const sideMm = Math.min(36, Math.max(8, Number(design.marginMm) || 16));
  const baseFontPt = Math.min(20, Math.max(8, Number(design.fontSizePt) || 11));
  const lineSpacing = Math.min(2.5, Math.max(1, Number(design.lineSpacing) || 1.5));
  const headerText = escapeCssStringLiteral(design.headerText || '');
  const footerText = escapeCssStringLiteral(design.footerText || '');
  const showPageNumbers = design.showPageNumbers !== false;
  const inkFriendly = Boolean(design.inkFriendly);

  const topMm = headerText ? Math.max(sideMm, 18) : sideMm;
  const bottomMm = footerText || showPageNumbers ? Math.max(sideMm, 18) : sideMm;
  const cssFont = resolvePrintCssFont(design.fontFamily);
  const accentHex = inkFriendly ? '#292723' : '#FF6A00';
  const subtleBg = inkFriendly ? '#FFFFFF' : '#FAF6EE';
  const tableHeaderBg = inkFriendly ? '#EDEDED' : '#EAE2D3';
  const markBg = inkFriendly ? '#E8E8E8' : '#FFE4CC';
  const codeBg = inkFriendly ? '#F2F2F2' : '#EAE2D3';

  return `
@page {
  size: A4 portrait;
  margin: ${topMm}mm ${sideMm}mm ${bottomMm}mm ${sideMm}mm;
  @top-left {
    content: "${headerText}";
    font-family: ${cssFont};
    font-size: 8.5pt;
    color: #665F54;
    vertical-align: bottom;
    padding-bottom: 3.5mm;
  }
  @top-right {
    content: "";
  }
  @bottom-left {
    content: "${footerText}";
    font-family: ${cssFont};
    font-size: 8.5pt;
    color: #665F54;
    vertical-align: top;
    padding-top: 3.5mm;
  }
  @bottom-right {
    content: ${showPageNumbers ? '"Page " counter(page) " of " counter(pages)' : '""'};
    font-family: ${cssFont};
    font-size: 8.5pt;
    font-variant-numeric: tabular-nums;
    color: #665F54;
    vertical-align: top;
    padding-top: 3.5mm;
  }
}

#${PRINT_PORTAL_ID} {
  position: fixed;
  left: -99999px;
  top: 0;
  width: 210mm;
  visibility: hidden;
  pointer-events: none;
  z-index: -1;
  background: #ffffff;
  color: #292723;
  font-family: ${cssFont};
  font-size: ${baseFontPt}pt;
  line-height: ${lineSpacing};
}

@media print {
  html.${PRINTING_HTML_CLASS},
  html.${PRINTING_HTML_CLASS} body {
    background: #ffffff !important;
    color: #292723 !important;
    color-scheme: light !important;
    margin: 0 !important;
    padding: 0 !important;
    width: auto !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
  }

  html.${PRINTING_HTML_CLASS} #root,
  html.${PRINTING_HTML_CLASS} #gradly-loader {
    display: none !important;
  }

  html.${PRINTING_HTML_CLASS} #${PRINT_PORTAL_ID} {
    display: block !important;
    position: static !important;
    left: auto !important;
    top: auto !important;
    visibility: visible !important;
    opacity: 1 !important;
    pointer-events: auto !important;
    z-index: auto !important;
    width: 100% !important;
    max-width: none !important;
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    color: #292723 !important;
    overflow: visible !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}

#${PRINT_PORTAL_ID} * {
  box-sizing: border-box;
}

#${PRINT_PORTAL_ID} .gradly-print-doc {
  font-family: ${cssFont};
  font-size: ${baseFontPt}pt;
  line-height: ${lineSpacing};
  color: #292723;
  background: #ffffff;
  overflow-wrap: break-word;
}

#${PRINT_PORTAL_ID} .gradly-print-doc-header {
  margin: 0 0 12pt;
  padding: 0 0 8pt;
  border-bottom: 1.75pt solid ${accentHex};
  break-inside: avoid;
  page-break-inside: avoid;
  break-after: avoid;
  page-break-after: avoid;
}

#${PRINT_PORTAL_ID} .gradly-print-subject {
  margin: 0 0 4pt;
  font-size: ${Math.max(8, baseFontPt - 2)}pt;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${accentHex};
}

#${PRINT_PORTAL_ID} .gradly-print-title {
  margin: 0;
  font-size: ${baseFontPt + 7}pt;
  line-height: 1.2;
  font-weight: 700;
  color: #292723;
}

#${PRINT_PORTAL_ID} h1 {
  margin: 12pt 0 5pt;
  font-size: ${baseFontPt + 4.5}pt;
  line-height: 1.25;
  font-weight: 700;
  color: #292723;
  break-inside: avoid;
  page-break-inside: avoid;
  break-after: avoid;
  page-break-after: avoid;
}

#${PRINT_PORTAL_ID} h2 {
  margin: 10pt 0 4pt;
  font-size: ${baseFontPt + 2.5}pt;
  line-height: 1.28;
  font-weight: 700;
  color: #292723;
  break-inside: avoid;
  page-break-inside: avoid;
  break-after: avoid;
  page-break-after: avoid;
}

#${PRINT_PORTAL_ID} h3 {
  margin: 8pt 0 3pt;
  font-size: ${baseFontPt + 1}pt;
  line-height: 1.32;
  font-weight: 600;
  color: #292723;
  break-inside: avoid;
  page-break-inside: avoid;
  break-after: avoid;
  page-break-after: avoid;
}

#${PRINT_PORTAL_ID} p {
  margin: 0 0 6pt;
  color: #292723;
  orphans: 3;
  widows: 3;
}

#${PRINT_PORTAL_ID} ul,
#${PRINT_PORTAL_ID} ol {
  margin: 0 0 7pt;
  padding-left: 16pt;
  color: #292723;
}

#${PRINT_PORTAL_ID} li {
  margin: 0 0 2.5pt;
  break-inside: avoid;
  page-break-inside: avoid;
}

#${PRINT_PORTAL_ID} ul.gradly-print-checklist {
  list-style: none;
  padding-left: 2pt;
}

#${PRINT_PORTAL_ID} .gradly-print-check-item {
  display: flex;
  align-items: flex-start;
  gap: 6pt;
  break-inside: avoid;
  page-break-inside: avoid;
}

#${PRINT_PORTAL_ID} .gradly-print-checkbox {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 9pt;
  height: 9pt;
  margin-top: 2pt;
  flex-shrink: 0;
  border: 1pt solid #665F54;
  border-radius: 1.5pt;
  font-size: 7.5pt;
  line-height: 1;
  font-weight: 700;
  color: #ffffff;
  background: #ffffff;
}

#${PRINT_PORTAL_ID} .gradly-print-checkbox.is-checked {
  border-color: ${accentHex};
  background: ${accentHex};
  color: #ffffff;
}

#${PRINT_PORTAL_ID} mark {
  background: ${markBg} !important;
  color: #292723 !important;
  padding: 0 2.5pt;
  border-radius: 2pt;
}

#${PRINT_PORTAL_ID} code {
  background: ${codeBg} !important;
  color: #292723 !important;
  padding: 0.5pt 2.5pt;
  border-radius: 2pt;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.88em;
}

#${PRINT_PORTAL_ID} .gradly-print-table-wrap {
  margin: 6pt 0 10pt;
  overflow: visible !important;
}

#${PRINT_PORTAL_ID} table.gradly-print-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: auto;
  font-size: 0.9em;
  color: #292723;
}

#${PRINT_PORTAL_ID} table.gradly-print-table.is-compact {
  break-inside: avoid;
  page-break-inside: avoid;
}

#${PRINT_PORTAL_ID} table.gradly-print-table thead {
  display: table-header-group;
}

#${PRINT_PORTAL_ID} table.gradly-print-table tr {
  break-inside: avoid;
  page-break-inside: avoid;
}

#${PRINT_PORTAL_ID} table.gradly-print-table th,
#${PRINT_PORTAL_ID} table.gradly-print-table td {
  border: 0.75pt solid #CFC5B4;
  padding: 4.5pt 6pt;
  text-align: left;
  vertical-align: top;
  overflow-wrap: anywhere;
  word-break: normal;
}

#${PRINT_PORTAL_ID} table.gradly-print-table th {
  background: ${tableHeaderBg} !important;
  font-weight: 700;
  color: #292723;
}

#${PRINT_PORTAL_ID} .gradly-print-equation {
  margin: 6pt 0 9pt;
  padding: 7pt 9pt;
  border: 0.75pt solid #DDD4C3;
  border-radius: 3pt;
  background: ${subtleBg} !important;
  text-align: center;
  overflow: visible !important;
  break-inside: avoid;
  page-break-inside: avoid;
}

#${PRINT_PORTAL_ID} .gradly-print-equation .katex-display {
  margin: 0 !important;
  max-width: 100%;
  overflow: visible !important;
}

#${PRINT_PORTAL_ID} .gradly-print-equation .katex {
  font-size: 0.96em;
  max-width: 100%;
}

#${PRINT_PORTAL_ID} .gradly-print-callout {
  margin: 6pt 0 9pt;
  padding: 6.5pt 9pt;
  border: 0.75pt solid #DDD4C3;
  border-left-width: 3pt;
  border-radius: 0 3pt 3pt 0;
  background: ${subtleBg} !important;
}

#${PRINT_PORTAL_ID} .gradly-print-callout.is-short {
  break-inside: avoid;
  page-break-inside: avoid;
}

#${PRINT_PORTAL_ID} .gradly-print-callout-tag {
  margin: 0 0 2pt;
  font-size: 0.78em;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

#${PRINT_PORTAL_ID} .gradly-print-figure {
  margin: 8pt 0 10pt;
  text-align: center;
  break-inside: avoid;
  page-break-inside: avoid;
}

#${PRINT_PORTAL_ID} .gradly-print-figure img {
  display: block;
  max-width: 100%;
  max-height: 185mm;
  width: auto;
  height: auto;
  margin: 0 auto;
  object-fit: contain;
  border: 0.75pt solid #DDD4C3;
  border-radius: 3pt;
}

#${PRINT_PORTAL_ID} .gradly-print-figcaption {
  margin-top: 3pt;
  font-size: 0.8em;
  color: #665F54;
}

#${PRINT_PORTAL_ID} .gradly-print-img-fallback {
  padding: 8pt 10pt;
  border: 0.75pt dashed #CFC5B4;
  border-radius: 3pt;
  background: ${subtleBg};
  color: #665F54;
  font-size: 0.85em;
}

#${PRINT_PORTAL_ID} .gradly-print-pagebreak {
  break-before: page;
  page-break-before: always;
  height: 0;
  margin: 0;
  padding: 0;
}
`;
}

export function populatePrintDocumentDom(
  container: HTMLElement,
  options: {
    title: string;
    subjectName?: string;
    chapterTitle?: string;
    design: StudioDesignConfig;
    blocks: StudioBlock[];
  }
): void {
  const { title, subjectName, chapterTitle, design, blocks } = options;
  const inkFriendly = Boolean(design.inkFriendly);
  const root = document.createElement('article');
  root.className = 'gradly-print-doc';

  // Document header banner
  const docHeader = document.createElement('header');
  docHeader.className = 'gradly-print-doc-header';

  if (design.showSubjectHeader !== false && (subjectName || chapterTitle)) {
    const subP = document.createElement('p');
    subP.className = 'gradly-print-subject';
    subP.textContent = [subjectName, chapterTitle].filter(Boolean).join(' · ');
    docHeader.appendChild(subP);
  }

  const titleEl = document.createElement('h1');
  titleEl.className = 'gradly-print-title';
  titleEl.textContent = title.trim() || 'Untitled Study Note';
  docHeader.appendChild(titleEl);
  root.appendChild(docHeader);

  for (const block of blocks) {
    if (block.type === 'pageBreak') {
      const pb = document.createElement('div');
      pb.className = 'gradly-print-pagebreak';
      pb.setAttribute('aria-hidden', 'true');
      root.appendChild(pb);
      continue;
    }

    if (block.type === 'heading1' || block.type === 'heading2' || block.type === 'heading3') {
      const tag = block.type === 'heading1' ? 'h1' : block.type === 'heading2' ? 'h2' : 'h3';
      const h = document.createElement(tag);
      h.innerHTML = renderInlineRichHtml(block.text);
      root.appendChild(h);
      continue;
    }

    if (block.type === 'paragraph') {
      const p = document.createElement('p');
      p.innerHTML = renderInlineRichHtml(block.text);
      root.appendChild(p);
      continue;
    }

    if (block.type === 'bulletList' || block.type === 'orderedList') {
      const list = document.createElement(block.type === 'orderedList' ? 'ol' : 'ul');
      for (const item of block.items ?? []) {
        const li = document.createElement('li');
        li.innerHTML = renderInlineRichHtml(item);
        list.appendChild(li);
      }
      root.appendChild(list);
      continue;
    }

    if (block.type === 'checklist') {
      const list = document.createElement('ul');
      list.className = 'gradly-print-checklist';
      for (const item of block.checklist ?? []) {
        const li = document.createElement('li');
        li.className = 'gradly-print-check-item';
        const box = document.createElement('span');
        box.className = item.checked ? 'gradly-print-checkbox is-checked' : 'gradly-print-checkbox';
        box.textContent = item.checked ? '✓' : '';
        box.setAttribute('aria-hidden', 'true');
        const txt = document.createElement('span');
        txt.innerHTML = renderInlineRichHtml(item.text);
        li.appendChild(box);
        li.appendChild(txt);
        list.appendChild(li);
      }
      root.appendChild(list);
      continue;
    }

    if (block.type === 'table' && block.rows && block.rows.length > 0) {
      const wrap = document.createElement('div');
      wrap.className = 'gradly-print-table-wrap';
      const table = document.createElement('table');
      table.className =
        block.rows.length <= 4 ? 'gradly-print-table is-compact' : 'gradly-print-table';

      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      for (const cell of block.rows[0]) {
        const th = document.createElement('th');
        th.innerHTML = renderInlineRichHtml(cell);
        headRow.appendChild(th);
      }
      thead.appendChild(headRow);
      table.appendChild(thead);

      if (block.rows.length > 1) {
        const tbody = document.createElement('tbody');
        for (const row of block.rows.slice(1)) {
          const tr = document.createElement('tr');
          for (const cell of row) {
            const td = document.createElement('td');
            td.innerHTML = renderInlineRichHtml(cell);
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
        table.appendChild(tbody);
      }

      wrap.appendChild(table);
      root.appendChild(wrap);
      continue;
    }

    if (block.type === 'equation') {
      const eq = document.createElement('div');
      eq.className = 'gradly-print-equation';
      eq.innerHTML = renderDisplayMathHtml(block.text);
      root.appendChild(eq);
      continue;
    }

    if (block.type === 'callout') {
      const box = document.createElement('div');
      const isShort = (block.text ?? '').length <= 750;
      box.className = isShort ? 'gradly-print-callout is-short' : 'gradly-print-callout';
      const stripe = inkFriendly
        ? '#292723'
        : block.calloutTag === 'source'
        ? '#0F766E'
        : block.calloutTag === 'added'
        ? '#FF6A00'
        : '#665F54';
      box.style.borderLeftColor = stripe;

      if (block.calloutTag && block.calloutTag !== 'note') {
        const tagEl = document.createElement('p');
        tagEl.className = 'gradly-print-callout-tag';
        tagEl.style.color = stripe;
        tagEl.textContent =
          block.calloutTag === 'source' ? 'Source-Supported' : 'Added Explanation';
        box.appendChild(tagEl);
      }
      const body = document.createElement('div');
      body.innerHTML = renderInlineRichHtml(block.text);
      box.appendChild(body);
      root.appendChild(box);
      continue;
    }

    if (block.type === 'image' && block.imageSrc) {
      const figure = document.createElement('figure');
      figure.className = 'gradly-print-figure';
      if (isSafePrintImageUrl(block.imageSrc)) {
        const img = document.createElement('img');
        img.src = block.imageSrc;
        img.alt = block.imageAlt || 'Study diagram';
        img.loading = 'eager';
        img.decoding = 'sync';
        img.referrerPolicy = 'no-referrer';
        figure.appendChild(img);
      } else {
        const fb = document.createElement('div');
        fb.className = 'gradly-print-img-fallback';
        fb.textContent = `[Image skipped: ${block.imageAlt || 'Unsupported image URL'}]`;
        figure.appendChild(fb);
      }
      if (block.imageAlt) {
        const cap = document.createElement('figcaption');
        cap.className = 'gradly-print-figcaption';
        cap.textContent = block.imageAlt;
        figure.appendChild(cap);
      }
      root.appendChild(figure);
    }
  }

  container.innerHTML = '';
  container.appendChild(root);
}

async function waitForFontsReady(font: StudioFontFamily, timeoutMs = 4500): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const loadTasks: Promise<unknown>[] = [document.fonts.ready];

  const primary =
    font === 'Noto Serif'
      ? 'Noto Serif'
      : font === 'Noto Sans Bengali'
      ? 'Noto Sans Bengali'
      : font === 'Noto Serif Bengali'
      ? 'Noto Serif Bengali'
      : font === 'Figtree'
      ? 'Figtree'
      : font === 'Outfit'
      ? 'Outfit'
      : 'Noto Sans';

  try {
    loadTasks.push(document.fonts.load(`400 14pt "${primary}"`, 'Gradly Study Notes'));
    loadTasks.push(document.fonts.load(`700 14pt "${primary}"`, 'Gradly Study Notes'));
    loadTasks.push(document.fonts.load('400 14pt "Noto Sans Bengali"', 'অসমীয়া অধ্যয়ন'));
    loadTasks.push(document.fonts.load('700 14pt "Noto Sans Bengali"', 'অসমীয়া অধ্যয়ন'));
    loadTasks.push(document.fonts.load('400 14pt "KaTeX_Main"', 'x=y+1'));
  } catch {
    // Ignore FontFaceSet query errors on older browsers
  }

  await Promise.race([
    Promise.allSettled(loadTasks),
    new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
  ]);
}

async function waitForImagesReady(
  container: HTMLElement,
  timeoutMs = 6000
): Promise<{ brokenCount: number }> {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return { brokenCount: 0 };

  let brokenCount = 0;

  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          const replaceWithFallback = () => {
            brokenCount += 1;
            const fb = document.createElement('div');
            fb.className = 'gradly-print-img-fallback';
            fb.textContent = `[Diagram failed to load: ${img.alt || 'Image'}]`;
            img.replaceWith(fb);
            resolve();
          };

          if (img.complete) {
            if (img.naturalWidth > 0) {
              if (typeof img.decode === 'function') {
                img.decode().then(() => resolve(), () => resolve());
              } else {
                resolve();
              }
            } else {
              replaceWithFallback();
            }
            return;
          }

          let settled = false;
          const finishOk = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            if (img.naturalWidth > 0) {
              if (typeof img.decode === 'function') {
                img.decode().then(() => resolve(), () => resolve());
              } else {
                resolve();
              }
            } else {
              replaceWithFallback();
            }
          };
          const finishErr = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            replaceWithFallback();
          };

          const timer = window.setTimeout(finishErr, timeoutMs);
          img.addEventListener('load', finishOk, { once: true });
          img.addEventListener('error', finishErr, { once: true });
        })
    )
  );

  return { brokenCount };
}

function fitWideEquationsForPrint(container: HTMLElement): void {
  const eqBoxes = Array.from(container.querySelectorAll<HTMLElement>('.gradly-print-equation'));
  for (const box of eqBoxes) {
    const katexEl = box.querySelector<HTMLElement>('.katex');
    if (!katexEl) continue;
    const avail = box.clientWidth - 24;
    const actual = katexEl.scrollWidth;
    if (avail > 0 && actual > avail) {
      const ratio = Math.max(0.62, Math.min(1, avail / actual));
      katexEl.style.fontSize = `${(ratio * 0.96).toFixed(3)}em`;
    }
  }
}

export async function exportNoteViaPrintPdf(
  options: PrintPdfExportOptions
): Promise<PrintPdfExportResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('PDF export requires a browser window.');
  }
  if (typeof window.print !== 'function') {
    throw new Error(
      'This browser does not expose window.print(). Open this page in Chrome, Safari, Edge, or Firefox and use Save as PDF.'
    );
  }

  const rawBlocks = parseMarkdownToBlocks(options.content || '');
  const blocks = normalizeBlocksForPrint(rawBlocks);
  const cleanTitle = (options.title || '').trim();
  if (blocks.length === 0 && !cleanTitle) {
    throw new Error('This note is empty. Add some text, headings, or equations before exporting to PDF.');
  }

  // Tear down any previous print state
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  const warnings: string[] = [];
  const originalTitle = document.title;

  options.onProgress?.({
    stage: 'layout',
    percent: 20,
    message: 'Preparing A4 layout, equations, and tables…',
  });

  const styleEl = document.createElement('style');
  styleEl.id = PRINT_STYLE_ID;
  styleEl.textContent = buildDedicatedA4PrintCss({ design: options.design });

  const portalEl = document.createElement('div');
  portalEl.id = PRINT_PORTAL_ID;
  portalEl.setAttribute('aria-hidden', 'true');

  populatePrintDocumentDom(portalEl, {
    title: cleanTitle || 'Gradly Study Notes',
    subjectName: options.subjectName,
    chapterTitle: options.chapterTitle,
    design: options.design,
    blocks,
  });

  document.head.appendChild(styleEl);
  document.body.appendChild(portalEl);

  let cleaned = false;
  let fallbackTimer: number | null = null;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    window.removeEventListener('afterprint', onAfterPrint);
    document.documentElement.classList.remove(PRINTING_HTML_CLASS);
    document.title = originalTitle;
    portalEl.remove();
    styleEl.remove();
    if (activeCleanup === cleanup) activeCleanup = null;
  };
  const onAfterPrint = () => {
    cleanup();
  };
  activeCleanup = cleanup;

  try {
    options.onProgress?.({
      stage: 'fonts',
      percent: 50,
      message: 'Loading Assamese, Latin, and KaTeX math fonts…',
    });

    // Only await fonts if not already loaded, preserving user activation on fast mobile taps
    const fontsAlreadyReady = document.fonts?.status === 'loaded';
    if (!fontsAlreadyReady) {
      await waitForFontsReady(options.design.fontFamily, 4500);
    }

    options.onProgress?.({
      stage: 'images',
      percent: 75,
      message: 'Preparing embedded diagrams and images…',
    });

    const imgs = Array.from(portalEl.querySelectorAll('img'));
    const hasPendingImages = imgs.some((img) => !img.complete);
    let brokenImages = 0;
    if (hasPendingImages || imgs.some((img) => img.complete && img.naturalWidth === 0)) {
      const res = await waitForImagesReady(portalEl, 6000);
      brokenImages = res.brokenCount;
    } else if (imgs.length > 0) {
      // Check already-complete images synchronously
      for (const img of imgs) {
        if (img.naturalWidth === 0) {
          brokenImages += 1;
          const fb = document.createElement('div');
          fb.className = 'gradly-print-img-fallback';
          fb.textContent = `[Diagram failed to load: ${img.alt || 'Image'}]`;
          img.replaceWith(fb);
        }
      }
    }

    if (brokenImages > 0) {
      warnings.push(
        `${brokenImages} embedded image${brokenImages === 1 ? '' : 's'} could not be loaded and ${
          brokenImages === 1 ? 'was' : 'were'
        } replaced with caption placeholders.`
      );
    }

    fitWideEquationsForPrint(portalEl);

    options.onProgress?.({
      stage: 'print',
      percent: 95,
      message: 'Opening A4 Print / Save as PDF dialog…',
    });

    const safeFileTitle = (cleanTitle || 'Gradly Study Notes')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .slice(0, 80);
    document.title = safeFileTitle;
    document.documentElement.classList.add(PRINTING_HTML_CLASS);

    window.addEventListener('afterprint', onAfterPrint, { once: true });
    // Fallback cleanup for mobile browsers that defer or skip afterprint
    fallbackTimer = window.setTimeout(cleanup, 60000);

    // Trigger native Print / Save as PDF dialog
    window.print();

    // Estimate pages based on rendered scroll height vs A4 printable height (~260mm = 982px at 96dpi)
    const renderedPx = portalEl.scrollHeight || 0;
    const pageEstimate = Math.max(1, Math.ceil(renderedPx / 960));

    options.onProgress?.({
      stage: 'done',
      percent: 100,
      message: 'Print dialog ready — choose "Save as PDF" (or Share → Save as PDF on mobile).',
    });

    return {
      pageEstimate,
      blockCount: blocks.length,
      brokenImages,
      warnings,
    };
  } catch (err) {
    cleanup();
    const message =
      err instanceof Error ? err.message : 'Could not open the Print / Save as PDF dialog.';
    options.onProgress?.({
      stage: 'error',
      percent: 0,
      message,
    });
    throw new Error(message);
  }
}
