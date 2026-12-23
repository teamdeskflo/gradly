import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Check,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
} from 'lucide-react';
import type { Chapter, NavSectionId, ResourceRecord, Subject, Workspace } from '../types/kmax';
import type { ScheduleEventRecord, StudyTaskRecord } from '../types/planning';
import type { TestRecord } from '../types/assessment';
import {
  CALENDAR_SCOPE,
  clearWorkspaceToken,
  connectGoogleWorkspace,
  createGoogleCalendarEvent,
  createGradlySpreadsheet,
  deleteGoogleCalendarEvent,
  deleteGoogleDriveFile,
  DRIVE_SCOPE,
  type DriveFileSummary,
  type GoogleCalendarEventSummary,
  isSafeHttpUrl,
  listGradlyDriveFiles,
  listUpcomingGoogleCalendarEvents,
  readSpreadsheetPreview,
  SHEETS_SCOPE,
  type SheetTabPreview,
  subscribeWorkspaceConnection,
  uploadBackupToGoogleDrive,
  WORKSPACE_SCOPES,
  type WorkspaceConnectionSnapshot,
} from '../lib/workspaceGoogleService';
import { saveNotebookLmBridgeLink } from '../lib/accountDataService';
import { touchResourceOpened, updateResource } from '../lib/resourceService';
import { Breadcrumbs } from './Breadcrumbs';
import { ConfirmDialog } from './ConfirmDialog';

export type IntegrationsTab = 'overview' | 'drive' | 'calendar' | 'sheets' | 'notebooklm';

interface IntegrationsViewProps {
  uid: string;
  workspace: Workspace;
  subjects: Subject[];
  chapters: Chapter[];
  resources: ResourceRecord[];
  tasks: StudyTaskRecord[];
  scheduleEvents: ScheduleEventRecord[];
  testRecords: TestRecord[];
  initialTab?: IntegrationsTab;
  initialSubjectId?: string;
  onBuildFullBackupJson: () => string;
  onImportChaptersFromSheet: (subjectId: string, rows: { title: string; number?: string; estimatedMinutes?: number }[]) => Promise<number>;
  onNavigate: (section: NavSectionId) => void;
  onOpenSubject?: (subjectId: string) => void;
  onOpenChapter?: (chapterId: string) => void;
  onBack?: () => void;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

const SCOPE_LABELS: Record<string, string> = {
  [DRIVE_SCOPE]: 'Drive (Gradly files only)',
  [CALENDAR_SCOPE]: 'Calendar (owned events)',
  [SHEETS_SCOPE]: 'Google Sheets',
};

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.12 7.12 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function IntegrationsView({
  uid,
  workspace,
  subjects,
  chapters,
  resources,
  tasks,
  scheduleEvents,
  testRecords,
  initialTab = 'overview',
  initialSubjectId = '',
  onBuildFullBackupJson,
  onImportChaptersFromSheet,
  onNavigate,
  onOpenSubject,
  onOpenChapter,
  onBack,
  onNotify,
}: IntegrationsViewProps) {
  const [tab, setTab] = useState<IntegrationsTab>(initialTab);
  const [conn, setConn] = useState<WorkspaceConnectionSnapshot>({
    connected: false,
    email: null,
    grantedScopes: [],
    connectedAt: null,
    expiresAt: null,
    lastError: null,
  });
  const [connecting, setConnecting] = useState(false);

  // Drive state
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveBackupBusy, setDriveBackupBusy] = useState(false);
  const [confirmDriveUpload, setConfirmDriveUpload] = useState(false);
  const [confirmDeleteDriveFile, setConfirmDeleteDriveFile] = useState<DriveFileSummary | null>(null);

