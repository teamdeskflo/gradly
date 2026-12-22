import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  FileSpreadsheet,
  FolderPlus,
  Layers,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Chapter,
  ChapterDifficulty,
  ChapterPriority,
  ChapterStatus,
  NotesFlagKey,
  Section,
  Subject,
} from '../types/kmax';
import {
  calculateChapterProgress,
  formatTimestamp,
  getNotesAvailability,
  getNotesReadiness,
} from '../lib/calculations';
import type { CsvChapterImportRow } from '../lib/firestoreService';
import type {
  AppPageId,
  ConfidenceFilterKey,
  NotesFilterKey,
  RouteQuery,
  SyllabusSortKey,
} from '../lib/router';
import { Breadcrumbs } from './Breadcrumbs';
import { ConfirmDialog } from './ConfirmDialog';
import { CsvImportModal } from './CsvImportModal';

interface SyllabusViewProps {
  subjects: Subject[];
  sections: Section[];
  chapters: Chapter[];
  selectedSubjectId: string;
  onSelectSubjectId: (id: string) => void;
  onOpenChapter: (chapter: Chapter) => void;
  onOpenQuickAddChapter: (subjectId?: string) => void;
  onToggleNotesFlag: (
    chapter: Chapter,
    field: NotesFlagKey,
    value: boolean
  ) => Promise<void>;
  onBulkCreateChapters: (
    subjectId: string,
    sectionId: string,
    category: string,
    lines: string[],
    startOrder: number
  ) => Promise<number>;
  onImportChaptersCsv?: (
    rows: CsvChapterImportRow[]
  ) => Promise<{ imported: number; createdUnits: number }>;
  onCreateSection: (
    subjectId: string,
    name: string,
    description: string,
    order: number
  ) => Promise<void>;
  onUpdateSection?: (
    sectionId: string,
    updates: Partial<{ name: string; description: string; archived: boolean }>
  ) => Promise<void>;
  onSwapSections?: (a: Section, b: Section) => Promise<void>;
  onDeleteSection: (sectionId: string) => Promise<void>;
  onSwapChapters: (a: Chapter, b: Chapter) => Promise<void>;
  onDeleteChapter: (chapter: Chapter) => Promise<void>;
  onToggleArchiveChapter?: (chapter: Chapter, archived: boolean) => Promise<void>;
  initialQuery?: RouteQuery;
  onNavigateRoute?: (page: AppPageId, query?: RouteQuery) => void;
  onBack?: () => void;
  onStartSession?: (chapter: Chapter) => void;
  onUpdateChapterStatus?: (chapter: Chapter, status: ChapterStatus) => Promise<void>;
  onBulkUpdateStatus?: (chapters: Chapter[], status: ChapterStatus) => Promise<void>;
  onBulkResetAuto?: (chapters: Chapter[]) => Promise<void>;
  onBulkUpdateNotes?: (
    chapters: Chapter[],
    field: NotesFlagKey | 'both',
    value: boolean
  ) => Promise<void>;
  onBulkArchiveChapters?: (chapters: Chapter[], archived: boolean) => Promise<void>;
  onBulkDeleteChapters?: (chapters: Chapter[]) => Promise<void>;
}

type NotesFilter = NotesFilterKey;
type SortKey = SyllabusSortKey;

const PRIORITY_RANK: Record<ChapterPriority, number> = {
  Critical: 4,
  High: 3,
  Normal: 2,
  Low: 1,
};

