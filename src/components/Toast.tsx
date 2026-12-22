import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  kind: 'success' | 'error';
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function Toast({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-50 max-w-sm"
      role="status"
      aria-live="polite"
    >
      <div
        className={`flex items-center gap-3 px-4 py-3 rounded-xl border shadow-xl text-[15px] ${
          toast.kind === 'error'
            ? 'bg-[#292723] border-[#FF6A00] text-[#F5F0E6]'
            : 'bg-[#292723] dark:bg-[#F5F0E6] border-[#292723] dark:border-[#F5F0E6] text-[#F5F0E6] dark:text-[#292723]'
        }`}
      >
        {toast.kind === 'error' ? (
          <AlertCircle className="w-4 h-4 text-[#FF6A00] shrink-0" />
        ) : (
          <CheckCircle2 className="w-4 h-4 text-[#FF6A00] shrink-0" />
        )}
        <span className="leading-snug font-medium flex-1">{toast.text}</span>
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={() => {
              toast.onAction?.();
              onDismiss();
            }}
            className="px-2.5 py-1 rounded-lg text-[13px] font-semibold bg-[#FF6A00] text-[#292723] hover:bg-[#e55f00] whitespace-nowrap shrink-0"
          >
            {toast.actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="ml-auto p-1 opacity-70 hover:opacity-100 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
