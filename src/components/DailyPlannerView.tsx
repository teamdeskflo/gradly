import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { Chapter, ChapterPriority, Subject, Workspace } from '../types/kmax';
import {
  type DailyEnergyMood,
  type DailyReviewDecision,
  type DailyReviewDecisionAction,
  type DailyReviewRecord,
  type ScheduleEventRecord,
  type StudySessionRecord,
  type StudyTaskRecord,
} from '../types/planning';
import type { CreateStudyTaskInput } from '../lib/planningService';
import {
  addDaysToDateKey,
  expandCalendarItemsForRange,
  formatShortDate,
  getLocalDateKey,
  getUnfinishedTasksForReview,
} from '../lib/planningMath';
import { formatMinutes } from '../lib/calculations';
import type { AppPageId, RouteQuery } from '../lib/router';
import { Breadcrumbs } from './Breadcrumbs';

type PlannerTab = 'planner' | 'review' | 'history';

interface DailyPlannerViewProps {
  workspace: Workspace;
  subjects: Subject[];
  chapters: Chapter[];
  tasks: StudyTaskRecord[];
  dailyReviews: DailyReviewRecord[];
  scheduleEvents: ScheduleEventRecord[];
  studySessions: StudySessionRecord[];
  rulesBlocked?: boolean;
  initialTab?: string;
  initialDate?: string;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onStartTaskSession: (task: StudyTaskRecord) => void;
  onCreateTask: (input: CreateStudyTaskInput) => Promise<unknown>;
  onUpdateTask: (
    taskId: string,
    updates: Partial<Omit<StudyTaskRecord, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt'>>
  ) => Promise<void>;
  onSaveDailyReview: (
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
    existingCreatedAt?: DailyReviewRecord['createdAt']
  ) => Promise<void>;
}

const PRIORITY_RANK: Record<ChapterPriority, number> = {
  Critical: 0,
  High: 1,
  Normal: 2,
  Low: 3,
};

