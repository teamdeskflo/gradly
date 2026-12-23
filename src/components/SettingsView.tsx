import { useEffect, useState } from 'react';
import { Archive, ArchiveRestore, Check, Download, Eye, EyeOff, Link2, LogOut, Plus, Share2, ShieldCheck } from 'lucide-react';
import {
  type AccentPreset,
  type Chapter,
  type ChecklistTemplate,
  type MilestoneKey,
  type NavSectionId,
  type NotificationPrefs,
  type Section,
  type Subject,
  type ThemePreference,
  type TimerDefaults,
  type Topic,
  WEEKDAYS,
  type Workspace,
} from '../types/kmax';
import type { PreferredAiProvider, UserAiSettings } from '../types/notesStudio';
import type { RevisionSettingsRecord } from '../types/revision';
import type { ProgressInvite, ProgressLink, ViewerRole } from '../types/sharing';
import type { BackupPreviewSummary, RestoreProgressResult } from '../lib/accountDataService';
import { formatAuthError, getFirebaseProjectInfo } from '../lib/firebase';
import { buildWorkspaceBackupJson } from '../lib/firestoreService';
import { AiProviderSettingsCard } from './AiProviderSettingsCard';
import { Breadcrumbs } from './Breadcrumbs';
import { ShareProgressPanel } from './ShareProgressModal';
import {
  BackupRestoreAndDangerPanel,
  ConnectedIntegrationsSummaryCard,
  PreferencesExtrasPanel,
  TemplatesAndIntervalsPanel,
} from './SettingsExtrasPanels';

