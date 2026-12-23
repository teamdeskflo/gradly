import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  type Chapter,
  type ChapterDifficulty,
  type ChapterPriority,
  type Section,
  SUBJECT_COLOR_PALETTE,
  type Subject,
} from '../types/kmax';
import {
  MISTAKE_CATEGORY_OPTIONS,
  QUESTION_DIFFICULTY_OPTIONS,
  QUESTION_TYPE_OPTIONS,
  TEST_TYPE_OPTIONS,
  type MistakeCategory,
  type QuestionDifficulty,
  type QuestionType,
  type TestType,
} from '../types/assessment';
import { TASK_CATEGORIES, type StudyTaskCategory } from '../types/planning';
import type { CreateChapterInput, SubjectInput } from '../lib/firestoreService';
import type { CreateStudyTaskInput } from '../lib/planningService';
import type { MistakeInput, QuestionInput, TestInput } from '../lib/assessmentService';
import { getLocalDateKey } from '../lib/planningMath';

export type QuickAddTab = 'chapter' | 'subject' | 'task' | 'question' | 'mistake' | 'test';

interface QuickAddModalProps {
  open: boolean;
  defaultTab?: QuickAddTab;
  defaultSubjectId?: string;
  subjects: Subject[];
  sections: Section[];
  chapters?: Chapter[];
  chapterCountBySubject: Record<string, number>;
  onClose: () => void;
  onAddChapter: (input: CreateChapterInput) => Promise<void>;
  onAddSubject: (input: SubjectInput) => Promise<void>;
  onAddTask?: (input: CreateStudyTaskInput) => Promise<unknown>;
  onAddQuestion?: (input: QuestionInput) => Promise<unknown>;
  onAddMistake?: (input: MistakeInput) => Promise<unknown>;
  onAddTest?: (input: TestInput) => Promise<unknown>;
  onJumpTo?: (target: 'sessions' | 'notesStudio' | 'notes') => void;
}

