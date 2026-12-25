import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type PdfParseConstructor = new (opts: { data: Buffer | Uint8Array }) => {
  getText: () => Promise<{ text: string; total: number }>;
  destroy: () => Promise<void>;
};

let cachedPdfDocument: typeof import('pdfkit') | null = null;
function getPdfDocumentClass(): typeof import('pdfkit') {
  if (!cachedPdfDocument) {
    cachedPdfDocument = require('pdfkit');
  }
  return cachedPdfDocument!;
}

let cachedMammoth: { extractRawText: (opts: { buffer: Buffer }) => Promise<{ value?: string }> } | null = null;
function getMammoth() {
  if (!cachedMammoth) {
    cachedMammoth = require('mammoth');
  }
  return cachedMammoth!;
}

let cachedPdfParse: PdfParseConstructor | null = null;
function getPdfParseClass(): PdfParseConstructor {
  if (!cachedPdfParse) {
    const mod = require('pdf-parse') as { PDFParse: PdfParseConstructor };
    cachedPdfParse = mod.PDFParse;
  }
  return cachedPdfParse;
}

// Resolve target Firebase project ID strictly for Gradly (no Deskflo fallback)
const BLOCKED_LEGACY_PROJECT_ID = 'gen-lang-client-0251191558';
let firebaseProjectId =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.GOOGLE_CLOUD_PROJECT ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  '';

if (firebaseProjectId === BLOCKED_LEGACY_PROJECT_ID) {
  console.error(
    `[firebase-admin] Refusing blocked legacy project ID (${BLOCKED_LEGACY_PROJECT_ID}). Configure FIREBASE_PROJECT_ID=trygradly.`
  );
  firebaseProjectId = '';
}

const candidateConfigPaths = [
  path.resolve(__dirname, 'firebase-applet-config.json'),
  path.resolve(process.cwd(), 'firebase-applet-config.json'),
];
for (const cfgPath of candidateConfigPaths) {
  if (firebaseProjectId) break;
  if (fs.existsSync(cfgPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (raw.projectId && raw.projectId !== BLOCKED_LEGACY_PROJECT_ID) {
        firebaseProjectId = raw.projectId;
      }
    } catch (err) {
      console.warn('Could not read firebase-applet-config.json:', err);
    }
  }
}

if (!firebaseProjectId) {
  firebaseProjectId = 'trygradly';
}

let serviceAccountCredential: ReturnType<typeof cert> | undefined;
const rawServiceAccount = (process.env.FIREBASE_SERVICE_ACCOUNT_KEY || '').trim();
if (rawServiceAccount) {
  try {
    const parsed = JSON.parse(rawServiceAccount) as ServiceAccount & {
      project_id?: string;
      private_key?: string;
    };
    if (typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    if (parsed.project_id === BLOCKED_LEGACY_PROJECT_ID) {
      throw new Error(
        `FIREBASE_SERVICE_ACCOUNT_KEY belongs to legacy project ${BLOCKED_LEGACY_PROJECT_ID}. Supply credentials for trygradly instead.`
      );
    }
    if (parsed.project_id && parsed.project_id !== firebaseProjectId) {
      console.warn(
        `[firebase-admin] Project mismatch: FIREBASE_PROJECT_ID=${firebaseProjectId} vs serviceAccount.project_id=${parsed.project_id}. Using serviceAccount project_id.`
      );
      firebaseProjectId = parsed.project_id;
    }
    serviceAccountCredential = cert(parsed);
  } catch (err) {
    console.error('[firebase-admin] Invalid FIREBASE_SERVICE_ACCOUNT_KEY:', err instanceof Error ? err.message : 'parse error');
  }
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp(
      serviceAccountCredential
        ? { credential: serviceAccountCredential, projectId: firebaseProjectId }
        : { projectId: firebaseProjectId }
    );
const adminAuth = getAuth(adminApp);

const SERVER_DAILY_LIMIT = 40;
const dailyUsageMap = new Map<string, number>();

function getUsageKey(uid: string): string {
  return `${uid}::${new Date().toISOString().slice(0, 10)}`;
}

function getRequestsToday(uid: string): number {
  return dailyUsageMap.get(getUsageKey(uid)) ?? 0;
}

function incrementRequestsToday(uid: string): number {
  const key = getUsageKey(uid);
  const next = (dailyUsageMap.get(key) ?? 0) + 1;
  dailyUsageMap.set(key, next);
  return next;
}

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
}

async function requireVerifiedUser(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Empty token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email required to use this endpoint.' });
      return;
    }
    req.user = decoded;
    next();
  } catch (err) {
    const code = (err as { code?: string })?.code ?? 'auth/invalid-token';
    console.error(
      JSON.stringify({
        event: 'auth_token_verify_failed',
        code,
        path: req.path,
        method: req.method,
        projectId: firebaseProjectId || '(unset)',
      })
    );
    res.status(401).json({
      error: err instanceof Error ? `Invalid auth token: ${err.message}` : 'Invalid auth token.',
    });
  }
}

// ---------------------------------------------------------------------------
// AI Model Catalog & Helpers
// ---------------------------------------------------------------------------

const DEFAULT_GEMINI_MODEL =
  (process.env.GEMINI_DEFAULT_MODEL || 'gemini-3.8-flash').trim() || 'gemini-3.8-flash';
const DEFAULT_GEMINI_LITE_MODEL =
  (process.env.GEMINI_LITE_MODEL || 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite';

const GEMINI_MODELS = [
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash (Default)',
    tier: 'free' as const,
    role: 'default' as const,
    notes: 'Primary default Gemini model for full chapter notes, explanations, and Assamese/English study sheets.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite (Light Tasks)',
    tier: 'free' as const,
    role: 'lite' as const,
    notes: 'Fast Flash-Lite model for short revision notes, definitions, topic summaries, and quick checks.',
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (Fast Fallback)',
    tier: 'free' as const,
    role: 'standard' as const,
    notes: 'Lightweight fast Gemini Flash alias.',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon (Complex STEM & Math)',
    tier: 'paid' as const,
    role: 'paid' as const,
    notes: 'Requires paid-tier consent before calling.',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (Deep Reasoning)',
    tier: 'paid' as const,
    role: 'paid' as const,
    notes: 'Requires paid-tier consent before calling.',
  },
  {
    id: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro Preview (Structured Synthesis)',
    tier: 'paid' as const,
    role: 'paid' as const,
    notes: 'Requires paid-tier consent before calling.',
  },
];

const OPENAI_MODELS = [
  {
    id: 'gpt-4o-mini',
    label: 'GPT-4o Mini (Optional · Paid API)',
    tier: 'paid' as const,
    notes: 'Optional secondary provider; billed to OPENAI_API_KEY.',
  },
  {
    id: 'gpt-4o',
    label: 'GPT-4o (Optional · Paid API)',
    tier: 'paid' as const,
    notes: 'Optional secondary provider; billed to OPENAI_API_KEY.',
  },
  {
    id: 'gpt-4.1-mini',
    label: 'GPT-4.1 Mini (Optional · Paid API)',
    tier: 'paid' as const,
    notes: 'Optional secondary provider; billed to OPENAI_API_KEY.',
  },
];

const GEMINI_PAID_MODEL_IDS = new Set([
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-3.1-pro-preview',
]);

function isGeminiPaidModel(model: string): boolean {
  const clean = model.trim().toLowerCase();
  if (GEMINI_PAID_MODEL_IDS.has(clean)) return true;
  if (clean.includes('flash') || clean === 'gemini-helium' || clean === DEFAULT_GEMINI_MODEL.toLowerCase() || clean === DEFAULT_GEMINI_LITE_MODEL.toLowerCase()) {
    return false;
  }
  return clean.includes('-pro') || clean.includes('neon') || clean.includes('carbon') || clean.includes('argon');
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getOpenAiClient(): OpenAI | null {
  const apiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new OpenAI({ apiKey });
}

function isRateLimitError(err: unknown): boolean {
  const status =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  if (status === 429) return true;
  const raw = err instanceof Error ? err.message : String(err);
  return /RESOURCE_EXHAUSTED|too many requests|rate[- ]?limit|quota exceeded|\b429\b/i.test(raw);
}

function extractRetryAfterSeconds(err: unknown): number {
  const raw = err instanceof Error ? err.message : String(err);
  const secMatch = raw.match(/retry(?:Delay|[- ]?after| in)?\s*[:=]?\s*(\d+(?:\.\d+)?)\s*s/i);
  if (secMatch) {
    const n = Math.ceil(Number(secMatch[1]));
    if (Number.isFinite(n) && n > 0 && n <= 300) return n;
  }
  return 20;
}

function secondsUntilUtcMidnight(): { seconds: number; resetAt: string } {
  const now = new Date();
  const nextMidnight = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)
  );
  return {
    seconds: Math.max(60, Math.ceil((nextMidnight.getTime() - now.getTime()) / 1000)),
    resetAt: nextMidnight.toISOString(),
  };
}

function formatAiError(provider: 'gemini' | 'openai', err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (provider === 'gemini') {
    if (/PERMISSION_DENIED|API_KEY_INVALID|403|401/i.test(raw)) {
      return `Gemini API key was rejected (${raw}). Verify GEMINI_API_KEY in server / Vercel environment variables.`;
    }
    if (isRateLimitError(err)) {
      const waitSec = extractRetryAfterSeconds(err);
      return `Gemini rate limit reached (429). Your source text and draft are preserved—please retry in ${waitSec}s or switch to Flash-Lite.`;
    }
    if (/NOT_FOUND|404/i.test(raw)) {
      return `Gemini model unavailable (${raw}). Check your model ID or switch to ${DEFAULT_GEMINI_MODEL} / ${DEFAULT_GEMINI_LITE_MODEL}.`;
    }
  }
  if (provider === 'openai' && isRateLimitError(err)) {
    return 'OpenAI rate limit reached (429). Your draft is safe—retry in a moment or switch back to Gemini.';
  }
  return `${provider === 'gemini' ? 'Gemini' : 'OpenAI'} error: ${raw}`;
}

// ---------------------------------------------------------------------------
// SSRF-Safe External URL & PDF Fetcher
// ---------------------------------------------------------------------------

export type UrlExtractionErrorCode =
  | 'INVALID_URL'
  | 'SSRF_BLOCKED'
  | 'SIZE_LIMIT_EXCEEDED'
  | 'SCANNED_PDF'
  | 'UNREADABLE_CONTENT'
  | 'FETCH_FAILED';

export class UrlExtractionError extends Error {
  code: UrlExtractionErrorCode;
  httpStatus?: number;

  constructor(message: string, code: UrlExtractionErrorCode, httpStatus?: number) {
    super(message);
    this.name = 'UrlExtractionError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface FetchedUrlResult {
  text: string;
  contentType: string;
  sourceKind: 'web_page' | 'pdf_url';
  detectedTitle?: string;
  pageCount?: number;
  byteLength: number;
  finalUrl: string;
}

const MAX_HTML_URL_BYTES = 2 * 1024 * 1024;
const MAX_PDF_URL_BYTES = 10 * 1024 * 1024;

export function isPrivateOrBlockedIp(ip: string): boolean {
  if (!net.isIP(ip)) return true;
  if (ip.startsWith('::ffff:')) {
    return isPrivateOrBlockedIp(ip.slice(7));
  }
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
  return false;
}

export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new UrlExtractionError('Invalid URL format. Include http:// or https://.', 'INVALID_URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new UrlExtractionError('Only http:// and https:// URLs are allowed.', 'SSRF_BLOCKED');
  }
  if (parsed.username || parsed.password) {
    throw new UrlExtractionError('Embedded credentials in URLs are not permitted.', 'SSRF_BLOCKED');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new UrlExtractionError('Localhost, metadata, and internal hostnames are blocked.', 'SSRF_BLOCKED');
  }
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new UrlExtractionError('Private, loopback, or link-local IP addresses are blocked.', 'SSRF_BLOCKED');
    }
    return parsed;
  }
  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw new UrlExtractionError(`Could not resolve hostname "${host}". Check the URL and try again.`, 'FETCH_FAILED');
  }
  if (!records.length || records.some((r) => isPrivateOrBlockedIp(r.address))) {
    throw new UrlExtractionError('Target domain resolved to a private or unroutable IP address.', 'SSRF_BLOCKED');
  }
  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
    });
}

