import { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, PenTool, Play, Plus, Search, Trash2 } from 'lucide-react';
import {
  type Chapter,
  type ChapterPriority,
  NOTES_AVAILABILITY_FLAGS,
  type NotesFlagKey,
  type ResourceFolder,
  type ResourceRecord,
  type ResourceType,
  type Subject,
} from '../types/kmax';
import {
  calculateChapterProgress,
  getChapterNotesFlag,
  getNotesReadiness,
} from '../lib/calculations';
import type {
  AppPageId,
  NotesFilterKey,
  ResourceAvailabilityFilter,
  RouteQuery,
  SyllabusSortKey,
} from '../lib/router';
import { Breadcrumbs } from './Breadcrumbs';
import { ConfirmDialog } from './ConfirmDialog';
import { ResourcesLibraryPanel } from './ResourcesLibraryPanel';

interface NotesTrackerViewProps {
  subjects: Subject[];
  chapters: Chapter[];
  folders: ResourceFolder[];
  resources: ResourceRecord[];
  initialTab?: 'library' | 'matrix';
  initialType?: NotesFilterKey;
  initialSubjectId?: string;
  initialChapterId?: string;
  initialResourceType?: 'all' | ResourceType;
  initialAvailability?: ResourceAvailabilityFilter;
  initialFolderId?: string;
  initialArchived?: boolean;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onOpenQuickAdd: (tab: 'chapter' | 'subject', subjectId?: string) => void;
  onStartSession: (chapter: Chapter) => void;
  onToggleNotesFlag: (
    chapter: Chapter,
    field: NotesFlagKey,
    value: boolean
  ) => Promise<void>;
  onBulkUpdateNotes: (
    chapters: Chapter[],
    field: NotesFlagKey | 'both',
    value: boolean
  ) => Promise<void>;
  onBulkDeleteChapters: (chapters: Chapter[]) => Promise<void>;
  onOpenAddResource: (defaults?: {
    subjectId?: string;
    chapterId?: string;
    folderId?: string;
    resourceType?: ResourceType;
  }) => void;
  onOpenResource: (resource: ResourceRecord) => void;
  onUpdateResource: (
    resourceId: string,
    updates: Partial<{
      softCopy: boolean;
      hardCopy: boolean;
      reviewed: boolean;
      printed: boolean;
      archived: boolean;
      folderId: string;
      title: string;
    }>
  ) => Promise<void>;
  onDuplicateResource: (resource: ResourceRecord) => Promise<void>;
  onDeleteResource: (resource: ResourceRecord) => Promise<void>;
  onBulkUpdateResources: (
    items: ResourceRecord[],
    updates: Partial<{
      softCopy: boolean;
      hardCopy: boolean;
      reviewed: boolean;
      printed: boolean;
      archived: boolean;
      folderId: string;
    }>,
    label: string
  ) => Promise<void>;
  onBulkDeleteResources: (items: ResourceRecord[]) => Promise<void>;
  onCreateFolder: (name: string, subjectId?: string) => Promise<void>;
  onRenameFolder: (folderId: string, name: string) => Promise<void>;
  onDeleteFolder: (folder: ResourceFolder) => Promise<void>;
}

const PRIORITY_RANK: Record<ChapterPriority, number> = {
  Critical: 4,
  High: 3,
  Normal: 2,
  Low: 1,
};

const TYPE_LABELS: Record<NotesFilterKey, string> = {
  all: 'All Notes',
  soft: 'Soft-copy notes',
  hard: 'Hard-copy notes',
  both: 'Soft + Hard',
  textbookPdf: 'Textbook PDF',
  questionBank: 'Question bank',
  handwritten: 'Handwritten notes',
  printable: 'Printable version',
  all6: 'All 6 ready',
  missing: 'Missing soft & hard',
  none6: 'None ready (0/6)',
};

