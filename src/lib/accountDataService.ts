import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { deleteUser } from 'firebase/auth';
import { auth, db, extractFirebaseErrorCode, handleFirestoreError, OperationType } from './firebase';
import {
  ALL_MILESTONE_KEYS,
  type Chapter,
  type ResourceFolder,
  type ResourceRecord,
  type Section,
  type Subject,
  type Topic,
  type UserSettings,
  type Workspace,
} from '../types/kmax';
import type { StudioNoteRecord } from '../types/notesStudio';
import type { DailyReviewRecord, ScheduleEventRecord, StudySessionRecord, StudyTaskRecord } from '../types/planning';
import type { RevisionItemRecord, RevisionLogRecord, RevisionSettingsRecord } from '../types/revision';
import type { MistakeRecord, QuestionCollection, QuestionRecord, QuizAttemptRecord, TestRecord } from '../types/assessment';
import { isSafeHttpUrl } from './workspaceGoogleService';

const MAX_ITEMS_PER_COLLECTION = 400;

function stripFirestoreMeta<T extends object>(record: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === 'createdAt' || key === 'updatedAt') continue;
    if (value === undefined) continue;
    out[key] = value;
  }
  return out;
}

function safeStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function safeNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function safeBool(val: unknown, fallback = false): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function safeStrArray(val: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export interface FullBackupPayload {
  schema: 'gradly-full-backup';
  version: 2;
  exportedAt: string;
  workspace: Record<string, unknown>;
  preferences: {
    theme?: string;
    accentPreset?: string;
    timerDefaults?: UserSettings['timerDefaults'];
    notificationPrefs?: UserSettings['notificationPrefs'];
    checklistTemplates?: UserSettings['checklistTemplates'];
  };
  subjects: Record<string, unknown>[];
  sections: Record<string, unknown>[];
  chapters: Record<string, unknown>[];
  topics: Record<string, unknown>[];
  resourceFolders: Record<string, unknown>[];
  resources: Record<string, unknown>[];
  studioNotes: Record<string, unknown>[];
  studyTasks: Record<string, unknown>[];
  dailyReviews: Record<string, unknown>[];
  scheduleEvents: Record<string, unknown>[];
  studySessions: Record<string, unknown>[];
  revisionSettings: Record<string, unknown> | null;
  revisionItems: Record<string, unknown>[];
  revisionLogs: Record<string, unknown>[];
  questionCollections: Record<string, unknown>[];
  questions: Record<string, unknown>[];
  quizAttempts: Record<string, unknown>[];
  mistakeLogs: Record<string, unknown>[];
  testRecords: Record<string, unknown>[];
}

export function buildFullBackupJson(data: {
  workspace: Workspace;
  userSettings?: UserSettings | null;
  subjects: Subject[];
  sections: Section[];
  chapters: Chapter[];
  topics: Topic[];
  resourceFolders: ResourceFolder[];
  resources: ResourceRecord[];
  studioNotes: StudioNoteRecord[];
  tasks: StudyTaskRecord[];
  dailyReviews: DailyReviewRecord[];
  scheduleEvents: ScheduleEventRecord[];
  studySessions: StudySessionRecord[];
  revisionSettings: RevisionSettingsRecord | null;
  revisionItems: RevisionItemRecord[];
  revisionLogs: RevisionLogRecord[];
  questionCollections: QuestionCollection[];
  questions: QuestionRecord[];
  quizAttempts: QuizAttemptRecord[];
  mistakeLogs: MistakeRecord[];
  testRecords: TestRecord[];
}): string {
  const payload: FullBackupPayload = {
    schema: 'gradly-full-backup',
    version: 2,
    exportedAt: new Date().toISOString(),
    workspace: stripFirestoreMeta(data.workspace),
    preferences: {
      theme: data.userSettings?.theme,
      accentPreset: data.userSettings?.accentPreset,
      timerDefaults: data.userSettings?.timerDefaults,
      notificationPrefs: data.userSettings?.notificationPrefs,
      checklistTemplates: data.userSettings?.checklistTemplates,
    },
    subjects: data.subjects.map(stripFirestoreMeta),
    sections: data.sections.map(stripFirestoreMeta),
    chapters: data.chapters.map(stripFirestoreMeta),
    topics: data.topics.map(stripFirestoreMeta),
    resourceFolders: data.resourceFolders.map(stripFirestoreMeta),
    resources: data.resources.map(stripFirestoreMeta),
    studioNotes: data.studioNotes.map(stripFirestoreMeta),
    studyTasks: data.tasks.map(stripFirestoreMeta),
    dailyReviews: data.dailyReviews.map(stripFirestoreMeta),
    scheduleEvents: data.scheduleEvents.map(stripFirestoreMeta),
    studySessions: data.studySessions.map(stripFirestoreMeta),
    revisionSettings: data.revisionSettings ? stripFirestoreMeta(data.revisionSettings) : null,
    revisionItems: data.revisionItems.map(stripFirestoreMeta),
    revisionLogs: data.revisionLogs.map(stripFirestoreMeta),
    questionCollections: data.questionCollections.map(stripFirestoreMeta),
    questions: data.questions.map(stripFirestoreMeta),
    quizAttempts: data.quizAttempts.map(stripFirestoreMeta),
    mistakeLogs: data.mistakeLogs.map(stripFirestoreMeta),
    testRecords: data.testRecords.map(stripFirestoreMeta),
  };
  return JSON.stringify(payload, null, 2);
}

export interface BackupPreviewSummary {
  ok: boolean;
  errors: string[];
  warnings: string[];
  schema: string;
  version: number;
  exportedAt: string | null;
  workspaceName: string;
  counts: {
    subjects: number;
    sections: number;
    chapters: number;
    topics: number;
    resources: number;
    studioNotes: number;
    tasks: number;
    scheduleEvents: number;
    studySessions: number;
    questionCollections: number;
    questions: number;
    mistakes: number;
    tests: number;
  };
  data: {
    subjects: Record<string, unknown>[];
    sections: Record<string, unknown>[];
    chapters: Record<string, unknown>[];
    topics: Record<string, unknown>[];
    resources: Record<string, unknown>[];
    studioNotes: Record<string, unknown>[];
    studyTasks: Record<string, unknown>[];
    scheduleEvents: Record<string, unknown>[];
    studySessions: Record<string, unknown>[];
    questionCollections: Record<string, unknown>[];
    questions: Record<string, unknown>[];
    mistakeLogs: Record<string, unknown>[];
    testRecords: Record<string, unknown>[];
  };
}

function asArray(val: unknown): Record<string, unknown>[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    .slice(0, MAX_ITEMS_PER_COLLECTION);
}

export function validateAndSummarizeBackup(jsonText: string): BackupPreviewSummary {
  const emptyCounts = {
    subjects: 0,
    sections: 0,
    chapters: 0,
    topics: 0,
    resources: 0,
    studioNotes: 0,
    tasks: 0,
    scheduleEvents: 0,
    studySessions: 0,
    questionCollections: 0,
    questions: 0,
    mistakes: 0,
    tests: 0,
  };
  const emptyData = {
    subjects: [],
    sections: [],
    chapters: [],
    topics: [],
    resources: [],
    studioNotes: [],
    studyTasks: [],
    scheduleEvents: [],
    studySessions: [],
    questionCollections: [],
    questions: [],
    mistakeLogs: [],
    testRecords: [],
  };

  if (jsonText.length > 5_000_000) {
    return {
      ok: false,
      errors: ['Backup file exceeds the 5 MB safety limit.'],
      warnings: [],
      schema: 'unknown',
      version: 0,
      exportedAt: null,
      workspaceName: '',
      counts: emptyCounts,
      data: emptyData,
    };
  }

  let parsed: Record<string, unknown>;
  try {
    const raw = JSON.parse(jsonText);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('Root must be a JSON object.');
    }
    parsed = raw as Record<string, unknown>;
  } catch (err) {
    return {
      ok: false,
      errors: [err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON file.'],
      warnings: [],
      schema: 'unknown',
      version: 0,
      exportedAt: null,
      workspaceName: '',
      counts: emptyCounts,
      data: emptyData,
    };
  }

  const schema = typeof parsed.schema === 'string' ? parsed.schema : '';
  if (schema !== 'gradly-full-backup' && schema !== 'gradly-workspace-backup') {
    return {
      ok: false,
      errors: ['Unrecognized backup schema. Expected a Gradly JSON export file.'],
      warnings: [],
      schema: schema || 'unknown',
      version: 0,
      exportedAt: null,
      workspaceName: '',
      counts: emptyCounts,
      data: emptyData,
    };
  }

  const warnings: string[] = [];
  const rawResources = asArray(parsed.resources);
  const sanitizedResources = rawResources.filter((r) => {
    if (typeof r.url === 'string' && r.url.trim() && !isSafeHttpUrl(r.url)) {
      warnings.push(`Skipped resource "${safeStr(r.title, 40, 'Untitled')}" because its URL protocol is not http/https.`);
      return false;
    }
    return true;
  });

  const data = {
    subjects: asArray(parsed.subjects),
    sections: asArray(parsed.sections),
    chapters: asArray(parsed.chapters),
    topics: asArray(parsed.topics),
    resources: sanitizedResources,
    studioNotes: asArray(parsed.studioNotes),
    studyTasks: asArray(parsed.studyTasks),
    scheduleEvents: asArray(parsed.scheduleEvents),
    studySessions: asArray(parsed.studySessions),
    questionCollections: asArray(parsed.questionCollections),
    questions: asArray(parsed.questions),
    mistakeLogs: asArray(parsed.mistakeLogs),
    testRecords: asArray(parsed.testRecords),
  };

  if (data.subjects.length === 0 && data.chapters.length === 0 && data.studyTasks.length === 0 && data.resources.length === 0) {
    return {
      ok: false,
      errors: ['This backup file contains no subjects, chapters, tasks, or resources to restore.'],
      warnings,
      schema,
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
      workspaceName: '',
      counts: emptyCounts,
      data: emptyData,
    };
  }

  const wsObj = parsed.workspace && typeof parsed.workspace === 'object' ? (parsed.workspace as Record<string, unknown>) : {};
  const workspaceName = safeStr(wsObj.name, 100, 'Gradly Workspace');

  return {
    ok: true,
    errors: [],
    warnings,
    schema,
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
    workspaceName,
    counts: {
      subjects: data.subjects.length,
      sections: data.sections.length,
      chapters: data.chapters.length,
      topics: data.topics.length,
      resources: data.resources.length,
      studioNotes: data.studioNotes.length,
      tasks: data.studyTasks.length,
      scheduleEvents: data.scheduleEvents.length,
      studySessions: data.studySessions.length,
      questionCollections: data.questionCollections.length,
      questions: data.questions.length,
      mistakes: data.mistakeLogs.length,
      tests: data.testRecords.length,
    },
    data,
  };
}

export interface RestoreProgressResult {
  restoredSubjects: number;
  restoredSections: number;
  restoredChapters: number;
  restoredTopics: number;
  restoredResources: number;
  restoredTasks: number;
  restoredTests: number;
  restoredQuestions: number;
  restoredMistakes: number;
}

const VALID_DIFFICULTIES = new Set(['Easy', 'Medium', 'Hard']);
const VALID_PRIORITIES = new Set(['Low', 'Normal', 'High', 'Critical']);
const VALID_STATUSES = new Set(['Not started', 'In progress', 'Completed', 'Needs review']);
const VALID_RESOURCE_TYPES = new Set([
  'generated_notes', 'personal_notes', 'pdf', 'docx', 'text', 'image', 'textbook',
  'question_bank', 'formula_sheet', 'past_paper', 'notebooklm', 'website', 'video', 'other',
]);

async function commitInChunks(
  items: { col: string; id: string; payload: DocumentData }[],
  chunkSize = 8
): Promise<void> {
  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const item of slice) {
      batch.set(doc(db, item.col, item.id), item.payload);
    }
    await batch.commit();
  }
}

