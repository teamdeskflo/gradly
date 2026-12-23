import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { Chapter, Subject, Workspace } from '../types/kmax';
import type { ScheduleEventRecord, StudySessionRecord } from '../types/planning';
import type {
  AnalyticsSubjectSnapshot,
  AnalyticsWorkspaceSnapshot,
  CompactChapterSnapshot,
  CompactEventSnapshot,
  CompactSessionSnapshot,
  ProgressInvite,
  ProgressLink,
  ViewerRole,
} from '../types/sharing';
import { db, handleFirestoreError, OperationType } from './firebase';

export const INVITE_TTL_HOURS = 48;
export const UNASSIGNED_SUBJECT_KEY = '__unassigned__';

const PENDING_INVITE_STORAGE_KEY = 'gradly-pending-invite';
const PENDING_ROLE_STORAGE_KEY = 'gradly-pending-role';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function clip(value: string | undefined | null, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function clampNum(value: number | undefined, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

// ---------------------------------------------------------------------------
// Invite code & localStorage persistence across auth flows
// ---------------------------------------------------------------------------

export function normalizeInviteCode(raw: string | undefined | null): string {
  return (raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16);
}

export function generateInviteCode(length = 10): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export function buildInviteUrl(code: string): string {
  const clean = normalizeInviteCode(code);
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/join?code=${encodeURIComponent(clean)}`;
}

export function savePendingInviteCode(code: string): void {
  const clean = normalizeInviteCode(code);
  try {
    if (clean) {
      localStorage.setItem(PENDING_INVITE_STORAGE_KEY, clean);
      localStorage.setItem(PENDING_ROLE_STORAGE_KEY, 'viewer');
    } else {
      localStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function readPendingInviteCode(): string {
  try {
    return normalizeInviteCode(localStorage.getItem(PENDING_INVITE_STORAGE_KEY));
  } catch {
    return '';
  }
}

export function clearPendingInviteCode(): void {
  try {
    localStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function savePendingAuthRole(role: 'student' | 'viewer' | null): void {
  try {
    if (role) {
      localStorage.setItem(PENDING_ROLE_STORAGE_KEY, role);
    } else {
      localStorage.removeItem(PENDING_ROLE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function readPendingAuthRole(): 'student' | 'viewer' | null {
  try {
    const val = localStorage.getItem(PENDING_ROLE_STORAGE_KEY);
    return val === 'viewer' || val === 'student' ? val : null;
  } catch {
    return null;
  }
}

export function extractInviteCodeFromLocation(): string {
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const fromSearch = searchParams.get('invite') || searchParams.get('code');
    if (fromSearch) return normalizeInviteCode(fromSearch);

    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx >= 0) {
      const hashParams = new URLSearchParams(hash.slice(qIdx + 1));
      const fromHash = hashParams.get('code') || hashParams.get('invite');
      if (fromHash) return normalizeInviteCode(fromHash);
    }
  } catch {
    // Ignore malformed URLs
  }
  return '';
}

export function getInviteRemainingText(expiresAt: Timestamp | null | undefined): string {
  if (!expiresAt) return 'Expires soon';
  const diffMs = expiresAt.toMillis() - Date.now();
  if (diffMs <= 0) return 'Expired';
  const hours = Math.floor(diffMs / (60 * 60 * 1000));
  const mins = Math.floor((diffMs % (60 * 60 * 1000)) / (60 * 1000));
  if (hours >= 1) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export function isInviteExpired(invite: Pick<ProgressInvite, 'expiresAt'>): boolean {
  if (!invite.expiresAt) return false;
  return invite.expiresAt.toMillis() <= Date.now();
}

export function makeProgressLinkId(workspaceId: string, viewerUid: string): string {
  return `${safeId(workspaceId)}_${safeId(viewerUid)}`;
}

// ---------------------------------------------------------------------------
// Fast deterministic string hash to skip no-op snapshot writes
// ---------------------------------------------------------------------------

function hashString(str: string): string {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

// ---------------------------------------------------------------------------
// Student: Create & manage invites and viewer links
// ---------------------------------------------------------------------------

export interface CreateProgressInviteInput {
  studentUid: string;
  workspace: Workspace;
  studentDisplayName: string;
  role: ViewerRole;
  allowedSubjectIds: string[];
}

export async function createProgressInvite(
  input: CreateProgressInviteInput
): Promise<ProgressInvite> {
  const cleanRole: ViewerRole = input.role === 'teacher' ? 'teacher' : 'parent';
  const subjectIds =
    cleanRole === 'teacher'
      ? Array.from(new Set(input.allowedSubjectIds.map(safeId).filter(Boolean))).slice(0, 30)
      : [];

  if (cleanRole === 'teacher' && subjectIds.length === 0) {
    throw new Error('Select at least one subject to share with a teacher.');
  }

  const code = generateInviteCode(10);
  const expiresAtDate = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);
  const expiresAt = Timestamp.fromDate(expiresAtDate);
  const path = `progressInvites/${code}`;

  const payload = {
    code,
    studentUid: input.studentUid,
    workspaceId: safeId(input.workspace.id),
    workspaceName: clip(input.workspace.name, 100) || 'Study Workspace',
    studentName: clip(input.studentDisplayName || input.workspace.studentName || 'Student', 100),
    grade: clip(input.workspace.grade, 60),
    role: cleanRole,
    allowedSubjectIds: subjectIds,
    status: 'active' as const,
    usedByUid: '',
    expiresAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'progressInvites', code), payload);
    return {
      ...payload,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeProgressInvite(code: string): Promise<void> {
  const clean = normalizeInviteCode(code);
  const path = `progressInvites/${clean}`;
  try {
    await updateDoc(doc(db, 'progressInvites', clean), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function approveProgressLink(linkId: string): Promise<void> {
  const path = `progressLinks/${linkId}`;
  try {
    await updateDoc(doc(db, 'progressLinks', linkId), {
      status: 'approved',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function declineProgressLink(linkId: string): Promise<void> {
  const path = `progressLinks/${linkId}`;
  try {
    await updateDoc(doc(db, 'progressLinks', linkId), {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeProgressLink(linkId: string): Promise<void> {
  const path = `progressLinks/${linkId}`;
  try {
    await updateDoc(doc(db, 'progressLinks', linkId), {
      status: 'removed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTeacherLinkSubjects(
  linkId: string,
  allowedSubjectIds: string[]
): Promise<void> {
  const cleanIds = Array.from(new Set(allowedSubjectIds.map(safeId).filter(Boolean))).slice(0, 30);
  if (cleanIds.length === 0) {
    throw new Error('Teachers must have access to at least one subject.');
  }
  const path = `progressLinks/${linkId}`;
  try {
    await updateDoc(doc(db, 'progressLinks', linkId), {
      allowedSubjectIds: cleanIds,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Viewer: Redeem single-use invite code (atomic writeBatch)
// ---------------------------------------------------------------------------

export interface RedeemInviteResult {
  ok: boolean;
  linkId?: string;
  studentName?: string;
  workspaceName?: string;
  role?: ViewerRole;
  state?: 'pending' | 'already_pending' | 'already_approved';
  error?: string;
}

export async function redeemProgressInvite(
  rawCode: string,
  viewerUser: User
): Promise<RedeemInviteResult> {
  const code = normalizeInviteCode(rawCode);
  if (code.length < 8) {
    return { ok: false, error: 'Enter a valid invite code (at least 8 characters).' };
  }

  let invite: ProgressInvite | null = null;
  try {
    const snap = await getDoc(doc(db, 'progressInvites', code));
    if (!snap.exists()) {
      return {
        ok: false,
        error: 'Invite code not found or already used. Ask the student for a new code.',
      };
    }
    invite = snap.data() as ProgressInvite;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('permission') || msg.includes('insufficient')) {
      return {
        ok: false,
        error: 'This invite code has already been used or revoked. Ask the student for a fresh invite.',
      };
    }
    return {
      ok: false,
      error: 'Could not verify invite code right now. Please try again.',
    };
  }

  if (invite.studentUid === viewerUser.uid) {
    return {
      ok: false,
      error: 'You cannot join your own student account. Sign in with a separate parent or teacher account.',
    };
  }

  if (invite.status === 'used') {
    return { ok: false, error: 'This single-use invite code has already been used.' };
  }

  if (invite.status === 'revoked') {
    return { ok: false, error: 'This invite code was revoked by the student.' };
  }

  if (isInviteExpired(invite)) {
    return { ok: false, error: 'This invite code has expired (48-hour limit). Ask the student for a new one.' };
  }

  const linkId = makeProgressLinkId(invite.workspaceId, viewerUser.uid);
  const linkRef = doc(db, 'progressLinks', linkId);
  const inviteRef = doc(db, 'progressInvites', code);

  let existingLink: ProgressLink | null = null;
  try {
    const existingSnap = await getDoc(linkRef);
    if (existingSnap.exists()) {
      existingLink = existingSnap.data() as ProgressLink;
    }
  } catch {
    // Doc may not exist or cannot be read — proceed to create
    existingLink = null;
  }

  if (existingLink?.status === 'approved') {
    return {
      ok: true,
      linkId,
      studentName: existingLink.studentName,
      workspaceName: existingLink.workspaceName,
      role: existingLink.role,
      state: 'already_approved',
    };
  }

  if (existingLink?.status === 'pending') {
    return {
      ok: true,
      linkId,
      studentName: existingLink.studentName,
      workspaceName: existingLink.workspaceName,
      role: existingLink.role,
      state: 'already_pending',
    };
  }

  const batch = writeBatch(db);
  batch.update(inviteRef, {
    status: 'used',
    usedByUid: viewerUser.uid,
    updatedAt: serverTimestamp(),
  });

  if (existingLink && (existingLink.status === 'declined' || existingLink.status === 'removed')) {
    batch.update(linkRef, {
      viewerName: clip(viewerUser.displayName || viewerUser.email?.split('@')[0] || 'Viewer', 100),
      viewerEmail: clip(viewerUser.email || '', 254),
      role: invite.role,
      allowedSubjectIds: invite.role === 'teacher' ? invite.allowedSubjectIds.slice(0, 30) : [],
      inviteCode: code,
      status: 'pending',
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(linkRef, {
      id: linkId,
      studentUid: invite.studentUid,
      workspaceId: invite.workspaceId,
      workspaceName: clip(invite.workspaceName, 100),
      studentName: clip(invite.studentName, 100),
      grade: clip(invite.grade, 60),
      viewerUid: viewerUser.uid,
      viewerName: clip(viewerUser.displayName || viewerUser.email?.split('@')[0] || 'Viewer', 100),
      viewerEmail: clip(viewerUser.email || '', 254),
      role: invite.role,
      allowedSubjectIds: invite.role === 'teacher' ? invite.allowedSubjectIds.slice(0, 30) : [],
      inviteCode: code,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      ok: true,
      linkId,
      studentName: invite.studentName,
      workspaceName: invite.workspaceName,
      role: invite.role,
      state: 'pending',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `progressLinks/${linkId}`);
  }
}

// ---------------------------------------------------------------------------
// Student: Compact PII-free analytics snapshot sync
// ---------------------------------------------------------------------------

const lastSyncedWorkspaceHash = new Map<string, string>();
const lastSyncedSubjectHashes = new Map<string, Map<string, string>>();

function toCompactChapter(ch: Chapter): CompactChapterSnapshot {
  const cleanChecklist: Partial<Record<string, boolean>> = {};
  if (ch.checklist) {
    for (const [k, v] of Object.entries(ch.checklist)) {
      if (typeof v === 'boolean') cleanChecklist[k] = v;
    }
  }
  return {
    id: safeId(ch.id),
    subjectId: safeId(ch.subjectId),
    title: clip(ch.title, 160),
    number: clip(ch.number, 24),
    status: ch.status,
    difficulty: ch.difficulty,
    priority: ch.priority,
    estimatedMinutes: clampNum(ch.estimatedMinutes, 0, 10000),
    actualMinutes: clampNum(ch.actualMinutes, 0, 100000),
    targetDate: clip(ch.targetDate, 20),
    confidence: clampNum(ch.confidence, 0, 5),
    importance: clampNum(ch.importance, 1, 5),
    archived: Boolean(ch.archived),
    order: clampNum(ch.order, 0, 10000),
    lastOpenedAt: clip(ch.lastOpenedAt, 40),
    checklist: cleanChecklist as CompactChapterSnapshot['checklist'],
  };
}

function toCompactSession(s: StudySessionRecord): CompactSessionSnapshot {
  return {
    id: safeId(s.id),
    subjectId: safeId(s.subjectId || ''),
    chapterId: safeId(s.chapterId || ''),
    sessionDate: clip(s.sessionDate, 20),
    endedAtIso: clip(s.endedAtIso, 40),
    durationMinutes: clampNum(s.durationMinutes, 0, 1440),
    mode: s.mode,
    archived: Boolean(s.archived),
  };
}

function toCompactEvent(e: ScheduleEventRecord): CompactEventSnapshot {
  return {
    id: safeId(e.id),
    subjectId: safeId(e.subjectId || ''),
    chapterId: safeId(e.chapterId || ''),
    title: clip(e.title, 160),
    kind: e.kind,
    status: e.status,
    date: clip(e.date, 20),
    syllabusScope: clip(e.syllabusScope, 300),
    scoreObtained: e.scoreObtained === null || e.scoreObtained === undefined ? null : clampNum(e.scoreObtained, 0, 10000),
    scoreMax: e.scoreMax === null || e.scoreMax === undefined ? null : clampNum(e.scoreMax, 1, 10000),
    archived: Boolean(e.archived),
  };
}

export async function syncAnalyticsSnapshot(params: {
  ownerUid: string;
  workspace: Workspace;
  subjects: Subject[];
  chapters: Chapter[];
  studySessions: StudySessionRecord[];
  scheduleEvents: ScheduleEventRecord[];
  force?: boolean;
}): Promise<void> {
  const { ownerUid, workspace, subjects, chapters, studySessions, scheduleEvents, force = false } = params;
  const wsId = safeId(workspace.id);
  if (!ownerUid || !wsId) return;

  const wsPayloadData = {
    ownerId: ownerUid,
    workspaceId: wsId,
    name: clip(workspace.name, 100) || 'Study Workspace',
    studentName: clip(workspace.studentName || workspace.name || 'Student', 100),
    grade: clip(workspace.grade, 60),
    academicYear: clip(workspace.academicYear, 40),
    board: clip(workspace.board, 100),
    examName: clip(workspace.examName, 100),
    examDate: clip(workspace.examDate, 20),
  };
  const wsHash = hashString(JSON.stringify(wsPayloadData));

  const validSubjectIds = new Set(subjects.map((s) => safeId(s.id)));
  const subjectDocsToWrite: Array<{ subjectId: string; data: Omit<AnalyticsSubjectSnapshot, 'updatedAt'> }> = [];

  for (const subj of subjects) {
    const sid = safeId(subj.id);
    if (!sid) continue;
    const subChapters = chapters.filter((c) => c.subjectId === subj.id && !c.archived).slice(0, 120).map(toCompactChapter);
    const subSessions = studySessions.filter((s) => s.subjectId === subj.id && !s.archived).slice(0, 250).map(toCompactSession);
    const subEvents = scheduleEvents
      .filter((e) => e.subjectId === subj.id && !e.archived && e.kind === 'test_exam')
      .slice(0, 80)
      .map(toCompactEvent);

    const compactSubject = {
      id: sid,
      name: clip(subj.name, 80),
      shortCode: clip(subj.shortCode, 12),
      color: /^#[0-9a-fA-F]{6}$/.test(subj.color || '') ? subj.color : '#FF6A00',
      order: clampNum(subj.order, 0, 10000),
      enabled: Boolean(subj.enabled),
      archived: Boolean(subj.archived),
      categories: (subj.categories || []).slice(0, 20).map((c) => clip(c, 60)),
      enabledMilestones: (subj.enabledMilestones || []).slice(0, 14),
    };

    const rawForHash = {
      ownerId: ownerUid,
      workspaceId: wsId,
      subjectId: sid,
      isUnassigned: false,
      subject: compactSubject,
      chapters: subChapters,
      studySessions: subSessions,
      scheduleEvents: subEvents,
    };
    const contentHash = hashString(JSON.stringify(rawForHash));
    subjectDocsToWrite.push({
      subjectId: sid,
      data: { ...rawForHash, contentHash },
    });
  }

  // Unassigned sessions & test events (parent-only, never matched by teacher subjectId AllowList)
  const unassignedSessions = studySessions
    .filter((s) => !s.archived && (!s.subjectId || !validSubjectIds.has(safeId(s.subjectId))))
    .slice(0, 200)
    .map(toCompactSession);
  const unassignedEvents = scheduleEvents
    .filter((e) => !e.archived && e.kind === 'test_exam' && (!e.subjectId || !validSubjectIds.has(safeId(e.subjectId))))
    .slice(0, 80)
    .map(toCompactEvent);

  if (unassignedSessions.length > 0 || unassignedEvents.length > 0) {
    const rawUnassigned = {
      ownerId: ownerUid,
      workspaceId: wsId,
      subjectId: UNASSIGNED_SUBJECT_KEY,
      isUnassigned: true,
      subject: null,
      chapters: [],
      studySessions: unassignedSessions,
      scheduleEvents: unassignedEvents,
    };
    subjectDocsToWrite.push({
      subjectId: UNASSIGNED_SUBJECT_KEY,
      data: { ...rawUnassigned, contentHash: hashString(JSON.stringify(rawUnassigned)) },
    });
  }

  let prevSubjectHashes = lastSyncedSubjectHashes.get(wsId);
  if (!prevSubjectHashes) {
    prevSubjectHashes = new Map();
    lastSyncedSubjectHashes.set(wsId, prevSubjectHashes);
  }

  const wsDirty = force || lastSyncedWorkspaceHash.get(wsId) !== wsHash;
  const dirtySubjects = subjectDocsToWrite.filter(
    (item) => force || prevSubjectHashes!.get(item.subjectId) !== item.data.contentHash
  );

  // Clean up stale subject snapshot docs on force sync
  const activeIds = new Set(subjectDocsToWrite.map((d) => d.subjectId));
  let staleIds: string[] = [];
  if (force) {
    try {
      const existingSnap = await getDocs(
        query(collection(db, 'analyticsSnapshots', wsId, 'subjects'), where('ownerId', '==', ownerUid), limit(60))
      );
      staleIds = existingSnap.docs.map((d) => d.id).filter((id) => !activeIds.has(id));
    } catch {
      staleIds = [];
    }
  } else {
    for (const prevId of Array.from(prevSubjectHashes.keys())) {
      if (!activeIds.has(prevId)) staleIds.push(prevId);
    }
  }

  if (!wsDirty && dirtySubjects.length === 0 && staleIds.length === 0) return;

  try {
    const batch = writeBatch(db);
    if (wsDirty) {
      batch.set(doc(db, 'analyticsSnapshots', wsId), {
        ...wsPayloadData,
        contentHash: wsHash,
        updatedAt: serverTimestamp(),
      });
    }
    for (const item of dirtySubjects.slice(0, 40)) {
      batch.set(doc(db, 'analyticsSnapshots', wsId, 'subjects', item.subjectId), {
        ...item.data,
        updatedAt: serverTimestamp(),
      });
    }
    for (const staleId of staleIds.slice(0, 20)) {
      batch.delete(doc(db, 'analyticsSnapshots', wsId, 'subjects', staleId));
    }
    await batch.commit();

    lastSyncedWorkspaceHash.set(wsId, wsHash);
    for (const item of dirtySubjects) {
      prevSubjectHashes.set(item.subjectId, item.data.contentHash);
    }
    for (const staleId of staleIds) {
      prevSubjectHashes.delete(staleId);
    }
  } catch (err) {
    console.warn('Could not sync analytics snapshot:', err);
  }
}

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------

export function subscribeStudentInvites(
  studentUid: string,
  onData: (invites: ProgressInvite[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'progressInvites'),
    where('studentUid', '==', studentUid),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as ProgressInvite)
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('progressInvites listener error:', err);
    }
  );
}

export function subscribeStudentLinks(
  studentUid: string,
  onData: (links: ProgressLink[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'progressLinks'),
    where('studentUid', '==', studentUid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ProgressLink, 'id'>) }))
        .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('progressLinks (student) listener error:', err);
    }
  );
}

export function subscribeViewerLinks(
  viewerUid: string,
  onData: (links: ProgressLink[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'progressLinks'),
    where('viewerUid', '==', viewerUid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ProgressLink, 'id'>) }))
        .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('progressLinks (viewer) listener error:', err);
    }
  );
}

export function subscribeViewerSnapshot(
  link: ProgressLink,
  onData: (payload: {
    workspace: AnalyticsWorkspaceSnapshot | null;
    subjects: AnalyticsSubjectSnapshot[];
    error: string | null;
  }) => void
): Unsubscribe {
  const wsId = safeId(link.workspaceId);
  let latestWorkspace: AnalyticsWorkspaceSnapshot | null = null;
  let latestSubjects: AnalyticsSubjectSnapshot[] = [];
  let latestError: string | null = null;

  const emit = () => {
    onData({ workspace: latestWorkspace, subjects: latestSubjects, error: latestError });
  };

  const wsRef = doc(db, 'analyticsSnapshots', wsId);
  const unsubWs = onSnapshot(
    wsRef,
    (snap) => {
      latestWorkspace = snap.exists() ? (snap.data() as AnalyticsWorkspaceSnapshot) : null;
      latestError = null;
      emit();
    },
    (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      latestError = msg.toLowerCase().includes('permission')
        ? 'You no longer have access to this student’s analytics.'
        : 'Unable to load student analytics right now.';
      emit();
    }
  );

  let subjectsQuery;
  if (link.role === 'teacher') {
    const allowed = Array.from(new Set((link.allowedSubjectIds || []).map(safeId).filter(Boolean))).slice(0, 30);
    if (allowed.length === 0) {
      latestSubjects = [];
      emit();
      return () => unsubWs();
    }
    subjectsQuery = query(
      collection(db, 'analyticsSnapshots', wsId, 'subjects'),
      where('subjectId', 'in', allowed),
      limit(30)
    );
  } else {
    subjectsQuery = query(
      collection(db, 'analyticsSnapshots', wsId, 'subjects'),
      limit(45)
    );
  }

  const unsubSubs = onSnapshot(
    subjectsQuery,
    (snap) => {
      latestSubjects = snap.docs.map((d) => d.data() as AnalyticsSubjectSnapshot);
      latestError = null;
      emit();
    },
    (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      latestError = msg.toLowerCase().includes('permission')
        ? 'You no longer have access to these subjects.'
        : 'Unable to load subject progress right now.';
      emit();
    }
  );

  return () => {
    unsubWs();
    unsubSubs();
  };
}

// ---------------------------------------------------------------------------
// Convert compact snapshots to Analytics view types
// ---------------------------------------------------------------------------

export function mapSnapshotToAnalyticsProps(
  link: ProgressLink,
  wsSnap: AnalyticsWorkspaceSnapshot | null,
  subjectSnaps: AnalyticsSubjectSnapshot[]
): {
  workspace: Workspace;
  subjects: Subject[];
  chapters: Chapter[];
  studySessions: StudySessionRecord[];
  scheduleEvents: ScheduleEventRecord[];
} {
  const workspace: Workspace = {
    id: link.workspaceId,
    ownerId: link.studentUid,
    name: wsSnap?.name || link.workspaceName || 'Student Workspace',
    studentName: wsSnap?.studentName || link.studentName || 'Student',
    academicYear: wsSnap?.academicYear || '',
    grade: wsSnap?.grade || link.grade || '',
    board: wsSnap?.board || '',
    examName: wsSnap?.examName || '',
    examDate: wsSnap?.examDate || '',
    theme: 'light',
    setupCompleted: true,
    archived: false,
  };

  const subjects: Subject[] = [];
  const chapters: Chapter[] = [];
  const studySessions: StudySessionRecord[] = [];
  const scheduleEvents: ScheduleEventRecord[] = [];

  for (const snap of subjectSnaps) {
    if (snap.subject && !snap.isUnassigned) {
      subjects.push({
        id: snap.subject.id,
        ownerId: link.studentUid,
        workspaceId: link.workspaceId,
        name: snap.subject.name,
        shortCode: snap.subject.shortCode,
        color: snap.subject.color,
        categories: snap.subject.categories || [],
        enabledMilestones: snap.subject.enabledMilestones || [],
        order: snap.subject.order ?? 0,
        enabled: snap.subject.enabled !== false,
        archived: Boolean(snap.subject.archived),
      });
    }

    for (const ch of snap.chapters || []) {
      chapters.push({
        id: ch.id,
        ownerId: link.studentUid,
        workspaceId: link.workspaceId,
        subjectId: ch.subjectId,
        number: ch.number,
        title: ch.title,
        difficulty: ch.difficulty,
        priority: ch.priority,
        estimatedMinutes: ch.estimatedMinutes,
        actualMinutes: ch.actualMinutes,
        targetDate: ch.targetDate,
        status: ch.status,
        statusManualOverride: false,
        confidence: ch.confidence,
        importance: ch.importance,
        tags: [],
        checklist: ch.checklist || {},
        softCopyNotes: false,
        hardCopyNotes: false,
        archived: Boolean(ch.archived),
        order: ch.order ?? 0,
        lastOpenedAt: ch.lastOpenedAt,
      });
    }

    for (const s of snap.studySessions || []) {
      studySessions.push({
        id: s.id,
        ownerId: link.studentUid,
        workspaceId: link.workspaceId,
        mode: s.mode,
        presetLabel: '',
        plannedMinutes: 0,
        durationMinutes: s.durationMinutes,
        pausedSeconds: 0,
        startedAtIso: s.endedAtIso || s.sessionDate,
        endedAtIso: s.endedAtIso || s.sessionDate,
        sessionDate: s.sessionDate,
        subjectId: s.subjectId,
        chapterId: s.chapterId,
        taskId: '',
        topicId: '',
        notes: '',
        focusRating: 0,
        archived: Boolean(s.archived),
      });
    }

    for (const e of snap.scheduleEvents || []) {
      scheduleEvents.push({
        id: e.id,
        ownerId: link.studentUid,
        workspaceId: link.workspaceId,
        title: e.title,
        kind: e.kind,
        status: e.status,
        date: e.date,
        startTime: '',
        endTime: '',
        allDay: true,
        recurring: false,
        weekdays: [],
        repeatUntil: '',
        subjectId: e.subjectId,
        chapterId: e.chapterId,
        taskId: '',
        syllabusScope: e.syllabusScope,
        locationOrLink: '',
        scoreObtained: e.scoreObtained,
        scoreMax: e.scoreMax,
        notes: '',
        color: '',
        archived: Boolean(e.archived),
      });
    }
  }

  subjects.sort((a, b) => a.order - b.order);
  return { workspace, subjects, chapters, studySessions, scheduleEvents };
}

export async function deleteInviteHard(code: string): Promise<void> {
  const clean = normalizeInviteCode(code);
  try {
    await deleteDoc(doc(db, 'progressInvites', clean));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `progressInvites/${clean}`);
  }
}
