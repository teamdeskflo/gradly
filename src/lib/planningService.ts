import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { Chapter, ChapterPriority } from '../types/kmax';
import type {
  DailyEnergyMood,
  DailyReviewDecision,
  DailyReviewRecord,
  PersistedFocusTimer,
  ScheduleEventKind,
  ScheduleEventRecord,
  ScheduleEventStatus,
  StudySessionMode,
  StudySessionRecord,
  StudyTaskCategory,
  StudyTaskRecord,
  StudyTaskStatus,
  StudyTaskSubtask,
  WeekdayKey,
} from '../types/planning';
import {
  db,
  extractFirebaseErrorCode,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { logActivity } from './firestoreService';
import { getLocalDateKey } from './planningMath';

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

function clampDecimal(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value * 10) / 10));
}

function clipTags(tags: string[] | undefined, maxCount = 12, maxLen = 32): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = raw.trim().slice(0, maxLen);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
      if (out.length >= maxCount) break;
    }
  }
  return out;
}

function clipSubtasks(subtasks: StudyTaskSubtask[] | undefined): StudyTaskSubtask[] {
  if (!Array.isArray(subtasks)) return [];
  return subtasks
    .map((s) => ({
      id: sanitizeId(s.id) || `st_${Math.random().toString(36).slice(2, 9)}`,
      title: clip(s.title, 140),
      completed: Boolean(s.completed),
    }))
    .filter((s) => s.title.length > 0)
    .slice(0, 20);
}

function isPermissionDeniedError(err: unknown): boolean {
  const code = extractFirebaseErrorCode(err).toLowerCase();
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return code.includes('permission-denied') || msg.includes('permission-denied') || msg.includes('missing or insufficient permissions');
}

// ---------------------------------------------------------------------------
// Active Focus Timer Persistence (survives refresh & browser restart)
// ---------------------------------------------------------------------------

function timerStorageKey(uid: string, workspaceId: string): string {
  return `gradly-active-timer:${uid}:${workspaceId}`;
}

export function savePersistedTimer(timer: PersistedFocusTimer | null, uid: string, workspaceId: string): void {
  if (!uid || !workspaceId) return;
  try {
    const key = timerStorageKey(uid, workspaceId);
    if (!timer) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(timer));
    }
  } catch {
    // ignore storage quota failures
  }
}

