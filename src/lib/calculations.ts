import type { Timestamp } from 'firebase/firestore';
import {
  ALL_MILESTONE_KEYS,
  type Chapter,
  type ChapterStatus,
  MILESTONE_DEFINITIONS,
  type MilestoneKey,
  NOTES_AVAILABILITY_FLAGS,
  type NotesAvailability,
  type NotesFlagDefinition,
  type NotesFlagKey,
  type ResourceRecord,
  type Subject,
} from '../types/kmax';

export interface ChapterProgressBreakdown {
  completed: number;
  total: number;
  percentage: number;
  formulaText: string;
}

export function getMilestoneLabel(subject: Subject | undefined, key: MilestoneKey): string {
  const custom = subject?.checklistLabels?.[key];
  if (custom && custom.trim().length > 0) return custom.trim();
  return MILESTONE_DEFINITIONS.find((m) => m.key === key)?.defaultLabel ?? key;
}

/**
 * Computes mastery progress strictly from enabled learning milestones.
 * softCopyNotes and hardCopyNotes are NEVER included in this calculation.
 */
export function calculateChapterProgress(
  chapter: Chapter,
  subject?: Subject
): ChapterProgressBreakdown {
  const enabledKeys: MilestoneKey[] =
    subject && subject.enabledMilestones.length > 0
      ? subject.enabledMilestones
      : ALL_MILESTONE_KEYS;

  const uniqueKeys = Array.from(new Set(enabledKeys));
  let completed = 0;
  for (const key of uniqueKeys) {
    if (chapter.checklist?.[key] === true) {
      completed += 1;
    }
  }
  const total = uniqueKeys.length;
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);
  const formulaText = `${completed} of ${total} learning milestones completed (${percentage}%)`;

  return { completed, total, percentage, formulaText };
}

export function deriveAutoStatus(progress: ChapterProgressBreakdown): ChapterStatus {
  if (progress.total > 0 && progress.completed === progress.total) {
    return 'Completed';
  }
  if (progress.completed > 0) {
    return 'In progress';
  }
  return 'Not started';
}

export function getChapterNotesFlag(chapter: Chapter, key: string): boolean {
  if (!chapter) return false;
  if ((chapter as unknown as Record<string, unknown>)[key] === true) return true;
  if (chapter.customNotesFlags && chapter.customNotesFlags[key] === true) return true;
  return false;
}

export function getActiveNotesFlags(
  chapter?: Pick<Chapter, 'notesAvailabilityLabels'> | null,
  subject?: Pick<Subject, 'notesAvailabilityLabels'> | null
): NotesFlagDefinition[] {
  if (chapter?.notesAvailabilityLabels && chapter.notesAvailabilityLabels.length > 0) {
    return chapter.notesAvailabilityLabels;
  }
  if (subject?.notesAvailabilityLabels && subject.notesAvailabilityLabels.length > 0) {
    return subject.notesAvailabilityLabels;
  }
  return NOTES_AVAILABILITY_FLAGS;
}

export function getNotesReadiness(
  chapter: Chapter,
  subject?: Pick<Subject, 'notesAvailabilityLabels'> | null
): {
  available: number;
  total: number;
  percentage: number;
} {
  const activeFlags = getActiveNotesFlags(chapter, subject);
  const total = activeFlags.length;
  let available = 0;
  for (const flag of activeFlags) {
    if (getChapterNotesFlag(chapter, flag.key)) available += 1;
  }
  return {
    available,
    total,
    percentage: total === 0 ? 0 : Math.round((available / total) * 100),
  };
}

export function getNotesAvailability(chapter: Pick<Chapter, 'softCopyNotes' | 'hardCopyNotes'>): NotesAvailability {
  if (chapter.softCopyNotes && chapter.hardCopyNotes) return 'Both available';
  if (chapter.softCopyNotes) return 'Soft copy only';
  if (chapter.hardCopyNotes) return 'Hard copy only';
  return 'No notes';
}

export interface SubjectStats {
  subjectId: string;
  chapterCount: number;
  archivedChapterCount: number;
  completedCount: number;
  inProgressCount: number;
  notStartedCount: number;
  needsReviewCount: number;
  averageProgress: number;
  softCopyCount: number;
  hardCopyCount: number;
  bothNotesCount: number;
  missingNotesCount: number;
  textbookPdfCount: number;
  questionBankCount: number;
  handwrittenCount: number;
  printableCount: number;
  allSixNotesCount: number;
  noNotesAtAllCount: number;
}

