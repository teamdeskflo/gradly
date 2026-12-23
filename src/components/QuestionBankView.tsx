import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Clock,
  FolderPlus,
  History,
  Layers,
  ListChecks,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type {
  MistakeCategory,
  QuestionCollection,
  QuestionDifficulty,
  QuestionRecord,
  QuestionType,
  QuizAttemptAnswer,
  QuizAttemptRecord,
  QuizMode,
} from '../types/assessment';
import {
  QUESTION_DIFFICULTY_OPTIONS,
  QUESTION_TYPE_OPTIONS,
} from '../types/assessment';
import type { Chapter, Subject } from '../types/kmax';
import { isSafeHttpUrl, shuffleList, summarizeQuizResults } from '../lib/assessmentMath';
import { getLocalDateKey, formatShortDate } from '../lib/planningMath';
import type { AppPageId, RouteQuery } from '../lib/router';
import { ConfirmDialog } from './ConfirmDialog';

interface QuestionBankViewProps {
  subjects: Subject[];
  chapters: Chapter[];
  collections: QuestionCollection[];
  questions: QuestionRecord[];
  quizAttempts: QuizAttemptRecord[];
  initialSubjectId?: string;
  initialChapterId?: string;
  initialCollectionId?: string;
  initialQuestionId?: string;
  initialTab?: string;
  onCreateCollection: (input: { title: string; description?: string; subjectId?: string; color?: string }) => Promise<string>;
  onUpdateCollection: (id: string, updates: Partial<{ title: string; description: string; subjectId: string; color: string; archived: boolean }>) => Promise<void>;
  onDeleteCollection: (id: string) => Promise<void>;
  onCreateQuestion: (input: {
    subjectId?: string;
    chapterId?: string;
    collectionId?: string;
    questionText: string;
    questionType: QuestionType;
    options?: string[];
    correctOptionIndex?: number | null;
    answerText?: string;
    marks?: number;
    difficulty?: QuestionDifficulty;
    source?: string;
    year?: string;
    tags?: string[];
    attachmentUrl?: string;
    attachmentName?: string;
    markedForLater?: boolean;
  }) => Promise<string>;
  onUpdateQuestion: (id: string, updates: Partial<QuestionRecord>) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onRecordQuizAttempt: (input: {
    title: string;
    mode: QuizMode;
    subjectId?: string;
    chapterId?: string;
    collectionId?: string;
    results: QuizAttemptAnswer[];
    questionsById: Map<string, QuestionRecord>;
    timeLimitSeconds?: number;
    timeSpentSeconds: number;
    startedAtIso: string;
  }) => Promise<string>;
  onLogMistakeFromQuestion: (q: QuestionRecord, category?: MistakeCategory) => Promise<void>;
  onAddQuestionToRevision: (q: QuestionRecord) => Promise<void>;
  onCreateTaskFromQuestion: (q: QuestionRecord) => Promise<void>;
  onOpenChapter: (chapter: Chapter) => void;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
}

type BankTab = 'all' | 'collections' | 'incorrect' | 'reattempt' | 'marked' | 'quiz' | 'history';

const COLLECTION_COLORS = ['#FF6A00', '#2553C7', '#0F766E', '#B45309', '#BE123C', '#6D28D9'];

