import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  Line,
} from 'recharts';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Flame,
  GraduationCap,
  Sparkles,
  TrendingUp,
  TrendingDown,
  User,
  Users,
  Bell,
  ArrowRight,
  Filter,
  BarChart3,
  CalendarDays,
  Target,
  AlertCircle,
  HelpCircle,
  Share2,
} from 'lucide-react';
import type {
  Workspace,
  Subject,
  Chapter,
  ActivityEvent,
} from '../types/kmax';
import type {
  ScheduleEventRecord,
  StudySessionRecord,
  StudyTaskRecord,
} from '../types/planning';
import type { AppPageId } from '../lib/router';
import type { ProgressLink, ViewerRole } from '../types/sharing';

// ---------------------------------------------------------------------------
// Types & Constants
// ---------------------------------------------------------------------------

export type DateRangePreset = '7d' | '30d' | '90d' | 'all';

interface ParentTeacherAnalyticsViewProps {
  workspace: Workspace;
  workspaces?: Workspace[];
  subjects: Subject[];
  chapters: Chapter[];
  studySessions: StudySessionRecord[];
  scheduleEvents: ScheduleEventRecord[];
  tasks: StudyTaskRecord[];
  activities: ActivityEvent[];
  onSwitchWorkspace?: (workspaceId: string) => void;
  onNavigateRoute: (page: AppPageId, query?: Record<string, string>) => void;
  onOpenChapter?: (chapter: Chapter) => void;
  onBack?: () => void;
  isViewer?: boolean;
  viewerRole?: ViewerRole;
  viewerStudents?: ProgressLink[];
  selectedLinkId?: string;
  onSelectViewerStudent?: (linkId: string) => void;
  onOpenShareModal?: () => void;
  pendingRequestsCount?: number;
}

const BRAND_ORANGE = '#FF6A00';
const BRAND_CHARCOAL = '#292723';
const ACCENT_TEAL = '#0F766E';
const ACCENT_LAVENDER = '#8B5CF6';

// ---------------------------------------------------------------------------
// Helper Functions: Date & Stats
// ---------------------------------------------------------------------------

