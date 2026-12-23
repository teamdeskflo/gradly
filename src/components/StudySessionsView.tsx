import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  Check,
  CheckSquare,
  Clock,
  Coffee,
  History,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Star,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import type { Chapter, Subject, TimerDefaults, Workspace } from '../types/kmax';
import {
  POMODORO_PRESETS,
  type PersistedFocusTimer,
  type StudySessionMode,
  type StudySessionRecord,
  type StudyTaskRecord,
} from '../types/planning';
import type { CreateStudySessionInput } from '../lib/planningService';
import {
  addDaysToDateKey,
  computeTimerElapsedMs,
  formatClockSeconds,
  formatShortDate,
  getLocalDateKey,
} from '../lib/planningMath';
import { formatMinutes } from '../lib/calculations';
import type { AppPageId, RouteQuery } from '../lib/router';
import { Breadcrumbs } from './Breadcrumbs';
import { ConfirmDialog } from './ConfirmDialog';

interface StudySessionsViewProps {
  workspace: Workspace;
  subjects: Subject[];
  chapters: Chapter[];
  tasks: StudyTaskRecord[];
  sessions: StudySessionRecord[];
  activeTimer: PersistedFocusTimer | null;
  defaultTimerDefaults?: TimerDefaults;
  rulesBlocked?: boolean;
  initialSubjectId?: string;
  initialChapterId?: string;
  initialTaskId?: string;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onStartTimer: (params: {
    mode: 'stopwatch' | 'pomodoro';
    presetLabel: string;
    focusMinutes: number;
    breakMinutes: number;
    subjectId?: string;
    chapterId?: string;
    taskId?: string;
    title?: string;
  }) => void;
  onTogglePause: () => void;
  onSwitchPhase: () => void;
  onFinishTimer: (extra?: { notes?: string; focusRating?: number }) => Promise<void>;
  onDiscardTimer: () => void;
  onCreateManualSession: (input: CreateStudySessionInput) => Promise<void>;
  onUpdateSession: (
    sessionId: string,
    updates: Partial<{ notes: string; focusRating: number; archived: boolean }>
  ) => Promise<void>;
  onDeleteSession: (session: StudySessionRecord) => Promise<void>;
}

