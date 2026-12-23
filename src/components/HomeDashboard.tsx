import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  Eye,
  EyeOff,
  HelpCircle,
  LayoutGrid,
  PenTool,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Timer,
} from 'lucide-react';
import {
  type ActivityEvent,
  type Chapter,
  type ResourceRecord,
  type Subject,
  type TimerDefaults,
  type Workspace,
} from '../types/kmax';
import type { StudioNoteRecord } from '../types/notesStudio';
import { getGroundingLabel, type AssistantThreadRecord } from '../types/assistant';
import type {
  ScheduleEventRecord,
  StudySessionRecord,
  StudyTaskRecord,
} from '../types/planning';
import type { RevisionItemRecord } from '../types/revision';
import {
  DEFAULT_HOME_MODULE_ORDER,
  HOME_MODULES,
  type HomeLayoutPrefs,
  type HomeModuleId,
  type MistakeRecord,
  type QuestionRecord,
  type TestRecord,
} from '../types/assessment';
import {
  computeMistakeBreakdown,
  computeTestStats,
  computeWeeklyStudyBars,
  normalizeHomeLayout,
} from '../lib/assessmentMath';
import {
  getRevisionBucket,
  sortRevisionItemsByPriority,
} from '../lib/revisionMath';
import {
  addDaysToDateKey,
  expandCalendarItemsForRange,
  formatShortDate,
  getLocalDateKey,
  getUnfinishedTasksForReview,
} from '../lib/planningMath';
import {
  calculateChapterProgress,
  calculateResourceStats,
  calculateWorkspaceStats,
  formatMinutes,
  getDaysUntilDate,
  getNotesAvailability,
} from '../lib/calculations';
import type { AppPageId, MetricPanelId, RouteQuery } from '../lib/router';
import { GreetingHand } from './GreetingHand';

interface HomeDashboardProps {
  workspace: Workspace;
  userDisplayName?: string;
  subjects: Subject[];
  chapters: Chapter[];
  resources?: ResourceRecord[];
  studioNotes?: StudioNoteRecord[];
  assistantThreads?: AssistantThreadRecord[];
  tasks?: StudyTaskRecord[];
  scheduleEvents?: ScheduleEventRecord[];
  studySessions?: StudySessionRecord[];
  revisionItems?: RevisionItemRecord[];
  questions?: QuestionRecord[];
  mistakes?: MistakeRecord[];
  testRecords?: TestRecord[];
  homeLayout?: HomeLayoutPrefs | null;
  timerDefaults?: TimerDefaults;
  onUpdateHomeLayout?: (layout: HomeLayoutPrefs) => Promise<void>;
  activities: ActivityEvent[];
  onOpenPanel: (panel: MetricPanelId) => void;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onOpenQuickAdd: (tab?: 'chapter' | 'subject' | 'task' | 'question' | 'mistake' | 'test', subjectId?: string) => void;
  onOpenChapter: (chapter: Chapter) => void;
  onStartSession: (chapter: Chapter) => void;
  onToggleTaskComplete?: (task: StudyTaskRecord) => Promise<void>;
  onStartFocusTimer?: (params: {
    mode: 'pomodoro' | 'stopwatch';
    presetLabel: string;
    focusMinutes: number;
    breakMinutes: number;
    subjectId?: string;
    chapterId?: string;
    taskId?: string;
    title?: string;
  }) => void;
}

