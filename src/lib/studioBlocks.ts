import DOMPurify from 'dompurify';
import katex from 'katex';

export type StudioBlockType =
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'paragraph'
  | 'bulletList'
  | 'orderedList'
  | 'checklist'
  | 'table'
  | 'equation'
  | 'image'
  | 'callout'
  | 'pageBreak';

export interface ChecklistItem {
  text: string;
  checked: boolean;
}

export interface StudioBlock {
  id: string;
  type: StudioBlockType;
  text: string;
  items?: string[];
  checklist?: ChecklistItem[];
  rows?: string[][];
  imageSrc?: string;
  imageAlt?: string;
  calloutTag?: 'source' | 'added' | 'note';
}

let blockCounter = 0;
export function nextBlockId(): string {
  blockCounter += 1;
  return `blk_${Date.now().toString(36)}_${blockCounter}`;
}

/**
 * Parses structured Notes Studio Markdown (headings, lists, checklists, GFM tables,
 * $$...$$ math equations, ![alt](url) images, > [Source-Supported] / [Added Explanation] callouts,
 * and <!-- PAGEBREAK --> markers) into editable StudioBlock objects.
 */
export function parseMarkdownToBlocks(markdown: string): StudioBlock[] {
  const normalized = (markdown ?? '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: StudioBlock[] = [];
  let i = 0;

  const isTableSeparator = (line: string) =>
    /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line);

  const splitTableRow = (line: string): string[] => {
    const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return trimmed.split('|').map((c) => c.trim());
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Page break marker
    if (/^<!--\s*pagebreak\s*-->$/i.test(trimmed) || /^---\s*pagebreak\s*---$/i.test(trimmed)) {
      blocks.push({ id: nextBlockId(), type: 'pageBreak', text: '' });
      i += 1;
      continue;
    }

    // Display equation block $$ ... $$
    if (trimmed.startsWith('$$')) {
      if (trimmed.endsWith('$$') && trimmed.length > 4) {
        blocks.push({
          id: nextBlockId(),
          type: 'equation',
          text: trimmed.slice(2, -2).trim(),
        });
        i += 1;
        continue;
      }
      const eqLines: string[] = [trimmed.slice(2)];
      i += 1;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        eqLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        const last = lines[i].trim();
        eqLines.push(last.slice(0, -2));
        i += 1;
      }
      blocks.push({
        id: nextBlockId(),
        type: 'equation',
        text: eqLines.join('\n').trim(),
      });
      continue;
    }

    // Headings
    if (trimmed.startsWith('### ')) {
      blocks.push({ id: nextBlockId(), type: 'heading3', text: trimmed.slice(4).trim() });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push({ id: nextBlockId(), type: 'heading2', text: trimmed.slice(3).trim() });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push({ id: nextBlockId(), type: 'heading1', text: trimmed.slice(2).trim() });
      i += 1;
      continue;
    }

    // Image ![alt](src)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const alt = imgMatch[1].trim();
      const src = imgMatch[2].trim();
      if (/^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,|\/assets\/)/i.test(src)) {
        blocks.push({
          id: nextBlockId(),
          type: 'image',
          text: alt,
          imageAlt: alt,
          imageSrc: src,
        });
        i += 1;
        continue;
      }
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const rows: string[][] = [splitTableRow(trimmed)];
      i += 2; // skip header + separator
      while (i < lines.length && lines[i].trim().includes('|')) {
        const row = splitTableRow(lines[i]);
        if (row.length > 0) rows.push(row);
        i += 1;
      }
      const colCount = Math.max(...rows.map((r) => r.length), 1);
      const normalizedRows = rows.map((r) => {
        const copy = [...r];
        while (copy.length < colCount) copy.push('');
        return copy.slice(0, colCount);
      });
      blocks.push({
        id: nextBlockId(),
        type: 'table',
        text: '',
        rows: normalizedRows,
      });
      continue;
    }

    // Blockquote / Source-vs-Added Callout
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const combined = quoteLines.join(' ').trim();
      let calloutTag: 'source' | 'added' | 'note' = 'note';
      let cleanText = combined;
      if (/^\[Source-Supported\]/i.test(combined)) {
        calloutTag = 'source';
        cleanText = combined.replace(/^\[Source-Supported\]\s*/i, '');
      } else if (/^\[Added Explanation\]/i.test(combined)) {
        calloutTag = 'added';
        cleanText = combined.replace(/^\[Added Explanation\]\s*/i, '');
      }
      blocks.push({
        id: nextBlockId(),
        type: 'callout',
        text: cleanText,
        calloutTag,
      });
      continue;
    }

    // Checklist - [ ] / - [x]
    if (/^[-*]\s+\[[ xX]\]\s+/.test(trimmed)) {
      const checklist: ChecklistItem[] = [];
      while (i < lines.length && /^[-*]\s+\[[ xX]\]\s+/.test(lines[i].trim())) {
        const m = lines[i].trim().match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (m) {
          checklist.push({ checked: m[1].toLowerCase() === 'x', text: m[2].trim() });
        }
        i += 1;
      }
      blocks.push({ id: nextBlockId(), type: 'checklist', text: '', checklist });
      continue;
    }

    // Bullet list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim()) && !/^[-*]\s+\[[ xX]\]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      blocks.push({ id: nextBlockId(), type: 'bulletList', text: '', items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push({ id: nextBlockId(), type: 'orderedList', text: '', items });
      continue;
    }

    // Paragraph (gather consecutive plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith('#') ||
        cur.startsWith('$$') ||
        cur.startsWith('>') ||
        /^[-*+]\s+/.test(cur) ||
        /^\d+[.)]\s+/.test(cur) ||
        /^<!--\s*pagebreak\s*-->$/i.test(cur) ||
        /^!\[[^\]]*\]\([^)]+\)$/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(lines[i].trimEnd());
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({
        id: nextBlockId(),
        type: 'paragraph',
        text: paraLines.join('\n').trim(),
      });
    } else {
      // Safeguard against infinite loop
      blocks.push({ id: nextBlockId(), type: 'paragraph', text: trimmed });
      i += 1;
    }
  }

  return blocks;
}

