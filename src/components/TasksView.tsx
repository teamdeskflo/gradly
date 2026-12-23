import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Filter,
  GripVertical,
  Kanban,
  List,
  Play,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { Chapter, ChapterPriority, Subject, Topic, Workspace } from '../types/kmax';
import {
  TASK_CATEGORIES,
  type StudyTaskCategory,
  type StudyTaskRecord,
  type StudyTaskStatus,
  type StudyTaskSubtask,
} from '../types/planning';
import type { CreateStudyTaskInput } from '../lib/planningService';
import {
  computeKanbanMovePatches,
  formatShortDate,
  getLocalDateKey,
  type KanbanMovePatch,
} from '../lib/planningMath';
import { formatMinutes } from '../lib/calculations';
import type { AppPageId, RouteQuery } from '../lib/router';
import { Breadcrumbs } from './Breadcrumbs';
import { ConfirmDialog } from './ConfirmDialog';

type TaskViewMode = 'kanban' | 'list';
type TaskSortKey = 'manual' | 'priority' | 'dueDate' | 'plannedDate' | 'estimate' | 'recent';

interface UndoRecord {
  id: number;
  label: string;
  undo: () => Promise<void>;
}

interface TasksViewProps {
  uid: string;
  workspace: Workspace;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  tasks: StudyTaskRecord[];
  rulesBlocked?: boolean;
  initialTaskId?: string;
  initialSubjectId?: string;
  initialChapterId?: string;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onStartTaskSession: (task: StudyTaskRecord) => void;
  onCreateTask: (input: CreateStudyTaskInput) => Promise<StudyTaskRecord>;
  onUpdateTask: (
    taskId: string,
    updates: Partial<
      Omit<StudyTaskRecord, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt'>
    >
  ) => Promise<void>;
  onBatchUpdateTaskPositions: (patches: KanbanMovePatch[]) => Promise<void>;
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
  onRestoreTask: (task: StudyTaskRecord) => Promise<void>;
  onBulkDeleteTasks: (items: StudyTaskRecord[]) => Promise<void>;
}

const KANBAN_COLUMNS: Array<{ id: StudyTaskStatus; title: string; emptyHint: string }> = [
  { id: 'todo', title: 'To do', emptyHint: 'Drop a task here or quick-add below.' },
  { id: 'in_progress', title: 'In progress', emptyHint: 'Move active study tasks here.' },
  { id: 'completed', title: 'Done', emptyHint: 'Completed tasks appear here.' },
];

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

function viewStorageKey(uid: string, workspaceId: string): string {
  return `gradly-tasks-view:${uid}:${workspaceId}`;
}

