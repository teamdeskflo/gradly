import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  MistakeCategory,
  MistakeRecord,
  MistakeStatus,
  QuestionRecord,
  TestRecord,
} from '../types/assessment';
import { MISTAKE_CATEGORY_OPTIONS } from '../types/assessment';
import type { Chapter, Subject } from '../types/kmax';
import { computeMistakeBreakdown, getMistakeCategoryLabel } from '../lib/assessmentMath';
import { addDaysToDateKey, formatShortDate, getLocalDateKey } from '../lib/planningMath';
import type { AppPageId, RouteQuery } from '../lib/router';
import { ConfirmDialog } from './ConfirmDialog';

interface MistakeNotebookViewProps {
  subjects: Subject[];
  chapters: Chapter[];
  mistakes: MistakeRecord[];
  questions: QuestionRecord[];
  tests: TestRecord[];
  initialSubjectId?: string;
  initialChapterId?: string;
  initialMistakeId?: string;
  onCreateMistake: (input: {
    subjectId?: string;
    chapterId?: string;
    questionId?: string;
    testId?: string;
    title: string;
    category: MistakeCategory;
    whatWentWrong?: string;
    correctMethod?: string;
    preventionNote?: string;
    date?: string;
    reattemptDate?: string;
    status?: MistakeStatus;
  }) => Promise<string>;
  onUpdateMistake: (id: string, updates: Partial<MistakeRecord>) => Promise<void>;
  onDeleteMistake: (id: string) => Promise<void>;
  onLinkRevision: (m: MistakeRecord) => Promise<string>;
  onLinkTask: (m: MistakeRecord) => Promise<string>;
  onOpenChapter: (chapter: Chapter) => void;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
}

