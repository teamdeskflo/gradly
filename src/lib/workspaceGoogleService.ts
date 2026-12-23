import { GoogleAuthProvider, linkWithPopup, reauthenticateWithPopup } from 'firebase/auth';
import { auth, extractFirebaseErrorCode, formatAuthError } from './firebase';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/calendar.events.owned',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events.owned';
export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

export interface WorkspaceConnectionSnapshot {
  connected: boolean;
  email: string | null;
  grantedScopes: string[];
  connectedAt: string | null;
  expiresAt: number | null;
  lastError: string | null;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

export interface GoogleCalendarEventSummary {
  id: string;
  summary: string;
  description?: string;
  start: string;
  end: string;
  htmlLink?: string;
  isAllDay: boolean;
}

export interface SheetTabPreview {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetNames: string[];
  selectedSheet: string;
  headers: string[];
  rows: string[][];
}

// Strictly in-memory OAuth token store — never written to localStorage, sessionStorage, or Firestore.
let tokenState: {
  accessToken: string | null;
  email: string | null;
  grantedScopes: string[];
  connectedAt: string | null;
  expiresAt: number | null;
  lastError: string | null;
} = {
  accessToken: null,
  email: null,
  grantedScopes: [],
  connectedAt: null,
  expiresAt: null,
  lastError: null,
};

type Listener = (snapshot: WorkspaceConnectionSnapshot) => void;
const listeners = new Set<Listener>();

function emitSnapshot() {
  const snap = getWorkspaceConnectionSnapshot();
  listeners.forEach((fn) => fn(snap));
}

export function subscribeWorkspaceConnection(listener: Listener): () => void {
  listeners.add(listener);
  listener(getWorkspaceConnectionSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function getWorkspaceConnectionSnapshot(): WorkspaceConnectionSnapshot {
  const expired = tokenState.expiresAt !== null && Date.now() >= tokenState.expiresAt;
  const active = Boolean(tokenState.accessToken) && !expired;
  return {
    connected: active,
    email: active ? tokenState.email : null,
    grantedScopes: active ? [...tokenState.grantedScopes] : [],
    connectedAt: active ? tokenState.connectedAt : null,
    expiresAt: active ? tokenState.expiresAt : null,
    lastError: tokenState.lastError,
  };
}

export function hasWorkspaceScope(scope: string): boolean {
  const snap = getWorkspaceConnectionSnapshot();
  return snap.connected && snap.grantedScopes.includes(scope);
}

export function clearWorkspaceToken(reasonError: string | null = null): void {
  tokenState = {
    accessToken: null,
    email: null,
    grantedScopes: [],
    connectedAt: null,
    expiresAt: null,
    lastError: reasonError,
  };
  emitSnapshot();
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeSheetCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Mitigate spreadsheet formula injection when exporting user-authored text.
  if (raw.length > 0 && ['=', '+', '-', '@', '\t', '\r'].includes(raw[0])) {
    return `'${raw}`;
  }
  return raw;
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (urlMatch) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{20,100}$/.test(trimmed)) return trimmed;
  return null;
}

function getActiveAccessToken(): string {
  if (!tokenState.accessToken || (tokenState.expiresAt !== null && Date.now() >= tokenState.expiresAt)) {
    clearWorkspaceToken('Google Workspace access expired. Please reconnect to continue.');
    throw new Error('Google Workspace session expired. Click "Connect Google Workspace" to reconnect.');
  }
  return tokenState.accessToken;
}

async function fetchTokenInfo(accessToken: string): Promise<{ scopes: string[]; expiresInSec: number | null; email: string | null }> {
  try {
    const res = await fetch(`https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`);
    if (!res.ok) {
      return { scopes: [], expiresInSec: null, email: null };
    }
    const data = (await res.json()) as {
      scope?: string;
      expires_in?: string;
      email?: string;
    };
    const scopes = typeof data.scope === 'string' ? data.scope.split(/\s+/).filter(Boolean) : [];
    const exp = data.expires_in ? Number(data.expires_in) : null;
    return {
      scopes,
      expiresInSec: Number.isFinite(exp) ? exp : null,
      email: typeof data.email === 'string' ? data.email : null,
    };
  } catch {
    return { scopes: [], expiresInSec: null, email: null };
  }
}

/**
 * Connects Google Drive, Calendar, and Sheets via an incremental popup on the existing Firebase Auth instance.
 * Never replaces the signed-in Gradly account UID.
 */
export async function connectGoogleWorkspace(requestedScopes: readonly string[] = WORKSPACE_SCOPES): Promise<WorkspaceConnectionSnapshot> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sign in to Gradly first before connecting Google Workspace.');
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: 'consent select_account',
    include_granted_scopes: 'true',
  });
  for (const scope of requestedScopes) {
    provider.addScope(scope);
  }

  try {
    const hasGoogleLinked = currentUser.providerData.some((p) => p.providerId === 'google.com');
    const result = hasGoogleLinked
      ? await reauthenticateWithPopup(currentUser, provider)
      : await linkWithPopup(currentUser, provider);

    if (result.user.uid !== currentUser.uid) {
      throw new Error('Selected Google account does not match your signed-in Gradly account. Please choose the same Google account.');
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;
    if (!accessToken) {
      throw new Error('Google did not return an access token. Ensure popups are allowed and Drive/Calendar/Sheets scopes are enabled.');
    }

    const info = await fetchTokenInfo(accessToken);
    const grantedScopes = info.scopes.length > 0 ? info.scopes : [];
    const expiresAt = Date.now() + (info.expiresInSec ? Math.max(60, info.expiresInSec - 30) * 1000 : 50 * 60 * 1000);

    tokenState = {
      accessToken,
      email: info.email || result.user.email || currentUser.email || null,
      grantedScopes,
      connectedAt: new Date().toISOString(),
      expiresAt,
      lastError: null,
    };
    emitSnapshot();
    return getWorkspaceConnectionSnapshot();
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    let friendly = formatAuthError(err, 'Could not connect Google Workspace.');
    if (code === 'auth/user-mismatch') {
      friendly = 'Please choose the same Google account you are signed into Gradly with.';
    } else if (code === 'auth/credential-already-in-use') {
      friendly = 'That Google account is already used by another Gradly login. Sign in with that Google account directly or pick a different Google account.';
    } else if (code === 'auth/unauthorized-domain') {
      friendly = 'This domain is not yet authorized in Firebase Authentication for Google Workspace popups.';
    }
    tokenState = {
      ...tokenState,
      lastError: friendly,
    };
    emitSnapshot();
    throw new Error(friendly);
  }
}