export function TasksView({
  uid,
  workspace,
  subjects,
  chapters,
  topics,
  tasks,
  rulesBlocked = false,
  initialTaskId,
  initialSubjectId = 'all',
  initialChapterId = 'all',
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onStartTaskSession,
  onCreateTask,
  onUpdateTask,
  onBatchUpdateTaskPositions,
  onBulkUpdateTasks,
  onDeleteTask,
  onRestoreTask,
  onBulkDeleteTasks,
}: TasksViewProps) {
  const todayKey = getLocalDateKey();

  // Persisted List | Kanban toggle per user + workspace
  const [viewMode, setViewMode] = useState<TaskViewMode>(() => {
    try {
      const saved = localStorage.getItem(viewStorageKey(uid, workspace.id));
      return saved === 'list' || saved === 'kanban' ? saved : 'kanban';
    } catch {
      return 'kanban';
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(viewStorageKey(uid, workspace.id));
      if (saved === 'list' || saved === 'kanban') setViewMode(saved);
    } catch {
      // ignore storage errors
    }
  }, [uid, workspace.id]);

  const handleChangeViewMode = (next: TaskViewMode) => {
    setViewMode(next);
    try {
      localStorage.setItem(viewStorageKey(uid, workspace.id), next);
    } catch {
      // ignore storage errors
    }
  };

  // Search, Filters, Sort
  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'open' | 'all' | StudyTaskStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | StudyTaskCategory>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | ChapterPriority>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubjectId || 'all');
  const [chapterFilter, setChapterFilter] = useState<string>(initialChapterId || 'all');
  const [dueFilter, setDueFilter] = useState<'all' | 'overdue' | 'today' | 'upcoming' | 'unscheduled'>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<TaskSortKey>('manual');

  useEffect(() => {
    if (initialSubjectId) setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);
  useEffect(() => {
    if (initialChapterId) setChapterFilter(initialChapterId);
  }, [initialChapterId]);

  // Error & Undo State
  const [actionError, setActionError] = useState<string | null>(null);
  const [undoEntry, setUndoEntry] = useState<UndoRecord | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);

  const pushUndo = (label: string, undo: () => Promise<void>) => {
    setUndoEntry({ id: Date.now(), label, undo });
  };

  const handleTriggerUndo = async () => {
    if (!undoEntry || undoBusy) return;
    setUndoBusy(true);
    setActionError(null);
    const target = undoEntry;
    try {
      await target.undo();
      setUndoEntry(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not undo last change.');
    } finally {
      setUndoBusy(false);
    }
  };

  // Optimistic position overlay for instant zero-flicker Kanban DnD
  const [optimisticPositions, setOptimisticPositions] = useState<Record<string, KanbanMovePatch>>({});

  const effectiveTasks = useMemo(() => {
    if (Object.keys(optimisticPositions).length === 0) return tasks;
    return tasks.map((t) => {
      const p = optimisticPositions[t.id];
      if (!p) return t;
      return {
        ...t,
        order: p.order,
        ...(p.status !== undefined ? { status: p.status } : {}),
        ...(p.completedAt !== undefined ? { completedAt: p.completedAt } : {}),
      };
    });
  }, [tasks, optimisticPositions]);

  // Drag & Drop State
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    column: StudyTaskStatus;
    beforeTaskId: string | null;
  } | null>(null);

  // Per-card "Move to" accessible menu
  const [openMoveMenuId, setOpenMoveMenuId] = useState<string | null>(null);
  const moveMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMoveMenuId) return;
    const onDown = (e: MouseEvent) => {
      if (moveMenuRef.current && !moveMenuRef.current.contains(e.target as Node)) {
        setOpenMoveMenuId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMoveMenuId(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMoveMenuId]);

  // Quick add per column
  const [quickAddColumn, setQuickAddColumn] = useState<StudyTaskStatus | null>(null);
  const [quickAddTitle, setQuickAddTitle] = useState('');
  const [quickAddBusy, setQuickAddBusy] = useState(false);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDate, setBulkDate] = useState(todayKey);
  const [bulkActionBusy, setBulkActionBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StudyTaskRecord | null>(null);

  // Slide-over Side Panel State (View & Edit Everything + Create New Full Task)
  const [panelOpen, setPanelOpen] = useState(false);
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

  const openNewTaskPanel = (defaults?: { status?: StudyTaskStatus; subjectId?: string; chapterId?: string }) => {
    setEditingTask(null);
    setFormTitle('');
    setFormDesc('');
    setFormCategory('study');
    setFormStatus(defaults?.status ?? 'todo');
    setFormPriority('Normal');
    setFormDueDate('');
    setFormDueTime('');
    setFormPlannedDate('');
    setFormEstimated('45');
    setFormActual('0');
    setFormSubjectId(defaults?.subjectId ?? (subjectFilter !== 'all' ? subjectFilter : ''));
    setFormChapterId(defaults?.chapterId ?? (chapterFilter !== 'all' ? chapterFilter : ''));
    setFormTopicId('');
    setFormTags('');
    setFormSubtasks([]);
    setNewSubtaskTitle('');
    setFormError(null);
    setPanelOpen(true);
  };

  function openTaskSidePanel(t: StudyTaskRecord) {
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
    setPanelOpen(true);
  }

  useEffect(() => {
    if (!initialTaskId) return;
    const found = tasks.find((t) => t.id === initialTaskId);
    if (found) openTaskSidePanel(found);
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
        ? topics
            .filter((t) => !t.archived && t.chapterId === formChapterId)
            .sort((a, b) => a.order - b.order)
        : [],
    [topics, formChapterId]
  );

  // Filtered & sorted tasks (shared across both Kanban & List views!)
  const filteredTasks = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return effectiveTasks
      .filter((t) => {
        if (!showArchived && t.archived) return false;
        if (showArchived && !t.archived) return false;
        if (viewMode === 'list') {
          if (statusFilter === 'open' && t.status === 'completed') return false;
          if (statusFilter !== 'open' && statusFilter !== 'all' && t.status !== statusFilter) return false;
        }
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (subjectFilter !== 'all' && t.subjectId !== subjectFilter) return false;
        if (chapterFilter !== 'all' && t.chapterId !== chapterFilter) return false;

        if (dueFilter === 'overdue') {
          const isOverdue = t.status !== 'completed' && Boolean(t.dueDate && t.dueDate < todayKey);
          if (!isOverdue) return false;
        } else if (dueFilter === 'today') {
          if (t.dueDate !== todayKey && t.plannedDate !== todayKey) return false;
        } else if (dueFilter === 'upcoming') {
          if (!t.dueDate || t.dueDate <= todayKey) return false;
        } else if (dueFilter === 'unscheduled') {
          if (t.dueDate) return false;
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
        if (sortBy === 'manual') {
          return a.order - b.order || a.id.localeCompare(b.id);
        }
        if (sortBy === 'priority') {
          return (
            PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
            (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99') ||
            a.order - b.order
          );
        }
        if (sortBy === 'dueDate') {
          return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99') || a.order - b.order;
        }
        if (sortBy === 'plannedDate') {
          return (a.plannedDate || '9999-99-99').localeCompare(b.plannedDate || '9999-99-99') || a.order - b.order;
        }
        if (sortBy === 'estimate') {
          return (b.estimatedMinutes || 0) - (a.estimatedMinutes || 0);
        }
        return b.order - a.order;
      });
  }, [
    effectiveTasks,
    showArchived,
    viewMode,
    statusFilter,
    categoryFilter,
    priorityFilter,
    subjectFilter,
    chapterFilter,
    dueFilter,
    searchQ,
    sortBy,
    todayKey,
    subjectMap,
    chapterMap,
  ]);

  const kpi = useMemo(() => {
    const active = effectiveTasks.filter((t) => !t.archived);
    const todo = active.filter((t) => t.status === 'todo').length;
    const inProgress = active.filter((t) => t.status === 'in_progress').length;
    const completed = active.filter((t) => t.status === 'completed').length;
    const overdue = active.filter(
      (t) => t.status !== 'completed' && Boolean(t.dueDate && t.dueDate < todayKey)
    ).length;
    return { todo, inProgress, completed, overdue, open: todo + inProgress };
  }, [effectiveTasks, todayKey]);

  const kanbanColumnsData = useMemo(() => {
    return {
      todo: filteredTasks.filter((t) => t.status === 'todo'),
      in_progress: filteredTasks.filter((t) => t.status === 'in_progress'),
      completed: filteredTasks.filter((t) => t.status === 'completed'),
    };
  }, [filteredTasks]);

  const commitPositionPatches = async (
    patches: KanbanMovePatch[],
    undoLabel: string,
    previousSnapshots: Array<{ id: string; order: number; status: StudyTaskStatus; completedAt: string }>
  ) => {
    if (patches.length === 0) return;
    setActionError(null);
    const overlay: Record<string, KanbanMovePatch> = {};
    patches.forEach((p) => {
      overlay[p.id] = p;
    });
    setOptimisticPositions(overlay);
    try {
      await onBatchUpdateTaskPositions(patches);
      pushUndo(undoLabel, async () => {
        await onBatchUpdateTaskPositions(previousSnapshots);
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to move task.');
    } finally {
      setOptimisticPositions({});
    }
  };

  const handleMoveTask = async (
    task: StudyTaskRecord,
    targetStatus: StudyTaskStatus,
    targetIndex?: number
  ) => {
    setOpenMoveMenuId(null);
    const patches = computeKanbanMovePatches({
      allTasks: effectiveTasks,
      taskId: task.id,
      targetStatus,
      targetIndex,
    });
    if (patches.length === 0) return;

    const patchIds = new Set(patches.map((p) => p.id));
    const prevSnapshots = effectiveTasks
      .filter((t) => patchIds.has(t.id))
      .map((t) => ({
        id: t.id,
        order: t.order,
        status: t.status,
        completedAt: t.completedAt,
      }));

    const colLabel = KANBAN_COLUMNS.find((c) => c.id === targetStatus)?.title ?? targetStatus;
    const undoText =
      task.status === targetStatus
        ? `Reordered "${task.title}"`
        : `Moved "${task.title}" to ${colLabel}`;

    await commitPositionPatches(patches, undoText, prevSnapshots);
  };

  const handleMoveUpDownInColumn = async (task: StudyTaskRecord, delta: -1 | 1) => {
    const colTasks = kanbanColumnsData[task.status];
    const currentVisibleIdx = colTasks.findIndex((t) => t.id === task.id);
    if (currentVisibleIdx === -1) return;
    const swapIdx = currentVisibleIdx + delta;
    if (swapIdx < 0 || swapIdx >= colTasks.length) return;
    const targetColAll = effectiveTasks
      .filter((t) => !t.archived && t.status === task.status && t.id !== task.id)
      .sort((a, b) => a.order - b.order);
    const neighborId = colTasks[swapIdx].id;
    const neighborPosInAll = targetColAll.findIndex((t) => t.id === neighborId);
    const insertAt = neighborPosInAll === -1 ? undefined : delta > 0 ? neighborPosInAll + 1 : neighborPosInAll;
    await handleMoveTask(task, task.status, insertAt);
  };

  const handleDropOnColumn = async (column: StudyTaskStatus, beforeTaskId: string | null) => {
    if (!draggingId) return;
    const moving = effectiveTasks.find((t) => t.id === draggingId);
    setDraggingId(null);
    setDropTarget(null);
    if (!moving || (beforeTaskId && beforeTaskId === moving.id)) return;

    const targetColAll = effectiveTasks
      .filter((t) => !t.archived && t.status === column && t.id !== moving.id)
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

    const targetIndex = beforeTaskId
      ? Math.max(0, targetColAll.findIndex((t) => t.id === beforeTaskId))
      : targetColAll.length;

    await handleMoveTask(moving, column, targetIndex);
  };

  const handleSubmitQuickAdd = async (column: StudyTaskStatus) => {
    const clean = quickAddTitle.trim();
    if (!clean || quickAddBusy) return;
    setActionError(null);
    setQuickAddBusy(true);
    try {
      const colMaxOrder = effectiveTasks
        .filter((t) => !t.archived && t.status === column)
        .reduce((max, t) => Math.max(max, t.order + 1), 0);
      const created = await onCreateTask({
        title: clean,
        status: column,
        category: 'study',
        priority: priorityFilter !== 'all' ? priorityFilter : 'Normal',
        subjectId: subjectFilter !== 'all' ? subjectFilter : '',
        chapterId: chapterFilter !== 'all' ? chapterFilter : '',
        order: colMaxOrder,
      });
      setQuickAddTitle('');
      setQuickAddColumn(null);
      pushUndo(`Added "${created.title}"`, async () => {
        await onDeleteTask(created);
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create task.');
    } finally {
      setQuickAddBusy(false);
    }
  };

  const handleSubmitSidePanel = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setActionError(null);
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
        const snapshot = { ...editingTask };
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
        pushUndo(`Updated "${formTitle.trim()}"`, async () => {
          await onUpdateTask(snapshot.id, {
            title: snapshot.title,
            description: snapshot.description,
            category: snapshot.category,
            status: snapshot.status,
            priority: snapshot.priority,
            dueDate: snapshot.dueDate,
            dueTime: snapshot.dueTime,
            plannedDate: snapshot.plannedDate,
            estimatedMinutes: snapshot.estimatedMinutes,
            actualMinutes: snapshot.actualMinutes,
            subjectId: snapshot.subjectId,
            chapterId: snapshot.chapterId,
            topicId: snapshot.topicId,
            tags: snapshot.tags,
            subtasks: snapshot.subtasks,
            completedAt: snapshot.completedAt,
          });
        });
      } else {
        const created = await onCreateTask({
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
          order: effectiveTasks.length,
        });
        pushUndo(`Added "${created.title}"`, async () => {
          await onDeleteTask(created);
        });
      }
      setPanelOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save task.');
    } finally {
      setFormBusy(false);
    }
  };

  const handleToggleQuickComplete = async (task: StudyTaskRecord) => {
    const prevStatus = task.status;
    const prevCompletedAt = task.completedAt;
    const nextStatus: StudyTaskStatus = task.status === 'completed' ? 'todo' : 'completed';
    setActionError(null);
    try {
      await onUpdateTask(task.id, {
        status: nextStatus,
        completedAt: nextStatus === 'completed' ? new Date().toISOString() : '',
      });
      pushUndo(
        nextStatus === 'completed' ? `Completed "${task.title}"` : `Reopened "${task.title}"`,
        async () => {
          await onUpdateTask(task.id, { status: prevStatus, completedAt: prevCompletedAt });
        }
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update task status.');
    }
  };

  const handleToggleArchive = async (task: StudyTaskRecord) => {
    const nextArchived = !task.archived;
    setActionError(null);
    try {
      await onUpdateTask(task.id, { archived: nextArchived });
      pushUndo(
        nextArchived ? `Archived "${task.title}"` : `Restored "${task.title}"`,
        async () => {
          await onUpdateTask(task.id, { archived: !nextArchived });
        }
      );
      if (editingTask?.id === task.id) setPanelOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update archive status.');
    }
  };

  const handleDeleteWithUndo = async (task: StudyTaskRecord) => {
    setActionError(null);
    const snapshot = { ...task };
    try {
      await onDeleteTask(task);
      if (editingTask?.id === task.id) setPanelOpen(false);
      pushUndo(`Deleted "${task.title}"`, async () => {
        await onRestoreTask(snapshot);
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete task.');
    }
  };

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
    setActionError(null);
    setBulkActionBusy(true);
    const snapshots = selectedTasks.map((t) => ({ ...t }));
    try {
      await onBulkUpdateTasks(selectedTasks, updates, label);
      setSelectedIds(new Set());
      pushUndo(label, async () => {
        for (const s of snapshots) {
          await onUpdateTask(s.id, {
            status: s.status,
            category: s.category,
            priority: s.priority,
            dueDate: s.dueDate,
            plannedDate: s.plannedDate,
            archived: s.archived,
            completedAt: s.completedAt,
          });
        }
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Bulk update failed.');
    } finally {
      setBulkActionBusy(false);
    }
  };

  const hasActiveFilters = Boolean(
    searchQ ||
      (viewMode === 'list' && statusFilter !== 'all') ||
      categoryFilter !== 'all' ||
      priorityFilter !== 'all' ||
      subjectFilter !== 'all' ||
      chapterFilter !== 'all' ||
      dueFilter !== 'all' ||
      showArchived
  );

  const clearFilters = () => {
    setSearchQ('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setPriorityFilter('all');
    setSubjectFilter('all');
    setChapterFilter('all');
    setDueFilter('all');
    setShowArchived(false);
  };

  const inputClass =
    'w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]';

  const renderMoveToMenu = (task: StudyTaskRecord, colTasks: StudyTaskRecord[]) => {
    const isMenuOpen = openMoveMenuId === task.id;
    const colIndex = colTasks.findIndex((t) => t.id === task.id);
    return (
      <div className="relative" ref={isMenuOpen ? moveMenuRef : undefined}>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={isMenuOpen}
          aria-label={`Move "${task.title}"`}
          onClick={(e) => {
            e.stopPropagation();
            setOpenMoveMenuId((prev) => (prev === task.id ? null : task.id));
          }}
          className="inline-flex items-center gap-1 px-2 py-1 text-[12px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] whitespace-nowrap"
        >
          <ArrowRightLeft className="w-3 h-3" />
          Move to
        </button>

        {isMenuOpen && (
          <div
            role="menu"
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 mt-1 w-44 z-30 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl shadow-xl py-1 text-[13px]"
          >
            <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#665F54] dark:text-[#A9A193]">
              Column
            </p>
            {KANBAN_COLUMNS.map((col) => (
              <button
                key={col.id}
                type="button"
                role="menuitem"
                disabled={task.status === col.id}
                onClick={() => handleMoveTask(task, col.id)}
                className={`w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] disabled:opacity-45 ${
                  task.status === col.id ? 'font-semibold text-[#FF6A00]' : ''
                }`}
              >
                <span>{col.title}</span>
                {task.status === col.id && <Check className="w-3.5 h-3.5" />}
              </button>
            ))}

            {viewMode === 'kanban' && colTasks.length > 1 && (
              <div className="mt-1 pt-1 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27]">
                <button
                  type="button"
                  role="menuitem"
                  disabled={colIndex <= 0}
                  onClick={() => handleMoveUpDownInColumn(task, -1)}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] disabled:opacity-40"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                  Move up
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={colIndex === -1 || colIndex >= colTasks.length - 1}
                  onClick={() => handleMoveUpDownInColumn(task, 1)}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] disabled:opacity-40"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                  Move down
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigateRoute('home') },
          { label: 'Tasks' },
        ]}
        onBack={onBack}
      />

      {rulesBlocked && (
        <div className="rounded-xl border border-[#FF6A00]/60 bg-[#FF6A00]/10 px-4 py-3 text-[13px] text-[#292723] dark:text-[#F5F0E6]">
          <span className="font-semibold">Local workspace cache active:</span> Cloud rules for Tasks have not been published to <code className="font-mono">trygradly</code> yet. Changes save locally on this device right now and will sync to Firestore once rules are published.
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-[#BE123C]/50 bg-[#BE123C]/10 px-4 py-3 flex items-center justify-between gap-3 text-[13px] text-[#9F1239] dark:text-[#FDA4AF]"
        >
          <span className="flex items-center gap-2 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {actionError}
          </span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-[12px] font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Header + View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            Tasks
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1 tabular-nums">
            {kpi.todo} to do · {kpi.inProgress} in progress · {kpi.completed} done
            {kpi.overdue > 0 ? ` · ${kpi.overdue} overdue` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Persisted View Toggle */}
          <div
            role="group"
            aria-label="Tasks view mode"
            className="inline-flex rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] p-1"
          >
            <button
              type="button"
              onClick={() => handleChangeViewMode('kanban')}
              aria-pressed={viewMode === 'kanban'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                viewMode === 'kanban'
                  ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                  : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => handleChangeViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                  : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigateRoute('planner')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl whitespace-nowrap"
          >
            <Calendar className="w-4 h-4 text-[#FF6A00]" />
            Daily Planner
          </button>

          <button
            type="button"
            onClick={() => openNewTaskPanel()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            New Task
          </button>
        </div>
      </div>

      {/* Undo Bar */}
      {undoEntry && (
        <div className="rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] px-4 py-2.5 flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6]">
            {undoEntry.label}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={undoBusy}
              onClick={handleTriggerUndo}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg disabled:opacity-50"
            >
              <Undo2 className="w-3.5 h-3.5" />
              {undoBusy ? 'Undoing…' : 'Undo'}
            </button>
            <button
              type="button"
              onClick={() => setUndoEntry(null)}
              aria-label="Dismiss undo"
              className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Search, Filters & Sort Bar */}
      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search tasks, chapters, subjects, or tags…"
              className="w-full pl-9 pr-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:border-[#FF6A00]"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value);
              setChapterFilter('all');
            }}
            aria-label="Filter by subject"
            className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          >
            <option value="all">All subjects</option>
            {activeSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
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

          <select
            value={dueFilter}
            onChange={(e) => setDueFilter(e.target.value as typeof dueFilter)}
            aria-label="Filter by due date"
            className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          >
            <option value="all">Any due date</option>
            <option value="overdue">Overdue</option>
            <option value="today">Today</option>
            <option value="upcoming">Upcoming</option>
            <option value="unscheduled">No due date</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
          <Filter className="w-3.5 h-3.5 text-[#665F54] dark:text-[#A9A193]" />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as typeof categoryFilter)}
            aria-label="Filter by task type"
            className="px-3 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          >
            <option value="all">All types</option>
            {TASK_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          {viewMode === 'list' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              aria-label="Filter by status"
              className="px-3 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
            >
              <option value="all">All columns</option>
              <option value="open">Open (To do + In progress)</option>
              <option value="todo">To do</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Done</option>
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as TaskSortKey)}
            aria-label="Sort tasks"
            className="px-3 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          >
            <option value="manual">Sort: Manual / Board order</option>
            <option value="priority">Sort: Priority</option>
            <option value="dueDate">Sort: Due date</option>
            <option value="plannedDate">Sort: Planned date</option>
            <option value="estimate">Sort: Est. duration</option>
            <option value="recent">Sort: Newest added</option>
          </select>

          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`px-3 py-1.5 rounded-xl border font-medium transition-colors whitespace-nowrap ${
              showArchived
                ? 'border-[#FF6A00] bg-[#FF6A00]/15 text-[#FF6A00]'
                : 'border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193]'
            }`}
          >
            {showArchived ? 'Showing Archived' : 'Show Archived'}
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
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
              handleBulkAction({ status: 'todo' }, `Moved ${selectedTasks.length} tasks to To do`)
            }
            className="px-2.5 py-1.5 text-[12px] font-medium bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20 rounded-lg"
          >
            To do
          </button>
          <button
            type="button"
            disabled={bulkActionBusy}
            onClick={() =>
              handleBulkAction(
                { status: 'in_progress' },
                `Moved ${selectedTasks.length} tasks to In progress`
              )
            }
            className="px-2.5 py-1.5 text-[12px] font-medium bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20 rounded-lg"
          >
            In progress
          </button>
          <button
            type="button"
            disabled={bulkActionBusy}
            onClick={() =>
              handleBulkAction({ status: 'completed' }, `Marked ${selectedTasks.length} tasks Done`)
            }
            className="px-3 py-1.5 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
          >
            Mark Done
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
                  { dueDate: bulkDate },
                  `Set due date ${bulkDate} on ${selectedTasks.length} tasks`
                )
              }
              className="px-2.5 py-1 text-[12px] font-medium bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20 rounded-lg"
            >
              Set Due Date
            </button>
          </div>

          <select
            defaultValue=""
            disabled={bulkActionBusy}
            onChange={(e) => {
              const val = e.target.value as ChapterPriority;
              if (!val) return;
              handleBulkAction({ priority: val }, `Set priority ${val} on ${selectedTasks.length} tasks`);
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

      {/* VIEW 1: KANBAN BOARD */}
      {viewMode === 'kanban' && (
        <div className="space-y-3">
          {sortBy !== 'manual' && (
            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
              Board is currently sorted by <span className="font-semibold">{sortBy}</span>. Switch sort to{' '}
              <button
                type="button"
                onClick={() => setSortBy('manual')}
                className="text-[#FF6A00] font-semibold hover:underline"
              >
                Manual / Board order
              </button>{' '}
              to see within-column drag ordering directly.
            </p>
          )}

          {effectiveTasks.length === 0 && !showArchived ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
              <p className="font-display text-[19px] font-semibold">No tasks yet</p>
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] max-w-md mx-auto">
                Add study tasks linked to chapters, organize them across To do, In progress, and Done, and track checklists and estimated durations.
              </p>
              <button
                type="button"
                onClick={() => openNewTaskPanel({ status: 'todo' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
              >
                <Plus className="w-4 h-4" />
                Create your first task
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
              {KANBAN_COLUMNS.map((col) => {
                const colTasks = kanbanColumnsData[col.id];
                const colMinutes = colTasks.reduce((sum, t) => sum + (t.estimatedMinutes || 0), 0);
                const isColumnDropActive =
                  dropTarget?.column === col.id && dropTarget.beforeTaskId === null;

                return (
                  <section
                    key={col.id}
                    aria-label={`${col.title} column`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropTarget({ column: col.id, beforeTaskId: null });
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropOnColumn(col.id, null);
                    }}
                    className={`rounded-2xl border transition-colors bg-[#EAE2D3]/45 dark:bg-[#161512] p-3.5 space-y-3 min-h-[280px] ${
                      isColumnDropActive
                        ? 'border-[#FF6A00] bg-[#FF6A00]/5'
                        : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                    }`}
                  >
                    {/* Column Header */}
                    <div className="flex items-center justify-between gap-2 px-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <h2 className="font-display text-[16px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                          {col.title}
                        </h2>
                        <span className="text-[12px] font-semibold tabular-nums px-2 py-0.5 rounded-md bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193]">
                          {colTasks.length}
                        </span>
                        {colMinutes > 0 && (
                          <span className="text-[12px] tabular-nums text-[#665F54] dark:text-[#A9A193]">
                            · {formatMinutes(colMinutes)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickAddColumn(col.id);
                          setQuickAddTitle('');
                        }}
                        aria-label={`Quick add to ${col.title}`}
                        className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00] hover:bg-[#FCF9F4] dark:hover:bg-[#191815]"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Inline Column Quick Add */}
                    {quickAddColumn === col.id && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSubmitQuickAdd(col.id);
                        }}
                        className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#FF6A00] rounded-xl p-2.5 space-y-2"
                      >
                        <input
                          type="text"
                          autoFocus
                          maxLength={160}
                          value={quickAddTitle}
                          onChange={(e) => setQuickAddTitle(e.target.value)}
                          placeholder={`Add to ${col.title}…`}
                          className="w-full px-2.5 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:border-[#FF6A00]"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setQuickAddColumn(null)}
                            className="px-2.5 py-1 text-[12px] text-[#665F54] dark:text-[#A9A193]"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={quickAddBusy || !quickAddTitle.trim()}
                            className="px-3 py-1 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg disabled:opacity-50"
                          >
                            {quickAddBusy ? 'Adding…' : 'Add'}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Column Cards */}
                    {colTasks.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] px-3 py-6 text-center text-[13px] text-[#665F54] dark:text-[#A9A193]">
                        {hasActiveFilters ? 'No matching tasks in this column.' : col.emptyHint}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {colTasks.map((t) => {
                          const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
                          const ch = t.chapterId ? chapterMap.get(t.chapterId) : undefined;
                          const catDef = TASK_CATEGORIES.find((c) => c.value === t.category);
                          const isOverdue =
                            t.status !== 'completed' && Boolean(t.dueDate && t.dueDate < todayKey);
                          const doneSub = (t.subtasks || []).filter((s) => s.completed).length;
                          const totalSub = (t.subtasks || []).length;
                          const subPct = totalSub > 0 ? Math.round((doneSub / totalSub) * 100) : 0;
                          const isInsertBefore =
                            dropTarget?.column === col.id && dropTarget.beforeTaskId === t.id;

                          return (
                            <article
                              key={t.id}
                              draggable={!showArchived}
                              onDragStart={(e) => {
                                setDraggingId(t.id);
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', t.id);
                              }}
                              onDragEnd={() => {
                                setDraggingId(null);
                                setDropTarget(null);
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDropTarget({ column: col.id, beforeTaskId: t.id });
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleDropOnColumn(col.id, t.id);
                              }}
                              onClick={() => openTaskSidePanel(t)}
                              className={`group cursor-pointer rounded-xl border bg-[#FCF9F4] dark:bg-[#191815] p-3.5 space-y-2.5 transition-all ${
                                isInsertBefore
                                  ? 'border-t-2 border-t-[#FF6A00] border-[#DDD4C3] dark:border-[#2F2C27]'
                                  : isOverdue
                                  ? 'border-[#BE123C]/55 bg-[#BE123C]/[0.04]'
                                  : 'border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                              } ${draggingId === t.id ? 'opacity-50' : ''}`}
                            >
                              {/* Top Row: Grip + Select + Complete + Title */}
                              <div className="flex items-start gap-2">
                                {!showArchived && (
                                  <span
                                    className="mt-0.5 text-[#665F54]/60 dark:text-[#A9A193]/60 cursor-grab shrink-0"
                                    aria-hidden="true"
                                  >
                                    <GripVertical className="w-3.5 h-3.5" />
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleSelect(t.id);
                                  }}
                                  aria-label={`Select ${t.title}`}
                                  className="mt-0.5 text-[#665F54] hover:text-[#FF6A00] shrink-0"
                                >
                                  {selectedIds.has(t.id) ? (
                                    <CheckSquare className="w-4 h-4 text-[#FF6A00]" />
                                  ) : (
                                    <Square className="w-4 h-4 opacity-50 group-hover:opacity-100" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={t.status === 'completed'}
                                  aria-label={
                                    t.status === 'completed'
                                      ? `Reopen ${t.title}`
                                      : `Mark ${t.title} done`
                                  }
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleQuickComplete(t);
                                  }}
                                  className={`mt-0.5 w-4.5 h-4.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                    t.status === 'completed'
                                      ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                      : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                                  }`}
                                >
                                  {t.status === 'completed' && <Check className="w-3 h-3 stroke-[2.5]" />}
                                </button>
                                <h3
                                  className={`text-[14px] font-semibold leading-snug flex-1 min-w-0 ${
                                    t.status === 'completed'
                                      ? 'line-through text-[#665F54] dark:text-[#A9A193]'
                                      : 'text-[#292723] dark:text-[#F5F0E6]'
                                  }`}
                                >
                                  {t.title}
                                </h3>
                              </div>

                              {/* Subject / Chapter */}
                              {(subj || ch) && (
                                <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#665F54] dark:text-[#A9A193]">
                                  {subj && (
                                    <span className="inline-flex items-center gap-1.5 font-medium text-[#292723] dark:text-[#F5F0E6]">
                                      <span
                                        className="w-2 h-2 rounded-sm shrink-0"
                                        style={{ backgroundColor: subj.color }}
                                      />
                                      {subj.name}
                                    </span>
                                  )}
                                  {ch && (
                                    <span className="truncate max-w-[200px]">
                                      {subj ? '· ' : ''}
                                      {ch.number ? `${ch.number}. ` : ''}
                                      {ch.title}
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Metadata Row: Priority, Type, Due Date (with Overdue), Estimate */}
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                                <span
                                  className={`px-2 py-0.5 rounded-md font-semibold ${priorityStyle(t.priority)}`}
                                >
                                  {t.priority}
                                </span>
                                <span className="px-2 py-0.5 rounded-md font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6]">
                                  {catDef?.shortLabel ?? t.category}
                                </span>
                                {t.dueDate && (
                                  <span
                                    className={`px-2 py-0.5 rounded-md font-medium ${
                                      isOverdue
                                        ? 'bg-[#BE123C]/15 text-[#9F1239] dark:text-[#FDA4AF] font-semibold'
                                        : 'text-[#665F54] dark:text-[#A9A193]'
                                    }`}
                                  >
                                    {isOverdue ? 'Overdue · ' : 'Due '}
                                    {formatShortDate(t.dueDate)}
                                  </span>
                                )}
                                {t.estimatedMinutes > 0 && (
                                  <span className="text-[#665F54] dark:text-[#A9A193] ml-auto">
                                    {t.estimatedMinutes}m
                                  </span>
                                )}
                              </div>

                              {/* Checklist Progress */}
                              {totalSub > 0 && (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px] tabular-nums text-[#665F54] dark:text-[#A9A193]">
                                    <span>Checklist</span>
                                    <span>
                                      {doneSub}/{totalSub}
                                    </span>
                                  </div>
                                  <div className="h-1.5 rounded-full bg-[#EAE2D3] dark:bg-[#24221E] overflow-hidden">
                                    <div
                                      className="h-full bg-[#FF6A00] transition-all"
                                      style={{ width: `${subPct}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                              {/* Bottom Action Bar: Move to menu + Focus */}
                              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#DDD4C3]/60 dark:border-[#2F2C27]/80">
                                {renderMoveToMenu(t, colTasks)}

                                <div className="flex items-center gap-1">
                                  {t.status !== 'completed' && !t.archived && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onStartTaskSession(t);
                                      }}
                                      aria-label={`Start focus timer for ${t.title}`}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-lg"
                                    >
                                      <Play className="w-3 h-3" />
                                      Focus
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleArchive(t);
                                    }}
                                    aria-label={t.archived ? `Restore ${t.title}` : `Archive ${t.title}`}
                                    className="p-1 text-[#665F54] hover:text-[#FF6A00] rounded-lg"
                                  >
                                    {t.archived ? (
                                      <ArchiveRestore className="w-3.5 h-3.5" />
                                    ) : (
                                      <Archive className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}

                    {/* Bottom quick add button */}
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddColumn(col.id);
                        setQuickAddTitle('');
                      }}
                      className="w-full py-2 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] flex items-center justify-center gap-1.5 rounded-xl hover:bg-[#FCF9F4] dark:hover:bg-[#191815] transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Quick add to {col.title}
                    </button>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: LIST VIEW */}
      {viewMode === 'list' && (
        <div className="space-y-4">
          {filteredTasks.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
              <p className="font-display text-[18px] font-semibold">No matching tasks</p>
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] max-w-md mx-auto">
                {hasActiveFilters
                  ? 'Try clearing filters or search keywords.'
                  : 'Create a study task linked to any chapter or subject, with a checklist and estimated time.'}
              </p>
              <div className="flex items-center justify-center gap-2">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="px-4 py-2 text-[14px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                  >
                    Clear filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openNewTaskPanel()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
                >
                  <Plus className="w-4 h-4" />
                  New Task
                </button>
              </div>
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
                    t.status !== 'completed' && Boolean(t.dueDate && t.dueDate < todayKey);
                  const doneSubtasks = (t.subtasks || []).filter((s) => s.completed).length;

                  return (
                    <li
                      key={t.id}
                      onClick={() => openTaskSidePanel(t)}
                      className={`p-4 flex items-start gap-3 cursor-pointer hover:bg-[#EAE2D3]/35 dark:hover:bg-[#24221E]/35 transition-colors ${
                        isOverdue ? 'bg-[#BE123C]/[0.03]' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(t.id);
                        }}
                        aria-label={`Select ${t.title}`}
                        className="mt-1 text-[#665F54] hover:text-[#FF6A00] shrink-0"
                      >
                        {selectedIds.has(t.id) ? (
                          <CheckSquare className="w-4 h-4 text-[#FF6A00]" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={t.status === 'completed'}
                        aria-label={t.status === 'completed' ? `Reopen ${t.title}` : `Complete ${t.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleQuickComplete(t);
                        }}
                        className={`mt-1 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          t.status === 'completed'
                            ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                            : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                        }`}
                      >
                        {t.status === 'completed' && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[15px] font-semibold ${
                              t.status === 'completed'
                                ? 'line-through text-[#665F54] dark:text-[#A9A193]'
                                : 'text-[#292723] dark:text-[#F5F0E6]'
                            }`}
                          >
                            {t.title}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${priorityStyle(t.priority)}`}>
                            {t.priority}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6]">
                            {catDef?.shortLabel ?? t.category}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193]">
                            {t.status === 'todo'
                              ? 'To do'
                              : t.status === 'in_progress'
                              ? 'In progress'
                              : 'Done'}
                          </span>
                          {isOverdue && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#BE123C]/15 text-[#9F1239] dark:text-[#FDA4AF]">
                              Overdue
                            </span>
                          )}
                        </div>

                        {t.description && (
                          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] line-clamp-1">
                            {t.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                          {subj && (
                            <span className="inline-flex items-center gap-1.5 font-medium text-[#292723] dark:text-[#F5F0E6]">
                              <span
                                className="w-2 h-2 rounded-sm shrink-0"
                                style={{ backgroundColor: subj.color }}
                              />
                              {subj.name}
                            </span>
                          )}
                          {ch && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenChapter(ch);
                              }}
                              className="hover:text-[#FF6A00] hover:underline truncate max-w-[240px]"
                            >
                              {ch.number ? `${ch.number}. ` : ''}
                              {ch.title}
                            </button>
                          )}
                          {top && <span>Topic: {top.title}</span>}
                          {t.dueDate && (
                            <span className={isOverdue ? 'text-[#9F1239] dark:text-[#FDA4AF] font-semibold' : ''}>
                              Due {formatShortDate(t.dueDate)}
                              {t.dueTime ? ` ${t.dueTime}` : ''}
                            </span>
                          )}
                          {t.plannedDate && <span>Planned {formatShortDate(t.plannedDate)}</span>}
                          {(t.estimatedMinutes > 0 || t.actualMinutes > 0) && (
                            <span>
                              Est {t.estimatedMinutes}m{t.actualMinutes > 0 ? ` · ${t.actualMinutes}m logged` : ''}
                            </span>
                          )}
                          {t.subtasks.length > 0 && (
                            <span>
                              Checklist {doneSubtasks}/{t.subtasks.length}
                            </span>
                          )}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {renderMoveToMenu(t, kanbanColumnsData[t.status])}
                        {t.status !== 'completed' && !t.archived && (
                          <button
                            type="button"
                            onClick={() => onStartTaskSession(t)}
                            aria-label={`Start focus timer for ${t.title}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-lg"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Focus
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleArchive(t)}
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

      {/* SLIDE-OVER SIDE PANEL (View & Edit All Fields + Checklist) */}
      {panelOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#10100E]/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={editingTask ? 'Edit Task' : 'New Study Task'}
          onClick={() => !formBusy && setPanelOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl h-full bg-[#FCF9F4] dark:bg-[#191815] border-l border-[#DDD4C3] dark:border-[#2F2C27] shadow-2xl flex flex-col"
          >
            {/* Panel Header */}
            <div className="px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193]">
                  {editingTask ? 'Task details & edit' : 'Create new task'}
                </p>
                <h2 className="font-display text-[19px] font-semibold truncate">
                  {editingTask ? editingTask.title : 'New Study Task'}
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {editingTask && editingTask.status !== 'completed' && !editingTask.archived && (
                  <button
                    type="button"
                    onClick={() => onStartTaskSession(editingTask)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Focus
                  </button>
                )}
                {editingTask && (
                  <button
                    type="button"
                    onClick={() => handleToggleArchive(editingTask)}
                    title={editingTask.archived ? 'Restore task' : 'Archive task'}
                    aria-label={editingTask.archived ? 'Restore task' : 'Archive task'}
                    className="p-1.5 text-[#665F54] hover:text-[#FF6A00] rounded-lg"
                  >
                    {editingTask.archived ? (
                      <RotateCcw className="w-4 h-4" />
                    ) : (
                      <Archive className="w-4 h-4" />
                    )}
                  </button>
                )}
                {editingTask && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(editingTask)}
                    title="Delete task"
                    aria-label="Delete task"
                    className="p-1.5 text-[#665F54] hover:text-[#BE123C] rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => !formBusy && setPanelOpen(false)}
                  aria-label="Close side panel"
                  className="p-1.5 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <form
              id="task-side-panel-form"
              onSubmit={handleSubmitSidePanel}
              className="flex-1 overflow-y-auto p-6 space-y-4"
            >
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

              <div>
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Description / Notes
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Question numbers, textbook pages, or context…"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Column / Status
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as StudyTaskStatus)}
                    className={inputClass}
                  >
                    <option value="todo">To do</option>
                    <option value="in_progress">In progress</option>
                    <option value="completed">Done</option>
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
                    Type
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193]">
                      Chapter
                    </label>
                    {formChapterId && (
                      <button
                        type="button"
                        onClick={() => {
                          const ch = chapterMap.get(formChapterId);
                          if (ch) onOpenChapter(ch);
                        }}
                        className="text-[11px] font-semibold text-[#FF6A00] hover:underline"
                      >
                        Open chapter
                      </button>
                    )}
                  </div>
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
              </div>

              {formChapterId && formTopics.length > 0 && (
                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Subtopic
                  </label>
                  <select
                    value={formTopicId}
                    onChange={(e) => setFormTopicId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Optional</option>
                    {formTopics.map((tp) => (
                      <option key={tp.id} value={tp.id}>
                        {tp.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                    Est. time (m)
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={formTags}
                    onChange={(e) => setFormTags(e.target.value)}
                    placeholder="e.g. pyq, weak-topic, formula"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Logged time (m)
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

              {/* Checklist / Subtasks */}
              <div className="space-y-2 pt-3 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-semibold text-[#665F54] dark:text-[#A9A193]">
                    Checklist ({formSubtasks.filter((s) => s.completed).length}/{formSubtasks.length})
                  </label>
                  <Clock className="w-3.5 h-3.5 text-[#665F54] dark:text-[#A9A193]" />
                </div>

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
                    placeholder="Add checklist item…"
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
                  <ul className="space-y-1.5 pt-1">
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
                          aria-label={`Remove ${st.title}`}
                          className="p-1 text-[#665F54] hover:text-[#FF6A00]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </form>

            {/* Panel Footer */}
            <div className="px-6 py-4 border-t border-[#DDD4C3] dark:border-[#2F2C27] flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                disabled={formBusy}
                onClick={() => setPanelOpen(false)}
                className="px-4 py-2 text-[14px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="task-side-panel-form"
                disabled={formBusy}
                className="px-5 py-2 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl disabled:opacity-50"
              >
                {formBusy ? 'Saving…' : editingTask ? 'Save Changes' : 'Create Task'}
              </button>
            </div>
          </aside>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete task?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.title}"? You can also undo right after deleting.`
            : ''
        }
        confirmLabel="Delete Task"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await handleDeleteWithUndo(target);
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
