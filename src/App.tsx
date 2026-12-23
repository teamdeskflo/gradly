/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type AuthCredential,
  type User,
} from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import type {
  AccentPreset,
  ActivityEvent,
  Chapter,
  ChapterStatus,
  ChecklistTemplate,
  MilestoneKey,
  NavSectionId,
  NotesFlagKey,
  NotificationPrefs,
  ResourceFolder,
  ResourceRecord,
  ResourceType,
  ResourceVersion,
  Section,
  Subject,
  ThemePreference,
  TimerDefaults,
  Topic,
  Workspace,
} from './types/kmax';
import {
  auth,
  db,
  extractFirebaseErrorCode,
  formatAuthError,
  getUserFriendlyErrorMessage,
  firebaseConfigError,
  googleProvider,
  OperationType,
  testConnection,
} from './lib/firebase';
import {
  bulkArchiveChapters,
  bulkCreateChapters,
  bulkDeleteChapters,
  bulkResetChaptersAutoStatus,
  bulkUpdateChaptersNotes,
  bulkUpdateChaptersStatus,
  createChapter,
  createInitialWorkspace,
  createSection,
  createSubject,
  createTopic,
  deleteChapterCascade,
  deleteSection,
  deleteSubjectCascade,
  deleteTopic,
  ensureUserProfile,
  getOrInitUserSettings,
  importChaptersFromCsv,
  markAccountAsViewer,
  swapChapterOrders,
  swapSectionOrders,
  swapSubjectOrders,
  swapTopicOrders,
  switchActiveWorkspace,
  toggleChapterGroupMilestones,
  toggleChapterMilestone,
  toggleChapterNotesFlag,
  touchChapterOpened,
  updateChapterDetails,
  updateHomeLayout,
  updateSection,
  updateSidebarCollapsed,
  updateSubject,
  updateTopic,
  updateUserPreferences,
  updateUserProfileName,
  updateUserTheme,
  updateWorkspace,
  type CreateChapterInput,
  type SubjectInput,
  type WorkspaceSetupInput,
} from './lib/firestoreService';
import type {
  AccountRole,
  AnalyticsSubjectSnapshot,
  AnalyticsWorkspaceSnapshot,
  ProgressInvite,
  ProgressLink,
  ViewerRole,
} from './types/sharing';
import {
  approveProgressLink,
  clearPendingInviteCode,
  createProgressInvite,
  declineProgressLink,
  extractInviteCodeFromLocation,
  isInviteExpired,
  mapSnapshotToAnalyticsProps,
  normalizeInviteCode,
  readPendingAuthRole,
  readPendingInviteCode,
  redeemProgressInvite,
  removeProgressLink,
  revokeProgressInvite,
  savePendingAuthRole,
  savePendingInviteCode,
  subscribeStudentInvites,
  subscribeStudentLinks,
  subscribeViewerLinks,
  subscribeViewerSnapshot,
  syncAnalyticsSnapshot,
  updateTeacherLinkSubjects,
} from './lib/sharingService';
import type {
  DailyEnergyMood,
  DailyReviewDecision,
  DailyReviewRecord,
  PersistedFocusTimer,
  ScheduleEventRecord,
  StudySessionRecord,
  StudyTaskRecord,
} from './types/planning';
import {
  computeTimerElapsedMs,
  getLocalDateKey,
  pauseFocusTimer,
  resumeFocusTimer,
  type KanbanMovePatch,
} from './lib/planningMath';
import {
  batchUpdateTaskPositions,
  bulkDeleteStudyTasks,
  bulkUpdateStudyTasks,
  createScheduleEvent,
  createStudySession,
  createStudyTask,
  deleteScheduleEvent,
  deleteStudySession,
  deleteStudyTask,
  loadLocalPlanningCache,
  loadPersistedTimer,
  restoreStudyTask,
  saveDailyReview,
  savePersistedTimer,
  updateScheduleEvent,
  updateStudySession,
  updateStudyTask,
  type CreateScheduleEventInput,
  type CreateStudySessionInput,
  type CreateStudyTaskInput,
} from './lib/planningService';
import type {
  RevisionItemRecord,
  RevisionLogRecord,
  RevisionSettingsRecord,
} from './types/revision';
import {
  createRevisionItem,
  deleteRevisionItem,
  getDefaultRevisionSettings,
  loadLocalRevisionCache,
  logRevisionReview,
  rescheduleRevisionItem,
  saveRevisionSettings,
  updateRevisionItem,
  type CreateRevisionItemInput,
} from './lib/revisionService';
import type {
  GenerationStepKey,
  StudioGenerationJob,
  StudioGenerationStepState,
  StudioNoteRecord,
  StudioNoteVersion,
  StudioSourceItem,
  UserAiSettings,
} from './types/notesStudio';
import {
  buildInitialJobSteps,
  createStudioGenerationJob,
  createStudioNote,
  deleteStudioNote,
  getOrInitUserAiSettings,
  markGenerationJobSeen,
  restoreStudioNoteVersion,
  saveStudioNoteToLibrary,
  saveStudioNoteVersion,
  touchStudioNoteOpened,
  updateStudioGenerationJob,
  updateStudioNote,
  updateUserAiSettings,
  type CreateGenerationJobInput,
} from './lib/notesStudioService';
import {
  extractSourceViaServer,
  extractTopicsStep,
  fetchAiProviderStatus,
  readContentStep,
  writeNotesStreamStep,
} from './lib/studioApi';
import type { AiProviderStatusResponse } from './types/notesStudio';
import {
  VALID_ASSISTANT_MODES,
  type AssistantMode,
  type AssistantThreadRecord,
} from './types/assistant';
import {
  bulkDeleteResources,
  bulkUpdateResources,
  createResource,
  createResourceFolder,
  deleteResource,
  deleteResourceFolder,
  duplicateResource,
  restoreResourceVersion,
  saveNewResourceVersion,
  touchResourceOpened,
  updateResource,
  updateResourceFolder,
  type CreateResourceInput,
} from './lib/resourceService';
import {
  type AppPageId,
  type AppRoute,
  buildHashUrl,
  getNavSectionForPage,
  type MetricPanelId,
  parseHashRoute,
  type RouteQuery,
  type SubjectWorkspaceTab,
} from './lib/router';
import { ActivityView } from './components/ActivityView';
import { AppShell, type SaveStatus } from './components/AppShell';
import { AssistantView } from './components/AssistantView';
import { AuthGate } from './components/AuthGate';
import { CalendarTimetableView } from './components/CalendarTimetableView';
import { ChapterDetailDrawer } from './components/ChapterDetailDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { GradlyLogo } from './components/GradlyLogo';
import type {
  HomeLayoutPrefs,
  MistakeCategory,
  MistakeRecord,
  QuestionCollection,
  QuestionRecord,
  QuizAttemptRecord,
  TestRecord,
} from './types/assessment';
import {
  deriveInAppNotifications,
  getMistakeCategoryLabel,
  normalizeHomeLayout,
} from './lib/assessmentMath';
import {
  createMistake,
  createQuestion,
  createQuestionCollection,
  createTestRecord,
  deleteMistake,
  deleteQuestion,
  deleteQuestionCollection,
  deleteTestRecord,
  recordQuizAttempt,
  subscribeMistakeLogs,
  subscribeQuestionCollections,
  subscribeQuestions,
  subscribeQuizAttempts,
  subscribeTestRecords,
  updateMistake,
  updateQuestion,
  updateQuestionCollection,
  updateTestRecord,
} from './lib/assessmentService';
import { HomeDashboard } from './components/HomeDashboard';
import { IntegrationsView, type IntegrationsTab } from './components/IntegrationsView';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { MetricDetailDrawer } from './components/MetricDetailDrawer';
import { MistakeNotebookView } from './components/MistakeNotebookView';
import { NotesStudioView } from './components/NotesStudioView';
import { NotesTrackerView } from './components/NotesTrackerView';
import { OverallProgressView } from './components/OverallProgressView';
import { ParentTeacherAnalyticsView } from './components/ParentTeacherAnalyticsView';
import { QuestionBankView } from './components/QuestionBankView';
import { QuickAddModal, type QuickAddTab } from './components/QuickAddModal';
import { ResourceDetailDrawer } from './components/ResourceDetailDrawer';
import { ResourceFormModal } from './components/ResourceFormModal';
import { DailyPlannerView } from './components/DailyPlannerView';
import { RevisionEngineView } from './components/RevisionEngineView';
import { SettingsView } from './components/SettingsView';
import { ShareProgressModal } from './components/ShareProgressModal';
import { StagePlaceholderView } from './components/StagePlaceholderView';
import {
  buildFullBackupJson,
  deleteAllUserDataAndAccount,
  deleteWorkspaceData,
  restoreBackupToWorkspace,
} from './lib/accountDataService';
import { clearWorkspaceToken } from './lib/workspaceGoogleService';
import { StudentAnalyticsReport } from './components/StudentAnalyticsReport';
import { StudySessionBar } from './components/StudySessionBar';
import { StudySessionsView } from './components/StudySessionsView';
import { SubjectsView } from './components/SubjectsView';
import { SubjectWorkspaceView } from './components/SubjectWorkspaceView';
import { SyllabusView } from './components/SyllabusView';
import { TasksView } from './components/TasksView';
import { TestsExamsView } from './components/TestsExamsView';
import { Toast, type ToastMessage } from './components/Toast';
import { ViewerAccountView } from './components/ViewerAccountView';
import { ViewerShell } from './components/ViewerShell';
import { ViewerWaitingView } from './components/ViewerWaitingView';
import { WorkspaceSetup } from './components/WorkspaceSetup';

function applyThemeClass(pref: ThemePreference) {
  const root = document.documentElement;
  const systemDark =
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = pref === 'dark' || (pref === 'system' && systemDark);
  root.classList.toggle('dark', isDark);
}

declare global {
  interface Window {
    __gradlyAppReady?: () => void;
    __gradlyCancelLoader?: () => void;
    __gradlyStartLoader?: () => void;
  }
}

const SESSION_HINT_KEY = 'gradly-has-session';

