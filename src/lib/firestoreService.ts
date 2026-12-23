import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ALL_MILESTONE_KEYS,
  type ActivityEvent,
  type Chapter,
  type ChapterDifficulty,
  type ChapterPriority,
  type ChapterStatus,
  createDefaultChecklistLabels,
  createEmptyChecklist,
  type MilestoneKey,
  NOTES_AVAILABILITY_FLAGS,
  type NotesFlagDefinition,
  type NotesFlagKey,
  type Section,
  type StarterSubjectPreset,
  type Subject,
  type ThemePreference,
  type Topic,
  type UserSettings,
  type Workspace,
} from '../types/kmax';
import { calculateChapterProgress, deriveAutoStatus } from './calculations';
import { db, handleFirestoreError, OperationType } from './firebase';

function clip(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function clipTags(tags: string[], maxCount = 15, maxLen = 40): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const t = raw.trim().slice(0, maxLen);
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
    if (out.length >= maxCount) break;
  }
  return out;
}

function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clampDecimal(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  const rounded = Math.round(value * 10) / 10;
  return Math.min(max, Math.max(min, rounded));
}

function sanitizeIdPart(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

// ---------------------------------------------------------------------------
// User Profile & Settings
// ---------------------------------------------------------------------------

export async function ensureUserProfile(user: User): Promise<void> {
  const path = 'users';
  const ref = doc(db, path, user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: clip(user.email ?? '', 254),
        displayName: clip(user.displayName ?? user.email?.split('@')[0] ?? 'Student', 100),
        photoURL: clip(user.photoURL ?? '', 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data();
      const nextEmail = clip(user.email ?? data.email ?? '', 254);
      const nextPhoto = clip(user.photoURL ?? data.photoURL ?? '', 500);
      if (nextEmail !== data.email || nextPhoto !== (data.photoURL ?? '')) {
        await updateDoc(ref, {
          email: nextEmail,
          displayName: clip(data.displayName ?? user.displayName ?? 'Student', 100),
          photoURL: nextPhoto,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${user.uid}`);
  }
}

export async function getOrInitUserSettings(
  uid: string,
  defaultTheme: ThemePreference = 'light',
  initialRole: 'student' | 'viewer' = 'student'
): Promise<UserSettings> {
  const path = 'userSettings';
  const ref = doc(db, path, uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as UserSettings;
      return existing;
    }
    const fresh = {
      ownerId: uid,
      activeWorkspaceId: '',
      theme: defaultTheme,
      sidebarCollapsed: false,
      accountRole: initialRole,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, fresh);
    return {
      ownerId: uid,
      activeWorkspaceId: '',
      theme: defaultTheme,
      sidebarCollapsed: false,
      accountRole: initialRole,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${uid}`);
  }
}

export async function markAccountAsViewer(uid: string): Promise<void> {
  const path = `userSettings/${uid}`;
  try {
    await updateDoc(doc(db, 'userSettings', uid), {
      accountRole: 'viewer',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserTheme(uid: string, theme: ThemePreference): Promise<void> {
  const path = `userSettings/${uid}`;
  try {
    await updateDoc(doc(db, 'userSettings', uid), {
      theme,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSidebarCollapsed(uid: string, sidebarCollapsed: boolean): Promise<void> {
  const path = `userSettings/${uid}`;
  try {
    await updateDoc(doc(db, 'userSettings', uid), {
      sidebarCollapsed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateHomeLayout(
  uid: string,
  layout: { order: string[]; hidden: string[] }
): Promise<void> {
  const path = `userSettings/${uid}`;
  try {
    await updateDoc(doc(db, 'userSettings', uid), {
      homeLayout: {
        order: layout.order.slice(0, 20),
        hidden: layout.hidden.slice(0, 20),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  patch: {
    accentPreset?: 'orange' | 'amber' | 'terracotta' | 'slate';
    timerDefaults?: { focusMinutes: number; breakMinutes: number; autoStartBreak: boolean };
    notificationPrefs?: {
      tasksDue: boolean;
      revisionsDue: boolean;
      upcomingTests: boolean;
      scheduledSessions: boolean;
    };
    checklistTemplates?: { id: string; name: string; enabledMilestones: string[]; description?: string }[];
  }
): Promise<void> {
  const path = `userSettings/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.accentPreset) payload.accentPreset = patch.accentPreset;
    if (patch.timerDefaults) {
      payload.timerDefaults = {
        focusMinutes: Math.min(180, Math.max(5, Math.round(patch.timerDefaults.focusMinutes))),
        breakMinutes: Math.min(60, Math.max(1, Math.round(patch.timerDefaults.breakMinutes))),
        autoStartBreak: Boolean(patch.timerDefaults.autoStartBreak),
      };
    }
    if (patch.notificationPrefs) {
      payload.notificationPrefs = {
        tasksDue: Boolean(patch.notificationPrefs.tasksDue),
        revisionsDue: Boolean(patch.notificationPrefs.revisionsDue),
        upcomingTests: Boolean(patch.notificationPrefs.upcomingTests),
        scheduledSessions: Boolean(patch.notificationPrefs.scheduledSessions),
      };
    }
    if (patch.checklistTemplates) {
      payload.checklistTemplates = patch.checklistTemplates.slice(0, 8).map((t) => ({
        id: clip(t.id, 60),
        name: clip(t.name, 60),
        description: clip(t.description ?? '', 200),
        enabledMilestones: t.enabledMilestones.slice(0, 14),
      }));
    }
    await updateDoc(doc(db, 'userSettings', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function switchActiveWorkspace(uid: string, workspaceId: string): Promise<void> {
  const path = `userSettings/${uid}`;
  try {
    await updateDoc(doc(db, 'userSettings', uid), {
      activeWorkspaceId: workspaceId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserProfileName(uid: string, displayName: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clip(displayName, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Activity Logging (best-effort helper using real user actions)
// ---------------------------------------------------------------------------

export async function logActivity(
  uid: string,
  workspaceId: string,
  action: string,
  entityType: ActivityEvent['entityType'],
  entityTitle: string,
  entityId = ''
): Promise<void> {
  const ref = doc(collection(db, 'activityEvents'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      action: clip(action, 120),
      entityType,
      entityId: sanitizeIdPart(entityId).slice(0, 128),
      entityTitle: clip(entityTitle, 160),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Best-effort logging: never fail or mask a successful primary action.
    console.warn('Activity log skipped:', error);
  }
}

// ---------------------------------------------------------------------------
// Workspace Setup & Updates
// ---------------------------------------------------------------------------

export interface WorkspaceSetupInput {
  name: string;
  studentName: string;
  academicYear: string;
  grade: string;
  board: string;
  examName: string;
  examDate: string;
  studyDays: string[];
  dailyStudyHours: number;
  theme: ThemePreference;
  starterSubjects: StarterSubjectPreset[];
}

export async function createInitialWorkspace(
  uid: string,
  input: WorkspaceSetupInput
): Promise<string> {
  const batch = writeBatch(db);
  const wsRef = doc(collection(db, 'workspaces'));

  const settingsRef = doc(db, 'userSettings', uid);
  const settingsSnap = await getDoc(settingsRef);

  batch.set(wsRef, {
    ownerId: uid,
    name: clip(input.name || `${input.grade} — ${input.academicYear}`, 100),
    studentName: clip(input.studentName, 100),
    academicYear: clip(input.academicYear || '2026–2027', 40),
    grade: clip(input.grade || 'Class 10', 60),
    board: clip(input.board, 100),
    examName: clip(input.examName, 100),
    examDate: clip(input.examDate, 30),
    studyDays: input.studyDays.slice(0, 7),
    dailyStudyHours: clampDecimal(input.dailyStudyHours, 0, 24),
    theme: input.theme,
    setupCompleted: true,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const defaultLabels = createDefaultChecklistLabels();
  const initialSubjects = input.starterSubjects.slice(0, 8);
  const extraSubjects = input.starterSubjects.slice(8);

  initialSubjects.forEach((preset, idx) => {
    const subRef = doc(collection(db, 'subjects'));
    batch.set(subRef, {
      ownerId: uid,
      workspaceId: wsRef.id,
      name: clip(preset.name, 80),
      shortCode: clip(preset.shortCode, 12),
      color: /^#[0-9a-fA-F]{6}$/.test(preset.color) ? preset.color : '#2553C7',
      categories: clipTags(preset.categories, 20, 60),
      checklistLabels: defaultLabels,
      enabledMilestones: [...ALL_MILESTONE_KEYS],
      order: idx,
      enabled: true,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  if (settingsSnap.exists()) {
    batch.update(settingsRef, {
      activeWorkspaceId: wsRef.id,
      theme: input.theme,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(settingsRef, {
      ownerId: uid,
      activeWorkspaceId: wsRef.id,
      theme: input.theme,
      sidebarCollapsed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const eventRef = doc(collection(db, 'activityEvents'));
  batch.set(eventRef, {
    ownerId: uid,
    workspaceId: wsRef.id,
    action: 'Created workspace',
    entityType: 'workspace',
    entityId: wsRef.id,
    entityTitle: clip(input.name || `${input.grade} — ${input.academicYear}`, 160),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    for (let i = 0; i < extraSubjects.length; i += 8) {
      const subBatch = writeBatch(db);
      extraSubjects.slice(i, i + 8).forEach((preset, offset) => {
        const subRef = doc(collection(db, 'subjects'));
        subBatch.set(subRef, {
          ownerId: uid,
          workspaceId: wsRef.id,
          name: clip(preset.name, 80),
          shortCode: clip(preset.shortCode, 12),
          color: /^#[0-9a-fA-F]{6}$/.test(preset.color) ? preset.color : '#2553C7',
          categories: clipTags(preset.categories, 20, 60),
          checklistLabels: defaultLabels,
          enabledMilestones: [...ALL_MILESTONE_KEYS],
          order: 8 + i + offset,
          enabled: true,
          archived: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await subBatch.commit();
    }
    return wsRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${wsRef.id}`);
  }
}

export async function updateWorkspace(
  workspaceId: string,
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
    theme: ThemePreference;
    archived: boolean;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) payload.name = clip(updates.name, 100);
  if (updates.studentName !== undefined) payload.studentName = clip(updates.studentName, 100);
  if (updates.academicYear !== undefined) payload.academicYear = clip(updates.academicYear, 40);
  if (updates.grade !== undefined) payload.grade = clip(updates.grade, 60);
  if (updates.board !== undefined) payload.board = clip(updates.board, 100);
  if (updates.examName !== undefined) payload.examName = clip(updates.examName, 100);
  if (updates.examDate !== undefined) payload.examDate = clip(updates.examDate, 30);
  if (updates.studyDays !== undefined) payload.studyDays = updates.studyDays.slice(0, 7);
  if (updates.dailyStudyHours !== undefined) {
    payload.dailyStudyHours = clampDecimal(updates.dailyStudyHours, 0, 24);
  }
  if (updates.theme !== undefined) payload.theme = updates.theme;
  if (updates.archived !== undefined) payload.archived = updates.archived;

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${workspaceId}`);
  }
}

// ---------------------------------------------------------------------------
// Subjects CRUD
// ---------------------------------------------------------------------------

export interface SubjectInput {
  name: string;
  shortCode: string;
  color: string;
  categories: string[];
  checklistLabels?: Record<MilestoneKey, string>;
  enabledMilestones?: MilestoneKey[];
  order: number;
}

export async function createSubject(
  uid: string,
  workspaceId: string,
  input: SubjectInput
): Promise<string> {
  const ref = doc(collection(db, 'subjects'));
  const enabled =
    input.enabledMilestones && input.enabledMilestones.length > 0
      ? input.enabledMilestones
      : [...ALL_MILESTONE_KEYS];

  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      name: clip(input.name, 80),
      shortCode: clip(input.shortCode, 12),
      color: /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color : '#2553C7',
      categories: clipTags(input.categories, 20, 60),
      checklistLabels: input.checklistLabels ?? createDefaultChecklistLabels(),
      enabledMilestones: enabled,
      order: clampNum(input.order, 0, 10000),
      enabled: true,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, workspaceId, 'Added subject', 'subject', input.name, ref.id);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `subjects/${ref.id}`);
  }
}

export async function updateSubject(
  subjectId: string,
  updates: Partial<{
    name: string;
    shortCode: string;
    color: string;
    categories: string[];
    checklistLabels: Partial<Record<MilestoneKey, string>>;
    notesAvailabilityLabels: NotesFlagDefinition[];
    enabledMilestones: MilestoneKey[];
    order: number;
    enabled: boolean;
    archived: boolean;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) payload.name = clip(updates.name, 80);
  if (updates.shortCode !== undefined) payload.shortCode = clip(updates.shortCode, 12);
  if (updates.color !== undefined) {
    payload.color = /^#[0-9a-fA-F]{6}$/.test(updates.color) ? updates.color : '#2553C7';
  }
  if (updates.categories !== undefined) payload.categories = clipTags(updates.categories, 20, 60);
  if (updates.checklistLabels !== undefined) {
    const cleanLabels: Partial<Record<MilestoneKey, string>> = {};
    for (const k of ALL_MILESTONE_KEYS) {
      const val = updates.checklistLabels[k];
      if (typeof val === 'string') cleanLabels[k] = clip(val, 80);
    }
    payload.checklistLabels = cleanLabels;
  }
  if (updates.notesAvailabilityLabels !== undefined) {
    payload.notesAvailabilityLabels = updates.notesAvailabilityLabels
      .slice(0, 12)
      .map((item) => ({
        key: sanitizeIdPart(item.key).slice(0, 60) || `custom_${Date.now()}`,
        label: clip(item.label, 120) || 'Custom item',
        shortLabel: clip(item.shortLabel, 30) || 'Custom',
        description: clip(item.description, 240),
      }));
  }
  if (updates.enabledMilestones !== undefined) {
    const clean = updates.enabledMilestones.filter((k) => ALL_MILESTONE_KEYS.includes(k));
    payload.enabledMilestones = clean.length > 0 ? clean : [...ALL_MILESTONE_KEYS];
  }
  if (updates.order !== undefined) payload.order = clampNum(updates.order, 0, 10000);
  if (updates.enabled !== undefined) payload.enabled = updates.enabled;
  if (updates.archived !== undefined) payload.archived = updates.archived;

  try {
    await updateDoc(doc(db, 'subjects', subjectId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `subjects/${subjectId}`);
  }
}

export async function swapSubjectOrders(a: Subject, b: Subject): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'subjects', a.id), { order: b.order, updatedAt: serverTimestamp() });
  batch.update(doc(db, 'subjects', b.id), { order: a.order, updatedAt: serverTimestamp() });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'subjects');
  }
}

export async function deleteSubjectCascade(uid: string, subject: Subject): Promise<void> {
  try {
    // Delete associated topics, chapters, sections first
    const [topicsSnap, chaptersSnap, sectionsSnap] = await Promise.all([
      getDocs(query(collection(db, 'topics'), where('ownerId', '==', uid), where('subjectId', '==', subject.id))),
      getDocs(query(collection(db, 'chapters'), where('ownerId', '==', uid), where('subjectId', '==', subject.id))),
      getDocs(query(collection(db, 'sections'), where('ownerId', '==', uid), where('subjectId', '==', subject.id))),
    ]);

    const refs = [
      ...topicsSnap.docs.map((d) => d.ref),
      ...chaptersSnap.docs.map((d) => d.ref),
      ...sectionsSnap.docs.map((d) => d.ref),
      doc(db, 'subjects', subject.id),
    ];

    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      for (const r of refs.slice(i, i + 400)) {
        batch.delete(r);
      }
      await batch.commit();
    }

    await logActivity(uid, subject.workspaceId, 'Deleted subject', 'subject', subject.name, subject.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `subjects/${subject.id}`);
  }
}

// ---------------------------------------------------------------------------
// Sections CRUD
// ---------------------------------------------------------------------------

export async function createSection(
  uid: string,
  workspaceId: string,
  subjectId: string,
  name: string,
  description: string,
  order: number
): Promise<string> {
  const ref = doc(collection(db, 'sections'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      subjectId,
      name: clip(name, 100),
      description: clip(description, 400),
      order: clampNum(order, 0, 10000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `sections/${ref.id}`);
  }
}

export async function updateSection(
  sectionId: string,
  updates: Partial<{ name: string; description: string; order: number; archived: boolean }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) payload.name = clip(updates.name, 100);
  if (updates.description !== undefined) payload.description = clip(updates.description, 400);
  if (updates.order !== undefined) payload.order = clampNum(updates.order, 0, 10000);
  if (updates.archived !== undefined) payload.archived = updates.archived;
  try {
    await updateDoc(doc(db, 'sections', sectionId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sections/${sectionId}`);
  }
}

export async function swapSectionOrders(a: Section, b: Section): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'sections', a.id), { order: b.order, updatedAt: serverTimestamp() });
  batch.update(doc(db, 'sections', b.id), { order: a.order, updatedAt: serverTimestamp() });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'sections');
  }
}

export async function deleteSection(uid: string, sectionId: string): Promise<void> {
  try {
    // Clear sectionId on chapters referencing this section
    const chaptersSnap = await getDocs(
      query(collection(db, 'chapters'), where('ownerId', '==', uid), where('sectionId', '==', sectionId))
    );
    const batch = writeBatch(db);
    for (const d of chaptersSnap.docs) {
      batch.update(d.ref, { sectionId: '', updatedAt: serverTimestamp() });
    }
    batch.delete(doc(db, 'sections', sectionId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `sections/${sectionId}`);
  }
}

// ---------------------------------------------------------------------------
// Chapters CRUD
// ---------------------------------------------------------------------------

export interface CreateChapterInput {
  subjectId: string;
  sectionId?: string;
  category?: string;
  number?: string;
  title: string;
  description?: string;
  difficulty?: ChapterDifficulty;
  priority?: ChapterPriority;
  estimatedMinutes?: number;
  targetDate?: string;
  importance?: number;
  tags?: string[];
  order: number;
}

export async function createChapter(
  uid: string,
  workspaceId: string,
  input: CreateChapterInput
): Promise<string> {
  const ref = doc(collection(db, 'chapters'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      subjectId: input.subjectId,
      sectionId: sanitizeIdPart(input.sectionId ?? ''),
      category: clip(input.category, 60),
      number: clip(input.number, 20),
      title: clip(input.title, 160),
      description: clip(input.description, 1000),
      difficulty: input.difficulty ?? 'Medium',
      priority: input.priority ?? 'Normal',
      estimatedMinutes: clampNum(input.estimatedMinutes ?? 0, 0, 10000),
      actualMinutes: 0,
      targetDate: clip(input.targetDate, 30),
      status: 'Not started',
      statusManualOverride: false,
      confidence: 0,
      importance: clampNum(input.importance ?? 3, 1, 5),
      personalNotes: '',
      tags: clipTags(input.tags ?? [], 15, 40),
      checklist: createEmptyChecklist(),
      softCopyNotes: false,
      hardCopyNotes: false,
      textbookPdfAvailable: false,
      questionBankAvailable: false,
      handwrittenNotesAvailable: false,
      printableVersionAvailable: false,
      archived: false,
      order: clampNum(input.order, 0, 10000),
      lastOpenedAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, workspaceId, 'Added chapter', 'chapter', input.title, ref.id);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `chapters/${ref.id}`);
  }
}

export async function bulkCreateChapters(
  uid: string,
  workspaceId: string,
  subjectId: string,
  sectionId: string,
  category: string,
  lines: string[],
  startOrder: number
): Promise<number> {
  const cleaned = lines
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 100);
  if (cleaned.length === 0) return 0;

  try {
    // Chunk by 8 so each batch stays safely under Firestore's 20-lookup rule limit.
    const RULE_SAFE_BATCH_SIZE = 8;
    for (let i = 0; i < cleaned.length; i += RULE_SAFE_BATCH_SIZE) {
      const batch = writeBatch(db);
      const slice = cleaned.slice(i, i + RULE_SAFE_BATCH_SIZE);
      slice.forEach((line, offset) => {
        const idx = i + offset;
        // Support optional "1. Title" or "Ch 1: Title" prefix parsing
        const match = line.match(/^(?:ch(?:apter)?\.?\s*)?(\d+(?:\.\d+)?)[\s.:)-]+(.+)$/i);
        const num = match ? match[1].slice(0, 20) : String(startOrder + idx + 1);
        const title = match ? match[2].trim() : line;

        const ref = doc(collection(db, 'chapters'));
        batch.set(ref, {
          ownerId: uid,
          workspaceId,
          subjectId,
          sectionId: sanitizeIdPart(sectionId),
          category: clip(category, 60),
          number: num,
          title: clip(title, 160),
          description: '',
          difficulty: 'Medium',
          priority: 'Normal',
          estimatedMinutes: 0,
          actualMinutes: 0,
          targetDate: '',
          status: 'Not started',
          statusManualOverride: false,
          confidence: 0,
          importance: 3,
          personalNotes: '',
          tags: [],
          checklist: createEmptyChecklist(),
          softCopyNotes: false,
          hardCopyNotes: false,
          textbookPdfAvailable: false,
          questionBankAvailable: false,
          handwrittenNotesAvailable: false,
          printableVersionAvailable: false,
          archived: false,
          order: clampNum(startOrder + idx, 0, 10000),
          lastOpenedAt: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }
    await logActivity(
      uid,
      workspaceId,
      `Bulk added ${cleaned.length} chapters`,
      'chapter',
      `${cleaned[0]}${cleaned.length > 1 ? ` +${cleaned.length - 1} more` : ''}`
    );
    return cleaned.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'chapters');
  }
}

export async function updateChapterDetails(
  chapterId: string,
  updates: Partial<{
    sectionId: string;
    category: string;
    number: string;
    title: string;
    description: string;
    difficulty: ChapterDifficulty;
    priority: ChapterPriority;
    estimatedMinutes: number;
    actualMinutes: number;
    targetDate: string;
    status: ChapterStatus;
    statusManualOverride: boolean;
    confidence: number;
    importance: number;
    personalNotes: string;
    tags: string[];
    archived: boolean;
    order: number;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.sectionId !== undefined) payload.sectionId = sanitizeIdPart(updates.sectionId);
  if (updates.category !== undefined) payload.category = clip(updates.category, 60);
  if (updates.number !== undefined) payload.number = clip(updates.number, 20);
  if (updates.title !== undefined) payload.title = clip(updates.title, 160);
  if (updates.description !== undefined) payload.description = clip(updates.description, 1000);
  if (updates.difficulty !== undefined) payload.difficulty = updates.difficulty;
  if (updates.priority !== undefined) payload.priority = updates.priority;
  if (updates.estimatedMinutes !== undefined) {
    payload.estimatedMinutes = clampNum(updates.estimatedMinutes, 0, 10000);
  }
  if (updates.actualMinutes !== undefined) {
    payload.actualMinutes = clampNum(updates.actualMinutes, 0, 100000);
  }
  if (updates.targetDate !== undefined) payload.targetDate = clip(updates.targetDate, 30);
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.statusManualOverride !== undefined) {
    payload.statusManualOverride = updates.statusManualOverride;
  }
  if (updates.confidence !== undefined) payload.confidence = clampNum(updates.confidence, 0, 5);
  if (updates.importance !== undefined) payload.importance = clampNum(updates.importance, 1, 5);
  if (updates.personalNotes !== undefined) {
    payload.personalNotes = (updates.personalNotes ?? '').slice(0, 8000);
  }
  if (updates.tags !== undefined) payload.tags = clipTags(updates.tags, 15, 40);
  if (updates.archived !== undefined) payload.archived = updates.archived;
  if (updates.order !== undefined) payload.order = clampNum(updates.order, 0, 10000);

  try {
    await updateDoc(doc(db, 'chapters', chapterId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chapters/${chapterId}`);
  }
}

export async function toggleChapterMilestone(
  chapter: Chapter,
  subject: Subject | undefined,
  key: MilestoneKey,
  value: boolean
): Promise<void> {
  const nextChecklist: Record<MilestoneKey, boolean> = {
    ...createEmptyChecklist(),
    ...chapter.checklist,
    [key]: value,
  };
  const progress = calculateChapterProgress({ ...chapter, checklist: nextChecklist }, subject);
  const nextStatus = chapter.statusManualOverride ? chapter.status : deriveAutoStatus(progress);

  try {
    await updateDoc(doc(db, 'chapters', chapter.id), {
      checklist: nextChecklist,
      status: nextStatus,
      statusManualOverride: chapter.statusManualOverride,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chapters/${chapter.id}`);
  }
}

export async function toggleChapterGroupMilestones(
  chapter: Chapter,
  subject: Subject | undefined,
  keys: MilestoneKey[],
  value: boolean
): Promise<void> {
  const nextChecklist: Record<MilestoneKey, boolean> = {
    ...createEmptyChecklist(),
    ...chapter.checklist,
  };
  for (const k of keys) {
    nextChecklist[k] = value;
  }
  const progress = calculateChapterProgress({ ...chapter, checklist: nextChecklist }, subject);
  const nextStatus = chapter.statusManualOverride ? chapter.status : deriveAutoStatus(progress);

  try {
    await updateDoc(doc(db, 'chapters', chapter.id), {
      checklist: nextChecklist,
      status: nextStatus,
      statusManualOverride: chapter.statusManualOverride,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chapters/${chapter.id}`);
  }
}

const STANDARD_NOTES_FLAG_KEYS = new Set<string>([
  'softCopyNotes',
  'hardCopyNotes',
  'textbookPdfAvailable',
  'questionBankAvailable',
  'handwrittenNotesAvailable',
  'printableVersionAvailable',
]);

export async function toggleChapterNotesFlag(
  chapter: Chapter,
  field: NotesFlagKey | string,
  value: boolean
): Promise<void> {
  try {
    if (STANDARD_NOTES_FLAG_KEYS.has(field)) {
      await updateDoc(doc(db, 'chapters', chapter.id), {
        [field]: value,
        updatedAt: serverTimestamp(),
      });
    } else {
      const safeKey = sanitizeIdPart(field).slice(0, 60);
      if (!safeKey) return;
      const nextCustom: Record<string, boolean> = {
        ...(chapter.customNotesFlags ?? {}),
        [safeKey]: value,
      };
      await updateDoc(doc(db, 'chapters', chapter.id), {
        customNotesFlags: nextCustom,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chapters/${chapter.id}`);
  }
}

export async function touchChapterOpened(chapterId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'chapters', chapterId), {
      lastOpenedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chapters/${chapterId}`);
  }
}

export async function swapChapterOrders(a: Chapter, b: Chapter): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'chapters', a.id), { order: b.order, updatedAt: serverTimestamp() });
  batch.update(doc(db, 'chapters', b.id), { order: a.order, updatedAt: serverTimestamp() });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'chapters');
  }
}

export async function deleteChapterCascade(uid: string, chapter: Chapter): Promise<void> {
  try {
    const topicsSnap = await getDocs(
      query(collection(db, 'topics'), where('ownerId', '==', uid), where('chapterId', '==', chapter.id))
    );
    const batch = writeBatch(db);
    for (const d of topicsSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'chapters', chapter.id));
    await batch.commit();
    await logActivity(uid, chapter.workspaceId, 'Deleted chapter', 'chapter', chapter.title, chapter.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `chapters/${chapter.id}`);
  }
}

// ---------------------------------------------------------------------------
// Topics CRUD
// ---------------------------------------------------------------------------

export async function createTopic(
  uid: string,
  chapter: Chapter,
  title: string,
  order: number
): Promise<string> {
  const ref = doc(collection(db, 'topics'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId: chapter.workspaceId,
      subjectId: chapter.subjectId,
      chapterId: chapter.id,
      title: clip(title, 160),
      completed: false,
      archived: false,
      order: clampNum(order, 0, 10000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `topics/${ref.id}`);
  }
}

export async function updateTopic(
  topicId: string,
  updates: Partial<{ title: string; completed: boolean; archived: boolean; order: number }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) payload.title = clip(updates.title, 160);
  if (updates.completed !== undefined) payload.completed = updates.completed;
  if (updates.archived !== undefined) payload.archived = updates.archived;
  if (updates.order !== undefined) payload.order = clampNum(updates.order, 0, 10000);
  try {
    await updateDoc(doc(db, 'topics', topicId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `topics/${topicId}`);
  }
}

export async function swapTopicOrders(a: Topic, b: Topic): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'topics', a.id), { order: b.order, updatedAt: serverTimestamp() });
  batch.update(doc(db, 'topics', b.id), { order: a.order, updatedAt: serverTimestamp() });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'topics');
  }
}

export async function deleteTopic(topicId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'topics', topicId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `topics/${topicId}`);
  }
}

// ---------------------------------------------------------------------------
// Bulk Chapter & Study Session Operations
// ---------------------------------------------------------------------------

export async function bulkUpdateChaptersStatus(
  uid: string,
  workspaceId: string,
  chapters: Chapter[],
  status: ChapterStatus
): Promise<number> {
  if (chapters.length === 0) return 0;
  try {
    for (let i = 0; i < chapters.length; i += 400) {
      const batch = writeBatch(db);
      for (const ch of chapters.slice(i, i + 400)) {
        batch.update(doc(db, 'chapters', ch.id), {
          status,
          statusManualOverride: true,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    await logActivity(
      uid,
      workspaceId,
      `Set ${chapters.length} chapter${chapters.length === 1 ? '' : 's'} to ${status}`,
      'chapter',
      chapters.length === 1 ? chapters[0].title : `${chapters.length} chapters`
    );
    return chapters.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'chapters');
  }
}

export async function bulkResetChaptersAutoStatus(
  uid: string,
  workspaceId: string,
  chapters: Chapter[],
  subjectMap: Map<string, Subject>
): Promise<number> {
  if (chapters.length === 0) return 0;
  try {
    for (let i = 0; i < chapters.length; i += 400) {
      const batch = writeBatch(db);
      for (const ch of chapters.slice(i, i + 400)) {
        const progress = calculateChapterProgress(ch, subjectMap.get(ch.subjectId));
        batch.update(doc(db, 'chapters', ch.id), {
          status: deriveAutoStatus(progress),
          statusManualOverride: false,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    await logActivity(
      uid,
      workspaceId,
      `Reset ${chapters.length} chapter${chapters.length === 1 ? '' : 's'} to auto status`,
      'chapter',
      chapters.length === 1 ? chapters[0].title : `${chapters.length} chapters`
    );
    return chapters.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'chapters');
  }
}

export async function bulkUpdateChaptersNotes(
  uid: string,
  workspaceId: string,
  chapters: Chapter[],
  field: NotesFlagKey | 'both',
  value: boolean
): Promise<number> {
  if (chapters.length === 0) return 0;
  try {
    for (let i = 0; i < chapters.length; i += 400) {
      const batch = writeBatch(db);
      for (const ch of chapters.slice(i, i + 400)) {
        const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (field === 'both') {
          payload.softCopyNotes = value;
          payload.hardCopyNotes = value;
        } else {
          payload[field] = value;
        }
        batch.update(doc(db, 'chapters', ch.id), payload);
      }
      await batch.commit();
    }
    const label =
      field === 'both'
        ? 'soft & hard notes'
        : NOTES_AVAILABILITY_FLAGS.find((f) => f.key === field)?.label.toLowerCase() ?? field;
    await logActivity(
      uid,
      workspaceId,
      `${value ? 'Marked' : 'Cleared'} ${label}`,
      'chapter',
      chapters.length === 1 ? chapters[0].title : `${chapters.length} chapters`
    );
    return chapters.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'chapters');
  }
}

export async function bulkArchiveChapters(
  uid: string,
  workspaceId: string,
  chapters: Chapter[],
  archived: boolean
): Promise<number> {
  if (chapters.length === 0) return 0;
  try {
    for (let i = 0; i < chapters.length; i += 400) {
      const batch = writeBatch(db);
      for (const ch of chapters.slice(i, i + 400)) {
        batch.update(doc(db, 'chapters', ch.id), {
          archived,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    await logActivity(
      uid,
      workspaceId,
      `${archived ? 'Archived' : 'Restored'} ${chapters.length} chapter${chapters.length === 1 ? '' : 's'}`,
      'chapter',
      chapters.length === 1 ? chapters[0].title : `${chapters.length} chapters`
    );
    return chapters.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'chapters');
  }
}

export async function bulkDeleteChapters(
  uid: string,
  workspaceId: string,
  chapters: Chapter[]
): Promise<number> {
  if (chapters.length === 0) return 0;
  try {
    const chapterIds = new Set(chapters.map((c) => c.id));
    const topicsSnap = await getDocs(
      query(
        collection(db, 'topics'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', workspaceId)
      )
    );
    const refs = [
      ...topicsSnap.docs
        .filter((d) => chapterIds.has((d.data() as { chapterId?: string }).chapterId ?? ''))
        .map((d) => d.ref),
      ...chapters.map((c) => doc(db, 'chapters', c.id)),
    ];
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      for (const r of refs.slice(i, i + 400)) {
        batch.delete(r);
      }
      await batch.commit();
    }
    await logActivity(
      uid,
      workspaceId,
      `Deleted ${chapters.length} chapter${chapters.length === 1 ? '' : 's'}`,
      'chapter',
      chapters.length === 1 ? chapters[0].title : `${chapters.length} chapters`
    );
    return chapters.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'chapters');
  }
}

export async function bulkToggleTopicsCompleted(
  topics: Topic[],
  completed: boolean
): Promise<number> {
  if (topics.length === 0) return 0;
  try {
    for (let i = 0; i < topics.length; i += 400) {
      const batch = writeBatch(db);
      for (const t of topics.slice(i, i + 400)) {
        batch.update(doc(db, 'topics', t.id), {
          completed,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return topics.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'topics');
  }
}

export async function logStudySession(
  uid: string,
  workspaceId: string,
  chapter: Chapter,
  minutes: number
): Promise<void> {
  const added = clampNum(minutes, 1, 1440);
  const nextActual = clampNum((chapter.actualMinutes ?? 0) + added, 0, 100000);
  const nextStatus =
    chapter.status === 'Not started' && !chapter.statusManualOverride
      ? 'In progress'
      : chapter.status;

  try {
    await updateDoc(doc(db, 'chapters', chapter.id), {
      actualMinutes: nextActual,
      status: nextStatus,
      lastOpenedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(
      uid,
      workspaceId,
      `Studied ${added}m`,
      'chapter',
      chapter.title,
      chapter.id
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chapters/${chapter.id}`);
  }
}

export interface CsvChapterImportRow {
  subjectName: string;
  subjectId: string;
  unitName: string;
  category: string;
  number: string;
  title: string;
  difficulty: ChapterDifficulty;
  priority: ChapterPriority;
  estimatedMinutes: number;
  targetDate: string;
  importance: number;
  tags: string[];
  description: string;
}

export async function importChaptersFromCsv(
  uid: string,
  workspaceId: string,
  rows: CsvChapterImportRow[],
  existingSections: Section[],
  existingChapters: Chapter[]
): Promise<{ imported: number; createdUnits: number }> {
  if (rows.length === 0) return { imported: 0, createdUnits: 0 };
  const sectionLookup = new Map<string, string>();
  const sectionOrderBySubject = new Map<string, number>();
  for (const s of existingSections) {
    sectionLookup.set(`${s.subjectId}::${s.name.trim().toLowerCase()}`, s.id);
    sectionOrderBySubject.set(
      s.subjectId,
      Math.max(sectionOrderBySubject.get(s.subjectId) ?? 0, s.order + 1)
    );
  }
  const chapterOrderBySubject = new Map<string, number>();
  for (const c of existingChapters) {
    chapterOrderBySubject.set(
      c.subjectId,
      Math.max(chapterOrderBySubject.get(c.subjectId) ?? 0, c.order + 1)
    );
  }

  let createdUnits = 0;
  try {
    // First create any missing units/sections
    const missingUnits = new Map<string, { subjectId: string; name: string }>();
    for (const row of rows) {
      const unitClean = clip(row.unitName, 100);
      if (!unitClean) continue;
      const key = `${row.subjectId}::${unitClean.toLowerCase()}`;
      if (!sectionLookup.has(key) && !missingUnits.has(key)) {
        missingUnits.set(key, { subjectId: row.subjectId, name: unitClean });
      }
    }

    // Chunk by 8 so each batch stays safely under Firestore's 20-lookup rule limit.
    const RULE_SAFE_BATCH_SIZE = 8;

    if (missingUnits.size > 0) {
      const unitEntries = Array.from(missingUnits.entries());
      for (let i = 0; i < unitEntries.length; i += RULE_SAFE_BATCH_SIZE) {
        const unitBatch = writeBatch(db);
        for (const [key, unitInfo] of unitEntries.slice(i, i + RULE_SAFE_BATCH_SIZE)) {
          const ref = doc(collection(db, 'sections'));
          const nextOrd = sectionOrderBySubject.get(unitInfo.subjectId) ?? 0;
          sectionOrderBySubject.set(unitInfo.subjectId, nextOrd + 1);
          unitBatch.set(ref, {
            ownerId: uid,
            workspaceId,
            subjectId: unitInfo.subjectId,
            name: unitInfo.name,
            description: '',
            order: clampNum(nextOrd, 0, 10000),
            archived: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          sectionLookup.set(key, ref.id);
          createdUnits += 1;
        }
        await unitBatch.commit();
      }
    }

    // Create chapters in rule-safe chunks of 8
    for (let i = 0; i < rows.length; i += RULE_SAFE_BATCH_SIZE) {
      const batch = writeBatch(db);
      for (const row of rows.slice(i, i + RULE_SAFE_BATCH_SIZE)) {
        const unitClean = clip(row.unitName, 100);
        const sectionId = unitClean
          ? sectionLookup.get(`${row.subjectId}::${unitClean.toLowerCase()}`) ?? ''
          : '';
        const nextOrder = chapterOrderBySubject.get(row.subjectId) ?? 0;
        chapterOrderBySubject.set(row.subjectId, nextOrder + 1);
        const ref = doc(collection(db, 'chapters'));
        batch.set(ref, {
          ownerId: uid,
          workspaceId,
          subjectId: row.subjectId,
          sectionId,
          category: clip(row.category, 60),
          number: clip(row.number, 20),
          title: clip(row.title, 160),
          description: clip(row.description, 1000),
          difficulty: row.difficulty,
          priority: row.priority,
          estimatedMinutes: clampNum(row.estimatedMinutes, 0, 10000),
          actualMinutes: 0,
          targetDate: clip(row.targetDate, 30),
          status: 'Not started',
          statusManualOverride: false,
          confidence: 0,
          importance: clampNum(row.importance, 1, 5),
          personalNotes: '',
          tags: clipTags(row.tags, 15, 40),
          checklist: createEmptyChecklist(),
          softCopyNotes: false,
          hardCopyNotes: false,
          textbookPdfAvailable: false,
          questionBankAvailable: false,
          handwrittenNotesAvailable: false,
          printableVersionAvailable: false,
          archived: false,
          order: clampNum(nextOrder, 0, 10000),
          lastOpenedAt: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    await logActivity(
      uid,
      workspaceId,
      `Imported ${rows.length} chapter${rows.length === 1 ? '' : 's'} via CSV`,
      'chapter',
      createdUnits > 0
        ? `${rows.length} chapters, ${createdUnits} new unit${createdUnits === 1 ? '' : 's'}`
        : `${rows.length} chapters`
    );

    return { imported: rows.length, createdUnits };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'chapters');
  }
}

// ---------------------------------------------------------------------------
// JSON Backup Export
// ---------------------------------------------------------------------------

export function buildWorkspaceBackupJson(data: {
  workspace: Workspace;
  subjects: Subject[];
  sections: Section[];
  chapters: Chapter[];
  topics: Topic[];
}): string {
  return JSON.stringify(
    {
      schema: 'gradly-workspace-backup',
      exportedAt: new Date().toISOString(),
      workspace: data.workspace,
      subjects: data.subjects,
      sections: data.sections,
      chapters: data.chapters,
      topics: data.topics,
    },
    null,
    2
  );
}