export function serializeBlocksToMarkdown(blocks: StudioBlock[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'heading1':
          return `# ${b.text.trim()}`;
        case 'heading2':
          return `## ${b.text.trim()}`;
        case 'heading3':
          return `### ${b.text.trim()}`;
        case 'paragraph':
          return b.text;
        case 'bulletList':
          return (b.items ?? []).map((item) => `- ${item}`).join('\n');
        case 'orderedList':
          return (b.items ?? []).map((item, idx) => `${idx + 1}. ${item}`).join('\n');
        case 'checklist':
          return (b.checklist ?? [])
            .map((item) => `- [${item.checked ? 'x' : ' '}] ${item.text}`)
            .join('\n');
        case 'table': {
          const rows = b.rows && b.rows.length > 0 ? b.rows : [['Column 1', 'Column 2'], ['Value 1', 'Value 2']];
          const colCount = Math.max(...rows.map((r) => r.length), 1);
          const pad = (r: string[]) => {
            const c = [...r];
            while (c.length < colCount) c.push('');
            return `| ${c.slice(0, colCount).map((cell) => cell.replace(/\|/g, '\\|')).join(' | ')} |`;
          };
          const header = pad(rows[0]);
          const sep = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
          const body = rows.slice(1).map(pad);
          return [header, sep, ...body].join('\n');
        }
        case 'equation':
          return `$$\n${b.text.trim()}\n$$`;
        case 'image':
          return `![${(b.imageAlt ?? b.text ?? 'Diagram').replace(/[\[\]]/g, '')}](${b.imageSrc ?? ''})`;
        case 'callout': {
          const prefix =
            b.calloutTag === 'source'
              ? '[Source-Supported] '
              : b.calloutTag === 'added'
              ? '[Added Explanation] '
              : '';
          return `> ${prefix}${b.text.replace(/\n/g, ' ')}`;
        }
        case 'pageBreak':
          return '<!-- PAGEBREAK -->';
      }
    })
    .filter((chunk) => chunk !== undefined)
    .join('\n\n');
}

