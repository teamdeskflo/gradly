import { useEffect, useState } from 'react';
import { Check, Pause, Play, X } from 'lucide-react';
import type { Chapter, Subject } from '../types/kmax';

export interface ActiveStudySession {
  chapterId: string;
  startedAt: number; // ms timestamp for current running slice
  accumulatedMs: number;
  paused: boolean;
}

interface StudySessionBarProps {
  session: ActiveStudySession | null;
  chapter: Chapter | null;
  subject?: Subject;
  onTogglePause: () => void;
  onFinish: (elapsedMinutes: number) => Promise<void>;
  onDiscard: () => void;
  onOpenChapter: (chapter: Chapter) => void;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function StudySessionBar({
  session,
  chapter,
  subject,
  onTogglePause,
  onFinish,
  onDiscard,
  onOpenChapter,
}: StudySessionBarProps) {
  const [now, setNow] = useState(Date.now());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!session || session.paused) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [session?.chapterId, session?.paused, session?.startedAt]);

  if (!session || !chapter) return null;

  const elapsedMs =
    session.accumulatedMs + (session.paused ? 0 : Math.max(0, now - session.startedAt));
  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const minutesToSave = Math.max(1, Math.round(elapsedSeconds / 60));

  const handleFinish = async () => {
    setSaving(true);
    try {
      await onFinish(minutesToSave);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Active study session"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl bg-[#292723] dark:bg-[#191815] text-[#F5F0E6] border border-[#FF6A00] rounded-2xl shadow-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
    >
      <button
        type="button"
        onClick={() => onOpenChapter(chapter)}
        className="flex items-center gap-3 min-w-0 text-left group flex-1"
      >
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
            session.paused ? 'bg-[#A9A193]' : 'bg-[#FF6A00]'
          }`}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-[#A9A193] truncate">
            {session.paused ? 'Session paused' : 'Studying'}
            {subject ? ` · ${subject.name}` : ''}
          </p>
          <p className="text-[15px] font-semibold text-[#F5F0E6] group-hover:text-[#FF6A00] transition-colors truncate">
            {chapter.number ? `${chapter.number}. ` : ''}
            {chapter.title}
          </p>
        </div>
      </button>

      <div className="flex items-center gap-2 shrink-0">
        <time className="font-display text-[20px] font-bold tabular-nums text-[#F5F0E6] px-2">
          {formatClock(elapsedSeconds)}
        </time>

        <button
          type="button"
          onClick={onTogglePause}
          aria-label={session.paused ? 'Resume study session' : 'Pause study session'}
          className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#F5F0E6]/10 hover:bg-[#F5F0E6]/20 text-[#F5F0E6] transition-colors"
        >
          {session.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={handleFinish}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <Check className="w-4 h-4" />
          {saving ? 'Saving…' : `Finish (+${minutesToSave}m)`}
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