function readSessionHint(): boolean {
  try {
    return localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionHint(active: boolean) {
  try {
    if (active) {
      localStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function getParentRoute(route: AppRoute): AppRoute {
  switch (route.page) {
    case 'subjectWorkspace':
      return { page: 'subjects', query: {} };
    case 'progress':
      return route.query.subject
        ? { page: 'syllabus', query: { subject: route.query.subject } }
        : { page: 'syllabus', query: {} };
    case 'notes':
      if (
        route.query.chapter ||
        route.query.folder ||
        (route.query.subject && route.query.subject !== 'all') ||
        (route.query.resourceType && route.query.resourceType !== 'all') ||
        (route.query.availability && route.query.availability !== 'all') ||
        (route.query.type && route.query.type !== 'all')
      ) {
        return { page: 'notes', query: {} };
      }
      return { page: 'home', query: {} };
    case 'syllabus':
      if (
        route.query.status ||
        route.query.notes ||
        route.query.difficulty ||
        route.query.confidence ||
        route.query.review ||
        route.query.archived ||
        route.query.q
      ) {
        return {
          page: 'syllabus',
          query:
            route.query.subject && route.query.subject !== 'all'
              ? { subject: route.query.subject }
              : {},
        };
      }
      if (route.query.subject && route.query.subject !== 'all') {
        return { page: 'subjects', query: {} };
      }
      return { page: 'home', query: {} };
    case 'tasks':
    case 'planner':
    case 'revision':
    case 'timetable':
    case 'calendar':
    case 'sessions':
      return route.query.subject
        ? { page: 'subjectWorkspace', query: { subject: route.query.subject, tab: 'overview' } }
        : { page: 'home', query: {} };
    default:
      return { page: 'home', query: {} };
  }
}

function parseFirestoreUserMessage(err: unknown, fallback: string): string {
  return getUserFriendlyErrorMessage(err, fallback);
}

function GradlyApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authRevision, setAuthRevision] = useState(0);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingGoogleCred, setPendingGoogleCred] = useState<{
    credential: AuthCredential;
    email: string;
  } | null>(null);
  const [offlineWarning, setOfflineWarning] = useState(false);

  const [theme, setTheme] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('gradly-theme') ?? localStorage.getItem('kmax-theme');
    return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'light';
  });

  const [bootstrapping, setBootstrapping] = useState(false);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('');
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaceLoaded, setWorkspaceLoaded] = useState(false);
  const [newWorkspaceOpen, setNewWorkspaceOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [userDisplayName, setUserDisplayName] = useState('');

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [resourceFolders, setResourceFolders] = useState<ResourceFolder[]>([]);
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [resourceVersions, setResourceVersions] = useState<ResourceVersion[]>([]);
  const [studioNotes, setStudioNotes] = useState<StudioNoteRecord[]>([]);
  const [studioVersions, setStudioVersions] = useState<StudioNoteVersion[]>([]);
  const [studioGenerationJobs, setStudioGenerationJobs] = useState<StudioGenerationJob[]>([]);
  const [liveJobStreams, setLiveJobStreams] = useState<Record<string, string>>({});
  const [aiSettings, setAiSettings] = useState<UserAiSettings | null>(null);
  const [aiStatus, setAiStatus] = useState<AiProviderStatusResponse | null>(null);
  const [assistantThreads, setAssistantThreads] = useState<AssistantThreadRecord[]>([]);
  const [assistantRulesMissing, setAssistantRulesMissing] = useState(false);
  const [tasks, setTasks] = useState<StudyTaskRecord[]>([]);
  const [dailyReviews, setDailyReviews] = useState<DailyReviewRecord[]>([]);
  const [scheduleEvents, setScheduleEvents] = useState<ScheduleEventRecord[]>([]);
  const [studySessions, setStudySessions] = useState<StudySessionRecord[]>([]);
  const [questionCollections, setQuestionCollections] = useState<QuestionCollection[]>([]);
  const [questions, setQuestions] = useState<QuestionRecord[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttemptRecord[]>([]);
  const [mistakeLogs, setMistakeLogs] = useState<MistakeRecord[]>([]);
  const [testRecords, setTestRecords] = useState<TestRecord[]>([]);
  const [homeLayout, setHomeLayout] = useState<HomeLayoutPrefs | null>(null);
  const [accentPreset, setAccentPreset] = useState<AccentPreset>('orange');
  const [timerDefaults, setTimerDefaults] = useState<TimerDefaults>({
    focusMinutes: 25,
    breakMinutes: 5,
    autoStartBreak: true,
  });
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>({
    tasksDue: true,
    revisionsDue: true,
    upcomingTests: true,
    scheduledSessions: true,
  });
  const [checklistTemplates, setChecklistTemplates] = useState<ChecklistTemplate[]>([]);
  const [analyticsTab, setAnalyticsTab] = useState<'overview' | 'report'>('overview');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [planningRulesBlocked, setPlanningRulesBlocked] = useState(false);
  const [revisionItems, setRevisionItems] = useState<RevisionItemRecord[]>([]);
  const [revisionLogs, setRevisionLogs] = useState<RevisionLogRecord[]>([]);
  const [revisionSettings, setRevisionSettings] = useState<RevisionSettingsRecord | null>(null);
  const [revisionRulesBlocked, setRevisionRulesBlocked] = useState(false);
  const [activities, setActivities] = useState<ActivityEvent[]>([]);

  // Parent & Teacher Progress Sharing state
  const [authRole, setAuthRole] = useState<'student' | 'viewer'>(() => {
    const urlCode = extractInviteCodeFromLocation();
    if (urlCode) return 'viewer';
    if (readPendingInviteCode()) return 'viewer';
    return readPendingAuthRole() === 'viewer' ? 'viewer' : 'student';
  });
  const [inviteCodeInput, setInviteCodeInput] = useState<string>(() => {
    return extractInviteCodeFromLocation() || readPendingInviteCode();
  });
  const inviteCodeRef = useRef(inviteCodeInput);
  const authRoleRef = useRef(authRole);
  useEffect(() => {
    inviteCodeRef.current = inviteCodeInput;
  }, [inviteCodeInput]);
  useEffect(() => {
    authRoleRef.current = authRole;
  }, [authRole]);

  const [accountRole, setAccountRole] = useState<AccountRole>('student');
  const [accountRoleResolved, setAccountRoleResolved] = useState(false);
  const [shareInvites, setShareInvites] = useState<ProgressInvite[]>([]);
  const [shareLinks, setShareLinks] = useState<ProgressLink[]>([]);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const [viewerLinks, setViewerLinks] = useState<ProgressLink[]>([]);
  const [viewerLinksLoaded, setViewerLinksLoaded] = useState(false);
  const [selectedViewerLinkId, setSelectedViewerLinkId] = useState('');
  const [viewerSnapshot, setViewerSnapshot] = useState<{
    workspace: AnalyticsWorkspaceSnapshot | null;
    subjects: AnalyticsSubjectSnapshot[];
    error: string | null;
  }>({ workspace: null, subjects: [], error: null });
  const [viewerInviteError, setViewerInviteError] = useState<string | null>(null);
  const [redeemingInvite, setRedeemingInvite] = useState(false);

  const jobAbortCtrlsRef = useRef<Map<string, AbortController>>(new Map());
  const activeRunIdsRef = useRef<Set<string>>(new Set());
  const jobsRef = useRef<StudioGenerationJob[]>([]);
  const studioNotesRef = useRef<StudioNoteRecord[]>([]);
  const aiSettingsRef = useRef<UserAiSettings | null>(null);

  useEffect(() => {
    jobsRef.current = studioGenerationJobs;
  }, [studioGenerationJobs]);

  useEffect(() => {
    studioNotesRef.current = studioNotes;
  }, [studioNotes]);

  useEffect(() => {
    aiSettingsRef.current = aiSettings;
  }, [aiSettings]);

  // Hash-based URL router with deterministic in-app history stack
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute(window.location.hash));
  const routeRef = useRef<AppRoute>(route);
  const historyStackRef = useRef<AppRoute[]>([]);
  const ignoringHashChangeRef = useRef(false);

  const [openChapterId, setOpenChapterId] = useState<string | null>(null);
  const [openResourceId, setOpenResourceId] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<MetricPanelId | null>(null);
  const [activeTimer, setActiveTimer] = useState<PersistedFocusTimer | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAddState, setQuickAddState] = useState<{
    open: boolean;
    tab: QuickAddTab;
    subjectId?: string;
  }>({ open: false, tab: 'chapter' });
  const [resourceFormState, setResourceFormState] = useState<{
    open: boolean;
    subjectId?: string;
    chapterId?: string;
    folderId?: string;
    resourceType?: ResourceType;
  }>({ open: false });

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  const showToast = useCallback(
    (
      kind: 'success' | 'error',
      text: string,
      options?: { actionLabel?: string; onAction?: () => void; durationMs?: number }
    ) => {
      const id = Date.now();
      setToast({
        id,
        kind,
        text,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      });
      window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, options?.durationMs ?? (options?.actionLabel ? 10000 : 3500));
    },
    []
  );

  const reportListenerError = useCallback(
    (err: unknown, path: string) => {
      console.error('Firestore listener error:', {
        path,
        operationType: OperationType.LIST,
        error: err instanceof Error ? err.message : String(err),
      });
      showToast(
        'error',
        getUserFriendlyErrorMessage(err, 'Could not load your latest study data.')
      );
    },
    [showToast]
  );

  // Sync URL hash changes (Back / Forward browser navigation + direct URLs)
  useEffect(() => {
    const onHashChange = () => {
      if (ignoringHashChangeRef.current) {
        ignoringHashChangeRef.current = false;
        return;
      }
      const next = parseHashRoute(window.location.hash);
      const current = routeRef.current;
      const currentHash = buildHashUrl(current.page, current.query);
      const nextHash = buildHashUrl(next.page, next.query);
      if (currentHash !== nextHash) {
        historyStackRef.current.push(current);
        if (historyStackRef.current.length > 50) {
          historyStackRef.current.shift();
        }
      }
      routeRef.current = next;
      setRoute(next);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const applyRoute = useCallback((next: AppRoute, pushHistory: boolean) => {
    const current = routeRef.current;
    const currentHash = buildHashUrl(current.page, current.query);
    const nextHash = buildHashUrl(next.page, next.query);

    if (pushHistory && currentHash !== nextHash) {
      historyStackRef.current.push(current);
      if (historyStackRef.current.length > 50) {
        historyStackRef.current.shift();
      }
    }

    if (window.location.hash !== nextHash) {
      ignoringHashChangeRef.current = true;
      window.location.hash = nextHash;
      // Fallback clear in case the environment suppresses hashchange events
      window.setTimeout(() => {
        ignoringHashChangeRef.current = false;
      }, 0);
    }

    routeRef.current = next;
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const navigateRoute = useCallback(
    (page: AppPageId, query: RouteQuery = {}) => {
      applyRoute({ page, query }, true);
    },
    [applyRoute]
  );

  const handleSelectNavSection = useCallback(
    (section: NavSectionId) => {
      setActivePanel(null);
      navigateRoute(section);
    },
    [navigateRoute]
  );

  const handleBack = useCallback(() => {
    setActivePanel(null);
    const current = routeRef.current;
    const currentHash = buildHashUrl(current.page, current.query);

    // Pop the most recent distinct route from our in-app history stack.
    while (historyStackRef.current.length > 0) {
      const prev = historyStackRef.current.pop();
      if (prev && buildHashUrl(prev.page, prev.query) !== currentHash) {
        applyRoute(prev, false);
        return;
      }
    }

    // Fallback to the logical parent view (works after reload or direct links).
    const parent = getParentRoute(current);
    applyRoute(parent, false);
  }, [applyRoute]);

  const activeSection = getNavSectionForPage(route.page);
  const selectedSubjectId = route.query.subject ?? 'all';

  // Theme sync
  useEffect(() => {
    applyThemeClass(theme);
    localStorage.setItem('gradly-theme', theme);
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeClass('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  // Global keyboard shortcuts (Cmd/Ctrl+K, Shift+N, ?, Esc, G+key navigation)
  const gChordRef = useRef<number>(0);
  useEffect(() => {
    if (!user || !workspace || !accountRoleResolved || accountRole !== 'student') return;
    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target.isContentEditable
      );
    };
    const navMap: Record<string, AppPageId> = {
      h: 'home',
      s: 'subjects',
      y: 'syllabus',
      t: 'tasks',
      p: 'planner',
      r: 'revision',
      q: 'questions',
      m: 'mistakes',
      e: 'tests',
      a: 'analytics',
      i: 'ai',
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        setShortcutsOpen(false);
        return;
      }
      if (isEditable(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setQuickAddState({ open: true, tab: 'task' });
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      const lower = e.key.toLowerCase();
      if (lower === 'g') {
        gChordRef.current = Date.now();
        return;
      }
      if (Date.now() - gChordRef.current < 1200 && navMap[lower]) {
        e.preventDefault();
        gChordRef.current = 0;
        const targetPage = navMap[lower];
        const nextRoute: AppRoute = { page: targetPage, query: {} };
        ignoringHashChangeRef.current = true;
        window.location.hash = buildHashUrl(nextRoute.page, nextRoute.query);
        setRoute(nextRoute);
        setTimeout(() => {
          ignoringHashChangeRef.current = false;
        }, 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [user, workspace, accountRoleResolved, accountRole]);

  // Startup Firestore connectivity check
  useEffect(() => {
    testConnection().then((res) => {
      if (res.offline) setOfflineWarning(true);
    });
  }, []);

  // Capture invite codes from URL hash/query params on mount and hash changes
  useEffect(() => {
    const fromUrl = extractInviteCodeFromLocation();
    if (fromUrl) {
      savePendingInviteCode(fromUrl);
      setInviteCodeInput(fromUrl);
      setAuthRole('viewer');
    }
  }, []);

  const handleChangeAuthRole = useCallback((nextRole: 'student' | 'viewer') => {
    setAuthRole(nextRole);
    savePendingAuthRole(nextRole);
    if (nextRole === 'student') {
      clearPendingInviteCode();
      setInviteCodeInput('');
    }
  }, []);

  const handleChangeInviteCode = useCallback((code: string) => {
    const clean = normalizeInviteCode(code);
    setInviteCodeInput(clean);
    if (clean) {
      savePendingInviteCode(clean);
      setAuthRole('viewer');
    } else {
      clearPendingInviteCode();
    }
  }, []);

  const bootstrapVerifiedUser = useCallback(
    async (verifiedUser: User) => {
      setBootstrapping(true);
      try {
        if (verifiedUser.emailVerified) {
          const tokenResult = await verifiedUser.getIdTokenResult(false);
          if (tokenResult.claims.email_verified !== true) {
            await verifiedUser.getIdToken(true);
          }
        }
        await ensureUserProfile(verifiedUser);

        const pendingCode = normalizeInviteCode(
          inviteCodeRef.current || extractInviteCodeFromLocation() || readPendingInviteCode()
        );
        const requestedViewer =
          authRoleRef.current === 'viewer' ||
          readPendingAuthRole() === 'viewer' ||
          Boolean(pendingCode);

        const settings = await getOrInitUserSettings(
          verifiedUser.uid,
          theme,
          requestedViewer ? 'viewer' : 'student'
        );

        let resolvedRole: AccountRole =
          settings.accountRole === 'viewer' ? 'viewer' : 'student';

        // If a brand-new account has no student workspace and signed in via viewer flow, lock as viewer.
        // If an existing student account opens an invite link, keep them as student and warn clearly.
        if (resolvedRole !== 'viewer' && requestedViewer) {
          if (!settings.activeWorkspaceId) {
            await markAccountAsViewer(verifiedUser.uid);
            resolvedRole = 'viewer';
          } else if (pendingCode) {
            clearPendingInviteCode();
            savePendingAuthRole(null);
            setInviteCodeInput('');
            setAuthRole('student');
            showToast(
              'error',
              'You are signed into a student account. Sign out and use a separate parent or teacher account to join with a code.',
              { durationMs: 7000 }
            );
          }
        }

        setAccountRole(resolvedRole);
        setAccountRoleResolved(true);
        setUserDisplayName(verifiedUser.displayName ?? '');
        if (settings.theme) setTheme(settings.theme);
        if (typeof settings.sidebarCollapsed === 'boolean') {
          setSidebarCollapsed(settings.sidebarCollapsed);
        }
        if (settings.homeLayout) {
          setHomeLayout(normalizeHomeLayout(settings.homeLayout));
        } else {
          setHomeLayout(null);
        }
        setAccentPreset(settings.accentPreset ?? 'orange');
        if (settings.timerDefaults) {
          setTimerDefaults(settings.timerDefaults);
        }
        if (settings.notificationPrefs) {
          setNotificationPrefs(settings.notificationPrefs);
        }
        setChecklistTemplates(Array.isArray(settings.checklistTemplates) ? settings.checklistTemplates : []);

        if (resolvedRole === 'viewer') {
          setAiSettings(null);
          setWorkspaceLoaded(true);
          setViewerInviteError(null);
          if (pendingCode) {
            setRedeemingInvite(true);
            try {
              const res = await redeemProgressInvite(pendingCode, verifiedUser);
              clearPendingInviteCode();
              savePendingAuthRole(null);
              setInviteCodeInput('');
              if (res.ok) {
                if (res.linkId) setSelectedViewerLinkId(res.linkId);
                if (res.state === 'pending') {
                  showToast('success', 'Request sent — waiting for student approval.');
                } else if (res.state === 'already_pending') {
                  showToast('success', 'Your request is still waiting for approval.');
                }
              } else {
                setViewerInviteError(res.error || 'Could not redeem invite code.');
              }
            } finally {
              setRedeemingInvite(false);
            }
          } else {
            savePendingAuthRole(null);
          }
          return;
        }

        // Student bootstrap
        const userAi = await getOrInitUserAiSettings(verifiedUser.uid).catch(() => null);
        setAiSettings(userAi);
        if (settings.activeWorkspaceId) {
          setActiveWorkspaceId(settings.activeWorkspaceId);
        } else {
          setWorkspaceLoaded(true);
        }
      } catch (err) {
        showToast('error', parseFirestoreUserMessage(err, 'Failed to initialize account.'));
      } finally {
        setBootstrapping(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showToast]
  );

  // Auth listener (strictly gates Firestore reads/writes behind verified email)
  useEffect(() => {
    if (firebaseConfigError) {
      window.__gradlyCancelLoader?.();
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser || !nextUser.emailVerified) {
        clearWorkspaceToken(null);
        writeSessionHint(false);
        window.__gradlyCancelLoader?.();
        setActiveWorkspaceId('');
        setWorkspaces([]);
        setWorkspace(null);
        setWorkspaceLoaded(false);
        setNewWorkspaceOpen(false);
        setSubjects([]);
        setSections([]);
        setChapters([]);
        setTopics([]);
        setResourceFolders([]);
        setResources([]);
        setResourceVersions([]);
        setStudioNotes([]);
        setStudioVersions([]);
        setStudioGenerationJobs([]);
        setLiveJobStreams({});
        jobAbortCtrlsRef.current.forEach((ctrl) => ctrl.abort());
        jobAbortCtrlsRef.current.clear();
        activeRunIdsRef.current.clear();
        setAiSettings(null);
        setAiStatus(null);
        setAssistantThreads([]);
        setAssistantRulesMissing(false);
        setTasks([]);
        setDailyReviews([]);
        setScheduleEvents([]);
        setStudySessions([]);
        setPlanningRulesBlocked(false);
        setRevisionItems([]);
        setRevisionLogs([]);
        setRevisionSettings(null);
        setRevisionRulesBlocked(false);
        setActivities([]);
        setAccountRole('student');
        setAccountRoleResolved(false);
        setShareInvites([]);
        setShareLinks([]);
        setShareModalOpen(false);
        setViewerLinks([]);
        setViewerLinksLoaded(false);
        setSelectedViewerLinkId('');
        setViewerSnapshot({ workspace: null, subjects: [], error: null });
        setViewerInviteError(null);
        setOpenChapterId(null);
        setOpenResourceId(null);
        setActivePanel(null);
        setActiveTimer(null);
        return;
      }

      writeSessionHint(true);
      await bootstrapVerifiedUser(nextUser);
    });
    return unsub;
  }, [bootstrapVerifiedUser]);

  // Subscribe to active workspaces owned by verified STUDENT user only
  const isVerifiedUser = Boolean(user && user.emailVerified);
  const uid = isVerifiedUser && user ? user.uid : '';
  useEffect(() => {
    if (!authReady || !uid || !accountRoleResolved || accountRole === 'viewer') return;
    const q = query(
      collection(db, 'workspaces'),
      where('ownerId', '==', uid),
      limit(20)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const allList = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Workspace, 'id'>),
        }));
        setWorkspaces(allList);
        const activeList = allList.filter((w) => !w.archived);
        const preferred =
          activeList.find((w) => w.id === activeWorkspaceId) ?? activeList[0] ?? null;
        setWorkspace(preferred);
        if (preferred && preferred.id !== activeWorkspaceId) {
          setActiveWorkspaceId(preferred.id);
        }
        setWorkspaceLoaded(true);
      },
      (err) => {
        reportListenerError(err, 'workspaces');
      }
    );
    return unsub;
  }, [authReady, uid, accountRoleResolved, accountRole, activeWorkspaceId, reportListenerError]);

  const wsId = !accountRoleResolved || accountRole === 'viewer' ? '' : (workspace?.id ?? '');

  // Subscribe to workspace-scoped collections (student accounts only)
  useEffect(() => {
    if (!authReady || !uid || !wsId || !accountRoleResolved || accountRole === 'viewer') {
      setSubjects([]);
      setSections([]);
      setChapters([]);
      setTopics([]);
      setResourceFolders([]);
      setResources([]);
      setResourceVersions([]);
      setStudioNotes([]);
      setStudioVersions([]);
      setStudioGenerationJobs([]);
      setLiveJobStreams({});
      jobAbortCtrlsRef.current.forEach((ctrl) => ctrl.abort());
      jobAbortCtrlsRef.current.clear();
      activeRunIdsRef.current.clear();
      setTasks([]);
      setDailyReviews([]);
      setScheduleEvents([]);
      setStudySessions([]);
      setPlanningRulesBlocked(false);
      setRevisionItems([]);
      setRevisionLogs([]);
      setRevisionSettings(null);
      setRevisionRulesBlocked(false);
      setActiveTimer(null);
      setActivities([]);
      setQuestionCollections([]);
      setQuestions([]);
      setQuizAttempts([]);
      setMistakeLogs([]);
      setTestRecords([]);
      return;
    }

    setActiveTimer(loadPersistedTimer(uid, wsId));

    const unsubSubjects = onSnapshot(
      query(
        collection(db, 'subjects'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(100)
      ),
      (snap) => {
        setSubjects(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Subject, 'id'>) }))
        );
      },
      (err) => reportListenerError(err, 'subjects')
    );

    const unsubSections = onSnapshot(
      query(
        collection(db, 'sections'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(200)
      ),
      (snap) => {
        setSections(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Section, 'id'>) }))
        );
      },
      (err) => reportListenerError(err, 'sections')
    );

    const unsubChapters = onSnapshot(
      query(
        collection(db, 'chapters'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(500)
      ),
      (snap) => {
        setChapters(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Chapter, 'id'>) }))
        );
      },
      (err) => reportListenerError(err, 'chapters')
    );

    const unsubTopics = onSnapshot(
      query(
        collection(db, 'topics'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(1000)
      ),
      (snap) => {
        setTopics(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Topic, 'id'>) }))
        );
      },
      (err) => reportListenerError(err, 'topics')
    );

    const unsubFolders = onSnapshot(
      query(
        collection(db, 'resourceFolders'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(200)
      ),
      (snap) => {
        setResourceFolders(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ResourceFolder, 'id'>) }))
        );
      },
      (err) => reportListenerError(err, 'resourceFolders')
    );

    const unsubResources = onSnapshot(
      query(
        collection(db, 'resources'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(500)
      ),
      (snap) => {
        setResources(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ResourceRecord, 'id'>) }))
        );
      },
      (err) => reportListenerError(err, 'resources')
    );

    const unsubResourceVersions = onSnapshot(
      query(
        collection(db, 'resourceVersions'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(500)
      ),
      (snap) => {
        setResourceVersions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ResourceVersion, 'id'>) }))
        );
      },
      (err) => reportListenerError(err, 'resourceVersions')
    );

    const unsubStudioNotes = onSnapshot(
      query(
        collection(db, 'studioNotes'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(300)
      ),
      (snap) => {
        setStudioNotes(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudioNoteRecord, 'id'>) }))
        );
      },
      (err) => reportListenerError(err, 'studioNotes')
    );

    const unsubStudioVersions = onSnapshot(
      query(
        collection(db, 'studioNoteVersions'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(500)
      ),
      (snap) => {
        setStudioVersions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudioNoteVersion, 'id'>) }))
        );
      },
      (err) => reportListenerError(err, 'studioNoteVersions')
    );

    const unsubGenerationJobs = onSnapshot(
      query(
        collection(db, 'studioGenerationJobs'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(30)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StudioGenerationJob, 'id'>),
          }))
          .sort((a, b) => {
            const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : Date.now();
            const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : Date.now();
            return tb - ta;
          });
        setStudioGenerationJobs(list);
      },
      (err) => reportListenerError(err, 'studioGenerationJobs')
    );

    const unsubAssistantThreads = onSnapshot(
      query(
        collection(db, 'assistantThreads'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(100)
      ),
      (snap) => {
        const items = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AssistantThreadRecord, 'id'>),
          }))
          .sort((a, b) => {
            const ta = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : Date.now();
            const tb = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : Date.now();
            return tb - ta;
          });
        setAssistantThreads(items);
        setAssistantRulesMissing(false);
      },
      (err) => {
        const code = extractFirebaseErrorCode(err);
        if (code === 'permission-denied') {
          setAssistantThreads([]);
          setAssistantRulesMissing(true);
          return;
        }
        reportListenerError(err, 'assistantThreads');
      }
    );

    const unsubStudyTasks = onSnapshot(
      query(
        collection(db, 'studyTasks'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(500)
      ),
      (snap) => {
        setTasks(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyTaskRecord, 'id'>) }))
        );
      },
      (err) => {
        const code = extractFirebaseErrorCode(err);
        if (code === 'permission-denied') {
          setPlanningRulesBlocked(true);
          setTasks(loadLocalPlanningCache(uid, wsId).tasks);
          return;
        }
        reportListenerError(err, 'studyTasks');
      }
    );

    const unsubDailyReviews = onSnapshot(
      query(
        collection(db, 'dailyReviews'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(200)
      ),
      (snap) => {
        setDailyReviews(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DailyReviewRecord, 'id'>) }))
        );
      },
      (err) => {
        const code = extractFirebaseErrorCode(err);
        if (code === 'permission-denied') {
          setPlanningRulesBlocked(true);
          setDailyReviews(loadLocalPlanningCache(uid, wsId).dailyReviews);
          return;
        }
        reportListenerError(err, 'dailyReviews');
      }
    );

    const unsubScheduleEvents = onSnapshot(
      query(
        collection(db, 'scheduleEvents'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(300)
      ),
      (snap) => {
        setScheduleEvents(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ScheduleEventRecord, 'id'>) }))
        );
      },
      (err) => {
        const code = extractFirebaseErrorCode(err);
        if (code === 'permission-denied') {
          setPlanningRulesBlocked(true);
          setScheduleEvents(loadLocalPlanningCache(uid, wsId).scheduleEvents);
          return;
        }
        reportListenerError(err, 'scheduleEvents');
      }
    );

    const unsubStudySessions = onSnapshot(
      query(
        collection(db, 'studySessions'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(400)
      ),
      (snap) => {
        setStudySessions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudySessionRecord, 'id'>) }))
        );
      },
      (err) => {
        const code = extractFirebaseErrorCode(err);
        if (code === 'permission-denied') {
          setPlanningRulesBlocked(true);
          setStudySessions(loadLocalPlanningCache(uid, wsId).studySessions);
          return;
        }
        reportListenerError(err, 'studySessions');
      }
    );

    const unsubRevisionSettings = onSnapshot(
      query(
        collection(db, 'revisionSettings'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(10)
      ),
      (snap) => {
        const docSnap = snap.docs[0];
        setRevisionSettings(
          docSnap
            ? ({ id: docSnap.id, ...(docSnap.data() as Omit<RevisionSettingsRecord, 'id'>) })
            : null
        );
      },
      (err) => {
        const code = extractFirebaseErrorCode(err);
        if (code === 'permission-denied') {
          setRevisionRulesBlocked(true);
          setRevisionSettings(loadLocalRevisionCache(uid, wsId).settings);
          return;
        }
        reportListenerError(err, 'revisionSettings');
      }
    );

    const unsubRevisionItems = onSnapshot(
      query(
        collection(db, 'revisionItems'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(500)
      ),
      (snap) => {
        setRevisionItems(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RevisionItemRecord, 'id'>) }))
        );
      },
      (err) => {
        const code = extractFirebaseErrorCode(err);
        if (code === 'permission-denied') {
          setRevisionRulesBlocked(true);
          setRevisionItems(loadLocalRevisionCache(uid, wsId).items);
          return;
        }
        reportListenerError(err, 'revisionItems');
      }
    );

    const unsubRevisionLogs = onSnapshot(
      query(
        collection(db, 'revisionLogs'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(500)
      ),
      (snap) => {
        setRevisionLogs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RevisionLogRecord, 'id'>) }))
        );
      },
      (err) => {
        const code = extractFirebaseErrorCode(err);
        if (code === 'permission-denied') {
          setRevisionRulesBlocked(true);
          setRevisionLogs(loadLocalRevisionCache(uid, wsId).logs);
          return;
        }
        reportListenerError(err, 'revisionLogs');
      }
    );

    const unsubActivity = onSnapshot(
      query(
        collection(db, 'activityEvents'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', wsId),
        limit(100)
      ),
      (snap) => {
        const items = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ActivityEvent, 'id'>),
          }))
          .sort((a, b) => {
            const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : Date.now();
            const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : Date.now();
            return tb - ta;
          });
        setActivities(items);
      },
      (err) => reportListenerError(err, 'activityEvents')
    );

    const unsubQuestionCollections = subscribeQuestionCollections(
      uid,
      wsId,
      setQuestionCollections,
      (err) => reportListenerError(err, 'questionCollections')
    );
    const unsubQuestions = subscribeQuestions(
      uid,
      wsId,
      setQuestions,
      (err) => reportListenerError(err, 'questions')
    );
    const unsubQuizAttempts = subscribeQuizAttempts(
      uid,
      wsId,
      setQuizAttempts,
      (err) => reportListenerError(err, 'quizAttempts')
    );
    const unsubMistakeLogs = subscribeMistakeLogs(
      uid,
      wsId,
      setMistakeLogs,
      (err) => reportListenerError(err, 'mistakeLogs')
    );
    const unsubTestRecords = subscribeTestRecords(
      uid,
      wsId,
      setTestRecords,
      (err) => reportListenerError(err, 'testRecords')
    );

    fetchAiProviderStatus()
      .then((status) => setAiStatus(status))
      .catch(() => {
        // Keep null if offline or unavailable
      });

    return () => {
      unsubSubjects();
      unsubSections();
      unsubChapters();
      unsubTopics();
      unsubFolders();
      unsubResources();
      unsubResourceVersions();
      unsubStudioNotes();
      unsubStudioVersions();
      unsubGenerationJobs();
      unsubAssistantThreads();
      unsubStudyTasks();
      unsubDailyReviews();
      unsubScheduleEvents();
      unsubStudySessions();
      unsubRevisionSettings();
      unsubRevisionItems();
      unsubRevisionLogs();
      unsubActivity();
      unsubQuestionCollections();
      unsubQuestions();
      unsubQuizAttempts();
      unsubMistakeLogs();
      unsubTestRecords();
    };
  }, [authReady, uid, wsId, accountRoleResolved, accountRole, reportListenerError]);

  const handleOpenGeneratedDraft = useCallback(
    (jobId: string, noteId: string) => {
      markGenerationJobSeen(jobId).catch(() => {});
      navigateRoute('notesStudio', { noteId });
    },
    [navigateRoute]
  );

  const executeStudioGenerationJob = useCallback(
    async (job: StudioGenerationJob) => {
      if (!uid || !wsId) return;
      if (activeRunIdsRef.current.has(job.id)) return;

      activeRunIdsRef.current.add(job.id);
      const ctrl = new AbortController();
      jobAbortCtrlsRef.current.set(job.id, ctrl);

      const steps: Record<GenerationStepKey, StudioGenerationStepState> = {
        fetching_link: { ...(job.steps?.fetching_link ?? { status: 'pending' }) },
        reading_content: { ...(job.steps?.reading_content ?? { status: 'pending' }) },
        extracting_topics: { ...(job.steps?.extracting_topics ?? { status: 'pending' }) },
        writing_notes: { ...(job.steps?.writing_notes ?? { status: 'pending' }) },
        saving_draft: { ...(job.steps?.saving_draft ?? { status: 'pending' }) },
      };

      let activeStep: GenerationStepKey = 'fetching_link';
      let currentSources: StudioSourceItem[] = [];
      try {
        currentSources = JSON.parse(job.sourcesInputJson || '[]') as StudioSourceItem[];
      } catch {
        currentSources = [];
      }
      let currentDigest = job.sourcesDigestText || '';
      let currentTopics = Array.isArray(job.extractedTopics) ? [...job.extractedTopics] : [];
      let currentSourcesUsed = Array.isArray(job.sourcesUsed) ? [...job.sourcesUsed] : [];

      const nowIso = () => new Date().toISOString();

      try {
        // Step 1: Fetching link (only re-fetches unready URLs or reports already-fetched URLs)
        if (steps.fetching_link.status !== 'completed' && steps.fetching_link.status !== 'skipped') {
          activeStep = 'fetching_link';
          const urlSources = currentSources.filter(
            (s) => s.kind === 'external_url' || s.kind === 'notebook_ref' || (s.kind === 'gradly_resource' && s.url && !s.extractedText)
          );
          if (urlSources.length === 0) {
            steps.fetching_link = {
              status: 'skipped',
              detail: 'No external links attached',
              finishedAt: nowIso(),
            };
            await updateStudioGenerationJob(job.id, {
              currentStep: 'reading_content',
              steps,
            });
          } else {
            steps.fetching_link = {
              status: 'active',
              detail: `Fetching ${urlSources.length} link(s)…`,
              startedAt: nowIso(),
            };
            await updateStudioGenerationJob(job.id, {
              currentStep: 'fetching_link',
              steps,
            });

            const nextSources: StudioSourceItem[] = [];
            for (const src of currentSources) {
              const isLink =
                src.kind === 'external_url' ||
                src.kind === 'notebook_ref' ||
                (src.kind === 'gradly_resource' && Boolean(src.url) && src.status !== 'ready');
              if (!isLink || !src.url) {
                nextSources.push(src);
                continue;
              }
              if (src.status === 'ready' && src.extractedText.trim().length >= 40) {
                nextSources.push(src);
                continue;
              }
              const res = await extractSourceViaServer(
                {
                  kind: src.kind === 'notebook_ref' ? 'notebook_ref' : 'external_url',
                  name: src.name,
                  url: src.url,
                },
                ctrl.signal
              );
              if (res.status !== 'ready' || res.extractedText.trim().length < 40) {
                throw new Error(
                  res.warning ||
                    `Could not read content from "${src.name}". Upload a PDF or paste the text directly instead.`
                );
              }
              nextSources.push({
                ...src,
                status: 'ready',
                extractedText: res.extractedText,
                charCount: res.charCount,
                detectedTitle: res.detectedTitle,
                pageCount: res.pageCount,
                sourceKind: res.sourceKind,
                errorMessage: undefined,
                errorCode: undefined,
              });
            }
            currentSources = nextSources;
            steps.fetching_link = {
              status: 'completed',
              detail: `${urlSources.length} link source(s) fetched`,
              startedAt: steps.fetching_link.startedAt ?? nowIso(),
              finishedAt: nowIso(),
            };
            await updateStudioGenerationJob(job.id, {
              sourcesInputJson: JSON.stringify(currentSources),
              steps,
            });
          }
        }

        if (ctrl.signal.aborted) throw new DOMException('Aborted', 'AbortError');

        // Step 2: Reading content
        if (steps.reading_content.status !== 'completed' || !currentDigest.trim()) {
          activeStep = 'reading_content';
          steps.reading_content = {
            status: 'active',
            detail: 'Reading and validating extracted sources…',
            startedAt: nowIso(),
          };
          await updateStudioGenerationJob(job.id, {
            currentStep: 'reading_content',
            steps,
          });

          const readRes = await readContentStep(
            currentSources.map((s) => ({
              name: s.name,
              kind: s.kind,
              status: s.status,
              text: s.extractedText,
              url: s.url,
              imageDataUrl: s.imageDataUrl,
              mimeType: s.mimeType,
            })),
            ctrl.signal
          );
          currentDigest = readRes.sourcesDigestText;
          currentSourcesUsed = readRes.usableSourcesSummary;
          steps.reading_content = {
            status: 'completed',
            detail: `${readRes.sourceCount} source(s) · ${readRes.totalChars.toLocaleString()} chars`,
            startedAt: steps.reading_content.startedAt ?? nowIso(),
            finishedAt: nowIso(),
          };
          await updateStudioGenerationJob(job.id, {
            sourcesDigestText: currentDigest,
            sourcesUsed: currentSourcesUsed,
            steps,
          });
        }

        if (ctrl.signal.aborted) throw new DOMException('Aborted', 'AbortError');

        // Step 3: Extracting topics
        if (steps.extracting_topics.status !== 'completed' || currentTopics.length === 0) {
          activeStep = 'extracting_topics';
          steps.extracting_topics = {
            status: 'active',
            detail: 'Identifying key topics from content…',
            startedAt: nowIso(),
          };
          await updateStudioGenerationJob(job.id, {
            currentStep: 'extracting_topics',
            steps,
          });

          const topicRes = await extractTopicsStep(
            {
              provider: job.provider,
              taskMode: job.taskMode,
              geminiModel: job.geminiModel,
              geminiLiteModel: job.geminiLiteModel,
              openaiModel: job.openaiModel,
              paidCallConsentGranted: job.paidCallConsentGranted,
              userDailyLimit: job.userDailyLimit,
              subjectName: job.subjectName,
              chapterTitle: job.chapterTitle,
              language: job.language,
              sourcesDigestText: currentDigest,
            },
            ctrl.signal
          );
          currentTopics = topicRes.topics;
          steps.extracting_topics = {
            status: 'completed',
            detail: `${currentTopics.length} topics extracted`,
            startedAt: steps.extracting_topics.startedAt ?? nowIso(),
            finishedAt: nowIso(),
          };
          await updateStudioGenerationJob(job.id, {
            extractedTopics: currentTopics,
            steps,
          });
        }

        if (ctrl.signal.aborted) throw new DOMException('Aborted', 'AbortError');

        // Step 4: Writing notes (live SSE token stream)
        let finalContent = job.partialContent || '';
        let suggestedTitle = job.suggestedTitle || job.chapterTitle || 'AI Study Notes';
        let providerUsed: 'gemini' | 'openai' =
          job.providerUsed === 'openai' ? 'openai' : 'gemini';
        let modelUsed = job.modelUsed || job.geminiModel || 'gemini-3.8-flash';
        let hasAddedExplanations = Boolean(job.hasAddedExplanations);

        if (steps.writing_notes.status !== 'completed' || !finalContent.trim()) {
          activeStep = 'writing_notes';
          steps.writing_notes = {
            status: 'active',
            detail: 'Streaming structured notes…',
            startedAt: nowIso(),
          };
          await updateStudioGenerationJob(job.id, {
            currentStep: 'writing_notes',
            partialContent: '',
            steps,
          });

          let streamedText = '';
          let lastCheckpointAt = 0;
          const imageSources = currentSources
            .filter((s) => Boolean(s.imageDataUrl))
            .map((s) => ({ name: s.name, imageDataUrl: s.imageDataUrl! }));

          const writeRes = await writeNotesStreamStep(
            {
              provider: job.provider,
              taskMode: job.taskMode,
              geminiModel: job.geminiModel,
              geminiLiteModel: job.geminiLiteModel,
              openaiModel: job.openaiModel,
              paidCallConsentGranted: job.paidCallConsentGranted,
              userDailyLimit: job.userDailyLimit,
              notesType: job.notesType,
              language: job.language,
              subjectName: job.subjectName,
              chapterTitle: job.chapterTitle,
              includeAddedExplanations: job.includeAddedExplanations,
              customInstructions: job.customInstructions,
              extractedTopics: currentTopics,
              sourcesDigestText: currentDigest,
              sourcesSummary: currentSourcesUsed,
              imageSources,
            },
            {
              onDelta: (chunk) => {
                streamedText += chunk;
                setLiveJobStreams((prev) => ({ ...prev, [job.id]: streamedText }));
                const now = Date.now();
                if (now - lastCheckpointAt > 1400) {
                  lastCheckpointAt = now;
                  updateStudioGenerationJob(job.id, {
                    partialContent: streamedText,
                  }).catch(() => {});
                }
              },
            },
            ctrl.signal
          );

          finalContent = writeRes.content;
          suggestedTitle = writeRes.suggestedTitle;
          providerUsed = writeRes.providerUsed;
          modelUsed = writeRes.modelUsed;
          hasAddedExplanations = writeRes.hasAddedExplanations;
          if (writeRes.sourcesUsed.length > 0) {
            currentSourcesUsed = writeRes.sourcesUsed;
          }

          steps.writing_notes = {
            status: 'completed',
            detail: `${finalContent.length.toLocaleString()} chars generated (${modelUsed})`,
            startedAt: steps.writing_notes.startedAt ?? nowIso(),
            finishedAt: nowIso(),
          };
          await updateStudioGenerationJob(job.id, {
            partialContent: finalContent,
            suggestedTitle,
            providerUsed,
            modelUsed,
            hasAddedExplanations,
            sourcesUsed: currentSourcesUsed,
            steps,
          });

          const curSettings = aiSettingsRef.current;
          if (curSettings) {
            updateUserAiSettings(uid, {
              requestsToday: (curSettings.requestsToday || 0) + 1,
              totalRequests: (curSettings.totalRequests || 0) + 1,
            })
              .then(() => {
                setAiSettings((prev) =>
                  prev
                    ? {
                        ...prev,
                        requestsToday: (prev.requestsToday || 0) + 1,
                        totalRequests: (prev.totalRequests || 0) + 1,
                      }
                    : prev
                );
              })
              .catch(() => {});
          }
        }

        if (ctrl.signal.aborted) throw new DOMException('Aborted', 'AbortError');

        // Step 5: Saving draft to Firestore studioNotes (preserving any existing non-empty note!)
        activeStep = 'saving_draft';
        steps.saving_draft = {
          status: 'active',
          detail: 'Saving draft to Notes Studio…',
          startedAt: nowIso(),
        };
        await updateStudioGenerationJob(job.id, {
          currentStep: 'saving_draft',
          steps,
        });

        let savedNoteId = job.resultNoteId || '';
        if (!savedNoteId) {
          const targetNote = job.targetNoteId
            ? studioNotesRef.current.find((n) => n.id === job.targetNoteId)
            : undefined;
          const isTargetSafeBlank =
            targetNote &&
            (!targetNote.content.trim() ||
              targetNote.content.trim().startsWith('# Chapter Overview\n\n## Core Concepts\n- Key concept 1'));

          if (targetNote && isTargetSafeBlank) {
            await updateStudioNote(targetNote.id, {
              title: suggestedTitle || targetNote.title,
              content: finalContent,
              notesType: job.notesType,
              language: job.language,
              aiProvider: providerUsed,
              aiModel: modelUsed,
              hasAddedExplanations,
              sourcesSummary: currentSourcesUsed,
              status: 'draft',
            });
            savedNoteId = targetNote.id;
          } else {
            savedNoteId = await createStudioNote(uid, wsId, {
              subjectId: job.subjectId,
              chapterId: job.chapterId,
              title: suggestedTitle || `${job.subjectName} — Study Notes`,
              notesType: job.notesType,
              content: finalContent,
              language: job.language,
              sourcesSummary: currentSourcesUsed,
              aiProvider: providerUsed,
              aiModel: modelUsed,
              hasAddedExplanations,
            });
          }
        }

        steps.saving_draft = {
          status: 'completed',
          detail: 'Draft saved in Notes Studio',
          startedAt: steps.saving_draft.startedAt ?? nowIso(),
          finishedAt: nowIso(),
        };

        await updateStudioGenerationJob(job.id, {
          status: 'completed',
          currentStep: 'saving_draft',
          resultNoteId: savedNoteId,
          steps,
          errorStep: '',
          errorMessage: '',
          readyUnread: true,
        });

        setLiveJobStreams((prev) => {
          const next = { ...prev };
          delete next[job.id];
          return next;
        });

        showToast('success', `Notes ready: ${suggestedTitle}`, {
          actionLabel: 'Open draft',
          durationMs: 10000,
          onAction: () => handleOpenGeneratedDraft(job.id, savedNoteId),
        });
      } catch (err) {
        const isAbort =
          ctrl.signal.aborted ||
          (err instanceof DOMException && err.name === 'AbortError') ||
          (err instanceof Error && err.name === 'AbortError');

        setLiveJobStreams((prev) => {
          const next = { ...prev };
          delete next[job.id];
          return next;
        });

        if (isAbort) {
          steps[activeStep] = {
            ...steps[activeStep],
            status: 'cancelled',
            error: 'Cancelled by user.',
            finishedAt: nowIso(),
          };
          await updateStudioGenerationJob(job.id, {
            status: 'cancelled',
            steps,
            errorStep: activeStep,
            errorMessage: 'Cancelled by user.',
          }).catch(() => {});
        } else {
          const msg =
            err instanceof Error
              ? err.message
              : 'Generation failed at this step. Your sources remain saved.';
          steps[activeStep] = {
            ...steps[activeStep],
            status: 'failed',
            error: msg,
            finishedAt: nowIso(),
          };
          await updateStudioGenerationJob(job.id, {
            status: 'failed',
            currentStep: activeStep,
            steps,
            errorStep: activeStep,
            errorMessage: msg,
          }).catch(() => {});
        }
      } finally {
        activeRunIdsRef.current.delete(job.id);
        jobAbortCtrlsRef.current.delete(job.id);
      }
    },
    [uid, wsId, showToast, handleOpenGeneratedDraft]
  );

  // Auto-resume any persisted running job after page refresh or section navigation
  useEffect(() => {
    if (!uid || !wsId) return;
    for (const job of studioGenerationJobs) {
      if (job.status === 'running' && !activeRunIdsRef.current.has(job.id)) {
        void executeStudioGenerationJob(job);
      }
    }
  }, [uid, wsId, studioGenerationJobs, executeStudioGenerationJob]);

  const handleStartGenerationJob = useCallback(
    async (input: CreateGenerationJobInput): Promise<string> => {
      if (!uid || !wsId) {
        throw new Error('Sign in and select a workspace before generating notes.');
      }
      const jobId = await createStudioGenerationJob(uid, wsId, input);
      const optimisticJob: StudioGenerationJob = {
        id: jobId,
        ownerId: uid,
        workspaceId: wsId,
        subjectId: input.subjectId,
        chapterId: input.chapterId,
        targetNoteId: input.targetNoteId,
        resultNoteId: '',
        status: 'running',
        currentStep: 'fetching_link',
        steps: buildInitialJobSteps(),
        provider: input.provider,
        taskMode: input.taskMode,
        geminiModel: input.geminiModel,
        geminiLiteModel: input.geminiLiteModel,
        openaiModel: input.openaiModel,
        paidCallConsentGranted: input.paidCallConsentGranted,
        userDailyLimit: input.userDailyLimit,
        notesType: input.notesType,
        language: input.language,
        subjectName: input.subjectName,
        chapterTitle: input.chapterTitle,
        includeAddedExplanations: input.includeAddedExplanations,
        customInstructions: input.customInstructions,
        sourcesInputJson: input.sourcesInputJson,
        sourcesDigestText: '',
        extractedTopics: [],
        partialContent: '',
        suggestedTitle: '',
        hasAddedExplanations: false,
        sourcesUsed: [],
        readyUnread: false,
      };
      void executeStudioGenerationJob(optimisticJob);
      return jobId;
    },
    [uid, wsId, executeStudioGenerationJob]
  );

  const handleRetryGenerationJob = useCallback(
    async (jobId: string, overrides?: { taskMode?: 'standard' | 'lite'; paidCallConsentGranted?: boolean }) => {
      const existing = jobsRef.current.find((j) => j.id === jobId);
      if (!existing || activeRunIdsRef.current.has(jobId)) return;

      const nextSteps: Record<GenerationStepKey, StudioGenerationStepState> = {
        fetching_link: { ...(existing.steps?.fetching_link ?? { status: 'pending' }) },
        reading_content: { ...(existing.steps?.reading_content ?? { status: 'pending' }) },
        extracting_topics: { ...(existing.steps?.extracting_topics ?? { status: 'pending' }) },
        writing_notes: { ...(existing.steps?.writing_notes ?? { status: 'pending' }) },
        saving_draft: { ...(existing.steps?.saving_draft ?? { status: 'pending' }) },
      };
      (Object.keys(nextSteps) as GenerationStepKey[]).forEach((k) => {
        if (nextSteps[k].status === 'failed' || nextSteps[k].status === 'cancelled' || nextSteps[k].status === 'active') {
          nextSteps[k] = { status: 'pending' };
        }
      });

      const resumeStep =
        (
          [
            'fetching_link',
            'reading_content',
            'extracting_topics',
            'writing_notes',
            'saving_draft',
          ] as GenerationStepKey[]
        ).find((k) => nextSteps[k].status === 'pending') ?? 'fetching_link';

      await updateStudioGenerationJob(jobId, {
        status: 'running',
        currentStep: resumeStep,
        steps: nextSteps,
        errorStep: '',
        errorMessage: '',
        ...(overrides?.taskMode ? { taskMode: overrides.taskMode } : {}),
        ...(overrides?.paidCallConsentGranted !== undefined
          ? { paidCallConsentGranted: overrides.paidCallConsentGranted }
          : {}),
      });

      const resumedJob: StudioGenerationJob = {
        ...existing,
        status: 'running',
        currentStep: resumeStep,
        steps: nextSteps,
        errorStep: undefined,
        errorMessage: undefined,
        ...(overrides?.taskMode ? { taskMode: overrides.taskMode } : {}),
        ...(overrides?.paidCallConsentGranted !== undefined
          ? { paidCallConsentGranted: overrides.paidCallConsentGranted }
          : {}),
      };
      void executeStudioGenerationJob(resumedJob);
    },
    [executeStudioGenerationJob]
  );

  const handleCancelGenerationJob = useCallback(async (jobId: string) => {
    const ctrl = jobAbortCtrlsRef.current.get(jobId);
    if (ctrl) {
      ctrl.abort();
      return;
    }
    // Fallback if job wasn't running locally (e.g. stale state)
    const existing = jobsRef.current.find((j) => j.id === jobId);
    if (!existing) return;
    const steps: Record<GenerationStepKey, StudioGenerationStepState> = {
      ...(existing.steps ?? buildInitialJobSteps()),
    };
    const activeK = existing.currentStep || 'fetching_link';
    steps[activeK] = {
      ...steps[activeK],
      status: 'cancelled',
      error: 'Cancelled by user.',
      finishedAt: new Date().toISOString(),
    };
    await updateStudioGenerationJob(jobId, {
      status: 'cancelled',
      steps,
      errorStep: activeK,
      errorMessage: 'Cancelled by user.',
    });
  }, []);

  const runMutation = useCallback(
    async <T,>(fn: () => Promise<T>, successText?: string): Promise<T> => {
      setSaveStatus('saving');
      try {
        const result = await fn();
        setSaveStatus('saved');
        if (successText) showToast('success', successText);
        return result;
      } catch (err) {
        setSaveStatus('error');
        showToast('error', parseFirestoreUserMessage(err, 'Could not save changes.'));
        throw err;
      }
    },
    [showToast]
  );

  const handleSignInGoogle = async (rememberMe: boolean) => {
    setAuthError(null);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      await signInWithPopup(auth, googleProvider);
      setPendingGoogleCred(null);
    } catch (err) {
      const code = extractFirebaseErrorCode(err);
      if (code === 'auth/account-exists-with-different-credential') {
        const credential = GoogleAuthProvider.credentialFromError(
          err as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]
        );
        const emailFromErr =
          (err as { customData?: { email?: string } })?.customData?.email ?? '';
        if (credential) {
          setPendingGoogleCred({ credential, email: emailFromErr });
        }
      }
      setAuthError(formatAuthError(err, 'Google sign-in could not be completed.'));
    }
  };

  const handleSignInEmail = async (
    email: string,
    password: string,
    rememberMe: boolean
  ) => {
    setAuthError(null);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await signInWithEmailAndPassword(auth, email, password);
      if (pendingGoogleCred && cred.user) {
        try {
          await linkWithCredential(cred.user, pendingGoogleCred.credential);
          await cred.user.reload();
          await cred.user.getIdToken(true);
          setPendingGoogleCred(null);
          setUser(auth.currentUser);
          setAuthRevision((v) => v + 1);
          showToast('success', 'Linked Google account to your Gradly profile.');
        } catch (linkErr) {
          setAuthError(formatAuthError(linkErr, 'Signed in, but could not link Google credential.'));
        }
      }
      if (auth.currentUser?.emailVerified) {
        await bootstrapVerifiedUser(auth.currentUser);
      }
    } catch (err) {
      setAuthError(formatAuthError(err, 'Could not sign in with email and password.'));
    }
  };

  const handleSignUpEmail = async (
    name: string,
    email: string,
    password: string,
    rememberMe: boolean
  ) => {
    setAuthError(null);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim() });
      }
      await sendEmailVerification(cred.user);
      setUser(auth.currentUser);
      setAuthRevision((v) => v + 1);
    } catch (err) {
      setAuthError(formatAuthError(err, 'Could not create your account.'));
    }
  };

  const handleSendPasswordReset = async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      setAuthError(formatAuthError(err, 'Could not send password reset email.'));
      throw err;
    }
  };

  const handleCheckVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    setAuthError(null);
    try {
      await auth.currentUser.reload();
      if (auth.currentUser.emailVerified) {
        await auth.currentUser.getIdToken(true);
        setUser(auth.currentUser);
        setAuthRevision((v) => v + 1);
        await bootstrapVerifiedUser(auth.currentUser);
        return true;
      }
      return false;
    } catch (err) {
      setAuthError(formatAuthError(err, 'Could not check email verification status.'));
      return false;
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setAuthError(null);
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      setAuthError(formatAuthError(err, 'Could not resend verification email.'));
      throw err;
    }
  };

  const handleLinkGoogleProvider = async () => {
    if (!auth.currentUser) return;
    await linkWithPopup(auth.currentUser, googleProvider);
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setUser(auth.currentUser);
    setAuthRevision((v) => v + 1);
    showToast('success', 'Google sign-in linked to your account.');
  };

  const handleLinkPasswordProvider = async (newPassword: string) => {
    if (!auth.currentUser || !auth.currentUser.email) {
      throw new Error('An email address on your account is required to add password sign-in.');
    }
    const cred = EmailAuthProvider.credential(auth.currentUser.email, newPassword);
    await linkWithCredential(auth.currentUser, cred);
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setUser(auth.currentUser);
    setAuthRevision((v) => v + 1);
    showToast('success', 'Password sign-in added to your account.');
  };

  const handleSignOut = async () => {
    clearWorkspaceToken(null);
    setAuthError(null);
    setPendingGoogleCred(null);
    clearPendingInviteCode();
    savePendingAuthRole(null);
    setAuthRole('student');
    setInviteCodeInput('');
    writeSessionHint(false);
    historyStackRef.current = [];
    applyRoute({ page: 'home', query: {} }, false);
    await signOut(auth);
  };

  // Student sharing subscriptions (invites & viewer links)
  useEffect(() => {
    if (!authReady || !uid || !accountRoleResolved || accountRole !== 'student') {
      setShareInvites([]);
      setShareLinks([]);
      return;
    }
    const unsubInv = subscribeStudentInvites(uid, setShareInvites);
    const unsubLinks = subscribeStudentLinks(uid, setShareLinks);
    return () => {
      unsubInv();
      unsubLinks();
    };
  }, [authReady, uid, accountRoleResolved, accountRole]);

  // Keep analytics snapshots in sync when student has active invites or approved viewers
  const hasSharingActive = useMemo(() => {
    const hasApproved = shareLinks.some((l) => l.status === 'approved');
    const hasActiveInvite = shareInvites.some((i) => i.status === 'active' && !isInviteExpired(i));
    return hasApproved || hasActiveInvite;
  }, [shareLinks, shareInvites]);

  useEffect(() => {
    if (!uid || !workspace || accountRole !== 'student' || !hasSharingActive) return;
    const timer = window.setTimeout(() => {
      void syncAnalyticsSnapshot({
        ownerUid: uid,
        workspace,
        subjects,
        chapters,
        studySessions,
        scheduleEvents,
      });
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [uid, workspace, accountRole, hasSharingActive, subjects, chapters, studySessions, scheduleEvents]);

  // Viewer links subscription (only runs for viewer accounts)
  useEffect(() => {
    if (!authReady || !uid || accountRole !== 'viewer') {
      setViewerLinks([]);
      setViewerLinksLoaded(false);
      return;
    }
    const unsub = subscribeViewerLinks(
      uid,
      (links) => {
        setViewerLinks(links);
        setViewerLinksLoaded(true);
      },
      () => {
        setViewerLinksLoaded(true);
      }
    );
    return unsub;
  }, [authReady, uid, accountRole]);

  // Handle invite code opened via #/join?code=... while signed in as a viewer
  useEffect(() => {
    if (!isVerifiedUser || !user || accountRole !== 'viewer') return;
    if (route.page === 'join' && route.query.code) {
      const code = normalizeInviteCode(route.query.code);
      if (code) {
        setRedeemingInvite(true);
        setViewerInviteError(null);
        void redeemProgressInvite(code, user)
          .then((res) => {
            clearPendingInviteCode();
            if (res.ok) {
              if (res.linkId) setSelectedViewerLinkId(res.linkId);
              showToast('success', 'Request sent — waiting for student approval.');
            } else {
              setViewerInviteError(res.error || 'Could not redeem invite code.');
            }
          })
          .finally(() => {
            setRedeemingInvite(false);
            applyRoute({ page: 'analytics', query: {} }, false);
          });
      } else {
        applyRoute({ page: 'analytics', query: {} }, false);
      }
    }
  }, [isVerifiedUser, user, accountRole, route, applyRoute, showToast]);

  // Enforce strict two-page routing for viewers (redirect everything else to Analytics)
  useEffect(() => {
    if (!isVerifiedUser || !accountRoleResolved || bootstrapping) return;
    if (accountRole === 'viewer') {
      if (route.page !== 'analytics' && route.page !== 'account' && route.page !== 'join') {
        applyRoute({ page: 'analytics', query: {} }, false);
      }
      return;
    }
    if (route.page === 'account') {
      applyRoute({ page: 'settings', query: {} }, false);
    } else if (route.page === 'join') {
      clearPendingInviteCode();
      showToast(
        'error',
        'You are signed into a student account. Sign out and use a separate parent or teacher account to join with a code.',
        { durationMs: 7000 }
      );
      applyRoute({ page: 'analytics', query: {} }, false);
    }
  }, [isVerifiedUser, accountRole, accountRoleResolved, bootstrapping, route.page, applyRoute, showToast]);

  const approvedViewerLinks = useMemo(
    () => viewerLinks.filter((l) => l.status === 'approved'),
    [viewerLinks]
  );

  const pendingViewerLinks = useMemo(
    () => viewerLinks.filter((l) => l.status === 'pending'),
    [viewerLinks]
  );

  const activeViewerLink = useMemo(() => {
    if (approvedViewerLinks.length === 0) return null;
    return (
      approvedViewerLinks.find((l) => l.id === selectedViewerLinkId) ?? approvedViewerLinks[0]
    );
  }, [approvedViewerLinks, selectedViewerLinkId]);

  useEffect(() => {
    if (activeViewerLink && activeViewerLink.id !== selectedViewerLinkId) {
      setSelectedViewerLinkId(activeViewerLink.id);
    }
  }, [activeViewerLink, selectedViewerLinkId]);

  // Subscribe to compact read-only analytics snapshot for selected approved student
  useEffect(() => {
    if (!authReady || !uid || accountRole !== 'viewer' || !activeViewerLink) {
      setViewerSnapshot({ workspace: null, subjects: [], error: null });
      return;
    }
    return subscribeViewerSnapshot(activeViewerLink, setViewerSnapshot);
  }, [
    authReady,
    uid,
    accountRole,
    activeViewerLink?.id,
    activeViewerLink?.role,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    activeViewerLink?.allowedSubjectIds?.join(','),
  ]);

  const viewerMappedAnalytics = useMemo(() => {
    if (!activeViewerLink) return null;
    return mapSnapshotToAnalyticsProps(
      activeViewerLink,
      viewerSnapshot.workspace,
      viewerSnapshot.subjects
    );
  }, [activeViewerLink, viewerSnapshot]);

  // Student sharing handlers
  const handleCreateShareInvite = async (
    role: ViewerRole,
    allowedSubjectIds: string[]
  ): Promise<ProgressInvite | null> => {
    if (!user || !workspace) return null;
    try {
      await syncAnalyticsSnapshot({
        ownerUid: user.uid,
        workspace,
        subjects,
        chapters,
        studySessions,
        scheduleEvents,
        force: true,
      });
      const created = await createProgressInvite({
        studentUid: user.uid,
        workspace,
        studentDisplayName: userDisplayName || user.displayName || workspace.studentName || 'Student',
        role,
        allowedSubjectIds,
      });
      showToast('success', 'Single-use invite created (expires in 48 hours).');
      return created;
    } catch (err) {
      showToast('error', getUserFriendlyErrorMessage(err, 'Could not create invite code.'));
      return null;
    }
  };

  const handleRevokeShareInvite = async (code: string) => {
    await runMutation(() => revokeProgressInvite(code), 'Invite revoked');
  };

  const handleApproveShareLink = async (linkId: string) => {
    if (!user || !workspace) return;
    await runMutation(async () => {
      await syncAnalyticsSnapshot({
        ownerUid: user.uid,
        workspace,
        subjects,
        chapters,
        studySessions,
        scheduleEvents,
        force: true,
      });
      await approveProgressLink(linkId);
    }, 'Viewer approved');
  };

  const handleDeclineShareLink = async (linkId: string) => {
    await runMutation(() => declineProgressLink(linkId), 'Request declined');
  };

  const handleRemoveShareLink = async (linkId: string) => {
    await runMutation(() => removeProgressLink(linkId), 'Viewer removed');
  };

  const handleUpdateTeacherShareSubjects = async (linkId: string, allowedSubjectIds: string[]) => {
    await runMutation(
      () => updateTeacherLinkSubjects(linkId, allowedSubjectIds),
      'Shared subjects updated'
    );
  };

  const handleViewerRedeemCode = async (rawCode: string): Promise<boolean> => {
    if (!user) return false;
    setRedeemingInvite(true);
    setViewerInviteError(null);
    try {
      const res = await redeemProgressInvite(rawCode, user);
      if (res.ok) {
        if (res.linkId) setSelectedViewerLinkId(res.linkId);
        showToast(
          'success',
          res.state === 'already_approved'
            ? 'You are already connected to this student.'
            : 'Request sent — waiting for approval.'
        );
        return true;
      }
      setViewerInviteError(res.error || 'Could not redeem invite code.');
      return false;
    } finally {
      setRedeemingInvite(false);
    }
  };

  const handleViewerRemoveLink = async (linkId: string) => {
    await runMutation(() => removeProgressLink(linkId), 'Link removed');
  };

  const pendingShareRequestsCount = useMemo(
    () => shareLinks.filter((l) => l.status === 'pending').length,
    [shareLinks]
  );

  const notifyForSharePanel = useCallback(
    (message: string, variant?: 'success' | 'error' | 'info') => {
      showToast(variant === 'error' ? 'error' : 'success', message);
    },
    [showToast]
  );

  const handleCompleteSetup = async (input: WorkspaceSetupInput) => {
    if (!user) return;
    await runMutation(async () => {
      const newWsId = await createInitialWorkspace(user.uid, input);
      setActiveWorkspaceId(newWsId);
      setNewWorkspaceOpen(false);
      setTheme(input.theme);
      if (input.studentName) setUserDisplayName(input.studentName);
      setOpenChapterId(null);
      setActivePanel(null);
    }, 'Workspace created.');
  };

  const handleSwitchWorkspace = async (nextWsId: string) => {
    if (!user || nextWsId === activeWorkspaceId) return;
    await runMutation(async () => {
      await switchActiveWorkspace(user.uid, nextWsId);
      setActiveWorkspaceId(nextWsId);
      setOpenChapterId(null);
      setOpenResourceId(null);
      setActivePanel(null);
      setActiveTimer(null);
    }, 'Switched workspace.');
  };

  const handleToggleArchiveWorkspace = async (wsIdTarget: string, archived: boolean) => {
    if (!user) return;
    const remainingActive = workspaces.filter((w) => !w.archived && w.id !== wsIdTarget);
    if (archived && remainingActive.length === 0) {
      showToast('error', 'Create another workspace before archiving the last active one.');
      return;
    }
    await runMutation(async () => {
      await updateWorkspace(wsIdTarget, { archived });
      if (archived && wsIdTarget === activeWorkspaceId && remainingActive[0]) {
        await switchActiveWorkspace(user.uid, remainingActive[0].id);
        setActiveWorkspaceId(remainingActive[0].id);
        setOpenChapterId(null);
        setActivePanel(null);
        setActiveTimer(null);
      }
    }, archived ? 'Workspace archived.' : 'Workspace restored.');
  };

  const handleToggleSidebarCollapsed = async () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    if (!user) return;
    try {
      await updateSidebarCollapsed(user.uid, next);
    } catch {
      // keep responsive UI state even if preference write retries
    }
  };

  const handleChangeTheme = async (next: ThemePreference) => {
    setTheme(next);
    if (!user) return;
    await runMutation(() => updateUserTheme(user.uid, next));
  };

  const handleOpenChapter = useCallback((ch: Chapter) => {
    setOpenChapterId(ch.id);
    touchChapterOpened(ch.id).catch(() => {
      // non-blocking metadata touch
    });
  }, []);

  const handleOpenResource = useCallback((res: ResourceRecord) => {
    setOpenResourceId(res.id);
    touchResourceOpened(res.id).catch(() => {
      // non-blocking metadata touch
    });
  }, []);

  const handleOpenSubjectInSyllabus = useCallback(
    (subjectId: string) => {
      navigateRoute('syllabus', { subject: subjectId });
    },
    [navigateRoute]
  );

  const handleOpenSubjectWorkspace = useCallback(
    (subjectId: string, tab: SubjectWorkspaceTab = 'overview') => {
      navigateRoute('subjectWorkspace', { subject: subjectId, tab });
    },
    [navigateRoute]
  );

  const setAndPersistTimer = useCallback(
    (updater: PersistedFocusTimer | null | ((prev: PersistedFocusTimer | null) => PersistedFocusTimer | null)) => {
      setActiveTimer((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (uid && wsId) {
          savePersistedTimer(next, uid, wsId);
        }
        return next;
      });
    },
    [uid, wsId]
  );

  const startFocusTimer = useCallback(
    (params: {
      mode: 'stopwatch' | 'pomodoro';
      presetLabel: string;
      focusMinutes: number;
      breakMinutes: number;
      subjectId?: string;
      chapterId?: string;
      taskId?: string;
      title?: string;
    }) => {
      if (!uid || !wsId) return;
      const nowMs = Date.now();
      const nextTimer: PersistedFocusTimer = {
        id: `timer_${nowMs}`,
        uid,
        workspaceId: wsId,
        mode: params.mode,
        presetLabel: params.presetLabel || (params.mode === 'pomodoro' ? '25 / 5' : 'Stopwatch'),
        focusMinutes: params.focusMinutes || 25,
        breakMinutes: params.breakMinutes || 5,
        phase: 'focus',
        pomodoroCycle: 1,
        subjectId: params.subjectId || '',
        chapterId: params.chapterId || '',
        taskId: params.taskId || '',
        title: params.title || 'Focus Session',
        startedAtIso: new Date(nowMs).toISOString(),
        lastResumedAtMs: nowMs,
        accumulatedActiveMs: 0,
        totalPausedMs: 0,
        pausedAtMs: null,
        paused: false,
        targetReachedNotified: false,
      };
      setAndPersistTimer(nextTimer);
      if (params.chapterId) {
        touchChapterOpened(params.chapterId).catch(() => {});
      }
      showToast('success', `Started focus: ${nextTimer.title}`);
    },
    [uid, wsId, setAndPersistTimer, showToast]
  );

  const handleStartSession = useCallback(
    (ch: Chapter) => {
      startFocusTimer({
        mode: 'stopwatch',
        presetLabel: 'Stopwatch',
        focusMinutes: timerDefaults.focusMinutes,
        breakMinutes: timerDefaults.breakMinutes,
        subjectId: ch.subjectId,
        chapterId: ch.id,
        title: ch.title,
      });
    },
    [startFocusTimer, timerDefaults.focusMinutes, timerDefaults.breakMinutes]
  );

  const handleStartTaskSession = useCallback(
    (tk: StudyTaskRecord) => {
      startFocusTimer({
        mode: 'pomodoro',
        presetLabel: `${timerDefaults.focusMinutes} / ${timerDefaults.breakMinutes}`,
        focusMinutes: timerDefaults.focusMinutes,
        breakMinutes: timerDefaults.breakMinutes,
        subjectId: tk.subjectId,
        chapterId: tk.chapterId,
        taskId: tk.id,
        title: tk.title,
      });
    },
    [startFocusTimer, timerDefaults.focusMinutes, timerDefaults.breakMinutes]
  );

  const handleToggleTimerPause = useCallback(() => {
    setAndPersistTimer((prev) => {
      if (!prev) return null;
      return prev.paused ? resumeFocusTimer(prev) : pauseFocusTimer(prev);
    });
  }, [setAndPersistTimer]);

  const handleSwitchTimerPhase = useCallback(() => {
    setAndPersistTimer((prev) => {
      if (!prev) return null;
      const nowMs = Date.now();
      const nextPhase = prev.phase === 'focus' ? 'break' : 'focus';
      return {
        ...prev,
        phase: nextPhase,
        pomodoroCycle: nextPhase === 'focus' ? prev.pomodoroCycle + 1 : prev.pomodoroCycle,
        startedAtIso: new Date(nowMs).toISOString(),
        lastResumedAtMs: nowMs,
        accumulatedActiveMs: 0,
        totalPausedMs: 0,
        pausedAtMs: null,
        paused: false,
        targetReachedNotified: false,
      };
    });
  }, [setAndPersistTimer]);

  const handleDiscardTimer = useCallback(() => {
    setAndPersistTimer(null);
  }, [setAndPersistTimer]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const chapterCountBySubject = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of chapters) {
      map[c.subjectId] = (map[c.subjectId] ?? 0) + 1;
    }
    return map;
  }, [chapters]);

  const openChapter = useMemo(
    () => (openChapterId ? chapters.find((c) => c.id === openChapterId) ?? null : null),
    [openChapterId, chapters]
  );

  const openChapterSubject = useMemo(
    () => (openChapter ? subjects.find((s) => s.id === openChapter.subjectId) : undefined),
    [openChapter, subjects]
  );

  const openResource = useMemo(
    () => (openResourceId ? resources.find((r) => r.id === openResourceId) ?? null : null),
    [openResourceId, resources]
  );

  const openResourceVersions = useMemo(
    () => (openResourceId ? resourceVersions.filter((v) => v.resourceId === openResourceId) : []),
    [openResourceId, resourceVersions]
  );

  const workspaceSubject = useMemo(
    () =>
      route.page === 'subjectWorkspace' && route.query.subject
        ? subjects.find((s) => s.id === route.query.subject) ?? null
        : null,
    [route.page, route.query.subject, subjects]
  );

  const sessionChapter = useMemo(
    () => (activeTimer?.chapterId ? chapters.find((c) => c.id === activeTimer.chapterId) ?? null : null),
    [activeTimer, chapters]
  );

  const sessionTask = useMemo(
    () => (activeTimer?.taskId ? tasks.find((t) => t.id === activeTimer.taskId) ?? null : null),
    [activeTimer, tasks]
  );

  const sessionSubject = useMemo(() => {
    const subId = activeTimer?.subjectId || sessionChapter?.subjectId || sessionTask?.subjectId;
    return subId ? subjectMap.get(subId) : undefined;
  }, [activeTimer, sessionChapter, sessionTask, subjectMap]);

  // Signal the pre-bundle HTML launch loader only when a verified session finishes loading.
  const hasSessionHint = readSessionHint();
  const appIsReady =
    Boolean(firebaseConfigError) ||
    (authReady &&
      (!isVerifiedUser ||
        (!bootstrapping && (accountRole === 'viewer' ? viewerLinksLoaded : workspaceLoaded))));
  useEffect(() => {
    if (firebaseConfigError) {
      window.__gradlyCancelLoader?.();
      return;
    }
    if (appIsReady && isVerifiedUser) {
      window.__gradlyAppReady?.();
    } else if (authReady && !isVerifiedUser) {
      window.__gradlyCancelLoader?.();
    }
  }, [appIsReady, authReady, isVerifiedUser]);

  if (firebaseConfigError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F0E6] dark:bg-[#10100E] px-6 py-10 text-[#292723] dark:text-[#F5F0E6]">
        <div className="w-full max-w-lg rounded-2xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815] p-8 shadow-xl space-y-4">
          <GradlyLogo heightClass="h-9" />
          <h1 className="font-display text-[22px] font-semibold">
            Finish connecting Gradly to <span className="font-mono">trygradly</span>
          </h1>
          <p className="text-[14px] leading-relaxed text-[#665F54] dark:text-[#A9A193]">
            {firebaseConfigError}
          </p>
          <div className="rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] p-4 text-[13px] font-mono space-y-1 text-[#292723] dark:text-[#F5F0E6]">
            <div>VITE_FIREBASE_API_KEY</div>
            <div>VITE_FIREBASE_AUTH_DOMAIN=trygradly.firebaseapp.com</div>
            <div>VITE_FIREBASE_PROJECT_ID=trygradly</div>
            <div>VITE_FIREBASE_STORAGE_BUCKET=trygradly.firebasestorage.app</div>
            <div>VITE_FIREBASE_MESSAGING_SENDER_ID=284316249736</div>
            <div>VITE_FIREBASE_APP_ID=1:284316249736:web:8beb212a836ac1243b793d</div>
            <div>VITE_FIREBASE_DATABASE_ID=ai-studio-ff4d8365-afe4-42cb-ac7d-7f41f01611ab</div>
          </div>
          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
            Copy these values from Firebase Console &gt; trygradly &gt; Project Settings &gt; Your apps into Vercel Environment Variables (and redeploy) or update <code className="font-mono">firebase-applet-config.json</code>.
          </p>
        </div>
      </div>
    );
  }

  // Only block behind the loading screen when a returning logged-in session is initializing;
  // logged-out visitors go straight to the auth page with zero loader or orange storm transition.
  if (!appIsReady && (hasSessionHint || (authReady && isVerifiedUser))) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F0E6] dark:bg-[#10100E] text-[#665F54] dark:text-[#A9A193]">
        <div className="flex flex-col items-center gap-3 text-center">
          <GradlyLogo heightClass="h-9" />
          <p className="text-[15px]">Loading your study workspace…</p>
        </div>
      </div>
    );
  }

  // Protected Auth & Verification Gate
  if (!user || !user.emailVerified) {
    return (
      <AuthGate
        pendingVerificationUser={user && !user.emailVerified ? user : null}
        pendingLinkEmail={pendingGoogleCred?.email ?? null}
        authRole={authRole}
        onChangeAuthRole={handleChangeAuthRole}
        inviteCode={inviteCodeInput}
        onChangeInviteCode={handleChangeInviteCode}
        onSignInGoogle={handleSignInGoogle}
        onSignInEmail={handleSignInEmail}
        onSignUpEmail={handleSignUpEmail}
        onSendPasswordReset={handleSendPasswordReset}
        onCheckVerification={handleCheckVerification}
        onResendVerification={handleResendVerification}
        onSignOutPending={handleSignOut}
        onClearPendingLink={() => setPendingGoogleCred(null)}
        error={authError}
        onClearError={() => setAuthError(null)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />
    );
  }

  // Strict Parent / Teacher Viewer App (ONLY Analytics and Account — no student nav, onboarding, search, or quick-create)
  if (accountRole === 'viewer') {
    const viewerPage = route.page === 'account' ? 'account' : 'analytics';
    return (
      <>
        <ViewerShell
          activePage={viewerPage}
          onNavigate={(page) => navigateRoute(page)}
          userEmail={user.email ?? ''}
          userName={userDisplayName || user.displayName || 'Viewer'}
        >
          {viewerPage === 'account' ? (
            <ViewerAccountView
              userName={userDisplayName || user.displayName || 'Viewer'}
              userEmail={user.email ?? ''}
              links={viewerLinks}
              theme={theme}
              onChangeTheme={(next) => void handleChangeTheme(next)}
              onRedeemCode={handleViewerRedeemCode}
              redeemingInvite={redeemingInvite}
              inviteError={viewerInviteError}
              onSelectStudent={(linkId) => {
                setSelectedViewerLinkId(linkId);
                navigateRoute('analytics');
              }}
              onRemoveLink={handleViewerRemoveLink}
              onSignOut={() => void handleSignOut()}
            />
          ) : activeViewerLink && viewerMappedAnalytics && !viewerSnapshot.error ? (
            <ParentTeacherAnalyticsView
              workspace={viewerMappedAnalytics.workspace}
              subjects={viewerMappedAnalytics.subjects}
              chapters={viewerMappedAnalytics.chapters}
              studySessions={viewerMappedAnalytics.studySessions}
              scheduleEvents={viewerMappedAnalytics.scheduleEvents}
              tasks={[]}
              activities={[]}
              onNavigateRoute={() => undefined}
              isViewer
              viewerRole={activeViewerLink.role}
              viewerStudents={approvedViewerLinks}
              selectedLinkId={activeViewerLink.id}
              onSelectViewerStudent={setSelectedViewerLinkId}
            />
          ) : viewerSnapshot.error && activeViewerLink ? (
            <div className="mx-auto max-w-lg rounded-2xl border border-[#DDD4C3] bg-[#FCF9F4] p-6 text-center dark:border-[#2F2C27] dark:bg-[#191815]">
              <h2 className="font-[Outfit,sans-serif] text-lg font-bold text-[#292723] dark:text-[#F5F0E6]">
                Access unavailable
              </h2>
              <p className="mt-2 text-sm text-[#6E675C] dark:text-[#A39B8F]">
                {viewerSnapshot.error}
              </p>
              <button
                type="button"
                onClick={() => navigateRoute('account')}
                className="mt-4 rounded-lg bg-[#292723] px-4 py-2 text-xs font-semibold text-[#FCF9F4] dark:bg-[#F5F0E6] dark:text-[#10100E]"
              >
                Open Account
              </button>
            </div>
          ) : (
            <ViewerWaitingView
              pendingLinks={pendingViewerLinks}
              recentInactiveLinks={viewerLinks.filter(
                (l) => l.status === 'declined' || l.status === 'removed'
              )}
              initialInviteCode={inviteCodeInput}
              redeemingInvite={redeemingInvite}
              inviteError={viewerInviteError}
              onRedeemCode={handleViewerRedeemCode}
              onCancelPending={handleViewerRemoveLink}
              onOpenAccount={() => navigateRoute('account')}
              onSignOut={() => void handleSignOut()}
            />
          )}
        </ViewerShell>
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  // First-launch setup wizard (students only)
  if (!workspace) {
    return (
      <>
        <WorkspaceSetup
          defaultStudentName={userDisplayName || user.displayName || ''}
          currentTheme={theme}
          onThemePreview={setTheme}
          onComplete={handleCompleteSetup}
          onSignOut={handleSignOut}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const handleUpdateChapterStatus = (ch: Chapter, status: ChapterStatus) =>
    runMutation(
      () => updateChapterDetails(ch.id, { status, statusManualOverride: true }),
      `Marked "${ch.title}" as ${status}`
    );

  const handleBulkUpdateStatus = (list: Chapter[], status: ChapterStatus) =>
    runMutation(
      () => bulkUpdateChaptersStatus(user.uid, workspace.id, list, status),
      `Updated ${list.length} chapter${list.length === 1 ? '' : 's'} to ${status}`
    ).then(() => undefined);

  const handleBulkResetAuto = (list: Chapter[]) =>
    runMutation(
      () => bulkResetChaptersAutoStatus(user.uid, workspace.id, list, subjectMap),
      `Reset ${list.length} chapter${list.length === 1 ? '' : 's'} to auto status`
    ).then(() => undefined);

  const handleBulkUpdateNotes = (
    list: Chapter[],
    field: NotesFlagKey | 'both',
    value: boolean
  ) =>
    runMutation(
      () => bulkUpdateChaptersNotes(user.uid, workspace.id, list, field, value),
      `Updated notes for ${list.length} chapter${list.length === 1 ? '' : 's'}`
    ).then(() => undefined);

  const handleBulkArchiveChapters = (list: Chapter[], archived: boolean) =>
    runMutation(
      () => bulkArchiveChapters(user.uid, workspace.id, list, archived),
      `${archived ? 'Archived' : 'Restored'} ${list.length} chapter${list.length === 1 ? '' : 's'}`
    ).then(() => undefined);

  const handleBulkDeleteChapters = (list: Chapter[]) =>
    runMutation(
      () => bulkDeleteChapters(user.uid, workspace.id, list),
      `Deleted ${list.length} chapter${list.length === 1 ? '' : 's'}`
    ).then(() => undefined);

  const handleOpenAddResource = (defaults?: {
    subjectId?: string;
    chapterId?: string;
    folderId?: string;
    resourceType?: ResourceType;
  }) => {
    setResourceFormState({ open: true, ...defaults });
  };

  const handleUpdateResource = (
    resourceId: string,
    updates: Parameters<typeof updateResource>[1]
  ) => runMutation(() => updateResource(resourceId, updates));

  const handleDuplicateResource = (resource: ResourceRecord) =>
    runMutation(
      () => duplicateResource(user.uid, resource),
      `Duplicated "${resource.title}"`
    ).then(() => undefined);

  const handleDeleteResource = (resource: ResourceRecord) =>
    runMutation(
      () => deleteResource(user.uid, resource),
      `Deleted "${resource.title}"`
    );

  const handleBulkUpdateResources = (
    items: ResourceRecord[],
    updates: Parameters<typeof bulkUpdateResources>[3],
    label: string
  ) =>
    runMutation(
      () => bulkUpdateResources(user.uid, workspace.id, items, updates, label),
      label
    ).then(() => undefined);

  const handleBulkDeleteResources = (items: ResourceRecord[]) =>
    runMutation(
      () => bulkDeleteResources(user.uid, workspace.id, items),
      `Deleted ${items.length} resource${items.length === 1 ? '' : 's'}`
    ).then(() => undefined);

  const handleCreateFolder = (name: string, subjectId = '') =>
    runMutation(
      () =>
        createResourceFolder(user.uid, workspace.id, name, subjectId, resourceFolders.length),
      `Created folder "${name}"`
    ).then(() => undefined);

  const handleRenameFolder = (folderId: string, name: string) =>
    runMutation(() => updateResourceFolder(folderId, { name }), 'Folder renamed');

  const handleDeleteFolder = (folder: ResourceFolder) =>
    runMutation(
      () => deleteResourceFolder(user.uid, folder),
      `Deleted folder "${folder.name}"`
    );

  const syncLocalPlanningState = () => {
    const cache = loadLocalPlanningCache(user.uid, workspace.id);
    setTasks(cache.tasks);
    setDailyReviews(cache.dailyReviews);
    setScheduleEvents(cache.scheduleEvents);
    setStudySessions(cache.studySessions);
  };

  const handlePlanningRulesBlocked = () => {
    setPlanningRulesBlocked(true);
  };

  const handleCreateTask = async (input: CreateStudyTaskInput): Promise<StudyTaskRecord> => {
    return runMutation(async () => {
      const res = await createStudyTask(user.uid, workspace.id, input, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
      return res.record;
    }, `Added task "${input.title}"`);
  };

  const handleUpdateTask = async (
    taskId: string,
    updates: Partial<
      Omit<StudyTaskRecord, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt'>
    >
  ) => {
    await runMutation(async () => {
      const res = await updateStudyTask(user.uid, workspace.id, taskId, updates, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    });
  };

  const handleBatchUpdateTaskPositions = async (patches: KanbanMovePatch[]) => {
    await runMutation(async () => {
      const res = await batchUpdateTaskPositions(user.uid, workspace.id, patches, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    });
  };

  const handleRestoreTask = async (task: StudyTaskRecord) => {
    await runMutation(async () => {
      const res = await restoreStudyTask(user.uid, workspace.id, task, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, `Restored "${task.title}"`);
  };

  const handleBulkUpdateTasks = async (
    items: StudyTaskRecord[],
    updates: Parameters<typeof bulkUpdateStudyTasks>[3],
    label: string
  ) => {
    await runMutation(async () => {
      const res = await bulkUpdateStudyTasks(user.uid, workspace.id, items, updates, label, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, label);
  };

  const handleDeleteTask = async (task: StudyTaskRecord) => {
    await runMutation(async () => {
      const res = await deleteStudyTask(user.uid, workspace.id, task, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, `Deleted "${task.title}"`);
  };

  const handleBulkDeleteTasks = async (items: StudyTaskRecord[]) => {
    await runMutation(async () => {
      const res = await bulkDeleteStudyTasks(user.uid, workspace.id, items, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, `Deleted ${items.length} task${items.length === 1 ? '' : 's'}`);
  };

  const handleSaveDailyReview = async (
    input: {
      date: string;
      intention: string;
      targetHours: number;
      reflection: string;
      mood: DailyEnergyMood;
      reviewed: boolean;
      completedTaskIds: string[];
      unfinishedTaskIds: string[];
      decisions: DailyReviewDecision[];
    },
    existingCreatedAt?: DailyReviewRecord['createdAt']
  ) => {
    await runMutation(async () => {
      const res = await saveDailyReview(
        user.uid,
        workspace.id,
        input,
        existingCreatedAt,
        { onRulesBlocked: handlePlanningRulesBlocked }
      );
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, input.reviewed ? `Saved review for ${input.date}` : 'Saved daily plan');
  };

  const handleCreateScheduleEvent = async (input: CreateScheduleEventInput) => {
    await runMutation(async () => {
      const res = await createScheduleEvent(user.uid, workspace.id, input, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, `Scheduled "${input.title}"`);
  };

  const handleUpdateScheduleEvent = async (
    eventId: string,
    updates: Partial<
      Omit<ScheduleEventRecord, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt'>
    >
  ) => {
    await runMutation(async () => {
      const res = await updateScheduleEvent(user.uid, workspace.id, eventId, updates, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, 'Schedule item saved');
  };

  const handleDeleteScheduleEvent = async (ev: ScheduleEventRecord) => {
    await runMutation(async () => {
      const res = await deleteScheduleEvent(user.uid, workspace.id, ev, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, `Removed "${ev.title}"`);
  };

  const handleCreateManualSession = async (input: CreateStudySessionInput) => {
    const ch = input.chapterId ? chapters.find((c) => c.id === input.chapterId) ?? null : null;
    const tk = input.taskId ? tasks.find((t) => t.id === input.taskId) ?? null : null;
    await runMutation(async () => {
      const res = await createStudySession(user.uid, workspace.id, input, ch, tk, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, `Logged ${input.durationMinutes}m study session`);
  };

  const handleUpdateStudySession = async (
    sessionId: string,
    updates: Partial<{ notes: string; focusRating: number; archived: boolean }>
  ) => {
    await runMutation(async () => {
      const res = await updateStudySession(user.uid, workspace.id, sessionId, updates, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    });
  };

  const handleDeleteStudySession = async (session: StudySessionRecord) => {
    await runMutation(async () => {
      const res = await deleteStudySession(user.uid, workspace.id, session, {
        onRulesBlocked: handlePlanningRulesBlocked,
      });
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, 'Deleted study session');
  };

  const handleFinishTimer = async (extra?: { notes?: string; focusRating?: number }) => {
    if (!activeTimer) return;
    const { activeMs, pausedMs } = computeTimerElapsedMs(activeTimer);
    const durationMinutes = Math.max(1, Math.round(activeMs / 60000));
    const pausedSeconds = Math.round(pausedMs / 1000);
    const linkedCh = activeTimer.chapterId
      ? chapters.find((c) => c.id === activeTimer.chapterId) ?? null
      : null;
    const linkedTask = activeTimer.taskId
      ? tasks.find((t) => t.id === activeTimer.taskId) ?? null
      : null;

    await runMutation(async () => {
      const res = await createStudySession(
        user.uid,
        workspace.id,
        {
          mode: activeTimer.mode,
          presetLabel: activeTimer.presetLabel,
          plannedMinutes: activeTimer.mode === 'pomodoro' ? activeTimer.focusMinutes : 0,
          durationMinutes,
          pausedSeconds,
          startedAtIso: activeTimer.startedAtIso,
          endedAtIso: new Date().toISOString(),
          sessionDate: getLocalDateKey(),
          subjectId: activeTimer.subjectId,
          chapterId: activeTimer.chapterId,
          taskId: activeTimer.taskId,
          notes: extra?.notes,
          focusRating: extra?.focusRating,
        },
        linkedCh,
        linkedTask,
        { onRulesBlocked: handlePlanningRulesBlocked }
      );
      if (res.persistedLocally || planningRulesBlocked) {
        syncLocalPlanningState();
      }
    }, `Saved ${durationMinutes}m focus session (paused time excluded)`);
    setAndPersistTimer(null);
  };

  const handleToggleTaskComplete = async (task: StudyTaskRecord) => {
    const nextStatus = task.status === 'completed' ? 'todo' : 'completed';
    await handleUpdateTask(task.id, { status: nextStatus });
  };

  const effectiveRevisionSettings =
    revisionSettings ?? getDefaultRevisionSettings(user.uid, workspace.id);

  const syncLocalRevisionState = () => {
    const cache = loadLocalRevisionCache(user.uid, workspace.id);
    if (cache.settings) setRevisionSettings(cache.settings);
    setRevisionItems(cache.items);
    setRevisionLogs(cache.logs);
  };

  const handleRevisionRulesBlocked = () => {
    setRevisionRulesBlocked(true);
  };

  const handleSaveRevisionSettings = async (input: {
    defaultIntervals: number[];
    autoAdjustByConfidence: boolean;
    targetConfidence: number;
  }) => {
    await runMutation(async () => {
      const res = await saveRevisionSettings(
        user.uid,
        workspace.id,
        input,
        revisionSettings?.createdAt,
        { onRulesBlocked: handleRevisionRulesBlocked }
      );
      if (res.persistedLocally || revisionRulesBlocked) {
        syncLocalRevisionState();
      }
    }, 'Saved spaced-revision intervals');
  };

  const handleCreateRevisionItem = async (input: CreateRevisionItemInput): Promise<string> => {
    let createdId = '';
    await runMutation(async () => {
      const res = await createRevisionItem(
        user.uid,
        workspace.id,
        input,
        effectiveRevisionSettings,
        { onRulesBlocked: handleRevisionRulesBlocked }
      );
      createdId = res.item?.id ?? '';
      if (res.persistedLocally || revisionRulesBlocked) {
        syncLocalRevisionState();
      }
    }, `Scheduled "${input.title}"`);
    return createdId;
  };

  const handleUpdateHomeLayout = async (next: HomeLayoutPrefs) => {
    setHomeLayout(next);
    await runMutation(() => updateHomeLayout(user.uid, next));
  };

  const handleLogMistakeFromQuestion = async (q: QuestionRecord, category: MistakeCategory = 'conceptual') => {
    const id = await runMutation(
      () =>
        createMistake(user.uid, workspace.id, {
          subjectId: q.subjectId,
          chapterId: q.chapterId,
          questionId: q.id,
          title: q.questionText.slice(0, 120),
          category,
          whatWentWrong: 'Marked incorrect during practice.',
          correctMethod: q.answerText.slice(0, 1000),
          date: getLocalDateKey(),
          reattemptDate: getLocalDateKey(),
          status: 'open',
        }),
      'Logged to Mistake Notebook'
    );
    if (id) {
      showToast('success', 'Logged mistake', {
        actionLabel: 'Open Mistakes',
        onAction: () => navigateRoute('mistakes', { mistakeId: id }),
      });
    }
  };

  const handleAddQuestionToRevision = async (q: QuestionRecord) => {
    const id = await handleCreateRevisionItem({
      subjectId: q.subjectId || undefined,
      chapterId: q.chapterId || undefined,
      title: `Practice: ${q.questionText.slice(0, 90)}`,
      notes: q.answerText ? `Answer: ${q.answerText.slice(0, 300)}` : undefined,
      dueDate: getLocalDateKey(),
      intervals: effectiveRevisionSettings.defaultIntervals,
      initialConfidence: 2,
      importance: 3,
    });
    if (id) {
      showToast('success', 'Added to Revision Centre', {
        actionLabel: 'Open Revision',
        onAction: () => navigateRoute('revision', { revisionId: id }),
      });
    }
  };

  const handleCreateTaskFromQuestion = async (q: QuestionRecord) => {
    const tk = await handleCreateTask({
      title: `Reattempt: ${q.questionText.slice(0, 90)}`,
      subjectId: q.subjectId || '',
      chapterId: q.chapterId || '',
      category: 'practice',
      priority: 'High',
      plannedDate: getLocalDateKey(),
    });
    if (tk?.id) {
      showToast('success', 'Created practice task', {
        actionLabel: 'Open Tasks',
        onAction: () => navigateRoute('tasks', { taskId: tk.id }),
      });
    }
  };

  const handleLinkMistakeToRevision = async (m: MistakeRecord): Promise<string> => {
    const revId = await handleCreateRevisionItem({
      subjectId: m.subjectId || undefined,
      chapterId: m.chapterId || undefined,
      title: `Mistake: ${m.title.slice(0, 90)}`,
      notes: `${getMistakeCategoryLabel(m.category)}${m.preventionNote ? ` · Prevent: ${m.preventionNote}` : ''}`,
      dueDate: m.reattemptDate || getLocalDateKey(),
      intervals: effectiveRevisionSettings.defaultIntervals,
      initialConfidence: 1,
      importance: 4,
    });
    if (revId) {
      await runMutation(() => updateMistake(m.id, { linkedRevisionId: revId }));
    }
    return revId;
  };

  const handleLinkMistakeToTask = async (m: MistakeRecord): Promise<string> => {
    const tk = await handleCreateTask({
      title: `Fix mistake: ${m.title.slice(0, 90)}`,
      description: m.preventionNote || m.whatWentWrong || '',
      subjectId: m.subjectId || '',
      chapterId: m.chapterId || '',
      category: 'revision',
      priority: 'High',
      plannedDate: m.reattemptDate || getLocalDateKey(),
    });
    if (tk?.id) {
      await runMutation(() => updateMistake(m.id, { linkedTaskId: tk.id }));
      return tk.id;
    }
    return '';
  };

  const handleLogMistakeFromTest = async (t: TestRecord) => {
    const id = await runMutation(
      () =>
        createMistake(user.uid, workspace.id, {
          subjectId: t.subjectId,
          chapterId: t.chapterIds[0] || '',
          testId: t.id,
          title: `${t.name}: ${t.weakTopics[0] || 'Review errors'}`,
          category: 'conceptual',
          whatWentWrong: t.mistakesSummary || `Weak areas: ${t.weakTopics.join(', ')}`,
          preventionNote: t.improvementNotes || '',
          date: getLocalDateKey(),
          reattemptDate: getLocalDateKey(),
          status: 'open',
        }),
      'Mistake logged from test'
    );
    if (id) {
      navigateRoute('mistakes', { mistakeId: id });
    }
  };

  useEffect(() => {
    if (accentPreset === 'orange') {
      document.documentElement.removeAttribute('data-accent');
    } else {
      document.documentElement.setAttribute('data-accent', accentPreset);
    }
  }, [accentPreset]);

  const inAppNotifications = useMemo(() => {
    if (accountRole !== 'student') return [];
    const raw = deriveInAppNotifications({
      tasks,
      revisionItems,
      scheduleEvents,
      testRecords,
      mistakes: mistakeLogs,
      questions,
      subjects,
    });
    return raw.filter((item) => {
      if ((item.kind === 'task_overdue' || item.kind === 'task_due') && !notificationPrefs.tasksDue) return false;
      if ((item.kind === 'revision_overdue' || item.kind === 'revision_due') && !notificationPrefs.revisionsDue) return false;
      if (item.kind === 'test_upcoming' && !notificationPrefs.upcomingTests) return false;
      if (item.kind === 'session_today' && !notificationPrefs.scheduledSessions) return false;
      return true;
    });
  }, [accountRole, tasks, revisionItems, scheduleEvents, testRecords, mistakeLogs, questions, subjects, notificationPrefs]);

  const handleBuildFullBackupJson = useCallback(() => {
    if (!workspace) return '{}';
    return buildFullBackupJson({
      workspace,
      userSettings: {
        ownerId: uid,
        activeWorkspaceId: workspace.id,
        theme,
        sidebarCollapsed,
        accentPreset,
        timerDefaults,
        notificationPrefs,
        checklistTemplates,
      },
      subjects,
      sections,
      chapters,
      topics,
      resourceFolders,
      resources,
      studioNotes,
      tasks,
      dailyReviews,
      scheduleEvents,
      studySessions,
      revisionSettings,
      revisionItems,
      revisionLogs,
      questionCollections,
      questions,
      quizAttempts,
      mistakeLogs,
      testRecords,
    });
  }, [
    workspace,
    uid,
    theme,
    sidebarCollapsed,
    accentPreset,
    timerDefaults,
    notificationPrefs,
    checklistTemplates,
    subjects,
    sections,
    chapters,
    topics,
    resourceFolders,
    resources,
    studioNotes,
    tasks,
    dailyReviews,
    scheduleEvents,
    studySessions,
    revisionSettings,
    revisionItems,
    revisionLogs,
    questionCollections,
    questions,
    quizAttempts,
    mistakeLogs,
    testRecords,
  ]);

  const handleDownloadFullBackup = useCallback(() => {
    const json = handleBuildFullBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gradly-full-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Full workspace backup downloaded.');
  }, [handleBuildFullBackupJson, showToast]);

  const handleLogRevisionReview = async (
    item: RevisionItemRecord,
    input: {
      confidenceBefore: number;
      confidenceAfter: number;
      notes?: string;
      customNextDueDate?: string;
      customStepIndex?: number;
      intervalsOverride?: number[];
      markMastered?: boolean;
    }
  ) => {
    const linkedCh = item.chapterId ? chapters.find((c) => c.id === item.chapterId) ?? null : null;
    await runMutation(async () => {
      const res = await logRevisionReview(
        user.uid,
        workspace.id,
        item,
        input,
        effectiveRevisionSettings,
        linkedCh,
        { onRulesBlocked: handleRevisionRulesBlocked }
      );
      if (res.persistedLocally || revisionRulesBlocked) {
        syncLocalRevisionState();
      }
    }, 'Logged revision check-in');
  };

  const handleRescheduleRevisionItem = async (
    item: RevisionItemRecord,
    newDueDate: string,
    reason?: string
  ) => {
    await runMutation(async () => {
      const res = await rescheduleRevisionItem(
        user.uid,
        workspace.id,
        item,
        newDueDate,
        reason,
        { onRulesBlocked: handleRevisionRulesBlocked }
      );
      if (res.persistedLocally || revisionRulesBlocked) {
        syncLocalRevisionState();
      }
    }, `Rescheduled "${item.title}" (history preserved)`);
  };

  const handleUpdateRevisionItem = async (
    item: RevisionItemRecord,
    updates: Parameters<typeof updateRevisionItem>[3],
    logReason?: string
  ) => {
    await runMutation(async () => {
      const res = await updateRevisionItem(
        user.uid,
        workspace.id,
        item,
        updates,
        logReason,
        { onRulesBlocked: handleRevisionRulesBlocked }
      );
      if (res.persistedLocally || revisionRulesBlocked) {
        syncLocalRevisionState();
      }
    }, 'Updated revision item');
  };

  const handleDeleteRevisionItem = async (item: RevisionItemRecord) => {
    await runMutation(async () => {
      const res = await deleteRevisionItem(user.uid, workspace.id, item, {
        onRulesBlocked: handleRevisionRulesBlocked,
      });
      if (res.persistedLocally || revisionRulesBlocked) {
        syncLocalRevisionState();
      }
    }, `Removed "${item.title}"`);
  };

  const breadcrumbLabel =
    route.page === 'progress'
      ? 'Overall Syllabus'
      : route.page === 'subjectWorkspace'
      ? workspaceSubject?.name ?? 'Subject Workspace'
      : route.page === 'activity'
      ? 'Recent Activity'
      : route.page === 'notes'
      ? 'Notes Library'
      : route.page === 'notesStudio'
      ? 'Notes Studio'
      : route.page === 'tasks'
      ? 'Tasks & Action Board'
      : route.page === 'planner'
      ? 'Daily Planner'
      : route.page === 'revision'
      ? 'Revision Centre'
      : route.page === 'timetable'
      ? 'Weekly Timetable'
      : route.page === 'calendar'
      ? 'Calendar & Tests'
      : route.page === 'sessions'
      ? 'Study Sessions'
      : route.page === 'analytics'
      ? 'Analytics'
      : route.page === 'questions'
      ? 'Question Bank & Quizzes'
      : route.page === 'mistakes'
      ? 'Mistake Notebook'
      : route.page === 'tests'
      ? 'Tests & Exams'
      : undefined;

  return (
    <>
      {offlineWarning && (
        <div className="bg-[#292723] border-b border-[#FF6A00] px-4 py-2 text-[13px] text-[#F5F0E6] text-center">
          Unable to reach Firestore right now. Check your internet connection or Firebase configuration.
        </div>
      )}

      <AppShell
        fullBleed={route.page === 'ai'}
        hasActiveTimer={Boolean(activeTimer)}
        activeSection={activeSection}
        onSelectSection={handleSelectNavSection}
        breadcrumbLabel={breadcrumbLabel}
        workspace={workspace}
        workspaces={workspaces}
        onSwitchWorkspace={handleSwitchWorkspace}
        onCreateWorkspace={() => setNewWorkspaceOpen(true)}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebarCollapsed={handleToggleSidebarCollapsed}
        userEmail={user.email ?? ''}
        userDisplayName={userDisplayName || workspace.studentName || ''}
        saveStatus={saveStatus}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenQuickAdd={() => setQuickAddState({ open: true, tab: 'chapter' })}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        notifications={inAppNotifications}
        onNavigateRoute={navigateRoute}
        studioJobState={
          studioGenerationJobs.some((j) => j.status === 'running')
            ? 'running'
            : studioGenerationJobs.some(
                (j) => j.status === 'completed' && j.readyUnread && j.resultNoteId
              )
            ? 'ready'
            : 'idle'
        }
        onOpenReadyNotesDraft={() => {
          const readyJob = studioGenerationJobs.find(
            (j) => j.status === 'completed' && j.readyUnread && j.resultNoteId
          );
          if (readyJob && readyJob.resultNoteId) {
            handleOpenGeneratedDraft(readyJob.id, readyJob.resultNoteId);
          } else {
            navigateRoute('notesStudio');
          }
        }}
      >
        {route.page === 'home' && (
          <HomeDashboard
            workspace={workspace}
            userDisplayName={userDisplayName || user.displayName || ''}
            subjects={subjects}
            chapters={chapters}
            resources={resources}
            studioNotes={studioNotes}
            assistantThreads={assistantThreads}
            tasks={tasks}
            scheduleEvents={scheduleEvents}
            studySessions={studySessions}
            revisionItems={revisionItems}
            questions={questions}
            mistakes={mistakeLogs}
            testRecords={testRecords}
            homeLayout={homeLayout}
            timerDefaults={timerDefaults}
            onUpdateHomeLayout={handleUpdateHomeLayout}
            activities={activities}
            onOpenPanel={setActivePanel}
            onNavigateRoute={navigateRoute}
            onOpenQuickAdd={(tab = 'chapter', subjectId) =>
              setQuickAddState({ open: true, tab, subjectId })
            }
            onOpenChapter={handleOpenChapter}
            onStartSession={handleStartSession}
            onToggleTaskComplete={handleToggleTaskComplete}
            onStartFocusTimer={startFocusTimer}
          />
        )}

        {route.page === 'progress' && (
          <OverallProgressView
            subjects={subjects}
            sections={sections}
            chapters={chapters}
            topics={topics}
            initialSubjectId={route.query.subject}
            onNavigateRoute={navigateRoute}
            onBack={handleBack}
            onOpenChapter={handleOpenChapter}
            onOpenQuickAdd={(tab, subjectId) =>
              setQuickAddState({ open: true, tab, subjectId })
            }
            onStartSession={handleStartSession}
            onCreateSection={(subjectId, name, description, order) =>
              runMutation(
                () => createSection(user.uid, workspace.id, subjectId, name, description, order),
                `Created unit ${name}`
              ).then(() => undefined)
            }
            onCreateTopic={(ch, title, order) =>
              runMutation(() => createTopic(user.uid, ch, title, order)).then(() => undefined)
            }
            onToggleTopic={(topic) =>
              runMutation(() => updateTopic(topic.id, { completed: !topic.completed }))
            }
            onUpdateChapterStatus={handleUpdateChapterStatus}
            onBulkUpdateStatus={handleBulkUpdateStatus}
            onBulkResetAuto={handleBulkResetAuto}
            onBulkUpdateNotes={handleBulkUpdateNotes}
            onBulkDeleteChapters={handleBulkDeleteChapters}
          />
        )}

        {route.page === 'notes' && (
          <NotesTrackerView
            subjects={subjects}
            chapters={chapters}
            folders={resourceFolders}
            resources={resources}
            initialTab={
              route.query.tab === 'matrix' || route.query.tab === 'library'
                ? route.query.tab
                : undefined
            }
            initialType={route.query.type ?? 'all'}
            initialSubjectId={route.query.subject ?? 'all'}
            initialChapterId={route.query.chapter ?? 'all'}
            initialResourceType={route.query.resourceType ?? 'all'}
            initialAvailability={route.query.availability ?? 'all'}
            initialFolderId={route.query.folder ?? 'all'}
            initialArchived={Boolean(route.query.archived)}
            onNavigateRoute={navigateRoute}
            onBack={handleBack}
            onOpenChapter={handleOpenChapter}
            onOpenQuickAdd={(tab, subjectId) =>
              setQuickAddState({ open: true, tab, subjectId })
            }
            onStartSession={handleStartSession}
            onToggleNotesFlag={(chapter, field, value) =>
              runMutation(() => toggleChapterNotesFlag(chapter, field, value))
            }
            onBulkUpdateNotes={handleBulkUpdateNotes}
            onBulkDeleteChapters={handleBulkDeleteChapters}
            onOpenAddResource={handleOpenAddResource}
            onOpenResource={handleOpenResource}
            onUpdateResource={handleUpdateResource}
            onDuplicateResource={handleDuplicateResource}
            onDeleteResource={handleDeleteResource}
            onBulkUpdateResources={handleBulkUpdateResources}
            onBulkDeleteResources={handleBulkDeleteResources}
            onCreateFolder={handleCreateFolder}
            onRenameFolder={handleRenameFolder}
            onDeleteFolder={handleDeleteFolder}
          />
        )}

        {route.page === 'activity' && (
          <ActivityView
            activities={activities}
            subjects={subjects}
            chapters={chapters}
            onNavigateRoute={navigateRoute}
            onBack={handleBack}
            onOpenChapter={handleOpenChapter}
            onOpenQuickAdd={(tab) => setQuickAddState({ open: true, tab })}
          />
        )}

        {route.page === 'subjects' && (
          <SubjectsView
            subjects={subjects}
            chapters={chapters}
            resources={resources}
            onCreateSubject={(input: SubjectInput) =>
              runMutation(
                () => createSubject(user.uid, workspace.id, input),
                `Added ${input.name}`
              ).then(() => undefined)
            }
            onUpdateSubject={(subjectId, updates) =>
              runMutation(
                () => updateSubject(subjectId, updates),
                'Subject updated'
              )
            }
            onSwapSubjects={(a, b) => runMutation(() => swapSubjectOrders(a, b))}
            onDeleteSubject={(subject) =>
              runMutation(
                () => deleteSubjectCascade(user.uid, subject),
                `Deleted ${subject.name}`
              )
            }
            onOpenSubjectInSyllabus={handleOpenSubjectInSyllabus}
            onOpenSubjectWorkspace={(subjectId) =>
              handleOpenSubjectWorkspace(subjectId, 'overview')
            }
            onOpenSubjectProgress={(subjectId) =>
              navigateRoute('progress', { subject: subjectId })
            }
            onOpenSubjectStatus={(subjectId, status) =>
              navigateRoute('syllabus', { subject: subjectId, status })
            }
            onOpenSubjectNotes={(subjectId, type) =>
              navigateRoute('notes', { subject: subjectId, type })
            }
            onNavigateHome={() => navigateRoute('home')}
            onBack={handleBack}
          />
        )}

        {route.page === 'notesStudio' && (
          <NotesStudioView
            subjects={subjects}
            chapters={chapters}
            folders={resourceFolders}
            resources={resources}
            studioNotes={studioNotes}
            studioVersions={studioVersions}
            studioGenerationJobs={studioGenerationJobs}
            liveJobStreams={liveJobStreams}
            aiSettings={aiSettings}
            initialSubjectId={route.query.subject ?? 'all'}
            initialChapterId={route.query.chapter ?? 'all'}
            initialNoteId={route.query.noteId}
            initialMode={route.query.mode}
            onNavigateRoute={navigateRoute}
            onBack={handleBack}
            onCreateNote={(input) =>
              runMutation(
                () => createStudioNote(user.uid, workspace.id, input),
                `Created "${input.title}"`
              )
            }
            onUpdateNote={(noteId, updates) =>
              runMutation(() => updateStudioNote(noteId, updates))
            }
            onTouchOpened={(noteId) => {
              const unreadForNote = studioGenerationJobs.find(
                (j) => j.status === 'completed' && j.readyUnread && j.resultNoteId === noteId
              );
              if (unreadForNote) {
                markGenerationJobSeen(unreadForNote.id).catch(() => {});
              }
              return touchStudioNoteOpened(noteId);
            }}
            onSaveVersion={(note, next) =>
              runMutation(
                () => saveStudioNoteVersion(user.uid, note, next),
                `Saved snapshot v${(note.version || 1) + 1}`
              )
            }
            onRestoreVersion={(note, snapshot) =>
              runMutation(
                () => restoreStudioNoteVersion(user.uid, note, snapshot),
                `Restored v${snapshot.version}`
              )
            }
            onDeleteNote={(note) =>
              runMutation(
                () => deleteStudioNote(user.uid, note),
                `Deleted "${note.title}"`
              )
            }
            onSaveToLibrary={(note, options) => {
              const linked = note.linkedResourceId
                ? resources.find((r) => r.id === note.linkedResourceId)
                : undefined;
              return runMutation(
                () => saveStudioNoteToLibrary(user.uid, note, linked, options),
                linked
                  ? `Saved v${linked.version + 1} to Notes Library`
                  : `Saved "${note.title}" to Notes Library`
              );
            }}
            onUpdateAiSettings={async (updates) => {
              await runMutation(() => updateUserAiSettings(user.uid, updates));
              setAiSettings((prev) => (prev ? { ...prev, ...updates } : prev));
            }}
            onStartGenerationJob={handleStartGenerationJob}
            onRetryGenerationJob={handleRetryGenerationJob}
            onCancelGenerationJob={handleCancelGenerationJob}
            onOpenGeneratedDraft={handleOpenGeneratedDraft}
            onOpenResource={handleOpenResource}
            onNotify={showToast}
          />
        )}

        {route.page === 'subjectWorkspace' &&
          (workspaceSubject ? (
            <SubjectWorkspaceView
              subject={workspaceSubject}
              subjects={subjects}
              chapters={chapters}
              folders={resourceFolders}
              resources={resources}
              studioNotes={studioNotes}
              assistantThreads={assistantThreads}
              tasks={tasks}
              scheduleEvents={scheduleEvents}
              studySessions={studySessions}
              revisionItems={revisionItems}
              questions={questions}
              collections={questionCollections}
              mistakes={mistakeLogs}
              testRecords={testRecords}
              activeTab={
                (['overview', 'syllabus', 'notes', 'resources', 'practice', 'revision', 'tests', 'analytics'].includes(
                  route.query.tab ?? ''
                )
                  ? route.query.tab
                  : 'overview') as SubjectWorkspaceTab
              }
              onChangeTab={(tab) =>
                navigateRoute('subjectWorkspace', { subject: workspaceSubject.id, tab })
              }
              onNavigateRoute={navigateRoute}
              onBack={handleBack}
              onOpenChapter={handleOpenChapter}
              onStartSession={handleStartSession}
              onStartTaskSession={handleStartTaskSession}
              onOpenQuickAddChapter={(subjectId) =>
                setQuickAddState({ open: true, tab: 'chapter', subjectId })
              }
              onOpenAddResource={handleOpenAddResource}
              onOpenResource={handleOpenResource}
              onUpdateResource={handleUpdateResource}
              onDuplicateResource={handleDuplicateResource}
              onDeleteResource={handleDeleteResource}
              onBulkUpdateResources={handleBulkUpdateResources}
              onBulkDeleteResources={handleBulkDeleteResources}
              onCreateFolder={handleCreateFolder}
              onRenameFolder={handleRenameFolder}
              onDeleteFolder={handleDeleteFolder}
            />
          ) : (
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
              <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                This subject could not be found in the current workspace.
              </p>
              <button
                type="button"
                onClick={() => navigateRoute('subjects')}
                className="px-4 py-2 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl"
              >
                Back to Subjects
              </button>
            </div>
          ))}

        {route.page === 'syllabus' && (
          <SyllabusView
            subjects={subjects}
            sections={sections}
            chapters={chapters}
            selectedSubjectId={selectedSubjectId}
            onSelectSubjectId={(id) =>
              navigateRoute('syllabus', { ...route.query, subject: id === 'all' ? undefined : id })
            }
            initialQuery={route.query}
            onNavigateRoute={navigateRoute}
            onBack={handleBack}
            onOpenChapter={handleOpenChapter}
            onOpenQuickAddChapter={(subjectId) =>
              setQuickAddState({ open: true, tab: 'chapter', subjectId })
            }
            onStartSession={handleStartSession}
            onUpdateChapterStatus={handleUpdateChapterStatus}
            onToggleNotesFlag={(chapter, field, value) =>
              runMutation(() => toggleChapterNotesFlag(chapter, field, value))
            }
            onBulkCreateChapters={(subjectId, sectionId, category, lines, startOrder) =>
              runMutation(
                () =>
                  bulkCreateChapters(
                    user.uid,
                    workspace.id,
                    subjectId,
                    sectionId,
                    category,
                    lines,
                    startOrder
                  ),
                `Added ${lines.length} chapter${lines.length === 1 ? '' : 's'}`
              )
            }
            onImportChaptersCsv={(rows) =>
              runMutation(
                () => importChaptersFromCsv(user.uid, workspace.id, rows, sections, chapters),
                `Imported ${rows.length} chapter${rows.length === 1 ? '' : 's'}`
              )
            }
            onBulkUpdateStatus={handleBulkUpdateStatus}
            onBulkResetAuto={handleBulkResetAuto}
            onBulkUpdateNotes={handleBulkUpdateNotes}
            onBulkArchiveChapters={handleBulkArchiveChapters}
            onBulkDeleteChapters={handleBulkDeleteChapters}
            onToggleArchiveChapter={(chapter, archived) =>
              runMutation(
                () => updateChapterDetails(chapter.id, { archived }),
                archived ? `Archived ${chapter.title}` : `Restored ${chapter.title}`
              )
            }
            onCreateSection={(subjectId, name, description, order) =>
              runMutation(
                () => createSection(user.uid, workspace.id, subjectId, name, description, order),
                `Created unit ${name}`
              ).then(() => undefined)
            }
            onUpdateSection={(sectionId, updates) =>
              runMutation(
                () => updateSection(sectionId, updates),
                updates.archived === true
                  ? 'Unit archived'
                  : updates.archived === false
                  ? 'Unit restored'
                  : 'Unit updated'
              )
            }
            onSwapSections={(a, b) => runMutation(() => swapSectionOrders(a, b))}
            onDeleteSection={(sectionId) =>
              runMutation(() => deleteSection(user.uid, sectionId), 'Unit removed')
            }
            onSwapChapters={(a, b) => runMutation(() => swapChapterOrders(a, b))}
            onDeleteChapter={(chapter) =>
              runMutation(
                () => deleteChapterCascade(user.uid, chapter),
                `Deleted ${chapter.title}`
              )
            }
          />
        )}

        {route.page === 'settings' && (
          <SettingsView
            key={`settings-${authRevision}`}
            workspace={workspace}
            workspaces={workspaces}
            userEmail={user.email ?? ''}
            userDisplayName={userDisplayName}
            linkedProviderIds={user.providerData.map((p) => p.providerId)}
            theme={theme}
            subjects={subjects}
            sections={sections}
            chapters={chapters}
            topics={topics}
            onUpdateWorkspace={(updates) =>
              runMutation(() => updateWorkspace(workspace.id, updates), 'Settings saved')
            }
            onSwitchWorkspace={handleSwitchWorkspace}
            onCreateWorkspace={() => setNewWorkspaceOpen(true)}
            onToggleArchiveWorkspace={handleToggleArchiveWorkspace}
            onUpdateProfileName={(name) =>
              runMutation(async () => {
                await updateUserProfileName(user.uid, name);
                setUserDisplayName(name);
              })
            }
            onChangeTheme={handleChangeTheme}
            onLinkGoogle={handleLinkGoogleProvider}
            onLinkPassword={handleLinkPasswordProvider}
            onSignOut={handleSignOut}
            onNavigate={handleSelectNavSection}
            onBack={handleBack}
            aiSettings={aiSettings}
            onUpdateAiSettings={async (updates) => {
              await runMutation(() => updateUserAiSettings(user.uid, updates), 'AI settings updated');
              setAiSettings((prev) => (prev ? { ...prev, ...updates } : prev));
            }}
            shareInvites={shareInvites}
            shareLinks={shareLinks}
            onCreateShareInvite={handleCreateShareInvite}
            onRevokeShareInvite={handleRevokeShareInvite}
            onApproveShareLink={handleApproveShareLink}
            onDeclineShareLink={handleDeclineShareLink}
            onRemoveShareLink={handleRemoveShareLink}
            onUpdateTeacherShareSubjects={handleUpdateTeacherShareSubjects}
            onOpenShareModal={() => setShareModalOpen(true)}
            onNotify={notifyForSharePanel}
            accentPreset={accentPreset}
            sidebarCollapsed={sidebarCollapsed}
            timerDefaults={timerDefaults}
            notificationPrefs={notificationPrefs}
            checklistTemplates={checklistTemplates}
            revisionSettings={effectiveRevisionSettings}
            onSavePreferences={async (patch) => {
              await runMutation(() => updateUserPreferences(user.uid, patch));
              if (patch.accentPreset) setAccentPreset(patch.accentPreset);
              if (patch.timerDefaults) setTimerDefaults(patch.timerDefaults);
              if (patch.notificationPrefs) setNotificationPrefs(patch.notificationPrefs);
            }}
            onToggleSidebarDefault={async (collapsed) => {
              setSidebarCollapsed(collapsed);
              await runMutation(() => updateSidebarCollapsed(user.uid, collapsed));
            }}
            onSaveChecklistTemplates={async (next) => {
              await runMutation(() => updateUserPreferences(user.uid, { checklistTemplates: next }));
              setChecklistTemplates(next);
            }}
            onApplyTemplateToSubject={async (subjectId, enabledMilestones: MilestoneKey[]) => {
              await runMutation(() => updateSubject(subjectId, { enabledMilestones }));
            }}
            onSaveRevisionSettings={handleSaveRevisionSettings}
            onDownloadFullBackup={handleDownloadFullBackup}
            onRestoreBackup={(summary, onStatus) =>
              restoreBackupToWorkspace(user.uid, workspace.id, summary, subjects, onStatus)
            }
            onClearWorkspaceData={(onStatus) =>
              deleteWorkspaceData(user.uid, workspace.id, onStatus)
            }
            onDeleteAllAccountData={async (onStatus) => {
              clearWorkspaceToken(null);
              const res = await deleteAllUserDataAndAccount(user.uid, onStatus);
              return res;
            }}
          />
        )}

        {route.page === 'integrations' && (
          <IntegrationsView
            uid={user.uid}
            workspace={workspace}
            subjects={subjects}
            chapters={chapters}
            resources={resources}
            tasks={tasks}
            scheduleEvents={scheduleEvents}
            testRecords={testRecords}
            initialTab={(route.query.tab as IntegrationsTab) || 'overview'}
            initialSubjectId={route.query.subject || ''}
            onBuildFullBackupJson={handleBuildFullBackupJson}
            onImportChaptersFromSheet={async (subjectId, rows) => {
              const lines = rows.map((r) => (r.number ? `${r.number}. ${r.title}` : r.title));
              const startOrder = chapters.filter((c) => c.subjectId === subjectId).length;
              return bulkCreateChapters(user.uid, workspace.id, subjectId, '', '', lines, startOrder);
            }}
            onNavigate={handleSelectNavSection}
            onOpenSubject={(sid) => navigateRoute('subjectWorkspace', { subject: sid })}
            onOpenChapter={(cid) => {
              const ch = chapters.find((c) => c.id === cid);
              if (ch) handleOpenChapter(ch);
            }}
            onBack={handleBack}
            onNotify={notifyForSharePanel}
          />
        )}

        {route.page === 'ai' && (
          <AssistantView
            uid={user.uid}
            workspaceId={workspace.id}
            subjects={subjects}
            chapters={chapters}
            topics={topics}
            studioNotes={studioNotes}
            resources={resources}
            threads={assistantThreads}
            aiSettings={aiSettings}
            aiStatus={aiStatus}
            persistenceBlocked={assistantRulesMissing}
            initialSubjectId={route.query.subject ?? ''}
            initialChapterId={route.query.chapter ?? ''}
            initialNoteId={route.query.noteId ?? ''}
            initialResourceId={route.query.resourceId ?? ''}
            initialThreadId={route.query.threadId ?? ''}
            initialMode={
              route.query.mode && VALID_ASSISTANT_MODES.has(route.query.mode as AssistantMode)
                ? (route.query.mode as AssistantMode)
                : 'chat'
            }
            onOpenSubject={(subjectId, tab) =>
              navigateRoute('subjectWorkspace', { subject: subjectId, tab })
            }
            onOpenChapter={handleOpenChapter}
            onOpenStudioNote={(noteId) => navigateRoute('notesStudio', { noteId })}
            onOpenResource={(resourceId) => {
              const found = resources.find((r) => r.id === resourceId);
              if (found) handleOpenResource(found);
            }}
            onOpenSettings={() => navigateRoute('settings')}
            onSaveToStudio={async (params) => {
              await runMutation(async () => {
                const newId = await createStudioNote(user.uid, workspace.id, {
                  subjectId: params.subjectId,
                  chapterId: params.chapterId,
                  title: params.title,
                  content: params.content,
                  notesType: 'custom',
                  status: 'draft',
                  sourcesSummary: params.sourcesSummary,
                  aiProvider: params.providerUsed,
                  aiModel: params.modelUsed,
                  hasAddedExplanations: params.hasAddedExplanations,
                });
                navigateRoute('notesStudio', { noteId: newId });
              }, 'Saved to Notes Studio');
            }}
            onAddChecklistToTopics={async (chapterId, items) => {
              const ch = chapters.find((c) => c.id === chapterId);
              if (!ch) return;
              const existingCount = topics.filter((t) => t.chapterId === chapterId).length;
              await runMutation(async () => {
                for (let i = 0; i < items.length; i += 1) {
                  await createTopic(user.uid, ch, items[i].slice(0, 140), existingCount + i);
                }
              }, `Added ${items.length} topics to ${ch.title}`);
            }}
            onToast={(message, tone) =>
              showToast(tone === 'error' ? 'error' : 'success', message)
            }
          />
        )}

        {route.page === 'tasks' && (
          <TasksView
            uid={user.uid}
            workspace={workspace}
            subjects={subjects}
            chapters={chapters}
            topics={topics}
            tasks={tasks}
            rulesBlocked={planningRulesBlocked}
            initialTaskId={route.query.taskId}
            initialSubjectId={route.query.subject}
            initialChapterId={route.query.chapter}
            onNavigateRoute={navigateRoute}
            onBack={handleBack}
            onOpenChapter={handleOpenChapter}
            onStartTaskSession={handleStartTaskSession}
            onCreateTask={handleCreateTask}
            onUpdateTask={handleUpdateTask}
            onBatchUpdateTaskPositions={handleBatchUpdateTaskPositions}
            onBulkUpdateTasks={handleBulkUpdateTasks}
            onDeleteTask={handleDeleteTask}
            onRestoreTask={handleRestoreTask}
            onBulkDeleteTasks={handleBulkDeleteTasks}
          />
        )}

        {route.page === 'planner' && (
          <DailyPlannerView
            workspace={workspace}
            subjects={subjects}
            chapters={chapters}
            tasks={tasks}
            dailyReviews={dailyReviews}
            scheduleEvents={scheduleEvents}
            studySessions={studySessions}
            rulesBlocked={planningRulesBlocked}
            initialTab={route.query.tab}
            initialDate={route.query.date}
            onNavigateRoute={navigateRoute}
            onBack={handleBack}
            onOpenChapter={handleOpenChapter}
            onStartTaskSession={handleStartTaskSession}
            onCreateTask={handleCreateTask}
            onUpdateTask={handleUpdateTask}
            onSaveDailyReview={handleSaveDailyReview}
          />
        )}

        {route.page === 'revision' && (
          <RevisionEngineView
            workspace={workspace}
            subjects={subjects}
            chapters={chapters}
            topics={topics}
            revisionItems={revisionItems}
            revisionLogs={revisionLogs}
            revisionSettings={effectiveRevisionSettings}
            rulesBlocked={revisionRulesBlocked}
            initialTab={route.query.tab}
            initialSubjectId={route.query.subject}
            initialChapterId={route.query.chapter}
            initialRevisionId={route.query.revisionId}
            onNavigateRoute={navigateRoute}
            onBack={handleBack}
            onOpenChapter={handleOpenChapter}
            onStartFocusTimer={startFocusTimer}
            onSaveSettings={handleSaveRevisionSettings}
            onCreateRevisionItem={(input) =>
              handleCreateRevisionItem(input).then(() => undefined)
            }
            onLogReview={handleLogRevisionReview}
            onRescheduleItem={handleRescheduleRevisionItem}
            onUpdateRevisionItem={handleUpdateRevisionItem}
            onDeleteRevisionItem={handleDeleteRevisionItem}
          />
        )}

        {(route.page === 'timetable' || route.page === 'calendar') && (
          <CalendarTimetableView
            mode={route.page}
            workspace={workspace}
            subjects={subjects}
            chapters={chapters}
            tasks={tasks}
            scheduleEvents={scheduleEvents}
            rulesBlocked={planningRulesBlocked}
            initialDate={route.query.date}
            initialView={route.query.view}
            initialSubjectId={route.query.subject}
            initialChapterId={route.query.chapter}
            initialEventId={route.query.eventId}
            onNavigateRoute={navigateRoute}
            onBack={handleBack}
            onOpenChapter={handleOpenChapter}
            onStartFocusForEvent={(params) =>
              startFocusTimer({
                mode: 'pomodoro',
                presetLabel: `${timerDefaults.focusMinutes} / ${timerDefaults.breakMinutes}`,
                focusMinutes: timerDefaults.focusMinutes,
                breakMinutes: timerDefaults.breakMinutes,
                subjectId: params.subjectId,
                chapterId: params.chapterId,
                taskId: params.taskId,
                title: params.title,
              })
            }
            onCreateEvent={handleCreateScheduleEvent}
            onUpdateEvent={handleUpdateScheduleEvent}
            onDeleteEvent={handleDeleteScheduleEvent}
          />
        )}

        {route.page === 'sessions' && (
          <StudySessionsView
            workspace={workspace}
            subjects={subjects}
            chapters={chapters}
            tasks={tasks}
            sessions={studySessions}
            activeTimer={activeTimer}
            defaultTimerDefaults={timerDefaults}
            rulesBlocked={planningRulesBlocked}
            initialSubjectId={route.query.subject}
            initialChapterId={route.query.chapter}
            initialTaskId={route.query.taskId}
            onNavigateRoute={navigateRoute}
            onBack={handleBack}
            onOpenChapter={handleOpenChapter}
            onStartTimer={startFocusTimer}
            onTogglePause={handleToggleTimerPause}
            onSwitchPhase={handleSwitchTimerPhase}
            onFinishTimer={handleFinishTimer}
            onDiscardTimer={handleDiscardTimer}
            onCreateManualSession={handleCreateManualSession}
            onUpdateSession={handleUpdateStudySession}
            onDeleteSession={handleDeleteStudySession}
          />
        )}

        {route.page === 'questions' && (
          <QuestionBankView
            subjects={subjects}
            chapters={chapters}
            collections={questionCollections}
            questions={questions}
            quizAttempts={quizAttempts}
            initialSubjectId={route.query.subject}
            initialChapterId={route.query.chapter}
            initialCollectionId={route.query.collectionId}
            initialQuestionId={route.query.questionId}
            initialTab={route.query.tab}
            onCreateCollection={(input) =>
              runMutation(() => createQuestionCollection(user.uid, workspace.id, input), 'Created collection').then((id) => id ?? '')
            }
            onUpdateCollection={(id, updates) =>
              runMutation(() => updateQuestionCollection(id, updates), 'Updated collection')
            }
            onDeleteCollection={(id) =>
              runMutation(() => deleteQuestionCollection(id), 'Deleted collection')
            }
            onCreateQuestion={(input) =>
              runMutation(() => createQuestion(user.uid, workspace.id, input), 'Added question').then((id) => id ?? '')
            }
            onUpdateQuestion={(id, updates) =>
              runMutation(() => updateQuestion(id, updates), 'Updated question')
            }
            onDeleteQuestion={(id) =>
              runMutation(() => deleteQuestion(id), 'Deleted question')
            }
            onRecordQuizAttempt={(input) =>
              runMutation(() => recordQuizAttempt(user.uid, workspace.id, input), 'Quiz attempt saved').then((id) => id ?? '')
            }
            onLogMistakeFromQuestion={handleLogMistakeFromQuestion}
            onAddQuestionToRevision={handleAddQuestionToRevision}
            onCreateTaskFromQuestion={handleCreateTaskFromQuestion}
            onOpenChapter={handleOpenChapter}
            onNavigateRoute={navigateRoute}
          />
        )}

        {route.page === 'mistakes' && (
          <MistakeNotebookView
            subjects={subjects}
            chapters={chapters}
            mistakes={mistakeLogs}
            questions={questions}
            tests={testRecords}
            initialSubjectId={route.query.subject}
            initialChapterId={route.query.chapter}
            initialMistakeId={route.query.mistakeId}
            onCreateMistake={(input) =>
              runMutation(() => createMistake(user.uid, workspace.id, input), 'Logged mistake').then((id) => id ?? '')
            }
            onUpdateMistake={(id, updates) =>
              runMutation(() => updateMistake(id, updates), 'Updated mistake')
            }
            onDeleteMistake={(id) =>
              runMutation(() => deleteMistake(id), 'Deleted mistake')
            }
            onLinkRevision={handleLinkMistakeToRevision}
            onLinkTask={handleLinkMistakeToTask}
            onOpenChapter={handleOpenChapter}
            onNavigateRoute={navigateRoute}
          />
        )}

        {route.page === 'tests' && (
          <TestsExamsView
            subjects={subjects}
            chapters={chapters}
            tests={testRecords}
            scheduleEvents={scheduleEvents}
            mistakes={mistakeLogs}
            initialSubjectId={route.query.subject}
            initialTestId={route.query.testId}
            onCreateTest={(input) =>
              runMutation(() => createTestRecord(user.uid, workspace.id, input), 'Added test').then((id) => id ?? '')
            }
            onUpdateTest={(id, updates) =>
              runMutation(() => updateTestRecord(id, updates), 'Updated test')
            }
            onDeleteTest={(id) =>
              runMutation(() => deleteTestRecord(id), 'Deleted test')
            }
            onLogMistakeFromTest={handleLogMistakeFromTest}
            onOpenChapter={handleOpenChapter}
            onNavigateRoute={navigateRoute}
          />
        )}

        {route.page === 'analytics' && workspace && (
          <div className="space-y-5">
            <div className="inline-flex p-1 bg-[#EAE2D3] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl print:hidden">
              <button
                type="button"
                onClick={() => setAnalyticsTab('overview')}
                className={`px-4 py-1.5 text-[13px] font-semibold rounded-lg transition-colors ${
                  analyticsTab === 'overview'
                    ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                    : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsTab('report')}
                className={`px-4 py-1.5 text-[13px] font-semibold rounded-lg transition-colors ${
                  analyticsTab === 'report'
                    ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                    : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                }`}
              >
                Detailed Report &amp; Export
              </button>
            </div>
            {analyticsTab === 'overview' ? (
              <ParentTeacherAnalyticsView
                workspace={workspace}
                workspaces={workspaces}
                subjects={subjects}
                chapters={chapters}
                studySessions={studySessions}
                scheduleEvents={scheduleEvents}
                tasks={tasks}
                activities={activities}
                onSwitchWorkspace={handleSwitchWorkspace}
                onNavigateRoute={navigateRoute}
                onOpenChapter={handleOpenChapter}
                onBack={handleBack}
                onOpenShareModal={() => setShareModalOpen(true)}
                pendingRequestsCount={pendingShareRequestsCount}
              />
            ) : (
              <StudentAnalyticsReport
                workspaceName={workspace.name}
                subjects={subjects}
                chapters={chapters}
                tasks={tasks}
                studySessions={studySessions}
                revisionItems={revisionItems}
                revisionLogs={revisionLogs}
                questions={questions}
                mistakes={mistakeLogs}
                tests={testRecords}
                onOpenChapter={handleOpenChapter}
                onNavigateRoute={navigateRoute}
              />
            )}
          </div>
        )}

        {route.page !== 'home' &&
          route.page !== 'progress' &&
          route.page !== 'notes' &&
          route.page !== 'notesStudio' &&
          route.page !== 'ai' &&
          route.page !== 'tasks' &&
          route.page !== 'planner' &&
          route.page !== 'revision' &&
          route.page !== 'questions' &&
          route.page !== 'mistakes' &&
          route.page !== 'tests' &&
          route.page !== 'timetable' &&
          route.page !== 'calendar' &&
          route.page !== 'sessions' &&
          route.page !== 'analytics' &&
          route.page !== 'activity' &&
          route.page !== 'subjects' &&
          route.page !== 'subjectWorkspace' &&
          route.page !== 'syllabus' &&
          route.page !== 'integrations' &&
          route.page !== 'settings' &&
          route.page !== 'account' &&
          route.page !== 'join' && (
            <StagePlaceholderView
              sectionId={route.page}
              subjects={subjects}
              chapters={chapters}
              onOpenChapter={handleOpenChapter}
              onToggleNotesFlag={(chapter, field, value) =>
                runMutation(() => toggleChapterNotesFlag(chapter, field, value))
              }
              onNavigate={handleSelectNavSection}
              onBack={handleBack}
            />
          )}
      </AppShell>

      <MetricDetailDrawer
        panel={activePanel}
        subjects={subjects}
        sections={sections}
        chapters={chapters}
        topics={topics}
        activities={activities}
        onClose={() => setActivePanel(null)}
        onChangePanel={setActivePanel}
        onNavigateRoute={navigateRoute}
        onOpenChapter={handleOpenChapter}
        onOpenQuickAdd={(tab, subjectId) =>
          setQuickAddState({ open: true, tab, subjectId })
        }
        onStartSession={handleStartSession}
        onUpdateChapterStatus={handleUpdateChapterStatus}
        onToggleNotesFlag={(ch, field, val) =>
          runMutation(() => toggleChapterNotesFlag(ch, field, val))
        }
        onToggleTopic={(topic) =>
          runMutation(() => updateTopic(topic.id, { completed: !topic.completed }))
        }
        onBulkUpdateStatus={handleBulkUpdateStatus}
        onBulkUpdateNotes={handleBulkUpdateNotes}
        onBulkDeleteChapters={handleBulkDeleteChapters}
      />

      <ChapterDetailDrawer
        chapter={openChapter}
        subject={openChapterSubject}
        sections={sections}
        topics={topics}
        onClose={() => setOpenChapterId(null)}
        onUpdateDetails={(chapterId, updates) =>
          runMutation(() => updateChapterDetails(chapterId, updates), 'Chapter saved')
        }
        onToggleMilestone={(ch, subj, key, val) =>
          runMutation(() => toggleChapterMilestone(ch, subj, key, val))
        }
        onToggleGroupMilestones={(ch, subj, keys, val) =>
          runMutation(() => toggleChapterGroupMilestones(ch, subj, keys, val))
        }
        onToggleNotesFlag={(ch, field, val) =>
          runMutation(() => toggleChapterNotesFlag(ch, field, val))
        }
        onUpdateSubject={(subId, updates) =>
          runMutation(() => updateSubject(subId, updates), 'Subject notes availability updated')
        }
        onCreateTopic={(ch, title, order) =>
          runMutation(() => createTopic(user.uid, ch, title, order)).then(() => undefined)
        }
        onUpdateTopic={(topicId, updates) => runMutation(() => updateTopic(topicId, updates))}
        onSwapTopics={(a, b) => runMutation(() => swapTopicOrders(a, b))}
        onDeleteTopic={(topicId) => runMutation(() => deleteTopic(topicId))}
        onDeleteChapter={(ch) =>
          runMutation(() => deleteChapterCascade(user.uid, ch), `Deleted ${ch.title}`)
        }
        onStartSession={handleStartSession}
        onOpenSubjectProgress={(subjectId) =>
          navigateRoute('progress', { subject: subjectId })
        }
        resources={resources}
        onOpenResource={handleOpenResource}
        onOpenAddResource={(ch) =>
          handleOpenAddResource({ subjectId: ch.subjectId, chapterId: ch.id })
        }
        onUpdateResource={handleUpdateResource}
        onOpenNotesLibraryForChapter={(ch) =>
          navigateRoute('notes', {
            tab: 'library',
            subject: ch.subjectId,
            chapter: ch.id,
          })
        }
        studioNotes={studioNotes}
        onOpenStudioForChapter={(ch, noteId) =>
          navigateRoute('notesStudio', {
            subject: ch.subjectId,
            chapter: ch.id,
            noteId,
          })
        }
        onOpenIntegrationsForChapter={(ch, intTab) =>
          navigateRoute('integrations', {
            tab: intTab || 'notebooklm',
            subject: ch.subjectId,
            chapter: ch.id,
          })
        }
        assistantThreads={assistantThreads}
        onOpenAssistantForChapter={(ch, opts) =>
          navigateRoute('ai', {
            subject: ch.subjectId,
            chapter: ch.id,
            mode: opts?.mode,
            threadId: opts?.threadId,
          })
        }
        tasks={tasks}
        scheduleEvents={scheduleEvents}
        studySessions={studySessions}
        revisionItems={revisionItems}
        onQuickCreateTask={async (ch, titleText) => {
          await handleCreateTask({
            title: titleText,
            subjectId: ch.subjectId,
            chapterId: ch.id,
            category: 'study',
            priority: ch.priority || 'Normal',
            plannedDate: getLocalDateKey(),
          });
        }}
        onToggleTaskComplete={handleToggleTaskComplete}
        onOpenTasksForChapter={(ch, taskId) =>
          navigateRoute('tasks', {
            subject: ch.subjectId,
            chapter: ch.id,
            taskId,
          })
        }
        onOpenCalendarForChapter={(ch) =>
          navigateRoute('calendar', {
            subject: ch.subjectId,
            chapter: ch.id,
          })
        }
        onOpenSessionsForChapter={(ch) =>
          navigateRoute('sessions', {
            subject: ch.subjectId,
            chapter: ch.id,
          })
        }
        onAddChapterToRevision={(ch) =>
          handleCreateRevisionItem({
            subjectId: ch.subjectId,
            chapterId: ch.id,
            title: ch.number ? `${ch.number}. ${ch.title}` : ch.title,
            dueDate: getLocalDateKey(),
            intervals: effectiveRevisionSettings.defaultIntervals,
            initialConfidence: ch.confidence || 2,
            importance: ch.importance || 3,
          }).then(() => undefined)
        }
        onOpenRevisionForChapter={(ch, revisionId) =>
          navigateRoute('revision', {
            subject: ch.subjectId,
            chapter: ch.id,
            revisionId,
          })
        }
        questions={questions}
        mistakes={mistakeLogs}
        testRecords={testRecords}
        onOpenQuestionsForChapter={(ch, questionId) =>
          navigateRoute('questions', {
            subject: ch.subjectId,
            chapter: ch.id,
            questionId,
          })
        }
        onOpenMistakesForChapter={(ch, mistakeId) =>
          navigateRoute('mistakes', {
            subject: ch.subjectId,
            chapter: ch.id,
            mistakeId,
          })
        }
        onOpenTestsForChapter={(ch, testId) =>
          navigateRoute('tests', {
            subject: ch.subjectId,
            testId,
          })
        }
      />

      <ResourceFormModal
        open={resourceFormState.open}
        uid={user.uid}
        workspaceId={workspace.id}
        subjects={subjects}
        chapters={chapters}
        topics={topics}
        folders={resourceFolders}
        defaultSubjectId={resourceFormState.subjectId}
        defaultChapterId={resourceFormState.chapterId}
        defaultFolderId={resourceFormState.folderId}
        defaultResourceType={resourceFormState.resourceType}
        onClose={() => setResourceFormState({ open: false })}
        onCreate={(input: CreateResourceInput) =>
          runMutation(
            () => createResource(user.uid, workspace.id, input),
            `Added "${input.title}"`
          ).then(() => undefined)
        }
      />

      <ResourceDetailDrawer
        resource={openResource}
        subjects={subjects}
        chapters={chapters}
        topics={topics}
        folders={resourceFolders}
        versions={openResourceVersions}
        onClose={() => setOpenResourceId(null)}
        onUpdate={(resourceId, updates) =>
          runMutation(() => updateResource(resourceId, updates), 'Resource saved')
        }
        onSaveNewVersion={(resource, next) =>
          runMutation(
            () => saveNewResourceVersion(user.uid, resource, next),
            `Saved version v${(resource.version || 1) + 1}`
          ).then(() => undefined)
        }
        onRestoreVersion={(resource, ver) =>
          runMutation(
            () => restoreResourceVersion(user.uid, resource, ver),
            `Restored v${ver.version} as new latest version`
          ).then(() => undefined)
        }
        onDuplicate={handleDuplicateResource}
        onDelete={handleDeleteResource}
        onOpenChapter={(ch) => {
          setOpenResourceId(null);
          handleOpenChapter(ch);
        }}
      />

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        subjects={subjects}
        chapters={chapters}
        topics={topics}
        tasks={tasks}
        scheduleEvents={scheduleEvents}
        revisionItems={revisionItems}
        studioNotes={studioNotes}
        resources={resources}
        questions={questions}
        mistakes={mistakeLogs}
        testRecords={testRecords}
        onNavigate={handleSelectNavSection}
        onOpenChapter={handleOpenChapter}
        onOpenSubjectInSyllabus={handleOpenSubjectInSyllabus}
        onOpenTask={(tk) =>
          navigateRoute('tasks', {
            subject: tk.subjectId || undefined,
            chapter: tk.chapterId || undefined,
            taskId: tk.id,
          })
        }
        onOpenScheduleEvent={(ev) =>
          navigateRoute('calendar', {
            date: ev.date,
            eventId: ev.id,
            subject: ev.subjectId || undefined,
          })
        }
        onOpenRevisionItem={(rev) =>
          navigateRoute('revision', {
            subject: rev.subjectId || undefined,
            chapter: rev.chapterId || undefined,
            revisionId: rev.id,
          })
        }
        onOpenStudioNote={(note) =>
          navigateRoute('notesStudio', {
            subject: note.subjectId || undefined,
            noteId: note.id,
          })
        }
        onOpenResource={(res) => handleOpenResource(res)}
        onOpenQuestion={(q) =>
          navigateRoute('questions', {
            subject: q.subjectId || undefined,
            chapter: q.chapterId || undefined,
            questionId: q.id,
          })
        }
        onOpenMistake={(m) =>
          navigateRoute('mistakes', {
            subject: m.subjectId || undefined,
            chapter: m.chapterId || undefined,
            mistakeId: m.id,
          })
        }
        onOpenTest={(t) =>
          navigateRoute('tests', {
            subject: t.subjectId || undefined,
            testId: t.id,
          })
        }
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <QuickAddModal
        open={quickAddState.open}
        defaultTab={quickAddState.tab}
        defaultSubjectId={quickAddState.subjectId}
        subjects={subjects}
        sections={sections}
        chapters={chapters}
        chapterCountBySubject={chapterCountBySubject}
        onClose={() => setQuickAddState((prev) => ({ ...prev, open: false }))}
        onAddChapter={(input: CreateChapterInput) =>
          runMutation(
            () => createChapter(user.uid, workspace.id, input),
            `Added ${input.title}`
          ).then(() => undefined)
        }
        onAddSubject={(input: SubjectInput) =>
          runMutation(
            () => createSubject(user.uid, workspace.id, input),
            `Added ${input.name}`
          ).then(() => undefined)
        }
        onAddTask={handleCreateTask}
        onAddQuestion={(input) =>
          runMutation(() => createQuestion(user.uid, workspace.id, input), 'Added question')
        }
        onAddMistake={(input) =>
          runMutation(() => createMistake(user.uid, workspace.id, input), 'Logged mistake')
        }
        onAddTest={(input) =>
          runMutation(() => createTestRecord(user.uid, workspace.id, input), 'Added test')
        }
        onJumpTo={(target) => navigateRoute(target)}
      />

      <StudySessionBar
        timer={activeTimer}
        chapter={sessionChapter}
        subject={sessionSubject}
        task={sessionTask}
        onTogglePause={handleToggleTimerPause}
        onSwitchPhase={handleSwitchTimerPhase}
        onDiscard={handleDiscardTimer}
        onOpenChapter={handleOpenChapter}
        onOpenSessionsPage={() => navigateRoute('sessions')}
        onFinish={() => handleFinishTimer()}
      />

      {newWorkspaceOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[#F5F0E6] dark:bg-[#10100E]">
          <WorkspaceSetup
            defaultStudentName={userDisplayName || user.displayName || ''}
            currentTheme={theme}
            onThemePreview={setTheme}
            onComplete={handleCompleteSetup}
            onSignOut={handleSignOut}
            onCancel={() => setNewWorkspaceOpen(false)}
          />
        </div>
      )}

      <ShareProgressModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        subjects={subjects}
        invites={shareInvites}
        links={shareLinks}
        onCreateInvite={handleCreateShareInvite}
        onRevokeInvite={handleRevokeShareInvite}
        onApproveLink={handleApproveShareLink}
        onDeclineLink={handleDeclineShareLink}
        onRemoveLink={handleRemoveShareLink}
        onUpdateTeacherSubjects={handleUpdateTeacherShareSubjects}
        onNotify={notifyForSharePanel}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GradlyApp />
    </ErrorBoundary>
  );
}