function formatSeconds(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function QuestionBankView({
  subjects,
  chapters,
  collections,
  questions,
  quizAttempts,
  initialSubjectId = 'all',
  initialChapterId = 'all',
  initialCollectionId = 'all',
  initialQuestionId,
  initialTab,
  onCreateCollection,
  onUpdateCollection,
  onDeleteCollection,
  onCreateQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  onRecordQuizAttempt,
  onLogMistakeFromQuestion,
  onAddQuestionToRevision,
  onCreateTaskFromQuestion,
  onOpenChapter,
  onNavigateRoute,
}: QuestionBankViewProps) {
  const todayKey = getLocalDateKey();
  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
  const collectionMap = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);

  const [tab, setTab] = useState<BankTab>(() => {
    const allowed: BankTab[] = ['all', 'collections', 'incorrect', 'reattempt', 'marked', 'quiz', 'history'];
    return allowed.includes(initialTab as BankTab) ? (initialTab as BankTab) : 'all';
  });
  const [subjectFilter, setSubjectFilter] = useState(initialSubjectId || 'all');
  const [chapterFilter, setChapterFilter] = useState(initialChapterId || 'all');
  const [collectionFilter, setCollectionFilter] = useState(initialCollectionId || 'all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | QuestionDifficulty>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionType>('all');
  const [search, setSearch] = useState('');
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [highlightedId, setHighlightedId] = useState<string | null>(initialQuestionId ?? null);

  useEffect(() => {
    if (initialSubjectId) setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);
  useEffect(() => {
    if (initialChapterId) setChapterFilter(initialChapterId);
  }, [initialChapterId]);
  useEffect(() => {
    if (initialCollectionId) setCollectionFilter(initialCollectionId);
  }, [initialCollectionId]);
  useEffect(() => {
    if (initialQuestionId) setHighlightedId(initialQuestionId);
  }, [initialQuestionId]);

  // Question modal state
  const [questionModalOpen, setQuestionModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<QuestionRecord | null>(null);
  const [qText, setQText] = useState('');
  const [qType, setQType] = useState<QuestionType>('mcq');
  const [qOptions, setQOptions] = useState<string[]>(['', '', '', '']);
  const [qCorrectIdx, setQCorrectIdx] = useState<number>(0);
  const [qAnswer, setQAnswer] = useState('');
  const [qMarks, setQMarks] = useState('1');
  const [qDifficulty, setQDifficulty] = useState<QuestionDifficulty>('Medium');
  const [qSubjectId, setQSubjectId] = useState('');
  const [qChapterId, setQChapterId] = useState('');
  const [qCollectionId, setQCollectionId] = useState('');
  const [qSource, setQSource] = useState('');
  const [qYear, setQYear] = useState('');
  const [qTags, setQTags] = useState('');
  const [qAttachUrl, setQAttachUrl] = useState('');
  const [qAttachName, setQAttachName] = useState('');
  const [qMarked, setQMarked] = useState(false);
  const [qError, setQError] = useState<string | null>(null);
  const [savingQ, setSavingQ] = useState(false);

  // Collection modal state
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState<QuestionCollection | null>(null);
  const [colTitle, setColTitle] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [colSubjectId, setColSubjectId] = useState('');
  const [colColor, setColColor] = useState('#FF6A00');
  const [savingCol, setSavingCol] = useState(false);

  const [confirmDeleteQ, setConfirmDeleteQ] = useState<QuestionRecord | null>(null);
  const [confirmDeleteCol, setConfirmDeleteCol] = useState<QuestionCollection | null>(null);

  // Quiz Builder & Active Runner state
  const [quizMode, setQuizMode] = useState<QuizMode>('random');
  const [quizCount, setQuizCount] = useState(5);
  const [quizTimed, setQuizTimed] = useState(true);
  const [quizMinutes, setQuizMinutes] = useState(10);
  const [quizSubject, setQuizSubject] = useState('all');
  const [quizCollection, setQuizCollection] = useState('all');
  const [quizDifficulty, setQuizDifficulty] = useState<'all' | QuestionDifficulty>('all');

  const [activeQuiz, setActiveQuiz] = useState<{
    title: string;
    mode: QuizMode;
    subjectId: string;
    collectionId: string;
    questions: QuestionRecord[];
    index: number;
    answers: Record<string, { selectedIdx: number | null; text: string; result: '' | 'correct' | 'partial' | 'incorrect'; revealed: boolean }>;
    timeLimitSeconds: number;
    elapsedSeconds: number;
    paused: boolean;
    startedAtIso: string;
    finished: boolean;
    savedAttemptId: string | null;
  } | null>(null);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!activeQuiz || activeQuiz.finished || activeQuiz.paused) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
      return;
    }
    timerRef.current = window.setInterval(() => {
      setActiveQuiz((prev) => {
        if (!prev || prev.finished || prev.paused) return prev;
        const nextElapsed = prev.elapsedSeconds + 1;
        if (prev.timeLimitSeconds > 0 && nextElapsed >= prev.timeLimitSeconds) {
          return { ...prev, elapsedSeconds: prev.timeLimitSeconds, finished: true };
        }
        return { ...prev, elapsedSeconds: nextElapsed };
      });
    }, 1000);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [activeQuiz?.finished, activeQuiz?.paused, activeQuiz !== null]);

  const activeQuestions = useMemo(() => questions.filter((q) => !q.archived), [questions]);
  const activeCollections = useMemo(() => collections.filter((c) => !c.archived), [collections]);

  const incorrectQuestions = useMemo(
    () => activeQuestions.filter((q) => q.lastResult === 'incorrect'),
    [activeQuestions]
  );
  const reattemptDueQuestions = useMemo(
    () => activeQuestions.filter((q) => q.nextReattemptDate && q.nextReattemptDate <= todayKey),
    [activeQuestions, todayKey]
  );
  const markedQuestions = useMemo(
    () => activeQuestions.filter((q) => q.markedForLater),
    [activeQuestions]
  );

  const filteredQuestions = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    let base = activeQuestions;
    if (tab === 'incorrect') base = incorrectQuestions;
    else if (tab === 'reattempt') base = reattemptDueQuestions;
    else if (tab === 'marked') base = markedQuestions;

    return base.filter((item) => {
      if (subjectFilter !== 'all' && item.subjectId !== subjectFilter) return false;
      if (chapterFilter !== 'all' && item.chapterId !== chapterFilter) return false;
      if (collectionFilter !== 'all' && item.collectionId !== collectionFilter) return false;
      if (difficultyFilter !== 'all' && item.difficulty !== difficultyFilter) return false;
      if (typeFilter !== 'all' && item.questionType !== typeFilter) return false;
      if (qLower) {
        const hay = `${item.questionText} ${item.answerText} ${item.source} ${item.year} ${(item.tags ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [
    activeQuestions,
    incorrectQuestions,
    reattemptDueQuestions,
    markedQuestions,
    tab,
    subjectFilter,
    chapterFilter,
    collectionFilter,
    difficultyFilter,
    typeFilter,
    search,
  ]);

  const availableChaptersForFilter = useMemo(
    () =>
      chapters
        .filter((c) => !c.archived && (subjectFilter === 'all' || c.subjectId === subjectFilter))
        .sort((a, b) => a.order - b.order),
    [chapters, subjectFilter]
  );

  const availableChaptersForForm = useMemo(
    () =>
      chapters
        .filter((c) => !c.archived && (!qSubjectId || c.subjectId === qSubjectId))
        .sort((a, b) => a.order - b.order),
    [chapters, qSubjectId]
  );

  const openNewQuestionModal = (preset?: Partial<{ subjectId: string; chapterId: string; collectionId: string }>) => {
    setEditingQuestion(null);
    setQText('');
    setQType('mcq');
    setQOptions(['', '', '', '']);
    setQCorrectIdx(0);
    setQAnswer('');
    setQMarks('1');
    setQDifficulty('Medium');
    setQSubjectId(preset?.subjectId ?? (subjectFilter !== 'all' ? subjectFilter : activeSubjects[0]?.id ?? ''));
    setQChapterId(preset?.chapterId ?? (chapterFilter !== 'all' ? chapterFilter : ''));
    setQCollectionId(preset?.collectionId ?? (collectionFilter !== 'all' ? collectionFilter : ''));
    setQSource('');
    setQYear('');
    setQTags('');
    setQAttachUrl('');
    setQAttachName('');
    setQMarked(false);
    setQError(null);
    setQuestionModalOpen(true);
  };

  const openEditQuestionModal = (q: QuestionRecord) => {
    setEditingQuestion(q);
    setQText(q.questionText);
    setQType(q.questionType);
    const opts = [...(q.options ?? [])];
    while (opts.length < 4) opts.push('');
    setQOptions(opts.slice(0, 6));
    setQCorrectIdx(q.correctOptionIndex ?? 0);
    setQAnswer(q.answerText ?? '');
    setQMarks(String(q.marks ?? 1));
    setQDifficulty(q.difficulty);
    setQSubjectId(q.subjectId ?? '');
    setQChapterId(q.chapterId ?? '');
    setQCollectionId(q.collectionId ?? '');
    setQSource(q.source ?? '');
    setQYear(q.year ?? '');
    setQTags((q.tags ?? []).join(', '));
    setQAttachUrl(q.attachmentUrl ?? '');
    setQAttachName(q.attachmentName ?? '');
    setQMarked(Boolean(q.markedForLater));
    setQError(null);
    setQuestionModalOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setQError(null);
    if (!qText.trim()) {
      setQError('Enter the question text.');
      return;
    }
    const cleanOptions = qType === 'mcq' ? qOptions.map((o) => o.trim()).filter(Boolean) : [];
    if (qType === 'mcq' && cleanOptions.length < 2) {
      setQError('Add at least two answer options for an MCQ.');
      return;
    }
    if (qAttachUrl.trim() && !isSafeHttpUrl(qAttachUrl.trim())) {
      setQError('Attachment link must start with https:// or http://.');
      return;
    }
    setSavingQ(true);
    try {
      const payload = {
        subjectId: qSubjectId,
        chapterId: qChapterId,
        collectionId: qCollectionId,
        questionText: qText.trim(),
        questionType: qType,
        options: cleanOptions,
        correctOptionIndex: qType === 'mcq' ? Math.min(qCorrectIdx, cleanOptions.length - 1) : null,
        answerText: qAnswer.trim(),
        marks: Number(qMarks) || 1,
        difficulty: qDifficulty,
        source: qSource.trim(),
        year: qYear.trim(),
        tags: qTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        attachmentUrl: qAttachUrl.trim(),
        attachmentName: qAttachName.trim(),
        markedForLater: qMarked,
      };
      if (editingQuestion) {
        await onUpdateQuestion(editingQuestion.id, payload);
      } else {
        await onCreateQuestion(payload);
      }
      setQuestionModalOpen(false);
    } catch (err) {
      setQError(err instanceof Error ? err.message : 'Failed to save question.');
    } finally {
      setSavingQ(false);
    }
  };

  const openNewCollectionModal = () => {
    setEditingCollection(null);
    setColTitle('');
    setColDesc('');
    setColSubjectId(subjectFilter !== 'all' ? subjectFilter : '');
    setColColor('#FF6A00');
    setCollectionModalOpen(true);
  };

  const openEditCollectionModal = (col: QuestionCollection) => {
    setEditingCollection(col);
    setColTitle(col.title);
    setColDesc(col.description);
    setColSubjectId(col.subjectId);
    setColColor(col.color || '#FF6A00');
    setCollectionModalOpen(true);
  };

  const handleSaveCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colTitle.trim()) return;
    setSavingCol(true);
    try {
      if (editingCollection) {
        await onUpdateCollection(editingCollection.id, {
          title: colTitle.trim(),
          description: colDesc.trim(),
          subjectId: colSubjectId,
          color: colColor,
        });
      } else {
        await onCreateCollection({
          title: colTitle.trim(),
          description: colDesc.trim(),
          subjectId: colSubjectId,
          color: colColor,
        });
      }
      setCollectionModalOpen(false);
    } finally {
      setSavingCol(false);
    }
  };

  const startQuiz = (overridePool?: QuestionRecord[], overrideTitle?: string, overrideMode?: QuizMode) => {
    let pool = overridePool ? [...overridePool] : [...activeQuestions];
    if (!overridePool) {
      if (quizMode === 'incorrect_queue') {
        pool = pool.filter((q) => q.lastResult === 'incorrect');
      }
      if (quizSubject !== 'all') pool = pool.filter((q) => q.subjectId === quizSubject);
      if (quizCollection !== 'all') pool = pool.filter((q) => q.collectionId === quizCollection);
      if (quizDifficulty !== 'all') pool = pool.filter((q) => q.difficulty === quizDifficulty);
    }
    if (pool.length === 0) return;
    const selected = shuffleList(pool).slice(0, Math.min(pool.length, overridePool ? pool.length : Math.max(1, quizCount)));
    const mode = overrideMode ?? (quizTimed ? 'timed' : quizMode);
    const title =
      overrideTitle ??
      (quizCollection !== 'all'
        ? `${collectionMap.get(quizCollection)?.title ?? 'Collection'} Practice`
        : mode === 'incorrect_queue'
        ? 'Incorrect Queue Reattempt'
        : `${quizSubject !== 'all' ? subjectMap.get(quizSubject)?.name ?? 'Subject' : 'Mixed'} Quiz (${selected.length} Qs)`);
    setActiveQuiz({
      title,
      mode,
      subjectId: quizSubject !== 'all' ? quizSubject : '',
      collectionId: quizCollection !== 'all' ? quizCollection : '',
      questions: selected,
      index: 0,
      answers: {},
      timeLimitSeconds: !overridePool && quizTimed ? Math.max(1, quizMinutes) * 60 : 0,
      elapsedSeconds: 0,
      paused: false,
      startedAtIso: new Date().toISOString(),
      finished: false,
      savedAttemptId: null,
    });
    setTab('quiz');
  };

  const finalizeAndSaveQuiz = async () => {
    if (!activeQuiz || activeQuiz.savedAttemptId || savingAttempt) return;
    setSavingAttempt(true);
    try {
      const results: QuizAttemptAnswer[] = activeQuiz.questions.map((q) => {
        const a = activeQuiz.answers[q.id];
        let result: 'correct' | 'partial' | 'incorrect' = 'incorrect';
        if (a?.result) {
          result = a.result;
        } else if (q.questionType === 'mcq' && q.correctOptionIndex !== null && a?.selectedIdx !== null && a?.selectedIdx !== undefined) {
          result = a.selectedIdx === q.correctOptionIndex ? 'correct' : 'incorrect';
        }
        const marksAwarded = result === 'correct' ? q.marks : result === 'partial' ? Math.round((q.marks / 2) * 10) / 10 : 0;
        return {
          questionId: q.id,
          result,
          selectedOptionIndex: a?.selectedIdx ?? null,
          userAnswerText: a?.text ?? '',
          marksAwarded,
          maxMarks: q.marks || 1,
          timeSpentSeconds: Math.round(activeQuiz.elapsedSeconds / Math.max(1, activeQuiz.questions.length)),
        };
      });
      const id = await onRecordQuizAttempt({
        title: activeQuiz.title,
        mode: activeQuiz.mode,
        subjectId: activeQuiz.subjectId,
        collectionId: activeQuiz.collectionId,
        results,
        questionsById: new Map(questions.map((q) => [q.id, q])),
        timeLimitSeconds: activeQuiz.timeLimitSeconds,
        timeSpentSeconds: activeQuiz.elapsedSeconds,
        startedAtIso: activeQuiz.startedAtIso,
      });
      setActiveQuiz((prev) => (prev ? { ...prev, finished: true, savedAttemptId: id } : prev));
    } finally {
      setSavingAttempt(false);
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em]">
            Question Bank &amp; Quizzes
          </h1>
          <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] mt-1 tabular-nums">
            {activeQuestions.length} questions · {activeCollections.length} collections · {incorrectQuestions.length} in incorrect queue · {reattemptDueQuestions.length} reattempts due
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewCollectionModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] hover:border-[#FF6A00] rounded-xl"
          >
            <FolderPlus className="w-4 h-4 text-[#FF6A00]" />
            New Collection
          </button>
          <button
            type="button"
            onClick={() => setTab('quiz')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#292723] text-[#F5F0E6] dark:bg-[#191815] hover:border-[#FF6A00] rounded-xl"
          >
            <Shuffle className="w-4 h-4 text-[#FF6A00]" />
            Practice Quiz
          </button>
          <button
            type="button"
            onClick={() => openNewQuestionModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add Question
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#DDD4C3] dark:border-[#2F2C27]">
        {(
          [
            { id: 'all', label: `All (${activeQuestions.length})` },
            { id: 'collections', label: `Collections (${activeCollections.length})` },
            { id: 'incorrect', label: `Incorrect (${incorrectQuestions.length})` },
            { id: 'reattempt', label: `Reattempt Due (${reattemptDueQuestions.length})` },
            { id: 'marked', label: `Marked (${markedQuestions.length})` },
            { id: 'quiz', label: activeQuiz && !activeQuiz.finished ? 'Active Quiz' : 'Quiz Builder' },
            { id: 'history', label: `Attempts (${quizAttempts.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2.5 text-[14px] font-semibold whitespace-nowrap border-b-2 transition-colors ${
              tab === item.id
                ? 'border-[#FF6A00] text-[#292723] dark:text-[#F5F0E6]'
                : 'border-transparent text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* List tabs */}
      {(tab === 'all' || tab === 'incorrect' || tab === 'reattempt' || tab === 'marked') && (
        <div className="space-y-4">
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-[#665F54] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search question, tag, source…"
                className="w-full pl-9 pr-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:border-[#FF6A00]"
              />
            </div>
            <select
              value={subjectFilter}
              onChange={(e) => {
                setSubjectFilter(e.target.value);
                setChapterFilter('all');
              }}
              aria-label="Filter by subject"
              className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
            >
              <option value="all">All Subjects</option>
              {activeSubjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              value={chapterFilter}
              onChange={(e) => setChapterFilter(e.target.value)}
              aria-label="Filter by chapter"
              className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
            >
              <option value="all">All Chapters</option>
              {availableChaptersForFilter.map((c) => (
                <option key={c.id} value={c.id}>{c.number ? `${c.number}. ` : ''}{c.title}</option>
              ))}
            </select>
            <select
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value as 'all' | QuestionDifficulty)}
              aria-label="Filter by difficulty"
              className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
            >
              <option value="all">All Difficulty</option>
              {QUESTION_DIFFICULTY_OPTIONS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | QuestionType)}
              aria-label="Filter by type"
              className="px-3 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
            >
              <option value="all">All Types</option>
              {QUESTION_TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>{t.shortLabel}</option>
              ))}
            </select>
          </div>

          {filteredQuestions.length > 0 && (tab === 'incorrect' || tab === 'reattempt') && (
            <div className="flex items-center justify-between bg-[#FCF9F4] dark:bg-[#191815] border border-[#FF6A00]/40 rounded-xl px-4 py-3">
              <p className="text-[13px] font-medium">
                {tab === 'incorrect'
                  ? `Practice all ${filteredQuestions.length} incorrect questions to clear your queue.`
                  : `${filteredQuestions.length} questions scheduled for reattempt today or earlier.`}
              </p>
              <button
                type="button"
                onClick={() =>
                  startQuiz(
                    filteredQuestions,
                    tab === 'incorrect' ? 'Incorrect Queue Reattempt' : 'Scheduled Reattempt Quiz',
                    'incorrect_queue'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Start Reattempt
              </button>
            </div>
          )}

          {filteredQuestions.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
              <ListChecks className="w-7 h-7 text-[#FF6A00] mx-auto" />
              <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                {tab === 'incorrect'
                  ? 'No incorrect questions right now. Complete a quiz to populate this queue automatically.'
                  : tab === 'reattempt'
                  ? 'No questions are due for reattempt today.'
                  : tab === 'marked'
                  ? 'No questions marked for later.'
                  : 'No questions match your filters yet.'}
              </p>
              {tab === 'all' && (
                <button
                  type="button"
                  onClick={() => openNewQuestionModal()}
                  className="px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
                >
                  Add First Question
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQuestions.map((q) => {
                const subj = q.subjectId ? subjectMap.get(q.subjectId) : undefined;
                const ch = q.chapterId ? chapterMap.get(q.chapterId) : undefined;
                const col = q.collectionId ? collectionMap.get(q.collectionId) : undefined;
                const revealed = revealedIds.has(q.id);
                const typeDef = QUESTION_TYPE_OPTIONS.find((t) => t.value === q.questionType);
                return (
                  <div
                    key={q.id}
                    className={`bg-[#FCF9F4] dark:bg-[#191815] border rounded-2xl p-5 space-y-3 transition-colors ${
                      highlightedId === q.id
                        ? 'border-[#FF6A00] ring-2 ring-[#FF6A00]/25'
                        : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#665F54] dark:text-[#A9A193]">
                        <span className="font-semibold px-2 py-0.5 rounded bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6]">
                          {typeDef?.shortLabel ?? q.questionType}
                        </span>
                        <span className="font-semibold px-2 py-0.5 rounded bg-[#EAE2D3] dark:bg-[#24221E]">
                          {q.difficulty} · {q.marks}m
                        </span>
                        {subj && (
                          <button
                            type="button"
                            onClick={() => onNavigateRoute('subjectWorkspace', { subject: subj.id, tab: 'practice' })}
                            className="hover:text-[#FF6A00] hover:underline font-medium"
                          >
                            {subj.name}
                          </button>
                        )}
                        {ch && (
                          <button
                            type="button"
                            onClick={() => onOpenChapter(ch)}
                            className="hover:text-[#FF6A00] hover:underline"
                          >
                            · {ch.title}
                          </button>
                        )}
                        {col && <span className="text-[#FF6A00] font-medium">· {col.title}</span>}
                        {q.lastResult && (
                          <span
                            className={`px-2 py-0.5 rounded font-semibold capitalize ${
                              q.lastResult === 'correct'
                                ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
                                : q.lastResult === 'partial'
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : 'bg-rose-600/15 text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            Last: {q.lastResult}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateQuestion(q.id, { markedForLater: !q.markedForLater })}
                          aria-label={q.markedForLater ? 'Unmark question' : 'Mark question for later'}
                          className={`p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] ${
                            q.markedForLater ? 'text-[#FF6A00]' : 'text-[#665F54]'
                          }`}
                        >
                          <Bookmark className="w-4 h-4" fill={q.markedForLater ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditQuestionModal(q)}
                          aria-label="Edit question"
                          className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteQ(q)}
                          aria-label="Delete question"
                          className="p-1.5 rounded-lg text-[#665F54] hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <p className="text-[15px] font-medium whitespace-pre-wrap leading-relaxed">
                      {q.questionText}
                    </p>

                    {q.questionType === 'mcq' && q.options.length > 0 && (
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, idx) => {
                          const isCorrect = revealed && q.correctOptionIndex === idx;
                          return (
                            <li
                              key={idx}
                              className={`px-3 py-2 rounded-xl border text-[13px] ${
                                isCorrect
                                  ? 'border-emerald-600 bg-emerald-600/10 font-semibold'
                                  : 'border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E]'
                              }`}
                            >
                              <span className="font-bold mr-2">{String.fromCharCode(65 + idx)}.</span>
                              {opt}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {revealed && (q.answerText || q.correctOptionIndex !== null) && (
                      <div className="rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] p-3.5 text-[13px] space-y-1">
                        <p className="font-semibold text-[#FF6A00]">Model Answer / Solution</p>
                        {q.questionType === 'mcq' && q.correctOptionIndex !== null && q.options[q.correctOptionIndex] && (
                          <p className="font-semibold">
                            Correct Option: {String.fromCharCode(65 + q.correctOptionIndex)}. {q.options[q.correctOptionIndex]}
                          </p>
                        )}
                        {q.answerText && <p className="whitespace-pre-wrap">{q.answerText}</p>}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DDD4C3]/60 dark:border-[#2F2C27] text-[12px]">
                      <div className="flex flex-wrap items-center gap-3 text-[#665F54] dark:text-[#A9A193] tabular-nums">
                        <span>Attempts: {q.attemptCount} ({q.correctCount}✓ / {q.incorrectCount}✗)</span>
                        {q.source && <span>· {q.source}{q.year ? ` (${q.year})` : ''}</span>}
                        {q.nextReattemptDate && <span>· Reattempt {formatShortDate(q.nextReattemptDate)}</span>}
                        {q.attachmentUrl && isSafeHttpUrl(q.attachmentUrl) && (
                          <a
                            href={q.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#FF6A00] hover:underline font-semibold"
                          >
                            {q.attachmentName || 'Attachment'}
                          </a>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        <button
                          type="button"
                          onClick={() => toggleReveal(q.id)}
                          className="px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                        >
                          {revealed ? 'Hide Answer' : 'Show Answer'}
                        </button>
                        <button
                          type="button"
                          onClick={() => startQuiz([q], 'Single Question Practice', 'single')}
                          className="px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                        >
                          Practice
                        </button>
                        <button
                          type="button"
                          onClick={() => onLogMistakeFromQuestion(q)}
                          className="px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-rose-500 text-rose-600 dark:text-rose-400"
                        >
                          Log Mistake
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddQuestionToRevision(q)}
                          className="px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                        >
                          + Revision
                        </button>
                        <button
                          type="button"
                          onClick={() => onCreateTaskFromQuestion(q)}
                          className="px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                        >
                          + Task
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Collections Tab */}
      {tab === 'collections' && (
        <div className="space-y-4">
          {activeCollections.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
              <Layers className="w-7 h-7 text-[#FF6A00] mx-auto" />
              <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                Group questions into custom collections like &ldquo;Board PYQs&rdquo;, &ldquo;Weak Numericals&rdquo;, or &ldquo;Pre-Board Sprint&rdquo;.
              </p>
              <button
                type="button"
                onClick={openNewCollectionModal}
                className="px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
              >
                Create Collection
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeCollections.map((col) => {
                const count = activeQuestions.filter((q) => q.collectionId === col.id).length;
                const subj = col.subjectId ? subjectMap.get(col.subjectId) : undefined;
                return (
                  <div
                    key={col.id}
                    className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3 h-3 rounded-sm shrink-0"
                            style={{ backgroundColor: col.color || '#FF6A00' }}
                          />
                          <h3 className="font-display text-[17px] font-bold truncate">{col.title}</h3>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditCollectionModal(col)}
                            aria-label={`Edit ${col.title}`}
                            className="p-1 text-[#665F54] hover:text-[#FF6A00]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCol(col)}
                            aria-label={`Delete ${col.title}`}
                            className="p-1 text-[#665F54] hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-1">
                        {subj?.name ?? 'All subjects'} · {count} question{count === 1 ? '' : 's'}
                      </p>
                      {col.description && (
                        <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-2 line-clamp-2">
                          {col.description}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCollectionFilter(col.id);
                          setTab('all');
                        }}
                        className="px-3 py-1.5 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg"
                      >
                        View Questions
                      </button>
                      <button
                        type="button"
                        disabled={count === 0}
                        onClick={() =>
                          startQuiz(
                            activeQuestions.filter((q) => q.collectionId === col.id),
                            `${col.title} Practice`,
                            'collection'
                          )
                        }
                        className="px-3 py-1.5 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg disabled:opacity-40"
                      >
                        Practice Set
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Quiz Builder & Runner Tab */}
      {tab === 'quiz' && (
        <div className="space-y-5">
          {!activeQuiz ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-5">
              <div>
                <h2 className="font-display text-[20px] font-semibold">Build a Random or Timed Quiz</h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-1">
                  Quizzes pull only from your saved questions. Results update each question&apos;s attempt history and incorrect queue.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="block space-y-1.5 text-[13px]">
                  <span className="font-semibold">Quiz Mode</span>
                  <select
                    value={quizMode}
                    onChange={(e) => setQuizMode(e.target.value as QuizMode)}
                    className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                  >
                    <option value="random">Random Mix</option>
                    <option value="incorrect_queue">Incorrect Queue Only</option>
                    <option value="collection">By Collection</option>
                  </select>
                </label>
                <label className="block space-y-1.5 text-[13px]">
                  <span className="font-semibold">Subject</span>
                  <select
                    value={quizSubject}
                    onChange={(e) => setQuizSubject(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                  >
                    <option value="all">All Subjects</option>
                    {activeSubjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1.5 text-[13px]">
                  <span className="font-semibold">Collection</span>
                  <select
                    value={quizCollection}
                    onChange={(e) => setQuizCollection(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                  >
                    <option value="all">All Collections</option>
                    {activeCollections.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1.5 text-[13px]">
                  <span className="font-semibold">Difficulty</span>
                  <select
                    value={quizDifficulty}
                    onChange={(e) => setQuizDifficulty(e.target.value as 'all' | QuestionDifficulty)}
                    className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                  >
                    <option value="all">All Difficulties</option>
                    {QUESTION_DIFFICULTY_OPTIONS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1.5 text-[13px]">
                  <span className="font-semibold">Question Count</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={quizCount}
                    onChange={(e) => setQuizCount(Math.max(1, Math.min(50, Number(e.target.value) || 5)))}
                    className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                  />
                </label>
                <div className="space-y-1.5 text-[13px]">
                  <label className="flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={quizTimed}
                      onChange={(e) => setQuizTimed(e.target.checked)}
                    />
                    Timed Practice
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    disabled={!quizTimed}
                    value={quizMinutes}
                    onChange={(e) => setQuizMinutes(Math.max(1, Math.min(180, Number(e.target.value) || 10)))}
                    className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl disabled:opacity-40"
                    placeholder="Minutes"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between pt-2">
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                  Matching questions available:{' '}
                  <strong className="text-[#292723] dark:text-[#F5F0E6] tabular-nums">
                    {activeQuestions.filter((q) => {
                      if (quizMode === 'incorrect_queue' && q.lastResult !== 'incorrect') return false;
                      if (quizSubject !== 'all' && q.subjectId !== quizSubject) return false;
                      if (quizCollection !== 'all' && q.collectionId !== quizCollection) return false;
                      if (quizDifficulty !== 'all' && q.difficulty !== quizDifficulty) return false;
                      return true;
                    }).length}
                  </strong>
                </p>
                <button
                  type="button"
                  disabled={activeQuestions.length === 0}
                  onClick={() => startQuiz()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl disabled:opacity-40"
                >
                  <Play className="w-4 h-4" />
                  Start Quiz
                </button>
              </div>
            </div>
          ) : !activeQuiz.finished ? (
            (() => {
              const q = activeQuiz.questions[activeQuiz.index];
              const ans = activeQuiz.answers[q.id] ?? { selectedIdx: null, text: '', result: '', revealed: false };
              const remaining = activeQuiz.timeLimitSeconds > 0 ? Math.max(0, activeQuiz.timeLimitSeconds - activeQuiz.elapsedSeconds) : null;
              return (
                <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-4">
                    <div>
                      <h2 className="font-display text-[19px] font-bold">{activeQuiz.title}</h2>
                      <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                        Question {activeQuiz.index + 1} of {activeQuiz.questions.length} · {q.difficulty} · {q.marks} mark{q.marks === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#292723] text-[#F5F0E6] text-[13px] font-display font-bold tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-[#FF6A00]" />
                        {remaining !== null ? formatSeconds(remaining) : formatSeconds(activeQuiz.elapsedSeconds)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveQuiz((prev) => (prev ? { ...prev, paused: !prev.paused } : prev))}
                        className="p-2 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                        aria-label={activeQuiz.paused ? 'Resume timer' : 'Pause timer'}
                      >
                        {activeQuiz.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveQuiz(null)}
                        className="px-3 py-1.5 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg hover:border-rose-500"
                      >
                        Exit
                      </button>
                    </div>
                  </div>

                  <p className="text-[16px] font-medium whitespace-pre-wrap leading-relaxed">{q.questionText}</p>

                  {q.questionType === 'mcq' && q.options.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {q.options.map((opt, idx) => {
                        const selected = ans.selectedIdx === idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              const isCorrect = q.correctOptionIndex !== null ? idx === q.correctOptionIndex : undefined;
                              setActiveQuiz((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      answers: {
                                        ...prev.answers,
                                        [q.id]: {
                                          ...ans,
                                          selectedIdx: idx,
                                          result: isCorrect === undefined ? ans.result : isCorrect ? 'correct' : 'incorrect',
                                        },
                                      },
                                    }
                                  : prev
                              );
                            }}
                            className={`text-left px-4 py-3 rounded-xl border text-[14px] transition-colors ${
                              selected
                                ? 'border-[#FF6A00] bg-[#FF6A00]/15 font-semibold'
                                : 'border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] hover:border-[#FF6A00]'
                            }`}
                          >
                            <span className="font-bold mr-2">{String.fromCharCode(65 + idx)}.</span>
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <textarea
                      rows={4}
                      value={ans.text}
                      onChange={(e) =>
                        setActiveQuiz((prev) =>
                          prev
                            ? { ...prev, answers: { ...prev.answers, [q.id]: { ...ans, text: e.target.value } } }
                            : prev
                        )
                      }
                      placeholder="Write your answer here, then reveal the model answer to self-mark…"
                      className="w-full px-3.5 py-2.5 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:border-[#FF6A00]"
                    />
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveQuiz((prev) =>
                          prev
                            ? { ...prev, answers: { ...prev.answers, [q.id]: { ...ans, revealed: !ans.revealed } } }
                            : prev
                        )
                      }
                      className="px-3 py-1.5 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg hover:border-[#FF6A00]"
                    >
                      {ans.revealed ? 'Hide Solution' : 'Reveal Solution'}
                    </button>
                    {(['correct', 'partial', 'incorrect'] as const).map((mark) => (
                      <button
                        key={mark}
                        type="button"
                        onClick={() =>
                          setActiveQuiz((prev) =>
                            prev
                              ? { ...prev, answers: { ...prev.answers, [q.id]: { ...ans, result: mark } } }
                              : prev
                          )
                        }
                        className={`px-3 py-1.5 text-[12px] font-semibold rounded-lg border capitalize ${
                          ans.result === mark
                            ? mark === 'correct'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : mark === 'partial'
                              ? 'bg-amber-500 text-[#292723] border-amber-500'
                              : 'bg-rose-600 text-white border-rose-600'
                            : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                        }`}
                      >
                        Mark {mark}
                      </button>
                    ))}
                  </div>

                  {ans.revealed && (q.answerText || q.correctOptionIndex !== null) && (
                    <div className="rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] p-4 text-[13px]">
                      <p className="font-semibold text-[#FF6A00] mb-1">Answer Key</p>
                      {q.questionType === 'mcq' && q.correctOptionIndex !== null && q.options[q.correctOptionIndex] && (
                        <p className="font-semibold mb-1">
                          {String.fromCharCode(65 + q.correctOptionIndex)}. {q.options[q.correctOptionIndex]}
                        </p>
                      )}
                      {q.answerText && <p className="whitespace-pre-wrap">{q.answerText}</p>}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-3 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
                    <button
                      type="button"
                      disabled={activeQuiz.index === 0}
                      onClick={() => setActiveQuiz((prev) => (prev ? { ...prev, index: Math.max(0, prev.index - 1) } : prev))}
                      className="px-4 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl disabled:opacity-40"
                    >
                      Previous
                    </button>
                    {activeQuiz.index < activeQuiz.questions.length - 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveQuiz((prev) => (prev ? { ...prev, index: prev.index + 1 } : prev))
                        }
                        className="px-5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
                      >
                        Next Question
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={savingAttempt}
                        onClick={finalizeAndSaveQuiz}
                        className="px-5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl disabled:opacity-50"
                      >
                        {savingAttempt ? 'Saving…' : 'Finish & Save Attempt'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })()
          ) : (
            (() => {
              const draftResults: QuizAttemptAnswer[] = activeQuiz.questions.map((q) => {
                const a = activeQuiz.answers[q.id];
                const result: 'correct' | 'partial' | 'incorrect' =
                  a?.result ||
                  (q.questionType === 'mcq' && q.correctOptionIndex !== null && a?.selectedIdx === q.correctOptionIndex
                    ? 'correct'
                    : 'incorrect');
                return {
                  questionId: q.id,
                  result,
                  selectedOptionIndex: a?.selectedIdx ?? null,
                  userAnswerText: a?.text ?? '',
                  marksAwarded: result === 'correct' ? q.marks : result === 'partial' ? q.marks / 2 : 0,
                  maxMarks: q.marks || 1,
                  timeSpentSeconds: 0,
                };
              });
              const summary = summarizeQuizResults(draftResults);
              return (
                <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-[22px] font-bold flex items-center gap-2">
                        <CheckCircle2 className="w-6 h-6 text-[#FF6A00]" />
                        {activeQuiz.title} — Complete
                      </h2>
                      <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums mt-1">
                        {summary.correctCount} correct · {summary.partialCount} partial · {summary.incorrectCount} incorrect · Time {formatSeconds(activeQuiz.elapsedSeconds)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-4xl font-bold text-[#FF6A00] tabular-nums">{summary.scorePct}%</p>
                    </div>
                  </div>
                  {!activeQuiz.savedAttemptId && (
                    <button
                      type="button"
                      disabled={savingAttempt}
                      onClick={finalizeAndSaveQuiz}
                      className="px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
                    >
                      {savingAttempt ? 'Saving…' : 'Save Attempt to History'}
                    </button>
                  )}
                  <div className="space-y-2.5">
                    {activeQuiz.questions.map((q, idx) => {
                      const r = draftResults[idx];
                      return (
                        <div
                          key={q.id}
                          className="p-4 rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-[14px] font-medium truncate">
                              {idx + 1}. {q.questionText}
                            </p>
                            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] capitalize">
                              Result: {r.result}
                            </p>
                          </div>
                          {r.result !== 'correct' && (
                            <div className="flex flex-wrap gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => onLogMistakeFromQuestion(q)}
                                className="px-2.5 py-1 text-[12px] font-semibold border border-rose-500/50 text-rose-600 dark:text-rose-400 rounded-lg"
                              >
                                Log Mistake
                              </button>
                              <button
                                type="button"
                                onClick={() => onAddQuestionToRevision(q)}
                                className="px-2.5 py-1 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                              >
                                + Revision
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveQuiz(null)}
                      className="px-4 py-2 text-[13px] font-semibold bg-[#292723] text-[#F5F0E6] rounded-xl"
                    >
                      New Quiz
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('history')}
                      className="px-4 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                    >
                      View Attempt History
                    </button>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* Attempt History Tab */}
      {tab === 'history' && (
        <div className="space-y-3">
          {quizAttempts.length === 0 ? (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-2">
              <History className="w-7 h-7 text-[#FF6A00] mx-auto" />
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193]">
                No quiz attempts recorded yet. Start a random or timed practice quiz to track progress.
              </p>
            </div>
          ) : (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {quizAttempts.map((a) => (
                <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[15px]">{a.title}</p>
                    <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums mt-0.5 capitalize">
                      {a.mode.replace('_', ' ')} · {a.totalQuestions} Qs · {a.correctCount}✓ {a.partialCount}~ {a.incorrectCount}✗ · {formatSeconds(a.timeSpentSeconds)} · {a.completedAtIso ? formatShortDate(a.completedAtIso.slice(0, 10)) : ''}
                    </p>
                  </div>
                  <span className="font-display text-[22px] font-bold text-[#FF6A00] tabular-nums">
                    {a.scorePct}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Question Create/Edit Modal */}
      {questionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveQuestion}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3">
              <h2 className="font-display text-[20px] font-bold">
                {editingQuestion ? 'Edit Question' : 'Add Question'}
              </h2>
              <button type="button" onClick={() => setQuestionModalOpen(false)} className="p-1 text-[#665F54] hover:text-[#292723]">
                <X className="w-5 h-5" />
              </button>
            </div>
            {qError && (
              <div className="flex items-center gap-2 text-[13px] text-rose-700 dark:text-rose-400 bg-rose-500/10 px-3 py-2 rounded-lg">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {qError}
              </div>
            )}
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Question</span>
              <textarea
                rows={3}
                required
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                placeholder="Write or paste the question…"
                className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              />
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px]">
              <label className="space-y-1">
                <span className="font-semibold">Type</span>
                <select value={qType} onChange={(e) => setQType(e.target.value as QuestionType)} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  {QUESTION_TYPE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>{t.shortLabel}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Difficulty</span>
                <select value={qDifficulty} onChange={(e) => setQDifficulty(e.target.value as QuestionDifficulty)} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  {QUESTION_DIFFICULTY_OPTIONS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Marks</span>
                <input type="number" min={0} max={100} step="0.5" value={qMarks} onChange={(e) => setQMarks(e.target.value)} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Year</span>
                <input type="text" value={qYear} onChange={(e) => setQYear(e.target.value)} placeholder="2025" className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
            </div>
            {qType === 'mcq' && (
              <div className="space-y-2 text-[13px]">
                <span className="font-semibold">Options (select the correct answer)</span>
                {qOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correctOption"
                      checked={qCorrectIdx === idx}
                      onChange={() => setQCorrectIdx(idx)}
                      aria-label={`Mark option ${idx + 1} correct`}
                    />
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) => {
                        const next = [...qOptions];
                        next[idx] = e.target.value;
                        setQOptions(next);
                      }}
                      placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                      className="flex-1 px-3 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                    />
                  </div>
                ))}
              </div>
            )}
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Model Answer / Solution</span>
              <textarea
                rows={3}
                value={qAnswer}
                onChange={(e) => setQAnswer(e.target.value)}
                placeholder="Key steps, formula, or explanation…"
                className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
              <label className="space-y-1">
                <span className="font-semibold">Subject</span>
                <select value={qSubjectId} onChange={(e) => { setQSubjectId(e.target.value); setQChapterId(''); }} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  <option value="">None</option>
                  {activeSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Chapter</span>
                <select value={qChapterId} onChange={(e) => setQChapterId(e.target.value)} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  <option value="">None</option>
                  {availableChaptersForForm.map((c) => <option key={c.id} value={c.id}>{c.number ? `${c.number}. ` : ''}{c.title}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Collection</span>
                <select value={qCollectionId} onChange={(e) => setQCollectionId(e.target.value)} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  <option value="">None</option>
                  {activeCollections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <label className="space-y-1">
                <span className="font-semibold">Source</span>
                <input type="text" value={qSource} onChange={(e) => setQSource(e.target.value)} placeholder="Textbook, Board PYQ, Sample Paper…" className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Tags (comma separated)</span>
                <input type="text" value={qTags} onChange={(e) => setQTags(e.target.value)} placeholder="trigonometry, formula, 3-mark" className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <label className="space-y-1">
                <span className="font-semibold">Attachment URL (optional, https://)</span>
                <input type="url" value={qAttachUrl} onChange={(e) => setQAttachUrl(e.target.value)} placeholder="https://…" className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Attachment Label</span>
                <input type="text" value={qAttachName} onChange={(e) => setQAttachName(e.target.value)} placeholder="Diagram link" className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
            </div>
            <label className="flex items-center gap-2 text-[13px] font-medium cursor-pointer">
              <input type="checkbox" checked={qMarked} onChange={(e) => setQMarked(e.target.checked)} />
              Mark for later review
            </label>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
              <button type="button" onClick={() => setQuestionModalOpen(false)} className="px-4 py-2 text-[13px] font-semibold bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl">
                Cancel
              </button>
              <button type="submit" disabled={savingQ} className="px-5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl disabled:opacity-50">
                {savingQ ? 'Saving…' : editingQuestion ? 'Save Changes' : 'Add Question'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Collection Modal */}
      {collectionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveCollection}
            className="w-full max-w-md bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3">
              <h2 className="font-display text-[19px] font-bold">
                {editingCollection ? 'Edit Collection' : 'New Collection'}
              </h2>
              <button type="button" onClick={() => setCollectionModalOpen(false)} className="p-1 text-[#665F54]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Title</span>
              <input type="text" required value={colTitle} onChange={(e) => setColTitle(e.target.value)} placeholder="e.g. Board PYQs 2024" className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
            </label>
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Subject (optional)</span>
              <select value={colSubjectId} onChange={(e) => setColSubjectId(e.target.value)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                <option value="">All Subjects</option>
                {activeSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Description</span>
              <textarea rows={2} value={colDesc} onChange={(e) => setColDesc(e.target.value)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
            </label>
            <div className="flex items-center gap-2">
              {COLLECTION_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColColor(c)}
                  className={`w-6 h-6 rounded-full border-2 ${colColor === c ? 'border-[#292723] dark:border-white scale-110' : 'border-transparent'}`}
                  style={{ backgroundColor: c }}
                  aria-label={`Select color ${c}`}
                />
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
              <button type="button" onClick={() => setCollectionModalOpen(false)} className="px-4 py-2 text-[13px] font-semibold bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl">Cancel</button>
              <button type="submit" disabled={savingCol} className="px-5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl disabled:opacity-50">
                {savingCol ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDeleteQ && (
        <ConfirmDialog
          open
          title="Delete question?"
          description="This permanently removes the question from your bank."
          confirmLabel="Delete"
          onConfirm={async () => {
            await onDeleteQuestion(confirmDeleteQ.id);
            setConfirmDeleteQ(null);
          }}
          onCancel={() => setConfirmDeleteQ(null)}
        />
      )}
      {confirmDeleteCol && (
        <ConfirmDialog
          open
          title="Delete collection?"
          description="Questions inside this collection will stay in your Question Bank."
          confirmLabel="Delete"
          onConfirm={async () => {
            await onDeleteCollection(confirmDeleteCol.id);
            setConfirmDeleteCol(null);
          }}
          onCancel={() => setConfirmDeleteCol(null)}
        />
      )}
    </div>
  );
}
