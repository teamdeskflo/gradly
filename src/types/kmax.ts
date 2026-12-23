import type { Timestamp } from 'firebase/firestore';

export type ThemePreference = 'light' | 'dark' | 'system';

export type NavSectionId =
  | 'home'
  | 'subjects'
  | 'syllabus'
  | 'notesStudio'
  | 'notes'
  | 'tasks'
  | 'planner'
  | 'timetable'
  | 'calendar'
  | 'sessions'
  | 'revision'
  | 'tests'
  | 'questions'
  | 'mistakes'
  | 'analytics'
  | 'ai'
  | 'integrations'
  | 'settings';

export type ChapterDifficulty = 'Easy' | 'Medium' | 'Hard';
export type ChapterPriority = 'Low' | 'Normal' | 'High' | 'Critical';
export type ChapterStatus = 'Not started' | 'In progress' | 'Completed' | 'Needs review';
export type NotesAvailability = 'No notes' | 'Soft copy only' | 'Hard copy only' | 'Both available';

export type NotesFlagKey =
  | 'softCopyNotes'
  | 'hardCopyNotes'
  | 'textbookPdfAvailable'
  | 'questionBankAvailable'
  | 'handwrittenNotesAvailable'
  | 'printableVersionAvailable';

export interface NotesFlagDefinition {
  key: string;
  label: string;
  shortLabel: string;
  description: string;
}

/**
 * 4 default independent notes-availability flags (customizable per subject, part, or chapter).
 * NONE of these flags count toward learning mastery progress.
 */
export const NOTES_AVAILABILITY_FLAGS: NotesFlagDefinition[] = [
  {
    key: 'textbookPdfAvailable',
    label: 'Textbook available (physical or digital book PDF available)',
    shortLabel: 'Textbook',
    description: 'Physical textbook or digital PDF available for study.',
  },
  {
    key: 'handwrittenNotesAvailable',
    label: 'Handwritten/Quick Notes available',
    shortLabel: 'Handwritten',
    description: 'Personal handwritten notes or quick summaries ready.',
  },
  {
    key: 'hardCopyNotes',
    label: 'Hard-copy notes available',
    shortLabel: 'Hard',
    description: 'Printed or notebook hard copy available.',
  },
  {
    key: 'questionBankAvailable',
    label: 'Question Bank',
    shortLabel: 'Q-Bank',
    description: 'Question bank or practice problem set available.',
  },
];

export type MilestoneKey =
  | 'started'
  | 'textbookRead'
  | 'conceptsUnderstood'
  | 'classNotesReviewed'
  | 'notesPrepared'
  | 'textbookExercises'
  | 'additionalQuestions'
  | 'importantQuestions'
  | 'diagramsPractised'
  | 'chapterTestAttempted'
  | 'mistakesReviewed'
  | 'revision1'
  | 'revision2'
  | 'revision3';

export interface MilestoneDefinition {
  key: MilestoneKey;
  defaultLabel: string;
  group: 'Learning' | 'Practice' | 'Assessment' | 'Revision';
}

/**
 * 14 independent learning mastery milestones from Gradly Specification Section 6.
 * Note: Soft-copy and hard-copy notes availability are tracked separately as
 * top-level booleans on Chapter and are NEVER counted as learning mastery.
 */
export const MILESTONE_DEFINITIONS: MilestoneDefinition[] = [
  { key: 'started', defaultLabel: 'Chapter started', group: 'Learning' },
  { key: 'textbookRead', defaultLabel: 'Textbook read', group: 'Learning' },
  { key: 'conceptsUnderstood', defaultLabel: 'Concepts understood', group: 'Learning' },
  { key: 'classNotesReviewed', defaultLabel: 'Class notes reviewed', group: 'Learning' },
  { key: 'notesPrepared', defaultLabel: 'Notes prepared', group: 'Learning' },
  { key: 'textbookExercises', defaultLabel: 'Textbook exercises completed', group: 'Practice' },
  { key: 'additionalQuestions', defaultLabel: 'Additional questions practised', group: 'Practice' },
  { key: 'importantQuestions', defaultLabel: 'Important questions completed', group: 'Practice' },
  { key: 'diagramsPractised', defaultLabel: 'Diagrams / maps / formulas practised', group: 'Practice' },
  { key: 'chapterTestAttempted', defaultLabel: 'Chapter test attempted', group: 'Assessment' },
  { key: 'mistakesReviewed', defaultLabel: 'Mistakes reviewed', group: 'Assessment' },
  { key: 'revision1', defaultLabel: 'Revision 1 completed', group: 'Revision' },
  { key: 'revision2', defaultLabel: 'Revision 2 completed', group: 'Revision' },
  { key: 'revision3', defaultLabel: 'Revision 3 completed', group: 'Revision' },
];

