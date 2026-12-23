import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  MistakeCategory,
  MistakeRecord,
  MistakeStatus,
  QuestionCollection,
  QuestionDifficulty,
  QuestionRecord,
  QuestionResult,
  QuestionType,
  QuizAttemptAnswer,
  QuizAttemptRecord,
  QuizMode,
  TestAttachment,
  TestRecord,
  TestType,
} from '../types/assessment';
import { computeGradeFromPct, computeTestPercentage, isSafeHttpUrl, summarizeQuizResults } from './assessmentMath';
import { db, handleFirestoreError, OperationType } from './firebase';
import { logActivity } from './firestoreService';
import { addDaysToDateKey, getLocalDateKey } from './planningMath';

function clip(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function sanitizeIdPart(raw: string | undefined): string {
  return (raw ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function clipTags(tags: string[] | undefined, maxCount = 15, maxLen = 40): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags ?? []) {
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

function clampDec(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value * 100) / 100));
}

function safeUrl(raw: string | undefined): string {
  const t = clip(raw, 2000);
  if (!t) return '';
  return isSafeHttpUrl(t) ? t : '';
}

// ---------------------------------------------------------------------------
// Subscriptions (strictly owner-isolated & bounded with limit)
// ---------------------------------------------------------------------------

export function subscribeQuestionCollections(
  uid: string,
  workspaceId: string,
  onData: (items: QuestionCollection[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'questionCollections'),
    where('ownerId', '==', uid),
    where('workspaceId', '==', workspaceId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<QuestionCollection, 'id'>) }))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      onData(items);
    },
    (err) => {
      console.error('questionCollections listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeQuestions(
  uid: string,
  workspaceId: string,
  onData: (items: QuestionRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'questions'),
    where('ownerId', '==', uid),
    where('workspaceId', '==', workspaceId),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<QuestionRecord, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => {
      console.error('questions listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeQuizAttempts(
  uid: string,
  workspaceId: string,
  onData: (items: QuizAttemptRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'quizAttempts'),
    where('ownerId', '==', uid),
    where('workspaceId', '==', workspaceId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<QuizAttemptRecord, 'id'>) }))
        .sort((a, b) => (b.completedAtIso || '').localeCompare(a.completedAtIso || ''));
      onData(items);
    },
    (err) => {
      console.error('quizAttempts listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeMistakeLogs(
  uid: string,
  workspaceId: string,
  onData: (items: MistakeRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'mistakeLogs'),
    where('ownerId', '==', uid),
    where('workspaceId', '==', workspaceId),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MistakeRecord, 'id'>) }))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      onData(items);
    },
    (err) => {
      console.error('mistakeLogs listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeTestRecords(
  uid: string,
  workspaceId: string,
  onData: (items: TestRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'testRecords'),
    where('ownerId', '==', uid),
    where('workspaceId', '==', workspaceId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TestRecord, 'id'>) }))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      onData(items);
    },
    (err) => {
      console.error('testRecords listener error:', err);
      onError?.(err);
    }
  );
}

// ---------------------------------------------------------------------------
// Question Collections CRUD
// ---------------------------------------------------------------------------

export async function createQuestionCollection(
  uid: string,
  workspaceId: string,
  input: { title: string; description?: string; subjectId?: string; color?: string; order?: number }
): Promise<string> {
  const ref = doc(collection(db, 'questionCollections'));
  const title = clip(input.title, 100);
  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      subjectId: sanitizeIdPart(input.subjectId),
      title,
      description: clip(input.description, 400),
      color: /^#[0-9a-fA-F]{6}$/.test(input.color ?? '') ? input.color : '#FF6A00',
      order: clampNum(input.order ?? 0, 0, 10000),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, workspaceId, 'Created question collection', 'collection', title, ref.id);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `questionCollections/${ref.id}`);
  }
}

export async function updateQuestionCollection(
  collectionId: string,
  updates: Partial<{ title: string; description: string; subjectId: string; color: string; order: number; archived: boolean }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) payload.title = clip(updates.title, 100);
  if (updates.description !== undefined) payload.description = clip(updates.description, 400);
  if (updates.subjectId !== undefined) payload.subjectId = sanitizeIdPart(updates.subjectId);
  if (updates.color !== undefined) {
    payload.color = /^#[0-9a-fA-F]{6}$/.test(updates.color) ? updates.color : '#FF6A00';
  }
  if (updates.order !== undefined) payload.order = clampNum(updates.order, 0, 10000);
  if (updates.archived !== undefined) payload.archived = updates.archived;
  try {
    await updateDoc(doc(db, 'questionCollections', collectionId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `questionCollections/${collectionId}`);
  }
}