async function googleApiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getActiveAccessToken();
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });

  if (res.status === 401) {
    clearWorkspaceToken('Google Workspace authorization expired or was revoked. Please reconnect.');
    throw new Error('Google authorization expired (401). Please click "Connect Google Workspace" again.');
  }

  if (!res.ok) {
    let apiMessage = `Google API request failed (${res.status}).`;
    try {
      const payload = (await res.json()) as { error?: { message?: string; status?: string } };
      if (payload?.error?.message) {
        apiMessage = payload.error.message;
      }
    } catch {
      // Keep default status message
    }
    if (res.status === 403) {
      const hint = apiMessage.toLowerCase().includes('not been used') || apiMessage.toLowerCase().includes('disabled')
        ? `${apiMessage} Enable this API in the Google Cloud project tied to Gradly (trygradly) and retry.`
        : apiMessage.toLowerCase().includes('insufficient')
          ? 'Missing required Google permission scope. Reconnect and approve all requested permissions.'
          : apiMessage;
      tokenState.lastError = hint;
      emitSnapshot();
      throw new Error(hint);
    }
    tokenState.lastError = apiMessage;
    emitSnapshot();
    throw new Error(apiMessage);
  }

  return res;
}

// ---------------------------------------------------------------------------
// Google Drive API v3 (scope: drive.file — Gradly-created/selected files only)
// ---------------------------------------------------------------------------

export async function listGradlyDriveFiles(): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent("trashed = false and mimeType != 'application/vnd.google-apps.folder'");
  const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,size,webViewLink)');
  const res = await googleApiFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=30&orderBy=modifiedTime%20desc&fields=${fields}`
  );
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return Array.isArray(data.files) ? data.files : [];
}

async function getOrCreateGradlyBackupFolder(): Promise<string> {
  const q = encodeURIComponent(
    "name = 'Gradly Backups' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  const res = await googleApiFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1&fields=files(id,name)`);
  const data = (await res.json()) as { files?: { id: string }[] };
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }

  const createRes = await googleApiFetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Gradly Backups',
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadBackupToGoogleDrive(
  fileName: string,
  jsonContent: string
): Promise<DriveFileSummary> {
  const folderId = await getOrCreateGradlyBackupFolder();
  const boundary = `gradly_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const metadata = {
    name: fileName.slice(0, 120),
    mimeType: 'application/json',
    parents: [folderId],
    description: 'Gradly study workspace backup snapshot',
  };

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;

  const res = await googleApiFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink',
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
  return (await res.json()) as DriveFileSummary;
}

export async function deleteGoogleDriveFile(fileId: string): Promise<void> {
  await googleApiFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}

// ---------------------------------------------------------------------------
// Google Calendar API v3 (scope: calendar.events.owned)
// ---------------------------------------------------------------------------

export async function listUpcomingGoogleCalendarEvents(daysAhead = 30): Promise<GoogleCalendarEventSummary[]> {
  const now = new Date();
  const end = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  const url =
    `https://www.googleapis.com/calendar/v3/calendars/primary/events` +
    `?singleEvents=true&orderBy=startTime&maxResults=25` +
    `&timeMin=${encodeURIComponent(now.toISOString())}` +
    `&timeMax=${encodeURIComponent(end.toISOString())}`;

  const res = await googleApiFetch(url);
  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      description?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  };
  return (data.items ?? []).map((item) => {
    const startRaw = item.start?.dateTime || item.start?.date || '';
    const endRaw = item.end?.dateTime || item.end?.date || startRaw;
    return {
      id: item.id,
      summary: item.summary || 'Untitled event',
      description: item.description,
      start: startRaw,
      end: endRaw,
      htmlLink: item.htmlLink,
      isAllDay: Boolean(item.start?.date && !item.start?.dateTime),
    };
  });
}