export const ALL_MILESTONE_KEYS: MilestoneKey[] = MILESTONE_DEFINITIONS.map((m) => m.key);

export function createEmptyChecklist(): Record<MilestoneKey, boolean> {
  return {
    started: false,
    textbookRead: false,
    conceptsUnderstood: false,
    classNotesReviewed: false,
    notesPrepared: false,
    textbookExercises: false,
    additionalQuestions: false,
    importantQuestions: false,
    diagramsPractised: false,
    chapterTestAttempted: false,
    mistakesReviewed: false,
    revision1: false,
    revision2: false,
    revision3: false,
  };
}

export function createDefaultChecklistLabels(): Record<MilestoneKey, string> {
  const labels = {} as Record<MilestoneKey, string>;
  for (const m of MILESTONE_DEFINITIONS) {
    labels[m.key] = m.defaultLabel;
  }
  return labels;
}

export interface StarterSubjectPreset {
  name: string;
  shortCode: string;
  color: string;
  categories: string[];
}

export const STARTER_SUBJECTS: StarterSubjectPreset[] = [
  { name: 'English', shortCode: 'ENG', color: '#2553C7', categories: [] },
  {
    name: 'Social Studies',
    shortCode: 'SST',
    color: '#B45309',
    categories: ['History', 'Geography', 'Economics', 'Political Science'],
  },
  {
    name: 'General Science',
    shortCode: 'SCI',
    color: '#0F766E',
    categories: ['Physics', 'Chemistry', 'Biology'],
  },
  { name: 'Mathematics', shortCode: 'MATH', color: '#BE123C', categories: [] },
  { name: 'Assamese', shortCode: 'ASM', color: '#6D28D9', categories: [] },
  { name: 'Computer', shortCode: 'COMP', color: '#334155', categories: [] },
];

export const SUBJECT_COLOR_PALETTE: { label: string; hex: string }[] = [
  { label: 'Cobalt', hex: '#2553C7' },
  { label: 'Teal', hex: '#0F766E' },
  { label: 'Amber', hex: '#B45309' },
  { label: 'Crimson', hex: '#BE123C' },
  { label: 'Slate', hex: '#334155' },
  { label: 'Plum', hex: '#6D28D9' },
  { label: 'Forest', hex: '#15803D' },
  { label: 'Steel', hex: '#0369A1' },
];

