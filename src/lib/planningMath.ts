import type { Chapter, Workspace } from '../types/kmax';
import type {
  PersistedFocusTimer,
  ScheduleEventKind,
  ScheduleEventRecord,
  StudyTaskRecord,
  WeekdayKey,
} from '../types/planning';

const JS_DAY_TO_WEEKDAY: WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const dt = parseDateKey(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateKey(dt);
}

export function getWeekdayKey(dateKey: string): WeekdayKey {
  const dt = parseDateKey(dateKey);
  return JS_DAY_TO_WEEKDAY[dt.getDay()] ?? 'mon';
}

export function getWeekDateKeys(anchorDateKey: string): string[] {
  const dt = parseDateKey(anchorDateKey);
  const jsDay = dt.getDay(); // 0=Sun..6=Sat
  const offsetToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = addDaysToDateKey(anchorDateKey, offsetToMonday);
  return Array.from({ length: 7 }, (_, i) => addDaysToDateKey(monday, i));
}

export function getMonthGridDateKeys(anchorDateKey: string): {
  monthLabel: string;
  monthIndex: number;
  year: number;
  days: string[];
} {
  const anchor = parseDateKey(anchorDateKey);
  const year = anchor.getFullYear();
  const monthIndex = anchor.getMonth();
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const firstWeekday = firstOfMonth.getDay(); // 0=Sun..6=Sat
  const leading = firstWeekday === 0 ? 6 : firstWeekday - 1;
  const startKey = addDaysToDateKey(getLocalDateKey(firstOfMonth), -leading);
  const days = Array.from({ length: 42 }, (_, i) => addDaysToDateKey(startKey, i));
  const monthLabel = firstOfMonth.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
  return { monthLabel, monthIndex, year, days };
}

