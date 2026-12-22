import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  Link2,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import {
  type Chapter,
  NOTE_RESOURCE_TYPES,
  RESOURCE_TYPE_DEFINITIONS,
  type ResourceFolder,
  type ResourceRecord,
  type ResourceType,
  type Subject,
} from '../types/kmax';
import { calculateResourceStats, formatBytes, formatTimestamp } from '../lib/calculations';
import { downloadResourceContent, printResourceInWindow } from '../lib/resourceService';
import type { ResourceAvailabilityFilter } from '../lib/router';
import { ConfirmDialog } from './ConfirmDialog';

interface ResourcesLibraryPanelProps {
  subjects: Subject[];
  chapters: Chapter[];
  folders: ResourceFolder[];
  resources: ResourceRecord[];
  scopedSubjectId?: string;
  notesOnlyMode?: boolean;
  initialChapterId?: string;
  initialResourceType?: 'all' | ResourceType;
  initialAvailability?: ResourceAvailabilityFilter;
  initialFolderId?: string;
  initialArchived?: boolean;
  onOpenAdd: (defaults?: {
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
  onOpenChapter?: (chapter: Chapter) => void;
}

type ResourceSortKey = 'updated' | 'title' | 'type' | 'version' | 'recent';

export function ResourcesLibraryPanel({
  subjects,
  chapters,
  folders,
  resources,
  scopedSubjectId,
  notesOnlyMode = false,
  initialChapterId = 'all',
  initialResourceType = 'all',
  initialAvailability = 'all',
  initialFolderId = 'all',
  initialArchived = false,
  onOpenAdd,
  onOpenResource,
  onUpdateResource,
  onDuplicateResource,
  onDeleteResource,
  onBulkUpdateResources,
  onBulkDeleteResources,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onOpenChapter,
}: ResourcesLibraryPanelProps) {
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);

  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );

  const [subjectFilter, setSubjectFilter] = useState<string>(scopedSubjectId ?? 'all');
  const [chapterFilter, setChapterFilter] = useState<string>(initialChapterId);
  const [folderFilter, setFolderFilter] = useState<string>(initialFolderId);
  const [typeFilter, setTypeFilter] = useState<'all' | ResourceType>(initialResourceType);
  const [availability, setAvailability] = useState<ResourceAvailabilityFilter>(initialAvailability);
  const [showArchived, setShowArchived] = useState<boolean>(initialArchived);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<ResourceSortKey>('updated');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ResourceRecord | null>(null);
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<ResourceFolder | null>(null);

