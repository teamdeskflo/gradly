import DOMPurify from 'dompurify';
import katex from 'katex';
import { Marked, type Token } from 'marked';

export type MarkdownSegment =
  | { type: 'html'; html: string }
  | { type: 'table'; html: string }
  | { type: 'math-display'; html: string }
  | { type: 'code'; lang: string; code: string };

interface MathEntry {
  html: string;
  display: boolean;
}

const mdParser = new Marked({
  gfm: true,
  breaks: true,
});

mdParser.use({
  renderer: {
    link(token) {
      const rawHref = token.href || '';
      const text = this.parser.parseInline(token.tokens);
      const titleAttr = token.title ? ` title="${escapeHtmlAttr(token.title)}"` : '';
      const safeHref = rawHref.trim();
      const isHttp = /^https?:\/\//i.test(safeHref) || safeHref.startsWith('#') || safeHref.startsWith('/');
      if (!isHttp) {
        return `<span>${text}</span>`;
      }
      return `<a href="${escapeHtmlAttr(safeHref)}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
  },
});

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeUntrustedHtml(html: string): string {
  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function') {
    return String(
      DOMPurify.sanitize(html, {
        FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'select'],
        FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onmouseenter', 'style'],
        ADD_ATTR: ['target', 'rel'],
      })
    );
  }
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<(iframe|object|embed|form|input|textarea|select)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|input)\b[^>]*\/?>/gi, '')
    .replace(/\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/href\s*=\s*(['"])\s*javascript:[^'"]*\1/gi, 'href="#"');
}

function sanitizeKatexHtml(html: string): string {
  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function') {
    return String(
      DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true, mathMl: true, svg: true },
        FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'],
        FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus'],
      })
    );
  }
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

function renderKatexSafe(tex: string, displayMode: boolean): string {
  const cleaned = tex.trim();
  if (!cleaned) return '';
  const rendered = katex.renderToString(cleaned, {
    displayMode,
    throwOnError: false,
    strict: 'ignore',
    trust: false,
    output: 'htmlAndMathml',
  });
  return sanitizeKatexHtml(rendered);
}

function isOnlyDisplayToken(token: Token): string | null {
  if (token.type !== 'paragraph') return null;
  const trimmed = token.raw.trim();
  const m = trimmed.match(/^GRADLYMATHDISPLAY(\d+)TOKEN$/);
  return m ? m[1] : null;
}

/**
 * Strips complete or partial trailing metadata markers emitted by the backend
 * streaming instructions so raw HTML comments never flash in the chat UI.
 */
export function stripStreamingMarkers(raw: string): string {
  if (!raw) return '';
  let out = raw;
  const structStart = out.indexOf('<!-- GRADLY_STRUCTURED -->');
  if (structStart >= 0) {
    out = out.slice(0, structStart);
  }
  out = out.replace(/<!--\s*GROUNDING:\s*(?:source_based|mixed|general)\s*-->/gi, '');
  // Trim incomplete trailing HTML comment marker during live streaming
  const lastCommentOpen = out.lastIndexOf('<!--');
  if (lastCommentOpen >= 0 && out.indexOf('-->', lastCommentOpen) === -1) {
    out = out.slice(0, lastCommentOpen);
  }
  return out.trimEnd();
}

/**
 * Protects fenced/inline code first, then extracts KaTeX math expressions
 * ($$...$$, \[...\], \(...\), and currency-safe $...$) into placeholders
 * before parsing GFM Markdown via marked and sanitizing with DOMPurify.
 */
export function parseMarkdownMathSegments(raw: string): MarkdownSegment[] {
  const input = stripStreamingMarkers(raw).replace(/\r\n/g, '\n');
  if (!input.trim()) return [];

  const mathEntries: MathEntry[] = [];
  const registerMath = (tex: string, display: boolean): string => {
    const id = mathEntries.length;
    mathEntries.push({
      html: renderKatexSafe(tex, display),
      display,
    });
    return display ? `GRADLYMATHDISPLAY${id}TOKEN` : `GRADLYMATHINLINE${id}TOKEN`;
  };

  let out = '';
  let i = 0;
  const len = input.length;

  const isAtLineStart = (idx: number): boolean => {
    if (idx === 0) return true;
    let k = idx - 1;
    while (k >= 0 && (input[k] === ' ' || input[k] === '\t')) {
      k -= 1;
    }
    return k < 0 || input[k] === '\n';
  };

  while (i < len) {
    // 1. Fenced code blocks (``` or ~~~ at start of line) — copy verbatim without touching math
    if ((input[i] === '`' || input[i] === '~') && isAtLineStart(i)) {
      const fenceChar = input[i];
      let fenceLen = 0;
      while (i + fenceLen < len && input[i + fenceLen] === fenceChar) {
        fenceLen += 1;
      }
      if (fenceLen >= 3) {
        const lineEnd = input.indexOf('\n', i);
        if (lineEnd === -1) {
          out += input.slice(i);
          i = len;
          continue;
        }
        let searchPos = lineEnd + 1;
        let closeEnd = len;
        while (searchPos < len) {
          const nextNl = input.indexOf('\n', searchPos);
          const endOfLine = nextNl === -1 ? len : nextNl;
          const line = input.slice(searchPos, endOfLine).trim();
          if (
            line.length >= fenceLen &&
            line.split('').every((ch) => ch === fenceChar)
          ) {
            closeEnd = nextNl === -1 ? len : nextNl + 1;
            break;
          }
          searchPos = nextNl === -1 ? len : nextNl + 1;
        }
        out += input.slice(i, closeEnd);
        i = closeEnd;
        continue;
      }
    }

    // 2. Inline code spans (`...` or ``...``) — copy verbatim
    if (input[i] === '`') {
      let tickLen = 0;
      while (i + tickLen < len && input[i + tickLen] === '`') {
        tickLen += 1;
      }
      let j = i + tickLen;
      let foundClose = -1;
      while (j < len) {
        if (input[j] === '`') {
          let closeTicks = 0;
          while (j + closeTicks < len && input[j + closeTicks] === '`') {
            closeTicks += 1;
          }
          if (closeTicks === tickLen) {
            foundClose = j + closeTicks;
            break;
          }
          j += closeTicks;
          continue;
        }
        if (input[j] === '\n' && input[j + 1] === '\n') {
          break;
        }
        j += 1;
      }
      if (foundClose !== -1) {
        out += input.slice(i, foundClose);
        i = foundClose;
        continue;
      }
      out += input.slice(i, i + tickLen);
      i += tickLen;
      continue;
    }

    // 3. Backslash escapes & LaTeX bracket/paren delimiters: \[...\] and \(...\)
    if (input[i] === '\\') {
      const next = input[i + 1];
      if (next === '[') {
        let j = i + 2;
        let found = -1;
        while (j < len - 1) {
          if (input[j] === '\\' && input[j + 1] === '\\') {
            j += 2;
            continue;
          }
          if (input[j] === '\\' && input[j + 1] === ']') {
            found = j;
            break;
          }
          j += 1;
        }
        if (found !== -1) {
          const tex = input.slice(i + 2, found);
          const token = registerMath(tex, true);
          const lineStart = input.lastIndexOf('\n', i - 1) + 1;
          const beforeOnLine = input.slice(lineStart, i).trim();
          const lineEndIdx = input.indexOf('\n', found + 2);
          const afterOnLine = input
            .slice(found + 2, lineEndIdx === -1 ? len : lineEndIdx)
            .trim();
          if (!beforeOnLine && !afterOnLine) {
            out += `\n\n${token}\n\n`;
          } else {
            out += token;
          }
          i = found + 2;
          continue;
        }
      } else if (next === '(') {
        let j = i + 2;
        let found = -1;
        while (j < len - 1) {
          if (input[j] === '\n' && input[j + 1] === '\n') break;
          if (input[j] === '\\' && input[j + 1] === '\\') {
            j += 2;
            continue;
          }
          if (input[j] === '\\' && input[j + 1] === ')') {
            found = j;
            break;
          }
          j += 1;
        }
        if (found !== -1) {
          const tex = input.slice(i + 2, found);
          if (tex.trim()) {
            out += registerMath(tex, false);
            i = found + 2;
            continue;
          }
        }
      }

      // Escaped dollar or backslash or other escape sequence — pass through untouched
      if (i + 1 < len) {
        out += input.slice(i, i + 2);
        i += 2;
      } else {
        out += input[i];
        i += 1;
      }
      continue;
    }

    // 4. Display math $$...$$
    if (input[i] === '$' && input[i + 1] === '$') {
      let j = i + 2;
      let found = -1;
      while (j < len - 1) {
        if (input[j] === '\\' && j + 1 < len) {
          j += 2;
          continue;
        }
        if (input[j] === '$' && input[j + 1] === '$') {
          found = j;
          break;
        }
        j += 1;
      }
      if (found !== -1) {
        const tex = input.slice(i + 2, found);
        if (tex.trim()) {
          const token = registerMath(tex, true);
          const lineStart = input.lastIndexOf('\n', i - 1) + 1;
          const beforeOnLine = input.slice(lineStart, i).trim();
          const lineEndIdx = input.indexOf('\n', found + 2);
          const afterOnLine = input
            .slice(found + 2, lineEndIdx === -1 ? len : lineEndIdx)
            .trim();
          if (!beforeOnLine && !afterOnLine) {
            out += `\n\n${token}\n\n`;
          } else {
            out += token;
          }
          i = found + 2;
          continue;
        }
      }
      out += '$$';
      i += 2;
      continue;
    }

    // 5. Inline math $...$ with strict currency protection
    if (input[i] === '$') {
      const prevChar = i > 0 ? input[i - 1] : '';
      // Avoid matching identifiers like USD$50
      if (prevChar && /[A-Za-z0-9]/.test(prevChar)) {
        out += '$';
        i += 1;
        continue;
      }

      let j = i + 1;
      let found = -1;
      while (j < len) {
        if (input[j] === '\n') break; // Single-dollar math never spans lines
        if (input[j] === '`') break; // Do not cross into inline code
        if (input[j] === '\\' && j + 1 < len) {
          j += 2;
          continue;
        }
        if (input[j] === '$') {
          // Reject $$ inside single-dollar scan
          if (input[j + 1] === '$') {
            j += 2;
            continue;
          }
          const innerCandidate = input.slice(i + 1, j);
          const afterChar = input[j + 1] ?? '';
          // Reject currency sequences like "$20 and $30" or "$5-$10"
          if (afterChar && /\d/.test(afterChar)) {
            break;
          }
          if (!innerCandidate.trim()) {
            break;
          }
          const hasExplicitLatex = /\\[A-Za-z]+|[_^{}]/.test(innerCandidate);
          if (!hasExplicitLatex && (/^\s|\s$/.test(innerCandidate))) {
            break;
          }
          // Reject pure currency / numeric phrases like "$50" or "$12.50 per hour"
          if (!hasExplicitLatex && /^\d[\d,]*(\.\d+)?(\s|$)/.test(innerCandidate.trim())) {
            break;
          }
          found = j;
          break;
        }
        j += 1;
      }

      if (found !== -1) {
        const tex = input.slice(i + 1, found);
        out += registerMath(tex, false);
        i = found + 1;
        continue;
      }

      out += '$';
      i += 1;
      continue;
    }

    out += input[i];
    i += 1;
  }

  const tokens = mdParser.lexer(out);
  const segments: MarkdownSegment[] = [];
  let htmlBufferTokens: Token[] = [];

  const restoreMathTokens = (sanitizedHtml: string): string =>
    sanitizedHtml.replace(
      /GRADLYMATH(DISPLAY|INLINE)(\d+)TOKEN/g,
      (_match, _kind, idxStr: string) => mathEntries[Number(idxStr)]?.html ?? ''
    );

  const flushHtmlBuffer = () => {
    if (htmlBufferTokens.length === 0) return;
    const rawHtml = mdParser.parser(htmlBufferTokens);
    const cleanHtml = restoreMathTokens(sanitizeUntrustedHtml(rawHtml));
    if (cleanHtml.trim()) {
      segments.push({ type: 'html', html: cleanHtml });
    }
    htmlBufferTokens = [];
  };

  for (const token of tokens) {
    if (token.type === 'code') {
      flushHtmlBuffer();
      segments.push({
        type: 'code',
        lang: typeof token.lang === 'string' ? token.lang.trim() : '',
        code: token.text,
      });
      continue;
    }

    if (token.type === 'table') {
      flushHtmlBuffer();
      const rawTableHtml = mdParser.parser([token]);
      const cleanTableHtml = restoreMathTokens(sanitizeUntrustedHtml(rawTableHtml));
      if (cleanTableHtml.trim()) {
        segments.push({ type: 'table', html: cleanTableHtml });
      }
      continue;
    }

    const displayId = isOnlyDisplayToken(token);
    if (displayId !== null) {
      flushHtmlBuffer();
      const mathHtml = mathEntries[Number(displayId)]?.html ?? '';
      if (mathHtml) {
        segments.push({ type: 'math-display', html: mathHtml });
      }
      continue;
    }

    htmlBufferTokens.push(token);
  }

  flushHtmlBuffer();
  return segments;
}
