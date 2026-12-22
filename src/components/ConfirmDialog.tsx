import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex items-center gap-2.5">
            {destructive && (
              <AlertTriangle className="w-5 h-5 text-[#FF6A00] shrink-0" />
            )}
            <h2
              id="confirm-dialog-title"
              className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close dialog"
            className="p-1 text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6] rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] leading-relaxed mb-6">
          {description}
        </p>
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-xl transition-colors whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`px-4 py-2 text-[15px] font-medium rounded-xl transition-colors whitespace-nowrap disabled:opacity-60 ${
              destructive
                ? 'bg-[#292723] text-[#F5F0E6] hover:bg-[#191815] dark:bg-[#FF6A00] dark:text-[#292723] dark:hover:bg-[#e55f00]'
                : 'bg-[#FF6A00] text-[#292723] hover:bg-[#e55f00]'
            }`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