async function readResponseWithLimit(resp: globalThis.Response, maxBytes: number, label: string): Promise<Buffer> {
  const declaredLen = Number(resp.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    await resp.body?.cancel().catch(() => {});
    throw new UrlExtractionError(
      `${label} exceeds the ${(maxBytes / (1024 * 1024)).toFixed(0)} MB download limit.`,
      'SIZE_LIMIT_EXCEEDED'
    );
  }
  if (!resp.body) {
    const ab = await resp.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new UrlExtractionError(
        `${label} exceeds the ${(maxBytes / (1024 * 1024)).toFixed(0)} MB download limit.`,
        'SIZE_LIMIT_EXCEEDED'
      );
    }
    return Buffer.from(ab);
  }

  const reader = resp.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new UrlExtractionError(
            `${label} exceeds the ${(maxBytes / (1024 * 1024)).toFixed(0)} MB download limit.`,
            'SIZE_LIMIT_EXCEEDED'
          );
        }
        chunks.push(Buffer.from(value));
      }
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export async function fetchUrlSafely(rawUrl: string): Promise<FetchedUrlResult> {
  let currentUrl = rawUrl.trim();
  for (let hop = 0; hop < 4; hop += 1) {
    const safeUrl = await assertSafeExternalUrl(currentUrl);
    let resp: globalThis.Response;
    try {
      resp = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
        headers: {
          'User-Agent': 'GradlyNotesFetcher/1.1 (+https://gradly.study)',
          Accept: 'text/html,application/xhtml+xml,text/plain,text/markdown,application/pdf;q=0.9,*/*;q=0.5',
        },
      });
    } catch (err) {
      if (err instanceof UrlExtractionError) throw err;
      throw new UrlExtractionError(
        err instanceof Error ? `Network request failed: ${err.message}` : 'Network request failed while fetching URL.',
        'FETCH_FAILED'
      );
    }

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      await resp.body?.cancel().catch(() => {});
      if (!loc) {
        throw new UrlExtractionError(`Redirect (${resp.status}) had no Location header.`, 'FETCH_FAILED', resp.status);
      }
      currentUrl = new URL(loc, safeUrl).toString();
      continue;
    }

    if (!resp.ok) {
      await resp.body?.cancel().catch(() => {});
      const hint =
        resp.status === 401 || resp.status === 403
          ? 'The website denied automated access or requires login.'
          : resp.status === 404
          ? 'The page or PDF link was not found (404).'
          : `HTTP ${resp.status} ${resp.statusText || ''}`.trim();
      throw new UrlExtractionError(
        `${hint} Download the PDF or paste the text directly instead.`,
        'FETCH_FAILED',
        resp.status
      );
    }

    const contentType = (resp.headers.get('content-type') || 'text/plain').toLowerCase();
    const looksLikePdfByHeader =
      contentType.includes('application/pdf') ||
      contentType.includes('application/x-pdf') ||
      ((contentType.includes('octet-stream') || !contentType) && /\.pdf(?:$|[?#])/i.test(safeUrl.pathname));

    if (looksLikePdfByHeader) {
      const buf = await readResponseWithLimit(resp, MAX_PDF_URL_BYTES, 'PDF link');
      if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') {
        throw new UrlExtractionError(
          'URL claimed to be a PDF or binary download, but does not contain valid PDF data.',
          'UNREADABLE_CONTENT'
        );
      }
      const PDFParse = getPdfParseClass();
      const parser = new PDFParse({ data: buf });
      let parsedText = '';
      let pageCount = 0;
      try {
        const parsed = await parser.getText();
        parsedText = (parsed.text || '').replace(/\r\n/g, '\n').trim();
        pageCount = Number(parsed.total) || 0;
      } catch (pdfErr) {
        throw new UrlExtractionError(
          `Could not parse downloaded PDF (${pdfErr instanceof Error ? pdfErr.message : 'invalid structure'}).`,
          'UNREADABLE_CONTENT'
        );
      } finally {
        await parser.destroy().catch(() => {});
      }
      if (parsedText.replace(/\s+/g, '').length < 25) {
        throw new UrlExtractionError(
          'This PDF link appears to contain scanned images without selectable text. Upload page screenshots or paste the text instead.',
          'SCANNED_PDF'
        );
      }
      const fileTitle = decodeURIComponent(safeUrl.pathname.split('/').pop() || '')
        .replace(/\.pdf$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim();
      return {
        text: parsedText,
        contentType: 'application/pdf',
        sourceKind: 'pdf_url',
        detectedTitle: fileTitle || undefined,
        pageCount: pageCount || undefined,
        byteLength: buf.byteLength,
        finalUrl: safeUrl.toString(),
      };
    }

    const isTextualMime = /text\/|application\/(json|xml|xhtml\+xml|javascript|ld\+json)|octet-stream/i.test(contentType);
    if (!isTextualMime) {
      await resp.body?.cancel().catch(() => {});
      throw new UrlExtractionError(
        `URL returned unsupported binary content (${contentType}). Upload a PDF/DOCX/image or paste text instead.`,
        'UNREADABLE_CONTENT'
      );
    }

    const buf = await readResponseWithLimit(resp, MAX_HTML_URL_BYTES, 'Web page');
    // Sniff magic bytes in case server mislabelled a PDF as text/plain or application/octet-stream
    if (buf.subarray(0, 5).toString('latin1') === '%PDF-') {
      const PDFParse = getPdfParseClass();
      const parser = new PDFParse({ data: buf });
      let parsedText = '';
      let pageCount = 0;
      try {
        const parsed = await parser.getText();
        parsedText = (parsed.text || '').replace(/\r\n/g, '\n').trim();
        pageCount = Number(parsed.total) || 0;
      } finally {
        await parser.destroy().catch(() => {});
      }
      if (parsedText.replace(/\s+/g, '').length < 25) {
        throw new UrlExtractionError(
          'This PDF link contains no selectable text (likely scanned pages). Upload images or paste the text instead.',
          'SCANNED_PDF'
        );
      }
      return {
        text: parsedText,
        contentType: 'application/pdf',
        sourceKind: 'pdf_url',
        pageCount: pageCount || undefined,
        byteLength: buf.byteLength,
        finalUrl: safeUrl.toString(),
      };
    }

    const rawText = buf.toString('utf8');
    if (/html|xhtml/i.test(contentType) || /<html[\s>]/i.test(rawText.slice(0, 600))) {
      const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const detectedTitle = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : undefined;
      const bodyOnlyMatch = rawText.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      const htmlTarget = bodyOnlyMatch ? bodyOnlyMatch[1] : rawText;

      const cleaned = decodeHtmlEntities(
        htmlTarget
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
          .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
          .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|blockquote|section|article)>/gi, '\n')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<[^>]+>/g, ' ')
      )
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();

      if (cleaned.replace(/\s+/g, '').length < 40) {
        throw new UrlExtractionError(
          'This page returned too little readable text (it may require sign-in or render solely via client-side JavaScript). Upload a PDF or paste the text directly instead.',
          'UNREADABLE_CONTENT'
        );
      }

      return {
        text: cleaned,
        contentType,
        sourceKind: 'web_page',
        detectedTitle: detectedTitle || undefined,
        byteLength: buf.byteLength,
        finalUrl: safeUrl.toString(),
      };
    }

    const plainCleaned = rawText.trim();
    if (plainCleaned.length < 40) {
      throw new UrlExtractionError(
        'The URL returned fewer than 40 characters of readable text. Paste the study notes directly instead.',
        'UNREADABLE_CONTENT'
      );
    }

    return {
      text: plainCleaned,
      contentType,
      sourceKind: 'web_page',
      byteLength: buf.byteLength,
      finalUrl: safeUrl.toString(),
    };
  }
  throw new UrlExtractionError('Too many HTTP redirects while fetching URL.', 'FETCH_FAILED');
}

// ---------------------------------------------------------------------------
// Note Generation Prompt Builder
// ---------------------------------------------------------------------------

const NOTES_TYPE_INSTRUCTIONS: Record<string, string> = {
  complete_chapter:
    'Produce comprehensive, well-structured complete chapter notes with clear hierarchy (H1, H2, H3), core explanations, summary tables, examples, and key takeaways.',
  detailed_explanatory:
    'Produce deep step-by-step explanatory notes with clear intuition, logical flow, worked derivations/examples, and thorough coverage of every subtopic.',
  short_revision:
    'Produce crisp, high-yield bullet-point short revision notes suitable for rapid 10-minute chapter review.',
  last_minute_sheet:
    'Produce an ultra-compact last-minute exam sheet highlighting must-remember rules, memory triggers, comparison tables, and common mistakes to avoid.',
  definitions:
    'Produce a clean glossary of exact definitions, key terms, units, distinctions, and crisp one-line recall notes.',
  formula_sheet:
    'Produce an organized formula and equation sheet using LaTeX $$...$$ display equations and inline $...$ symbols, plus a Markdown table of symbols, quantities, and SI units.',
  dates_facts:
    'Produce a structured timeline and factual recall sheet using Markdown tables for dates, events, key figures, places, and facts.',
  qa_notes:
    'Produce exam-oriented questions paired with clear model answers, key marking-scheme bullet points, and short self-test checks.',
  topic_summary:
    'Produce a focused, self-contained summary of the core topic(s) found in the provided sources.',
  custom:
    'Follow the student’s custom instructions carefully while organizing clean study notes.',
};

// ---------------------------------------------------------------------------
// Genuine A4 Unicode PDF Generator (PDFKit + Noto Sans/Serif/Bengali/Math)
// ---------------------------------------------------------------------------

const NOTO_DIR = '/usr/share/fonts/truetype/noto';

function existingFont(filename: string, fallback: string): string {
  const full = path.join(NOTO_DIR, filename);
  return fs.existsSync(full) ? full : fallback;
}

const FONT_PATHS = {
  sansRegular: existingFont('NotoSans-Regular.ttf', 'Helvetica'),
  sansBold: existingFont('NotoSans-Bold.ttf', 'Helvetica-Bold'),
  sansItalic: existingFont('NotoSans-Italic.ttf', 'Helvetica-Oblique'),
  sansBoldItalic: existingFont('NotoSans-BoldItalic.ttf', 'Helvetica-BoldOblique'),
  serifRegular: existingFont('NotoSerif-Regular.ttf', 'Times-Roman'),
  serifBold: existingFont('NotoSerif-Bold.ttf', 'Times-Bold'),
  serifItalic: existingFont('NotoSerif-Italic.ttf', 'Times-Italic'),
  serifBoldItalic: existingFont('NotoSerif-BoldItalic.ttf', 'Times-BoldItalic'),
  bengaliSansRegular: existingFont('NotoSansBengali-Regular.ttf', ''),
  bengaliSansBold: existingFont('NotoSansBengali-Bold.ttf', ''),
  bengaliSerifRegular: existingFont('NotoSerifBengali-Regular.ttf', ''),
  bengaliSerifBold: existingFont('NotoSerifBengali-Bold.ttf', ''),
  devanagariRegular: existingFont('NotoSansDevanagari-Regular.ttf', ''),
  devanagariBold: existingFont('NotoSansDevanagari-Bold.ttf', ''),
  mathRegular: existingFont('NotoSansMath-Regular.ttf', ''),
};

function registerNotoFonts(doc: { registerFont: (name: string, src: string) => unknown }): void {
  const tryRegister = (name: string, p: string) => {
    if (p && p.endsWith('.ttf') && fs.existsSync(p)) {
      doc.registerFont(name, p);
    }
  };
  tryRegister('GradlySans', FONT_PATHS.sansRegular);
  tryRegister('GradlySans-Bold', FONT_PATHS.sansBold);
  tryRegister('GradlySans-Italic', FONT_PATHS.sansItalic);
  tryRegister('GradlySans-BoldItalic', FONT_PATHS.sansBoldItalic);
  tryRegister('GradlySerif', FONT_PATHS.serifRegular);
  tryRegister('GradlySerif-Bold', FONT_PATHS.serifBold);
  tryRegister('GradlySerif-Italic', FONT_PATHS.serifItalic);
  tryRegister('GradlySerif-BoldItalic', FONT_PATHS.serifBoldItalic);
  tryRegister('GradlyBengaliSans', FONT_PATHS.bengaliSansRegular);
  tryRegister('GradlyBengaliSans-Bold', FONT_PATHS.bengaliSansBold || FONT_PATHS.bengaliSansRegular);
  tryRegister('GradlyBengaliSerif', FONT_PATHS.bengaliSerifRegular || FONT_PATHS.bengaliSansRegular);
  tryRegister('GradlyBengaliSerif-Bold', FONT_PATHS.bengaliSerifBold || FONT_PATHS.bengaliSerifRegular || FONT_PATHS.bengaliSansBold);
  tryRegister('GradlyDevanagari', FONT_PATHS.devanagariRegular);
  tryRegister('GradlyDevanagari-Bold', FONT_PATHS.devanagariBold || FONT_PATHS.devanagariRegular);
  tryRegister('GradlyMath', FONT_PATHS.mathRegular || FONT_PATHS.sansRegular);
}

function latexToReadableUnicode(raw: string): string {
  let out = (raw ?? '').trim();
  const supMap: Record<string, string> = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵',
    '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻',
    n: 'ⁿ', i: 'ⁱ',
  };
  const subMap: Record<string, string> = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅',
    '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋',
    i: 'ᵢ', n: 'ₙ', x: 'ₓ',
  };

  out = out
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/\\mathbf\{([^}]*)\}/g, '$1')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^}]+)\}/g, '√($1)')
    .replace(/\\pm/g, '±')
    .replace(/\\mp/g, '∓')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\cdot/g, '·')
    .replace(/\\le(q)?/g, '≤')
    .replace(/\\ge(q)?/g, '≥')
    .replace(/\\ne(q)?/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\equiv/g, '≡')
    .replace(/\\infty/g, '∞')
    .replace(/\\sum/g, '∑')
    .replace(/\\prod/g, '∏')
    .replace(/\\int/g, '∫')
    .replace(/\\partial/g, '∂')
    .replace(/\\nabla/g, '∇')
    .replace(/\\rightarrow|\\to/g, '→')
    .replace(/\\leftarrow/g, '←')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\Leftrightarrow/g, '⇔')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\mu/g, 'μ')
    .replace(/\\pi/g, 'π')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\Sigma/g, 'Σ')
    .replace(/\\omega/g, 'ω')
    .replace(/\\Omega/g, 'Ω')
    .replace(/\\degree/g, '°')
    .replace(/\^\{([^}]+)\}/g, (_m, exp: string) =>
      exp.split('').every((c) => supMap[c]) ? exp.split('').map((c) => supMap[c]).join('') : `^(${exp})`
    )
    .replace(/\^([0-9n])/g, (_m, c: string) => supMap[c] ?? `^${c}`)
    .replace(/_\{([^}]+)\}/g, (_m, sub: string) =>
      sub.split('').every((c) => subMap[c]) ? sub.split('').map((c) => subMap[c]).join('') : `_${sub}`
    )
    .replace(/_([0-9inx])/g, (_m, c: string) => subMap[c] ?? `_${c}`)
    .replace(/\\left|\\right/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

type StyledSegment = {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  highlight: boolean;
  isMath: boolean;
};

function tokenizeInlineMarkdown(raw: string): StyledSegment[] {
  const cleaned = (raw ?? '')
    .replace(/\$([^$\n]+?)\$/g, (_m, expr: string) => `@@MATH@@${latexToReadableUnicode(expr)}@@ENDMATH@@`);

  const segments: StyledSegment[] = [];
  const pattern = /(@@MATH@@[\s\S]*?@@ENDMATH@@|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|==[^=]+==|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: cleaned.slice(lastIndex, match.index),
        bold: false,
        italic: false,
        underline: false,
        highlight: false,
        isMath: false,
      });
    }
    const token = match[0];
    if (token.startsWith('@@MATH@@')) {
      segments.push({
        text: token.slice(8, -11),
        bold: false,
        italic: false,
        underline: false,
        highlight: false,
        isMath: true,
      });
    } else if (token.startsWith('**')) {
      segments.push({
        text: token.slice(2, -2),
        bold: true,
        italic: false,
        underline: false,
        highlight: false,
        isMath: false,
      });
    } else if (token.startsWith('__')) {
      segments.push({
        text: token.slice(2, -2),
        bold: false,
        italic: false,
        underline: true,
        highlight: false,
        isMath: false,
      });
    } else if (token.startsWith('*')) {
      segments.push({
        text: token.slice(1, -1),
        bold: false,
        italic: true,
        underline: false,
        highlight: false,
        isMath: false,
      });
    } else if (token.startsWith('==')) {
      segments.push({
        text: token.slice(2, -2),
        bold: true,
        italic: false,
        underline: false,
        highlight: true,
        isMath: false,
      });
    } else if (token.startsWith('`')) {
      segments.push({
        text: token.slice(1, -1),
        bold: false,
        italic: false,
        underline: false,
        highlight: false,
        isMath: true,
      });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < cleaned.length) {
    segments.push({
      text: cleaned.slice(lastIndex),
      bold: false,
      italic: false,
      underline: false,
      highlight: false,
      isMath: false,
    });
  }

  return segments.length
    ? segments
    : [{ text: '', bold: false, italic: false, underline: false, highlight: false, isMath: false }];
}

type ScriptKind = 'latin' | 'bengali' | 'devanagari' | 'math';