export function calculateSubjectStats(subject: Subject, chapters: Chapter[]): SubjectStats {
  const allForSubject = chapters.filter((c) => c.subjectId === subject.id);
  const subjectChapters = allForSubject.filter((c) => !c.archived);
  const archivedChapterCount = allForSubject.length - subjectChapters.length;
  const chapterCount = subjectChapters.length;

  let completedCount = 0;
  let inProgressCount = 0;
  let notStartedCount = 0;
  let needsReviewCount = 0;
  let progressSum = 0;
  let softCopyCount = 0;
  let hardCopyCount = 0;
  let bothNotesCount = 0;
  let missingNotesCount = 0;
  let textbookPdfCount = 0;
  let questionBankCount = 0;
  let handwrittenCount = 0;
  let printableCount = 0;
  let allSixNotesCount = 0;
  let noNotesAtAllCount = 0;

  for (const ch of subjectChapters) {
    if (ch.status === 'Completed') completedCount += 1;
    else if (ch.status === 'In progress') inProgressCount += 1;
    else if (ch.status === 'Needs review') needsReviewCount += 1;
    else notStartedCount += 1;

    progressSum += calculateChapterProgress(ch, subject).percentage;

    if (ch.softCopyNotes) softCopyCount += 1;
    if (ch.hardCopyNotes) hardCopyCount += 1;
    if (ch.softCopyNotes && ch.hardCopyNotes) bothNotesCount += 1;
    if (!ch.softCopyNotes && !ch.hardCopyNotes) missingNotesCount += 1;
    if (ch.textbookPdfAvailable) textbookPdfCount += 1;
    if (ch.questionBankAvailable) questionBankCount += 1;
    if (ch.handwrittenNotesAvailable) handwrittenCount += 1;
    if (ch.printableVersionAvailable) printableCount += 1;

    const readiness = getNotesReadiness(ch);
    if (readiness.available === readiness.total) allSixNotesCount += 1;
    if (readiness.available === 0) noNotesAtAllCount += 1;
  }

  return {
    subjectId: subject.id,
    chapterCount,
    archivedChapterCount,
    completedCount,
    inProgressCount,
    notStartedCount,
    needsReviewCount,
    averageProgress: chapterCount === 0 ? 0 : Math.round(progressSum / chapterCount),
    softCopyCount,
    hardCopyCount,
    bothNotesCount,
    missingNotesCount,
    textbookPdfCount,
    questionBankCount,
    handwrittenCount,
    printableCount,
    allSixNotesCount,
    noNotesAtAllCount,
  };
}

export interface WorkspaceStats {
  activeSubjectsCount: number;
  totalChapters: number;
  archivedChaptersCount: number;
  completedChapters: number;
  inProgressChapters: number;
  notStartedChapters: number;
  needsReviewChapters: number;
  overallProgress: number;
  softCopyCount: number;
  hardCopyCount: number;
  bothNotesCount: number;
  missingNotesCount: number;
  textbookPdfCount: number;
  questionBankCount: number;
  handwrittenCount: number;
  printableCount: number;
  allSixNotesCount: number;
  noNotesAtAllCount: number;
  lowConfidenceCount: number;
  subjectStats: Record<string, SubjectStats>;
}

