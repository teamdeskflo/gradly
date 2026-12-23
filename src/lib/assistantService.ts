import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { Chapter, ResourceRecord, Subject, Topic } from '../types/kmax';
import type { StudioNoteRecord } from '../types/notesStudio';
import type {
  AssistantGrounding,
  AssistantMessageRecord,
  AssistantMode,
  AssistantSourceRef,
  AssistantThreadRecord,
  AssistantUploadedFileMeta,
} from '../types/assistant';
import { calculateChapterProgress, calculateSubjectStats } from './calculations';
import { db, handleFirestoreError, OperationType } from './firebase';
import { logActivity } from './firestoreService';

function clip(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function sanitizeId(raw: string | undefined): string {
  return (raw ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function sanitizeIdList(list: string[] | undefined, max = 10): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const id = sanitizeId(item);
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= max) break;
    }
  }
  return out;
}

function sanitizeSourcesUsed(list: AssistantSourceRef[] | undefined): AssistantSourceRef[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((s) => ({
      kind: (['subject', 'chapter', 'note', 'resource', 'file'].includes(s.kind)
        ? s.kind
        : 'file') as AssistantSourceRef['kind'],
      id: sanitizeId(s.id),
      label: clip(s.label, 120),
    }))
    .filter((s) => s.label.length > 0)
    .slice(0, 15);
}

function sanitizeUploadedFiles(
  list: AssistantUploadedFileMeta[] | undefined
): AssistantUploadedFileMeta[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((f) => ({
      name: clip(f.name, 120),
      kind: clip(f.kind, 40) || 'file',
    }))
    .filter((f) => f.name.length > 0)
    .slice(0, 5);
}

export interface CreateAssistantThreadInput {
  title: string;
  mode: AssistantMode;
  subjectId?: string;
  chapterId?: string;
  studioNoteIds?: string[];
  resourceIds?: string[];
  uploadedFiles?: AssistantUploadedFileMeta[];
}

export async function createAssistantThread(
  uid: string,
  workspaceId: string,
  input: CreateAssistantThreadInput
): Promise<string> {
  const ref = doc(collection(db, 'assistantThreads'));
  const cleanTitle = clip(input.title, 120) || 'New Study Chat';
  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      title: cleanTitle,
      mode: input.mode,
      subjectId: sanitizeId(input.subjectId),
      chapterId: sanitizeId(input.chapterId),
      studioNoteIds: sanitizeIdList(input.studioNoteIds, 10),
      resourceIds: sanitizeIdList(input.resourceIds, 10),
      uploadedFiles: sanitizeUploadedFiles(input.uploadedFiles),
      lastGrounding: '',
      messageCount: 0,
      lastMessagePreview: '',
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, workspaceId, 'Started AI study chat', 'ai_assistant', cleanTitle, ref.id);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `assistantThreads/${ref.id}`);
  }
}

