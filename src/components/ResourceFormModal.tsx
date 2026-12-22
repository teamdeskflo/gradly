import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Link2, Upload, X } from 'lucide-react';
import {
  type Chapter,
  RESOURCE_TYPE_DEFINITIONS,
  type ResourceFolder,
  type ResourceSourceKind,
  type ResourceType,
  type Subject,
  type Topic,
} from '../types/kmax';
import {
  allocateResourceId,
  type CreateResourceInput,
  inferResourceTypeFromFile,
  isTextReadableFile,
  isValidHttpUrl,
  uploadResourceFile,
} from '../lib/resourceService';
import { formatBytes } from '../lib/calculations';

interface ResourceFormModalProps {
  open: boolean;
  uid: string;
  workspaceId: string;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  folders: ResourceFolder[];
  defaultSubjectId?: string;
  defaultChapterId?: string;
  defaultFolderId?: string;
  defaultResourceType?: ResourceType;
  onClose: () => void;
  onCreate: (input: CreateResourceInput) => Promise<void>;
}

const MAX_INLINE_TEXT_BYTES = 95 * 1024;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export function ResourceFormModal({
  open,
  uid,
  workspaceId,
  subjects,
  chapters,
  topics,
  folders,
  defaultSubjectId,
  defaultChapterId,
  defaultFolderId,
  defaultResourceType,
  onClose,
  onCreate,
}: ResourceFormModalProps) {
  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );

  const [sourceKind, setSourceKind] = useState<ResourceSourceKind>('link');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [resourceType, setResourceType] = useState<ResourceType>('personal_notes');
  const [url, setUrl] = useState('');
  const [contentText, setContentText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [comments, setComments] = useState('');
  const [softCopy, setSoftCopy] = useState(true);
  const [hardCopy, setHardCopy] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [printed, setPrinted] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inlinePreviewText, setInlinePreviewText] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSourceKind(defaultResourceType === 'personal_notes' || defaultResourceType === 'generated_notes' ? 'text' : 'link');
    setTitle('');
    setDescription('');
    const initialSubj =
      defaultSubjectId && defaultSubjectId !== 'all'
        ? defaultSubjectId
        : activeSubjects[0]?.id ?? '';
    setSubjectId(initialSubj);
    setChapterId(defaultChapterId && defaultChapterId !== 'all' ? defaultChapterId : '');
    setTopicId('');
    setFolderId(defaultFolderId && defaultFolderId !== 'all' && defaultFolderId !== 'unfiled' ? defaultFolderId : '');
    setResourceType(defaultResourceType ?? 'website');
    setUrl('');
    setContentText('');
    setTagsText('');
    setComments('');
    setSoftCopy(true);
    setHardCopy(false);
    setReviewed(false);
    setPrinted(false);
    setSelectedFile(null);
    setInlinePreviewText('');
    setError(null);
  }, [open, defaultSubjectId, defaultChapterId, defaultFolderId, defaultResourceType, activeSubjects]);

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

  const availableFolders = useMemo(
    () =>
      folders
        .filter((f) => !f.archived && (!f.subjectId || f.subjectId === subjectId))
        .sort((a, b) => a.order - b.order),
    [folders, subjectId]
  );

  if (!open) return null;

  const handleFileChange = async (file: File | null) => {
    setError(null);
    setSelectedFile(file);
    setInlinePreviewText('');
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Files must be 25 MB or smaller.');
      setSelectedFile(null);
      return;
    }
    const inferred = inferResourceTypeFromFile(file);
    setResourceType(inferred);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 160));
    }
    if (isTextReadableFile(file) && file.size <= MAX_INLINE_TEXT_BYTES) {
      try {
        const text = await file.text();
        setInlinePreviewText(text);
      } catch {
        setInlinePreviewText('');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!subjectId) {
      setError('Please select a subject (create one first if needed).');
      return;
    }
    if (!title.trim()) {
      setError('Resource title is required.');
      return;
    }
    if (sourceKind === 'link' && !isValidHttpUrl(url)) {
      setError('Please enter a valid http:// or https:// URL.');
      return;
    }
    if (sourceKind === 'file' && !selectedFile) {
      setError('Please select a file to upload.');
      return;
    }
    if (sourceKind === 'text' && !contentText.trim()) {
      setError('Please write or paste note content.');
      return;
    }

    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setBusy(true);
    try {
      const resourceId = allocateResourceId();
      if (sourceKind === 'file' && selectedFile) {
        // Store small text/markdown files directly in Firestore so preview/download work immediately
        if (isTextReadableFile(selectedFile) && selectedFile.size <= MAX_INLINE_TEXT_BYTES && inlinePreviewText) {
          await onCreate({
            id: resourceId,
            subjectId,
            chapterId,
            topicId,
            folderId,
            title: title.trim(),
            description,
            comments,
            resourceType,
            sourceKind: 'text',
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'text/plain',
            fileSizeBytes: selectedFile.size,
            contentText: inlinePreviewText,
            tags,
            softCopy,
            hardCopy,
            reviewed,
            printed,
          });
        } else {
          // Binary files upload to Firebase Storage
          const uploaded = await uploadResourceFile(uid, workspaceId, resourceId, selectedFile);
          await onCreate({
            id: resourceId,
            subjectId,
            chapterId,
            topicId,
            folderId,
            title: title.trim(),
            description,
            comments,
            resourceType,
            sourceKind: 'file',
            url: uploaded.url,
            storagePath: uploaded.storagePath,
            fileName: uploaded.fileName,
            mimeType: uploaded.mimeType,
            fileSizeBytes: uploaded.fileSizeBytes,
            tags,
            softCopy,
            hardCopy,
            reviewed,
            printed,
          });
        }
      } else if (sourceKind === 'link') {
        await onCreate({
          id: resourceId,
          subjectId,
          chapterId,
          topicId,
          folderId,
          title: title.trim(),
          description,
          comments,
          resourceType,
          sourceKind: 'link',
          url: url.trim(),
          tags,
          softCopy,
          hardCopy,
          reviewed,
          printed,
        });
      } else {
        await onCreate({
          id: resourceId,
          subjectId,
          chapterId,
          topicId,
          folderId,
          title: title.trim(),
          description,
          comments,
          resourceType,
          sourceKind: 'text',
          contentText,
          fileSizeBytes: new Blob([contentText]).size,
          tags,
          softCopy,
          hardCopy,
          reviewed,
          printed,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save resource.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#10100E]/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Add resource"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#FCF9F4] dark:bg-[#191815] border-b border-[#DDD4C3] dark:border-[#2F2C27]">
          <div>
            <h2 className="font-display text-[20px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
              Add to Notes Library
            </h2>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
              Upload a file, attach an external link, or save a note document.
            </p>
          </div>
          <button
            type="button"
            onClick={() => !busy && onClose()}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Source Kind Switcher */}
          <div className="grid grid-cols-3 gap-2 p-1 bg-[#EAE2D3] dark:bg-[#10100E] rounded-xl">
            {(
              [
                ['link', 'Add Link', Link2],
                ['text', 'Write Note', FileText],
                ['file', 'Upload File', Upload],
              ] as const
            ).map(([kind, label, Icon]) => {
              const active = sourceKind === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    setSourceKind(kind);
                    if (kind === 'text' && (resourceType === 'website' || resourceType === 'video')) {
                      setResourceType('personal_notes');
                    }
                    if (kind === 'link' && resourceType === 'personal_notes') {
                      setResourceType('website');
                    }
                  }}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-[13px] font-semibold transition-colors ${
                    active
                      ? 'bg-[#FF6A00] text-[#292723]'
                      : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              );
            })}
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-[#FF6A00]/10 border border-[#FF6A00] text-[13px] text-[#292723] dark:text-[#F5F0E6]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={160}
                placeholder="e.g., Chapter 4 Formula Sheet"
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                Subject *
              </label>
              <select
                value={subjectId}
                onChange={(e) => {
                  setSubjectId(e.target.value);
                  setChapterId('');
                  setTopicId('');
                }}
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              >
                {activeSubjects.length === 0 && <option value="">No subjects yet</option>}
                {activeSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                Resource Type
              </label>
              <select
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value as ResourceType)}
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              >
                {RESOURCE_TYPE_DEFINITIONS.map((def) => (
                  <option key={def.value} value={def.value}>
                    {def.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                Chapter (recommended)
              </label>
              <select
                value={chapterId}
                onChange={(e) => {
                  setChapterId(e.target.value);
                  setTopicId('');
                }}
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              >
                <option value="">— Subject-wide / Unlinked —</option>
                {subjectChapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.number ? `${c.number}. ` : ''}
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                Folder
              </label>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              >
                <option value="">— Unfiled —</option>
                {availableFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            {chapterTopics.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                  Topic / Subtopic (optional)
                </label>
                <select
                  value={topicId}
                  onChange={(e) => setTopicId(e.target.value)}
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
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

          {/* Source-specific input */}
          {sourceKind === 'link' && (
            <div>
              <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                URL (Google Drive, NotebookLM, PDF link, YouTube, Article) *
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
              />
            </div>
          )}

          {sourceKind === 'text' && (
            <div>
              <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                Note Content (Markdown or plain text) *
              </label>
              <textarea
                value={contentText}
                onChange={(e) => setContentText(e.target.value)}
                rows={7}
                maxLength={100000}
                placeholder="Write or paste your summary, formulas, or key definitions…"
                className="w-full px-3 py-2 text-[14px] font-mono bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
              />
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-1 tabular-nums">
                {contentText.length.toLocaleString()} / 100,000 chars · Saved directly in Firestore with full version history.
              </p>
            </div>
          )}

          {sourceKind === 'file' && (
            <div>
              <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                Choose File *
              </label>
              <div
                onClick={() => fileRef.current?.click()}
                className="border-2 border-dashed border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl p-6 text-center cursor-pointer transition-colors bg-[#F5F0E6]/60 dark:bg-[#10100E]/60"
              >
                <Upload className="w-6 h-6 text-[#FF6A00] mx-auto mb-2" />
                {selectedFile ? (
                  <div>
                    <p className="text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                      {selectedFile.name}
                    </p>
                    <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
                      {formatBytes(selectedFile.size)}
                      {inlinePreviewText
                        ? ' · Stored directly in Firestore (instant preview & download)'
                        : ' · Uploads to Firebase Storage'}
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6]">
                      Click to choose PDF, DOCX, image, TXT, or Markdown
                    </p>
                    <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                      Max 25 MB. Small text/markdown files (≤95 KB) store directly in Firestore; binary files use Firebase Storage.
                    </p>
                  </div>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="exam, formulas, board-imp"
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={2000}
                placeholder="Short summary of what this covers"
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
              Comments / Usage notes
            </label>
            <textarea
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              rows={2}
              maxLength={4000}
              placeholder="Pages to focus on, teacher instructions, or reminders…"
              className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            />
          </div>

          {/* Availability & Status flags */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {(
              [
                ['Soft-copy', softCopy, setSoftCopy],
                ['Hard-copy', hardCopy, setHardCopy],
                ['Reviewed', reviewed, setReviewed],
                ['Printed', printed, setPrinted],
              ] as const
            ).map(([label, checked, setter]) => (
              <label
                key={label}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-[13px] font-medium cursor-pointer transition-colors ${
                  checked
                    ? 'bg-[#FF6A00]/15 border-[#FF6A00] text-[#292723] dark:text-[#F5F0E6]'
                    : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setter(e.target.checked)}
                  className="accent-[#FF6A00]"
                />
                {label}
              </label>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
            <button
              type="button"
              onClick={() => !busy && onClose()}
              disabled={busy}
              className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || activeSubjects.length === 0}
              className="px-5 py-2 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] disabled:opacity-60 rounded-xl"
            >
              {busy ? 'Saving…' : 'Save Resource'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