export const WEEKDAYS: { key: string; label: string }[] = [
  { key: 'mon', label: 'Mon' },
  { key: 'tue', label: 'Tue' },
  { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' },
  { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
];

// ---------------------------------------------------------------------------
// Firestore Record Interfaces (synced with firebase-blueprint.json)
// ---------------------------------------------------------------------------

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type AccentPreset = 'orange' | 'amber' | 'terracotta' | 'slate';

export interface TimerDefaults {
  focusMinutes: number;
  breakMinutes: number;
  autoStartBreak: boolean;
}

export interface NotificationPrefs {
  tasksDue: boolean;
  revisionsDue: boolean;
  upcomingTests: boolean;
  scheduledSessions: boolean;
}

export interface ChecklistTemplate {
  id: string;
  name: string;
  enabledMilestones: MilestoneKey[];
  description?: string;
}

export interface UserSettings {
  ownerId: string;
  activeWorkspaceId: string;
  theme: ThemePreference;
  sidebarCollapsed?: boolean;
  accountRole?: 'student' | 'viewer';
  homeLayout?: {
    order: string[];
    hidden: string[];
  };
  accentPreset?: AccentPreset;
  timerDefaults?: TimerDefaults;
  notificationPrefs?: NotificationPrefs;
  checklistTemplates?: ChecklistTemplate[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Workspace {
  id: string;
  ownerId: string;
  name: string;
  studentName?: string;
  academicYear: string;
  grade: string;
  board?: string;
  examName?: string;
  examDate?: string;
  studyDays?: string[];
  dailyStudyHours?: number;
  theme: ThemePreference;
  setupCompleted: boolean;
  archived: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Subject {
  id: string;
  ownerId: string;
  workspaceId: string;
  name: string;
  shortCode?: string;
  color: string;
  categories: string[];
  checklistLabels?: Partial<Record<MilestoneKey, string>>;
  notesAvailabilityLabels?: NotesFlagDefinition[];
  enabledMilestones: MilestoneKey[];
  order: number;
  enabled: boolean;
  archived: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Section {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  name: string;
  description?: string;
  order: number;
  archived?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Chapter {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  sectionId?: string;
  category?: string;
  number?: string;
  title: string;
  description?: string;
  difficulty: ChapterDifficulty;
  priority: ChapterPriority;
  estimatedMinutes: number;
  actualMinutes: number;
  targetDate?: string;
  status: ChapterStatus;
  statusManualOverride: boolean;
  confidence: number;
  importance: number;
  personalNotes?: string;
  tags: string[];
  checklist: Partial<Record<MilestoneKey, boolean>>;
  softCopyNotes: boolean;
  hardCopyNotes: boolean;
  textbookPdfAvailable?: boolean;
  questionBankAvailable?: boolean;
  handwrittenNotesAvailable?: boolean;
  printableVersionAvailable?: boolean;
  notesAvailabilityLabels?: NotesFlagDefinition[];
  customNotesFlags?: Record<string, boolean>;
  archived?: boolean;
  order: number;
  lastOpenedAt?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Topic {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  chapterId: string;
  title: string;
  completed: boolean;
  archived?: boolean;
  order: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type ResourceType =
  | 'generated_notes'
  | 'personal_notes'
  | 'pdf'
  | 'docx'
  | 'text'
  | 'image'
  | 'textbook'
  | 'question_bank'
  | 'formula_sheet'
  | 'past_paper'
  | 'notebooklm'
  | 'website'
  | 'video'
  | 'other';

export type ResourceSourceKind = 'file' | 'link' | 'text';

export interface ResourceTypeDefinition {
  value: ResourceType;
  label: string;
  shortLabel: string;
  group: 'Notes' | 'Documents' | 'Assessment' | 'External';
}

export const RESOURCE_TYPE_DEFINITIONS: ResourceTypeDefinition[] = [
  { value: 'generated_notes', label: 'Generated Notes', shortLabel: 'Generated', group: 'Notes' },
  { value: 'personal_notes', label: 'Personal Notes', shortLabel: 'Personal', group: 'Notes' },
  { value: 'formula_sheet', label: 'Formula Sheet', shortLabel: 'Formula', group: 'Notes' },
  { value: 'pdf', label: 'PDF Document', shortLabel: 'PDF', group: 'Documents' },
  { value: 'docx', label: 'DOCX Document', shortLabel: 'DOCX', group: 'Documents' },
  { value: 'text', label: 'Text Document', shortLabel: 'Text', group: 'Documents' },
  { value: 'image', label: 'Image / Diagram', shortLabel: 'Image', group: 'Documents' },
  { value: 'textbook', label: 'Textbook', shortLabel: 'Textbook', group: 'Documents' },
  { value: 'question_bank', label: 'Question Bank', shortLabel: 'Q-Bank', group: 'Assessment' },
  { value: 'past_paper', label: 'Past Paper', shortLabel: 'Past Paper', group: 'Assessment' },
  { value: 'notebooklm', label: 'NotebookLM Notebook', shortLabel: 'NotebookLM', group: 'External' },
  { value: 'website', label: 'Website / Article', shortLabel: 'Article', group: 'External' },
  { value: 'video', label: 'Video', shortLabel: 'Video', group: 'External' },
  { value: 'other', label: 'Other', shortLabel: 'Other', group: 'External' },
];

export const NOTE_RESOURCE_TYPES: ResourceType[] = [
  'generated_notes',
  'personal_notes',
  'formula_sheet',
  'text',
];

export interface ResourceFolder {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId?: string;
  name: string;
  order: number;
  archived: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ResourceRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  chapterId?: string;
  topicId?: string;
  folderId?: string;
  additionalChapterIds?: string[];
  title: string;
  description?: string;
  comments?: string;
  resourceType: ResourceType;
  sourceKind: ResourceSourceKind;
  url?: string;
  storagePath?: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  contentText?: string;
  tags: string[];
  softCopy: boolean;
  hardCopy: boolean;
  reviewed: boolean;
  printed: boolean;
  version: number;
  archived: boolean;
  lastOpenedAt?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ResourceVersion {
  id: string;
  ownerId: string;
  workspaceId: string;
  resourceId: string;
  version: number;
  title: string;
  description?: string;
  url?: string;
  storagePath?: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  contentText?: string;
  note?: string;
  createdAt?: Timestamp | null;
}

export interface ActivityEvent {
  id: string;
  ownerId: string;
  workspaceId: string;
  action: string;
  entityType:
    | 'workspace'
    | 'subject'
    | 'section'
    | 'chapter'
    | 'topic'
    | 'resource'
    | 'folder'
    | 'studio_note'
    | 'ai_settings'
    | 'ai_assistant'
    | 'settings'
    | 'task'
    | 'schedule_event'
    | 'study_session'
    | 'daily_review'
    | 'revision_item'
    | 'revision_log'
    | 'revision_settings'
    | 'question'
    | 'collection'
    | 'quiz_attempt'
    | 'mistake'
    | 'test';
  entityId?: string;
  entityTitle: string;
  createdAt?: Timestamp | null;
}

export interface NavItemConfig {
  id: NavSectionId;
  label: string;
  group: 'Core' | 'Planning' | 'Assessment' | 'Intelligence' | 'System';
  stage: number;
  built: boolean;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'home', label: 'Overview', group: 'Core', stage: 1, built: true },
  { id: 'subjects', label: 'Subjects', group: 'Core', stage: 1, built: true },
  { id: 'syllabus', label: 'Syllabus', group: 'Core', stage: 1, built: true },
  { id: 'notesStudio', label: 'Notes Studio', group: 'Core', stage: 2, built: true },
  { id: 'notes', label: 'Notes Library', group: 'Core', stage: 1, built: true },
  { id: 'tasks', label: 'Tasks', group: 'Planning', stage: 3, built: true },
  { id: 'planner', label: 'Daily Planner', group: 'Planning', stage: 3, built: true },
  { id: 'timetable', label: 'Timetable', group: 'Planning', stage: 3, built: true },
  { id: 'calendar', label: 'Calendar', group: 'Planning', stage: 3, built: true },
  { id: 'sessions', label: 'Study Sessions', group: 'Planning', stage: 3, built: true },
  { id: 'revision', label: 'Revision Centre', group: 'Planning', stage: 3, built: true },
  { id: 'questions', label: 'Question Bank', group: 'Assessment', stage: 4, built: true },
  { id: 'mistakes', label: 'Mistake Notebook', group: 'Assessment', stage: 4, built: true },
  { id: 'tests', label: 'Tests & Exams', group: 'Assessment', stage: 4, built: true },
  { id: 'analytics', label: 'Analytics', group: 'Assessment', stage: 4, built: true },
  { id: 'ai', label: 'AI Assistant', group: 'Intelligence', stage: 5, built: true },
  { id: 'integrations', label: 'Resources & Integrations', group: 'Intelligence', stage: 5, built: true },
  { id: 'settings', label: 'Settings', group: 'System', stage: 1, built: true },
];