export async function updateAssistantThread(
  threadId: string,
  updates: Partial<{
    title: string;
    mode: AssistantMode;
    subjectId: string;
    chapterId: string;
    studioNoteIds: string[];
    resourceIds: string[];
    uploadedFiles: AssistantUploadedFileMeta[];
    lastGrounding: AssistantGrounding | '';
    archived: boolean;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) payload.title = clip(updates.title, 120) || 'Study Chat';
  if (updates.mode !== undefined) payload.mode = updates.mode;
  if (updates.subjectId !== undefined) payload.subjectId = sanitizeId(updates.subjectId);
  if (updates.chapterId !== undefined) payload.chapterId = sanitizeId(updates.chapterId);
  if (updates.studioNoteIds !== undefined) {
    payload.studioNoteIds = sanitizeIdList(updates.studioNoteIds, 10);
  }
  if (updates.resourceIds !== undefined) {
    payload.resourceIds = sanitizeIdList(updates.resourceIds, 10);
  }
  if (updates.uploadedFiles !== undefined) {
    payload.uploadedFiles = sanitizeUploadedFiles(updates.uploadedFiles);
  }
  if (updates.lastGrounding !== undefined) payload.lastGrounding = updates.lastGrounding;
  if (updates.archived !== undefined) payload.archived = updates.archived;

  try {
    await updateDoc(doc(db, 'assistantThreads', threadId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `assistantThreads/${threadId}`);
  }
}

export async function appendAssistantExchange(
  uid: string,
  workspaceId: string,
  thread: Pick<AssistantThreadRecord, 'id' | 'messageCount' | 'title'>,
  userMessage: {
    mode: AssistantMode;
    content: string;
    sourcesUsed?: AssistantSourceRef[];
  },
  assistantMessage: {
    mode: AssistantMode;
    content: string;
    grounding: AssistantGrounding;
    sourcesUsed: AssistantSourceRef[];
    providerUsed: 'gemini' | 'openai';
    modelUsed: string;
    structuredJson?: string;
  },
  contextUpdates?: Partial<{
    title: string;
    subjectId: string;
    chapterId: string;
    studioNoteIds: string[];
    resourceIds: string[];
    uploadedFiles: AssistantUploadedFileMeta[];
  }>
): Promise<{ userMsgId: string; assistantMsgId: string; nextCount: number }> {
  const userRef = doc(collection(db, 'assistantMessages'));
  const assistantRef = doc(collection(db, 'assistantMessages'));
  const threadRef = doc(db, 'assistantThreads', thread.id);
  const nextCount = Math.min(1000, (thread.messageCount || 0) + 2);

  const batch = writeBatch(db);
  batch.set(userRef, {
    ownerId: uid,
    workspaceId,
    threadId: thread.id,
    role: 'user',
    mode: userMessage.mode,
    content: (userMessage.content ?? '').slice(0, 60000),
    grounding: '',
    sourcesUsed: sanitizeSourcesUsed(userMessage.sourcesUsed),
    providerUsed: '',
    modelUsed: '',
    structuredJson: '',
    createdAt: serverTimestamp(),
  });

  batch.set(assistantRef, {
    ownerId: uid,
    workspaceId,
    threadId: thread.id,
    role: 'assistant',
    mode: assistantMessage.mode,
    content: (assistantMessage.content ?? '').slice(0, 120000),
    grounding: assistantMessage.grounding,
    sourcesUsed: sanitizeSourcesUsed(assistantMessage.sourcesUsed),
    providerUsed: assistantMessage.providerUsed,
    modelUsed: clip(assistantMessage.modelUsed, 80),
    structuredJson: (assistantMessage.structuredJson ?? '').slice(0, 100000),
    createdAt: serverTimestamp(),
  });

  const threadUpdates: Record<string, unknown> = {
    mode: assistantMessage.mode,
    lastGrounding: assistantMessage.grounding,
    messageCount: nextCount,
    lastMessagePreview: clip(assistantMessage.content.replace(/[#>*_`]/g, ' '), 180),
    updatedAt: serverTimestamp(),
  };
  if (contextUpdates?.title !== undefined) {
    threadUpdates.title = clip(contextUpdates.title, 120) || thread.title;
  }
  if (contextUpdates?.subjectId !== undefined) {
    threadUpdates.subjectId = sanitizeId(contextUpdates.subjectId);
  }
  if (contextUpdates?.chapterId !== undefined) {
    threadUpdates.chapterId = sanitizeId(contextUpdates.chapterId);
  }
  if (contextUpdates?.studioNoteIds !== undefined) {
    threadUpdates.studioNoteIds = sanitizeIdList(contextUpdates.studioNoteIds, 10);
  }
  if (contextUpdates?.resourceIds !== undefined) {
    threadUpdates.resourceIds = sanitizeIdList(contextUpdates.resourceIds, 10);
  }
  if (contextUpdates?.uploadedFiles !== undefined) {
    threadUpdates.uploadedFiles = sanitizeUploadedFiles(contextUpdates.uploadedFiles);
  }

  batch.update(threadRef, threadUpdates);

  try {
    await batch.commit();
    return { userMsgId: userRef.id, assistantMsgId: assistantRef.id, nextCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `assistantThreads/${thread.id}`);
  }
}

export async function loadAssistantMessages(
  uid: string,
  workspaceId: string,
  threadId: string
): Promise<AssistantMessageRecord[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'assistantMessages'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', workspaceId),
        where('threadId', '==', threadId),
        limit(120)
      )
    );
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AssistantMessageRecord, 'id'>),
      }))
      .sort((a, b) => {
        const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return ta - tb;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `assistantMessages?threadId=${threadId}`);
  }
}

