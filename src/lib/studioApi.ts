import { auth } from './firebase';
import type {
  AiProviderStatusResponse,
  StudioDesignConfig,
  StudioNotesType,
  StudioTemplateId,
} from '../types/notesStudio';

export class StudioAiApiError extends Error {
  status: number;
  code?: string;
  retryAfterSeconds?: number;
  resetAt?: string;

  constructor(
    message: string,
    opts: { status: number; code?: string; retryAfterSeconds?: number; resetAt?: string }
  ) {
    super(message);
    this.name = 'StudioAiApiError';
    this.status = opts.status;
    this.code = opts.code;
    this.retryAfterSeconds = opts.retryAfterSeconds;
    this.resetAt = opts.resetAt;
  }
}

async function getAuthHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to use Notes Studio server tools.');
  }
  let token: string;
  if (user.emailVerified) {
    const tokenRes = await user.getIdTokenResult(false);
    token =
      tokenRes.claims.email_verified === true ? tokenRes.token : await user.getIdToken(true);
  } else {
    token = await user.getIdToken();
  }
  return {
    Authorization: `Bearer ${token}`,
    ...(extra ?? {}),
  };
}

async function parseErrorResponse(res: Response, fallback: string): Promise<StudioAiApiError> {
  const retryHeader = res.headers.get('Retry-After');
  const headerRetrySec = retryHeader && /^\d+$/.test(retryHeader) ? Number(retryHeader) : undefined;
  const statusLabel = `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`;

  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return new StudioAiApiError(`${fallback} (${statusLabel})`, {
      status: res.status,
      retryAfterSeconds: headerRetrySec,
    });
  }

  const trimmed = rawText.trim();
  if (trimmed) {
    try {
      const data = JSON.parse(trimmed) as {
        error?: string;
        message?: string;
        code?: string;
        retryAfterSeconds?: number;
        resetAt?: string;
      };
      const serverMsg = (data.error || data.message || '').trim();
      if (serverMsg) {
        return new StudioAiApiError(serverMsg, {
          status: res.status,
          code: data.code,
          retryAfterSeconds: data.retryAfterSeconds ?? headerRetrySec,
          resetAt: data.resetAt,
        });
      }
      return new StudioAiApiError(`${fallback} (${statusLabel}: empty JSON error body)`, {
        status: res.status,
        code: data.code,
        retryAfterSeconds: data.retryAfterSeconds ?? headerRetrySec,
        resetAt: data.resetAt,
      });
    } catch {
      const contentType = res.headers.get('content-type') || '';
      const isHtml = contentType.includes('text/html') || /<!doctype html|<html/i.test(trimmed);
      let snippet = trimmed;
      if (isHtml) {
        const titleMatch = trimmed.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const bodyText = trimmed
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        snippet = titleMatch?.[1]?.trim() || bodyText || 'HTML error page returned';
        if (/<!doctype html/i.test(trimmed) && !titleMatch && bodyText.length > 0 && /Gradly/i.test(bodyText)) {
          snippet = 'SPA index.html was returned instead of the API route';
        }
      } else {
        snippet = trimmed.replace(/\s+/g, ' ').trim();
      }
      const cleanSnippet = snippet.slice(0, 220);
      return new StudioAiApiError(`${statusLabel}: ${cleanSnippet}`, {
        status: res.status,
        retryAfterSeconds: headerRetrySec,
      });
    }
  }

  return new StudioAiApiError(`${fallback} (${statusLabel}: empty response body)`, {
    status: res.status,
    retryAfterSeconds: headerRetrySec,
  });
}

export async function fetchAiProviderStatus(): Promise<AiProviderStatusResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/status', { headers });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Could not load AI provider status.');
  }
  return (await res.json()) as AiProviderStatusResponse;
}

export async function testAiProviderConnection(params: {
  provider: 'gemini' | 'openai';
  model: string;
  paidCallConsentGranted: boolean;
}): Promise<{ ok: boolean; provider: string; model: string; latencyMs: number; message: string }> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/test', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'AI connection test failed.');
  }
  const data = (await res.json()) as {
    ok?: boolean;
    provider?: string;
    model?: string;
    latencyMs?: number;
    message?: string;
  };
  return {
    ok: Boolean(data.ok),
    provider: data.provider ?? params.provider,
    model: data.model ?? params.model,
    latencyMs: data.latencyMs ?? 0,
    message: data.message ?? 'Connected',
  };
}

