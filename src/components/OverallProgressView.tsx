import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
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
  calculateWorkspaceStats,
  formatMinutes,
  getNotesAvailability,
} from '../lib/calculations';
import type { AppPageId, RouteQuery, SyllabusSortKey } from '../lib/router';
import { Breadcrumbs } from './Breadcrumbs';
import { ConfirmDialog } from './ConfirmDialog';

interface OverallProgressViewProps {
  subjects: Subject[];
  sections: Section[];
  chapters: Chapter[];
  topics: Topic[];
  initialSubjectId?: string;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onOpenQuickAdd: (tab: 'chapter' | 'subject', subjectId?: string) => void;
  onStartSession: (chapter: Chapter) => void;
  onCreateSection: (
    subjectId: string,
    name: string,
    description: string,
    order: number
  ) => Promise<void>;
  onCreateTopic: (chapter: Chapter, title: string, order: number) => Promise<void>;
  onToggleTopic: (topic: Topic) => Promise<void>;
  onUpdateChapterStatus: (chapter: Chapter, status: ChapterStatus) => Promise<void>;
  onBulkUpdateStatus: (chapters: Chapter[], status: ChapterStatus) => Promise<void>;
  onBulkResetAuto: (chapters: Chapter[]) => Promise<void>;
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

export function OverallProgressView({
  subjects,
  sections,
  chapters,
  topics,
  initialSubjectId,
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onOpenQuickAdd,
  onStartSession,
  onCreateSection,
  onCreateTopic,
  onToggleTopic,
  onUpdateChapterStatus,
  onBulkUpdateStatus,
  onBulkResetAuto,
  onBulkUpdateNotes,
  onBulkDeleteChapters,
}: OverallProgressViewProps) {
  const activeSubjects = useMemo(
    () => subjects.filter((s) => s.enabled && !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const stats = useMemo(() => calculateWorkspaceStats(subjects, chapters), [subjects, chapters]);

  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubjectId ?? 'all');
  const [statusFilter, setStatusFilter] = useState<'all' | ChapterStatus>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SyllabusSortKey>('order');
  const [expandedSubjects, setExpandedSubjects] = useState<Set<string>>(
    () =>
      new Set(
        initialSubjectId && initialSubjectId !== 'all'
          ? [initialSubjectId]
          : activeSubjects.map((s) => s.id)
      )
  );
  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(new Set());
  const [collapsedUnits, setCollapsedUnits] = useState<Set<string>>(new Set());

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Quick add topic inline
  const [addingTopicFor, setAddingTopicFor] = useState<string | null>(null);
  const [newTopicTitle, setNewTopicTitle] = useState('');

  // Add unit/section modal
  const [unitModalSubject, setUnitModalSubject] = useState<Subject | null>(null);
  const [unitName, setUnitName] = useState('');
  const [unitDesc, setUnitDesc] = useState('');
  const [unitError, setUnitError] = useState<string | null>(null);

  useEffect(() => {
    setSubjectFilter(initialSubjectId ?? 'all');
    if (initialSubjectId && initialSubjectId !== 'all') {
      setExpandedSubjects(new Set([initialSubjectId]));
    }
  }, [initialSubjectId]);

  const topicsByChapter = useMemo(() => {
    const map = new Map<string, Topic[]>();
    for (const t of topics) {
      if (t.archived) continue;
      const arr = map.get(t.chapterId) ?? [];
      arr.push(t);
      map.set(t.chapterId, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.order - b.order);
    }
    return map;
  }, [topics]);

  const visibleSubjects = useMemo(() => {
    if (subjectFilter === 'all') return activeSubjects;
    return activeSubjects.filter((s) => s.id === subjectFilter);
  }, [activeSubjects, subjectFilter]);

  const matchingChapters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chapters
      .filter((ch) => {
        const subj = subjectMap.get(ch.subjectId);
        if (!subj || !subj.enabled || subj.archived || ch.archived) return false;
        if (subjectFilter !== 'all' && ch.subjectId !== subjectFilter) return false;
        if (statusFilter !== 'all' && ch.status !== statusFilter) return false;
        if (q) {
          const chTopics = topicsByChapter.get(ch.id) ?? [];
          const hay = [
            subj.name,
            ch.title,
            ch.number ?? '',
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
      })
      .sort((a, b) => {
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
        return a.order - b.order;
      });
  }, [chapters, subjectMap, sectionMap, subjectFilter, statusFilter, search, sortBy, topicsByChapter]);

  const selectedChapters = matchingChapters.filter((c) => selectedIds.has(c.id));
  const currentSubject = subjectFilter !== 'all' ? subjectMap.get(subjectFilter) : undefined;

  const totalTopicsCount = useMemo(() => {
    const ids = new Set(matchingChapters.map((c) => c.id));
    return topics.filter((t) => ids.has(t.chapterId)).length;
  }, [matchingChapters, topics]);

  const completedTopicsCount = useMemo(() => {
    const ids = new Set(matchingChapters.map((c) => c.id));
    return topics.filter((t) => ids.has(t.chapterId) && t.completed).length;
  }, [matchingChapters, topics]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runBulk = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      setSelectedIds(new Set());
    } finally {
      setBusy(false);
    }
  };

  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitModalSubject) return;
    setUnitError(null);
    if (!unitName.trim()) {
      setUnitError('Unit / section name is required.');
      return;
    }
    setBusy(true);
    try {
      const count = sections.filter((s) => s.subjectId === unitModalSubject.id).length;
      await onCreateSection(unitModalSubject.id, unitName.trim(), unitDesc.trim(), count);
      setUnitName('');
      setUnitDesc('');
      setUnitModalSubject(null);
    } catch (err) {
      setUnitError(err instanceof Error ? err.message : 'Failed to create unit.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddInlineTopic = async (chapter: Chapter) => {
    const t = newTopicTitle.trim();
    if (!t) return;
    const count = (topicsByChapter.get(chapter.id) ?? []).length;
    await onCreateTopic(chapter, t, count);
    setNewTopicTitle('');
    setAddingTopicFor(null);
    setExpandedChapters((prev) => new Set(prev).add(chapter.id));
  };

  const breadcrumbItems = [
    { label: 'Home', href: '#/', onClick: () => onNavigateRoute('home') },
    {
      label: 'Overall Syllabus',
      href: '#/syllabus/progress',
      onClick: () => {
        setSubjectFilter('all');
        onNavigateRoute('progress');
      },
    },
    ...(currentSubject ? [{ label: currentSubject.name }] : []),
  ];

  return (
    <div className="space-y-6">
      <Breadcrumbs items={breadcrumbItems} onBack={onBack} />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            {currentSubject ? `${currentSubject.name} Progress` : 'Overall Syllabus Progress'}
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1 tabular-nums">
            Subject → Unit → Chapter → Topic ·{' '}
            <span className="font-display font-semibold text-[#292723] dark:text-[#F5F0E6]">
              {completedTopicsCount}/{totalTopicsCount}
            </span>{' '}
            topics completed
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {currentSubject && (
            <button
              type="button"
              onClick={() => {
                setUnitError(null);
                setUnitModalSubject(currentSubject);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] sm:text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl transition-colors"
            >
              <FolderPlus className="w-4 h-4" />
              Add Unit
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenQuickAdd('subject')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] sm:text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Subject
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenQuickAdd('chapter', currentSubject ? currentSubject.id : undefined)
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] sm:text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add Chapter
          </button>
        </div>
      </div>

      {/* Clickable KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`text-left rounded-2xl p-4 border transition-colors ${
            statusFilter === 'all'
              ? 'bg-[#FF6A00] text-[#292723] border-[#FF6A00]'
              : 'bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
          }`}
        >
          <p className={`text-[13px] font-medium ${statusFilter === 'all' ? '' : 'text-[#665F54] dark:text-[#A9A193]'}`}>
            Overall
          </p>
          <p className="font-display text-[28px] font-bold leading-none tabular-nums mt-2">
            {currentSubject
              ? `${stats.subjectStats[currentSubject.id]?.averageProgress ?? 0}%`
              : `${stats.overallProgress}%`}
          </p>
        </button>

        {(
          [
            [
              'Completed',
              currentSubject
                ? stats.subjectStats[currentSubject.id]?.completedCount ?? 0
                : stats.completedChapters,
            ],
            [
              'In progress',
              currentSubject
                ? stats.subjectStats[currentSubject.id]?.inProgressCount ?? 0
                : stats.inProgressChapters,
            ],
            [
              'Needs review',
              currentSubject
                ? stats.subjectStats[currentSubject.id]?.needsReviewCount ?? 0
                : stats.needsReviewChapters,
            ],
            [
              'Not started',
              currentSubject
                ? stats.subjectStats[currentSubject.id]?.notStartedCount ?? 0
                : stats.notStartedChapters,
            ],
          ] as [ChapterStatus, number][]
        ).map(([st, count]) => {
          const active = statusFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() =>
                onNavigateRoute('syllabus', {
                  subject: currentSubject?.id,
                  status: st,
                })
              }
              className={`text-left rounded-2xl p-4 border transition-colors ${
                active
                  ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#F5F0E6] dark:text-[#292723]'
                  : 'bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
              }`}
            >
              <p className="text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">{st}</p>
              <p className="font-display text-[28px] font-bold leading-none tabular-nums mt-2 text-[#292723] dark:text-[#F5F0E6]">
                {count}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filter / Search / Sort Bar */}
      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl p-3 flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search subjects, units, chapters, or topics…"
            className="w-full pl-9 pr-3 py-1.5 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Filter by subject"
            value={subjectFilter}
            onChange={(e) => {
              const next = e.target.value;
              setSubjectFilter(next);
              onNavigateRoute('progress', next === 'all' ? {} : { subject: next });
            }}
            className="px-2.5 py-1.5 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
          >
            <option value="all">All subjects</option>
            {activeSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ChapterStatus)}
            className="px-2.5 py-1.5 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
          >
            <option value="all">All statuses</option>
            <option value="Not started">Not started</option>
            <option value="In progress">In progress</option>
            <option value="Completed">Completed</option>
            <option value="Needs review">Needs review</option>
          </select>

          <select
            aria-label="Sort chapters"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SyllabusSortKey)}
            className="px-2.5 py-1.5 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
          >
            <option value="order">Sort: Order</option>
            <option value="title">Sort: Title</option>
            <option value="progress">Sort: Progress</option>
            <option value="priority">Sort: Priority</option>
            <option value="recent">Sort: Recent</option>
            <option value="targetDate">Sort: Target date</option>
          </select>

