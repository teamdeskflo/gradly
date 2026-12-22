import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  History,
  Link2,
  Printer,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  type Chapter,
  RESOURCE_TYPE_DEFINITIONS,
  type ResourceFolder,
  type ResourceRecord,
  type ResourceType,
  type ResourceVersion,
  type Subject,
  type Topic,
} from '../types/kmax';
import { formatBytes, formatTimestamp } from '../lib/calculations';
import {
  downloadResourceContent,
  isValidHttpUrl,
  printResourceInWindow,
} from '../lib/resourceService';
import { ConfirmDialog } from './ConfirmDialog';

interface ResourceDetailDrawerProps {
  resource: ResourceRecord | null;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  folders: ResourceFolder[];
  versions: ResourceVersion[];
  onClose: () => void;
  onUpdate: (
    resourceId: string,
    updates: Partial<{
      subjectId: string;
      chapterId: string;
      topicId: string;
      folderId: string;
      additionalChapterIds: string[];
      title: string;
      description: string;
      comments: string;
      resourceType: ResourceType;
      url: string;
      contentText: string;
      tags: string[];
      softCopy: boolean;
      hardCopy: boolean;
      reviewed: boolean;
      printed: boolean;
      archived: boolean;
    }>
  ) => Promise<void>;
  onSaveNewVersion: (
    resource: ResourceRecord,
    next: { title?: string; description?: string; url?: string; contentText?: string; note?: string }
  ) => Promise<void>;
  onRestoreVersion: (resource: ResourceRecord, version: ResourceVersion) => Promise<void>;
  onDuplicate: (resource: ResourceRecord) => Promise<void>;
  onDelete: (resource: ResourceRecord) => Promise<void>;
  onOpenChapter?: (chapter: Chapter) => void;
}

