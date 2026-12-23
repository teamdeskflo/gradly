import type { Timestamp } from 'firebase/firestore';
import type { ChapterPriority } from './kmax';

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export type StudyTaskCategory =
  | 'study'
  | 'reading'
  | 'practice'
  | 'revision'
  | 'assignment'
  | 'test_prep'
  | 'admin';

export const TASK_CATEGORIES: { value: StudyTaskCategory; label: string; shortLabel: string }[] = [
  { value: 'study', label: 'Concept Study', shortLabel: 'Study' },
  { value: 'reading', label: 'Reading & Notes', shortLabel: 'Reading' },
  { value: 'practice', label: 'Practice & Exercises', shortLabel: 'Practice' },
  { value: 'revision', label: 'Revision', shortLabel: 'Revision' },
  { value: 'assignment', label: 'Assignment / Homework', shortLabel: 'Assignment' },
  { value: 'test_prep', label: 'Test Prep', shortLabel: 'Test Prep' },
  { value: 'admin', label: 'Planning & Admin', shortLabel: 'Admin' },
];

export type StudyTaskStatus = 'todo' | 'in_progress' | 'completed';

export interface StudyTaskSubtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface StudyTaskRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  title: string;
  description: string;
  category: StudyTaskCategory;
  status: StudyTaskStatus;
  priority: ChapterPriority;
  dueDate: string; // YYYY-MM-DD or ''
  dueTime: string; // HH:MM or ''
  plannedDate: string; // YYYY-MM-DD or ''
  estimatedMinutes: number;
  actualMinutes: number;
  subjectId: string;
  chapterId: string;
  topicId: string;
  tags: string[];
  subtasks: StudyTaskSubtask[];
  completedAt: string; // ISO string or ''
  reviewedAt: string; // ISO string or ''
  carryOverCount: number;
  archived: boolean;
  order: number;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export type DailyReviewDecisionAction =
  | 'carry_today'
  | 'reschedule'
  | 'keep_overdue'
  | 'mark_completed'
  | 'archive';

export interface DailyReviewDecision {
  taskId: string;
  taskTitle: string;
  action: DailyReviewDecisionAction;
  fromDate: string;
  toDate: string;
  decidedAt: string;
}

export type DailyEnergyMood = '' | 'focused' | 'steady' | 'tired' | 'overwhelmed';

export interface DailyReviewRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  date: string; // YYYY-MM-DD
  intention: string;
  targetHours: number;
  reflection: string;
  mood: DailyEnergyMood;
  reviewed: boolean;
  completedTaskIds: string[];
  unfinishedTaskIds: string[];
  decisions: DailyReviewDecision[];
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export type ScheduleEventKind =
  | 'study_block'
  | 'class_block'
  | 'revision_block'
  | 'deadline'
  | 'test_exam';

export const SCHEDULE_EVENT_KINDS: {
  value: ScheduleEventKind;
  label: string;
  shortLabel: string;
}[] = [
  { value: 'study_block', label: 'Study Block', shortLabel: 'Study' },
  { value: 'class_block', label: 'Class / Coaching Block', shortLabel: 'Class' },
  { value: 'revision_block', label: 'Revision Block', shortLabel: 'Revision' },
  { value: 'deadline', label: 'Deadline', shortLabel: 'Deadline' },
  { value: 'test_exam', label: 'Test / Exam', shortLabel: 'Test' },
];

export type ScheduleEventStatus = 'scheduled' | 'completed' | 'missed' | 'cancelled';

export interface ScheduleEventRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  title: string;
  kind: ScheduleEventKind;
  status: ScheduleEventStatus;
  date: string; // YYYY-MM-DD (occurrence or recurrence start date)
  startTime: string; // HH:MM or ''
  endTime: string; // HH:MM or ''
  allDay: boolean;
  recurring: boolean;
  weekdays: WeekdayKey[];
  repeatUntil: string; // YYYY-MM-DD or ''
  subjectId: string;
  chapterId: string;
  taskId: string;
  syllabusScope: string;
  locationOrLink: string;
  scoreObtained: number | null;
  scoreMax: number | null;
  notes: string;
  color: string;
  archived: boolean;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export type StudySessionMode = 'stopwatch' | 'pomodoro' | 'manual';

export interface PomodoroPreset {
  id: string;
  label: string;
  focusMinutes: number;
  breakMinutes: number;
  description: string;
}

export const POMODORO_PRESETS: PomodoroPreset[] = [
  { id: '25/5', label: '25 / 5 Classic', focusMinutes: 25, breakMinutes: 5, description: 'Standard Pomodoro sprint' },
  { id: '50/10', label: '50 / 10 Deep Work', focusMinutes: 50, breakMinutes: 10, description: 'Long problem-solving block' },
  { id: '15/3', label: '15 / 3 Quick Drill', focusMinutes: 15, breakMinutes: 3, description: 'Short flashcards or revision' },
  { id: '90/15', label: '90 / 15 Exam Simulation', focusMinutes: 90, breakMinutes: 15, description: 'Full mock paper / intense study' },
];

export interface StudySessionRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  mode: StudySessionMode;
  presetLabel: string;
  plannedMinutes: number;
  durationMinutes: number;
  pausedSeconds: number;
  startedAtIso: string;
  endedAtIso: string;
  sessionDate: string; // YYYY-MM-DD
  subjectId: string;
  chapterId: string;
  taskId: string;
  topicId: string;
  notes: string;
  focusRating: number; // 0-5
  archived: boolean;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface PersistedFocusTimer {
  id: string;
  uid: string;
  workspaceId: string;
  mode: 'stopwatch' | 'pomodoro';
  presetLabel: string;
  focusMinutes: number;
  breakMinutes: number;
  phase: 'focus' | 'break';
  pomodoroCycle: number;
  subjectId: string;
  chapterId: string;
  taskId: string;
  title: string;
  startedAtIso: string;
  lastResumedAtMs: number;
  accumulatedActiveMs: number;
  totalPausedMs: number;
  pausedAtMs: number | null;
  paused: boolean;
  targetReachedNotified: boolean;
}