export async function createGoogleCalendarEvent(input: {
  summary: string;
  description?: string;
  date: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  timeZone?: string;
}): Promise<GoogleCalendarEventSummary> {
  const tz = input.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const hasTimes = Boolean(input.startTime && input.endTime);

  const body: Record<string, unknown> = {
    summary: input.summary.trim().slice(0, 180),
    description: (input.description || 'Added from Gradly').slice(0, 1500),
  };

  if (hasTimes) {
    body.start = { dateTime: `${input.date}T${input.startTime}:00`, timeZone: tz };
    body.end = { dateTime: `${input.date}T${input.endTime}:00`, timeZone: tz };
  } else {
    const nextDay = new Date(`${input.date}T00:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const endDate = nextDay.toISOString().slice(0, 10);
    body.start = { date: input.date };
    body.end = { date: endDate };
  }

  const res = await googleApiFetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const created = (await res.json()) as {
    id: string;
    summary?: string;
    description?: string;
    htmlLink?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
  };
  return {
    id: created.id,
    summary: created.summary || input.summary,
    description: created.description,
    start: created.start?.dateTime || created.start?.date || input.date,
    end: created.end?.dateTime || created.end?.date || input.date,
    htmlLink: created.htmlLink,
    isAllDay: !hasTimes,
  };
}

export async function deleteGoogleCalendarEvent(eventId: string): Promise<void> {
  await googleApiFetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    { method: 'DELETE' }
  );
}

// ---------------------------------------------------------------------------
// Google Sheets API v4 (scope: spreadsheets)
// ---------------------------------------------------------------------------

export async function createGradlySpreadsheet(input: {
  title: string;
  sheetTitle: string;
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
}): Promise<{ spreadsheetId: string; spreadsheetUrl: string; rowsWritten: number }> {
  const safeSheetTitle = input.sheetTitle.replace(/[\\/?*[\]:]/g, '').trim().slice(0, 80) || 'Export';

  const createRes = await googleApiFetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title: input.title.trim().slice(0, 140) || 'Gradly Export' },
      sheets: [{ properties: { title: safeSheetTitle } }],
    }),
  });
  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
  };

  const values = [
    input.headers.map((h) => sanitizeSheetCell(h)),
    ...input.rows.slice(0, 500).map((row) => row.map((cell) => sanitizeSheetCell(cell))),
  ];

  const range = encodeURIComponent(`'${safeSheetTitle}'!A1`);
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/${range}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    rowsWritten: Math.min(input.rows.length, 500),
  };
}

export async function readSpreadsheetPreview(
  urlOrId: string,
  preferredSheet?: string
): Promise<SheetTabPreview> {
  const spreadsheetId = extractSpreadsheetId(urlOrId);
  if (!spreadsheetId) {
    throw new Error('Enter a valid Google Sheets URL or spreadsheet ID.');
  }

  const metaRes = await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,properties.title,spreadsheetUrl,sheets.properties.title`
  );
  const meta = (await metaRes.json()) as {
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const sheetNames = (meta.sheets ?? [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);

  if (sheetNames.length === 0) {
    throw new Error('This spreadsheet has no readable tabs.');
  }

  const selectedSheet = preferredSheet && sheetNames.includes(preferredSheet) ? preferredSheet : sheetNames[0];
  const range = encodeURIComponent(`'${selectedSheet}'!A1:J101`);
  const valRes = await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`
  );
  const valData = (await valRes.json()) as { values?: string[][] };
  const rawValues = Array.isArray(valData.values) ? valData.values : [];
  const headers = rawValues[0] ? rawValues[0].map((v) => String(v ?? '').trim()) : [];
  const rows = rawValues.slice(1, 101).map((r) => r.map((v) => String(v ?? '').trim()));

  return {
    spreadsheetId: meta.spreadsheetId,
    title: meta.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}/edit`,
    sheetNames,
    selectedSheet,
    headers,
    rows,
  };
}