export function loadPersistedTimer(uid: string, workspaceId: string): PersistedFocusTimer | null {
  if (!uid || !workspaceId) return null;
  try {
    const raw = localStorage.getItem(timerStorageKey(uid, workspaceId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedFocusTimer>;
    if (!parsed || parsed.uid !== uid || parsed.workspaceId !== workspaceId) return null;
    if (parsed.mode !== 'stopwatch' && parsed.mode !== 'pomodoro') return null;
    return {
      id: parsed.id || `timer_${Date.now()}`,
      uid: parsed.uid,
      workspaceId: parsed.workspaceId,
      mode: parsed.mode,
      presetLabel: parsed.presetLabel || '',
      focusMinutes: Number.isFinite(parsed.focusMinutes) ? Number(parsed.focusMinutes) : 25,
      breakMinutes: Number.isFinite(parsed.breakMinutes) ? Number(parsed.breakMinutes) : 5,
      phase: parsed.phase === 'break' ? 'break' : 'focus',
      pomodoroCycle: Number.isFinite(parsed.pomodoroCycle) ? Number(parsed.pomodoroCycle) : 1,
      subjectId: parsed.subjectId || '',
      chapterId: parsed.chapterId || '',
      taskId: parsed.taskId || '',
      title: parsed.title || 'Focus Session',
      startedAtIso: parsed.startedAtIso || new Date().toISOString(),
      lastResumedAtMs: Number.isFinite(parsed.lastResumedAtMs) ? Number(parsed.lastResumedAtMs) : Date.now(),
      accumulatedActiveMs: Number.isFinite(parsed.accumulatedActiveMs) ? Number(parsed.accumulatedActiveMs) : 0,
      totalPausedMs: Number.isFinite(parsed.totalPausedMs) ? Number(parsed.totalPausedMs) : 0,
      pausedAtMs: parsed.pausedAtMs ?? null,
      paused: Boolean(parsed.paused),
      targetReachedNotified: Boolean(parsed.targetReachedNotified),
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Workspace-Scoped Local Mirror Fallback (used ONLY when Firestore rules for
// Stage 3 collections are not yet published in trygradly console)
// ---------------------------------------------------------------------------

export interface LocalPlanningCache {
  tasks: StudyTaskRecord[];
  dailyReviews: DailyReviewRecord[];
  scheduleEvents: ScheduleEventRecord[];
  studySessions: StudySessionRecord[];
}

function localPlanningKey(uid: string, workspaceId: string): string {
  return `gradly-planning-cache:${uid}:${workspaceId}`;
}

export function loadLocalPlanningCache(uid: string, workspaceId: string): LocalPlanningCache {
  const empty: LocalPlanningCache = {
    tasks: [],
    dailyReviews: [],
    scheduleEvents: [],
    studySessions: [],
  };
  if (!uid || !workspaceId) return empty;
  try {
    const raw = localStorage.getItem(localPlanningKey(uid, workspaceId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<LocalPlanningCache>;
    return {
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      dailyReviews: Array.isArray(parsed.dailyReviews) ? parsed.dailyReviews : [],
      scheduleEvents: Array.isArray(parsed.scheduleEvents) ? parsed.scheduleEvents : [],
      studySessions: Array.isArray(parsed.studySessions) ? parsed.studySessions : [],
    };
  } catch {
    return empty;
  }
}

export function saveLocalPlanningCache(uid: string, workspaceId: string, cache: LocalPlanningCache): void {
  if (!uid || !workspaceId) return;
  try {
    localStorage.setItem(localPlanningKey(uid, workspaceId), JSON.stringify(cache));
  } catch {
    // ignore storage errors
  }
}

// ---------------------------------------------------------------------------
// Tasks CRUD + Bulk Actions + Daily Review
// ---------------------------------------------------------------------------

export interface CreateStudyTaskInput {
  title: string;
  description?: string;
  category?: StudyTaskCategory;
  status?: StudyTaskStatus;
  priority?: ChapterPriority;
  dueDate?: string;
  dueTime?: string;
  plannedDate?: string;
  estimatedMinutes?: number;
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  tags?: string[];
  subtasks?: StudyTaskSubtask[];
  order?: number;
}

export async function createStudyTask(
  uid: string,
  workspaceId: string,
  input: CreateStudyTaskInput,
  options?: { onRulesBlocked?: () => void }
): Promise<{ id: string; record: StudyTaskRecord; persistedLocally: boolean }> {
  const ref = doc(collection(db, 'studyTasks'));
  const nowIso = new Date().toISOString();
  const status: StudyTaskStatus = input.status ?? 'todo';
  const cleanRecord: StudyTaskRecord = {
    id: ref.id,
    ownerId: uid,
    workspaceId,
    title: clip(input.title, 160),
    description: clip(input.description, 2000),
    category: input.category ?? 'study',
    status,
    priority: input.priority ?? 'Normal',
    dueDate: clip(input.dueDate, 20),
    dueTime: clip(input.dueTime, 10),
    plannedDate: clip(input.plannedDate, 20),
    estimatedMinutes: clampNum(input.estimatedMinutes ?? 0, 0, 1440),
    actualMinutes: 0,
    subjectId: sanitizeId(input.subjectId),
    chapterId: sanitizeId(input.chapterId),
    topicId: sanitizeId(input.topicId),
    tags: clipTags(input.tags),
    subtasks: clipSubtasks(input.subtasks),
    completedAt: status === 'completed' ? nowIso : '',
    reviewedAt: '',
    carryOverCount: 0,
    archived: false,
    order: clampNum(input.order ?? 0, 0, 100000),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      title: cleanRecord.title,
      description: cleanRecord.description,
      category: cleanRecord.category,
      status: cleanRecord.status,
      priority: cleanRecord.priority,
      dueDate: cleanRecord.dueDate,
      dueTime: cleanRecord.dueTime,
      plannedDate: cleanRecord.plannedDate,
      estimatedMinutes: cleanRecord.estimatedMinutes,
      actualMinutes: 0,
      subjectId: cleanRecord.subjectId,
      chapterId: cleanRecord.chapterId,
      topicId: cleanRecord.topicId,
      tags: cleanRecord.tags,
      subtasks: cleanRecord.subtasks,
      completedAt: cleanRecord.completedAt,
      reviewedAt: '',
      carryOverCount: 0,
      archived: false,
      order: cleanRecord.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, workspaceId, 'Added task', 'task', cleanRecord.title, ref.id);
    return { id: ref.id, record: cleanRecord, persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        tasks: [cleanRecord, ...cache.tasks],
      });
      return { id: ref.id, record: cleanRecord, persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.CREATE, `studyTasks/${ref.id}`);
  }
}

export async function updateStudyTask(
  uid: string,
  workspaceId: string,
  taskId: string,
  updates: Partial<{
    title: string;
    description: string;
    category: StudyTaskCategory;
    status: StudyTaskStatus;
    priority: ChapterPriority;
    dueDate: string;
    dueTime: string;
    plannedDate: string;
    estimatedMinutes: number;
    actualMinutes: number;
    subjectId: string;
    chapterId: string;
    topicId: string;
    tags: string[];
    subtasks: StudyTaskSubtask[];
    completedAt: string;
    reviewedAt: string;
    carryOverCount: number;
    archived: boolean;
    order: number;
  }>,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const localPatch: Record<string, unknown> = { updatedAt: new Date().toISOString() };

  if (updates.title !== undefined) {
    payload.title = localPatch.title = clip(updates.title, 160);
  }
  if (updates.description !== undefined) {
    payload.description = localPatch.description = clip(updates.description, 2000);
  }
  if (updates.category !== undefined) {
    payload.category = localPatch.category = updates.category;
  }
  if (updates.status !== undefined) {
    payload.status = localPatch.status = updates.status;
    if (updates.completedAt === undefined) {
      const nextComp = updates.status === 'completed' ? new Date().toISOString() : '';
      payload.completedAt = localPatch.completedAt = nextComp;
    }
  }
  if (updates.priority !== undefined) {
    payload.priority = localPatch.priority = updates.priority;
  }
  if (updates.dueDate !== undefined) {
    payload.dueDate = localPatch.dueDate = clip(updates.dueDate, 20);
  }
  if (updates.dueTime !== undefined) {
    payload.dueTime = localPatch.dueTime = clip(updates.dueTime, 10);
  }
  if (updates.plannedDate !== undefined) {
    payload.plannedDate = localPatch.plannedDate = clip(updates.plannedDate, 20);
  }
  if (updates.estimatedMinutes !== undefined) {
    payload.estimatedMinutes = localPatch.estimatedMinutes = clampNum(updates.estimatedMinutes, 0, 1440);
  }
  if (updates.actualMinutes !== undefined) {
    payload.actualMinutes = localPatch.actualMinutes = clampNum(updates.actualMinutes, 0, 100000);
  }
  if (updates.subjectId !== undefined) {
    payload.subjectId = localPatch.subjectId = sanitizeId(updates.subjectId);
  }
  if (updates.chapterId !== undefined) {
    payload.chapterId = localPatch.chapterId = sanitizeId(updates.chapterId);
  }
  if (updates.topicId !== undefined) {
    payload.topicId = localPatch.topicId = sanitizeId(updates.topicId);
  }
  if (updates.tags !== undefined) {
    payload.tags = localPatch.tags = clipTags(updates.tags);
  }
  if (updates.subtasks !== undefined) {
    payload.subtasks = localPatch.subtasks = clipSubtasks(updates.subtasks);
  }
  if (updates.completedAt !== undefined) {
    payload.completedAt = localPatch.completedAt = clip(updates.completedAt, 40);
  }
  if (updates.reviewedAt !== undefined) {
    payload.reviewedAt = localPatch.reviewedAt = clip(updates.reviewedAt, 40);
  }
  if (updates.carryOverCount !== undefined) {
    payload.carryOverCount = localPatch.carryOverCount = clampNum(updates.carryOverCount, 0, 1000);
  }
  if (updates.archived !== undefined) {
    payload.archived = localPatch.archived = updates.archived;
  }
  if (updates.order !== undefined) {
    payload.order = localPatch.order = clampNum(updates.order, 0, 100000);
  }

  try {
    await updateDoc(doc(db, 'studyTasks', taskId), payload);
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        tasks: cache.tasks.map((t) => (t.id === taskId ? ({ ...t, ...localPatch } as StudyTaskRecord) : t)),
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.UPDATE, `studyTasks/${taskId}`);
  }
}

export async function bulkUpdateStudyTasks(
  uid: string,
  workspaceId: string,
  tasks: StudyTaskRecord[],
  updates: Partial<{
    status: StudyTaskStatus;
    category: StudyTaskCategory;
    priority: ChapterPriority;
    plannedDate: string;
    dueDate: string;
    subjectId: string;
    chapterId: string;
    archived: boolean;
  }>,
  actionLabel: string,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  if (tasks.length === 0) return { persistedLocally: false };
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const localPatch: Record<string, unknown> = { updatedAt: nowIso };

  if (updates.status !== undefined) {
    payload.status = localPatch.status = updates.status;
    payload.completedAt = localPatch.completedAt = updates.status === 'completed' ? nowIso : '';
  }
  if (updates.category !== undefined) payload.category = localPatch.category = updates.category;
  if (updates.priority !== undefined) payload.priority = localPatch.priority = updates.priority;
  if (updates.plannedDate !== undefined) {
    payload.plannedDate = localPatch.plannedDate = clip(updates.plannedDate, 20);
  }
  if (updates.dueDate !== undefined) {
    payload.dueDate = localPatch.dueDate = clip(updates.dueDate, 20);
  }
  if (updates.subjectId !== undefined) {
    payload.subjectId = localPatch.subjectId = sanitizeId(updates.subjectId);
  }
  if (updates.chapterId !== undefined) {
    payload.chapterId = localPatch.chapterId = sanitizeId(updates.chapterId);
  }
  if (updates.archived !== undefined) payload.archived = localPatch.archived = updates.archived;

  try {
    for (let i = 0; i < tasks.length; i += 400) {
      const batch = writeBatch(db);
      for (const t of tasks.slice(i, i + 400)) {
        batch.update(doc(db, 'studyTasks', t.id), payload);
      }
      await batch.commit();
    }
    await logActivity(
      uid,
      workspaceId,
      actionLabel,
      'task',
      tasks.length === 1 ? tasks[0].title : `${tasks.length} tasks`
    );
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const targetIds = new Set(tasks.map((t) => t.id));
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        tasks: cache.tasks.map((t) => (targetIds.has(t.id) ? ({ ...t, ...localPatch } as StudyTaskRecord) : t)),
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.UPDATE, 'studyTasks');
  }
}

export async function deleteStudyTask(
  uid: string,
  workspaceId: string,
  task: StudyTaskRecord,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  try {
    await deleteDoc(doc(db, 'studyTasks', task.id));
    await logActivity(uid, workspaceId, 'Deleted task', 'task', task.title, task.id);
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        tasks: cache.tasks.filter((t) => t.id !== task.id),
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.DELETE, `studyTasks/${task.id}`);
  }
}

export async function bulkDeleteStudyTasks(
  uid: string,
  workspaceId: string,
  tasks: StudyTaskRecord[],
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  if (tasks.length === 0) return { persistedLocally: false };
  try {
    for (let i = 0; i < tasks.length; i += 400) {
      const batch = writeBatch(db);
      for (const t of tasks.slice(i, i + 400)) {
        batch.delete(doc(db, 'studyTasks', t.id));
      }
      await batch.commit();
    }
    await logActivity(
      uid,
      workspaceId,
      `Deleted ${tasks.length} task${tasks.length === 1 ? '' : 's'}`,
      'task',
      tasks.length === 1 ? tasks[0].title : `${tasks.length} tasks`
    );
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const ids = new Set(tasks.map((t) => t.id));
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        tasks: cache.tasks.filter((t) => !ids.has(t.id)),
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.DELETE, 'studyTasks');
  }
}

export async function restoreStudyTask(
  uid: string,
  workspaceId: string,
  task: StudyTaskRecord,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  const ref = doc(db, 'studyTasks', task.id);
  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      title: clip(task.title, 160),
      description: clip(task.description, 2000),
      category: task.category,
      status: task.status,
      priority: task.priority,
      dueDate: clip(task.dueDate, 20),
      dueTime: clip(task.dueTime, 10),
      plannedDate: clip(task.plannedDate, 20),
      estimatedMinutes: clampNum(task.estimatedMinutes, 0, 1440),
      actualMinutes: clampNum(task.actualMinutes, 0, 100000),
      subjectId: sanitizeId(task.subjectId),
      chapterId: sanitizeId(task.chapterId),
      topicId: sanitizeId(task.topicId),
      tags: clipTags(task.tags),
      subtasks: clipSubtasks(task.subtasks),
      completedAt: clip(task.completedAt, 40),
      reviewedAt: clip(task.reviewedAt, 40),
      carryOverCount: clampNum(task.carryOverCount, 0, 1000),
      archived: Boolean(task.archived),
      order: clampNum(task.order, 0, 100000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      const exists = cache.tasks.some((t) => t.id === task.id);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        tasks: exists
          ? cache.tasks.map((t) => (t.id === task.id ? task : t))
          : [task, ...cache.tasks],
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.CREATE, `studyTasks/${task.id}`);
  }
}

export async function batchUpdateTaskPositions(
  uid: string,
  workspaceId: string,
  patches: Array<{
    id: string;
    order: number;
    status?: StudyTaskStatus;
    completedAt?: string;
  }>,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  if (patches.length === 0) return { persistedLocally: false };
  const nowIso = new Date().toISOString();
  try {
    for (let i = 0; i < patches.length; i += 400) {
      const batch = writeBatch(db);
      for (const p of patches.slice(i, i + 400)) {
        const payload: Record<string, unknown> = {
          order: clampNum(p.order, 0, 100000),
          updatedAt: serverTimestamp(),
        };
        if (p.status !== undefined) payload.status = p.status;
        if (p.completedAt !== undefined) payload.completedAt = clip(p.completedAt, 40);
        batch.update(doc(db, 'studyTasks', p.id), payload);
      }
      await batch.commit();
    }
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const patchMap = new Map(patches.map((p) => [p.id, p]));
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        tasks: cache.tasks.map((t) => {
          const p = patchMap.get(t.id);
          if (!p) return t;
          return {
            ...t,
            order: clampNum(p.order, 0, 100000),
            ...(p.status !== undefined ? { status: p.status } : {}),
            ...(p.completedAt !== undefined ? { completedAt: p.completedAt } : {}),
            updatedAt: nowIso,
          };
        }),
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.UPDATE, 'studyTasks');
  }
}