function classifyCharScript(ch: string): ScriptKind {
  const code = ch.codePointAt(0) ?? 0;
  // Bengali & Assamese block (U+0980..U+09FF)
  if (code >= 0x0980 && code <= 0x09ff) return 'bengali';
  // Devanagari block (U+0900..U+097F)
  if (code >= 0x0900 && code <= 0x097f) return 'devanagari';
  // Math, Greek, superscript/subscript, arrows, operators
  if (
    (code >= 0x0370 && code <= 0x03ff) ||
    (code >= 0x2070 && code <= 0x209f) ||
    (code >= 0x2190 && code <= 0x23ff) ||
    (code >= 0x25a0 && code <= 0x27bf) ||
    code === 0x00b1 ||
    code === 0x00d7 ||
    code === 0x00f7 ||
    code === 0x00b0
  ) {
    return 'math';
  }
  return 'latin';
}

function splitRunsByScript(text: string): { text: string; script: ScriptKind }[] {
  const runs: { text: string; script: ScriptKind }[] = [];
  let curText = '';
  let curScript: ScriptKind = 'latin';

  for (const ch of text) {
    // Keep neutral whitespace/ASCII punctuation attached to current Indic script if appropriate
    const isNeutral = ch === ' ' || ch === '\t' || ch === '।' || ch === '॥';
    const nextScript: ScriptKind = isNeutral && curText ? curScript : classifyCharScript(ch);
    if (!curText) {
      curScript = nextScript;
      curText = ch;
    } else if (nextScript === curScript) {
      curText += ch;
    } else {
      runs.push({ text: curText, script: curScript });
      curScript = nextScript;
      curText = ch;
    }
  }
  if (curText) runs.push({ text: curText, script: curScript });
  return runs;
}

function resolveFontName(
  script: ScriptKind,
  useSerif: boolean,
  bold: boolean,
  italic: boolean
): string {
  if (script === 'bengali') {
    if (useSerif && FONT_PATHS.bengaliSerifRegular) {
      return bold ? 'GradlyBengaliSerif-Bold' : 'GradlyBengaliSerif';
    }
    if (FONT_PATHS.bengaliSansRegular) {
      return bold ? 'GradlyBengaliSans-Bold' : 'GradlyBengaliSans';
    }
  }
  if (script === 'devanagari' && FONT_PATHS.devanagariRegular) {
    return bold ? 'GradlyDevanagari-Bold' : 'GradlyDevanagari';
  }
  if (script === 'math' && FONT_PATHS.mathRegular) {
    return 'GradlyMath';
  }
  if (useSerif && FONT_PATHS.serifRegular.endsWith('.ttf')) {
    if (bold && italic) return 'GradlySerif-BoldItalic';
    if (bold) return 'GradlySerif-Bold';
    if (italic) return 'GradlySerif-Italic';
    return 'GradlySerif';
  }
  if (FONT_PATHS.sansRegular.endsWith('.ttf')) {
    if (bold && italic) return 'GradlySans-BoldItalic';
    if (bold) return 'GradlySans-Bold';
    if (italic) return 'GradlySans-Italic';
    return 'GradlySans';
  }
  return bold ? 'Helvetica-Bold' : 'Helvetica';
}

interface PdfExportBlock {
  type:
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
  text: string;
  items?: string[];
  checklist?: { text: string; checked: boolean }[];
  rows?: string[][];
  imageSrc?: string;
  imageAlt?: string;
  calloutTag?: 'source' | 'added' | 'note';
}

function parseServerMarkdownBlocks(markdown: string): PdfExportBlock[] {
  const lines = (markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  const blocks: PdfExportBlock[] = [];
  let i = 0;

  const isTableSep = (line: string) =>
    /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line);
  const splitRow = (line: string) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }
    if (/^<!--\s*pagebreak\s*-->$/i.test(trimmed) || /^---\s*pagebreak\s*---$/i.test(trimmed)) {
      blocks.push({ type: 'pageBreak', text: '' });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('$$')) {
      if (trimmed.endsWith('$$') && trimmed.length > 4) {
        blocks.push({ type: 'equation', text: trimmed.slice(2, -2).trim() });
        i += 1;
        continue;
      }
      const eqLines = [trimmed.slice(2)];
      i += 1;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        eqLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        eqLines.push(lines[i].trim().slice(0, -2));
        i += 1;
      }
      blocks.push({ type: 'equation', text: eqLines.join('\n').trim() });
      continue;
    }
    if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'heading3', text: trimmed.slice(4).trim() });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'heading2', text: trimmed.slice(3).trim() });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'heading1', text: trimmed.slice(2).trim() });
      i += 1;
      continue;
    }
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      blocks.push({
        type: 'image',
        text: imgMatch[1].trim(),
        imageAlt: imgMatch[1].trim(),
        imageSrc: imgMatch[2].trim(),
      });
      i += 1;
      continue;
    }
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const rows = [splitRow(trimmed)];
      i += 2;
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      const cols = Math.max(...rows.map((r) => r.length), 1);
      blocks.push({
        type: 'table',
        text: '',
        rows: rows.map((r) => {
          const copy = [...r];
          while (copy.length < cols) copy.push('');
          return copy.slice(0, cols);
        }),
      });
      continue;
    }
    if (trimmed.startsWith('>')) {
      const ql: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        ql.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const joined = ql.join(' ').trim();
      if (/^\[Source-Supported\]/i.test(joined)) {
        blocks.push({
          type: 'callout',
          text: joined.replace(/^\[Source-Supported\]\s*/i, ''),
          calloutTag: 'source',
        });
      } else if (/^\[Added Explanation\]/i.test(joined)) {
        blocks.push({
          type: 'callout',
          text: joined.replace(/^\[Added Explanation\]\s*/i, ''),
          calloutTag: 'added',
        });
      } else {
        blocks.push({ type: 'callout', text: joined, calloutTag: 'note' });
      }
      continue;
    }
    if (/^[-*]\s+\[[ xX]\]\s+/.test(trimmed)) {
      const checklist: { text: string; checked: boolean }[] = [];
      while (i < lines.length && /^[-*]\s+\[[ xX]\]\s+/.test(lines[i].trim())) {
        const m = lines[i].trim().match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (m) checklist.push({ checked: m[1].toLowerCase() === 'x', text: m[2].trim() });
        i += 1;
      }
      blocks.push({ type: 'checklist', text: '', checklist });
      continue;
    }
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (
        i < lines.length &&
        /^[-*+]\s+/.test(lines[i].trim()) &&
        !/^[-*]\s+\[[ xX]\]\s+/.test(lines[i].trim())
      ) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'bulletList', text: '', items });
      continue;
    }
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'orderedList', text: '', items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length) {
      const c = lines[i].trim();
      if (
        !c ||
        c.startsWith('#') ||
        c.startsWith('$$') ||
        c.startsWith('>') ||
        /^[-*+]\s+/.test(c) ||
        /^\d+[.)]\s+/.test(c) ||
        /^<!--\s*pagebreak\s*-->$/i.test(c) ||
        /^!\[[^\]]*\]\([^)]+\)$/.test(c) ||
        (c.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        break;
      }
      para.push(lines[i].trimEnd());
      i += 1;
    }
    if (para.length > 0) {
      blocks.push({ type: 'paragraph', text: para.join('\n').trim() });
    } else {
      blocks.push({ type: 'paragraph', text: trimmed });
      i += 1;
    }
  }
  return blocks;
}

export interface PdfExportPayload {
  title: string;
  subjectName?: string;
  chapterTitle?: string;
  templateId?: string;
  design?: {
    fontFamily?: string;
    fontSizePt?: number;
    marginMm?: number;
    lineSpacing?: number;
    headerText?: string;
    footerText?: string;
    showPageNumbers?: boolean;
    showSubjectHeader?: boolean;
    inkFriendly?: boolean;
  };
  content: string;
}

