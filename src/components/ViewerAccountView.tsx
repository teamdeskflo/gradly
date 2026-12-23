import React, { useState } from 'react';
import {
  BarChart3,
  Clock,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Ticket,
  UserMinus,
  Users,
} from 'lucide-react';
import type { ThemePreference } from '../types/kmax';
import type { ProgressLink } from '../types/sharing';
import { normalizeInviteCode } from '../lib/sharingService';

interface ViewerAccountViewProps {
  userName: string;
  userEmail: string;
  links: ProgressLink[];
  theme: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  onRedeemCode: (code: string) => Promise<boolean>;
  redeemingInvite: boolean;
  inviteError: string | null;
  onSelectStudent: (linkId: string) => void;
  onRemoveLink: (linkId: string) => Promise<void>;
  onSignOut: () => void;
}

export const ViewerAccountView: React.FC<ViewerAccountViewProps> = ({
  userName,
  userEmail,
  links,
  theme,
  onChangeTheme,
  onRedeemCode,
  redeemingInvite,
  inviteError,
  onSelectStudent,
  onRemoveLink,
  onSignOut,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeInviteCode(codeInput);
    if (!clean) return;
    const ok = await onRedeemCode(clean);
    if (ok) setCodeInput('');
  };

  const approvedLinks = links.filter((l) => l.status === 'approved');
  const pendingLinks = links.filter((l) => l.status === 'pending');
  const inactiveLinks = links.filter((l) => l.status === 'declined' || l.status === 'removed');

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-[Outfit,sans-serif] text-2xl font-bold text-[#292723] dark:text-[#F5F0E6]">
          Account
        </h1>
        <p className="mt-1 text-sm text-[#6E675C] dark:text-[#A39B8F]">
          {userName || 'Viewer'} · {userEmail}
        </p>
      </div>

      {/* Join with a code */}
      <section className="rounded-2xl border border-[#DDD4C3] bg-[#FCF9F4] p-5 dark:border-[#2F2C27] dark:bg-[#191815]">
        <div className="flex items-center gap-2">
          <Ticket className="h-4 w-4 text-[#FF6A00]" />
          <h2 className="font-[Outfit,sans-serif] text-base font-semibold text-[#292723] dark:text-[#F5F0E6]">
            Join with a code
          </h2>
        </div>
        <p className="mt-1 text-xs text-[#6E675C] dark:text-[#A39B8F]">
          Enter a single-use invite code from a student to request read-only access to their Analytics.
        </p>

        {inviteError && (
          <div className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {inviteError}
          </div>
        )}

        <form onSubmit={handleJoin} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(normalizeInviteCode(e.target.value))}
            placeholder="e.g. K7M4P9Q2XR"
            autoComplete="off"
            aria-label="Invite code"
            className="flex-1 rounded-lg border border-[#DDD4C3] bg-[#F5F0E6]/60 px-3.5 py-2 font-mono text-sm uppercase tracking-[0.12em] text-[#292723] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#8E867A] focus:border-[#FF6A00] focus:outline-none dark:border-[#2F2C27] dark:bg-[#10100E] dark:text-[#F5F0E6]"
          />
          <button
            type="submit"
            disabled={redeemingInvite || codeInput.length < 8}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {redeemingInvite && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Request access
          </button>
        </form>
      </section>

      {/* Linked students */}
      <section className="rounded-2xl border border-[#DDD4C3] bg-[#FCF9F4] p-5 dark:border-[#2F2C27] dark:bg-[#191815]">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#FF6A00]" />
          <h2 className="font-[Outfit,sans-serif] text-base font-semibold text-[#292723] dark:text-[#F5F0E6]">
            Linked students
          </h2>
        </div>

        {links.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-[#DDD4C3] px-4 py-3 text-xs text-[#6E675C] dark:border-[#2F2C27] dark:text-[#A39B8F]">
            You are not linked to any student yet. Enter an invite code above to get started.
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {approvedLinks.map((link) => (
              <div
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDD4C3] bg-[#F4EFE6]/60 px-4 py-3 dark:border-[#2F2C27] dark:bg-[#22201C]/60"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
                    {link.studentName || 'Student'}
                  </div>
                  <div className="truncate text-xs text-[#6E675C] dark:text-[#A39B8F]">
                    {link.workspaceName} · {link.role === 'teacher' ? 'Teacher' : 'Parent'}
                    {link.role === 'teacher' ? ` · ${link.allowedSubjectIds.length} subject(s)` : ' · All subjects'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectStudent(link.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#292723] px-3 py-1.5 text-xs font-semibold text-[#FCF9F4] hover:opacity-90 dark:bg-[#F5F0E6] dark:text-[#10100E]"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    View Analytics
                  </button>
                  {confirmRemoveId === link.id ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={async () => {
                          setBusyId(link.id);
                          try {
                            await onRemoveLink(link.id);
                            setConfirmRemoveId(null);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(null)}
                        className="rounded-lg border border-[#DDD4C3] px-2.5 py-1.5 text-xs text-[#6E675C] dark:border-[#2F2C27]"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveId(link.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DDD4C3] px-2.5 py-1.5 text-xs font-medium text-[#6E675C] hover:border-red-300 hover:text-red-600 dark:border-[#2F2C27] dark:text-[#A39B8F]"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      Leave
                    </button>
                  )}
                </div>
              </div>
            ))}

            {pendingLinks.map((link) => (
              <div
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FF6A00]/35 bg-[#FF6A00]/5 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
                    {link.studentName || 'Student'}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-[#6E675C] dark:text-[#A39B8F]">
                    <Clock className="h-3.5 w-3.5 text-[#FF6A00]" />
                    Waiting for approval · {link.role === 'teacher' ? 'Teacher' : 'Parent'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={async () => {
                    setBusyId(link.id);
                    try {
                      await onRemoveLink(link.id);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="rounded-lg border border-[#DDD4C3] px-3 py-1.5 text-xs font-medium text-[#6E675C] hover:border-red-300 hover:text-red-600 dark:border-[#2F2C27] dark:text-[#A39B8F]"
                >
                  Cancel request
                </button>
              </div>
            ))}

            {inactiveLinks.map((link) => (
              <div
                key={link.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#DDD4C3]/70 px-4 py-2.5 text-xs text-[#6E675C] dark:border-[#2F2C27] dark:text-[#A39B8F]"
              >
                <span className="truncate">
                  {link.studentName || 'Student'} · {link.workspaceName}
                </span>
                <span className="capitalize">{link.status}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Theme & Logout */}
      <section className="rounded-2xl border border-[#DDD4C3] bg-[#FCF9F4] p-5 dark:border-[#2F2C27] dark:bg-[#191815]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-[Outfit,sans-serif] text-base font-semibold text-[#292723] dark:text-[#F5F0E6]">
              Appearance
            </h2>
            <p className="mt-0.5 text-xs text-[#6E675C] dark:text-[#A39B8F]">
              Choose how Gradly looks on this device.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-[#DDD4C3] bg-[#F5F0E6] p-1 dark:border-[#2F2C27] dark:bg-[#10100E]">
            {(
              [
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'dark', label: 'Dark', icon: Moon },
                { id: 'system', label: 'System', icon: Monitor },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme(opt.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#292723] text-[#FCF9F4] dark:bg-[#F5F0E6] dark:text-[#10100E]'
                      : 'text-[#6E675C] hover:text-[#292723] dark:text-[#A39B8F] dark:hover:text-[#F5F0E6]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-[#DDD4C3] pt-4 dark:border-[#2F2C27]">
          <div className="text-xs text-[#6E675C] dark:text-[#A39B8F]">
            Signed in as <span className="font-medium text-[#292723] dark:text-[#F5F0E6]">{userEmail}</span>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD4C3] px-3.5 py-2 text-xs font-semibold text-[#292723] hover:bg-[#F4EFE6] dark:border-[#2F2C27] dark:text-[#F5F0E6] dark:hover:bg-[#22201C]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log out
          </button>
        </div>
      </section>
    </div>
  );
};
