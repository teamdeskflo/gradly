import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Info,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import type { Chapter, Subject, Topic, Workspace } from '../types/kmax';
import {
  DEFAULT_REVISION_INTERVALS,
  REVISION_INTERVAL_PRESETS,
  type RevisionItemRecord,
  type RevisionLogRecord,
  type RevisionPriorityLevel,
  type RevisionSettingsRecord,
} from '../types/revision';
import type { CreateRevisionItemInput } from '../lib/revisionService';
import {
  computeNextIntervalSchedule,
  formatIntervalsSummary,
  getRevisionBucket,
  sanitizeIntervals,
  sortRevisionItemsByPriority,
  summarizeRevisionHistory,
} from '../lib/revisionMath';
import { addDaysToDateKey, formatShortDate, getLocalDateKey } from '../lib/planningMath';
import type { AppPageId, RouteQuery } from '../lib/router';
import { Breadcrumbs } from './Breadcrumbs';
import { ConfirmDialog } from './ConfirmDialog';

type RevisionTab = 'queue' | 'upcoming' | 'history' | 'settings';
type QueueFilter = 'all_due' | 'due_today' | 'overdue';

interface RevisionEngineViewProps {
  workspace: Workspace;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  revisionItems: RevisionItemRecord[];
  revisionLogs: RevisionLogRecord[];
  revisionSettings: RevisionSettingsRecord;
  rulesBlocked?: boolean;
  initialTab?: string;
  initialSubjectId?: string;
  initialChapterId?: string;
  initialRevisionId?: string;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onStartFocusTimer: (params: {
    mode: 'pomodoro' | 'stopwatch';
    presetLabel: string;
    focusMinutes: number;
    breakMinutes: number;
    subjectId?: string;
    chapterId?: string;
    title?: string;
  }) => void;
  onSaveSettings: (input: {
    defaultIntervals: number[];
    autoAdjustByConfidence: boolean;
    targetConfidence: number;
  }) => Promise<void>;
  onCreateRevisionItem: (input: CreateRevisionItemInput) => Promise<void>;
  onLogReview: (
    item: RevisionItemRecord,
    input: {
      confidenceBefore: number;
      confidenceAfter: number;
      notes?: string;
      customNextDueDate?: string;
      customStepIndex?: number;
      intervalsOverride?: number[];
      markMastered?: boolean;
    }
  ) => Promise<void>;
  onRescheduleItem: (
    item: RevisionItemRecord,
    newDueDate: string,
    reason?: string
  ) => Promise<void>;
  onUpdateRevisionItem: (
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
      status: RevisionItemRecord['status'];
      dueDate: string;
    }>,
    logReason?: string
  ) => Promise<void>;
  onDeleteRevisionItem: (item: RevisionItemRecord) => Promise<void>;
}