export async function deleteQuestionCollection(collectionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'questionCollections', collectionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `questionCollections/${collectionId}`);
  }
}

// ---------------------------------------------------------------------------
// Questions CRUD
// ---------------------------------------------------------------------------

export interface QuestionInput {
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  collectionId?: string;
  questionText: string;
  questionType: QuestionType;
  options?: string[];
  correctOptionIndex?: number | null;
  answerText?: string;
  marks?: number;
  difficulty?: QuestionDifficulty;
  source?: string;
  year?: string;
  tags?: string[];
  attachmentUrl?: string;
  attachmentName?: string;
  markedForLater?: boolean;
  nextReattemptDate?: string;
}

export async function createQuestion(
  uid: string,
  workspaceId: string,
  input: QuestionInput
): Promise<string> {
  const ref = doc(collection(db, 'questions'));
  const cleanOptions = (input.options ?? []).map((o) => clip(o, 250)).filter(Boolean).slice(0, 6);
  const correctIdx =
    typeof input.correctOptionIndex === 'number' &&
    input.correctOptionIndex >= 0 &&
    input.correctOptionIndex < cleanOptions.length
      ? input.correctOptionIndex
      : null;

  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      subjectId: sanitizeIdPart(input.subjectId),
      chapterId: sanitizeIdPart(input.chapterId),
      topicId: sanitizeIdPart(input.topicId),
      collectionId: sanitizeIdPart(input.collectionId),
      questionText: clip(input.questionText, 4000),
      questionType: input.questionType,
      options: cleanOptions,
      correctOptionIndex: correctIdx,
      answerText: clip(input.answerText, 4000),
      marks: clampDec(input.marks ?? 1, 0, 100),
      difficulty: input.difficulty ?? 'Medium',
      source: clip(input.source, 120),
      year: clip(input.year, 20),
      tags: clipTags(input.tags),
      attachmentUrl: safeUrl(input.attachmentUrl),
      attachmentName: clip(input.attachmentName, 160),
      markedForLater: Boolean(input.markedForLater),
      attemptCount: 0,
      correctCount: 0,
      incorrectCount: 0,
      lastResult: '',
      lastAttemptedAt: '',
      nextReattemptDate: clip(input.nextReattemptDate, 20),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, workspaceId, 'Added question', 'question', clip(input.questionText, 120), ref.id);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `questions/${ref.id}`);
  }
}

export async function updateQuestion(
  questionId: string,
  updates: Partial<
    QuestionInput & {
      attemptCount: number;
      correctCount: number;
      incorrectCount: number;
      lastResult: QuestionResult;
      lastAttemptedAt: string;
      archived: boolean;
    }
  >
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.subjectId !== undefined) payload.subjectId = sanitizeIdPart(updates.subjectId);
  if (updates.chapterId !== undefined) payload.chapterId = sanitizeIdPart(updates.chapterId);
  if (updates.topicId !== undefined) payload.topicId = sanitizeIdPart(updates.topicId);
  if (updates.collectionId !== undefined) payload.collectionId = sanitizeIdPart(updates.collectionId);
  if (updates.questionText !== undefined) payload.questionText = clip(updates.questionText, 4000);
  if (updates.questionType !== undefined) payload.questionType = updates.questionType;
  if (updates.options !== undefined) {
    payload.options = updates.options.map((o) => clip(o, 250)).filter(Boolean).slice(0, 6);
  }
  if (updates.correctOptionIndex !== undefined) {
    payload.correctOptionIndex =
      typeof updates.correctOptionIndex === 'number' && updates.correctOptionIndex >= 0
        ? clampNum(updates.correctOptionIndex, 0, 5)
        : null;
  }
  if (updates.answerText !== undefined) payload.answerText = clip(updates.answerText, 4000);
  if (updates.marks !== undefined) payload.marks = clampDec(updates.marks, 0, 100);
  if (updates.difficulty !== undefined) payload.difficulty = updates.difficulty;
  if (updates.source !== undefined) payload.source = clip(updates.source, 120);
  if (updates.year !== undefined) payload.year = clip(updates.year, 20);
  if (updates.tags !== undefined) payload.tags = clipTags(updates.tags);
  if (updates.attachmentUrl !== undefined) payload.attachmentUrl = safeUrl(updates.attachmentUrl);
  if (updates.attachmentName !== undefined) payload.attachmentName = clip(updates.attachmentName, 160);
  if (updates.markedForLater !== undefined) payload.markedForLater = updates.markedForLater;
  if (updates.attemptCount !== undefined) payload.attemptCount = clampNum(updates.attemptCount, 0, 100000);
  if (updates.correctCount !== undefined) payload.correctCount = clampNum(updates.correctCount, 0, 100000);
  if (updates.incorrectCount !== undefined) payload.incorrectCount = clampNum(updates.incorrectCount, 0, 100000);
  if (updates.lastResult !== undefined) payload.lastResult = updates.lastResult;
  if (updates.lastAttemptedAt !== undefined) payload.lastAttemptedAt = clip(updates.lastAttemptedAt, 40);
  if (updates.nextReattemptDate !== undefined) payload.nextReattemptDate = clip(updates.nextReattemptDate, 20);
  if (updates.archived !== undefined) payload.archived = updates.archived;

  try {
    await updateDoc(doc(db, 'questions', questionId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `questions/${questionId}`);
  }
}

