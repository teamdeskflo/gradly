import {
  collection,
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
import type { ResourceType } from '../types/kmax';
import {
  DEFAULT_STUDIO_DESIGN,
  type GenerationJobStatus,
  type GenerationStepKey,
  type PreferredAiProvider,
  type StudioAiProvider,
  type StudioDesignConfig,
  type StudioGenerationJob,
  type StudioGenerationStepState,
  type StudioNoteRecord,
  type StudioNotesType,
  type StudioNoteVersion,
  type StudioTemplateId,
  type UserAiSettings,
} from '../types/notesStudio';
import { db, handleFirestoreError, OperationType } from './firebase';
import { logActivity } from './firestoreService';
import { createResource, saveNewResourceVersion } from './resourceService';

function clip(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function sanitizeIdPart(raw: string | undefined): string {
  return (raw ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function sanitizeDesign(raw?: Partial<StudioDesignConfig>): StudioDesignConfig {
  const d = { ...DEFAULT_STUDIO_DESIGN, ...(raw ?? {}) };
  return {
    fontFamily: clip(d.fontFamily, 60) as StudioDesignConfig['fontFamily'],
    fontSizePt: Math.min(20, Math.max(8, Number(d.fontSizePt) || 11)),
    marginMm: Math.min(36, Math.max(8, Number(d.marginMm) || 16)),
    lineSpacing: Math.min(2.5, Math.max(1, Math.round((Number(d.lineSpacing) || 1.5) * 100) / 100)),
    headerText: clip(d.headerText, 120),
    footerText: clip(d.footerText, 120),
    showPageNumbers: Boolean(d.showPageNumbers),
    showSubjectHeader: Boolean(d.showSubjectHeader),
    inkFriendly: Boolean(d.inkFriendly),
  };
}

function sanitizeSourcesSummary(list?: string[]): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((s) => clip(String(s), 200))
    .filter(Boolean)
    .slice(0, 15);
}

export interface CreateStudioNoteInput {
  subjectId: string;
  chapterId?: string;
  title: string;
  notesType?: StudioNotesType;
  status?: 'draft' | 'final';
  content: string;
  language?: string;
  templateId?: StudioTemplateId;
  design?: Partial<StudioDesignConfig>;
  sourcesSummary?: string[];
  aiProvider?: StudioAiProvider;
  aiModel?: string;
  hasAddedExplanations?: boolean;
}

export async function createStudioNote(
  uid: string,
  workspaceId: string,
  input: CreateStudioNoteInput
): Promise<string> {
  const ref = doc(collection(db, 'studioNotes'));
  const cleanTitle = clip(input.title, 160) || 'Untitled Study Note';
  const payload = {
    ownerId: uid,
    workspaceId,
    subjectId: sanitizeIdPart(input.subjectId),
    chapterId: sanitizeIdPart(input.chapterId),
    title: cleanTitle,
    notesType: input.notesType ?? 'freeform',
    status: input.status ?? 'draft',
    content: (input.content ?? '').slice(0, 250000),
    language: clip(input.language, 40) || 'English',
    templateId: input.templateId ?? 'classic_academic',
    design: sanitizeDesign(input.design),
    sourcesSummary: sanitizeSourcesSummary(input.sourcesSummary),
    aiProvider: input.aiProvider ?? 'none',
    aiModel: clip(input.aiModel, 80),
    hasAddedExplanations: Boolean(input.hasAddedExplanations),
    linkedResourceId: '',
    version: 1,
    archived: false,
    lastOpenedAt: new Date().toISOString(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    await logActivity(uid, workspaceId, 'Created studio note', 'studio_note', cleanTitle, ref.id);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `studioNotes/${ref.id}`);
  }
}

export async function updateStudioNote(
  noteId: string,
  updates: Partial<{
    subjectId: string;
    chapterId: string;
    title: string;
    notesType: StudioNotesType;
    status: 'draft' | 'final';
    content: string;
    language: string;
    templateId: StudioTemplateId;
    design: Partial<StudioDesignConfig>;
    sourcesSummary: string[];
    aiProvider: StudioAiProvider;
    aiModel: string;
    hasAddedExplanations: boolean;
    linkedResourceId: string;
    archived: boolean;
    lastOpenedAt: string;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.subjectId !== undefined) payload.subjectId = sanitizeIdPart(updates.subjectId);
  if (updates.chapterId !== undefined) payload.chapterId = sanitizeIdPart(updates.chapterId);
  if (updates.title !== undefined) payload.title = clip(updates.title, 160) || 'Untitled Study Note';
  if (updates.notesType !== undefined) payload.notesType = updates.notesType;
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.content !== undefined) payload.content = (updates.content ?? '').slice(0, 250000);
  if (updates.language !== undefined) payload.language = clip(updates.language, 40) || 'English';
  if (updates.templateId !== undefined) payload.templateId = updates.templateId;
  if (updates.design !== undefined) payload.design = sanitizeDesign(updates.design);
  if (updates.sourcesSummary !== undefined) {
    payload.sourcesSummary = sanitizeSourcesSummary(updates.sourcesSummary);
  }
  if (updates.aiProvider !== undefined) payload.aiProvider = updates.aiProvider;
  if (updates.aiModel !== undefined) payload.aiModel = clip(updates.aiModel, 80);
  if (updates.hasAddedExplanations !== undefined) {
    payload.hasAddedExplanations = updates.hasAddedExplanations;
  }
  if (updates.linkedResourceId !== undefined) {
    payload.linkedResourceId = sanitizeIdPart(updates.linkedResourceId);
  }
  if (updates.archived !== undefined) payload.archived = updates.archived;
  if (updates.lastOpenedAt !== undefined) payload.lastOpenedAt = clip(updates.lastOpenedAt, 40);

  try {
    await updateDoc(doc(db, 'studioNotes', noteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `studioNotes/${noteId}`);
  }
}

export async function touchStudioNoteOpened(noteId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'studioNotes', noteId), {
      lastOpenedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking metadata touch
  }
}

/**
 * Preserves the current note state as an immutable snapshot in `studioNoteVersions`,
 * then advances `studioNotes.version` and writes the updated content/design.
 */
export async function saveStudioNoteVersion(
  uid: string,
  current: StudioNoteRecord,
  next: {
    title?: string;
    content?: string;
    status?: 'draft' | 'final';
    templateId?: StudioTemplateId;
    design?: StudioDesignConfig;
    aiProvider?: StudioAiProvider;
    aiModel?: string;
    note?: string;
  }
): Promise<number> {
  const verRef = doc(collection(db, 'studioNoteVersions'));
  const noteRef = doc(db, 'studioNotes', current.id);
  const nextVersion = Math.min(1000, Math.max(1, (current.version || 1) + 1));

  const batch = writeBatch(db);
  batch.set(verRef, {
    ownerId: uid,
    workspaceId: current.workspaceId,
    noteId: current.id,
    version: current.version || 1,
    title: clip(current.title, 160) || 'Untitled',
    content: (current.content ?? '').slice(0, 250000),
    templateId: current.templateId,
    design: sanitizeDesign(current.design),
    aiProvider: current.aiProvider,
    aiModel: clip(current.aiModel, 80),
    note: clip(next.note, 300),
    createdAt: serverTimestamp(),
  });

  const updatePayload: Record<string, unknown> = {
    version: nextVersion,
    updatedAt: serverTimestamp(),
  };
  if (next.title !== undefined) updatePayload.title = clip(next.title, 160) || 'Untitled';
  if (next.content !== undefined) updatePayload.content = (next.content ?? '').slice(0, 250000);
  if (next.status !== undefined) updatePayload.status = next.status;
  if (next.templateId !== undefined) updatePayload.templateId = next.templateId;
  if (next.design !== undefined) updatePayload.design = sanitizeDesign(next.design);
  if (next.aiProvider !== undefined) updatePayload.aiProvider = next.aiProvider;
  if (next.aiModel !== undefined) updatePayload.aiModel = clip(next.aiModel, 80);

  batch.update(noteRef, updatePayload);

  try {
    await batch.commit();
    await logActivity(
      uid,
      current.workspaceId,
      `Saved Studio v${nextVersion}`,
      'studio_note',
      next.title ?? current.title,
      current.id
    );
    return nextVersion;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `studioNotes/${current.id}`);
  }
}

export async function restoreStudioNoteVersion(
  uid: string,
  current: StudioNoteRecord,
  snapshot: StudioNoteVersion
): Promise<number> {
  return saveStudioNoteVersion(uid, current, {
    title: snapshot.title,
    content: snapshot.content,
    templateId: snapshot.templateId ?? current.templateId,
    design: snapshot.design ?? current.design,
    aiProvider: snapshot.aiProvider ?? current.aiProvider,
    aiModel: snapshot.aiModel ?? current.aiModel,
    note: `Restored from v${snapshot.version}`,
  });
}

export async function deleteStudioNote(uid: string, note: StudioNoteRecord): Promise<void> {
  try {
    const versionsSnap = await getDocs(
      query(
        collection(db, 'studioNoteVersions'),
        where('ownerId', '==', uid),
        where('noteId', '==', note.id)
      )
    );
    const batch = writeBatch(db);
    for (const d of versionsSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'studioNotes', note.id));
    await batch.commit();
    await logActivity(uid, note.workspaceId, 'Deleted studio note', 'studio_note', note.title, note.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `studioNotes/${note.id}`);
  }
}

