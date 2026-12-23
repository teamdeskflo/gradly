import type { Chapter } from '../types/kmax';
import {
  DEFAULT_REVISION_INTERVALS,
  type RevisionItemRecord,
  type RevisionLogRecord,
  type RevisionPriorityBreakdown,
  type RevisionPriorityLevel,
} from '../types/revision';
import { diffDays, getLocalDateKey, shiftDateKey } from './planningMath';

export function sanitizeIntervals(raw: number[] | string): number[] {
  const nums = Array.isArray(raw)
    ? raw
    : raw
        .split(/[\s,;]+/)
        .map((s) => Number(s.trim()));

  const cleaned: number[] = [];
  for (const n of nums) {
    if (!Number.isFinite(n)) continue;
    const rounded = Math.round(n);
    if (rounded >= 1 && rounded <= 365) {
      cleaned.push(rounded);
    }
    if (cleaned.length >= 12) break;
  }
  return cleaned.length > 0 ? cleaned : [...DEFAULT_REVISION_INTERVALS];
}

export function formatIntervalsSummary(intervals: number[]): string {
  const list = sanitizeIntervals(intervals);
  return list.map((d) => `${d}d`).join(' · ');
}

export type RevisionBucket = 'overdue' | 'due_today' | 'upcoming' | 'paused' | 'mastered' | 'archived';

export function getRevisionBucket(
  item: RevisionItemRecord,
  todayKey = getLocalDateKey()
): RevisionBucket {
  if (item.status === 'archived') return 'archived';
  if (item.status === 'paused') return 'paused';
  if (item.status === 'mastered') return 'mastered';
  if (!item.dueDate || item.dueDate < todayKey) return 'overdue';
  if (item.dueDate === todayKey) return 'due_today';
  return 'upcoming';
}

export function computeNextIntervalSchedule(params: {
  intervals: number[];
  currentStepIndex: number;
  confidenceBefore: number;
  confidenceAfter: number;
  autoAdjustByConfidence: boolean;
  baseDateKey?: string;
}): {
  nextStepIndex: number;
  intervalDays: number;
  nextDueDate: string;
  adaptationNote: string;
} {
  const safeIntervals = sanitizeIntervals(params.intervals);
  const clampedCur = Math.min(Math.max(0, Math.round(params.currentStepIndex)), safeIntervals.length - 1);
  const baseDate = params.baseDateKey || getLocalDateKey();
  const after = Math.min(5, Math.max(1, Math.round(params.confidenceAfter)));
  const before = Math.min(5, Math.max(0, Math.round(params.confidenceBefore)));

  let nextStepIndex = Math.min(safeIntervals.length - 1, clampedCur + 1);
  let adaptationNote = 'Advanced to next interval step.';

  if (params.autoAdjustByConfidence) {
    if (after <= 2) {
      nextStepIndex = 0;
      adaptationNote = `Low post-revision confidence (${after}/5): reset to ${safeIntervals[0]}d check-in.`;
    } else if (after === 3) {
      nextStepIndex = clampedCur;
      adaptationNote = `Moderate confidence (3/5): repeating ${safeIntervals[nextStepIndex]}d interval.`;
    } else if (after >= 4 && before > 0 && after < before) {
      nextStepIndex = clampedCur;
      adaptationNote = `Confidence dipped (${before} -> ${after}/5): holding at ${safeIntervals[nextStepIndex]}d interval.`;
    } else {
      nextStepIndex = Math.min(safeIntervals.length - 1, clampedCur + 1);
      adaptationNote = `Confidence ${after}/5: advancing to ${safeIntervals[nextStepIndex]}d interval.`;
    }
  } else {
    adaptationNote = `Fixed progression: advancing to ${safeIntervals[nextStepIndex]}d interval.`;
  }

  const intervalDays = safeIntervals[nextStepIndex];
  const nextDueDate = shiftDateKey(baseDate, intervalDays);

  return {
    nextStepIndex,
    intervalDays,
    nextDueDate,
    adaptationNote,
  };
}