// ---------------------------------------------------------------------------
// Daily Planner & Explicit End-of-Day Review
// ---------------------------------------------------------------------------

export async function saveDailyReview(
  uid: string,
  workspaceId: string,
  input: {
    date: string;
    intention: string;
    targetHours: number;
    reflection: string;
    mood: DailyEnergyMood;
    reviewed: boolean;
    completedTaskIds: string[];
    unfinishedTaskIds: string[];
    decisions: DailyReviewDecision[];
  },
  existingCreatedAt?: DailyReviewRecord['createdAt'],
  options?: { onRulesBlocked?: () => void }
): Promise<{ id: string; record: DailyReviewRecord; persistedLocally: boolean }> {
  const id = `${sanitizeId(workspaceId)}_${sanitizeId(input.date)}`;
  const ref = doc(db, 'dailyReviews', id);
  const nowIso = new Date().toISOString();
  const cleanRecord: DailyReviewRecord = {
    id,
    ownerId: uid,
    workspaceId,
    date: clip(input.date, 20),
    intention: clip(input.intention, 300),
    targetHours: clampDecimal(input.targetHours, 0, 24),
    reflection: clip(input.reflection, 3000),
    mood: input.mood,
    reviewed: Boolean(input.reviewed),
    completedTaskIds: input.completedTaskIds.slice(0, 200),
    unfinishedTaskIds: input.unfinishedTaskIds.slice(0, 200),
    decisions: input.decisions.slice(0, 100),
    createdAt: existingCreatedAt || nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(
      ref,
      {
        ownerId: uid,
        workspaceId,
        date: cleanRecord.date,
        intention: cleanRecord.intention,
        targetHours: cleanRecord.targetHours,
        reflection: cleanRecord.reflection,
        mood: cleanRecord.mood,
        reviewed: cleanRecord.reviewed,
        completedTaskIds: cleanRecord.completedTaskIds,
        unfinishedTaskIds: cleanRecord.unfinishedTaskIds,
        decisions: cleanRecord.decisions,
        createdAt: existingCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    if (cleanRecord.reviewed) {
      await logActivity(uid, workspaceId, 'Completed daily review', 'daily_review', cleanRecord.date, id);
    }
    return { id, record: cleanRecord, persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      const others = cache.dailyReviews.filter((r) => r.id !== id);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        dailyReviews: [cleanRecord, ...others],
      });
      return { id, record: cleanRecord, persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.WRITE, `dailyReviews/${id}`);
  }
}

// ---------------------------------------------------------------------------
// Schedule Events / Timetable / Deadlines / Tests & Exams
// ---------------------------------------------------------------------------

export interface CreateScheduleEventInput {
  title: string;
  kind: ScheduleEventKind;
  status?: ScheduleEventStatus;
  date: string;
  startTime?: string;
  endTime?: string;
  allDay?: boolean;
  recurring?: boolean;
  weekdays?: WeekdayKey[];
  repeatUntil?: string;
  subjectId?: string;
  chapterId?: string;
  taskId?: string;
  syllabusScope?: string;
  locationOrLink?: string;
  scoreObtained?: number | null;
  scoreMax?: number | null;
  notes?: string;
  color?: string;
}

export async function createScheduleEvent(
  uid: string,
  workspaceId: string,
  input: CreateScheduleEventInput,
  options?: { onRulesBlocked?: () => void }
): Promise<{ id: string; record: ScheduleEventRecord; persistedLocally: boolean }> {
  const ref = doc(collection(db, 'scheduleEvents'));
  const nowIso = new Date().toISOString();
  const weekdays = Array.isArray(input.weekdays) ? input.weekdays.slice(0, 7) : [];
  const cleanRecord: ScheduleEventRecord = {
    id: ref.id,
    ownerId: uid,
    workspaceId,
    title: clip(input.title, 160),
    kind: input.kind,
    status: input.status ?? 'scheduled',
    date: clip(input.date, 20) || getLocalDateKey(),
    startTime: clip(input.startTime, 10),
    endTime: clip(input.endTime, 10),
    allDay: Boolean(input.allDay),
    recurring: Boolean(input.recurring) && weekdays.length > 0,
    weekdays,
    repeatUntil: clip(input.repeatUntil, 20),
    subjectId: sanitizeId(input.subjectId),
    chapterId: sanitizeId(input.chapterId),
    taskId: sanitizeId(input.taskId),
    syllabusScope: clip(input.syllabusScope, 500),
    locationOrLink: clip(input.locationOrLink, 300),
    scoreObtained: input.scoreObtained !== undefined && input.scoreObtained !== null ? clampDecimal(input.scoreObtained, 0, 10000) : null,
    scoreMax: input.scoreMax !== undefined && input.scoreMax !== null ? clampDecimal(input.scoreMax, 1, 10000) : null,
    notes: clip(input.notes, 2000),
    color: /^#[0-9a-fA-F]{6}$/.test(input.color ?? '') ? input.color! : '',
    archived: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      title: cleanRecord.title,
      kind: cleanRecord.kind,
      status: cleanRecord.status,
      date: cleanRecord.date,
      startTime: cleanRecord.startTime,
      endTime: cleanRecord.endTime,
      allDay: cleanRecord.allDay,
      recurring: cleanRecord.recurring,
      weekdays: cleanRecord.weekdays,
      repeatUntil: cleanRecord.repeatUntil,
      subjectId: cleanRecord.subjectId,
      chapterId: cleanRecord.chapterId,
      taskId: cleanRecord.taskId,
      syllabusScope: cleanRecord.syllabusScope,
      locationOrLink: cleanRecord.locationOrLink,
      scoreObtained: cleanRecord.scoreObtained,
      scoreMax: cleanRecord.scoreMax,
      notes: cleanRecord.notes,
      color: cleanRecord.color,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, workspaceId, `Scheduled ${cleanRecord.kind.replace('_', ' ')}`, 'schedule_event', cleanRecord.title, ref.id);
    return { id: ref.id, record: cleanRecord, persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        scheduleEvents: [cleanRecord, ...cache.scheduleEvents],
      });
      return { id: ref.id, record: cleanRecord, persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.CREATE, `scheduleEvents/${ref.id}`);
  }
}

