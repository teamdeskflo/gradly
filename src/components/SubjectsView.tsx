import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  FolderOpen,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_MILESTONE_KEYS,
  type Chapter,
  createDefaultChecklistLabels,
  MILESTONE_DEFINITIONS,
  type MilestoneKey,
  type ResourceRecord,
  SUBJECT_COLOR_PALETTE,
  type Subject,
} from '../types/kmax';
import { calculateResourceStats, calculateSubjectStats } from '../lib/calculations';
import type { SubjectInput } from '../lib/firestoreService';
import { ConfirmDialog } from './ConfirmDialog';
import { Breadcrumbs } from './Breadcrumbs';

interface SubjectsViewProps {
  subjects: Subject[];
  chapters: Chapter[];
  resources?: ResourceRecord[];
  onCreateSubject: (input: SubjectInput) => Promise<void>;
  onUpdateSubject: (
    subjectId: string,
    updates: Partial<{
      name: string;
      shortCode: string;
      color: string;
      categories: string[];
      checklistLabels: Partial<Record<MilestoneKey, string>>;
      enabledMilestones: MilestoneKey[];
      enabled: boolean;
      archived: boolean;
    }>
  ) => Promise<void>;
  onSwapSubjects: (a: Subject, b: Subject) => Promise<void>;
  onDeleteSubject: (subject: Subject) => Promise<void>;
  onOpenSubjectInSyllabus: (subjectId: string) => void;
  onOpenSubjectWorkspace?: (subjectId: string) => void;
  onOpenSubjectProgress?: (subjectId: string) => void;
  onOpenSubjectStatus?: (subjectId: string, status: 'Completed' | 'In progress') => void;
  onOpenSubjectNotes?: (subjectId: string, type: 'soft' | 'hard') => void;
  onNavigateHome?: () => void;
  onBack?: () => void;
}