/**
 * Explicitly saves (or creates a new version on) a Notes Library `resources` record
 * after user confirmation. Never overwrites a linked resource silently.
 */
export async function saveStudioNoteToLibrary(
  uid: string,
  note: StudioNoteRecord,
  existingLinkedResource: { id: string } & Record<string, any> | undefined,
  options: {
    resourceType?: ResourceType;
    folderId?: string;
    tags?: string[];
    softCopy?: boolean;
    hardCopy?: boolean;
    versionNote?: string;
  }
): Promise<string> {
  const mappedResourceType: ResourceType =
    options.resourceType ??
    (note.notesType === 'formula_sheet'
      ? 'formula_sheet'
      : note.aiProvider !== 'none'
      ? 'generated_notes'
      : 'personal_notes');

  const description = [
    `Notes Studio (${note.notesType.replace(/_/g, ' ')}) · Language: ${note.language}`,
    note.aiProvider !== 'none' ? `AI: ${note.aiProvider}${note.aiModel ? ` (${note.aiModel})` : ''}` : 'Manual Studio Note',
    note.sourcesSummary.length > 0 ? `Sources: ${note.sourcesSummary.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 2000);

  if (existingLinkedResource) {
    await saveNewResourceVersion(uid, existingLinkedResource as any, {
      title: note.title,
      description,
      contentText: note.content.slice(0, 100000),
      note: options.versionNote || `Updated from Notes Studio v${note.version}`,
    });
    await updateStudioNote(note.id, { status: 'final' });
    return existingLinkedResource.id;
  }

  const resId = await createResource(uid, note.workspaceId, {
    subjectId: note.subjectId,
    chapterId: note.chapterId ?? '',
    folderId: options.folderId ?? '',
    title: note.title,
    description,
    resourceType: mappedResourceType,
    sourceKind: 'text',
    contentText: note.content.slice(0, 100000),
    tags: options.tags ?? [note.notesType.replace(/_/g, ' '), note.language.split(' ')[0]],
    softCopy: options.softCopy ?? true,
    hardCopy: options.hardCopy ?? false,
    reviewed: false,
    printed: false,
  });

  await updateStudioNote(note.id, {
    linkedResourceId: resId,
    status: 'final',
  });
  return resId;
}

// ---------------------------------------------------------------------------
// Per-User AI Settings & Usage Counter
// ---------------------------------------------------------------------------

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getOrInitUserAiSettings(uid: string): Promise<UserAiSettings> {
  const ref = doc(db, 'userAiSettings', uid);
  const today = getTodayIsoDate();
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserAiSettings;
      const normalized: UserAiSettings = {
        ...data,
        geminiModel: data.geminiModel || 'gemini-3.8-flash',
        geminiLiteModel: data.geminiLiteModel || 'gemini-3.5-flash-lite',
      };
      if (data.usageDate !== today) {
        await updateDoc(ref, {
          requestsToday: 0,
          usageDate: today,
          updatedAt: serverTimestamp(),
        });
        return { ...normalized, requestsToday: 0, usageDate: today };
      }
      return normalized;
    }

    const fresh = {
      ownerId: uid,
      preferredProvider: 'gemini' as PreferredAiProvider,
      geminiModel: 'gemini-3.8-flash',
      geminiLiteModel: 'gemini-3.5-flash-lite',
      openaiModel: 'gpt-4o-mini',
      paidCallConsentGranted: false,
      dailyRequestLimit: 30,
      requestsToday: 0,
      usageDate: today,
      totalRequests: 0,
      lastTestedProvider: '',
      lastTestedAt: '',
      lastTestOk: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, fresh);
    return {
      ownerId: uid,
      preferredProvider: 'gemini',
      geminiModel: 'gemini-3.8-flash',
      geminiLiteModel: 'gemini-3.5-flash-lite',
      openaiModel: 'gpt-4o-mini',
      paidCallConsentGranted: false,
      dailyRequestLimit: 30,
      requestsToday: 0,
      usageDate: today,
      totalRequests: 0,
      lastTestedProvider: '',
      lastTestedAt: '',
      lastTestOk: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userAiSettings/${uid}`);
  }
}