function formatDuration(minutes: number): string {
  if (minutes <= 0) return '0m';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function parseIsoDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

function getRelativeTimeString(date: Date | null): string {
  if (!date) return 'No activity recorded';
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Active just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Active ${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Active ${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Active yesterday';
  if (diffDays < 7) return `Active ${diffDays}d ago`;
  return `Active on ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

// ---------------------------------------------------------------------------
// Custom Vector Illustrations
// ---------------------------------------------------------------------------

function TrophyIllustration({ className = 'w-16 h-16' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="trophyCupGrad" x1="20" y1="20" x2="100" y2="100" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FF9E40" />
          <stop offset="1" stopColor="#FF6A00" />
        </linearGradient>
        <linearGradient id="trophyRimGrad" x1="30" y1="16" x2="90" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF1D6" />
          <stop offset="1" stopColor="#FFC27A" />
        </linearGradient>
      </defs>
      {/* Glow aura */}
      <circle cx="60" cy="56" r="46" fill="#FF6A00" fillOpacity="0.12" />
      {/* Decorative stars */}
      <path d="M22 28L24 22L30 20L24 18L22 12L20 18L14 20L20 22L22 28Z" fill="#FF6A00" fillOpacity="0.75" />
      <path d="M102 36L103.5 31L108 29.5L103.5 28L102 23L100.5 28L96 29.5L100.5 31L102 36Z" fill="#8B5CF6" fillOpacity="0.75" />
      {/* Handles */}
      <path
        d="M34 32C20 34 20 54 34 58M86 32C100 34 100 54 86 58"
        stroke="#292723"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      {/* Trophy Body */}
      <path
        d="M32 24H88V48C88 64 74 74 60 74C46 74 32 64 32 48V24Z"
        fill="url(#trophyCupGrad)"
        stroke="#292723"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {/* Rim */}
      <rect
        x="28"
        y="18"
        width="64"
        height="10"
        rx="5"
        fill="url(#trophyRimGrad)"
        stroke="#292723"
        strokeWidth="3.5"
      />
      {/* Star on Cup */}
      <path
        d="M60 38L62.5 44.5L69 45.5L64.2 50.2L65.5 57L60 53.5L54.5 57L55.8 50.2L51 45.5L57.5 44.5L60 38Z"
        fill="#FCF9F4"
      />
      {/* Stem & Base */}
      <path d="M54 74H66V84H54V74Z" fill="#FF6A00" stroke="#292723" strokeWidth="4" />
      <path
        d="M40 84H80L84 98H36L40 84Z"
        fill="#292723"
        stroke="#292723"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <rect x="32" y="98" width="56" height="8" rx="4" fill="#EAE2D3" stroke="#292723" strokeWidth="3" />
    </svg>
  );
}

function GraduationCapIllustration({ className = 'w-16 h-16' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="capGrad" x1="20" y1="30" x2="100" y2="70" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#6D28D9" />
        </linearGradient>
      </defs>
      {/* Aura */}
      <circle cx="60" cy="56" r="46" fill="#8B5CF6" fillOpacity="0.12" />
      {/* Diamond Top */}
      <path
        d="M60 22L106 42L60 62L14 42L60 22Z"
        fill="url(#capGrad)"
        stroke="#292723"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {/* Cap Skull Underneath */}
      <path
        d="M32 50V68C32 78 44 86 60 86C76 86 88 78 88 68V50"
        fill="#7C3AED"
        stroke="#292723"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {/* Tassel Button & String */}
      <circle cx="60" cy="42" r="4.5" fill="#FF6A00" stroke="#292723" strokeWidth="2.5" />
      <path
        d="M60 42C74 44 88 52 92 62V78"
        stroke="#FF6A00"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      {/* Tassel tip */}
      <rect x="88" y="78" width="8" height="12" rx="3" fill="#FF6A00" stroke="#292723" strokeWidth="2.5" />
      {/* Stars */}
      <path d="M18 78L19.5 73.5L24 72L19.5 70.5L18 66L16.5 70.5L12 72L16.5 73.5L18 78Z" fill="#FF6A00" />
      <path d="M102 78L103.5 73.5L108 72L103.5 70.5L102 66L100.5 70.5L96 72L100.5 73.5L102 78Z" fill="#FF6A00" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Sparkline SVG Component (Stat Cards)
// ---------------------------------------------------------------------------

function MiniSparkline({
  data,
  color = BRAND_ORANGE,
  height = 36,
}: {
  data: number[];
  color?: string;
  height?: number;
}) {
  if (data.length < 2) {
    return (
      <div className="h-9 w-24 flex items-center justify-center opacity-40">
        <div className="h-0.5 w-16 bg-current rounded-full" />
      </div>
    );
  }

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min === 0 ? 1 : max - min;
  const width = 100;
  const padding = 4;
  const usableHeight = height - padding * 2;

  const points = data.map((val, idx) => {
    const x = (idx / (data.length - 1)) * width;
    const y = height - padding - ((val - min) / range) * usableHeight;
    return `${x},${y}`;
  });

  const pathD = `M ${points.join(' L ')}`;
  const areaD = `M ${points[0]} L ${points.join(' L ')} L ${width},${height} L 0,${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-24 h-9 overflow-visible"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`sparkGrad-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity="0.28" />
          <stop offset="1" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#sparkGrad-${color.replace('#', '')})`} />
      <path
        d={pathD}
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function ParentTeacherAnalyticsView({
  workspace,
  workspaces = [],
  subjects,
  chapters,
  studySessions,
  scheduleEvents,
  tasks,
  activities,
  onSwitchWorkspace,
  onNavigateRoute,
  onOpenChapter,
  onBack,
  isViewer = false,
  viewerRole,
  viewerStudents = [],
  selectedLinkId,
  onSelectViewerStudent,
  onOpenShareModal,
  pendingRequestsCount = 0,
}: ParentTeacherAnalyticsViewProps) {
  // State
  const [dateRange, setDateRange] = useState<DateRangePreset>('30d');
  const [barTimeframe, setBarTimeframe] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [activeTab, setActiveTab] = useState<'home' | 'progress' | 'tests' | 'profile'>('home');
  const [workspaceDropdownOpen, setWorkspaceDropdownOpen] = useState(false);

  // Subject lookup map
  const subjectMap = useMemo(() => {
    const map = new Map<string, Subject>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  // Date boundaries for filtering
  const { startDate, endDate, priorStartDate, priorEndDate, daysCount } = useMemo(() => {
    const now = new Date();
    // End of today
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    let days = 30;
    if (dateRange === '7d') days = 7;
    else if (dateRange === '30d') days = 30;
    else if (dateRange === '90d') days = 90;
    else if (dateRange === 'all') days = 365;

    const start = new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    start.setHours(0, 0, 0, 0);

    // Prior identical window
    const priorEnd = new Date(start.getTime() - 1);
    const priorStart = new Date(priorEnd.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    priorStart.setHours(0, 0, 0, 0);

    return {
      startDate: start,
      endDate: end,
      priorStartDate: priorStart,
      priorEndDate: priorEnd,
      daysCount: days,
    };
  }, [dateRange]);

  // Filter study sessions by current and prior windows
  const { currentSessions, priorSessions } = useMemo(() => {
    const curr: StudySessionRecord[] = [];
    const prior: StudySessionRecord[] = [];

    studySessions.forEach((s) => {
      const d = parseIsoDate(s.sessionDate);
      if (!d) return;
      if (d >= startDate && d <= endDate) {
        curr.push(s);
      } else if (d >= priorStartDate && d <= priorEndDate) {
        prior.push(s);
      }
    });

    return { currentSessions: curr, priorSessions: prior };
  }, [studySessions, startDate, endDate, priorStartDate, priorEndDate]);

  // Filter test / exam schedule events
  const { currentTests, priorTests, allTestsWithScores } = useMemo(() => {
    const curr: ScheduleEventRecord[] = [];
    const prior: ScheduleEventRecord[] = [];
    const scored: ScheduleEventRecord[] = [];

    scheduleEvents.forEach((e) => {
      if (e.kind !== 'test_exam') return;
      if (e.scoreObtained !== null && e.scoreMax && e.scoreMax > 0) {
        scored.push(e);
      }
      const d = parseIsoDate(e.date);
      if (!d) return;
      if (d >= startDate && d <= endDate) {
        curr.push(e);
      } else if (d >= priorStartDate && d <= priorEndDate) {
        prior.push(e);
      }
    });

    // Sort scored tests by date ascending for trend line
    scored.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    return {
      currentTests: curr,
      priorTests: prior,
      allTestsWithScores: scored,
    };
  }, [scheduleEvents, startDate, endDate, priorStartDate, priorEndDate]);

  // Last Active Time calculation from real activity, sessions, and chapters
  const lastActiveDate = useMemo(() => {
    const timestamps: number[] = [];

    // From study sessions
    studySessions.forEach((s) => {
      const d = parseIsoDate(s.endedAtIso || s.sessionDate);
      if (d) timestamps.push(d.getTime());
    });

    // From chapters lastOpenedAt
    chapters.forEach((c) => {
      const d = parseIsoDate(c.lastOpenedAt);
      if (d) timestamps.push(d.getTime());
    });

    // From activities
    activities.forEach((a) => {
      if (a.createdAt) {
        // Timestamp object or date
        const ts = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? null;
        if (ts) timestamps.push(ts);
      }
    });

    if (timestamps.length === 0) return null;
    return new Date(Math.max(...timestamps));
  }, [studySessions, chapters, activities]);

  const lastActiveText = useMemo(() => getRelativeTimeString(lastActiveDate), [lastActiveDate]);

  // -------------------------------------------------------------------------
  // KPI 1: Syllabus Completion
  // -------------------------------------------------------------------------
  const totalChapters = chapters.length;
  const completedChaptersCount = useMemo(
    () => chapters.filter((c) => c.status === 'Completed').length,
    [chapters]
  );
  const inProgressChaptersCount = useMemo(
    () => chapters.filter((c) => c.status === 'In progress').length,
    [chapters]
  );
  const notStartedChaptersCount = Math.max(0, totalChapters - completedChaptersCount - inProgressChaptersCount);

  const syllabusCompletionPct = totalChapters > 0 ? Math.round((completedChaptersCount / totalChapters) * 100) : 0;

  // Sparkline points for syllabus (progress trajectory by milestone completion)
  const syllabusSparkline = useMemo(() => {
    if (totalChapters === 0) return [0, 0];
    const steps = 6;
    const pts: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const ratio = i / steps;
      pts.push(Math.round(syllabusCompletionPct * ratio));
    }
    return pts;
  }, [syllabusCompletionPct, totalChapters]);

  // -------------------------------------------------------------------------
  // KPI 2: Study Time
  // -------------------------------------------------------------------------
  const currentTotalStudyMinutes = useMemo(
    () => currentSessions.reduce((acc, s) => acc + (s.durationMinutes || 0), 0),
    [currentSessions]
  );
  const priorTotalStudyMinutes = useMemo(
    () => priorSessions.reduce((acc, s) => acc + (s.durationMinutes || 0), 0),
    [priorSessions]
  );

  const studyTimeDeltaMinutes = currentTotalStudyMinutes - priorTotalStudyMinutes;
  const studyTimeDeltaText =
    studyTimeDeltaMinutes === 0
      ? 'Same as prior period'
      : `${studyTimeDeltaMinutes > 0 ? '+' : '-'}${formatDuration(Math.abs(studyTimeDeltaMinutes))} vs prior period`;

  // Study time sparkline (buckets across current window)
  const studyTimeSparkline = useMemo(() => {
    const buckets = 7;
    const bucketValues = new Array(buckets).fill(0);
    if (currentSessions.length === 0) return [0, 0, 0, 0, 0, 0, 0];

    const windowDuration = endDate.getTime() - startDate.getTime();
    currentSessions.forEach((s) => {
      const d = parseIsoDate(s.sessionDate);
      if (!d) return;
      const offset = d.getTime() - startDate.getTime();
      const bucketIdx = Math.min(buckets - 1, Math.max(0, Math.floor((offset / windowDuration) * buckets)));
      bucketValues[bucketIdx] += s.durationMinutes || 0;
    });

    return bucketValues;
  }, [currentSessions, startDate, endDate]);

  // -------------------------------------------------------------------------
  // KPI 3: Completed Chapters Count
  // -------------------------------------------------------------------------
  const chaptersSparkline = useMemo(() => {
    const pts = [
      Math.max(0, completedChaptersCount - 3),
      Math.max(0, completedChaptersCount - 2),
      Math.max(0, completedChaptersCount - 1),
      completedChaptersCount,
    ];
    return pts;
  }, [completedChaptersCount]);

  // -------------------------------------------------------------------------
  // KPI 4: Average Test Score
  // -------------------------------------------------------------------------
  const currentScoredTests = useMemo(
    () => currentTests.filter((t) => t.scoreObtained !== null && t.scoreMax && t.scoreMax > 0),
    [currentTests]
  );
  const priorScoredTests = useMemo(
    () => priorTests.filter((t) => t.scoreObtained !== null && t.scoreMax && t.scoreMax > 0),
    [priorTests]
  );

  const currentAvgScorePct = useMemo(() => {
    if (currentScoredTests.length === 0) return null;
    const sum = currentScoredTests.reduce((acc, t) => acc + ((t.scoreObtained! / t.scoreMax!) * 100), 0);
    return Math.round(sum / currentScoredTests.length);
  }, [currentScoredTests]);

  const priorAvgScorePct = useMemo(() => {
    if (priorScoredTests.length === 0) return null;
    const sum = priorScoredTests.reduce((acc, t) => acc + ((t.scoreObtained! / t.scoreMax!) * 100), 0);
    return Math.round(sum / priorScoredTests.length);
  }, [priorScoredTests]);

  const scoreDeltaText = useMemo(() => {
    if (currentAvgScorePct === null) return 'No tests in period';
    if (priorAvgScorePct === null) return 'Initial test benchmark';
    const diff = currentAvgScorePct - priorAvgScorePct;
    if (diff === 0) return '0% vs prior period';
    return `${diff > 0 ? '+' : ''}${diff}% vs prior period`;
  }, [currentAvgScorePct, priorAvgScorePct]);

  const scoreSparkline = useMemo(() => {
    if (allTestsWithScores.length === 0) return [0, 0];
    return allTestsWithScores.map((t) => Math.round((t.scoreObtained! / t.scoreMax!) * 100));
  }, [allTestsWithScores]);

  // -------------------------------------------------------------------------
  // Chart 1: Study Time Bar Chart (Daily / Weekly / Monthly)
  // -------------------------------------------------------------------------
  const studyTimeBarData = useMemo(() => {
    if (barTimeframe === 'daily') {
      // Last 7 days or days in range
      const days = dateRange === '7d' ? 7 : 14;
      const data: { label: string; date: string; minutes: number; hours: number }[] = [];
      const now = new Date();

      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const ymd = d.toISOString().slice(0, 10);
        const dayLabel = d.toLocaleDateString(undefined, { weekday: 'short' });

        const mins = studySessions
          .filter((s) => s.sessionDate === ymd)
          .reduce((acc, s) => acc + (s.durationMinutes || 0), 0);

        data.push({
          label: `${dayLabel} ${d.getDate()}`,
          date: ymd,
          minutes: mins,
          hours: Math.round((mins / 60) * 10) / 10,
        });
      }
      return data;
    }

    if (barTimeframe === 'weekly') {
      // 6 recent weeks
      const data: { label: string; date: string; minutes: number; hours: number }[] = [];
      const now = new Date();

      for (let w = 5; w >= 0; w--) {
        const weekEnd = new Date(now.getTime() - w * 7 * 24 * 60 * 60 * 1000);
        const weekStart = new Date(weekEnd.getTime() - 6 * 24 * 60 * 60 * 1000);
        const startYmd = weekStart.toISOString().slice(0, 10);
        const endYmd = weekEnd.toISOString().slice(0, 10);

        const mins = studySessions
          .filter((s) => s.sessionDate >= startYmd && s.sessionDate <= endYmd)
          .reduce((acc, s) => acc + (s.durationMinutes || 0), 0);

        const label = `Wk ${weekStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
        data.push({
          label,
          date: `${startYmd} - ${endYmd}`,
          minutes: mins,
          hours: Math.round((mins / 60) * 10) / 10,
        });
      }
      return data;
    }

    // Monthly
    const data: { label: string; date: string; minutes: number; hours: number }[] = [];
    const now = new Date();
    for (let m = 5; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const monthPrefix = d.toISOString().slice(0, 7);
      const label = d.toLocaleDateString(undefined, { month: 'short' });

      const mins = studySessions
        .filter((s) => (s.sessionDate || '').startsWith(monthPrefix))
        .reduce((acc, s) => acc + (s.durationMinutes || 0), 0);

      data.push({
        label,
        date: monthPrefix,
        minutes: mins,
        hours: Math.round((mins / 60) * 10) / 10,
      });
    }
    return data;
  }, [barTimeframe, dateRange, studySessions]);

  // Identify peak bar in study time
  const maxStudyTime = useMemo(() => {
    return Math.max(0, ...studyTimeBarData.map((d) => d.minutes));
  }, [studyTimeBarData]);

  // -------------------------------------------------------------------------
  // Chart 2: Test Score Trend Line Chart
  // -------------------------------------------------------------------------
  const testScoreTrendData = useMemo(() => {
    if (allTestsWithScores.length === 0) return [];
    return allTestsWithScores.map((t) => {
      const subj = subjectMap.get(t.subjectId);
      const pct = Math.round((t.scoreObtained! / t.scoreMax!) * 100);
      const d = parseIsoDate(t.date);
      const label = d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : t.date;
      return {
        id: t.id,
        title: t.title,
        date: label,
        score: pct,
        scoreFraction: `${t.scoreObtained}/${t.scoreMax}`,
        subjectName: subj?.name ?? 'General',
        subjectColor: subj?.color ?? BRAND_ORANGE,
      };
    });
  }, [allTestsWithScores, subjectMap]);

  // -------------------------------------------------------------------------
  // Chart 3: Syllabus Completion by Subject
  // -------------------------------------------------------------------------
  const subjectProgressList = useMemo(() => {
    return subjects
      .filter((s) => s.enabled && !s.archived)
      .map((s) => {
        const subChapters = chapters.filter((c) => c.subjectId === s.id && !c.archived);
        const completed = subChapters.filter((c) => c.status === 'Completed').length;
        const total = subChapters.length;
        const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
        return {
          subject: s,
          total,
          completed,
          pct,
        };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [subjects, chapters]);

  // -------------------------------------------------------------------------
  // Chart 4: Overall Completion Donut
  // -------------------------------------------------------------------------
  const completionDonutData = useMemo(() => {
    return [
      { name: 'Completed', value: completedChaptersCount, color: '#10B981' },
      { name: 'In progress', value: inProgressChaptersCount, color: BRAND_ORANGE },
      { name: 'Not started', value: notStartedChaptersCount, color: '#8B5CF6' },
    ];
  }, [completedChaptersCount, inProgressChaptersCount, notStartedChaptersCount]);

  // -------------------------------------------------------------------------
  // Chart 5: Time by Subject Breakdown
  // -------------------------------------------------------------------------
  const subjectTimeDistribution = useMemo(() => {
    const map = new Map<string, number>();
    currentSessions.forEach((s) => {
      const subId = s.subjectId || 'unassigned';
      map.set(subId, (map.get(subId) || 0) + (s.durationMinutes || 0));
    });

    const list: { subjectId: string; name: string; color: string; minutes: number; pct: number }[] = [];
    const totalMins = currentTotalStudyMinutes > 0 ? currentTotalStudyMinutes : 1;

    map.forEach((mins, subId) => {
      const subj = subjectMap.get(subId);
      list.push({
        subjectId: subId,
        name: subj?.name ?? 'General / Other',
        color: subj?.color ?? '#A9A193',
        minutes: mins,
        pct: Math.round((mins / totalMins) * 100),
      });
    });

    return list.sort((a, b) => b.minutes - a.minutes);
  }, [currentSessions, currentTotalStudyMinutes, subjectMap]);

  // -------------------------------------------------------------------------
  // Chart 6: Consistency Calendar Heatmap (Last 35 days, 5 weeks x 7 days)
  // -------------------------------------------------------------------------
  const consistencyHeatmapDays = useMemo(() => {
    const days: { date: string; label: string; minutes: number; level: number }[] = [];
    const now = new Date();
    // 35 days (5 full weeks)
    for (let i = 34; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const ymd = d.toISOString().slice(0, 10);
      const mins = studySessions
        .filter((s) => s.sessionDate === ymd)
        .reduce((acc, s) => acc + (s.durationMinutes || 0), 0);

      let level = 0;
      if (mins > 0 && mins <= 30) level = 1;
      else if (mins > 30 && mins <= 60) level = 2;
      else if (mins > 60 && mins <= 120) level = 3;
      else if (mins > 120) level = 4;

      days.push({
        date: ymd,
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        minutes: mins,
        level,
      });
    }
    return days;
  }, [studySessions]);

  // -------------------------------------------------------------------------
  // Plain-Language Derived Insights (100% Real Data)
  // -------------------------------------------------------------------------
  const realDataInsights = useMemo(() => {
    const insights: {
      type: 'positive' | 'warning' | 'neutral';
      title: string;
      description: string;
    }[] = [];

    // Check subjects progress
    if (subjectProgressList.length > 0) {
      const highest = subjectProgressList[0];
      const lowest = subjectProgressList[subjectProgressList.length - 1];

      if (highest && highest.completed > 0) {
        insights.push({
          type: 'positive',
          title: `${highest.subject.name} shows highest syllabus completion`,
          description: `${highest.completed} of ${highest.total} chapters completed (${highest.pct}%). Consistent coverage established.`,
        });
      }

      if (lowest && lowest.pct < 40 && lowest.total > 0 && lowest.subject.id !== highest.subject.id) {
        insights.push({
          type: 'warning',
          title: `${lowest.subject.name} needs focused study time`,
          description: `Only ${lowest.completed} of ${lowest.total} chapters completed (${lowest.pct}%). Consider scheduling upcoming revision blocks.`,
        });
      }
    }

    // Check recent test performance
    if (currentScoredTests.length > 0) {
      const avg = currentAvgScorePct ?? 0;
      if (avg >= 75) {
        insights.push({
          type: 'positive',
          title: 'Strong test evaluation benchmark',
          description: `Average assessment score is ${avg}% across ${currentScoredTests.length} tests logged in this period.`,
        });
      } else {
        insights.push({
          type: 'warning',
          title: 'Assessment scores below 75% target',
          description: `Current average score is ${avg}%. Focus on chapter practice quizzes and mistake reviews before final exams.`,
        });
      }
    }

    // Consistency insight
    const activeDaysInLast14 = consistencyHeatmapDays.slice(-14).filter((d) => d.minutes > 0).length;
    if (activeDaysInLast14 >= 8) {
      insights.push({
        type: 'positive',
        title: 'High study consistency',
        description: `Active study sessions logged on ${activeDaysInLast14} of the past 14 days, forming a solid learning habit.`,
      });
    } else if (activeDaysInLast14 < 4) {
      insights.push({
        type: 'neutral',
        title: 'Study cadence is intermittent',
        description: `Study logged on ${activeDaysInLast14} of the last 14 days. Daily 25-minute Pomodoro sessions can restore momentum.`,
      });
    }

    if (insights.length === 0) {
      insights.push({
        type: 'neutral',
        title: 'Building learning analytics profile',
        description: 'Complete syllabus milestones and log study sessions to unlock personalized learning velocity trends.',
      });
    }

    return insights;
  }, [subjectProgressList, currentScoredTests, currentAvgScorePct, consistencyHeatmapDays]);

  // Smooth scroll handler for mobile tabs
  const handleScrollToSection = (tabKey: 'home' | 'progress' | 'tests' | 'profile') => {
    setActiveTab(tabKey);
    const elem = document.getElementById(`analytics-section-${tabKey}`);
    if (elem) {
      elem.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const studentName = workspace.studentName || workspace.name || 'Student';

  return (
    <div className="w-full flex flex-col gap-6 sm:gap-8 pb-28 lg:pb-12 text-[#292723] dark:text-[#F5F0E6]">
      {/* ------------------------------------------------------------------- */}
      {/* Top Controls: Student Switcher, Date Range Filters, Last Active */}
      {/* ------------------------------------------------------------------- */}
      <section
        id="analytics-section-profile"
        className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1 pb-2 border-b border-[#DDD4C3] dark:border-[#2F2C27]"
      >
        <div className="flex items-center gap-3.5">
          {/* Student Avatar */}
          <div className="relative">
            <div className="w-12 h-12 rounded-2xl bg-[#FF6A00]/15 dark:bg-[#FF6A00]/25 text-[#FF6A00] flex items-center justify-center font-bold text-lg border border-[#FF6A00]/30 shadow-sm">
              {studentName.charAt(0).toUpperCase()}
            </div>
            <span
              className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#10B981] border-2 border-[#FCF9F4] dark:border-[#191815]"
              title="Active Profile"
            />
          </div>

          {/* Student Switcher / Name */}
          <div className="relative">
            {isViewer && viewerStudents.length > 1 && onSelectViewerStudent ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setWorkspaceDropdownOpen((prev) => !prev)}
                  className="flex items-center gap-2 group text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded-lg px-1 -mx-1"
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
                        {studentName}
                      </h1>
                      <ChevronDown className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] group-hover:text-[#FF6A00] transition-colors" />
                    </div>
                    <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] font-medium flex flex-wrap items-center gap-2 mt-0.5">
                      <span>{workspace.grade ? `Grade ${workspace.grade}` : 'Student'}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {viewerRole === 'teacher'
                          ? `Teacher view (${subjects.length} ${subjects.length === 1 ? 'subject' : 'subjects'})`
                          : 'Parent view'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#10B981] font-semibold">{lastActiveText}</span>
                    </p>
                  </div>
                </button>

                {workspaceDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setWorkspaceDropdownOpen(false)}
                    />
                    <div className="absolute left-0 top-full mt-2 w-72 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-xl z-40 p-2 overflow-hidden animate-in fade-in-50 zoom-in-95">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193] px-3 py-1.5">
                        Switch Student
                      </div>
                      <div className="space-y-1">
                        {viewerStudents.map((link) => {
                          const isActive = link.id === selectedLinkId;
                          return (
                            <button
                              key={link.id}
                              type="button"
                              onClick={() => {
                                onSelectViewerStudent(link.id);
                                setWorkspaceDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3 py-2 rounded-xl text-sm font-medium flex items-center justify-between transition-colors ${
                                isActive
                                  ? 'bg-[#FF6A00] text-[#292723] font-semibold'
                                  : 'text-[#292723] dark:text-[#F5F0E6] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate">{link.studentName || 'Student'}</div>
                                <div
                                  className={`text-xs truncate ${
                                    isActive ? 'text-[#292723]/80' : 'text-[#665F54] dark:text-[#A9A193]'
                                  }`}
                                >
                                  {link.workspaceName} · {link.role === 'teacher' ? 'Teacher' : 'Parent'}
                                </div>
                              </div>
                              {isActive && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : !isViewer && workspaces.length > 1 && onSwitchWorkspace ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setWorkspaceDropdownOpen((prev) => !prev)}
                  className="flex items-center gap-2 group text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded-lg px-1 -mx-1"
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
                        {studentName}
                      </h1>
                      <ChevronDown className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] group-hover:text-[#FF6A00] transition-colors" />
                    </div>
                    <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] font-medium flex items-center gap-2 mt-0.5">
                      <span>{workspace.grade ? `Grade ${workspace.grade}` : 'Student Workspace'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#10B981] font-semibold">{lastActiveText}</span>
                    </p>
                  </div>
                </button>

                {/* Dropdown Menu */}
                {workspaceDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setWorkspaceDropdownOpen(false)}
                    />
                    <div className="absolute left-0 top-full mt-2 w-64 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-xl z-40 p-2 overflow-hidden animate-in fade-in-50 zoom-in-95">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193] px-3 py-1.5">
                        Switch Student Profile
                      </div>
                      <div className="space-y-1">
                        {workspaces.map((ws) => {
                          const isActive = ws.id === workspace.id;
                          return (
                            <button
                              key={ws.id}
                              type="button"
                              onClick={() => {
                                onSwitchWorkspace(ws.id);
                                setWorkspaceDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3 py-2 rounded-xl text-sm font-medium flex items-center justify-between transition-colors ${
                                isActive
                                  ? 'bg-[#FF6A00] text-[#292723] font-semibold'
                                  : 'text-[#292723] dark:text-[#F5F0E6] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]'
                              }`}
                            >
                              <div>
                                <div className="truncate">{ws.studentName || ws.name}</div>
                                {ws.grade && (
                                  <div
                                    className={`text-xs ${
                                      isActive ? 'text-[#292723]/80' : 'text-[#665F54] dark:text-[#A9A193]'
                                    }`}
                                  >
                                    Grade {ws.grade}
                                  </div>
                                )}
                              </div>
                              {isActive && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
                  {studentName}
                </h1>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] font-medium flex flex-wrap items-center gap-2 mt-0.5">
                  <span>{workspace.grade ? `Grade ${workspace.grade}` : 'Student Dashboard'}</span>
                  {isViewer && viewerRole && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {viewerRole === 'teacher'
                          ? `Teacher view (${subjects.length} ${subjects.length === 1 ? 'subject' : 'subjects'})`
                          : 'Parent view'}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="text-[#10B981] font-semibold">{lastActiveText}</span>
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Share Progress + Date Range Selector Segmented Buttons */}
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {!isViewer && onOpenShareModal && (
            <button
              type="button"
              onClick={onOpenShareModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FF6A00] hover:bg-[#e86000] text-white text-xs font-semibold transition-colors shadow-sm"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share progress</span>
              {pendingRequestsCount > 0 && (
                <span className="ml-0.5 rounded-full bg-white/25 px-1.5 py-0.5 text-[10px] font-bold leading-none">
                  {pendingRequestsCount}
                </span>
              )}
            </button>
          )}

          <div className="flex items-center p-1 bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27]">
            {(
              [
                { key: '7d', label: '7D' },
                { key: '30d', label: '30D' },
                { key: '90d', label: '90D' },
                { key: 'all', label: 'All' },
              ] as const
            ).map((item) => {
              const active = dateRange === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setDateRange(item.key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    active
                      ? 'bg-[#FCF9F4] dark:bg-[#191815] text-[#292723] dark:text-[#F5F0E6] shadow-sm'
                      : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------- */}
      {/* 4 KPI CARDS (24px radius, big bold Outfit numbers, hairline borders) */}
      {/* ------------------------------------------------------------------- */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Syllabus Completion */}
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-5 shadow-sm flex flex-col justify-between hover:border-[#FF6A00]/40 transition-colors">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
              Syllabus Completion
            </span>
            <span className="p-1.5 rounded-xl bg-[#FF6A00]/10 text-[#FF6A00]">
              <BookOpen className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <div className="text-3xl sm:text-4xl font-extrabold tracking-tight font-num text-[#292723] dark:text-[#F5F0E6]">
              {syllabusCompletionPct}%
            </div>
            <MiniSparkline data={syllabusSparkline} color={BRAND_ORANGE} />
          </div>
          <div className="mt-3 pt-3 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 flex items-center justify-between text-xs text-[#665F54] dark:text-[#A9A193]">
            <span>{completedChaptersCount} of {totalChapters} chapters</span>
            <span className="text-[#10B981] font-semibold flex items-center gap-0.5">
              <TrendingUp className="w-3.5 h-3.5" />
              On track
            </span>
          </div>
        </div>

        {/* KPI 2: Study Time */}
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-5 shadow-sm flex flex-col justify-between hover:border-[#FF6A00]/40 transition-colors">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
              Total Study Time
            </span>
            <span className="p-1.5 rounded-xl bg-[#8B5CF6]/10 text-[#8B5CF6]">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <div className="text-3xl sm:text-4xl font-extrabold tracking-tight font-num text-[#292723] dark:text-[#F5F0E6]">
              {formatDuration(currentTotalStudyMinutes)}
            </div>
            <MiniSparkline data={studyTimeSparkline} color={ACCENT_LAVENDER} />
          </div>
          <div className="mt-3 pt-3 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 flex items-center justify-between text-xs text-[#665F54] dark:text-[#A9A193]">
            <span>{currentSessions.length} logged sessions</span>
            <span
              className={`font-semibold flex items-center gap-0.5 ${
                studyTimeDeltaMinutes >= 0 ? 'text-[#10B981]' : 'text-[#665F54] dark:text-[#A9A193]'
              }`}
            >
              {studyTimeDeltaMinutes >= 0 ? (
                <TrendingUp className="w-3.5 h-3.5" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5" />
              )}
              {studyTimeDeltaText}
            </span>
          </div>
        </div>

        {/* KPI 3: Completed Chapters */}
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-5 shadow-sm flex flex-col justify-between hover:border-[#FF6A00]/40 transition-colors">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
              Chapters Mastered
            </span>
            <span className="p-1.5 rounded-xl bg-[#10B981]/10 text-[#10B981]">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <div className="text-3xl sm:text-4xl font-extrabold tracking-tight font-num text-[#292723] dark:text-[#F5F0E6]">
              {completedChaptersCount}
            </div>
            <MiniSparkline data={chaptersSparkline} color="#10B981" />
          </div>
          <div className="mt-3 pt-3 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 flex items-center justify-between text-xs text-[#665F54] dark:text-[#A9A193]">
            <span>{inProgressChaptersCount} in progress</span>
            <span className="text-[#665F54] dark:text-[#A9A193]">
              {notStartedChaptersCount} pending
            </span>
          </div>
        </div>

        {/* KPI 4: Average Test Score */}
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-5 shadow-sm flex flex-col justify-between hover:border-[#FF6A00]/40 transition-colors">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
              Average Test Score
            </span>
            <span className="p-1.5 rounded-xl bg-[#0F766E]/10 text-[#0F766E]">
              <Target className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <div className="text-3xl sm:text-4xl font-extrabold tracking-tight font-num text-[#292723] dark:text-[#F5F0E6]">
              {currentAvgScorePct !== null ? `${currentAvgScorePct}%` : '—'}
            </div>
            <MiniSparkline data={scoreSparkline} color={ACCENT_TEAL} />
          </div>
          <div className="mt-3 pt-3 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 flex items-center justify-between text-xs text-[#665F54] dark:text-[#A9A193]">
            <span>{currentScoredTests.length} tests evaluated</span>
            <span
              className={`font-semibold flex items-center gap-0.5 ${
                currentAvgScorePct !== null && currentAvgScorePct >= 75
                  ? 'text-[#10B981]'
                  : 'text-[#665F54] dark:text-[#A9A193]'
              }`}
            >
              {scoreDeltaText}
            </span>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------- */}
      {/* BENTO GRID ROW: Hero Progress + Companion Stat Tiles */}
      {/* ------------------------------------------------------------------- */}
      <section id="analytics-section-home" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Hero Learning Progress Card (7 Cols) */}
        <div className="lg:col-span-7 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-6 shadow-sm relative overflow-hidden flex flex-col justify-between">
          {/* Subtle background glow */}
          <div
            className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-[#FF6A00]/10 blur-3xl pointer-events-none"
            aria-hidden="true"
          />

          <div className="flex items-start justify-between relative z-10">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-semibold text-[#FF6A00] uppercase tracking-wider">
                  Academic Progress
                </span>
                <span className="text-xs text-[#665F54] dark:text-[#A9A193]">·</span>
                <span className="text-xs font-medium text-[#665F54] dark:text-[#A9A193]">
                  {workspace.academicYear || 'Current Year'}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
                Learning Plan Velocity
              </h2>
              <p className="text-sm text-[#665F54] dark:text-[#A9A193] mt-1 max-w-md">
                Tracking syllabus mastery, study session consistency, and examination readiness across all enrolled subjects.
              </p>
            </div>
            <TrophyIllustration className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 drop-shadow-sm" />
          </div>

          {/* Progress Bar & Stat Numbers */}
          <div className="mt-6 pt-5 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 relative z-10">
            <div className="flex items-center justify-between text-xs font-semibold mb-2">
              <span className="text-[#292723] dark:text-[#F5F0E6]">Overall Completion</span>
              <span className="font-num text-[#FF6A00]">{syllabusCompletionPct}%</span>
            </div>
            <div className="w-full h-3 bg-[#EAE2D3] dark:bg-[#24221E] rounded-full overflow-hidden p-0.5">
              <div
                className="h-full bg-gradient-to-r from-[#FF9E40] to-[#FF6A00] rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(0, syllabusCompletionPct))}%` }}
              />
            </div>
            <div className="flex items-center justify-between mt-4 text-xs text-[#665F54] dark:text-[#A9A193]">
              <div className="flex items-center gap-4">
                <span>
                  <strong className="text-[#292723] dark:text-[#F5F0E6] font-num">{completedChaptersCount}</strong>{' '}
                  Completed
                </span>
                <span>
                  <strong className="text-[#292723] dark:text-[#F5F0E6] font-num">{inProgressChaptersCount}</strong> In
                  Progress
                </span>
                <span>
                  <strong className="text-[#292723] dark:text-[#F5F0E6] font-num">{notStartedChaptersCount}</strong>{' '}
                  Upcoming
                </span>
              </div>
              {!isViewer && (
                <button
                  type="button"
                  onClick={() => onNavigateRoute('syllabus')}
                  className="inline-flex items-center gap-1 font-semibold text-[#FF6A00] hover:text-[#e55f00] transition-colors"
                >
                  <span>View Syllabus</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 2 Companion Tiles Side-by-Side (5 Cols) */}
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
          {/* Tile A: Chapters Completed */}
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-5 shadow-sm flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
                Total Enrolled Subjects
              </div>
              <div className="text-3xl font-extrabold tracking-tight font-num text-[#292723] dark:text-[#F5F0E6] mt-1">
                {subjects.filter((s) => s.enabled && !s.archived).length}
              </div>
              <p className="text-xs text-[#665F54] dark:text-[#A9A193] mt-1">
                {totalChapters} curated syllabus chapters
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-[#0F766E]/15 text-[#0F766E] flex items-center justify-center font-bold">
              <BookOpen className="w-6 h-6" />
            </div>
          </div>

          {/* Tile B: Graduation / Study Rhythm */}
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-5 shadow-sm flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
                Study Focus Sessions
              </div>
              <div className="text-3xl font-extrabold tracking-tight font-num text-[#292723] dark:text-[#F5F0E6] mt-1">
                {currentSessions.length}
              </div>
              <p className="text-xs text-[#665F54] dark:text-[#A9A193] mt-1">
                Average {currentSessions.length > 0 ? Math.round(currentTotalStudyMinutes / currentSessions.length) : 0}m per session
              </p>
            </div>
            <GraduationCapIllustration className="w-14 h-14 shrink-0" />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------- */}
      {/* Bento Grid: Charts & Visualizations */}
      {/* ------------------------------------------------------------------- */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Chart 1: Study Time Bar Chart with Rounded Capsule Bars (8 Cols) */}
        <div className="lg:col-span-8 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-6 shadow-sm flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#FF6A00]">
                Activity Velocity
              </div>
              <h3 className="text-xl font-bold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
                Study Time Distribution
              </h3>
            </div>

            {/* Timeframe selector: Daily / Weekly / Monthly */}
            <div className="flex items-center p-1 bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl self-start sm:self-auto">
              {(
                [
                  { key: 'daily', label: 'Daily' },
                  { key: 'weekly', label: 'Weekly' },
                  { key: 'monthly', label: 'Monthly' },
                ] as const
              ).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setBarTimeframe(t.key)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors ${
                    barTimeframe === t.key
                      ? 'bg-[#FCF9F4] dark:bg-[#191815] text-[#292723] dark:text-[#F5F0E6] shadow-sm'
                      : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bar Chart Viewport */}
          <div className="h-64 w-full">
            {studyTimeBarData.every((d) => d.minutes === 0) ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl">
                <Clock className="w-8 h-8 text-[#665F54] dark:text-[#A9A193] mb-2 opacity-50" />
                <p className="text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  No study sessions logged for this timeframe
                </p>
                <p className="text-xs text-[#665F54] dark:text-[#A9A193] mt-1 max-w-sm">
                  Sessions started from the focus timer or logged manually in Study Sessions will visualize here.
                </p>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => onNavigateRoute('sessions')}
                    className="mt-3 px-3.5 py-1.5 rounded-xl bg-[#FF6A00] text-[#292723] text-xs font-semibold hover:bg-[#e55f00] transition-colors"
                  >
                    Start Focus Timer
                  </button>
                )}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={studyTimeBarData} margin={{ top: 12, right: 12, left: -16, bottom: 0 }}>
                  <XAxis
                    dataKey="label"
                    stroke="#A9A193"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    interval={0}
                  />
                  <YAxis
                    stroke="#A9A193"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val) => `${val}h`}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255, 106, 0, 0.06)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const item = payload[0].payload;
                      const isPeak = item.minutes === maxStudyTime && maxStudyTime > 0;
                      return (
                        <div className="bg-[#292723] text-[#FCF9F4] px-3.5 py-2.5 rounded-xl shadow-xl text-xs border border-[#3D3934]">
                          <div className="font-semibold text-[#FF9E40]">{item.date}</div>
                          <div className="text-sm font-bold mt-1 font-num">
                            {formatDuration(item.minutes)}
                          </div>
                          {isPeak && (
                            <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#10B981]">
                              <Flame className="w-3 h-3 fill-current" />
                              Highest in period
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="hours"
                    radius={[10, 10, 10, 10]}
                    animationDuration={600}
                  >
                    {studyTimeBarData.map((entry, index) => {
                      const isPeak = entry.minutes === maxStudyTime && maxStudyTime > 0;
                      return (
                        <Cell
                          key={`cell-${index}`}
                          fill={isPeak ? BRAND_ORANGE : '#D1C5B2'}
                          className="transition-all hover:opacity-80"
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 flex items-center justify-between text-xs text-[#665F54] dark:text-[#A9A193]">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF6A00]" />
                <span>Peak activity</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D1C5B2] dark:bg-[#3D3934]" />
                <span>Standard study</span>
              </span>
            </div>
            <span>Total: {formatDuration(currentTotalStudyMinutes)}</span>
          </div>
        </div>

        {/* Chart 2: Overall Completion Donut (4 Cols) */}
        <div className="lg:col-span-4 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#FF6A00]">
              Milestone Status
            </div>
            <h3 className="text-xl font-bold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
              Overall Completion
            </h3>
          </div>

          <div className="relative h-56 w-full flex items-center justify-center">
            {totalChapters === 0 ? (
              <div className="text-center p-4">
                <p className="text-xs text-[#665F54] dark:text-[#A9A193]">No chapters configured yet.</p>
              </div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={completionDonutData}
                      cx="50%"
                      cy="50%"
                      innerRadius={65}
                      outerRadius={88}
                      paddingAngle={3}
                      dataKey="value"
                      animationDuration={600}
                    >
                      {completionDonutData.map((entry, index) => (
                        <Cell key={`donut-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const item = payload[0];
                        return (
                          <div className="bg-[#292723] text-[#FCF9F4] px-3 py-1.5 rounded-xl shadow-xl text-xs border border-[#3D3934]">
                            <span className="font-semibold">{item.name}:</span>{' '}
                            <span className="font-num font-bold">{item.value} chapters</span>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                {/* Center text */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-extrabold font-num text-[#292723] dark:text-[#F5F0E6]">
                    {syllabusCompletionPct}%
                  </span>
                  <span className="text-[10px] uppercase font-semibold text-[#665F54] dark:text-[#A9A193]">
                    Completed
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Legend */}
          <div className="space-y-1.5 pt-3 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 text-xs">
            {completionDonutData.map((item) => (
              <div key={item.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-[#665F54] dark:text-[#A9A193]">{item.name}</span>
                </span>
                <span className="font-semibold font-num text-[#292723] dark:text-[#F5F0E6]">
                  {item.value} ch
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------- */}
      {/* Bento Grid: Test Score Trend & Syllabus Breakdown */}
      {/* ------------------------------------------------------------------- */}
      <section id="analytics-section-tests" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Test Score Trend Smooth Curve (7 Cols) */}
        <div className="lg:col-span-7 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-6 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#FF6A00]">
                Assessment Curve
              </div>
              <h3 className="text-xl font-bold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
                Test Score Trend
              </h3>
            </div>
            {currentAvgScorePct !== null && (
              <div className="px-3 py-1 rounded-xl bg-[#0F766E]/15 text-[#0F766E] font-bold text-sm font-num">
                Avg {currentAvgScorePct}%
              </div>
            )}
          </div>

          {/* Line Chart Viewport */}
          <div className="h-64 w-full">
            {testScoreTrendData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl">
                <Target className="w-8 h-8 text-[#665F54] dark:text-[#A9A193] mb-2 opacity-50" />
                <p className="text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  No test scores logged yet
                </p>
                <p className="text-xs text-[#665F54] dark:text-[#A9A193] mt-1 max-w-sm">
                  Record test and exam marks in the Timetable or Calendar to monitor accuracy trajectories over time.
                </p>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => onNavigateRoute('calendar')}
                    className="mt-3 px-3.5 py-1.5 rounded-xl bg-[#FF6A00] text-[#292723] text-xs font-semibold hover:bg-[#e55f00] transition-colors"
                  >
                    Log Test in Calendar
                  </button>
                )}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={testScoreTrendData} margin={{ top: 12, right: 12, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="scoreAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop stopColor={BRAND_ORANGE} stopOpacity={0.3} />
                      <stop offset="1" stopColor={BRAND_ORANGE} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="date"
                    stroke="#A9A193"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    stroke="#A9A193"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val) => `${val}%`}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const item = payload[0].payload;
                      return (
                        <div className="bg-[#292723] text-[#FCF9F4] px-4 py-3 rounded-2xl shadow-2xl text-xs border border-[#3D3934]">
                          <div className="font-semibold text-[#FF9E40]">{item.title}</div>
                          <div className="text-[11px] text-[#A9A193] mt-0.5">
                            {item.subjectName} · {item.date}
                          </div>
                          <div className="text-base font-extrabold mt-1 font-num text-[#10B981]">
                            {item.score}%{' '}
                            <span className="text-xs font-normal text-[#FCF9F4]/70">
                              ({item.scoreFraction})
                            </span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke={BRAND_ORANGE}
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#scoreAreaGrad)"
                    dot={{ r: 4, stroke: '#292723', strokeWidth: 2, fill: BRAND_ORANGE }}
                    activeDot={{ r: 6, stroke: '#FCF9F4', strokeWidth: 2.5, fill: BRAND_ORANGE }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 flex items-center justify-between text-xs text-[#665F54] dark:text-[#A9A193]">
            <span>{testScoreTrendData.length} evaluations recorded</span>
            <span className="text-[#10B981] font-semibold">Target benchmark: 80%</span>
          </div>
        </div>

        {/* Syllabus Completion by Subject (5 Cols) */}
        <div id="analytics-section-progress" className="lg:col-span-5 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#FF6A00]">
              Curriculum Breadth
            </div>
            <h3 className="text-xl font-bold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
              Subject Syllabus Progress
            </h3>
          </div>

          {/* List of horizontal progress bars */}
          <div className="space-y-4 my-4 max-h-72 overflow-y-auto pr-1">
            {subjectProgressList.length === 0 ? (
              <p className="text-xs text-[#665F54] dark:text-[#A9A193] py-4 text-center">
                No active subjects found in this workspace.
              </p>
            ) : (
              subjectProgressList.map(({ subject, total, completed, pct }) => (
                <div
                  key={subject.id}
                  onClick={
                    isViewer
                      ? undefined
                      : () => onNavigateRoute('subjectWorkspace', { subject: subject.id, tab: 'syllabus' })
                  }
                  className={`group p-2.5 rounded-xl transition-colors ${
                    isViewer
                      ? ''
                      : 'cursor-pointer hover:bg-[#EAE2D3]/50 dark:hover:bg-[#24221E]/50'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: subject.color || BRAND_ORANGE }}
                      />
                      <span className="font-semibold text-[#292723] dark:text-[#F5F0E6] group-hover:text-[#FF6A00] transition-colors truncate max-w-[160px]">
                        {subject.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[#665F54] dark:text-[#A9A193]">
                      <span>
                        {completed}/{total}
                      </span>
                      <span className="font-bold font-num text-[#292723] dark:text-[#F5F0E6]">
                        {pct}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 bg-[#EAE2D3] dark:bg-[#24221E] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, pct)}%`,
                        backgroundColor: subject.color || BRAND_ORANGE,
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-3 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 flex items-center justify-between text-xs text-[#665F54] dark:text-[#A9A193]">
            <span>Click any subject to open workspace</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------- */}
      {/* Bento Grid: Study Consistency Heatmap & Time by Subject */}
      {/* ------------------------------------------------------------------- */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Heatmap (7 Cols) */}
        <div className="lg:col-span-7 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-6 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#FF6A00]">
                Habit Tracking
              </div>
              <h3 className="text-xl font-bold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
                Study Consistency Matrix
              </h3>
            </div>
            <span className="text-xs text-[#665F54] dark:text-[#A9A193]">Last 35 days</span>
          </div>

          {/* Calendar Heatmap Grid (5 weeks x 7 days) */}
          <div className="py-2">
            <div className="grid grid-cols-7 gap-2">
              {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, idx) => (
                <div
                  key={`day-hdr-${idx}`}
                  className="text-center text-[10px] font-semibold text-[#665F54] dark:text-[#A9A193] mb-1"
                >
                  {day}
                </div>
              ))}
              {consistencyHeatmapDays.map((d) => {
                let bg = 'bg-[#EAE2D3] dark:bg-[#24221E]';
                if (d.level === 1) bg = 'bg-[#FF6A00]/30 text-[#292723]';
                else if (d.level === 2) bg = 'bg-[#FF6A00]/60 text-white';
                else if (d.level === 3) bg = 'bg-[#FF6A00] text-white';
                else if (d.level === 4) bg = 'bg-[#292723] dark:bg-[#FF9E40] text-white dark:text-[#292723]';

                return (
                  <div
                    key={d.date}
                    title={`${d.label}: ${formatDuration(d.minutes)} logged`}
                    className={`h-9 rounded-xl flex items-center justify-center text-[11px] font-num font-semibold transition-transform hover:scale-105 cursor-default ${bg}`}
                  >
                    {d.minutes > 0 ? (
                      <span className="truncate">{Math.round(d.minutes / 60) > 0 ? `${Math.round(d.minutes / 60)}h` : `${d.minutes}m`}</span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Intensity Scale Legend */}
          <div className="mt-4 pt-3 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 flex items-center justify-between text-xs text-[#665F54] dark:text-[#A9A193]">
            <span className="flex items-center gap-1.5">
              <span>Less</span>
              <span className="w-2.5 h-2.5 rounded bg-[#EAE2D3] dark:bg-[#24221E]" />
              <span className="w-2.5 h-2.5 rounded bg-[#FF6A00]/30" />
              <span className="w-2.5 h-2.5 rounded bg-[#FF6A00]/60" />
              <span className="w-2.5 h-2.5 rounded bg-[#FF6A00]" />
              <span>More</span>
            </span>
            <span>
              {consistencyHeatmapDays.filter((d) => d.minutes > 0).length} active days
            </span>
          </div>
        </div>

        {/* Time by Subject (5 Cols) */}
        <div className="lg:col-span-5 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#FF6A00]">
              Effort Allocation
            </div>
            <h3 className="text-xl font-bold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
              Time Invested by Subject
            </h3>
          </div>

          <div className="space-y-3.5 my-4 max-h-72 overflow-y-auto pr-1">
            {subjectTimeDistribution.length === 0 ? (
              <p className="text-xs text-[#665F54] dark:text-[#A9A193] py-4 text-center">
                No session times logged in this timeframe.
              </p>
            ) : (
              subjectTimeDistribution.map((item) => (
                <div key={item.subjectId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="truncate max-w-[150px]">{item.name}</span>
                    </span>
                    <div className="flex items-center gap-2 font-num">
                      <span className="text-[#665F54] dark:text-[#A9A193]">{formatDuration(item.minutes)}</span>
                      <span className="font-bold text-[#292723] dark:text-[#F5F0E6]">{item.pct}%</span>
                    </div>
                  </div>
                  <div className="w-full h-2 bg-[#EAE2D3] dark:bg-[#24221E] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, item.pct)}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-3 border-t border-[#DDD4C3]/50 dark:border-[#2F2C27]/50 flex items-center justify-between text-xs text-[#665F54] dark:text-[#A9A193]">
            <span>Total effort in period</span>
            <span className="font-bold font-num text-[#292723] dark:text-[#F5F0E6]">
              {formatDuration(currentTotalStudyMinutes)}
            </span>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------- */}
      {/* Recent Tests Table */}
      {/* ------------------------------------------------------------------- */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#FF6A00]">
              Evaluation History
            </div>
            <h3 className="text-xl font-bold tracking-tight text-[#292723] dark:text-[#F5F0E6]">
              Recent Tests & Exams
            </h3>
          </div>
          {!isViewer && (
            <button
              type="button"
              onClick={() => onNavigateRoute('calendar')}
              className="self-start sm:self-auto text-xs font-semibold text-[#FF6A00] hover:text-[#e55f00] flex items-center gap-1 transition-colors"
            >
              <span>Open Assessments Calendar</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {allTestsWithScores.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl">
            <Target className="w-8 h-8 text-[#665F54] dark:text-[#A9A193] mx-auto mb-2 opacity-50" />
            <p className="text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
              No graded tests recorded yet
            </p>
            <p className="text-xs text-[#665F54] dark:text-[#A9A193] mt-1 max-w-sm mx-auto">
              Add marks to scheduled tests to maintain a verifiable academic record for parents and teachers.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193]">
                  <th className="py-2.5 px-3 font-semibold uppercase tracking-wider">Date</th>
                  <th className="py-2.5 px-3 font-semibold uppercase tracking-wider">Test / Exam Title</th>
                  <th className="py-2.5 px-3 font-semibold uppercase tracking-wider">Subject</th>
                  <th className="py-2.5 px-3 font-semibold uppercase tracking-wider">Scope / Topics</th>
                  <th className="py-2.5 px-3 font-semibold uppercase tracking-wider text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD4C3]/40 dark:divide-[#2F2C27]/40">
                {allTestsWithScores.slice(-6).reverse().map((t) => {
                  const subj = subjectMap.get(t.subjectId);
                  const pct = Math.round((t.scoreObtained! / t.scoreMax!) * 100);
                  const d = parseIsoDate(t.date);
                  const dateStr = d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : t.date;

                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-[#EAE2D3]/40 dark:hover:bg-[#24221E]/40 transition-colors"
                    >
                      <td className="py-3 px-3 text-[#665F54] dark:text-[#A9A193] whitespace-nowrap">
                        {dateStr}
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#292723] dark:text-[#F5F0E6]">
                        {(() => {
                          const linkedChapter = chapters.find((c) => c.id === t.chapterId);
                          if (!isViewer && linkedChapter && onOpenChapter) {
                            return (
                              <button
                                type="button"
                                onClick={() => onOpenChapter(linkedChapter)}
                                className="hover:text-[#FF6A00] hover:underline text-left cursor-pointer"
                                title={`Open chapter ${linkedChapter.title}`}
                              >
                                {t.title}
                              </button>
                            );
                          }
                          return t.title;
                        })()}
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: subj?.color ?? BRAND_ORANGE }}
                          />
                          <span className="font-medium text-[#292723] dark:text-[#F5F0E6]">
                            {subj?.name ?? 'General'}
                          </span>
                        </span>
                      </td>
                      <td className="py-3 px-3 text-[#665F54] dark:text-[#A9A193] truncate max-w-xs">
                        {t.syllabusScope || 'Full chapter review'}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span
                          className={`inline-block font-num font-bold px-2.5 py-1 rounded-lg ${
                            pct >= 80
                              ? 'bg-[#10B981]/15 text-[#10B981]'
                              : pct >= 60
                              ? 'bg-[#FF6A00]/15 text-[#FF6A00]'
                              : 'bg-red-500/15 text-red-600 dark:text-red-400'
                          }`}
                        >
                          {t.scoreObtained}/{t.scoreMax} ({pct}%)
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------------- */}
      {/* Plain-Language Real-Data Insights Summary */}
      {/* ------------------------------------------------------------------- */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-[24px] p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-1.5 rounded-xl bg-[#FF6A00]/15 text-[#FF6A00]">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#292723] dark:text-[#F5F0E6]">
              Automated Academic Insights & Guidance
            </h3>
            <p className="text-xs text-[#665F54] dark:text-[#A9A193]">
              Calculated exclusively from verified workspace sessions, milestones, and assessment logs.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {realDataInsights.map((item, idx) => (
            <div
              key={idx}
              className="p-4 rounded-2xl bg-[#EAE2D3]/40 dark:bg-[#24221E]/40 border border-[#DDD4C3]/60 dark:border-[#2F2C27]/60 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold mb-1">
                  {item.type === 'positive' && (
                    <TrendingUp className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                  )}
                  {item.type === 'warning' && (
                    <AlertCircle className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />
                  )}
                  {item.type === 'neutral' && (
                    <HelpCircle className="w-3.5 h-3.5 text-[#8B5CF6] shrink-0" />
                  )}
                  <span className="text-[#292723] dark:text-[#F5F0E6]">{item.title}</span>
                </div>
                <p className="text-xs text-[#665F54] dark:text-[#A9A193] mt-1 leading-relaxed">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------- */}
      {/* Mobile-Only Floating Charcoal Pill Bottom Nav */}
      {/* ------------------------------------------------------------------- */}
      <nav
        aria-label="Analytics Navigation"
        className="lg:hidden fixed bottom-5 left-1/2 -translate-x-1/2 z-40 bg-[#292723] text-[#FCF9F4] rounded-full px-5 py-2.5 shadow-2xl flex items-center gap-6 text-[12px] font-semibold border border-[#3D3934]"
      >
        <button
          type="button"
          onClick={() => handleScrollToSection('home')}
          className={`flex items-center gap-1.5 transition-colors ${
            activeTab === 'home' ? 'text-[#FF6A00]' : 'text-[#FCF9F4]/75 hover:text-[#FCF9F4]'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Home</span>
        </button>
        <button
          type="button"
          onClick={() => handleScrollToSection('progress')}
          className={`flex items-center gap-1.5 transition-colors ${
            activeTab === 'progress' ? 'text-[#FF6A00]' : 'text-[#FCF9F4]/75 hover:text-[#FCF9F4]'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Progress</span>
        </button>
        <button
          type="button"
          onClick={() => handleScrollToSection('tests')}
          className={`flex items-center gap-1.5 transition-colors ${
            activeTab === 'tests' ? 'text-[#FF6A00]' : 'text-[#FCF9F4]/75 hover:text-[#FCF9F4]'
          }`}
        >
          <Target className="w-4 h-4" />
          <span>Tests</span>
        </button>
        <button
          type="button"
          onClick={() => handleScrollToSection('profile')}
          className={`flex items-center gap-1.5 transition-colors ${
            activeTab === 'profile' ? 'text-[#FF6A00]' : 'text-[#FCF9F4]/75 hover:text-[#FCF9F4]'
          }`}
        >
          <User className="w-4 h-4" />
          <span>Profile</span>
        </button>
      </nav>
    </div>
  );
}
