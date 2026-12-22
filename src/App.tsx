/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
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
  ActivityEvent,
  Chapter,
  ChapterStatus,
  NavSectionId,
  NotesFlagKey,
  ResourceFolder,
  ResourceRecord,
  ResourceType,
  ResourceVersion,
  Section,
  Subject,
  ThemePreference,
  Topic,
  Workspace,
} from './types/kmax';
import {
  auth,
  db,
  getUserFriendlyErrorMessage,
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
  logStudySession,
  swapChapterOrders,
  swapSectionOrders,
  swapSubjectOrders,
  swapTopicOrders,
  switchActiveWorkspace,
  toggleChapterMilestone,
  toggleChapterNotesFlag,
  touchChapterOpened,
  updateChapterDetails,
  updateSection,
  updateSidebarCollapsed,
  updateSubject,
  updateTopic,
  updateUserProfileName,
  updateUserTheme,
  updateWorkspace,
  type CreateChapterInput,
  type SubjectInput,
  type WorkspaceSetupInput,
} from './lib/firestoreService';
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
import { AuthGate } from './components/AuthGate';
import { ChapterDetailDrawer } from './components/ChapterDetailDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { GradlyLogo } from './components/GradlyLogo';
import { HomeDashboard } from './components/HomeDashboard';
import { MetricDetailDrawer } from './components/MetricDetailDrawer';
import { NotesTrackerView } from './components/NotesTrackerView';
import { OverallProgressView } from './components/OverallProgressView';
import { QuickAddModal } from './components/QuickAddModal';
import { ResourceDetailDrawer } from './components/ResourceDetailDrawer';
import { ResourceFormModal } from './components/ResourceFormModal';
import { SettingsView } from './components/SettingsView';
import { StagePlaceholderView } from './components/StagePlaceholderView';
import { type ActiveStudySession, StudySessionBar } from './components/StudySessionBar';
import { SubjectsView } from './components/SubjectsView';
import { SubjectWorkspaceView } from './components/SubjectWorkspaceView';
import { SyllabusView } from './components/SyllabusView';
import { Toast, type ToastMessage } from './components/Toast';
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
  const [authError, setAuthError] = useState<string | null>(null);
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
  const [activities, setActivities] = useState<ActivityEvent[]>([]);

  // Hash-based URL router with deterministic in-app history stack
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute(window.location.hash));
  const routeRef = useRef<AppRoute>(route);
  const historyStackRef = useRef<AppRoute[]>([]);
  const ignoringHashChangeRef = useRef(false);

  const [openChapterId, setOpenChapterId] = useState<string | null>(null);
  const [openResourceId, setOpenResourceId] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<MetricPanelId | null>(null);
  const [studySession, setStudySession] = useState<ActiveStudySession | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAddState, setQuickAddState] = useState<{
    open: boolean;
    tab: 'chapter' | 'subject';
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

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3500);
  }, []);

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

  // Global keyboard shortcut Cmd/Ctrl+K for search
  useEffect(() => {
    if (!user || !workspace) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [user, workspace]);

  // Startup Firestore connectivity check
  useEffect(() => {
    testConnection().then((res) => {
      if (res.offline) setOfflineWarning(true);
    });
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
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
        setActivities([]);
        setOpenChapterId(null);
        setOpenResourceId(null);
        setActivePanel(null);
        setStudySession(null);
        return;
      }

      setBootstrapping(true);
      try {
        await ensureUserProfile(nextUser);
        const settings = await getOrInitUserSettings(nextUser.uid, theme);
        setUserDisplayName(nextUser.displayName ?? '');
        if (settings.theme) setTheme(settings.theme);
        if (typeof settings.sidebarCollapsed === 'boolean') {
          setSidebarCollapsed(settings.sidebarCollapsed);
        }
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
    });
    return unsub;
  }, []);

  // Subscribe to active workspaces owned by user
  const uid = user?.uid ?? '';
  useEffect(() => {
    if (!authReady || !uid) return;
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
  }, [authReady, uid, activeWorkspaceId, reportListenerError]);

  const wsId = workspace?.id ?? '';

  // Subscribe to workspace-scoped collections
  useEffect(() => {
    if (!authReady || !uid || !wsId) {
      setSubjects([]);
      setSections([]);
      setChapters([]);
      setTopics([]);
      setResourceFolders([]);
      setResources([]);
      setResourceVersions([]);
      setActivities([]);
      return;
    }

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

    return () => {
      unsubSubjects();
      unsubSections();
      unsubChapters();
      unsubTopics();
      unsubFolders();
      unsubResources();
      unsubResourceVersions();
      unsubActivity();
    };
  }, [authReady, uid, wsId, reportListenerError]);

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

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google sign-in could not be completed.';
      setAuthError(msg);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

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
      setStudySession(null);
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
        setStudySession(null);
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

  const handleStartSession = useCallback(
    (ch: Chapter) => {
      setStudySession({
        chapterId: ch.id,
        startedAt: Date.now(),
        accumulatedMs: 0,
        paused: false,
      });
      touchChapterOpened(ch.id).catch(() => {});
      showToast('success', `Started session: ${ch.title}`);
    },
    [showToast]
  );

  const handleToggleSessionPause = useCallback(() => {
    setStudySession((prev) => {
      if (!prev) return null;
      if (prev.paused) {
        return { ...prev, paused: false, startedAt: Date.now() };
      }
      return {
        ...prev,
        paused: true,
        accumulatedMs: prev.accumulatedMs + Math.max(0, Date.now() - prev.startedAt),
      };
    });
  }, []);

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
    () => (studySession ? chapters.find((c) => c.id === studySession.chapterId) ?? null : null),
    [studySession, chapters]
  );

  const sessionSubject = useMemo(
    () => (sessionChapter ? subjectMap.get(sessionChapter.subjectId) : undefined),
    [sessionChapter, subjectMap]
  );

  // Signal the pre-bundle HTML launch loader as soon as auth & initial workspace state settle.
  const appIsReady = authReady && (!user || (!bootstrapping && workspaceLoaded));
  useEffect(() => {
    if (appIsReady) {
      window.__gradlyAppReady?.();
    }
  }, [appIsReady]);

  // Loading state
  if (!appIsReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F0E6] dark:bg-[#10100E] text-[#665F54] dark:text-[#A9A193]">
        <div className="flex flex-col items-center gap-3 text-center">
          <GradlyLogo heightClass="h-9" />
          <p className="text-[15px]">Loading your study workspace…</p>
        </div>
      </div>
    );
  }

  // Unauthenticated gate
  if (!user) {
    return (
      <AuthGate
        onSignIn={handleSignIn}
        error={authError}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />
    );
  }

  // First-launch setup wizard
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
      : route.page === 'sessions'
      ? 'Study Sessions'
      : route.page === 'mistakes'
      ? 'Mistake Notebook'
      : undefined;

  return (
    <>
      {offlineWarning && (
        <div className="bg-[#292723] border-b border-[#FF6A00] px-4 py-2 text-[13px] text-[#F5F0E6] text-center">
          Unable to reach Firestore right now. Check your internet connection or Firebase configuration.
        </div>
      )}

      <AppShell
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
      >
        {route.page === 'home' && (
          <HomeDashboard
            workspace={workspace}
            userDisplayName={userDisplayName || user.displayName || ''}
            subjects={subjects}
            chapters={chapters}
            resources={resources}
            activities={activities}
            onOpenPanel={setActivePanel}
            onNavigateRoute={navigateRoute}
            onOpenQuickAdd={(tab = 'chapter', subjectId) =>
              setQuickAddState({ open: true, tab, subjectId })
            }
            onOpenChapter={handleOpenChapter}
            onStartSession={handleStartSession}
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

        {route.page === 'subjectWorkspace' &&
          (workspaceSubject ? (
            <SubjectWorkspaceView
              subject={workspaceSubject}
              subjects={subjects}
              chapters={chapters}
              folders={resourceFolders}
              resources={resources}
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
            workspace={workspace}
            workspaces={workspaces}
            userEmail={user.email ?? ''}
            userDisplayName={userDisplayName}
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
            onSignOut={handleSignOut}
            onNavigate={handleSelectNavSection}
            onBack={handleBack}
          />
        )}

        {route.page !== 'home' &&
          route.page !== 'progress' &&
          route.page !== 'notes' &&
          route.page !== 'activity' &&
          route.page !== 'subjects' &&
          route.page !== 'subjectWorkspace' &&
          route.page !== 'syllabus' &&
          route.page !== 'settings' && (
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
        onToggleNotesFlag={(ch, field, val) =>
          runMutation(() => toggleChapterNotesFlag(ch, field, val))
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
        onNavigate={handleSelectNavSection}
        onOpenChapter={handleOpenChapter}
        onOpenSubjectInSyllabus={handleOpenSubjectInSyllabus}
      />

      <QuickAddModal
        open={quickAddState.open}
        defaultTab={quickAddState.tab}
        defaultSubjectId={quickAddState.subjectId}
        subjects={subjects}
        sections={sections}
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
      />

      <StudySessionBar
        session={studySession}
        chapter={sessionChapter}
        subject={sessionSubject}
        onTogglePause={handleToggleSessionPause}
        onDiscard={() => setStudySession(null)}
        onOpenChapter={handleOpenChapter}
        onFinish={async (elapsedMinutes) => {
          if (!sessionChapter) return;
          await runMutation(
            () => logStudySession(user.uid, workspace.id, sessionChapter, elapsedMinutes),
            `Saved ${elapsedMinutes}m study session`
          );
          setStudySession(null);
        }}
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