  const [newFolderName, setNewFolderName] = useState('');
  const [addingFolder, setAddingFolder] = useState(false);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renamingFolderText, setRenamingFolderText] = useState('');

  const effectiveSubject = scopedSubjectId ?? subjectFilter;

  const visibleFolders = useMemo(
    () =>
      folders
        .filter((f) => !f.archived && (effectiveSubject === 'all' || !f.subjectId || f.subjectId === effectiveSubject))
        .sort((a, b) => a.order - b.order),
    [folders, effectiveSubject]
  );

  const scopedResourcesBase = useMemo(() => {
    return resources.filter((r) => {
      if (effectiveSubject !== 'all' && r.subjectId !== effectiveSubject) return false;
      if (notesOnlyMode && !NOTE_RESOURCE_TYPES.includes(r.resourceType)) return false;
      return true;
    });
  }, [resources, effectiveSubject, notesOnlyMode]);

  const stats = useMemo(
    () => calculateResourceStats(scopedResourcesBase),
    [scopedResourcesBase]
  );

  const filterChapters = useMemo(
    () =>
      chapters
        .filter((c) => !c.archived && (effectiveSubject === 'all' || c.subjectId === effectiveSubject))
        .sort((a, b) => a.order - b.order),
    [chapters, effectiveSubject]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedResourcesBase
      .filter((r) => {
        if (showArchived ? !r.archived : r.archived) return false;
        if (chapterFilter !== 'all') {
          const matchesPrimary = r.chapterId === chapterFilter;
          const matchesExtra = (r.additionalChapterIds ?? []).includes(chapterFilter);
          if (!matchesPrimary && !matchesExtra) return false;
        }
        if (folderFilter === 'unfiled' && r.folderId) return false;
        if (folderFilter !== 'all' && folderFilter !== 'unfiled' && r.folderId !== folderFilter) {
          return false;
        }
        if (typeFilter !== 'all' && r.resourceType !== typeFilter) return false;
        if (availability === 'soft' && !r.softCopy) return false;
        if (availability === 'hard' && !r.hardCopy) return false;
        if (availability === 'both' && !(r.softCopy && r.hardCopy)) return false;
        if (availability === 'reviewed' && !r.reviewed) return false;
        if (availability === 'printed' && !r.printed) return false;
        if (availability === 'unreviewed' && r.reviewed) return false;
        if (availability === 'missing' && (r.softCopy || r.hardCopy)) return false;

        if (q) {
          const subj = subjectMap.get(r.subjectId);
          const ch = r.chapterId ? chapterMap.get(r.chapterId) : undefined;
          const f = r.folderId ? folderMap.get(r.folderId) : undefined;
          const hay = [
            r.title,
            r.description ?? '',
            r.comments ?? '',
            r.fileName ?? '',
            subj?.name ?? '',
            ch?.title ?? '',
            f?.name ?? '',
            ...r.tags,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'type') return a.resourceType.localeCompare(b.resourceType);
        if (sortBy === 'version') return b.version - a.version;
        if (sortBy === 'recent') return (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '');
        const ta = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0;
        const tb = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0;
        return tb - ta;
      });
  }, [
    scopedResourcesBase,
    showArchived,
    chapterFilter,
    folderFilter,
    typeFilter,
    availability,
    search,
    sortBy,
    subjectMap,
    chapterMap,
    folderMap,
  ]);

  const selectedItems = filtered.filter((r) => selectedIds.has(r.id));
  const allSelected = filtered.length > 0 && filtered.every((r) => selectedIds.has(r.id));

  const runBulk = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      setSelectedIds(new Set());
    } finally {
      setBusy(false);
    }
  };

  const handleCreateFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setBusy(true);
    try {
      await onCreateFolder(newFolderName.trim(), effectiveSubject !== 'all' ? effectiveSubject : '');
      setNewFolderName('');
      setAddingFolder(false);
    } finally {
      setBusy(false);
    }
  };

  const handleRenameFolderSubmit = async (folderId: string) => {
    if (!renamingFolderText.trim()) return;
    setBusy(true);
    try {
      await onRenameFolder(folderId, renamingFolderText.trim());
      setRenamingFolderId(null);
      setRenamingFolderText('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Clickable Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {(
          [
            ['all', 'Resources', stats.total],
            ['soft', 'Soft-copy', stats.softCopyCount],
            ['hard', 'Hard-copy', stats.hardCopyCount],
            ['reviewed', 'Reviewed', stats.reviewedCount],
            ['printed', 'Printed', stats.printedCount],
            ['missing', 'Missing copies', stats.missingCopyCount],
          ] as [ResourceAvailabilityFilter, string, number][]
        ).map(([key, label, value]) => {
          const active = availability === key && !showArchived;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setShowArchived(false);
                setAvailability(active ? 'all' : key);
              }}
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
              <p className="font-display text-[26px] font-bold leading-none tabular-nums mt-2">
                {value}
              </p>
            </button>
          );
        })}
      </div>

      {/* Folders Bar */}
      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl p-3 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#665F54] dark:text-[#A9A193] pr-1">
          <Folder className="w-4 h-4 text-[#FF6A00]" />
          Folders:
        </span>
        <button
          type="button"
          onClick={() => setFolderFilter('all')}
          className={`px-3 py-1 rounded-lg text-[13px] font-medium border transition-colors ${
            folderFilter === 'all'
              ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
              : 'border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
          }`}
        >
          All
        </button>
        <button
          type="button"
          onClick={() => setFolderFilter('unfiled')}
          className={`px-3 py-1 rounded-lg text-[13px] font-medium border transition-colors ${
            folderFilter === 'unfiled'
              ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
              : 'border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
          }`}
        >
          Unfiled
        </button>
        {visibleFolders.map((folder) => {
          if (renamingFolderId === folder.id) {
            return (
              <div key={folder.id} className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={renamingFolderText}
                  onChange={(e) => setRenamingFolderText(e.target.value)}
                  className="px-2 py-1 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#FF6A00] rounded-lg w-32"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => handleRenameFolderSubmit(folder.id)}
                  className="px-2 py-1 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingFolderId(null)}
                  className="px-2 py-1 text-[12px] text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                >
                  Cancel
                </button>
              </div>
            );
          }
          const active = folderFilter === folder.id;
          return (
            <div
              key={folder.id}
              className={`inline-flex items-center rounded-lg border text-[13px] transition-colors ${
                active
                  ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                  : 'border-[#DDD4C3] dark:border-[#2F2C27]'
              }`}
            >
              <button
                type="button"
                onClick={() => setFolderFilter(active ? 'all' : folder.id)}
                className="px-2.5 py-1 font-medium"
              >
                {folder.name}
              </button>
              <button
                type="button"
                aria-label={`Rename folder ${folder.name}`}
                onClick={() => {
                  setRenamingFolderId(folder.id);
                  setRenamingFolderText(folder.name);
                }}
                className="px-1.5 py-1 opacity-70 hover:opacity-100"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label={`Delete folder ${folder.name}`}
                onClick={() => setDeleteFolderTarget(folder)}
                className="pr-2 py-1 opacity-70 hover:opacity-100"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        {addingFolder ? (
          <form onSubmit={handleCreateFolderSubmit} className="inline-flex items-center gap-1.5">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name"
              maxLength={100}
              className="px-2.5 py-1 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#FF6A00] rounded-lg w-36"
              autoFocus
            />
            <button
              type="submit"
              disabled={busy}
              className="px-2.5 py-1 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setAddingFolder(false)}
              className="px-2 py-1 text-[12px] text-[#665F54]"
            >
              Cancel
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAddingFolder(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[13px] font-medium text-[#FF6A00] hover:bg-[#FF6A00]/10 rounded-lg"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            New folder
          </button>
        )}
      </div>

      {/* Search & Filters */}
      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl p-3 flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, tags, file name, comments, chapter…"
            className="w-full pl-9 pr-3 py-1.5 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!scopedSubjectId && (
            <select
              aria-label="Filter by subject"
              value={subjectFilter}
              onChange={(e) => {
                setSubjectFilter(e.target.value);
                setChapterFilter('all');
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
          )}

          <select
            aria-label="Filter by chapter"
            value={chapterFilter}
            onChange={(e) => setChapterFilter(e.target.value)}
            className="px-2.5 py-1.5 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg max-w-[180px]"
          >
            <option value="all">All chapters</option>
            {filterChapters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.number ? `${c.number}. ` : ''}
                {c.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | ResourceType)}
            className="px-2.5 py-1.5 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
          >
            <option value="all">All types</option>
            {RESOURCE_TYPE_DEFINITIONS.filter((d) =>
              notesOnlyMode ? NOTE_RESOURCE_TYPES.includes(d.value) : true
            ).map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort resources"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as ResourceSortKey)}
            className="px-2.5 py-1.5 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
          >
            <option value="updated">Sort: Updated</option>
            <option value="recent">Sort: Recently opened</option>
            <option value="title">Sort: Title</option>
            <option value="type">Sort: Type</option>
            <option value="version">Sort: Version</option>
          </select>

          {stats.archivedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`px-2.5 py-1.5 text-[13px] font-medium rounded-lg border ${
                showArchived
                  ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                  : 'border-[#DDD4C3] dark:border-[#2F2C27]'
              }`}
            >
              {showArchived ? 'Showing archived' : `Archived (${stats.archivedCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Bulk Bar */}
      {selectedItems.length > 0 && (
        <div className="bg-[#292723] text-[#F5F0E6] border border-[#FF6A00] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <div className="flex items-center gap-2">
            <span className="font-display font-bold text-[#FF6A00] tabular-nums">
              {selectedItems.length}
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
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runBulk(() =>
                  onBulkUpdateResources(selectedItems, { softCopy: true }, 'Marked soft-copy')
                )
              }
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#FF6A00] hover:text-[#292723]"
            >
              + Soft
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runBulk(() =>
                  onBulkUpdateResources(selectedItems, { hardCopy: true }, 'Marked hard-copy')
                )
              }
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#FF6A00] hover:text-[#292723]"
            >
              + Hard
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runBulk(() =>
                  onBulkUpdateResources(selectedItems, { reviewed: true }, 'Marked reviewed')
                )
              }
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#FF6A00] hover:text-[#292723]"
            >
              + Reviewed
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runBulk(() =>
                  onBulkUpdateResources(selectedItems, { printed: true }, 'Marked printed')
                )
              }
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#FF6A00] hover:text-[#292723]"
            >
              + Printed
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runBulk(() =>
                  onBulkUpdateResources(
                    selectedItems,
                    { archived: !showArchived },
                    showArchived ? 'Restored resources' : 'Archived resources'
                  )
                )
              }
              className="px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/10 hover:bg-[#FF6A00] hover:text-[#292723]"
            >
              {showArchived ? 'Restore' : 'Archive'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmBulkDelete(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#FF6A00]/60 text-[#FF6A00] hover:bg-[#FF6A00] hover:text-[#292723]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* List / Table or Empty State */}
      {filtered.length === 0 ? (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
          <FileText className="w-7 h-7 text-[#FF6A00] mx-auto" />
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
            {scopedResourcesBase.length === 0
              ? notesOnlyMode
                ? 'No note documents saved for this subject yet.'
                : 'No resources added yet. Upload files, add links (Drive, NotebookLM, PDFs), or write notes.'
              : 'No resources match your current filters.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() =>
                onOpenAdd({
                  subjectId: effectiveSubject !== 'all' ? effectiveSubject : undefined,
                  chapterId: chapterFilter !== 'all' ? chapterFilter : undefined,
                  folderId:
                    folderFilter !== 'all' && folderFilter !== 'unfiled'
                      ? folderFilter
                      : undefined,
                  resourceType: notesOnlyMode ? 'personal_notes' : undefined,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
            >
              <Plus className="w-4 h-4" />
              Add Resource
            </button>
            {scopedResourcesBase.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setChapterFilter('all');
                  setFolderFilter('all');
                  setTypeFilter('all');
                  setAvailability('all');
                  setShowArchived(false);
                }}
                className="px-4 py-2 text-[14px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[14px]">
              <thead>
                <tr className="border-b border-[#DDD4C3] dark:border-[#2F2C27] text-[12px] font-semibold text-[#665F54] dark:text-[#A9A193] bg-[#EAE2D3]/70 dark:bg-[#10100E]/70">
                  <th className="py-2.5 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() =>
                        setSelectedIds(
                          allSelected ? new Set() : new Set(filtered.map((r) => r.id))
                        )
                      }
                      aria-label="Select all resources"
                      className="accent-[#FF6A00]"
                    />
                  </th>
                  <th className="py-2.5 px-3">Resource</th>
                  <th className="py-2.5 px-2 whitespace-nowrap">Type / Ver</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">Soft</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">Hard</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">Rev.</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">Print</th>
                  <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {filtered.map((res) => {
                  const subj = subjectMap.get(res.subjectId);
                  const ch = res.chapterId ? chapterMap.get(res.chapterId) : undefined;
                  const f = res.folderId ? folderMap.get(res.folderId) : undefined;
                  const typeDef = RESOURCE_TYPE_DEFINITIONS.find((d) => d.value === res.resourceType);
                  const isSelected = selectedIds.has(res.id);
                  return (
                    <tr
                      key={res.id}
                      className={
                        isSelected
                          ? 'bg-[#FF6A00]/8'
                          : 'hover:bg-[#EAE2D3]/50 dark:hover:bg-[#24221E]/50'
                      }
                    >
                      <td className="py-3 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(res.id)) next.delete(res.id);
                              else next.add(res.id);
                              return next;
                            })
                          }
                          aria-label={`Select ${res.title}`}
                          className="accent-[#FF6A00]"
                        />
                      </td>
                      <td className="py-3 px-3 min-w-[220px]">
                        <button
                          type="button"
                          onClick={() => onOpenResource(res)}
                          className="text-left font-semibold text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] flex items-center gap-1.5"
                        >
                          {res.sourceKind === 'link' ? (
                            <Link2 className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />
                          )}
                          <span className="truncate max-w-[320px]">{res.title}</span>
                        </button>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                          {subj && (
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="w-1.5 h-1.5 rounded-sm"
                                style={{ backgroundColor: subj.color }}
                              />
                              {subj.name}
                            </span>
                          )}
                          {ch && (
                            <>
                              <span>·</span>
                              <button
                                type="button"
                                onClick={() => onOpenChapter?.(ch)}
                                className="hover:text-[#FF6A00] hover:underline"
                              >
                                {ch.number ? `${ch.number}. ` : ''}
                                {ch.title}
                              </button>
                            </>
                          )}
                          {f && (
                            <>
                              <span>·</span>
                              <span>/{f.name}</span>
                            </>
                          )}
                          {res.fileSizeBytes ? (
                            <>
                              <span>·</span>
                              <span className="tabular-nums">{formatBytes(res.fileSizeBytes)}</span>
                            </>
                          ) : null}
                          <span>·</span>
                          <span>{formatTimestamp(res.updatedAt)}</span>
                        </div>
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap text-[12px]">
                        <span className="font-medium text-[#292723] dark:text-[#F5F0E6]">
                          {typeDef?.shortLabel ?? res.resourceType}
                        </span>
                        <span className="block text-[#665F54] dark:text-[#A9A193] font-display tabular-nums">
                          v{res.version}
                        </span>
                      </td>
                      {(
                        [
                          ['softCopy', 'Soft-copy'],
                          ['hardCopy', 'Hard-copy'],
                          ['reviewed', 'Reviewed'],
                          ['printed', 'Printed'],
                        ] as const
                      ).map(([field, label]) => {
                        const checked = Boolean(res[field]);
                        return (
                          <td key={field} className="py-3 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              aria-label={`${label} for ${res.title}`}
                              onChange={() => onUpdateResource(res.id, { [field]: !checked })}
                              className="w-4 h-4 accent-[#FF6A00] cursor-pointer"
                            />
                          </td>
                        );
                      })}
                      <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenResource(res)}
                            title="Preview & details"
                            className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {res.url && (
                            <a
                              href={res.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open external link"
                              className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => downloadResourceContent(res, 'native')}
                            title="Download"
                            className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              printResourceInWindow(res, subj?.name, ch?.title)
                            }
                            title="Print"
                            className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateResource(res)}
                            title="Duplicate"
                            className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateResource(res.id, { archived: !res.archived })
                            }
                            title={res.archived ? 'Restore' : 'Archive'}
                            className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
                          >
                            {res.archived ? (
                              <ArchiveRestore className="w-3.5 h-3.5" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(res)}
                            title="Delete"
                            className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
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
          <div className="px-4 py-2.5 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums flex items-center justify-between">
            <span>Showing {filtered.length} of {scopedResourcesBase.length} items</span>
            <span>{stats.linkedChaptersCount} chapters linked</span>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete "${deleteTarget.title}"?` : 'Delete resource?'}
        description="This permanently deletes this resource and its version history."
        confirmLabel="Delete"
        destructive
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await onDeleteResource(deleteTarget);
            setDeleteTarget(null);
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Delete ${selectedItems.length} resource${selectedItems.length === 1 ? '' : 's'}?`}
        description="This permanently deletes the selected resources and their version history."
        confirmLabel="Delete Selected"
        destructive
        busy={busy}
        onCancel={() => setConfirmBulkDelete(false)}
        onConfirm={async () => {
          setConfirmBulkDelete(false);
          await runBulk(() => onBulkDeleteResources(selectedItems));
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteFolderTarget)}
        title={deleteFolderTarget ? `Delete folder "${deleteFolderTarget.name}"?` : 'Delete folder?'}
        description="Resources inside this folder will be kept and moved to Unfiled."
        confirmLabel="Delete Folder"
        destructive
        busy={busy}
        onCancel={() => setDeleteFolderTarget(null)}
        onConfirm={async () => {
          if (!deleteFolderTarget) return;
          setBusy(true);
          try {
            await onDeleteFolder(deleteFolderTarget);
            if (folderFilter === deleteFolderTarget.id) setFolderFilter('all');
            setDeleteFolderTarget(null);
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