export async function deleteQuestion(questionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'questions', questionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `questions/${questionId}`);
  }
}

// ---------------------------------------------------------------------------
// Quiz Attempts
// ---------------------------------------------------------------------------

export async function recordQuizAttempt(
  uid: string,
  workspaceId: string,
  input: {
    title: string;
    mode: QuizMode;
    subjectId?: string;
    chapterId?: string;
    collectionId?: string;
    results: QuizAttemptAnswer[];
    questionsById: Map<string, QuestionRecord>;
    timeLimitSeconds?: number;
    timeSpentSeconds: number;
    startedAtIso: string;
  }
): Promise<string> {
  const summary = summarizeQuizResults(input.results);
  const completedAtIso = new Date().toISOString();
  const todayKey = getLocalDateKey();
  const attemptRef = doc(collection(db, 'quizAttempts'));

  const batch = writeBatch(db);
  batch.set(attemptRef, {
    ownerId: uid,
    workspaceId,
    title: clip(input.title, 140),
    mode: input.mode,
    subjectId: sanitizeIdPart(input.subjectId),
    chapterId: sanitizeIdPart(input.chapterId),
    collectionId: sanitizeIdPart(input.collectionId),
    questionIds: input.results.map((r) => r.questionId).slice(0, 100),
    results: input.results.slice(0, 100).map((r) => ({
      questionId: r.questionId,
      result: r.result,
      selectedOptionIndex: r.selectedOptionIndex,
      userAnswerText: clip(r.userAnswerText, 500),
      marksAwarded: clampDec(r.marksAwarded, 0, 100),
      maxMarks: clampDec(r.maxMarks, 0, 100),
      timeSpentSeconds: clampNum(r.timeSpentSeconds, 0, 86400),
    })),
    totalQuestions: summary.totalQuestions,
    correctCount: summary.correctCount,
    partialCount: summary.partialCount,
    incorrectCount: summary.incorrectCount,
    scorePct: summary.scorePct,
    timeLimitSeconds: clampNum(input.timeLimitSeconds ?? 0, 0, 86400),
    timeSpentSeconds: clampNum(input.timeSpentSeconds, 0, 86400),
    startedAtIso: clip(input.startedAtIso, 40),
    completedAtIso,
    createdAt: serverTimestamp(),
  });

  // Update question counters (limit batch updates to keep rule evaluation fast)
  const limitedResults = input.results.slice(0, 40);
  for (const r of limitedResults) {
    const q = input.questionsById.get(r.questionId);
    if (!q) continue;
    const nextAttemptCount = (q.attemptCount ?? 0) + 1;
    const nextCorrect = (q.correctCount ?? 0) + (r.result === 'correct' ? 1 : 0);
    const nextIncorrect = (q.incorrectCount ?? 0) + (r.result === 'incorrect' ? 1 : 0);
    const nextReattemptDate =
      r.result === 'incorrect'
        ? addDaysToDateKey(todayKey, 1)
        : r.result === 'partial'
        ? addDaysToDateKey(todayKey, 3)
        : '';
    batch.update(doc(db, 'questions', q.id), {
      attemptCount: nextAttemptCount,
      correctCount: nextCorrect,
      incorrectCount: nextIncorrect,
      lastResult: r.result,
      lastAttemptedAt: completedAtIso,
      nextReattemptDate,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    await logActivity(
      uid,
      workspaceId,
      `Completed quiz (${summary.scorePct}%)`,
      'quiz_attempt',
      clip(input.title, 120),
      attemptRef.id
    );
    return attemptRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `quizAttempts/${attemptRef.id}`);
  }
}

// ---------------------------------------------------------------------------
// Mistake Notebook CRUD
// ---------------------------------------------------------------------------

export interface MistakeInput {
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  questionId?: string;
  testId?: string;
  title: string;
  category: MistakeCategory;
  whatWentWrong?: string;
  correctMethod?: string;
  preventionNote?: string;
  date?: string;
  reattemptDate?: string;
  status?: MistakeStatus;
  linkedRevisionId?: string;
  linkedTaskId?: string;
}

export async function createMistake(
  uid: string,
  workspaceId: string,
  input: MistakeInput
): Promise<string> {
  const ref = doc(collection(db, 'mistakeLogs'));
  const todayKey = getLocalDateKey();
  const title = clip(input.title, 160);
  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      subjectId: sanitizeIdPart(input.subjectId),
      chapterId: sanitizeIdPart(input.chapterId),
      topicId: sanitizeIdPart(input.topicId),
      questionId: sanitizeIdPart(input.questionId),
      testId: sanitizeIdPart(input.testId),
      title,
      category: input.category,
      whatWentWrong: clip(input.whatWentWrong, 2000),
      correctMethod: clip(input.correctMethod, 2000),
      preventionNote: clip(input.preventionNote, 1000),
      date: clip(input.date || todayKey, 20),
      reattemptDate: clip(input.reattemptDate, 20),
      status: input.status ?? 'open',
      reattemptCount: 0,
      linkedRevisionId: sanitizeIdPart(input.linkedRevisionId),
      linkedTaskId: sanitizeIdPart(input.linkedTaskId),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, workspaceId, 'Logged mistake', 'mistake', title, ref.id);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `mistakeLogs/${ref.id}`);
  }
}

