import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { Chapter } from '../types/kmax';
import {
  DEFAULT_REVISION_INTERVALS,
  type RevisionItemRecord,
  type RevisionItemStatus,
  type RevisionLogAction,
  type RevisionLogRecord,
  type RevisionSettingsRecord,
} from '../types/revision';
import {
  db,
  extractFirebaseErrorCode,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { logActivity } from './firestoreService';
import { getLocalDateKey } from './planningMath';
import { computeNextIntervalSchedule, sanitizeIntervals } from './revisionMath';

function clip(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function sanitizeId(raw: string | undefined): string {
  return (raw ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function isPermissionDeniedError(err: unknown): boolean {
  const code = extractFirebaseErrorCode(err).toLowerCase();
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code.includes('permission-denied') ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

export interface LocalRevisionCache {
  settings: RevisionSettingsRecord | null;
  items: RevisionItemRecord[];
  logs: RevisionLogRecord[];
}

function localRevisionKey(uid: string, workspaceId: string): string {
  return `gradly-revision-cache:${uid}:${workspaceId}`;
}

export function loadLocalRevisionCache(uid: string, workspaceId: string): LocalRevisionCache {
  const empty: LocalRevisionCache = { settings: null, items: [], logs: [] };
  if (!uid || !workspaceId) return empty;
  try {
    const raw = localStorage.getItem(localRevisionKey(uid, workspaceId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<LocalRevisionCache>;
    return {
      settings: parsed.settings ?? null,
      items: Array.isArray(parsed.items) ? parsed.items : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    };
  } catch {
    return empty;
  }
}

export function saveLocalRevisionCache(
  uid: string,
  workspaceId: string,
  cache: LocalRevisionCache
): void {
  if (!uid || !workspaceId) return;
  try {
    localStorage.setItem(localRevisionKey(uid, workspaceId), JSON.stringify(cache));
  } catch {
    // ignore storage errors
  }
}

export function getDefaultRevisionSettings(
  uid: string,
  workspaceId: string
): RevisionSettingsRecord {
  return {
    id: workspaceId,
    ownerId: uid,
    workspaceId,
    defaultIntervals: [...DEFAULT_REVISION_INTERVALS],
    autoAdjustByConfidence: true,
    targetConfidence: 4,
  };
}

export async function saveRevisionSettings(
  uid: string,
  workspaceId: string,
  input: {
    defaultIntervals: number[];
    autoAdjustByConfidence: boolean;
    targetConfidence: number;
  },
  existingCreatedAt?: RevisionSettingsRecord['createdAt'],
  options?: { onRulesBlocked?: () => void }
): Promise<{ record: RevisionSettingsRecord; persistedLocally: boolean }> {
  const ref = doc(db, 'revisionSettings', workspaceId);
  const nowIso = new Date().toISOString();
  const cleanRecord: RevisionSettingsRecord = {
    id: workspaceId,
    ownerId: uid,
    workspaceId,
    defaultIntervals: sanitizeIntervals(input.defaultIntervals),
    autoAdjustByConfidence: Boolean(input.autoAdjustByConfidence),
    targetConfidence: clampNum(input.targetConfidence, 1, 5),
    createdAt: existingCreatedAt || nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(
      ref,
      {
        ownerId: uid,
        workspaceId,
        defaultIntervals: cleanRecord.defaultIntervals,
        autoAdjustByConfidence: cleanRecord.autoAdjustByConfidence,
        targetConfidence: cleanRecord.targetConfidence,
        createdAt: existingCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await logActivity(
      uid,
      workspaceId,
      'Updated spaced-revision intervals',
      'revision_settings',
      cleanRecord.defaultIntervals.join(', ') + 'd',
      workspaceId
    );
    return { record: cleanRecord, persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalRevisionCache(uid, workspaceId);
      saveLocalRevisionCache(uid, workspaceId, {
        ...cache,
        settings: cleanRecord,
      });
      return { record: cleanRecord, persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.WRITE, `revisionSettings/${workspaceId}`);
  }
}

export interface CreateRevisionItemInput {
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  title: string;
  notes?: string;
  intervals?: number[];
  dueDate?: string;
  initialConfidence?: number;
  importance?: number;
}

export async function createRevisionItem(
  uid: string,
  workspaceId: string,
  input: CreateRevisionItemInput,
  settings?: RevisionSettingsRecord | null,
  options?: { onRulesBlocked?: () => void }
): Promise<{
  item: RevisionItemRecord;
  log: RevisionLogRecord;
  persistedLocally: boolean;
}> {
  const itemRef = doc(collection(db, 'revisionItems'));
  const logRef = doc(collection(db, 'revisionLogs'));
  const nowIso = new Date().toISOString();
  const todayKey = getLocalDateKey();
  const intervals = sanitizeIntervals(
    input.intervals && input.intervals.length > 0
      ? input.intervals
      : settings?.defaultIntervals ?? DEFAULT_REVISION_INTERVALS
  );
  const dueDate = clip(input.dueDate, 20) || todayKey;
  const conf = clampNum(input.initialConfidence ?? 0, 0, 5);
  const importance = clampNum(input.importance ?? 3, 1, 5);

  const itemRecord: RevisionItemRecord = {
    id: itemRef.id,
    ownerId: uid,
    workspaceId,
    subjectId: sanitizeId(input.subjectId),
    chapterId: sanitizeId(input.chapterId),
    topicId: sanitizeId(input.topicId),
    title: clip(input.title, 160),
    notes: clip(input.notes, 2000),
    intervals,
    currentStepIndex: 0,
    dueDate,
    lastReviewedAt: '',
    confidenceBefore: conf,
    confidenceAfter: conf,
    currentConfidence: conf,
    importance,
    reviewCount: 0,
    rescheduleCount: 0,
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const logRecord: RevisionLogRecord = {
    id: logRef.id,
    ownerId: uid,
    workspaceId,
    revisionItemId: itemRef.id,
    subjectId: itemRecord.subjectId,
    chapterId: itemRecord.chapterId,
    itemTitle: itemRecord.title,
    action: 'created',
    scheduledForDate: todayKey,
    nextDueDate: dueDate,
    confidenceBefore: conf,
    confidenceAfter: conf,
    intervalDaysUsed: 0,
    reason: 'Added to spaced-revision schedule.',
    createdAt: nowIso,
  };

  try {
    const batch = writeBatch(db);
    batch.set(itemRef, {
      ownerId: uid,
      workspaceId,
      subjectId: itemRecord.subjectId,
      chapterId: itemRecord.chapterId,
      topicId: itemRecord.topicId,
      title: itemRecord.title,
      notes: itemRecord.notes,
      intervals: itemRecord.intervals,
      currentStepIndex: 0,
      dueDate: itemRecord.dueDate,
      lastReviewedAt: '',
      confidenceBefore: itemRecord.confidenceBefore,
      confidenceAfter: itemRecord.confidenceAfter,
      currentConfidence: itemRecord.currentConfidence,
      importance: itemRecord.importance,
      reviewCount: 0,
      rescheduleCount: 0,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(logRef, {
      ownerId: uid,
      workspaceId,
      revisionItemId: itemRef.id,
      subjectId: logRecord.subjectId,
      chapterId: logRecord.chapterId,
      itemTitle: logRecord.itemTitle,
      action: 'created',
      scheduledForDate: logRecord.scheduledForDate,
      nextDueDate: logRecord.nextDueDate,
      confidenceBefore: logRecord.confidenceBefore,
      confidenceAfter: logRecord.confidenceAfter,
      intervalDaysUsed: 0,
      reason: logRecord.reason,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    await logActivity(uid, workspaceId, 'Scheduled spaced revision', 'revision_item', itemRecord.title, itemRef.id);
    return { item: itemRecord, log: logRecord, persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalRevisionCache(uid, workspaceId);
      saveLocalRevisionCache(uid, workspaceId, {
        ...cache,
        items: [itemRecord, ...cache.items],
        logs: [logRecord, ...cache.logs],
      });
      return { item: itemRecord, log: logRecord, persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.CREATE, `revisionItems/${itemRef.id}`);
  }
}

export async function logRevisionReview(
  uid: string,
  workspaceId: string,
  item: RevisionItemRecord,
  input: {
    confidenceBefore: number;
    confidenceAfter: number;
    notes?: string;
    customNextDueDate?: string;
    customStepIndex?: number;
    intervalsOverride?: number[];
    markMastered?: boolean;
  },
  settings?: RevisionSettingsRecord | null,
  linkedChapter?: Chapter | null,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean; nextDueDate: string }> {
  const nowIso = new Date().toISOString();
  const todayKey = getLocalDateKey();
  const before = clampNum(input.confidenceBefore, 1, 5);
  const after = clampNum(input.confidenceAfter, 1, 5);
  const intervals = sanitizeIntervals(input.intervalsOverride ?? item.intervals);
  const autoAdjust = settings?.autoAdjustByConfidence ?? true;

  const computed = computeNextIntervalSchedule({
    intervals,
    currentStepIndex: item.currentStepIndex,
    confidenceBefore: before,
    confidenceAfter: after,
    autoAdjustByConfidence: autoAdjust,
    baseDateKey: todayKey,
  });

  const nextStepIndex =
    input.customStepIndex !== undefined
      ? clampNum(input.customStepIndex, 0, intervals.length - 1)
      : computed.nextStepIndex;
  const nextDueDate = clip(input.customNextDueDate, 20) || computed.nextDueDate;
  const intervalDaysUsed =
    input.customStepIndex !== undefined ? intervals[nextStepIndex] : computed.intervalDays;
  const nextStatus: RevisionItemStatus = input.markMastered ? 'mastered' : 'active';
  const nextNotes = input.notes !== undefined ? clip(input.notes, 2000) : item.notes;
  const reasonText = clip(
    input.notes || computed.adaptationNote,
    600
  );

  // Best-effort sync to linked chapter's confidence (chapters rules already active)
  if (linkedChapter) {
    await updateDoc(doc(db, 'chapters', linkedChapter.id), {
      confidence: after,
      lastOpenedAt: nowIso,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  const logRef = doc(collection(db, 'revisionLogs'));
  const action: RevisionLogAction = input.markMastered ? 'mastered' : 'reviewed';
  const logRecord: RevisionLogRecord = {
    id: logRef.id,
    ownerId: uid,
    workspaceId,
    revisionItemId: item.id,
    subjectId: item.subjectId,
    chapterId: item.chapterId,
    itemTitle: item.title,
    action,
    scheduledForDate: item.dueDate || todayKey,
    nextDueDate,
    confidenceBefore: before,
    confidenceAfter: after,
    intervalDaysUsed,
    reason: reasonText,
    createdAt: nowIso,
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'revisionItems', item.id), {
      intervals,
      currentStepIndex: nextStepIndex,
      dueDate: nextDueDate,
      lastReviewedAt: nowIso,
      confidenceBefore: before,
      confidenceAfter: after,
      currentConfidence: after,
      reviewCount: (item.reviewCount || 0) + 1,
      status: nextStatus,
      notes: nextNotes,
      updatedAt: serverTimestamp(),
    });
    batch.set(logRef, {
      ownerId: uid,
      workspaceId,
      revisionItemId: item.id,
      subjectId: item.subjectId,
      chapterId: item.chapterId,
      itemTitle: item.title,
      action,
      scheduledForDate: logRecord.scheduledForDate,
      nextDueDate: logRecord.nextDueDate,
      confidenceBefore: before,
      confidenceAfter: after,
      intervalDaysUsed,
      reason: reasonText,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    await logActivity(
      uid,
      workspaceId,
      `Revised (${before}/5 -> ${after}/5)`,
      'revision_item',
      item.title,
      item.id
    );
    return { persistedLocally: false, nextDueDate };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalRevisionCache(uid, workspaceId);
      saveLocalRevisionCache(uid, workspaceId, {
        ...cache,
        items: cache.items.map((it) =>
          it.id === item.id
            ? {
                ...it,
                intervals,
                currentStepIndex: nextStepIndex,
                dueDate: nextDueDate,
                lastReviewedAt: nowIso,
                confidenceBefore: before,
                confidenceAfter: after,
                currentConfidence: after,
                reviewCount: (it.reviewCount || 0) + 1,
                status: nextStatus,
                notes: nextNotes,
                updatedAt: nowIso,
              }
            : it
        ),
        logs: [logRecord, ...cache.logs],
      });
      return { persistedLocally: true, nextDueDate };
    }
    handleFirestoreError(error, OperationType.UPDATE, `revisionItems/${item.id}`);
  }
}

export async function rescheduleRevisionItem(
  uid: string,
  workspaceId: string,
  item: RevisionItemRecord,
  newDueDate: string,
  reason = '',
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  const cleanDate = clip(newDueDate, 20) || getLocalDateKey();
  const cleanReason = clip(reason, 600) || `Rescheduled from ${item.dueDate} to ${cleanDate}`;
  const nowIso = new Date().toISOString();
  const logRef = doc(collection(db, 'revisionLogs'));

  const logRecord: RevisionLogRecord = {
    id: logRef.id,
    ownerId: uid,
    workspaceId,
    revisionItemId: item.id,
    subjectId: item.subjectId,
    chapterId: item.chapterId,
    itemTitle: item.title,
    action: 'rescheduled',
    scheduledForDate: item.dueDate,
    nextDueDate: cleanDate,
    confidenceBefore: item.currentConfidence,
    confidenceAfter: item.currentConfidence,
    intervalDaysUsed: 0,
    reason: cleanReason,
    createdAt: nowIso,
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'revisionItems', item.id), {
      dueDate: cleanDate,
      rescheduleCount: (item.rescheduleCount || 0) + 1,
      status: item.status === 'archived' || item.status === 'paused' ? 'active' : item.status,
      updatedAt: serverTimestamp(),
    });
    batch.set(logRef, {
      ownerId: uid,
      workspaceId,
      revisionItemId: item.id,
      subjectId: item.subjectId,
      chapterId: item.chapterId,
      itemTitle: item.title,
      action: 'rescheduled',
      scheduledForDate: item.dueDate,
      nextDueDate: cleanDate,
      confidenceBefore: item.currentConfidence,
      confidenceAfter: item.currentConfidence,
      intervalDaysUsed: 0,
      reason: cleanReason,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    await logActivity(
      uid,
      workspaceId,
      `Rescheduled revision to ${cleanDate}`,
      'revision_item',
      item.title,
      item.id
    );
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalRevisionCache(uid, workspaceId);
      saveLocalRevisionCache(uid, workspaceId, {
        ...cache,
        items: cache.items.map((it) =>
          it.id === item.id
            ? {
                ...it,
                dueDate: cleanDate,
                rescheduleCount: (it.rescheduleCount || 0) + 1,
                status: it.status === 'archived' || it.status === 'paused' ? 'active' : it.status,
                updatedAt: nowIso,
              }
            : it
        ),
        logs: [logRecord, ...cache.logs],
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.UPDATE, `revisionItems/${item.id}`);
  }
}

export async function updateRevisionItem(
  uid: string,
  workspaceId: string,
  item: RevisionItemRecord,
  updates: Partial<{
    title: string;
    notes: string;
    subjectId: string;
    chapterId: string;
    intervals: number[];
    currentStepIndex: number;
    importance: number;
    currentConfidence: number;
    status: RevisionItemStatus;
    dueDate: string;
  }>,
  logReason?: string,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const localPatch: Partial<RevisionItemRecord> = { updatedAt: nowIso };

  if (updates.title !== undefined) payload.title = localPatch.title = clip(updates.title, 160);
  if (updates.notes !== undefined) payload.notes = localPatch.notes = clip(updates.notes, 2000);
  if (updates.subjectId !== undefined) payload.subjectId = localPatch.subjectId = sanitizeId(updates.subjectId);
  if (updates.chapterId !== undefined) payload.chapterId = localPatch.chapterId = sanitizeId(updates.chapterId);
  if (updates.intervals !== undefined) {
    const cleanIntervals = sanitizeIntervals(updates.intervals);
    payload.intervals = localPatch.intervals = cleanIntervals;
    const clampedStep = clampNum(
      updates.currentStepIndex ?? item.currentStepIndex,
      0,
      cleanIntervals.length - 1
    );
    payload.currentStepIndex = localPatch.currentStepIndex = clampedStep;
  } else if (updates.currentStepIndex !== undefined) {
    payload.currentStepIndex = localPatch.currentStepIndex = clampNum(
      updates.currentStepIndex,
      0,
      Math.max(0, item.intervals.length - 1)
    );
  }
  if (updates.importance !== undefined) {
    payload.importance = localPatch.importance = clampNum(updates.importance, 1, 5);
  }
  if (updates.currentConfidence !== undefined) {
    payload.currentConfidence = localPatch.currentConfidence = clampNum(updates.currentConfidence, 0, 5);
  }
  if (updates.status !== undefined) payload.status = localPatch.status = updates.status;
  if (updates.dueDate !== undefined) payload.dueDate = localPatch.dueDate = clip(updates.dueDate, 20);

  let actionToLog: RevisionLogAction | null = null;
  if (updates.intervals !== undefined) actionToLog = 'interval_edited';
  else if (updates.status === 'paused') actionToLog = 'paused';
  else if (updates.status === 'active' && item.status !== 'active') actionToLog = 'resumed';
  else if (updates.status === 'mastered') actionToLog = 'mastered';
  else if (updates.status === 'archived') actionToLog = 'archived';

  const logRef = actionToLog ? doc(collection(db, 'revisionLogs')) : null;
  const logRecord: RevisionLogRecord | null =
    actionToLog && logRef
      ? {
          id: logRef.id,
          ownerId: uid,
          workspaceId,
          revisionItemId: item.id,
          subjectId: localPatch.subjectId ?? item.subjectId,
          chapterId: localPatch.chapterId ?? item.chapterId,
          itemTitle: localPatch.title ?? item.title,
          action: actionToLog,
          scheduledForDate: item.dueDate,
          nextDueDate: localPatch.dueDate ?? item.dueDate,
          confidenceBefore: item.currentConfidence,
          confidenceAfter: localPatch.currentConfidence ?? item.currentConfidence,
          intervalDaysUsed: 0,
          reason:
            clip(logReason, 600) ||
            (actionToLog === 'interval_edited'
              ? `Intervals updated to ${(localPatch.intervals ?? item.intervals).join(', ')}d`
              : `Status changed to ${actionToLog}`),
          createdAt: nowIso,
        }
      : null;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'revisionItems', item.id), payload);
    if (logRef && logRecord) {
      batch.set(logRef, {
        ownerId: uid,
        workspaceId,
        revisionItemId: logRecord.revisionItemId,
        subjectId: logRecord.subjectId,
        chapterId: logRecord.chapterId,
        itemTitle: logRecord.itemTitle,
        action: logRecord.action,
        scheduledForDate: logRecord.scheduledForDate,
        nextDueDate: logRecord.nextDueDate,
        confidenceBefore: logRecord.confidenceBefore,
        confidenceAfter: logRecord.confidenceAfter,
        intervalDaysUsed: 0,
        reason: logRecord.reason,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalRevisionCache(uid, workspaceId);
      saveLocalRevisionCache(uid, workspaceId, {
        ...cache,
        items: cache.items.map((it) =>
          it.id === item.id ? ({ ...it, ...localPatch } as RevisionItemRecord) : it
        ),
        logs: logRecord ? [logRecord, ...cache.logs] : cache.logs,
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.UPDATE, `revisionItems/${item.id}`);
  }
}

export async function deleteRevisionItem(
  uid: string,
  workspaceId: string,
  item: RevisionItemRecord,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  try {
    await deleteDoc(doc(db, 'revisionItems', item.id));
    await logActivity(uid, workspaceId, 'Removed revision item', 'revision_item', item.title, item.id);
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalRevisionCache(uid, workspaceId);
      saveLocalRevisionCache(uid, workspaceId, {
        ...cache,
        items: cache.items.filter((it) => it.id !== item.id),
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.DELETE, `revisionItems/${item.id}`);
  }
}
