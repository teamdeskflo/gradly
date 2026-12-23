import { useMemo } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  FileText,
  FolderOpen,
  GraduationCap,
  PenTool,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Timer,
} from 'lucide-react';
import {
  type Chapter,
  type ResourceFolder,
  type ResourceRecord,
  type ResourceType,
  type Subject,
} from '../types/kmax';
import type { StudioNoteRecord } from '../types/notesStudio';
import { getGroundingLabel, type AssistantThreadRecord } from '../types/assistant';
import type {
  ScheduleEventRecord,
  StudySessionRecord,
  StudyTaskRecord,
} from '../types/planning';
import type { RevisionItemRecord } from '../types/revision';
import type {
  MistakeRecord,
  QuestionCollection,
  QuestionRecord,
  TestRecord,
} from '../types/assessment';
import { computeTestStats, getMistakeCategoryLabel } from '../lib/assessmentMath';
import { getRevisionBucket, sortRevisionItemsByPriority } from '../lib/revisionMath';
import { formatShortDate, getLocalDateKey } from '../lib/planningMath';
import {
  calculateChapterProgress,
  calculateResourceStats,
  calculateSubjectStats,
  formatMinutes,
  getNotesReadiness,
  getResourcesForChapter,
} from '../lib/calculations';
import type { AppPageId, RouteQuery, SubjectWorkspaceTab } from '../lib/router';
import { Breadcrumbs } from './Breadcrumbs';
import { ResourcesLibraryPanel } from './ResourcesLibraryPanel';

interface SubjectWorkspaceViewProps {
  subject: Subject;
  subjects: Subject[];
  chapters: Chapter[];
  folders: ResourceFolder[];
  resources: ResourceRecord[];
  studioNotes?: StudioNoteRecord[];
  assistantThreads?: AssistantThreadRecord[];
  tasks?: StudyTaskRecord[];
  scheduleEvents?: ScheduleEventRecord[];
  studySessions?: StudySessionRecord[];
  revisionItems?: RevisionItemRecord[];
  questions?: QuestionRecord[];
  collections?: QuestionCollection[];
  mistakes?: MistakeRecord[];
  testRecords?: TestRecord[];
  activeTab: SubjectWorkspaceTab;
  onChangeTab: (tab: SubjectWorkspaceTab) => void;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onStartSession: (chapter: Chapter) => void;
  onStartTaskSession?: (task: StudyTaskRecord) => void;
  onOpenQuickAddChapter: (subjectId: string) => void;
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

const TABS: { id: SubjectWorkspaceTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'syllabus', label: 'Syllabus & Chapters' },
  { id: 'notes', label: 'Notes' },
  { id: 'resources', label: 'Resources' },
  { id: 'practice', label: 'Practice & Questions' },
  { id: 'revision', label: 'Revision' },
  { id: 'tests', label: 'Tests & Marks' },
  { id: 'analytics', label: 'Analytics' },
];

