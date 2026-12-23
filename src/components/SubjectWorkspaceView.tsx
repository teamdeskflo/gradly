import { useMemo } from 'react';
import {
  BookOpen,
  FileText,
  FolderOpen,
  PenTool,
  Play,
  Plus,
  Sparkles,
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
  activeTab: SubjectWorkspaceTab;
  onChangeTab: (tab: SubjectWorkspaceTab) => void;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onStartSession: (chapter: Chapter) => void;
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
  activeTab,
  onChangeTab,
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onStartSession,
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
      )}

      {/* Tab 5: Practice & Questions (AI-powered practice tools) */}
      {activeTab === 'practice' && (
        <div className="space-y-4">
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-[20px] font-semibold">Practice &amp; Active Recall</h2>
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

      {/* Tab 7: Tests & Marks (honest placeholder) */}
      {activeTab === 'tests' && (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-2">
          <h2 className="font-display text-[20px] font-semibold">Tests &amp; Marks</h2>
          <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] max-w-md mx-auto">
            Formal score tracking connects in Stage 4 (Assessment). Meanwhile, you can store past papers inside Resources or get AI feedback on practice answers.
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-2">
            <button
              type="button"
              onClick={() => onNavigateRoute('ai', { subject: subject.id, mode: 'answer_review' })}
              className="px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
            >
              Review Practice Answer
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('resources')}
              className="px-4 py-2 text-[14px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
            >
              Go to Resources
            </button>
          </div>
        </div>
      )}

      {activeTab === 'revision' && (
        <div className="space-y-4">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl shrink-0"
            >
              <Sparkles className="w-4 h-4" />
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
              <div className="flex justify-between"><dt>Time logged</dt><dd className="font-bold">{formatMinutes(totalMinutes)}</dd></div>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
