import { useMemo, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import type { Chapter, NavSectionId, NotesFlagKey, Subject } from '../types/kmax';
import { getNotesAvailability } from '../lib/calculations';
import { Breadcrumbs } from './Breadcrumbs';

interface StagePlaceholderViewProps {
  sectionId: NavSectionId;
  subjects: Subject[];
  chapters: Chapter[];
  onOpenChapter: (chapter: Chapter) => void;
  onToggleNotesFlag: (
    chapter: Chapter,
    field: NotesFlagKey,
    value: boolean
  ) => Promise<void>;
  onNavigate: (section: NavSectionId) => void;
  onBack?: () => void;
}

const STAGE_DETAILS: Record<
  string,
  { title: string; stage: number; summary: string; items: string[]; requirement?: string }
> = {
  notes: {
    title: 'Notes & Library',
    stage: 2,
    summary:
      'File uploads, URL resources, PDF/image previews, multi-chapter links, and duplicate detection will be built in Stage 2. Below is your live Stage 1 soft-copy and hard-copy notes coverage across all chapters.',
    items: [
      'Central searchable resource library with 16 resource types',
      'File upload/download and PDF/image previews',
      'External link management (never claims a URL is an uploaded file)',
      'Duplicate link detection and CSV import/export',
    ],
  },
  tasks: {
    title: 'Tasks',
    stage: 3,
    summary: 'Task management with subject links, task types, filters, recurrence, bulk actions, and completion history is scheduled for Stage 3.',
    items: [
      'Create, edit, duplicate, skip, reschedule, and delete tasks',
      'Filter by subject, date, priority, and status',
      'Overdue task visibility without shaming language',
      'Copy unfinished tasks to future dates instead of deleting them',
    ],
  },
  planner: {
    title: 'Daily Planner',
    stage: 3,
    summary: 'Daily study targets, planned sessions, breaks, actual study time, and daily reflection prompts are scheduled for Stage 3.',
    items: [
      'Daily target and available study hours',
      'Planned blocks paired with task completion',
      'Focus timer with pause exclusion and manual session logging',
      'End-of-day reflection questions saved per date',
    ],
  },
  timetable: {
    title: 'Timetable',
    stage: 3,
    summary: 'Editable recurring study blocks, break blocks, subject colour labels, and linked tasks/chapters are scheduled for Stage 3.',
    items: [
      'Day and week editable study block grid',
      'Recurring rules with exception handling',
      'Subject colour coding and break blocks',
      'Time-zone-safe date handling',
    ],
  },
  calendar: {
    title: 'Calendar',
    stage: 3,
    summary: 'Unified Day, Week, and Month views showing timetable blocks, task deadlines, revision events, and exams are scheduled for Stage 3.',
    items: [
      'Month, week, and day views',
      'Tests, task deadlines, and revision schedules together',
      'Optional Google Calendar sync only after real OAuth setup',
    ],
  },
  revision: {
    title: 'Revision Centre',
    stage: 3,
    summary: 'A configurable spaced-revision engine (defaulting to +1, +3, +7, +14 days) with confidence tracking and transparent prioritisation is scheduled for Stage 3.',
    items: [
      'Due today, overdue, upcoming, and completed queues',
      'Before/after revision confidence ratings',
      'Explainable priority scoring (overdue age, confidence, exam proximity)',
      'Snooze and reschedule without erasing missed revisions',
    ],
  },
  tests: {
    title: 'Tests & Exams',
    stage: 4,
    summary: 'Test records, normalized percentage marks, weak-topic tagging, and mistake tracking are scheduled for Stage 4.',
    items: [
      'Subject tests, chapter tests, mocks, and school exams',
      'Automatic percentage normalization across different maximum marks',
      'Paper attachments and weak-topic summaries',
    ],
  },
  questions: {
    title: 'Practice & Question Bank',
    stage: 4,
    summary: 'Personal question bank, timed practice, random chapter quizzes, and dedicated mistake notebook are scheduled for Stage 4.',
    items: [
      'Save and tag your own questions, sources, and solutions',
      'Incorrect questions and reattempt queues',
      'Mistake notebook categorized by concept, memory, calculation, and timing',
    ],
  },
  analytics: {
    title: 'Analytics',
    stage: 4,
    summary: 'Dedicated academic charts driven exclusively by real study sessions, tests, revisions, and syllabus records are scheduled for Stage 4.',
    items: [
      'Syllabus, milestone, and notes availability charts',
      'Planned vs. actual study time by day, week, and subject',
      'Normalized score trends and mistake category breakdowns',
      'Printable report and CSV export',
    ],
  },
  ai: {
    title: 'AI Study Assistant',
    stage: 5,
    summary: 'Secure server-side Gemini integration via Express (/api/*) is scheduled for Stage 5. No AI calls or fake chat responses are active yet.',
    items: [
      '13 study modes (explain, simplify, summarize, flashcards, quiz, mock test, answer check)',
      'Source-grounded labels distinguishing selected notes from general explanations',
      'Chat history with delete controls and explicit confirmation before saving notes',
    ],
    requirement:
      'Stage 5 will configure server-side GEMINI_API_KEY calls via server.ts so API keys are never exposed in browser code.',
  },
  notesStudio: {
    title: 'Notes Studio',
    stage: 2,
    summary:
      'Dedicated rich-text study notes editor with chapter links, markdown/formula blocks, and print-ready formatting is scheduled for Stage 2.',
    items: [
      'Structured chapter-linked notes editor with autosave',
      'Tag notes as handwritten summaries, exam sheets, or revision notes',
      'Clean printable export directly tied to chapter availability flags',
    ],
  },
  sessions: {
    title: 'Study Sessions',
    stage: 3,
    summary:
      'Full session history, Pomodoro/deep-focus timer logs, pause tracking, and manual study session entry are scheduled for Stage 3. You can already start a live timer from any chapter today.',
    items: [
      'Log, edit, and filter completed study sessions by subject and chapter',
      'Breakdowns of planned vs. actual focus minutes',
      'Streak and consistency metrics powered by real saved sessions',
    ],
  },
  mistakes: {
    title: 'Mistake Notebook',
    stage: 4,
    summary:
      'Dedicated mistake tracker linked to tests, practice questions, and chapters is scheduled for Stage 4.',
    items: [
      'Log mistakes categorized by concept, memory, calculation, and timing',
      'Reattempt queues and correction checklists',
      'Weak-chapter rollups connected back to your syllabus',
    ],
  },
  integrations: {
    title: 'Resources & Integrations',
    stage: 5,
    summary: 'NotebookLM link manager and optional Google Drive, Calendar, and Sheets OAuth integrations are scheduled for Stage 5. Nothing is connected yet.',
    items: [
      'NotebookLM link manager per subject and chapter (saved URL shortcuts)',
      'Optional Google Drive, Calendar, and Sheets with minimum OAuth scopes',
      'Real connection status, last sync time, permissions, and disconnect action',
    ],
    requirement:
      'Google Workspace integrations require enabling OAuth credentials and user consent before any sync state is shown as connected.',
  },
};

export function StagePlaceholderView({
  sectionId,
  subjects,
  chapters,
  onOpenChapter,
  onToggleNotesFlag,
  onNavigate,
  onBack,
}: StagePlaceholderViewProps) {
  const info = STAGE_DETAILS[sectionId];
  const [notesFilter, setNotesFilter] = useState<'all' | 'missing' | 'soft' | 'hard' | 'both'>('all');

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const activeChapters = useMemo(() => {
    return chapters.filter((ch) => {
      const s = subjectMap.get(ch.subjectId);
      return s && !s.archived && !ch.archived;
    });
  }, [chapters, subjectMap]);

  const filteredNotesChapters = useMemo(() => {
    return activeChapters.filter((ch) => {
      if (notesFilter === 'missing') return !ch.softCopyNotes && !ch.hardCopyNotes;
      if (notesFilter === 'soft') return ch.softCopyNotes;
      if (notesFilter === 'hard') return ch.hardCopyNotes;
      if (notesFilter === 'both') return ch.softCopyNotes && ch.hardCopyNotes;
      return true;
    });
  }, [activeChapters, notesFilter]);

  if (!info) return null;

  const softCount = activeChapters.filter((c) => c.softCopyNotes).length;
  const hardCount = activeChapters.filter((c) => c.hardCopyNotes).length;
  const bothCount = activeChapters.filter((c) => c.softCopyNotes && c.hardCopyNotes).length;
  const missingCount = activeChapters.filter((c) => !c.softCopyNotes && !c.hardCopyNotes).length;

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigate('home') },
          { label: info.title },
        ]}
        onBack={onBack}
      />

      <div>
        <p className="text-[13px] font-medium tabular-nums text-[#665F54] dark:text-[#A9A193] mb-1">
          Stage {info.stage} · Planned
        </p>
        <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
          {info.title}
        </h1>
        <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1.5 max-w-2xl leading-relaxed">
          {info.summary}
        </p>
      </div>

      {/* Special real-data Notes Availability view for Stage 1 inside Notes & Library */}
      {sectionId === 'notes' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4">
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">Soft copy available</p>
              <p className="font-display text-[28px] font-bold leading-none tabular-nums mt-2">{softCount}</p>
            </div>
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4">
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">Hard copy available</p>
              <p className="font-display text-[28px] font-bold leading-none tabular-nums mt-2">{hardCount}</p>
            </div>
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4">
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">Both available</p>
              <p className="font-display text-[28px] font-bold leading-none tabular-nums mt-2">{bothCount}</p>
            </div>
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4">
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">No notes yet</p>
              <p className="font-display text-[28px] font-bold leading-none tabular-nums mt-2">{missingCount}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', `All (${activeChapters.length})`],
                ['missing', `No notes (${missingCount})`],
                ['soft', `Soft copy (${softCount})`],
                ['hard', `Hard copy (${hardCount})`],
                ['both', `Both (${bothCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setNotesFilter(key)}
                className={`px-3 py-1.5 text-[13px] font-medium tabular-nums rounded-lg border transition-colors ${
                  notesFilter === key
                    ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                    : 'bg-[#FCF9F4] dark:bg-[#191815] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredNotesChapters.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl p-8 text-center">
              <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                {activeChapters.length === 0
                  ? 'Add chapters in Syllabus & Chapters to start tracking soft-copy and hard-copy notes.'
                  : 'No chapters match this notes filter.'}
              </p>
            </div>
          ) : (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-[15px]">
                <thead>
                  <tr className="border-b border-[#DDD4C3] dark:border-[#2F2C27] text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] bg-[#EAE2D3]/70 dark:bg-[#10100E]/70">
                    <th className="py-2.5 pl-4 pr-3">Chapter</th>
                    <th className="py-2.5 px-3">Notes status</th>
                    <th className="py-2.5 px-3 text-center">Soft copy</th>
                    <th className="py-2.5 pl-3 pr-4 text-center">Hard copy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                  {filteredNotesChapters.map((ch) => {
                    const subj = subjectMap.get(ch.subjectId);
                    return (
                      <tr key={ch.id} className="hover:bg-[#EAE2D3]/50 dark:hover:bg-[#24221E]/50">
                        <td className="py-2.5 pl-4 pr-3">
                          <button
                            type="button"
                            onClick={() => onOpenChapter(ch)}
                            className="text-left hover:text-[#FF6A00] dark:hover:text-[#FF6A00] transition-colors"
                          >
                            <span className="font-medium text-[#292723] dark:text-[#F5F0E6]">
                              {ch.title}
                            </span>
                            <span className="block text-[13px] text-[#665F54] dark:text-[#A9A193]">
                              {subj?.name ?? 'Subject'}
                            </span>
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-[13px] text-[#665F54] dark:text-[#A9A193] whitespace-nowrap">
                          {getNotesAvailability(ch)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={ch.softCopyNotes}
                            aria-label={`Soft-copy notes for ${ch.title}`}
                            onClick={() =>
                              onToggleNotesFlag(ch, 'softCopyNotes', !ch.softCopyNotes)
                            }
                            className={`w-5 h-5 mx-auto rounded flex items-center justify-center border ${
                              ch.softCopyNotes
                                ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27]'
                            }`}
                          >
                            {ch.softCopyNotes && <Check className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-center">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={ch.hardCopyNotes}
                            aria-label={`Hard-copy notes for ${ch.title}`}
                            onClick={() =>
                              onToggleNotesFlag(ch, 'hardCopyNotes', !ch.hardCopyNotes)
                            }
                            className={`w-5 h-5 mx-auto rounded flex items-center justify-center border ${
                              ch.hardCopyNotes
                                ? 'bg-[#292723] border-[#292723] text-[#F5F0E6] dark:bg-[#F5F0E6] dark:border-[#F5F0E6] dark:text-[#292723]'
                                : 'bg-[#F5F0E6] dark:bg-[#10100E] border-[#DDD4C3] dark:border-[#2F2C27]'
                            }`}
                          >
                            {ch.hardCopyNotes && <Check className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Roadmap specification card */}
      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 max-w-2xl space-y-4">
        <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
          Planned for Stage {info.stage}
        </h2>
        <ul className="space-y-2 text-[15px] text-[#665F54] dark:text-[#A9A193]">
          {info.items.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span className="text-[#665F54]/80 dark:text-[#A9A193]/80 mt-1" aria-hidden="true">
                ·
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>

        {info.requirement && (
          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] pt-3 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] leading-relaxed">
            {info.requirement}
          </p>
        )}

        <div className="pt-2">
          <button
            type="button"
            onClick={() => onNavigate('syllabus')}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#FF6A00] dark:text-[#FF6A00] hover:underline"
          >
            Back to Syllabus & Chapters
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
