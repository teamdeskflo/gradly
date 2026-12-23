import { useEffect, useState } from 'react';
import { ArrowRightLeft, Check, Coffee, Pause, Play, Timer, X } from 'lucide-react';
import type { Chapter, Subject } from '../types/kmax';
import type { PersistedFocusTimer, StudyTaskRecord } from '../types/planning';
import { computeTimerElapsedMs, formatClockSeconds } from '../lib/planningMath';

interface StudySessionBarProps {
  timer: PersistedFocusTimer | null;
  chapter: Chapter | null;
  subject?: Subject;
  task?: StudyTaskRecord | null;
  onTogglePause: () => void;
  onSwitchPhase: () => void;
  onFinish: () => Promise<void>;
  onDiscard: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onOpenSessionsPage: () => void;
}

function playSoftCompletionChime() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // ignore Web Audio restrictions
  }
}

export function StudySessionBar({
  timer,
  chapter,
  subject,
  task,
  onTogglePause,
  onSwitchPhase,
  onFinish,
  onDiscard,
  onOpenChapter,
  onOpenSessionsPage,
}: StudySessionBarProps) {
  const [now, setNow] = useState(Date.now());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!timer) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [timer?.id, timer?.paused, timer?.lastResumedAtMs, timer?.phase]);

  const metrics = timer ? computeTimerElapsedMs(timer, now) : null;

  useEffect(() => {
    if (!timer || !metrics?.completedPhase || timer.targetReachedNotified) return;
    playSoftCompletionChime();
  }, [timer, metrics?.completedPhase]);

  if (!timer || !metrics) return null;

  const activeSeconds = Math.floor(metrics.activeMs / 1000);
  const pausedSeconds = Math.floor(metrics.pausedMs / 1000);
  const displaySeconds =
    timer.mode === 'pomodoro' && metrics.remainingMs !== null
      ? Math.ceil(metrics.remainingMs / 1000)
      : activeSeconds;
  const minutesToSave = Math.max(1, Math.round(activeSeconds / 60));

  const titleLabel =
    chapter
      ? `${chapter.number ? `${chapter.number}. ` : ''}${chapter.title}`
      : task
      ? task.title
      : timer.title || 'Focus Session';

  const handleFinish = async () => {
    setSaving(true);
    try {
      await onFinish();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Active study session"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-3xl bg-[#292723] dark:bg-[#191815] text-[#F5F0E6] border border-[#FF6A00] rounded-2xl shadow-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
    >
      <button
        type="button"
        onClick={() => {
          if (chapter) onOpenChapter(chapter);
          else onOpenSessionsPage();
        }}
        className="flex items-center gap-3 min-w-0 text-left group flex-1"
      >
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
            timer.paused
              ? 'bg-[#A9A193]'
              : timer.phase === 'break'
              ? 'bg-[#0F766E]'
              : 'bg-[#FF6A00] animate-pulse'
          }`}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-[#A9A193] truncate flex items-center gap-1.5">
            {timer.mode === 'pomodoro' ? (
              <span className="text-[#FF6A00] font-semibold">
                {timer.phase === 'break'
                  ? `Break · ${timer.breakMinutes}m`
                  : `Pomodoro ${timer.presetLabel || `${timer.focusMinutes}/${timer.breakMinutes}`}`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Timer className="w-3 h-3 text-[#FF6A00]" /> Stopwatch
              </span>
            )}
            <span>·</span>
            <span>{timer.paused ? 'Paused (not counted)' : 'Active'}</span>
            {subject ? ` · ${subject.name}` : ''}
            {pausedSeconds > 0 && (
              <span className="tabular-nums text-[#A9A193]/80">
                · {formatClockSeconds(pausedSeconds)} paused
              </span>
            )}
          </p>
          <p className="text-[14px] font-semibold text-[#F5F0E6] group-hover:text-[#FF6A00] transition-colors truncate">
            {titleLabel}
            {chapter && task ? ` · Task: ${task.title}` : ''}
          </p>
        </div>
      </button>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {metrics.completedPhase && timer.mode === 'pomodoro' && (
          <button
            type="button"
            onClick={onSwitchPhase}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-semibold bg-[#0F766E] text-[#FCF9F4] rounded-xl whitespace-nowrap"
          >
            {timer.phase === 'focus' ? (
              <>
                <Coffee className="w-3.5 h-3.5" /> Start Break
              </>
            ) : (
              <>
                <ArrowRightLeft className="w-3.5 h-3.5" /> Next Focus
              </>
            )}
          </button>
        )}

        <time
          className="font-display text-[20px] font-bold tabular-nums text-[#F5F0E6] px-1.5"
          title="Active time remaining / elapsed (paused time excluded)"
        >
          {formatClockSeconds(displaySeconds)}
        </time>

        <button
          type="button"
          onClick={onTogglePause}
          aria-label={timer.paused ? 'Resume study session' : 'Pause study session'}
          className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20 text-[#F5F0E6] transition-colors"
        >
          {timer.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
        </button>

        {timer.phase === 'focus' && (
          <button
            type="button"
            disabled={saving}
            onClick={handleFinish}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            {saving ? 'Saving…' : `Finish (+${minutesToSave}m)`}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSessionsPage}
          title="Open Focus Timer view"
          className="hidden sm:inline-flex px-2.5 py-2 text-[12px] font-medium text-[#A9A193] hover:text-[#F5F0E6] bg-[#F5F0E6]/5 hover:bg-[#F5F0E6]/15 rounded-xl"
        >
          Timer
        </button>

        <button
          type="button"
          onClick={onDiscard}
          aria-label="Discard study session"
          className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-[#A9A193] hover:text-[#FF6A00] hover:bg-[#F5F0E6]/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