export async function updateScheduleEvent(
  uid: string,
  workspaceId: string,
  eventId: string,
  updates: Partial<{
    title: string;
    kind: ScheduleEventKind;
    status: ScheduleEventStatus;
    date: string;
    startTime: string;
    endTime: string;
    allDay: boolean;
    recurring: boolean;
    weekdays: WeekdayKey[];
    repeatUntil: string;
    subjectId: string;
    chapterId: string;
    taskId: string;
    syllabusScope: string;
    locationOrLink: string;
    scoreObtained: number | null;
    scoreMax: number | null;
    notes: string;
    color: string;
    archived: boolean;
  }>,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const localPatch: Record<string, unknown> = { updatedAt: new Date().toISOString() };

  if (updates.title !== undefined) payload.title = localPatch.title = clip(updates.title, 160);
  if (updates.kind !== undefined) payload.kind = localPatch.kind = updates.kind;
  if (updates.status !== undefined) payload.status = localPatch.status = updates.status;
  if (updates.date !== undefined) payload.date = localPatch.date = clip(updates.date, 20);
  if (updates.startTime !== undefined) payload.startTime = localPatch.startTime = clip(updates.startTime, 10);
  if (updates.endTime !== undefined) payload.endTime = localPatch.endTime = clip(updates.endTime, 10);
  if (updates.allDay !== undefined) payload.allDay = localPatch.allDay = updates.allDay;
  if (updates.recurring !== undefined) payload.recurring = localPatch.recurring = updates.recurring;
  if (updates.weekdays !== undefined) payload.weekdays = localPatch.weekdays = updates.weekdays.slice(0, 7);
  if (updates.repeatUntil !== undefined) payload.repeatUntil = localPatch.repeatUntil = clip(updates.repeatUntil, 20);
  if (updates.subjectId !== undefined) payload.subjectId = localPatch.subjectId = sanitizeId(updates.subjectId);
  if (updates.chapterId !== undefined) payload.chapterId = localPatch.chapterId = sanitizeId(updates.chapterId);
  if (updates.taskId !== undefined) payload.taskId = localPatch.taskId = sanitizeId(updates.taskId);
  if (updates.syllabusScope !== undefined) payload.syllabusScope = localPatch.syllabusScope = clip(updates.syllabusScope, 500);
  if (updates.locationOrLink !== undefined) payload.locationOrLink = localPatch.locationOrLink = clip(updates.locationOrLink, 300);
  if (updates.scoreObtained !== undefined) {
    const val = updates.scoreObtained === null ? null : clampDecimal(updates.scoreObtained, 0, 10000);
    payload.scoreObtained = localPatch.scoreObtained = val;
  }
  if (updates.scoreMax !== undefined) {
    const val = updates.scoreMax === null ? null : clampDecimal(updates.scoreMax, 1, 10000);
    payload.scoreMax = localPatch.scoreMax = val;
  }
  if (updates.notes !== undefined) payload.notes = localPatch.notes = clip(updates.notes, 2000);
  if (updates.color !== undefined) {
    payload.color = localPatch.color = /^#[0-9a-fA-F]{6}$/.test(updates.color) ? updates.color : '';
  }
  if (updates.archived !== undefined) payload.archived = localPatch.archived = updates.archived;

  try {
    await updateDoc(doc(db, 'scheduleEvents', eventId), payload);
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        scheduleEvents: cache.scheduleEvents.map((ev) =>
          ev.id === eventId ? ({ ...ev, ...localPatch } as ScheduleEventRecord) : ev
        ),
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.UPDATE, `scheduleEvents/${eventId}`);
  }
}

