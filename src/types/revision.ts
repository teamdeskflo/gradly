import type { Timestamp } from 'firebase/firestore';

export type RevisionItemStatus = 'active' | 'paused' | 'mastered' | 'archived';

export type RevisionLogAction =
  | 'created'
  | 'reviewed'
  | 'rescheduled'
  | 'interval_edited'
  | 'paused'
  | 'resumed'
  | 'mastered'
  | 'archived';

export type RevisionPriorityLevel = 'Critical' | 'High' | 'Normal' | 'Low';

export interface RevisionSettingsRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  defaultIntervals: number[];
  autoAdjustByConfidence: boolean;
  targetConfidence: number;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface RevisionItemRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  chapterId: string;
  topicId: string;
  title: string;
  notes: string;
  intervals: number[];
  currentStepIndex: number;
  dueDate: string; // YYYY-MM-DD
  lastReviewedAt: string; // ISO string or ''
  confidenceBefore: number; // 0..5
  confidenceAfter: number; // 0..5
  currentConfidence: number; // 0..5
  importance: number; // 1..5
  reviewCount: number;
  rescheduleCount: number;
  status: RevisionItemStatus;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface RevisionLogRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  revisionItemId: string;
  subjectId: string;
  chapterId: string;
  itemTitle: string;
  action: RevisionLogAction;
  scheduledForDate: string; // YYYY-MM-DD
  nextDueDate: string; // YYYY-MM-DD
  confidenceBefore: number; // 0..5
  confidenceAfter: number; // 0..5
  intervalDaysUsed: number;
  reason: string;
  createdAt?: Timestamp | string | null;
}

export interface RevisionPriorityBreakdown {
  score: number;
  level: RevisionPriorityLevel;
  overdueDays: number;
  daysUntilDue: number;
  reasons: string[];
  explanation: string;
}

export const DEFAULT_REVISION_INTERVALS = [1, 3, 7, 14, 30];

export const REVISION_INTERVAL_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  intervals: number[];
}> = [
  {
    id: 'balanced',
    label: 'Balanced (1, 3, 7, 14, 30d)',
    description: 'Standard memory retention curve across a full term.',
    intervals: [1, 3, 7, 14, 30],
  },
  {
    id: 'sprint',
    label: 'Exam Sprint (1, 2, 4, 7, 14d)',
    description: 'Tighter intervals when exams are less than 4 weeks away.',
    intervals: [1, 2, 4, 7, 14],
  },
  {
    id: 'deep',
    label: 'Long-Term (2, 5, 10, 21, 45d)',
    description: 'Spread-out cadence for mastered core concepts.',
    intervals: [2, 5, 10, 21, 45],
  },
];
