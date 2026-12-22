import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  type ChapterDifficulty,
  type ChapterPriority,
  type Section,
  SUBJECT_COLOR_PALETTE,
  type Subject,
} from '../types/kmax';
import type { CreateChapterInput, SubjectInput } from '../lib/firestoreService';

interface QuickAddModalProps {
  open: boolean;
  defaultTab?: 'chapter' | 'subject';
  defaultSubjectId?: string;
  subjects: Subject[];
  sections: Section[];
  chapterCountBySubject: Record<string, number>;
  onClose: () => void;
  onAddChapter: (input: CreateChapterInput) => Promise<void>;
  onAddSubject: (input: SubjectInput) => Promise<void>;
}

export function QuickAddModal({
  open,
  defaultTab = 'chapter',
  defaultSubjectId,
  subjects,
  sections,
  chapterCountBySubject,
  onClose,
  onAddChapter,
  onAddSubject,
}: QuickAddModalProps) {
  const activeSubjects = subjects.filter((s) => !s.archived);
  const [tab, setTab] = useState<'chapter' | 'subject'>(defaultTab);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [subjectId, setSubjectId] = useState(defaultSubjectId || activeSubjects[0]?.id || '');
  const [sectionId, setSectionId] = useState('');
  const [category, setCategory] = useState('');
  const [number, setNumber] = useState('');
  const [title, setTitle] = useState('');
  const [difficulty, setDifficulty] = useState<ChapterDifficulty>('Medium');
  const [priority, setPriority] = useState<ChapterPriority>('Normal');
  const [estimatedMinutes, setEstimatedMinutes] = useState('');

  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subColor, setSubColor] = useState(SUBJECT_COLOR_PALETTE[0].hex);
  const [subCategories, setSubCategories] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab(activeSubjects.length === 0 ? 'subject' : defaultTab);
    setSubjectId(
      defaultSubjectId && activeSubjects.some((s) => s.id === defaultSubjectId)
        ? defaultSubjectId
        : activeSubjects[0]?.id || ''
    );
    setSectionId('');
    setCategory('');
    setNumber('');
    setTitle('');
    setDifficulty('Medium');
    setPriority('Normal');
    setEstimatedMinutes('');
    setSubName('');
    setSubCode('');
    setSubColor(SUBJECT_COLOR_PALETTE[0].hex);
    setSubCategories('');
    setError(null);
  }, [open, defaultTab, defaultSubjectId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const selectedSubject = activeSubjects.find((s) => s.id === subjectId);
  const subjectSections = sections.filter((sec) => sec.subjectId === subjectId);

  const inputClass =
    'w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]';

  const handleSubmitChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!subjectId) {
      setError('Please select a subject.');
      return;
    }
    if (!title.trim()) {
      setError('Chapter title is required.');
      return;
    }
    const mins = estimatedMinutes ? Number(estimatedMinutes) : 0;
    if (Number.isNaN(mins) || mins < 0 || mins > 10000) {
      setError('Estimated time must be between 0 and 10000 minutes.');
      return;
    }

    setBusy(true);
    try {
      await onAddChapter({
        subjectId,
        sectionId,
        category,
        number: number.trim(),
        title: title.trim(),
        difficulty,
        priority,
        estimatedMinutes: mins,
        order: chapterCountBySubject[subjectId] ?? 0,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add chapter.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!subName.trim()) {
      setError('Subject name is required.');
      return;
    }
    setBusy(true);
    try {
      const cats = subCategories
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      await onAddSubject({
        name: subName.trim(),
        shortCode: subCode.trim().toUpperCase() || subName.trim().slice(0, 4).toUpperCase(),
        color: subColor,
        categories: cats,
        order: subjects.length,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add subject.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-title"
    >
      <div className="w-full max-w-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27]">
          <h2 id="quick-add-title" className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
            Quick Add
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
            className="p-1 text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6] rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#EAE2D3] dark:bg-[#10100E] rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27]">
            <button
              type="button"
              onClick={() => {
                setTab('chapter');
                setError(null);
              }}
              className={`py-2 text-[13px] font-medium rounded-lg transition-colors ${
                tab === 'chapter'
                  ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                  : 'text-[#665F54] dark:text-[#A9A193]'
              }`}
            >
              Add Chapter
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('subject');
                setError(null);
              }}
              className={`py-2 text-[13px] font-medium rounded-lg transition-colors ${
                tab === 'subject'
                  ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                  : 'text-[#665F54] dark:text-[#A9A193]'
              }`}
            >
              Add Subject
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-6 mt-4 px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-xl">
            {error}
          </div>
        )}

        {tab === 'chapter' ? (
          <form onSubmit={handleSubmitChapter} className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Subject
                </label>
                <select
                  value={subjectId}
                  onChange={(e) => {
                    setSubjectId(e.target.value);
                    setSectionId('');
                    setCategory('');
                  }}
                  required
                  className={inputClass}
                >
                  {activeSubjects.length === 0 && (
                    <option value="">Create a subject first</option>
                  )}
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Chapter number (optional)
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  placeholder="e.g. 1"
                  className={`${inputClass} tabular-nums`}
                />
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                Chapter title
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter chapter title"
                className={inputClass}
              />
            </div>

            {(subjectSections.length > 0 || (selectedSubject && selectedSubject.categories.length > 0)) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {selectedSubject && selectedSubject.categories.length > 0 && (
                  <div>
                    <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                      Sub-subject category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className={inputClass}
                    >
                      <option value="">None</option>
                      {selectedSubject.categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {subjectSections.length > 0 && (
                  <div>
                    <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                      Unit / Section
                    </label>
                    <select
                      value={sectionId}
                      onChange={(e) => setSectionId(e.target.value)}
                      className={inputClass}
                    >
                      <option value="">Unassigned</option>
                      {subjectSections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          {sec.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as ChapterDifficulty)}
                  className={inputClass}
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as ChapterPriority)}
                  className={inputClass}
                >
                  <option value="Low">Low</option>
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Est. mins
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(e.target.value)}
                  placeholder="90"
                  className={`${inputClass} tabular-nums`}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || activeSubjects.length === 0}
                className="px-5 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors disabled:opacity-60"
              >
                {busy ? 'Adding…' : 'Add Chapter'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitSubject} className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Subject name
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="e.g. Hindi"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Short code
                </label>
                <input
                  type="text"
                  maxLength={12}
                  value={subCode}
                  onChange={(e) => setSubCode(e.target.value)}
                  placeholder="HIN"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                Sub-subject categories (comma-separated, optional)
              </label>
              <input
                type="text"
                maxLength={240}
                value={subCategories}
                onChange={(e) => setSubCategories(e.target.value)}
                placeholder="e.g. Physics, Chemistry, Biology"
                className={inputClass}
              />
            </div>

            <div>
              <span className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-2">
                Color label
              </span>
              <div className="flex flex-wrap gap-2">
                {SUBJECT_COLOR_PALETTE.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setSubColor(c.hex)}
                    aria-label={c.label}
                    aria-pressed={subColor === c.hex}
                    className={`w-7 h-7 rounded-lg transition-transform ${
                      subColor === c.hex
                        ? 'ring-2 ring-offset-2 ring-[#FF6A00] dark:ring-offset-[#191815] scale-105'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors disabled:opacity-60"
              >
                {busy ? 'Adding…' : 'Add Subject'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
