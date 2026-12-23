import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  CheckSquare,
  ExternalLink,
  FileText,
  HelpCircle,
  Pencil,
  PenTool,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import {
  type Chapter,
  type ChapterDifficulty,
  type ChapterPriority,
  type ChapterStatus,
  MILESTONE_DEFINITIONS,
  type MilestoneKey,
  NOTES_AVAILABILITY_FLAGS,
  type NotesFlagDefinition,
  type NotesFlagKey,
  RESOURCE_TYPE_DEFINITIONS,
  type ResourceRecord,
  type Section,
  type Subject,
  type Topic,
} from '../types/kmax';
import type { StudioNoteRecord } from '../types/notesStudio';
import {
  getGroundingLabel,
  type AssistantMode,
  type AssistantThreadRecord,
} from '../types/assistant';
import type {
  ScheduleEventRecord,
  StudySessionRecord,
  StudyTaskRecord,
} from '../types/planning';
import type { RevisionItemRecord } from '../types/revision';
import type { MistakeRecord, QuestionRecord, TestRecord } from '../types/assessment';
import { getMistakeCategoryLabel } from '../lib/assessmentMath';
import { computeRevisionPriority, formatIntervalsSummary } from '../lib/revisionMath';
import { formatShortDate, getLocalDateKey } from '../lib/planningMath';
import {
  calculateChapterProgress,
  deriveAutoStatus,
  formatMinutes,
  formatTimestamp,
  getChapterNotesFlag,
  getMilestoneLabel,
  getNotesReadiness,
  getResourcesForChapter,
} from '../lib/calculations';
import { ConfirmDialog } from './ConfirmDialog';

interface ChapterDetailDrawerProps {
  chapter: Chapter | null;
  subject?: Subject;
  sections: Section[];
  topics: Topic[];
  onClose: () => void;
  onUpdateDetails: (
    chapterId: string,
    updates: Partial<{
      sectionId: string;
      category: string;
      number: string;
      title: string;
      description: string;
      difficulty: ChapterDifficulty;
      priority: ChapterPriority;
      estimatedMinutes: number;
      actualMinutes: number;
      targetDate: string;
      status: ChapterStatus;
      statusManualOverride: boolean;
      confidence: number;
      importance: number;
      personalNotes: string;
      tags: string[];
      archived: boolean;
    }>
  ) => Promise<void>;
  onToggleMilestone: (
    chapter: Chapter,
    subject: Subject | undefined,
    key: MilestoneKey,
    value: boolean
  ) => Promise<void>;
  onToggleGroupMilestones: (
    chapter: Chapter,
    subject: Subject | undefined,
    keys: MilestoneKey[],
    value: boolean
  ) => Promise<void>;
  onToggleNotesFlag: (
    chapter: Chapter,
    field: NotesFlagKey,
    value: boolean
  ) => Promise<void>;
  onCreateTopic: (chapter: Chapter, title: string, order: number) => Promise<void>;
  onUpdateTopic: (
    topicId: string,
    updates: { title?: string; completed?: boolean; archived?: boolean; order?: number }
  ) => Promise<void>;
  onSwapTopics?: (a: Topic, b: Topic) => Promise<void>;
  onDeleteTopic: (topicId: string) => Promise<void>;
  onDeleteChapter: (chapter: Chapter) => Promise<void>;
  onStartSession?: (chapter: Chapter) => void;
  onOpenSubjectProgress?: (subjectId: string) => void;
  resources?: ResourceRecord[];
  onOpenResource?: (resource: ResourceRecord) => void;
  onOpenAddResource?: (chapter: Chapter) => void;
  onUpdateResource?: (
    resourceId: string,
    updates: Partial<{
      softCopy: boolean;
      hardCopy: boolean;
      reviewed: boolean;
      printed: boolean;
    }>
  ) => Promise<void>;
  onOpenNotesLibraryForChapter?: (chapter: Chapter) => void;
  studioNotes?: StudioNoteRecord[];
  onOpenStudioForChapter?: (chapter: Chapter, noteId?: string) => void;
  assistantThreads?: AssistantThreadRecord[];
  onOpenAssistantForChapter?: (
    chapter: Chapter,
    options?: { mode?: AssistantMode; threadId?: string }
  ) => void;
  onUpdateSubject?: (subjectId: string, updates: Partial<Subject>) => Promise<void>;
  tasks?: StudyTaskRecord[];
  scheduleEvents?: ScheduleEventRecord[];
  studySessions?: StudySessionRecord[];
  revisionItems?: RevisionItemRecord[];
  onQuickCreateTask?: (chapter: Chapter, title: string) => Promise<void>;
  onToggleTaskComplete?: (task: StudyTaskRecord) => Promise<void>;
  onOpenTasksForChapter?: (chapter: Chapter, taskId?: string) => void;
  onOpenCalendarForChapter?: (chapter: Chapter) => void;
  onOpenSessionsForChapter?: (chapter: Chapter) => void;
  onAddChapterToRevision?: (chapter: Chapter) => Promise<void>;
  onOpenRevisionForChapter?: (chapter: Chapter, revisionId?: string) => void;
  questions?: QuestionRecord[];
  mistakes?: MistakeRecord[];
  testRecords?: TestRecord[];
  onOpenQuestionsForChapter?: (chapter: Chapter, questionId?: string) => void;
  onOpenMistakesForChapter?: (chapter: Chapter, mistakeId?: string) => void;
  onOpenTestsForChapter?: (chapter: Chapter, testId?: string) => void;
  onOpenIntegrationsForChapter?: (chapter: Chapter, tab?: 'overview' | 'drive' | 'calendar' | 'sheets' | 'notebooklm') => void;
}

const GROUPS = ['Learning', 'Practice', 'Assessment', 'Revision'] as const;