export async function deleteAssistantThread(
  uid: string,
  workspaceId: string,
  thread: AssistantThreadRecord
): Promise<void> {
  try {
    const msgSnap = await getDocs(
      query(
        collection(db, 'assistantMessages'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', workspaceId),
        where('threadId', '==', thread.id),
        limit(250)
      )
    );
    const batch = writeBatch(db);
    for (const d of msgSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'assistantThreads', thread.id));
    await batch.commit();
    await logActivity(uid, workspaceId, 'Deleted AI study chat', 'ai_assistant', thread.title, thread.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `assistantThreads/${thread.id}`);
  }
}

export interface AssistantContextSourcePayload {
  kind: AssistantSourceRef['kind'];
  id: string;
  label: string;
  text: string;
  imageDataUrl?: string;
  mimeType?: string;
}

export function buildAssistantContextBundle(params: {
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  studioNotes: StudioNoteRecord[];
  resources: ResourceRecord[];
  selectedSubjectId: string;
  selectedChapterId: string;
  selectedNoteIds: string[];
  selectedResourceIds: string[];
  uploadedSources: AssistantContextSourcePayload[];
}): {
  subjectSummary: string;
  chapterSummary: string;
  sources: AssistantContextSourcePayload[];
  sourceRefs: AssistantSourceRef[];
} {
  const {
    subjects,
    chapters,
    topics,
    studioNotes,
    resources,
    selectedSubjectId,
    selectedChapterId,
    selectedNoteIds,
    selectedResourceIds,
    uploadedSources,
  } = params;

  const sources: AssistantContextSourcePayload[] = [];
  const sourceRefs: AssistantSourceRef[] = [];

  const subject = selectedSubjectId ? subjects.find((s) => s.id === selectedSubjectId) : undefined;
  const chapter = selectedChapterId ? chapters.find((c) => c.id === selectedChapterId) : undefined;

  let subjectSummary = '';
  if (subject) {
    const subjStats = calculateSubjectStats(subject, chapters);
    const subjChapters = chapters
      .filter((c) => c.subjectId === subject.id && !c.archived)
      .sort((a, b) => a.order - b.order)
      .slice(0, 35);
    const chapterLines = subjChapters.map((c) => {
      const prog = calculateChapterProgress(c, subject);
      return `- [id:${c.id}] ${c.number ? `${c.number}. ` : ''}${c.title} | status: ${c.status} | mastery: ${prog.percentage}% | confidence: ${c.confidence}/5 | difficulty: ${c.difficulty} | priority: ${c.priority} | est: ${c.estimatedMinutes}m | actual: ${c.actualMinutes}m${c.targetDate ? ` | target: ${c.targetDate}` : ''}`;
    });
    subjectSummary = [
      `Subject: ${subject.name} (${subjStats.chapterCount} chapters, ${subjStats.averageProgress}% mastery, ${subjStats.needsReviewCount} needs review)`,
      chapterLines.length ? `Chapters:\n${chapterLines.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    sourceRefs.push({ kind: 'subject', id: subject.id, label: subject.name });
  } else {
    // Provide compact workspace-wide subject snapshot so study plans & revision suggestions stay grounded!
    const activeSubjects = subjects.filter((s) => !s.archived).slice(0, 12);
    if (activeSubjects.length > 0) {
      const lines = activeSubjects.map((s) => {
        const st = calculateSubjectStats(s, chapters);
        const flagged = chapters
          .filter(
            (c) =>
              c.subjectId === s.id &&
              !c.archived &&
              (c.status === 'Needs review' || (c.confidence > 0 && c.confidence <= 2))
          )
          .slice(0, 5)
          .map((c) => `${c.title} (id:${c.id})`)
          .join(', ');
        return `- ${s.name}: ${st.chapterCount} chapters, ${st.averageProgress}% mastery, ${st.needsReviewCount} needs review${flagged ? ` | flagged: ${flagged}` : ''}`;
      });
      subjectSummary = `Workspace Subjects Snapshot:\n${lines.join('\n')}`;
    }
  }

  let chapterSummary = '';
  if (chapter) {
    const chSubj = subjects.find((s) => s.id === chapter.subjectId);
    const prog = calculateChapterProgress(chapter, chSubj);
    const chTopics = topics
      .filter((t) => t.chapterId === chapter.id && !t.archived)
      .sort((a, b) => a.order - b.order);
    const topicLines = chTopics.map((t) => `- [${t.completed ? 'x' : ' '}] ${t.title}`).join('\n');
    chapterSummary = [
      `Chapter: ${chapter.number ? `${chapter.number}. ` : ''}${chapter.title} [id:${chapter.id}]`,
      `Subject: ${chSubj?.name ?? 'Unknown'} | Status: ${chapter.status} | Mastery: ${prog.percentage}% | Confidence: ${chapter.confidence}/5 | Importance: ${chapter.importance}/5 | Difficulty: ${chapter.difficulty} | Priority: ${chapter.priority}`,
      `Estimated: ${chapter.estimatedMinutes}m | Actual: ${chapter.actualMinutes}m${chapter.targetDate ? ` | Target Date: ${chapter.targetDate}` : ''}`,
      chapter.description ? `Description: ${chapter.description}` : '',
      chTopics.length ? `Topics:\n${topicLines}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    sourceRefs.push({
      kind: 'chapter',
      id: chapter.id,
      label: chapter.number ? `${chapter.number}. ${chapter.title}` : chapter.title,
    });

    const personalNotesText = (chapter.personalNotes ?? '').trim();
    if (personalNotesText.length > 0) {
      sources.push({
        kind: 'chapter',
        id: chapter.id,
        label: `Personal Notes: ${chapter.title}`,
        text: personalNotesText.slice(0, 14000),
      });
    }
  }

  for (const noteId of selectedNoteIds.slice(0, 10)) {
    const note = studioNotes.find((n) => n.id === noteId && !n.archived);
    if (!note) continue;
    const text = (note.content || '').trim();
    sourceRefs.push({ kind: 'note', id: note.id, label: note.title });
    if (text.length > 0) {
      sources.push({
        kind: 'note',
        id: note.id,
        label: note.title,
        text: text.slice(0, 16000),
      });
    }
  }

  for (const resId of selectedResourceIds.slice(0, 10)) {
    const res = resources.find((r) => r.id === resId && !r.archived);
    if (!res) continue;
    const combinedText = [res.contentText || '', res.description || '']
      .map((t) => t.trim())
      .filter(Boolean)
      .join('\n\n');
    sourceRefs.push({ kind: 'resource', id: res.id, label: res.title });
    if (combinedText.length > 0) {
      sources.push({
        kind: 'resource',
        id: res.id,
        label: res.title,
        text: combinedText.slice(0, 16000),
      });
    }
  }

  for (const fileSrc of uploadedSources.slice(0, 5)) {
    sourceRefs.push({ kind: 'file', id: '', label: fileSrc.label });
    if ((fileSrc.text || '').trim().length > 0 || fileSrc.imageDataUrl) {
      sources.push(fileSrc);
    }
  }

  return { subjectSummary, chapterSummary, sources, sourceRefs };
}