export function computeRevisionPriority(
  item: RevisionItemRecord,
  options?: {
    todayKey?: string;
    chapter?: Chapter | null;
    examDate?: string;
  }
): RevisionPriorityBreakdown {
  const todayKey = options?.todayKey || getLocalDateKey();
  const chapter = options?.chapter ?? null;
  const examDate = options?.examDate ?? '';

  if (item.status !== 'active') {
    const label =
      item.status === 'mastered'
        ? 'Marked mastered'
        : item.status === 'paused'
        ? 'Paused from active queue'
        : 'Archived';
    return {
      score: 0,
      level: 'Low',
      overdueDays: 0,
      daysUntilDue: 0,
      reasons: [label],
      explanation: label,
    };
  }

  const delta = item.dueDate ? diffDays(todayKey, item.dueDate) : 0; // >0 means overdue
  const overdueDays = Math.max(0, delta);
  const daysUntilDue = Math.max(0, -delta);
  const reasons: string[] = [];

  let score = 15;

  // 1. Due timing / overdue age
  if (overdueDays > 0) {
    const overduePts = Math.min(40, 18 + overdueDays * 4);
    score += overduePts;
    reasons.push(`${overdueDays} day${overdueDays === 1 ? '' : 's'} overdue (+${overduePts})`);
  } else if (delta === 0) {
    score += 20;
    reasons.push('Due today (+20)');
  } else if (daysUntilDue <= 2) {
    score += 10;
    reasons.push(`Due in ${daysUntilDue}d (+10)`);
  } else {
    reasons.push(`Due in ${daysUntilDue}d`);
  }

  // 2. Confidence gap
  const effectiveConf = item.currentConfidence > 0 ? item.currentConfidence : chapter?.confidence ?? 0;
  if (effectiveConf === 0) {
    score += 14;
    reasons.push('Confidence unrated (+14)');
  } else if (effectiveConf <= 2) {
    const pts = (4 - effectiveConf) * 9;
    score += pts;
    reasons.push(`Low confidence ${effectiveConf}/5 (+${pts})`);
  } else if (effectiveConf === 3) {
    score += 8;
    reasons.push('Medium confidence 3/5 (+8)');
  }

  if (item.confidenceBefore > 0 && item.confidenceAfter > 0 && item.confidenceAfter < item.confidenceBefore) {
    score += 6;
    reasons.push(`Confidence dropped ${item.confidenceBefore}->${item.confidenceAfter} (+6)`);
  }

  // 3. Importance (1..5)
  const importance = Math.min(5, Math.max(1, item.importance || chapter?.importance || 3));
  if (importance >= 4) {
    const impPts = (importance - 2) * 5;
    score += impPts;
    reasons.push(`High importance ${importance}/5 (+${impPts})`);
  }

  // 4. Exam proximity
  if (examDate && /^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
    const daysToExam = diffDays(examDate, todayKey);
    if (daysToExam >= 0 && daysToExam <= 14) {
      score += 15;
      reasons.push(`Exam in ${daysToExam}d (+15)`);
    } else if (daysToExam > 14 && daysToExam <= 30) {
      score += 8;
      reasons.push(`Exam in ${daysToExam}d (+8)`);
    }
  }

  // 5. Repeated rescheduling drift warning
  if (item.rescheduleCount >= 2) {
    const rPts = Math.min(10, item.rescheduleCount * 3);
    score += rPts;
    reasons.push(`Rescheduled ${item.rescheduleCount}x (+${rPts})`);
  }

  const bounded = Math.min(100, Math.max(0, Math.round(score)));
  let level: RevisionPriorityLevel = 'Low';
  if (bounded >= 75) level = 'Critical';
  else if (bounded >= 52) level = 'High';
  else if (bounded >= 28) level = 'Normal';

  return {
    score: bounded,
    level,
    overdueDays,
    daysUntilDue,
    reasons,
    explanation: reasons.join(' · '),
  };
}

export function sortRevisionItemsByPriority(
  items: RevisionItemRecord[],
  options: {
    todayKey?: string;
    chapterMap?: Map<string, Chapter>;
    examDate?: string;
  }
): Array<{ item: RevisionItemRecord; priority: RevisionPriorityBreakdown }> {
  const todayKey = options.todayKey || getLocalDateKey();
  return items
    .map((item) => ({
      item,
      priority: computeRevisionPriority(item, {
        todayKey,
        chapter: item.chapterId ? options.chapterMap?.get(item.chapterId) ?? null : null,
        examDate: options.examDate,
      }),
    }))
    .sort((a, b) => {
      if (b.priority.score !== a.priority.score) {
        return b.priority.score - a.priority.score;
      }
      if (a.item.dueDate !== b.item.dueDate) {
        return a.item.dueDate.localeCompare(b.item.dueDate);
      }
      return a.item.title.localeCompare(b.item.title);
    });
}

export function summarizeRevisionHistory(logs: RevisionLogRecord[]): {
  totalReviews: number;
  totalReschedules: number;
  averageConfidenceGain: number;
} {
  const reviews = logs.filter((l) => l.action === 'reviewed');
  const reschedules = logs.filter((l) => l.action === 'rescheduled');
  let gainSum = 0;
  let gainCount = 0;
  for (const r of reviews) {
    if (r.confidenceBefore > 0 && r.confidenceAfter > 0) {
      gainSum += r.confidenceAfter - r.confidenceBefore;
      gainCount += 1;
    }
  }
  return {
    totalReviews: reviews.length,
    totalReschedules: reschedules.length,
    averageConfidenceGain: gainCount > 0 ? Math.round((gainSum / gainCount) * 10) / 10 : 0,
  };
}
