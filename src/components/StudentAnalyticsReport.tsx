import { useMemo, useState } from 'react';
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
  AlertTriangle,
  BookOpen,
  CheckSquare,
  Clock,
  Download,
  GraduationCap,
  Printer,
  RotateCcw,
} from 'lucide-react';
import type {
  MistakeRecord,
  QuestionRecord,
  TestRecord,
  TestType,
} from '../types/assessment';
import { TEST_TYPE_OPTIONS } from '../types/assessment';
import type { Chapter, Subject } from '../types/kmax';
import type { StudySessionRecord, StudyTaskRecord } from '../types/planning';
import type { RevisionItemRecord, RevisionLogRecord } from '../types/revision';
import {
  buildCsvContent,
  computeFullAnalyticsSnapshot,
  computeWeeklyStudyBars,
  triggerCsvDownload,
  type AnalyticsDateRange,
} from '../lib/assessmentMath';
import { calculateChapterProgress, formatMinutes } from '../lib/calculations';
import { getLocalDateKey } from '../lib/planningMath';
import type { AppPageId, RouteQuery } from '../lib/router';

interface StudentAnalyticsReportProps {
  workspaceName: string;
  subjects: Subject[];
  chapters: Chapter[];
  tasks: StudyTaskRecord[];
  studySessions: StudySessionRecord[];
  revisionItems: RevisionItemRecord[];
  revisionLogs: RevisionLogRecord[];
  questions: QuestionRecord[];
  mistakes: MistakeRecord[];
  tests: TestRecord[];
  onOpenChapter: (chapter: Chapter) => void;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
}

