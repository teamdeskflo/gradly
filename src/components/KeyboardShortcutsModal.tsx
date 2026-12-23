import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const GENERAL_SHORTCUTS = [
  { keys: ['⌘ / Ctrl', 'K'], label: 'Open Global Search' },
  { keys: ['Shift', 'N'], label: 'Open Quick Add modal' },
  { keys: ['?'], label: 'Show keyboard shortcuts' },
  { keys: ['Esc'], label: 'Close open modal or drawer' },
];

const NAV_SHORTCUTS = [
  { keys: ['G', 'H'], label: 'Home dashboard' },
  { keys: ['G', 'S'], label: 'Subjects' },
  { keys: ['G', 'Y'], label: 'Syllabus & chapters' },
  { keys: ['G', 'T'], label: 'Tasks' },
  { keys: ['G', 'P'], label: 'Daily Planner' },
  { keys: ['G', 'R'], label: 'Revision Centre' },
  { keys: ['G', 'Q'], label: 'Question Bank & Quizzes' },
  { keys: ['G', 'M'], label: 'Mistake Notebook' },
  { keys: ['G', 'E'], label: 'Tests & Exams' },
  { keys: ['G', 'A'], label: 'Analytics' },
  { keys: ['G', 'I'], label: 'AI Study Assistant' },
];

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] flex items-center justify-between">
          <h2 className="font-display text-[19px] font-bold text-[#292723] dark:text-[#F5F0E6] flex items-center gap-2">
            <Keyboard className="w-5 h-5 text-[#FF6A00]" />
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="p-1 text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6] rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          <section>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[#665F54] dark:text-[#A9A193] mb-2.5">
              Actions
            </p>
            <ul className="divide-y divide-[#DDD4C3]/60 dark:divide-[#2F2C27]">
              {GENERAL_SHORTCUTS.map((s) => (
                <li key={s.label} className="py-2 flex items-center justify-between gap-3">
                  <span className="text-[14px] text-[#292723] dark:text-[#F5F0E6]">{s.label}</span>
                  <span className="flex items-center gap-1 shrink-0">
                    {s.keys.map((k) => (
                      <kbd
                        key={k}
                        className="px-2 py-0.5 text-[12px] font-semibold font-sans rounded-md bg-[#EAE2D3] dark:bg-[#24221E] border border-[#DDD4C3] dark:border-[#2F2C27] text-[#292723] dark:text-[#F5F0E6]"
                      >
                        {k}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[#665F54] dark:text-[#A9A193] mb-2.5">
              Navigation (press G, then key)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
              {NAV_SHORTCUTS.map((s) => (
                <div
                  key={s.label}
                  className="py-1.5 flex items-center justify-between gap-2 border-b border-[#DDD4C3]/50 dark:border-[#2F2C27]/70"
                >
                  <span className="text-[13px] text-[#292723] dark:text-[#F5F0E6] truncate">
                    {s.label}
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    {s.keys.map((k) => (
                      <kbd
                        key={k}
                        className="px-1.5 py-0.5 text-[11px] font-semibold font-sans rounded bg-[#EAE2D3] dark:bg-[#24221E] border border-[#DDD4C3] dark:border-[#2F2C27] text-[#292723] dark:text-[#F5F0E6]"
                      >
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
            Shortcuts are paused automatically while typing inside any text field, search box, or editor.
          </p>
        </div>
      </div>
    </div>
  );
}
