import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Calendar, CheckSquare, FileText, FolderOpen, RotateCcw, Search, X } from 'lucide-react';
import {
  type Chapter,
  NAV_ITEMS,
  type NavSectionId,
  type Subject,
  type Topic,
} from '../types/kmax';
import type { ScheduleEventRecord, StudyTaskRecord } from '../types/planning';
import type { RevisionItemRecord } from '../types/revision';
import { calculateChapterProgress, getNotesAvailability } from '../lib/calculations';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  tasks?: StudyTaskRecord[];
  scheduleEvents?: ScheduleEventRecord[];
  revisionItems?: RevisionItemRecord[];
  onNavigate: (section: NavSectionId) => void;
  onOpenChapter: (chapter: Chapter) => void;
  onOpenSubjectInSyllabus: (subjectId: string) => void;
  onOpenTask?: (task: StudyTaskRecord) => void;
  onOpenScheduleEvent?: (ev: ScheduleEventRecord) => void;
  onOpenRevisionItem?: (item: RevisionItemRecord) => void;
}

export function GlobalSearchModal({
  open,
  onClose,
  subjects,
  chapters,
  topics,
  tasks = [],
  scheduleEvents = [],
  revisionItems = [],
  onNavigate,
  onOpenChapter,
  onOpenSubjectInSyllabus,
  onOpenTask,
  onOpenScheduleEvent,
  onOpenRevisionItem,
}: GlobalSearchModalProps) {
  const [queryText, setQueryText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQueryText('');
    setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);

  const q = queryText.trim().toLowerCase();

  const results = useMemo(() => {
    const matchedNav = NAV_ITEMS.filter(
      (n) => !q || n.label.toLowerCase().includes(q) || n.group.toLowerCase().includes(q)
    ).slice(0, q ? 5 : 4);

    const matchedSubjects = q
      ? subjects
          .filter(
            (s) =>
              s.name.toLowerCase().includes(q) ||
              (s.shortCode ?? '').toLowerCase().includes(q) ||
              s.categories.some((c) => c.toLowerCase().includes(q))
          )
          .slice(0, 6)
      : subjects.filter((s) => !s.archived).slice(0, 6);

    const matchedChapters = q
      ? chapters
          .filter(
            (c) =>
              c.title.toLowerCase().includes(q) ||
              (c.number ?? '').toLowerCase().includes(q) ||
              (c.category ?? '').toLowerCase().includes(q) ||
              (c.description ?? '').toLowerCase().includes(q) ||
              c.tags.some((t) => t.toLowerCase().includes(q)) ||
              (subjectMap.get(c.subjectId)?.name ?? '').toLowerCase().includes(q)
          )
          .slice(0, 12)
      : [];

    const matchedTopics = q
      ? topics.filter((t) => t.title.toLowerCase().includes(q)).slice(0, 8)
      : [];

    const matchedTasks = q
      ? tasks
          .filter(
            (t) =>
              !t.archived &&
              (t.title.toLowerCase().includes(q) ||
                t.description.toLowerCase().includes(q) ||
                t.tags.some((tg) => tg.toLowerCase().includes(q)))
          )
          .slice(0, 6)
      : [];

    const matchedEvents = q
      ? scheduleEvents
          .filter(
            (e) =>
              !e.archived &&
              (e.title.toLowerCase().includes(q) ||
                e.syllabusScope.toLowerCase().includes(q) ||
                e.notes.toLowerCase().includes(q))
          )
          .slice(0, 6)
      : [];

    const matchedRevisions = q
      ? revisionItems
          .filter(
            (r) =>
              r.status !== 'archived' &&
              (r.title.toLowerCase().includes(q) || r.notes.toLowerCase().includes(q))
          )
          .slice(0, 6)
      : [];

    return {
      matchedNav,
      matchedSubjects,
      matchedChapters,
      matchedTopics,
      matchedTasks,
      matchedEvents,
      matchedRevisions,
    };
  }, [q, subjects, chapters, topics, tasks, scheduleEvents, revisionItems, subjectMap]);

  if (!open) return null;

  const hasResults =
    results.matchedNav.length > 0 ||
    results.matchedSubjects.length > 0 ||
    results.matchedChapters.length > 0 ||
    results.matchedTopics.length > 0 ||
    results.matchedTasks.length > 0 ||
    results.matchedEvents.length > 0 ||
    results.matchedRevisions.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] bg-[#10100E]/65 backdrop-blur-[2px] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#DDD4C3] dark:border-[#2F2C27]">
          <Search className="w-4 h-4 text-[#FF6A00] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search chapters, subjects, tasks, tests, topics, or pages…"
            className="flex-1 bg-transparent text-[15px] text-[#292723] dark:text-[#F5F0E6] placeholder:text-[#665F54] dark:placeholder:text-[#A9A193] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6] rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-4">
          {!hasResults && (
            <p className="px-3 py-8 text-center text-[15px] text-[#665F54] dark:text-[#A9A193]">
              No matches found for &ldquo;{queryText}&rdquo;.
            </p>
          )}

          {results.matchedChapters.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
                Chapters
              </p>
              {results.matchedChapters.map((ch) => {
                const subj = subjectMap.get(ch.subjectId);
                const prog = calculateChapterProgress(ch, subj);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      onOpenChapter(ch);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left rounded-xl hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-[#FF6A00] shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] truncate">
                          {ch.number ? `${ch.number}. ` : ''}
                          {ch.title}
                        </span>
                        <span className="block text-[13px] text-[#665F54] dark:text-[#A9A193] truncate">
                          {subj?.name ?? 'Subject'} · {ch.status} · {getNotesAvailability(ch)}
                        </span>
                      </span>
                    </span>
                    <span className="text-[13px] tabular-nums font-medium text-[#292723] dark:text-[#F5F0E6] shrink-0">
                      {prog.percentage}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {results.matchedTopics.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
                Topics
              </p>
              {results.matchedTopics.map((t) => {
                const ch = chapterMap.get(t.chapterId);
                if (!ch) return null;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onOpenChapter(ch);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left rounded-xl hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] transition-colors"
                  >
                    <span className="min-w-0">
                      <span className="block text-[15px] text-[#292723] dark:text-[#F5F0E6] truncate">
                        {t.title}
                      </span>
                      <span className="block text-[13px] text-[#665F54] dark:text-[#A9A193] truncate">
                        in {ch.title}
                      </span>
                    </span>
                    <span className="text-[13px] text-[#665F54] dark:text-[#A9A193] shrink-0">
                      {t.completed ? 'Done' : 'Open'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {results.matchedSubjects.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
                Subjects
              </p>
              {results.matchedSubjects.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onOpenSubjectInSyllabus(s.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left rounded-xl hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: s.color }}
                      aria-hidden="true"
                    />
                    <span className="text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] truncate">
                      {s.name}
                    </span>
                    {s.categories.length > 0 && (
                      <span className="text-[13px] text-[#665F54] dark:text-[#A9A193] truncate">
                        · {s.categories.join(', ')}
                      </span>
                    )}
                  </span>
                  <BookOpen className="w-3.5 h-3.5 text-[#665F54] dark:text-[#A9A193] shrink-0" />
                </button>
              ))}
            </div>
          )}

          {results.matchedTasks.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
                Tasks
              </p>
              {results.matchedTasks.map((tk) => (
                <button
                  key={tk.id}
                  type="button"
                  onClick={() => {
                    onOpenTask?.(tk);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left rounded-xl hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <CheckSquare className="w-4 h-4 text-[#FF6A00] shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] truncate">
                        {tk.title}
                      </span>
                      <span className="block text-[13px] text-[#665F54] dark:text-[#A9A193] truncate">
                        {tk.status} · {tk.priority}
                        {tk.dueDate ? ` · Due ${tk.dueDate}` : ''}
                      </span>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.matchedEvents.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
                Schedule &amp; Tests
              </p>
              {results.matchedEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    onOpenScheduleEvent?.(ev);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left rounded-xl hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Calendar className="w-4 h-4 text-[#FF6A00] shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] truncate">
                        {ev.title}
                      </span>
                      <span className="block text-[13px] text-[#665F54] dark:text-[#A9A193] truncate">
                        {ev.date} {ev.startTime ? `· ${ev.startTime}` : ''}
                      </span>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.matchedRevisions.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
                Spaced Revision
              </p>
              {results.matchedRevisions.map((rev) => (
                <button
                  key={rev.id}
                  type="button"
                  onClick={() => {
                    onOpenRevisionItem?.(rev);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left rounded-xl hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <RotateCcw className="w-4 h-4 text-[#FF6A00] shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] truncate">
                        {rev.title}
                      </span>
                      <span className="block text-[13px] text-[#665F54] dark:text-[#A9A193] truncate">
                        Due {rev.dueDate} · Confidence {rev.currentConfidence > 0 ? `${rev.currentConfidence}/5` : 'Unrated'}
                      </span>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.matchedNav.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
                Go to section
              </p>
              {results.matchedNav.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onNavigate(n.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left rounded-xl hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] transition-colors"
                >
                  <span className="flex items-center gap-2.5 text-[15px] text-[#292723] dark:text-[#F5F0E6]">
                    <FolderOpen className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] shrink-0" />
                    {n.label}
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] text-[#665F54] dark:text-[#A9A193]">
                    {!n.built && <span>Stage {n.stage}</span>}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