export interface ExtractSourcePayload {
  kind: 'pdf' | 'docx' | 'txt_md' | 'image' | 'external_url' | 'notebook_ref';
  name: string;
  base64Data?: string;
  mimeType?: string;
  url?: string;
}

export interface ExtractSourceResult {
  status: 'ready' | 'link_only' | 'error';
  errorCode?: string;
  extractedText: string;
  charCount: number;
  detectedTitle?: string;
  pageCount?: number;
  sourceKind?: 'web_page' | 'pdf_url';
  finalUrl?: string;
  imageDataUrl?: string;
  mimeType?: string;
  warning?: string;
}

export async function extractSourceViaServer(
  payload: ExtractSourcePayload,
  signal?: AbortSignal
): Promise<ExtractSourceResult> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/sources/extract', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Could not extract source content.');
  }
  return (await res.json()) as ExtractSourceResult;
}

export interface GenerateNotesRequest {
  provider: 'auto' | 'gemini' | 'openai';
  taskMode?: 'standard' | 'lite';
  geminiModel: string;
  geminiLiteModel?: string;
  openaiModel: string;
  paidCallConsentGranted: boolean;
  userDailyLimit: number;
  notesType: StudioNotesType;
  language: string;
  subjectName: string;
  chapterTitle: string;
  includeAddedExplanations: boolean;
  customInstructions: string;
  sources: {
    name: string;
    kind: string;
    status?: string;
    text: string;
    url?: string;
    imageDataUrl?: string;
    mimeType?: string;
  }[];
}

export interface GenerateNotesResponse {
  content: string;
  suggestedTitle: string;
  providerUsed: 'gemini' | 'openai';
  modelUsed: string;
  hasAddedExplanations: boolean;
  sourcesUsed: string[];
  serverRequestsToday: number;
  serverDailyLimit: number;
}

export async function generateNotesWithAi(
  req: GenerateNotesRequest
): Promise<GenerateNotesResponse> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/generate-notes', {
    method: 'POST',
    headers,
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'AI notes generation failed.');
  }
  return (await res.json()) as GenerateNotesResponse;
}

export async function readContentStep(
  sources: GenerateNotesRequest['sources'],
  signal?: AbortSignal
): Promise<{
  sourcesDigestText: string;
  totalChars: number;
  sourceCount: number;
  usableSourcesSummary: string[];
}> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/job/read-content', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({ sources }),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Failed to read source content.');
  }
  return (await res.json()) as {
    sourcesDigestText: string;
    totalChars: number;
    sourceCount: number;
    usableSourcesSummary: string[];
  };
}

export async function extractTopicsStep(
  payload: {
    provider: 'auto' | 'gemini' | 'openai';
    taskMode: 'standard' | 'lite';
    geminiModel: string;
    geminiLiteModel: string;
    openaiModel: string;
    paidCallConsentGranted: boolean;
    userDailyLimit: number;
    subjectName: string;
    chapterTitle: string;
    language: string;
    sourcesDigestText: string;
  },
  signal?: AbortSignal
): Promise<{ topics: string[]; keyTermsCount: number; modelUsed: string }> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/job/extract-topics', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Failed to extract topics from content.');
  }
  return (await res.json()) as { topics: string[]; keyTermsCount: number; modelUsed: string };
}

export async function writeNotesStreamStep(
  payload: {
    provider: 'auto' | 'gemini' | 'openai';
    taskMode: 'standard' | 'lite';
    geminiModel: string;
    geminiLiteModel: string;
    openaiModel: string;
    paidCallConsentGranted: boolean;
    userDailyLimit: number;
    notesType: StudioNotesType;
    language: string;
    subjectName: string;
    chapterTitle: string;
    includeAddedExplanations: boolean;
    customInstructions: string;
    extractedTopics: string[];
    sourcesDigestText: string;
    sourcesSummary: string[];
    imageSources?: { name: string; imageDataUrl: string }[];
  },
  callbacks: { onDelta: (chunk: string) => void },
  signal?: AbortSignal
): Promise<GenerateNotesResponse> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/job/write-notes-stream', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res, 'Failed to start AI notes writing stream.');
  }
  if (!res.body) {
    throw new Error('Streaming response body unavailable from server.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: GenerateNotesResponse | null = null;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

      let sepIdx = buffer.indexOf('\n\n');
      while (sepIdx >= 0) {
        const frame = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);

        let eventName = 'message';
        const dataLines: string[] = [];
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        const dataStr = dataLines.join('\n');
        if (dataStr) {
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(dataStr) as Record<string, unknown>;
          } catch {
            // ignore non-json comment/keepalive frame
          }
          if (eventName === 'delta' && typeof parsed.text === 'string') {
            callbacks.onDelta(parsed.text);
          } else if (eventName === 'done') {
            finalResult = parsed as unknown as GenerateNotesResponse;
          } else if (eventName === 'error') {
            throw new StudioAiApiError(
              String(parsed.error || 'Notes generation stream failed.'),
              {
                status: Number(parsed.status) || 502,
                code: typeof parsed.code === 'string' ? parsed.code : undefined,
                retryAfterSeconds:
                  typeof parsed.retryAfterSeconds === 'number'
                    ? parsed.retryAfterSeconds
                    : undefined,
              }
            );
          }
        }

        sepIdx = buffer.indexOf('\n\n');
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!finalResult) {
    throw new Error('The AI stream closed before finishing the notes draft. Click Retry to resume.');
  }
  return finalResult;
}