export async function deleteScheduleEvent(
  uid: string,
  workspaceId: string,
  event: ScheduleEventRecord,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  try {
    await deleteDoc(doc(db, 'scheduleEvents', event.id));
    await logActivity(uid, workspaceId, 'Removed schedule item', 'schedule_event', event.title, event.id);
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        scheduleEvents: cache.scheduleEvents.filter((ev) => ev.id !== event.id),
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.DELETE, `scheduleEvents/${event.id}`);
  }
}

// ---------------------------------------------------------------------------
// Study Sessions CRUD & Chapter/Task Minute Linking
// ---------------------------------------------------------------------------

export interface CreateStudySessionInput {
  mode: StudySessionMode;
  presetLabel?: string;
  plannedMinutes?: number;
  durationMinutes: number;
  pausedSeconds?: number;
  startedAtIso?: string;
  endedAtIso?: string;
  sessionDate?: string;
  subjectId?: string;
  chapterId?: string;
  taskId?: string;
  topicId?: string;
  notes?: string;
  focusRating?: number;
}

export async function createStudySession(
  uid: string,
  workspaceId: string,
  input: CreateStudySessionInput,
  linkedChapter?: Chapter | null,
  linkedTask?: StudyTaskRecord | null,
  options?: { onRulesBlocked?: () => void }
): Promise<{ id: string; record: StudySessionRecord; persistedLocally: boolean }> {
  const ref = doc(collection(db, 'studySessions'));
  const nowIso = new Date().toISOString();
  const durationMinutes = clampNum(input.durationMinutes, 1, 1440);
  const cleanRecord: StudySessionRecord = {
    id: ref.id,
    ownerId: uid,
    workspaceId,
    mode: input.mode,
    presetLabel: clip(input.presetLabel, 40),
    plannedMinutes: clampNum(input.plannedMinutes ?? 0, 0, 1440),
    durationMinutes,
    pausedSeconds: clampNum(input.pausedSeconds ?? 0, 0, 86400),
    startedAtIso: clip(input.startedAtIso, 40) || nowIso,
    endedAtIso: clip(input.endedAtIso, 40) || nowIso,
    sessionDate: clip(input.sessionDate, 20) || getLocalDateKey(),
    subjectId: sanitizeId(input.subjectId || linkedChapter?.subjectId || linkedTask?.subjectId),
    chapterId: sanitizeId(input.chapterId || linkedChapter?.id || linkedTask?.chapterId),
    taskId: sanitizeId(input.taskId || linkedTask?.id),
    topicId: sanitizeId(input.topicId),
    notes: clip(input.notes, 2000),
    focusRating: clampNum(input.focusRating ?? 0, 0, 5),
    archived: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // Always update linked Chapter & Task minutes (chapters rules are already published)
  if (linkedChapter) {
    const nextActual = clampNum((linkedChapter.actualMinutes ?? 0) + durationMinutes, 0, 100000);
    const nextStatus =
      linkedChapter.status === 'Not started' && !linkedChapter.statusManualOverride
        ? 'In progress'
        : linkedChapter.status;
    await updateDoc(doc(db, 'chapters', linkedChapter.id), {
      actualMinutes: nextActual,
      status: nextStatus,
      lastOpenedAt: nowIso,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  if (linkedTask) {
    const nextTaskActual = clampNum((linkedTask.actualMinutes ?? 0) + durationMinutes, 0, 100000);
    await updateStudyTask(
      uid,
      workspaceId,
      linkedTask.id,
      { actualMinutes: nextTaskActual },
      options
    ).catch(() => {});
  }

  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      mode: cleanRecord.mode,
      presetLabel: cleanRecord.presetLabel,
      plannedMinutes: cleanRecord.plannedMinutes,
      durationMinutes: cleanRecord.durationMinutes,
      pausedSeconds: cleanRecord.pausedSeconds,
      startedAtIso: cleanRecord.startedAtIso,
      endedAtIso: cleanRecord.endedAtIso,
      sessionDate: cleanRecord.sessionDate,
      subjectId: cleanRecord.subjectId,
      chapterId: cleanRecord.chapterId,
      taskId: cleanRecord.taskId,
      topicId: cleanRecord.topicId,
      notes: cleanRecord.notes,
      focusRating: cleanRecord.focusRating,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const label = linkedTask?.title || linkedChapter?.title || 'Study session';
    await logActivity(uid, workspaceId, `Logged ${durationMinutes}m study`, 'study_session', label, ref.id);
    return { id: ref.id, record: cleanRecord, persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        studySessions: [cleanRecord, ...cache.studySessions],
      });
      return { id: ref.id, record: cleanRecord, persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.CREATE, `studySessions/${ref.id}`);
  }
}

export async function updateStudySession(
  uid: string,
  workspaceId: string,
  sessionId: string,
  updates: Partial<{
    notes: string;
    focusRating: number;
    archived: boolean;
  }>,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const localPatch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  if (updates.notes !== undefined) payload.notes = localPatch.notes = clip(updates.notes, 2000);
  if (updates.focusRating !== undefined) {
    payload.focusRating = localPatch.focusRating = clampNum(updates.focusRating, 0, 5);
  }
  if (updates.archived !== undefined) payload.archived = localPatch.archived = updates.archived;

  try {
    await updateDoc(doc(db, 'studySessions', sessionId), payload);
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        studySessions: cache.studySessions.map((s) =>
          s.id === sessionId ? ({ ...s, ...localPatch } as StudySessionRecord) : s
        ),
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.UPDATE, `studySessions/${sessionId}`);
  }
}

export async function deleteStudySession(
  uid: string,
  workspaceId: string,
  session: StudySessionRecord,
  options?: { onRulesBlocked?: () => void }
): Promise<{ persistedLocally: boolean }> {
  try {
    await deleteDoc(doc(db, 'studySessions', session.id));
    await logActivity(uid, workspaceId, 'Deleted study session', 'study_session', `${session.durationMinutes}m`, session.id);
    return { persistedLocally: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      options?.onRulesBlocked?.();
      const cache = loadLocalPlanningCache(uid, workspaceId);
      saveLocalPlanningCache(uid, workspaceId, {
        ...cache,
        studySessions: cache.studySessions.filter((s) => s.id !== session.id),
      });
      return { persistedLocally: true };
    }
    handleFirestoreError(error, OperationType.DELETE, `studySessions/${session.id}`);
  }
}