export function NotesTrackerView({
  subjects,
  chapters,
  folders,
  resources,
  initialTab,
  initialType = 'all',
  initialSubjectId = 'all',
  initialChapterId = 'all',
  initialResourceType = 'all',
  initialAvailability = 'all',
  initialFolderId = 'all',
  initialArchived = false,
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onOpenQuickAdd,
  onStartSession,
  onToggleNotesFlag,
  onBulkUpdateNotes,
  onBulkDeleteChapters,
  onOpenAddResource,
  onOpenResource,
  onUpdateResource,
  onDuplicateResource,
  onDeleteResource,
  onBulkUpdateResources,
  onBulkDeleteResources,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
}: NotesTrackerViewProps) {
  const resolvedDefaultTab: 'library' | 'matrix' =
    initialTab ?? (initialType !== 'all' ? 'matrix' : 'library');
  const [activeTab, setActiveTab] = useState<'library' | 'matrix'>(resolvedDefaultTab);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
    else if (initialType !== 'all') setActiveTab('matrix');
  }, [initialTab, initialType]);

  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const [notesFilter, setNotesFilter] = useState<NotesFilterKey>(initialType);
  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubjectId);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SyllabusSortKey>('order');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setNotesFilter(initialType);
  }, [initialType]);

  useEffect(() => {
    setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);

  const scopeChapters = useMemo(() => {
    return chapters.filter((ch) => {
      if (ch.archived) return false;
      const s = subjectMap.get(ch.subjectId);
      if (!s || s.archived) return false;
      if (subjectFilter !== 'all' && ch.subjectId !== subjectFilter) return false;
      return true;
    });
  }, [chapters, subjectMap, subjectFilter]);

  const counts = useMemo(() => {
    const soft = scopeChapters.filter((c) => c.softCopyNotes).length;
    const hard = scopeChapters.filter((c) => c.hardCopyNotes).length;
    const both = scopeChapters.filter((c) => c.softCopyNotes && c.hardCopyNotes).length;
    const missing = scopeChapters.filter((c) => !c.softCopyNotes && !c.hardCopyNotes).length;
    const textbookPdf = scopeChapters.filter((c) => c.textbookPdfAvailable).length;
    const questionBank = scopeChapters.filter((c) => c.questionBankAvailable).length;
    const handwritten = scopeChapters.filter((c) => c.handwrittenNotesAvailable).length;
    const printable = scopeChapters.filter((c) => c.printableVersionAvailable).length;
    const all6 = scopeChapters.filter((c) => getNotesReadiness(c).available === 6).length;
    const none6 = scopeChapters.filter((c) => getNotesReadiness(c).available === 0).length;
    return {
      total: scopeChapters.length,
      soft,
      hard,
      both,
      missing,
      textbookPdf,
      questionBank,
      handwritten,
      printable,
      all6,
      none6,
    };
  }, [scopeChapters]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopeChapters
      .filter((ch) => {
        if (notesFilter === 'soft' && !ch.softCopyNotes) return false;
        if (notesFilter === 'hard' && !ch.hardCopyNotes) return false;
        if (notesFilter === 'both' && !(ch.softCopyNotes && ch.hardCopyNotes)) return false;
        if (notesFilter === 'missing' && (ch.softCopyNotes || ch.hardCopyNotes)) return false;
        if (notesFilter === 'textbookPdf' && !ch.textbookPdfAvailable) return false;
        if (notesFilter === 'questionBank' && !ch.questionBankAvailable) return false;
        if (notesFilter === 'handwritten' && !ch.handwrittenNotesAvailable) return false;
        if (notesFilter === 'printable' && !ch.printableVersionAvailable) return false;
        if (notesFilter === 'all6' && getNotesReadiness(ch).available < 6) return false;
        if (notesFilter === 'none6' && getNotesReadiness(ch).available > 0) return false;
        if (q) {
          const subj = subjectMap.get(ch.subjectId);
          const hay = [ch.title, ch.number ?? '', subj?.name ?? '', ch.category ?? '', ...ch.tags]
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
        if (sortBy === 'recent') return (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '');
        if (sortBy === 'targetDate') {
          return (a.targetDate || '9999-99-99').localeCompare(b.targetDate || '9999-99-99');
        }
        const sa = subjectMap.get(a.subjectId)?.order ?? 0;
        const sb = subjectMap.get(b.subjectId)?.order ?? 0;
        if (sa !== sb) return sa - sb;
        return a.order - b.order;
      });
  }, [scopeChapters, notesFilter, search, sortBy, subjectMap]);

  const currentSubject = subjectFilter !== 'all' ? subjectMap.get(subjectFilter) : undefined;
  const selectedChapters = filtered.filter((c) => selectedIds.has(c.id));
  const allSelected = filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));

  const updateFilter = (nextType: NotesFilterKey, nextSubj = subjectFilter) => {
    setNotesFilter(nextType);
    setSubjectFilter(nextSubj);
    setSelectedIds(new Set());
    onNavigateRoute('notes', {
      type: nextType,
      subject: nextSubj !== 'all' ? nextSubj : undefined,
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

  const breadcrumbItems = [
    { label: 'Home', href: '#/', onClick: () => onNavigateRoute('home') },
    {
      label: 'Notes Tracker',
      href: '#/notes',
      onClick: () => updateFilter('all', 'all'),
    },
    ...(currentSubject
      ? [
          {
            label: currentSubject.name,
            href: `#/notes?subject=${currentSubject.id}`,
            onClick: () => updateFilter('all', currentSubject.id),
          },
        ]
      : []),
    ...(notesFilter !== 'all' ? [{ label: TYPE_LABELS[notesFilter] }] : []),
  ];

  return (
    <div className="space-y-6">
      <Breadcrumbs items={breadcrumbItems} onBack={onBack} />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            {activeTab === 'library'
              ? 'Notes Library & Resources'
              : notesFilter === 'all'
              ? 'Chapter Notes Matrix'
              : TYPE_LABELS[notesFilter]}
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1">
            {activeTab === 'library'
              ? 'Manage uploaded files, external links, written notes, folders, tags, and version history linked to your subjects and chapters.'
              : 'Live soft-copy and hard-copy coverage across chapters. Notes availability is always kept separate from mastery %.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              onNavigateRoute('notesStudio', {
                subject: currentSubject?.id,
                chapter: initialChapterId !== 'all' ? initialChapterId : undefined,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl transition-colors whitespace-nowrap"
          >
            <PenTool className="w-4 h-4 text-[#FF6A00]" />
            Notes Studio
          </button>
          {activeTab === 'library' ? (
            <button
              type="button"
              onClick={() =>
                onOpenAddResource({
                  subjectId: currentSubject?.id,
                  chapterId: initialChapterId !== 'all' ? initialChapterId : undefined,
                  folderId: initialFolderId !== 'all' && initialFolderId !== 'unfiled' ? initialFolderId : undefined,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Add Resource
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenQuickAdd('chapter', currentSubject?.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Add Chapter
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3">
        <button
          type="button"
          onClick={() => {
            setActiveTab('library');
            onNavigateRoute('notes', {
              tab: 'library',
              subject: currentSubject?.id,
            });
          }}
          className={`px-3.5 py-1.5 text-[14px] font-semibold rounded-lg border transition-colors ${
            activeTab === 'library'
              ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
              : 'bg-[#FCF9F4] dark:bg-[#191815] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
          }`}
        >
          Resources Library ({resources.filter((r) => !r.archived).length})
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('matrix');
            onNavigateRoute('notes', {
              tab: 'matrix',
              type: notesFilter,
              subject: currentSubject?.id,
            });
          }}
          className={`px-3.5 py-1.5 text-[14px] font-semibold rounded-lg border transition-colors ${
            activeTab === 'matrix'
              ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
              : 'bg-[#FCF9F4] dark:bg-[#191815] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
          }`}
        >
          Chapter Readiness Matrix ({scopeChapters.length})
        </button>
      </div>

      {activeTab === 'library' ? (
        <ResourcesLibraryPanel
          subjects={subjects}
          chapters={chapters}
          folders={folders}
          resources={resources}
          scopedSubjectId={initialSubjectId !== 'all' ? initialSubjectId : undefined}
          initialChapterId={initialChapterId}
          initialResourceType={initialResourceType}
          initialAvailability={initialAvailability}
          initialFolderId={initialFolderId}
          initialArchived={initialArchived}
          onOpenAdd={onOpenAddResource}
          onOpenResource={onOpenResource}
          onUpdateResource={onUpdateResource}
          onDuplicateResource={onDuplicateResource}
          onDeleteResource={onDeleteResource}
          onBulkUpdateResources={onBulkUpdateResources}
          onBulkDeleteResources={onBulkDeleteResources}
          onCreateFolder={onCreateFolder}
          onRenameFolder={onRenameFolder}
          onDeleteFolder={onDeleteFolder}
          onOpenChapter={onOpenChapter}
        />
      ) : (
        <>

      {/* Clickable Summary Stat Cards (6 independent flags) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {(
          [
            ['soft', 'Soft copy', counts.soft],
            ['hard', 'Hard copy', counts.hard],
            ['textbookPdf', 'Textbook PDF', counts.textbookPdf],
            ['questionBank', 'Question bank', counts.questionBank],
            ['handwritten', 'Handwritten', counts.handwritten],
            ['printable', 'Printable', counts.printable],
          ] as [NotesFilterKey, string, number][]
        ).map(([key, label, value]) => {
          const active = notesFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => updateFilter(active ? 'all' : key)}
              className={`text-left rounded-2xl p-4 border transition-colors ${
                active
                  ? 'bg-[#FF6A00] text-[#292723] border-[#FF6A00]'
                  : 'bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
              }`}
            >
              <p
                className={`text-[13px] font-medium truncate ${
                  active ? 'text-[#292723]/85' : 'text-[#665F54] dark:text-[#A9A193]'
                }`}
              >
                {label}
              </p>
              <p className="font-display text-[28px] font-bold leading-none tabular-nums mt-2">
                {value}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filter Tabs + Search + Sort */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', `All (${counts.total})`],
              ['all6', `All 6 ready (${counts.all6})`],
              ['both', `Soft + Hard (${counts.both})`],
              ['missing', `Missing Soft & Hard (${counts.missing})`],
              ['none6', `0/6 ready (${counts.none6})`],
            ] as [NotesFilterKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => updateFilter(key)}
              className={`px-3 py-1.5 text-[13px] font-medium tabular-nums rounded-lg border transition-colors ${
                notesFilter === key
                  ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                  : 'bg-[#FCF9F4] dark:bg-[#191815] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl p-3 flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chapters, subjects, or tags…"
              className="w-full pl-9 pr-3 py-1.5 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 shrink-0">
            <select
              aria-label="Filter by subject"
              value={subjectFilter}
              onChange={(e) => updateFilter(notesFilter, e.target.value)}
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
              aria-label="Sort chapters"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SyllabusSortKey)}
              className="px-2.5 py-1.5 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            >
              <option value="order">Sort: Order</option>
              <option value="title">Sort: Title</option>
              <option value="progress">Sort: Mastery</option>
              <option value="priority">Sort: Priority</option>
              <option value="recent">Sort: Recent</option>
              <option value="targetDate">Sort: Target date</option>
            </select>
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedChapters.length > 0 && (
        <div className="bg-[#292723] text-[#F5F0E6] border border-[#FF6A00] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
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
            {NOTES_AVAILABILITY_FLAGS.map((flag) => (
              <button
                key={flag.key}
                type="button"
                disabled={busy}
                onClick={() => runBulk(() => onBulkUpdateNotes(selectedChapters, flag.key as NotesFlagKey, true))}
                className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#FF6A00] hover:text-[#292723]"
              >
                + {flag.shortLabel}
              </button>
            ))}
            <button
              type="button"
              disabled={busy}
              onClick={() => runBulk(() => onBulkUpdateNotes(selectedChapters, 'both', true))}
              className="px-2.5 py-1.5 rounded-lg bg-[#FF6A00] text-[#292723] font-semibold"
            >
              Mark Soft+Hard
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[#FF6A00] border border-[#FF6A00]/60 hover:bg-[#FF6A00] hover:text-[#292723]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Table / Empty State */}
      {filtered.length === 0 ? (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
            {scopeChapters.length === 0
              ? 'Add chapters first to track soft-copy and hard-copy notes coverage.'
              : `No chapters match "${TYPE_LABELS[notesFilter]}".`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onOpenQuickAdd('chapter', currentSubject?.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
            >
              <Plus className="w-4 h-4" />
              Add Chapter
            </button>
            {scopeChapters.length > 0 && (
              <button
                type="button"
                onClick={() => updateFilter('all', 'all')}
                className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
              >
                Show all chapters
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[15px]">
              <thead>
                <tr className="border-b border-[#DDD4C3] dark:border-[#2F2C27] text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] bg-[#EAE2D3]/70 dark:bg-[#10100E]/70">
                  <th className="py-2.5 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() =>
                        setSelectedIds(
                          allSelected ? new Set() : new Set(filtered.map((c) => c.id))
                        )
                      }
                      aria-label="Select all chapters"
                      className="rounded border-[#DDD4C3] accent-[#FF6A00]"
                    />
                  </th>
                  <th className="py-2.5 px-3">Chapter</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Ready</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Mastery</th>
                  {NOTES_AVAILABILITY_FLAGS.map((flag) => (
                    <th key={flag.key} className="py-2.5 px-2 text-center whitespace-nowrap">
                      {flag.shortLabel}
                    </th>
                  ))}
                  <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {filtered.map((ch) => {
                  const subj = subjectMap.get(ch.subjectId);
                  const prog = calculateChapterProgress(ch, subj);
                  const readiness = getNotesReadiness(ch);
                  const checked = selectedIds.has(ch.id);

                  return (
                    <tr
                      key={ch.id}
                      className={`transition-colors ${
                        checked
                          ? 'bg-[#FF6A00]/8'
                          : 'hover:bg-[#EAE2D3]/50 dark:hover:bg-[#24221E]/50'
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(ch.id)) next.delete(ch.id);
                              else next.add(ch.id);
                              return next;
                            })
                          }
                          aria-label={`Select ${ch.title}`}
                          className="rounded border-[#DDD4C3] accent-[#FF6A00]"
                        />
                      </td>
                      <td className="py-3 px-3 min-w-[180px]">
                        <button
                          type="button"
                          onClick={() => onOpenChapter(ch)}
                          className="text-left font-semibold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] transition-colors block"
                        >
                          {ch.number ? `${ch.number}. ` : ''}
                          {ch.title}
                        </button>
                        {subj && (
                          <button
                            type="button"
                            onClick={() => updateFilter(notesFilter, subj.id)}
                            className="inline-flex items-center gap-1.5 text-[13px] text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] hover:underline mt-0.5"
                          >
                            <span
                              className="w-2 h-2 rounded-sm"
                              style={{ backgroundColor: subj.color }}
                            />
                            {subj.name}
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <span className="font-display text-[13px] font-bold tabular-nums text-[#292723] dark:text-[#F5F0E6]">
                          {readiness.available}/{readiness.total}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenChapter(ch)}
                          className="font-display text-[13px] font-bold tabular-nums text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00]"
                        >
                          {prog.percentage}%
                        </button>
                      </td>
                      {NOTES_AVAILABILITY_FLAGS.map((flag) => {
                        const isChecked = getChapterNotesFlag(ch, flag.key);
                        return (
                          <td key={flag.key} className="py-3 px-2 text-center">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={isChecked}
                              aria-label={`${flag.label} for ${ch.title}`}
                              onClick={() => onToggleNotesFlag(ch, flag.key as NotesFlagKey, !isChecked)}
                              className={`w-5 h-5 mx-auto rounded flex items-center justify-center border transition-colors ${
                                isChecked
                                  ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                  : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                              }`}
                            >
                              {isChecked && <Check className="w-3.5 h-3.5" />}
                            </button>
                          </td>
                        );
                      })}
                      <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenChapter(ch)}
                            aria-label={`Edit ${ch.title}`}
                            className="p-1.5 rounded-lg text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartSession(ch)}
                            aria-label={`Start session for ${ch.title}`}
                            className="p-1.5 rounded-lg text-[#FF6A00] hover:bg-[#FF6A00]/15"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#665F54] dark:text-[#A9A193]">
            <span className="tabular-nums">
              Showing {filtered.length} of {scopeChapters.length} chapters
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className="text-[#FF6A00] font-medium hover:underline"
            >
              Switch to Resources Library to attach files &amp; links
            </button>
          </div>
        </div>
      )}
        </>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${selectedChapters.length} chapter${selectedChapters.length === 1 ? '' : 's'}?`}
        description="This permanently deletes the selected chapters and their subtopics."
        confirmLabel="Delete Selected"
        destructive
        busy={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          await runBulk(() => onBulkDeleteChapters(selectedChapters));
        }}
      />
    </div>
  );
}