export async function exportNotePdfBlob(payload: {
  title: string;
  subjectName?: string;
  chapterTitle?: string;
  templateId: StudioTemplateId;
  design: StudioDesignConfig;
  content: string;
}): Promise<Blob> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/export/pdf', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'PDF export failed.');
  }
  return res.blob();
}

export interface AssistantApiRequest {
  provider: 'auto' | 'gemini' | 'openai';
  taskMode?: 'standard' | 'lite';
  geminiModel: string;
  geminiLiteModel?: string;
  openaiModel: string;
  paidCallConsentGranted: boolean;
  userDailyLimit: number;
  mode: string;
  groundingMode: 'auto' | 'source_only';
  language?: string;
  prompt: string;
  questionText?: string;
  studentAnswer?: string;
  subjectSummary?: string;
  chapterSummary?: string;
  sources: {
    kind: string;
    id: string;
    label: string;
    text: string;
    imageDataUrl?: string;
    mimeType?: string;
  }[];
  history: {
    role: 'user' | 'assistant';
    content: string;
  }[];
}

export interface AssistantApiResponse {
  content: string;
  grounding: 'source_based' | 'mixed' | 'general';
  sourcesUsed: {
    kind: 'subject' | 'chapter' | 'note' | 'resource' | 'file';
    id: string;
    label: string;
  }[];
  structured: Record<string, unknown> | null;
  providerUsed: 'gemini' | 'openai';
  modelUsed: string;
  serverRequestsToday: number;
  serverDailyLimit: number;
}

export async function askAssistantWithAi(
  req: AssistantApiRequest,
  signal?: AbortSignal
): Promise<AssistantApiResponse> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/assistant', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'AI Assistant request failed.');
  }
  return (await res.json()) as AssistantApiResponse;
}

export async function askAssistantStreamWithAi(
  req: AssistantApiRequest,
  callbacks: { onDelta: (chunk: string) => void },
  signal?: AbortSignal
): Promise<AssistantApiResponse> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/assistant-stream', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify(req),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res, 'Failed to start AI Assistant stream.');
  }
  if (!res.body) {
    throw new Error('Streaming response body unavailable from server.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: AssistantApiResponse | null = null;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

      let sepIdx = buffer.indexOf('\n\n');
      while (sepIdx >= 0) {
        const frame = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);

        let eventName = 'message';
        const dataLines: string[] = [];
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        const dataStr = dataLines.join('\n');
        if (dataStr) {
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(dataStr) as Record<string, unknown>;
          } catch {
            // ignore keepalive/malformed partial frame
          }
          if (eventName === 'delta' && typeof parsed.text === 'string') {
            callbacks.onDelta(parsed.text);
          } else if (eventName === 'done') {
            finalResult = parsed as unknown as AssistantApiResponse;
          } else if (eventName === 'error') {
            throw new StudioAiApiError(
              String(parsed.error || 'AI Assistant stream failed.'),
              {
                status: Number(parsed.status) || 502,
                code: typeof parsed.code === 'string' ? parsed.code : undefined,
                retryAfterSeconds:
                  typeof parsed.retryAfterSeconds === 'number'
                    ? parsed.retryAfterSeconds
                    : undefined,
              }
            );
          }
        }

        sepIdx = buffer.indexOf('\n\n');
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!finalResult) {
    throw new Error('Response ended before finishing. Click Retry to regenerate.');
  }
  return finalResult;
}