interface SettingsViewProps {
  workspace: Workspace;
  workspaces?: Workspace[];
  userEmail: string;
  userDisplayName: string;
  linkedProviderIds?: string[];
  theme: ThemePreference;
  subjects: Subject[];
  sections: Section[];
  chapters: Chapter[];
  topics: Topic[];
  onUpdateWorkspace: (
    updates: Partial<{
      name: string;
      studentName: string;
      academicYear: string;
      grade: string;
      board: string;
      examName: string;
      examDate: string;
      studyDays: string[];
      dailyStudyHours: number;
    }>
  ) => Promise<void>;
  onSwitchWorkspace?: (workspaceId: string) => Promise<void>;
  onCreateWorkspace?: () => void;
  onToggleArchiveWorkspace?: (workspaceId: string, archived: boolean) => Promise<void>;
  onUpdateProfileName: (name: string) => Promise<void>;
  onChangeTheme: (theme: ThemePreference) => Promise<void>;
  onLinkGoogle?: () => Promise<void>;
  onLinkPassword?: (newPassword: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onNavigate: (section: NavSectionId) => void;
  onBack?: () => void;
  aiSettings?: UserAiSettings | null;
  onUpdateAiSettings?: (
    updates: Partial<{
      preferredProvider: PreferredAiProvider;
      geminiModel: string;
      geminiLiteModel: string;
      openaiModel: string;
      paidCallConsentGranted: boolean;
      dailyRequestLimit: number;
      lastTestedProvider: string;
      lastTestedAt: string;
      lastTestOk: boolean;
    }>
  ) => Promise<void>;
  shareInvites?: ProgressInvite[];
  shareLinks?: ProgressLink[];
  onCreateShareInvite?: (role: ViewerRole, allowedSubjectIds: string[]) => Promise<ProgressInvite | null>;
  onRevokeShareInvite?: (code: string) => Promise<void>;
  onApproveShareLink?: (linkId: string) => Promise<void>;
  onDeclineShareLink?: (linkId: string) => Promise<void>;
  onRemoveShareLink?: (linkId: string) => Promise<void>;
  onUpdateTeacherShareSubjects?: (linkId: string, allowedSubjectIds: string[]) => Promise<void>;
  onOpenShareModal?: () => void;
  onNotify?: (message: string, variant?: 'success' | 'error' | 'info') => void;
  accentPreset?: AccentPreset;
  sidebarCollapsed?: boolean;
  timerDefaults?: TimerDefaults;
  notificationPrefs?: NotificationPrefs;
  checklistTemplates?: ChecklistTemplate[];
  revisionSettings?: RevisionSettingsRecord | null;
  onSavePreferences?: (patch: {
    accentPreset?: AccentPreset;
    timerDefaults?: TimerDefaults;
    notificationPrefs?: NotificationPrefs;
  }) => Promise<void>;
  onToggleSidebarDefault?: (collapsed: boolean) => Promise<void>;
  onSaveChecklistTemplates?: (templates: ChecklistTemplate[]) => Promise<void>;
  onApplyTemplateToSubject?: (subjectId: string, enabledMilestones: MilestoneKey[]) => Promise<void>;
  onSaveRevisionSettings?: (updates: {
    defaultIntervals: number[];
    autoAdjustByConfidence: boolean;
    targetConfidence: number;
  }) => Promise<void>;
  onDownloadFullBackup?: () => void;
  onRestoreBackup?: (summary: BackupPreviewSummary, onStatus: (msg: string) => void) => Promise<RestoreProgressResult>;
  onClearWorkspaceData?: (onStatus: (msg: string) => void) => Promise<number>;
  onDeleteAllAccountData?: (onStatus: (msg: string) => void) => Promise<{ deletedDocs: number; authDeleted: boolean; requiresRecentLogin: boolean }>;
}

export function SettingsView({
  workspace,
  workspaces = [],
  userEmail,
  userDisplayName,
  linkedProviderIds = [],
  theme,
  subjects,
  sections,
  chapters,
  topics,
  onUpdateWorkspace,
  onSwitchWorkspace,
  onCreateWorkspace,
  onToggleArchiveWorkspace,
  onUpdateProfileName,
  onChangeTheme,
  onLinkGoogle,
  onLinkPassword,
  onSignOut,
  onNavigate,
  onBack,
  aiSettings,
  onUpdateAiSettings,
  shareInvites = [],
  shareLinks = [],
  onCreateShareInvite,
  onRevokeShareInvite,
  onApproveShareLink,
  onDeclineShareLink,
  onRemoveShareLink,
  onUpdateTeacherShareSubjects,
  onOpenShareModal,
  onNotify,
  accentPreset = 'orange',
  sidebarCollapsed = false,
  timerDefaults = { focusMinutes: 25, breakMinutes: 5, autoStartBreak: true },
  notificationPrefs = { tasksDue: true, revisionsDue: true, upcomingTests: true, scheduledSessions: true },
  checklistTemplates = [],
  revisionSettings = null,
  onSavePreferences,
  onToggleSidebarDefault,
  onSaveChecklistTemplates,
  onApplyTemplateToSubject,
  onSaveRevisionSettings,
  onDownloadFullBackup,
  onRestoreBackup,
  onClearWorkspaceData,
  onDeleteAllAccountData,
}: SettingsViewProps) {
  const [name, setName] = useState(workspace.name);
  const [studentName, setStudentName] = useState(workspace.studentName ?? userDisplayName);
  const [academicYear, setAcademicYear] = useState(workspace.academicYear);
  const [grade, setGrade] = useState(workspace.grade);
  const [board, setBoard] = useState(workspace.board ?? '');
  const [examName, setExamName] = useState(workspace.examName ?? '');
  const [examDate, setExamDate] = useState(workspace.examDate ?? '');
  const [studyDays, setStudyDays] = useState<string[]>(workspace.studyDays ?? []);
  const [dailyStudyHours, setDailyStudyHours] = useState(String(workspace.dailyStudyHours ?? 0));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkingBusy, setLinkingBusy] = useState<'google' | 'password' | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkSuccess, setLinkSuccess] = useState<string | null>(null);
  const [addPassOpen, setAddPassOpen] = useState(false);
  const [newLinkPass, setNewLinkPass] = useState('');
  const [confirmLinkPass, setConfirmLinkPass] = useState('');
  const [showLinkPass, setShowLinkPass] = useState(false);

  useEffect(() => {
    setName(workspace.name);
    setStudentName(workspace.studentName ?? userDisplayName);
    setAcademicYear(workspace.academicYear);
    setGrade(workspace.grade);
    setBoard(workspace.board ?? '');
    setExamName(workspace.examName ?? '');
    setExamDate(workspace.examDate ?? '');
    setStudyDays(workspace.studyDays ?? []);
    setDailyStudyHours(String(workspace.dailyStudyHours ?? 0));
  }, [workspace, userDisplayName]);

  const fbInfo = getFirebaseProjectInfo();

  const toggleDay = (key: string) => {
    setStudyDays((prev) =>
      prev.includes(key) ? prev.filter((d) => d !== key) : [...prev, key]
    );
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !academicYear.trim() || !grade.trim()) {
      setError('Workspace name, academic year, and grade are required.');
      return;
    }
    setSaving(true);
    try {
      await onUpdateWorkspace({
        name: name.trim(),
        studentName: studentName.trim(),
        academicYear: academicYear.trim(),
        grade: grade.trim(),
        board: board.trim(),
        examName: examName.trim(),
        examDate,
        studyDays,
        dailyStudyHours: Number(dailyStudyHours) || 0,
      });
      if (studentName.trim() && studentName.trim() !== userDisplayName) {
        await onUpdateProfileName(studentName.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update workspace.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = () => {
    const json = buildWorkspaceBackupJson({
      workspace,
      subjects,
      sections,
      chapters,
      topics,
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gradly-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeWorkspacesCount = workspaces.filter((w) => !w.archived).length;
  const sortedWorkspaces = [...workspaces].sort((a, b) => {
    if (a.archived !== b.archived) return a.archived ? 1 : -1;
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="max-w-3xl space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigate('home') },
          { label: 'Settings' },
        ]}
        onBack={onBack}
      />

      <div>
        <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
          Settings
        </h1>
        <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1">
          Manage your profile, workspaces, appearance, and data backup.
        </p>
      </div>

      {/* Workspaces Manager */}
      {(sortedWorkspaces.length > 0 || onCreateWorkspace) && (
        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
                Workspaces
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                Switch between academic years or archive completed workspaces without losing data.
              </p>
            </div>
            {onCreateWorkspace && (
              <button
                type="button"
                onClick={onCreateWorkspace}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                New Workspace
              </button>
            )}
          </div>

          {sortedWorkspaces.length > 0 && (
            <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border-t border-[#DDD4C3]/70 dark:border-[#2F2C27]">
              {sortedWorkspaces.map((ws) => {
                const isCurrent = ws.id === workspace.id;
                const canArchive = ws.archived || activeWorkspacesCount > 1;
                return (
                  <div
                    key={ws.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6] truncate">
                        {ws.name}
                        {isCurrent && (
                          <span className="ml-2 text-[13px] font-medium text-[#FF6A00]">
                            Active
                          </span>
                        )}
                        {ws.archived && (
                          <span className="ml-2 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193]">
                            Archived
                          </span>
                        )}
                      </p>
                      <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] truncate">
                        {ws.grade}
                        {ws.board ? ` · ${ws.board}` : ''}
                        {ws.academicYear ? ` · ${ws.academicYear}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!ws.archived && !isCurrent && onSwitchWorkspace && (
                        <button
                          type="button"
                          onClick={() => onSwitchWorkspace(ws.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-lg"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Switch
                        </button>
                      )}
                      {onToggleArchiveWorkspace && (
                        <button
                          type="button"
                          disabled={!canArchive}
                          onClick={() => onToggleArchiveWorkspace(ws.id, !ws.archived)}
                          title={
                            !canArchive
                              ? 'Create another workspace before archiving the last active one.'
                              : ws.archived
                              ? 'Restore workspace'
                              : 'Archive workspace'
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {ws.archived ? (
                            <>
                              <ArchiveRestore className="w-3.5 h-3.5" />
                              Restore
                            </>
                          ) : (
                            <>
                              <Archive className="w-3.5 h-3.5" />
                              Archive
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Workspace Settings Form */}
      <form
        onSubmit={handleSaveWorkspace}
        className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
            Workspace & Exam Settings
          </h2>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-1.5 text-[13px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-lg">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Workspace name
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Student display name
            </label>
            <input
              type="text"
              maxLength={100}
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Academic year
            </label>
            <input
              type="text"
              required
              maxLength={40}
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Grade / Class
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Board / Curriculum
            </label>
            <input
              type="text"
              maxLength={100}
              value={board}
              onChange={(e) => setBoard(e.target.value)}
              className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Target exam name
            </label>
            <input
              type="text"
              maxLength={100}
              value={examName}
              onChange={(e) => setExamName(e.target.value)}
              className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Exam date
            </label>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Available daily study hours
            </label>
            <input
              type="number"
              min={0}
              max={24}
              step={0.5}
              value={dailyStudyHours}
              onChange={(e) => setDailyStudyHours(e.target.value)}
              className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg tabular-nums"
            />
          </div>
        </div>

        <div>
          <span className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-2">
            Preferred study days
          </span>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((day) => {
              const active = studyDays.includes(day.key);
              return (
                <button
                  key={day.key}
                  type="button"
                  onClick={() => toggleDay(day.key)}
                  className={`px-3 py-1.5 text-[13px] font-medium rounded-lg border transition-colors ${
                    active
                      ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                      : 'bg-[#F5F0E6] dark:bg-[#10100E] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27]'
                  }`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
        </div>
      </form>

      {/* Appearance & Subject Templates */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
              Theme Preference
            </h2>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
              Synced to your account preferences.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#EAE2D3] dark:bg-[#10100E] rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] w-full sm:w-64">
            {(['light', 'dark', 'system'] as ThemePreference[]).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => onChangeTheme(opt)}
                className={`py-1.5 text-[13px] font-medium rounded-md capitalize transition-colors ${
                  theme === opt
                    ? 'bg-[#292723] dark:bg-[#FF6A00] text-[#F5F0E6] dark:text-[#292723]'
                    : 'text-[#665F54] dark:text-[#A9A193]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
              Subjects & Checklist Templates
            </h3>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
              Customize milestone labels and active mastery rules inside each subject.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('subjects')}
            className="px-3.5 py-2 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-lg whitespace-nowrap shrink-0"
          >
            Open Subjects
          </button>
        </div>
      </section>

      {onSavePreferences && onToggleSidebarDefault && (
        <PreferencesExtrasPanel
          accentPreset={accentPreset}
          sidebarCollapsed={sidebarCollapsed}
          timerDefaults={timerDefaults}
          notificationPrefs={notificationPrefs}
          onSavePreferences={onSavePreferences}
          onToggleSidebarDefault={onToggleSidebarDefault}
          onNotify={onNotify}
        />
      )}

      {onSaveChecklistTemplates && onApplyTemplateToSubject && onSaveRevisionSettings && (
        <TemplatesAndIntervalsPanel
          subjects={subjects}
          templates={checklistTemplates}
          revisionSettings={revisionSettings}
          onSaveTemplates={onSaveChecklistTemplates}
          onApplyTemplateToSubject={onApplyTemplateToSubject}
          onSaveRevisionSettings={onSaveRevisionSettings}
          onNotify={onNotify}
        />
      )}

      <ConnectedIntegrationsSummaryCard onNavigate={onNavigate} />

      {aiSettings && onUpdateAiSettings && (
        <AiProviderSettingsCard
          aiSettings={aiSettings}
          onUpdateAiSettings={onUpdateAiSettings}
        />
      )}

      {onDownloadFullBackup && onRestoreBackup && onClearWorkspaceData && onDeleteAllAccountData ? (
        <BackupRestoreAndDangerPanel
          workspace={workspace}
          onDownloadFullBackup={onDownloadFullBackup}
          onDownloadStructureBackup={handleDownloadBackup}
          onRestoreBackup={onRestoreBackup}
          onClearWorkspaceData={onClearWorkspaceData}
          onDeleteAllAccountData={onDeleteAllAccountData}
          onNotify={onNotify}
        />
      ) : (
        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
                Data Export
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                Download a JSON backup of your active workspace, subjects, units, chapters, and topics.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] rounded-lg whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Export JSON
            </button>
          </div>
        </section>
      )}

      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-2 text-[13px] text-[#665F54] dark:text-[#A9A193]">
        <div className="flex items-center gap-2 text-[#292723] dark:text-[#F5F0E6] font-medium">
          <ShieldCheck className="w-4 h-4 text-[#FF6A00]" />
          <span>Firebase Security &amp; Privacy</span>
        </div>
        <p className="leading-relaxed">
          Connected to project{' '}
          <span className="font-mono text-[#292723] dark:text-[#F5F0E6]">{fbInfo.projectId}</span>{' '}
          (database{' '}
          <span className="font-mono text-[#292723] dark:text-[#F5F0E6]">{fbInfo.databaseId}</span>
          ). Firestore rules restrict every record strictly to your signed-in account with verified email enforcement.
        </p>
      </section>

      {/* Account & Linked Sign-In Methods */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
              Account
            </h2>
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5 truncate">
              Signed in as <span className="font-medium text-[#292723] dark:text-[#F5F0E6]">{userEmail}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-[13px] font-medium text-[#FF6A00] border border-[#FF6A00] hover:bg-[#FF6A00] hover:text-[#292723] rounded-lg whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>

        <div className="pt-4 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] space-y-3">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
            <Link2 className="w-4 h-4 text-[#FF6A00]" />
            <span>Connected Sign-In Methods</span>
          </div>
          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
            Google and Email/Password stay linked to this single Gradly account so you never lose data or create duplicates.
          </p>

          {linkError && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-lg"
            >
              {linkError}
            </div>
          )}
          {linkSuccess && (
            <div
              role="status"
              className="px-3.5 py-2.5 text-[13px] text-[#166534] dark:text-[#86EFAC] bg-[#F0FDF4] dark:bg-[#112418] border border-[#BBF7D0] dark:border-[#166534] rounded-lg"
            >
              {linkSuccess}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {linkedProviderIds.includes('google.com') ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg">
                <Check className="w-3.5 h-3.5 text-[#FF6A00]" />
                Google connected
              </span>
            ) : (
              onLinkGoogle && (
                <button
                  type="button"
                  disabled={linkingBusy !== null}
                  onClick={async () => {
                    setLinkError(null);
                    setLinkSuccess(null);
                    setLinkingBusy('google');
                    try {
                      await onLinkGoogle();
                      setLinkSuccess('Google sign-in is now linked to your account.');
                    } catch (err) {
                      setLinkError(formatAuthError(err, 'Could not link Google sign-in.'));
                    } finally {
                      setLinkingBusy(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-lg disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {linkingBusy === 'google' ? 'Linking Google…' : 'Link Google Sign-In'}
                </button>
              )
            )}

            {linkedProviderIds.includes('password') ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg">
                <Check className="w-3.5 h-3.5 text-[#FF6A00]" />
                Email & Password connected
              </span>
            ) : (
              onLinkPassword && (
                <button
                  type="button"
                  disabled={linkingBusy !== null}
                  onClick={() => {
                    setLinkError(null);
                    setLinkSuccess(null);
                    setAddPassOpen((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-lg disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Password Sign-In
                </button>
              )
            )}
          </div>

          {addPassOpen && !linkedProviderIds.includes('password') && onLinkPassword && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setLinkError(null);
                setLinkSuccess(null);
                if (newLinkPass.length < 6) {
                  setLinkError('Password must be at least 6 characters.');
                  return;
                }
                if (newLinkPass !== confirmLinkPass) {
                  setLinkError('Passwords do not match.');
                  return;
                }
                setLinkingBusy('password');
                try {
                  await onLinkPassword(newLinkPass);
                  setLinkSuccess('Password sign-in added to your account.');
                  setAddPassOpen(false);
                  setNewLinkPass('');
                  setConfirmLinkPass('');
                } catch (err) {
                  setLinkError(formatAuthError(err, 'Could not add password sign-in.'));
                } finally {
                  setLinkingBusy(null);
                }
              }}
              className="mt-2 p-4 bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="settings-link-password"
                    className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1"
                  >
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="settings-link-password"
                      type={showLinkPass ? 'text' : 'password'}
                      value={newLinkPass}
                      onChange={(e) => setNewLinkPass(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full px-3 py-2 pr-9 text-[14px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLinkPass((v) => !v)}
                      aria-label={showLinkPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#665F54] dark:text-[#A9A193]"
                    >
                      {showLinkPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="settings-link-confirm"
                    className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1"
                  >
                    Confirm password
                  </label>
                  <input
                    id="settings-link-confirm"
                    type={showLinkPass ? 'text' : 'password'}
                    value={confirmLinkPass}
                    onChange={(e) => setConfirmLinkPass(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2 text-[14px] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddPassOpen(false)}
                  className="px-3 py-1.5 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={linkingBusy !== null}
                  className="px-4 py-1.5 text-[13px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-lg disabled:opacity-60"
                >
                  {linkingBusy === 'password' ? 'Linking…' : 'Save Password'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {onCreateShareInvite &&
        onRevokeShareInvite &&
        onApproveShareLink &&
        onDeclineShareLink &&
        onRemoveShareLink &&
        onUpdateTeacherShareSubjects &&
        onNotify && (
          <section className="rounded-2xl border border-[#DDD4C3] bg-[#FCF9F4] p-5 sm:p-6 dark:border-[#2F2C27] dark:bg-[#191815] space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-[Outfit,sans-serif] text-[17px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  Share progress &amp; access
                </h2>
                <p className="mt-1 text-[13px] text-[#665F54] dark:text-[#A9A193]">
                  Invite parents or teachers with single-use 48-hour links and manage who can view your Analytics.
                </p>
              </div>
              {onOpenShareModal && (
                <button
                  type="button"
                  onClick={onOpenShareModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6A00] px-3.5 py-2 text-[13px] font-semibold text-white hover:opacity-95"
                >
                  <Share2 className="h-4 w-4" />
                  Share progress
                </button>
              )}
            </div>

            <ShareProgressPanel
              subjects={subjects}
              invites={shareInvites}
              links={shareLinks}
              onCreateInvite={onCreateShareInvite}
              onRevokeInvite={onRevokeShareInvite}
              onApproveLink={onApproveShareLink}
              onDeclineLink={onDeclineShareLink}
              onRemoveLink={onRemoveShareLink}
              onUpdateTeacherSubjects={onUpdateTeacherShareSubjects}
              onNotify={onNotify}
            />
          </section>
        )}
    </div>
  );
}