export async function updateUserAiSettings(
  uid: string,
  updates: Partial<{
    preferredProvider: PreferredAiProvider;
    geminiModel: string;
    geminiLiteModel: string;
    openaiModel: string;
    paidCallConsentGranted: boolean;
    dailyRequestLimit: number;
    requestsToday: number;
    usageDate: string;
    totalRequests: number;
    lastTestedProvider: string;
    lastTestedAt: string;
    lastTestOk: boolean;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.preferredProvider !== undefined) payload.preferredProvider = updates.preferredProvider;
  if (updates.geminiModel !== undefined) payload.geminiModel = clip(updates.geminiModel, 80);
  if (updates.geminiLiteModel !== undefined) {
    payload.geminiLiteModel = clip(updates.geminiLiteModel, 80);
  }
  if (updates.openaiModel !== undefined) payload.openaiModel = clip(updates.openaiModel, 80);
  if (updates.paidCallConsentGranted !== undefined) {
    payload.paidCallConsentGranted = updates.paidCallConsentGranted;
  }
  if (updates.dailyRequestLimit !== undefined) {
    payload.dailyRequestLimit = Math.min(500, Math.max(1, Math.round(updates.dailyRequestLimit)));
  }
  if (updates.requestsToday !== undefined) {
    payload.requestsToday = Math.min(1000, Math.max(0, Math.round(updates.requestsToday)));
  }
  if (updates.usageDate !== undefined) payload.usageDate = clip(updates.usageDate, 20);
  if (updates.totalRequests !== undefined) {
    payload.totalRequests = Math.min(1000000, Math.max(0, Math.round(updates.totalRequests)));
  }
  if (updates.lastTestedProvider !== undefined) {
    payload.lastTestedProvider = clip(updates.lastTestedProvider, 100);
  }
  if (updates.lastTestedAt !== undefined) payload.lastTestedAt = clip(updates.lastTestedAt, 40);
  if (updates.lastTestOk !== undefined) payload.lastTestOk = updates.lastTestOk;

  try {
    await updateDoc(doc(db, 'userAiSettings', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userAiSettings/${uid}`);
  }
}

// ---------------------------------------------------------------------------
// Persistent AI Generation Jobs
// ---------------------------------------------------------------------------

export function buildInitialJobSteps(): Record<GenerationStepKey, StudioGenerationStepState> {
  return {
    fetching_link: { status: 'pending' },
    reading_content: { status: 'pending' },
    extracting_topics: { status: 'pending' },
    writing_notes: { status: 'pending' },
    saving_draft: { status: 'pending' },
  };
}

export interface CreateGenerationJobInput {
  subjectId: string;
  chapterId?: string;
  targetNoteId?: string;
  provider: PreferredAiProvider;
  taskMode: 'standard' | 'lite';
  geminiModel: string;
  geminiLiteModel: string;
  openaiModel: string;
  paidCallConsentGranted: boolean;
  userDailyLimit: number;
  notesType: StudioNotesType;
  language: string;
  subjectName: string;
  chapterTitle: string;
  includeAddedExplanations: boolean;
  customInstructions: string;
  sourcesInputJson: string;
}

export async function createStudioGenerationJob(
  uid: string,
  workspaceId: string,
  input: CreateGenerationJobInput
): Promise<string> {
  const ref = doc(collection(db, 'studioGenerationJobs'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      subjectId: sanitizeIdPart(input.subjectId),
      chapterId: sanitizeIdPart(input.chapterId),
      targetNoteId: sanitizeIdPart(input.targetNoteId),
      resultNoteId: '',
      status: 'running' as GenerationJobStatus,
      currentStep: 'fetching_link' as GenerationStepKey,
      steps: buildInitialJobSteps(),
      provider: input.provider,
      taskMode: input.taskMode,
      geminiModel: clip(input.geminiModel, 80),
      geminiLiteModel: clip(input.geminiLiteModel, 80),
      openaiModel: clip(input.openaiModel, 80),
      paidCallConsentGranted: Boolean(input.paidCallConsentGranted),
      userDailyLimit: Math.min(500, Math.max(1, Math.round(input.userDailyLimit || 30))),
      notesType: input.notesType,
      language: clip(input.language, 40) || 'English',
      subjectName: clip(input.subjectName, 120) || 'Study Notes',
      chapterTitle: clip(input.chapterTitle, 160),
      includeAddedExplanations: Boolean(input.includeAddedExplanations),
      customInstructions: clip(input.customInstructions, 2000),
      sourcesInputJson: (input.sourcesInputJson || '[]').slice(0, 180000),
      sourcesDigestText: '',
      extractedTopics: [],
      partialContent: '',
      suggestedTitle: '',
      providerUsed: '',
      modelUsed: '',
      hasAddedExplanations: false,
      sourcesUsed: [],
      errorStep: '',
      errorMessage: '',
      readyUnread: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `studioGenerationJobs/${ref.id}`);
  }
}

export async function updateStudioGenerationJob(
  jobId: string,
  updates: Partial<{
    resultNoteId: string;
    targetNoteId: string;
    status: GenerationJobStatus;
    currentStep: GenerationStepKey;
    steps: Record<GenerationStepKey, StudioGenerationStepState>;
    sourcesInputJson: string;
    sourcesDigestText: string;
    extractedTopics: string[];
    partialContent: string;
    suggestedTitle: string;
    providerUsed: '' | 'gemini' | 'openai';
    modelUsed: string;
    hasAddedExplanations: boolean;
    sourcesUsed: string[];
    errorStep: '' | GenerationStepKey;
    errorMessage: string;
    readyUnread: boolean;
    taskMode: 'standard' | 'lite';
    paidCallConsentGranted: boolean;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.resultNoteId !== undefined) payload.resultNoteId = sanitizeIdPart(updates.resultNoteId);
  if (updates.targetNoteId !== undefined) payload.targetNoteId = sanitizeIdPart(updates.targetNoteId);
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.currentStep !== undefined) payload.currentStep = updates.currentStep;
  if (updates.steps !== undefined) {
    const cleanSteps: Record<string, StudioGenerationStepState> = {};
    (
      [
        'fetching_link',
        'reading_content',
        'extracting_topics',
        'writing_notes',
        'saving_draft',
      ] as GenerationStepKey[]
    ).forEach((k) => {
      const s = updates.steps![k] ?? { status: 'pending' };
      const obj: StudioGenerationStepState = { status: s.status };
      if (s.detail) obj.detail = clip(s.detail, 400);
      if (s.error) obj.error = clip(s.error, 1000);
      if (s.startedAt) obj.startedAt = clip(s.startedAt, 40);
      if (s.finishedAt) obj.finishedAt = clip(s.finishedAt, 40);
      cleanSteps[k] = obj;
    });
    payload.steps = cleanSteps;
  }
  if (updates.sourcesInputJson !== undefined) {
    payload.sourcesInputJson = updates.sourcesInputJson.slice(0, 180000);
  }
  if (updates.sourcesDigestText !== undefined) {
    payload.sourcesDigestText = updates.sourcesDigestText.slice(0, 120000);
  }
  if (updates.extractedTopics !== undefined) {
    payload.extractedTopics = updates.extractedTopics.map((t) => clip(t, 200)).filter(Boolean).slice(0, 25);
  }
  if (updates.partialContent !== undefined) {
    payload.partialContent = updates.partialContent.slice(0, 250000);
  }
  if (updates.suggestedTitle !== undefined) payload.suggestedTitle = clip(updates.suggestedTitle, 160);
  if (updates.providerUsed !== undefined) payload.providerUsed = updates.providerUsed;
  if (updates.modelUsed !== undefined) payload.modelUsed = clip(updates.modelUsed, 80);
  if (updates.hasAddedExplanations !== undefined) {
    payload.hasAddedExplanations = updates.hasAddedExplanations;
  }
  if (updates.sourcesUsed !== undefined) {
    payload.sourcesUsed = updates.sourcesUsed.map((s) => clip(s, 200)).filter(Boolean).slice(0, 15);
  }
  if (updates.errorStep !== undefined) payload.errorStep = updates.errorStep;
  if (updates.errorMessage !== undefined) payload.errorMessage = clip(updates.errorMessage, 1000);
  if (updates.readyUnread !== undefined) payload.readyUnread = updates.readyUnread;
  if (updates.taskMode !== undefined) payload.taskMode = updates.taskMode;
  if (updates.paidCallConsentGranted !== undefined) {
    payload.paidCallConsentGranted = updates.paidCallConsentGranted;
  }

  try {
    await updateDoc(doc(db, 'studioGenerationJobs', jobId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `studioGenerationJobs/${jobId}`);
  }
}

export async function markGenerationJobSeen(jobId: string): Promise<void> {
  await updateStudioGenerationJob(jobId, { readyUnread: false });
}

export type { StudioGenerationJob };