export function SyllabusView({
  subjects,
  sections,
  chapters,
  selectedSubjectId,
  onSelectSubjectId,
  onOpenChapter,
  onOpenQuickAddChapter,
  onToggleNotesFlag,
  onBulkCreateChapters,
  onImportChaptersCsv,
  onCreateSection,
  onUpdateSection,
  onSwapSections,
  onDeleteSection,
  onSwapChapters,
  onDeleteChapter,
  onToggleArchiveChapter,
  initialQuery,
  onNavigateRoute,
  onBack,
  onStartSession,
  onUpdateChapterStatus,
  onBulkUpdateStatus,
  onBulkResetAuto,
  onBulkUpdateNotes,
  onBulkArchiveChapters,
  onBulkDeleteChapters,
}: SyllabusViewProps) {
  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);

  const [search, setSearch] = useState(initialQuery?.q ?? '');
  const [statusFilter, setStatusFilter] = useState<'all' | ChapterStatus>(
    initialQuery?.status ?? 'all'
  );
  const [notesFilter, setNotesFilter] = useState<NotesFilter>(initialQuery?.notes ?? 'all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | ChapterDifficulty>(
    initialQuery?.difficulty ?? 'all'
  );
  const [confidenceFilter, setConfidenceFilter] = useState<ConfidenceFilterKey>(
    initialQuery?.confidence ?? 'all'
  );
  const [reviewQueueOnly, setReviewQueueOnly] = useState<boolean>(Boolean(initialQuery?.review));
  const [showArchived, setShowArchived] = useState<boolean>(Boolean(initialQuery?.archived));
  const [showArchivedUnits, setShowArchivedUnits] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortKey>(initialQuery?.sort ?? 'order');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Sync filters when navigating to a new route query
  const queryKey = JSON.stringify(initialQuery ?? {});
  const [lastQueryKey, setLastQueryKey] = useState(queryKey);
  if (queryKey !== lastQueryKey) {
    setLastQueryKey(queryKey);
    setSearch(initialQuery?.q ?? '');
    setStatusFilter(initialQuery?.status ?? 'all');
    setNotesFilter(initialQuery?.notes ?? 'all');
    setDifficultyFilter(initialQuery?.difficulty ?? 'all');
    setConfidenceFilter(initialQuery?.confidence ?? 'all');
    setReviewQueueOnly(Boolean(initialQuery?.review));
    setShowArchived(Boolean(initialQuery?.archived));
    setSortBy(initialQuery?.sort ?? 'order');
    setSelectedIds(new Set());
  }

  const pushFilterQuery = (overrides: Partial<RouteQuery>) => {
    if (!onNavigateRoute) return;
    const next: RouteQuery = {
      subject: selectedSubjectId === 'all' ? undefined : selectedSubjectId,
      status: statusFilter === 'all' ? undefined : statusFilter,
      notes: notesFilter === 'all' ? undefined : notesFilter,
      difficulty: difficultyFilter === 'all' ? undefined : difficultyFilter,
      confidence: confidenceFilter === 'all' ? undefined : confidenceFilter,
      review: reviewQueueOnly || undefined,
      archived: showArchived || undefined,
      sort: sortBy === 'order' ? undefined : sortBy,
      q: search.trim() || undefined,
      ...overrides,
    };
    const nextKey = JSON.stringify(next);
    setLastQueryKey(nextKey);
    onNavigateRoute('syllabus', next);
  };

  // Modals
  const [bulkOpen, setBulkOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkSectionId, setBulkSectionId] = useState('');
  const [bulkCategory, setBulkCategory] = useState('');
  const [sectionOpen, setSectionOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [sectionName, setSectionName] = useState('');
  const [sectionDesc, setSectionDesc] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [deleteChapterTarget, setDeleteChapterTarget] = useState<Chapter | null>(null);
  const [deleteSectionTarget, setDeleteSectionTarget] = useState<Section | null>(null);

  const currentSubject =
    selectedSubjectId !== 'all' ? subjectMap.get(selectedSubjectId) : undefined;
  const allSubjectSections = useMemo(
    () =>
      selectedSubjectId === 'all'
        ? []
        : sections
            .filter((s) => s.subjectId === selectedSubjectId)
            .sort((a, b) => a.order - b.order),
    [sections, selectedSubjectId]
  );
  const currentSubjectSections = useMemo(
    () => allSubjectSections.filter((s) => (showArchivedUnits ? Boolean(s.archived) : !s.archived)),
    [allSubjectSections, showArchivedUnits]
  );
  const archivedUnitsCount = useMemo(
    () => allSubjectSections.filter((s) => Boolean(s.archived)).length,
    [allSubjectSections]
  );
  const archivedChaptersCount = useMemo(
    () =>
      chapters.filter((ch) => {
        const subj = subjectMap.get(ch.subjectId);
        if (!subj || subj.archived) return false;
        if (selectedSubjectId !== 'all' && ch.subjectId !== selectedSubjectId) return false;
        return Boolean(ch.archived);
      }).length,
    [chapters, subjectMap, selectedSubjectId]
  );

  const filteredChapters = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = chapters.filter((ch) => {
      const subj = subjectMap.get(ch.subjectId);
      if (!subj || subj.archived) return false;
      if (showArchived ? !ch.archived : Boolean(ch.archived)) return false;
      if (selectedSubjectId !== 'all' && ch.subjectId !== selectedSubjectId) return false;
      if (reviewQueueOnly) {
        if (!(ch.status === 'Needs review' || (ch.confidence > 0 && ch.confidence <= 2))) {
          return false;
        }
      }
      if (statusFilter !== 'all' && ch.status !== statusFilter) return false;
      if (difficultyFilter !== 'all' && ch.difficulty !== difficultyFilter) return false;
      if (confidenceFilter === 'low' && !(ch.confidence > 0 && ch.confidence <= 2)) return false;
      if (confidenceFilter === 'unrated' && ch.confidence > 0) return false;
      if (confidenceFilter === 'strong' && ch.confidence < 4) return false;
      if (notesFilter === 'missing' && (ch.softCopyNotes || ch.hardCopyNotes)) return false;
      if (notesFilter === 'soft' && !ch.softCopyNotes) return false;
      if (notesFilter === 'hard' && !ch.hardCopyNotes) return false;
      if (notesFilter === 'both' && !(ch.softCopyNotes && ch.hardCopyNotes)) return false;
      if (notesFilter === 'textbookPdf' && !ch.textbookPdfAvailable) return false;
      if (notesFilter === 'questionBank' && !ch.questionBankAvailable) return false;
      if (notesFilter === 'handwritten' && !ch.handwrittenNotesAvailable) return false;
      if (notesFilter === 'printable' && !ch.printableVersionAvailable) return false;
      if (notesFilter === 'all6' && getNotesReadiness(ch).available < 6) return false;
      if (notesFilter === 'none6' && getNotesReadiness(ch).available > 0) return false;
      if (q) {
        const hay = [
          ch.title,
          ch.number ?? '',
          ch.category ?? '',
          subj.name,
          ch.sectionId ? sectionMap.get(ch.sectionId)?.name ?? '' : '',
          ...ch.tags,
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
        const pa = calculateChapterProgress(a, subjectMap.get(a.subjectId)).percentage;
        const pb = calculateChapterProgress(b, subjectMap.get(b.subjectId)).percentage;
        return pb - pa;
      }
      if (sortBy === 'priority') return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      if (sortBy === 'targetDate') {
        return (a.targetDate || '9999-99-99').localeCompare(b.targetDate || '9999-99-99');
      }
      if (sortBy === 'recent') {
        return (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '');
      }
      if (selectedSubjectId === 'all') {
        const sa = subjectMap.get(a.subjectId)?.order ?? 0;
        const sb = subjectMap.get(b.subjectId)?.order ?? 0;
        if (sa !== sb) return sa - sb;
      }
      return a.order - b.order;
    });
  }, [
    chapters,
    selectedSubjectId,
    statusFilter,
    notesFilter,
    difficultyFilter,
    confidenceFilter,
    reviewQueueOnly,
    showArchived,
    search,
    sortBy,
    subjectMap,
    sectionMap,
  ]);

  const canReorder =
    !showArchived &&
    selectedSubjectId !== 'all' &&
    sortBy === 'order' &&
    !search.trim() &&
    statusFilter === 'all' &&
    notesFilter === 'all' &&
    difficultyFilter === 'all' &&
    confidenceFilter === 'all' &&
    !reviewQueueOnly;

  const selectedChapters = filteredChapters.filter((c) => selectedIds.has(c.id));
  const allVisibleSelected =
    filteredChapters.length > 0 && filteredChapters.every((c) => selectedIds.has(c.id));

  const runBulk = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      setSelectedIds(new Set());
    } finally {
      setBusy(false);
    }
  };

  const clearAllFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setNotesFilter('all');
    setDifficultyFilter('all');
    setConfidenceFilter('all');
    setReviewQueueOnly(false);
    setShowArchived(false);
    setSortBy('order');
    if (onNavigateRoute) {
      const next: RouteQuery = {
        subject: selectedSubjectId === 'all' ? undefined : selectedSubjectId,
      };
      setLastQueryKey(JSON.stringify(next));
      onNavigateRoute('syllabus', next);
    }
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const targetSubjectId =
      selectedSubjectId !== 'all' ? selectedSubjectId : activeSubjects[0]?.id;
    if (!targetSubjectId) {
      setModalError('Create a subject first.');
      return;
    }
    const lines = bulkText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setModalError('Paste at least one chapter title (one per line).');
      return;
    }
    setBusy(true);
    try {
      const existingCount = chapters.filter((c) => c.subjectId === targetSubjectId).length;
      await onBulkCreateChapters(
        targetSubjectId,
        bulkSectionId,
        bulkCategory,
        lines,
        existingCount
      );
      setBulkText('');
      setBulkOpen(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Bulk add failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!currentSubject) return;
    if (!sectionName.trim()) {
      setModalError('Unit / section name is required.');
      return;
    }
    setBusy(true);
    try {
      if (editingSection && onUpdateSection) {
        await onUpdateSection(editingSection.id, {
          name: sectionName.trim(),
          description: sectionDesc.trim(),
        });
      } else {
        await onCreateSection(
          currentSubject.id,
          sectionName.trim(),
          sectionDesc.trim(),
          allSubjectSections.length
        );
      }
      setSectionName('');
      setSectionDesc('');
      setEditingSection(null);
      setSectionOpen(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not save unit.');
    } finally {
      setBusy(false);
    }
  };

  const pageTitle = reviewQueueOnly
    ? 'Needs Review & Low Confidence'
    : confidenceFilter === 'low'
    ? 'Low Confidence Chapters'
    : statusFilter !== 'all'
    ? `${statusFilter} Chapters`
    : currentSubject
    ? `${currentSubject.name} Chapters`
    : 'Syllabus & Chapters';

  const breadcrumbItems = [
    ...(onNavigateRoute
      ? [{ label: 'Home', href: '#/', onClick: () => onNavigateRoute('home') }]
      : []),
    {
      label: 'Syllabus & Chapters',
      href: '#/syllabus',
      onClick: () => {
        onSelectSubjectId('all');
        clearAllFilters();
        onNavigateRoute?.('syllabus');
      },
    },
    ...(currentSubject ? [{ label: currentSubject.name }] : []),
    ...(reviewQueueOnly ? [{ label: 'Review queue' }] : []),
    ...(statusFilter !== 'all' ? [{ label: statusFilter }] : []),
    ...(confidenceFilter === 'low' ? [{ label: 'Low confidence' }] : []),
  ];

  return (
    <div className="space-y-6">
      {(onBack || onNavigateRoute) && (
        <Breadcrumbs items={breadcrumbItems} onBack={onBack} />
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            {pageTitle}
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1">
            Click any chapter to manage its 14 learning milestones and subtopics. Soft-copy and hard-copy notes checkboxes update independently.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {archivedChaptersCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const next = !showArchived;
                setShowArchived(next);
                setSelectedIds(new Set());
                pushFilterQuery({ archived: next || undefined });
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-[13px] sm:text-[15px] font-medium border rounded-lg transition-colors whitespace-nowrap ${
                showArchived
                  ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                  : 'text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]'
              }`}
            >
              <Archive className="w-4 h-4" />
              {showArchived ? 'Active chapters' : `Archived (${archivedChaptersCount})`}
            </button>
          )}
          {currentSubject && (
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setEditingSection(null);
                setSectionName('');
                setSectionDesc('');
                setSectionOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] sm:text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] rounded-lg transition-colors whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              Add Unit
            </button>
          )}
          {onImportChaptersCsv && (
            <button
              type="button"
              disabled={activeSubjects.length === 0}
              onClick={() => setCsvOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] sm:text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              CSV Import
            </button>
          )}
          <button
            type="button"
            disabled={activeSubjects.length === 0}
            onClick={() => {
              setModalError(null);
              setBulkSectionId('');
              setBulkCategory('');
              setBulkOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] sm:text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Layers className="w-4 h-4" />
            Bulk Add
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenQuickAddChapter(
                selectedSubjectId !== 'all' ? selectedSubjectId : undefined
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] sm:text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Chapter
          </button>
        </div>
      </div>

      {/* Subject Switcher Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => onSelectSubjectId('all')}
          className={`px-3 py-1.5 text-[13px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            selectedSubjectId === 'all'
              ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
              : 'bg-[#FCF9F4] dark:bg-[#191815] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#292723] dark:hover:border-[#F5F0E6]'
          }`}
        >
          All subjects
        </button>
        {activeSubjects.map((s) => {
          const active = selectedSubjectId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectSubjectId(s.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 text-[13px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                  : 'bg-[#FCF9F4] dark:bg-[#191815] text-[#292723] dark:text-[#F5F0E6] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#292723] dark:hover:border-[#F5F0E6]'
              }`}
            >
              <span
                className="w-2 h-2 rounded-sm shrink-0"
                style={{ backgroundColor: s.color }}
                aria-hidden="true"
              />
              {s.name}
            </button>
          );
        })}
      </div>

      {/* Units / Sections Management bar for selected subject */}
      {currentSubject && (allSubjectSections.length > 0) && (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl px-4 py-3 space-y-2.5 text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#292723] dark:text-[#F5F0E6]">
              {showArchivedUnits ? 'Archived Units' : 'Units / Sections'}
            </span>
            {archivedUnitsCount > 0 && (
              <button
                type="button"
                onClick={() => setShowArchivedUnits((v) => !v)}
                className="text-[13px] font-medium text-[#FF6A00] hover:underline"
              >
                {showArchivedUnits
                  ? 'View active units'
                  : `Show archived (${archivedUnitsCount})`}
              </button>
            )}
          </div>
          {currentSubjectSections.length === 0 ? (
            <p className="text-[#665F54] dark:text-[#A9A193]">
              {showArchivedUnits ? 'No archived units.' : 'No active units yet.'}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {currentSubjectSections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] text-[#292723] dark:text-[#F5F0E6]"
                >
                  <span className="font-medium mr-1">{sec.name}</span>
                  {!showArchivedUnits && onSwapSections && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onSwapSections(sec, currentSubjectSections[idx - 1])}
                        aria-label={`Move unit ${sec.name} up`}
                        className="p-0.5 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6] disabled:opacity-30"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === currentSubjectSections.length - 1}
                        onClick={() => onSwapSections(sec, currentSubjectSections[idx + 1])}
                        aria-label={`Move unit ${sec.name} down`}
                        className="p-0.5 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6] disabled:opacity-30"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  {onUpdateSection && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setEditingSection(sec);
                          setSectionName(sec.name);
                          setSectionDesc(sec.description ?? '');
                          setSectionOpen(true);
                        }}
                        aria-label={`Edit unit ${sec.name}`}
                        className="p-0.5 text-[#665F54] hover:text-[#FF6A00]"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSection(sec.id, { archived: !sec.archived })}
                        aria-label={sec.archived ? `Restore unit ${sec.name}` : `Archive unit ${sec.name}`}
                        className="p-0.5 text-[#665F54] hover:text-[#FF6A00]"
                      >
                        {sec.archived ? (
                          <ArchiveRestore className="w-3 h-3" />
                        ) : (
                          <Archive className="w-3 h-3" />
                        )}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteSectionTarget(sec)}
                    aria-label={`Delete unit ${sec.name}`}
                    className="p-0.5 text-[#665F54] hover:text-[#FF6A00]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl p-3 flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[#665F54]/80 dark:text-[#A9A193]/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              pushFilterQuery({ q: e.target.value.trim() || undefined });
            }}
            placeholder="Filter chapters, tags, or units…"
            className="w-full pl-9 pr-3 py-1.5 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              const v = e.target.value as 'all' | ChapterStatus;
              setStatusFilter(v);
              pushFilterQuery({ status: v === 'all' ? undefined : v });
            }}
            className="px-2.5 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
          >
            <option value="all">All statuses</option>
            <option value="Not started">Not started</option>
            <option value="In progress">In progress</option>
            <option value="Completed">Completed</option>
            <option value="Needs review">Needs review</option>
          </select>

          <select
            aria-label="Filter by notes availability"
            value={notesFilter}
            onChange={(e) => {
              const v = e.target.value as NotesFilter;
              setNotesFilter(v);
              pushFilterQuery({ notes: v === 'all' ? undefined : v });
            }}
            className="px-2.5 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
          >
            <option value="all">All notes</option>
            <option value="all6">All 6 ready</option>
            <option value="both">Soft + Hard</option>
            <option value="soft">Has soft copy</option>
            <option value="hard">Has hard copy</option>
            <option value="textbookPdf">Has textbook PDF</option>
            <option value="questionBank">Has question bank</option>
            <option value="handwritten">Has handwritten</option>
            <option value="printable">Has printable</option>
            <option value="missing">Missing Soft &amp; Hard</option>
            <option value="none6">0/6 ready</option>
          </select>

          <select
            aria-label="Filter by difficulty"
            value={difficultyFilter}
            onChange={(e) => {
              const v = e.target.value as 'all' | ChapterDifficulty;
              setDifficultyFilter(v);
              pushFilterQuery({ difficulty: v === 'all' ? undefined : v });
            }}
            className="px-2.5 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
          >
            <option value="all">All difficulties</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
          </select>

          <select
            aria-label="Sort chapters"
            value={sortBy}
            onChange={(e) => {
              const v = e.target.value as SortKey;
              setSortBy(v);
              pushFilterQuery({ sort: v === 'order' ? undefined : v });
            }}
            className="px-2.5 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
          >
            <option value="order">Sort: Order</option>
            <option value="title">Sort: Title</option>
            <option value="progress">Sort: Progress</option>
            <option value="priority">Sort: Priority</option>
            <option value="targetDate">Sort: Target date</option>
            <option value="recent">Sort: Recent</option>
          </select>
        </div>
      </div>

      {/* Active Special Filter Indicator */}
      {(reviewQueueOnly || confidenceFilter !== 'all' || statusFilter !== 'all' || notesFilter !== 'all') && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          {reviewQueueOnly && (
            <button
              type="button"
              onClick={() => setReviewQueueOnly(false)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723] font-medium"
            >
              Review queue (Needs review + Confidence 1–2)
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          {confidenceFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setConfidenceFilter('all')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723] font-medium"
            >
              Confidence: {confidenceFilter}
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-[#FF6A00] font-semibold hover:underline"
          >
            Reset all filters
          </button>
        </div>
      )}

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
            {onBulkUpdateStatus && (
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
                className="px-2.5 py-1.5 bg-[#191815] text-[#F5F0E6] border border-[#F5F0E6]/20 rounded-lg"
              >
                <option value="">Set status…</option>
                <option value="Not started">Not started</option>
                <option value="In progress">In progress</option>
                <option value="Completed">Completed</option>
                <option value="Needs review">Needs review</option>
              </select>
            )}
            {onBulkResetAuto && (
              <button
                type="button"
                disabled={busy}
                onClick={() => runBulk(() => onBulkResetAuto(selectedChapters))}
                className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20"
              >
                Auto status
              </button>
            )}
            {onBulkUpdateNotes && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runBulk(() => onBulkUpdateNotes(selectedChapters, 'softCopyNotes', true))
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#FF6A00] hover:text-[#292723]"
                >
                  + Soft
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runBulk(() => onBulkUpdateNotes(selectedChapters, 'hardCopyNotes', true))
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#F5F0E6] hover:text-[#292723]"
                >
                  + Hard
                </button>
              </>
            )}
            {onBulkArchiveChapters && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runBulk(() => onBulkArchiveChapters(selectedChapters, !showArchived))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20"
              >
                {showArchived ? (
                  <>
                    <ArchiveRestore className="w-3.5 h-3.5" />
                    Restore
                  </>
                ) : (
                  <>
                    <Archive className="w-3.5 h-3.5" />
                    Archive
                  </>
                )}
              </button>
            )}
            {onBulkDeleteChapters && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmBulkDelete(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[#FF6A00] border border-[#FF6A00]/60 hover:bg-[#FF6A00] hover:text-[#292723]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
          </div>
        </div>
      )}

      {/* Chapters Table / Empty State */}
      {filteredChapters.length === 0 ? (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl p-10 text-center space-y-3">
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
            {chapters.length === 0
              ? 'Your syllabus is empty. Add chapters one by one or paste a list with Bulk Add.'
              : 'No chapters match the selected filters.'}
          </p>
          {chapters.length === 0 ? (
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onOpenQuickAddChapter(currentSubject?.id)}
                className="px-4 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg"
              >
                Add First Chapter
              </button>
              <button
                type="button"
                disabled={activeSubjects.length === 0}
                onClick={() => setBulkOpen(true)}
                className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-lg disabled:opacity-50"
              >
                Bulk Add
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-[13px] font-semibold text-[#FF6A00] dark:text-[#FF6A00] hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DDD4C3] dark:border-[#2F2C27] text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] bg-[#EAE2D3]/70 dark:bg-[#10100E]/70">
                  <th className="py-2.5 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={() =>
                        setSelectedIds(
                          allVisibleSelected ? new Set() : new Set(filteredChapters.map((c) => c.id))
                        )
                      }
                      aria-label="Select all visible chapters"
                      className="rounded border-[#DDD4C3] accent-[#FF6A00]"
                    />
                  </th>
                  <th className="py-2.5 px-2 w-12">#</th>
                  <th className="py-2.5 px-3">Chapter</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Mastery</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Soft copy</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Hard copy</th>
                  <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] text-[15px]">
                {filteredChapters.map((ch, idx) => {
                  const subj = subjectMap.get(ch.subjectId);
                  const prog = calculateChapterProgress(ch, subj);
                  const secName = ch.sectionId ? sectionMap.get(ch.sectionId)?.name : '';
                  const notesStatus = getNotesAvailability(ch);
                  const isSelected = selectedIds.has(ch.id);

                  return (
                    <tr
                      key={ch.id}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-[#FF6A00]/8'
                          : 'hover:bg-[#EAE2D3]/50 dark:hover:bg-[#24221E]/50'
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2 align-middle">
                        <input
                          type="checkbox"
                          checked={isSelected}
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
                      <td className="py-3 px-2 font-display text-[13px] font-semibold tabular-nums text-[#665F54] dark:text-[#A9A193] align-middle">
                        {ch.number || '—'}
                      </td>
                      <td className="py-3 px-3 align-middle min-w-[220px]">
                        <button
                          type="button"
                          onClick={() => onOpenChapter(ch)}
                          className="text-left group block w-full"
                        >
                          <span className="font-medium text-[#292723] dark:text-[#F5F0E6] group-hover:text-[#FF6A00] dark:group-hover:text-[#FF6A00] transition-colors">
                            {ch.title}
                          </span>
                          <span className="block text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 truncate tabular-nums">
                            {subj?.name ?? 'Subject'}
                            {ch.category ? ` · ${ch.category}` : ''}
                            {secName ? ` · ${secName}` : ''}
                            {` · ${ch.difficulty}`}
                            {` · ${notesStatus} (${getNotesReadiness(ch).available}/6)`}
                          </span>
                          {ch.updatedAt && (
                            <span className="block text-[12px] text-[#665F54]/80 dark:text-[#A9A193]/80 mt-0.5 tabular-nums">
                              Updated {formatTimestamp(ch.updatedAt)}
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-3 align-middle whitespace-nowrap">
                        {onUpdateChapterStatus ? (
                          <select
                            aria-label={`Status for ${ch.title}`}
                            value={ch.status}
                            onChange={(e) =>
                              onUpdateChapterStatus(ch, e.target.value as ChapterStatus)
                            }
                            className={`px-2 py-1 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg ${
                              ch.status === 'In progress' || ch.status === 'Needs review'
                                ? 'text-[#FF6A00]'
                                : 'text-[#292723] dark:text-[#F5F0E6]'
                            }`}
                          >
                            <option value="Not started">Not started</option>
                            <option value="In progress">In progress</option>
                            <option value="Completed">Completed</option>
                            <option value="Needs review">Needs review</option>
                          </select>
                        ) : (
                          <span
                            className={`text-[13px] font-medium ${
                              ch.status === 'Completed'
                                ? 'text-[#292723] dark:text-[#F5F0E6]'
                                : ch.status === 'In progress' || ch.status === 'Needs review'
                                ? 'text-[#FF6A00]'
                                : 'text-[#665F54] dark:text-[#A9A193]'
                            }`}
                          >
                            {ch.status}
                          </span>
                        )}
                        {ch.statusManualOverride && (
                          <span className="block text-[13px] text-[#665F54]/80 dark:text-[#A9A193]/80">Manual</span>
                        )}
                      </td>
                      <td className="py-3 px-3 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <div className="hidden sm:block w-14 h-1.5 bg-[#EAE2D3] dark:bg-[#24221E] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${prog.percentage}%`,
                                backgroundColor: subj?.color ?? '#FF6A00',
                              }}
                            />
                          </div>
                          <span className="text-[13px] font-medium tabular-nums text-[#292723] dark:text-[#F5F0E6] w-10 text-right">
                            {prog.percentage}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 align-middle text-center">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={ch.softCopyNotes}
                          aria-label={`Soft-copy notes available for ${ch.title}`}
                          onClick={() =>
                            onToggleNotesFlag(ch, 'softCopyNotes', !ch.softCopyNotes)
                          }
                          className={`w-5 h-5 mx-auto rounded flex items-center justify-center border transition-colors ${
                            ch.softCopyNotes
                              ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                              : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                          }`}
                        >
                          {ch.softCopyNotes && <Check className="w-3.5 h-3.5" />}
                        </button>
                      </td>
                      <td className="py-3 px-3 align-middle text-center">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={ch.hardCopyNotes}
                          aria-label={`Hard-copy notes available for ${ch.title}`}
                          onClick={() =>
                            onToggleNotesFlag(ch, 'hardCopyNotes', !ch.hardCopyNotes)
                          }
                          className={`w-5 h-5 mx-auto rounded flex items-center justify-center border transition-colors ${
                            ch.hardCopyNotes
                              ? 'bg-[#292723] border-[#292723] text-[#F5F0E6] dark:bg-[#F5F0E6] dark:border-[#F5F0E6] dark:text-[#292723]'
                              : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                          }`}
                        >
                          {ch.hardCopyNotes && <Check className="w-3.5 h-3.5" />}
                        </button>
                      </td>
                      <td className="py-3 pl-2 pr-4 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          {canReorder && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() =>
                                  onSwapChapters(ch, filteredChapters[idx - 1])
                                }
                                aria-label={`Move ${ch.title} up`}
                                className="p-1.5 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#292723] dark:hover:text-[#F5F0E6] disabled:opacity-25 rounded"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === filteredChapters.length - 1}
                                onClick={() =>
                                  onSwapChapters(ch, filteredChapters[idx + 1])
                                }
                                aria-label={`Move ${ch.title} down`}
                                className="p-1.5 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#292723] dark:hover:text-[#F5F0E6] disabled:opacity-25 rounded"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {onStartSession && (
                            <button
                              type="button"
                              onClick={() => onStartSession(ch)}
                              aria-label={`Start session for ${ch.title}`}
                              className="p-1.5 text-[#FF6A00] hover:bg-[#FF6A00]/15 rounded"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onToggleArchiveChapter && (
                            <button
                              type="button"
                              onClick={() => onToggleArchiveChapter(ch, !ch.archived)}
                              aria-label={ch.archived ? `Restore ${ch.title}` : `Archive ${ch.title}`}
                              title={ch.archived ? 'Restore chapter' : 'Archive chapter'}
                              className="p-1.5 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded"
                            >
                              {ch.archived ? (
                                <ArchiveRestore className="w-3.5 h-3.5" />
                              ) : (
                                <Archive className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteChapterTarget(ch)}
                            aria-label={`Delete ${ch.title}`}
                            className="p-1.5 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#FF6A00] dark:hover:text-[#FF6A00] rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
              Showing {filteredChapters.length} chapter{filteredChapters.length === 1 ? '' : 's'}
            </span>
            <span>Soft-copy and hard-copy checkboxes are excluded from mastery %.</span>
          </div>
        </div>
      )}

      {/* Bulk Add Modal */}
      {bulkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[1px] px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-add-title"
        >
          <div className="w-full max-w-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27]">
              <h2
                id="bulk-add-title"
                className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]"
              >
                Bulk Add Chapters
                {currentSubject ? ` — ${currentSubject.name}` : ''}
              </h2>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                aria-label="Close modal"
                className="p-1 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleBulkSubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-lg">
                  {modalError}
                </div>
              )}

              {selectedSubjectId === 'all' && (
                <div>
                  <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                    Subject
                  </label>
                  <select
                    value={activeSubjects[0]?.id ?? ''}
                    onChange={(e) => onSelectSubjectId(e.target.value)}
                    className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                  >
                    {activeSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {currentSubject && currentSubject.categories.length > 0 && (
                <div>
                  <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                    Sub-subject category (optional)
                  </label>
                  <select
                    value={bulkCategory}
                    onChange={(e) => setBulkCategory(e.target.value)}
                    className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                  >
                    <option value="">None</option>
                    {currentSubject.categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {currentSubjectSections.length > 0 && (
                <div>
                  <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                    Unit / Section (optional)
                  </label>
                  <select
                    value={bulkSectionId}
                    onChange={(e) => setBulkSectionId(e.target.value)}
                    className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                  >
                    <option value="">Unassigned</option>
                    {currentSubjectSections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                  Chapter titles (one per line; optional numbers like &ldquo;1. Title&rdquo;)
                </label>
                <textarea
                  rows={7}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={'1. Real Numbers\n2. Polynomials\n3. Pair of Linear Equations'}
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00] tabular-nums"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg disabled:opacity-60"
                >
                  {busy ? 'Adding…' : 'Add Chapters'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Section Modal */}
      {sectionOpen && currentSubject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[1px] px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="section-modal-title"
        >
          <div className="w-full max-w-md bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27]">
              <h2
                id="section-modal-title"
                className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]"
              >
                {editingSection
                  ? `Edit Unit — ${editingSection.name}`
                  : `Add Unit — ${currentSubject.name}`}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSectionOpen(false);
                  setEditingSection(null);
                }}
                aria-label="Close modal"
                className="p-1 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSection} className="p-6 space-y-4">
              {modalError && (
                <div className="px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-lg">
                  {modalError}
                </div>
              )}
              <div>
                <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                  Unit / Section name
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={sectionName}
                  onChange={(e) => setSectionName(e.target.value)}
                  placeholder="e.g. Unit 1: Algebra"
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={sectionDesc}
                  onChange={(e) => setSectionDesc(e.target.value)}
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSectionOpen(false);
                    setEditingSection(null);
                  }}
                  className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg disabled:opacity-60"
                >
                  {busy ? 'Saving…' : editingSection ? 'Save Unit' : 'Create Unit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {onImportChaptersCsv && (
        <CsvImportModal
          open={csvOpen}
          subjects={activeSubjects}
          defaultSubjectId={selectedSubjectId}
          onClose={() => setCsvOpen(false)}
          onImport={onImportChaptersCsv}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteChapterTarget)}
        title="Delete chapter?"
        description={`Delete "${deleteChapterTarget?.title ?? ''}" and all its subtopics? This cannot be undone.`}
        confirmLabel="Delete Chapter"
        destructive
        busy={busy}
        onCancel={() => setDeleteChapterTarget(null)}
        onConfirm={async () => {
          if (!deleteChapterTarget) return;
          setBusy(true);
          try {
            await onDeleteChapter(deleteChapterTarget);
            setDeleteChapterTarget(null);
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteSectionTarget)}
        title="Delete section?"
        description={`Remove "${deleteSectionTarget?.name ?? ''}"? Chapters inside this section will remain intact and become unassigned.`}
        confirmLabel="Delete Section"
        destructive
        busy={busy}
        onCancel={() => setDeleteSectionTarget(null)}
        onConfirm={async () => {
          if (!deleteSectionTarget) return;
          setBusy(true);
          try {
            await onDeleteSection(deleteSectionTarget.id);
            setDeleteSectionTarget(null);
          } finally {
            setBusy(false);
          }
        }}
      />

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
          if (onBulkDeleteChapters) {
            await runBulk(() => onBulkDeleteChapters(selectedChapters));
          }
        }}
      />
    </div>
  );
}
