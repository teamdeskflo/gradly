import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActivityEvent,
  Chapter,
  ChapterPriority,
  ChapterStatus,
  NotesFlagKey,
  Section,
  Subject,
  Topic,
} from '../types/kmax';
import {
  calculateChapterProgress,
  calculateSubjectStats,
  calculateWorkspaceStats,
  formatMinutes,
  getNotesAvailability,
  getNotesReadiness,
} from '../lib/calculations';
import {
  type AppPageId,
  buildHashUrl,
  getFullRouteForPanel,
  type MetricPanelId,
  type NotesFilterKey,
  type RouteQuery,
  type SyllabusSortKey,
} from '../lib/router';
import { ConfirmDialog } from './ConfirmDialog';

interface MetricDetailDrawerProps {
  panel: MetricPanelId | null;
  subjects: Subject[];
  sections: Section[];
  chapters: Chapter[];
  topics: Topic[];
  activities: ActivityEvent[];
  onClose: () => void;
  onChangePanel: (next: MetricPanelId) => void;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onOpenChapter: (chapter: Chapter) => void;
  onOpenQuickAdd: (tab: 'chapter' | 'subject', subjectId?: string) => void;
  onStartSession: (chapter: Chapter) => void;
  onUpdateChapterStatus: (chapter: Chapter, status: ChapterStatus) => Promise<void>;
  onToggleNotesFlag: (
    chapter: Chapter,
    field: NotesFlagKey,
    value: boolean
  ) => Promise<void>;
  onToggleTopic: (topic: Topic) => Promise<void>;
  onBulkUpdateStatus: (chapters: Chapter[], status: ChapterStatus) => Promise<void>;
  onBulkUpdateNotes: (
    chapters: Chapter[],
    field: NotesFlagKey | 'both',
    value: boolean
  ) => Promise<void>;
  onBulkDeleteChapters: (chapters: Chapter[]) => Promise<void>;
}

const PRIORITY_RANK: Record<ChapterPriority, number> = {
  Critical: 4,
  High: 3,
  Normal: 2,
  Low: 1,
};