export async function renderA4PdfBuffer(payload: PdfExportPayload): Promise<Buffer> {
  const MM_TO_PT = 72 / 25.4;
  const design = payload.design ?? {};
  const marginMm = Math.min(36, Math.max(8, Number(design.marginMm) || 16));
  const baseFontPt = Math.min(20, Math.max(8, Number(design.fontSizePt) || 11));
  const lineSpacing = Math.min(2.5, Math.max(1, Number(design.lineSpacing) || 1.5));
  const lineGap = Math.max(1.5, baseFontPt * (lineSpacing - 1.15));
  const marginPt = marginMm * MM_TO_PT;
  const headerReservePt = design.headerText ? 22 : 10;
  const footerReservePt = design.showPageNumbers !== false || design.footerText ? 24 : 10;
  const useSerif = /serif/i.test(design.fontFamily || '');
  const inkFriendly = Boolean(design.inkFriendly);

  const PDFDocument = getPdfDocumentClass();
  const doc = new PDFDocument({
    size: 'A4',
    bufferPages: true,
    margins: {
      top: marginPt + headerReservePt,
      bottom: marginPt + footerReservePt,
      left: marginPt,
      right: marginPt,
    },
    info: {
      Title: payload.title || 'Gradly Study Notes',
      Author: 'Gradly Notes Studio',
    },
  });

  registerNotoFonts(doc);

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const contentWidth = pageWidth - marginPt * 2;
  const bottomLimit = pageHeight - marginPt - footerReservePt;
  const topStart = marginPt + headerReservePt;

  let curY = topStart;

  const ensureSpace = (neededPt: number) => {
    if (curY + neededPt > bottomLimit && curY > topStart + 4) {
      doc.addPage();
      curY = topStart;
    }
  };

  const drawRichText = (
    raw: string,
    x: number,
    y: number,
    width: number,
    options: {
      fontSize: number;
      color?: string;
      forceBold?: boolean;
      align?: 'left' | 'center' | 'right';
      lineGap?: number;
      measureOnly?: boolean;
    }
  ): number => {
    const segments = tokenizeInlineMarkdown(raw);
    const runs: {
      text: string;
      font: string;
      underline: boolean;
      color: string;
    }[] = [];

    for (const seg of segments) {
      const scriptRuns = splitRunsByScript(seg.text);
      for (const sr of scriptRuns) {
        const font = resolveFontName(
          seg.isMath && sr.script === 'latin' ? 'latin' : sr.script,
          useSerif,
          Boolean(options.forceBold || seg.bold),
          seg.italic
        );
        runs.push({
          text: sr.text,
          font,
          underline: seg.underline,
          color: seg.highlight
            ? inkFriendly
              ? '#111111'
              : '#B45309'
            : options.color ?? '#292723',
        });
      }
    }

    if (runs.length === 0) {
      runs.push({
        text: ' ',
        font: resolveFontName('latin', useSerif, Boolean(options.forceBold), false),
        underline: false,
        color: options.color ?? '#292723',
      });
    }

    // Approximate height across mixed runs using widest script metrics
    let totalMeasuredH = 0;
    const combinedPlain = runs.map((r) => r.text).join('');
    if (runs.length === 1) {
      doc.font(runs[0].font).fontSize(options.fontSize);
      totalMeasuredH = doc.heightOfString(combinedPlain, {
        width,
        align: options.align ?? 'left',
        lineGap: options.lineGap ?? lineGap,
      });
    } else {
      const hasIndic = runs.some((r) => /Bengali|Devanagari/.test(r.font));
      doc
        .font(
          hasIndic
            ? resolveFontName('bengali', useSerif, Boolean(options.forceBold), false)
            : runs[0].font
        )
        .fontSize(options.fontSize);
      totalMeasuredH = doc.heightOfString(combinedPlain, {
        width,
        align: options.align ?? 'left',
        lineGap: options.lineGap ?? lineGap,
      });
    }

    if (options.measureOnly) {
      return Math.max(options.fontSize * 1.25, totalMeasuredH);
    }

    doc.x = x;
    doc.y = y;
    runs.forEach((run, idx) => {
      const isLast = idx === runs.length - 1;
      doc
        .font(run.font)
        .fontSize(options.fontSize)
        .fillColor(run.color)
        .text(run.text, idx === 0 ? x : undefined, idx === 0 ? y : undefined, {
          width,
          align: options.align ?? 'left',
          lineGap: options.lineGap ?? lineGap,
          underline: run.underline,
          continued: !isLast,
        });
    });
    return Math.max(totalMeasuredH, doc.y - y);
  };

  // Document title & optional subject banner on page 1
  if (design.showSubjectHeader !== false && (payload.subjectName || payload.chapterTitle)) {
    const metaLabel = [payload.subjectName, payload.chapterTitle].filter(Boolean).join('  ·  ');
    const metaH = drawRichText(metaLabel, marginPt, curY, contentWidth, {
      fontSize: Math.max(8.5, baseFontPt - 1.5),
      color: inkFriendly ? '#444444' : '#FF6A00',
      forceBold: true,
    });
    curY += metaH + 3;
  }

  const titleH = drawRichText(payload.title || 'Untitled Study Note', marginPt, curY, contentWidth, {
    fontSize: baseFontPt + 7,
    color: '#292723',
    forceBold: true,
    lineGap: 2,
  });
  curY += titleH + 6;
  doc
    .moveTo(marginPt, curY)
    .lineTo(marginPt + contentWidth, curY)
    .lineWidth(inkFriendly ? 0.75 : 1.25)
    .strokeColor(inkFriendly ? '#292723' : '#FF6A00')
    .stroke();
  curY += 12;

  const blocks = parseServerMarkdownBlocks(payload.content);

  for (const block of blocks) {
    if (block.type === 'pageBreak') {
      doc.addPage();
      curY = topStart;
      continue;
    }

    if (block.type === 'heading1' || block.type === 'heading2' || block.type === 'heading3') {
      const size =
        block.type === 'heading1'
          ? baseFontPt + 4.5
          : block.type === 'heading2'
          ? baseFontPt + 2.5
          : baseFontPt + 1;
      const needed = drawRichText(block.text, marginPt, curY, contentWidth, {
        fontSize: size,
        forceBold: true,
        measureOnly: true,
      });
      ensureSpace(needed + 24);
      curY += block.type === 'heading1' ? 8 : 5;
      const h = drawRichText(block.text, marginPt, curY, contentWidth, {
        fontSize: size,
        color: '#292723',
        forceBold: true,
      });
      curY += h + (block.type === 'heading1' ? 6 : 4);
      continue;
    }

    if (block.type === 'paragraph') {
      const h = drawRichText(block.text, marginPt, curY, contentWidth, {
        fontSize: baseFontPt,
        measureOnly: true,
      });
      ensureSpace(Math.min(h, 48));
      const actual = drawRichText(block.text, marginPt, curY, contentWidth, {
        fontSize: baseFontPt,
        color: '#292723',
      });
      curY += actual + 6;
      continue;
    }

    if (block.type === 'bulletList' || block.type === 'orderedList' || block.type === 'checklist') {
      const entries =
        block.type === 'checklist'
          ? (block.checklist ?? []).map((c) => ({
              prefix: c.checked ? '☑' : '☐',
              text: c.text,
            }))
          : (block.items ?? []).map((item, idx) => ({
              prefix: block.type === 'orderedList' ? `${idx + 1}.` : '•',
              text: item,
            }));

      for (const entry of entries) {
        const textWidth = contentWidth - 18;
        const itemH = drawRichText(entry.text, marginPt + 18, curY, textWidth, {
          fontSize: baseFontPt,
          measureOnly: true,
        });
        ensureSpace(itemH + 4);
        drawRichText(entry.prefix, marginPt + 2, curY, 14, {
          fontSize: baseFontPt,
          color: inkFriendly ? '#292723' : '#FF6A00',
          forceBold: true,
        });
        const actual = drawRichText(entry.text, marginPt + 18, curY, textWidth, {
          fontSize: baseFontPt,
          color: '#292723',
        });
        curY += actual + 3;
      }
      curY += 5;
      continue;
    }

    if (block.type === 'equation') {
      const eqText = latexToReadableUnicode(block.text);
      const boxPad = 8;
      const textH = drawRichText(eqText, marginPt + boxPad, curY + boxPad, contentWidth - boxPad * 2, {
        fontSize: baseFontPt + 1,
        align: 'center',
        measureOnly: true,
      });
      const boxH = textH + boxPad * 2;
      ensureSpace(boxH + 8);
      doc
        .roundedRect(marginPt, curY, contentWidth, boxH, 4)
        .fillAndStroke(inkFriendly ? '#FFFFFF' : '#FAF6EE', inkFriendly ? '#999999' : '#DDD4C3');
      drawRichText(eqText, marginPt + boxPad, curY + boxPad, contentWidth - boxPad * 2, {
        fontSize: baseFontPt + 1,
        color: '#292723',
        align: 'center',
      });
      curY += boxH + 8;
      continue;
    }

    if (block.type === 'callout') {
      const prefix =
        block.calloutTag === 'source'
          ? '[Source-Supported] '
          : block.calloutTag === 'added'
          ? '[Added Explanation] '
          : '';
      const fullText = `${prefix}${block.text}`;
      const pad = 9;
      const textH = drawRichText(fullText, marginPt + pad + 4, curY + pad, contentWidth - pad * 2 - 4, {
        fontSize: baseFontPt - 0.5,
        measureOnly: true,
      });
      const boxH = textH + pad * 2;
      ensureSpace(boxH + 8);
      const stripeColor =
        inkFriendly
          ? '#292723'
          : block.calloutTag === 'source'
          ? '#0F766E'
          : block.calloutTag === 'added'
          ? '#FF6A00'
          : '#665F54';
      const fillColor = inkFriendly ? '#FFFFFF' : '#FAF6EE';
      doc
        .rect(marginPt, curY, contentWidth, boxH)
        .fillAndStroke(fillColor, '#DDD4C3');
      doc.rect(marginPt, curY, 3.5, boxH).fill(stripeColor);
      drawRichText(fullText, marginPt + pad + 4, curY + pad, contentWidth - pad * 2 - 4, {
        fontSize: baseFontPt - 0.5,
        color: '#292723',
      });
      curY += boxH + 8;
      continue;
    }

    if (block.type === 'table' && block.rows && block.rows.length > 0) {
      const rows = block.rows;
      const colCount = Math.max(...rows.map((r) => r.length), 1);
      const colW = contentWidth / colCount;
      const cellPad = 6;
      const tableFont = Math.max(8.5, baseFontPt - 1);

      const measureRowH = (row: string[]) => {
        let maxH = tableFont * 1.4;
        for (let c = 0; c < colCount; c += 1) {
          const h = drawRichText(row[c] ?? '', 0, 0, Math.max(24, colW - cellPad * 2), {
            fontSize: tableFont,
            measureOnly: true,
          });
          if (h > maxH) maxH = h;
        }
        return maxH + cellPad * 2;
      };

      const drawRow = (row: string[], isHeader: boolean) => {
        const rowH = measureRowH(row);
        if (curY + rowH > bottomLimit && curY > topStart + 4) {
          doc.addPage();
          curY = topStart;
          if (!isHeader) {
            drawRow(rows[0], true);
          }
        }
        for (let c = 0; c < colCount; c += 1) {
          const cellX = marginPt + c * colW;
          doc
            .rect(cellX, curY, colW, rowH)
            .fillAndStroke(
              isHeader ? (inkFriendly ? '#EAEAEA' : '#EAE2D3') : '#FFFFFF',
              '#CFC5B4'
            );
          drawRichText(row[c] ?? '', cellX + cellPad, curY + cellPad, Math.max(24, colW - cellPad * 2), {
            fontSize: tableFont,
            forceBold: isHeader,
            color: '#292723',
          });
        }
        curY += rowH;
      };

      rows.forEach((row, rIdx) => drawRow(row, rIdx === 0));
      curY += 8;
      continue;
    }

    if (block.type === 'image' && block.imageSrc) {
      const dataMatch = block.imageSrc.match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i);
      if (dataMatch) {
        try {
          const imgBuf = Buffer.from(dataMatch[2], 'base64');
          const imgH = 180;
          ensureSpace(imgH + 22);
          doc.image(imgBuf, marginPt, curY, {
            fit: [contentWidth, imgH],
            align: 'center',
          });
          curY += imgH + 4;
          if (block.imageAlt) {
            const capH = drawRichText(block.imageAlt, marginPt, curY, contentWidth, {
              fontSize: Math.max(8, baseFontPt - 2),
              color: '#665F54',
              align: 'center',
            });
            curY += capH + 8;
          }
        } catch {
          const fallbackH = drawRichText(`[Image: ${block.imageAlt || 'Diagram'}]`, marginPt, curY, contentWidth, {
            fontSize: baseFontPt - 1,
            color: '#665F54',
          });
          curY += fallbackH + 6;
        }
      } else {
        const capH = drawRichText(
          `[Embedded diagram: ${block.imageAlt || block.imageSrc}]`,
          marginPt,
          curY,
          contentWidth,
          { fontSize: baseFontPt - 1, color: '#665F54' }
        );
        curY += capH + 6;
      }
    }
  }

  // Stamp running header, footer, and "Page X of Y" on all buffered pages without triggering auto-pagination
  const range = doc.bufferedPageRange();
  const totalPages = range.count;
  for (let p = 0; p < totalPages; p += 1) {
    doc.switchToPage(range.start + p);
    const savedTop = doc.page.margins.top;
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.top = 0;
    doc.page.margins.bottom = 0;

    if (design.headerText) {
      drawRichText(design.headerText, marginPt, marginPt * 0.48, contentWidth, {
        fontSize: 8.5,
        color: '#665F54',
        align: 'left',
      });
    }
    const footerY = pageHeight - marginPt * 0.62 - 8;
    if (design.footerText) {
      drawRichText(design.footerText, marginPt, footerY, contentWidth * 0.68, {
        fontSize: 8.5,
        color: '#665F54',
        align: 'left',
      });
    }
    if (design.showPageNumbers !== false) {
      drawRichText(`Page ${p + 1} of ${totalPages}`, marginPt + contentWidth * 0.68, footerY, contentWidth * 0.32, {
        fontSize: 8.5,
        color: '#665F54',
        align: 'right',
      });
    }

    doc.page.margins.top = savedTop;
    doc.page.margins.bottom = savedBottom;
  }

  return new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

// ---------------------------------------------------------------------------
// Express App & Routes
// ---------------------------------------------------------------------------

