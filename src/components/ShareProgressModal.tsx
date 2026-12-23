import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Link2,
  Loader2,
  Share2,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type { Subject } from '../types/kmax';
import type { ProgressInvite, ProgressLink, ViewerRole } from '../types/sharing';
import {
  buildInviteUrl,
  getInviteRemainingText,
  isInviteExpired,
} from '../lib/sharingService';

export interface ShareProgressPanelProps {
  subjects: Subject[];
  invites: ProgressInvite[];
  links: ProgressLink[];
  onCreateInvite: (role: ViewerRole, allowedSubjectIds: string[]) => Promise<ProgressInvite | null>;
  onRevokeInvite: (code: string) => Promise<void>;
  onApproveLink: (linkId: string) => Promise<void>;
  onDeclineLink: (linkId: string) => Promise<void>;
  onRemoveLink: (linkId: string) => Promise<void>;
  onUpdateTeacherSubjects: (linkId: string, allowedSubjectIds: string[]) => Promise<void>;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
  compact?: boolean;
}

export const ShareProgressPanel: React.FC<ShareProgressPanelProps> = ({
  subjects,
  invites,
  links,
  onCreateInvite,
  onRevokeInvite,
  onApproveLink,
  onDeclineLink,
  onRemoveLink,
  onUpdateTeacherSubjects,
  onNotify,
  compact = false,
}) => {
  const activeSubjects = useMemo(
    () => subjects.filter((s) => s.enabled && !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );

  const subjectNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of subjects) map.set(s.id, s.name);
    return map;
  }, [subjects]);

  const [role, setRole] = useState<ViewerRole>('parent');
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>(() =>
    activeSubjects.map((s) => s.id)
  );
  const [creating, setCreating] = useState(false);
  const [latestInvite, setLatestInvite] = useState<ProgressInvite | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [editingSubjectIds, setEditingSubjectIds] = useState<string[]>([]);

  const activeInvites = useMemo(
    () => invites.filter((inv) => inv.status === 'active' && !isInviteExpired(inv)),
    [invites]
  );
  const pendingLinks = useMemo(
    () => links.filter((l) => l.status === 'pending'),
    [links]
  );
  const approvedLinks = useMemo(
    () => links.filter((l) => l.status === 'approved'),
    [links]
  );

  const copyText = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(`${label} copied`, 'success');
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      onNotify('Could not copy to clipboard', 'error');
    }
  };

  const shareInvite = async (invite: ProgressInvite) => {
    const url = buildInviteUrl(invite.code);
    const roleLabel = invite.role === 'teacher' ? 'teacher' : 'parent';
    const text = `View my study progress on Gradly as a ${roleLabel}. Invite code: ${invite.code} (expires in 48 hours).`;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Gradly Progress Invite',
          text,
          url,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    await copyText(url, `share-${invite.code}`, 'Invite link');
  };

  const toggleCreateSubject = (id: string) => {
    setSelectedSubjectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleGenerate = async () => {
    if (role === 'teacher' && selectedSubjectIds.length === 0) {
      onNotify('Select at least one subject for a teacher invite.', 'error');
      return;
    }
    setCreating(true);
    try {
      const created = await onCreateInvite(role, role === 'teacher' ? selectedSubjectIds : []);
      if (created) {
        setLatestInvite(created);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  const startEditTeacher = (link: ProgressLink) => {
    setEditingLinkId(link.id);
    setEditingSubjectIds(link.allowedSubjectIds || []);
  };

  const toggleEditSubject = (id: string) => {
    setEditingSubjectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const saveEditTeacher = async (linkId: string) => {
    if (editingSubjectIds.length === 0) {
      onNotify('Teachers need access to at least one subject.', 'error');
      return;
    }
    await handleAction(`edit-${linkId}`, async () => {
      await onUpdateTeacherSubjects(linkId, editingSubjectIds);
      setEditingLinkId(null);
    });
  };

  const getSubjectsLabel = (ids: string[]) => {
    if (!ids.length) return 'No subjects';
    const names = ids.map((id) => subjectNameById.get(id) || 'Subject').slice(0, 4);
    const extra = ids.length > 4 ? ` +${ids.length - 4} more` : '';
    return `${names.join(', ')}${extra}`;
  };

  return (
    <div className={compact ? 'space-y-5' : 'space-y-6'}>
      {/* Generator Card */}
      <div className="rounded-xl border border-[#DDD4C3] bg-[#F4EFE6]/70 p-4 dark:border-[#2F2C27] dark:bg-[#22201C]/70 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-[Outfit,sans-serif] text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
              Create a single-use invite
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#6E675C] dark:text-[#A39B8F]">
              Invites expire after 48 hours and work once. Viewers can only see read-only Analytics after you approve them.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6E675C] dark:text-[#A39B8F]">
            <Clock className="h-3.5 w-3.5" />
            48h expiry
          </span>
        </div>

        <div className="mt-4">
          <div className="text-xs font-medium text-[#4A443B] dark:text-[#CFC8BC]">Viewer role</div>
          <div className="mt-2 inline-flex rounded-lg border border-[#DDD4C3] bg-[#FCF9F4] p-1 dark:border-[#2F2C27] dark:bg-[#191815]">
            {(['parent', 'teacher'] as const).map((option) => {
              const selected = role === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setRole(option);
                    if (option === 'teacher' && selectedSubjectIds.length === 0) {
                      setSelectedSubjectIds(activeSubjects.map((s) => s.id));
                    }
                  }}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    selected
                      ? 'bg-[#292723] text-[#FCF9F4] dark:bg-[#F5F0E6] dark:text-[#10100E]'
                      : 'text-[#6E675C] hover:text-[#292723] dark:text-[#A39B8F] dark:hover:text-[#F5F0E6]'
                  }`}
                >
                  {option === 'parent' ? 'Parent (all subjects)' : 'Teacher (selected subjects)'}
                </button>
              );
            })}
          </div>
        </div>

        {role === 'teacher' && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#4A443B] dark:text-[#CFC8BC]">
                Shared subjects ({selectedSubjectIds.length} selected)
              </span>
              <div className="flex items-center gap-3 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setSelectedSubjectIds(activeSubjects.map((s) => s.id))}
                  className="text-[#FF6A00] hover:underline"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSubjectIds([])}
                  className="text-[#6E675C] hover:underline dark:text-[#A39B8F]"
                >
                  Clear
                </button>
              </div>
            </div>

            {activeSubjects.length === 0 ? (
              <p className="mt-2 rounded-lg border border-dashed border-[#DDD4C3] p-3 text-xs text-[#6E675C] dark:border-[#2F2C27] dark:text-[#A39B8F]">
                Add at least one active subject before inviting a teacher.
              </p>
            ) : (
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {activeSubjects.map((subj) => {
                  const checked = selectedSubjectIds.includes(subj.id);
                  return (
                    <label
                      key={subj.id}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        checked
                          ? 'border-[#FF6A00]/60 bg-[#FF6A00]/8 text-[#292723] dark:text-[#F5F0E6]'
                          : 'border-[#DDD4C3] bg-[#FCF9F4] text-[#5C564C] hover:border-[#C5BBA8] dark:border-[#2F2C27] dark:bg-[#191815] dark:text-[#A39B8F]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCreateSubject(subj.id)}
                        className="h-3.5 w-3.5 rounded accent-[#FF6A00]"
                      />
                      <span className="truncate">{subj.name}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={creating || (role === 'teacher' && selectedSubjectIds.length === 0)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
            Generate invite link
          </button>
        </div>

        {latestInvite && latestInvite.status === 'active' && !isInviteExpired(latestInvite) && (
          <div className="mt-4 rounded-lg border border-[#FF6A00]/35 bg-[#FCF9F4] p-3.5 dark:bg-[#191815]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#292723] dark:text-[#F5F0E6]">
                Invite ready · {latestInvite.role === 'teacher' ? 'Teacher' : 'Parent'}
              </div>
              <span className="text-[11px] font-medium text-[#6E675C] dark:text-[#A39B8F]">
                {getInviteRemainingText(latestInvite.expiresAt)}
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <code className="rounded-md border border-[#DDD4C3] bg-[#F4EFE6] px-2.5 py-1.5 font-mono text-sm font-bold tracking-[0.14em] text-[#292723] dark:border-[#2F2C27] dark:bg-[#22201C] dark:text-[#F5F0E6]">
                {latestInvite.code}
              </code>
              <button
                type="button"
                onClick={() => copyText(latestInvite.code, `code-${latestInvite.code}`, 'Invite code')}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DDD4C3] bg-[#FCF9F4] px-2.5 py-1.5 text-xs font-medium text-[#292723] hover:bg-[#F4EFE6] dark:border-[#2F2C27] dark:bg-[#191815] dark:text-[#F5F0E6] dark:hover:bg-[#22201C]"
              >
                {copiedKey === `code-${latestInvite.code}` ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy code
              </button>
              <button
                type="button"
                onClick={() =>
                  copyText(buildInviteUrl(latestInvite.code), `link-${latestInvite.code}`, 'Invite link')
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DDD4C3] bg-[#FCF9F4] px-2.5 py-1.5 text-xs font-medium text-[#292723] hover:bg-[#F4EFE6] dark:border-[#2F2C27] dark:bg-[#191815] dark:text-[#F5F0E6] dark:hover:bg-[#22201C]"
              >
                {copiedKey === `link-${latestInvite.code}` ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                Copy link
              </button>
              <button
                type="button"
                onClick={() => shareInvite(latestInvite)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#292723] px-2.5 py-1.5 text-xs font-medium text-[#FCF9F4] hover:opacity-90 dark:bg-[#F5F0E6] dark:text-[#10100E]"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
            </div>
            <p className="mt-2 truncate text-[11px] text-[#6E675C] dark:text-[#A39B8F]">
              {buildInviteUrl(latestInvite.code)}
            </p>
          </div>
        )}
      </div>

      {/* Pending Requests */}
      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <h4 className="flex items-center gap-2 font-[Outfit,sans-serif] text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
            <UserCheck className="h-4 w-4 text-[#FF6A00]" />
            Pending requests
            <span className="text-xs font-medium text-[#6E675C] dark:text-[#A39B8F]">
              ({pendingLinks.length})
            </span>
          </h4>
        </div>

        {pendingLinks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#DDD4C3] px-4 py-3 text-xs text-[#6E675C] dark:border-[#2F2C27] dark:text-[#A39B8F]">
            No pending requests right now.
          </div>
        ) : (
          <div className="space-y-2">
            {pendingLinks.map((link) => (
              <div
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FF6A00]/35 bg-[#FCF9F4] px-3.5 py-3 dark:bg-[#191815]"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
                    {link.viewerName || 'Viewer'}
                  </div>
                  <div className="truncate text-xs text-[#6E675C] dark:text-[#A39B8F]">
                    {link.viewerEmail} · {link.role === 'teacher' ? 'Teacher' : 'Parent'}
                    {link.role === 'teacher' ? ` · ${getSubjectsLabel(link.allowedSubjectIds)}` : ' · All subjects'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => handleAction(`approve-${link.id}`, () => onApproveLink(link.id))}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#292723] px-3 py-1.5 text-xs font-semibold text-[#FCF9F4] hover:opacity-90 disabled:opacity-50 dark:bg-[#F5F0E6] dark:text-[#10100E]"
                  >
                    {busyId === `approve-${link.id}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => handleAction(`decline-${link.id}`, () => onDeclineLink(link.id))}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#DDD4C3] px-3 py-1.5 text-xs font-medium text-[#6E675C] hover:border-red-300 hover:text-red-600 disabled:opacity-50 dark:border-[#2F2C27] dark:text-[#A39B8F]"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Connected Viewers */}
      <div>
        <h4 className="mb-2.5 flex items-center gap-2 font-[Outfit,sans-serif] text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
          <Users className="h-4 w-4 text-[#FF6A00]" />
          Connected viewers
          <span className="text-xs font-medium text-[#6E675C] dark:text-[#A39B8F]">
            ({approvedLinks.length})
          </span>
        </h4>

        {approvedLinks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#DDD4C3] px-4 py-3 text-xs text-[#6E675C] dark:border-[#2F2C27] dark:text-[#A39B8F]">
            No parents or teachers connected yet.
          </div>
        ) : (
          <div className="space-y-2">
            {approvedLinks.map((link) => {
              const isEditing = editingLinkId === link.id;
              const isConfirmingRemove = confirmRemoveId === link.id;
              return (
                <div
                  key={link.id}
                  className="rounded-lg border border-[#DDD4C3] bg-[#FCF9F4] px-3.5 py-3 dark:border-[#2F2C27] dark:bg-[#191815]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
                        <span className="truncate">{link.viewerName || 'Viewer'}</span>
                        <span className="text-[11px] font-medium text-[#6E675C] dark:text-[#A39B8F]">
                          {link.role === 'teacher' ? 'Teacher' : 'Parent'}
                        </span>
                      </div>
                      <div className="truncate text-xs text-[#6E675C] dark:text-[#A39B8F]">
                        {link.viewerEmail} ·{' '}
                        {link.role === 'teacher'
                          ? getSubjectsLabel(link.allowedSubjectIds)
                          : 'All subjects'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {link.role === 'teacher' && !isEditing && (
                        <button
                          type="button"
                          onClick={() => startEditTeacher(link)}
                          className="rounded-md border border-[#DDD4C3] px-2.5 py-1.5 text-xs font-medium text-[#292723] hover:bg-[#F4EFE6] dark:border-[#2F2C27] dark:text-[#F5F0E6] dark:hover:bg-[#22201C]"
                        >
                          Subjects
                        </button>
                      )}
                      {isConfirmingRemove ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() =>
                              handleAction(`remove-${link.id}`, async () => {
                                await onRemoveLink(link.id);
                                setConfirmRemoveId(null);
                              })
                            }
                            className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(null)}
                            className="rounded-md border border-[#DDD4C3] px-2 py-1.5 text-xs text-[#6E675C] dark:border-[#2F2C27] dark:text-[#A39B8F]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(link.id)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#DDD4C3] px-2.5 py-1.5 text-xs font-medium text-[#6E675C] hover:border-red-300 hover:text-red-600 dark:border-[#2F2C27] dark:text-[#A39B8F]"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="mt-3 border-t border-[#DDD4C3] pt-3 dark:border-[#2F2C27]">
                      <div className="text-xs font-medium text-[#4A443B] dark:text-[#CFC8BC]">
                        Choose shared subjects for this teacher:
                      </div>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {activeSubjects.map((subj) => {
                          const checked = editingSubjectIds.includes(subj.id);
                          return (
                            <label
                              key={subj.id}
                              className="flex cursor-pointer items-center gap-2 rounded-md border border-[#DDD4C3] px-2.5 py-1.5 text-xs dark:border-[#2F2C27]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleEditSubject(subj.id)}
                                className="h-3.5 w-3.5 accent-[#FF6A00]"
                              />
                              <span className="truncate text-[#292723] dark:text-[#F5F0E6]">
                                {subj.name}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId !== null || editingSubjectIds.length === 0}
                          onClick={() => saveEditTeacher(link.id)}
                          className="rounded-md bg-[#FF6A00] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          Save subjects
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLinkId(null)}
                          className="rounded-md border border-[#DDD4C3] px-3 py-1.5 text-xs text-[#6E675C] dark:border-[#2F2C27] dark:text-[#A39B8F]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Active Unused Invites */}
      {activeInvites.length > 0 && (
        <div>
          <h4 className="mb-2.5 font-[Outfit,sans-serif] text-sm font-semibold text-[#292723] dark:text-[#F5F0E6]">
            Active invite codes ({activeInvites.length})
          </h4>
          <div className="space-y-2">
            {activeInvites.map((invite) => (
              <div
                key={invite.code}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DDD4C3] bg-[#FCF9F4] px-3.5 py-2.5 dark:border-[#2F2C27] dark:bg-[#191815]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono text-xs font-bold tracking-[0.1em] text-[#292723] dark:text-[#F5F0E6]">
                      {invite.code}
                    </code>
                    <span className="text-[11px] font-medium text-[#6E675C] dark:text-[#A39B8F]">
                      {invite.role === 'teacher'
                        ? `Teacher · ${getSubjectsLabel(invite.allowedSubjectIds)}`
                        : 'Parent · All subjects'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6E675C] dark:text-[#A39B8F]">
                    Single-use · {getInviteRemainingText(invite.expiresAt)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText(buildInviteUrl(invite.code), `inv-${invite.code}`, 'Invite link')}
                    className="inline-flex items-center gap-1 rounded-md border border-[#DDD4C3] px-2 py-1 text-[11px] font-medium text-[#292723] hover:bg-[#F4EFE6] dark:border-[#2F2C27] dark:text-[#F5F0E6] dark:hover:bg-[#22201C]"
                  >
                    {copiedKey === `inv-${invite.code}` ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => shareInvite(invite)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#DDD4C3] px-2 py-1 text-[11px] font-medium text-[#292723] hover:bg-[#F4EFE6] dark:border-[#2F2C27] dark:text-[#F5F0E6] dark:hover:bg-[#22201C]"
                  >
                    <Share2 className="h-3 w-3" />
                    Share
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => handleAction(`revoke-${invite.code}`, () => onRevokeInvite(invite.code))}
                    className="inline-flex items-center gap-1 rounded-md border border-[#DDD4C3] px-2 py-1 text-[11px] font-medium text-[#6E675C] hover:border-red-300 hover:text-red-600 dark:border-[#2F2C27] dark:text-[#A39B8F]"
                    title="Revoke invite"
                  >
                    <Trash2 className="h-3 w-3" />
                    Revoke
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 rounded-lg border border-[#DDD4C3]/80 bg-[#FCF9F4]/60 px-3 py-2.5 text-[11px] leading-relaxed text-[#6E675C] dark:border-[#2F2C27] dark:bg-[#191815]/60 dark:text-[#A39B8F]">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF6A00]" />
        <span>
          Parents and teachers only receive read-only Analytics snapshots. Private notes, tasks, resources, and AI chats are never shared.
        </span>
      </div>
    </div>
  );
};

export interface ShareProgressModalProps extends ShareProgressPanelProps {
  open: boolean;
  onClose: () => void;
}

export const ShareProgressModal: React.FC<ShareProgressModalProps> = ({
  open,
  onClose,
  ...panelProps
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/55 p-3 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Share progress"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#DDD4C3] bg-[#FCF9F4] shadow-2xl dark:border-[#2F2C27] dark:bg-[#191815]">
        <div className="flex items-center justify-between border-b border-[#DDD4C3] px-5 py-4 dark:border-[#2F2C27]">
          <div>
            <h2 className="font-[Outfit,sans-serif] text-lg font-bold text-[#292723] dark:text-[#F5F0E6]">
              Share progress
            </h2>
            <p className="text-xs text-[#6E675C] dark:text-[#A39B8F]">
              Invite parents or teachers with read-only access to your Analytics.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="rounded-lg p-1.5 text-[#6E675C] transition-colors hover:bg-[#F4EFE6] hover:text-[#292723] dark:text-[#A39B8F] dark:hover:bg-[#22201C] dark:hover:text-[#F5F0E6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4">
          <ShareProgressPanel {...panelProps} compact />
        </div>
      </div>
    </div>
  );
};