export function QuickAddModal({
  open,
  defaultTab = 'chapter',
  defaultSubjectId,
  subjects,
  sections,
  chapters = [],
  chapterCountBySubject,
  onClose,
  onAddChapter,
  onAddSubject,
  onAddTask,
  onAddQuestion,
  onAddMistake,
  onAddTest,
  onJumpTo,
}: QuickAddModalProps) {
  const activeSubjects = subjects.filter((s) => !s.archived);
  const [tab, setTab] = useState<QuickAddTab>(defaultTab);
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

  const [taskTitle, setTaskTitle] = useState('');
  const [taskCategory, setTaskCategory] = useState<StudyTaskCategory>('study');
  const [taskPriority, setTaskPriority] = useState<ChapterPriority>('Normal');
  const [taskPlannedDate, setTaskPlannedDate] = useState(getLocalDateKey());
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskEstMinutes, setTaskEstMinutes] = useState('30');
  const [taskSubjectId, setTaskSubjectId] = useState(defaultSubjectId || '');
  const [taskChapterId, setTaskChapterId] = useState('');

  const [qText, setQText] = useState('');
  const [qType, setQType] = useState<QuestionType>('mcq');
  const [qDifficulty, setQDifficulty] = useState<QuestionDifficulty>('Medium');
  const [qSubjectId, setQSubjectId] = useState(defaultSubjectId || '');
  const [qChapterId, setQChapterId] = useState('');
  const [qAnswer, setQAnswer] = useState('');
  const [qMarks, setQMarks] = useState('1');

  const [mTitle, setMTitle] = useState('');
  const [mCategory, setMCategory] = useState<MistakeCategory>('conceptual');
  const [mSubjectId, setMSubjectId] = useState(defaultSubjectId || '');
  const [mChapterId, setMChapterId] = useState('');
  const [mWrong, setMWrong] = useState('');
  const [mPrevention, setMPrevention] = useState('');

  const [testName, setTestName] = useState('');
  const [testType, setTestType] = useState<TestType>('chapter_test');
  const [testDate, setTestDate] = useState(getLocalDateKey());
  const [testSubjectId, setTestSubjectId] = useState(defaultSubjectId || '');
  const [testMaxMarks, setTestMaxMarks] = useState('50');
  const [testObtained, setTestObtained] = useState('');

  useEffect(() => {
    if (!open) return;
    const allowed: Record<QuickAddTab, boolean> = {
      chapter: activeSubjects.length > 0,
      subject: true,
      task: Boolean(onAddTask),
      question: Boolean(onAddQuestion),
      mistake: Boolean(onAddMistake),
      test: Boolean(onAddTest),
    };
    setTab(
      allowed[defaultTab]
        ? defaultTab
        : activeSubjects.length === 0
        ? 'subject'
        : 'chapter'
    );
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
    setTaskTitle('');
    setTaskCategory('study');
    setTaskPriority('Normal');
    setTaskPlannedDate(getLocalDateKey());
    setTaskDueDate('');
    setTaskEstMinutes('30');
    setTaskSubjectId(defaultSubjectId || '');
    setTaskChapterId('');
    setQText('');
    setQType('mcq');
    setQDifficulty('Medium');
    setQSubjectId(defaultSubjectId || '');
    setQChapterId('');
    setQAnswer('');
    setQMarks('1');
    setMTitle('');
    setMCategory('conceptual');
    setMSubjectId(defaultSubjectId || '');
    setMChapterId('');
    setMWrong('');
    setMPrevention('');
    setTestName('');
    setTestType('chapter_test');
    setTestDate(getLocalDateKey());
    setTestSubjectId(defaultSubjectId || '');
    setTestMaxMarks('50');
    setTestObtained('');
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
  const taskChapters = taskSubjectId
    ? chapters.filter((c) => c.subjectId === taskSubjectId && !c.archived)
    : chapters.filter((c) => !c.archived);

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

  const handleSubmitTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddTask) return;
    setError(null);
    if (!taskTitle.trim()) {
      setError('Task title is required.');
      return;
    }
    const mins = taskEstMinutes ? Number(taskEstMinutes) : 0;
    if (Number.isNaN(mins) || mins < 0 || mins > 1440) {
      setError('Estimated minutes must be between 0 and 1440.');
      return;
    }
    setBusy(true);
    try {
      await onAddTask({
        title: taskTitle.trim(),
        category: taskCategory,
        priority: taskPriority,
        plannedDate: taskPlannedDate,
        dueDate: taskDueDate,
        estimatedMinutes: mins,
        subjectId: taskSubjectId,
        chapterId: taskChapterId,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add task.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddQuestion) return;
    setError(null);
    if (!qText.trim()) {
      setError('Question text is required.');
      return;
    }
    setBusy(true);
    try {
      await onAddQuestion({
        questionText: qText.trim(),
        questionType: qType,
        difficulty: qDifficulty,
        subjectId: qSubjectId,
        chapterId: qChapterId,
        answerText: qAnswer.trim(),
        marks: Math.max(0, Number(qMarks) || 1),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add question.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitMistake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddMistake) return;
    setError(null);
    if (!mTitle.trim()) {
      setError('Mistake title is required.');
      return;
    }
    setBusy(true);
    try {
      await onAddMistake({
        title: mTitle.trim(),
        category: mCategory,
        subjectId: mSubjectId,
        chapterId: mChapterId,
        whatWentWrong: mWrong.trim(),
        preventionNote: mPrevention.trim(),
        date: getLocalDateKey(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log mistake.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddTest) return;
    setError(null);
    if (!testName.trim()) {
      setError('Test name is required.');
      return;
    }
    const maxM = Number(testMaxMarks);
    if (!Number.isFinite(maxM) || maxM <= 0) {
      setError('Max marks must be greater than 0.');
      return;
    }
    const obtained = testObtained.trim() === '' ? null : Number(testObtained);
    if (obtained !== null && (!Number.isFinite(obtained) || obtained < 0 || obtained > maxM)) {
      setError(`Marks obtained must be between 0 and ${maxM}.`);
      return;
    }
    setBusy(true);
    try {
      await onAddTest({
        name: testName.trim(),
        testType,
        date: testDate || getLocalDateKey(),
        subjectId: testSubjectId,
        maxMarks: maxM,
        marksObtained: obtained,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add test.');
    } finally {
      setBusy(false);
    }
  };

  const tabItems: { id: QuickAddTab; label: string; show: boolean }[] = [
    { id: 'chapter', label: 'Chapter', show: true },
    { id: 'task', label: 'Task', show: Boolean(onAddTask) },
    { id: 'question', label: 'Question', show: Boolean(onAddQuestion) },
    { id: 'mistake', label: 'Mistake', show: Boolean(onAddMistake) },
    { id: 'test', label: 'Test', show: Boolean(onAddTest) },
    { id: 'subject', label: 'Subject', show: true },
  ];

  const qChapters = qSubjectId
    ? chapters.filter((c) => c.subjectId === qSubjectId && !c.archived)
    : chapters.filter((c) => !c.archived);
  const mChapters = mSubjectId
    ? chapters.filter((c) => c.subjectId === mSubjectId && !c.archived)
    : chapters.filter((c) => !c.archived);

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

        <div className="px-6 pt-4 space-y-2.5">
          <div className="flex flex-wrap gap-1 p-1 bg-[#EAE2D3] dark:bg-[#10100E] rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27]">
            {tabItems
              .filter((t) => t.show)
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setError(null);
                  }}
                  className={`flex-1 min-w-[72px] py-1.5 px-2 text-[12px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    tab === t.id
                      ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                      : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
          </div>
          {onJumpTo && (
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#665F54] dark:text-[#A9A193]">
              <span>Or jump to:</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onJumpTo('sessions');
                }}
                className="font-semibold text-[#FF6A00] hover:underline"
              >
                Log Study Session
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onJumpTo('notesStudio');
                }}
                className="font-semibold text-[#FF6A00] hover:underline"
              >
                New Studio Note
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onJumpTo('notes');
                }}
                className="font-semibold text-[#FF6A00] hover:underline"
              >
                Add Resource / Link
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="mx-6 mt-4 px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-xl">
            {error}
          </div>
        )}

        {tab === 'task' && onAddTask ? (
          <form onSubmit={handleSubmitTask} className="p-6 space-y-4">
            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                Task title
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Solve 25 PYQs on Thermodynamics"
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Category
                </label>
                <select
                  value={taskCategory}
                  onChange={(e) => setTaskCategory(e.target.value as StudyTaskCategory)}
                  className={inputClass}
                >
                  {TASK_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Priority
                </label>
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as ChapterPriority)}
                  className={inputClass}
                >
                  <option value="Low">Low</option>
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Plan date
                </label>
                <input
                  type="date"
                  value={taskPlannedDate}
                  onChange={(e) => setTaskPlannedDate(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Due date
                </label>
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Est. mins
                </label>
                <input
                  type="number"
                  min={0}
                  max={1440}
                  value={taskEstMinutes}
                  onChange={(e) => setTaskEstMinutes(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Subject (optional)
                </label>
                <select
                  value={taskSubjectId}
                  onChange={(e) => {
                    setTaskSubjectId(e.target.value);
                    setTaskChapterId('');
                  }}
                  className={inputClass}
                >
                  <option value="">General</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Chapter (optional)
                </label>
                <select
                  value={taskChapterId}
                  onChange={(e) => setTaskChapterId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">None</option>
                  {taskChapters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.number ? `${c.number}. ` : ''}
                      {c.title}
                    </option>
                  ))}
                </select>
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
                {busy ? 'Adding…' : 'Add Task'}
              </button>
            </div>
          </form>
        ) : tab === 'question' && onAddQuestion ? (
          <form onSubmit={handleSubmitQuestion} className="p-6 space-y-4">
            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                Question prompt
              </label>
              <textarea
                rows={3}
                required
                maxLength={2000}
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                placeholder="Type the question text…"
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Type
                </label>
                <select value={qType} onChange={(e) => setQType(e.target.value as QuestionType)} className={inputClass}>
                  {QUESTION_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.shortLabel}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Difficulty
                </label>
                <select value={qDifficulty} onChange={(e) => setQDifficulty(e.target.value as QuestionDifficulty)} className={inputClass}>
                  {QUESTION_DIFFICULTY_OPTIONS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Marks
                </label>
                <input type="number" min={0} max={100} value={qMarks} onChange={(e) => setQMarks(e.target.value)} className={`${inputClass} tabular-nums`} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Subject</label>
                <select
                  value={qSubjectId}
                  onChange={(e) => {
                    setQSubjectId(e.target.value);
                    setQChapterId('');
                  }}
                  className={inputClass}
                >
                  <option value="">General</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Chapter</label>
                <select value={qChapterId} onChange={(e) => setQChapterId(e.target.value)} className={inputClass}>
                  <option value="">None</option>
                  {qChapters.map((c) => (
                    <option key={c.id} value={c.id}>{c.number ? `${c.number}. ` : ''}{c.title}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Answer / explanation (optional)</label>
              <input type="text" maxLength={1500} value={qAnswer} onChange={(e) => setQAnswer(e.target.value)} placeholder="Key answer or hint" className={inputClass} />
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl disabled:opacity-60">{busy ? 'Saving…' : 'Add Question'}</button>
            </div>
          </form>
        ) : tab === 'mistake' && onAddMistake ? (
          <form onSubmit={handleSubmitMistake} className="p-6 space-y-4">
            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Mistake summary</label>
              <input type="text" required maxLength={180} value={mTitle} onChange={(e) => setMTitle(e.target.value)} placeholder="e.g. Forgot minus sign in integration by parts" className={inputClass} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Category</label>
                <select value={mCategory} onChange={(e) => setMCategory(e.target.value as MistakeCategory)} className={inputClass}>
                  {MISTAKE_CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Subject</label>
                <select
                  value={mSubjectId}
                  onChange={(e) => {
                    setMSubjectId(e.target.value);
                    setMChapterId('');
                  }}
                  className={inputClass}
                >
                  <option value="">General</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Chapter (optional)</label>
              <select value={mChapterId} onChange={(e) => setMChapterId(e.target.value)} className={inputClass}>
                <option value="">None</option>
                {mChapters.map((c) => (
                  <option key={c.id} value={c.id}>{c.number ? `${c.number}. ` : ''}{c.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">What went wrong</label>
              <textarea rows={2} maxLength={1000} value={mWrong} onChange={(e) => setMWrong(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">How to prevent it next time</label>
              <input type="text" maxLength={500} value={mPrevention} onChange={(e) => setMPrevention(e.target.value)} className={inputClass} />
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl disabled:opacity-60">{busy ? 'Saving…' : 'Log Mistake'}</button>
            </div>
          </form>
        ) : tab === 'test' && onAddTest ? (
          <form onSubmit={handleSubmitTest} className="p-6 space-y-4">
            <div>
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Test / Exam name</label>
              <input type="text" required maxLength={140} value={testName} onChange={(e) => setTestName(e.target.value)} placeholder="e.g. Unit Test 2 — Electrostatics" className={inputClass} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Type</label>
                <select value={testType} onChange={(e) => setTestType(e.target.value as TestType)} className={inputClass}>
                  {TEST_TYPE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Date</label>
                <input type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} className={`${inputClass} tabular-nums`} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Subject</label>
                <select value={testSubjectId} onChange={(e) => setTestSubjectId(e.target.value)} className={inputClass}>
                  <option value="">Multi / General</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Max marks</label>
                <input type="number" min={1} max={10000} value={testMaxMarks} onChange={(e) => setTestMaxMarks(e.target.value)} className={`${inputClass} tabular-nums`} />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">Obtained (opt.)</label>
                <input type="number" min={0} step="0.5" value={testObtained} onChange={(e) => setTestObtained(e.target.value)} placeholder="Pending" className={`${inputClass} tabular-nums`} />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl disabled:opacity-60">{busy ? 'Saving…' : 'Add Test'}</button>
            </div>
          </form>
        ) : tab === 'chapter' ? (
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