export async function updateMistake(
  mistakeId: string,
  updates: Partial<MistakeInput & { reattemptCount: number; archived: boolean }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.subjectId !== undefined) payload.subjectId = sanitizeIdPart(updates.subjectId);
  if (updates.chapterId !== undefined) payload.chapterId = sanitizeIdPart(updates.chapterId);
  if (updates.topicId !== undefined) payload.topicId = sanitizeIdPart(updates.topicId);
  if (updates.questionId !== undefined) payload.questionId = sanitizeIdPart(updates.questionId);
  if (updates.testId !== undefined) payload.testId = sanitizeIdPart(updates.testId);
  if (updates.title !== undefined) payload.title = clip(updates.title, 160);
  if (updates.category !== undefined) payload.category = updates.category;
  if (updates.whatWentWrong !== undefined) payload.whatWentWrong = clip(updates.whatWentWrong, 2000);
  if (updates.correctMethod !== undefined) payload.correctMethod = clip(updates.correctMethod, 2000);
  if (updates.preventionNote !== undefined) payload.preventionNote = clip(updates.preventionNote, 1000);
  if (updates.date !== undefined) payload.date = clip(updates.date, 20);
  if (updates.reattemptDate !== undefined) payload.reattemptDate = clip(updates.reattemptDate, 20);
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.reattemptCount !== undefined) payload.reattemptCount = clampNum(updates.reattemptCount, 0, 10000);
  if (updates.linkedRevisionId !== undefined) payload.linkedRevisionId = sanitizeIdPart(updates.linkedRevisionId);
  if (updates.linkedTaskId !== undefined) payload.linkedTaskId = sanitizeIdPart(updates.linkedTaskId);
  if (updates.archived !== undefined) payload.archived = updates.archived;

  try {
    await updateDoc(doc(db, 'mistakeLogs', mistakeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `mistakeLogs/${mistakeId}`);
  }
}

export async function deleteMistake(mistakeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'mistakeLogs', mistakeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `mistakeLogs/${mistakeId}`);
  }
}

// ---------------------------------------------------------------------------
// Tests & Exams CRUD
// ---------------------------------------------------------------------------

export interface TestInput {
  name: string;
  subjectId?: string;
  subjectIds?: string[];
  chapterIds?: string[];
  testType: TestType;
  date: string;
  maxMarks: number;
  marksObtained: number | null;
  timeAllowedMinutes?: number;
  timeTakenMinutes?: number;
  grade?: string;
  weakTopics?: string[];
  mistakesSummary?: string;
  improvementNotes?: string;
  attachments?: TestAttachment[];
  linkedEventId?: string;
}

function cleanAttachments(raw: TestAttachment[] | undefined): TestAttachment[] {
  const out: TestAttachment[] = [];
  for (const a of raw ?? []) {
    const name = clip(a.name, 160);
    if (!name) continue;
    if (a.kind === 'link') {
      const u = safeUrl(a.url);
      if (!u) continue;
      out.push({ name, url: u, kind: 'link' });
    } else {
      out.push({ name, url: '', kind: 'file_ref' });
    }
    if (out.length >= 10) break;
  }
  return out;
}

