import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Calendar,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  History,
  ListChecks,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { Chapter, ChapterPriority, Subject, Topic, Workspace } from '../types/kmax';
import {
  TASK_CATEGORIES,
  type DailyEnergyMood,
  type DailyReviewDecision,
  type DailyReviewDecisionAction,
  type DailyReviewRecord,
  type ScheduleEventRecord,
  type StudySessionRecord,
  type StudyTaskCategory,
  type StudyTaskRecord,
  type StudyTaskStatus,
  type StudyTaskSubtask,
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
import { ConfirmDialog } from './ConfirmDialog';

type TasksPlannerTab = 'tasks' | 'planner' | 'review' | 'history';

interface TasksPlannerViewProps {
  mode: 'tasks' | 'planner';
  workspace: Workspace;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  tasks: StudyTaskRecord[];
  dailyReviews: DailyReviewRecord[];
  scheduleEvents: ScheduleEventRecord[];
  studySessions: StudySessionRecord[];
  rulesBlocked?: boolean;
  initialTab?: string;
  initialDate?: string;
  initialTaskId?: string;
  initialSubjectId?: string;
  initialChapterId?: string;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onStartTaskSession: (task: StudyTaskRecord) => void;
  onCreateTask: (input: CreateStudyTaskInput) => Promise<void>;
  onUpdateTask: (
    taskId: string,
    updates: Partial<Omit<StudyTaskRecord, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt'>>
  ) => Promise<void>;
  onBulkUpdateTasks: (
    items: StudyTaskRecord[],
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
    label: string
  ) => Promise<void>;
  onDeleteTask: (task: StudyTaskRecord) => Promise<void>;
  onBulkDeleteTasks: (items: StudyTaskRecord[]) => Promise<void>;
  onSaveDailyReview: (input: {
    date: string;
    intention: string;
    targetHours: number;
    reflection: string;
    mood: DailyEnergyMood;
    reviewed: boolean;
    completedTaskIds: string[];
    unfinishedTaskIds: string[];
    decisions: DailyReviewDecision[];
  }, existingCreatedAt?: DailyReviewRecord['createdAt']) => Promise<void>;
}

const PRIORITY_RANK: Record<ChapterPriority, number> = {
  Critical: 0,
  High: 1,
  Normal: 2,
  Low: 3,
};

function priorityStyle(priority: ChapterPriority): string {
  switch (priority) {
    case 'Critical':
      return 'bg-[#FF6A00] text-[#292723]';
    case 'High':
      return 'bg-[#292723] text-[#F5F0E6] dark:bg-[#F5F0E6] dark:text-[#292723]';
    case 'Normal':
      return 'bg-[#EAE2D3] text-[#292723] dark:bg-[#24221E] dark:text-[#F5F0E6]';
    case 'Low':
      return 'bg-transparent border border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193]';
  }
}

export function TasksPlannerView({
  mode,
  workspace,
  subjects,
  chapters,
  topics,
  tasks,
  dailyReviews,
  scheduleEvents,
  studySessions,
  rulesBlocked = false,
  initialTab,
  initialDate,
  initialTaskId,
  initialSubjectId = 'all',
  initialChapterId = 'all',
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onStartTaskSession,
  onCreateTask,
  onUpdateTask,
  onBulkUpdateTasks,
  onDeleteTask,
  onBulkDeleteTasks,
  onSaveDailyReview,
}: TasksPlannerViewProps) {
  const todayKey = getLocalDateKey();
  const tomorrowKey = addDaysToDateKey(todayKey, 1);

  const resolvedDefaultTab: TasksPlannerTab =
    initialTab === 'review' || initialTab === 'history' || initialTab === 'planner' || initialTab === 'tasks'
      ? initialTab
      : mode === 'planner'
      ? 'planner'
      : 'tasks';

  const [tab, setTab] = useState<TasksPlannerTab>(resolvedDefaultTab);
  useEffect(() => {
    if (
      initialTab === 'review' ||
      initialTab === 'history' ||
      initialTab === 'planner' ||
      initialTab === 'tasks'
    ) {
      setTab(initialTab);
    } else {
      setTab(mode === 'planner' ? 'planner' : 'tasks');
    }
  }, [mode, initialTab]);

  // Filters
  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'open' | 'all' | StudyTaskStatus>('open');
  const [categoryFilter, setCategoryFilter] = useState<'all' | StudyTaskCategory>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | ChapterPriority>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubjectId || 'all');
  const [chapterFilter, setChapterFilter] = useState<string>(initialChapterId || 'all');
  const [dateBucket, setDateBucket] = useState<'all' | 'overdue' | 'today' | 'upcoming' | 'unscheduled'>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<'priority' | 'dueDate' | 'plannedDate' | 'estimate' | 'recent'>('priority');

  useEffect(() => {
    if (initialSubjectId) setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);
  useEffect(() => {
    if (initialChapterId) setChapterFilter(initialChapterId);
  }, [initialChapterId]);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDate, setBulkDate] = useState(todayKey);
  const [bulkActionBusy, setBulkActionBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StudyTaskRecord | null>(null);

  // Task Modal (Create / Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<StudyTaskRecord | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCategory, setFormCategory] = useState<StudyTaskCategory>('study');
  const [formStatus, setFormStatus] = useState<StudyTaskStatus>('todo');
  const [formPriority, setFormPriority] = useState<ChapterPriority>('Normal');
  const [formDueDate, setFormDueDate] = useState('');
  const [formDueTime, setFormDueTime] = useState('');
  const [formPlannedDate, setFormPlannedDate] = useState('');
  const [formEstimated, setFormEstimated] = useState('45');
  const [formActual, setFormActual] = useState('0');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formChapterId, setFormChapterId] = useState('');
  const [formTopicId, setFormTopicId] = useState('');
  const [formTags, setFormTags] = useState('');
  const [formSubtasks, setFormSubtasks] = useState<StudyTaskSubtask[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);

  // Daily Planner & Review state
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

  useEffect(() => {
    setIntention(existingReview?.intention ?? '');
    setTargetHours(String(existingReview?.targetHours ?? workspace.dailyStudyHours ?? 4));
    setReflection(existingReview?.reflection ?? '');
    setMood(existingReview?.mood ?? '');
    setSessionDecisions([]);
  }, [plannerDate, existingReview?.id, workspace.dailyStudyHours]);

  // Open task editor directly if route ?taskId=... is supplied
  useEffect(() => {
    if (!initialTaskId) return;
    const found = tasks.find((t) => t.id === initialTaskId);
    if (found) {
      openEditTask(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTaskId]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );

  const formChapters = useMemo(
    () =>
      chapters
        .filter((c) => !c.archived && (!formSubjectId || c.subjectId === formSubjectId))
        .sort((a, b) => a.order - b.order),
    [chapters, formSubjectId]
  );

  const formTopics = useMemo(
    () =>
      formChapterId
        ? topics.filter((t) => !t.archived && t.chapterId === formChapterId).sort((a, b) => a.order - b.order)
        : [],
    [topics, formChapterId]
  );

  const openNewTask = (defaults?: {
    plannedDate?: string;
    dueDate?: string;
    subjectId?: string;
    chapterId?: string;
    category?: StudyTaskCategory;
  }) => {
    setEditingTask(null);
    setFormTitle('');
    setFormDesc('');
    setFormCategory(defaults?.category ?? 'study');
    setFormStatus('todo');
    setFormPriority('Normal');
    setFormDueDate(defaults?.dueDate ?? '');
    setFormDueTime('');
    setFormPlannedDate(defaults?.plannedDate ?? (tab === 'planner' ? plannerDate : ''));
    setFormEstimated('45');
    setFormActual('0');
    setFormSubjectId(
      defaults?.subjectId ?? (subjectFilter !== 'all' ? subjectFilter : '')
    );
    setFormChapterId(
      defaults?.chapterId ?? (chapterFilter !== 'all' ? chapterFilter : '')
    );
    setFormTopicId('');
    setFormTags('');
    setFormSubtasks([]);
    setNewSubtaskTitle('');
    setFormError(null);
    setModalOpen(true);
  };

  function openEditTask(t: StudyTaskRecord) {
    setEditingTask(t);
    setFormTitle(t.title);
    setFormDesc(t.description);
    setFormCategory(t.category);
    setFormStatus(t.status);
    setFormPriority(t.priority);
    setFormDueDate(t.dueDate);
    setFormDueTime(t.dueTime);
    setFormPlannedDate(t.plannedDate);
    setFormEstimated(String(t.estimatedMinutes || 0));
    setFormActual(String(t.actualMinutes || 0));
    setFormSubjectId(t.subjectId || '');
    setFormChapterId(t.chapterId || '');
    setFormTopicId(t.topicId || '');
    setFormTags((t.tags || []).join(', '));
    setFormSubtasks(t.subtasks || []);
    setNewSubtaskTitle('');
    setFormError(null);
    setModalOpen(true);
  }

  const handleSubmitTaskForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formTitle.trim()) {
      setFormError('Task title is required.');
      return;
    }
    const est = Number(formEstimated) || 0;
    const act = Number(formActual) || 0;
    const cleanTags = formTags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setFormBusy(true);
    try {
      if (editingTask) {
        await onUpdateTask(editingTask.id, {
          title: formTitle.trim(),
          description: formDesc.trim(),
          category: formCategory,
          status: formStatus,
          priority: formPriority,
          dueDate: formDueDate,
          dueTime: formDueTime,
          plannedDate: formPlannedDate,
          estimatedMinutes: est,
          actualMinutes: act,
          subjectId: formSubjectId,
          chapterId: formChapterId,
          topicId: formTopicId,
          tags: cleanTags,
          subtasks: formSubtasks,
          completedAt:
            formStatus === 'completed'
              ? editingTask.completedAt || new Date().toISOString()
              : '',
        });
      } else {
        await onCreateTask({
          title: formTitle.trim(),
          description: formDesc.trim(),
          category: formCategory,
          status: formStatus,
          priority: formPriority,
          dueDate: formDueDate,
          dueTime: formDueTime,
          plannedDate: formPlannedDate,
          estimatedMinutes: est,
          subjectId: formSubjectId,
          chapterId: formChapterId,
          topicId: formTopicId,
          tags: cleanTags,
          subtasks: formSubtasks,
          order: tasks.length,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save task.');
    } finally {
      setFormBusy(false);
    }
  };

  // Filtered Tasks
  const filteredTasks = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (!showArchived && t.archived) return false;
        if (showArchived && !t.archived) return false;
        if (statusFilter === 'open' && t.status === 'completed') return false;
        if (statusFilter !== 'open' && statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (subjectFilter !== 'all' && t.subjectId !== subjectFilter) return false;
        if (chapterFilter !== 'all' && t.chapterId !== chapterFilter) return false;

        if (dateBucket === 'overdue') {
          const isOverdue =
            t.status !== 'completed' &&
            ((t.dueDate && t.dueDate < todayKey) || (t.plannedDate && t.plannedDate < todayKey));
          if (!isOverdue) return false;
        } else if (dateBucket === 'today') {
          if (t.plannedDate !== todayKey && t.dueDate !== todayKey) return false;
        } else if (dateBucket === 'upcoming') {
          const isUpcoming =
            (t.plannedDate && t.plannedDate > todayKey) || (t.dueDate && t.dueDate > todayKey);
          if (!isUpcoming) return false;
        } else if (dateBucket === 'unscheduled') {
          if (t.plannedDate || t.dueDate) return false;
        }

        if (q) {
          const subjName = subjectMap.get(t.subjectId)?.name ?? '';
          const chTitle = chapterMap.get(t.chapterId)?.title ?? '';
          const hay = `${t.title} ${t.description} ${subjName} ${chTitle} ${t.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'priority') {
          return (
            PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
            (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99') ||
            a.order - b.order
          );
        }
        if (sortBy === 'dueDate') {
          return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
        }
        if (sortBy === 'plannedDate') {
          return (a.plannedDate || '9999-99-99').localeCompare(b.plannedDate || '9999-99-99');
        }
        if (sortBy === 'estimate') {
          return (b.estimatedMinutes || 0) - (a.estimatedMinutes || 0);
        }
        return b.order - a.order;
      });
  }, [
    tasks,
    showArchived,
    statusFilter,
    categoryFilter,
    priorityFilter,
    subjectFilter,
    chapterFilter,
    dateBucket,
    searchQ,
    sortBy,
    todayKey,
    subjectMap,
    chapterMap,
  ]);

  // Task KPI summary counts
  const kpi = useMemo(() => {
    const active = tasks.filter((t) => !t.archived);
    const open = active.filter((t) => t.status !== 'completed');
    const overdue = open.filter(
      (t) => (t.dueDate && t.dueDate < todayKey) || (t.plannedDate && t.plannedDate < todayKey)
    );
    const plannedToday = active.filter((t) => t.plannedDate === todayKey || t.dueDate === todayKey);
    const completed = active.filter((t) => t.status === 'completed');
    return {
      totalOpen: open.length,
      overdue: overdue.length,
      plannedToday: plannedToday.length,
      completed: completed.length,
    };
  }, [tasks, todayKey]);

  // Daily Planner computed lists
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

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedTasks = useMemo(
    () => filteredTasks.filter((t) => selectedIds.has(t.id)),
    [filteredTasks, selectedIds]
  );

  const handleBulkAction = async (
    updates: Parameters<typeof onBulkUpdateTasks>[1],
    label: string
  ) => {
    if (selectedTasks.length === 0) return;
    setBulkActionBusy(true);
    try {
      await onBulkUpdateTasks(selectedTasks, updates, label);
      setSelectedIds(new Set());
    } finally {
      setBulkActionBusy(false);
    }
  };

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

  const inputClass =
    'w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]';

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigateRoute('home') },
          { label: tab === 'planner' || tab === 'review' ? 'Daily Planner' : 'Tasks' },
        ]}
        onBack={onBack}
      />

      {rulesBlocked && (
        <div className="rounded-xl border border-[#FF6A00]/60 bg-[#FF6A00]/10 px-4 py-3 text-[13px] text-[#292723] dark:text-[#F5F0E6]">
          <span className="font-semibold">Local workspace cache active:</span> Cloud rules for Tasks/Planner collections have not been published to <code className="font-mono">trygradly</code> yet. Changes save locally on this device right now and will sync to Firestore once rules are published.
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            {tab === 'planner'
              ? 'Daily Planner'
              : tab === 'review'
              ? 'Daily Review'
              : tab === 'history'
              ? 'Task & Review History'
              : 'Tasks & Daily Planner'}
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1 tabular-nums">
            {kpi.totalOpen} open · {kpi.overdue} overdue · {kpi.plannedToday} for today ·{' '}
            {kpi.completed} completed
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateRoute('calendar')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
          >
            <Calendar className="w-4 h-4 text-[#FF6A00]" />
            Calendar
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('sessions')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
          >
            <Clock className="w-4 h-4 text-[#FF6A00]" />
            Study Timer
          </button>
          <button
            type="button"
            onClick={() => openNewTask()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            New Task
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#DDD4C3] dark:border-[#2F2C27]">
        {(
          [
            { id: 'tasks', label: `All Tasks (${kpi.totalOpen})`, icon: ListChecks },
            { id: 'planner', label: 'Daily Planner', icon: Calendar },
            {
              id: 'review',
              label: `Daily Review${reviewUnfinishedTasks.length > 0 ? ` (${reviewUnfinishedTasks.length})` : ''}`,
              icon: Sparkles,
            },
            { id: 'history', label: `History (${completedHistory.length})`, icon: History },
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

      {/* =================================================================== */}
      {/* TAB 1: ALL TASKS (Filters, Bulk Updates, Single Actions, Subtasks) */}
      {/* =================================================================== */}
      {tab === 'tasks' && (
        <div className="space-y-4">
          {/* Quick Status Buckets */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Due / Planned Today', count: kpi.plannedToday, bucket: 'today' as const },
              { label: 'Overdue Tasks', count: kpi.overdue, bucket: 'overdue' as const },
              { label: 'All Open Tasks', count: kpi.totalOpen, bucket: 'all' as const },
              { label: 'Completed', count: kpi.completed, bucket: 'completed' as const },
            ].map((card) => (
              <button
                key={card.label}
                type="button"
                onClick={() => {
                  if (card.bucket === 'completed') {
                    setStatusFilter('completed');
                    setDateBucket('all');
                  } else {
                    setStatusFilter('open');
                    setDateBucket(card.bucket);
                  }
                }}
                className="text-left rounded-2xl p-4 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] transition-colors"
              >
                <p className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193]">{card.label}</p>
                <p className="font-display text-[26px] font-bold tabular-nums mt-1 text-[#292723] dark:text-[#F5F0E6]">
                  {card.count}
                </p>
              </button>
            ))}
          </div>

          {/* Filters Bar */}
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search tasks, chapters, or tags…"
                  className="w-full pl-9 pr-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:border-[#FF6A00]"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                aria-label="Filter by status"
                className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              >
                <option value="open">Open (To do + In progress)</option>
                <option value="todo">To do</option>
                <option value="in_progress">In progress</option>
                <option value="completed">Completed</option>
                <option value="all">All statuses</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as typeof categoryFilter)}
                aria-label="Filter by category"
                className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              >
                <option value="all">All categories</option>
                {TASK_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as typeof priorityFilter)}
                aria-label="Filter by priority"
                className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              >
                <option value="all">All priorities</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Normal">Normal</option>
                <option value="Low">Low</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
              <Filter className="w-3.5 h-3.5 text-[#665F54] dark:text-[#A9A193]" />
              <select
                value={subjectFilter}
                onChange={(e) => {
                  setSubjectFilter(e.target.value);
                  setChapterFilter('all');
                }}
                aria-label="Filter by subject"
                className="px-3 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              >
                <option value="all">All subjects</option>
                {activeSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                value={dateBucket}
                onChange={(e) => setDateBucket(e.target.value as typeof dateBucket)}
                aria-label="Filter by schedule"
                className="px-3 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              >
                <option value="all">Any date</option>
                <option value="overdue">Overdue</option>
                <option value="today">Today</option>
                <option value="upcoming">Upcoming</option>
                <option value="unscheduled">Unscheduled</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort tasks"
                className="px-3 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              >
                <option value="priority">Sort: Priority &amp; Due</option>
                <option value="dueDate">Sort: Due date</option>
                <option value="plannedDate">Sort: Planned date</option>
                <option value="estimate">Sort: Est. duration</option>
                <option value="recent">Sort: Newest added</option>
              </select>

              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className={`px-3 py-1.5 rounded-xl border font-medium transition-colors ${
                  showArchived
                    ? 'border-[#FF6A00] bg-[#FF6A00]/15 text-[#FF6A00]'
                    : 'border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193]'
                }`}
              >
                {showArchived ? 'Showing Archived' : 'Show Archived'}
              </button>

              {(searchQ ||
                statusFilter !== 'open' ||
                categoryFilter !== 'all' ||
                priorityFilter !== 'all' ||
                subjectFilter !== 'all' ||
                chapterFilter !== 'all' ||
                dateBucket !== 'all' ||
                showArchived) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQ('');
                    setStatusFilter('open');
                    setCategoryFilter('all');
                    setPriorityFilter('all');
                    setSubjectFilter('all');
                    setChapterFilter('all');
                    setDateBucket('all');
                    setShowArchived(false);
                  }}
                  className="text-[12px] font-semibold text-[#FF6A00] hover:underline ml-auto"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {/* Bulk Action Bar */}
          {selectedIds.size > 0 && (
            <div className="bg-[#292723] dark:bg-[#191815] text-[#F5F0E6] border border-[#FF6A00] rounded-2xl p-3.5 flex flex-wrap items-center gap-2.5">
              <span className="text-[13px] font-semibold tabular-nums px-1">
                {selectedTasks.length} selected
              </span>

              <button
                type="button"
                disabled={bulkActionBusy}
                onClick={() =>
                  handleBulkAction({ status: 'completed' }, `Completed ${selectedTasks.length} tasks`)
                }
                className="px-3 py-1.5 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
              >
                Mark Done
              </button>

              <button
                type="button"
                disabled={bulkActionBusy}
                onClick={() =>
                  handleBulkAction({ status: 'todo' }, `Reopened ${selectedTasks.length} tasks`)
                }
                className="px-3 py-1.5 text-[12px] font-medium bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20 rounded-lg"
              >
                Reopen
              </button>

              <div className="inline-flex items-center gap-1.5">
                <input
                  type="date"
                  value={bulkDate}
                  onChange={(e) => setBulkDate(e.target.value)}
                  className="px-2 py-1 text-[12px] bg-[#10100E] border border-[#2F2C27] rounded-lg text-[#F5F0E6]"
                />
                <button
                  type="button"
                  disabled={bulkActionBusy || !bulkDate}
                  onClick={() =>
                    handleBulkAction(
                      { plannedDate: bulkDate },
                      `Planned ${selectedTasks.length} tasks for ${bulkDate}`
                    )
                  }
                  className="px-2.5 py-1 text-[12px] font-medium bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20 rounded-lg"
                >
                  Assign Plan Date
                </button>
              </div>

              <select
                defaultValue=""
                disabled={bulkActionBusy}
                onChange={(e) => {
                  const val = e.target.value as StudyTaskCategory;
                  if (!val) return;
                  handleBulkAction({ category: val }, `Updated category for ${selectedTasks.length} tasks`);
                  e.target.value = '';
                }}
                aria-label="Bulk set category"
                className="px-2.5 py-1 text-[12px] bg-[#10100E] border border-[#2F2C27] rounded-lg text-[#F5F0E6]"
              >
                <option value="">Set Category…</option>
                {TASK_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>

              <select
                defaultValue=""
                disabled={bulkActionBusy}
                onChange={(e) => {
                  const val = e.target.value as ChapterPriority;
                  if (!val) return;
                  handleBulkAction({ priority: val }, `Set priority ${val} for ${selectedTasks.length} tasks`);
                  e.target.value = '';
                }}
                aria-label="Bulk set priority"
                className="px-2.5 py-1 text-[12px] bg-[#10100E] border border-[#2F2C27] rounded-lg text-[#F5F0E6]"
              >
                <option value="">Set Priority…</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Normal">Normal</option>
                <option value="Low">Low</option>
              </select>

              <button
                type="button"
                disabled={bulkActionBusy}
                onClick={() =>
                  handleBulkAction(
                    { archived: !showArchived },
                    `${showArchived ? 'Restored' : 'Archived'} ${selectedTasks.length} tasks`
                  )
                }
                className="px-2.5 py-1 text-[12px] font-medium bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20 rounded-lg"
              >
                {showArchived ? 'Restore' : 'Archive'}
              </button>

              <button
                type="button"
                disabled={bulkActionBusy}
                onClick={() => setConfirmBulkDelete(true)}
                className="px-2.5 py-1 text-[12px] font-medium text-[#FF6A00] hover:bg-[#FF6A00]/15 rounded-lg"
              >
                Delete
              </button>

              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="ml-auto text-[12px] text-[#A9A193] hover:text-[#F5F0E6]"
              >
                Clear
              </button>
            </div>
          )}

          {/* Task List */}
          {filteredTasks.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
              <p className="font-display text-[18px] font-semibold">No matching tasks</p>
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] max-w-md mx-auto">
                Create a study task linked to any chapter or subject, set an estimated time, and track it inside your daily planner or focus timer.
              </p>
              <button
                type="button"
                onClick={() => openNewTask()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
              >
                <Plus className="w-4 h-4" />
                Add Task
              </button>
            </div>
          ) : (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#DDD4C3] dark:border-[#2F2C27] flex items-center justify-between text-[12px] text-[#665F54] dark:text-[#A9A193]">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedIds.size === filteredTasks.length) setSelectedIds(new Set());
                    else setSelectedIds(new Set(filteredTasks.map((t) => t.id)));
                  }}
                  className="inline-flex items-center gap-2 font-medium hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                >
                  {selectedIds.size === filteredTasks.length && filteredTasks.length > 0 ? (
                    <CheckSquare className="w-4 h-4 text-[#FF6A00]" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                  Select all ({filteredTasks.length})
                </button>
                <span className="tabular-nums">
                  Est. total: {formatMinutes(filteredTasks.reduce((a, t) => a + (t.estimatedMinutes || 0), 0))}
                </span>
              </div>

              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {filteredTasks.map((t) => {
                  const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
                  const ch = t.chapterId ? chapterMap.get(t.chapterId) : undefined;
                  const top = t.topicId ? topicMap.get(t.topicId) : undefined;
                  const catDef = TASK_CATEGORIES.find((c) => c.value === t.category);
                  const isOverdue =
                    t.status !== 'completed' &&
                    ((t.dueDate && t.dueDate < todayKey) ||
                      (t.plannedDate && t.plannedDate < todayKey));
                  const doneSubtasks = (t.subtasks || []).filter((s) => s.completed).length;

                  return (
                    <li key={t.id} className="p-4 flex items-start gap-3 hover:bg-[#EAE2D3]/35 dark:hover:bg-[#24221E]/35 transition-colors">
                      {/* Bulk select checkbox */}
                      <button
                        type="button"
                        onClick={() => toggleSelect(t.id)}
                        aria-label={`Select ${t.title}`}
                        className="mt-1 text-[#665F54] hover:text-[#FF6A00] shrink-0"
                      >
                        {selectedIds.has(t.id) ? (
                          <CheckSquare className="w-4 h-4 text-[#FF6A00]" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>

                      {/* Complete checkbox */}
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
                        className={`mt-1 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          t.status === 'completed'
                            ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                            : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                        }`}
                      >
                        {t.status === 'completed' && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      </button>

                      {/* Content */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditTask(t)}
                            className={`text-[15px] font-semibold text-left hover:text-[#FF6A00] ${
                              t.status === 'completed'
                                ? 'line-through text-[#665F54] dark:text-[#A9A193]'
                                : 'text-[#292723] dark:text-[#F5F0E6]'
                            }`}
                          >
                            {t.title}
                          </button>

                          <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${priorityStyle(t.priority)}`}>
                            {t.priority}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6]">
                            {catDef?.shortLabel ?? t.category}
                          </span>
                          {t.status === 'in_progress' && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#FF6A00]/15 text-[#FF6A00]">
                              In progress
                            </span>
                          )}
                          {isOverdue && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#BE123C]/15 text-[#BE123C]">
                              Overdue
                            </span>
                          )}
                        </div>

                        {t.description && (
                          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] line-clamp-2">
                            {t.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                          {subj && (
                            <button
                              type="button"
                              onClick={() =>
                                onNavigateRoute('subjectWorkspace', { subject: subj.id, tab: 'overview' })
                              }
                              className="inline-flex items-center gap-1.5 font-medium hover:text-[#FF6A00]"
                            >
                              <span
                                className="w-2 h-2 rounded-sm shrink-0"
                                style={{ backgroundColor: subj.color }}
                              />
                              {subj.name}
                            </button>
                          )}
                          {ch && (
                            <button
                              type="button"
                              onClick={() => onOpenChapter(ch)}
                              className="hover:text-[#FF6A00] hover:underline truncate max-w-[260px]"
                            >
                              {ch.number ? `${ch.number}. ` : ''}
                              {ch.title}
                            </button>
                          )}
                          {top && <span>· Topic: {top.title}</span>}
                          {t.plannedDate && <span>Plan: {formatShortDate(t.plannedDate)}</span>}
                          {t.dueDate && (
                            <span>
                              Due: {formatShortDate(t.dueDate)}
                              {t.dueTime ? ` ${t.dueTime}` : ''}
                            </span>
                          )}
                          {(t.estimatedMinutes > 0 || t.actualMinutes > 0) && (
                            <span>
                              Est {t.estimatedMinutes}m · Logged {t.actualMinutes}m
                            </span>
                          )}
                          {t.subtasks.length > 0 && (
                            <span>
                              Subtasks {doneSubtasks}/{t.subtasks.length}
                            </span>
                          )}
                          {t.carryOverCount > 0 && <span>Carried ×{t.carryOverCount}</span>}
                        </div>
                      </div>

                      {/* Row Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        {t.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => onStartTaskSession(t)}
                            title="Start focus timer for this task"
                            aria-label={`Start focus timer for ${t.title}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-lg"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Focus
                          </button>
                        )}
                        {t.status !== 'completed' && t.plannedDate !== todayKey && (
                          <button
                            type="button"
                            onClick={() => onUpdateTask(t.id, { plannedDate: todayKey })}
                            title="Plan for Today"
                            className="px-2 py-1.5 text-[12px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg hidden sm:inline-flex"
                          >
                            Today
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditTask(t)}
                          aria-label={`Edit ${t.title}`}
                          className="p-1.5 text-[#665F54] hover:text-[#FF6A00] rounded-lg"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateTask(t.id, { archived: !t.archived })}
                          aria-label={t.archived ? `Restore ${t.title}` : `Archive ${t.title}`}
                          className="p-1.5 text-[#665F54] hover:text-[#FF6A00] rounded-lg"
                        >
                          {t.archived ? (
                            <ArchiveRestore className="w-4 h-4" />
                          ) : (
                            <Archive className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(t)}
                          aria-label={`Delete ${t.title}`}
                          className="p-1.5 text-[#665F54] hover:text-[#FF6A00] rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: DAILY PLANNER (Date Plan, Intention, Blocks, Pull Backlog)   */}
      {/* =================================================================== */}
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
              <span>{plannerTasks.filter((t) => t.status === 'completed').length}/{plannerTasks.length} tasks done</span>
              <span>{formatMinutes(plannerLoggedMinutes)} logged</span>
              <button
                type="button"
                onClick={() => setTab('review')}
                className="px-3 py-1.5 text-[13px] font-semibold bg-[#292723] dark:bg-[#F5F0E6] text-[#F5F0E6] dark:text-[#292723] rounded-xl"
              >
                Open Daily Review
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
                    onClick={() => openNewTask({ plannedDate: plannerDate })}
                    className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#FF6A00] hover:underline"
                  >
                    <Plus className="w-4 h-4" />
                    Add for {formatShortDate(plannerDate)}
                  </button>
                </div>

                {plannerTasks.length === 0 ? (
                  <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] py-4">
                    No tasks scheduled for {formatShortDate(plannerDate)}. Add a new task or pull from your backlog on the right.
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
                                onClick={() => openEditTask(t)}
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
                    Assign from Backlog ({backlogTasks.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('tasks')}
                    className="text-[13px] font-semibold text-[#FF6A00] hover:underline"
                  >
                    All tasks
                  </button>
                </div>

                {backlogTasks.length === 0 ? (
                  <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                    All open tasks are already planned for {formatShortDate(plannerDate)}.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] max-h-[480px] overflow-y-auto">
                    {backlogTasks.slice(0, 20).map((t) => {
                      const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
                      return (
                        <li key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[14px] font-medium truncate">{t.title}</p>
                            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] truncate">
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

      {/* =================================================================== */}
      {/* TAB 3: DAILY REVIEW (Explicit choices; zero silent auto-moves)      */}
      {/* =================================================================== */}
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
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Completed on {formatShortDate(plannerDate)}</p>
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

          {/* Unfinished Tasks Explicit Decision Queue */}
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
                    <li key={t.id} className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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

          {/* Reflection & Save Review */}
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

      {/* =================================================================== */}
      {/* TAB 4: COMPLETION & REVIEW HISTORY                                  */}
      {/* =================================================================== */}
      {tab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-[18px] font-semibold">
              Completed Tasks ({completedHistory.length})
            </h2>
            {completedHistory.length === 0 ? (
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193]">
                No completed tasks recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {completedHistory.map((t) => {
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

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-[18px] font-semibold">
              Daily Review Log ({dailyReviews.filter((r) => r.reviewed || r.reflection).length})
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
        </div>
      )}

      {/* =================================================================== */}
      {/* CREATE / EDIT TASK MODAL (All Task Fields + Subtasks)               */}
      {/* =================================================================== */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4 py-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={editingTask ? 'Edit Task' : 'New Task'}
        >
          <div className="w-full max-w-2xl bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] flex items-center justify-between">
              <h2 className="font-display text-[19px] font-semibold">
                {editingTask ? 'Edit Task' : 'New Study Task'}
              </h2>
              <button
                type="button"
                onClick={() => !formBusy && setModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitTaskForm} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {formError && (
                <div className="px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-xl">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Solve 20 Ray Optics numericals"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Category
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as StudyTaskCategory)}
                    className={inputClass}
                  >
                    {TASK_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Priority
                  </label>
                  <select
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as ChapterPriority)}
                    className={inputClass}
                  >
                    <option value="Low">Low</option>
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Status
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as StudyTaskStatus)}
                    className={inputClass}
                  >
                    <option value="todo">To do</option>
                    <option value="in_progress">In progress</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Subject
                  </label>
                  <select
                    value={formSubjectId}
                    onChange={(e) => {
                      setFormSubjectId(e.target.value);
                      setFormChapterId('');
                      setFormTopicId('');
                    }}
                    className={inputClass}
                  >
                    <option value="">General / Unlinked</option>
                    {activeSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Chapter
                  </label>
                  <select
                    value={formChapterId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setFormChapterId(cid);
                      setFormTopicId('');
                      const matched = chapters.find((c) => c.id === cid);
                      if (matched && !formSubjectId) setFormSubjectId(matched.subjectId);
                    }}
                    className={inputClass}
                  >
                    <option value="">None</option>
                    {formChapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.number ? `${c.number}. ` : ''}
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Subtopic
                  </label>
                  <select
                    value={formTopicId}
                    onChange={(e) => setFormTopicId(e.target.value)}
                    disabled={!formChapterId || formTopics.length === 0}
                    className={`${inputClass} disabled:opacity-50`}
                  >
                    <option value="">Optional</option>
                    {formTopics.map((tp) => (
                      <option key={tp.id} value={tp.id}>
                        {tp.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Planned date
                  </label>
                  <input
                    type="date"
                    value={formPlannedDate}
                    onChange={(e) => setFormPlannedDate(e.target.value)}
                    className={`${inputClass} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Due date
                  </label>
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className={`${inputClass} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Due time
                  </label>
                  <input
                    type="time"
                    value={formDueTime}
                    onChange={(e) => setFormDueTime(e.target.value)}
                    className={`${inputClass} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Est. mins
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    value={formEstimated}
                    onChange={(e) => setFormEstimated(e.target.value)}
                    className={`${inputClass} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Logged mins
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={formActual}
                    onChange={(e) => setFormActual(e.target.value)}
                    disabled={!editingTask}
                    className={`${inputClass} tabular-nums disabled:opacity-50`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={formTags}
                  onChange={(e) => setFormTags(e.target.value)}
                  placeholder="e.g. pyq, weak-topic, exam-focus"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Notes / Description
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Page numbers, question range, or checklist notes…"
                  className={inputClass}
                />
              </div>

              {/* Subtasks */}
              <div className="space-y-2 pt-2 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
                <label className="block text-[12px] font-semibold text-[#665F54] dark:text-[#A9A193]">
                  Subtasks ({formSubtasks.length}/20)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={140}
                    value={newSubtaskTitle}
                    onChange={(e) => setNewSubtaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clean = newSubtaskTitle.trim();
                        if (!clean || formSubtasks.length >= 20) return;
                        setFormSubtasks((prev) => [
                          ...prev,
                          { id: `st_${Date.now()}_${prev.length}`, title: clean, completed: false },
                        ]);
                        setNewSubtaskTitle('');
                      }
                    }}
                    placeholder="Add a step and press Add…"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newSubtaskTitle.trim();
                      if (!clean || formSubtasks.length >= 20) return;
                      setFormSubtasks((prev) => [
                        ...prev,
                        { id: `st_${Date.now()}_${prev.length}`, title: clean, completed: false },
                      ]);
                      setNewSubtaskTitle('');
                    }}
                    className="px-3 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl shrink-0"
                  >
                    Add
                  </button>
                </div>
                {formSubtasks.length > 0 && (
                  <ul className="space-y-1">
                    {formSubtasks.map((st) => (
                      <li key={st.id} className="flex items-center justify-between gap-2 text-[13px]">
                        <button
                          type="button"
                          onClick={() =>
                            setFormSubtasks((prev) =>
                              prev.map((item) =>
                                item.id === st.id ? { ...item, completed: !item.completed } : item
                              )
                            )
                          }
                          className="flex items-center gap-2 text-left flex-1 min-w-0"
                        >
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              st.completed
                                ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                            }`}
                          >
                            {st.completed && <Check className="w-3 h-3" />}
                          </span>
                          <span className={st.completed ? 'line-through text-[#665F54]' : ''}>
                            {st.title}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFormSubtasks((prev) => prev.filter((item) => item.id !== st.id))
                          }
                          className="p-1 text-[#665F54] hover:text-[#FF6A00]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={formBusy}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-[14px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="px-5 py-2 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl disabled:opacity-50"
                >
                  {formBusy ? 'Saving…' : editingTask ? 'Save Changes' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete task?"
        description={deleteTarget ? `Permanently delete "${deleteTarget.title}"?` : ''}
        confirmLabel="Delete Task"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await onDeleteTask(target);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title="Delete selected tasks?"
        description={`Permanently delete ${selectedTasks.length} selected task${selectedTasks.length === 1 ? '' : 's'}?`}
        confirmLabel="Delete Selected"
        destructive
        onCancel={() => setConfirmBulkDelete(false)}
        onConfirm={async () => {
          setConfirmBulkDelete(false);
          setBulkActionBusy(true);
          try {
            await onBulkDeleteTasks(selectedTasks);
            setSelectedIds(new Set());
          } finally {
            setBulkActionBusy(false);
          }
        }}
      />
    </div>
  );
}
