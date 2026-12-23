import React, { useState } from 'react';
import { Clock, Loader2, LogOut, Ticket, XCircle } from 'lucide-react';
import type { ProgressLink } from '../types/sharing';
import { normalizeInviteCode } from '../lib/sharingService';

interface ViewerWaitingViewProps {
  pendingLinks: ProgressLink[];
  recentInactiveLinks: ProgressLink[];
  initialInviteCode?: string;
  redeemingInvite?: boolean;
  inviteError?: string | null;
  onRedeemCode: (code: string) => Promise<boolean>;
  onCancelPending: (linkId: string) => Promise<void>;
  onOpenAccount: () => void;
  onSignOut: () => void;
}

export const ViewerWaitingView: React.FC<ViewerWaitingViewProps> = ({
  pendingLinks,
  recentInactiveLinks,
  initialInviteCode = '',
  redeemingInvite = false,
  inviteError = null,
  onRedeemCode,
  onCancelPending,
  onOpenAccount,
  onSignOut,
}) => {
  const [codeInput, setCodeInput] = useState(normalizeInviteCode(initialInviteCode));
  const [cancelingId, setCancelingId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeInviteCode(codeInput);
    if (!clean) return;
    const ok = await onRedeemCode(clean);
    if (ok) setCodeInput('');
  };

  return (
    <div className="mx-auto max-w-xl py-8 sm:py-12">
      <div className="rounded-2xl border border-[#DDD4C3] bg-[#FCF9F4] p-6 shadow-sm dark:border-[#2F2C27] dark:bg-[#191815] sm:p-8">
        {pendingLinks.length > 0 ? (
          <>
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF6A00]/12 text-[#FF6A00]">
              <Clock className="h-5 w-5" />
            </div>
            <h1 className="mt-4 font-[Outfit,sans-serif] text-2xl font-bold text-[#292723] dark:text-[#F5F0E6]">
              Waiting for approval
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#6E675C] dark:text-[#A39B8F]">
              Your request has been sent. As soon as the student approves it from their Gradly account, their Analytics will appear here automatically.
            </p>

            <div className="mt-6 space-y-2.5">
              {pendingLinks.map((link) => (
                <div
                  key={link.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDD4C3] bg-[#F4EFE6]/70 px-4 py-3 dark:border-[#2F2C27] dark:bg-[#22201C]/70"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
                      {link.studentName || 'Student'}
                    </div>
                    <div className="truncate text-xs text-[#6E675C] dark:text-[#A39B8F]">
                      {link.workspaceName} · {link.role === 'teacher' ? 'Teacher' : 'Parent'} · Pending approval
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={cancelingId !== null}
                    onClick={async () => {
                      setCancelingId(link.id);
                      try {
                        await onCancelPending(link.id);
                      } finally {
                        setCancelingId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD4C3] px-3 py-1.5 text-xs font-medium text-[#6E675C] hover:border-red-300 hover:text-red-600 disabled:opacity-50 dark:border-[#2F2C27] dark:text-[#A39B8F]"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF6A00]/12 text-[#FF6A00]">
              <Ticket className="h-5 w-5" />
            </div>
            <h1 className="mt-4 font-[Outfit,sans-serif] text-2xl font-bold text-[#292723] dark:text-[#F5F0E6]">
              Join a student’s progress
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#6E675C] dark:text-[#A39B8F]">
              Enter the single-use invite code shared by the student. After you submit, you’ll wait for their approval before viewing Analytics.
            </p>
          </>
        )}

        {inviteError && (
          <div className="mt-4 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {inviteError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 border-t border-[#DDD4C3] pt-5 dark:border-[#2F2C27]">
          <label
            htmlFor="viewer-waiting-code"
            className="block text-xs font-semibold text-[#4A443B] dark:text-[#CFC8BC]"
          >
            {pendingLinks.length > 0 ? 'Have another invite code?' : 'Invite code'}
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              id="viewer-waiting-code"
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(normalizeInviteCode(e.target.value))}
              placeholder="e.g. K7M4P9Q2XR"
              autoComplete="off"
              className="flex-1 rounded-lg border border-[#DDD4C3] bg-[#F5F0E6]/60 px-3.5 py-2.5 font-mono text-sm uppercase tracking-[0.12em] text-[#292723] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#8E867A] focus:border-[#FF6A00] focus:outline-none dark:border-[#2F2C27] dark:bg-[#10100E] dark:text-[#F5F0E6]"
            />
            <button
              type="submit"
              disabled={redeemingInvite || codeInput.length < 8}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF6A00] px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {redeemingInvite && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Submit code
            </button>
          </div>
        </form>

        {recentInactiveLinks.length > 0 && pendingLinks.length === 0 && (
          <div className="mt-5 rounded-lg border border-[#DDD4C3]/80 bg-[#F4EFE6]/60 p-3 text-xs text-[#6E675C] dark:border-[#2F2C27] dark:bg-[#22201C]/50 dark:text-[#A39B8F]">
            Previously linked students:{' '}
            {recentInactiveLinks
              .map((l) => `${l.studentName || 'Student'} (${l.status})`)
              .join(', ')}
            . Ask them for a new invite code to reconnect.
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#DDD4C3] pt-4 text-xs dark:border-[#2F2C27]">
          <button
            type="button"
            onClick={onOpenAccount}
            className="font-semibold text-[#292723] hover:text-[#FF6A00] dark:text-[#F5F0E6]"
          >
            Open Account
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 font-medium text-[#6E675C] hover:text-[#292723] dark:text-[#A39B8F] dark:hover:text-[#F5F0E6]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log out
          </button>
        </div>
      </div>
    </div>
  );
};