export function StudySessionsView({
  subjects,
  chapters,
  tasks,
  sessions,
  activeTimer,
  defaultTimerDefaults,
  rulesBlocked = false,
  initialSubjectId,
  initialChapterId,
  initialTaskId,
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onStartTimer,
  onTogglePause,
  onSwitchPhase,
  onFinishTimer,
  onDiscardTimer,
  onCreateManualSession,
  onUpdateSession,
  onDeleteSession,
}: StudySessionsViewProps) {
  const todayKey = getLocalDateKey();
  const [now, setNow] = useState(Date.now());

  const matchedDefaultPreset = defaultTimerDefaults
    ? POMODORO_PRESETS.find(
        (p) =>
          p.focusMinutes === defaultTimerDefaults.focusMinutes &&
          p.breakMinutes === defaultTimerDefaults.breakMinutes
      )
    : undefined;

  // Timer setup form state
  const [timerMode, setTimerMode] = useState<'pomodoro' | 'stopwatch'>('pomodoro');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(() =>
    defaultTimerDefaults ? (matchedDefaultPreset ? matchedDefaultPreset.id : 'custom') : '25/5'
  );
  const [customFocusMin, setCustomFocusMin] = useState(() =>
    String(defaultTimerDefaults?.focusMinutes ?? 45)
  );
  const [customBreakMin, setCustomBreakMin] = useState(() =>
    String(defaultTimerDefaults?.breakMinutes ?? 10)
  );
  const [setupSubjectId, setSetupSubjectId] = useState(initialSubjectId || '');
  const [setupChapterId, setSetupChapterId] = useState(initialChapterId || '');
  const [setupTaskId, setSetupTaskId] = useState(initialTaskId || '');
  const [setupTitle, setSetupTitle] = useState('');

  // Finish live timer reflection
  const [finishNotes, setFinishNotes] = useState('');
  const [finishRating, setFinishRating] = useState(4);
  const [finishing, setFinishing] = useState(false);

  // Manual study log form
  const [manualOpen, setManualOpen] = useState(false);
  const [mDate, setMDate] = useState(todayKey);
  const [mDuration, setMDuration] = useState('45');
  const [mMode, setMMode] = useState<StudySessionMode>('manual');
  const [mSubjectId, setMSubjectId] = useState(initialSubjectId || '');
  const [mChapterId, setMChapterId] = useState(initialChapterId || '');
  const [mTaskId, setMTaskId] = useState(initialTaskId || '');
  const [mRating, setMRating] = useState(4);
  const [mNotes, setMNotes] = useState('');
  const [mBusy, setMBusy] = useState(false);
  const [mError, setMError] = useState<string | null>(null);

  // History filters & inline edit
  const [historySubjectFilter, setHistorySubjectFilter] = useState(initialSubjectId || 'all');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editNotes, setEditNotes] = useState('');
  const [editRating, setEditRating] = useState(4);
  const [confirmDelete, setConfirmDelete] = useState<StudySessionRecord | null>(null);

  useEffect(() => {
    if (!activeTimer) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeTimer?.id, activeTimer?.paused, activeTimer?.lastResumedAtMs, activeTimer?.phase]);

  useEffect(() => {
    if (initialSubjectId) {
      setSetupSubjectId(initialSubjectId);
      setMSubjectId(initialSubjectId);
      setHistorySubjectFilter(initialSubjectId);
    }
  }, [initialSubjectId]);

  useEffect(() => {
    if (initialChapterId) {
      setSetupChapterId(initialChapterId);
      setMChapterId(initialChapterId);
    }
  }, [initialChapterId]);

  useEffect(() => {
    if (initialTaskId) {
      setSetupTaskId(initialTaskId);
      setMTaskId(initialTaskId);
    }
  }, [initialTaskId]);

  useEffect(() => {
    if (!defaultTimerDefaults) return;
    const match = POMODORO_PRESETS.find(
      (p) =>
        p.focusMinutes === defaultTimerDefaults.focusMinutes &&
        p.breakMinutes === defaultTimerDefaults.breakMinutes
    );
    if (match) {
      setSelectedPresetId(match.id);
    } else {
      setSelectedPresetId('custom');
      setCustomFocusMin(String(defaultTimerDefaults.focusMinutes));
      setCustomBreakMin(String(defaultTimerDefaults.breakMinutes));
    }
  }, [defaultTimerDefaults?.focusMinutes, defaultTimerDefaults?.breakMinutes]);

  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const activeSessions = useMemo(
    () =>
      sessions
        .filter((s) => !s.archived)
        .sort((a, b) => (b.endedAtIso || b.sessionDate).localeCompare(a.endedAtIso || a.sessionDate)),
    [sessions]
  );

  const stats = useMemo(() => {
    const weekAgo = addDaysToDateKey(todayKey, -6);
    let todayMins = 0;
    let weekMins = 0;
    let totalMins = 0;
    let ratingSum = 0;
    let ratingCount = 0;
    const bySubject = new Map<string, number>();

    for (const s of activeSessions) {
      totalMins += s.durationMinutes;
      if (s.sessionDate === todayKey) todayMins += s.durationMinutes;
      if (s.sessionDate >= weekAgo && s.sessionDate <= todayKey) weekMins += s.durationMinutes;
      if (s.focusRating > 0) {
        ratingSum += s.focusRating;
        ratingCount += 1;
      }
      const key = s.subjectId || '_general';
      bySubject.set(key, (bySubject.get(key) ?? 0) + s.durationMinutes);
    }

    return {
      todayMins,
      weekMins,
      totalMins,
      sessionCount: activeSessions.length,
      avgRating: ratingCount > 0 ? (ratingSum / ratingCount).toFixed(1) : '—',
      bySubject,
    };
  }, [activeSessions, todayKey]);

  const filteredHistory = useMemo(
    () =>
      activeSessions.filter(
        (s) => historySubjectFilter === 'all' || s.subjectId === historySubjectFilter
      ),
    [activeSessions, historySubjectFilter]
  );

  const setupChapters = setupSubjectId
    ? chapters.filter((c) => c.subjectId === setupSubjectId && !c.archived)
    : chapters.filter((c) => !c.archived);

  const setupTasks = tasks.filter(
    (t) =>
      !t.archived &&
      t.status !== 'completed' &&
      (!setupSubjectId || t.subjectId === setupSubjectId) &&
      (!setupChapterId || t.chapterId === setupChapterId || !t.chapterId)
  );

  const manualChapters = mSubjectId
    ? chapters.filter((c) => c.subjectId === mSubjectId && !c.archived)
    : chapters.filter((c) => !c.archived);

  const manualTasks = tasks.filter(
    (t) => !t.archived && (!mSubjectId || t.subjectId === mSubjectId)
  );

  const timerMetrics = activeTimer ? computeTimerElapsedMs(activeTimer, now) : null;
  const activeSeconds = timerMetrics ? Math.floor(timerMetrics.activeMs / 1000) : 0;
  const pausedSeconds = timerMetrics ? Math.floor(timerMetrics.pausedMs / 1000) : 0;
  const displaySeconds =
    activeTimer && timerMetrics
      ? activeTimer.mode === 'pomodoro' && timerMetrics.remainingMs !== null
        ? Math.ceil(timerMetrics.remainingMs / 1000)
        : activeSeconds
      : 0;

  const handleLaunchTimer = () => {
    let focusMinutes = 25;
    let breakMinutes = 5;
    let presetLabel = '25/5';
    if (selectedPresetId === 'custom') {
      focusMinutes = Math.min(240, Math.max(1, Number(customFocusMin) || 45));
      breakMinutes = Math.min(60, Math.max(1, Number(customBreakMin) || 10));
      presetLabel = `${focusMinutes}/${breakMinutes}`;
    } else {
      const preset = POMODORO_PRESETS.find((p) => p.id === selectedPresetId);
      if (preset) {
        focusMinutes = preset.focusMinutes;
        breakMinutes = preset.breakMinutes;
        presetLabel = preset.id;
      }
    }

    onStartTimer({
      mode: timerMode,
      presetLabel: timerMode === 'pomodoro' ? presetLabel : 'Stopwatch',
      focusMinutes,
      breakMinutes,
      subjectId: setupSubjectId,
      chapterId: setupChapterId,
      taskId: setupTaskId,
      title: setupTitle.trim(),
    });
  };

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setMError(null);
    const mins = Number(mDuration);
    if (Number.isNaN(mins) || mins < 1 || mins > 1440) {
      setMError('Duration must be between 1 and 1440 minutes.');
      return;
    }
    setMBusy(true);
    try {
      await onCreateManualSession({
        mode: mMode,
        durationMinutes: Math.round(mins),
        plannedMinutes: Math.round(mins),
        pausedSeconds: 0,
        sessionDate: mDate || todayKey,
        subjectId: mSubjectId,
        chapterId: mChapterId,
        taskId: mTaskId,
        focusRating: mRating,
        notes: mNotes.trim(),
      });
      setMNotes('');
      setManualOpen(false);
    } catch (err) {
      setMError(err instanceof Error ? err.message : 'Failed to log session.');
    } finally {
      setMBusy(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]';

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigateRoute('home') },
          { label: 'Study Sessions & Focus Timer' },
        ]}
        onBack={onBack}
      />

      {rulesBlocked && (
        <div className="rounded-2xl border border-[#FF6A00] bg-[#FCF9F4] dark:bg-[#191815] px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#FF6A00] shrink-0 mt-0.5" />
          <div className="text-[13px] text-[#292723] dark:text-[#F5F0E6]">
            <p className="font-semibold">
              Firestore rules for <code className="font-mono">studySessions</code> are not published yet on <code className="font-mono">trygradly</code>.
            </p>
            <p className="text-[#665F54] dark:text-[#A9A193] mt-0.5">
              Completed sessions are saved on this device and linked chapter minutes still sync to Firestore.
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            Study Sessions &amp; Focus Timer
          </h1>
          <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] mt-1">
            Run Pomodoro or stopwatch focus blocks linked to chapters and tasks. Paused time never counts, and timers survive refresh.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setManualOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-[14px] font-semibold bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl whitespace-nowrap"
        >
          <Plus className="w-4 h-4 text-[#FF6A00]" />
          {manualOpen ? 'Hide Manual Log' : 'Log Manual Session'}
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#FF6A00] text-[#292723] rounded-2xl p-5">
          <p className="text-[13px] font-semibold">Today&apos;s Focus</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1.5">
            {formatMinutes(stats.todayMins)}
          </p>
        </div>
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">Last 7 Days</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1.5">
            {formatMinutes(stats.weekMins)}
          </p>
        </div>
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5">
          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">Total Sessions</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1.5">
            {stats.sessionCount}
          </p>
        </div>
        <div className="bg-[#292723] dark:bg-[#191815] text-[#F5F0E6] border border-[#292723] dark:border-[#2F2C27] rounded-2xl p-5">
          <p className="text-[13px] text-[#A9A193]">Avg Focus Rating</p>
          <p className="font-display text-3xl font-bold tabular-nums mt-1.5">
            {stats.avgRating} / 5
          </p>
        </div>
      </div>

      {/* Live Timer Cockpit OR Launcher */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-7 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-5">
          {activeTimer && timerMetrics ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-[#FF6A00]">
                    {activeTimer.mode === 'pomodoro' ? (
                      <>
                        {activeTimer.phase === 'break' ? (
                          <Coffee className="w-3.5 h-3.5" />
                        ) : (
                          <Timer className="w-3.5 h-3.5" />
                        )}
                        {activeTimer.phase === 'break'
                          ? `Break Phase · Cycle ${activeTimer.pomodoroCycle}`
                          : `Pomodoro ${activeTimer.presetLabel} · Focus Cycle ${activeTimer.pomodoroCycle}`}
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5" /> Stopwatch Session
                      </>
                    )}
                  </span>
                  <h2 className="font-display text-[22px] font-bold mt-1">
                    {activeTimer.chapterId && chapterMap.get(activeTimer.chapterId)
                      ? chapterMap.get(activeTimer.chapterId)!.title
                      : activeTimer.taskId && taskMap.get(activeTimer.taskId)
                      ? taskMap.get(activeTimer.taskId)!.title
                      : activeTimer.title || 'Deep Study Session'}
                  </h2>
                  <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                    {activeTimer.subjectId && subjectMap.get(activeTimer.subjectId)?.name}
                    {activeTimer.taskId && taskMap.get(activeTimer.taskId)
                      ? ` · Task: ${taskMap.get(activeTimer.taskId)!.title}`
                      : ''}
                  </p>
                </div>

                <div
                  className={`px-3 py-1 rounded-lg text-[12px] font-semibold ${
                    activeTimer.paused
                      ? 'bg-[#EAE2D3] dark:bg-[#24221E] text-[#665F54] dark:text-[#A9A193]'
                      : 'bg-[#FF6A00]/15 text-[#FF6A00]'
                  }`}
                >
                  {activeTimer.paused ? 'Paused · Paused time excluded' : 'Running'}
                </div>
              </div>

              <div className="rounded-2xl bg-[#292723] dark:bg-[#10100E] text-[#F5F0E6] p-6 text-center space-y-2 border border-[#2F2C27]">
                <p className="text-[12px] uppercase tracking-wider text-[#A9A193]">
                  {activeTimer.mode === 'pomodoro'
                    ? activeTimer.phase === 'break'
                      ? 'Break Remaining'
                      : 'Focus Remaining'
                    : 'Active Study Time'}
                </p>
                <p className="font-display text-6xl font-bold tabular-nums tracking-tight">
                  {formatClockSeconds(displaySeconds)}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-4 text-[13px] text-[#A9A193] tabular-nums pt-1">
                  <span>Active logged: {formatClockSeconds(activeSeconds)}</span>
                  <span>·</span>
                  <span>Paused (not counted): {formatClockSeconds(pausedSeconds)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-[14px] font-semibold bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-xl"
                >
                  {activeTimer.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  {activeTimer.paused ? 'Resume' : 'Pause'}
                </button>

                {activeTimer.mode === 'pomodoro' && (
                  <button
                    type="button"
                    onClick={onSwitchPhase}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-[14px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
                  >
                    <ArrowRightLeft className="w-4 h-4 text-[#FF6A00]" />
                    {activeTimer.phase === 'focus' ? 'Switch to Break' : 'Start Next Focus'}
                  </button>
                )}

                {activeTimer.phase === 'focus' && (
                  <button
                    type="button"
                    disabled={finishing}
                    onClick={async () => {
                      setFinishing(true);
                      try {
                        await onFinishTimer({
                          notes: finishNotes.trim(),
                          focusRating: finishRating,
                        });
                        setFinishNotes('');
                      } finally {
                        setFinishing(false);
                      }
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    {finishing
                      ? 'Saving…'
                      : `Finish & Log (${Math.max(1, Math.round(activeSeconds / 60))}m)`}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onDiscardTimer}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-[14px] font-medium text-[#665F54] hover:text-red-500 rounded-xl"
                >
                  <RotateCcw className="w-4 h-4" />
                  Discard
                </button>
              </div>

              {activeTimer.phase === 'focus' && (
                <div className="pt-3 border-t border-[#DDD4C3] dark:border-[#2F2C27] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
                      Focus rating when saved
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setFinishRating(n)}
                          aria-label={`Rate focus ${n} out of 5`}
                          className={`p-1 rounded ${
                            finishRating >= n
                              ? 'text-[#FF6A00]'
                              : 'text-[#DDD4C3] dark:text-[#2F2C27]'
                          }`}
                        >
                          <Star className="w-4 h-4 fill-current" />
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={2000}
                    value={finishNotes}
                    onChange={(e) => setFinishNotes(e.target.value)}
                    placeholder="Optional reflection before finishing: what concepts clicked, or what to revise next?"
                    className={inputClass}
                  />
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[19px] font-semibold">Start Focus Timer</h2>
                <div className="inline-flex p-1 bg-[#EAE2D3] dark:bg-[#10100E] rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27]">
                  <button
                    type="button"
                    onClick={() => setTimerMode('pomodoro')}
                    className={`px-3 py-1 text-[13px] font-semibold rounded-lg ${
                      timerMode === 'pomodoro'
                        ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                        : 'text-[#665F54] dark:text-[#A9A193]'
                    }`}
                  >
                    Pomodoro
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimerMode('stopwatch')}
                    className={`px-3 py-1 text-[13px] font-semibold rounded-lg ${
                      timerMode === 'stopwatch'
                        ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                        : 'text-[#665F54] dark:text-[#A9A193]'
                    }`}
                  >
                    Stopwatch
                  </button>
                </div>
              </div>

              {timerMode === 'pomodoro' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {POMODORO_PRESETS.map((preset) => {
                      const active = selectedPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setSelectedPresetId(preset.id)}
                          className={`text-left rounded-xl p-3 border transition-colors ${
                            active
                              ? 'border-[#FF6A00] bg-[#FF6A00]/10'
                              : 'border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] hover:border-[#FF6A00]'
                          }`}
                        >
                          <p className="font-display text-[15px] font-bold">{preset.label}</p>
                          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                            {preset.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedPresetId('custom')}
                      className={`px-3 py-1.5 rounded-lg text-[13px] font-semibold border ${
                        selectedPresetId === 'custom'
                          ? 'border-[#FF6A00] bg-[#FF6A00]/15 text-[#FF6A00]'
                          : 'border-[#DDD4C3] dark:border-[#2F2C27]'
                      }`}
                    >
                      Custom interval
                    </button>
                    {selectedPresetId === 'custom' && (
                      <div className="flex items-center gap-2 text-[13px]">
                        <input
                          type="number"
                          min={1}
                          max={240}
                          value={customFocusMin}
                          onChange={(e) => setCustomFocusMin(e.target.value)}
                          className="w-20 px-2.5 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
                        />
                        <span>min focus /</span>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={customBreakMin}
                          onChange={(e) => setCustomBreakMin(e.target.value)}
                          className="w-16 px-2.5 py-1.5 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
                        />
                        <span>min break</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Subject
                  </label>
                  <select
                    value={setupSubjectId}
                    onChange={(e) => {
                      setSetupSubjectId(e.target.value);
                      setSetupChapterId('');
                    }}
                    className={inputClass}
                  >
                    <option value="">Any / General</option>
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
                    value={setupChapterId}
                    onChange={(e) => setSetupChapterId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">None</option>
                    {setupChapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.number ? `${c.number}. ` : ''}
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Linked task (optional)
                  </label>
                  <select
                    value={setupTaskId}
                    onChange={(e) => setSetupTaskId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">None</option>
                    {setupTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  maxLength={140}
                  value={setupTitle}
                  onChange={(e) => setSetupTitle(e.target.value)}
                  placeholder="Optional session goal (e.g. Solve 20 integration problems)"
                  className={`${inputClass} flex-1`}
                />
                <button
                  type="button"
                  onClick={handleLaunchTimer}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl whitespace-nowrap"
                >
                  <Play className="w-4 h-4" />
                  Start {timerMode === 'pomodoro' ? 'Pomodoro' : 'Stopwatch'}
                </button>
              </div>
            </>
          )}
        </section>

        {/* Subject Breakdown & Manual Log Panel */}
        <div className="xl:col-span-5 space-y-5">
          {manualOpen && (
            <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#FF6A00] rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[17px] font-semibold">Log Manual Study Session</h2>
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {mError && (
                <div className="px-3 py-2 text-[13px] bg-[#292723] text-[#F5F0E6] border border-[#FF6A00] rounded-xl">
                  {mError}
                </div>
              )}

              <form onSubmit={handleCreateManual} className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      value={mDate}
                      onChange={(e) => setMDate(e.target.value)}
                      className={`${inputClass} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                      Duration (mins)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      required
                      value={mDuration}
                      onChange={(e) => setMDuration(e.target.value)}
                      className={`${inputClass} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                      Mode
                    </label>
                    <select
                      value={mMode}
                      onChange={(e) => setMMode(e.target.value as StudySessionMode)}
                      className={inputClass}
                    >
                      <option value="manual">Manual Log</option>
                      <option value="pomodoro">Pomodoro</option>
                      <option value="stopwatch">Stopwatch</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                      Subject
                    </label>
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
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                      Chapter
                    </label>
                    <select
                      value={mChapterId}
                      onChange={(e) => setMChapterId(e.target.value)}
                      className={inputClass}
                    >
                      <option value="">None</option>
                      {manualChapters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.number ? `${c.number}. ` : ''}
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Linked Task
                  </label>
                  <select
                    value={mTaskId}
                    onChange={(e) => setMTaskId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">None</option>
                    {manualTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193]">
                    Focus rating
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setMRating(n)}
                        className={`p-1 ${
                          mRating >= n
                            ? 'text-[#FF6A00]'
                            : 'text-[#DDD4C3] dark:text-[#2F2C27]'
                        }`}
                      >
                        <Star className="w-4 h-4 fill-current" />
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  rows={2}
                  maxLength={2000}
                  value={mNotes}
                  onChange={(e) => setMNotes(e.target.value)}
                  placeholder="What did you cover in this offline/self-study session?"
                  className={inputClass}
                />

                <button
                  type="submit"
                  disabled={mBusy}
                  className="w-full py-2.5 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl disabled:opacity-50"
                >
                  {mBusy ? 'Saving…' : 'Save Manual Study Log'}
                </button>
              </form>
            </section>
          )}

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-[17px] font-semibold">Subject Time Breakdown</h2>
            {stats.bySubject.size === 0 ? (
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                Start a timer or log a manual session to see time invested per subject.
              </p>
            ) : (
              <div className="space-y-2.5">
                {Array.from(stats.bySubject.entries())
                  .sort((a, b) => b[1] - a[1])
                  .map(([subjId, mins]) => {
                    const subj = subjId !== '_general' ? subjectMap.get(subjId) : undefined;
                    const pct = stats.totalMins > 0 ? Math.round((mins / stats.totalMins) * 100) : 0;
                    return (
                      <div key={subjId} className="space-y-1">
                        <div className="flex items-center justify-between text-[13px] tabular-nums">
                          <span className="font-medium flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-sm"
                              style={{ backgroundColor: subj?.color ?? '#FF6A00' }}
                            />
                            {subj?.name ?? 'General Study'}
                          </span>
                          <span className="font-semibold">
                            {formatMinutes(mins)} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#EAE2D3] dark:bg-[#24221E] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: subj?.color ?? '#FF6A00',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Session History */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-[19px] font-semibold flex items-center gap-2">
            <History className="w-5 h-5 text-[#FF6A00]" />
            Session History ({filteredHistory.length})
          </h2>
          <select
            value={historySubjectFilter}
            onChange={(e) => setHistorySubjectFilter(e.target.value)}
            aria-label="Filter history by subject"
            className="px-3 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          >
            <option value="all">All subjects</option>
            {activeSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {filteredHistory.length === 0 ? (
          <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] py-6 text-center">
            No recorded study sessions yet.
          </p>
        ) : (
          <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
            {filteredHistory.map((sess) => {
              const subj = sess.subjectId ? subjectMap.get(sess.subjectId) : undefined;
              const ch = sess.chapterId ? chapterMap.get(sess.chapterId) : undefined;
              const task = sess.taskId ? taskMap.get(sess.taskId) : undefined;
              const isEditing = editingSessionId === sess.id;

              return (
                <li key={sess.id} className="py-3.5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-[16px] font-bold text-[#FF6A00] tabular-nums">
                          {sess.durationMinutes}m
                        </span>
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] capitalize">
                          {sess.mode}
                          {sess.presetLabel ? ` (${sess.presetLabel})` : ''}
                        </span>
                        <span className="text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                          {formatShortDate(sess.sessionDate)}
                        </span>
                        {sess.pausedSeconds > 0 && (
                          <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                            · {Math.round(sess.pausedSeconds / 60)}m paused excluded
                          </span>
                        )}
                        {sess.focusRating > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#FF6A00] tabular-nums">
                            <Star className="w-3 h-3 fill-current" /> {sess.focusRating}/5
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                        {subj && (
                          <button
                            type="button"
                            onClick={() => onNavigateRoute('subjectWorkspace', { subject: subj.id })}
                            className="inline-flex items-center gap-1 font-semibold hover:text-[#FF6A00]"
                          >
                            <BookOpen className="w-3.5 h-3.5 text-[#FF6A00]" />
                            {subj.name}
                          </button>
                        )}
                        {ch && (
                          <button
                            type="button"
                            onClick={() => onOpenChapter(ch)}
                            className="font-medium text-[#292723] dark:text-[#F5F0E6] hover:text-[#FF6A00] hover:underline"
                          >
                            {ch.number ? `${ch.number}. ` : ''}
                            {ch.title}
                          </button>
                        )}
                        {task && (
                          <button
                            type="button"
                            onClick={() => onNavigateRoute('tasks', { taskId: task.id })}
                            className="inline-flex items-center gap-1 text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] hover:underline"
                          >
                            <CheckSquare className="w-3.5 h-3.5" />
                            {task.title}
                          </button>
                        )}
                      </div>

                      {!isEditing && sess.notes && (
                        <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                          {sess.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSessionId(sess.id);
                          setEditNotes(sess.notes || '');
                          setEditRating(sess.focusRating || 4);
                        }}
                        aria-label="Edit session notes"
                        className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(sess)}
                        aria-label="Delete session"
                        className="p-1.5 rounded-lg text-[#665F54] hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await onUpdateSession(sess.id, {
                          notes: editNotes.trim(),
                          focusRating: editRating,
                        });
                        setEditingSessionId(null);
                      }}
                      className="rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-medium">Focus rating:</span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setEditRating(n)}
                              className={
                                editRating >= n ? 'text-[#FF6A00]' : 'text-[#DDD4C3] dark:text-[#2F2C27]'
                              }
                            >
                              <Star className="w-4 h-4 fill-current" />
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        className={inputClass}
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingSessionId(null)}
                          className="px-3 py-1.5 text-[12px] rounded-lg bg-[#EAE2D3] dark:bg-[#24221E]"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-3 py-1.5 text-[12px] font-semibold rounded-lg bg-[#FF6A00] text-[#292723]"
                        >
                          Save
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete study session?"
        description="Remove this logged study session from history? (Chapter totals already recorded are not reduced automatically.)"
        confirmLabel="Delete Session"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          await onDeleteSession(confirmDelete);
          setConfirmDelete(null);
        }}
      />
    </div>
  );
}