          <button
            type="button"
            onClick={() => {
              if (expandedSubjects.size >= visibleSubjects.length) {
                setExpandedSubjects(new Set());
                setExpandedChapters(new Set());
              } else {
                setExpandedSubjects(new Set(visibleSubjects.map((s) => s.id)));
                setExpandedChapters(new Set(matchingChapters.map((c) => c.id)));
              }
            }}
            className="px-2.5 py-1.5 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-lg hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] whitespace-nowrap"
          >
            {expandedSubjects.size >= visibleSubjects.length ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedChapters.length > 0 && (
        <div className="bg-[#292723] text-[#F5F0E6] border border-[#FF6A00] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <div className="flex items-center gap-2">
            <span className="font-display font-bold tabular-nums text-[#FF6A00]">
              {selectedChapters.length}
            </span>
            <span>chapters selected</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-[#A9A193] hover:text-[#F5F0E6] underline ml-1"
            >
              Clear
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Bulk set chapter status"
              disabled={busy}
              defaultValue=""
              onChange={(e) => {
                const val = e.target.value as ChapterStatus | '';
                e.target.value = '';
                if (!val) return;
                runBulk(() => onBulkUpdateStatus(selectedChapters, val));
              }}
              className="px-2.5 py-1.5 bg-[#191815] text-[#F5F0E6] border border-[#F5F0E6]/20 rounded-lg"
            >
              <option value="">Change status…</option>
              <option value="Not started">Not started</option>
              <option value="In progress">In progress</option>
              <option value="Completed">Completed</option>
              <option value="Needs review">Needs review</option>
            </select>

            <button
              type="button"
              disabled={busy}
              onClick={() => runBulk(() => onBulkResetAuto(selectedChapters))}
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20"
            >
              Auto status
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runBulk(() => onBulkUpdateNotes(selectedChapters, 'softCopyNotes', true))
              }
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#FF6A00] hover:text-[#292723]"
            >
              + Soft notes
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runBulk(() => onBulkUpdateNotes(selectedChapters, 'hardCopyNotes', true))
              }
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#F5F0E6] hover:text-[#292723]"
            >
              + Hard notes
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmBulkDelete(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[#FF6A00] border border-[#FF6A00]/60 hover:bg-[#FF6A00] hover:text-[#292723]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Hierarchy: Subject -> Unit -> Chapter -> Topic */}
      {visibleSubjects.length === 0 ? (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
            No active subjects yet. Add your first subject to start tracking progress.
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
        <div className="space-y-4">
          {visibleSubjects.map((subj) => {
            const sStats = stats.subjectStats[subj.id];
            const subjOpen = expandedSubjects.has(subj.id) || search.trim().length > 0;
            const subjChapters = matchingChapters.filter((c) => c.subjectId === subj.id);
            const subjSections = sections
              .filter((sec) => sec.subjectId === subj.id && !sec.archived)
              .sort((a, b) => a.order - b.order);

            const unitGroups: { id: string; name: string; items: Chapter[] }[] = [];
            for (const sec of subjSections) {
              const items = subjChapters.filter((c) => c.sectionId === sec.id);
              if (items.length > 0 || (!search.trim() && statusFilter === 'all')) {
                unitGroups.push({ id: sec.id, name: sec.name, items });
              }
            }
            const unassigned = subjChapters.filter(
              (c) => !c.sectionId || !sectionMap.has(c.sectionId)
            );
            if (unassigned.length > 0 || unitGroups.length === 0) {
              unitGroups.push({
                id: `${subj.id}-unassigned`,
                name: unitGroups.length > 0 ? 'Unassigned Chapters' : 'Chapters',
                items: unassigned,
              });
            }

            return (
              <section
                key={subj.id}
                className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl overflow-hidden"
              >
                {/* Subject header */}
                <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FCF9F4] dark:bg-[#191815]">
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
                    className="flex items-center gap-3 text-left min-w-0 flex-1"
                  >
                    {subjOpen ? (
                      <ChevronDown className="w-4 h-4 text-[#665F54] shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[#665F54] shrink-0" />
                    )}
                    <span
                      className="w-3 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: subj.color }}
                    />
                    <div className="min-w-0">
                      <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6] truncate">
                        {subj.name}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                        <span>{sStats.chapterCount} ch</span>
                        <span>·</span>
                        <span>{sStats.completedCount} completed</span>
                        <span>·</span>
                        <span>{sStats.inProgressCount} in progress</span>
                        <span>·</span>
                        <span>Soft {sStats.softCopyCount}/{sStats.chapterCount}</span>
                        <span>·</span>
                        <span>Hard {sStats.hardCopyCount}/{sStats.chapterCount}</span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-3 shrink-0 pl-7 sm:pl-0">
                    <div className="flex items-center gap-2">
                      <div className="w-24 h-2 bg-[#EAE2D3] dark:bg-[#24221E] rounded-full overflow-hidden hidden sm:block">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${sStats.averageProgress}%`, backgroundColor: '#FF6A00' }}
                        />
                      </div>
                      <span className="font-display text-[20px] font-bold tabular-nums text-[#292723] dark:text-[#F5F0E6]">
                        {sStats.averageProgress}%
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUnitError(null);
                        setUnitModalSubject(subj);
                      }}
                      className="px-2.5 py-1.5 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-lg whitespace-nowrap"
                    >
                      + Unit
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenQuickAdd('chapter', subj.id)}
                      className="px-2.5 py-1.5 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg whitespace-nowrap"
                    >
                      + Chapter
                    </button>
                  </div>
                </div>

                {/* Units -> Chapters -> Topics */}
                {subjOpen && (
                  <div className="border-t border-[#DDD4C3] dark:border-[#2F2C27] px-5 py-4 space-y-4 bg-[#F5F0E6]/40 dark:bg-[#10100E]/40">
                    {subjChapters.length === 0 ? (
                      <div className="py-6 text-center space-y-2">
                        <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                          {statusFilter !== 'all' || search.trim()
                            ? `No chapters in ${subj.name} match your filters.`
                            : `No chapters added to ${subj.name} yet.`}
                        </p>
                        <button
                          type="button"
                          onClick={() => onOpenQuickAdd('chapter', subj.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Chapter
                        </button>
                      </div>
                    ) : (
                      unitGroups.map((unit) => {
                        const unitOpen = !collapsedUnits.has(unit.id);
                        const unitAvg =
                          unit.items.length === 0
                            ? 0
                            : Math.round(
                                unit.items.reduce(
                                  (sum, c) => sum + calculateChapterProgress(c, subj).percentage,
                                  0
                                ) / unit.items.length
                              );
                        return (
                          <div
                            key={unit.id}
                            className="rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedUnits((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(unit.id)) next.delete(unit.id);
                                  else next.add(unit.id);
                                  return next;
                                })
                              }
                              className="w-full px-4 py-2.5 flex items-center justify-between gap-3 bg-[#EAE2D3]/60 dark:bg-[#24221E]/60 text-left"
                            >
                              <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                                {unitOpen ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                )}
                                {unit.name}
                              </span>
                              <span className="font-display text-[13px] font-bold tabular-nums text-[#665F54] dark:text-[#A9A193]">
                                {unit.items.length} ch · {unitAvg}%
                              </span>
                            </button>

                            {unitOpen && (
                              <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                                {unit.items.length === 0 ? (
                                  <p className="px-4 py-3 text-[13px] text-[#665F54] dark:text-[#A9A193]">
                                    No chapters assigned to this unit yet.
                                  </p>
                                ) : (
                                  unit.items.map((ch) => {
                                    const prog = calculateChapterProgress(ch, subj);
                                    const chTopics = topicsByChapter.get(ch.id) ?? [];
                                    const chOpen = expandedChapters.has(ch.id);
                                    const checked = selectedIds.has(ch.id);

                                    return (
                                      <div key={ch.id} className="px-4 py-3 space-y-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                            <input
                                              type="checkbox"
                                              checked={checked}
                                              onChange={() => toggleSelect(ch.id)}
                                              aria-label={`Select ${ch.title}`}
                                              className="rounded border-[#DDD4C3] accent-[#FF6A00] shrink-0"
                                            />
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
                                              className="p-0.5 text-[#665F54] hover:text-[#FF6A00] shrink-0"
                                            >
                                              {chOpen ? (
                                                <ChevronDown className="w-4 h-4" />
                                              ) : (
                                                <ChevronRight className="w-4 h-4" />
                                              )}
                                            </button>
                                            <div className="min-w-0">
                                              <button
                                                type="button"
                                                onClick={() => onOpenChapter(ch)}
                                                className="text-left text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] transition-colors truncate block max-w-full"
                                              >
                                                {ch.number ? `${ch.number}. ` : ''}
                                                {ch.title}
                                              </button>
                                              <div className="flex flex-wrap items-center gap-x-2 text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setExpandedChapters((prev) => {
                                                      const next = new Set(prev);
                                                      next.add(ch.id);
                                                      return next;
                                                    })
                                                  }
                                                  className="hover:text-[#FF6A00] hover:underline"
                                                >
                                                  {chTopics.filter((t) => t.completed).length}/
                                                  {chTopics.length} topics
                                                </button>
                                                <span>·</span>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    onNavigateRoute('notes', {
                                                      subject: subj.id,
                                                      type: ch.softCopyNotes
                                                        ? 'soft'
                                                        : ch.hardCopyNotes
                                                        ? 'hard'
                                                        : 'missing',
                                                    })
                                                  }
                                                  className="hover:text-[#FF6A00] hover:underline"
                                                >
                                                  {getNotesAvailability(ch)}
                                                </button>
                                                {ch.actualMinutes > 0 && (
                                                  <>
                                                    <span>·</span>
                                                    <span>{formatMinutes(ch.actualMinutes)}</span>
                                                  </>
                                                )}
                                              </div>
                                            </div>
                                          </div>

                                          <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 sm:pl-0">
                                            <select
                                              aria-label={`Status for ${ch.title}`}
                                              value={ch.status}
                                              onChange={(e) =>
                                                onUpdateChapterStatus(
                                                  ch,
                                                  e.target.value as ChapterStatus
                                                )
                                              }
                                              className="px-2 py-1 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                                            >
                                              <option value="Not started">Not started</option>
                                              <option value="In progress">In progress</option>
                                              <option value="Completed">Completed</option>
                                              <option value="Needs review">Needs review</option>
                                            </select>

                                            <span className="font-display text-[15px] font-bold tabular-nums text-[#292723] dark:text-[#F5F0E6] w-11 text-right">
                                              {prog.percentage}%
                                            </span>

                                            <button
                                              type="button"
                                              onClick={() => onOpenChapter(ch)}
                                              aria-label={`Edit ${ch.title}`}
                                              className="p-1.5 rounded-lg text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E]"
                                            >
                                              <Pencil className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => onStartSession(ch)}
                                              aria-label={`Start session for ${ch.title}`}
                                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg"
                                            >
                                              <Play className="w-3 h-3" />
                                              Study
                                            </button>
                                          </div>
                                        </div>

                                        {chOpen && (
                                          <div className="pl-11 space-y-2 pt-1">
                                            {chTopics.length === 0 ? (
                                              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                                                No topics added yet.
                                              </p>
                                            ) : (
                                              <ul className="space-y-1">
                                                {chTopics.map((topic) => (
                                                  <li key={topic.id}>
                                                    <button
                                                      type="button"
                                                      onClick={() => onToggleTopic(topic)}
                                                      className="w-full flex items-center gap-2.5 py-1 text-left text-[13px] hover:text-[#FF6A00] transition-colors"
                                                    >
                                                      <span
                                                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                                          topic.completed
                                                            ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                                            : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                                                        }`}
                                                      >
                                                        {topic.completed && (
                                                          <Check className="w-3 h-3" />
                                                        )}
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
                                                  </li>
                                                ))}
                                              </ul>
                                            )}

                                            {addingTopicFor === ch.id ? (
                                              <form
                                                onSubmit={(e) => {
                                                  e.preventDefault();
                                                  handleAddInlineTopic(ch);
                                                }}
                                                className="flex items-center gap-2 pt-1 max-w-md"
                                              >
                                                <input
                                                  type="text"
                                                  autoFocus
                                                  value={newTopicTitle}
                                                  onChange={(e) => setNewTopicTitle(e.target.value)}
                                                  placeholder="New topic title…"
                                                  className="flex-1 min-w-0 px-2.5 py-1 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                                                />
                                                <button
                                                  type="submit"
                                                  disabled={!newTopicTitle.trim()}
                                                  className="px-2.5 py-1 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg disabled:opacity-40"
                                                >
                                                  Add
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setAddingTopicFor(null);
                                                    setNewTopicTitle('');
                                                  }}
                                                  className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                                                >
                                                  <X className="w-3.5 h-3.5" />
                                                </button>
                                              </form>
                                            ) : (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setAddingTopicFor(ch.id);
                                                  setNewTopicTitle('');
                                                }}
                                                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#FF6A00] hover:underline"
                                              >
                                                <Plus className="w-3.5 h-3.5" />
                                                Add topic
                                              </button>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Add Unit Modal */}
      {unitModalSubject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[1px] px-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27]">
              <h2 className="font-display text-[20px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                Add Unit — {unitModalSubject.name}
              </h2>
              <button
                type="button"
                onClick={() => setUnitModalSubject(null)}
                aria-label="Close modal"
                className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddUnit} className="p-6 space-y-4">
              {unitError && (
                <div className="px-3.5 py-2 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-lg">
                  {unitError}
                </div>
              )}
              <div>
                <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                  Unit / Section name
                </label>
                <input
                  type="text"
                  required
                  value={unitName}
                  onChange={(e) => setUnitName(e.target.value)}
                  placeholder="e.g. Unit 1: Foundations"
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  value={unitDesc}
                  onChange={(e) => setUnitDesc(e.target.value)}
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUnitModalSubject(null)}
                  className="px-4 py-2 text-[15px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-[15px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Saving…' : 'Create Unit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Delete ${selectedChapters.length} chapter${selectedChapters.length === 1 ? '' : 's'}?`}
        description="This permanently deletes the selected chapters and all subtopics inside them."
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
