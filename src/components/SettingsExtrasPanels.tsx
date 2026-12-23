import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Clock,
  Download,
  HardDrive,
  ListChecks,
  Plus,
  Repeat,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  type AccentPreset,
  type ChecklistTemplate,
  MILESTONE_DEFINITIONS,
  type MilestoneKey,
  type NavSectionId,
  type NotificationPrefs,
  type Subject,
  type TimerDefaults,
  type Workspace,
} from '../types/kmax';
import type { RevisionSettingsRecord } from '../types/revision';
import {
  type BackupPreviewSummary,
  type RestoreProgressResult,
  validateAndSummarizeBackup,
} from '../lib/accountDataService';
import {
  subscribeWorkspaceConnection,
  type WorkspaceConnectionSnapshot,
} from '../lib/workspaceGoogleService';
import { ConfirmDialog } from './ConfirmDialog';

const ACCENT_OPTIONS: { id: AccentPreset; label: string; swatch: string }[] = [
  { id: 'orange', label: 'Gradly Orange', swatch: '#FF6A00' },
  { id: 'amber', label: 'Warm Amber', swatch: '#D97706' },
  { id: 'terracotta', label: 'Terracotta', swatch: '#C2410C' },
  { id: 'slate', label: 'Charcoal Slate', swatch: '#334155' },
];

const INTERVAL_PRESETS: { label: string; days: number[] }[] = [
  { label: 'Classic (1, 3, 7, 14)', days: [1, 3, 7, 14] },
  { label: 'Exam Prep (1, 2, 5, 10, 21)', days: [1, 2, 5, 10, 21] },
  { label: 'Long-Term (1, 4, 10, 21, 45)', days: [1, 4, 10, 21, 45] },
];