export function SubjectWorkspaceView({
  subject,
  subjects,
  chapters,
  folders,
  resources,
  studioNotes = [],
  assistantThreads = [],
  tasks = [],
  scheduleEvents = [],
  studySessions = [],
  revisionItems = [],
  questions = [],
  collections = [],
  mistakes = [],
  testRecords = [],
  activeTab,
  onChangeTab,
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onStartSession,
  onStartTaskSession,
  onOpenQuickAddChapter,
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
}: SubjectWorkspaceViewProps) {
  const subjStats = useMemo(
    () => calculateSubjectStats(subject, chapters),
    [subject, chapters]
  );
  const resStats = useMemo(
    () => calculateResourceStats(resources, subject.id),
    [resources, subject.id]
  );
  const activeChapters = useMemo(
    () =>
      chapters
        .filter((c) => c.subjectId === subject.id && !c.archived)
        .sort((a, b) => a.order - b.order),
    [chapters, subject.id]
  );
  const totalMinutes = useMemo(
    () => activeChapters.reduce((acc, c) => acc + (c.actualMinutes ?? 0), 0),
    [activeChapters]
  );
  const weakChapters = useMemo(
    () => activeChapters.filter((c) => c.status === 'Needs review' || (c.confidence > 0 && c.confidence <= 2)),
    [activeChapters]
  );
  const recentResources = useMemo(
    () =>
      resources
        .filter((r) => r.subjectId === subject.id && !r.archived)
        .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))
        .slice(0, 6),
    [resources, subject.id]
  );

  const subjectStudioNotes = useMemo(
    () =>
      studioNotes
        .filter((n) => n.subjectId === subject.id && !n.archived)
        .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '')),
    [studioNotes, subject.id]
  );

  const subjectThreads = useMemo(
    () => assistantThreads.filter((t) => !t.archived && t.subjectId === subject.id),
    [assistantThreads, subject.id]
  );

  const subjectTasks = useMemo(
    () => tasks.filter((t) => !t.archived && t.subjectId === subject.id),
    [tasks, subject.id]
  );

  const subjectOpenTasks = useMemo(
    () => subjectTasks.filter((t) => t.status !== 'completed'),
    [subjectTasks]
  );

  const subjectTests = useMemo(
    () =>
      scheduleEvents
        .filter((e) => !e.archived && e.subjectId === subject.id && e.kind === 'test_exam')
        .sort((a, b) => a.date.localeCompare(b.date)),
    [scheduleEvents, subject.id]
  );

  const subjectSchedule = useMemo(
    () =>
      scheduleEvents
        .filter((e) => !e.archived && e.subjectId === subject.id)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [scheduleEvents, subject.id]
  );

  const subjectSessions = useMemo(
    () =>
      studySessions
        .filter((s) => !s.archived && s.subjectId === subject.id)
        .sort((a, b) => (b.endedAtIso || b.sessionDate).localeCompare(a.endedAtIso || a.sessionDate)),
    [studySessions, subject.id]
  );

  const subjectSessionMinutes = useMemo(
    () => subjectSessions.reduce((acc, s) => acc + s.durationMinutes, 0),
    [subjectSessions]
  );

  const subjectQuestions = useMemo(
    () => questions.filter((q) => !q.archived && q.subjectId === subject.id),
    [questions, subject.id]
  );

  const subjectIncorrectQuestions = useMemo(
    () => subjectQuestions.filter((q) => q.lastResult === 'incorrect'),
    [subjectQuestions]
  );

  const subjectCollections = useMemo(
    () => collections.filter((c) => !c.archived && c.subjectId === subject.id),
    [collections, subject.id]
  );

  const subjectMistakes = useMemo(
    () => mistakes.filter((m) => !m.archived && m.subjectId === subject.id),
    [mistakes, subject.id]
  );

  const subjectOpenMistakes = useMemo(
    () => subjectMistakes.filter((m) => m.status !== 'resolved'),
    [subjectMistakes]
  );

  const subjectTestRecords = useMemo(
    () =>
      testRecords
        .filter((t) => !t.archived && (t.subjectId === subject.id || t.subjectIds.includes(subject.id)))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [testRecords, subject.id]
  );

  const subjectTestStats = useMemo(
    () => computeTestStats(subjectTestRecords, subjects),
    [subjectTestRecords, subjects]
  );

  const todayKey = getLocalDateKey();
  const subjectRevisions = useMemo(() => {
    const chapterMap = new Map(chapters.map((c) => [c.id, c]));
    return sortRevisionItemsByPriority(
      revisionItems.filter((r) => r.subjectId === subject.id && r.status !== 'archived'),
      { todayKey, chapterMap }
    );
  }, [revisionItems, subject.id, chapters, todayKey]);

  const subjectDueRevisions = useMemo(
    () =>
      subjectRevisions.filter(({ item }) => {
        const b = getRevisionBucket(item, todayKey);
        return b === 'overdue' || b === 'due_today';
      }),
    [subjectRevisions, todayKey]
  );

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigateRoute('home') },
          { label: 'Subjects', href: '#/subjects', onClick: () => onNavigateRoute('subjects') },
          { label: subject.name },
        ]}
        onBack={onBack}
      />

      {/* Subject Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          <span
            className="w-4 h-10 rounded-md shrink-0 mt-1"
            style={{ backgroundColor: subject.color }}
          />
          <div>
            <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
              {subject.name}
            </h1>
            <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
              {subjStats.chapterCount} active chapters · {subjStats.averageProgress}% mastery · {resStats.total} resources · {formatMinutes(totalMinutes)} studied
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateRoute('ai', { subject: subject.id })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
          >
            <Sparkles className="w-4 h-4 text-[#FF6A00]" />
            Ask AI ({subjectThreads.length})
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('notesStudio', { subject: subject.id })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
          >
            <PenTool className="w-4 h-4 text-[#FF6A00]" />
            Notes Studio ({subjectStudioNotes.length})
          </button>
          <button
            type="button"
            onClick={() => onOpenAddResource({ subjectId: subject.id })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
          >
            <Plus className="w-4 h-4 text-[#FF6A00]" />
            Add Resource
          </button>
          <button
            type="button"
            onClick={() => onOpenQuickAddChapter(subject.id)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add Chapter
          </button>
        </div>
      </div>

      {/* Section 6 Workspace Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#DDD4C3] dark:border-[#2F2C27]">
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              className={`px-3.5 py-2.5 text-[14px] font-semibold whitespace-nowrap border-b-2 transition-colors ${
                active
                  ? 'border-[#FF6A00] text-[#292723] dark:text-[#F5F0E6]'
                  : 'border-transparent text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => onChangeTab('syllabus')}
              className="text-left rounded-2xl p-5 bg-[#FF6A00] text-[#292723]"
            >
              <p className="text-[13px] font-semibold">Mastery</p>
              <p className="font-display text-3xl font-bold tabular-nums mt-2">
                {subjStats.averageProgress}%
              </p>
              <p className="text-[12px] mt-1">{subjStats.completedCount} of {subjStats.chapterCount} completed</p>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('syllabus')}
              className="text-left rounded-2xl p-5 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <p className="text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">In Progress</p>
              <p className="font-display text-3xl font-bold tabular-nums mt-2">
                {subjStats.inProgressCount}
              </p>
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-1">
                {subjStats.needsReviewCount} flagged review
              </p>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('resources')}
              className="text-left rounded-2xl p-5 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <p className="text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">Library Resources</p>
              <p className="font-display text-3xl font-bold tabular-nums mt-2">
                {resStats.total}
              </p>
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-1">
                {resStats.reviewedCount} reviewed · {resStats.printedCount} printed
              </p>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('notes')}
              className="text-left rounded-2xl p-5 bg-[#292723] dark:bg-[#191815] text-[#F5F0E6] border border-[#292723] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <p className="text-[13px] font-medium text-[#A9A193]">Notes Readiness</p>
              <p className="font-display text-3xl font-bold tabular-nums mt-2">
                {subjStats.allSixNotesCount}/{subjStats.chapterCount}
              </p>
              <p className="text-[12px] text-[#A9A193] mt-1">
                Soft: {subjStats.softCopyCount} · Hard: {subjStats.hardCopyCount}
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-[18px] font-semibold">Recent Resources</h2>
                <button
                  type="button"
                  onClick={() => onChangeTab('resources')}
                  className="text-[13px] font-semibold text-[#FF6A00] hover:underline"
                >
                  Open Resources
                </button>
              </div>
              {recentResources.length === 0 ? (
                <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] py-4">
                  No resources linked to {subject.name} yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                  {recentResources.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => onOpenResource(r)}
                        className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:text-[#FF6A00]"
                      >
                        <span className="truncate font-medium flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />
                          {r.title}
                        </span>
                        <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] font-display tabular-nums shrink-0">
                          v{r.version}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-[18px] font-semibold">Needs Review / Weak</h2>
                <button
                  type="button"
                  onClick={() => onChangeTab('revision')}
                  className="text-[13px] font-semibold text-[#FF6A00] hover:underline"
                >
                  View Queue
                </button>
              </div>
              {weakChapters.length === 0 ? (
                <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] py-4">
                  No chapters currently flagged as weak or needing review.
                </p>
              ) : (
                <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                  {weakChapters.slice(0, 6).map((ch) => (
                    <li key={ch.id} className="py-2.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenChapter(ch)}
                        className="text-left font-medium hover:text-[#FF6A00] truncate"
                      >
                        {ch.number ? `${ch.number}. ` : ''}
                        {ch.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartSession(ch)}
                        className="p-1.5 rounded-lg text-[#FF6A00] hover:bg-[#FF6A00]/15"
                        aria-label={`Start session for ${ch.title}`}
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-[17px] font-bold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#FF6A00]" />
                  AI Study Assistant for {subject.name}
                </h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                  {subjectThreads.length} saved chat{subjectThreads.length === 1 ? '' : 's'} linked to this subject.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateRoute('ai', { subject: subject.id, mode: 'study_plans' })}
                  className="px-3 py-1.5 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg hover:border-[#FF6A00]"
                >
                  Study Plan
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('ai', { subject: subject.id, mode: 'quizzes' })}
                  className="px-3 py-1.5 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
                >
                  Quiz Me
                </button>
              </div>
            </div>
            {subjectThreads.length > 0 && (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {subjectThreads.slice(0, 4).map((th) => (
                  <li key={th.id}>
                    <button
                      type="button"
                      onClick={() => onNavigateRoute('ai', { threadId: th.id })}
                      className="w-full py-2 flex items-center justify-between gap-2 text-left hover:text-[#FF6A00]"
                    >
                      <span className="text-[14px] font-medium truncate">{th.title}</span>
                      <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] shrink-0">
                        {th.lastGrounding ? getGroundingLabel(th.lastGrounding).label : 'Saved'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Subject Tasks, Schedule & Focus Sessions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[17px] font-bold flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-[#FF6A00]" />
                  Open Tasks ({subjectOpenTasks.length})
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('tasks', { subject: subject.id })}
                  className="text-[13px] font-semibold text-[#FF6A00] hover:underline"
                >
                  Open Tasks
                </button>
              </div>
              {subjectOpenTasks.length === 0 ? (
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                  No open tasks linked to {subject.name}.
                </p>
              ) : (
                <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                  {subjectOpenTasks.slice(0, 5).map((tk) => (
                    <li key={tk.id} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('tasks', { subject: subject.id, taskId: tk.id })}
                        className="min-w-0 flex-1 text-left hover:text-[#FF6A00]"
                      >
                        <p className="text-[14px] font-medium truncate">{tk.title}</p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                          {tk.priority}
                          {tk.dueDate ? ` · Due ${formatShortDate(tk.dueDate)}` : ''}
                        </p>
                      </button>
                      {onStartTaskSession && (
                        <button
                          type="button"
                          onClick={() => onStartTaskSession(tk)}
                          aria-label={`Start focus timer for ${tk.title}`}
                          className="p-1.5 rounded-lg text-[#FF6A00] hover:bg-[#FF6A00]/15 shrink-0"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[17px] font-bold flex items-center gap-2">
                  <Timer className="w-4 h-4 text-[#FF6A00]" />
                  Schedule &amp; Study Sessions
                </h2>
                <div className="flex items-center gap-3 text-[13px] font-semibold">
                  <button
                    type="button"
                    onClick={() => onNavigateRoute('calendar', { subject: subject.id })}
                    className="text-[#FF6A00] hover:underline"
                  >
                    Calendar
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateRoute('sessions', { subject: subject.id })}
                    className="text-[#FF6A00] hover:underline"
                  >
                    Timer ({formatMinutes(subjectSessionMinutes || totalMinutes)})
                  </button>
                </div>
              </div>
              {subjectSchedule.length === 0 && subjectSessions.length === 0 ? (
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                  Schedule timetable blocks, tests, or log Pomodoro focus sessions for {subject.name}.
                </p>
              ) : (
                <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                  {subjectSchedule.slice(0, 3).map((ev) => (
                    <li key={ev.id} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateRoute('calendar', {
                            subject: subject.id,
                            date: ev.date,
                            eventId: ev.id,
                          })
                        }
                        className="min-w-0 flex-1 text-left hover:text-[#FF6A00]"
                      >
                        <p className="text-[14px] font-medium truncate">{ev.title}</p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                          {formatShortDate(ev.date)} {ev.startTime ? `· ${ev.startTime}` : ''}
                        </p>
                      </button>
                    </li>
                  ))}
                  {subjectSessions.slice(0, 2).map((sess) => (
                    <li key={sess.id} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('sessions', { subject: subject.id })}
                        className="min-w-0 flex-1 text-left hover:text-[#FF6A00]"
                      >
                        <p className="text-[14px] font-medium truncate">
                          {sess.durationMinutes}m {sess.mode} session
                        </p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                          {formatShortDate(sess.sessionDate)}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Tab 2: Syllabus & Chapters */}
      {activeTab === 'syllabus' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-[14px] text-[#665F54] dark:text-[#A9A193]">
              Click any chapter to manage milestones, notes readiness, topics, and linked resources.
            </p>
            <button
              type="button"
              onClick={() => onNavigateRoute('syllabus', { subject: subject.id })}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#FF6A00] hover:underline"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Open full Syllabus &amp; CSV Import
            </button>
          </div>
          {activeChapters.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
              <BookOpen className="w-6 h-6 text-[#FF6A00] mx-auto" />
              <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                No chapters in {subject.name} yet.
              </p>
              <button
                type="button"
                onClick={() => onOpenQuickAddChapter(subject.id)}
                className="px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
              >
                Add First Chapter
              </button>
            </div>
          ) : (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {activeChapters.map((ch) => {
                const prog = calculateChapterProgress(ch, subject);
                const readiness = getNotesReadiness(ch);
                const linkedCount = getResourcesForChapter(resources, ch.id).length;
                return (
                  <div
                    key={ch.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#EAE2D3]/40 dark:hover:bg-[#24221E]/40"
                  >
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenChapter(ch)}
                        className="font-semibold text-[15px] text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] text-left"
                      >
                        {ch.number ? `${ch.number}. ` : ''}
                        {ch.title}
                      </button>
                      <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
                        {ch.status} · Notes {readiness.available}/{readiness.total} · {linkedCount} resource{linkedCount === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-display font-bold tabular-nums text-[15px]">
                        {prog.percentage}%
                      </span>
                      <button
                        type="button"
                        onClick={() => onStartSession(ch)}
                        className="p-1.5 rounded-lg text-[#FF6A00] hover:bg-[#FF6A00]/15"
                        aria-label={`Start session for ${ch.title}`}
                      >
                        <Play className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Notes (Notes Studio drafts + filtered note document types for this subject) */}
      {activeTab === 'notes' && (
        <div className="space-y-5">
          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-[17px] font-bold">
                  Notes Studio Documents ({subjectStudioNotes.length})
                </h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                  A4-formatted study notes, revision sheets, and AI-assisted drafts for {subject.name}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateRoute('ai', { subject: subject.id, mode: 'summarise' })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#FF6A00]" />
                  Summarise with AI
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('notesStudio', { subject: subject.id })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg whitespace-nowrap"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  Open Notes Studio
                </button>
              </div>
            </div>
            {subjectStudioNotes.length === 0 ? (
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                No Notes Studio drafts for {subject.name} yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {subjectStudioNotes.map((sn) => (
                  <li key={sn.id}>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateRoute('notesStudio', { subject: subject.id, noteId: sn.id })
                      }
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:text-[#FF6A00]"
                    >
                      <span className="font-medium truncate flex items-center gap-2">
                        <PenTool className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />
                        {sn.title}
                      </span>
                      <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums shrink-0">
                        {sn.status === 'final' ? 'Final' : 'Draft'} · v{sn.version}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <ResourcesLibraryPanel
            subjects={subjects}
            chapters={chapters}
            folders={folders}
            resources={resources}
            scopedSubjectId={subject.id}
            notesOnlyMode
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
        </div>
      )}

      {/* Tab 4: Resources (all resource types for this subject) */}
      {activeTab === 'resources' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
            <span className="text-[#665F54] dark:text-[#A9A193]">
              <strong className="text-[#292723] dark:text-[#F5F0E6]">
                {resources.filter((r) => !r.archived && r.subjectId === subject.id && r.resourceType === 'notebooklm').length}
              </strong>{' '}
              NotebookLM link{resources.filter((r) => !r.archived && r.subjectId === subject.id && r.resourceType === 'notebooklm').length === 1 ? '' : 's'} · Google Drive, Calendar &amp; Sheets available in Integrations
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateRoute('integrations', { tab: 'notebooklm', subject: subject.id })}
                className="font-semibold text-[#FF6A00] hover:underline"
              >
                NotebookLM Bridge
              </button>
              <button
                type="button"
                onClick={() => onNavigateRoute('integrations', { tab: 'sheets', subject: subject.id })}
                className="font-medium text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00]"
              >
                Export to Sheets
              </button>
              <button
                type="button"
                onClick={() => onNavigateRoute('settings')}
                className="font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00]"
              >
                Templates
              </button>
            </div>
          </div>
          <ResourcesLibraryPanel
            subjects={subjects}
            chapters={chapters}
            folders={folders}
            resources={resources}
            scopedSubjectId={subject.id}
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
        </div>
      )}

      {/* Tab 5: Practice & Questions (real Question Bank + Mistake Notebook + AI tools) */}
      {activeTab === 'practice' && (
        <div className="space-y-4">
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[20px] font-semibold">
                  Question Bank &amp; Mistakes · {subject.name}
                </h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
                  {subjectQuestions.length} questions · {subjectCollections.length} collections · {subjectIncorrectQuestions.length} incorrect · {subjectOpenMistakes.length} open mistakes
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateRoute('questions', { subject: subject.id })}
                  className="px-3.5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
                >
                  Open Questions
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('questions', { subject: subject.id, tab: 'quiz' })}
                  className="px-3.5 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
                >
                  Start Quiz
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('mistakes', { subject: subject.id })}
                  className="px-3.5 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
                >
                  Mistake Notebook
                </button>
              </div>
            </div>

            {subjectQuestions.length > 0 && (
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl overflow-hidden bg-[#F5F0E6]/40 dark:bg-[#10100E]/40">
                {subjectQuestions.slice(0, 6).map((q) => (
                  <li key={q.id}>
                    <button
                      type="button"
                      onClick={() => onNavigateRoute('questions', { subject: subject.id, questionId: q.id })}
                      className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#EAE2D3]/60 dark:hover:bg-[#24221E]/60"
                    >
                      <span className="text-[14px] font-medium truncate">{q.questionText}</span>
                      <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] shrink-0 tabular-nums">
                        {q.difficulty} · {q.lastResult || 'unattempted'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {subjectOpenMistakes.length > 0 && (
              <div className="space-y-2 pt-1">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-[#665F54] dark:text-[#A9A193]">
                  Open Mistakes ({subjectOpenMistakes.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {subjectOpenMistakes.slice(0, 4).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onNavigateRoute('mistakes', { subject: subject.id, mistakeId: m.id })}
                      className="text-left px-3.5 py-2.5 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] hover:border-[#FF6A00]"
                    >
                      <p className="text-[13px] font-semibold truncate">{m.title}</p>
                      <p className="text-[11px] text-[#665F54] dark:text-[#A9A193] truncate">
                        {getMistakeCategoryLabel(m.category)} · {m.status}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-[20px] font-semibold">AI Practice &amp; Active Recall</h2>
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] mt-1">
                Generate quizzes, flashcards, checklists, or written answer feedback grounded in your {subject.name} notes and chapters.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { mode: 'quizzes', title: 'Generate MCQ Quiz', desc: 'Interactive 5-question check with explanations.' },
                { mode: 'flashcards', title: 'Build Flashcards', desc: 'Front/back active recall cards you can flip and shuffle.' },
                { mode: 'answer_review', title: 'Review My Answer', desc: 'Paste your written answer for rubric feedback.' },
              ].map((card) => (
                <button
                  key={card.mode}
                  type="button"
                  onClick={() => onNavigateRoute('ai', { subject: subject.id, mode: card.mode })}
                  className="text-left rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] p-4 hover:border-[#FF6A00] transition-colors"
                >
                  <Sparkles className="w-4 h-4 text-[#FF6A00] mb-2" />
                  <p className="font-display text-[15px] font-bold">{card.title}</p>
                  <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-1">{card.desc}</p>
                </button>
              ))}
            </div>
          </div>
          {subjectThreads.filter((t) => ['quizzes', 'flashcards', 'answer_review'].includes(t.mode)).length > 0 && (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
              <h3 className="font-display text-[16px] font-bold mb-2">Recent Practice Sessions</h3>
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {subjectThreads
                  .filter((t) => ['quizzes', 'flashcards', 'answer_review'].includes(t.mode))
                  .slice(0, 5)
                  .map((th) => (
                    <li key={th.id}>
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('ai', { threadId: th.id })}
                        className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:text-[#FF6A00]"
                      >
                        <span className="font-medium truncate">{th.title}</span>
                        <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] shrink-0">
                          {th.messageCount} msgs
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Tab 7: Tests & Marks (connected to Test Records + Calendar Tests & Test Prep tasks) */}
      {activeTab === 'tests' && (
        <div className="space-y-5">
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[19px] font-semibold flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-[#FF6A00]" />
                Tests &amp; Marks for {subject.name} ({subjectTestRecords.length + subjectTests.length})
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
                {subjectTestStats.scoredTests} recorded scores
                {subjectTestStats.averagePct !== null ? ` · ${subjectTestStats.averagePct}% avg` : ''}
                {subjectTestStats.highestPct !== null ? ` · Best ${subjectTestStats.highestPct}%` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigateRoute('tests', { subject: subject.id })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                Open Tests &amp; Marks
              </button>
              <button
                type="button"
                onClick={() => onNavigateRoute('calendar', { subject: subject.id })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
              >
                <Calendar className="w-3.5 h-3.5 text-[#FF6A00]" />
                Schedule Test
              </button>
              <button
                type="button"
                onClick={() => onNavigateRoute('tasks', { subject: subject.id })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
              >
                <CheckSquare className="w-3.5 h-3.5 text-[#FF6A00]" />
                Add Test Prep Task
              </button>
            </div>
          </div>

          {subjectTestRecords.length > 0 && (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {subjectTestRecords.map((t) => (
                <div key={t.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onNavigateRoute('tests', { subject: subject.id, testId: t.id })}
                      className="font-semibold text-[15px] hover:text-[#FF6A00] text-left"
                    >
                      {t.name}
                    </button>
                    <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 tabular-nums">
                      {formatShortDate(t.date)} · {t.testType.replace(/_/g, ' ')}
                      {t.weakTopics.length > 0 ? ` · Weak: ${t.weakTopics.slice(0, 3).join(', ')}` : ''}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {t.marksObtained !== null && t.percentage !== null ? (
                      <span className="font-display text-[17px] font-bold text-[#FF6A00] tabular-nums">
                        {t.marksObtained}/{t.maxMarks} ({t.percentage}%)
                      </span>
                    ) : (
                      <span className="text-[12px] font-semibold text-[#665F54] dark:text-[#A9A193]">
                        Pending score
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {subjectTests.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-8 text-center space-y-2">
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193]">
                No tests or exams scheduled for {subject.name} yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigateRoute('calendar', { subject: subject.id })}
                className="px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
              >
                Schedule First Test in Calendar
              </button>
            </div>
          ) : (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {subjectTests.map((ev) => (
                <div key={ev.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateRoute('calendar', {
                            subject: subject.id,
                            date: ev.date,
                            eventId: ev.id,
                          })
                        }
                        className="font-semibold text-[15px] hover:text-[#FF6A00] text-left"
                      >
                        {ev.title}
                      </button>
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#EAE2D3] dark:bg-[#24221E] capitalize">
                        {ev.status}
                      </span>
                    </div>
                    <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                      {formatShortDate(ev.date)}
                      {ev.startTime ? ` · ${ev.startTime}` : ''}
                      {ev.syllabusScope ? ` · Syllabus: ${ev.syllabusScope}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {ev.scoreObtained !== null && ev.scoreMax ? (
                      <span className="font-display text-[17px] font-bold text-[#FF6A00] tabular-nums">
                        {ev.scoreObtained} / {ev.scoreMax} (
                        {Math.round((ev.scoreObtained / ev.scoreMax) * 100)}%)
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateRoute('calendar', {
                            subject: subject.id,
                            date: ev.date,
                            eventId: ev.id,
                          })
                        }
                        className="text-[12px] font-semibold text-[#FF6A00] hover:underline"
                      >
                        Add score / edit
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {subjectTasks.filter((t) => t.category === 'test_prep').length > 0 && (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-2">
              <h3 className="font-display text-[16px] font-bold">Test Prep Tasks</h3>
              <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {subjectTasks
                  .filter((t) => t.category === 'test_prep')
                  .map((t) => (
                    <li key={t.id} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('tasks', { subject: subject.id, taskId: t.id })}
                        className={`text-left font-medium hover:text-[#FF6A00] ${
                          t.status === 'completed' ? 'line-through opacity-60' : ''
                        }`}
                      >
                        {t.title}
                      </button>
                      <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                        {t.dueDate ? formatShortDate(t.dueDate) : t.status}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {activeTab === 'revision' && (
        <div className="space-y-5">
          {/* Subject Spaced-Revision Schedule */}
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[18px] font-semibold flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-[#FF6A00]" />
                  Spaced Revision Schedule ({subjectRevisions.length})
                </h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                  {subjectDueRevisions.length} due today or overdue · Ranked with explained priority
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateRoute('revision', { subject: subject.id })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl shrink-0"
              >
                Open in Revision Centre
              </button>
            </div>

            {subjectRevisions.length === 0 ? (
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                No spaced-revision items scheduled for {subject.name} yet.
              </p>
            ) : (
              <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {subjectRevisions.map(({ item, priority }) => (
                  <div
                    key={item.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigateRoute('revision', {
                              subject: subject.id,
                              revisionId: item.id,
                            })
                          }
                          className="font-semibold text-[15px] hover:text-[#FF6A00] text-left"
                        >
                          {item.title}
                        </button>
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#EAE2D3] dark:bg-[#24221E] tabular-nums">
                          {priority.level} · {priority.score}/100
                        </span>
                        {priority.overdueDays > 0 && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-600 text-white">
                            Overdue ({priority.overdueDays}d)
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                        Due {formatShortDate(item.dueDate)} · Conf {item.currentConfidence > 0 ? `${item.currentConfidence}/5` : 'Unrated'} · {priority.explanation}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateRoute('revision', {
                          subject: subject.id,
                          revisionId: item.id,
                        })
                      }
                      className="px-3 py-1.5 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg shrink-0"
                    >
                      Revise / Reschedule
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[18px] font-semibold mb-1">Flagged Review Queue</h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                Chapters currently flagged as Needs review or low confidence (1–2/5).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateRoute('ai', { subject: subject.id, mode: 'revision_suggestions' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl shrink-0"
            >
              <Sparkles className="w-4 h-4 text-[#FF6A00]" />
              Get AI Revision Suggestions
            </button>
          </div>
          {weakChapters.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-8 text-center text-[14px] text-[#665F54] dark:text-[#A9A193]">
              Nothing in the review queue for {subject.name}.
            </div>
          ) : (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {weakChapters.map((ch) => (
                <div key={ch.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenChapter(ch)}
                    className="font-semibold hover:text-[#FF6A00] text-left"
                  >
                    {ch.number ? `${ch.number}. ` : ''}
                    {ch.title}
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateRoute('ai', {
                          subject: subject.id,
                          chapter: ch.id,
                          mode: 'summarise',
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#FF6A00]" />
                      Ask AI
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartSession(ch)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Revise
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 8: Analytics (real live counts) */}
      {activeTab === 'analytics' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">Status Breakdown</p>
            <dl className="mt-3 space-y-1.5 text-[14px] tabular-nums">
              <div className="flex justify-between"><dt>Completed</dt><dd className="font-bold">{subjStats.completedCount}</dd></div>
              <div className="flex justify-between"><dt>In progress</dt><dd className="font-bold">{subjStats.inProgressCount}</dd></div>
              <div className="flex justify-between"><dt>Needs review</dt><dd className="font-bold">{subjStats.needsReviewCount}</dd></div>
              <div className="flex justify-between"><dt>Not started</dt><dd className="font-bold">{subjStats.notStartedCount}</dd></div>
            </dl>
          </div>
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">Chapter Notes Flags</p>
            <dl className="mt-3 space-y-1.5 text-[14px] tabular-nums">
              <div className="flex justify-between"><dt>Soft-copy</dt><dd className="font-bold">{subjStats.softCopyCount}</dd></div>
              <div className="flex justify-between"><dt>Hard-copy</dt><dd className="font-bold">{subjStats.hardCopyCount}</dd></div>
              <div className="flex justify-between"><dt>Textbook PDF</dt><dd className="font-bold">{subjStats.textbookPdfCount}</dd></div>
              <div className="flex justify-between"><dt>Question bank</dt><dd className="font-bold">{subjStats.questionBankCount}</dd></div>
              <div className="flex justify-between"><dt>Handwritten</dt><dd className="font-bold">{subjStats.handwrittenCount}</dd></div>
              <div className="flex justify-between"><dt>Printable</dt><dd className="font-bold">{subjStats.printableCount}</dd></div>
            </dl>
          </div>
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">Library Coverage</p>
            <dl className="mt-3 space-y-1.5 text-[14px] tabular-nums">
              <div className="flex justify-between"><dt>Active resources</dt><dd className="font-bold">{resStats.total}</dd></div>
              <div className="flex justify-between"><dt>Reviewed</dt><dd className="font-bold">{resStats.reviewedCount}</dd></div>
              <div className="flex justify-between"><dt>Printed</dt><dd className="font-bold">{resStats.printedCount}</dd></div>
              <div className="flex justify-between"><dt>Chapters linked</dt><dd className="font-bold">{resStats.linkedChaptersCount}</dd></div>
              <div className="flex justify-between"><dt>Chapter time</dt><dd className="font-bold">{formatMinutes(totalMinutes)}</dd></div>
            </dl>
          </div>
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">Planning &amp; Sessions</p>
            <dl className="mt-3 space-y-1.5 text-[14px] tabular-nums">
              <div className="flex justify-between"><dt>Tasks completed</dt><dd className="font-bold">{subjectTasks.filter((t) => t.status === 'completed').length}/{subjectTasks.length}</dd></div>
              <div className="flex justify-between"><dt>Scheduled tests</dt><dd className="font-bold">{subjectTests.length}</dd></div>
              <div className="flex justify-between"><dt>Focus sessions</dt><dd className="font-bold">{subjectSessions.length}</dd></div>
              <div className="flex justify-between"><dt>Session minutes</dt><dd className="font-bold">{formatMinutes(subjectSessionMinutes)}</dd></div>
            </dl>
          </div>
          <div className="sm:col-span-2 lg:col-span-4 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
            <button type="button" onClick={() => onNavigateRoute('questions', { subject: subject.id })} className="text-left hover:text-[#FF6A00]">
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Questions</p>
              <p className="font-display text-[22px] font-bold">{subjectQuestions.length}</p>
            </button>
            <button type="button" onClick={() => onNavigateRoute('questions', { subject: subject.id, tab: 'incorrect' })} className="text-left hover:text-[#FF6A00]">
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Incorrect queue</p>
              <p className="font-display text-[22px] font-bold">{subjectIncorrectQuestions.length}</p>
            </button>
            <button type="button" onClick={() => onNavigateRoute('mistakes', { subject: subject.id })} className="text-left hover:text-[#FF6A00]">
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Open mistakes</p>
              <p className="font-display text-[22px] font-bold">{subjectOpenMistakes.length}</p>
            </button>
            <button type="button" onClick={() => onNavigateRoute('tests', { subject: subject.id })} className="text-left hover:text-[#FF6A00]">
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Test avg</p>
              <p className="font-display text-[22px] font-bold">{subjectTestStats.averagePct !== null ? `${subjectTestStats.averagePct}%` : '—'}</p>
            </button>
          </div>
          <div className="sm:col-span-2 lg:col-span-4 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-[#292723] dark:text-[#F5F0E6]">Looking for full workspace analytics?</h4>
              <p className="text-xs text-[#665F54] dark:text-[#A9A193] mt-0.5">Open Analytics for the overview bento and detailed report with filters, CSV export, and print view.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateRoute('analytics')}
              className="px-4 py-2 rounded-xl bg-[#FF6A00] text-[#292723] text-xs font-semibold hover:bg-[#e55f00] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Open Analytics
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