export function MetricDetailDrawer({
  panel,
  subjects,
  sections,
  chapters,
  topics,
  activities,
  onClose,
  onChangePanel,
  onNavigateRoute,
  onOpenChapter,
  onOpenQuickAdd,
  onStartSession,
  onUpdateChapterStatus,
  onToggleNotesFlag,
  onToggleTopic,
  onBulkUpdateStatus,
  onBulkUpdateNotes,
  onBulkDeleteChapters,
}: MetricDetailDrawerProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SyllabusSortKey>('order');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedSubjects, setExpandedSubjects] = useState<Set<string>>(new Set());
  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const activeSubjects = useMemo(
    () => subjects.filter((s) => s.enabled && !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );
  const stats = useMemo(() => calculateWorkspaceStats(subjects, chapters), [subjects, chapters]);

  const activeChapters = useMemo(() => {
    return chapters.filter((c) => {
      const s = subjectMap.get(c.subjectId);
      return Boolean(s && s.enabled && !s.archived && !c.archived);
    });
  }, [chapters, subjectMap]);

  const topicsByChapter = useMemo(() => {
    const map = new Map<string, Topic[]>();
    for (const t of topics) {
      const arr = map.get(t.chapterId) ?? [];
      arr.push(t);
      map.set(t.chapterId, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.order - b.order);
    }
    return map;
  }, [topics]);

  // Reset local filter/selection when panel changes
  useEffect(() => {
    if (!panel) return;
    setSearch('');
    setSelectedIds(new Set());
    if (panel.kind === 'subject') {
      setSubjectFilter(panel.subjectId);
      setExpandedSubjects(new Set([panel.subjectId]));
    } else {
      setSubjectFilter('all');
      if (panel.kind === 'overall') {
        setExpandedSubjects(new Set(activeSubjects.slice(0, 2).map((s) => s.id)));
      }
    }
    setSortBy(panel.kind === 'recent' ? 'recent' : 'order');
  }, [panel]);

  useEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel, onClose]);

  const filteredChapters = useMemo(() => {
    if (!panel) return [];
    const q = search.trim().toLowerCase();

    const list = activeChapters.filter((ch) => {
      const subj = subjectMap.get(ch.subjectId);
      if (!subj) return false;

      if (subjectFilter !== 'all' && ch.subjectId !== subjectFilter) return false;

      if (panel.kind === 'status' && ch.status !== panel.status) return false;
      if (panel.kind === 'reviewQueue') {
        if (!(ch.status === 'Needs review' || (ch.confidence > 0 && ch.confidence <= 2))) {
          return false;
        }
      }
      if (panel.kind === 'lowConfidence') {
        if (!(ch.confidence > 0 && ch.confidence <= 2)) return false;
      }
      if (panel.kind === 'notes') {
        if (panel.filter === 'soft' && !ch.softCopyNotes) return false;
        if (panel.filter === 'hard' && !ch.hardCopyNotes) return false;
        if (panel.filter === 'both' && !(ch.softCopyNotes && ch.hardCopyNotes)) return false;
        if (panel.filter === 'textbookPdf' && !ch.textbookPdfAvailable) return false;
        if (panel.filter === 'questionBank' && !ch.questionBankAvailable) return false;
        if (panel.filter === 'handwritten' && !ch.handwrittenNotesAvailable) return false;
        if (panel.filter === 'printable' && !ch.printableVersionAvailable) return false;
        if (panel.filter === 'all6' && getNotesReadiness(ch).available < 6) return false;
        if (panel.filter === 'none6' && getNotesReadiness(ch).available > 0) return false;
        if (panel.filter === 'missing' && (ch.softCopyNotes || ch.hardCopyNotes)) return false;
      }
      if (panel.kind === 'subject') {
        if (ch.subjectId !== panel.subjectId) return false;
        if (panel.status && ch.status !== panel.status) return false;
        if (panel.notes === 'soft' && !ch.softCopyNotes) return false;
        if (panel.notes === 'hard' && !ch.hardCopyNotes) return false;
        if (panel.notes === 'both' && !(ch.softCopyNotes && ch.hardCopyNotes)) return false;
        if (panel.notes === 'textbookPdf' && !ch.textbookPdfAvailable) return false;
        if (panel.notes === 'questionBank' && !ch.questionBankAvailable) return false;
        if (panel.notes === 'handwritten' && !ch.handwrittenNotesAvailable) return false;
        if (panel.notes === 'printable' && !ch.printableVersionAvailable) return false;
        if (panel.notes === 'all6' && getNotesReadiness(ch).available < 6) return false;
        if (panel.notes === 'none6' && getNotesReadiness(ch).available > 0) return false;
        if (panel.notes === 'missing' && (ch.softCopyNotes || ch.hardCopyNotes)) return false;
      }
      if (panel.kind === 'recent' && !ch.lastOpenedAt) return false;

      if (q) {
        const chTopics = topicsByChapter.get(ch.id) ?? [];
        const hay = [
          ch.title,
          ch.number ?? '',
          subj.name,
          ch.category ?? '',
          ch.sectionId ? sectionMap.get(ch.sectionId)?.name ?? '' : '',
          ...ch.tags,
          ...chTopics.map((t) => t.title),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'progress') {
        return (
          calculateChapterProgress(b, subjectMap.get(b.subjectId)).percentage -
          calculateChapterProgress(a, subjectMap.get(a.subjectId)).percentage
        );
      }
      if (sortBy === 'priority') return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      if (sortBy === 'targetDate') {
        return (a.targetDate || '9999-99-99').localeCompare(b.targetDate || '9999-99-99');
      }
      if (sortBy === 'recent') {
        return (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '');
      }
      const sa = subjectMap.get(a.subjectId)?.order ?? 0;
      const sb = subjectMap.get(b.subjectId)?.order ?? 0;
      if (sa !== sb) return sa - sb;
      return a.order - b.order;
    });
  }, [panel, activeChapters, subjectMap, sectionMap, subjectFilter, search, sortBy, topicsByChapter]);

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter((ev) => {
      if (!q) return true;
      return `${ev.action} ${ev.entityTitle} ${ev.entityType}`.toLowerCase().includes(q);
    });
  }, [activities, search]);

  if (!panel) return null;

  const fullRoute = getFullRouteForPanel(panel);
  const fullHref = buildHashUrl(fullRoute.page, fullRoute.query);

  const panelSubject = panel.kind === 'subject' ? subjectMap.get(panel.subjectId) : undefined;
  const panelSubjectStats = panelSubject ? calculateSubjectStats(panelSubject, chapters) : undefined;

  let title = 'Overview';
  let subtitle = '';
  let kpiValue = '';
  let isTreeView = false;

  if (panel.kind === 'overall') {
    title = 'Overall Syllabus Progress';
    subtitle = 'Progress broken down by subject, unit, chapter, and topic.';
    kpiValue = `${stats.overallProgress}%`;
    isTreeView = true;
  } else if (panel.kind === 'subjects') {
    title = 'Active Subjects';
    subtitle = 'Click any subject or count to inspect its chapters and notes.';
    kpiValue = String(stats.activeSubjectsCount);
  } else if (panel.kind === 'allChapters') {
    title = 'All Chapters';
    subtitle = 'Every chapter across your active subjects.';
    kpiValue = String(stats.totalChapters);
  } else if (panel.kind === 'status') {
    title = `${panel.status} Chapters`;
    subtitle =
      panel.status === 'Needs review'
        ? 'Chapters flagged as needing review.'
        : `Chapters currently marked ${panel.status.toLowerCase()}.`;
    kpiValue = String(
      panel.status === 'Completed'
        ? stats.completedChapters
        : panel.status === 'In progress'
        ? stats.inProgressChapters
        : panel.status === 'Needs review'
        ? stats.needsReviewChapters
        : stats.notStartedChapters
    );
  } else if (panel.kind === 'reviewQueue') {
    title = 'Needs Review & Low Confidence';
    subtitle = 'Chapters flagged Needs review or rated 1–2 confidence.';
    kpiValue = String(
      activeChapters.filter(
        (c) => c.status === 'Needs review' || (c.confidence > 0 && c.confidence <= 2)
      ).length
    );
  } else if (panel.kind === 'lowConfidence') {
    title = 'Low Confidence Chapters';
    subtitle = 'Chapters rated 1–2 out of 5 confidence.';
    kpiValue = String(stats.lowConfidenceCount);
  } else if (panel.kind === 'notes') {
    const labelMap: Record<NotesFilterKey, string> = {
      all: 'All Notes Coverage',
      soft: 'Soft-copy Notes',
      hard: 'Hard-copy Notes',
      both: 'Both Notes Available',
      textbookPdf: 'Textbook PDF Available',
      questionBank: 'Question Bank Available',
      handwritten: 'Handwritten Notes',
      printable: 'Printable Version Ready',
      all6: 'All 6 Flags Ready',
      missing: 'Missing Soft & Hard',
      none6: 'No Notes Flags (0/6)',
    };
    title = labelMap[panel.filter];
    subtitle = 'Separate from learning mastery %. Track all 6 independent notes flags.';
    kpiValue = String(
      panel.filter === 'soft'
        ? stats.softCopyCount
        : panel.filter === 'hard'
        ? stats.hardCopyCount
        : panel.filter === 'both'
        ? stats.bothNotesCount
        : panel.filter === 'textbookPdf'
        ? stats.textbookPdfCount
        : panel.filter === 'questionBank'
        ? stats.questionBankCount
        : panel.filter === 'handwritten'
        ? stats.handwrittenCount
        : panel.filter === 'printable'
        ? stats.printableCount
        : panel.filter === 'all6'
        ? stats.allSixNotesCount
        : panel.filter === 'none6'
        ? stats.noNotesAtAllCount
        : panel.filter === 'missing'
        ? stats.missingNotesCount
        : stats.totalChapters
    );
  } else if (panel.kind === 'subject' && panelSubject && panelSubjectStats) {
    title = panelSubject.name;
    subtitle = panel.status
      ? `Filtered to ${panel.status}`
      : panel.notes && panel.notes !== 'all'
      ? `Notes filter: ${panel.notes}`
      : 'Units, chapters, topics, and notes coverage.';
    kpiValue =
      panel.status || (panel.notes && panel.notes !== 'all')
        ? String(filteredChapters.length)
        : `${panelSubjectStats.averageProgress}%`;
    isTreeView = !panel.status && (!panel.notes || panel.notes === 'all');
  } else if (panel.kind === 'recent') {
    title = 'Continue Studying';
    subtitle = 'Recently opened chapters sorted by last visit.';
    kpiValue = String(activeChapters.filter((c) => Boolean(c.lastOpenedAt)).length);
  } else if (panel.kind === 'activity') {
    title = 'Recent Activity';
    subtitle = 'Real workspace history synced to Firestore.';
    kpiValue = String(activities.length);
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected =
    filteredChapters.length > 0 && filteredChapters.every((c) => selectedIds.has(c.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredChapters.map((c) => c.id)));
    }
  };

  const selectedChapters = filteredChapters.filter((c) => selectedIds.has(c.id));

  const runBulk = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      setSelectedIds(new Set());
    } finally {
      setBusy(false);
    }
  };

  const addSubjectId =
    panel.kind === 'subject'
      ? panel.subjectId
      : subjectFilter !== 'all'
      ? subjectFilter
      : undefined;

  const isNotesPanel = panel.kind === 'notes' || (panel.kind === 'subject' && Boolean(panel.notes));
  const isChapterListPanel =
    !isTreeView && panel.kind !== 'subjects' && panel.kind !== 'activity';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#10100E]/60 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl h-full bg-[#FCF9F4] dark:bg-[#191815] border-l border-[#DDD4C3] dark:border-[#2F2C27] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
                  {title}
                </h2>
                <span className="font-display text-[20px] font-bold tabular-nums text-[#FF6A00]">
                  {kpiValue}
                </span>
              </div>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">{subtitle}</p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close detail panel"
              className="p-2 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded-lg shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Quick Actions bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onOpenQuickAdd(panel.kind === 'subjects' ? 'subject' : 'chapter', addSubjectId)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                {panel.kind === 'subjects' ? 'Add Subject' : 'Add Chapter'}
              </button>

              {panel.kind === 'subject' && panelSubject && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateRoute('subjects');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Subject
                </button>
              )}
            </div>

            <a
              href={fullHref}
              onClick={(e) => {
                e.preventDefault();
                onClose();
                onNavigateRoute(fullRoute.page, fullRoute.query);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] hover:text-[#FF6A00] rounded-lg transition-colors whitespace-nowrap"
            >
              <span>Open full page</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Clickable Breakdown Strip */}
        {(isChapterListPanel || panel.kind === 'overall' || panel.kind === 'subject') && (
          <div className="px-6 py-3 border-b border-[#DDD4C3]/70 dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 shrink-0">
            {isNotesPanel ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    ['soft', 'Soft copy', panelSubjectStats?.softCopyCount ?? stats.softCopyCount],
                    ['hard', 'Hard copy', panelSubjectStats?.hardCopyCount ?? stats.hardCopyCount],
                    ['both', 'Both', panelSubjectStats?.bothNotesCount ?? stats.bothNotesCount],
                    [
                      'missing',
                      'Missing',
                      panelSubjectStats?.missingNotesCount ?? stats.missingNotesCount,
                    ],
                  ] as const
                ).map(([key, label, count]) => {
                  const active =
                    (panel.kind === 'notes' && panel.filter === key) ||
                    (panel.kind === 'subject' && panel.notes === key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        panel.kind === 'subject'
                          ? onChangePanel({ kind: 'subject', subjectId: panel.subjectId, notes: key })
                          : onChangePanel({ kind: 'notes', filter: key })
                      }
                      className={`text-left px-3 py-2 rounded-xl border transition-colors ${
                        active
                          ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                          : 'bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                      }`}
                    >
                      <span
                        className={`block text-[13px] ${
                          active ? 'opacity-85' : 'text-[#665F54] dark:text-[#A9A193]'
                        }`}
                      >
                        {label}
                      </span>
                      <span className="font-display text-[20px] font-bold tabular-nums leading-tight">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    [
                      'Completed',
                      panelSubjectStats?.completedCount ?? stats.completedChapters,
                    ],
                    [
                      'In progress',
                      panelSubjectStats?.inProgressCount ?? stats.inProgressChapters,
                    ],
                    [
                      'Needs review',
                      panelSubjectStats?.needsReviewCount ?? stats.needsReviewChapters,
                    ],
                    [
                      'Not started',
                      panelSubjectStats?.notStartedCount ?? stats.notStartedChapters,
                    ],
                  ] as [ChapterStatus, number][]
                ).map(([st, count]) => {
                  const active =
                    (panel.kind === 'status' && panel.status === st) ||
                    (panel.kind === 'subject' && panel.status === st);
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        panel.kind === 'subject'
                          ? onChangePanel({ kind: 'subject', subjectId: panel.subjectId, status: st })
                          : onChangePanel({ kind: 'status', status: st })
                      }
                      className={`text-left px-3 py-2 rounded-xl border transition-colors ${
                        active
                          ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                          : 'bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                      }`}
                    >
                      <span
                        className={`block text-[13px] truncate ${
                          active ? 'opacity-85' : 'text-[#665F54] dark:text-[#A9A193]'
                        }`}
                      >
                        {st}
                      </span>
                      <span className="font-display text-[20px] font-bold tabular-nums leading-tight">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Search / Filter / Sort Toolbar */}
        {panel.kind !== 'subjects' && (
          <div className="px-6 py-3 border-b border-[#DDD4C3]/70 dark:border-[#2F2C27] shrink-0 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  panel.kind === 'activity'
                    ? 'Search activity…'
                    : 'Search subjects, chapters, or topics…'
                }
                className="w-full pl-9 pr-3 py-1.5 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
              />
            </div>

            {isChapterListPanel && (
              <div className="flex items-center gap-2 shrink-0">
                {panel.kind !== 'subject' && (
                  <select
                    aria-label="Filter by subject"
                    value={subjectFilter}
                    onChange={(e) => setSubjectFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg max-w-[140px]"
                  >
                    <option value="all">All subjects</option>
                    {activeSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Sort items"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SyllabusSortKey)}
                  className="px-2.5 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                >
                  <option value="order">Sort: Order</option>
                  <option value="title">Sort: Title</option>
                  <option value="progress">Sort: Progress</option>
                  <option value="priority">Sort: Priority</option>
                  <option value="recent">Sort: Recent</option>
                  <option value="targetDate">Sort: Target date</option>
                </select>
              </div>
            )}
          </div>
        )}

        {/* Bulk Action Bar */}
        {isChapterListPanel && selectedChapters.length > 0 && (
          <div className="px-6 py-2.5 bg-[#292723] text-[#F5F0E6] border-b border-[#FF6A00] flex flex-wrap items-center justify-between gap-2 shrink-0 text-[13px]">
            <div className="flex items-center gap-2">
              <span className="font-display font-bold tabular-nums text-[#FF6A00]">
                {selectedChapters.length}
              </span>
              <span>selected</span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-[#A9A193] hover:text-[#F5F0E6] underline ml-1"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Bulk change status"
                disabled={busy}
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value as ChapterStatus | '';
                  e.target.value = '';
                  if (!val) return;
                  runBulk(() => onBulkUpdateStatus(selectedChapters, val));
                }}
                className="px-2 py-1 text-[13px] bg-[#191815] text-[#F5F0E6] border border-[#F5F0E6]/20 rounded-md"
              >
                <option value="">Set status…</option>
                <option value="Not started">Not started</option>
                <option value="In progress">In progress</option>
                <option value="Completed">Completed</option>
                <option value="Needs review">Needs review</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runBulk(() => onBulkUpdateNotes(selectedChapters, 'softCopyNotes', true))
                }
                className="px-2 py-1 rounded-md bg-[#F5F0E6]/10 hover:bg-[#FF6A00] hover:text-[#292723] transition-colors"
              >
                + Soft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runBulk(() => onBulkUpdateNotes(selectedChapters, 'hardCopyNotes', true))
                }
                className="px-2 py-1 rounded-md bg-[#F5F0E6]/10 hover:bg-[#F5F0E6] hover:text-[#292723] transition-colors"
              >
                + Hard
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmBulkDelete(true)}
                className="p-1.5 rounded-md text-[#A9A193] hover:text-[#FF6A00] hover:bg-[#F5F0E6]/10 transition-colors"
                aria-label="Delete selected chapters"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {/* SUBJECTS LIST */}
          {panel.kind === 'subjects' && (
            activeSubjects.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                  No active subjects yet. Add your first subject to organize your syllabus.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenQuickAdd('subject')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
                >
                  <Plus className="w-4 h-4" />
                  Add First Subject
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {activeSubjects.map((subj) => {
                  const s = stats.subjectStats[subj.id];
                  return (
                    <div key={subj.id} className="py-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onChangePanel({ kind: 'subject', subjectId: subj.id })}
                          className="flex items-center gap-2.5 min-w-0 text-left group"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: subj.color }}
                          />
                          <span className="text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6] group-hover:text-[#FF6A00] transition-colors truncate">
                            {subj.name}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangePanel({ kind: 'subject', subjectId: subj.id })}
                          className="font-display text-[15px] font-bold tabular-nums text-[#FF6A00] hover:underline shrink-0"
                        >
                          {s.averageProgress}%
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                        <button
                          type="button"
                          onClick={() => onChangePanel({ kind: 'subject', subjectId: subj.id })}
                          className="hover:text-[#FF6A00] hover:underline"
                        >
                          {s.chapterCount} ch
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChangePanel({
                              kind: 'subject',
                              subjectId: subj.id,
                              status: 'Completed',
                            })
                          }
                          className="hover:text-[#FF6A00] hover:underline"
                        >
                          {s.completedCount} completed
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChangePanel({
                              kind: 'subject',
                              subjectId: subj.id,
                              status: 'In progress',
                            })
                          }
                          className="hover:text-[#FF6A00] hover:underline"
                        >
                          {s.inProgressCount} in progress
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChangePanel({
                              kind: 'subject',
                              subjectId: subj.id,
                              notes: 'soft',
                            })
                          }
                          className="hover:text-[#FF6A00] hover:underline"
                        >
                          Soft {s.softCopyCount}/{s.chapterCount}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChangePanel({
                              kind: 'subject',
                              subjectId: subj.id,
                              notes: 'hard',
                            })
                          }
                          className="hover:text-[#FF6A00] hover:underline"
                        >
                          Hard {s.hardCopyCount}/{s.chapterCount}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* HIERARCHICAL TREE VIEW: Subject -> Unit -> Chapter -> Topic */}
          {isTreeView && (
            (() => {
              const targetSubjects =
                panel.kind === 'subject' && panelSubject ? [panelSubject] : activeSubjects;
              const q = search.trim().toLowerCase();

              if (targetSubjects.length === 0) {
                return (
                  <div className="py-12 text-center space-y-3">
                    <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                      No active subjects yet. Add a subject to begin tracking syllabus progress.
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenQuickAdd('subject')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
                    >
                      <Plus className="w-4 h-4" />
                      Add Subject
                    </button>
                  </div>
                );
              }

              return (
                <div className="space-y-4">
                  {targetSubjects.map((subj) => {
                    const sStats = stats.subjectStats[subj.id];
                    const isSubjOpen =
                      panel.kind === 'subject' || expandedSubjects.has(subj.id) || q.length > 0;
                    const subjSections = sections
                      .filter((sec) => sec.subjectId === subj.id && !sec.archived)
                      .sort((a, b) => a.order - b.order);
                    const subjChapters = activeChapters
                      .filter((c) => c.subjectId === subj.id)
                      .filter((ch) => {
                        if (!q) return true;
                        const chTopics = topicsByChapter.get(ch.id) ?? [];
                        return [
                          subj.name,
                          ch.title,
                          ch.number ?? '',
                          ch.sectionId ? sectionMap.get(ch.sectionId)?.name ?? '' : '',
                          ...chTopics.map((t) => t.title),
                        ]
                          .join(' ')
                          .toLowerCase()
                          .includes(q);
                      })
                      .sort((a, b) => a.order - b.order);

                    // Group chapters by unit/section
                    const groups: { id: string; label: string; items: Chapter[] }[] = [];
                    for (const sec of subjSections) {
                      const items = subjChapters.filter((c) => c.sectionId === sec.id);
                      if (items.length > 0 || !q) {
                        groups.push({ id: sec.id, label: sec.name, items });
                      }
                    }
                    const unassigned = subjChapters.filter(
                      (c) => !c.sectionId || !sectionMap.has(c.sectionId)
                    );
                    if (unassigned.length > 0 || groups.length === 0) {
                      groups.push({
                        id: `${subj.id}-unassigned`,
                        label: groups.length > 0 ? 'Unassigned chapters' : 'Chapters',
                        items: unassigned,
                      });
                    }

                    return (
                      <div
                        key={subj.id}
                        className="border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl overflow-hidden bg-[#F5F0E6]/40 dark:bg-[#10100E]/40"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSubjects((prev) => {
                              const next = new Set(prev);
                              if (next.has(subj.id)) next.delete(subj.id);
                              else next.add(subj.id);
                              return next;
                            })
                          }
                          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#EAE2D3]/60 dark:hover:bg-[#24221E]/60 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isSubjOpen ? (
                              <ChevronDown className="w-4 h-4 text-[#665F54] shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-[#665F54] shrink-0" />
                            )}
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: subj.color }}
                            />
                            <span className="text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6] truncate">
                              {subj.name}
                            </span>
                            <span className="text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums shrink-0">
                              {sStats.chapterCount} ch
                            </span>
                          </div>
                          <span className="font-display text-[15px] font-bold tabular-nums text-[#292723] dark:text-[#F5F0E6] shrink-0">
                            {sStats.averageProgress}%
                          </span>
                        </button>

                        {isSubjOpen && (
                          <div className="px-4 pb-4 space-y-3 border-t border-[#DDD4C3]/60 dark:border-[#2F2C27] pt-3">
                            {subjChapters.length === 0 ? (
                              <div className="py-4 text-center space-y-2">
                                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                                  No chapters in {subj.name} yet.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => onOpenQuickAdd('chapter', subj.id)}
                                  className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#FF6A00] hover:underline"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Add chapter to {subj.name}
                                </button>
                              </div>
                            ) : (
                              groups.map((grp) => {
                                const unitAvg =
                                  grp.items.length === 0
                                    ? 0
                                    : Math.round(
                                        grp.items.reduce(
                                          (sum, c) => sum + calculateChapterProgress(c, subj).percentage,
                                          0
                                        ) / grp.items.length
                                      );
                                return (
                                  <div key={grp.id} className="space-y-1.5">
                                    <div className="flex items-center justify-between text-[13px] font-semibold text-[#665F54] dark:text-[#A9A193] px-1">
                                      <span>{grp.label}</span>
                                      <span className="font-display tabular-nums">
                                        {grp.items.length} ch · {unitAvg}%
                                      </span>
                                    </div>
                                    <div className="divide-y divide-[#DDD4C3]/50 dark:divide-[#2F2C27] rounded-xl border border-[#DDD4C3]/70 dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815]">
                                      {grp.items.map((ch) => {
                                        const prog = calculateChapterProgress(ch, subj);
                                        const chTopics = topicsByChapter.get(ch.id) ?? [];
                                        const isChOpen = expandedChapters.has(ch.id);
                                        return (
                                          <div key={ch.id} className="p-2.5 space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setExpandedChapters((prev) => {
                                                      const next = new Set(prev);
                                                      if (next.has(ch.id)) next.delete(ch.id);
                                                      else next.add(ch.id);
                                                      return next;
                                                    })
                                                  }
                                                  aria-label={`Toggle topics for ${ch.title}`}
                                                  className="p-0.5 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6] shrink-0"
                                                >
                                                  {isChOpen ? (
                                                    <ChevronDown className="w-3.5 h-3.5" />
                                                  ) : (
                                                    <ChevronRight className="w-3.5 h-3.5" />
                                                  )}
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => onOpenChapter(ch)}
                                                  className="text-left min-w-0 flex-1 hover:text-[#FF6A00] transition-colors"
                                                >
                                                  <p className="text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] truncate">
                                                    {ch.number ? `${ch.number}. ` : ''}
                                                    {ch.title}
                                                  </p>
                                                  <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                                                    {ch.status} · {chTopics.filter((t) => t.completed).length}/
                                                    {chTopics.length} topics
                                                  </p>
                                                </button>
                                              </div>
                                              <div className="flex items-center gap-2 shrink-0">
                                                <span className="font-display text-[13px] font-bold tabular-nums text-[#292723] dark:text-[#F5F0E6]">
                                                  {prog.percentage}%
                                                </span>
                                                <button
                                                  type="button"
                                                  onClick={() => onStartSession(ch)}
                                                  aria-label={`Start session for ${ch.title}`}
                                                  className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]"
                                                >
                                                  <Play className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            </div>
                                            {isChOpen && (
                                              <div className="pl-6 space-y-1">
                                                {chTopics.length === 0 ? (
                                                  <button
                                                    type="button"
                                                    onClick={() => onOpenChapter(ch)}
                                                    className="text-[13px] text-[#FF6A00] hover:underline"
                                                  >
                                                    No topics yet — open chapter to add topics
                                                  </button>
                                                ) : (
                                                  chTopics.map((topic) => (
                                                    <button
                                                      key={topic.id}
                                                      type="button"
                                                      onClick={() => onToggleTopic(topic)}
                                                      className="w-full flex items-center gap-2 py-1 text-left text-[13px] hover:text-[#FF6A00]"
                                                    >
                                                      <span
                                                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                                          topic.completed
                                                            ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                                            : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                                                        }`}
                                                      >
                                                        {topic.completed && <Check className="w-3 h-3" />}
                                                      </span>
                                                      <span
                                                        className={
                                                          topic.completed
                                                            ? 'line-through text-[#665F54] dark:text-[#A9A193]'
                                                            : 'text-[#292723] dark:text-[#F5F0E6]'
                                                        }
                                                      >
                                                        {topic.title}
                                                      </span>
                                                    </button>
                                                  ))
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()
          )}

          {/* ACTIVITY LIST */}
          {panel.kind === 'activity' && (
            filteredActivities.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                  {activities.length === 0
                    ? 'No activity recorded yet. Add a chapter or start a study session to see updates here.'
                    : 'No activity matches your search.'}
                </p>
                {activities.length === 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenQuickAdd('chapter')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
                  >
                    <Plus className="w-4 h-4" />
                    Add Chapter
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {filteredActivities.map((ev) => {
                  const targetChapter =
                    ev.entityType === 'chapter' && ev.entityId
                      ? chapters.find((c) => c.id === ev.entityId)
                      : undefined;
                  const targetSubject =
                    ev.entityType === 'subject' && ev.entityId
                      ? subjects.find((s) => s.id === ev.entityId)
                      : undefined;
                  return (
                    <li key={ev.id} className="py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (targetChapter) {
                            onOpenChapter(targetChapter);
                          } else if (targetSubject) {
                            onChangePanel({ kind: 'subject', subjectId: targetSubject.id });
                          } else if (ev.entityType === 'workspace') {
                            onClose();
                            onNavigateRoute('settings');
                          } else {
                            onClose();
                            onNavigateRoute('activity');
                          }
                        }}
                        className="text-left min-w-0 flex-1 group"
                      >
                        <p className="text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] group-hover:text-[#FF6A00] transition-colors truncate">
                          {ev.action}
                        </p>
                        {ev.entityTitle && (
                          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] truncate">
                            {ev.entityTitle}
                          </p>
                        )}
                      </button>
                      <span className="text-[13px] tabular-nums text-[#665F54] dark:text-[#A9A193] shrink-0">
                        {ev.createdAt?.toDate
                          ? ev.createdAt.toDate().toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                            })
                          : 'Just now'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )
          )}

          {/* CHAPTER LIST (Status / Notes / Review / Low Confidence / Recent / Subject filtered) */}
          {isChapterListPanel && (
            filteredChapters.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                  {activeChapters.length === 0
                    ? 'You have no chapters yet. Add your first chapter to get started.'
                    : `No chapters match "${title}" right now.`}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenQuickAdd('chapter', addSubjectId)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
                  >
                    <Plus className="w-4 h-4" />
                    Add Chapter
                  </button>
                  {activeChapters.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onChangePanel({ kind: 'allChapters' })}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
                    >
                      Browse all chapters
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[13px] text-[#665F54] dark:text-[#A9A193] pb-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      className="rounded border-[#DDD4C3] dark:border-[#2F2C27] accent-[#FF6A00]"
                    />
                    <span className="tabular-nums">
                      Select all ({filteredChapters.length})
                    </span>
                  </label>
                  <span>
                    {isNotesPanel ? 'Soft / Hard notes toggles' : 'Inline status & session'}
                  </span>
                </div>

                <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl overflow-hidden bg-[#FCF9F4] dark:bg-[#191815]">
                  {filteredChapters.map((ch) => {
                    const subj = subjectMap.get(ch.subjectId);
                    const prog = calculateChapterProgress(ch, subj);
                    const checked = selectedIds.has(ch.id);

                    return (
                      <div
                        key={ch.id}
                        className={`p-3.5 space-y-2 transition-colors ${
                          checked ? 'bg-[#FF6A00]/8' : 'hover:bg-[#EAE2D3]/40 dark:hover:bg-[#24221E]/40'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(ch.id)}
                            aria-label={`Select ${ch.title}`}
                            className="mt-1 rounded border-[#DDD4C3] dark:border-[#2F2C27] accent-[#FF6A00]"
                          />
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => onOpenChapter(ch)}
                              className="text-left group block w-full"
                            >
                              <p className="text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6] group-hover:text-[#FF6A00] transition-colors truncate">
                                {ch.number ? `${ch.number}. ` : ''}
                                {ch.title}
                              </p>
                            </button>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
                              {subj && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onChangePanel({ kind: 'subject', subjectId: subj.id })
                                  }
                                  className="inline-flex items-center gap-1.5 hover:text-[#FF6A00] hover:underline"
                                >
                                  <span
                                    className="w-2 h-2 rounded-sm shrink-0"
                                    style={{ backgroundColor: subj.color }}
                                  />
                                  {subj.name}
                                </button>
                              )}
                              <span>·</span>
                              <span className="font-display font-semibold text-[#292723] dark:text-[#F5F0E6]">
                                {prog.percentage}%
                              </span>
                              <span>·</span>
                              <span>{getNotesAvailability(ch)}</span>
                              {ch.actualMinutes > 0 && (
                                <>
                                  <span>·</span>
                                  <span>{formatMinutes(ch.actualMinutes)}</span>
                                </>
                              )}
                              {ch.confidence > 0 && (
                                <>
                                  <span>·</span>
                                  <span>Conf {ch.confidence}/5</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pl-7">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isNotesPanel ? (
                              <>
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={ch.softCopyNotes}
                                  onClick={() =>
                                    onToggleNotesFlag(ch, 'softCopyNotes', !ch.softCopyNotes)
                                  }
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[13px] font-medium rounded-lg border transition-colors ${
                                    ch.softCopyNotes
                                      ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                      : 'border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193]'
                                  }`}
                                >
                                  {ch.softCopyNotes && <Check className="w-3 h-3" />}
                                  Soft copy
                                </button>
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={ch.hardCopyNotes}
                                  onClick={() =>
                                    onToggleNotesFlag(ch, 'hardCopyNotes', !ch.hardCopyNotes)
                                  }
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[13px] font-medium rounded-lg border transition-colors ${
                                    ch.hardCopyNotes
                                      ? 'bg-[#292723] border-[#292723] text-[#F5F0E6] dark:bg-[#F5F0E6] dark:border-[#F5F0E6] dark:text-[#292723]'
                                      : 'border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193]'
                                  }`}
                                >
                                  {ch.hardCopyNotes && <Check className="w-3 h-3" />}
                                  Hard copy
                                </button>
                              </>
                            ) : (
                              <select
                                aria-label={`Status for ${ch.title}`}
                                value={ch.status}
                                onChange={(e) =>
                                  onUpdateChapterStatus(ch, e.target.value as ChapterStatus)
                                }
                                className="px-2 py-1 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                              >
                                <option value="Not started">Not started</option>
                                <option value="In progress">In progress</option>
                                <option value="Completed">Completed</option>
                                <option value="Needs review">Needs review</option>
                              </select>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenChapter(ch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-lg"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onStartSession(ch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg"
                            >
                              <Play className="w-3 h-3" />
                              Session
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Delete ${selectedChapters.length} chapter${selectedChapters.length === 1 ? '' : 's'}?`}
        description="This permanently deletes the selected chapters and all subtopics inside them. This cannot be undone."
        confirmLabel="Delete Selected"
        destructive
        busy={busy}
        onCancel={() => setConfirmBulkDelete(false)}
        onConfirm={async () => {
          setConfirmBulkDelete(false);
          await runBulk(() => onBulkDeleteChapters(selectedChapters));
        }}
      />
    </div>
  );
}