export function ChapterDetailDrawer({
  chapter,
  subject,
  sections,
  topics,
  onClose,
  onUpdateDetails,
  onToggleMilestone,
  onToggleGroupMilestones,
  onToggleNotesFlag,
  onCreateTopic,
  onUpdateTopic,
  onSwapTopics,
  onDeleteTopic,
  onDeleteChapter,
  onStartSession,
  onOpenSubjectProgress,
  resources = [],
  onOpenResource,
  onOpenAddResource,
  onUpdateResource,
  onOpenNotesLibraryForChapter,
  studioNotes = [],
  onOpenStudioForChapter,
  assistantThreads = [],
  onOpenAssistantForChapter,
  onUpdateSubject,
  tasks = [],
  scheduleEvents = [],
  studySessions = [],
  revisionItems = [],
  onQuickCreateTask,
  onToggleTaskComplete,
  onOpenTasksForChapter,
  onOpenCalendarForChapter,
  onOpenSessionsForChapter,
  onAddChapterToRevision,
  onOpenRevisionForChapter,
  questions = [],
  mistakes = [],
  testRecords = [],
  onOpenQuestionsForChapter,
  onOpenMistakesForChapter,
  onOpenTestsForChapter,
  onOpenIntegrationsForChapter,
}: ChapterDetailDrawerProps) {
  const [title, setTitle] = useState('');
  const [number, setNumber] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [category, setCategory] = useState('');
  const [editingNotesConfig, setEditingNotesConfig] = useState(false);
  const [customNotesFlags, setCustomNotesFlags] = useState<NotesFlagDefinition[]>([]);
  const [description, setDescription] = useState('');
  const [difficulty, setDifficulty] = useState<ChapterDifficulty>('Medium');
  const [priority, setPriority] = useState<ChapterPriority>('Normal');
  const [estimatedMinutes, setEstimatedMinutes] = useState('0');
  const [actualMinutes, setActualMinutes] = useState('0');
  const [targetDate, setTargetDate] = useState('');
  const [confidence, setConfidence] = useState(0);
  const [importance, setImportance] = useState(3);
  const [tagsText, setTagsText] = useState('');
  const [personalNotes, setPersonalNotes] = useState('');
  const [dirty, setDirty] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [addingTopic, setAddingTopic] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [editingTopicTitle, setEditingTopicTitle] = useState('');
  const [showArchivedTopics, setShowArchivedTopics] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const subjectSections = useMemo(
    () =>
      chapter
        ? sections
            .filter((s) => s.subjectId === chapter.subjectId && (!s.archived || s.id === chapter.sectionId))
            .sort((a, b) => a.order - b.order)
        : [],
    [sections, chapter]
  );

  const allChapterTopics = useMemo(
    () =>
      chapter
        ? topics.filter((t) => t.chapterId === chapter.id).sort((a, b) => a.order - b.order)
        : [],
    [topics, chapter]
  );

  const archivedTopicsCount = allChapterTopics.filter((t) => t.archived).length;
  const chapterTopics = useMemo(
    () => allChapterTopics.filter((t) => (showArchivedTopics ? true : !t.archived)),
    [allChapterTopics, showArchivedTopics]
  );

  const linkedResources = useMemo(
    () => (chapter ? getResourcesForChapter(resources, chapter.id) : []),
    [resources, chapter]
  );

  const chapterStudioNotes = useMemo(
    () => (chapter ? studioNotes.filter((n) => !n.archived && n.chapterId === chapter.id) : []),
    [studioNotes, chapter]
  );

  const chapterAssistantThreads = useMemo(
    () =>
      chapter
        ? assistantThreads.filter((t) => !t.archived && t.chapterId === chapter.id)
        : [],
    [assistantThreads, chapter]
  );

  const chapterTasks = useMemo(
    () => (chapter ? tasks.filter((t) => !t.archived && t.chapterId === chapter.id) : []),
    [tasks, chapter]
  );

  const chapterEvents = useMemo(
    () =>
      chapter
        ? scheduleEvents
            .filter((e) => !e.archived && e.chapterId === chapter.id)
            .sort((a, b) => a.date.localeCompare(b.date))
        : [],
    [scheduleEvents, chapter]
  );

  const chapterSessions = useMemo(
    () =>
      chapter
        ? studySessions
            .filter((s) => !s.archived && s.chapterId === chapter.id)
            .sort((a, b) => (b.endedAtIso || b.sessionDate).localeCompare(a.endedAtIso || a.sessionDate))
        : [],
    [studySessions, chapter]
  );

  const chapterRevisions = useMemo(
    () =>
      chapter
        ? revisionItems.filter((r) => r.status !== 'archived' && r.chapterId === chapter.id)
        : [],
    [revisionItems, chapter]
  );

  useEffect(() => {
    if (!chapter) return;
    setTitle(chapter.title);
    setNumber(chapter.number ?? '');
    setSectionId(chapter.sectionId ?? '');
    setCategory(chapter.category ?? '');
    setDescription(chapter.description ?? '');
    setDifficulty(chapter.difficulty);
    setPriority(chapter.priority);
    setEstimatedMinutes(String(chapter.estimatedMinutes ?? 0));
    setActualMinutes(String(chapter.actualMinutes ?? 0));
    setTargetDate(chapter.targetDate ?? '');
    setConfidence(chapter.confidence ?? 0);
    setImportance(chapter.importance ?? 3);
    setTagsText((chapter.tags ?? []).join(', '));
    setPersonalNotes(chapter.personalNotes ?? '');
    setDirty(false);
    setError(null);
    setNewTopicTitle('');
  }, [chapter?.id]);

  const requestClose = () => {
    if (dirty) {
      setConfirmDiscard(true);
    } else {
      onClose();
    }
  };

  useEffect(() => {
    if (!chapter) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chapter, dirty]);

  const activeNotesFlags = useMemo(
    () =>
      subject?.notesAvailabilityLabels?.length
        ? subject.notesAvailabilityLabels
        : NOTES_AVAILABILITY_FLAGS,
    [subject?.notesAvailabilityLabels]
  );

  const notesReadiness = useMemo(() => {
    if (!chapter) return { available: 0, total: activeNotesFlags.length };
    const total = activeNotesFlags.length;
    let available = 0;
    for (const flag of activeNotesFlags) {
      if (getChapterNotesFlag(chapter, flag.key)) available += 1;
    }
    return { available, total };
  }, [chapter, activeNotesFlags]);

  if (!chapter) return null;

  const progress = calculateChapterProgress(chapter, subject);

  const handleSaveNotesConfig = async () => {
    if (!subject || !onUpdateSubject) return;
    try {
      await onUpdateSubject(subject.id, { notesAvailabilityLabels: customNotesFlags });
      setEditingNotesConfig(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update subject notes availability.');
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Chapter title cannot be empty.');
      return;
    }
    setSavingDetails(true);
    try {
      await onUpdateDetails(chapter.id, {
        title: title.trim(),
        number: number.trim(),
        sectionId,
        category,
        description: description.trim(),
        difficulty,
        priority,
        estimatedMinutes: Number(estimatedMinutes) || 0,
        actualMinutes: Number(actualMinutes) || 0,
        targetDate,
        confidence,
        importance,
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        personalNotes,
      });
      setDirty(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleManualStatus = async (status: ChapterStatus) => {
    await onUpdateDetails(chapter.id, {
      status,
      statusManualOverride: true,
    });
  };

  const handleResetAutoStatus = async () => {
    await onUpdateDetails(chapter.id, {
      status: deriveAutoStatus(progress),
      statusManualOverride: false,
    });
  };

  const handleAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = newTopicTitle.trim();
    if (!t) return;
    setAddingTopic(true);
    try {
      await onCreateTopic(chapter, t, chapterTopics.length);
      setNewTopicTitle('');
    } finally {
      setAddingTopic(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Chapter: ${chapter.title}`}>
      <div
        className="fixed inset-0 bg-[#10100E]/60 backdrop-blur-[1px]"
        onClick={requestClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-2xl h-full bg-[#FCF9F4] dark:bg-[#191815] border-l border-[#DDD4C3] dark:border-[#2F2C27] shadow-2xl flex flex-col">
        {/* Sticky drawer header */}
        <div className="px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] flex items-center gap-2">
              {subject && (
                <span
                  className="w-2 h-2 rounded-sm shrink-0"
                  style={{ backgroundColor: subject.color }}
                  aria-hidden="true"
                />
              )}
              {subject && onOpenSubjectProgress ? (
                <button
                  type="button"
                  onClick={() => {
                    requestClose();
                    onOpenSubjectProgress(subject.id);
                  }}
                  className="hover:text-[#FF6A00] hover:underline transition-colors"
                >
                  {subject.name}
                </button>
              ) : (
                <span>{subject?.name ?? 'Subject'}</span>
              )}
              {chapter.category && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{chapter.category}</span>
                </>
              )}
              {dirty && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#FF6A00] font-semibold">
                    Unsaved edits
                  </span>
                </>
              )}
            </p>
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6] mt-0.5 truncate">
              {chapter.number ? `${chapter.number}. ` : ''}
              {chapter.title}
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onStartSession && (
              <button
                type="button"
                onClick={() => onStartSession(chapter)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 mr-1 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Start session
              </button>
            )}
            <button
              type="button"
              onClick={() => onUpdateDetails(chapter.id, { archived: !chapter.archived })}
              aria-label={chapter.archived ? 'Restore chapter' : 'Archive chapter'}
              title={chapter.archived ? 'Restore chapter' : 'Archive chapter'}
              className="p-2 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#FF6A00] dark:hover:text-[#FF6A00] rounded-lg"
            >
              {chapter.archived ? (
                <ArchiveRestore className="w-4 h-4" />
              ) : (
                <Archive className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete chapter"
              className="p-2 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#FF6A00] dark:hover:text-[#FF6A00] rounded-lg"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={requestClose}
              aria-label="Close chapter drawer"
              className="p-2 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
          {/* Transparent Progress Summary */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <h3 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  Learning Mastery Progress
                </h3>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
                  {progress.formulaText}
                </p>
              </div>
              <span className="font-display text-[28px] font-bold leading-none tabular-nums text-[#292723] dark:text-[#F5F0E6]">
                {progress.percentage}%
              </span>
            </div>

            <div className="w-full h-2 bg-[#EAE2D3] dark:bg-[#24221E] rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${progress.percentage}%`,
                  backgroundColor: subject?.color ?? '#FF6A00',
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['Not started', 'In progress', 'Completed', 'Needs review'] as ChapterStatus[]).map(
                  (st) => {
                    const active = chapter.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleManualStatus(st)}
                        className={`px-2.5 py-1 text-[13px] font-medium rounded-md border transition-colors ${
                          active
                            ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                            : 'bg-[#F5F0E6] dark:bg-[#10100E] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#292723] dark:hover:border-[#F5F0E6]'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  }
                )}
              </div>

              {chapter.statusManualOverride && (
                <button
                  type="button"
                  onClick={handleResetAutoStatus}
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-[#FF6A00] dark:text-[#FF6A00] hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  Manually set · Return to auto
                </button>
              )}
            </div>
          </section>

          {/* Independent Notes Availability (Separate from mastery) */}
          <section className="pt-6 border-t border-[#DDD4C3] dark:border-[#2F2C27] space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                    Notes Availability (Separate from mastery)
                  </h3>
                  {subject && onUpdateSubject && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomNotesFlags(
                          subject.notesAvailabilityLabels?.length
                            ? [...subject.notesAvailabilityLabels]
                            : [...NOTES_AVAILABILITY_FLAGS]
                        );
                        setEditingNotesConfig(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#FF6A00] hover:underline px-2 py-0.5 bg-[#FF6A00]/10 rounded-full transition-colors"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit for Subject
                    </button>
                  )}
                </div>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                  These independent checklists never count toward learning completion percentage.
                </p>
              </div>
              <span className="text-[13px] font-semibold tabular-nums text-[#292723] dark:text-[#F5F0E6] whitespace-nowrap">
                {notesReadiness.available}/{notesReadiness.total} ready
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeNotesFlags.map((flag) => {
                const checked = getChapterNotesFlag(chapter, flag.key);
                return (
                  <button
                    key={flag.key}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => onToggleNotesFlag(chapter, flag.key as NotesFlagKey, !checked)}
                    className={`flex items-start gap-3 px-3.5 py-2.5 rounded-lg border text-left transition-colors ${
                      checked
                        ? 'border-[#FF6A00] bg-[#FF6A00]/10 dark:border-[#FF6A00] dark:bg-[#FF6A00]/15'
                        : 'border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#292723] dark:hover:border-[#F5F0E6]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center border shrink-0 ${
                        checked
                          ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                          : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27]'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <span className="block text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                        {flag.label}
                      </span>
                      {flag.description && (
                        <span className="block text-[13px] text-[#665F54] dark:text-[#A9A193] leading-snug">
                          {flag.description}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Edit Notes Availability Modal */}
          {editingNotesConfig && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4" role="dialog" aria-modal="true">
              <div className="w-full max-w-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl overflow-hidden p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3">
                  <h3 className="font-display text-[18px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                    Customize Notes Availability for {subject?.name ?? 'Subject'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingNotesConfig(false)}
                    className="p-1 text-[#665F54] hover:text-[#292723] dark:text-[#A9A193]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
                  {customNotesFlags.map((flag, idx) => (
                    <div key={flag.key || idx} className="p-3 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={flag.label}
                          onChange={(e) => {
                            const next = [...customNotesFlags];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setCustomNotesFlags(next);
                          }}
                          placeholder="Checkbox label"
                          className="flex-1 px-3 py-1.5 text-[13px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setCustomNotesFlags(customNotesFlags.filter((_, i) => i !== idx));
                          }}
                          className="px-2.5 py-1.5 text-[12px] font-medium text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 rounded-lg"
                        >
                          Remove
                        </button>
                      </div>
                      <input
                        type="text"
                        value={flag.description}
                        onChange={(e) => {
                          const next = [...customNotesFlags];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setCustomNotesFlags(next);
                        }}
                        placeholder="Description (optional)"
                        className="w-full px-3 py-1.5 text-[13px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                      />
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() => {
                      const newKey = `custom_${Date.now()}`;
                      setCustomNotesFlags([
                        ...customNotesFlags,
                        { key: newKey as any, label: 'New Checkbox', shortLabel: 'Custom', description: '' },
                      ]);
                    }}
                    className="w-full py-2.5 text-[13px] font-medium text-[#FF6A00] border border-dashed border-[#FF6A00]/50 hover:bg-[#FF6A00]/10 rounded-xl transition-colors"
                  >
                    + Add Checkbox
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
                  <button
                    type="button"
                    onClick={() => setEditingNotesConfig(false)}
                    className="px-4 py-2 text-[14px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveNotesConfig}
                    className="px-5 py-2 text-[14px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
                  >
                    Save for this Subject
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Linked Notes Library & Resources */}
          {(onOpenAddResource || onOpenResource || onOpenStudioForChapter || linkedResources.length > 0 || chapterStudioNotes.length > 0) && (
            <section className="pt-6 border-t border-[#DDD4C3] dark:border-[#2F2C27] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                    Linked Notes &amp; Resources ({linkedResources.length + chapterStudioNotes.length})
                  </h3>
                  <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                    Notes Studio documents, uploaded files, links, and summaries attached to this chapter.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenNotesLibraryForChapter && (
                    <button
                      type="button"
                      onClick={() => {
                        requestClose();
                        onOpenNotesLibraryForChapter(chapter);
                      }}
                      className="text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] hover:underline whitespace-nowrap"
                    >
                      Open in Library
                    </button>
                  )}
                  {onOpenStudioForChapter && (
                    <button
                      type="button"
                      onClick={() => {
                        requestClose();
                        onOpenStudioForChapter(chapter);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg whitespace-nowrap"
                    >
                      <PenTool className="w-3.5 h-3.5 text-[#FF6A00]" />
                      Notes Studio
                    </button>
                  )}
                  {onOpenAddResource && (
                    <button
                      type="button"
                      onClick={() => onOpenAddResource(chapter)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Resource
                    </button>
                  )}
                </div>
              </div>

              {onOpenAssistantForChapter && (
                <div className="space-y-2 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#FF6A00]" />
                      AI Study Assistant
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        requestClose();
                        onOpenAssistantForChapter(chapter, { mode: 'chat' });
                      }}
                      className="text-[12px] font-semibold text-[#FF6A00] hover:underline"
                    >
                      Open Chat
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['explain', 'Explain'],
                        ['summarise', 'Summarise'],
                        ['flashcards', 'Flashcards'],
                        ['quizzes', 'Quiz'],
                        ['answer_review', 'Review Answer'],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          requestClose();
                          onOpenAssistantForChapter(chapter, { mode: m });
                        }}
                        className="rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] px-2.5 py-1 text-[12px] font-medium hover:border-[#FF6A00]"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {chapterAssistantThreads.length > 0 && (
                    <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] pt-1">
                      {chapterAssistantThreads.slice(0, 4).map((th) => (
                        <li key={th.id}>
                          <button
                            type="button"
                            onClick={() => {
                              requestClose();
                              onOpenAssistantForChapter(chapter, { threadId: th.id });
                            }}
                            className="w-full py-1.5 flex items-center justify-between gap-2 text-left hover:text-[#FF6A00]"
                          >
                            <span className="text-[13px] font-medium truncate">{th.title}</span>
                            <span className="text-[11px] text-[#665F54] dark:text-[#A9A193] shrink-0">
                              {th.lastGrounding
                                ? getGroundingLabel(th.lastGrounding).label
                                : 'Saved'}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {chapterStudioNotes.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[12px] font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
                    Notes Studio Documents ({chapterStudioNotes.length})
                  </p>
                  <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl overflow-hidden bg-[#F5F0E6]/40 dark:bg-[#10100E]/40">
                    {chapterStudioNotes.map((sn) => (
                      <li key={sn.id}>
                        <button
                          type="button"
                          onClick={() => {
                            requestClose();
                            onOpenStudioForChapter?.(chapter, sn.id);
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#EAE2D3]/60 dark:hover:bg-[#24221E]/60"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <PenTool className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />
                            <span className="text-[14px] font-semibold truncate">{sn.title}</span>
                          </span>
                          <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] shrink-0 tabular-nums">
                            {sn.status === 'final' ? 'Final' : 'Draft'} · v{sn.version}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {linkedResources.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] px-4 py-5 text-center">
                  <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                    No resources linked to this chapter yet. Attach a PDF, Google Drive link, NotebookLM note, or written summary.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl overflow-hidden bg-[#F5F0E6]/40 dark:bg-[#10100E]/40">
                  {linkedResources.map((res) => {
                    const typeDef = RESOURCE_TYPE_DEFINITIONS.find((d) => d.value === res.resourceType);
                    return (
                      <li key={res.id} className="px-3.5 py-3 flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenResource?.(res)}
                            className="flex items-start gap-2.5 min-w-0 flex-1 text-left group"
                          >
                            <FileText className="w-4 h-4 text-[#FF6A00] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <span className="block text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6] group-hover:text-[#FF6A00] truncate">
                                {res.title}
                              </span>
                              <span className="block text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                                {typeDef?.label ?? res.resourceType} · v{res.version}
                                {res.tags.length > 0 ? ` · ${res.tags.slice(0, 3).join(', ')}` : ''}
                              </span>
                            </div>
                          </button>
                          {res.url && (
                            <a
                              href={res.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${res.title}`}
                              className="p-1.5 text-[#665F54] hover:text-[#FF6A00] rounded-lg shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                        {onUpdateResource && (
                          <div className="flex flex-wrap items-center gap-3 pl-6 text-[12px]">
                            {(
                              [
                                ['softCopy', 'Soft', res.softCopy],
                                ['hardCopy', 'Hard', res.hardCopy],
                                ['reviewed', 'Reviewed', res.reviewed],
                                ['printed', 'Printed', res.printed],
                              ] as const
                            ).map(([key, label, active]) => (
                              <button
                                key={key}
                                type="button"
                                role="checkbox"
                                aria-checked={active}
                                onClick={() => onUpdateResource(res.id, { [key]: !active })}
                                className="inline-flex items-center gap-1.5 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                              >
                                <span
                                  className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                                    active
                                      ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                      : 'bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27]'
                                  }`}
                                >
                                  {active && <Check className="w-2.5 h-2.5" />}
                                </span>
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {onOpenIntegrationsForChapter && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 px-3.5 py-2.5 text-[12px]">
                  <span className="text-[#665F54] dark:text-[#A9A193]">
                    {linkedResources.filter((r) => r.resourceType === 'notebooklm').length > 0
                      ? `${linkedResources.filter((r) => r.resourceType === 'notebooklm').length} NotebookLM link${linkedResources.filter((r) => r.resourceType === 'notebooklm').length === 1 ? '' : 's'} attached`
                      : 'Attach a manual NotebookLM URL or sync this chapter'}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        requestClose();
                        onOpenIntegrationsForChapter(chapter, 'notebooklm');
                      }}
                      className="font-semibold text-[#FF6A00] hover:underline"
                    >
                      NotebookLM Bridge
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        requestClose();
                        onOpenIntegrationsForChapter(chapter, 'calendar');
                      }}
                      className="font-medium text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00]"
                    >
                      Calendar Sync
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Tasks, Schedule & Study Sessions */}
          {(onQuickCreateTask || onOpenTasksForChapter || onOpenCalendarForChapter || onOpenSessionsForChapter) && (
            <section className="pt-6 border-t border-[#DDD4C3] dark:border-[#2F2C27] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                    Tasks, Schedule &amp; Focus Sessions
                  </h3>
                  <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                    {chapterTasks.filter((t) => t.status !== 'completed').length} open tasks ·{' '}
                    {chapterEvents.length} scheduled item{chapterEvents.length === 1 ? '' : 's'} ·{' '}
                    {chapterSessions.length} logged session{chapterSessions.length === 1 ? '' : 's'} ({formatMinutes(chapter.actualMinutes ?? 0)})
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold">
                  {onOpenTasksForChapter && (
                    <button
                      type="button"
                      onClick={() => {
                        requestClose();
                        onOpenTasksForChapter(chapter);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                    >
                      <CheckSquare className="w-3.5 h-3.5 text-[#FF6A00]" />
                      Tasks
                    </button>
                  )}
                  {onOpenCalendarForChapter && (
                    <button
                      type="button"
                      onClick={() => {
                        requestClose();
                        onOpenCalendarForChapter(chapter);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                    >
                      <Calendar className="w-3.5 h-3.5 text-[#FF6A00]" />
                      Calendar
                    </button>
                  )}
                  {onOpenSessionsForChapter && (
                    <button
                      type="button"
                      onClick={() => {
                        requestClose();
                        onOpenSessionsForChapter(chapter);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                    >
                      <Timer className="w-3.5 h-3.5 text-[#FF6A00]" />
                      Pomodoro
                    </button>
                  )}
                </div>
              </div>

              {onQuickCreateTask && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const trimmed = newTaskTitle.trim();
                    if (!trimmed) return;
                    setAddingTask(true);
                    try {
                      await onQuickCreateTask(chapter, trimmed);
                      setNewTaskTitle('');
                    } finally {
                      setAddingTask(false);
                    }
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    maxLength={160}
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Quick-add a task linked to this chapter…"
                    className="flex-1 min-w-0 px-3 py-1.5 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
                  />
                  <button
                    type="submit"
                    disabled={addingTask || !newTaskTitle.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg disabled:opacity-40 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Task
                  </button>
                </form>
              )}

              {chapterTasks.length > 0 && (
                <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl overflow-hidden bg-[#F5F0E6]/40 dark:bg-[#10100E]/40">
                  {chapterTasks.slice(0, 5).map((tk) => (
                    <li key={tk.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {onToggleTaskComplete && (
                          <button
                            type="button"
                            onClick={() => onToggleTaskComplete(tk)}
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              tk.status === 'completed'
                                ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                : 'bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27]'
                            }`}
                          >
                            {tk.status === 'completed' && <Check className="w-3 h-3" />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            requestClose();
                            onOpenTasksForChapter?.(chapter, tk.id);
                          }}
                          className={`text-[13px] font-medium truncate text-left hover:text-[#FF6A00] ${
                            tk.status === 'completed' ? 'line-through opacity-60' : ''
                          }`}
                        >
                          {tk.title}
                        </button>
                      </div>
                      <span className="text-[11px] text-[#665F54] dark:text-[#A9A193] shrink-0">
                        {tk.dueDate ? formatShortDate(tk.dueDate) : tk.priority}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {chapterEvents.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {chapterEvents.slice(0, 4).map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        requestClose();
                        onOpenCalendarForChapter?.(chapter);
                      }}
                      className="text-[12px] px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] hover:border-[#FF6A00]"
                    >
                      {ev.title} · {formatShortDate(ev.date)}
                    </button>
                  ))}
                </div>
              )}

              {(onAddChapterToRevision || onOpenRevisionForChapter) && (
                <div className="rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193] flex items-center gap-1.5">
                      <RotateCcw className="w-3.5 h-3.5 text-[#FF6A00]" />
                      Spaced Revision ({chapterRevisions.length})
                    </p>
                    <div className="flex items-center gap-2">
                      {onAddChapterToRevision && chapterRevisions.length === 0 && (
                        <button
                          type="button"
                          onClick={() => onAddChapterToRevision(chapter)}
                          className="text-[12px] font-semibold px-2.5 py-1 rounded-lg bg-[#FF6A00] text-[#292723]"
                        >
                          + Add to Spaced Revision
                        </button>
                      )}
                      {onOpenRevisionForChapter && (
                        <button
                          type="button"
                          onClick={() => {
                            requestClose();
                            onOpenRevisionForChapter(chapter, chapterRevisions[0]?.id);
                          }}
                          className="text-[12px] font-semibold text-[#FF6A00] hover:underline"
                        >
                          Open Revision Centre
                        </button>
                      )}
                    </div>
                  </div>
                  {chapterRevisions.length > 0 && (
                    <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                      {chapterRevisions.map((rev) => {
                        const prio = computeRevisionPriority(rev, {
                          todayKey: getLocalDateKey(),
                          chapter,
                        });
                        return (
                          <li key={rev.id} className="py-1.5 flex items-center justify-between gap-2 text-[12px]">
                            <button
                              type="button"
                              onClick={() => {
                                requestClose();
                                onOpenRevisionForChapter?.(chapter, rev.id);
                              }}
                              className="text-left min-w-0 flex-1 hover:text-[#FF6A00]"
                            >
                              <span className="font-semibold block truncate">
                                Due {formatShortDate(rev.dueDate)} · {prio.level} ({prio.score}/100)
                              </span>
                              <span className="text-[#665F54] dark:text-[#A9A193] block truncate">
                                {formatIntervalsSummary(rev.intervals)} · {prio.explanation}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {(onOpenQuestionsForChapter || onOpenMistakesForChapter || onOpenTestsForChapter) && (() => {
                const chQuestions = questions.filter((q) => !q.archived && q.chapterId === chapter.id);
                const chMistakes = mistakes.filter((m) => !m.archived && m.chapterId === chapter.id);
                const chTests = testRecords.filter((t) => !t.archived && t.chapterIds.includes(chapter.id));
                return (
                  <div className="rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                      <p className="font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
                        Practice &amp; Assessment
                      </p>
                      <div className="flex flex-wrap items-center gap-3 font-semibold text-[#FF6A00]">
                        {onOpenQuestionsForChapter && (
                          <button
                            type="button"
                            onClick={() => {
                              requestClose();
                              onOpenQuestionsForChapter(chapter);
                            }}
                            className="inline-flex items-center gap-1 hover:underline tabular-nums"
                          >
                            <HelpCircle className="w-3.5 h-3.5" />
                            {chQuestions.length} Qs
                          </button>
                        )}
                        {onOpenMistakesForChapter && (
                          <button
                            type="button"
                            onClick={() => {
                              requestClose();
                              onOpenMistakesForChapter(chapter);
                            }}
                            className="inline-flex items-center gap-1 hover:underline tabular-nums"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {chMistakes.length} mistakes
                          </button>
                        )}
                        {onOpenTestsForChapter && (
                          <button
                            type="button"
                            onClick={() => {
                              requestClose();
                              onOpenTestsForChapter(chapter);
                            }}
                            className="inline-flex items-center gap-1 hover:underline tabular-nums"
                          >
                            <Target className="w-3.5 h-3.5" />
                            {chTests.length} tests
                          </button>
                        )}
                      </div>
                    </div>
                    {(chQuestions.length > 0 || chMistakes.length > 0 || chTests.length > 0) && (
                      <div className="space-y-1.5 text-[12px]">
                        {chMistakes.slice(0, 2).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              requestClose();
                              onOpenMistakesForChapter?.(chapter, m.id);
                            }}
                            className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3]/70 dark:border-[#2F2C27] hover:border-[#FF6A00]"
                          >
                            <span className="truncate font-medium">Mistake: {m.title}</span>
                            <span className="text-[#665F54] dark:text-[#A9A193] shrink-0">{getMistakeCategoryLabel(m.category)}</span>
                          </button>
                        ))}
                        {chTests.slice(0, 2).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              requestClose();
                              onOpenTestsForChapter?.(chapter, t.id);
                            }}
                            className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3]/70 dark:border-[#2F2C27] hover:border-[#FF6A00]"
                          >
                            <span className="truncate font-medium">Test: {t.name}</span>
                            <span className="text-[#FF6A00] font-semibold tabular-nums shrink-0">
                              {t.percentage !== null ? `${t.percentage}%` : t.date}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>
          )}

          {/* Independent 14-item Learning Checklist */}
          <section className="pt-6 border-t border-[#DDD4C3] dark:border-[#2F2C27] space-y-4">
            <h3 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
              Chapter Completion Checklist
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {GROUPS.map((group) => {
                const items = MILESTONE_DEFINITIONS.filter((m) => m.group === group);
                const allChecked = items.length > 0 && items.every((m) => chapter.checklist?.[m.key] === true);
                return (
                  <div key={group} className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
                        {group}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          const keys = items.map((m) => m.key);
                          onToggleGroupMilestones(chapter, subject, keys, !allChecked);
                        }}
                        className="text-[11px] font-medium text-[#FF6A00] hover:underline px-1 py-0.5 rounded transition-colors"
                      >
                        {allChecked ? 'Uncheck all' : 'Tick all'}
                      </button>
                    </div>
                    <div className="space-y-1">
                      {items.map((m) => {
                        const checked = chapter.checklist?.[m.key] === true;
                        const label = getMilestoneLabel(subject, m.key);
                        const countsInFormula =
                          !subject || subject.enabledMilestones.includes(m.key);
                        return (
                          <button
                            key={m.key}
                            type="button"
                            role="checkbox"
                            aria-checked={checked}
                            onClick={() => onToggleMilestone(chapter, subject, m.key, !checked)}
                            className="w-full flex items-start gap-2.5 py-1.5 px-1.5 -mx-1.5 rounded-md hover:bg-[#EAE2D3]/60 dark:hover:bg-[#24221E]/60 text-left transition-colors"
                          >
                            <span
                              className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                                checked
                                  ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                  : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27]'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                            <span className="min-w-0">
                              <span
                                className={`block text-[13px] leading-snug ${
                                  checked
                                    ? 'text-[#292723] dark:text-[#F5F0E6] font-medium'
                                    : 'text-[#292723] dark:text-[#F5F0E6]'
                                }`}
                              >
                                {label}
                              </span>
                              {!countsInFormula && (
                                <span className="block text-[13px] text-[#665F54]/80 dark:text-[#A9A193]/80">
                                  Excluded from % formula
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Subtopics Checklist with Edit, Reorder, Archive, Delete */}
          <section className="pt-6 border-t border-[#DDD4C3] dark:border-[#2F2C27] space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                Topics & Subtopics
              </h3>
              <div className="flex items-center gap-3 text-[13px]">
                {archivedTopicsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowArchivedTopics((v) => !v)}
                    className="text-[#FF6A00] hover:underline font-medium"
                  >
                    {showArchivedTopics ? 'Hide archived' : `Show archived (${archivedTopicsCount})`}
                  </button>
                )}
                <span className="tabular-nums text-[#665F54] dark:text-[#A9A193]">
                  {allChapterTopics.filter((t) => !t.archived && t.completed).length}/
                  {allChapterTopics.filter((t) => !t.archived).length}
                </span>
              </div>
            </div>

            <form onSubmit={handleAddTopic} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={160}
                value={newTopicTitle}
                onChange={(e) => setNewTopicTitle(e.target.value)}
                placeholder="Add a topic or subtopic…"
                className="flex-1 min-w-0 px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
              />
              <button
                type="submit"
                disabled={addingTopic || !newTopicTitle.trim()}
                className="inline-flex items-center gap-1 px-3 py-2 text-[15px] font-medium text-[#F5F0E6] bg-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] rounded-lg hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </form>

            {chapterTopics.length === 0 ? (
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                Break this chapter into smaller topics to study step by step.
              </p>
            ) : (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {chapterTopics.map((topic, idx) => {
                  const isEditing = editingTopicId === topic.id;
                  return (
                    <li
                      key={topic.id}
                      className={`flex items-center justify-between gap-2 py-2 ${
                        topic.archived ? 'opacity-60' : ''
                      }`}
                    >
                      {isEditing ? (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const trimmed = editingTopicTitle.trim();
                            if (!trimmed) return;
                            await onUpdateTopic(topic.id, { title: trimmed });
                            setEditingTopicId(null);
                            setEditingTopicTitle('');
                          }}
                          className="flex items-center gap-2 flex-1 min-w-0"
                        >
                          <input
                            type="text"
                            autoFocus
                            maxLength={160}
                            value={editingTopicTitle}
                            onChange={(e) => setEditingTopicTitle(e.target.value)}
                            className="flex-1 min-w-0 px-2.5 py-1 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#FF6A00] rounded-lg"
                          />
                          <button
                            type="submit"
                            className="px-2.5 py-1 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTopicId(null)}
                            className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onUpdateTopic(topic.id, { completed: !topic.completed })}
                            className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                          >
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                topic.completed
                                  ? 'bg-[#292723] border-[#292723] text-[#F5F0E6] dark:bg-[#F5F0E6] dark:border-[#F5F0E6] dark:text-[#292723]'
                                  : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27]'
                              }`}
                            >
                              {topic.completed && <Check className="w-3 h-3" />}
                            </span>
                            <span
                              className={`text-[15px] truncate ${
                                topic.completed
                                  ? 'line-through text-[#665F54] dark:text-[#A9A193]'
                                  : 'text-[#292723] dark:text-[#F5F0E6]'
                              }`}
                            >
                              {topic.title}
                              {topic.archived ? ' (archived)' : ''}
                            </span>
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {onSwapTopics && !showArchivedTopics && (
                              <>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => onSwapTopics(topic, chapterTopics[idx - 1])}
                                  aria-label={`Move ${topic.title} up`}
                                  className="p-1 text-[#665F54]/80 hover:text-[#292723] dark:hover:text-[#F5F0E6] disabled:opacity-25"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === chapterTopics.length - 1}
                                  onClick={() => onSwapTopics(topic, chapterTopics[idx + 1])}
                                  aria-label={`Move ${topic.title} down`}
                                  className="p-1 text-[#665F54]/80 hover:text-[#292723] dark:hover:text-[#F5F0E6] disabled:opacity-25"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTopicId(topic.id);
                                setEditingTopicTitle(topic.title);
                              }}
                              aria-label={`Rename topic ${topic.title}`}
                              className="p-1 text-[#665F54]/80 hover:text-[#FF6A00]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateTopic(topic.id, { archived: !topic.archived })
                              }
                              aria-label={topic.archived ? `Restore topic ${topic.title}` : `Archive topic ${topic.title}`}
                              className="p-1 text-[#665F54]/80 hover:text-[#FF6A00]"
                            >
                              {topic.archived ? (
                                <ArchiveRestore className="w-3.5 h-3.5" />
                              ) : (
                                <Archive className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTopic(topic.id)}
                              aria-label={`Delete topic ${topic.title}`}
                              className="p-1 text-[#665F54]/80 dark:text-[#A9A193]/80 hover:text-[#FF6A00]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Editable Chapter Metadata & Personal Notes */}
          <form
            onSubmit={handleSaveDetails}
            className="pt-6 border-t border-[#DDD4C3] dark:border-[#2F2C27] space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                Chapter Details & Notes
              </h3>
              <button
                type="submit"
                disabled={savingDetails || !dirty}
                className="px-4 py-1.5 text-[13px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg disabled:opacity-40 whitespace-nowrap"
              >
                {savingDetails ? 'Saving…' : dirty ? 'Save Details' : 'Saved'}
              </button>
            </div>

            {error && (
              <div className="px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-lg">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Number
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={number}
                  onChange={(e) => {
                    setNumber(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>
            </div>

            {(subjectSections.length > 0 || (subject && subject.categories.length > 0)) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {subject && subject.categories.length > 0 && (
                  <div>
                    <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                      Sub-subject category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => {
                        setCategory(e.target.value);
                        setDirty(true);
                      }}
                      className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                    >
                      <option value="">None</option>
                      {subject.categories.map((cat) => (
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
                      Section / Unit
                    </label>
                    <select
                      value={sectionId}
                      onChange={(e) => {
                        setSectionId(e.target.value);
                        setDirty(true);
                      }}
                      className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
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

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => {
                    setDifficulty(e.target.value as ChapterDifficulty);
                    setDirty(true);
                  }}
                  className="w-full px-2.5 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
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
                  onChange={(e) => {
                    setPriority(e.target.value as ChapterPriority);
                    setDirty(true);
                  }}
                  className="w-full px-2.5 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                >
                  <option value="Low">Low</option>
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Confidence (1–5)
                </label>
                <select
                  value={confidence}
                  onChange={(e) => {
                    setConfidence(Number(e.target.value));
                    setDirty(true);
                  }}
                  className="w-full px-2.5 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
                >
                  <option value={0}>Unrated</option>
                  <option value={1}>1 — Very weak</option>
                  <option value={2}>2 — Weak</option>
                  <option value={3}>3 — Moderate</option>
                  <option value={4}>4 — Good</option>
                  <option value={5}>5 — Strong</option>
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Importance (1–5)
                </label>
                <select
                  value={importance}
                  onChange={(e) => {
                    setImportance(Number(e.target.value));
                    setDirty(true);
                  }}
                  className="w-full px-2.5 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Target date
                </label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => {
                    setTargetDate(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Est. minutes
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={estimatedMinutes}
                  onChange={(e) => {
                    setEstimatedMinutes(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Actual minutes
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  value={actualMinutes}
                  onChange={(e) => {
                    setActualMinutes(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                maxLength={400}
                value={tagsText}
                onChange={(e) => {
                  setTagsText(e.target.value);
                  setDirty(true);
                }}
                placeholder="e.g. high-weightage, formula-heavy"
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                Description
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setDirty(true);
                }}
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                Personal study notes
              </label>
              <textarea
                rows={5}
                maxLength={8000}
                value={personalNotes}
                onChange={(e) => {
                  setPersonalNotes(e.target.value);
                  setDirty(true);
                }}
                placeholder="Key takeaways, formulas to remember, doubts to ask teacher…"
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg leading-relaxed"
              />
            </div>

            <div className="pt-4 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
              <span>Created: {formatTimestamp(chapter.createdAt)}</span>
              <span>Updated: {formatTimestamp(chapter.updatedAt)}</span>
              {chapter.lastOpenedAt && (
                <span>Last opened: {formatTimestamp(chapter.lastOpenedAt)}</span>
              )}
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard unsaved changes?"
        description="You have unsaved edits in chapter details. Closing now will discard those edits."
        confirmLabel="Discard"
        destructive
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          setDirty(false);
          onClose();
        }}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Delete chapter?"
        description={`Permanently delete "${chapter.title}" and its subtopics?`}
        confirmLabel="Delete Chapter"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          await onDeleteChapter(chapter);
          onClose();
        }}
      />
    </div>
  );
}
