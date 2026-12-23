import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Download,
  ExternalLink,
  GraduationCap,
  Link2,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import type { MistakeRecord, TestAttachment, TestRecord, TestType } from '../types/assessment';
import { TEST_TYPE_OPTIONS } from '../types/assessment';
import type { Chapter, Subject } from '../types/kmax';
import type { ScheduleEventRecord } from '../types/planning';
import {
  buildCsvContent,
  computeTestPercentage,
  computeTestStats,
  isSafeHttpUrl,
  triggerCsvDownload,
} from '../lib/assessmentMath';
import { formatShortDate, getLocalDateKey } from '../lib/planningMath';
import type { AppPageId, RouteQuery } from '../lib/router';
import { ConfirmDialog } from './ConfirmDialog';

interface TestsExamsViewProps {
  subjects: Subject[];
  chapters: Chapter[];
  tests: TestRecord[];
  scheduleEvents: ScheduleEventRecord[];
  mistakes: MistakeRecord[];
  initialSubjectId?: string;
  initialTestId?: string;
  onCreateTest: (input: {
    name: string;
    subjectId?: string;
    subjectIds?: string[];
    chapterIds?: string[];
    testType: TestType;
    date: string;
    maxMarks: number;
    marksObtained: number | null;
    timeAllowedMinutes?: number;
    timeTakenMinutes?: number;
    grade?: string;
    weakTopics?: string[];
    mistakesSummary?: string;
    improvementNotes?: string;
    attachments?: TestAttachment[];
    linkedEventId?: string;
  }) => Promise<string>;
  onUpdateTest: (id: string, updates: Partial<TestRecord>) => Promise<void>;
  onDeleteTest: (id: string) => Promise<void>;
  onLogMistakeFromTest: (test: TestRecord) => Promise<void>;
  onOpenChapter: (chapter: Chapter) => void;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
}