export function calculateWorkspaceStats(
  subjects: Subject[],
  chapters: Chapter[]
): WorkspaceStats {
  const activeSubjects = subjects.filter((s) => s.enabled && !s.archived);
  const activeSubjectMap = new Map(activeSubjects.map((s) => [s.id, s]));
  const inActiveSubjects = chapters.filter((c) => activeSubjectMap.has(c.subjectId));
  const activeChapters = inActiveSubjects.filter((c) => !c.archived);
  const archivedChaptersCount = inActiveSubjects.length - activeChapters.length;

  let completedChapters = 0;
  let inProgressChapters = 0;
  let notStartedChapters = 0;
  let needsReviewChapters = 0;
  let progressSum = 0;
  let softCopyCount = 0;
  let hardCopyCount = 0;
  let bothNotesCount = 0;
  let missingNotesCount = 0;
  let textbookPdfCount = 0;
  let questionBankCount = 0;
  let handwrittenCount = 0;
  let printableCount = 0;
  let allSixNotesCount = 0;
  let noNotesAtAllCount = 0;
  let lowConfidenceCount = 0;

  for (const ch of activeChapters) {
    const subj = activeSubjectMap.get(ch.subjectId);
    if (ch.status === 'Completed') completedChapters += 1;
    else if (ch.status === 'In progress') inProgressChapters += 1;
    else if (ch.status === 'Needs review') needsReviewChapters += 1;
    else notStartedChapters += 1;

    progressSum += calculateChapterProgress(ch, subj).percentage;

    if (ch.softCopyNotes) softCopyCount += 1;
    if (ch.hardCopyNotes) hardCopyCount += 1;
    if (ch.softCopyNotes && ch.hardCopyNotes) bothNotesCount += 1;
    if (!ch.softCopyNotes && !ch.hardCopyNotes) missingNotesCount += 1;
    if (ch.textbookPdfAvailable) textbookPdfCount += 1;
    if (ch.questionBankAvailable) questionBankCount += 1;
    if (ch.handwrittenNotesAvailable) handwrittenCount += 1;
    if (ch.printableVersionAvailable) printableCount += 1;

    const readiness = getNotesReadiness(ch);
    if (readiness.available === readiness.total) allSixNotesCount += 1;
    if (readiness.available === 0) noNotesAtAllCount += 1;

    if (ch.confidence > 0 && ch.confidence <= 2) lowConfidenceCount += 1;
  }

  const subjectStats: Record<string, SubjectStats> = {};
  for (const subj of subjects) {
    subjectStats[subj.id] = calculateSubjectStats(subj, chapters);
  }

  const totalChapters = activeChapters.length;
  return {
    activeSubjectsCount: activeSubjects.length,
    totalChapters,
    archivedChaptersCount,
    completedChapters,
    inProgressChapters,
    notStartedChapters,
    needsReviewChapters,
    overallProgress: totalChapters === 0 ? 0 : Math.round(progressSum / totalChapters),
    softCopyCount,
    hardCopyCount,
    bothNotesCount,
    missingNotesCount,
    textbookPdfCount,
    questionBankCount,
    handwrittenCount,
    printableCount,
    allSixNotesCount,
    noNotesAtAllCount,
    lowConfidenceCount,
    subjectStats,
  };
}

export function getDaysUntilDate(dateStr?: string): number | null {
  if (!dateStr) return null;
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = parsed.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function formatMinutes(minutes: number): string {
  if (!minutes || minutes <= 0) return '—';
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function formatTimestamp(ts?: Timestamp | string | null): string {
  if (!ts) return '—';
  let date: Date | null = null;
  if (typeof ts === 'string') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  } else if (typeof ts === 'object' && 'toDate' in ts && typeof ts.toDate === 'function') {
    date = ts.toDate();
  }
  if (!date) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface ResourceStats {
  total: number;
  archivedCount: number;
  softCopyCount: number;
  hardCopyCount: number;
  bothCopyCount: number;
  missingCopyCount: number;
  reviewedCount: number;
  printedCount: number;
  linkedChaptersCount: number;
}

export function getResourcesForChapter(
  resources: ResourceRecord[],
  chapterId: string,
  includeArchived = false
): ResourceRecord[] {
  return resources.filter((r) => {
    if (!includeArchived && r.archived) return false;
    if (r.chapterId === chapterId) return true;
    return (r.additionalChapterIds ?? []).includes(chapterId);
  });
}

export function calculateResourceStats(
  resources: ResourceRecord[],
  subjectId?: string
): ResourceStats {
  const scoped = subjectId
    ? resources.filter((r) => r.subjectId === subjectId)
    : resources;
  const active = scoped.filter((r) => !r.archived);
  const archivedCount = scoped.length - active.length;
  const chapterIds = new Set<string>();

  let softCopyCount = 0;
  let hardCopyCount = 0;
  let bothCopyCount = 0;
  let missingCopyCount = 0;
  let reviewedCount = 0;
  let printedCount = 0;

  for (const r of active) {
    if (r.softCopy) softCopyCount += 1;
    if (r.hardCopy) hardCopyCount += 1;
    if (r.softCopy && r.hardCopy) bothCopyCount += 1;
    if (!r.softCopy && !r.hardCopy) missingCopyCount += 1;
    if (r.reviewed) reviewedCount += 1;
    if (r.printed) printedCount += 1;
    if (r.chapterId) chapterIds.add(r.chapterId);
    for (const cid of r.additionalChapterIds ?? []) {
      if (cid) chapterIds.add(cid);
    }
  }

  return {
    total: active.length,
    archivedCount,
    softCopyCount,
    hardCopyCount,
    bothCopyCount,
    missingCopyCount,
    reviewedCount,
    printedCount,
    linkedChaptersCount: chapterIds.size,
  };
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