function priorityBadgeStyle(level: RevisionPriorityLevel): string {
  switch (level) {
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

function formatLogTimestamp(val: RevisionLogRecord['createdAt']): string {
  if (!val) return 'Just now';
  if (typeof val === 'string') {
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return val;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  if (typeof val === 'object' && 'toDate' in val && typeof val.toDate === 'function') {
    return val.toDate().toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return 'Just now';
}

export function RevisionEngineView({
  workspace,
  subjects,
  chapters,
  topics,
  revisionItems,
  revisionLogs,
  revisionSettings,
  rulesBlocked = false,
  initialTab,
  initialSubjectId,
  initialChapterId,
  initialRevisionId,
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onStartFocusTimer,
  onSaveSettings,
  onCreateRevisionItem,
  onLogReview,
  onRescheduleItem,
  onUpdateRevisionItem,
  onDeleteRevisionItem,
}: RevisionEngineViewProps) {
  const todayKey = getLocalDateKey();
  const activeSubjects = useMemo(
    () => subjects.filter((s) => s.enabled && !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);

  const [tab, setTab] = useState<RevisionTab>(() => {
    if (initialTab === 'upcoming' || initialTab === 'history' || initialTab === 'settings') {
      return initialTab;
    }
    return 'queue';
  });
  const [queueFilter, setQueueFilter] = useState<QueueFilter>(() =>
    initialTab === 'overdue' ? 'overdue' : initialTab === 'due' ? 'due_today' : 'all_due'
  );

  useEffect(() => {
    if (initialTab === 'upcoming' || initialTab === 'history' || initialTab === 'settings') {
      setTab(initialTab);
    } else if (initialTab === 'overdue') {
      setTab('queue');
      setQueueFilter('overdue');
    } else if (initialTab === 'due') {
      setTab('queue');
      setQueueFilter('due_today');
    }
  }, [initialTab]);

  const [subjectFilter, setSubjectFilter] = useState(initialSubjectId || 'all');
  const [chapterFilter, setChapterFilter] = useState(initialChapterId || 'all');
  const [searchText, setSearchText] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add revision item state
  const [addOpen, setAddOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubjectId, setNewSubjectId] = useState(initialSubjectId || '');
  const [newChapterId, setNewChapterId] = useState(initialChapterId || '');
  const [newDueDate, setNewDueDate] = useState(todayKey);
  const [newIntervalsText, setNewIntervalsText] = useState(
    (revisionSettings.defaultIntervals || DEFAULT_REVISION_INTERVALS).join(', ')
  );
  const [newConfidence, setNewConfidence] = useState(2);
  const [newImportance, setNewImportance] = useState(3);
  const [newNotes, setNewNotes] = useState('');

  // Active Review Check-in Modal
  const [reviewingItem, setReviewingItem] = useState<RevisionItemRecord | null>(null);
  const [confBefore, setConfBefore] = useState(3);
  const [confAfter, setConfAfter] = useState(4);
  const [reviewNotes, setReviewNotes] = useState('');
  const [customNextDate, setCustomNextDate] = useState('');
  const [markMastered, setMarkMastered] = useState(false);

  // Reschedule Modal
  const [rescheduleItem, setRescheduleItem] = useState<RevisionItemRecord | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(addDaysToDateKey(todayKey, 1));
  const [rescheduleReason, setRescheduleReason] = useState('');

  // Edit Item Modal
  const [editingItem, setEditingItem] = useState<RevisionItemRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubjectId, setEditSubjectId] = useState('');
  const [editChapterId, setEditChapterId] = useState('');
  const [editIntervalsText, setEditIntervalsText] = useState('');
  const [editStepIndex, setEditStepIndex] = useState(0);
  const [editImportance, setEditImportance] = useState(3);
  const [editConfidence, setEditConfidence] = useState(3);
  const [editDueDate, setEditDueDate] = useState(todayKey);
  const [editNotes, setEditNotes] = useState('');

  // Settings Tab State
  const [settingsIntervalsText, setSettingsIntervalsText] = useState(
    (revisionSettings.defaultIntervals || DEFAULT_REVISION_INTERVALS).join(', ')
  );
  const [settingsAutoAdjust, setSettingsAutoAdjust] = useState(
    revisionSettings.autoAdjustByConfidence
  );
  const [settingsTargetConf, setSettingsTargetConf] = useState(revisionSettings.targetConfidence || 4);
  const [savingSettings, setSavingSettings] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<RevisionItemRecord | null>(null);

  useEffect(() => {
    setSettingsIntervalsText(
      (revisionSettings.defaultIntervals || DEFAULT_REVISION_INTERVALS).join(', ')
    );
    setSettingsAutoAdjust(revisionSettings.autoAdjustByConfidence);
    setSettingsTargetConf(revisionSettings.targetConfidence || 4);
  }, [revisionSettings]);

  // Open target item if deep-linked via revisionId
  useEffect(() => {
    if (!initialRevisionId) return;
    const found = revisionItems.find((r) => r.id === initialRevisionId);
    if (!found) return;
    const bucket = getRevisionBucket(found, todayKey);
    if (bucket === 'upcoming') {
      setTab('upcoming');
    } else if (bucket === 'overdue') {
      setTab('queue');
      setQueueFilter('overdue');
    } else if (bucket === 'due_today') {
      setTab('queue');
      setQueueFilter('due_today');
    }
  }, [initialRevisionId, revisionItems, todayKey]);

  const sortedAll = useMemo(
    () =>
      sortRevisionItemsByPriority(revisionItems, {
        todayKey,
        chapterMap,
        examDate: workspace.examDate,
      }),
    [revisionItems, todayKey, chapterMap, workspace.examDate]
  );

  const filteredAll = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return sortedAll.filter(({ item, priority }) => {
      if (item.status === 'archived') return false;
      if (subjectFilter !== 'all' && item.subjectId !== subjectFilter) return false;
      if (chapterFilter !== 'all' && item.chapterId !== chapterFilter) return false;
      if (q) {
        const subjName = (subjectMap.get(item.subjectId)?.name ?? '').toLowerCase();
        const chTitle = (chapterMap.get(item.chapterId)?.title ?? '').toLowerCase();
        const hay = `${item.title} ${item.notes} ${subjName} ${chTitle} ${priority.explanation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedAll, searchText, subjectFilter, chapterFilter, subjectMap, chapterMap]);

  const overdueList = useMemo(
    () => filteredAll.filter(({ item }) => getRevisionBucket(item, todayKey) === 'overdue'),
    [filteredAll, todayKey]
  );
  const dueTodayList = useMemo(
    () => filteredAll.filter(({ item }) => getRevisionBucket(item, todayKey) === 'due_today'),
    [filteredAll, todayKey]
  );
  const allDueList = useMemo(
    () =>
      filteredAll.filter(({ item }) => {
        const b = getRevisionBucket(item, todayKey);
        return b === 'overdue' || b === 'due_today';
      }),
    [filteredAll, todayKey]
  );
  const upcomingList = useMemo(
    () =>
      filteredAll
        .filter(({ item }) => getRevisionBucket(item, todayKey) === 'upcoming')
        .sort((a, b) => a.item.dueDate.localeCompare(b.item.dueDate) || b.priority.score - a.priority.score),
    [filteredAll, todayKey]
  );
  const inactiveList = useMemo(
    () =>
      filteredAll.filter(({ item }) => item.status === 'paused' || item.status === 'mastered'),
    [filteredAll]
  );

  const visibleQueueList = useMemo(() => {
    if (queueFilter === 'overdue') return overdueList;
    if (queueFilter === 'due_today') return dueTodayList;
    return allDueList;
  }, [queueFilter, overdueList, dueTodayList, allDueList]);

  const filteredLogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return [...revisionLogs]
      .filter((log) => {
        if (subjectFilter !== 'all' && log.subjectId !== subjectFilter) return false;
        if (chapterFilter !== 'all' && log.chapterId !== chapterFilter) return false;
        if (q) {
          const hay = `${log.itemTitle} ${log.reason} ${log.action}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ta =
          typeof a.createdAt === 'string'
            ? Date.parse(a.createdAt) || 0
            : a.createdAt?.toMillis?.() ?? 0;
        const tb =
          typeof b.createdAt === 'string'
            ? Date.parse(b.createdAt) || 0
            : b.createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
  }, [revisionLogs, subjectFilter, chapterFilter, searchText]);

  const historySummary = useMemo(() => summarizeRevisionHistory(revisionLogs), [revisionLogs]);

  // Chapters eligible to quickly add to spaced revision (flagged Needs review, Completed, or low confidence and not already tracked)
  const trackedChapterIds = useMemo(
    () => new Set(revisionItems.filter((r) => r.status !== 'archived' && r.chapterId).map((r) => r.chapterId)),
    [revisionItems]
  );
  const importableChapters = useMemo(
    () =>
      chapters.filter(
        (c) =>
          !c.archived &&
          !trackedChapterIds.has(c.id) &&
          (c.status === 'Needs review' ||
            c.status === 'Completed' ||
            (c.confidence > 0 && c.confidence <= 3))
      ),
    [chapters, trackedChapterIds]
  );

  const openReviewModal = (item: RevisionItemRecord) => {
    const linkedCh = item.chapterId ? chapterMap.get(item.chapterId) : undefined;
    const initialConf = item.currentConfidence > 0 ? item.currentConfidence : linkedCh?.confidence || 3;
    setReviewingItem(item);
    setConfBefore(initialConf);
    setConfAfter(Math.min(5, Math.max(1, initialConf)));
    setReviewNotes('');
    setCustomNextDate('');
    setMarkMastered(false);
  };

  const reviewPreview = useMemo(() => {
    if (!reviewingItem) return null;
    return computeNextIntervalSchedule({
      intervals: reviewingItem.intervals,
      currentStepIndex: reviewingItem.currentStepIndex,
      confidenceBefore: confBefore,
      confidenceAfter: confAfter,
      autoAdjustByConfidence: revisionSettings.autoAdjustByConfidence,
      baseDateKey: todayKey,
    });
  }, [reviewingItem, confBefore, confAfter, revisionSettings.autoAdjustByConfidence, todayKey]);

  const openRescheduleModal = (item: RevisionItemRecord) => {
    setRescheduleItem(item);
    setRescheduleDate(addDaysToDateKey(todayKey, 1));
    setRescheduleReason('');
  };

  const openEditModal = (item: RevisionItemRecord) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditSubjectId(item.subjectId);
    setEditChapterId(item.chapterId);
    setEditIntervalsText(sanitizeIntervals(item.intervals).join(', '));
    setEditStepIndex(item.currentStepIndex);
    setEditImportance(item.importance);
    setEditConfidence(item.currentConfidence);
    setEditDueDate(item.dueDate || todayKey);
    setEditNotes(item.notes);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    setErrorBanner(null);
    setBusyId('create');
    try {
      await onCreateRevisionItem({
        title,
        subjectId: newSubjectId,
        chapterId: newChapterId,
        dueDate: newDueDate || todayKey,
        intervals: sanitizeIntervals(newIntervalsText),
        initialConfidence: newConfidence,
        importance: newImportance,
        notes: newNotes,
      });
      setAddOpen(false);
      setNewTitle('');
      setNewNotes('');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create revision item.');
    } finally {
      setBusyId(null);
    }
  };

  const handleImportEligibleChapters = async () => {
    if (importableChapters.length === 0) return;
    setErrorBanner(null);
    setBusyId('import');
    try {
      for (const ch of importableChapters.slice(0, 15)) {
        await onCreateRevisionItem({
          subjectId: ch.subjectId,
          chapterId: ch.id,
          title: ch.number ? `${ch.number}. ${ch.title}` : ch.title,
          dueDate: todayKey,
          intervals: revisionSettings.defaultIntervals,
          initialConfidence: ch.confidence || 2,
          importance: ch.importance || 3,
        });
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to import chapters.');
    } finally {
      setBusyId(null);
    }
  };

  const renderItemCard = (
    item: RevisionItemRecord,
    priority: ReturnType<typeof sortRevisionItemsByPriority>[number]['priority']
  ) => {
    const subj = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
    const ch = item.chapterId ? chapterMap.get(item.chapterId) : undefined;
    const safeIntervals = sanitizeIntervals(item.intervals);
    const stepDays = safeIntervals[Math.min(item.currentStepIndex, safeIntervals.length - 1)];
    const bucket = getRevisionBucket(item, todayKey);
    const isOverdue = bucket === 'overdue';
    const isDueToday = bucket === 'due_today';
    const isHighlighted = initialRevisionId === item.id;
    const topicCount = ch ? topics.filter((t) => !t.archived && t.chapterId === ch.id).length : 0;

    return (
      <article
        key={item.id}
        className={`rounded-2xl border p-5 transition-colors space-y-3 ${
          isHighlighted
            ? 'border-[#FF6A00] bg-[#FCF9F4] dark:bg-[#191815] ring-2 ring-[#FF6A00]/30'
            : isOverdue
            ? 'border-rose-500/60 bg-rose-500/[0.04] dark:bg-rose-950/20'
            : 'border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815]'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {subj && (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#665F54] dark:text-[#A9A193]">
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
                  onClick={() => onOpenChapter(ch)}
                  className="text-[12px] font-semibold text-[#FF6A00] hover:underline truncate max-w-[260px]"
                >
                  Open chapter{topicCount > 0 ? ` (${topicCount} topics)` : ''}
                </button>
              )}
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold tabular-nums ${priorityBadgeStyle(
                  priority.level
                )}`}
              >
                {priority.level} · Priority {priority.score}/100
              </span>
              {isOverdue && (
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-600 text-white tabular-nums">
                  Overdue ({priority.overdueDays}d)
                </span>
              )}
              {isDueToday && (
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#FF6A00]/15 text-[#FF6A00]">
                  Due today
                </span>
              )}
              {item.status !== 'active' && (
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#EAE2D3] dark:bg-[#24221E] capitalize">
                  {item.status}
                </span>
              )}
            </div>

            <h3 className="font-display text-[17px] font-bold text-[#292723] dark:text-[#F5F0E6]">
              {item.title}
            </h3>

            {/* Explained priority bar */}
            <div className="flex items-start gap-2 rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] px-3 py-2 text-[12px] text-[#665F54] dark:text-[#A9A193]">
              <Info className="w-3.5 h-3.5 text-[#FF6A00] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <span className="font-semibold text-[#292723] dark:text-[#F5F0E6]">Why ranked here: </span>
                <span>{priority.explanation}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[#FF6A00]" />
                Due: <strong className="text-[#292723] dark:text-[#F5F0E6]">{formatShortDate(item.dueDate)}</strong>
              </span>
              <span>
                Step {Math.min(item.currentStepIndex + 1, safeIntervals.length)}/{safeIntervals.length} ({stepDays}d) · Schedule: {formatIntervalsSummary(safeIntervals)}
              </span>
              <span>
                Confidence:{' '}
                <strong className="text-[#292723] dark:text-[#F5F0E6]">
                  {item.currentConfidence > 0 ? `${item.currentConfidence}/5` : 'Unrated'}
                </strong>
                {item.confidenceBefore > 0 && item.confidenceAfter > 0 && item.reviewCount > 0
                  ? ` (last: ${item.confidenceBefore}->${item.confidenceAfter})`
                  : ''}
              </span>
              <span>
                {item.reviewCount} review{item.reviewCount === 1 ? '' : 's'}
                {item.rescheduleCount > 0 ? ` · ${item.rescheduleCount} rescheduled` : ''}
              </span>
            </div>

            {item.notes && (
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] line-clamp-2">
                {item.notes}
              </p>
            )}
          </div>

          <div className="flex flex-wrap lg:flex-col items-stretch lg:items-end gap-2 shrink-0">
            {item.status === 'active' ? (
              <button
                type="button"
                onClick={() => openReviewModal(item)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                Revise Now
              </button>
            ) : (
              <button
                type="button"
                disabled={busyId === item.id}
                onClick={async () => {
                  setBusyId(item.id);
                  try {
                    await onUpdateRevisionItem(
                      item,
                      { status: 'active', dueDate: todayKey },
                      'Resumed revision item'
                    );
                  } finally {
                    setBusyId(null);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                Resume to Queue
              </button>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => openRescheduleModal(item)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg"
                title="Reschedule keeping full history"
              >
                <Clock className="w-3.5 h-3.5 text-[#FF6A00]" />
                Reschedule
              </button>
              <button
                type="button"
                onClick={() => openEditModal(item)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg"
                title="Edit intervals or details"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Intervals
              </button>
              <button
                type="button"
                onClick={() =>
                  onStartFocusTimer({
                    mode: 'pomodoro',
                    presetLabel: '25 / 5',
                    focusMinutes: 25,
                    breakMinutes: 5,
                    subjectId: item.subjectId,
                    chapterId: item.chapterId,
                    title: `Revise: ${item.title}`,
                  })
                }
                aria-label={`Start focus timer for ${item.title}`}
                className="p-1.5 border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg text-[#FF6A00]"
                title="Start 25m focus timer"
              >
                <Timer className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onNavigateRoute('ai', {
                    subject: item.subjectId || undefined,
                    chapter: item.chapterId || undefined,
                    mode: 'quizzes',
                  })
                }
                aria-label={`Quiz me with AI on ${item.title}`}
                className="p-1.5 border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg text-[#FF6A00]"
                title="Practice quiz with AI"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>
              {item.status === 'active' && (
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={async () => {
                    setBusyId(item.id);
                    try {
                      await onUpdateRevisionItem(item, { status: 'paused' }, 'Paused by student');
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  aria-label={`Pause ${item.title}`}
                  title="Pause item"
                  className="p-1.5 border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg text-[#665F54] dark:text-[#A9A193]"
                >
                  <Pause className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(item)}
                aria-label={`Delete ${item.title}`}
                title="Delete revision item"
                className="p-1.5 border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-rose-500 hover:text-rose-600 rounded-lg text-[#665F54] dark:text-[#A9A193]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigateRoute('home') },
          { label: 'Revision Centre' },
        ]}
        onBack={onBack}
      />

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            Spaced-Revision Centre
          </h1>
          <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] mt-1">
            Adaptive intervals ({formatIntervalsSummary(revisionSettings.defaultIntervals)}), before/after confidence tracking, explained priority, and non-destructive reschedule history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {importableChapters.length > 0 && (
            <button
              type="button"
              disabled={busyId === 'import'}
              onClick={handleImportEligibleChapters}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] hover:border-[#FF6A00] rounded-xl"
            >
              <Play className="w-3.5 h-3.5 text-[#FF6A00]" />
              {busyId === 'import'
                ? 'Adding…'
                : `Pull ${Math.min(15, importableChapters.length)} Review Chapters`}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setNewIntervalsText(
                (revisionSettings.defaultIntervals || DEFAULT_REVISION_INTERVALS).join(', ')
              );
              setAddOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add Revision Item
          </button>
        </div>
      </div>

      {rulesBlocked && (
        <div className="rounded-xl border border-[#FF6A00]/60 bg-[#FF6A00]/10 px-4 py-3 text-[13px] text-[#292723] dark:text-[#F5F0E6]">
          Firestore security rules for spaced-revision collections are not deployed on project{' '}
          <span className="font-semibold">trygradly</span> yet. Your revision schedule, interval edits, confidence logs, and reschedule history are saved locally in this browser until rules are published.
        </div>
      )}

      {errorBanner && (
        <div className="rounded-xl border border-rose-500/60 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorBanner}
          </span>
          <button type="button" onClick={() => setErrorBanner(null)} className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setTab('queue');
            setQueueFilter('overdue');
          }}
          className={`text-left rounded-2xl p-4 border transition-colors ${
            overdueList.length > 0
              ? 'border-rose-500/60 bg-rose-500/[0.06] dark:bg-rose-950/20'
              : 'border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815]'
          }`}
        >
          <p className="text-[12px] font-semibold text-[#665F54] dark:text-[#A9A193]">Overdue</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1">{overdueList.length}</p>
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
            Highest priority boost
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('queue');
            setQueueFilter('due_today');
          }}
          className="text-left rounded-2xl p-4 border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FF6A00] text-[#292723]"
        >
          <p className="text-[12px] font-semibold">Due Today</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1">{dueTodayList.length}</p>
          <p className="text-[12px] mt-0.5">
            {allDueList.length} total actionable now
          </p>
        </button>

        <button
          type="button"
          onClick={() => setTab('upcoming')}
          className="text-left rounded-2xl p-4 border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] hover:border-[#FF6A00]"
        >
          <p className="text-[12px] font-semibold text-[#665F54] dark:text-[#A9A193]">Upcoming</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1">{upcomingList.length}</p>
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
            Scheduled on intervals
          </p>
        </button>

        <button
          type="button"
          onClick={() => setTab('history')}
          className="text-left rounded-2xl p-4 border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#292723] dark:bg-[#191815] text-[#F5F0E6] hover:border-[#FF6A00]"
        >
          <p className="text-[12px] font-semibold text-[#A9A193]">Revision History</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1">
            {historySummary.totalReviews}
          </p>
          <p className="text-[12px] text-[#A9A193] mt-0.5 tabular-nums">
            Avg Δ conf:{' '}
            {historySummary.averageConfidenceGain >= 0
              ? `+${historySummary.averageConfidenceGain}`
              : historySummary.averageConfidenceGain}{' '}
            · {historySummary.totalReschedules} reschedules
          </p>
        </button>
      </div>

      {/* Tabs + Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-2">
        <div className="flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'queue', label: `Due & Overdue (${allDueList.length})`, icon: CheckCircle2 },
              { id: 'upcoming', label: `Upcoming (${upcomingList.length})`, icon: Calendar },
              { id: 'history', label: `History (${filteredLogs.length})`, icon: History },
              { id: 'settings', label: 'Intervals & Setup', icon: Settings },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-semibold rounded-xl whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#FF6A00] text-[#292723]'
                    : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-[#665F54] dark:text-[#A9A193] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search items or reasons…"
              className="w-full pl-8 pr-3 py-1.5 text-[13px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
            />
          </div>
          <select
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value);
              setChapterFilter('all');
            }}
            aria-label="Filter by subject"
            className="px-3 py-1.5 text-[13px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          >
            <option value="all">All subjects</option>
            {activeSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tab 1: Due & Overdue Queue */}
      {tab === 'queue' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] p-1">
              {(
                [
                  { id: 'all_due', label: `All Actionable (${allDueList.length})` },
                  { id: 'overdue', label: `Overdue (${overdueList.length})` },
                  { id: 'due_today', label: `Due Today (${dueTodayList.length})` },
                ] as const
              ).map((seg) => (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => setQueueFilter(seg.id)}
                  className={`px-3 py-1 text-[12px] font-semibold rounded-lg transition-colors ${
                    queueFilter === seg.id
                      ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                      : 'text-[#665F54] dark:text-[#A9A193]'
                  }`}
                >
                  {seg.label}
                </button>
              ))}
            </div>
            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
              Sorted by explained priority score (overdue age, confidence gap, importance &amp; exam proximity).
            </p>
          </div>

          {visibleQueueList.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
              <CheckCircle2 className="w-7 h-7 text-[#FF6A00] mx-auto" />
              <p className="font-display text-[17px] font-semibold">
                {revisionItems.length === 0
                  ? 'No revision items scheduled yet'
                  : 'All caught up in this view'}
              </p>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] max-w-md mx-auto">
                Add any chapter or topic to spaced repetition, or import chapters currently marked Completed or Needs review.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {importableChapters.length > 0 && (
                  <button
                    type="button"
                    onClick={handleImportEligibleChapters}
                    className="px-4 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
                  >
                    Pull {Math.min(15, importableChapters.length)} Review Chapters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAddOpen(true)}
                  className="px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
                >
                  Add Revision Item
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleQueueList.map(({ item, priority }) => renderItemCard(item, priority))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Upcoming & Paused/Mastered */}
      {tab === 'upcoming' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
              Items scheduled for future dates. You can still revise early, edit intervals, or reschedule with history.
            </p>
            {inactiveList.length > 0 && (
              <button
                type="button"
                onClick={() => setShowInactive((v) => !v)}
                className="text-[13px] font-semibold text-[#FF6A00] hover:underline"
              >
                {showInactive
                  ? 'Hide paused & mastered'
                  : `Show paused & mastered (${inactiveList.length})`}
              </button>
            )}
          </div>

          {upcomingList.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-8 text-center text-[14px] text-[#665F54] dark:text-[#A9A193]">
              No upcoming spaced revisions scheduled yet.
            </div>
          ) : (
            <div className="space-y-3">
              {upcomingList.map(({ item, priority }) => renderItemCard(item, priority))}
            </div>
          )}

          {showInactive && inactiveList.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
              <h2 className="font-display text-[17px] font-bold">
                Paused &amp; Mastered ({inactiveList.length})
              </h2>
              {inactiveList.map(({ item, priority }) => renderItemCard(item, priority))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Immutable Revision & Reschedule History */}
      {tab === 'history' && (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[18px] font-semibold">
                Revision &amp; Reschedule Audit Log
              </h2>
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                Every check-in, confidence before/after change, interval edit, and reschedule is preserved permanently.
              </p>
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-10 text-center text-[14px] text-[#665F54] dark:text-[#A9A193]">
              No revision history recorded yet. Log your first revision check-in or reschedule to start your timeline.
            </div>
          ) : (
            <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {filteredLogs.map((log) => {
                const subj = log.subjectId ? subjectMap.get(log.subjectId) : undefined;
                const ch = log.chapterId ? chapterMap.get(log.chapterId) : undefined;
                return (
                  <li key={log.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                            log.action === 'reviewed' || log.action === 'mastered'
                              ? 'bg-[#FF6A00] text-[#292723]'
                              : log.action === 'rescheduled'
                              ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#F5F0E6] dark:text-[#292723]'
                              : 'bg-[#EAE2D3] text-[#292723] dark:bg-[#24221E] dark:text-[#F5F0E6]'
                          }`}
                        >
                          {log.action.replace('_', ' ')}
                        </span>
                        <span className="font-semibold text-[14px] text-[#292723] dark:text-[#F5F0E6]">
                          {log.itemTitle}
                        </span>
                        {subj && (
                          <span className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                            · {subj.name}
                          </span>
                        )}
                        {ch && (
                          <button
                            type="button"
                            onClick={() => onOpenChapter(ch)}
                            className="text-[12px] font-semibold text-[#FF6A00] hover:underline"
                          >
                            Open chapter
                          </button>
                        )}
                      </div>
                      <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                        {log.action === 'rescheduled'
                          ? `Moved ${formatShortDate(log.scheduledForDate)} -> ${formatShortDate(log.nextDueDate)}`
                          : log.action === 'reviewed' || log.action === 'mastered'
                          ? `Confidence ${log.confidenceBefore}/5 -> ${log.confidenceAfter}/5 · Next interval ${log.intervalDaysUsed}d (${formatShortDate(log.nextDueDate)})`
                          : log.nextDueDate
                          ? `Scheduled for ${formatShortDate(log.nextDueDate)}`
                          : ''}
                        {log.reason ? ` · ${log.reason}` : ''}
                      </p>
                    </div>
                    <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums shrink-0">
                      {formatLogTimestamp(log.createdAt)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Tab 4: Editable Intervals & Presets */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingSettings(true);
              setErrorBanner(null);
              try {
                const parsed = sanitizeIntervals(settingsIntervalsText);
                await onSaveSettings({
                  defaultIntervals: parsed,
                  autoAdjustByConfidence: settingsAutoAdjust,
                  targetConfidence: settingsTargetConf,
                });
                setSettingsIntervalsText(parsed.join(', '));
              } catch (err) {
                setErrorBanner(err instanceof Error ? err.message : 'Failed to save intervals.');
              } finally {
                setSavingSettings(false);
              }
            }}
            className="lg:col-span-7 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-5"
          >
            <div>
              <h2 className="font-display text-[19px] font-semibold">
                Workspace Spaced-Revision Intervals
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                Customize the default day sequence used for new items (you can also customize any item individually).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {REVISION_INTERVAL_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSettingsIntervalsText(preset.intervals.join(', '))}
                  className="text-left rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] p-3 hover:border-[#FF6A00]"
                >
                  <p className="font-display text-[13px] font-bold">{preset.label}</p>
                  <p className="text-[11px] text-[#665F54] dark:text-[#A9A193] mt-1">
                    {preset.description}
                  </p>
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[13px] font-semibold mb-1">
                Default intervals (days separated by commas)
              </label>
              <input
                type="text"
                value={settingsIntervalsText}
                onChange={(e) => setSettingsIntervalsText(e.target.value)}
                placeholder="1, 3, 7, 14, 30"
                className="w-full px-3.5 py-2.5 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl tabular-nums"
              />
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-1">
                Preview: {formatIntervalsSummary(sanitizeIntervals(settingsIntervalsText))}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex items-start gap-3 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsAutoAdjust}
                  onChange={(e) => setSettingsAutoAdjust(e.target.checked)}
                  className="mt-1 accent-[#FF6A00]"
                />
                <span>
                  <span className="block text-[13px] font-semibold">
                    Adapt interval by confidence
                  </span>
                  <span className="block text-[12px] text-[#665F54] dark:text-[#A9A193]">
                    Reset to step 1 when confidence ≤ 2/5, repeat current step at 3/5, advance at 4–5/5.
                  </span>
                </span>
              </label>

              <div className="rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] p-3.5">
                <label className="block text-[13px] font-semibold mb-1">
                  Target confidence goal
                </label>
                <select
                  value={settingsTargetConf}
                  onChange={(e) => setSettingsTargetConf(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-[14px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                >
                  {[3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}/5 {n === 4 ? '(Recommended)' : n === 5 ? '(Mastery)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2.5 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl disabled:opacity-50"
              >
                {savingSettings ? 'Saving…' : 'Save Revision Intervals'}
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-[18px] font-semibold">
              Import Chapters to Spaced Revision
            </h2>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
              {importableChapters.length > 0
                ? `${importableChapters.length} chapter${importableChapters.length === 1 ? '' : 's'} marked Completed, Needs review, or Confidence ≤ 3 are not in spaced repetition yet.`
                : 'All eligible chapters are already tracked in spaced repetition.'}
            </p>
            {importableChapters.length > 0 && (
              <>
                <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] max-h-60 overflow-y-auto">
                  {importableChapters.slice(0, 10).map((ch) => {
                    const subj = subjectMap.get(ch.subjectId);
                    return (
                      <li key={ch.id} className="py-2 flex items-center justify-between gap-2 text-[13px]">
                        <span className="truncate">
                          <span className="font-semibold">{ch.title}</span>{' '}
                          <span className="text-[#665F54] dark:text-[#A9A193]">
                            ({subj?.name ?? 'Subject'} · {ch.status})
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onCreateRevisionItem({
                              subjectId: ch.subjectId,
                              chapterId: ch.id,
                              title: ch.number ? `${ch.number}. ${ch.title}` : ch.title,
                              dueDate: todayKey,
                              intervals: revisionSettings.defaultIntervals,
                              initialConfidence: ch.confidence || 2,
                              importance: ch.importance || 3,
                            })
                          }
                          className="text-[12px] font-semibold text-[#FF6A00] hover:underline shrink-0"
                        >
                          + Add
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <button
                  type="button"
                  disabled={busyId === 'import'}
                  onClick={handleImportEligibleChapters}
                  className="w-full py-2.5 text-[13px] font-semibold bg-[#292723] text-[#F5F0E6] dark:bg-[#F5F0E6] dark:text-[#292723] rounded-xl"
                >
                  {busyId === 'import'
                    ? 'Importing…'
                    : `Import Up to ${Math.min(15, importableChapters.length)} Chapters`}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal: Add Revision Item */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add revision item"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3">
              <h2 className="font-display text-[18px] font-semibold">Schedule Spaced Revision</h2>
              <button type="button" onClick={() => setAddOpen(false)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-semibold mb-1">Subject</label>
                <select
                  value={newSubjectId}
                  onChange={(e) => {
                    setNewSubjectId(e.target.value);
                    setNewChapterId('');
                  }}
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                >
                  <option value="">General / No subject</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-semibold mb-1">Chapter (optional)</label>
                <select
                  value={newChapterId}
                  onChange={(e) => {
                    const chId = e.target.value;
                    setNewChapterId(chId);
                    const ch = chapters.find((c) => c.id === chId);
                    if (ch) {
                      if (!newTitle.trim()) setNewTitle(ch.number ? `${ch.number}. ${ch.title}` : ch.title);
                      if (ch.confidence > 0) setNewConfidence(ch.confidence);
                      setNewImportance(ch.importance || 3);
                    }
                  }}
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                >
                  <option value="">None</option>
                  {chapters
                    .filter((c) => !c.archived && (!newSubjectId || c.subjectId === newSubjectId))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.number ? `${c.number}. ` : ''}
                        {c.title}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">Revision topic / title</label>
              <input
                type="text"
                required
                maxLength={160}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Organic Reaction Mechanisms or Ch. 4 Electrochemistry"
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-semibold mb-1">First due date</label>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold mb-1">Initial confidence</label>
                <select
                  value={newConfidence}
                  onChange={(e) => setNewConfidence(Number(e.target.value))}
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}/5
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-semibold mb-1">Importance</label>
                <select
                  value={newImportance}
                  onChange={(e) => setNewImportance(Number(e.target.value))}
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}/5
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">
                Custom intervals (days, comma-separated)
              </label>
              <input
                type="text"
                value={newIntervalsText}
                onChange={(e) => setNewIntervalsText(e.target.value)}
                className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">Revision cue / notes</label>
              <textarea
                rows={2}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Key formulas, mistakes to re-check, or active recall prompt…"
                className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-4 py-2 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === 'create' || !newTitle.trim()}
                className="px-5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl disabled:opacity-50"
              >
                {busyId === 'create' ? 'Saving…' : 'Schedule Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Review Check-In (Confidence Before & After) */}
      {reviewingItem && reviewPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Log revision for ${reviewingItem.title}`}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusyId(reviewingItem.id);
              setErrorBanner(null);
              try {
                await onLogReview(reviewingItem, {
                  confidenceBefore: confBefore,
                  confidenceAfter: confAfter,
                  notes: reviewNotes.trim() || undefined,
                  customNextDueDate: customNextDate || undefined,
                  markMastered,
                });
                setReviewingItem(null);
              } catch (err) {
                setErrorBanner(err instanceof Error ? err.message : 'Failed to log revision.');
              } finally {
                setBusyId(null);
              }
            }}
            className="w-full max-w-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3 gap-3">
              <div>
                <p className="text-[12px] font-semibold text-[#FF6A00]">Revision Check-In</p>
                <h2 className="font-display text-[18px] font-bold">{reviewingItem.title}</h2>
              </div>
              <button type="button" onClick={() => setReviewingItem(null)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-[12px] font-semibold mb-1.5">Confidence BEFORE revision</p>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setConfBefore(n)}
                      className={`py-2 rounded-lg text-[13px] font-bold border transition-colors ${
                        confBefore === n
                          ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#F5F0E6] dark:text-[#292723]'
                          : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[12px] font-semibold mb-1.5">Confidence AFTER revision</p>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setConfAfter(n)}
                      className={`py-2 rounded-lg text-[13px] font-bold border transition-colors ${
                        confAfter === n
                          ? 'bg-[#FF6A00] text-[#292723] border-[#FF6A00]'
                          : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] p-3.5 space-y-1">
              <p className="text-[13px] font-semibold flex items-center justify-between gap-2">
                <span>Next scheduled review</span>
                <span className="text-[#FF6A00] tabular-nums">
                  {formatShortDate(customNextDate || reviewPreview.nextDueDate)} (
                  {reviewPreview.intervalDays}d step)
                </span>
              </p>
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                {reviewPreview.adaptationNote}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-[12px] font-semibold mb-1">
                  Override next due date (optional)
                </label>
                <input
                  type="date"
                  value={customNextDate}
                  onChange={(e) => setCustomNextDate(e.target.value)}
                  className="w-full px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl tabular-nums"
                />
              </div>
              <label className="flex items-center gap-2 text-[13px] font-semibold pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markMastered}
                  onChange={(e) => setMarkMastered(e.target.checked)}
                  className="accent-[#FF6A00]"
                />
                Mark item as mastered
              </label>
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">
                What clicked / still needs work? (optional)
              </label>
              <textarea
                rows={2}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Notes recorded in immutable revision history…"
                className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
              <button
                type="button"
                onClick={() => setReviewingItem(null)}
                className="px-4 py-2 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === reviewingItem.id}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                Save Revision ({confBefore}/5 <ArrowRight className="w-3 h-3 inline" /> {confAfter}/5)
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Reschedule Keeping History */}
      {rescheduleItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Reschedule ${rescheduleItem.title}`}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusyId(rescheduleItem.id);
              setErrorBanner(null);
              try {
                await onRescheduleItem(rescheduleItem, rescheduleDate, rescheduleReason.trim());
                setRescheduleItem(null);
              } catch (err) {
                setErrorBanner(err instanceof Error ? err.message : 'Failed to reschedule.');
              } finally {
                setBusyId(null);
              }
            }}
            className="w-full max-w-md bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3 gap-2">
              <div>
                <p className="text-[12px] font-semibold text-[#FF6A00]">
                  Reschedule (History Preserved)
                </p>
                <h2 className="font-display text-[17px] font-bold">{rescheduleItem.title}</h2>
              </div>
              <button type="button" onClick={() => setRescheduleItem(null)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Tomorrow', days: 1 },
                { label: 'In 2 days', days: 2 },
                { label: 'In 3 days', days: 3 },
                { label: 'Next week', days: 7 },
              ].map((preset) => (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => setRescheduleDate(addDaysToDateKey(todayKey, preset.days))}
                  className="px-2.5 py-1 text-[12px] font-semibold rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] hover:border-[#FF6A00]"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">New due date</label>
              <input
                type="date"
                required
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
                className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">Reason (logged in history)</label>
              <input
                type="text"
                maxLength={250}
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
                placeholder="e.g. Prioritizing tomorrow's Physics test first"
                className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              />
            </div>

            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
              Current date ({formatShortDate(rescheduleItem.dueDate)}) will remain visible in your revision audit history.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
              <button
                type="button"
                onClick={() => setRescheduleItem(null)}
                className="px-4 py-2 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === rescheduleItem.id}
                className="px-5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl disabled:opacity-50"
              >
                Confirm Reschedule
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Edit Item & Per-Item Intervals */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Edit ${editingItem.title}`}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusyId(editingItem.id);
              setErrorBanner(null);
              try {
                const parsedIntervals = sanitizeIntervals(editIntervalsText);
                await onUpdateRevisionItem(editingItem, {
                  title: editTitle.trim() || editingItem.title,
                  subjectId: editSubjectId,
                  chapterId: editChapterId,
                  intervals: parsedIntervals,
                  currentStepIndex: Math.min(editStepIndex, parsedIntervals.length - 1),
                  importance: editImportance,
                  currentConfidence: editConfidence,
                  dueDate: editDueDate || todayKey,
                  notes: editNotes,
                });
                setEditingItem(null);
              } catch (err) {
                setErrorBanner(err instanceof Error ? err.message : 'Failed to update item.');
              } finally {
                setBusyId(null);
              }
            }}
            className="w-full max-w-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3">
              <h2 className="font-display text-[18px] font-semibold">Edit Revision Item &amp; Intervals</h2>
              <button type="button" onClick={() => setEditingItem(null)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">Title</label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-semibold mb-1">Subject</label>
                <select
                  value={editSubjectId}
                  onChange={(e) => {
                    setEditSubjectId(e.target.value);
                    setEditChapterId('');
                  }}
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                >
                  <option value="">General</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-semibold mb-1">Chapter</label>
                <select
                  value={editChapterId}
                  onChange={(e) => setEditChapterId(e.target.value)}
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                >
                  <option value="">None</option>
                  {chapters
                    .filter((c) => !c.archived && (!editSubjectId || c.subjectId === editSubjectId))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">
                Custom intervals for this item (days, comma-separated)
              </label>
              <input
                type="text"
                value={editIntervalsText}
                onChange={(e) => setEditIntervalsText(e.target.value)}
                className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl tabular-nums"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[12px] font-semibold mb-1">Current step</label>
                <select
                  value={editStepIndex}
                  onChange={(e) => setEditStepIndex(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                >
                  {sanitizeIntervals(editIntervalsText).map((days, idx) => (
                    <option key={`${idx}-${days}`} value={idx}>
                      #{idx + 1} ({days}d)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-semibold mb-1">Confidence</label>
                <select
                  value={editConfidence}
                  onChange={(e) => setEditConfidence(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                >
                  <option value={0}>Unrated</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}/5
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-semibold mb-1">Importance</label>
                <select
                  value={editImportance}
                  onChange={(e) => setEditImportance(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}/5
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-semibold mb-1">Due date</label>
                <input
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="w-full px-2 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">Notes</label>
              <textarea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === editingItem.id}
                className="px-5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl disabled:opacity-50"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteItem)}
        title="Delete revision item?"
        description={
          confirmDeleteItem
            ? `Remove "${confirmDeleteItem.title}" from your spaced-revision schedule? Audit history entries will remain logged.`
            : ''
        }
        confirmLabel="Delete item"
        onConfirm={async () => {
          if (!confirmDeleteItem) return;
          const target = confirmDeleteItem;
          setConfirmDeleteItem(null);
          await onDeleteRevisionItem(target);
        }}
        onCancel={() => setConfirmDeleteItem(null)}
      />
    </div>
  );
}