export function ResourceDetailDrawer({
  resource,
  subjects,
  chapters,
  topics,
  folders,
  versions,
  onClose,
  onUpdate,
  onSaveNewVersion,
  onRestoreVersion,
  onDuplicate,
  onDelete,
  onOpenChapter,
}: ResourceDetailDrawerProps) {
  const [activeTab, setActiveTab] = useState<'preview' | 'edit' | 'chapters' | 'versions'>('preview');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [comments, setComments] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [resourceType, setResourceType] = useState<ResourceType>('other');
  const [url, setUrl] = useState('');
  const [contentText, setContentText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [versionNote, setVersionNote] = useState('');
  const [extraChapterIds, setExtraChapterIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmNewVersion, setConfirmNewVersion] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<ResourceVersion | null>(null);

  useEffect(() => {
    if (!resource) return;
    setActiveTab('preview');
    setTitle(resource.title);
    setDescription(resource.description ?? '');
    setComments(resource.comments ?? '');
    setSubjectId(resource.subjectId);
    setChapterId(resource.chapterId ?? '');
    setTopicId(resource.topicId ?? '');
    setFolderId(resource.folderId ?? '');
    setResourceType(resource.resourceType);
    setUrl(resource.url ?? '');
    setContentText(resource.contentText ?? '');
    setTagsText(resource.tags.join(', '));
    setExtraChapterIds(resource.additionalChapterIds ?? []);
    setVersionNote('');
    setError(null);
  }, [resource]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);

  const resourceVersions = useMemo(
    () =>
      resource
        ? versions
            .filter((v) => v.resourceId === resource.id)
            .sort((a, b) => b.version - a.version)
        : [],
    [versions, resource]
  );

  const subjectChapters = useMemo(
    () =>
      chapters
        .filter((c) => !c.archived && c.subjectId === subjectId)
        .sort((a, b) => a.order - b.order),
    [chapters, subjectId]
  );

  const chapterTopics = useMemo(
    () =>
      chapterId
        ? topics
            .filter((t) => !t.archived && t.chapterId === chapterId)
            .sort((a, b) => a.order - b.order)
        : [],
    [topics, chapterId]
  );

  const activeChaptersAll = useMemo(
    () =>
      chapters
        .filter((c) => !c.archived)
        .sort((a, b) => {
          const sa = subjectMap.get(a.subjectId)?.order ?? 0;
          const sb = subjectMap.get(b.subjectId)?.order ?? 0;
          if (sa !== sb) return sa - sb;
          return a.order - b.order;
        }),
    [chapters, subjectMap]
  );

  if (!resource) return null;

  const currentSubject = subjectMap.get(resource.subjectId);
  const currentChapter = resource.chapterId ? chapterMap.get(resource.chapterId) : undefined;
  const typeDef = RESOURCE_TYPE_DEFINITIONS.find((d) => d.value === resource.resourceType);
  const isImage =
    resource.resourceType === 'image' ||
    (resource.mimeType ?? '').startsWith('image/');
  const isPdf =
    resource.resourceType === 'pdf' ||
    (resource.mimeType ?? '') === 'application/pdf';

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    if (url.trim() && !isValidHttpUrl(url)) {
      setError('URL must start with http:// or https://');
      return;
    }
    setBusy(true);
    try {
      await onUpdate(resource.id, {
        title: title.trim(),
        description,
        comments,
        subjectId,
        chapterId,
        topicId,
        folderId,
        resourceType,
        url: url.trim(),
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveExtraChapters = async () => {
    setBusy(true);
    setError(null);
    try {
      await onUpdate(resource.id, {
        additionalChapterIds: extraChapterIds.filter((id) => id !== resource.chapterId),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmNewVersion = async () => {
    setError(null);
    if (url.trim() && !isValidHttpUrl(url)) {
      setError('URL must start with http:// or https://');
      setConfirmNewVersion(false);
      return;
    }
    setBusy(true);
    try {
      await onSaveNewVersion(resource, {
        title: title.trim() || resource.title,
        description,
        url: url.trim(),
        contentText,
        note: versionNote.trim(),
      });
      setVersionNote('');
      setConfirmNewVersion(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save new version.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#10100E]/55 backdrop-blur-[2px]">
      <div className="w-full max-w-2xl h-full bg-[#FCF9F4] dark:bg-[#191815] border-l border-[#DDD4C3] dark:border-[#2F2C27] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#665F54] dark:text-[#A9A193]">
              <span className="font-semibold text-[#FF6A00]">
                {typeDef?.label ?? resource.resourceType}
              </span>
              <span>·</span>
              <span className="font-display font-bold tabular-nums">v{resource.version}</span>
              {resource.archived && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-[#FF6A00]">Archived</span>
                </>
              )}
            </div>
            <h2 className="font-display text-[22px] font-bold leading-snug text-[#292723] dark:text-[#F5F0E6] mt-0.5 break-words">
              {resource.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#665F54] dark:text-[#A9A193] mt-1">
              {currentSubject && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-sm"
                    style={{ backgroundColor: currentSubject.color }}
                  />
                  {currentSubject.name}
                </span>
              )}
              {currentChapter && onOpenChapter && (
                <>
                  <span>/</span>
                  <button
                    type="button"
                    onClick={() => onOpenChapter(currentChapter)}
                    className="hover:text-[#FF6A00] hover:underline"
                  >
                    {currentChapter.number ? `${currentChapter.number}. ` : ''}
                    {currentChapter.title}
                  </button>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close resource drawer"
            className="p-1.5 rounded-lg text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status toggles & quick action bar */}
        <div className="px-6 py-3 border-b border-[#DDD4C3]/70 dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['softCopy', 'Soft-copy'],
                ['hardCopy', 'Hard-copy'],
                ['reviewed', 'Reviewed'],
                ['printed', 'Printed'],
              ] as const
            ).map(([field, label]) => {
              const checked = Boolean(resource[field]);
              return (
                <button
                  key={field}
                  type="button"
                  onClick={() => onUpdate(resource.id, { [field]: !checked })}
                  className={`px-3 py-1 rounded-lg border text-[13px] font-medium transition-colors ${
                    checked
                      ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723] font-semibold'
                      : 'bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193] hover:border-[#FF6A00]'
                  }`}
                >
                  {checked ? '✓ ' : ''}
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
            {resource.url && (
              <a
                href={resource.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#292723] text-[#F5F0E6] dark:bg-[#F5F0E6] dark:text-[#292723] font-medium hover:opacity-90"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open
              </a>
            )}
            <button
              type="button"
              onClick={() => downloadResourceContent(resource, 'native')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
            <button
              type="button"
              onClick={() =>
                printResourceInWindow(resource, currentSubject?.name, currentChapter?.title)
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={() => downloadResourceContent(resource, 'md')}
              className="px-2.5 py-1.5 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              Export .md
            </button>
            <button
              type="button"
              onClick={() => downloadResourceContent(resource, 'json')}
              className="px-2.5 py-1.5 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              Export .json
            </button>
            <button
              type="button"
              onClick={() => onDuplicate(resource)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <Copy className="w-3.5 h-3.5" />
              Duplicate
            </button>
            <button
              type="button"
              onClick={() => onUpdate(resource.id, { archived: !resource.archived })}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              {resource.archived ? (
                <>
                  <ArchiveRestore className="w-3.5 h-3.5" /> Restore
                </>
              ) : (
                <>
                  <Archive className="w-3.5 h-3.5" /> Archive
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#FF6A00]/60 text-[#FF6A00] hover:bg-[#FF6A00] hover:text-[#292723]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>

        {/* Drawer Tabs */}
        <div className="px-6 flex items-center gap-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] text-[13px] font-semibold shrink-0 overflow-x-auto">
          {(
            [
              ['preview', 'Preview'],
              ['edit', 'Metadata & Edit'],
              ['chapters', `Chapters (${(resource.additionalChapterIds?.length ?? 0) + (resource.chapterId ? 1 : 0)})`],
              ['versions', `Versions (v${resource.version})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`py-3 border-b-2 whitespace-nowrap transition-colors ${
                activeTab === id
                  ? 'border-[#FF6A00] text-[#292723] dark:text-[#F5F0E6]'
                  : 'border-transparent text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-[#FF6A00]/10 border border-[#FF6A00] text-[13px] text-[#292723] dark:text-[#F5F0E6]">
              {error}
            </div>
          )}

          {activeTab === 'preview' && (
            <div className="space-y-4">
              {resource.description && (
                <p className="text-[15px] text-[#292723] dark:text-[#F5F0E6] leading-relaxed">
                  {resource.description}
                </p>
              )}

              {resource.url && isImage && (
                <div className="rounded-xl overflow-hidden border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E]">
                  <img
                    src={resource.url}
                    alt={resource.title}
                    className="w-full max-h-[420px] object-contain"
                  />
                </div>
              )}

              {resource.url && isPdf && (
                <div className="rounded-xl overflow-hidden border border-[#DDD4C3] dark:border-[#2F2C27] h-[420px] bg-[#F5F0E6] dark:bg-[#10100E]">
                  <iframe
                    src={resource.url}
                    title={resource.title}
                    className="w-full h-full border-0"
                  />
                </div>
              )}

              {resource.url && !isImage && !isPdf && (
                <div className="p-4 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] flex items-center justify-between gap-3">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <Link2 className="w-4 h-4 text-[#FF6A00] shrink-0" />
                    <span className="text-[13px] truncate text-[#292723] dark:text-[#F5F0E6]">
                      {resource.url}
                    </span>
                  </div>
                  <a
                    href={resource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[13px] font-semibold text-[#FF6A00] hover:underline shrink-0"
                  >
                    Open link
                  </a>
                </div>
              )}

              {resource.contentText && (
                <div className="rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] p-4">
                  <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-[#292723] dark:text-[#F5F0E6]">
                    {resource.contentText}
                  </pre>
                </div>
              )}

              {resource.comments && (
                <div className="p-4 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[#665F54] dark:text-[#A9A193] mb-1">
                    Comments
                  </p>
                  <p className="text-[14px] text-[#292723] dark:text-[#F5F0E6] whitespace-pre-wrap">
                    {resource.comments}
                  </p>
                </div>
              )}

              {resource.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {resource.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-1 rounded-lg text-[12px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] text-[12px] text-[#665F54] dark:text-[#A9A193]">
                <div>
                  <p className="font-semibold text-[#292723] dark:text-[#F5F0E6]">Created</p>
                  <p className="mt-0.5">{formatTimestamp(resource.createdAt)}</p>
                </div>
                <div>
                  <p className="font-semibold text-[#292723] dark:text-[#F5F0E6]">Updated</p>
                  <p className="mt-0.5">{formatTimestamp(resource.updatedAt)}</p>
                </div>
                <div>
                  <p className="font-semibold text-[#292723] dark:text-[#F5F0E6]">Last opened</p>
                  <p className="mt-0.5">{formatTimestamp(resource.lastOpenedAt)}</p>
                </div>
                <div>
                  <p className="font-semibold text-[#292723] dark:text-[#F5F0E6]">Size</p>
                  <p className="mt-0.5 tabular-nums">{formatBytes(resource.fileSizeBytes)}</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'edit' && (
            <form onSubmit={handleSaveMetadata} className="space-y-4">
              <div>
                <label className="block text-[13px] font-medium mb-1">Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={160}
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium mb-1">Subject</label>
                  <select
                    value={subjectId}
                    onChange={(e) => {
                      setSubjectId(e.target.value);
                      setChapterId('');
                      setTopicId('');
                    }}
                    className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium mb-1">Resource Type</label>
                  <select
                    value={resourceType}
                    onChange={(e) => setResourceType(e.target.value as ResourceType)}
                    className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                  >
                    {RESOURCE_TYPE_DEFINITIONS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium mb-1">Primary Chapter</label>
                  <select
                    value={chapterId}
                    onChange={(e) => {
                      setChapterId(e.target.value);
                      setTopicId('');
                    }}
                    className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                  >
                    <option value="">— Subject-wide —</option>
                    {subjectChapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.number ? `${c.number}. ` : ''}
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium mb-1">Folder</label>
                  <select
                    value={folderId}
                    onChange={(e) => setFolderId(e.target.value)}
                    className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                  >
                    <option value="">— Unfiled —</option>
                    {folders
                      .filter((f) => !f.archived || f.id === folderId)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                  </select>
                </div>

                {chapterTopics.length > 0 && (
                  <div className="sm:col-span-2">
                    <label className="block text-[13px] font-medium mb-1">Topic / Subtopic</label>
                    <select
                      value={topicId}
                      onChange={(e) => setTopicId(e.target.value)}
                      className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                    >
                      <option value="">— Whole chapter —</option>
                      {chapterTopics.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[13px] font-medium mb-1">Description</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={2000}
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium mb-1">URL</label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium mb-1">Tags (comma-separated)</label>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium mb-1">Comments</label>
                <textarea
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  rows={3}
                  maxLength={4000}
                  className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>

              {(resource.sourceKind === 'text' || Boolean(resource.contentText)) && (
                <div>
                  <label className="block text-[13px] font-medium mb-1">
                    Note Content (save as new version to preserve prior text)
                  </label>
                  <textarea
                    value={contentText}
                    onChange={(e) => setContentText(e.target.value)}
                    rows={8}
                    maxLength={100000}
                    className="w-full px-3 py-2 text-[13px] font-mono bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                  />
                  <input
                    type="text"
                    value={versionNote}
                    onChange={(e) => setVersionNote(e.target.value)}
                    maxLength={300}
                    placeholder="Optional version note (e.g., Added solved examples)"
                    className="w-full mt-2 px-3 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmNewVersion(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold border border-[#FF6A00] text-[#FF6A00] hover:bg-[#FF6A00] hover:text-[#292723] rounded-xl"
                >
                  <GitBranch className="w-4 h-4" />
                  Save as v{resource.version + 1}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 text-[14px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
                >
                  {busy ? 'Saving…' : 'Save Metadata'}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'chapters' && (
            <div className="space-y-4">
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193]">
                Attach this resource to additional chapters so it appears across every relevant chapter page (up to 15 extra chapters).
              </p>
              <div className="max-h-[420px] overflow-y-auto divide-y divide-[#DDD4C3]/60 dark:divide-[#2F2C27] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                {activeChaptersAll.map((ch) => {
                  const s = subjectMap.get(ch.subjectId);
                  const isPrimary = ch.id === resource.chapterId;
                  const checked = isPrimary || extraChapterIds.includes(ch.id);
                  return (
                    <label
                      key={ch.id}
                      className="flex items-center gap-3 px-4 py-2.5 text-[14px] cursor-pointer hover:bg-[#EAE2D3]/50 dark:hover:bg-[#24221E]/50"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isPrimary}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setExtraChapterIds((prev) => [...prev, ch.id].slice(0, 15));
                          } else {
                            setExtraChapterIds((prev) => prev.filter((id) => id !== ch.id));
                          }
                        }}
                        className="accent-[#FF6A00]"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="font-medium text-[#292723] dark:text-[#F5F0E6]">
                          {ch.number ? `${ch.number}. ` : ''}
                          {ch.title}
                        </span>
                        <span className="block text-[12px] text-[#665F54] dark:text-[#A9A193]">
                          {s?.name ?? 'Subject'}
                          {isPrimary ? ' · Primary chapter' : ''}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveExtraChapters}
                  className="px-5 py-2 text-[14px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
                >
                  Save Attached Chapters
                </button>
              </div>
            </div>
          )}

          {activeTab === 'versions' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-[#FF6A00] bg-[#FF6A00]/8 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                    Current · v{resource.version}
                  </p>
                  <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                    Updated {formatTimestamp(resource.updatedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('edit')}
                  className="px-3 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
                >
                  Create v{resource.version + 1}
                </button>
              </div>

              {resourceVersions.length === 0 ? (
                <div className="py-8 text-center text-[14px] text-[#665F54] dark:text-[#A9A193]">
                  <History className="w-6 h-6 mx-auto mb-2 opacity-60" />
                  No prior snapshots yet. Saving a new version in Metadata &amp; Edit preserves the previous copy here automatically.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {resourceVersions.map((ver) => (
                    <div
                      key={ver.id}
                      className="p-4 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                          v{ver.version} · {ver.title}
                        </p>
                        {ver.note && (
                          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                            {ver.note}
                          </p>
                        )}
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-1">
                          Saved {formatTimestamp(ver.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRestoreTarget(ver)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmNewVersion}
        title={`Save new version v${resource.version + 1}?`}
        description="Your current version will be preserved safely in Version History before saving the updated content."
        confirmLabel={`Save v${resource.version + 1}`}
        busy={busy}
        onCancel={() => setConfirmNewVersion(false)}
        onConfirm={handleConfirmNewVersion}
      />

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        title={restoreTarget ? `Restore v${restoreTarget.version}?` : 'Restore version?'}
        description="Your current live version will be archived to Version History and replaced with a new version from the selected snapshot."
        confirmLabel="Restore"
        busy={busy}
        onCancel={() => setRestoreTarget(null)}
        onConfirm={async () => {
          if (!restoreTarget) return;
          setBusy(true);
          try {
            await onRestoreVersion(resource, restoreTarget);
            setRestoreTarget(null);
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete "${resource.title}"?`}
        description="This permanently deletes this resource and its version history."
        confirmLabel="Delete Resource"
        destructive
        busy={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          await onDelete(resource);
          onClose();
        }}
      />
    </div>
  );
}