export function formatShortDate(dateKey: string): string {
  if (!dateKey) return '';
  const dt = parseDateKey(dateKey);
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatClockSeconds(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

/**
 * Computes active study milliseconds excluding all paused intervals.
 * Paused time NEVER counts toward activeMs.
 */
export function computeTimerElapsedMs(
  timer: PersistedFocusTimer,
  nowMs: number = Date.now()
): {
  activeMs: number;
  pausedMs: number;
  remainingMs: number | null;
  completedPhase: boolean;
} {
  const runningSlice = timer.paused ? 0 : Math.max(0, nowMs - timer.lastResumedAtMs);
  const activeMs = Math.max(0, timer.accumulatedActiveMs + runningSlice);
  const currentPauseSlice =
    timer.paused && timer.pausedAtMs !== null ? Math.max(0, nowMs - timer.pausedAtMs) : 0;
  const pausedMs = Math.max(0, timer.totalPausedMs + currentPauseSlice);

  if (timer.mode === 'pomodoro') {
    const targetMinutes = timer.phase === 'focus' ? timer.focusMinutes : timer.breakMinutes;
    const targetMs = Math.max(1, targetMinutes) * 60 * 1000;
    const remainingMs = Math.max(0, targetMs - activeMs);
    return {
      activeMs,
      pausedMs,
      remainingMs,
      completedPhase: activeMs >= targetMs,
    };
  }

  return {
    activeMs,
    pausedMs,
    remainingMs: null,
    completedPhase: false,
  };
}

export function pauseFocusTimer(
  timer: PersistedFocusTimer,
  nowMs: number = Date.now()
): PersistedFocusTimer {
  if (timer.paused) return timer;
  const slice = Math.max(0, nowMs - timer.lastResumedAtMs);
  return {
    ...timer,
    accumulatedActiveMs: timer.accumulatedActiveMs + slice,
    pausedAtMs: nowMs,
    paused: true,
  };
}

export function resumeFocusTimer(
  timer: PersistedFocusTimer,
  nowMs: number = Date.now()
): PersistedFocusTimer {
  if (!timer.paused) return timer;
  const pausedSlice = timer.pausedAtMs !== null ? Math.max(0, nowMs - timer.pausedAtMs) : 0;
  return {
    ...timer,
    totalPausedMs: timer.totalPausedMs + pausedSlice,
    pausedAtMs: null,
    lastResumedAtMs: nowMs,
    paused: false,
  };
}

/**
 * Unfinished tasks eligible for explicit user review.
 * Pure read-only filter — NEVER mutates, moves, or deletes any task.
 */
export function getUnfinishedTasksForReview(
  tasks: StudyTaskRecord[],
  reviewDateKey: string
): StudyTaskRecord[] {
  return tasks
    .filter((t) => {
      if (t.archived || t.status === 'completed') return false;
      const onOrBeforePlanned = Boolean(t.plannedDate && t.plannedDate <= reviewDateKey);
      const dueBeforeOrOn = Boolean(t.dueDate && t.dueDate <= reviewDateKey);
      return onOrBeforePlanned || dueBeforeOrOn;
    })
    .sort((a, b) => {
      const aDate = a.plannedDate || a.dueDate || '9999-99-99';
      const bDate = b.plannedDate || b.dueDate || '9999-99-99';
      return aDate.localeCompare(bDate) || a.order - b.order;
    });
}

export interface ExpandedCalendarItem {
  key: string;
  date: string;
  source: 'schedule_event' | 'chapter_deadline' | 'task_due' | 'task_planned' | 'workspace_exam';
  kind: ScheduleEventKind | 'task_planned';
  title: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  recurring: boolean;
  status: string;
  subjectId: string;
  chapterId: string;
  taskId: string;
  eventId?: string;
  syllabusScope?: string;
  notes?: string;
  scoreObtained?: number | null;
  scoreMax?: number | null;
}

export function expandCalendarItemsForRange(params: {
  events: ScheduleEventRecord[];
  chapters: Chapter[];
  tasks: StudyTaskRecord[];
  workspace: Workspace | null;
  startDateKey: string;
  endDateKey: string;
}): ExpandedCalendarItem[] {
  const { events, chapters, tasks, workspace, startDateKey, endDateKey } = params;
  const out: ExpandedCalendarItem[] = [];

  // Enumerate all date keys in [startDateKey, endDateKey] safely (max 90 days guard)
  const dateKeys: string[] = [];
  let cursor = startDateKey;
  for (let i = 0; i < 90 && cursor <= endDateKey; i += 1) {
    dateKeys.push(cursor);
    cursor = addDaysToDateKey(cursor, 1);
  }

  for (const ev of events) {
    if (ev.archived) continue;
    if (ev.recurring && ev.weekdays.length > 0) {
      const weekdaySet = new Set(ev.weekdays);
      for (const dKey of dateKeys) {
        if (ev.date && dKey < ev.date) continue;
        if (ev.repeatUntil && dKey > ev.repeatUntil) continue;
        if (!weekdaySet.has(getWeekdayKey(dKey))) continue;
        out.push({
          key: `ev-${ev.id}-${dKey}`,
          date: dKey,
          source: 'schedule_event',
          kind: ev.kind,
          title: ev.title,
          startTime: ev.startTime,
          endTime: ev.endTime,
          allDay: ev.allDay,
          recurring: true,
          status: ev.status,
          subjectId: ev.subjectId,
          chapterId: ev.chapterId,
          taskId: ev.taskId,
          eventId: ev.id,
          syllabusScope: ev.syllabusScope,
          notes: ev.notes,
          scoreObtained: ev.scoreObtained,
          scoreMax: ev.scoreMax,
        });
      }
    } else if (ev.date && ev.date >= startDateKey && ev.date <= endDateKey) {
      out.push({
        key: `ev-${ev.id}`,
        date: ev.date,
        source: 'schedule_event',
        kind: ev.kind,
        title: ev.title,
        startTime: ev.startTime,
        endTime: ev.endTime,
        allDay: ev.allDay,
        recurring: false,
        status: ev.status,
        subjectId: ev.subjectId,
        chapterId: ev.chapterId,
        taskId: ev.taskId,
        eventId: ev.id,
        syllabusScope: ev.syllabusScope,
        notes: ev.notes,
        scoreObtained: ev.scoreObtained,
        scoreMax: ev.scoreMax,
      });
    }
  }

  // Chapter targetDate deadlines
  for (const ch of chapters) {
    if (ch.archived || !ch.targetDate) continue;
    if (ch.targetDate >= startDateKey && ch.targetDate <= endDateKey) {
      out.push({
        key: `ch-deadline-${ch.id}`,
        date: ch.targetDate,
        source: 'chapter_deadline',
        kind: 'deadline',
        title: `${ch.number ? `${ch.number}. ` : ''}${ch.title}`,
        startTime: '',
        endTime: '',
        allDay: true,
        recurring: false,
        status: ch.status === 'Completed' ? 'completed' : 'scheduled',
        subjectId: ch.subjectId,
        chapterId: ch.id,
        taskId: '',
        notes: 'Chapter target date',
      });
    }
  }

  // Task due dates & planned dates
  for (const t of tasks) {
    if (t.archived) continue;
    if (t.dueDate && t.dueDate >= startDateKey && t.dueDate <= endDateKey) {
      out.push({
        key: `task-due-${t.id}`,
        date: t.dueDate,
        source: 'task_due',
        kind: t.category === 'test_prep' ? 'test_exam' : 'deadline',
        title: t.title,
        startTime: t.dueTime,
        endTime: '',
        allDay: !t.dueTime,
        recurring: false,
        status: t.status === 'completed' ? 'completed' : 'scheduled',
        subjectId: t.subjectId,
        chapterId: t.chapterId,
        taskId: t.id,
        notes: t.description || `Task due (${t.priority})`,
      });
    }
    if (
      t.plannedDate &&
      t.plannedDate !== t.dueDate &&
      t.plannedDate >= startDateKey &&
      t.plannedDate <= endDateKey
    ) {
      out.push({
        key: `task-plan-${t.id}`,
        date: t.plannedDate,
        source: 'task_planned',
        kind: 'task_planned',
        title: t.title,
        startTime: t.dueTime,
        endTime: '',
        allDay: !t.dueTime,
        recurring: false,
        status: t.status === 'completed' ? 'completed' : 'scheduled',
        subjectId: t.subjectId,
        chapterId: t.chapterId,
        taskId: t.id,
        notes: t.description,
      });
    }
  }

  // Workspace exam date
  if (
    workspace?.examDate &&
    workspace.examDate >= startDateKey &&
    workspace.examDate <= endDateKey
  ) {
    out.push({
      key: `ws-exam-${workspace.id}`,
      date: workspace.examDate,
      source: 'workspace_exam',
      kind: 'test_exam',
      title: workspace.examName || 'Main Exam',
      startTime: '',
      endTime: '',
      allDay: true,
      recurring: false,
      status: 'scheduled',
      subjectId: '',
      chapterId: '',
      taskId: '',
      notes: `${workspace.grade}${workspace.board ? ` · ${workspace.board}` : ''}`,
    });
  }

  return out.sort((a, b) => {
    const dCmp = a.date.localeCompare(b.date);
    if (dCmp !== 0) return dCmp;
    if (a.allDay && !b.allDay) return -1;
    if (!a.allDay && b.allDay) return 1;
    return (a.startTime || '99:99').localeCompare(b.startTime || '99:99') || a.title.localeCompare(b.title);
  });
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  return addDaysToDateKey(dateKey, deltaDays);
}

/**
 * Signed whole-day difference: positive when dateA > dateB.
 */
export function diffDays(dateA: string, dateB: string): number {
  const a = parseDateKey(dateA);
  const b = parseDateKey(dateB);
  const msPerDay = 86_400_000;
  return Math.round((a.getTime() - b.getTime()) / msPerDay);
}

export interface KanbanMovePatch {
  id: string;
  order: number;
  status?: StudyTaskRecord['status'];
  completedAt?: string;
}

/**
 * Computes contiguous order updates (and status/completedAt changes when moving
 * across columns) for Kanban drag-and-drop or "Move to" actions.
 */
export function computeKanbanMovePatches(params: {
  allTasks: StudyTaskRecord[];
  taskId: string;
  targetStatus: StudyTaskRecord['status'];
  targetIndex?: number;
  nowIso?: string;
}): KanbanMovePatch[] {
  const { allTasks, taskId, targetStatus, targetIndex, nowIso = new Date().toISOString() } = params;
  const moving = allTasks.find((t) => t.id === taskId);
  if (!moving) return [];

  const active = allTasks.filter((t) => !t.archived);
  const sortCol = (list: StudyTaskRecord[]) =>
    list.slice().sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

  const sourceCol = moving.status;
  const targetColList = sortCol(
    active.filter((t) => t.status === targetStatus && t.id !== taskId)
  );
  const insertAt =
    targetIndex === undefined
      ? targetColList.length
      : Math.max(0, Math.min(targetColList.length, targetIndex));

  targetColList.splice(insertAt, 0, moving);

  const patches: KanbanMovePatch[] = [];
  targetColList.forEach((item, idx) => {
    const isMoving = item.id === taskId;
    const statusChanged = isMoving && sourceCol !== targetStatus;
    if (item.order !== idx || statusChanged) {
      patches.push({
        id: item.id,
        order: idx,
        ...(statusChanged
          ? {
              status: targetStatus,
              completedAt: targetStatus === 'completed' ? moving.completedAt || nowIso : '',
            }
          : {}),
      });
    }
  });

  if (sourceCol !== targetStatus) {
    const sourceColList = sortCol(
      active.filter((t) => t.status === sourceCol && t.id !== taskId)
    );
    sourceColList.forEach((item, idx) => {
      if (item.order !== idx) {
        patches.push({ id: item.id, order: idx });
      }
    });
  }

  return patches;
}