interface PreferencesExtrasProps {
  accentPreset: AccentPreset;
  sidebarCollapsed: boolean;
  timerDefaults: TimerDefaults;
  notificationPrefs: NotificationPrefs;
  onSavePreferences: (patch: {
    accentPreset?: AccentPreset;
    timerDefaults?: TimerDefaults;
    notificationPrefs?: NotificationPrefs;
  }) => Promise<void>;
  onToggleSidebarDefault: (collapsed: boolean) => Promise<void>;
  onNotify?: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

export function PreferencesExtrasPanel({
  accentPreset,
  sidebarCollapsed,
  timerDefaults,
  notificationPrefs,
  onSavePreferences,
  onToggleSidebarDefault,
  onNotify,
}: PreferencesExtrasProps) {
  const [focusMin, setFocusMin] = useState(String(timerDefaults.focusMinutes));
  const [breakMin, setBreakMin] = useState(String(timerDefaults.breakMinutes));
  const [autoBreak, setAutoBreak] = useState(timerDefaults.autoStartBreak);
  const [notif, setNotif] = useState<NotificationPrefs>(notificationPrefs);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFocusMin(String(timerDefaults.focusMinutes));
    setBreakMin(String(timerDefaults.breakMinutes));
    setAutoBreak(timerDefaults.autoStartBreak);
  }, [timerDefaults]);

  useEffect(() => {
    setNotif(notificationPrefs);
  }, [notificationPrefs]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSavePreferences({
        timerDefaults: {
          focusMinutes: Math.min(180, Math.max(5, Number(focusMin) || 25)),
          breakMinutes: Math.min(60, Math.max(1, Number(breakMin) || 5)),
          autoStartBreak: autoBreak,
        },
        notificationPrefs: notif,
      });
      onNotify?.('Preferences saved.', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not save preferences.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[20px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
            Study Preferences &amp; Accent
          </h2>
          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
            Customize accent tone, default timer durations, and in-app alert categories.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="px-4 py-1.5 text-[13px] font-medium bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-lg disabled:opacity-60 whitespace-nowrap"
        >
          {saving ? 'Saving…' : 'Save Preferences'}
        </button>
      </div>

      {/* Accent preset */}
      <div className="space-y-2">
        <span className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
          Accent color preset
        </span>
        <div className="flex flex-wrap gap-2">
          {ACCENT_OPTIONS.map((opt) => {
            const active = accentPreset === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={async () => {
                  try {
                    await onSavePreferences({ accentPreset: opt.id });
                    onNotify?.(`Accent set to ${opt.label}.`, 'success');
                  } catch (err) {
                    onNotify?.(err instanceof Error ? err.message : 'Could not update accent.', 'error');
                  }
                }}
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-[13px] font-medium rounded-lg border transition-colors ${
                  active
                    ? 'border-[#292723] dark:border-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6]'
                    : 'border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] text-[#665F54] dark:text-[#A9A193]'
                }`}
              >
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: opt.swatch }} />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sidebar toggle */}
      <label className="flex items-center justify-between gap-4 pt-3 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] cursor-pointer">
        <span className="text-[14px] text-[#292723] dark:text-[#F5F0E6]">
          Start with compact collapsed sidebar
        </span>
        <input
          type="checkbox"
          checked={sidebarCollapsed}
          onChange={(e) => onToggleSidebarDefault(e.target.checked)}
          className="w-4 h-4 accent-[#FF6A00]"
        />
      </label>

      {/* Timer defaults */}
      <div className="pt-3 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] space-y-3">
        <div className="flex items-center gap-2 text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
          <Clock className="w-4 h-4 text-[#FF6A00]" />
          <span>Study Timer Defaults</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Focus duration (min)
            </label>
            <input
              type="number"
              min={5}
              max={180}
              value={focusMin}
              onChange={(e) => setFocusMin(e.target.value)}
              className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Break duration (min)
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={breakMin}
              onChange={(e) => setBreakMin(e.target.value)}
              className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
            />
          </div>
          <label className="flex items-center gap-2 text-[13px] text-[#292723] dark:text-[#F5F0E6] py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoBreak}
              onChange={(e) => setAutoBreak(e.target.checked)}
              className="w-4 h-4 accent-[#FF6A00]"
            />
            Auto-suggest break
          </label>
        </div>
      </div>

      {/* In-app Notifications */}
      <div className="pt-3 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] space-y-2.5">
        <div className="flex items-center gap-2 text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
          <Bell className="w-4 h-4 text-[#FF6A00]" />
          <span>In-App Notification Categories</span>
        </div>
        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
          Controls which reminders appear in the header bell popover (in-app only; no background emails or push messages are sent).
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-[13px] text-[#292723] dark:text-[#F5F0E6]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={notif.tasksDue}
              onChange={(e) => setNotif((p) => ({ ...p, tasksDue: e.target.checked }))}
              className="w-4 h-4 accent-[#FF6A00]"
            />
            Overdue &amp; due-today tasks
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={notif.revisionsDue}
              onChange={(e) => setNotif((p) => ({ ...p, revisionsDue: e.target.checked }))}
              className="w-4 h-4 accent-[#FF6A00]"
            />
            Due spaced-repetition revisions
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={notif.upcomingTests}
              onChange={(e) => setNotif((p) => ({ ...p, upcomingTests: e.target.checked }))}
              className="w-4 h-4 accent-[#FF6A00]"
            />
            Upcoming tests &amp; exams
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={notif.scheduledSessions}
              onChange={(e) => setNotif((p) => ({ ...p, scheduledSessions: e.target.checked }))}
              className="w-4 h-4 accent-[#FF6A00]"
            />
            Scheduled study blocks today
          </label>
        </div>
      </div>
    </section>
  );
}

interface TemplatesAndIntervalsProps {
  subjects: Subject[];
  templates: ChecklistTemplate[];
  revisionSettings: RevisionSettingsRecord | null;
  onSaveTemplates: (templates: ChecklistTemplate[]) => Promise<void>;
  onApplyTemplateToSubject: (subjectId: string, enabledMilestones: MilestoneKey[]) => Promise<void>;
  onSaveRevisionSettings: (updates: {
    defaultIntervals: number[];
    autoAdjustByConfidence: boolean;
    targetConfidence: number;
  }) => Promise<void>;
  onNotify?: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

export function TemplatesAndIntervalsPanel({
  subjects,
  templates,
  revisionSettings,
  onSaveTemplates,
  onApplyTemplateToSubject,
  onSaveRevisionSettings,
  onNotify,
}: TemplatesAndIntervalsProps) {
  const [tplName, setTplName] = useState('');
  const [tplKeys, setTplKeys] = useState<MilestoneKey[]>(['started', 'textbookRead', 'conceptsUnderstood', 'notesPrepared', 'revision1']);
  const [applySubjectId, setApplySubjectId] = useState(subjects.find((s) => !s.archived)?.id ?? '');
  const [tplBusy, setTplBusy] = useState(false);

  const [intervalsText, setIntervalsText] = useState(
    (revisionSettings?.defaultIntervals ?? [1, 3, 7, 14]).join(', ')
  );
  const [autoAdjust, setAutoAdjust] = useState(revisionSettings?.autoAdjustByConfidence ?? true);
  const [targetConf, setTargetConf] = useState(String(revisionSettings?.targetConfidence ?? 4));
  const [revBusy, setRevBusy] = useState(false);

  useEffect(() => {
    if (revisionSettings) {
      setIntervalsText(revisionSettings.defaultIntervals.join(', '));
      setAutoAdjust(revisionSettings.autoAdjustByConfidence);
      setTargetConf(String(revisionSettings.targetConfidence));
    }
  }, [revisionSettings]);

  const activeSubjects = subjects.filter((s) => !s.archived);

  const handleToggleKey = (key: MilestoneKey) => {
    setTplKeys((prev) =>
      prev.includes(key)
        ? prev.length > 1
          ? prev.filter((k) => k !== key)
          : prev
        : [...prev, key]
    );
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || tplKeys.length === 0) return;
    setTplBusy(true);
    try {
      const next: ChecklistTemplate[] = [
        ...templates,
        {
          id: `tpl_${Date.now()}`,
          name: tplName.trim().slice(0, 60),
          enabledMilestones: tplKeys,
        },
      ].slice(0, 8);
      await onSaveTemplates(next);
      setTplName('');
      onNotify?.('Checklist template saved.', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not save template.', 'error');
    } finally {
      setTplBusy(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    setTplBusy(true);
    try {
      await onSaveTemplates(templates.filter((t) => t.id !== id));
      onNotify?.('Template removed.', 'info');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not remove template.', 'error');
    } finally {
      setTplBusy(false);
    }
  };

  const handleSaveIntervals = async () => {
    const parsed = intervalsText
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= 365)
      .map((n) => Math.round(n))
      .slice(0, 10);

    if (parsed.length === 0) {
      onNotify?.('Enter at least one valid day interval between 1 and 365.', 'error');
      return;
    }
    setRevBusy(true);
    try {
      await onSaveRevisionSettings({
        defaultIntervals: parsed,
        autoAdjustByConfidence: autoAdjust,
        targetConfidence: Math.min(5, Math.max(1, Number(targetConf) || 4)),
      });
      setIntervalsText(parsed.join(', '));
      onNotify?.('Revision interval defaults updated.', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not save revision intervals.', 'error');
    } finally {
      setRevBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Checklist Templates */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ListChecks className="w-5 h-5 text-[#FF6A00]" />
          <h2 className="font-display text-[20px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
            Checklist Templates
          </h2>
        </div>
        <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
          Save reusable milestone sets and apply them to any subject.
        </p>

        <form onSubmit={handleCreateTemplate} className="space-y-3 p-4 rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              maxLength={60}
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="Template name (e.g., Language Literature)"
              className="flex-1 px-3 py-2 text-[14px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            />
            <button
              type="submit"
              disabled={tplBusy || templates.length >= 8}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[#FF6A00] text-[#292723] rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Save Template
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MILESTONE_DEFINITIONS.map((m) => {
              const active = tplKeys.includes(m.key);
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => handleToggleKey(m.key)}
                  className={`px-2.5 py-1 text-[12px] rounded-md border transition-colors ${
                    active
                      ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                      : 'bg-[#FCF9F4] dark:bg-[#191815] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27]'
                  }`}
                >
                  {m.defaultLabel}
                </button>
              );
            })}
          </div>
        </form>

        {templates.length > 0 && (
          <div className="space-y-2.5">
            {activeSubjects.length > 0 && (
              <div className="flex items-center gap-2 text-[13px]">
                <span className="text-[#665F54] dark:text-[#A9A193]">Apply target subject:</span>
                <select
                  value={applySubjectId}
                  onChange={(e) => setApplySubjectId(e.target.value)}
                  className="px-2.5 py-1 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                >
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border-t border-[#DDD4C3]/70 dark:border-[#2F2C27]">
              {templates.map((t) => (
                <div key={t.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6]">{t.name}</p>
                    <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                      {t.enabledMilestones.length} active milestones
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {applySubjectId && (
                      <button
                        type="button"
                        disabled={tplBusy}
                        onClick={async () => {
                          try {
                            await onApplyTemplateToSubject(applySubjectId, t.enabledMilestones);
                            onNotify?.(`Applied "${t.name}" template.`, 'success');
                          } catch (err) {
                            onNotify?.(err instanceof Error ? err.message : 'Could not apply template.', 'error');
                          }
                        }}
                        className="px-3 py-1 text-[12px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg"
                      >
                        Apply
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={tplBusy}
                      onClick={() => handleDeleteTemplate(t.id)}
                      className="p-1.5 text-[#665F54] hover:text-[#991B1B]"
                      aria-label={`Delete ${t.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Revision Intervals */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Repeat className="w-5 h-5 text-[#FF6A00]" />
            <h2 className="font-display text-[20px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
              Revision Intervals
            </h2>
          </div>
          <button
            type="button"
            disabled={revBusy}
            onClick={handleSaveIntervals}
            className="px-4 py-1.5 text-[13px] font-medium bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-lg disabled:opacity-60 whitespace-nowrap"
          >
            {revBusy ? 'Saving…' : 'Save Intervals'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {INTERVAL_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setIntervalsText(preset.days.join(', '))}
              className="px-2.5 py-1 text-[12px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27]"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Spacing schedule (days, comma-separated)
            </label>
            <input
              type="text"
              value={intervalsText}
              onChange={(e) => setIntervalsText(e.target.value)}
              placeholder="1, 3, 7, 14"
              className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Target confidence (1–5)
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={targetConf}
              onChange={(e) => setTargetConf(e.target.value)}
              className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-[13px] text-[#292723] dark:text-[#F5F0E6] cursor-pointer">
          <input
            type="checkbox"
            checked={autoAdjust}
            onChange={(e) => setAutoAdjust(e.target.checked)}
            className="w-4 h-4 accent-[#FF6A00]"
          />
          Auto-adjust next interval based on confidence rating after each review
        </label>
      </section>
    </div>
  );
}

export function ConnectedIntegrationsSummaryCard({
  onNavigate,
}: {
  onNavigate: (section: NavSectionId) => void;
}) {
  const [conn, setConn] = useState<WorkspaceConnectionSnapshot>({
    connected: false,
    email: null,
    grantedScopes: [],
    connectedAt: null,
    expiresAt: null,
    lastError: null,
  });

  useEffect(() => subscribeWorkspaceConnection(setConn), []);

  return (
    <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-[#FF6A00]" />
          <h2 className="font-display text-[18px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
            Google Workspace &amp; NotebookLM
          </h2>
        </div>
        <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
          {conn.connected
            ? `Active session connected as ${conn.email || 'Google Account'} (${conn.grantedScopes.length} scope${conn.grantedScopes.length === 1 ? '' : 's'}).`
            : 'Drive, Calendar, and Sheets use on-demand in-memory OAuth. NotebookLM uses a manual URL bridge.'}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onNavigate('integrations')}
        className="px-4 py-2 text-[13px] font-medium bg-[#292723] dark:bg-[#FF6A00] text-[#F5F0E6] dark:text-[#292723] rounded-lg whitespace-nowrap shrink-0"
      >
        Open Integrations
      </button>
    </section>
  );
}

interface BackupRestoreAndDangerProps {
  workspace: Workspace;
  onDownloadFullBackup: () => void;
  onDownloadStructureBackup: () => void;
  onRestoreBackup: (summary: BackupPreviewSummary, onStatus: (msg: string) => void) => Promise<RestoreProgressResult>;
  onClearWorkspaceData: (onStatus: (msg: string) => void) => Promise<number>;
  onDeleteAllAccountData: (onStatus: (msg: string) => void) => Promise<{ deletedDocs: number; authDeleted: boolean; requiresRecentLogin: boolean }>;
  onNotify?: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

export function BackupRestoreAndDangerPanel({
  workspace,
  onDownloadFullBackup,
  onDownloadStructureBackup,
  onRestoreBackup,
  onClearWorkspaceData,
  onDeleteAllAccountData,
  onNotify,
}: BackupRestoreAndDangerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [restorePreview, setRestorePreview] = useState<BackupPreviewSummary | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);
  const [confirmClearWs, setConfirmClearWs] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [dangerBusy, setDangerBusy] = useState(false);
  const [dangerStatus, setDangerStatus] = useState<string | null>(null);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onNotify?.('Backup file is larger than 5 MB.', 'error');
      return;
    }
    const text = await file.text();
    const summary = validateAndSummarizeBackup(text);
    if (!summary.ok) {
      onNotify?.(summary.errors[0] || 'Backup file validation failed.', 'error');
      return;
    }
    setRestorePreview(summary);
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    const summary = restorePreview;
    setRestoreBusy(true);
    setRestoreStatus('Preparing restore…');
    try {
      const res = await onRestoreBackup(summary, setRestoreStatus);
      setRestorePreview(null);
      onNotify?.(
        `Restored ${res.restoredSubjects} subjects, ${res.restoredChapters} chapters, ${res.restoredTasks} tasks, and ${res.restoredResources} resources.`,
        'success'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Restore failed.', 'error');
    } finally {
      setRestoreBusy(false);
      setRestoreStatus(null);
    }
  };

  const handleClearWorkspace = async () => {
    setConfirmClearWs(false);
    setDangerBusy(true);
    setDangerStatus('Clearing workspace data…');
    try {
      const count = await onClearWorkspaceData(setDangerStatus);
      onNotify?.(`Cleared ${count} item${count === 1 ? '' : 's'} from "${workspace.name}".`, 'info');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not clear workspace data.', 'error');
    } finally {
      setDangerBusy(false);
      setDangerStatus(null);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDangerBusy(true);
    setDangerStatus('Removing your Gradly data…');
    try {
      const res = await onDeleteAllAccountData(setDangerStatus);
      setDeleteModalOpen(false);
      setDeleteConfirmText('');
      if (res.authDeleted) {
        onNotify?.('Your Gradly data and account have been permanently deleted.', 'info');
      } else if (res.requiresRecentLogin) {
        onNotify?.(
          `Deleted ${res.deletedDocs} data records. Please sign out, sign back in, and click Delete Account once more to remove your login record.`,
          'info'
        );
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not delete account.', 'error');
    } finally {
      setDangerBusy(false);
      setDangerStatus(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Backup & Restore */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-[20px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
            Backup &amp; Restore
          </h2>
          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
            Download a versioned JSON backup (no passwords or OAuth tokens included), or restore a previous export into your active workspace safely with fresh IDs.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onDownloadFullBackup}
            className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-lg"
          >
            <Download className="w-4 h-4" />
            Export Full Backup (v2)
          </button>
          <button
            type="button"
            onClick={onDownloadStructureBackup}
            className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] text-[#292723] dark:text-[#F5F0E6] rounded-lg"
          >
            <Download className="w-4 h-4" />
            Syllabus Structure Only
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg"
          >
            <Upload className="w-4 h-4" />
            Restore from JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileSelected}
            className="hidden"
          />
        </div>
      </section>

      {/* Danger Zone */}
      <section className="bg-[#FEF2F2]/60 dark:bg-[#2A1515]/40 border border-[#FECACA] dark:border-[#7F1D1D] rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-[#991B1B] dark:text-[#FCA5A5]">
          <AlertTriangle className="w-5 h-5" />
          <h2 className="font-display text-[20px] font-semibold">Danger Zone</h2>
        </div>
        <p className="text-[13px] text-[#7F1D1D] dark:text-[#FECACA]">
          Permanent actions cannot be undone. Export a backup first if you want a copy of your work.
        </p>
        {dangerStatus && (
          <p className="text-[13px] font-medium text-[#991B1B] dark:text-[#FCA5A5]">{dangerStatus}</p>
        )}
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={dangerBusy}
            onClick={() => setConfirmClearWs(true)}
            className="px-4 py-2 text-[13px] font-medium text-[#991B1B] dark:text-[#FCA5A5] border border-[#DC2626]/50 hover:bg-[#FEE2E2] dark:hover:bg-[#3B1919] rounded-lg disabled:opacity-50"
          >
            Clear Active Workspace Data
          </button>
          <button
            type="button"
            disabled={dangerBusy}
            onClick={() => {
              setDeleteConfirmText('');
              setDeleteModalOpen(true);
            }}
            className="px-4 py-2 text-[13px] font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg disabled:opacity-50"
          >
            Delete All Data &amp; Account
          </button>
        </div>
      </section>

      {/* Restore Preview Modal */}
      {restorePreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[20px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  Confirm Backup Restore
                </h3>
                <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                  {restorePreview.workspaceName} · schema v{restorePreview.version}
                  {restorePreview.exportedAt ? ` · ${new Date(restorePreview.exportedAt).toLocaleDateString()}` : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={restoreBusy}
                onClick={() => setRestorePreview(null)}
                className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[13px] p-3.5 rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]">
              <span>Subjects: <strong>{restorePreview.counts.subjects}</strong></span>
              <span>Units: <strong>{restorePreview.counts.sections}</strong></span>
              <span>Chapters: <strong>{restorePreview.counts.chapters}</strong></span>
              <span>Subtopics: <strong>{restorePreview.counts.topics}</strong></span>
              <span>Links/Notes: <strong>{restorePreview.counts.resources}</strong></span>
              <span>Tasks: <strong>{restorePreview.counts.tasks}</strong></span>
              <span>Tests: <strong>{restorePreview.counts.tests}</strong></span>
            </div>

            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
              Items are added to <strong>{workspace.name}</strong> using fresh IDs (matching subject names are reused). Existing data is never overwritten.
            </p>

            {restorePreview.warnings.length > 0 && (
              <div className="text-[12px] text-[#92400E] dark:text-[#FCD34D] bg-[#FFFBEB] dark:bg-[#2A2210] border border-[#FDE68A] dark:border-[#78350F] rounded-lg p-2.5 space-y-1">
                {restorePreview.warnings.slice(0, 3).map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            )}

            {restoreStatus && (
              <p className="text-[13px] font-medium text-[#FF6A00]">{restoreStatus}</p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={restoreBusy}
                onClick={() => setRestorePreview(null)}
                className="px-4 py-2 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoreBusy}
                onClick={handleConfirmRestore}
                className="px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg disabled:opacity-60"
              >
                {restoreBusy ? 'Restoring…' : 'Restore Into Workspace'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Workspace Confirm */}
      <ConfirmDialog
        open={confirmClearWs}
        title="Clear Active Workspace Data?"
        description={`This permanently removes all subjects, chapters, tasks, resources, tests, and revision history inside "${workspace.name}". Your account and other workspaces stay intact.`}
        confirmLabel="Clear Workspace"
        destructive
        busy={dangerBusy}
        onCancel={() => setConfirmClearWs(false)}
        onConfirm={handleClearWorkspace}
      />

      {/* Typed DELETE Modal for Full Account Deletion */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/70 backdrop-blur-[2px] px-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-[#FCF9F4] dark:bg-[#191815] border border-[#FECACA] dark:border-[#7F1D1D] rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-[#991B1B] dark:text-[#FCA5A5]">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-display text-[20px] font-semibold">
                  Delete Account Permanently?
                </h3>
              </div>
              <button
                type="button"
                disabled={dangerBusy}
                onClick={() => setDeleteModalOpen(false)}
                className="p-1 text-[#665F54]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] leading-relaxed">
              This will delete all your Gradly workspaces, chapters, notes, tasks, tests, analytics snapshots, sharing links, and your Firebase login account. Type <strong className="font-mono text-[#292723] dark:text-[#F5F0E6]">DELETE</strong> to confirm.
            </p>
            <input
              type="text"
              autoFocus
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="Type DELETE"
              className="w-full px-3 py-2 text-[14px] font-mono bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            />
            {dangerStatus && (
              <p className="text-[12px] font-medium text-[#991B1B] dark:text-[#FCA5A5]">{dangerStatus}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={dangerBusy}
                onClick={() => setDeleteModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={dangerBusy || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onClick={handleDeleteAccount}
                className="px-4 py-2 text-[13px] font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg disabled:opacity-40"
              >
                {dangerBusy ? 'Deleting…' : 'Delete Everything'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