export function HomeDashboard({
  workspace,
  userDisplayName,
  subjects,
  chapters,
  resources = [],
  studioNotes = [],
  assistantThreads = [],
  tasks = [],
  scheduleEvents = [],
  studySessions = [],
  revisionItems = [],
  questions = [],
  mistakes = [],
  testRecords = [],
  homeLayout,
  timerDefaults = { focusMinutes: 25, breakMinutes: 5, autoStartBreak: true },
  onUpdateHomeLayout,
  activities,
  onOpenPanel,
  onNavigateRoute,
  onOpenQuickAdd,
  onOpenChapter,
  onStartSession,
  onToggleTaskComplete,
  onStartFocusTimer,
}: HomeDashboardProps) {
  const [customizing, setCustomizing] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  const resolvedLayout = useMemo(() => normalizeHomeLayout(homeLayout), [homeLayout]);
  const hiddenSet = useMemo(() => new Set<HomeModuleId>(resolvedLayout.hidden), [resolvedLayout.hidden]);
  const todayKey = getLocalDateKey();
  const stats = useMemo(
    () => calculateWorkspaceStats(subjects, chapters),
    [subjects, chapters]
  );
  const resourceStats = useMemo(
    () => calculateResourceStats(resources),
    [resources]
  );

  const activeSubjects = useMemo(
    () => subjects.filter((s) => s.enabled && !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);

  const recentlyOpened = useMemo(() => {
    return chapters
      .filter(
        (c) =>
          !c.archived &&
          c.lastOpenedAt &&
          subjectMap.get(c.subjectId)?.enabled &&
          !subjectMap.get(c.subjectId)?.archived
      )
      .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))
      .slice(0, 5);
  }, [chapters, subjectMap]);

  const weakOrReview = useMemo(() => {
    return chapters
      .filter((c) => {
        const s = subjectMap.get(c.subjectId);
        if (!s || !s.enabled || s.archived || c.archived) return false;
        return c.status === 'Needs review' || (c.confidence > 0 && c.confidence <= 2);
      })
      .slice(0, 6);
  }, [chapters, subjectMap]);

  const totalReviewQueueCount = useMemo(() => {
    return chapters.filter((c) => {
      const s = subjectMap.get(c.subjectId);
      if (!s || !s.enabled || s.archived || c.archived) return false;
      return c.status === 'Needs review' || (c.confidence > 0 && c.confidence <= 2);
    }).length;
  }, [chapters, subjectMap]);

  const todaysAndOverdueTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (t.archived || t.status === 'completed') return false;
        return (
          t.plannedDate === todayKey ||
          t.dueDate === todayKey ||
          (t.dueDate && t.dueDate < todayKey) ||
          (t.plannedDate && t.plannedDate < todayKey)
        );
      })
      .sort((a, b) => {
        const aD = a.plannedDate || a.dueDate || '9999-99-99';
        const bD = b.plannedDate || b.dueDate || '9999-99-99';
        return aD.localeCompare(bD) || a.order - b.order;
      });
  }, [tasks, todayKey]);

  const unfinishedReviewCount = useMemo(
    () => getUnfinishedTasksForReview(tasks, todayKey).length,
    [tasks, todayKey]
  );

  const upcomingScheduleItems = useMemo(() => {
    const endKey = addDaysToDateKey(todayKey, 14);
    return expandCalendarItemsForRange({
      events: scheduleEvents,
      chapters,
      tasks,
      workspace,
      startDateKey: todayKey,
      endDateKey: endKey,
    })
      .filter((item) => item.status !== 'completed')
      .slice(0, 6);
  }, [scheduleEvents, chapters, tasks, workspace, todayKey]);

  const sessionSummary = useMemo(() => {
    const weekStart = addDaysToDateKey(todayKey, -6);
    let todayMins = 0;
    let weekMins = 0;
    let count = 0;
    for (const s of studySessions) {
      if (s.archived) continue;
      count += 1;
      if (s.sessionDate === todayKey) todayMins += s.durationMinutes;
      if (s.sessionDate >= weekStart && s.sessionDate <= todayKey) weekMins += s.durationMinutes;
    }
    return { todayMins, weekMins, count };
  }, [studySessions, todayKey]);

  const dueRevisionQueue = useMemo(() => {
    const active = revisionItems.filter((item) => {
      const b = getRevisionBucket(item, todayKey);
      return b === 'overdue' || b === 'due_today';
    });
    return sortRevisionItemsByPriority(active, {
      todayKey,
      chapterMap,
      examDate: workspace.examDate,
    });
  }, [revisionItems, todayKey, chapterMap, workspace.examDate]);

  const overdueRevisionCount = useMemo(
    () => dueRevisionQueue.filter((r) => r.priority.overdueDays > 0).length,
    [dueRevisionQueue]
  );

  const taskStatusCounts = useMemo(() => {
    const open = tasks.filter((t) => !t.archived);
    return {
      todo: open.filter((t) => t.status === 'todo').length,
      inProgress: open.filter((t) => t.status === 'in_progress').length,
      done: open.filter((t) => t.status === 'completed').length,
    };
  }, [tasks]);

  const activeQuestions = useMemo(() => questions.filter((q) => !q.archived), [questions]);
  const incorrectQuestions = useMemo(
    () => activeQuestions.filter((q) => q.lastResult === 'incorrect'),
    [activeQuestions]
  );
  const reattemptQuestionsDue = useMemo(
    () => activeQuestions.filter((q) => q.nextReattemptDate && q.nextReattemptDate <= todayKey),
    [activeQuestions, todayKey]
  );
  const activeMistakes = useMemo(() => mistakes.filter((m) => !m.archived && m.status !== 'resolved'), [mistakes]);
  const mistakeBreakdown = useMemo(() => computeMistakeBreakdown(mistakes), [mistakes]);
  const testStats = useMemo(() => computeTestStats(testRecords, subjects), [testRecords, subjects]);
  const upcomingTests = useMemo(
    () => testRecords.filter((t) => !t.archived && t.date >= todayKey && t.marksObtained === null).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4),
    [testRecords, todayKey]
  );
  const recentGradedTests = useMemo(
    () => testRecords.filter((t) => !t.archived && t.marksObtained !== null && t.percentage !== null).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4),
    [testRecords]
  );
  const weeklyBars = useMemo(() => computeWeeklyStudyBars(studySessions, todayKey), [studySessions, todayKey]);
  const weeklyMaxMins = useMemo(() => Math.max(30, ...weeklyBars.map((b) => b.minutes)), [weeklyBars]);

  const moduleMetaMap = useMemo(() => new Map(HOME_MODULES.map((m) => [m.id, m])), []);

  const persistLayout = async (next: HomeLayoutPrefs) => {
    if (!onUpdateHomeLayout) return;
    setSavingLayout(true);
    try {
      await onUpdateHomeLayout(next);
    } finally {
      setSavingLayout(false);
    }
  };

  const moveModule = (id: HomeModuleId, dir: -1 | 1) => {
    const idx = resolvedLayout.order.indexOf(id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= resolvedLayout.order.length) return;
    const order = [...resolvedLayout.order];
    [order[idx], order[target]] = [order[target], order[idx]];
    void persistLayout({ order, hidden: resolvedLayout.hidden });
  };

  const toggleModuleHidden = (id: HomeModuleId) => {
    const hidden = hiddenSet.has(id)
      ? resolvedLayout.hidden.filter((h) => h !== id)
      : [...resolvedLayout.hidden, id];
    void persistLayout({ order: resolvedLayout.order, hidden });
  };

  const resetLayout = () => {
    void persistLayout({ order: [...DEFAULT_HOME_MODULE_ORDER], hidden: [] });
  };

  const daysUntilExam = getDaysUntilDate(workspace.examDate);
  const fullGreetingName = (workspace.studentName || userDisplayName || '').trim();
  const firstName = fullGreetingName ? fullGreetingName.split(/\s+/)[0] : '';

  // Header row
  const renderHeader = (
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6] inline-flex flex-wrap items-center gap-2">
            <span>{firstName ? `Hello! ${firstName}` : 'Hello!'}</span>
            <GreetingHand />
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1">
            <button
              type="button"
              onClick={() => onNavigateRoute('settings')}
              className="hover:text-[#FF6A00] hover:underline transition-colors"
            >
              {workspace.grade}
              {workspace.board ? ` · ${workspace.board}` : ''}
              {workspace.academicYear ? ` · ${workspace.academicYear}` : ''}
            </button>
            {daysUntilExam !== null && workspace.examName && (
              <>
                {' · '}
                <button
                  type="button"
                  onClick={() => onNavigateRoute('settings')}
                  className="font-display tabular-nums font-semibold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] hover:underline transition-colors"
                >
                  {daysUntilExam > 0
                    ? `${daysUntilExam}d to ${workspace.examName}`
                    : daysUntilExam === 0
                    ? `${workspace.examName} is today`
                    : `${workspace.examName} passed`}
                </button>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onUpdateHomeLayout && (
            <button
              type="button"
              onClick={() => setCustomizing((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-[14px] font-medium rounded-xl border transition-colors whitespace-nowrap ${
                customizing
                  ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                  : 'text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              {customizing ? 'Done' : 'Customize'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenQuickAdd('chapter')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add Chapter
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('syllabus')}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2.5 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] rounded-xl transition-colors whitespace-nowrap"
          >
            Syllabus
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('analytics')}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2.5 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] rounded-xl transition-colors whitespace-nowrap"
          >
            Analytics
          </button>
        </div>
      </div>
  );

  const moduleSections: Record<HomeModuleId, React.ReactNode> = {
    primaryMetrics: (
      /* Primary Hero KPI Trio — exact 3-color blocks preserved */
      <section aria-label="Primary study metrics" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Overall Syllabus */}
        <div className="bg-[#FF6A00] text-[#292723] rounded-2xl p-6 flex flex-col justify-between min-h-[144px] hover:bg-[#f26400] transition-colors group">
          <button
            type="button"
            onClick={() => onOpenPanel({ kind: 'overall' })}
            className="text-left w-full flex-1 flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-[#292723] rounded-lg"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-[13px] font-semibold">Overall Syllabus</span>
              <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
            <p className="font-display text-4xl font-bold tabular-nums tracking-tight mt-2">
              {stats.overallProgress}%
            </p>
          </button>
          <div className="text-[13px] font-medium text-[#292723]/85 mt-1 tabular-nums flex flex-wrap items-center gap-x-1.5">
            <button
              type="button"
              onClick={() => onOpenPanel({ kind: 'subjects' })}
              className="hover:underline focus:outline-none focus-visible:underline"
            >
              {stats.activeSubjectsCount} active subjects
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onOpenPanel({ kind: 'allChapters' })}
              className="hover:underline focus:outline-none focus-visible:underline"
            >
              {stats.totalChapters} chapters
            </button>
          </div>
        </div>

        {/* Card 2: Completed Chapters */}
        <div className="bg-[#FCF9F4] dark:bg-[#F5F0E6] text-[#292723] border border-[#DDD4C3] dark:border-[#F5F0E6] rounded-2xl p-6 flex flex-col justify-between min-h-[144px] hover:opacity-95 transition-opacity group">
          <button
            type="button"
            onClick={() => onOpenPanel({ kind: 'status', status: 'Completed' })}
            className="text-left w-full flex-1 flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded-lg"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-[13px] font-semibold">Completed Chapters</span>
              <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
            <p className="font-display text-4xl font-bold tabular-nums tracking-tight mt-2">
              {stats.completedChapters}
            </p>
          </button>
          <div className="text-[13px] font-medium text-[#665F54] mt-1 tabular-nums">
            <button
              type="button"
              onClick={() => onOpenPanel({ kind: 'allChapters' })}
              className="hover:text-[#292723] hover:underline focus:outline-none focus-visible:underline"
            >
              of {stats.totalChapters} total chapters
            </button>
          </div>
        </div>

        {/* Card 3: In Progress */}
        <div className="bg-[#292723] dark:bg-[#191815] text-[#F5F0E6] border border-[#292723] dark:border-[#2F2C27] rounded-2xl p-6 flex flex-col justify-between min-h-[144px] hover:border-[#FF6A00] transition-colors group">
          <button
            type="button"
            onClick={() => onOpenPanel({ kind: 'status', status: 'In progress' })}
            className="text-left w-full flex-1 flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded-lg"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-[13px] font-semibold">In Progress</span>
              <ArrowUpRight className="w-4 h-4 text-[#FF6A00] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
            <p className="font-display text-4xl font-bold tabular-nums tracking-tight mt-2">
              {stats.inProgressChapters}
            </p>
          </button>
          <div className="text-[13px] font-medium text-[#A9A193] mt-1 tabular-nums">
            <button
              type="button"
              onClick={() => onOpenPanel({ kind: 'status', status: 'Needs review' })}
              className="hover:text-[#FF6A00] hover:underline focus:outline-none focus-visible:underline"
            >
              {stats.needsReviewChapters} flagged needs review
            </button>
          </div>
        </div>
      </section>
    ),
    notesMetrics: (
      /* Secondary Notes & Status Row */
      <section aria-label="Notes and pending metrics" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Not started */}
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-2xl px-5 py-4 flex items-center justify-between transition-colors">
          <button
            type="button"
            onClick={() => onOpenPanel({ kind: 'status', status: 'Not started' })}
            className="text-left flex-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded-lg"
          >
            <p className="text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6]">Not started</p>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">Pending first session</p>
          </button>
          <button
            type="button"
            onClick={() => onOpenPanel({ kind: 'status', status: 'Not started' })}
            aria-label={`${stats.notStartedChapters} not started chapters`}
            className="font-display text-[28px] font-bold leading-none tabular-nums text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] transition-colors pl-3"
          >
            {stats.notStartedChapters}
          </button>
        </div>

        {/* Soft-copy notes */}
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-2xl px-5 py-4 flex items-center justify-between transition-colors">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpenPanel({ kind: 'notes', filter: 'soft' })}
              className="text-left text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] block"
            >
              Soft-copy notes
            </button>
            <button
              type="button"
              onClick={() => onOpenPanel({ kind: 'notes', filter: 'both' })}
              className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums hover:text-[#FF6A00] hover:underline block"
            >
              {stats.bothNotesCount} have both
            </button>
          </div>
          <button
            type="button"
            onClick={() => onOpenPanel({ kind: 'notes', filter: 'soft' })}
            aria-label={`${stats.softCopyCount} chapters with soft-copy notes`}
            className="font-display text-[28px] font-bold leading-none tabular-nums text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] transition-colors pl-3"
          >
            {stats.softCopyCount}
          </button>
        </div>

        {/* Hard-copy notes */}
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-2xl px-5 py-4 flex items-center justify-between transition-colors">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpenPanel({ kind: 'notes', filter: 'hard' })}
              className="text-left text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] block"
            >
              Hard-copy notes
            </button>
            <button
              type="button"
              onClick={() => onOpenPanel({ kind: 'notes', filter: 'missing' })}
              className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums hover:text-[#FF6A00] hover:underline block"
            >
              {stats.missingNotesCount} missing both
            </button>
          </div>
          <button
            type="button"
            onClick={() => onOpenPanel({ kind: 'notes', filter: 'hard' })}
            aria-label={`${stats.hardCopyCount} chapters with hard-copy notes`}
            className="font-display text-[28px] font-bold leading-none tabular-nums text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] transition-colors pl-3"
          >
            {stats.hardCopyCount}
          </button>
        </div>
      </section>
    ),
    subjectProgress: (
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
                <button
                  type="button"
                  onClick={() => onOpenPanel({ kind: 'overall' })}
                  className="hover:text-[#FF6A00] transition-colors text-left"
                >
                  Subject Progress
                </button>
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                Calculated from learning milestones only. Notes availability is shown separately.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateRoute('subjects')}
              className="text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] dark:hover:text-[#FF6A00] transition-colors whitespace-nowrap shrink-0"
            >
              Manage subjects
            </button>
          </div>

          {activeSubjects.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <BookOpen className="w-6 h-6 text-[#FF6A00] mx-auto" />
              <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                No active subjects yet.
              </p>
              <button
                type="button"
                onClick={() => onOpenQuickAdd('subject')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
              >
                Add first subject
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {activeSubjects.map((subject) => {
                const s = stats.subjectStats[subject.id];
                return (
                  <div
                    key={subject.id}
                    className="py-3.5 hover:bg-[#EAE2D3]/60 dark:hover:bg-[#24221E]/60 -mx-2 px-2 rounded-xl transition-colors"
                  >
                    <div className="flex items-center justify-between gap-4 mb-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: subject.color }}
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          onClick={() => onOpenPanel({ kind: 'subject', subjectId: subject.id })}
                          className="text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] truncate text-left"
                        >
                          {subject.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPanel({ kind: 'subject', subjectId: subject.id })}
                          className="text-[13px] text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] hover:underline whitespace-nowrap hidden sm:inline tabular-nums"
                        >
                          {s.chapterCount} ch
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenPanel({ kind: 'subject', subjectId: subject.id })}
                        className="font-display text-[13px] tabular-nums font-bold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] shrink-0"
                      >
                        {s.averageProgress}%
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenPanel({ kind: 'subject', subjectId: subject.id })}
                      aria-label={`Open ${subject.name} progress breakdown`}
                      className="w-full h-2 bg-[#EAE2D3] dark:bg-[#24221E] rounded-full overflow-hidden mb-2 block"
                    >
                      <span
                        className="h-full block rounded-full transition-all duration-300"
                        style={{
                          width: `${s.averageProgress}%`,
                          backgroundColor: '#FF6A00',
                        }}
                      />
                    </button>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPanel({
                            kind: 'subject',
                            subjectId: subject.id,
                            status: 'Completed',
                          })
                        }
                        className="hover:text-[#FF6A00] hover:underline"
                      >
                        {s.completedCount} completed
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPanel({
                            kind: 'subject',
                            subjectId: subject.id,
                            status: 'In progress',
                          })
                        }
                        className="hover:text-[#FF6A00] hover:underline"
                      >
                        {s.inProgressCount} in progress
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPanel({
                            kind: 'subject',
                            subjectId: subject.id,
                            notes: 'soft',
                          })
                        }
                        className="hover:text-[#FF6A00] hover:underline"
                      >
                        Soft: {s.softCopyCount}/{s.chapterCount}
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPanel({
                            kind: 'subject',
                            subjectId: subject.id,
                            notes: 'hard',
                          })
                        }
                        className="hover:text-[#FF6A00] hover:underline"
                      >
                        Hard: {s.hardCopyCount}/{s.chapterCount}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
    ),
    continueStudying: (
          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
                <button
                  type="button"
                  onClick={() => onOpenPanel({ kind: 'recent' })}
                  className="hover:text-[#FF6A00] transition-colors text-left"
                >
                  Continue Studying
                </button>
              </h2>
              <button
                type="button"
                onClick={() => onOpenPanel({ kind: 'recent' })}
                className="text-[13px] font-semibold text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] transition-colors whitespace-nowrap"
              >
                View all
              </button>
            </div>

            {recentlyOpened.length === 0 ? (
              <div className="py-4 space-y-2.5">
                <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                  No chapters opened yet. Add your first chapter to start tracking milestones and notes.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenQuickAdd('chapter')}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#FF6A00] hover:underline"
                >
                  Add a chapter <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {recentlyOpened.map((ch) => {
                  const subj = subjectMap.get(ch.subjectId);
                  const prog = calculateChapterProgress(ch, subj);
                  return (
                    <div
                      key={ch.id}
                      className="py-2.5 flex items-center justify-between gap-3 hover:bg-[#EAE2D3]/60 dark:hover:bg-[#24221E]/60 -mx-2 px-2 rounded-xl transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenChapter(ch)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] truncate">
                          {ch.number ? `${ch.number}. ` : ''}
                          {ch.title}
                        </p>
                        <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] truncate mt-0.5">
                          {subj?.name ?? 'Subject'} · {ch.status} · {getNotesAvailability(ch)}
                        </p>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenChapter(ch)}
                          className="font-display text-[13px] tabular-nums font-bold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00]"
                        >
                          {prog.percentage}%
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartSession(ch)}
                          aria-label={`Start session for ${ch.title}`}
                          className="p-1.5 rounded-lg text-[#FF6A00] hover:bg-[#FF6A00]/15 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
    ),
    reviewQueue: (
          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
                <button
                  type="button"
                  onClick={() => onOpenPanel({ kind: 'reviewQueue' })}
                  className="hover:text-[#FF6A00] transition-colors text-left"
                >
                  Needs Review &amp; Low Confidence
                </button>
              </h2>
              <button
                type="button"
                onClick={() => onOpenPanel({ kind: 'reviewQueue' })}
                className="font-display text-[13px] font-bold tabular-nums text-[#FF6A00] hover:underline whitespace-nowrap shrink-0"
              >
                {totalReviewQueueCount} view all
              </button>
            </div>

            {weakOrReview.length === 0 ? (
              <div className="py-2 space-y-2">
                <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                  No chapters are currently flagged as needing review or rated 1–2 confidence.
                </p>
                <div className="flex flex-wrap items-center gap-3 text-[13px] font-semibold">
                  <button
                    type="button"
                    onClick={() => onOpenPanel({ kind: 'status', status: 'Needs review' })}
                    className="text-[#FF6A00] hover:underline"
                  >
                    Flagged ({stats.needsReviewChapters})
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPanel({ kind: 'lowConfidence' })}
                    className="text-[#FF6A00] hover:underline"
                  >
                    Low confidence ({stats.lowConfidenceCount})
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {weakOrReview.map((ch) => {
                  const subj = subjectMap.get(ch.subjectId);
                  return (
                    <div
                      key={ch.id}
                      className="py-2.5 flex items-center justify-between gap-3 hover:bg-[#EAE2D3]/60 dark:hover:bg-[#24221E]/60 -mx-2 px-2 rounded-xl transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onOpenChapter(ch)}
                          className="text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] truncate block text-left max-w-full"
                        >
                          {ch.title}
                        </button>
                        <div className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
                          {subj && (
                            <button
                              type="button"
                              onClick={() => onOpenPanel({ kind: 'subject', subjectId: subj.id })}
                              className="hover:text-[#FF6A00] hover:underline"
                            >
                              {subj.name}
                            </button>
                          )}
                          <span>·</span>
                          <button
                            type="button"
                            onClick={() => onOpenPanel({ kind: 'status', status: ch.status })}
                            className="hover:text-[#FF6A00] hover:underline"
                          >
                            {ch.status}
                          </button>
                          {ch.confidence > 0 && (
                            <>
                              <span>·</span>
                              <button
                                type="button"
                                onClick={() => onOpenPanel({ kind: 'lowConfidence' })}
                                className="hover:text-[#FF6A00] hover:underline"
                              >
                                Confidence {ch.confidence}/5
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onStartSession(ch)}
                        aria-label={`Start session for ${ch.title}`}
                        className="p-1.5 rounded-lg text-[#FF6A00] hover:bg-[#FF6A00]/15 shrink-0"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
    ),
    recentActivity: (
          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
                <button
                  type="button"
                  onClick={() => onOpenPanel({ kind: 'activity' })}
                  className="hover:text-[#FF6A00] transition-colors text-left"
                >
                  Recent Activity
                </button>
              </h2>
              <button
                type="button"
                onClick={() => onOpenPanel({ kind: 'activity' })}
                className="text-[13px] font-semibold text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] transition-colors whitespace-nowrap"
              >
                View all
              </button>
            </div>

            {activities.length === 0 ? (
              <div className="py-2 space-y-2">
                <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                  Your actions (adding subjects, chapters, and updates) will appear here.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenQuickAdd('chapter')}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#FF6A00] hover:underline"
                >
                  Add a chapter <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {activities.slice(0, 8).map((ev) => {
                  const targetChapter =
                    ev.entityType === 'chapter' && ev.entityId
                      ? chapters.find((c) => c.id === ev.entityId)
                      : undefined;
                  const targetSubject =
                    ev.entityType === 'subject' && ev.entityId
                      ? subjects.find((s) => s.id === ev.entityId)
                      : undefined;
                  return (
                    <li key={ev.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (targetChapter) onOpenChapter(targetChapter);
                          else if (targetSubject)
                            onOpenPanel({ kind: 'subject', subjectId: targetSubject.id });
                          else if (ev.entityType === 'workspace') onNavigateRoute('settings');
                          else onOpenPanel({ kind: 'activity' });
                        }}
                        className="w-full py-2 text-[13px] text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] flex items-baseline justify-between gap-3 text-left transition-colors"
                      >
                        <span className="truncate">
                          <span className="text-[#292723] dark:text-[#F5F0E6] font-semibold">
                            {ev.action}
                          </span>
                          {ev.entityTitle ? ` · ${ev.entityTitle}` : ''}
                        </span>
                        <span className="font-display text-[13px] tabular-nums shrink-0">
                          {ev.createdAt?.toDate
                            ? ev.createdAt.toDate().toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                              })
                            : 'Just now'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
    ),
    notesLibrary: (
      <section
        aria-label="Notes library summary"
        className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
              Notes Library &amp; Resources
            </h2>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
              Live count of files, external links, and written notes linked across your chapters.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateRoute('notes', { tab: 'library' })}
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#FF6A00] hover:underline whitespace-nowrap shrink-0"
          >
            Open library <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {(
            [
              { label: 'Total items', value: resourceStats.total, availability: 'all' },
              { label: 'Soft-copy', value: resourceStats.softCopyCount, availability: 'soft' },
              { label: 'Hard-copy', value: resourceStats.hardCopyCount, availability: 'hard' },
              { label: 'Reviewed', value: resourceStats.reviewedCount, availability: 'reviewed' },
              { label: 'Printed', value: resourceStats.printedCount, availability: 'printed' },
              { label: 'Linked chapters', value: resourceStats.linkedChaptersCount, availability: 'all' },
            ] as const
          ).map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() =>
                onNavigateRoute('notes', {
                  tab: 'library',
                  availability: item.availability,
                })
              }
              className="text-left rounded-xl px-4 py-3 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] transition-colors"
            >
              <p className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] truncate">
                {item.label}
              </p>
              <p className="font-display text-[24px] font-bold leading-none tabular-nums text-[#292723] dark:text-[#F5F0E6] mt-1.5">
                {item.value}
              </p>
            </button>
          ))}
        </div>
      </section>
    ),
    notesStudio: (
      <section
        aria-label="Notes Studio summary"
        className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6] flex items-center gap-2">
              <PenTool className="w-5 h-5 text-[#FF6A00]" />
              Notes Studio Production
            </h2>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
              {studioNotes.filter((n) => !n.archived).length} studio note{studioNotes.filter((n) => !n.archived).length === 1 ? '' : 's'} ·{' '}
              {studioNotes.filter((n) => !n.archived && n.status === 'draft').length} drafts ·{' '}
              {studioNotes.filter((n) => !n.archived && n.status === 'final').length} finalized
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateRoute('notesStudio', { mode: 'ai' })}
              className="text-[13px] font-semibold text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] whitespace-nowrap"
            >
              AI Generate
            </button>
            <button
              type="button"
              onClick={() => onNavigateRoute('notesStudio')}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#FF6A00] hover:underline whitespace-nowrap"
            >
              Open Notes Studio <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {studioNotes.filter((n) => !n.archived).length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
              Draft A4 study notes, formulas, Assamese handouts, or AI source summaries in Notes Studio.
            </p>
            <button
              type="button"
              onClick={() => onNavigateRoute('notesStudio')}
              className="px-3.5 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg whitespace-nowrap shrink-0"
            >
              Create First Note
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {studioNotes
              .filter((n) => !n.archived)
              .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))
              .slice(0, 3)
              .map((sn) => {
                const subj = subjectMap.get(sn.subjectId);
                return (
                  <button
                    key={sn.id}
                    type="button"
                    onClick={() => onNavigateRoute('notesStudio', { noteId: sn.id })}
                    className="text-left rounded-xl px-4 py-3 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                      <span className="truncate">{subj?.name ?? 'Subject'}</span>
                      <span className="font-semibold text-[#FF6A00] shrink-0">
                        {sn.status === 'final' ? 'Final' : 'Draft'} · v{sn.version}
                      </span>
                    </div>
                    <p className="font-display text-[15px] font-bold text-[#292723] dark:text-[#F5F0E6] truncate mt-1">
                      {sn.title}
                    </p>
                  </button>
                );
              })}
          </div>
        )}
      </section>
    ),
    aiAssistant: (
      <section
        aria-label="AI Study Assistant"
        className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6] flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#FF6A00]" />
              AI Study Assistant
            </h2>
            {(() => {
              const activeThreads = assistantThreads.filter((t) => !t.archived);
              const sourceBacked = activeThreads.filter(
                (t) => t.lastGrounding === 'source_based' || t.lastGrounding === 'mixed'
              ).length;
              const generalCount = activeThreads.filter((t) => t.lastGrounding === 'general').length;
              return (
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
                  {activeThreads.length} saved chat{activeThreads.length === 1 ? '' : 's'} ·{' '}
                  {sourceBacked} source-grounded · {generalCount} general
                </p>
              );
            })()}
          </div>
          <button
            type="button"
            onClick={() => onNavigateRoute('ai')}
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#FF6A00] hover:underline whitespace-nowrap shrink-0"
          >
            Open AI Assistant <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { mode: 'explain', label: 'Explain Concept' },
            { mode: 'summarise', label: 'Summarise Notes' },
            { mode: 'flashcards', label: 'Flashcards' },
            { mode: 'quizzes', label: 'Quiz Me' },
            { mode: 'study_plans', label: 'Study Plan' },
            { mode: 'revision_suggestions', label: 'Revision Suggestions' },
          ].map((item) => (
            <button
              key={item.mode}
              type="button"
              onClick={() => onNavigateRoute('ai', { mode: item.mode })}
              className="rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] px-3 py-1.5 text-[12px] font-semibold text-[#292723] dark:text-[#F5F0E6] hover:border-[#FF6A00] transition-colors"
            >
              {item.label}
            </button>
          ))}
        </div>

        {assistantThreads.filter((t) => !t.archived).length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {assistantThreads
              .filter((t) => !t.archived)
              .slice(0, 3)
              .map((th) => {
                const subj = th.subjectId ? subjectMap.get(th.subjectId) : undefined;
                const gLabel = th.lastGrounding ? getGroundingLabel(th.lastGrounding).label : 'Chat';
                return (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => onNavigateRoute('ai', { threadId: th.id })}
                    className="text-left rounded-xl px-4 py-3 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                      <span className="truncate">{subj?.name ?? 'All subjects'}</span>
                      <span className="font-semibold text-[#FF6A00] shrink-0">{gLabel}</span>
                    </div>
                    <p className="font-display text-[15px] font-bold text-[#292723] dark:text-[#F5F0E6] truncate mt-1">
                      {th.title}
                    </p>
                  </button>
                );
              })}
          </div>
        )}
      </section>
    ),
    tasksAndSchedule: (
      <section aria-label="Tasks, schedule and focus timer" className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-6 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] flex items-center gap-2">
                <CheckSquare className="w-5 h-5 text-[#FF6A00]" />
                Today&apos;s Tasks &amp; Planner
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
                {taskStatusCounts.todo} to do · {taskStatusCounts.inProgress} in progress · {taskStatusCounts.done} done · {unfinishedReviewCount} in daily review
              </p>
            </div>
            <div className="flex items-center gap-3 text-[13px] font-semibold">
              <button
                type="button"
                onClick={() => onOpenQuickAdd('task')}
                className="text-[#FF6A00] hover:underline"
              >
                + Task
              </button>
              <button
                type="button"
                onClick={() => onNavigateRoute('planner', { tab: 'review' })}
                className="text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00]"
              >
                Daily Review
              </button>
              <button
                type="button"
                onClick={() => onNavigateRoute('tasks')}
                className="inline-flex items-center gap-1 text-[#FF6A00] hover:underline"
              >
                All Tasks <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {todaysAndOverdueTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                No pending tasks planned or due today. Add study tasks or plan your day.
              </p>
              <button
                type="button"
                onClick={() => onNavigateRoute('planner')}
                className="px-3.5 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg whitespace-nowrap shrink-0"
              >
                Open Planner
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {todaysAndOverdueTasks.slice(0, 6).map((tk) => {
                const subj = tk.subjectId ? subjectMap.get(tk.subjectId) : undefined;
                const ch = tk.chapterId ? chapterMap.get(tk.chapterId) : undefined;
                const isOverdue =
                  (tk.dueDate && tk.dueDate < todayKey) ||
                  (!tk.dueDate && tk.plannedDate && tk.plannedDate < todayKey);
                return (
                  <li key={tk.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {onToggleTaskComplete && (
                        <button
                          type="button"
                          onClick={() => onToggleTaskComplete(tk)}
                          aria-label={`Mark "${tk.title}" completed`}
                          className="w-4 h-4 rounded border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] flex items-center justify-center shrink-0"
                        >
                          {tk.status === 'completed' && <Check className="w-3 h-3" />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('tasks', { taskId: tk.id })}
                        className="min-w-0 flex-1 text-left hover:text-[#FF6A00]"
                      >
                        <p className="text-[14px] font-semibold truncate">{tk.title}</p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] truncate">
                          {subj?.name ?? 'General'}
                          {ch ? ` · ${ch.title}` : ''}
                          {isOverdue ? ' · Overdue (needs review)' : ''}
                        </p>
                      </button>
                    </div>
                    {onStartFocusTimer && (
                      <button
                        type="button"
                        onClick={() =>
                          onStartFocusTimer({
                            mode: 'pomodoro',
                            presetLabel: `${timerDefaults.focusMinutes}/${timerDefaults.breakMinutes}`,
                            focusMinutes: timerDefaults.focusMinutes,
                            breakMinutes: timerDefaults.breakMinutes,
                            subjectId: tk.subjectId,
                            chapterId: tk.chapterId,
                            taskId: tk.id,
                            title: tk.title,
                          })
                        }
                        aria-label={`Start ${timerDefaults.focusMinutes}m Pomodoro for ${tk.title}`}
                        className="p-1.5 rounded-lg text-[#FF6A00] hover:bg-[#FF6A00]/15 shrink-0"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="xl:col-span-6 space-y-5">
          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#FF6A00]" />
                Upcoming Schedule &amp; Tests
              </h2>
              <div className="flex items-center gap-3 text-[13px] font-semibold">
                <button
                  type="button"
                  onClick={() => onNavigateRoute('timetable')}
                  className="text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00]"
                >
                  Timetable
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('calendar')}
                  className="inline-flex items-center gap-1 text-[#FF6A00] hover:underline"
                >
                  Calendar <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {upcomingScheduleItems.length === 0 ? (
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] py-2">
                No timetable blocks, chapter deadlines, or tests in the next 14 days.
              </p>
            ) : (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {upcomingScheduleItems.map((item) => {
                  const subj = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
                  return (
                    <li key={item.key} className="py-2 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateRoute('calendar', {
                            date: item.date,
                            eventId: item.eventId,
                          })
                        }
                        className="min-w-0 flex-1 text-left hover:text-[#FF6A00]"
                      >
                        <p className="text-[14px] font-semibold truncate">{item.title}</p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                          {formatShortDate(item.date)}
                          {item.startTime ? ` · ${item.startTime}` : ''}
                          {subj ? ` · ${subj.name}` : ''}
                        </p>
                      </button>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#EAE2D3] dark:bg-[#24221E] shrink-0">
                        {item.kind === 'test_exam'
                          ? 'Test'
                          : item.kind === 'deadline'
                          ? 'Deadline'
                          : 'Block'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-[18px] font-semibold flex items-center gap-2">
                  <Timer className="w-5 h-5 text-[#FF6A00]" />
                  Focus Timer &amp; Study Sessions
                </h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                  Today: {formatMinutes(sessionSummary.todayMins)} · 7 days:{' '}
                  {formatMinutes(sessionSummary.weekMins)} · {sessionSummary.count} logged
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateRoute('sessions')}
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#FF6A00] hover:underline"
              >
                Open Sessions <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {onStartFocusTimer && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onStartFocusTimer({
                      mode: 'pomodoro',
                      presetLabel: `${timerDefaults.focusMinutes}/${timerDefaults.breakMinutes}`,
                      focusMinutes: timerDefaults.focusMinutes,
                      breakMinutes: timerDefaults.breakMinutes,
                      title: `${timerDefaults.focusMinutes}m Focus Sprint`,
                    })
                  }
                  className="px-3 py-1.5 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
                >
                  Start {timerDefaults.focusMinutes}/{timerDefaults.breakMinutes} Pomodoro
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onStartFocusTimer({
                      mode: 'pomodoro',
                      presetLabel: '50/10',
                      focusMinutes: 50,
                      breakMinutes: 10,
                      title: '50m Deep Work',
                    })
                  }
                  className="px-3 py-1.5 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg"
                >
                  Start 50/10 Deep Work
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('sessions')}
                  className="px-3 py-1.5 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg"
                >
                  Manual Log &amp; History
                </button>
              </div>
            )}
          </section>
        </div>
      </section>
    ),
    revisionQueue: (
      <section
        aria-label="Spaced Revision Queue"
        className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-[#FF6A00]" />
              Spaced Revision Queue
            </h2>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
              {dueRevisionQueue.length} due now ({overdueRevisionCount} overdue) · Ranked by explained priority
            </p>
          </div>
          <div className="flex items-center gap-3 text-[13px] font-semibold shrink-0">
            <button
              type="button"
              onClick={() => onNavigateRoute('revision', { tab: 'settings' })}
              className="text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00]"
            >
              Intervals
            </button>
            <button
              type="button"
              onClick={() => onNavigateRoute('revision')}
              className="inline-flex items-center gap-1 text-[#FF6A00] hover:underline"
            >
              Open Revision Centre <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {dueRevisionQueue.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
              No spaced revisions due today or overdue. Add chapters or configure custom intervals in Revision Centre.
            </p>
            <button
              type="button"
              onClick={() => onNavigateRoute('revision')}
              className="px-3.5 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg whitespace-nowrap shrink-0"
            >
              Open Revision Centre
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {dueRevisionQueue.slice(0, 6).map(({ item, priority }) => {
              const subj = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
              const ch = item.chapterId ? chapterMap.get(item.chapterId) : undefined;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-2 ${
                    priority.overdueDays > 0
                      ? 'border-rose-500/60 bg-rose-500/[0.04] dark:bg-rose-950/20'
                      : 'border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="truncate text-[#665F54] dark:text-[#A9A193]">
                        {subj?.name ?? 'General'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded tabular-nums shrink-0 ${
                          priority.overdueDays > 0
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#FF6A00] text-[#292723]'
                        }`}
                      >
                        {priority.level} · {priority.score}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateRoute('revision', {
                          revisionId: item.id,
                          subject: item.subjectId || undefined,
                        })
                      }
                      className="font-display text-[15px] font-bold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] text-left line-clamp-1"
                    >
                      {item.title}
                    </button>
                    <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] line-clamp-2">
                      {priority.explanation}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 text-[12px]">
                    <span className="text-[#665F54] dark:text-[#A9A193] tabular-nums">
                      Conf {item.currentConfidence > 0 ? `${item.currentConfidence}/5` : '—'}
                    </span>
                    <div className="flex items-center gap-2">
                      {ch && (
                        <button
                          type="button"
                          onClick={() => onOpenChapter(ch)}
                          className="font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00]"
                        >
                          Chapter
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('revision', { revisionId: item.id })}
                        className="font-semibold text-[#FF6A00] hover:underline"
                      >
                        Revise
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    ),
    practiceAndMistakes: (
      <section
        aria-label="Practice and mistakes queue"
        className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-[#FF6A00]" />
              Practice &amp; Mistake Queue
            </h2>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
              {activeQuestions.length} saved questions · {incorrectQuestions.length} incorrect · {reattemptQuestionsDue.length} reattempts due · {activeMistakes.length} open mistakes
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[13px] font-semibold">
            <button
              type="button"
              onClick={() => onNavigateRoute('questions')}
              className="text-[#FF6A00] hover:underline"
            >
              Question Bank
            </button>
            <button
              type="button"
              onClick={() => onNavigateRoute('mistakes')}
              className="inline-flex items-center gap-1 text-[#FF6A00] hover:underline"
            >
              Mistake Notebook <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigateRoute('questions', { tab: 'incorrect' })}
            className="text-left rounded-xl p-4 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] transition-colors"
          >
            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5 text-[#FF6A00]" /> Incorrect Queue
            </p>
            <p className="font-display text-[26px] font-bold tabular-nums mt-1">
              {incorrectQuestions.length}
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('questions', { tab: 'reattempt' })}
            className="text-left rounded-xl p-4 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] transition-colors"
          >
            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Reattempts Due</p>
            <p className="font-display text-[26px] font-bold tabular-nums mt-1">
              {reattemptQuestionsDue.length}
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('mistakes')}
            className="text-left rounded-xl p-4 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] transition-colors"
          >
            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Open Mistakes</p>
            <p className="font-display text-[26px] font-bold tabular-nums mt-1">
              {activeMistakes.length}
            </p>
          </button>
          <button
            type="button"
            onClick={() => onOpenQuickAdd('mistake')}
            className="text-left rounded-xl p-4 bg-[#F5F0E6] dark:bg-[#10100E] border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] transition-colors flex flex-col justify-between"
          >
            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Quick Action</p>
            <p className="text-[14px] font-bold text-[#FF6A00] mt-1">+ Log Mistake</p>
          </button>
        </div>

        {mistakeBreakdown.repeatedChapterIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px]">
            <span className="font-semibold text-[#665F54] dark:text-[#A9A193]">Repeated mistakes:</span>
            {mistakeBreakdown.repeatedChapterIds.slice(0, 4).map(([chapterId, count]) => {
              const ch = chapterMap.get(chapterId);
              if (!ch) return null;
              return (
                <button
                  key={chapterId}
                  type="button"
                  onClick={() => onOpenChapter(ch)}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold hover:bg-rose-500/20 tabular-nums"
                >
                  {ch.title} ({count})
                </button>
              );
            })}
          </div>
        )}
      </section>
    ),
    testsOverview: (
      <section
        aria-label="Upcoming and recent tests"
        className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] flex items-center gap-2">
              <Target className="w-5 h-5 text-[#FF6A00]" />
              Tests &amp; Marks Overview
            </h2>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
              {testStats.scoredTests} graded · {testStats.averagePct !== null ? `${testStats.averagePct}% avg` : 'No scores yet'} · {upcomingTests.length} upcoming
            </p>
          </div>
          <div className="flex items-center gap-3 text-[13px] font-semibold">
            <button
              type="button"
              onClick={() => onOpenQuickAdd('test')}
              className="text-[#FF6A00] hover:underline"
            >
              + Add Test
            </button>
            <button
              type="button"
              onClick={() => onNavigateRoute('tests')}
              className="inline-flex items-center gap-1 text-[#FF6A00] hover:underline"
            >
              All Tests <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {upcomingTests.length === 0 && recentGradedTests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
              Track unit tests, mocks, and school exams to monitor normalised percentage trends and weak topics.
            </p>
            <button
              type="button"
              onClick={() => onNavigateRoute('tests')}
              className="px-3.5 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg whitespace-nowrap shrink-0"
            >
              Open Tests
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-[#665F54] dark:text-[#A9A193]">
                Upcoming
              </p>
              {upcomingTests.length === 0 ? (
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">No upcoming ungraded exams.</p>
              ) : (
                <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                  {upcomingTests.map((t) => (
                    <li key={t.id} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('tests', { testId: t.id })}
                        className="text-left min-w-0 flex-1 hover:text-[#FF6A00]"
                      >
                        <p className="text-[14px] font-semibold truncate">{t.name}</p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                          {formatShortDate(t.date)} · {subjectMap.get(t.subjectId)?.name ?? 'Multi-subject'}
                        </p>
                      </button>
                      <span className="text-[12px] font-semibold text-[#FF6A00] tabular-nums shrink-0">
                        /{t.maxMarks}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-[#665F54] dark:text-[#A9A193]">
                Recent Scores
              </p>
              {recentGradedTests.length === 0 ? (
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">No graded tests logged yet.</p>
              ) : (
                <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                  {recentGradedTests.map((t) => (
                    <li key={t.id} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('tests', { testId: t.id })}
                        className="text-left min-w-0 flex-1 hover:text-[#FF6A00]"
                      >
                        <p className="text-[14px] font-semibold truncate">{t.name}</p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                          {formatShortDate(t.date)} · {t.marksObtained}/{t.maxMarks}
                        </p>
                      </button>
                      <span className="font-display text-[15px] font-bold text-[#FF6A00] tabular-nums shrink-0">
                        {t.percentage}%
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>
    ),
    weeklyActivity: (
      <section
        aria-label="Weekly study activity"
        className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#FF6A00]" />
              Weekly Study Activity
            </h2>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
              {formatMinutes(sessionSummary.weekMins)} logged across the last 7 days · Today: {formatMinutes(sessionSummary.todayMins)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateRoute('sessions')}
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#FF6A00] hover:underline whitespace-nowrap"
          >
            Open Sessions <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-2 items-end h-[120px] pt-2">
          {weeklyBars.map((bar) => {
            const pct = bar.minutes > 0 ? Math.max(8, Math.round((bar.minutes / weeklyMaxMins) * 100)) : 3;
            return (
              <button
                key={bar.dateKey}
                type="button"
                onClick={() => onNavigateRoute('sessions', { date: bar.dateKey })}
                title={`${bar.dateKey}: ${formatMinutes(bar.minutes)}`}
                className="flex flex-col items-center justify-end h-full gap-1.5 group"
              >
                <span className="text-[11px] font-semibold tabular-nums text-[#665F54] dark:text-[#A9A193] group-hover:text-[#FF6A00]">
                  {bar.minutes > 0 ? `${bar.minutes}m` : '0'}
                </span>
                <span className="w-full max-w-[44px] flex-1 flex items-end bg-[#EAE2D3] dark:bg-[#24221E] rounded-lg overflow-hidden">
                  <span
                    className={`w-full rounded-t-lg transition-all ${
                      bar.minutes > 0 ? 'bg-[#FF6A00] group-hover:bg-[#e55f00]' : 'bg-transparent'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </span>
                <span className="text-[11px] font-medium text-[#665F54] dark:text-[#A9A193]">
                  {bar.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    ),
  };

  const visibleOrder = resolvedLayout.order.filter((id) => !hiddenSet.has(id));
  const hiddenModules = resolvedLayout.order.filter((id) => hiddenSet.has(id));

  return (
    <div className="space-y-6">
      {renderHeader}

      {customizing && (
        <section
          aria-label="Customize Home modules"
          className="bg-[#FCF9F4] dark:bg-[#191815] border-2 border-[#FF6A00]/60 rounded-2xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[17px] font-bold">Customize Home Modules</h2>
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                Reorder, hide, or restore modules. Changes save to your account automatically.
                {savingLayout ? ' Saving…' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={resetLayout}
              className="px-3 py-1.5 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg"
            >
              Reset Default
            </button>
          </div>
          <ul className="divide-y divide-[#DDD4C3]/60 dark:divide-[#2F2C27]">
            {resolvedLayout.order.map((id, idx) => {
              const meta = moduleMetaMap.get(id);
              const isHidden = hiddenSet.has(id);
              return (
                <li key={id} className="py-2 flex items-center justify-between gap-3">
                  <div className={`min-w-0 ${isHidden ? 'opacity-50' : ''}`}>
                    <p className="text-[14px] font-semibold truncate">{meta?.label ?? id}</p>
                    <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] truncate">
                      {meta?.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveModule(id, -1)}
                      aria-label={`Move ${meta?.label ?? id} up`}
                      className="p-1.5 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === resolvedLayout.order.length - 1}
                      onClick={() => moveModule(id, 1)}
                      aria-label={`Move ${meta?.label ?? id} down`}
                      className="p-1.5 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleModuleHidden(id)}
                      aria-label={isHidden ? `Show ${meta?.label ?? id}` : `Hide ${meta?.label ?? id}`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors ${
                        isHidden
                          ? 'border-[#FF6A00] text-[#FF6A00]'
                          : 'border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                      }`}
                    >
                      {isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      {isHidden ? 'Restore' : 'Hide'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {visibleOrder.map((id) => (
        <div key={id}>{moduleSections[id]}</div>
      ))}

      {hiddenModules.length > 0 && !customizing && (
        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="text-[#665F54] dark:text-[#A9A193]">
            {hiddenModules.length} hidden module{hiddenModules.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={() => setCustomizing(true)}
            className="font-semibold text-[#FF6A00] hover:underline"
          >
            Restore modules
          </button>
        </section>
      )}

      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] leading-relaxed">
          <span className="font-semibold text-[#292723] dark:text-[#F5F0E6]">Gradly Active Modules:</span>{' '}
          Workspaces, Subjects &amp; Syllabus, Notes Studio, AI Assistant, Tasks &amp; Daily Planner, Spaced Revision, Question Bank &amp; Quizzes, Mistake Notebook, Tests &amp; Exams, Analytics &amp; Reports, Timetable &amp; Calendar, Focus Sessions, Notes Library, Integrations, and Backup &amp; Settings.
        </p>
        <div className="flex flex-wrap items-center gap-4 shrink-0 text-[13px] font-semibold">
          <button
            type="button"
            onClick={() => onNavigateRoute('integrations')}
            className="text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] hover:underline whitespace-nowrap"
          >
            Integrations
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('settings')}
            className="text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] hover:underline whitespace-nowrap"
          >
            Backup &amp; Settings
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('notes', { tab: 'matrix' })}
            className="text-[#FF6A00] hover:underline whitespace-nowrap"
          >
            Readiness matrix
          </button>
        </div>
      </section>
    </div>
  );
}