export async function createTestRecord(
  uid: string,
  workspaceId: string,
  input: TestInput
): Promise<string> {
  const ref = doc(collection(db, 'testRecords'));
  const maxMarks = clampDec(input.maxMarks || 100, 1, 10000);
  const marksObtained =
    input.marksObtained !== null && input.marksObtained !== undefined && Number.isFinite(input.marksObtained)
      ? clampDec(input.marksObtained, 0, maxMarks)
      : null;
  const pct = computeTestPercentage(marksObtained, maxMarks);
  const name = clip(input.name, 160);

  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      name,
      subjectId: sanitizeIdPart(input.subjectId),
      subjectIds: (input.subjectIds ?? []).map(sanitizeIdPart).filter(Boolean).slice(0, 15),
      chapterIds: (input.chapterIds ?? []).map(sanitizeIdPart).filter(Boolean).slice(0, 30),
      testType: input.testType,
      date: clip(input.date || getLocalDateKey(), 20),
      maxMarks,
      marksObtained,
      percentage: pct,
      timeAllowedMinutes: clampNum(input.timeAllowedMinutes ?? 0, 0, 1440),
      timeTakenMinutes: clampNum(input.timeTakenMinutes ?? 0, 0, 1440),
      grade: clip(input.grade || computeGradeFromPct(pct), 20),
      weakTopics: clipTags(input.weakTopics, 20, 80),
      mistakesSummary: clip(input.mistakesSummary, 2000),
      improvementNotes: clip(input.improvementNotes, 2000),
      attachments: cleanAttachments(input.attachments),
      linkedEventId: sanitizeIdPart(input.linkedEventId),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, workspaceId, 'Recorded test', 'test', name, ref.id);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `testRecords/${ref.id}`);
  }
}

export async function updateTestRecord(
  testId: string,
  updates: Partial<TestInput & { archived: boolean }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) payload.name = clip(updates.name, 160);
  if (updates.subjectId !== undefined) payload.subjectId = sanitizeIdPart(updates.subjectId);
  if (updates.subjectIds !== undefined) {
    payload.subjectIds = updates.subjectIds.map(sanitizeIdPart).filter(Boolean).slice(0, 15);
  }
  if (updates.chapterIds !== undefined) {
    payload.chapterIds = updates.chapterIds.map(sanitizeIdPart).filter(Boolean).slice(0, 30);
  }
  if (updates.testType !== undefined) payload.testType = updates.testType;
  if (updates.date !== undefined) payload.date = clip(updates.date, 20);
  if (updates.maxMarks !== undefined) payload.maxMarks = clampDec(updates.maxMarks, 1, 10000);
  if (updates.marksObtained !== undefined) {
    payload.marksObtained =
      updates.marksObtained === null ? null : clampDec(updates.marksObtained, 0, 10000);
  }
  if (updates.maxMarks !== undefined || updates.marksObtained !== undefined) {
    const pct = computeTestPercentage(updates.marksObtained ?? null, updates.maxMarks ?? 0);
    if (updates.maxMarks !== undefined && updates.marksObtained !== undefined) {
      payload.percentage = pct;
      if (updates.grade === undefined) payload.grade = clip(computeGradeFromPct(pct), 20);
    }
  }
  if (updates.timeAllowedMinutes !== undefined) {
    payload.timeAllowedMinutes = clampNum(updates.timeAllowedMinutes, 0, 1440);
  }
  if (updates.timeTakenMinutes !== undefined) {
    payload.timeTakenMinutes = clampNum(updates.timeTakenMinutes, 0, 1440);
  }
  if (updates.grade !== undefined) payload.grade = clip(updates.grade, 20);
  if (updates.weakTopics !== undefined) payload.weakTopics = clipTags(updates.weakTopics, 20, 80);
  if (updates.mistakesSummary !== undefined) payload.mistakesSummary = clip(updates.mistakesSummary, 2000);
  if (updates.improvementNotes !== undefined) payload.improvementNotes = clip(updates.improvementNotes, 2000);
  if (updates.attachments !== undefined) payload.attachments = cleanAttachments(updates.attachments);
  if (updates.linkedEventId !== undefined) payload.linkedEventId = sanitizeIdPart(updates.linkedEventId);
  if (updates.archived !== undefined) payload.archived = updates.archived;

  try {
    await updateDoc(doc(db, 'testRecords', testId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `testRecords/${testId}`);
  }
}

export async function deleteTestRecord(testId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'testRecords', testId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `testRecords/${testId}`);
  }
}