export function StudentAnalyticsReport({
  workspaceName,
  subjects,
  chapters,
  tasks,
  studySessions,
  revisionItems,
  revisionLogs,
  questions,
  mistakes,
  tests,
  onOpenChapter,
  onNavigateRoute,
}: StudentAnalyticsReportProps) {
  const todayKey = getLocalDateKey();
  const [dateRange, setDateRange] = useState<AnalyticsDateRange>('30d');
  const [subjectId, setSubjectId] = useState('all');
  const [testType, setTestType] = useState<'all' | TestType>('all');

  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const snap = useMemo(
    () =>
      computeFullAnalyticsSnapshot({
        subjects,
        chapters,
        tasks,
        studySessions,
        revisionItems,
        revisionLogs,
        mistakes,
        questions,
        tests,
        dateRange,
        subjectId,
        testType,
        todayKey,
      }),
    [subjects, chapters, tasks, studySessions, revisionItems, revisionLogs, mistakes, questions, tests, dateRange, subjectId, testType, todayKey]
  );

  const weeklyBars = useMemo(
    () => computeWeeklyStudyBars(snap.sessions, todayKey),
    [snap.sessions, todayKey]
  );

  const subjectSyllabusRows = useMemo(() => {
    return activeSubjects
      .filter((s) => subjectId === 'all' || s.id === subjectId)
      .map((s) => {
        const subCh = chapters.filter((c) => !c.archived && c.subjectId === s.id);
        const avg =
          subCh.length > 0
            ? Math.round(subCh.reduce((acc, c) => acc + calculateChapterProgress(c, s).percentage, 0) / subCh.length)
            : 0;
        const mins = snap.sessions
          .filter((sess) => sess.subjectId === s.id)
          .reduce((acc, sess) => acc + (sess.durationMinutes || 0), 0);
        const openM = snap.mistakes.filter((m) => m.subjectId === s.id && m.status !== 'resolved').length;
        const testRow = snap.testStats.bySubject.find((r) => r.subjectId === s.id);
        return {
          id: s.id,
          name: s.name,
          color: s.color,
          chapters: subCh.length,
          syllabusPct: avg,
          studyMinutes: mins,
          openMistakes: openM,
          avgTestPct: testRow?.avgPct ?? null,
        };
      });
  }, [activeSubjects, chapters, snap, subjectId]);

  const handleExportCsv = () => {
    const headers = [
      'Subject',
      'Chapters',
      'Syllabus %',
      'Study Minutes',
      'Open Mistakes',
      'Average Test %',
    ];
    const rows = subjectSyllabusRows.map((r) => [
      r.name,
      r.chapters,
      r.syllabusPct,
      r.studyMinutes,
      r.openMistakes,
      r.avgTestPct ?? '',
    ]);
    rows.push([]);
    rows.push(['Metric', 'Value', 'Range', dateRange]);
    rows.push(['Total Study Minutes', snap.totalStudyMinutes]);
    rows.push(['Tasks Completed', `${snap.completedTasks}/${snap.tasks.length}`]);
    rows.push(['Tasks Overdue', snap.overdueTasks]);
    rows.push(['Revisions Due', snap.dueRevisions]);
    rows.push(['Revisions Mastered', snap.masteredRevisions]);
    rows.push(['Open Mistakes', snap.mistakeStats.openCount]);
    rows.push(['Question Attempts', snap.totalQuestionAttempts]);
    rows.push(['Incorrect Queue', snap.incorrectQueueCount]);
    rows.push(['Average Test Score %', snap.testStats.averagePct ?? '']);
    triggerCsvDownload(`gradly-analytics-${dateRange}-${todayKey}.csv`, buildCsvContent(headers, rows));
  };

  return (
    <div className="space-y-6">
      {/* Report Toolbar */}
      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:border-0 print:p-0">
        <div>
          <h2 className="font-display text-[20px] font-bold">
            Detailed Report — {workspaceName}
          </h2>
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
            Live metrics across syllabus, study time, tasks, revision, mistakes, and tests.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="inline-flex rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] p-0.5 text-[12px] font-semibold">
            {(['7d', '30d', '90d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setDateRange(r)}
                className={`px-2.5 py-1.5 rounded-lg uppercase ${
                  dateRange === r
                    ? 'bg-[#FF6A00] text-[#292723]'
                    : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            aria-label="Filter analytics by subject"
            className="px-3 py-1.5 text-[12px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          >
            <option value="all">All Subjects</option>
            {activeSubjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            value={testType}
            onChange={(e) => setTestType(e.target.value as 'all' | TestType)}
            aria-label="Filter analytics by test type"
            className="px-3 py-1.5 text-[12px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          >
            <option value="all">All Test Types</option>
            {TEST_TYPE_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold bg-[#292723] text-[#F5F0E6] rounded-xl hover:opacity-90"
          >
            <Download className="w-3.5 h-3.5 text-[#FF6A00]" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl hover:border-[#FF6A00]"
          >
            <Printer className="w-3.5 h-3.5 text-[#FF6A00]" />
            Print View
          </button>
        </div>
      </div>

      {/* 5-Pillar KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onNavigateRoute('progress')}
          className="text-left rounded-2xl p-4 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
        >
          <BookOpen className="w-4 h-4 text-[#FF6A00] mb-1.5" />
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Syllabus Mastery</p>
          <p className="font-display text-2xl font-bold tabular-nums mt-0.5">{snap.syllabusAvg}%</p>
          <p className="text-[11px] text-[#665F54] dark:text-[#A9A193] tabular-nums">{snap.chapters.length} chapters</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigateRoute('sessions', subjectId !== 'all' ? { subject: subjectId } : {})}
          className="text-left rounded-2xl p-4 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
        >
          <Clock className="w-4 h-4 text-[#FF6A00] mb-1.5" />
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Study Time</p>
          <p className="font-display text-2xl font-bold tabular-nums mt-0.5">{formatMinutes(snap.totalStudyMinutes)}</p>
          <p className="text-[11px] text-[#665F54] dark:text-[#A9A193] tabular-nums">{snap.sessions.length} sessions</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigateRoute('tasks', subjectId !== 'all' ? { subject: subjectId } : {})}
          className="text-left rounded-2xl p-4 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
        >
          <CheckSquare className="w-4 h-4 text-[#FF6A00] mb-1.5" />
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Tasks Done</p>
          <p className="font-display text-2xl font-bold tabular-nums mt-0.5">{snap.taskCompletionPct}%</p>
          <p className="text-[11px] text-[#665F54] dark:text-[#A9A193] tabular-nums">{snap.completedTasks}/{snap.tasks.length} · {snap.overdueTasks} overdue</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigateRoute('revision', subjectId !== 'all' ? { subject: subjectId } : {})}
          className="text-left rounded-2xl p-4 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
        >
          <RotateCcw className="w-4 h-4 text-[#FF6A00] mb-1.5" />
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Revision</p>
          <p className="font-display text-2xl font-bold tabular-nums mt-0.5">{snap.completedRevisionsCount}</p>
          <p className="text-[11px] text-[#665F54] dark:text-[#A9A193] tabular-nums">{snap.dueRevisions} due · {snap.masteredRevisions} mastered</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigateRoute('mistakes', subjectId !== 'all' ? { subject: subjectId } : {})}
          className="text-left rounded-2xl p-4 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
        >
          <AlertTriangle className="w-4 h-4 text-[#FF6A00] mb-1.5" />
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">Open Mistakes</p>
          <p className="font-display text-2xl font-bold tabular-nums mt-0.5">{snap.mistakeStats.openCount}</p>
          <p className="text-[11px] text-[#665F54] dark:text-[#A9A193] tabular-nums">{snap.mistakeStats.resolvedCount} resolved</p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
          <h3 className="font-display text-[17px] font-bold mb-1">Last 7 Days Study Minutes</h3>
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mb-4">Logged timer, Pomodoro, and manual sessions.</p>
          <div className="h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyBars}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DDD4C3" strokeOpacity={0.5} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="minutes" name="Minutes" fill="#FF6A00" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
          <h3 className="font-display text-[17px] font-bold mb-1">Mistakes by Category</h3>
          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mb-4">Click any category in Mistake Notebook to drill down.</p>
          {snap.mistakeStats.total === 0 ? (
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] py-16 text-center">No mistakes logged in this range.</p>
          ) : (
            <div className="h-[210px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={snap.mistakeStats.byCategory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DDD4C3" strokeOpacity={0.5} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Mistakes" fill="#292723" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Tests Trend */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-[17px] font-bold flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#FF6A00]" />
              Test Score Trend (Normalised %)
            </h3>
            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
              Avg: {snap.testStats.averagePct !== null ? `${snap.testStats.averagePct}%` : '—'} · High: {snap.testStats.highestPct !== null ? `${snap.testStats.highestPct}%` : '—'} · Low: {snap.testStats.lowestPct !== null ? `${snap.testStats.lowestPct}%` : '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateRoute('tests', subjectId !== 'all' ? { subject: subjectId } : {})}
            className="text-[13px] font-semibold text-[#FF6A00] hover:underline print:hidden"
          >
            Open Tests &amp; Exams
          </button>
        </div>
        {snap.testStats.trendPoints.length < 2 ? (
          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] py-8 text-center">
            Record at least 2 scored tests in this range to plot a score trend.
          </p>
        ) : (
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={snap.testStats.trendPoints}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DDD4C3" strokeOpacity={0.5} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip />
                <Line type="monotone" dataKey="pct" name="Score %" stroke="#FF6A00" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Subject Comparison Table with Drill-Down */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3 overflow-x-auto">
        <h3 className="font-display text-[17px] font-bold">Subject Breakdown</h3>
        <table className="w-full text-left text-[13px] min-w-[560px]">
          <thead className="border-b border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193]">
            <tr>
              <th className="py-2 pr-3 font-semibold">Subject</th>
              <th className="py-2 px-3 font-semibold">Chapters</th>
              <th className="py-2 px-3 font-semibold">Syllabus %</th>
              <th className="py-2 px-3 font-semibold">Study Time</th>
              <th className="py-2 px-3 font-semibold">Open Mistakes</th>
              <th className="py-2 pl-3 font-semibold">Avg Test %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DDD4C3]/60 dark:divide-[#2F2C27] tabular-nums">
            {subjectSyllabusRows.map((row) => (
              <tr key={row.id} className="hover:bg-[#EAE2D3]/40 dark:hover:bg-[#24221E]/40">
                <td className="py-2.5 pr-3">
                  <button
                    type="button"
                    onClick={() => onNavigateRoute('subjectWorkspace', { subject: row.id, tab: 'analytics' })}
                    className="font-semibold hover:text-[#FF6A00] flex items-center gap-2"
                  >
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: row.color }} />
                    {row.name}
                  </button>
                </td>
                <td className="py-2.5 px-3">{row.chapters}</td>
                <td className="py-2.5 px-3 font-semibold">{row.syllabusPct}%</td>
                <td className="py-2.5 px-3">{formatMinutes(row.studyMinutes)}</td>
                <td className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => onNavigateRoute('mistakes', { subject: row.id })}
                    className="hover:text-[#FF6A00] hover:underline"
                  >
                    {row.openMistakes}
                  </button>
                </td>
                <td className="py-2.5 pl-3 font-semibold text-[#FF6A00]">
                  {row.avgTestPct !== null ? `${row.avgTestPct}%` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Weakest / Repeated Mistake Chapters */}
      {snap.mistakeStats.repeatedChapterIds.length > 0 && (
        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
          <h3 className="font-display text-[17px] font-bold">Chapters Needing Attention (Repeated Mistakes)</h3>
          <div className="flex flex-wrap gap-2">
            {snap.mistakeStats.repeatedChapterIds.map(([cid, count]) => {
              const ch = chapters.find((c) => c.id === cid);
              if (!ch) return null;
              const subj = subjectMap.get(ch.subjectId);
              return (
                <button
                  key={cid}
                  type="button"
                  onClick={() => onOpenChapter(ch)}
                  className="px-3 py-1.5 rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] text-[13px] font-medium"
                >
                  {subj ? `${subj.name}: ` : ''}{ch.title} <strong className="text-[#FF6A00] tabular-nums">({count})</strong>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