export function createGradlyServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'gradly-server', timestamp: new Date().toISOString() });
  });

  app.get('/api/ai/status', requireVerifiedUser, (req: AuthedRequest, res: Response) => {
    const uid = req.user?.uid ?? 'anon';
    res.json({
      gemini: {
        configured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
        defaultModel: DEFAULT_GEMINI_MODEL,
        defaultLiteModel: DEFAULT_GEMINI_LITE_MODEL,
        models: GEMINI_MODELS,
      },
      openai: {
        configured: Boolean((process.env.OPENAI_API_KEY || '').trim()),
        optional: true,
        models: OPENAI_MODELS,
      },
      serverDailyLimit: SERVER_DAILY_LIMIT,
      serverRequestsToday: getRequestsToday(uid),
    });
  });

  app.post('/api/ai/test', requireVerifiedUser, async (req: AuthedRequest, res: Response) => {
    const { provider, model, paidCallConsentGranted } = (req.body ?? {}) as {
      provider?: 'gemini' | 'openai';
      model?: string;
      paidCallConsentGranted?: boolean;
    };

    const chosenProvider = provider === 'openai' ? 'openai' : 'gemini';
    const chosenModel = (
      model || (chosenProvider === 'openai' ? 'gpt-4o-mini' : DEFAULT_GEMINI_LITE_MODEL)
    ).trim();

    const needsConsent =
      chosenProvider === 'openai' || (chosenProvider === 'gemini' && isGeminiPaidModel(chosenModel));
    if (needsConsent && !paidCallConsentGranted) {
      res.status(403).json({
        error: `Explicit paid-API consent is required before calling ${chosenProvider.toUpperCase()} (${chosenModel}).`,
      });
      return;
    }

    const start = Date.now();
    try {
      if (chosenProvider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(400).json({
            error: 'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in server / Vercel environment variables.',
          });
          return;
        }
        const interaction = await ai.interactions.create({
          model: chosenModel,
          input: 'Reply strictly with: OK',
          store: false,
          ...(chosenModel === 'gemini-helium'
            ? { generation_config: { thinking_level: 'minimal' } }
            : {}),
        });
        const text = (interaction.output_text || '').trim();
        res.json({
          ok: true,
          provider: 'gemini',
          model: chosenModel,
          latencyMs: Date.now() - start,
          message: `Connected (${text || 'OK'})`,
        });
        return;
      }

      const openai = getOpenAiClient();
      if (!openai) {
        res.status(400).json({
          error: 'OPENAI_API_KEY is not set (OpenAI is optional — Gemini is the primary provider).',
        });
        return;
      }
      const completion = await openai.chat.completions.create({
        model: chosenModel,
        messages: [{ role: 'user', content: 'Reply strictly with: OK' }],
        max_tokens: 12,
      });
      const reply = completion.choices[0]?.message?.content?.trim() || 'OK';
      res.json({
        ok: true,
        provider: 'openai',
        model: chosenModel,
        latencyMs: Date.now() - start,
        message: `Connected (${reply})`,
      });
    } catch (err) {
      if (isRateLimitError(err)) {
        const retryAfter = extractRetryAfterSeconds(err);
        res.status(429).set('Retry-After', String(retryAfter)).json({
          ok: false,
          code: 'RATE_LIMITED',
          retryAfterSeconds: retryAfter,
          error: formatAiError(chosenProvider, err),
        });
        return;
      }
      res.status(502).json({
        ok: false,
        error: formatAiError(chosenProvider, err),
      });
    }
  });

  app.post('/api/sources/extract', requireVerifiedUser, async (req: AuthedRequest, res: Response) => {
    const { kind, name, base64Data, mimeType, url } = (req.body ?? {}) as {
      kind?: string;
      name?: string;
      base64Data?: string;
      mimeType?: string;
      url?: string;
    };

    try {
      if (kind === 'pdf') {
        if (!base64Data) {
          res.status(400).json({ error: 'Missing PDF file payload.' });
          return;
        }
        const buf = Buffer.from(base64Data, 'base64');
        if (buf.byteLength > 10 * 1024 * 1024) {
          res.status(400).json({ error: 'PDF exceeds 10 MB limit for text extraction.' });
          return;
        }
        const PDFParse = getPdfParseClass();
        const parser = new PDFParse({ data: buf });
        let parsedText = '';
        try {
          const parsed = await parser.getText();
          parsedText = parsed.text || '';
        } finally {
          await parser.destroy().catch(() => {});
        }
        const extracted = parsedText.trim().slice(0, 60000);
        if (!extracted) {
          res.json({
            status: 'error',
            extractedText: '',
            charCount: 0,
            warning: 'This PDF appears scanned or contains no selectable text. Try attaching page screenshots as image sources.',
          });
          return;
        }
        res.json({
          status: 'ready',
          extractedText: extracted,
          charCount: extracted.length,
        });
        return;
      }

      if (kind === 'docx') {
        if (!base64Data) {
          res.status(400).json({ error: 'Missing DOCX file payload.' });
          return;
        }
        const buf = Buffer.from(base64Data, 'base64');
        const result = await getMammoth().extractRawText({ buffer: buf });
        const extracted = (result.value || '').trim().slice(0, 60000);
        res.json({
          status: extracted ? 'ready' : 'error',
          extractedText: extracted,
          charCount: extracted.length,
          warning: extracted ? undefined : 'No readable text found inside DOCX file.',
        });
        return;
      }

      if (kind === 'txt_md') {
        if (!base64Data) {
          res.status(400).json({ error: 'Missing text file payload.' });
          return;
        }
        const text = Buffer.from(base64Data, 'base64').toString('utf8').trim().slice(0, 60000);
        res.json({
          status: 'ready',
          extractedText: text,
          charCount: text.length,
        });
        return;
      }

      if (kind === 'image') {
        if (!base64Data) {
          res.status(400).json({ error: 'Missing image payload.' });
          return;
        }
        const safeMime =
          mimeType && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(mimeType)
            ? mimeType.toLowerCase().replace('image/jpg', 'image/jpeg')
            : 'image/png';
        const dataUrl = `data:${safeMime};base64,${base64Data}`;
        res.json({
          status: 'ready',
          extractedText: `[Image attachment ready for multimodal AI inspection: ${name || 'Study image'}]`,
          charCount: base64Data.length,
          imageDataUrl: dataUrl,
          mimeType: safeMime,
        });
        return;
      }

      if (kind === 'external_url' || kind === 'notebook_ref') {
        if (!url) {
          res.status(400).json({ error: 'Missing URL.' });
          return;
        }
        try {
          const fetched = await fetchUrlSafely(url);
          const clipped = fetched.text.slice(0, 45000);
          res.json({
            status: 'ready',
            extractedText: clipped,
            charCount: clipped.length,
            detectedTitle: fetched.detectedTitle,
            pageCount: fetched.pageCount,
            sourceKind: fetched.sourceKind,
            finalUrl: fetched.finalUrl,
            contentType: fetched.contentType,
          });
          return;
        } catch (err) {
          const code = err instanceof UrlExtractionError ? err.code : 'FETCH_FAILED';
          const warning =
            err instanceof Error
              ? err.message
              : 'Could not read content from this URL. Upload a PDF or paste the text directly instead.';
          res.json({
            status: 'error',
            errorCode: code,
            extractedText: '',
            charCount: 0,
            warning,
          });
          return;
        }
      }

      res.status(400).json({ error: `Unsupported source kind: ${String(kind)}` });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to extract source content.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // Stepwise AI Generation Helpers & Discrete Vercel-Safe Job Endpoints
  // -------------------------------------------------------------------------

  type IncomingJobSource = {
    name: string;
    kind: string;
    status?: string;
    text: string;
    url?: string;
    imageDataUrl?: string;
    mimeType?: string;
  };

  function resolveAiConfigForRequest(
    uid: string,
    body: {
      provider?: 'auto' | 'gemini' | 'openai';
      taskMode?: 'standard' | 'lite';
      geminiModel?: string;
      geminiLiteModel?: string;
      openaiModel?: string;
      paidCallConsentGranted?: boolean;
      userDailyLimit?: number;
    }
  ):
    | {
        ok: true;
        chosenProvider: 'gemini' | 'openai';
        chosenModel: string;
        liteModel: string;
        userLimit: number;
      }
    | {
        ok: false;
        status: number;
        payload: Record<string, unknown>;
      } {
    const userLimit = Math.min(SERVER_DAILY_LIMIT, Math.max(1, Number(body.userDailyLimit) || 30));
    const currentCount = getRequestsToday(uid);
    if (currentCount >= userLimit) {
      const reset = secondsUntilUtcMidnight();
      return {
        ok: false,
        status: 429,
        payload: {
          code: 'DAILY_LIMIT_REACHED',
          retryAfterSeconds: reset.seconds,
          resetAt: reset.resetAt,
          serverRequestsToday: currentCount,
          serverDailyLimit: userLimit,
          error: `Daily AI request limit reached (${currentCount}/${userLimit}). Your source text and draft are saved—edit manually or retry after daily reset.`,
        },
      };
    }

    const geminiReady = Boolean((process.env.GEMINI_API_KEY || process.env.API_KEY || process.env.GOOGLE_API_KEY || '').trim());
    const openaiReady = Boolean((process.env.OPENAI_API_KEY || '').trim());

    let chosenProvider: 'gemini' | 'openai';
    if (body.provider === 'openai') {
      if (!openaiReady) {
        return {
          ok: false,
          status: 400,
          payload: {
            error:
              'Optional OPENAI_API_KEY is not configured on the server. Switch to Gemini (default) or configure OPENAI_API_KEY.',
          },
        };
      }
      chosenProvider = 'openai';
    } else if (body.provider === 'gemini') {
      if (!geminiReady) {
        return {
          ok: false,
          status: 400,
          payload: {
            error:
              'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in server / Vercel environment variables.',
          },
        };
      }
      chosenProvider = 'gemini';
    } else if (geminiReady) {
      chosenProvider = 'gemini';
    } else if (openaiReady) {
      chosenProvider = 'openai';
    } else {
      return {
        ok: false,
        status: 400,
        payload: {
          error:
            'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in server / Vercel environment variables, or write notes directly in the editor.',
        },
      };
    }

    const taskMode = body.taskMode === 'lite' ? 'lite' : 'standard';
    const liteModel = (body.geminiLiteModel || DEFAULT_GEMINI_LITE_MODEL).trim();
    const chosenModel =
      chosenProvider === 'gemini'
        ? taskMode === 'lite'
          ? liteModel
          : (body.geminiModel || DEFAULT_GEMINI_MODEL).trim()
        : (body.openaiModel || 'gpt-4o-mini').trim();

    const requiresPaidConsent =
      chosenProvider === 'openai' || (chosenProvider === 'gemini' && isGeminiPaidModel(chosenModel));
    if (requiresPaidConsent && !body.paidCallConsentGranted) {
      return {
        ok: false,
        status: 403,
        payload: {
          error: `Explicit user consent is required before calling paid model ${chosenModel} on ${chosenProvider.toUpperCase()}.`,
        },
      };
    }

    return { ok: true, chosenProvider, chosenModel, liteModel, userLimit };
  }

  function buildSystemInstruction(params: {
    notesType?: string;
    language?: string;
    includeAddedExplanations?: boolean;
  }): { systemInstruction: string; includeAdded: boolean } {
    const notesType = params.notesType || 'complete_chapter';
    const typeRule = NOTES_TYPE_INSTRUCTIONS[notesType] ?? NOTES_TYPE_INSTRUCTIONS.complete_chapter;
    const includeAdded = Boolean(params.includeAddedExplanations);
    const language = (params.language || 'English').trim();

    const systemInstruction = [
      'You are Gradly Academic Notes Studio AI. Output clean, publication-grade A4 Markdown notes ONLY (no preamble chatter).',
      `Target Output Language: ${language}. If Assamese (অসমীয়া) is requested, write naturally and accurately in Assamese Unicode script (অসমীয়া), keeping mathematical notation in LaTeX ($...$ / $$...$$).`,
      `Notes Format Instruction: ${typeRule}`,
      'Strict Source-Grounding Rule:',
      '1) Treat the supplied sources as the primary authority.',
      '2) Prefix source-grounded core takeaways/quotes where helpful with: `> [Source-Supported] ...`',
      includeAdded
        ? '3) When adding helpful context, analogies, or bridging examples that were NOT explicitly stated in the provided sources, you MUST place them inside a clearly labelled blockquote starting with: `> [Added Explanation] ...` so the student always knows what came from sources vs AI explanation.'
        : '3) STRICT SOURCE-ONLY MODE: Do NOT introduce external facts or added explanations beyond what is directly supported by the provided sources. If sources omit a detail, state `(Not covered in provided sources)`.',
      '4) Use standard Markdown headings (`#`, `##`, `###`), bullet/numbered lists, GFM tables (`| col |`), and LaTeX (`$inline$`, `$$display$$`).',
      '5) End with a `## Sources & References` section listing the exact source names/links provided.',
    ].join('\n');

    return { systemInstruction, includeAdded };
  }

  // Step 2: Validate & normalize readable source content (never allow bare/unread URLs)
  app.post('/api/ai/job/read-content', requireVerifiedUser, (req: AuthedRequest, res: Response) => {
    const body = (req.body ?? {}) as { sources?: IncomingJobSource[] };
    const rawSources = Array.isArray(body.sources) ? body.sources : [];

    const failedUrls = rawSources.filter(
      (s) =>
        (s.kind === 'external_url' || s.kind === 'notebook_ref') &&
        s.status !== 'ready'
    );

    const usableSources = rawSources.filter((s) => {
      if (s.status && s.status !== 'ready') return false;
      const textLen = (s.text || '').trim().length;
      if (s.kind === 'external_url' || s.kind === 'notebook_ref') {
        return textLen >= 40;
      }
      return textLen > 0 || Boolean(s.imageDataUrl);
    });

    if (usableSources.length === 0) {
      const msg =
        failedUrls.length > 0
          ? 'The attached link could not be read automatically. Upload a PDF or paste the study text directly before generating notes.'
          : 'No readable study content found in your sources. Add pasted text, a readable PDF/DOCX/TXT/image, or a readable article/PDF link.';
      res.status(400).json({ error: msg, code: 'NO_READABLE_SOURCES' });
      return;
    }

    const digestSections = usableSources.map((s, idx) => {
      const header = `--- SOURCE ${idx + 1}: "${s.name}" (${s.kind})${s.url ? ` [URL: ${s.url}]` : ''} ---`;
      const bodyText = (s.text || '').trim().slice(0, 18000);
      return `${header}\n${bodyText || '[Attached image source]'}`;
    });

    const sourcesDigestText = digestSections.join('\n\n').slice(0, 60000);
    res.json({
      sourcesDigestText,
      totalChars: sourcesDigestText.length,
      sourceCount: usableSources.length,
      usableSourcesSummary: usableSources.map((s) => s.name),
    });
  });

  // Step 3: Extract real topics & key subtopics strictly from the digested content
  app.post('/api/ai/job/extract-topics', requireVerifiedUser, async (req: AuthedRequest, res: Response) => {
    const uid = req.user?.uid ?? '';
    const body = (req.body ?? {}) as {
      provider?: 'auto' | 'gemini' | 'openai';
      taskMode?: 'standard' | 'lite';
      geminiModel?: string;
      geminiLiteModel?: string;
      openaiModel?: string;
      paidCallConsentGranted?: boolean;
      userDailyLimit?: number;
      subjectName?: string;
      chapterTitle?: string;
      language?: string;
      sourcesDigestText?: string;
    };

    const resolved = resolveAiConfigForRequest(uid, body);
    if (!resolved.ok) {
      if (resolved.payload.retryAfterSeconds) {
        res.set('Retry-After', String(resolved.payload.retryAfterSeconds));
      }
      res.status(resolved.status).json(resolved.payload);
      return;
    }

    const digest = (body.sourcesDigestText || '').trim();
    if (!digest) {
      res.status(400).json({ error: 'Cannot extract topics: digested source text is empty.' });
      return;
    }

    const prompt = [
      `Analyze the following study source content for "${body.subjectName || 'Study'}" (${body.chapterTitle || 'Notes'}).`,
      `Target language for topic labels: ${(body.language || 'English').trim()}.`,
      'Extract between 4 and 15 concrete, ordered topics and key subtopics that ACTUALLY appear in the provided text.',
      'Respond strictly with valid JSON matching: {"topics": ["Topic 1", "Topic 2"], "keyTermsCount": 10}.',
      '',
      digest.slice(0, 28000),
    ].join('\n');

    const extractModel =
      resolved.chosenProvider === 'gemini'
        ? isGeminiPaidModel(resolved.chosenModel)
          ? resolved.chosenModel
          : resolved.liteModel
        : resolved.chosenModel;

    try {
      let rawJsonText = '';
      if (resolved.chosenProvider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(400).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
          return;
        }
        const interaction = await ai.interactions.create({
          model: extractModel,
          input: prompt,
          system_instruction:
            'You extract accurate topic outlines strictly from student study text. Return only valid JSON.',
          response_format: {
            type: 'object',
            properties: {
              topics: {
                type: 'array',
                items: { type: 'string' },
              },
              keyTermsCount: { type: 'number' },
            },
            required: ['topics'],
          },
          store: false,
          ...(extractModel === 'gemini-helium'
            ? { generation_config: { thinking_level: 'minimal' } }
            : {}),
        });
        rawJsonText = (interaction.output_text || '').trim();
      } else {
        const openai = getOpenAiClient();
        if (!openai) {
          res.status(400).json({ error: 'OPENAI_API_KEY is not configured on the server.' });
          return;
        }
        const completion = await openai.chat.completions.create({
          model: extractModel,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: 'You extract accurate topic outlines strictly from student study text. Return only JSON.',
            },
            { role: 'user', content: prompt },
          ],
          max_tokens: 700,
        });
        rawJsonText = completion.choices[0]?.message?.content?.trim() || '';
      }

      let topics: string[] = [];
      let keyTermsCount = 0;
      try {
        const parsed = JSON.parse(rawJsonText) as { topics?: unknown; keyTermsCount?: unknown };
        if (Array.isArray(parsed.topics)) {
          topics = parsed.topics
            .map((t) => String(t ?? '').trim())
            .filter(Boolean)
            .slice(0, 20);
        }
        if (typeof parsed.keyTermsCount === 'number' && Number.isFinite(parsed.keyTermsCount)) {
          keyTermsCount = Math.max(0, Math.round(parsed.keyTermsCount));
        }
      } catch {
        topics = rawJsonText
          .split('\n')
          .map((l) => l.replace(/^[-*\d.)\s"]+|["',]+$/g, '').trim())
          .filter((l) => l.length > 2 && !l.startsWith('{') && !l.startsWith('}'))
          .slice(0, 15);
      }

      if (topics.length === 0) {
        topics = [body.chapterTitle || 'Core Concepts', 'Key Details & Summary'];
      }

      res.json({
        topics,
        keyTermsCount: keyTermsCount || topics.length,
        modelUsed: extractModel,
      });
    } catch (err) {
      if (isRateLimitError(err)) {
        const retryAfter = extractRetryAfterSeconds(err);
        res.status(429).set('Retry-After', String(retryAfter)).json({
          code: 'RATE_LIMITED',
          retryAfterSeconds: retryAfter,
          error: formatAiError(resolved.chosenProvider, err),
        });
        return;
      }
      res.status(502).json({
        error: formatAiError(resolved.chosenProvider, err),
      });
    }
  });

  // Step 4: Stream structured study notes over SSE (short Vercel-friendly step)
  app.post('/api/ai/job/write-notes-stream', requireVerifiedUser, async (req: AuthedRequest, res: Response) => {
    const uid = req.user?.uid ?? '';
    const body = (req.body ?? {}) as {
      provider?: 'auto' | 'gemini' | 'openai';
      taskMode?: 'standard' | 'lite';
      geminiModel?: string;
      geminiLiteModel?: string;
      openaiModel?: string;
      paidCallConsentGranted?: boolean;
      userDailyLimit?: number;
      notesType?: string;
      language?: string;
      subjectName?: string;
      chapterTitle?: string;
      includeAddedExplanations?: boolean;
      customInstructions?: string;
      extractedTopics?: string[];
      sourcesDigestText?: string;
      sourcesSummary?: string[];
      imageSources?: { name: string; imageDataUrl: string }[];
    };

    const resolved = resolveAiConfigForRequest(uid, body);
    if (!resolved.ok) {
      if (resolved.payload.retryAfterSeconds) {
        res.set('Retry-After', String(resolved.payload.retryAfterSeconds));
      }
      res.status(resolved.status).json(resolved.payload);
      return;
    }

    const digest = (body.sourcesDigestText || '').trim();
    const imageSources = Array.isArray(body.imageSources)
      ? body.imageSources.filter((img) => img?.imageDataUrl?.includes(';base64,'))
      : [];
    if (!digest && imageSources.length === 0) {
      res.status(400).json({
        error: 'Provide readable extracted source content or images before writing notes.',
      });
      return;
    }

    const { systemInstruction, includeAdded } = buildSystemInstruction({
      notesType: body.notesType,
      language: body.language,
      includeAddedExplanations: body.includeAddedExplanations,
    });

    const topicsBlock =
      Array.isArray(body.extractedTopics) && body.extractedTopics.length > 0
        ? `Extracted Topics Outline:\n${body.extractedTopics.map((t, i) => `${i + 1}. ${t}`).join('\n')}`
        : '';

    const promptText = [
      `Subject: ${body.subjectName || 'General Study'}`,
      `Chapter / Topic: ${body.chapterTitle || 'Study Notes'}`,
      topicsBlock,
      body.customInstructions?.trim()
        ? `Custom Instructions: ${body.customInstructions.trim()}`
        : '',
      '',
      'SOURCES:',
      digest || '[See attached study images]',
    ]
      .filter(Boolean)
      .join('\n\n');

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clientAborted = false;
    const abortCtrl = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        clientAborted = true;
        abortCtrl.abort();
      }
    });

    const sendSse = (event: string, data: unknown) => {
      if (clientAborted || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      let markdownOutput = '';

      if (resolved.chosenProvider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          sendSse('error', { status: 400, error: 'GEMINI_API_KEY is not configured on the server.' });
          res.end();
          return;
        }

        let inputPayload: unknown = promptText;
        if (imageSources.length > 0) {
          const contentBlocks: Array<{ type: string; text?: string; mime_type?: string; data?: string }> = [];
          for (const img of imageSources.slice(0, 4)) {
            const m = img.imageDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
            if (m) {
              contentBlocks.push({
                type: 'image',
                mime_type: m[1],
                data: m[2],
              });
            }
          }
          contentBlocks.push({ type: 'text', text: promptText });
          inputPayload = contentBlocks;
        }

        const stream = await ai.interactions.create(
          {
            model: resolved.chosenModel,
            input: inputPayload as any,
            system_instruction: systemInstruction,
            store: false,
            stream: true,
            ...(resolved.chosenModel === 'gemini-helium'
              ? { generation_config: { thinking_level: 'minimal' } }
              : {}),
          },
          { signal: abortCtrl.signal }
        );

        for await (const ev of stream) {
          if (clientAborted) break;
          if (ev.event_type === 'step.delta' && ev.delta?.type === 'text' && ev.delta.text) {
            markdownOutput += ev.delta.text;
            sendSse('delta', { text: ev.delta.text });
          } else if (ev.event_type === 'error') {
            throw new Error(ev.error?.message || 'Gemini stream returned an error.');
          }
        }
      } else {
        const openai = getOpenAiClient();
        if (!openai) {
          sendSse('error', { status: 400, error: 'OPENAI_API_KEY is not configured on the server.' });
          res.end();
          return;
        }

        const userContent: Array<
          | { type: 'text'; text: string }
          | { type: 'image_url'; image_url: { url: string } }
        > = [{ type: 'text', text: promptText }];
        for (const img of imageSources.slice(0, 4)) {
          userContent.push({ type: 'image_url', image_url: { url: img.imageDataUrl } });
        }

        const stream = await openai.chat.completions.create(
          {
            model: resolved.chosenModel,
            stream: true,
            messages: [
              { role: 'system', content: systemInstruction },
              { role: 'user', content: userContent },
            ],
          },
          { signal: abortCtrl.signal }
        );

        for await (const chunk of stream) {
          if (clientAborted) break;
          const delta = chunk.choices[0]?.delta?.content;
          if (delta) {
            markdownOutput += delta;
            sendSse('delta', { text: delta });
          }
        }
      }

      if (clientAborted) {
        res.end();
        return;
      }

      const finalContent = markdownOutput.trim();
      if (!finalContent) {
        sendSse('error', {
          status: 502,
          error: `${resolved.chosenProvider.toUpperCase()} returned an empty response. Your sources are preserved—please retry.`,
        });
        res.end();
        return;
      }

      const updatedCount = incrementRequestsToday(uid);
      const headingMatch = finalContent.match(/^#\s+(.+)$/m);
      const suggestedTitle =
        (headingMatch ? headingMatch[1].trim() : body.chapterTitle || 'AI Study Notes').slice(0, 140);

      sendSse('done', {
        content: finalContent,
        suggestedTitle,
        providerUsed: resolved.chosenProvider,
        modelUsed: resolved.chosenModel,
        hasAddedExplanations: includeAdded && /\[Added Explanation\]/i.test(finalContent),
        sourcesUsed: Array.isArray(body.sourcesSummary) ? body.sourcesSummary : [],
        serverRequestsToday: updatedCount,
        serverDailyLimit: SERVER_DAILY_LIMIT,
      });
      res.end();
    } catch (err) {
      if (clientAborted) {
        res.end();
        return;
      }
      if (isRateLimitError(err)) {
        const retryAfter = extractRetryAfterSeconds(err);
        sendSse('error', {
          status: 429,
          code: 'RATE_LIMITED',
          retryAfterSeconds: retryAfter,
          error: formatAiError(resolved.chosenProvider, err),
        });
        res.end();
        return;
      }
      sendSse('error', {
        status: 502,
        error: formatAiError(resolved.chosenProvider, err),
      });
      res.end();
    }
  });

  app.post('/api/ai/generate-notes', requireVerifiedUser, async (req: AuthedRequest, res: Response) => {
    const uid = req.user?.uid ?? '';
    const body = (req.body ?? {}) as {
      provider?: 'auto' | 'gemini' | 'openai';
      taskMode?: 'standard' | 'lite';
      geminiModel?: string;
      geminiLiteModel?: string;
      openaiModel?: string;
      paidCallConsentGranted?: boolean;
      userDailyLimit?: number;
      notesType?: string;
      language?: string;
      subjectName?: string;
      chapterTitle?: string;
      includeAddedExplanations?: boolean;
      customInstructions?: string;
      sources?: IncomingJobSource[];
    };

    const resolved = resolveAiConfigForRequest(uid, body);
    if (!resolved.ok) {
      if (resolved.payload.retryAfterSeconds) {
        res.set('Retry-After', String(resolved.payload.retryAfterSeconds));
      }
      res.status(resolved.status).json(resolved.payload);
      return;
    }

    const sources = Array.isArray(body.sources) ? body.sources : [];
    const usableTextSources = sources.filter(
      (s) => ((s.text || '').trim().length > 0 || s.imageDataUrl) && (!s.status || s.status === 'ready')
    );
    if (usableTextSources.length === 0) {
      res.status(400).json({
        error: 'Provide at least one readable source (pasted text, PDF, DOCX, TXT/MD, image, personal notes, or readable link) before generating notes.',
      });
      return;
    }

    const { systemInstruction, includeAdded } = buildSystemInstruction({
      notesType: body.notesType,
      language: body.language,
      includeAddedExplanations: body.includeAddedExplanations,
    });

    const sourceManifest = usableTextSources
      .map((s, idx) => {
        const header = `--- SOURCE ${idx + 1}: "${s.name}" (${s.kind})${s.url ? ` [URL: ${s.url}]` : ''} ---`;
        const bodyText = (s.text || '').trim().slice(0, 18000);
        return `${header}\n${bodyText || '[Attached image source]'}`;
      })
      .join('\n\n');

    const promptText = [
      `Subject: ${body.subjectName || 'General Study'}`,
      `Chapter / Topic: ${body.chapterTitle || 'Study Notes'}`,
      body.customInstructions?.trim()
        ? `Custom Instructions: ${body.customInstructions.trim()}`
        : '',
      '',
      'SOURCES:',
      sourceManifest,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      let markdownOutput = '';

      if (resolved.chosenProvider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(400).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
          return;
        }
        const imageSources = usableTextSources.filter((s) => s.imageDataUrl && s.imageDataUrl.includes(';base64,'));
        let inputPayload: unknown = promptText;

        if (imageSources.length > 0) {
          const contentBlocks: Array<{ type: string; text?: string; mime_type?: string; data?: string }> = [];
          for (const img of imageSources.slice(0, 4)) {
            const m = img.imageDataUrl!.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
            if (m) {
              contentBlocks.push({
                type: 'image',
                mime_type: m[1],
                data: m[2],
              });
            }
          }
          contentBlocks.push({ type: 'text', text: promptText });
          inputPayload = contentBlocks;
        }

        const runGeminiCall = async () => {
          const interaction = await ai.interactions.create({
            model: resolved.chosenModel,
            input: inputPayload as any,
            system_instruction: systemInstruction,
            store: false,
            ...(resolved.chosenModel === 'gemini-helium'
              ? { generation_config: { thinking_level: 'minimal' } }
              : {}),
          });
          return (interaction.output_text || '').trim();
        };

        try {
          markdownOutput = await runGeminiCall();
        } catch (firstErr) {
          if (isRateLimitError(firstErr)) {
            await new Promise((r) => setTimeout(r, 1200));
            markdownOutput = await runGeminiCall();
          } else {
            throw firstErr;
          }
        }
      } else {
        const openai = getOpenAiClient();
        if (!openai) {
          res.status(400).json({ error: 'OPENAI_API_KEY is not configured on the server.' });
          return;
        }
        const imageSources = usableTextSources.filter((s) => s.imageDataUrl);
        const userContent: Array<
          | { type: 'text'; text: string }
          | { type: 'image_url'; image_url: { url: string } }
        > = [{ type: 'text', text: promptText }];
        for (const img of imageSources.slice(0, 4)) {
          if (img.imageDataUrl) {
            userContent.push({ type: 'image_url', image_url: { url: img.imageDataUrl } });
          }
        }

        const completion = await openai.chat.completions.create({
          model: resolved.chosenModel,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userContent },
          ],
        });
        markdownOutput = completion.choices[0]?.message?.content?.trim() || '';
      }

      if (!markdownOutput) {
        res.status(502).json({
          error: `${resolved.chosenProvider.toUpperCase()} returned an empty response. Your sources are preserved—please try again.`,
        });
        return;
      }

      const updatedCount = incrementRequestsToday(uid);
      const headingMatch = markdownOutput.match(/^#\s+(.+)$/m);
      const suggestedTitle =
        (headingMatch ? headingMatch[1].trim() : body.chapterTitle || 'AI Study Notes').slice(0, 140);

      res.json({
        content: markdownOutput,
        suggestedTitle,
        providerUsed: resolved.chosenProvider,
        modelUsed: resolved.chosenModel,
        hasAddedExplanations: includeAdded && /\[Added Explanation\]/i.test(markdownOutput),
        sourcesUsed: usableTextSources.map((s) => s.name),
        serverRequestsToday: updatedCount,
        serverDailyLimit: SERVER_DAILY_LIMIT,
      });
    } catch (err) {
      if (isRateLimitError(err)) {
        const retryAfter = extractRetryAfterSeconds(err);
        res.status(429).set('Retry-After', String(retryAfter)).json({
          code: 'RATE_LIMITED',
          retryAfterSeconds: retryAfter,
          error: formatAiError(resolved.chosenProvider, err),
        });
        return;
      }
      res.status(502).json({
        error: formatAiError(resolved.chosenProvider, err),
      });
    }
  });

  const ASSISTANT_MODE_SYSTEM_RULES: Record<string, string> = {
    chat: 'Answer the student question clearly, concisely, and accurately in clean Markdown. Use bullets, bold key terms, and LaTeX ($...$ / $$...$$) where helpful.',
    explain:
      'Give a clear step-by-step explanation suited to a student: core intuition first, formal definition/formula next, one worked example, and common mistakes to avoid.',
    summarise:
      'Produce a crisp structured revision summary with: Key Takeaways, Core Definitions/Formulas, and Quick Review Bullets. Keep every point high-signal.',
    flashcards:
      'Generate 6 to 10 high-yield active-recall flashcards in structured.flashcards (each item: { "front": string, "back": string, "sourceLabel": string }). Also provide a short 2-line intro in content.',
    quizzes:
      'Generate 5 multiple-choice questions in structured.quiz (each item: { "question": string, "options": [4 strings], "correctIndex": 0-3, "explanation": string }). Also provide a brief intro in content.',
    answer_review:
      'Review the student written answer against the question and selected sources. Populate structured.answerReview: { "scoreLabel": string (e.g. "4 / 5" or "Strong — 78%"), "strengths": string[], "gaps": string[], "improvedAnswer": string }. Give a concise summary in content.',
    checklists:
      'Generate an ordered, actionable study checklist of 6 to 12 items in structured.checklist (each item: { "text": string, "priority": "high" | "medium" | "low" }). Also give a short summary in content.',
    study_plans:
      'Build a realistic day-by-day study plan using the provided chapter statuses, estimated minutes, priorities, and target dates. Populate structured.studyPlan (each item: { "day": string, "focus": string, "durationMinutes": number, "tasks": string[], "chapterId"?: string }). Copy exact [id:...] values into chapterId when referencing a chapter.',
    revision_suggestions:
      'Prioritise what to revise first using mastery %, confidence, needs-review status, and difficulty from the workspace snapshot. Populate structured.revisionSuggestions (each item: { "chapterTitle": string, "chapterId"?: string, "priority": "high" | "medium" | "low", "reason": string, "nextAction": string }). Copy exact [id:...] values into chapterId when referencing a chapter.',
  };

  function extractJsonObject(raw: string): Record<string, unknown> | null {
    const trimmed = (raw || '').trim();
    if (!trimmed) return null;
    const candidates: string[] = [trimmed];
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch && fenceMatch[1]) {
      candidates.unshift(fenceMatch[1].trim());
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
    }
    for (const c of candidates) {
      try {
        const parsed = JSON.parse(c);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // try next candidate
      }
    }
    return null;
  }

  function sanitizeAssistantStructured(raw: unknown, mode: string): Record<string, unknown> | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    const out: Record<string, unknown> = {};

    if (mode === 'flashcards' && Array.isArray(obj.flashcards)) {
      const cards = obj.flashcards
        .map((c) => {
          const item = (c ?? {}) as Record<string, unknown>;
          const front = String(item.front ?? '').trim().slice(0, 600);
          const back = String(item.back ?? '').trim().slice(0, 1200);
          const sourceLabel = String(item.sourceLabel ?? '').trim().slice(0, 120);
          if (!front || !back) return null;
          return sourceLabel ? { front, back, sourceLabel } : { front, back };
        })
        .filter(Boolean)
        .slice(0, 20);
      if (cards.length > 0) out.flashcards = cards;
    }

    if (mode === 'quizzes' && Array.isArray(obj.quiz)) {
      const quiz = obj.quiz
        .map((q) => {
          const item = (q ?? {}) as Record<string, unknown>;
          const question = String(item.question ?? '').trim().slice(0, 600);
          const options = Array.isArray(item.options)
            ? item.options.map((o) => String(o ?? '').trim().slice(0, 260)).filter(Boolean).slice(0, 5)
            : [];
          const rawIdx = Number(item.correctIndex);
          const correctIndex =
            Number.isFinite(rawIdx) && rawIdx >= 0 && rawIdx < options.length
              ? Math.floor(rawIdx)
              : 0;
          const explanation = String(item.explanation ?? '').trim().slice(0, 700);
          if (!question || options.length < 2) return null;
          return { question, options, correctIndex, explanation };
        })
        .filter(Boolean)
        .slice(0, 15);
      if (quiz.length > 0) out.quiz = quiz;
    }

    if (mode === 'checklists' && Array.isArray(obj.checklist)) {
      const checklist = obj.checklist
        .map((c) => {
          const item = (c ?? {}) as Record<string, unknown>;
          const text = String(item.text ?? '').trim().slice(0, 240);
          if (!text) return null;
          const pr = String(item.priority ?? 'medium').toLowerCase();
          const priority = pr === 'high' || pr === 'low' ? pr : 'medium';
          return { text, done: false, priority };
        })
        .filter(Boolean)
        .slice(0, 25);
      if (checklist.length > 0) out.checklist = checklist;
    }

    if (mode === 'study_plans' && Array.isArray(obj.studyPlan)) {
      const studyPlan = obj.studyPlan
        .map((d) => {
          const item = (d ?? {}) as Record<string, unknown>;
          const day = String(item.day ?? '').trim().slice(0, 60);
          const focus = String(item.focus ?? '').trim().slice(0, 180);
          const durationMinutes = Math.min(720, Math.max(10, Number(item.durationMinutes) || 45));
          const tasks = Array.isArray(item.tasks)
            ? item.tasks.map((t) => String(t ?? '').trim().slice(0, 220)).filter(Boolean).slice(0, 8)
            : [];
          const chapterId = String(item.chapterId ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
          if (!day && !focus) return null;
          return {
            day: day || 'Session',
            focus: focus || 'Study Block',
            durationMinutes,
            tasks,
            ...(chapterId ? { chapterId } : {}),
          };
        })
        .filter(Boolean)
        .slice(0, 21);
      if (studyPlan.length > 0) out.studyPlan = studyPlan;
    }

    if (mode === 'revision_suggestions' && Array.isArray(obj.revisionSuggestions)) {
      const revisionSuggestions = obj.revisionSuggestions
        .map((r) => {
          const item = (r ?? {}) as Record<string, unknown>;
          const chapterTitle = String(item.chapterTitle ?? '').trim().slice(0, 160);
          const reason = String(item.reason ?? '').trim().slice(0, 400);
          const nextAction = String(item.nextAction ?? '').trim().slice(0, 260);
          const pr = String(item.priority ?? 'medium').toLowerCase();
          const priority = pr === 'high' || pr === 'low' ? pr : 'medium';
          const chapterId = String(item.chapterId ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
          if (!chapterTitle) return null;
          return {
            chapterTitle,
            priority,
            reason,
            nextAction,
            ...(chapterId ? { chapterId } : {}),
          };
        })
        .filter(Boolean)
        .slice(0, 15);
      if (revisionSuggestions.length > 0) out.revisionSuggestions = revisionSuggestions;
    }

    if (mode === 'answer_review' && obj.answerReview && typeof obj.answerReview === 'object') {
      const ar = obj.answerReview as Record<string, unknown>;
      const scoreLabel = String(ar.scoreLabel ?? '').trim().slice(0, 80);
      const strengths = Array.isArray(ar.strengths)
        ? ar.strengths.map((s) => String(s ?? '').trim().slice(0, 300)).filter(Boolean).slice(0, 8)
        : [];
      const gaps = Array.isArray(ar.gaps)
        ? ar.gaps.map((s) => String(s ?? '').trim().slice(0, 300)).filter(Boolean).slice(0, 8)
        : [];
      const improvedAnswer = String(ar.improvedAnswer ?? '').trim().slice(0, 4000);
      if (scoreLabel || strengths.length || gaps.length || improvedAnswer) {
        out.answerReview = {
          scoreLabel: scoreLabel || 'Reviewed',
          strengths,
          gaps,
          improvedAnswer,
        };
      }
    }

    return Object.keys(out).length > 0 ? out : null;
  }

  app.post('/api/ai/assistant', requireVerifiedUser, async (req: AuthedRequest, res: Response) => {
    const uid = req.user?.uid ?? '';
    const body = (req.body ?? {}) as {
      provider?: 'auto' | 'gemini' | 'openai';
      taskMode?: 'standard' | 'lite';
      geminiModel?: string;
      geminiLiteModel?: string;
      openaiModel?: string;
      paidCallConsentGranted?: boolean;
      userDailyLimit?: number;
      mode?: string;
      groundingMode?: 'auto' | 'source_only';
      language?: string;
      prompt?: string;
      questionText?: string;
      studentAnswer?: string;
      subjectSummary?: string;
      chapterSummary?: string;
      sources?: {
        kind?: string;
        id?: string;
        label?: string;
        text?: string;
        imageDataUrl?: string;
        mimeType?: string;
      }[];
      history?: { role?: 'user' | 'assistant'; content?: string }[];
    };

    const mode = ASSISTANT_MODE_SYSTEM_RULES[body.mode ?? ''] ? (body.mode as string) : 'chat';
    const groundingMode: 'auto' | 'source_only' =
      body.groundingMode === 'source_only' ? 'source_only' : 'auto';
    const userPrompt = (body.prompt ?? '').trim().slice(0, 6000);
    const questionText = (body.questionText ?? '').trim().slice(0, 3000);
    const studentAnswer = (body.studentAnswer ?? '').trim().slice(0, 6000);
    const subjectSummary = (body.subjectSummary ?? '').trim().slice(0, 8000);
    const chapterSummary = (body.chapterSummary ?? '').trim().slice(0, 6000);

    if (mode === 'answer_review' && !studentAnswer && !userPrompt) {
      res.status(400).json({ error: 'Paste your answer before requesting an answer review.' });
      return;
    }
    if (mode !== 'answer_review' && !userPrompt) {
      res.status(400).json({ error: 'Enter a question or instruction for the AI Assistant.' });
      return;
    }

    const rawSources = Array.isArray(body.sources) ? body.sources : [];
    const usableSources = rawSources
      .filter((s) => ((s.text || '').trim().length > 0 || (s.imageDataUrl && s.imageDataUrl.includes(';base64,'))))
      .slice(0, 12);
    const hasWorkspaceSnapshot = Boolean(
      (mode === 'study_plans' || mode === 'revision_suggestions') &&
        (chapterSummary.length > 0 || subjectSummary.length > 0)
    );
    const hasReadableSource = usableSources.length > 0 || hasWorkspaceSnapshot;

    if (groundingMode === 'source_only' && !hasReadableSource) {
      res.status(400).json({
        error:
          'Strict source-only mode requires at least one readable source (personal notes, Studio note, resource text, or uploaded file). Attach a source or switch to Auto (source + general).',
      });
      return;
    }

    const resolved = resolveAiConfigForRequest(uid, body);
    if (!resolved.ok) {
      if (resolved.payload.retryAfterSeconds) {
        res.set('Retry-After', String(resolved.payload.retryAfterSeconds));
      }
      res.status(resolved.status).json(resolved.payload);
      return;
    }

    const language = (body.language || 'English').trim().slice(0, 40);
    const systemInstruction = [
      'You are Gradly AI Study Assistant — an accurate, encouraging academic tutor.',
      `Output Language: ${language}.`,
      `Mode Task (${mode}): ${ASSISTANT_MODE_SYSTEM_RULES[mode]}`,
      'Honesty & Grounding Rule:',
      hasReadableSource
        ? groundingMode === 'source_only'
          ? '- STRICT SOURCE-ONLY MODE: Answer ONLY using the provided sources and workspace snapshot below. If a detail is not in the sources, explicitly say "(Not covered in your selected sources)." Set grounding to "source_based".'
          : '- Prioritise the provided sources and workspace snapshot. If your answer relies solely on them, set grounding to "source_based". If you combine them with broader academic explanation or examples, set grounding to "mixed" and briefly distinguish what comes from general explanation. If the sources do not cover the question at all, answer generally and set grounding to "general".'
        : '- No readable source text or files were attached. Answer using general academic knowledge and MUST set grounding to "general". Never claim your answer came from student notes or files.',
      'Output Format:',
      'Return ONLY a single valid JSON object (no surrounding markdown prose) with this exact shape:',
      '{',
      '  "content": "Markdown string for the main reply",',
      '  "grounding": "source_based" | "mixed" | "general",',
      '  "structured": {} // include only the key required for this mode (flashcards, quiz, checklist, studyPlan, revisionSuggestions, or answerReview), or null for chat/explain/summarise',
      '}',
    ].join('\n');

    const historyTurns = Array.isArray(body.history)
      ? body.history
          .filter((h) => (h.role === 'user' || h.role === 'assistant') && (h.content || '').trim())
          .slice(-10)
          .map((h) => `${h.role === 'user' ? 'Student' : 'Assistant'}: ${(h.content || '').trim().slice(0, 1200)}`)
      : [];

    const sourceManifest = usableSources
      .map((s, idx) => {
        const label = (s.label || `Source ${idx + 1}`).trim().slice(0, 120);
        const kind = (s.kind || 'file').trim().slice(0, 20);
        const text = (s.text || '').trim().slice(0, 14000);
        return `--- SOURCE ${idx + 1}: "${label}" (${kind}) ---\n${text || '[Attached image source]'}`;
      })
      .join('\n\n');

    const promptSections = [
      subjectSummary ? `WORKSPACE / SUBJECT CONTEXT:\n${subjectSummary}` : '',
      chapterSummary ? `SELECTED CHAPTER CONTEXT:\n${chapterSummary}` : '',
      sourceManifest ? `ATTACHED READABLE SOURCES:\n${sourceManifest}` : 'ATTACHED READABLE SOURCES: (none)',
      historyTurns.length > 0 ? `RECENT CONVERSATION:\n${historyTurns.join('\n')}` : '',
      mode === 'answer_review' && questionText ? `EXAM / PRACTICE QUESTION:\n${questionText}` : '',
      mode === 'answer_review' && studentAnswer ? `STUDENT WRITTEN ANSWER:\n${studentAnswer}` : '',
      userPrompt ? `STUDENT REQUEST:\n${userPrompt}` : '',
    ].filter(Boolean);

    const fullPrompt = promptSections.join('\n\n');

    try {
      let rawText = '';

      if (resolved.chosenProvider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(400).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
          return;
        }
        const imageSources = usableSources.filter(
          (s) => s.imageDataUrl && s.imageDataUrl.includes(';base64,')
        );
        let inputPayload: unknown = fullPrompt;
        if (imageSources.length > 0) {
          const contentBlocks: Array<{ type: string; text?: string; mime_type?: string; data?: string }> = [];
          for (const img of imageSources.slice(0, 4)) {
            const m = img.imageDataUrl!.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
            if (m) {
              contentBlocks.push({ type: 'image', mime_type: m[1], data: m[2] });
            }
          }
          contentBlocks.push({ type: 'text', text: fullPrompt });
          inputPayload = contentBlocks;
        }

        const runGeminiCall = async () => {
          const interaction = await ai.interactions.create({
            model: resolved.chosenModel,
            input: inputPayload as any,
            system_instruction: systemInstruction,
            store: false,
            ...(resolved.chosenModel === 'gemini-helium'
              ? { generation_config: { thinking_level: 'minimal' } }
              : {}),
          });
          return (interaction.output_text || '').trim();
        };

        try {
          rawText = await runGeminiCall();
        } catch (firstErr) {
          if (isRateLimitError(firstErr)) {
            await new Promise((r) => setTimeout(r, 1200));
            rawText = await runGeminiCall();
          } else {
            throw firstErr;
          }
        }
      } else {
        const openai = getOpenAiClient();
        if (!openai) {
          res.status(400).json({ error: 'OPENAI_API_KEY is not configured on the server.' });
          return;
        }
        const imageSources = usableSources.filter((s) => s.imageDataUrl);
        const userContent: Array<
          { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
        > = [{ type: 'text', text: fullPrompt }];
        for (const img of imageSources.slice(0, 4)) {
          if (img.imageDataUrl) {
            userContent.push({ type: 'image_url', image_url: { url: img.imageDataUrl } });
          }
        }

        const completion = await openai.chat.completions.create({
          model: resolved.chosenModel,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userContent },
          ],
        });
        rawText = completion.choices[0]?.message?.content?.trim() || '';
      }

      if (!rawText) {
        res.status(502).json({
          error: `${resolved.chosenProvider.toUpperCase()} returned an empty response. Please try again.`,
        });
        return;
      }

      const parsed = extractJsonObject(rawText);
      const content =
        parsed && typeof parsed.content === 'string' && parsed.content.trim()
          ? parsed.content.trim()
          : rawText;
      const structured = parsed ? sanitizeAssistantStructured(parsed.structured, mode) : null;

      // Enforce honest server-side grounding — never claim source_based without readable sources
      let grounding: 'source_based' | 'mixed' | 'general' = 'general';
      if (!hasReadableSource) {
        grounding = 'general';
      } else if (groundingMode === 'source_only') {
        grounding = 'source_based';
      } else {
        const claimed = typeof parsed?.grounding === 'string' ? parsed.grounding : '';
        if (claimed === 'source_based' || claimed === 'mixed' || claimed === 'general') {
          grounding = claimed;
        } else {
          grounding = 'mixed';
        }
      }

      const sourcesUsed: Array<{
        kind: 'subject' | 'chapter' | 'note' | 'resource' | 'file';
        id: string;
        label: string;
      }> = [];
      if (grounding !== 'general') {
        for (const s of usableSources) {
          const validKind = ['subject', 'chapter', 'note', 'resource', 'file'].includes(s.kind ?? '')
            ? (s.kind as 'subject' | 'chapter' | 'note' | 'resource' | 'file')
            : 'file';
          sourcesUsed.push({
            kind: validKind,
            id: (s.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
            label: (s.label || 'Source').trim().slice(0, 120),
          });
        }
        if (sourcesUsed.length === 0 && hasWorkspaceSnapshot) {
          sourcesUsed.push({
            kind: chapterSummary ? 'chapter' : 'subject',
            id: '',
            label: chapterSummary ? 'Selected Chapter Progress' : 'Subject Progress Snapshot',
          });
        }
      }

      const updatedCount = incrementRequestsToday(uid);

      res.json({
        content,
        grounding,
        sourcesUsed: sourcesUsed.slice(0, 15),
        structured,
        providerUsed: resolved.chosenProvider,
        modelUsed: resolved.chosenModel,
        serverRequestsToday: updatedCount,
        serverDailyLimit: SERVER_DAILY_LIMIT,
      });
    } catch (err) {
      if (isRateLimitError(err)) {
        const retryAfter = extractRetryAfterSeconds(err);
        res.status(429).set('Retry-After', String(retryAfter)).json({
          code: 'RATE_LIMITED',
          retryAfterSeconds: retryAfter,
          error: formatAiError(resolved.chosenProvider, err),
        });
        return;
      }
      res.status(502).json({
        error: formatAiError(resolved.chosenProvider, err),
      });
    }
  });

  app.post('/api/ai/assistant-stream', requireVerifiedUser, async (req: AuthedRequest, res: Response) => {
    const uid = req.user?.uid ?? '';
    const body = (req.body ?? {}) as {
      provider?: 'auto' | 'gemini' | 'openai';
      taskMode?: 'standard' | 'lite';
      geminiModel?: string;
      geminiLiteModel?: string;
      openaiModel?: string;
      paidCallConsentGranted?: boolean;
      userDailyLimit?: number;
      mode?: string;
      groundingMode?: 'auto' | 'source_only';
      language?: string;
      prompt?: string;
      questionText?: string;
      studentAnswer?: string;
      subjectSummary?: string;
      chapterSummary?: string;
      sources?: {
        kind?: string;
        id?: string;
        label?: string;
        text?: string;
        imageDataUrl?: string;
        mimeType?: string;
      }[];
      history?: { role?: 'user' | 'assistant'; content?: string }[];
    };

    const mode = ASSISTANT_MODE_SYSTEM_RULES[body.mode ?? ''] ? (body.mode as string) : 'chat';
    const groundingMode: 'auto' | 'source_only' =
      body.groundingMode === 'source_only' ? 'source_only' : 'auto';
    const userPrompt = (body.prompt ?? '').trim().slice(0, 6000);
    const questionText = (body.questionText ?? '').trim().slice(0, 3000);
    const studentAnswer = (body.studentAnswer ?? '').trim().slice(0, 6000);
    const subjectSummary = (body.subjectSummary ?? '').trim().slice(0, 8000);
    const chapterSummary = (body.chapterSummary ?? '').trim().slice(0, 6000);

    if (mode === 'answer_review' && !studentAnswer && !userPrompt) {
      res.status(400).json({ error: 'Paste your answer before requesting an answer review.' });
      return;
    }
    if (mode !== 'answer_review' && !userPrompt) {
      res.status(400).json({ error: 'Enter a question or instruction for the AI Assistant.' });
      return;
    }

    const rawSources = Array.isArray(body.sources) ? body.sources : [];
    const usableSources = rawSources
      .filter((s) => ((s.text || '').trim().length > 0 || (s.imageDataUrl && s.imageDataUrl.includes(';base64,'))))
      .slice(0, 12);
    const hasWorkspaceSnapshot = Boolean(
      (mode === 'study_plans' || mode === 'revision_suggestions') &&
        (chapterSummary.length > 0 || subjectSummary.length > 0)
    );
    const hasReadableSource = usableSources.length > 0 || hasWorkspaceSnapshot;

    if (groundingMode === 'source_only' && !hasReadableSource) {
      res.status(400).json({
        error:
          'Strict source-only mode requires at least one readable source (personal notes, Studio note, resource text, or uploaded file). Attach a source or switch to Auto (source + general).',
      });
      return;
    }

    const resolved = resolveAiConfigForRequest(uid, body);
    if (!resolved.ok) {
      if (resolved.payload.retryAfterSeconds) {
        res.set('Retry-After', String(resolved.payload.retryAfterSeconds));
      }
      res.status(resolved.status).json(resolved.payload);
      return;
    }

    const isStructuredMode = [
      'flashcards',
      'quizzes',
      'answer_review',
      'checklists',
      'study_plans',
      'revision_suggestions',
    ].includes(mode);

    const language = (body.language || 'English').trim().slice(0, 40);
    const systemInstruction = [
      'You are Gradly AI Study Assistant — an accurate, encouraging academic tutor.',
      `Output Language: ${language}.`,
      `Mode Task (${mode}): ${ASSISTANT_MODE_SYSTEM_RULES[mode]}`,
      'Formatting Rules:',
      '- Write clean GitHub-Flavored Markdown (headings, lists, bold, fenced code blocks with language tags, and GFM tables `| col | col |`).',
      '- For mathematics, use valid KaTeX LaTeX delimiters: `$inline$` for inline math and `$$display$$` (on its own lines) for block equations. Never use `$` around currency numbers like `$50` as math.',
      'Honesty & Grounding Rule:',
      hasReadableSource
        ? groundingMode === 'source_only'
          ? '- STRICT SOURCE-ONLY MODE: Answer ONLY using the provided sources and workspace snapshot below. If a detail is not in the sources, explicitly say "(Not covered in your selected sources)."'
          : '- Prioritise the provided sources and workspace snapshot. Combine with general academic explanations only where needed to clarify.'
        : '- No readable source text or files were attached. Answer using general academic knowledge and never claim the answer came from student notes or files.',
      isStructuredMode
        ? [
            'Output Format:',
            '1) First, write the readable Markdown reply (intro, summary, or GFM table overview).',
            '2) At the very end of your response, append ONE delimited JSON block wrapped EXACTLY like this:',
            '<!-- GRADLY_STRUCTURED -->',
            '{"grounding":"source_based"|"mixed"|"general","structured":{...}}',
            '<!-- /GRADLY_STRUCTURED -->',
            'Include only the structured key required for this mode (flashcards, quiz, checklist, studyPlan, revisionSuggestions, or answerReview).',
          ].join('\n')
        : [
            'Output Format:',
            'Write ONLY clean Markdown directly (do NOT wrap the reply in JSON).',
            'On the very last line, append one silent tag: <!-- GROUNDING:source_based --> or <!-- GROUNDING:mixed --> or <!-- GROUNDING:general -->.',
          ].join('\n'),
    ].join('\n');

    const historyTurns = Array.isArray(body.history)
      ? body.history
          .filter((h) => (h.role === 'user' || h.role === 'assistant') && (h.content || '').trim())
          .slice(-10)
          .map((h) => `${h.role === 'user' ? 'Student' : 'Assistant'}: ${(h.content || '').trim().slice(0, 1200)}`)
      : [];

    const sourceManifest = usableSources
      .map((s, idx) => {
        const label = (s.label || `Source ${idx + 1}`).trim().slice(0, 120);
        const kind = (s.kind || 'file').trim().slice(0, 20);
        const text = (s.text || '').trim().slice(0, 14000);
        return `--- SOURCE ${idx + 1}: "${label}" (${kind}) ---\n${text || '[Attached image source]'}`;
      })
      .join('\n\n');

    const promptSections = [
      subjectSummary ? `WORKSPACE / SUBJECT CONTEXT:\n${subjectSummary}` : '',
      chapterSummary ? `SELECTED CHAPTER CONTEXT:\n${chapterSummary}` : '',
      sourceManifest ? `ATTACHED READABLE SOURCES:\n${sourceManifest}` : 'ATTACHED READABLE SOURCES: (none)',
      historyTurns.length > 0 ? `RECENT CONVERSATION:\n${historyTurns.join('\n')}` : '',
      mode === 'answer_review' && questionText ? `EXAM / PRACTICE QUESTION:\n${questionText}` : '',
      mode === 'answer_review' && studentAnswer ? `STUDENT WRITTEN ANSWER:\n${studentAnswer}` : '',
      userPrompt ? `STUDENT REQUEST:\n${userPrompt}` : '',
    ].filter(Boolean);

    const fullPrompt = promptSections.join('\n\n');

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clientAborted = false;
    const abortCtrl = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        clientAborted = true;
        abortCtrl.abort();
      }
    });

    const sendSse = (event: string, data: unknown) => {
      if (clientAborted || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      let rawText = '';

      if (resolved.chosenProvider === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          sendSse('error', { status: 400, error: 'GEMINI_API_KEY is not configured on the server.' });
          res.end();
          return;
        }
        const imageSources = usableSources.filter(
          (s) => s.imageDataUrl && s.imageDataUrl.includes(';base64,')
        );
        let inputPayload: unknown = fullPrompt;
        if (imageSources.length > 0) {
          const contentBlocks: Array<{ type: string; text?: string; mime_type?: string; data?: string }> = [];
          for (const img of imageSources.slice(0, 4)) {
            const m = img.imageDataUrl!.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
            if (m) {
              contentBlocks.push({ type: 'image', mime_type: m[1], data: m[2] });
            }
          }
          contentBlocks.push({ type: 'text', text: fullPrompt });
          inputPayload = contentBlocks;
        }

        const stream = await ai.interactions.create(
          {
            model: resolved.chosenModel,
            input: inputPayload as any,
            system_instruction: systemInstruction,
            store: false,
            stream: true,
            ...(resolved.chosenModel === 'gemini-helium'
              ? { generation_config: { thinking_level: 'minimal' } }
              : {}),
          },
          { signal: abortCtrl.signal }
        );

        for await (const ev of stream) {
          if (clientAborted) break;
          if (ev.event_type === 'step.delta' && ev.delta?.type === 'text' && ev.delta.text) {
            rawText += ev.delta.text;
            sendSse('delta', { text: ev.delta.text });
          } else if (ev.event_type === 'error') {
            throw new Error(ev.error?.message || 'Gemini stream returned an error.');
          }
        }
      } else {
        const openai = getOpenAiClient();
        if (!openai) {
          sendSse('error', { status: 400, error: 'OPENAI_API_KEY is not configured on the server.' });
          res.end();
          return;
        }
        const imageSources = usableSources.filter((s) => s.imageDataUrl);
        const userContent: Array<
          { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
        > = [{ type: 'text', text: fullPrompt }];
        for (const img of imageSources.slice(0, 4)) {
          if (img.imageDataUrl) {
            userContent.push({ type: 'image_url', image_url: { url: img.imageDataUrl } });
          }
        }

        const stream = await openai.chat.completions.create(
          {
            model: resolved.chosenModel,
            stream: true,
            messages: [
              { role: 'system', content: systemInstruction },
              { role: 'user', content: userContent },
            ],
          },
          { signal: abortCtrl.signal }
        );

        for await (const chunk of stream) {
          if (clientAborted) break;
          const delta = chunk.choices[0]?.delta?.content;
          if (delta) {
            rawText += delta;
            sendSse('delta', { text: delta });
          }
        }
      }

      if (clientAborted) {
        res.end();
        return;
      }

      const trimmedRaw = rawText.trim();
      if (!trimmedRaw) {
        sendSse('error', {
          status: 502,
          error: `${resolved.chosenProvider.toUpperCase()} returned an empty response. Please try again.`,
        });
        res.end();
        return;
      }

      // Extract optional delimited structured payload & grounding tag
      let cleanContent = trimmedRaw;
      let claimedGrounding = '';
      let structured: Record<string, unknown> | null = null;

      const structuredMatch = trimmedRaw.match(
        /<!--\s*GRADLY_STRUCTURED\s*-->([\s\S]*?)<!--\s*\/GRADLY_STRUCTURED\s*-->/i
      );
      if (structuredMatch) {
        cleanContent = trimmedRaw.replace(structuredMatch[0], '').trim();
        const jsonObj = extractJsonObject(structuredMatch[1]);
        if (jsonObj) {
          if (typeof jsonObj.grounding === 'string') claimedGrounding = jsonObj.grounding;
          const targetObj = jsonObj.structured ?? jsonObj;
          structured = sanitizeAssistantStructured(targetObj, mode);
        }
      } else if (isStructuredMode && trimmedRaw.startsWith('{')) {
        const jsonObj = extractJsonObject(trimmedRaw);
        if (jsonObj) {
          if (typeof jsonObj.content === 'string' && jsonObj.content.trim()) {
            cleanContent = jsonObj.content.trim();
          }
          if (typeof jsonObj.grounding === 'string') claimedGrounding = jsonObj.grounding;
          structured = sanitizeAssistantStructured(jsonObj.structured ?? jsonObj, mode);
        }
      }

      const groundingTagMatch = cleanContent.match(
        /<!--\s*GROUNDING:(source_based|mixed|general)\s*-->/i
      );
      if (groundingTagMatch) {
        if (!claimedGrounding) claimedGrounding = groundingTagMatch[1].toLowerCase();
        cleanContent = cleanContent.replace(groundingTagMatch[0], '').trim();
      }
      // Clean any trailing unclosed marker if stream hit token limit
      cleanContent = cleanContent.replace(/<!--\s*(?:GRADLY_STRUCTURED|GROUNDING)[\s\S]*$/i, '').trim();

      let grounding: 'source_based' | 'mixed' | 'general' = 'general';
      if (!hasReadableSource) {
        grounding = 'general';
      } else if (groundingMode === 'source_only') {
        grounding = 'source_based';
      } else if (
        claimedGrounding === 'source_based' ||
        claimedGrounding === 'mixed' ||
        claimedGrounding === 'general'
      ) {
        grounding = claimedGrounding;
      } else {
        grounding = 'mixed';
      }

      const sourcesUsed: Array<{
        kind: 'subject' | 'chapter' | 'note' | 'resource' | 'file';
        id: string;
        label: string;
      }> = [];
      if (grounding !== 'general') {
        for (const s of usableSources) {
          const validKind = ['subject', 'chapter', 'note', 'resource', 'file'].includes(s.kind ?? '')
            ? (s.kind as 'subject' | 'chapter' | 'note' | 'resource' | 'file')
            : 'file';
          sourcesUsed.push({
            kind: validKind,
            id: (s.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
            label: (s.label || 'Source').trim().slice(0, 120),
          });
        }
        if (sourcesUsed.length === 0 && hasWorkspaceSnapshot) {
          sourcesUsed.push({
            kind: chapterSummary ? 'chapter' : 'subject',
            id: '',
            label: chapterSummary ? 'Selected Chapter Progress' : 'Subject Progress Snapshot',
          });
        }
      }

      const updatedCount = incrementRequestsToday(uid);

      sendSse('done', {
        content: cleanContent,
        grounding,
        sourcesUsed: sourcesUsed.slice(0, 15),
        structured,
        providerUsed: resolved.chosenProvider,
        modelUsed: resolved.chosenModel,
        serverRequestsToday: updatedCount,
        serverDailyLimit: SERVER_DAILY_LIMIT,
      });
      res.end();
    } catch (err) {
      if (clientAborted) {
        res.end();
        return;
      }
      if (isRateLimitError(err)) {
        const retryAfter = extractRetryAfterSeconds(err);
        sendSse('error', {
          status: 429,
          code: 'RATE_LIMITED',
          retryAfterSeconds: retryAfter,
          error: formatAiError(resolved.chosenProvider, err),
        });
        res.end();
        return;
      }
      sendSse('error', {
        status: 502,
        error: formatAiError(resolved.chosenProvider, err),
      });
      res.end();
    }
  });

  app.post('/api/export/pdf', requireVerifiedUser, async (req: AuthedRequest, res: Response) => {
    try {
      const payload = (req.body ?? {}) as PdfExportPayload;
      if (!payload || typeof payload.content !== 'string') {
        res.status(400).json({ error: 'Missing note content for PDF export.' });
        return;
      }
      const pdfBuf = await renderA4PdfBuffer(payload);
      const safeName = (payload.title || 'gradly-notes')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || 'gradly-notes';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}.pdf"`);
      res.setHeader('Content-Length', String(pdfBuf.byteLength));
      res.send(pdfBuf);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? `PDF generation failed: ${err.message}` : 'PDF generation failed.',
      });
    }
  });

  return app;
}

async function startServer() {
  const app = createGradlyServer();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.use('*', async (req: Request, res: Response, next: NextFunction) => {
      if (req.originalUrl.startsWith('/api/')) return next();
      try {
        const htmlRaw = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, htmlRaw);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.originalUrl.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Gradly server running on http://0.0.0.0:${port}`);
  });
}

if (
  process.env.GRADLY_NO_LISTEN !== '1' &&
  !process.env.VERCEL &&
  !process.env.AWS_LAMBDA_FUNCTION_NAME
) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