  // Calendar state
  const [calEvents, setCalEvents] = useState<GoogleCalendarEventSummary[]>([]);
  const [calLoading, setCalLoading] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);
  const [calTitle, setCalTitle] = useState('');
  const [calDate, setCalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [calStart, setCalStart] = useState('');
  const [calEnd, setCalEnd] = useState('');
  const [calDesc, setCalDesc] = useState('');
  const [confirmCalPush, setConfirmCalPush] = useState<{
    summary: string;
    date: string;
    startTime?: string;
    endTime?: string;
    description?: string;
  } | null>(null);
  const [confirmDeleteCalEvent, setConfirmDeleteCalEvent] = useState<GoogleCalendarEventSummary | null>(null);
  const [calBusy, setCalBusy] = useState(false);

  // Sheets state
  const [sheetsBusy, setSheetsBusy] = useState(false);
  const [sheetsError, setSheetsError] = useState<string | null>(null);
  const [lastExportedSheetUrl, setLastExportedSheetUrl] = useState<string | null>(null);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [sheetPreview, setSheetPreview] = useState<SheetTabPreview | null>(null);
  const [importSubjectId, setImportSubjectId] = useState(initialSubjectId || subjects[0]?.id || '');
  const [confirmSheetImport, setConfirmSheetImport] = useState(false);

  // NotebookLM manual URL bridge state
  const [nbFilterSubject, setNbFilterSubject] = useState(initialSubjectId || 'all');
  const [nbTitle, setNbTitle] = useState('');
  const [nbUrl, setNbUrl] = useState('');
  const [nbSubjectId, setNbSubjectId] = useState(initialSubjectId || subjects[0]?.id || '');
  const [nbChapterId, setNbChapterId] = useState('');
  const [nbComments, setNbComments] = useState('');
  const [nbGenerated, setNbGenerated] = useState(false);
  const [nbReviewed, setNbReviewed] = useState(false);
  const [nbSaving, setNbSaving] = useState(false);

  useEffect(() => subscribeWorkspaceConnection(setConn), []);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialSubjectId) {
      setNbFilterSubject(initialSubjectId);
      setNbSubjectId(initialSubjectId);
      setImportSubjectId(initialSubjectId);
    }
  }, [initialSubjectId]);

  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);

  const notebookLmLinks = useMemo(() => {
    return resources
      .filter((r) => !r.archived && r.resourceType === 'notebooklm')
      .filter((r) => nbFilterSubject === 'all' || r.subjectId === nbFilterSubject)
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [resources, nbFilterSubject]);

  const chaptersForNbSubject = useMemo(
    () => chapters.filter((c) => !c.archived && c.subjectId === nbSubjectId),
    [chapters, nbSubjectId]
  );

  const hasDrive = conn.connected && conn.grantedScopes.includes(DRIVE_SCOPE);
  const hasCalendar = conn.connected && conn.grantedScopes.includes(CALENDAR_SCOPE);
  const hasSheets = conn.connected && conn.grantedScopes.includes(SHEETS_SCOPE);

  const loadDriveFiles = useCallback(async () => {
    if (!hasDrive) return;
    setDriveLoading(true);
    setDriveError(null);
    try {
      const files = await listGradlyDriveFiles();
      setDriveFiles(files);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Could not load Google Drive files.');
    } finally {
      setDriveLoading(false);
    }
  }, [hasDrive]);

  const loadCalendarEvents = useCallback(async () => {
    if (!hasCalendar) return;
    setCalLoading(true);
    setCalError(null);
    try {
      const items = await listUpcomingGoogleCalendarEvents(30);
      setCalEvents(items);
    } catch (err) {
      setCalError(err instanceof Error ? err.message : 'Could not load Google Calendar events.');
    } finally {
      setCalLoading(false);
    }
  }, [hasCalendar]);

  useEffect(() => {
    if (tab === 'drive' && hasDrive) loadDriveFiles();
    if (tab === 'calendar' && hasCalendar) loadCalendarEvents();
  }, [tab, hasDrive, hasCalendar, loadDriveFiles, loadCalendarEvents]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const snap = await connectGoogleWorkspace(WORKSPACE_SCOPES);
      onNotify(
        snap.grantedScopes.length > 0
          ? `Connected Google Workspace (${snap.grantedScopes.length} scope${snap.grantedScopes.length === 1 ? '' : 's'} granted).`
          : 'Connected Google Workspace. Check scope status below.',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not connect Google Workspace.', 'error');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    clearWorkspaceToken(null);
    setDriveFiles([]);
    setCalEvents([]);
    setSheetPreview(null);
    onNotify('Disconnected Google Workspace token from this browser session.', 'info');
  };

  const handleUploadDriveBackup = async () => {
    setConfirmDriveUpload(false);
    setDriveBackupBusy(true);
    setDriveError(null);
    try {
      const json = onBuildFullBackupJson();
      const fileName = `gradly-backup-${workspace.name.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 32)}-${new Date().toISOString().slice(0, 10)}.json`;
      const created = await uploadBackupToGoogleDrive(fileName, json);
      setDriveFiles((prev) => [created, ...prev]);
      onNotify(`Saved backup "${created.name}" to Gradly Backups in Google Drive.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not upload backup to Google Drive.';
      setDriveError(msg);
      onNotify(msg, 'error');
    } finally {
      setDriveBackupBusy(false);
    }
  };

  const handleDeleteDriveFile = async () => {
    if (!confirmDeleteDriveFile) return;
    const target = confirmDeleteDriveFile;
    setConfirmDeleteDriveFile(null);
    try {
      await deleteGoogleDriveFile(target.id);
      setDriveFiles((prev) => prev.filter((f) => f.id !== target.id));
      onNotify(`Deleted "${target.name}" from Google Drive.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete file.', 'error');
    }
  };

  const handleConfirmPushCalendarEvent = async () => {
    if (!confirmCalPush) return;
    const payload = confirmCalPush;
    setConfirmCalPush(null);
    setCalBusy(true);
    setCalError(null);
    try {
      const created = await createGoogleCalendarEvent(payload);
      setCalEvents((prev) => [...prev, created].sort((a, b) => a.start.localeCompare(b.start)));
      setCalTitle('');
      setCalDesc('');
      onNotify(`Added "${created.summary}" to Google Calendar.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create Google Calendar event.';
      setCalError(msg);
      onNotify(msg, 'error');
    } finally {
      setCalBusy(false);
    }
  };

  const handleDeleteCalendarEvent = async () => {
    if (!confirmDeleteCalEvent) return;
    const target = confirmDeleteCalEvent;
    setConfirmDeleteCalEvent(null);
    try {
      await deleteGoogleCalendarEvent(target.id);
      setCalEvents((prev) => prev.filter((e) => e.id !== target.id));
      onNotify(`Removed "${target.summary}" from Google Calendar.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete calendar event.', 'error');
    }
  };

  const handleExportToSheet = async (kind: 'chapters' | 'tasks' | 'tests') => {
    setSheetsBusy(true);
    setSheetsError(null);
    try {
      if (kind === 'chapters') {
        const rows = chapters
          .filter((c) => !c.archived)
          .map((c) => [
            subjectMap.get(c.subjectId)?.name ?? '',
            c.number ?? '',
            c.title,
            c.status,
            c.priority,
            c.difficulty,
            c.estimatedMinutes,
            c.actualMinutes,
            c.confidence,
            c.targetDate ?? '',
          ]);
        const res = await createGradlySpreadsheet({
          title: `Gradly Syllabus — ${workspace.name}`,
          sheetTitle: 'Chapters',
          headers: ['Subject', 'No.', 'Chapter', 'Status', 'Priority', 'Difficulty', 'Est. Min', 'Actual Min', 'Confidence', 'Target Date'],
          rows,
        });
        setLastExportedSheetUrl(res.spreadsheetUrl);
        onNotify(`Exported ${res.rowsWritten} chapters to Google Sheets.`, 'success');
      } else if (kind === 'tasks') {
        const rows = tasks
          .filter((t) => !t.archived)
          .map((t) => [
            t.title,
            subjectMap.get(t.subjectId)?.name ?? '',
            t.category,
            t.status,
            t.priority,
            t.dueDate,
            t.plannedDate,
            t.estimatedMinutes,
          ]);
        const res = await createGradlySpreadsheet({
          title: `Gradly Tasks — ${workspace.name}`,
          sheetTitle: 'Tasks',
          headers: ['Title', 'Subject', 'Category', 'Status', 'Priority', 'Due Date', 'Planned Date', 'Est. Min'],
          rows,
        });
        setLastExportedSheetUrl(res.spreadsheetUrl);
        onNotify(`Exported ${res.rowsWritten} tasks to Google Sheets.`, 'success');
      } else {
        const rows = testRecords
          .filter((t) => !t.archived)
          .map((t) => [
            t.name,
            subjectMap.get(t.subjectId)?.name ?? '',
            t.testType,
            t.date,
            t.marksObtained ?? '',
            t.maxMarks,
            t.percentage ?? '',
            t.grade,
            t.weakTopics.join(', '),
          ]);
        const res = await createGradlySpreadsheet({
          title: `Gradly Tests & Marks — ${workspace.name}`,
          sheetTitle: 'Tests',
          headers: ['Test Name', 'Subject', 'Type', 'Date', 'Scored', 'Max Marks', 'Percentage', 'Grade', 'Weak Topics'],
          rows,
        });
        setLastExportedSheetUrl(res.spreadsheetUrl);
        onNotify(`Exported ${res.rowsWritten} test records to Google Sheets.`, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not export to Google Sheets.';
      setSheetsError(msg);
      onNotify(msg, 'error');
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleLoadSheetPreview = async (preferredTab?: string) => {
    setSheetsBusy(true);
    setSheetsError(null);
    try {
      const preview = await readSpreadsheetPreview(sheetUrlInput, preferredTab);
      setSheetPreview(preview);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not read Google Sheet.';
      setSheetsError(msg);
      setSheetPreview(null);
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleConfirmImportFromSheet = async () => {
    setConfirmSheetImport(false);
    if (!sheetPreview || !importSubjectId) return;
    const rows = sheetPreview.rows
      .map((r) => ({
        title: (r[0] || '').trim(),
        number: (r[1] || '').trim() || undefined,
        estimatedMinutes: Number(r[2]) > 0 ? Number(r[2]) : undefined,
      }))
      .filter((r) => r.title.length > 0);

    if (rows.length === 0) {
      onNotify('No valid chapter titles found in column A.', 'error');
      return;
    }
    setSheetsBusy(true);
    try {
      const count = await onImportChaptersFromSheet(importSubjectId, rows);
      onNotify(`Imported ${count} chapter${count === 1 ? '' : 's'} from Google Sheets.`, 'success');
      setSheetPreview(null);
      setSheetUrlInput('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not import chapters.', 'error');
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleAddNotebookLmLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nbSubjectId) {
      onNotify('Choose a subject first.', 'error');
      return;
    }
    if (!isSafeHttpUrl(nbUrl)) {
      onNotify('Enter a valid https:// NotebookLM URL.', 'error');
      return;
    }
    setNbSaving(true);
    try {
      await saveNotebookLmBridgeLink({
        uid,
        workspaceId: workspace.id,
        subjectId: nbSubjectId,
        chapterId: nbChapterId || undefined,
        title: nbTitle.trim() || 'NotebookLM Notebook',
        url: nbUrl.trim(),
        comments: nbComments.trim(),
        generated: nbGenerated,
        reviewed: nbReviewed,
      });
      setNbTitle('');
      setNbUrl('');
      setNbComments('');
      setNbGenerated(false);
      setNbReviewed(false);
      onNotify('Saved NotebookLM notebook link.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save NotebookLM link.', 'error');
    } finally {
      setNbSaving(false);
    }
  };

  const upcomingGradlyEvents = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return scheduleEvents
      .filter((e) => !e.archived && e.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 8);
  }, [scheduleEvents]);

  const upcomingTests = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return testRecords
      .filter((t) => !t.archived && t.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 6);
  }, [testRecords]);

  return (
    <div className="max-w-5xl space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigate('home') },
          { label: 'Resources & Integrations' },
        ]}
        onBack={onBack}
      />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            Resources &amp; Integrations
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1">
            Connect Google Drive, Calendar, and Sheets with minimum permissions, plus manage manual NotebookLM links.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {conn.connected ? (
            <>
              <button
                type="button"
                onClick={handleConnect}
                disabled={connecting}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${connecting ? 'animate-spin' : ''}`} />
                Refresh scopes
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded-lg"
              >
                <Unlink className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleConnect}
              disabled={connecting}
              className="inline-flex items-center gap-2.5 px-4 py-2 text-[13px] font-medium bg-white dark:bg-[#191815] text-[#1F1F1F] dark:text-[#F5F0E6] border border-[#747775]/40 dark:border-[#3F3B34] hover:bg-[#F7F5F0] dark:hover:bg-[#24221E] rounded-lg shadow-xs disabled:opacity-60"
            >
              {connecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleMark />}
              {connecting ? 'Connecting…' : 'Connect Google Workspace'}
            </button>
          )}
        </div>
      </div>

      {/* Real Connection Status Strip */}
      <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[14px]">
            <ShieldCheck className={`w-4 h-4 ${conn.connected ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#665F54] dark:text-[#A9A193]'}`} />
            <span className="font-semibold text-[#292723] dark:text-[#F5F0E6]">
              {conn.connected ? `Connected as ${conn.email || 'Google Account'}` : 'Not connected in this browser session'}
            </span>
          </div>
          <span className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
            Tokens stay in memory only — never saved to localStorage or Firestore.
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {WORKSPACE_SCOPES.map((scope) => {
            const granted = conn.connected && conn.grantedScopes.includes(scope);
            return (
              <span
                key={scope}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium rounded-md border ${
                  granted
                    ? 'bg-[#F0FDF4] dark:bg-[#112418] text-[#166534] dark:text-[#86EFAC] border-[#BBF7D0] dark:border-[#166534]'
                    : 'bg-[#F5F0E6] dark:bg-[#10100E] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27]'
                }`}
              >
                {granted ? <Check className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
                {SCOPE_LABELS[scope]}
              </span>
            );
          })}
        </div>

        {conn.lastError && (
          <div className="flex items-start gap-2 px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-lg">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{conn.lastError}</span>
          </div>
        )}
      </section>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-[#DDD4C3] dark:border-[#2F2C27]">
        {(
          [
            { id: 'overview', label: 'Overview', icon: FolderOpen },
            { id: 'drive', label: 'Google Drive', icon: HardDrive },
            { id: 'calendar', label: 'Google Calendar', icon: Calendar },
            { id: 'sheets', label: 'Google Sheets', icon: FileSpreadsheet },
            { id: 'notebooklm', label: `NotebookLM (${resources.filter((r) => !r.archived && r.resourceType === 'notebooklm').length})`, icon: BookOpen },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium rounded-t-lg whitespace-nowrap border-b-2 transition-colors ${
                active
                  ? 'border-[#FF6A00] text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815]'
                  : 'border-transparent text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-display text-[17px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  <HardDrive className="w-4 h-4 text-[#FF6A00]" />
                  Google Drive
                </span>
                <span className={`text-[12px] font-medium ${hasDrive ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#665F54] dark:text-[#A9A193]'}`}>
                  {hasDrive ? 'Connected' : 'Not connected'}
                </span>
              </div>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                Save full JSON workspace backups into a dedicated &ldquo;Gradly Backups&rdquo; folder using the minimum <code className="font-mono text-[12px]">drive.file</code> scope.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('drive')}
              className="self-start px-3.5 py-1.5 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27]"
            >
              Open Drive
            </button>
          </div>

          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-display text-[17px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  <Calendar className="w-4 h-4 text-[#FF6A00]" />
                  Google Calendar
                </span>
                <span className={`text-[12px] font-medium ${hasCalendar ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#665F54] dark:text-[#A9A193]'}`}>
                  {hasCalendar ? 'Connected' : 'Not connected'}
                </span>
              </div>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                View upcoming events and push Gradly study blocks, deadlines, or test dates directly to your primary Google Calendar.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('calendar')}
              className="self-start px-3.5 py-1.5 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27]"
            >
              Open Calendar
            </button>
          </div>

          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-display text-[17px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  <FileSpreadsheet className="w-4 h-4 text-[#FF6A00]" />
                  Google Sheets
                </span>
                <span className={`text-[12px] font-medium ${hasSheets ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#665F54] dark:text-[#A9A193]'}`}>
                  {hasSheets ? 'Connected' : 'Not connected'}
                </span>
              </div>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                Export syllabus progress, tasks, or tests/marks into a new Google Sheet, or preview and import chapters from a Sheet URL.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('sheets')}
              className="self-start px-3.5 py-1.5 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27]"
            >
              Open Sheets
            </button>
          </div>

          <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-display text-[17px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  <BookOpen className="w-4 h-4 text-[#FF6A00]" />
                  NotebookLM
                </span>
                <span className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193]">
                  Manual URL bridge
                </span>
              </div>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                Google&rsquo;s official Gemini Notebook API is enterprise-only and unavailable for personal accounts. Link notebooks by URL per subject or chapter and track review status here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('notebooklm')}
              className="self-start px-3.5 py-1.5 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27]"
            >
              Manage NotebookLM links
            </button>
          </div>

          <div className="md:col-span-2 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-2 font-display text-[17px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                <Sparkles className="w-4 h-4 text-[#FF6A00]" />
                AI Providers &amp; Full Local Backup
              </span>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                Configure Gemini/OpenAI preferences, revision intervals, checklist templates, JSON backup/restore, and account deletion inside Settings.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="px-4 py-2 text-[13px] font-medium bg-[#292723] dark:bg-[#FF6A00] text-[#F5F0E6] dark:text-[#292723] rounded-lg whitespace-nowrap shrink-0"
            >
              Open Settings
            </button>
          </div>
        </div>
      )}

      {/* DRIVE TAB */}
      {tab === 'drive' && (
        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[20px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                Google Drive Backups &amp; Files
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                Lists only files created by Gradly (<code className="font-mono text-[12px]">drive.file</code>).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!hasDrive || driveLoading}
                onClick={loadDriveFiles}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                disabled={!hasDrive || driveBackupBusy}
                onClick={() => setConfirmDriveUpload(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-lg disabled:opacity-50"
              >
                <CloudUpload className="w-4 h-4" />
                {driveBackupBusy ? 'Uploading…' : 'Backup Workspace to Drive'}
              </button>
            </div>
          </div>

          {!hasDrive && (
            <div className="p-4 rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] text-[13px] text-[#665F54] dark:text-[#A9A193]">
              Click <strong className="text-[#292723] dark:text-[#F5F0E6]">Connect Google Workspace</strong> above to grant Google Drive (<code className="font-mono text-[12px]">drive.file</code>) access.
            </div>
          )}

          {driveError && (
            <div className="px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-lg">
              {driveError}
            </div>
          )}

          {hasDrive && !driveLoading && driveFiles.length === 0 && !driveError && (
            <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] py-6 text-center">
              No Gradly files found in your Google Drive yet. Upload a workspace backup to get started.
            </p>
          )}

          {driveFiles.length > 0 && (
            <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border-t border-[#DDD4C3]/70 dark:border-[#2F2C27]">
              {driveFiles.map((file) => (
                <div key={file.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6] truncate">
                      {file.name}
                    </p>
                    <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                      {file.modifiedTime ? `Modified ${new Date(file.modifiedTime).toLocaleString()}` : file.mimeType}
                      {file.size ? ` · ${(Number(file.size) / 1024).toFixed(1)} KB` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {file.webViewLink && isSafeHttpUrl(file.webViewLink) && (
                      <a
                        href={file.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteDriveFile(file)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-medium text-[#991B1B] dark:text-[#FCA5A5] border border-[#FECACA] dark:border-[#7F1D1D] rounded-lg hover:bg-[#FEF2F2] dark:hover:bg-[#2A1515]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* CALENDAR TAB */}
      {tab === 'calendar' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[18px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                Upcoming Google Calendar Events
              </h2>
              <button
                type="button"
                disabled={!hasCalendar || calLoading}
                onClick={loadCalendarEvents}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${calLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {!hasCalendar && (
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] p-4 rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]">
                Connect Google Workspace above to read and add events on your primary calendar.
              </p>
            )}

            {calError && (
              <div className="px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-lg">
                {calError}
              </div>
            )}

            {hasCalendar && !calLoading && calEvents.length === 0 && !calError && (
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] py-4">
                No upcoming events found in the next 30 days.
              </p>
            )}

            <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {calEvents.map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[#292723] dark:text-[#F5F0E6] truncate">
                      {ev.summary}
                    </p>
                    <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                      {ev.isAllDay ? ev.start : new Date(ev.start).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {ev.htmlLink && isSafeHttpUrl(ev.htmlLink) && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00]"
                        aria-label={`Open ${ev.summary} in Google Calendar`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCalEvent(ev)}
                      className="p-1.5 text-[#665F54] dark:text-[#A9A193] hover:text-[#991B1B]"
                      aria-label={`Delete ${ev.summary}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-5">
            <div>
              <h2 className="font-display text-[18px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                Push Event to Google Calendar
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                You will review and confirm before anything is written to Google Calendar.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!calTitle.trim() || !calDate) return;
                setConfirmCalPush({
                  summary: calTitle.trim(),
                  date: calDate,
                  startTime: calStart || undefined,
                  endTime: calEnd || undefined,
                  description: calDesc.trim() || undefined,
                });
              }}
              className="space-y-3"
            >
              <input
                type="text"
                required
                maxLength={140}
                value={calTitle}
                onChange={(e) => setCalTitle(e.target.value)}
                placeholder="Event title (e.g., Physics Chapter 4 Test)"
                className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="date"
                  required
                  value={calDate}
                  onChange={(e) => setCalDate(e.target.value)}
                  className="px-2.5 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
                <input
                  type="time"
                  value={calStart}
                  onChange={(e) => setCalStart(e.target.value)}
                  placeholder="Start"
                  className="px-2.5 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
                <input
                  type="time"
                  value={calEnd}
                  onChange={(e) => setCalEnd(e.target.value)}
                  placeholder="End"
                  className="px-2.5 py-2 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                />
              </div>
              <input
                type="text"
                maxLength={300}
                value={calDesc}
                onChange={(e) => setCalDesc(e.target.value)}
                placeholder="Optional note or syllabus scope"
                className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              />
              <button
                type="submit"
                disabled={!hasCalendar || calBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-lg disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {calBusy ? 'Adding…' : 'Review & Add to Google Calendar'}
              </button>
            </form>

            {(upcomingGradlyEvents.length > 0 || upcomingTests.length > 0 || workspace.examDate) && (
              <div className="pt-4 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] space-y-2.5">
                <h3 className="text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  Quick push from Gradly
                </h3>
                {workspace.examDate && (
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="truncate text-[#292723] dark:text-[#F5F0E6]">
                      {workspace.examName || 'Target Exam'} · {workspace.examDate}
                    </span>
                    <button
                      type="button"
                      disabled={!hasCalendar}
                      onClick={() =>
                        setConfirmCalPush({
                          summary: workspace.examName || `${workspace.name} Exam`,
                          date: workspace.examDate!,
                          description: `Gradly target exam date for ${workspace.name}`,
                        })
                      }
                      className="text-[12px] font-medium text-[#FF6A00] disabled:opacity-40 whitespace-nowrap"
                    >
                      Push
                    </button>
                  </div>
                )}
                {upcomingTests.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="truncate text-[#292723] dark:text-[#F5F0E6]">
                      {t.name} · {t.date}
                    </span>
                    <button
                      type="button"
                      disabled={!hasCalendar}
                      onClick={() =>
                        setConfirmCalPush({
                          summary: `Test: ${t.name}`,
                          date: t.date,
                          description: `Gradly ${t.testType.replace('_', ' ')} (${t.maxMarks} marks)`,
                        })
                      }
                      className="text-[12px] font-medium text-[#FF6A00] disabled:opacity-40 whitespace-nowrap"
                    >
                      Push
                    </button>
                  </div>
                ))}
                {upcomingGradlyEvents.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="truncate text-[#292723] dark:text-[#F5F0E6]">
                      {ev.title} · {ev.date}
                    </span>
                    <button
                      type="button"
                      disabled={!hasCalendar}
                      onClick={() =>
                        setConfirmCalPush({
                          summary: ev.title,
                          date: ev.date,
                          startTime: ev.startTime || undefined,
                          endTime: ev.endTime || undefined,
                          description: ev.notes || 'Synced from Gradly schedule',
                        })
                      }
                      className="text-[12px] font-medium text-[#FF6A00] disabled:opacity-40 whitespace-nowrap"
                    >
                      Push
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SHEETS TAB */}
      {tab === 'sheets' && (
        <div className="space-y-5">
          {sheetsError && (
            <div className="px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-lg">
              {sheetsError}
            </div>
          )}

          {lastExportedSheetUrl && isSafeHttpUrl(lastExportedSheetUrl) && (
            <div className="px-4 py-3 text-[13px] text-[#166534] dark:text-[#86EFAC] bg-[#F0FDF4] dark:bg-[#112418] border border-[#BBF7D0] dark:border-[#166534] rounded-xl flex items-center justify-between gap-3">
              <span>Spreadsheet created in your Google Drive.</span>
              <a
                href={lastExportedSheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                Open Google Sheet <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-[18px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                Export Gradly Data to Google Sheets
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                Creates a brand-new spreadsheet in your Google account with formula-injection protection.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                disabled={!hasSheets || sheetsBusy}
                onClick={() => handleExportToSheet('chapters')}
                className="px-4 py-3 text-left rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] hover:border-[#FF6A00] disabled:opacity-50"
              >
                <p className="text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6]">Syllabus Chapters</p>
                <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                  {chapters.filter((c) => !c.archived).length} rows
                </p>
              </button>
              <button
                type="button"
                disabled={!hasSheets || sheetsBusy}
                onClick={() => handleExportToSheet('tasks')}
                className="px-4 py-3 text-left rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] hover:border-[#FF6A00] disabled:opacity-50"
              >
                <p className="text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6]">Tasks List</p>
                <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                  {tasks.filter((t) => !t.archived).length} rows
                </p>
              </button>
              <button
                type="button"
                disabled={!hasSheets || sheetsBusy}
                onClick={() => handleExportToSheet('tests')}
                className="px-4 py-3 text-left rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] hover:border-[#FF6A00] disabled:opacity-50"
              >
                <p className="text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6]">Tests &amp; Marks</p>
                <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                  {testRecords.filter((t) => !t.archived).length} rows
                </p>
              </button>
            </div>
          </section>

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-[18px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                Import Chapters from a Google Sheet
              </h2>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                Columns: <span className="font-mono text-[12px]">A: Title · B: Chapter No. (optional) · C: Est. Minutes (optional)</span>
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={sheetUrlInput}
                onChange={(e) => setSheetUrlInput(e.target.value)}
                placeholder="Paste Google Sheets URL or spreadsheet ID"
                className="flex-1 px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              />
              <button
                type="button"
                disabled={!hasSheets || sheetsBusy || !sheetUrlInput.trim()}
                onClick={() => handleLoadSheetPreview()}
                className="px-4 py-2 text-[13px] font-medium bg-[#292723] dark:bg-[#FF6A00] text-[#F5F0E6] dark:text-[#292723] rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                {sheetsBusy ? 'Loading…' : 'Preview Sheet'}
              </button>
            </div>

            {sheetPreview && (
              <div className="space-y-3 pt-2 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                      {sheetPreview.title}
                    </p>
                    <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                      Showing {Math.min(5, sheetPreview.rows.length)} of {sheetPreview.rows.length} rows
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={sheetPreview.selectedSheet}
                      onChange={(e) => handleLoadSheetPreview(e.target.value)}
                      className="px-2.5 py-1.5 text-[12px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                    >
                      {sheetPreview.sheetNames.map((n) => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                    <select
                      value={importSubjectId}
                      onChange={(e) => setImportSubjectId(e.target.value)}
                      className="px-2.5 py-1.5 text-[12px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                    >
                      {activeSubjects.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!importSubjectId || sheetPreview.rows.length === 0 || sheetsBusy}
                      onClick={() => setConfirmSheetImport(true)}
                      className="px-3.5 py-1.5 text-[12px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg disabled:opacity-50"
                    >
                      Import Chapters
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27]">
                  <table className="w-full text-left text-[12px]">
                    <thead className="bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6]">
                      <tr>
                        {sheetPreview.headers.map((h, i) => (
                          <th key={i} className="px-3 py-2 font-semibold">{h || `Col ${i + 1}`}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DDD4C3]/60 dark:divide-[#2F2C27]">
                      {sheetPreview.rows.slice(0, 5).map((r, ri) => (
                        <tr key={ri}>
                          {sheetPreview.headers.map((_, ci) => (
                            <td key={ci} className="px-3 py-2 text-[#665F54] dark:text-[#A9A193]">{r[ci] || '—'}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* NOTEBOOKLM MANUAL URL BRIDGE */}
      {tab === 'notebooklm' && (
        <div className="space-y-5">
          <div className="px-4 py-3.5 rounded-2xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#EAE2D3]/60 dark:bg-[#24221E]/60 text-[13px] text-[#292723] dark:text-[#F5F0E6] space-y-1">
            <p className="font-semibold">Honest API availability notice</p>
            <p className="text-[#665F54] dark:text-[#A9A193] leading-relaxed">
              Google only offers the official Gemini Notebook API (<code className="font-mono text-[12px]">notebook.googleapis.com</code>) for enterprise Google Cloud organizations with licensed IAM access. Personal Google accounts do not have API access, so Gradly provides this manual URL bridge to organize NotebookLM links, track generated/reviewed status, and jump straight to Notes Studio to paste your summaries.
            </p>
          </div>

          <form
            onSubmit={handleAddNotebookLmLink}
            className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <h2 className="font-display text-[18px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
              Add NotebookLM Link
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                maxLength={140}
                value={nbTitle}
                onChange={(e) => setNbTitle(e.target.value)}
                placeholder="Notebook title (e.g., Electrostatics Revision)"
                className="px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              />
              <input
                type="url"
                required
                value={nbUrl}
                onChange={(e) => setNbUrl(e.target.value)}
                placeholder="https://notebooklm.google.com/notebook/..."
                className="px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              />
              <select
                value={nbSubjectId}
                onChange={(e) => {
                  setNbSubjectId(e.target.value);
                  setNbChapterId('');
                }}
                className="px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              >
                {activeSubjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={nbChapterId}
                onChange={(e) => setNbChapterId(e.target.value)}
                className="px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
              >
                <option value="">Whole subject (optional chapter)</option>
                {chaptersForNbSubject.map((c) => (
                  <option key={c.id} value={c.id}>{c.number ? `${c.number}. ` : ''}{c.title}</option>
                ))}
              </select>
            </div>
            <input
              type="text"
              maxLength={400}
              value={nbComments}
              onChange={(e) => setNbComments(e.target.value)}
              placeholder="Sources listed or study notes (optional)"
              className="w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-[13px] text-[#292723] dark:text-[#F5F0E6]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={nbGenerated} onChange={(e) => setNbGenerated(e.target.checked)} />
                  Notes generated
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={nbReviewed} onChange={(e) => setNbReviewed(e.target.checked)} />
                  Reviewed
                </label>
              </div>
              <button
                type="submit"
                disabled={nbSaving || !nbSubjectId}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-lg disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {nbSaving ? 'Saving…' : 'Save NotebookLM Link'}
              </button>
            </div>
          </form>

          <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-[18px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                Saved Notebooks
              </h2>
              <div className="flex items-center gap-2">
                <select
                  value={nbFilterSubject}
                  onChange={(e) => setNbFilterSubject(e.target.value)}
                  className="px-2.5 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                >
                  <option value="all">All subjects</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onNavigate('notesStudio')}
                  className="px-3 py-1.5 text-[12px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-lg"
                >
                  Open Notes Studio
                </button>
              </div>
            </div>

            {notebookLmLinks.length === 0 ? (
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] py-6 text-center">
                No NotebookLM links saved yet. Add a link above to connect it to a subject or chapter.
              </p>
            ) : (
              <div className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                {notebookLmLinks.map((nb) => {
                  const sub = subjectMap.get(nb.subjectId);
                  const ch = nb.chapterId ? chapterMap.get(nb.chapterId) : undefined;
                  return (
                    <div key={nb.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6] truncate">
                            {nb.title}
                          </span>
                          {sub && (
                            <button
                              type="button"
                              onClick={() => onOpenSubject?.(sub.id)}
                              className="text-[12px] font-medium text-[#FF6A00] hover:underline"
                            >
                              {sub.name}
                            </button>
                          )}
                          {ch && (
                            <button
                              type="button"
                              onClick={() => onOpenChapter?.(ch.id)}
                              className="text-[12px] text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] hover:underline"
                            >
                              · {ch.title}
                            </button>
                          )}
                        </div>
                        {nb.comments && (
                          <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">{nb.comments}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-[12px]">
                          <button
                            type="button"
                            onClick={() => updateResource(nb.id, { softCopy: !nb.softCopy })}
                            className={`inline-flex items-center gap-1 font-medium ${nb.softCopy ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#665F54] dark:text-[#A9A193]'}`}
                          >
                            <Check className="w-3 h-3" />
                            {nb.softCopy ? 'Notes generated' : 'Mark generated'}
                          </button>
                          <button
                            type="button"
                            onClick={() => updateResource(nb.id, { reviewed: !nb.reviewed })}
                            className={`inline-flex items-center gap-1 font-medium ${nb.reviewed ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#665F54] dark:text-[#A9A193]'}`}
                          >
                            <Check className="w-3 h-3" />
                            {nb.reviewed ? 'Reviewed' : 'Mark reviewed'}
                          </button>
                          {nb.lastOpenedAt && (
                            <span className="text-[#665F54] dark:text-[#A9A193]">
                              Opened {new Date(nb.lastOpenedAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {nb.url && isSafeHttpUrl(nb.url) && (
                          <a
                            href={nb.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => touchResourceOpened(nb.id).catch(() => {})}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold bg-[#292723] dark:bg-[#FF6A00] text-[#F5F0E6] dark:text-[#292723] rounded-lg"
                          >
                            Open NotebookLM
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Explicit Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmDriveUpload}
        title="Upload Backup to Google Drive?"
        description="Gradly will upload a full JSON snapshot of your active workspace (excluding secrets and OAuth tokens) into the 'Gradly Backups' folder in your Google Drive."
        confirmLabel="Upload Backup"
        onCancel={() => setConfirmDriveUpload(false)}
        onConfirm={handleUploadDriveBackup}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteDriveFile)}
        title="Delete Google Drive File?"
        description={`This will permanently delete "${confirmDeleteDriveFile?.name ?? ''}" from your Google Drive.`}
        confirmLabel="Delete File"
        destructive
        onCancel={() => setConfirmDeleteDriveFile(null)}
        onConfirm={handleDeleteDriveFile}
      />

      <ConfirmDialog
        open={Boolean(confirmCalPush)}
        title="Add Event to Google Calendar?"
        description={
          confirmCalPush
            ? `Create "${confirmCalPush.summary}" on ${confirmCalPush.date}${confirmCalPush.startTime ? ` (${confirmCalPush.startTime}–${confirmCalPush.endTime || ''})` : ' (all-day)'} in your primary Google Calendar.`
            : ''
        }
        confirmLabel="Add Event"
        onCancel={() => setConfirmCalPush(null)}
        onConfirm={handleConfirmPushCalendarEvent}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteCalEvent)}
        title="Remove Google Calendar Event?"
        description={`Delete "${confirmDeleteCalEvent?.summary ?? ''}" from your Google Calendar?`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmDeleteCalEvent(null)}
        onConfirm={handleDeleteCalendarEvent}
      />

      <ConfirmDialog
        open={confirmSheetImport}
        title="Import Chapters from Google Sheets?"
        description={`Import ${sheetPreview?.rows.length ?? 0} row(s) from "${sheetPreview?.selectedSheet ?? ''}" into ${subjectMap.get(importSubjectId)?.name ?? 'the selected subject'}.`}
        confirmLabel="Import Chapters"
        onCancel={() => setConfirmSheetImport(false)}
        onConfirm={handleConfirmImportFromSheet}
      />
    </div>
  );
}