/**
 * Restores a validated Gradly backup JSON into the active workspace using fresh IDs
 * so existing data is never silently overwritten and parent ownership checks pass strictly.
 */
export async function restoreBackupToWorkspace(
  uid: string,
  workspaceId: string,
  summary: BackupPreviewSummary,
  existingSubjects: Subject[],
  onStatus?: (msg: string) => void
): Promise<RestoreProgressResult> {
  const result: RestoreProgressResult = {
    restoredSubjects: 0,
    restoredSections: 0,
    restoredChapters: 0,
    restoredTopics: 0,
    restoredResources: 0,
    restoredTasks: 0,
    restoredTests: 0,
    restoredQuestions: 0,
    restoredMistakes: 0,
  };

  try {
    const subjectIdMap = new Map<string, string>();
    const sectionIdMap = new Map<string, string>();
    const chapterIdMap = new Map<string, string>();
    const existingSubjectByName = new Map(existingSubjects.map((s) => [s.name.trim().toLowerCase(), s.id]));

    // 1. Subjects (reuse existing matching subject by name, or create new)
    onStatus?.('Restoring subjects…');
    const subjectWrites: { col: string; id: string; payload: DocumentData }[] = [];
    for (let i = 0; i < summary.data.subjects.length; i++) {
      const s = summary.data.subjects[i];
      const oldId = safeStr(s.id, 128);
      const name = safeStr(s.name, 80);
      if (!name) continue;
      const existingId = existingSubjectByName.get(name.toLowerCase());
      if (existingId) {
        if (oldId) subjectIdMap.set(oldId, existingId);
        continue;
      }
      const newRef = doc(collection(db, 'subjects'));
      if (oldId) subjectIdMap.set(oldId, newRef.id);
      existingSubjectByName.set(name.toLowerCase(), newRef.id);
      const enabledMilestones = Array.isArray(s.enabledMilestones)
        ? s.enabledMilestones.filter((k): k is string => typeof k === 'string' && (ALL_MILESTONE_KEYS as string[]).includes(k))
        : [...ALL_MILESTONE_KEYS];
      subjectWrites.push({
        col: 'subjects',
        id: newRef.id,
        payload: {
          ownerId: uid,
          workspaceId,
          name,
          shortCode: safeStr(s.shortCode, 12, name.slice(0, 4).toUpperCase()),
          color: /^#[0-9a-fA-F]{6}$/.test(safeStr(s.color, 10)) ? safeStr(s.color, 10) : '#FF6A00',
          categories: safeStrArray(s.categories, 20, 60),
          enabledMilestones: enabledMilestones.length > 0 ? enabledMilestones : [...ALL_MILESTONE_KEYS],
          order: safeNum(s.order, 0, 500, existingSubjects.length + i),
          enabled: safeBool(s.enabled, true),
          archived: safeBool(s.archived, false),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
    await commitInChunks(subjectWrites, 10);
    result.restoredSubjects = subjectWrites.length;

    // 2. Sections
    onStatus?.('Restoring units & sections…');
    const sectionWrites: { col: string; id: string; payload: DocumentData }[] = [];
    for (let i = 0; i < summary.data.sections.length; i++) {
      const sec = summary.data.sections[i];
      const mappedSubjectId = subjectIdMap.get(safeStr(sec.subjectId, 128));
      const name = safeStr(sec.name, 100);
      if (!mappedSubjectId || !name) continue;
      const newRef = doc(collection(db, 'sections'));
      const oldId = safeStr(sec.id, 128);
      if (oldId) sectionIdMap.set(oldId, newRef.id);
      sectionWrites.push({
        col: 'sections',
        id: newRef.id,
        payload: {
          ownerId: uid,
          workspaceId,
          subjectId: mappedSubjectId,
          name,
          description: safeStr(sec.description, 400),
          order: safeNum(sec.order, 0, 500, i),
          archived: safeBool(sec.archived, false),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
    await commitInChunks(sectionWrites, 8);
    result.restoredSections = sectionWrites.length;

    // 3. Chapters
    onStatus?.('Restoring chapters…');
    const chapterWrites: { col: string; id: string; payload: DocumentData }[] = [];
    for (let i = 0; i < summary.data.chapters.length; i++) {
      const ch = summary.data.chapters[i];
      const mappedSubjectId = subjectIdMap.get(safeStr(ch.subjectId, 128));
      const title = safeStr(ch.title, 160);
      if (!mappedSubjectId || !title) continue;
      const newRef = doc(collection(db, 'chapters'));
      const oldId = safeStr(ch.id, 128);
      if (oldId) chapterIdMap.set(oldId, newRef.id);
      const rawDiff = safeStr(ch.difficulty, 20, 'Medium');
      const rawPri = safeStr(ch.priority, 20, 'Normal');
      const rawStatus = safeStr(ch.status, 20, 'Not started');
      const rawChecklist = ch.checklist && typeof ch.checklist === 'object' ? (ch.checklist as Record<string, unknown>) : {};
      const checklist: Record<string, boolean> = {};
      for (const key of ALL_MILESTONE_KEYS) {
        checklist[key] = Boolean(rawChecklist[key]);
      }
      chapterWrites.push({
        col: 'chapters',
        id: newRef.id,
        payload: {
          ownerId: uid,
          workspaceId,
          subjectId: mappedSubjectId,
          sectionId: sectionIdMap.get(safeStr(ch.sectionId, 128)) || '',
          category: safeStr(ch.category, 60),
          number: safeStr(ch.number, 24),
          title,
          description: safeStr(ch.description, 1000),
          difficulty: VALID_DIFFICULTIES.has(rawDiff) ? rawDiff : 'Medium',
          priority: VALID_PRIORITIES.has(rawPri) ? rawPri : 'Normal',
          estimatedMinutes: safeNum(ch.estimatedMinutes, 0, 10000, 60),
          actualMinutes: safeNum(ch.actualMinutes, 0, 100000, 0),
          targetDate: /^\d{4}-\d{2}-\d{2}$/.test(safeStr(ch.targetDate, 20)) ? safeStr(ch.targetDate, 20) : '',
          status: VALID_STATUSES.has(rawStatus) ? rawStatus : 'Not started',
          statusManualOverride: safeBool(ch.statusManualOverride, false),
          confidence: Math.round(safeNum(ch.confidence, 0, 5, 0)),
          importance: Math.round(safeNum(ch.importance, 1, 5, 3)),
          personalNotes: safeStr(ch.personalNotes, 4000),
          tags: safeStrArray(ch.tags, 15, 40),
          checklist,
          softCopyNotes: safeBool(ch.softCopyNotes, false),
          hardCopyNotes: safeBool(ch.hardCopyNotes, false),
          textbookPdfAvailable: safeBool(ch.textbookPdfAvailable, false),
          questionBankAvailable: safeBool(ch.questionBankAvailable, false),
          handwrittenNotesAvailable: safeBool(ch.handwrittenNotesAvailable, false),
          printableVersionAvailable: safeBool(ch.printableVersionAvailable, false),
          archived: safeBool(ch.archived, false),
          order: safeNum(ch.order, 0, 2000, i),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
    await commitInChunks(chapterWrites, 8);
    result.restoredChapters = chapterWrites.length;

    // 4. Topics
    onStatus?.('Restoring subtopics…');
    const topicWrites: { col: string; id: string; payload: DocumentData }[] = [];
    for (let i = 0; i < summary.data.topics.length; i++) {
      const t = summary.data.topics[i];
      const mappedSubjectId = subjectIdMap.get(safeStr(t.subjectId, 128));
      const mappedChapterId = chapterIdMap.get(safeStr(t.chapterId, 128));
      const title = safeStr(t.title, 160);
      if (!mappedSubjectId || !mappedChapterId || !title) continue;
      const newRef = doc(collection(db, 'topics'));
      topicWrites.push({
        col: 'topics',
        id: newRef.id,
        payload: {
          ownerId: uid,
          workspaceId,
          subjectId: mappedSubjectId,
          chapterId: mappedChapterId,
          title,
          completed: safeBool(t.completed, false),
          archived: safeBool(t.archived, false),
          order: safeNum(t.order, 0, 2000, i),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
    await commitInChunks(topicWrites, 8);
    result.restoredTopics = topicWrites.length;

    // 5. Resources (safe http/https link & text resources only; binary files require re-upload)
    onStatus?.('Restoring links & notes resources…');
    const resourceWrites: { col: string; id: string; payload: DocumentData }[] = [];
    for (const r of summary.data.resources) {
      const mappedSubjectId = subjectIdMap.get(safeStr(r.subjectId, 128));
      const title = safeStr(r.title, 160);
      if (!mappedSubjectId || !title) continue;
      const rawKind = safeStr(r.sourceKind, 16, 'link');
      if (rawKind === 'file') continue;
      const url = safeStr(r.url, 1500);
      if (rawKind === 'link' && !isSafeHttpUrl(url)) continue;
      const rawType = safeStr(r.resourceType, 32, 'website');
      const newRef = doc(collection(db, 'resources'));
      resourceWrites.push({
        col: 'resources',
        id: newRef.id,
        payload: {
          ownerId: uid,
          workspaceId,
          subjectId: mappedSubjectId,
          chapterId: chapterIdMap.get(safeStr(r.chapterId, 128)) || '',
          topicId: '',
          folderId: '',
          additionalChapterIds: [],
          title,
          description: safeStr(r.description, 1000),
          comments: safeStr(r.comments, 1000),
          resourceType: VALID_RESOURCE_TYPES.has(rawType) ? rawType : 'website',
          sourceKind: rawKind === 'text' ? 'text' : 'link',
          url: rawKind === 'link' ? url : '',
          storagePath: '',
          fileName: '',
          mimeType: '',
          fileSizeBytes: 0,
          contentText: rawKind === 'text' ? safeStr(r.contentText, 50000) : '',
          tags: safeStrArray(r.tags, 15, 40),
          softCopy: safeBool(r.softCopy, false),
          hardCopy: safeBool(r.hardCopy, false),
          reviewed: safeBool(r.reviewed, false),
          printed: safeBool(r.printed, false),
          version: 1,
          archived: safeBool(r.archived, false),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
    await commitInChunks(resourceWrites, 8);
    result.restoredResources = resourceWrites.length;

    // 6. Tasks (exact match with isValidStudyTask)
    onStatus?.('Restoring tasks…');
    const VALID_TASK_CATS = new Set(['study', 'reading', 'practice', 'revision', 'assignment', 'test_prep', 'admin']);
    const taskWrites: { col: string; id: string; payload: DocumentData }[] = [];
    for (let i = 0; i < summary.data.studyTasks.length; i++) {
      const tk = summary.data.studyTasks[i];
      const title = safeStr(tk.title, 160);
      if (!title) continue;
      const newRef = doc(collection(db, 'studyTasks'));
      const rawStatus = safeStr(tk.status, 24, 'todo');
      const status = ['todo', 'in_progress', 'completed'].includes(rawStatus) ? rawStatus : 'todo';
      const rawPri = safeStr(tk.priority, 16, 'Normal');
      const priority = VALID_PRIORITIES.has(rawPri) ? rawPri : 'Normal';
      const rawCat = safeStr(tk.category, 24, 'study');
      const category = VALID_TASK_CATS.has(rawCat) ? rawCat : 'study';
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(safeStr(tk.dueDate, 16)) ? safeStr(tk.dueDate, 16) : '';
      const plannedDate = /^\d{4}-\d{2}-\d{2}$/.test(safeStr(tk.plannedDate, 16)) ? safeStr(tk.plannedDate, 16) : '';
      taskWrites.push({
        col: 'studyTasks',
        id: newRef.id,
        payload: {
          ownerId: uid,
          workspaceId,
          title,
          description: safeStr(tk.description, 1900),
          category,
          status,
          priority,
          dueDate,
          dueTime: safeStr(tk.dueTime, 10),
          plannedDate,
          estimatedMinutes: safeNum(tk.estimatedMinutes, 0, 1440, 30),
          actualMinutes: safeNum(tk.actualMinutes, 0, 100000, 0),
          subjectId: subjectIdMap.get(safeStr(tk.subjectId, 128)) || '',
          chapterId: chapterIdMap.get(safeStr(tk.chapterId, 128)) || '',
          topicId: '',
          tags: safeStrArray(tk.tags, 12, 40),
          subtasks: Array.isArray(tk.subtasks) ? tk.subtasks.slice(0, 20) : [],
          completedAt: safeStr(tk.completedAt, 40),
          reviewedAt: safeStr(tk.reviewedAt, 40),
          carryOverCount: Math.round(safeNum(tk.carryOverCount, 0, 1000, 0)),
          archived: safeBool(tk.archived, false),
          order: safeNum(tk.order, 0, 100000, i),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
    await commitInChunks(taskWrites, 8);
    result.restoredTasks = taskWrites.length;

    // 7. Test Records (exact match with isValidTestRecord)
    onStatus?.('Restoring tests & marks…');
    const VALID_TEST_TYPES = new Set(['chapter_test', 'subject_test', 'mock_exam', 'school_exam', 'practice_paper']);
    const testWrites: { col: string; id: string; payload: DocumentData }[] = [];
    for (const tr of summary.data.testRecords) {
      const name = safeStr(tr.name ?? tr.title, 160);
      const mappedSubjectId = subjectIdMap.get(safeStr(tr.subjectId, 128)) || '';
      const rawDate = safeStr(tr.date ?? tr.testDate, 20);
      if (!name || !rawDate) continue;
      const newRef = doc(collection(db, 'testRecords'));
      const maxMarks = safeNum(tr.maxMarks ?? tr.totalMarks, 1, 10000, 100);
      const rawScored = tr.marksObtained ?? tr.scoredMarks;
      const marksObtained =
        typeof rawScored === 'number' && Number.isFinite(rawScored)
          ? Math.min(maxMarks, Math.max(0, rawScored))
          : null;
      const rawType = safeStr(tr.testType, 32, 'chapter_test');
      const mappedSubjectIds = safeStrArray(tr.subjectIds, 15, 128)
        .map((sid) => subjectIdMap.get(sid) || '')
        .filter(Boolean);
      testWrites.push({
        col: 'testRecords',
        id: newRef.id,
        payload: {
          ownerId: uid,
          workspaceId,
          name,
          subjectId: mappedSubjectId,
          subjectIds: mappedSubjectIds.length > 0 ? mappedSubjectIds : (mappedSubjectId ? [mappedSubjectId] : []),
          chapterIds: safeStrArray(tr.chapterIds, 30, 128)
            .map((cid) => chapterIdMap.get(cid) || '')
            .filter(Boolean),
          testType: VALID_TEST_TYPES.has(rawType) ? rawType : 'chapter_test',
          date: rawDate,
          maxMarks,
          marksObtained,
          percentage: marksObtained !== null ? Math.round((marksObtained / maxMarks) * 1000) / 10 : null,
          timeAllowedMinutes: safeNum(tr.timeAllowedMinutes ?? tr.durationMinutes, 0, 1440, 60),
          timeTakenMinutes: safeNum(tr.timeTakenMinutes, 0, 1440, 0),
          grade: safeStr(tr.grade, 20),
          weakTopics: safeStrArray(tr.weakTopics, 20, 120),
          mistakesSummary: safeStr(tr.mistakesSummary, 2000),
          improvementNotes: safeStr(tr.improvementNotes ?? tr.notes, 2000),
          attachments: [],
          linkedEventId: '',
          archived: safeBool(tr.archived, false),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
    await commitInChunks(testWrites, 8);
    result.restoredTests = testWrites.length;

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'backupRestore');
  }
}

// ---------------------------------------------------------------------------
// Workspace & Full Account Data Deletion (owner-only, batched)
// ---------------------------------------------------------------------------

const WORKSPACE_SCOPED_COLLECTIONS = [
  'subjects',
  'sections',
  'chapters',
  'topics',
  'resourceFolders',
  'resources',
  'resourceVersions',
  'studioNotes',
  'studioNoteVersions',
  'studioGenerationJobs',
  'assistantThreads',
  'assistantMessages',
  'studyTasks',
  'dailyReviews',
  'scheduleEvents',
  'studySessions',
  'revisionItems',
  'revisionLogs',
  'activityEvents',
  'questionCollections',
  'questions',
  'quizAttempts',
  'mistakeLogs',
  'testRecords',
] as const;

async function deleteQueryDocsInBatches(qRef: ReturnType<typeof query>): Promise<number> {
  let deletedCount = 0;
  const snap = await getDocs(qRef);
  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += 250) {
    const chunk = docs.slice(i, i + 250);
    const batch = writeBatch(db);
    chunk.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    deletedCount += chunk.length;
  }
  return deletedCount;
}

export interface DeleteAccountResult {
  deletedDocs: number;
  authDeleted: boolean;
  requiresRecentLogin: boolean;
}

export async function deleteWorkspaceData(
  uid: string,
  workspaceId: string,
  onStatus?: (msg: string) => void
): Promise<number> {
  let total = 0;
  for (const colName of WORKSPACE_SCOPED_COLLECTIONS) {
    onStatus?.(`Clearing ${colName}…`);
    const qRef = query(
      collection(db, colName),
      where('ownerId', '==', uid),
      where('workspaceId', '==', workspaceId)
    );
    total += await deleteQueryDocsInBatches(qRef);
  }
  try {
    const subjSnapQ = query(
      collection(db, 'analyticsSnapshots', workspaceId, 'subjects'),
      where('ownerId', '==', uid)
    );
    total += await deleteQueryDocsInBatches(subjSnapQ);
  } catch {
    // Ignore if absent
  }
  for (const singleCol of ['revisionSettings', 'analyticsSnapshots']) {
    try {
      await deleteDoc(doc(db, singleCol, workspaceId));
      total += 1;
    } catch {
      // Ignore if doc does not exist
    }
  }
  for (const shareCol of ['progressInvites', 'progressLinks']) {
    try {
      const qRef = query(
        collection(db, shareCol),
        where('studentUid', '==', uid),
        where('workspaceId', '==', workspaceId)
      );
      total += await deleteQueryDocsInBatches(qRef);
    } catch {
      // Continue
    }
  }
  return total;
}

export async function deleteAllUserDataAndAccount(
  uid: string,
  onStatus?: (msg: string) => void
): Promise<DeleteAccountResult> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) {
    throw new Error('You must be signed into the account you are deleting.');
  }

  let deletedDocs = 0;

  for (const colName of WORKSPACE_SCOPED_COLLECTIONS) {
    onStatus?.(`Removing ${colName}…`);
    const qRef = query(collection(db, colName), where('ownerId', '==', uid));
    deletedDocs += await deleteQueryDocsInBatches(qRef);
  }

  onStatus?.('Removing sharing links & invites…');
  for (const shareCol of ['progressInvites', 'progressLinks']) {
    try {
      const qRef = query(collection(db, shareCol), where('studentUid', '==', uid));
      deletedDocs += await deleteQueryDocsInBatches(qRef);
    } catch {
      // Continue
    }
  }

  onStatus?.('Removing workspaces & analytics snapshots…');
  try {
    const snapParents = await getDocs(
      query(collection(db, 'analyticsSnapshots'), where('ownerId', '==', uid))
    );
    for (const parentDoc of snapParents.docs) {
      const subQ = query(
        collection(db, 'analyticsSnapshots', parentDoc.id, 'subjects'),
        where('ownerId', '==', uid)
      );
      deletedDocs += await deleteQueryDocsInBatches(subQ);
    }
  } catch {
    // Continue
  }
  for (const wsCol of ['revisionSettings', 'analyticsSnapshots', 'workspaces']) {
    const qRef = query(collection(db, wsCol), where('ownerId', '==', uid));
    deletedDocs += await deleteQueryDocsInBatches(qRef);
  }

  onStatus?.('Removing profile & preferences…');
  for (const docPath of [
    ['userAiSettings', uid],
    ['userSettings', uid],
    ['users', uid],
  ] as const) {
    try {
      await deleteDoc(doc(db, docPath[0], docPath[1]));
      deletedDocs += 1;
    } catch {
      // Ignore if absent
    }
  }

  onStatus?.('Deleting sign-in account…');
  try {
    await deleteUser(user);
    return { deletedDocs, authDeleted: true, requiresRecentLogin: false };
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    if (code === 'auth/requires-recent-login') {
      return { deletedDocs, authDeleted: false, requiresRecentLogin: true };
    }
    throw err;
  }
}

export async function saveNotebookLmBridgeLink(input: {
  uid: string;
  workspaceId: string;
  subjectId: string;
  chapterId?: string;
  title: string;
  url: string;
  comments?: string;
  generated?: boolean;
  reviewed?: boolean;
}): Promise<string> {
  if (!isSafeHttpUrl(input.url)) {
    throw new Error('Enter a valid https:// NotebookLM URL.');
  }
  const ref = doc(collection(db, 'resources'));
  try {
    await setDoc(ref, {
      ownerId: input.uid,
      workspaceId: input.workspaceId,
      subjectId: input.subjectId,
      chapterId: input.chapterId || '',
      topicId: '',
      folderId: '',
      additionalChapterIds: [],
      title: safeStr(input.title, 160, 'NotebookLM Notebook'),
      description: 'External NotebookLM manual bridge link',
      comments: safeStr(input.comments, 1000),
      resourceType: 'notebooklm',
      sourceKind: 'link',
      url: input.url.trim().slice(0, 1500),
      storagePath: '',
      fileName: '',
      mimeType: '',
      fileSizeBytes: 0,
      contentText: '',
      tags: ['notebooklm'],
      softCopy: Boolean(input.generated),
      hardCopy: false,
      reviewed: Boolean(input.reviewed),
      printed: false,
      version: 1,
      archived: false,
      lastOpenedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `resources/${ref.id}`);
  }
}