export function DailyPlannerView({
  workspace,
  subjects,
  chapters,
  tasks,
  dailyReviews,
  scheduleEvents,
  studySessions,
  rulesBlocked = false,
  initialTab,
  initialDate,
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onStartTaskSession,
  onCreateTask,
  onUpdateTask,
  onSaveDailyReview,
}: DailyPlannerViewProps) {
  const todayKey = getLocalDateKey();
  const tomorrowKey = addDaysToDateKey(todayKey, 1);

  const [tab, setTab] = useState<PlannerTab>(
    initialTab === 'review' || initialTab === 'history' ? initialTab : 'planner'
  );

  useEffect(() => {
    if (initialTab === 'review' || initialTab === 'history' || initialTab === 'planner') {
      setTab(initialTab);
    }
  }, [initialTab]);

  const [plannerDate, setPlannerDate] = useState(initialDate || todayKey);
  useEffect(() => {
    if (initialDate) setPlannerDate(initialDate);
  }, [initialDate]);

  const existingReview = useMemo(
    () => dailyReviews.find((r) => r.date === plannerDate) ?? null,
    [dailyReviews, plannerDate]
  );

  const [intention, setIntention] = useState('');
  const [targetHours, setTargetHours] = useState(String(workspace.dailyStudyHours || 4));
  const [reflection, setReflection] = useState('');
  const [mood, setMood] = useState<DailyEnergyMood>('');
  const [sessionDecisions, setSessionDecisions] = useState<DailyReviewDecision[]>([]);
  const [customRescheduleMap, setCustomRescheduleMap] = useState<Record<string, string>>({});
  const [reviewSaving, setReviewSaving] = useState(false);

  // Quick-add planned task inline state
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickSubjectId, setQuickSubjectId] = useState('');
  const [quickEst, setQuickEst] = useState('45');
  const [quickBusy, setQuickBusy] = useState(false);

  useEffect(() => {
    setIntention(existingReview?.intention ?? '');
    setTargetHours(String(existingReview?.targetHours ?? workspace.dailyStudyHours ?? 4));
    setReflection(existingReview?.reflection ?? '');
    setMood(existingReview?.mood ?? '');
    setSessionDecisions([]);
  }, [plannerDate, existingReview?.id, existingReview?.intention, existingReview?.targetHours, existingReview?.reflection, existingReview?.mood, workspace.dailyStudyHours]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );

  const plannerTasks = useMemo(
    () =>
      tasks
        .filter(
          (t) =>
            !t.archived &&
            (t.plannedDate === plannerDate || (t.dueDate === plannerDate && !t.plannedDate))
        )
        .sort((a, b) => {
          if (a.status === 'completed' && b.status !== 'completed') return 1;
          if (a.status !== 'completed' && b.status === 'completed') return -1;
          return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.order - b.order;
        }),
    [tasks, plannerDate]
  );

  const backlogTasks = useMemo(
    () =>
      tasks
        .filter(
          (t) =>
            !t.archived &&
            t.status !== 'completed' &&
            t.plannedDate !== plannerDate
        )
        .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]),
    [tasks, plannerDate]
  );

  const plannerSchedule = useMemo(
    () =>
      expandCalendarItemsForRange({
        events: scheduleEvents,
        chapters,
        tasks,
        workspace,
        startDateKey: plannerDate,
        endDateKey: plannerDate,
      }).filter((item) => item.source !== 'task_planned'),
    [scheduleEvents, chapters, tasks, workspace, plannerDate]
  );

  const plannerLoggedMinutes = useMemo(
    () =>
      studySessions
        .filter((s) => !s.archived && s.sessionDate === plannerDate)
        .reduce((acc, s) => acc + s.durationMinutes, 0),
    [studySessions, plannerDate]
  );

  // Explicit Daily Review unfinished tasks (NEVER auto-moved or auto-deleted!)
  const reviewUnfinishedTasks = useMemo(
    () => getUnfinishedTasksForReview(tasks, plannerDate),
    [tasks, plannerDate]
  );

  const reviewCompletedOnDate = useMemo(
    () =>
      tasks.filter(
        (t) =>
          !t.archived &&
          t.status === 'completed' &&
          ((t.completedAt && t.completedAt.slice(0, 10) === plannerDate) ||
            t.plannedDate === plannerDate)
      ),
    [tasks, plannerDate]
  );

  const completedHistory = useMemo(
    () =>
      tasks
        .filter((t) => !t.archived && t.status === 'completed')
        .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')),
    [tasks]
  );

  const handleExplicitReviewAction = async (
    task: StudyTaskRecord,
    action: DailyReviewDecisionAction,
    explicitTargetDate?: string
  ) => {
    const fromDate = task.plannedDate || task.dueDate || plannerDate;
    let toDate = fromDate;
    const nowIso = new Date().toISOString();

    if (action === 'carry_today') {
      toDate = todayKey;
      await onUpdateTask(task.id, {
        plannedDate: toDate,
        reviewedAt: nowIso,
        carryOverCount: (task.carryOverCount || 0) + 1,
      });
    } else if (action === 'reschedule') {
      toDate = explicitTargetDate || tomorrowKey;
      await onUpdateTask(task.id, {
        plannedDate: toDate,
        reviewedAt: nowIso,
        carryOverCount: (task.carryOverCount || 0) + 1,
      });
    } else if (action === 'mark_completed') {
      toDate = plannerDate;
      await onUpdateTask(task.id, {
        status: 'completed',
        completedAt: nowIso,
        reviewedAt: nowIso,
      });
    } else if (action === 'keep_overdue') {
      await onUpdateTask(task.id, {
        reviewedAt: nowIso,
      });
    } else if (action === 'archive') {
      await onUpdateTask(task.id, {
        archived: true,
        reviewedAt: nowIso,
      });
    }

    const decision: DailyReviewDecision = {
      taskId: task.id,
      taskTitle: task.title,
      action,
      fromDate,
      toDate,
      decidedAt: nowIso,
    };
    setSessionDecisions((prev) => [decision, ...prev.filter((d) => d.taskId !== task.id)]);
  };

  const handleSavePlannerAndReview = async (markReviewed: boolean) => {
    setReviewSaving(true);
    try {
      const mergedDecisions = [
        ...sessionDecisions,
        ...(existingReview?.decisions ?? []).filter(
          (old) => !sessionDecisions.some((d) => d.taskId === old.taskId)
        ),
      ];
      await onSaveDailyReview(
        {
          date: plannerDate,
          intention,
          targetHours: Number(targetHours) || 0,
          reflection,
          mood,
          reviewed: markReviewed || Boolean(existingReview?.reviewed),
          completedTaskIds: reviewCompletedOnDate.map((t) => t.id),
          unfinishedTaskIds: reviewUnfinishedTasks.map((t) => t.id),
          decisions: mergedDecisions,
        },
        existingReview?.createdAt
      );
    } finally {
      setReviewSaving(false);
    }
  };

  const handleQuickAddPlanned = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || quickBusy) return;
    setQuickBusy(true);
    try {
      await onCreateTask({
        title: quickTitle.trim(),
        subjectId: quickSubjectId,
        plannedDate: plannerDate,
        estimatedMinutes: Number(quickEst) || 45,
        category: 'study',
        priority: 'Normal',
        status: 'todo',
        order: tasks.length,
      });
      setQuickTitle('');
      setQuickAddOpen(false);
    } finally {
      setQuickBusy(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]';

  const plannedTotalMins = plannerTasks.reduce((acc, t) => acc + (t.estimatedMinutes || 0), 0);

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigateRoute('home') },
          { label: 'Daily Planner' },
        ]}
        onBack={onBack}
      />

      {rulesBlocked && (
        <div className="rounded-xl border border-[#FF6A00]/60 bg-[#FF6A00]/10 px-4 py-3 text-[13px] text-[#292723] dark:text-[#F5F0E6]">
          <span className="font-semibold">Local workspace cache active:</span> Cloud rules for Planner collections have not been published to <code className="font-mono">trygradly</code> yet. Changes save locally on this device right now and will sync to Firestore once rules are published.
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            {tab === 'review'
              ? 'Daily Review'
              : tab === 'history'
              ? 'Review & Completion Log'
              : 'Daily Planner'}
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1 tabular-nums">
            {formatShortDate(plannerDate)} · {plannerTasks.filter((t) => t.status === 'completed').length}/
            {plannerTasks.length} planned done · {formatMinutes(plannerLoggedMinutes)} logged
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateRoute('tasks')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl whitespace-nowrap shrink-0"
          >
            Tasks Board
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('calendar', { date: plannerDate, view: 'day' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl whitespace-nowrap shrink-0"
          >
            <Calendar className="w-4 h-4 text-[#FF6A00]" />
            Calendar
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('sessions')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl whitespace-nowrap shrink-0"
          >
            <Clock className="w-4 h-4 text-[#FF6A00]" />
            Study Timer
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#DDD4C3] dark:border-[#2F2C27]">
        {(
          [
            { id: 'planner', label: 'Day Plan', icon: Calendar },
            {
              id: 'review',
              label: `End-of-Day Review${reviewUnfinishedTasks.length > 0 ? ` (${reviewUnfinishedTasks.length})` : ''}`,
              icon: Sparkles,
            },
            { id: 'history', label: `Review History (${dailyReviews.length})`, icon: History },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-[14px] font-semibold border-b-2 whitespace-nowrap transition-colors ${
                active
                  ? 'border-[#FF6A00] text-[#292723] dark:text-[#F5F0E6]'
                  : 'border-transparent text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: DAY PLAN */}
      {tab === 'planner' && (
        <div className="space-y-5">
          {/* Date Bar */}
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPlannerDate(addDaysToDateKey(plannerDate, -1))}
                aria-label="Previous day"
                className="p-2 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="date"
                value={plannerDate}
                onChange={(e) => e.target.value && setPlannerDate(e.target.value)}
                className="px-3 py-1.5 text-[14px] font-semibold bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl tabular-nums"
              />
              <button
                type="button"
                onClick={() => setPlannerDate(addDaysToDateKey(plannerDate, 1))}
                aria-label="Next day"
                className="p-2 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {plannerDate !== todayKey && (
                <button
                  type="button"
                  onClick={() => setPlannerDate(todayKey)}
                  className="px-3 py-1.5 text-[13px] font-semibold text-[#FF6A00] hover:underline"
                >
                  Today
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
              <span>Est. plan: {formatMinutes(plannedTotalMins)}</span>
              <span>Logged: {formatMinutes(plannerLoggedMinutes)}</span>
              <button
                type="button"
                onClick={() => setTab('review')}
                className="px-3 py-1.5 text-[13px] font-semibold bg-[#292723] dark:bg-[#F5F0E6] text-[#F5F0E6] dark:text-[#292723] rounded-xl whitespace-nowrap"
              >
                Open End-of-Day Review
              </button>
            </div>
          </div>

          {/* Daily Focus Goal */}
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-[12px] font-semibold text-[#665F54] dark:text-[#A9A193] mb-1">
                Main focus goal for {formatShortDate(plannerDate)}
              </label>
              <input
                type="text"
                maxLength={300}
                value={intention}
                onChange={(e) => setIntention(e.target.value)}
                placeholder="e.g. Finish Optics problem set and revise Electrostatics formulas"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#665F54] dark:text-[#A9A193] mb-1">
                Target study hours
              </label>
              <input
                type="number"
                min={0}
                max={24}
                step={0.5}
                value={targetHours}
                onChange={(e) => setTargetHours(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <button
              type="button"
              disabled={reviewSaving}
              onClick={() => handleSavePlannerAndReview(false)}
              className="px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl"
            >
              {reviewSaving ? 'Saving…' : 'Save Day Goal'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Planned Tasks Column */}
            <div className="lg:col-span-7 space-y-4">
              <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-[18px] font-semibold">
                    Planned Tasks ({plannerTasks.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setQuickAddOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#FF6A00] hover:underline"
                  >
                    <Plus className="w-4 h-4" />
                    Add for {formatShortDate(plannerDate)}
                  </button>
                </div>

                {quickAddOpen && (
                  <form
                    onSubmit={handleQuickAddPlanned}
                    className="rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] p-3 grid grid-cols-1 sm:grid-cols-6 gap-2 items-center"
                  >
                    <input
                      type="text"
                      required
                      maxLength={160}
                      value={quickTitle}
                      onChange={(e) => setQuickTitle(e.target.value)}
                      placeholder="Task title…"
                      className="sm:col-span-3 px-3 py-1.5 text-[14px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                    />
                    <select
                      value={quickSubjectId}
                      onChange={(e) => setQuickSubjectId(e.target.value)}
                      className="sm:col-span-2 px-2.5 py-1.5 text-[13px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                    >
                      <option value="">General</option>
                      {activeSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={5}
                        max={600}
                        value={quickEst}
                        onChange={(e) => setQuickEst(e.target.value)}
                        title="Estimated minutes"
                        className="w-16 px-2 py-1.5 text-[13px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
                      />
                      <button
                        type="submit"
                        disabled={quickBusy}
                        className="px-3 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg shrink-0"
                      >
                        Add
                      </button>
                    </div>
                  </form>
                )}

                {plannerTasks.length === 0 ? (
                  <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] py-4">
                    No tasks scheduled for {formatShortDate(plannerDate)}. Add a task above or pull from your backlog on the right.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                    {plannerTasks.map((t) => {
                      const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
                      const ch = t.chapterId ? chapterMap.get(t.chapterId) : undefined;
                      return (
                        <li key={t.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={t.status === 'completed'}
                              aria-label={t.status === 'completed' ? `Reopen ${t.title}` : `Complete ${t.title}`}
                              onClick={() =>
                                onUpdateTask(t.id, {
                                  status: t.status === 'completed' ? 'todo' : 'completed',
                                  completedAt:
                                    t.status === 'completed' ? '' : new Date().toISOString(),
                                })
                              }
                              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                t.status === 'completed'
                                  ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                  : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                              }`}
                            >
                              {t.status === 'completed' && <Check className="w-3.5 h-3.5" />}
                            </button>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onNavigateRoute('tasks', { taskId: t.id })}
                                className={`font-semibold text-left hover:text-[#FF6A00] block truncate max-w-full ${
                                  t.status === 'completed'
                                    ? 'line-through text-[#665F54] dark:text-[#A9A193]'
                                    : ''
                                }`}
                              >
                                {t.title}
                              </button>
                              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums truncate">
                                {subj?.name ?? 'General'}
                                {ch ? ` · ${ch.title}` : ''}
                                {t.estimatedMinutes ? ` · ${t.estimatedMinutes}m` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {t.status !== 'completed' && (
                              <button
                                type="button"
                                onClick={() => onStartTaskSession(t)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
                              >
                                <Play className="w-3 h-3" />
                                Start
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onUpdateTask(t.id, { plannedDate: '' })}
                              title="Unschedule from this day"
                              aria-label={`Unschedule ${t.title}`}
                              className="p-1 text-[#665F54] hover:text-[#FF6A00]"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Schedule & Deadlines on this date */}
              <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-[18px] font-semibold">
                    Timetable Blocks, Deadlines &amp; Tests ({plannerSchedule.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigateRoute('calendar', { date: plannerDate, view: 'day' })}
                    className="text-[13px] font-semibold text-[#FF6A00] hover:underline"
                  >
                    Open in Calendar
                  </button>
                </div>

                {plannerSchedule.length === 0 ? (
                  <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                    No scheduled blocks, tests, or chapter deadlines on {formatShortDate(plannerDate)}.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                    {plannerSchedule.map((item) => {
                      const subj = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
                      const ch = item.chapterId ? chapterMap.get(item.chapterId) : undefined;
                      return (
                        <li key={item.key} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium truncate">
                              {item.allDay
                                ? 'All day'
                                : `${item.startTime}${item.endTime ? `–${item.endTime}` : ''}`}{' '}
                              · {item.title}
                            </p>
                            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                              {item.kind.replace('_', ' ')}
                              {subj ? ` · ${subj.name}` : ''}
                              {ch ? ` · ${ch.title}` : ''}
                            </p>
                          </div>
                          {ch && (
                            <button
                              type="button"
                              onClick={() => onOpenChapter(ch)}
                              className="text-[12px] font-semibold text-[#FF6A00] hover:underline shrink-0"
                            >
                              Chapter
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            {/* Backlog Pull Column */}
            <div className="lg:col-span-5">
              <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-[18px] font-semibold">
                    Assign from Tasks ({backlogTasks.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigateRoute('tasks')}
                    className="text-[13px] font-semibold text-[#FF6A00] hover:underline"
                  >
                    Open Tasks
                  </button>
                </div>

                {backlogTasks.length === 0 ? (
                  <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                    All open tasks are already planned for {formatShortDate(plannerDate)}.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] max-h-[520px] overflow-y-auto">
                    {backlogTasks.slice(0, 25).map((t) => {
                      const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
                      return (
                        <li key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[14px] font-medium truncate">{t.title}</p>
                            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] truncate tabular-nums">
                              {subj?.name ?? 'General'} · {t.priority}
                              {t.dueDate ? ` · Due ${formatShortDate(t.dueDate)}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onUpdateTask(t.id, { plannedDate: plannerDate })}
                            className="px-2.5 py-1 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg shrink-0"
                          >
                            + Plan
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: END-OF-DAY REVIEW */}
      {tab === 'review' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[18px] font-semibold">
                End-of-Day Review · {formatShortDate(plannerDate)}
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                Gradly never moves or deletes unfinished tasks automatically. Choose what happens to each unfinished item below.
              </p>
            </div>
            <input
              type="date"
              value={plannerDate}
              onChange={(e) => e.target.value && setPlannerDate(e.target.value)}
              className="px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl tabular-nums shrink-0"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl p-5 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]">
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                Completed on {formatShortDate(plannerDate)}
              </p>
              <p className="font-display text-3xl font-bold tabular-nums mt-1">
                {reviewCompletedOnDate.length}
              </p>
            </div>
            <div className="rounded-2xl p-5 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]">
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Unfinished needing decision</p>
              <p className="font-display text-3xl font-bold tabular-nums mt-1 text-[#FF6A00]">
                {reviewUnfinishedTasks.length}
              </p>
            </div>
            <div className="rounded-2xl p-5 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]">
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Study time logged</p>
              <p className="font-display text-3xl font-bold tabular-nums mt-1">
                {formatMinutes(plannerLoggedMinutes)}
              </p>
            </div>
          </div>

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-[17px] font-semibold">
              Unfinished Tasks Awaiting Your Choice ({reviewUnfinishedTasks.length})
            </h3>
            {reviewUnfinishedTasks.length === 0 ? (
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193]">
                All planned and due tasks through {formatShortDate(plannerDate)} are handled.
              </p>
            ) : (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {reviewUnfinishedTasks.map((t) => {
                  const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
                  const pickDate = customRescheduleMap[t.id] || tomorrowKey;
                  return (
                    <li
                      key={t.id}
                      className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[15px]">{t.title}</p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                          {subj?.name ?? 'General'} · {t.priority}
                          {t.plannedDate ? ` · Planned ${formatShortDate(t.plannedDate)}` : ''}
                          {t.dueDate ? ` · Due ${formatShortDate(t.dueDate)}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleExplicitReviewAction(t, 'mark_completed')}
                          className="px-2.5 py-1.5 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
                        >
                          Done
                        </button>
                        {t.plannedDate !== todayKey && (
                          <button
                            type="button"
                            onClick={() => handleExplicitReviewAction(t, 'carry_today')}
                            className="px-2.5 py-1.5 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg"
                          >
                            Move to Today
                          </button>
                        )}
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="date"
                            value={pickDate}
                            onChange={(e) =>
                              setCustomRescheduleMap((prev) => ({
                                ...prev,
                                [t.id]: e.target.value,
                              }))
                            }
                            className="px-2 py-1 text-[12px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => handleExplicitReviewAction(t, 'reschedule', pickDate)}
                            className="px-2.5 py-1.5 text-[12px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg"
                          >
                            Reschedule
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleExplicitReviewAction(t, 'keep_overdue')}
                          className="px-2.5 py-1.5 text-[12px] text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded-lg"
                        >
                          Keep Overdue
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExplicitReviewAction(t, 'archive')}
                          className="px-2.5 py-1.5 text-[12px] text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] rounded-lg"
                        >
                          Archive
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-[17px] font-semibold">Reflection &amp; Sign-off</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Study energy / mood
                </label>
                <select
                  value={mood}
                  onChange={(e) => setMood(e.target.value as DailyEnergyMood)}
                  className={inputClass}
                >
                  <option value="">Not recorded</option>
                  <option value="focused">Focused</option>
                  <option value="steady">Steady</option>
                  <option value="tired">Tired</option>
                  <option value="overwhelmed">Overwhelmed</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  What went well, blockers, or adjustments for tomorrow
                </label>
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={reflection}
                  onChange={(e) => setReflection(e.target.value)}
                  placeholder="Write a brief honest reflection…"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                {existingReview?.reviewed
                  ? `Daily review saved for ${formatShortDate(plannerDate)}.`
                  : 'Save your review once you finish reviewing tasks.'}
              </span>
              <button
                type="button"
                disabled={reviewSaving}
                onClick={() => handleSavePlannerAndReview(true)}
                className="px-5 py-2 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl"
              >
                {reviewSaving ? 'Saving…' : 'Complete Daily Review'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: REVIEW HISTORY */}
      {tab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-[18px] font-semibold">
              Daily Review Log ({dailyReviews.length})
            </h2>
            {dailyReviews.length === 0 ? (
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193]">
                Saved daily goals, reflections, and unfinished-task decisions appear here.
              </p>
            ) : (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {dailyReviews
                  .slice()
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((rev) => (
                    <li key={rev.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPlannerDate(rev.date);
                            setTab('review');
                          }}
                          className="font-semibold hover:text-[#FF6A00]"
                        >
                          {formatShortDate(rev.date)}
                        </button>
                        <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                          {rev.completedTaskIds.length} done · {rev.decisions.length} decisions
                          {rev.mood ? ` · ${rev.mood}` : ''}
                        </span>
                      </div>
                      {rev.intention && (
                        <p className="text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6]">
                          Goal: {rev.intention}
                        </p>
                      )}
                      {rev.reflection && (
                        <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                          {rev.reflection}
                        </p>
                      )}
                    </li>
                  ))}
              </ul>
            )}
          </section>

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-[18px] font-semibold">
              Recently Completed Tasks ({completedHistory.length})
            </h2>
            {completedHistory.length === 0 ? (
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193]">
                No completed tasks recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {completedHistory.slice(0, 25).map((t) => {
                  const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
                  return (
                    <li key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{t.title}</p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                          {subj?.name ?? 'General'}
                          {t.completedAt ? ` · Completed ${t.completedAt.slice(0, 10)}` : ''}
                          {t.actualMinutes ? ` · ${t.actualMinutes}m logged` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateTask(t.id, { status: 'todo', completedAt: '' })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reopen
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
