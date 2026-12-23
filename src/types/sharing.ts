import type { Timestamp } from 'firebase/firestore';
import type {
  ChapterDifficulty,
  ChapterPriority,
  ChapterStatus,
  MilestoneKey,
} from './kmax';

export type AccountRole = 'student' | 'viewer';
export type ViewerRole = 'parent' | 'teacher';
export type ProgressInviteStatus = 'active' | 'used' | 'revoked';
export type ProgressLinkStatus = 'pending' | 'approved' | 'declined' | 'removed';

export interface ProgressInvite {
  code: string;
  studentUid: string;
  workspaceId: string;
  workspaceName: string;
  studentName: string;
  grade: string;
  role: ViewerRole;
  allowedSubjectIds: string[];
  status: ProgressInviteStatus;
  usedByUid: string;
  expiresAt: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ProgressLink {
  id: string;
  studentUid: string;
  workspaceId: string;
  workspaceName: string;
  studentName: string;
  grade: string;
  viewerUid: string;
  viewerName: string;
  viewerEmail: string;
  role: ViewerRole;
  allowedSubjectIds: string[];
  inviteCode: string;
  status: ProgressLinkStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AnalyticsWorkspaceSnapshot {
  ownerId: string;
  workspaceId: string;
  name: string;
  studentName: string;
  grade: string;
  academicYear: string;
  board: string;
  examName: string;
  examDate: string;
  contentHash: string;
  updatedAt?: Timestamp | null;
}

export interface CompactSubjectData {
  id: string;
  name: string;
  shortCode: string;
  color: string;
  order: number;
  enabled: boolean;
  archived: boolean;
  categories: string[];
  enabledMilestones: MilestoneKey[];
}

export interface CompactChapterSnapshot {
  id: string;
  subjectId: string;
  title: string;
  number: string;
  status: ChapterStatus;
  difficulty: ChapterDifficulty;
  priority: ChapterPriority;
  estimatedMinutes: number;
  actualMinutes: number;
  targetDate: string;
  confidence: number;
  importance: number;
  archived: boolean;
  order: number;
  lastOpenedAt: string;
  checklist: Partial<Record<MilestoneKey, boolean>>;
}

export interface CompactSessionSnapshot {
  id: string;
  subjectId: string;
  chapterId: string;
  sessionDate: string;
  endedAtIso: string;
  durationMinutes: number;
  mode: 'stopwatch' | 'pomodoro' | 'manual';
  archived: boolean;
}

export interface CompactEventSnapshot {
  id: string;
  subjectId: string;
  chapterId: string;
  title: string;
  kind: 'study_block' | 'class_block' | 'revision_block' | 'deadline' | 'test_exam';
  status: 'scheduled' | 'completed' | 'missed' | 'cancelled';
  date: string;
  syllabusScope: string;
  scoreObtained: number | null;
  scoreMax: number | null;
  archived: boolean;
}

export interface AnalyticsSubjectSnapshot {
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  isUnassigned: boolean;
  subject: CompactSubjectData | null;
  chapters: CompactChapterSnapshot[];
  studySessions: CompactSessionSnapshot[];
  scheduleEvents: CompactEventSnapshot[];
  contentHash: string;
  updatedAt?: Timestamp | null;
}