export function TestsExamsView({
  subjects,
  chapters,
  tests,
  scheduleEvents,
  mistakes,
  initialSubjectId = 'all',
  initialTestId,
  onCreateTest,
  onUpdateTest,
  onDeleteTest,
  onLogMistakeFromTest,
  onOpenChapter,
  onNavigateRoute,
}: TestsExamsViewProps) {
  const todayKey = getLocalDateKey();
  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);

  const [subjectFilter, setSubjectFilter] = useState(initialSubjectId || 'all');
  const [typeFilter, setTypeFilter] = useState<'all' | TestType>('all');
  const [highlightedId, setHighlightedId] = useState<string | null>(initialTestId ?? null);

  useEffect(() => {
    if (initialSubjectId) setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);
  useEffect(() => {
    if (initialTestId) setHighlightedId(initialTestId);
  }, [initialTestId]);

  const activeTests = useMemo(() => tests.filter((t) => !t.archived), [tests]);

  const filteredTests = useMemo(
    () =>
      activeTests.filter((t) => {
        if (subjectFilter !== 'all' && t.subjectId !== subjectFilter && !t.subjectIds.includes(subjectFilter)) {
          return false;
        }
        if (typeFilter !== 'all' && t.testType !== typeFilter) return false;
        return true;
      }),
    [activeTests, subjectFilter, typeFilter]
  );

  const stats = useMemo(
    () => computeTestStats(filteredTests, subjects),
    [filteredTests, subjects]
  );

  const unimportedCalendarTests = useMemo(() => {
    const linked = new Set(activeTests.map((t) => t.linkedEventId).filter(Boolean));
    return scheduleEvents.filter(
      (e) =>
        !e.archived &&
        e.kind === 'test_exam' &&
        !linked.has(e.id) &&
        (subjectFilter === 'all' || e.subjectId === subjectFilter)
    );
  }, [scheduleEvents, activeTests, subjectFilter]);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TestRecord | null>(null);
  const [tName, setTName] = useState('');
  const [tSubjectId, setTSubjectId] = useState('');
  const [tChapterIds, setTChapterIds] = useState<string[]>([]);
  const [tType, setTType] = useState<TestType>('chapter_test');
  const [tDate, setTDate] = useState(todayKey);
  const [tMaxMarks, setTMaxMarks] = useState('100');
  const [tMarksObtained, setTMarksObtained] = useState('');
  const [tTimeAllowed, setTTimeAllowed] = useState('60');
  const [tTimeTaken, setTTimeTaken] = useState('');
  const [tGrade, setTGrade] = useState('');
  const [tWeakTopics, setTWeakTopics] = useState('');
  const [tMistakesSummary, setTMistakesSummary] = useState('');
  const [tNotes, setTNotes] = useState('');
  const [tAttachments, setTAttachments] = useState<TestAttachment[]>([]);
  const [newAttName, setNewAttName] = useState('');
  const [newAttUrl, setNewAttUrl] = useState('');
  const [tLinkedEventId, setTLinkedEventId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<TestRecord | null>(null);

  const openNewModal = (fromEvent?: ScheduleEventRecord) => {
    setEditing(null);
    setTName(fromEvent?.title ?? '');
    setTSubjectId(fromEvent?.subjectId || (subjectFilter !== 'all' ? subjectFilter : activeSubjects[0]?.id ?? ''));
    setTChapterIds(fromEvent?.chapterId ? [fromEvent.chapterId] : []);
    setTType('chapter_test');
    setTDate(fromEvent?.date || todayKey);
    setTMaxMarks(fromEvent?.scoreMax ? String(fromEvent.scoreMax) : '100');
    setTMarksObtained(fromEvent?.scoreObtained !== null && fromEvent?.scoreObtained !== undefined ? String(fromEvent.scoreObtained) : '');
    setTTimeAllowed('60');
    setTTimeTaken('');
    setTGrade('');
    setTWeakTopics('');
    setTMistakesSummary('');
    setTNotes(fromEvent?.notes ?? '');
    setTAttachments([]);
    setNewAttName('');
    setNewAttUrl('');
    setTLinkedEventId(fromEvent?.id ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (t: TestRecord) => {
    setEditing(t);
    setTName(t.name);
    setTSubjectId(t.subjectId);
    setTChapterIds(t.chapterIds ?? []);
    setTType(t.testType);
    setTDate(t.date);
    setTMaxMarks(String(t.maxMarks || 100));
    setTMarksObtained(t.marksObtained !== null ? String(t.marksObtained) : '');
    setTTimeAllowed(String(t.timeAllowedMinutes || 0));
    setTTimeTaken(t.timeTakenMinutes ? String(t.timeTakenMinutes) : '');
    setTGrade(t.grade ?? '');
    setTWeakTopics((t.weakTopics ?? []).join(', '));
    setTMistakesSummary(t.mistakesSummary ?? '');
    setTNotes(t.improvementNotes ?? '');
    setTAttachments(t.attachments ?? []);
    setNewAttName('');
    setNewAttUrl('');
    setTLinkedEventId(t.linkedEventId ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const addAttachmentLink = () => {
    if (!newAttName.trim() || !isSafeHttpUrl(newAttUrl.trim())) {
      setFormError('Attachment requires a label and a valid https:// or http:// link.');
      return;
    }
    setFormError(null);
    setTAttachments((prev) => [...prev.slice(0, 9), { name: newAttName.trim(), url: newAttUrl.trim(), kind: 'link' }]);
    setNewAttName('');
    setNewAttUrl('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!tName.trim()) {
      setFormError('Enter a test or exam name.');
      return;
    }
    const max = Math.max(1, Number(tMaxMarks) || 100);
    const obtained = tMarksObtained.trim() === '' ? null : Number(tMarksObtained);
    if (obtained !== null && (!Number.isFinite(obtained) || obtained < 0 || obtained > max)) {
      setFormError(`Marks obtained must be between 0 and ${max}.`);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: tName.trim(),
        subjectId: tSubjectId,
        subjectIds: tSubjectId ? [tSubjectId] : [],
        chapterIds: tChapterIds,
        testType: tType,
        date: tDate || todayKey,
        maxMarks: max,
        marksObtained: obtained,
        timeAllowedMinutes: Number(tTimeAllowed) || 0,
        timeTakenMinutes: Number(tTimeTaken) || 0,
        grade: tGrade.trim(),
        weakTopics: tWeakTopics.split(',').map((s) => s.trim()).filter(Boolean),
        mistakesSummary: tMistakesSummary.trim(),
        improvementNotes: tNotes.trim(),
        attachments: tAttachments,
        linkedEventId: tLinkedEventId,
      };
      if (editing) await onUpdateTest(editing.id, payload);
      else await onCreateTest(payload);
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save test.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Test Name', 'Subject', 'Type', 'Date', 'Marks Obtained', 'Max Marks', 'Normalised %', 'Grade', 'Weak Topics', 'Improvement Notes'];
    const rows = filteredTests.map((t) => [
      t.name,
      t.subjectId ? subjectMap.get(t.subjectId)?.name ?? '' : 'Multiple',
      TEST_TYPE_OPTIONS.find((o) => o.value === t.testType)?.label ?? t.testType,
      t.date,
      t.marksObtained ?? '',
      t.maxMarks,
      t.percentage ?? computeTestPercentage(t.marksObtained, t.maxMarks) ?? '',
      t.grade,
      (t.weakTopics ?? []).join('; '),
      t.improvementNotes,
    ]);
    triggerCsvDownload(`gradly-tests-${todayKey}.csv`, buildCsvContent(headers, rows));
  };

  const chaptersForForm = useMemo(
    () => chapters.filter((c) => !c.archived && (!tSubjectId || c.subjectId === tSubjectId)),
    [chapters, tSubjectId]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em]">
            Tests &amp; Exams
          </h1>
          <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] mt-1 tabular-nums">
            {stats.totalTests} tests · {stats.scoredTests} scored · Percentages are normalised across different max marks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredTests.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] rounded-xl hover:border-[#FF6A00] disabled:opacity-40"
          >
            <Download className="w-4 h-4 text-[#FF6A00]" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] rounded-xl hover:border-[#FF6A00]"
          >
            <Printer className="w-4 h-4 text-[#FF6A00]" />
            Print
          </button>
          <button
            type="button"
            onClick={() => openNewModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Record Test
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 print:hidden">
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3 py-2 text-[13px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
        >
          <option value="all">All Subjects</option>
          {activeSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | TestType)}
          className="px-3 py-2 text-[13px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
        >
          <option value="all">All Test Types</option>
          {TEST_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#FF6A00] text-[#292723] rounded-2xl p-5">
          <p className="text-[12px] font-semibold">Average Score</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1">
            {stats.averagePct !== null ? `${stats.averagePct}%` : '—'}
          </p>
          <p className="text-[12px] mt-1">{stats.scoredTests} scored test{stats.scoredTests === 1 ? '' : 's'}</p>
        </div>
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
          <p className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193]">Highest</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1">
            {stats.highestPct !== null ? `${stats.highestPct}%` : '—'}
          </p>
        </div>
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
          <p className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193]">Lowest</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1">
            {stats.lowestPct !== null ? `${stats.lowestPct}%` : '—'}
          </p>
        </div>
        <div className="bg-[#292723] dark:bg-[#191815] text-[#F5F0E6] border border-[#292723] dark:border-[#2F2C27] rounded-2xl p-5">
          <p className="text-[12px] font-medium text-[#A9A193]">Latest Trend</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1 flex items-center gap-1.5">
            <TrendingUp className="w-5 h-5 text-[#FF6A00]" />
            {stats.improvementDelta !== null
              ? `${stats.improvementDelta > 0 ? '+' : ''}${stats.improvementDelta}%`
              : '—'}
          </p>
          <p className="text-[12px] text-[#A9A193] mt-1">vs previous scored test</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
          <h2 className="font-display text-[17px] font-bold mb-1">Normalised Score Trend</h2>
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mb-4">All tests scaled to % for fair comparison.</p>
          {stats.trendPoints.length < 2 ? (
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] py-12 text-center">
              Record at least 2 scored tests to view a score trend line.
            </p>
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stats.trendPoints}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DDD4C3" strokeOpacity={0.5} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip />
                  <Line type="monotone" dataKey="pct" stroke="#FF6A00" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
          <h2 className="font-display text-[17px] font-bold mb-1">Subject Comparison</h2>
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mb-4">Average normalised % per subject.</p>
          {stats.bySubject.filter((s) => s.avgPct !== null).length === 0 ? (
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] py-12 text-center">
              Add scored tests linked to subjects to compare performance.
            </p>
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.bySubject.filter((s) => s.avgPct !== null)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DDD4C3" strokeOpacity={0.5} />
                  <XAxis dataKey="subjectName" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip />
                  <Bar dataKey="avgPct" name="Avg %" fill="#FF6A00" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Weak Topics */}
      {stats.weakTopicCounts.length > 0 && (
        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-[17px] font-bold">Recurring Weak Topics from Tests</h2>
          <div className="flex flex-wrap gap-2">
            {stats.weakTopicCounts.map((w) => (
              <span
                key={w.topic}
                className="px-3 py-1 rounded-lg bg-[#EAE2D3] dark:bg-[#24221E] text-[13px] font-medium tabular-nums"
              >
                {w.topic} <strong className="text-[#FF6A00]">×{w.count}</strong>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Unimported Calendar test events */}
      {unimportedCalendarTests.length > 0 && (
        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#FF6A00]/40 rounded-2xl p-5 space-y-3 print:hidden">
          <h2 className="font-display text-[16px] font-bold">Scheduled Tests in Calendar</h2>
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
            Promote any calendar test into a full Test Record to track weak topics, attachments, and trends.
          </p>
          <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
            {unimportedCalendarTests.map((ev) => (
              <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[14px] truncate">{ev.title}</p>
                  <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                    {formatShortDate(ev.date)} {ev.subjectId ? `· ${subjectMap.get(ev.subjectId)?.name ?? ''}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openNewModal(ev)}
                  className="px-3 py-1.5 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg shrink-0"
                >
                  Import &amp; Score
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Test Records List */}
      {filteredTests.length === 0 ? (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
          <GraduationCap className="w-7 h-7 text-[#FF6A00] mx-auto" />
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
            No tests recorded yet. Add chapter tests, mocks, or school exams to track scores and weak topics.
          </p>
          <button
            type="button"
            onClick={() => openNewModal()}
            className="px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
          >
            Record First Test
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTests.map((t) => {
            const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
            const pct = t.percentage ?? computeTestPercentage(t.marksObtained, t.maxMarks);
            const linkedMistakeCount = mistakes.filter((m) => !m.archived && m.testId === t.id).length;
            const typeDef = TEST_TYPE_OPTIONS.find((o) => o.value === t.testType);
            return (
              <div
                key={t.id}
                className={`bg-[#FCF9F4] dark:bg-[#191815] border rounded-2xl p-5 space-y-3 ${
                  highlightedId === t.id
                    ? 'border-[#FF6A00] ring-2 ring-[#FF6A00]/25'
                    : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span className="px-2 py-0.5 rounded bg-[#EAE2D3] dark:bg-[#24221E] font-semibold">
                        {typeDef?.label ?? t.testType}
                      </span>
                      {subj && (
                        <button
                          type="button"
                          onClick={() => onNavigateRoute('subjectWorkspace', { subject: subj.id, tab: 'tests' })}
                          className="font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] hover:underline"
                        >
                          {subj.name}
                        </button>
                      )}
                      <span className="text-[#665F54] dark:text-[#A9A193] tabular-nums">{formatShortDate(t.date)}</span>
                      {t.grade && <span className="font-semibold text-[#FF6A00]">Grade {t.grade}</span>}
                    </div>
                    <h3 className="font-display text-[18px] font-bold">{t.name}</h3>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {pct !== null ? (
                      <div className="text-right">
                        <p className="font-display text-[24px] font-bold text-[#FF6A00] tabular-nums leading-none">
                          {pct}%
                        </p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                          {t.marksObtained} / {t.maxMarks}
                        </p>
                      </div>
                    ) : (
                      <span className="text-[12px] font-semibold px-2.5 py-1 rounded bg-[#EAE2D3] dark:bg-[#24221E]">
                        Upcoming / Unscored
                      </span>
                    )}
                    <button type="button" onClick={() => openEditModal(t)} className="p-1.5 text-[#665F54] hover:text-[#FF6A00] print:hidden" aria-label="Edit test">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(t)} className="p-1.5 text-[#665F54] hover:text-rose-600 print:hidden" aria-label="Delete test">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {t.chapterIds?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {t.chapterIds.map((cid) => {
                      const ch = chapterMap.get(cid);
                      if (!ch) return null;
                      return (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => onOpenChapter(ch)}
                          className="text-[12px] px-2.5 py-0.5 rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
                        >
                          {ch.title}
                        </button>
                      );
                    })}
                  </div>
                )}

                {t.weakTopics?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                    <span className="font-semibold text-[#665F54] dark:text-[#A9A193]">Weak topics:</span>
                    {t.weakTopics.map((w) => (
                      <span key={w} className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-700 dark:text-rose-400 font-medium">
                        {w}
                      </span>
                    ))}
                  </div>
                )}

                {(t.mistakesSummary || t.improvementNotes) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px]">
                    {t.mistakesSummary && (
                      <div className="rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#665F54] mb-1">Mistakes Summary</p>
                        <p className="whitespace-pre-wrap">{t.mistakesSummary}</p>
                      </div>
                    )}
                    {t.improvementNotes && (
                      <div className="rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FF6A00] mb-1">Improvement Plan</p>
                        <p className="whitespace-pre-wrap">{t.improvementNotes}</p>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DDD4C3]/60 dark:border-[#2F2C27] text-[12px]">
                  <div className="flex flex-wrap items-center gap-3 text-[#665F54] dark:text-[#A9A193]">
                    {t.timeAllowedMinutes > 0 && (
                      <span className="tabular-nums">
                        Time: {t.timeTakenMinutes ? `${t.timeTakenMinutes}/` : ''}{t.timeAllowedMinutes}m
                      </span>
                    )}
                    {t.attachments?.map((att, idx) =>
                      att.kind === 'link' && isSafeHttpUrl(att.url) ? (
                        <a
                          key={idx}
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#FF6A00] hover:underline font-medium"
                        >
                          <Paperclip className="w-3 h-3" />
                          {att.name}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span key={idx} className="inline-flex items-center gap-1">
                          <Paperclip className="w-3 h-3" />
                          {att.name} (ref only)
                        </span>
                      )
                    )}
                  </div>
                  <div className="flex items-center gap-2 font-semibold print:hidden">
                    {linkedMistakeCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('mistakes', { subject: t.subjectId || undefined })}
                        className="text-[#FF6A00] hover:underline"
                      >
                        {linkedMistakeCount} linked mistake{linkedMistakeCount === 1 ? '' : 's'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onLogMistakeFromTest(t)}
                      className="px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-rose-500 text-rose-600 dark:text-rose-400"
                    >
                      Log Mistake
                    </button>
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
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3">
              <h2 className="font-display text-[20px] font-bold">{editing ? 'Edit Test Record' : 'Record Test / Exam'}</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-[#665F54]">
                <X className="w-5 h-5" />
              </button>
            </div>
            {formError && <p className="text-[13px] text-rose-600 bg-rose-500/10 px-3 py-2 rounded-lg">{formError}</p>}
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Test / Exam Name</span>
              <input type="text" required value={tName} onChange={(e) => setTName(e.target.value)} placeholder="e.g. Algebra Unit Test 1" className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
              <label className="space-y-1">
                <span className="font-semibold">Subject</span>
                <select value={tSubjectId} onChange={(e) => { setTSubjectId(e.target.value); setTChapterIds([]); }} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  <option value="">Multiple / General</option>
                  {activeSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Type</span>
                <select value={tType} onChange={(e) => setTType(e.target.value as TestType)} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl">
                  {TEST_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Date</span>
                <input type="date" required value={tDate} onChange={(e) => setTDate(e.target.value)} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px]">
              <label className="space-y-1">
                <span className="font-semibold">Marks Obtained</span>
                <input type="number" min={0} step="0.5" value={tMarksObtained} onChange={(e) => setTMarksObtained(e.target.value)} placeholder="Leave blank if upcoming" className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Max Marks</span>
                <input type="number" min={1} step="0.5" value={tMaxMarks} onChange={(e) => setTMaxMarks(e.target.value)} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Time Allowed (m)</span>
                <input type="number" min={0} value={tTimeAllowed} onChange={(e) => setTTimeAllowed(e.target.value)} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Time Taken (m)</span>
                <input type="number" min={0} value={tTimeTaken} onChange={(e) => setTTimeTaken(e.target.value)} className="w-full px-2.5 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
              </label>
            </div>
            {chaptersForForm.length > 0 && (
              <div className="space-y-1.5 text-[13px]">
                <span className="font-semibold">Linked Chapters</span>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {chaptersForForm.map((c) => {
                    const checked = tChapterIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setTChapterIds((prev) =>
                            checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-[12px] border ${
                          checked
                            ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723] font-semibold'
                            : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                        }`}
                      >
                        {c.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Weak Topics (comma separated)</span>
              <input type="text" value={tWeakTopics} onChange={(e) => setTWeakTopics(e.target.value)} placeholder="Quadratic equations, Word problems" className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
            </label>
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Mistakes Summary</span>
              <textarea rows={2} value={tMistakesSummary} onChange={(e) => setTMistakesSummary(e.target.value)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
            </label>
            <label className="block space-y-1 text-[13px]">
              <span className="font-semibold">Improvement Notes</span>
              <textarea rows={2} value={tNotes} onChange={(e) => setTNotes(e.target.value)} className="w-full px-3 py-2 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl" />
            </label>

            {/* Attachments (honestly link-based; no fake cloud upload) */}
            <div className="space-y-2 text-[13px] pt-2 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27]">
              <span className="font-semibold flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-[#FF6A00]" />
                Paper / Answer Sheet Links (https://)
              </span>
              <p className="text-[11px] text-[#665F54] dark:text-[#A9A193]">
                Save links to Google Drive, PDFs, or scanned answer sheets. Direct cloud file upload is not enabled in this workspace.
              </p>
              <div className="flex flex-wrap gap-2">
                <input type="text" value={newAttName} onChange={(e) => setNewAttName(e.target.value)} placeholder="Label (e.g. Answer Sheet)" className="flex-1 min-w-[140px] px-3 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg" />
                <input type="url" value={newAttUrl} onChange={(e) => setNewAttUrl(e.target.value)} placeholder="https://…" className="flex-[2] min-w-[180px] px-3 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg" />
                <button type="button" onClick={addAttachmentLink} className="px-3 py-1.5 text-[12px] font-semibold bg-[#292723] text-[#F5F0E6] rounded-lg">
                  Add Link
                </button>
              </div>
              {tAttachments.length > 0 && (
                <ul className="space-y-1">
                  {tAttachments.map((att, idx) => (
                    <li key={idx} className="flex items-center justify-between gap-2 text-[12px] bg-[#F5F0E6] dark:bg-[#10100E] px-3 py-1.5 rounded-lg">
                      <span className="truncate">{att.name} — {att.url || 'Ref only'}</span>
                      <button type="button" onClick={() => setTAttachments((p) => p.filter((_, i) => i !== idx))} className="text-rose-600">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#DDD4C3] dark:border-[#2F2C27]">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-[13px] font-semibold bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl disabled:opacity-50">
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Save Test'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDelete && (
        <ConfirmDialog
          open
          title="Delete test record?"
          description="This permanently removes this test and its score from your trends."
          confirmLabel="Delete"
          onConfirm={async () => {
            await onDeleteTest(confirmDelete.id);
            setConfirmDelete(null);
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