export function renderInlineRichHtml(raw: string): string {
  const escaped = (raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Protect inline LaTeX $...$
  const mathTokens: string[] = [];
  const withMathTokens = escaped.replace(/\$([^$\n]+?)\$/g, (_m, expr: string) => {
    const idx = mathTokens.length;
    try {
      const rendered = katex.renderToString(
        expr.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'),
        { throwOnError: false, displayMode: false }
      );
      mathTokens.push(rendered);
    } catch {
      mathTokens.push(`<code>${expr}</code>`);
    }
    return `@@MATH_${idx}@@`;
  });

  let html = withMathTokens
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<u>$1</u>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/==([^=]+)==/g, '<mark class="bg-[#FF6A00]/25 px-1 rounded">$1</mark>')
    .replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-[#EAE2D3] dark:bg-[#24221E] font-mono text-[0.9em]">$1</code>')
    .replace(/\n/g, '<br />');

  html = html.replace(/@@MATH_(\d+)@@/g, (_m, idxStr: string) => {
    return mathTokens[Number(idxStr)] ?? '';
  });

  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, mathMl: true, svg: true },
  });
}

export function renderDisplayMathHtml(latex: string): string {
  try {
    const rendered = katex.renderToString(latex || ' ', {
      throwOnError: false,
      displayMode: true,
    });
    return DOMPurify.sanitize(rendered, {
      USE_PROFILES: { html: true, mathMl: true, svg: true },
    });
  } catch {
    return `<code>${latex.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</code>`;
  }
}

/**
 * Estimates height weight per block and splits blocks into A4 pages cleanly,
 * honoring explicit `pageBreak` blocks and preventing mid-block clipping.
 */
export function paginateBlocksForA4(
  blocks: StudioBlock[],
  fontSizePt = 11,
  marginMm = 16,
  lineSpacing = 1.5
): StudioBlock[][] {
  // Approximate printable height in mm on A4 (297mm height - top/bottom margins - header/footer)
  const usableHeightMm = Math.max(120, 297 - marginMm * 2 - 24);
  const scaleFactor = (fontSizePt / 11) * (lineSpacing / 1.5);

  const estimateBlockMm = (b: StudioBlock): number => {
    switch (b.type) {
      case 'heading1':
        return 14 * scaleFactor;
      case 'heading2':
        return 11 * scaleFactor;
      case 'heading3':
        return 9 * scaleFactor;
      case 'paragraph': {
        const lines = Math.max(1, Math.ceil((b.text.length || 1) / 78) + (b.text.split('\n').length - 1));
        return (lines * 5.2 + 3.5) * scaleFactor;
      }
      case 'bulletList':
      case 'orderedList': {
        const itemCount = (b.items ?? []).reduce(
          (acc, item) => acc + Math.max(1, Math.ceil(item.length / 72)),
          0
        );
        return (Math.max(1, itemCount) * 5.4 + 4) * scaleFactor;
      }
      case 'checklist': {
        const itemCount = (b.checklist ?? []).reduce(
          (acc, item) => acc + Math.max(1, Math.ceil(item.text.length / 70)),
          0
        );
        return (Math.max(1, itemCount) * 5.6 + 4) * scaleFactor;
      }
      case 'table':
        return ((b.rows?.length ?? 2) * 8.5 + 8) * scaleFactor;
      case 'equation':
        return 18 * scaleFactor;
      case 'image':
        return 64;
      case 'callout': {
        const lines = Math.max(1, Math.ceil((b.text.length || 1) / 72));
        return (lines * 5.4 + 9) * scaleFactor;
      }
      case 'pageBreak':
        return 0;
    }
  };

  const pages: StudioBlock[][] = [[]];
  let currentHeight = 0;

  for (const block of blocks) {
    if (block.type === 'pageBreak') {
      if (pages[pages.length - 1].length > 0) {
        pages.push([]);
        currentHeight = 0;
      }
      continue;
    }
    const h = estimateBlockMm(block);
    if (currentHeight > 0 && currentHeight + h > usableHeightMm) {
      pages.push([block]);
      currentHeight = h;
    } else {
      pages[pages.length - 1].push(block);
      currentHeight += h;
    }
  }

  return pages.filter((p) => p.length > 0).length > 0
    ? pages.filter((p, idx) => p.length > 0 || idx === 0)
    : [[]];
}

export function countWords(markdown: string): number {
  const cleaned = (markdown ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/[$#*`>|_-]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}