export function MistakeNotebookView({
  subjects,
  chapters,
  mistakes,
  questions,
  tests,
  initialSubjectId = 'all',
  initialChapterId = 'all',
  initialMistakeId,
  onCreateMistake,
  onUpdateMistake,
  onDeleteMistake,
  onLinkRevision,
  onLinkTask,
  onOpenChapter,
  onNavigateRoute,
}: MistakeNotebookViewProps) {
  const todayKey = getLocalDateKey();
  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
  const testMap = useMemo(() => new Map(tests.map((t) => [t.id, t])), [tests]);
  const questionMap = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);

  const [subjectFilter, setSubjectFilter] = useState(initialSubjectId || 'all');
  const [chapterFilter, setChapterFilter] = useState(initialChapterId || 'all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MistakeCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MistakeStatus>('all');
  const [dueOnly, setDueOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightedId, setHighlightedId] = useState<string | null>(initialMistakeId ?? null);

  useEffect(() => {
    if (initialSubjectId) setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);
  useEffect(() => {
    if (initialChapterId) setChapterFilter(initialChapterId);
  }, [initialChapterId]);
  useEffect(() => {
    if (initialMistakeId) setHighlightedId(initialMistakeId);
  }, [initialMistakeId]);

  const activeMistakes = useMemo(() => mistakes.filter((m) => !m.archived), [mistakes]);
  const breakdown = useMemo(() => computeMistakeBreakdown(activeMistakes), [activeMistakes]);

  const filtered = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return activeMistakes.filter((m) => {
      if (subjectFilter !== 'all' && m.subjectId !== subjectFilter) return false;
      if (chapterFilter !== 'all' && m.chapterId !== chapterFilter) return false;
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (dueOnly && (!m.reattemptDate || m.reattemptDate > todayKey || m.status === 'resolved')) return false;
      if (qLower) {
        const hay = `${m.title} ${m.whatWentWrong} ${m.correctMethod} ${m.preventionNote}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [activeMistakes, subjectFilter, chapterFilter, categoryFilter, statusFilter, dueOnly, search, todayKey]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MistakeRecord | null>(null);
  const [mTitle, setMTitle] = useState('');
  const [mSubjectId, setMSubjectId] = useState('');
  const [mChapterId, setMChapterId] = useState('');
  const [mTestId, setMTestId] = useState('');
  const [mQuestionId, setMQuestionId] = useState('');
  const [mCategory, setMCategory] = useState<MistakeCategory>('conceptual');
  const [mWrong, setMWrong] = useState('');
  const [mCorrect, setMCorrect] = useState('');
  const [mPrevention, setMPrevention] = useState('');
  const [mDate, setMDate] = useState(todayKey);
  const [mReattempt, setMReattempt] = useState(addDaysToDateKey(todayKey, 2));
  const [mStatus, setMStatus] = useState<MistakeStatus>('open');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<MistakeRecord | null>(null);

  const openNewModal = () => {
    setEditing(null);
    setMTitle('');
    setMSubjectId(subjectFilter !== 'all' ? subjectFilter : activeSubjects[0]?.id ?? '');
    setMChapterId(chapterFilter !== 'all' ? chapterFilter : '');
    setMTestId('');
    setMQuestionId('');
    setMCategory('conceptual');
    setMWrong('');
    setMCorrect('');
    setMPrevention('');
    setMDate(todayKey);
    setMReattempt(addDaysToDateKey(todayKey, 2));
    setMStatus('open');
    setModalOpen(true);
  };

  const openEditModal = (m: MistakeRecord) => {
    setEditing(m);
    setMTitle(m.title);
    setMSubjectId(m.subjectId);
    setMChapterId(m.chapterId);
    setMTestId(m.testId);
    setMQuestionId(m.questionId);
    setMCategory(m.category);
    setMWrong(m.whatWentWrong);
    setMCorrect(m.correctMethod);
    setMPrevention(m.preventionNote);
    setMDate(m.date || todayKey);
    setMReattempt(m.reattemptDate);
    setMStatus(m.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: mTitle.trim(),
        subjectId: mSubjectId,
        chapterId: mChapterId,
        testId: mTestId,
        questionId: mQuestionId,
        category: mCategory,
        whatWentWrong: mWrong.trim(),
        correctMethod: mCorrect.trim(),
        preventionNote: mPrevention.trim(),
        date: mDate,
        reattemptDate: mReattempt,
        status: mStatus,
      };
      if (editing) await onUpdateMistake(editing.id, payload);
      else await onCreateMistake(payload);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleReattempt = async (m: MistakeRecord, passed: boolean) => {
    await onUpdateMistake(m.id, {
      reattemptCount: (m.reattemptCount ?? 0) + 1,
      status: passed ? 'resolved' : 'reviewing',
      reattemptDate: passed ? '' : addDaysToDateKey(todayKey, 2),
    });
  };

  const chaptersForForm = useMemo(
    () => chapters.filter((c) => !c.archived && (!mSubjectId || c.subjectId === mSubjectId)),
    [chapters, mSubjectId]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em]">
            Mistake Notebook
          </h1>
          <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] mt-1 tabular-nums">
            {breakdown.openCount} open · {breakdown.reviewingCount} reviewing · {breakdown.resolvedCount} resolved
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          Log Mistake
        </button>
      </div>

      {/* Category Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {breakdown.byCategory.map((c) => {
          const active = categoryFilter === c.category;
          return (
            <button
              key={c.category}
              type="button"
              onClick={() => setCategoryFilter(active ? 'all' : c.category)}
              className={`text-left rounded-xl p-3 border transition-colors ${
                active
                  ? 'border-[#FF6A00] bg-[#FF6A00]/15'
                  : 'border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] hover:border-[#FF6A00]'
              }`}
            >
              <p className="text-[11px] font-semibold text-[#665F54] dark:text-[#A9A193] truncate">{c.label}</p>
              <p className="font-display text-[22px] font-bold tabular-nums mt-1">{c.count}</p>
              <p className="text-[11px] text-[#665F54] dark:text-[#A9A193] tabular-nums">{c.openCount} open</p>
            </button>
          );
        })}
      </div>

      {/* Repeated mistake pattern callout */}
      {breakdown.repeatedChapterIds.length > 0 && (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#FF6A00]/40 rounded-2xl p-4 flex flex-wrap items-center gap-2 text-[13px]">
          <AlertTriangle className="w-4 h-4 text-[#FF6A00] shrink-0" />
          <span className="font-semibold">Repeated mistakes in:</span>
          {breakdown.repeatedChapterIds.slice(0, 5).map(([cid, count]) => {
            const ch = chapterMap.get(cid);
            if (!ch) return null;
            return (
              <button
                key={cid}
                type="button"
                onClick={() => onOpenChapter(ch)}
                className="px-2.5 py-0.5 rounded-lg bg-[#EAE2D3] dark:bg-[#24221E] hover:text-[#FF6A00] font-medium tabular-nums"
              >
                {ch.title} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Filters */}
      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-[#665F54] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search mistake or prevention note…"
            className="w-full pl-9 pr-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => { setSubjectFilter(e.target.value); setChapterFilter('all'); }}
          className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
        >
          <option value="all">All Subjects</option>
          {activeSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | MistakeStatus)}
          className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
        >
          <option value="all">All Statuses</option>
          <option value="open">Open</option>
          <option value="reviewing">Reviewing</option>
          <option value="resolved">Resolved</option>
        </select>
        <label className="flex items-center justify-center gap-2 px-3 py-2 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl cursor-pointer">
          <input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} />
          Reattempt Due
        </label>
      </div>

      {/* Mistakes List */}
      {filtered.length === 0 ? (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
          <AlertTriangle className="w-7 h-7 text-[#FF6A00] mx-auto" />
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
            No mistakes logged for this filter. Capture errors from quizzes, tests, or daily practice so you don&apos;t repeat them.
          </p>
          <button
            type="button"
            onClick={openNewModal}
            className="px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
          >
            Log First Mistake
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => {
            const subj = m.subjectId ? subjectMap.get(m.subjectId) : undefined;
            const ch = m.chapterId ? chapterMap.get(m.chapterId) : undefined;
            const linkedTest = m.testId ? testMap.get(m.testId) : undefined;
            const linkedQ = m.questionId ? questionMap.get(m.questionId) : undefined;
            const overdue = Boolean(m.reattemptDate && m.reattemptDate < todayKey && m.status !== 'resolved');
            return (
              <div
                key={m.id}
                className={`bg-[#FCF9F4] dark:bg-[#191815] border rounded-2xl p-5 space-y-3 ${
                  highlightedId === m.id
                    ? 'border-[#FF6A00] ring-2 ring-[#FF6A00]/25'
                    : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span className="px-2 py-0.5 rounded bg-[#EAE2D3] dark:bg-[#24221E] font-semibold">
                        {getMistakeCategoryLabel(m.category)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-semibold capitalize ${
                          m.status === 'resolved'
                            ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
                            : m.status === 'reviewing'
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : 'bg-rose-600/15 text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {m.status}
                      </span>
                      {overdue && (
                        <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold">
                          Reattempt overdue
                        </span>
                      )}
                      {subj && (
                        <button
                          type="button"
                          onClick={() => onNavigateRoute('subjectWorkspace', { subject: subj.id, tab: 'practice' })}
                          className="text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] hover:underline"
                        >
                          {subj.name}
                        </button>
                      )}
                      {ch && (
                        <button
                          type="button"
                          onClick={() => onOpenChapter(ch)}
                          className="text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] hover:underline"
                        >
                          · {ch.title}
                        </button>
                      )}
                    </div>
                    <h3 className="font-display text-[17px] font-bold">{m.title}</h3>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => openEditModal(m)} className="p-1.5 text-[#665F54] hover:text-[#FF6A00]" aria-label="Edit mistake">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(m)} className="p-1.5 text-[#665F54] hover:text-rose-600" aria-label="Delete mistake">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13px]">
                  <div className="rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] p-3">
                    <p className="font-semibold text-rose-700 dark:text-rose-400 text-[11px] uppercase tracking-wider mb-1">
                      What went wrong
                    </p>
                    <p className="whitespace-pre-wrap">{m.whatWentWrong || 'Not noted yet.'}</p>
                  </div>
                  <div className="rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] p-3">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-400 text-[11px] uppercase tracking-wider mb-1">
                      Correct method
                    </p>
                    <p className="whitespace-pre-wrap">{m.correctMethod || 'Not noted yet.'}</p>
                  </div>
                  <div className="rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] p-3">
                    <p className="font-semibold text-[#FF6A00] text-[11px] uppercase tracking-wider mb-1">
                      Prevention note
                    </p>
                    <p className="whitespace-pre-wrap">{m.preventionNote || 'Add a short reminder for next time.'}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DDD4C3]/60 dark:border-[#2F2C27] text-[12px]">
                  <div className="flex flex-wrap items-center gap-3 text-[#665F54] dark:text-[#A9A193] tabular-nums">
                    <span>Logged {formatShortDate(m.date)}</span>
                    <span>· Reattempts: {m.reattemptCount}</span>
                    {m.reattemptDate && <span>· Next: {formatShortDate(m.reattemptDate)}</span>}
                    {linkedTest && (
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('tests', { testId: linkedTest.id })}
                        className="text-[#FF6A00] hover:underline font-medium"
                      >
                        Test: {linkedTest.name}
                      </button>
                    )}
                    {linkedQ && (
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('questions', { questionId: linkedQ.id })}
                        className="text-[#FF6A00] hover:underline font-medium"
                      >
                        Linked Question
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    {m.status !== 'resolved' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleReattempt(m, true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600/25"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Got it right
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReattempt(m, false)}
                          className="px-2.5 py-1 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400"
                        >
                          Missed again (+2d)
                        </button>
                      </>
                    )}
                    {m.linkedRevisionId ? (
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('revision', { revisionId: m.linkedRevisionId })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#FF6A00]/50 text-[#FF6A00]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Open Revision
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onLinkRevision(m)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-[#FF6A00]" />
                        Send to Revision
                      </button>
                    )}
                    {m.linkedTaskId ? (
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('tasks', { taskId: m.linkedTaskId })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#FF6A00]/50 text-[#FF6A00]"
                      >
                        <CheckSquare className="w-3.5 h-3.5" />
                        Open Task
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onLinkTask(m)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                      >
                        <CheckSquare className="w-3.5 h-3.5 text-[#FF6A00]" />
                        Create Task
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSave}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3">
              <h2 className="font-display text-[20px] font-bold">{editing ? 'Edit Mistake' : 'Log Mistake'}</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-[#665F54]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Title / Question Summary</span>
              <input type="text" required value={mTitle} onChange={(e) => setMTitle(e.target.value)} placeholder="e.g. Sign error in quadratic formula" className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <label className="space-y-1">
                <span className="font-semibold">Category</span>
                <select value={mCategory} onChange={(e) => setMCategory(e.target.value as MistakeCategory)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  {MISTAKE_CATEGORY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Status</span>
                <select value={mStatus} onChange={(e) => setMStatus(e.target.value as MistakeStatus)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  <option value="open">Open</option>
                  <option value="reviewing">Reviewing</option>
                  <option value="resolved">Resolved</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <label className="space-y-1">
                <span className="font-semibold">Subject</span>
                <select value={mSubjectId} onChange={(e) => { setMSubjectId(e.target.value); setMChapterId(''); }} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  <option value="">None</option>
                  {activeSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Chapter</span>
                <select value={mChapterId} onChange={(e) => setMChapterId(e.target.value)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  <option value="">None</option>
                  {chaptersForForm.map((c) => <option key={c.id} value={c.id}>{c.number ? `${c.number}. ` : ''}{c.title}</option>)}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <label className="space-y-1">
                <span className="font-semibold">Date</span>
                <input type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Reattempt Date</span>
                <input type="date" value={mReattempt} onChange={(e) => setMReattempt(e.target.value)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
            </div>
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">What went wrong</span>
              <textarea rows={2} value={mWrong} onChange={(e) => setMWrong(e.target.value)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
            </label>
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Correct method / solution</span>
              <textarea rows={2} value={mCorrect} onChange={(e) => setMCorrect(e.target.value)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
            </label>
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Prevention note (how to avoid it next time)</span>
              <textarea rows={2} value={mPrevention} onChange={(e) => setMPrevention(e.target.value)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
            </label>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-[13px] font-semibold bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl disabled:opacity-50">
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Log Mistake'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDelete && (
        <ConfirmDialog
          open
          title="Delete mistake entry?"
          description="This permanently removes the mistake from your notebook."
          confirmLabel="Delete"
          onConfirm={async () => {
            await onDeleteMistake(confirmDelete.id);
            setConfirmDelete(null);
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
