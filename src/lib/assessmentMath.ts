import type {
  HomeLayoutPrefs,
  HomeModuleId,
  InAppNotification,
  MistakeCategory,
  MistakeRecord,
  QuestionRecord,
  QuizAttemptAnswer,
  TestRecord,
  TestType,
} from '../types/assessment';
import { DEFAULT_HOME_MODULE_ORDER, HOME_MODULES, MISTAKE_CATEGORY_OPTIONS } from '../types/assessment';
import type { Chapter, Subject } from '../types/kmax';
import type { ScheduleEventRecord, StudySessionRecord, StudyTaskRecord } from '../types/planning';
import type { RevisionItemRecord, RevisionLogRecord } from '../types/revision';
import { getLocalDateKey, addDaysToDateKey } from './planningMath';
import { calculateChapterProgress } from './calculations';

// ---------------------------------------------------------------------------
// Safe URL & CSV Helpers
// ---------------------------------------------------------------------------

export function isSafeHttpUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const trimmed = str.replace(/\r?\n/g, ' ');
  // Neutralize CSV formula injection in spreadsheet apps
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsvContent(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ];
  return lines.join('\r\n');
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '-');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName.endsWith('.csv') ? safeName : `${safeName}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------------------
// Home Layout Normalization
// ---------------------------------------------------------------------------

const VALID_MODULE_SET = new Set<string>(DEFAULT_HOME_MODULE_ORDER);

export function normalizeHomeLayout(raw?: { order?: string[]; hidden?: string[] } | null): HomeLayoutPrefs {
  const seen = new Set<HomeModuleId>();
  const order: HomeModuleId[] = [];
  if (raw?.order) {
    for (const id of raw.order) {
      if (VALID_MODULE_SET.has(id) && !seen.has(id as HomeModuleId)) {
        seen.add(id as HomeModuleId);
        order.push(id as HomeModuleId);
      }
    }
  }
  for (const id of DEFAULT_HOME_MODULE_ORDER) {
    if (!seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }
  const hidden: HomeModuleId[] = [];
  const hiddenSeen = new Set<HomeModuleId>();
  if (raw?.hidden) {
    for (const id of raw.hidden) {
      if (VALID_MODULE_SET.has(id) && !hiddenSeen.has(id as HomeModuleId)) {
        hiddenSeen.add(id as HomeModuleId);
        hidden.push(id as HomeModuleId);
      }
    }
  }
  return { order, hidden };
}

export function getHomeModuleMeta(id: HomeModuleId) {
  return HOME_MODULES.find((m) => m.id === id);
}

// ---------------------------------------------------------------------------
// Percentage & Quiz Scoring
// ---------------------------------------------------------------------------

export function computeTestPercentage(
  marksObtained: number | null | undefined,
  maxMarks: number | null | undefined
): number | null {
  if (marksObtained === null || marksObtained === undefined) return null;
  if (!maxMarks || maxMarks <= 0) return null;
  if (!Number.isFinite(marksObtained) || !Number.isFinite(maxMarks)) return null;
  return Math.round(Math.min(100, Math.max(0, (marksObtained / maxMarks) * 100)) * 10) / 10;
}

export function computeGradeFromPct(pct: number | null): string {
  if (pct === null) return '';
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 40) return 'D';
  return 'Needs Work';
}

export function summarizeQuizResults(results: QuizAttemptAnswer[]): {
  totalQuestions: number;
  correctCount: number;
  partialCount: number;
  incorrectCount: number;
  scorePct: number;
} {
  const totalQuestions = results.length;
  let correctCount = 0;
  let partialCount = 0;
  let incorrectCount = 0;
  let earned = 0;
  let max = 0;

  for (const r of results) {
    if (r.result === 'correct') correctCount += 1;
    else if (r.result === 'partial') partialCount += 1;
    else incorrectCount += 1;
    earned += Math.max(0, Number.isFinite(r.marksAwarded) ? r.marksAwarded : 0);
    max += Math.max(0, Number.isFinite(r.maxMarks) ? r.maxMarks : 0);
  }

  const scorePct =
    max > 0
      ? Math.round(Math.min(100, Math.max(0, (earned / max) * 100)))
      : totalQuestions > 0
      ? Math.round(((correctCount + partialCount * 0.5) / totalQuestions) * 100)
      : 0;

  return { totalQuestions, correctCount, partialCount, incorrectCount, scorePct };
}

export function shuffleList<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function getMistakeCategoryLabel(cat: MistakeCategory): string {
  return MISTAKE_CATEGORY_OPTIONS.find((o) => o.value === cat)?.label ?? 'Other';
}

// ---------------------------------------------------------------------------
// Date Range Filtering
// ---------------------------------------------------------------------------

export type AnalyticsDateRange = '7d' | '30d' | '90d' | 'all';

export function getRangeStartDateKey(range: AnalyticsDateRange, todayKey = getLocalDateKey()): string | null {
  if (range === 'all') return null;
  if (range === '7d') return addDaysToDateKey(todayKey, -6);
  if (range === '30d') return addDaysToDateKey(todayKey, -29);
  return addDaysToDateKey(todayKey, -89);
}

export function isDateInRange(dateKey: string | undefined, startKey: string | null): boolean {
  if (!startKey) return true;
  if (!dateKey) return false;
  return dateKey.slice(0, 10) >= startKey;
}

// ---------------------------------------------------------------------------
// Tests & Subject Comparison Aggregations
// ---------------------------------------------------------------------------

export interface TestSummaryStats {
  totalTests: number;
  scoredTests: number;
  averagePct: number | null;
  highestPct: number | null;
  lowestPct: number | null;
  improvementDelta: number | null;
  bySubject: {
    subjectId: string;
    subjectName: string;
    color: string;
    testCount: number;
    avgPct: number | null;
    latestPct: number | null;
  }[];
  trendPoints: {
    id: string;
    name: string;
    date: string;
    pct: number;
    marksLabel: string;
    subjectId: string;
    testType: TestType;
  }[];
  weakTopicCounts: { topic: string; count: number }[];
}

export function computeTestStats(
  tests: TestRecord[],
  subjects: Subject[]
): TestSummaryStats {
  const active = tests.filter((t) => !t.archived);
  const scored = active
    .map((t) => ({
      test: t,
      pct: t.percentage ?? computeTestPercentage(t.marksObtained, t.maxMarks),
    }))
    .filter((entry): entry is { test: TestRecord; pct: number } => entry.pct !== null)
    .sort((a, b) => a.test.date.localeCompare(b.test.date));

  const averagePct =
    scored.length > 0
      ? Math.round((scored.reduce((s, e) => s + e.pct, 0) / scored.length) * 10) / 10
      : null;
  const highestPct = scored.length > 0 ? Math.max(...scored.map((e) => e.pct)) : null;
  const lowestPct = scored.length > 0 ? Math.min(...scored.map((e) => e.pct)) : null;

  let improvementDelta: number | null = null;
  if (scored.length >= 2) {
    improvementDelta =
      Math.round((scored[scored.length - 1].pct - scored[scored.length - 2].pct) * 10) / 10;
  }

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const subjBuckets = new Map<string, { pcts: number[]; count: number; latestPct: number | null; latestDate: string }>();
  for (const t of active) {
    const ids = t.subjectId ? [t.subjectId] : t.subjectIds.length > 0 ? t.subjectIds : [];
    const pct = t.percentage ?? computeTestPercentage(t.marksObtained, t.maxMarks);
    for (const sid of ids) {
      const b = subjBuckets.get(sid) ?? { pcts: [], count: 0, latestPct: null, latestDate: '' };
      b.count += 1;
      if (pct !== null) {
        b.pcts.push(pct);
        if (t.date >= b.latestDate) {
          b.latestDate = t.date;
          b.latestPct = pct;
        }
      }
      subjBuckets.set(sid, b);
    }
  }

  const bySubject = Array.from(subjBuckets.entries())
    .map(([subjectId, b]) => {
      const s = subjectMap.get(subjectId);
      return {
        subjectId,
        subjectName: s?.name ?? 'Unknown Subject',
        color: s?.color ?? '#FF6A00',
        testCount: b.count,
        avgPct:
          b.pcts.length > 0
            ? Math.round((b.pcts.reduce((acc, v) => acc + v, 0) / b.pcts.length) * 10) / 10
            : null,
        latestPct: b.latestPct,
      };
    })
    .sort((a, b) => (b.avgPct ?? -1) - (a.avgPct ?? -1));

  const weakMap = new Map<string, number>();
  for (const t of active) {
    for (const raw of t.weakTopics ?? []) {
      const clean = raw.trim();
      if (!clean) continue;
      weakMap.set(clean, (weakMap.get(clean) ?? 0) + 1);
    }
  }
  const weakTopicCounts = Array.from(weakMap.entries())
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const trendPoints = scored.map(({ test, pct }) => ({
    id: test.id,
    name: test.name,
    date: test.date,
    pct,
    marksLabel:
      test.marksObtained !== null && test.maxMarks > 0
        ? `${test.marksObtained}/${test.maxMarks}`
        : `${pct}%`,
    subjectId: test.subjectId,
    testType: test.testType,
  }));

  return {
    totalTests: active.length,
    scoredTests: scored.length,
    averagePct,
    highestPct,
    lowestPct,
    improvementDelta,
    bySubject,
    trendPoints,
    weakTopicCounts,
  };
}

// ---------------------------------------------------------------------------
// Mistake & Analytics Aggregations
// ---------------------------------------------------------------------------

export function computeMistakeBreakdown(mistakes: MistakeRecord[]) {
  const active = mistakes.filter((m) => !m.archived);
  const byCategory = MISTAKE_CATEGORY_OPTIONS.map((opt) => ({
    category: opt.value,
    label: opt.shortLabel,
    fullLabel: opt.label,
    count: active.filter((m) => m.category === opt.value).length,
    openCount: active.filter((m) => m.category === opt.value && m.status !== 'resolved').length,
  }));

  const chapterCounts = new Map<string, number>();
  for (const m of active) {
    if (m.chapterId) {
      chapterCounts.set(m.chapterId, (chapterCounts.get(m.chapterId) ?? 0) + 1);
    }
  }

  return {
    total: active.length,
    openCount: active.filter((m) => m.status === 'open').length,
    reviewingCount: active.filter((m) => m.status === 'reviewing').length,
    resolvedCount: active.filter((m) => m.status === 'resolved').length,
    byCategory,
    repeatedChapterIds: Array.from(chapterCounts.entries())
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1]),
  };
}

export function computeWeeklyStudyBars(sessions: StudySessionRecord[], todayKey = getLocalDateKey()) {
  const bars: { dateKey: string; label: string; minutes: number }[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dateKey = addDaysToDateKey(todayKey, -offset);
    const dt = new Date(`${dateKey}T12:00:00`);
    const label = dt.toLocaleDateString(undefined, { weekday: 'short' });
    const minutes = sessions
      .filter((s) => !s.archived && s.sessionDate === dateKey)
      .reduce((acc, s) => acc + (s.durationMinutes || 0), 0);
    bars.push({ dateKey, label, minutes });
  }
  return bars;
}

export function computeFullAnalyticsSnapshot(params: {
  subjects: Subject[];
  chapters: Chapter[];
  tasks: StudyTaskRecord[];
  studySessions: StudySessionRecord[];
  revisionItems: RevisionItemRecord[];
  revisionLogs: RevisionLogRecord[];
  mistakes: MistakeRecord[];
  questions: QuestionRecord[];
  tests: TestRecord[];
  dateRange: AnalyticsDateRange;
  subjectId: string;
  testType: 'all' | TestType;
  todayKey?: string;
}) {
  const todayKey = params.todayKey ?? getLocalDateKey();
  const startKey = getRangeStartDateKey(params.dateRange, todayKey);
  const subFilter = params.subjectId && params.subjectId !== 'all' ? params.subjectId : null;

  const chapters = params.chapters.filter(
    (c) => !c.archived && (!subFilter || c.subjectId === subFilter)
  );
  const subjectMap = new Map(params.subjects.map((s) => [s.id, s]));
  const syllabusAvg =
    chapters.length > 0
      ? Math.round(
          chapters.reduce(
            (sum, ch) => sum + calculateChapterProgress(ch, subjectMap.get(ch.subjectId)).percentage,
            0
          ) / chapters.length
        )
      : 0;

  const sessions = params.studySessions.filter(
    (s) =>
      !s.archived &&
      (!subFilter || s.subjectId === subFilter) &&
      isDateInRange(s.sessionDate, startKey)
  );
  const totalStudyMinutes = sessions.reduce((acc, s) => acc + (s.durationMinutes || 0), 0);

  const tasks = params.tasks.filter(
    (t) =>
      !t.archived &&
      (!subFilter || t.subjectId === subFilter) &&
      (!startKey || isDateInRange(t.dueDate || t.plannedDate || todayKey, startKey))
  );
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const overdueTasks = tasks.filter(
    (t) => t.status !== 'completed' && ((t.dueDate && t.dueDate < todayKey) || (!t.dueDate && t.plannedDate && t.plannedDate < todayKey))
  ).length;

  const revisions = params.revisionItems.filter(
    (r) => r.status !== 'archived' && (!subFilter || r.subjectId === subFilter)
  );
  const dueRevisions = revisions.filter((r) => r.status === 'active' && r.dueDate <= todayKey).length;
  const masteredRevisions = revisions.filter((r) => r.status === 'mastered').length;
  const revLogs = params.revisionLogs.filter(
    (l) =>
      (!subFilter || l.subjectId === subFilter) &&
      (!startKey || isDateInRange(l.scheduledForDate || l.nextDueDate, startKey))
  );
  const completedRevisionsCount = revLogs.filter((l) => l.action === 'reviewed').length;

  const mistakes = params.mistakes.filter(
    (m) =>
      !m.archived &&
      (!subFilter || m.subjectId === subFilter) &&
      isDateInRange(m.date, startKey)
  );
  const mistakeStats = computeMistakeBreakdown(mistakes);

  const questions = params.questions.filter(
    (q) => !q.archived && (!subFilter || q.subjectId === subFilter)
  );
  const incorrectQueueCount = questions.filter((q) => q.lastResult === 'incorrect').length;
  const totalQuestionAttempts = questions.reduce((acc, q) => acc + (q.attemptCount || 0), 0);

  const filteredTests = params.tests.filter(
    (t) =>
      !t.archived &&
      (!subFilter || t.subjectId === subFilter || t.subjectIds.includes(subFilter)) &&
      (params.testType === 'all' || t.testType === params.testType) &&
      isDateInRange(t.date, startKey)
  );
  const testStats = computeTestStats(filteredTests, params.subjects);

  return {
    chapters,
    syllabusAvg,
    sessions,
    totalStudyMinutes,
    tasks,
    completedTasks,
    overdueTasks,
    taskCompletionPct: tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0,
    revisions,
    dueRevisions,
    masteredRevisions,
    completedRevisionsCount,
    mistakes,
    mistakeStats,
    questions,
    incorrectQueueCount,
    totalQuestionAttempts,
    filteredTests,
    testStats,
  };
}

// ---------------------------------------------------------------------------
// Live In-App Notifications Derivation (strictly real records, no fake pushes)
// ---------------------------------------------------------------------------

export function deriveInAppNotifications(params: {
  tasks: StudyTaskRecord[];
  revisionItems: RevisionItemRecord[];
  scheduleEvents: ScheduleEventRecord[];
  testRecords: TestRecord[];
  mistakes: MistakeRecord[];
  questions: QuestionRecord[];
  subjects: Subject[];
  todayKey?: string;
}): InAppNotification[] {
  const todayKey = params.todayKey ?? getLocalDateKey();
  const soonCutoff = addDaysToDateKey(todayKey, 7);
  const subjectMap = new Map(params.subjects.map((s) => [s.id, s.name]));
  const items: InAppNotification[] = [];

  for (const tk of params.tasks) {
    if (tk.archived || tk.status === 'completed') continue;
    const due = tk.dueDate || tk.plannedDate;
    if (!due) continue;
    const subj = tk.subjectId ? subjectMap.get(tk.subjectId) : undefined;
    if (due < todayKey) {
      items.push({
        id: `task_overdue:${tk.id}:${due}`,
        kind: 'task_overdue',
        title: `Overdue task: ${tk.title}`,
        subtitle: `${subj ? `${subj} · ` : ''}Due ${due}`,
        severity: 'urgent',
        dateKey: due,
        targetPage: 'tasks',
        targetQuery: { taskId: tk.id, subject: tk.subjectId || undefined },
      });
    } else if (due === todayKey) {
      items.push({
        id: `task_due:${tk.id}:${due}`,
        kind: 'task_due',
        title: `Task due today: ${tk.title}`,
        subtitle: `${subj ? `${subj} · ` : ''}${tk.priority} priority`,
        severity: 'soon',
        dateKey: due,
        targetPage: 'tasks',
        targetQuery: { taskId: tk.id, subject: tk.subjectId || undefined },
      });
    }
  }

  for (const rev of params.revisionItems) {
    if (rev.status !== 'active') continue;
    const subj = rev.subjectId ? subjectMap.get(rev.subjectId) : undefined;
    if (rev.dueDate < todayKey) {
      items.push({
        id: `rev_overdue:${rev.id}:${rev.dueDate}`,
        kind: 'revision_overdue',
        title: `Overdue revision: ${rev.title}`,
        subtitle: `${subj ? `${subj} · ` : ''}Scheduled ${rev.dueDate}`,
        severity: 'urgent',
        dateKey: rev.dueDate,
        targetPage: 'revision',
        targetQuery: { revisionId: rev.id, subject: rev.subjectId || undefined },
      });
    } else if (rev.dueDate === todayKey) {
      items.push({
        id: `rev_due:${rev.id}:${rev.dueDate}`,
        kind: 'revision_due',
        title: `Revision due today: ${rev.title}`,
        subtitle: `${subj ? `${subj} · ` : ''}Confidence ${rev.currentConfidence || 'unrated'}`,
        severity: 'soon',
        dateKey: rev.dueDate,
        targetPage: 'revision',
        targetQuery: { revisionId: rev.id, subject: rev.subjectId || undefined },
      });
    }
  }

  for (const ev of params.scheduleEvents) {
    if (ev.archived || ev.status === 'cancelled' || ev.status === 'completed') continue;
    const subj = ev.subjectId ? subjectMap.get(ev.subjectId) : undefined;
    if (ev.kind === 'test_exam' && ev.date >= todayKey && ev.date <= soonCutoff) {
      items.push({
        id: `test_ev:${ev.id}:${ev.date}`,
        kind: 'test_upcoming',
        title: `Upcoming test: ${ev.title}`,
        subtitle: `${subj ? `${subj} · ` : ''}${ev.date}${ev.startTime ? ` at ${ev.startTime}` : ''}`,
        severity: ev.date === todayKey ? 'urgent' : 'soon',
        dateKey: ev.date,
        targetPage: 'calendar',
        targetQuery: { date: ev.date, eventId: ev.id },
      });
    } else if (ev.date === todayKey && (ev.kind === 'study_block' || ev.kind === 'class_block' || ev.kind === 'revision_block')) {
      items.push({
        id: `session_today:${ev.id}:${ev.date}`,
        kind: 'session_today',
        title: `Today's session: ${ev.title}`,
        subtitle: `${subj ? `${subj} · ` : ''}${ev.startTime ? `${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ''}` : 'All day'}`,
        severity: 'info',
        dateKey: ev.date,
        targetPage: 'calendar',
        targetQuery: { date: ev.date, eventId: ev.id },
      });
    }
  }

  for (const t of params.testRecords) {
    if (t.archived) continue;
    if (t.date >= todayKey && t.date <= soonCutoff && t.marksObtained === null) {
      const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
      items.push({
        id: `test_rec:${t.id}:${t.date}`,
        kind: 'test_upcoming',
        title: `Upcoming exam: ${t.name}`,
        subtitle: `${subj ? `${subj} · ` : ''}${t.date}`,
        severity: t.date === todayKey ? 'urgent' : 'soon',
        dateKey: t.date,
        targetPage: 'tests',
        targetQuery: { testId: t.id },
      });
    }
  }

  for (const m of params.mistakes) {
    if (m.archived || m.status === 'resolved' || !m.reattemptDate) continue;
    if (m.reattemptDate <= todayKey) {
      const subj = m.subjectId ? subjectMap.get(m.subjectId) : undefined;
      items.push({
        id: `mistake_reattempt:${m.id}:${m.reattemptDate}`,
        kind: 'mistake_reattempt',
        title: `Mistake reattempt due: ${m.title}`,
        subtitle: `${subj ? `${subj} · ` : ''}${getMistakeCategoryLabel(m.category)}`,
        severity: m.reattemptDate < todayKey ? 'urgent' : 'soon',
        dateKey: m.reattemptDate,
        targetPage: 'mistakes',
        targetQuery: { mistakeId: m.id },
      });
    }
  }

  for (const q of params.questions) {
    if (q.archived || !q.nextReattemptDate) continue;
    if (q.nextReattemptDate <= todayKey) {
      const subj = q.subjectId ? subjectMap.get(q.subjectId) : undefined;
      items.push({
        id: `q_reattempt:${q.id}:${q.nextReattemptDate}`,
        kind: 'question_reattempt',
        title: `Question reattempt due`,
        subtitle: `${subj ? `${subj} · ` : ''}${q.questionText.slice(0, 72)}`,
        severity: q.nextReattemptDate < todayKey ? 'urgent' : 'info',
        dateKey: q.nextReattemptDate,
        targetPage: 'questions',
        targetQuery: { questionId: q.id },
      });
    }
  }

  const severityRank = { urgent: 0, soon: 1, info: 2 };
  return items
    .sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || a.dateKey.localeCompare(b.dateKey))
    .slice(0, 40);
}