export function SubjectsView({
  subjects,
  chapters,
  resources = [],
  onCreateSubject,
  onUpdateSubject,
  onSwapSubjects,
  onDeleteSubject,
  onOpenSubjectInSyllabus,
  onOpenSubjectWorkspace,
  onOpenSubjectProgress,
  onOpenSubjectStatus,
  onOpenSubjectNotes,
  onNavigateHome,
  onBack,
}: SubjectsViewProps) {
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [color, setColor] = useState(SUBJECT_COLOR_PALETTE[0].hex);
  const [categoriesText, setCategoriesText] = useState('');
  const [checklistLabels, setChecklistLabels] = useState<Record<MilestoneKey, string>>(
    createDefaultChecklistLabels()
  );
  const [enabledMilestones, setEnabledMilestones] = useState<MilestoneKey[]>([
    ...ALL_MILESTONE_KEYS,
  ]);

  const sortedSubjects = useMemo(() => {
    return [...subjects]
      .filter((s) => (showArchived ? s.archived : !s.archived))
      .sort((a, b) => a.order - b.order);
  }, [subjects, showArchived]);

  const archivedCount = useMemo(
    () => subjects.filter((s) => s.archived).length,
    [subjects]
  );

  const openCreate = () => {
    setEditing(null);
    setCreating(true);
    setName('');
    setShortCode('');
    setColor(SUBJECT_COLOR_PALETTE[subjects.length % SUBJECT_COLOR_PALETTE.length].hex);
    setCategoriesText('');
    setChecklistLabels(createDefaultChecklistLabels());
    setEnabledMilestones([...ALL_MILESTONE_KEYS]);
    setFormError(null);
  };

  const openEdit = (subject: Subject) => {
    setCreating(false);
    setEditing(subject);
    setName(subject.name);
    setShortCode(subject.shortCode ?? '');
    setColor(subject.color);
    setCategoriesText(subject.categories.join(', '));
    const defaults = createDefaultChecklistLabels();
    setChecklistLabels({ ...defaults, ...(subject.checklistLabels ?? {}) });
    setEnabledMilestones(
      subject.enabledMilestones.length > 0
        ? [...subject.enabledMilestones]
        : [...ALL_MILESTONE_KEYS]
    );
    setFormError(null);
  };

  const closeModal = () => {
    if (busy) return;
    setEditing(null);
    setCreating(false);
    setFormError(null);
  };

  const toggleMilestoneEnabled = (key: MilestoneKey) => {
    setEnabledMilestones((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev; // require at least 1 milestone for formula
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Subject name is required.');
      return;
    }
    const categories = categoriesText
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    if (enabledMilestones.length === 0) {
      setFormError('Keep at least one learning milestone enabled for completion calculations.');
      return;
    }

    setBusy(true);
    try {
      if (creating) {
        await onCreateSubject({
          name: name.trim(),
          shortCode: shortCode.trim().toUpperCase() || name.trim().slice(0, 4).toUpperCase(),
          color,
          categories,
          checklistLabels,
          enabledMilestones,
          order: subjects.length,
        });
      } else if (editing) {
        await onUpdateSubject(editing.id, {
          name: name.trim(),
          shortCode: shortCode.trim().toUpperCase(),
          color,
          categories,
          checklistLabels,
          enabledMilestones,
        });
      }
      closeModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save subject.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await onDeleteSubject(deleteTarget);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {(onBack || onNavigateHome) && (
        <Breadcrumbs
          items={[
            ...(onNavigateHome
              ? [{ label: 'Overview', href: '#/', onClick: onNavigateHome }]
              : []),
            { label: 'Subjects' },
          ]}
          onBack={onBack}
        />
      )}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            Subjects
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1">
            Rename, reorder, colour-code, archive, or customize sub-subject categories and checklist labels.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className="px-3.5 py-2 text-[13px] sm:text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] rounded-lg transition-colors whitespace-nowrap"
            >
              {showArchived ? 'View Active' : `Archived (${archivedCount})`}
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] sm:text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Subject
          </button>
        </div>
      </div>

      {sortedSubjects.length === 0 ? (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl p-10 text-center space-y-3">
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
            {showArchived
              ? 'No archived subjects.'
              : 'No subjects in this workspace yet. Add your first subject to begin building your syllabus.'}
          </p>
          {!showArchived && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg"
            >
              <Plus className="w-4 h-4" />
              Add Subject
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sortedSubjects.map((subject, idx) => {
            const stats = calculateSubjectStats(subject, chapters);
            const resStats = calculateResourceStats(resources, subject.id);
            return (
              <div
                key={subject.id}
                className={`bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                  !subject.enabled && !subject.archived ? 'opacity-70' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: subject.color }}
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onOpenSubjectWorkspace
                            ? onOpenSubjectWorkspace(subject.id)
                            : onOpenSubjectInSyllabus(subject.id)
                        }
                        className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] truncate text-left"
                      >
                        {subject.name}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSubjectProgress
                          ? onOpenSubjectProgress(subject.id)
                          : onOpenSubjectInSyllabus(subject.id)
                      }
                      className="font-display text-[13px] font-bold tabular-nums text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] shrink-0"
                    >
                      {stats.averageProgress}%
                    </button>
                  </div>

                  {subject.categories.length > 0 && (
                    <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] leading-relaxed">
                      {subject.categories.join(' · ')}
                    </p>
                  )}

                  <div className="w-full h-1.5 bg-[#EAE2D3] dark:bg-[#24221E] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${stats.averageProgress}%`,
                        backgroundColor: subject.color,
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                    <button
                      type="button"
                      onClick={() => onOpenSubjectInSyllabus(subject.id)}
                      className="hover:text-[#FF6A00] hover:underline"
                    >
                      {stats.chapterCount} chapters
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSubjectStatus
                          ? onOpenSubjectStatus(subject.id, 'Completed')
                          : onOpenSubjectInSyllabus(subject.id)
                      }
                      className="hover:text-[#FF6A00] hover:underline"
                    >
                      {stats.completedCount} done
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSubjectNotes
                          ? onOpenSubjectNotes(subject.id, 'soft')
                          : onOpenSubjectInSyllabus(subject.id)
                      }
                      className="hover:text-[#FF6A00] hover:underline"
                    >
                      Soft {stats.softCopyCount}/{stats.chapterCount}
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSubjectNotes
                          ? onOpenSubjectNotes(subject.id, 'hard')
                          : onOpenSubjectInSyllabus(subject.id)
                      }
                      className="hover:text-[#FF6A00] hover:underline"
                    >
                      Hard {stats.hardCopyCount}/{stats.chapterCount}
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSubjectWorkspace
                          ? onOpenSubjectWorkspace(subject.id)
                          : onOpenSubjectInSyllabus(subject.id)
                      }
                      className="hover:text-[#FF6A00] hover:underline"
                    >
                      {resStats.total} resources
                    </button>
                  </div>

                  <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                    {subject.enabledMilestones.length} of 14 learning milestones active
                    {!subject.enabled && !subject.archived ? ' · Disabled on dashboard' : ''}
                    {subject.archived ? ' · Archived' : ''}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27]">
                  <div className="flex items-center gap-3 min-w-0">
                    {onOpenSubjectWorkspace && (
                      <button
                        type="button"
                        onClick={() => onOpenSubjectWorkspace(subject.id)}
                        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#FF6A00] hover:underline whitespace-nowrap"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Workspace
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenSubjectInSyllabus(subject.id)}
                      className="text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] hover:underline whitespace-nowrap"
                    >
                      Syllabus
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {!showArchived && (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onSwapSubjects(subject, sortedSubjects[idx - 1])}
                          aria-label={`Move ${subject.name} up`}
                          className="p-1.5 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] disabled:opacity-30 rounded"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedSubjects.length - 1}
                          onClick={() => onSwapSubjects(subject, sortedSubjects[idx + 1])}
                          aria-label={`Move ${subject.name} down`}
                          className="p-1.5 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] disabled:opacity-30 rounded"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(subject)}
                      aria-label={`Edit ${subject.name}`}
                      className="p-1.5 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSubject(subject.id, { archived: !subject.archived })
                      }
                      aria-label={
                        subject.archived ? `Restore ${subject.name}` : `Archive ${subject.name}`
                      }
                      className="p-1.5 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded"
                    >
                      {subject.archived ? (
                        <ArchiveRestore className="w-3.5 h-3.5" />
                      ) : (
                        <Archive className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(subject)}
                      aria-label={`Delete ${subject.name}`}
                      className="p-1.5 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#FF6A00] dark:hover:text-[#FF6A00] rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {(creating || editing) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[1px] px-4 py-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="subject-modal-title"
        >
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] shrink-0">
              <h2
                id="subject-modal-title"
                className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]"
              >
                {creating ? 'Add Subject' : `Edit ${editing?.name}`}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="p-1 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5">
              {formError && (
                <div className="px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-lg">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                    Subject name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                    Short code
                  </label>
                  <input
                    type="text"
                    maxLength={12}
                    value={shortCode}
                    onChange={(e) => setShortCode(e.target.value)}
                    className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1">
                  Sub-subject categories (comma-separated, optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={categoriesText}
                  onChange={(e) => setCategoriesText(e.target.value)}
                  placeholder="e.g. History, Geography, Economics, Political Science"
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-2">
                    Color
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {SUBJECT_COLOR_PALETTE.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setColor(c.hex)}
                        aria-label={c.label}
                        aria-pressed={color === c.hex}
                        className={`w-7 h-7 rounded-md transition-transform ${
                          color === c.hex
                            ? 'ring-2 ring-offset-2 ring-[#FF6A00] dark:ring-[#FF6A00] dark:ring-offset-[#191815]'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>

                {editing && (
                  <label className="inline-flex items-center gap-2 text-[13px] text-[#292723] dark:text-[#F5F0E6] cursor-pointer pt-4">
                    <input
                      type="checkbox"
                      checked={editing.enabled}
                      onChange={(e) =>
                        onUpdateSubject(editing.id, { enabled: e.target.checked }).then(() =>
                          setEditing((prev) =>
                            prev ? { ...prev, enabled: e.target.checked } : prev
                          )
                        )
                      }
                      className="rounded border-[#DDD4C3] dark:border-[#2F2C27]"
                    />
                    Include in dashboard totals
                  </label>
                )}
              </div>

              {/* Editable checklist template */}
              <div className="pt-4 border-t border-[#DDD4C3] dark:border-[#2F2C27] space-y-3">
                <div>
                  <h3 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                    Learning Checklist Template
                  </h3>
                  <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                    Checked milestones count toward chapter mastery percentage. You can customize labels per subject. Soft-copy and hard-copy notes checkboxes are always kept separate.
                  </p>
                </div>

                <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg px-3">
                  {MILESTONE_DEFINITIONS.map((m) => {
                    const isOn = enabledMilestones.includes(m.key);
                    return (
                      <div key={m.key} className="flex items-center gap-3 py-2">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isOn}
                          aria-label={`Count ${checklistLabels[m.key]} in mastery`}
                          onClick={() => toggleMilestoneEnabled(m.key)}
                          className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                            isOn
                              ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                              : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27]'
                          }`}
                        >
                          {isOn && <Check className="w-3 h-3" />}
                        </button>
                        <input
                          type="text"
                          maxLength={80}
                          value={checklistLabels[m.key]}
                          onChange={(e) =>
                            setChecklistLabels((prev) => ({
                              ...prev,
                              [m.key]: e.target.value,
                            }))
                          }
                          aria-label={`Label for ${m.defaultLabel}`}
                          className="flex-1 min-w-0 px-2 py-1 text-[13px] bg-transparent border border-transparent hover:border-[#DDD4C3] dark:hover:border-[#2F2C27] focus:bg-[#F5F0E6] dark:focus:bg-[#10100E] focus:border-[#FF6A00] rounded focus:outline-none"
                        />
                        <span className="text-[13px] text-[#665F54]/80 dark:text-[#A9A193]/80 hidden sm:inline shrink-0">
                          {m.group}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={busy}
                  className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg disabled:opacity-60"
                >
                  {busy ? 'Saving…' : creating ? 'Create Subject' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name ?? 'subject'}?`}
        description="This permanently deletes the subject along with all sections, chapters, and topics inside it. Consider archiving instead if you want to keep your records."
        confirmLabel="Delete Subject"
        destructive
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
