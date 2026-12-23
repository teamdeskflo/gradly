import type { Timestamp } from 'firebase/firestore';

// ---------------------------------------------------------------------------
// Section 16: Question Bank, Collections & Quizzes
// ---------------------------------------------------------------------------

export type QuestionType =
  | 'mcq'
  | 'short'
  | 'long'
  | 'numerical'
  | 'assertion_reason'
  | 'true_false'
  | 'other';

export type QuestionDifficulty = 'Easy' | 'Medium' | 'Hard';
export type QuestionResult = '' | 'correct' | 'partial' | 'incorrect';
export type QuizMode = 'random' | 'timed' | 'collection' | 'incorrect_queue' | 'single';

export const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string; shortLabel: string }[] = [
  { value: 'mcq', label: 'Multiple Choice (MCQ)', shortLabel: 'MCQ' },
  { value: 'short', label: 'Short Answer', shortLabel: 'Short' },
  { value: 'long', label: 'Long Answer', shortLabel: 'Long' },
  { value: 'numerical', label: 'Numerical / Problem', shortLabel: 'Numerical' },
  { value: 'assertion_reason', label: 'Assertion & Reason', shortLabel: 'A/R' },
  { value: 'true_false', label: 'True / False', shortLabel: 'T/F' },
  { value: 'other', label: 'Other', shortLabel: 'Other' },
];

export const QUESTION_DIFFICULTY_OPTIONS: QuestionDifficulty[] = ['Easy', 'Medium', 'Hard'];

export interface QuestionCollection {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  title: string;
  description: string;
  color: string;
  order: number;
  archived: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface QuestionRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  chapterId: string;
  topicId: string;
  collectionId: string;
  questionText: string;
  questionType: QuestionType;
  options: string[];
  correctOptionIndex: number | null;
  answerText: string;
  marks: number;
  difficulty: QuestionDifficulty;
  source: string;
  year: string;
  tags: string[];
  attachmentUrl: string;
  attachmentName: string;
  markedForLater: boolean;
  attemptCount: number;
  correctCount: number;
  incorrectCount: number;
  lastResult: QuestionResult;
  lastAttemptedAt: string;
  nextReattemptDate: string;
  archived: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface QuizAttemptAnswer {
  questionId: string;
  result: Exclude<QuestionResult, ''>;
  selectedOptionIndex: number | null;
  userAnswerText: string;
  marksAwarded: number;
  maxMarks: number;
  timeSpentSeconds: number;
}

export interface QuizAttemptRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  title: string;
  mode: QuizMode;
  subjectId: string;
  chapterId: string;
  collectionId: string;
  questionIds: string[];
  results: QuizAttemptAnswer[];
  totalQuestions: number;
  correctCount: number;
  partialCount: number;
  incorrectCount: number;
  scorePct: number;
  timeLimitSeconds: number;
  timeSpentSeconds: number;
  startedAtIso: string;
  completedAtIso: string;
  createdAt?: Timestamp | null;
}

// ---------------------------------------------------------------------------
// Section 17: Mistake Notebook
// ---------------------------------------------------------------------------

export type MistakeCategory =
  | 'conceptual'
  | 'memory'
  | 'calculation'
  | 'careless'
  | 'time_management'
  | 'presentation'
  | 'other';

export type MistakeStatus = 'open' | 'reviewing' | 'resolved';

export const MISTAKE_CATEGORY_OPTIONS: {
  value: MistakeCategory;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    value: 'conceptual',
    label: 'Conceptual Gap',
    shortLabel: 'Conceptual',
    description: 'Misunderstood the underlying rule, theory, or concept.',
  },
  {
    value: 'memory',
    label: 'Memory / Recall',
    shortLabel: 'Memory',
    description: 'Forgot a formula, date, definition, or key fact.',
  },
  {
    value: 'calculation',
    label: 'Calculation / Step Error',
    shortLabel: 'Calculation',
    description: 'Arithmetic, algebra, sign, or unit conversion slip.',
  },
  {
    value: 'careless',
    label: 'Careless / Misread',
    shortLabel: 'Careless',
    description: 'Misread the question or skipped a detail while knowing it.',
  },
  {
    value: 'time_management',
    label: 'Time Management',
    shortLabel: 'Time',
    description: 'Ran out of time or rushed the final steps.',
  },
  {
    value: 'presentation',
    label: 'Presentation / Format',
    shortLabel: 'Presentation',
    description: 'Lost marks on missing steps, units, diagrams, or structure.',
  },
  {
    value: 'other',
    label: 'Other',
    shortLabel: 'Other',
    description: 'Any other mistake worth tracking and preventing.',
  },
];

export interface MistakeRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  chapterId: string;
  topicId: string;
  questionId: string;
  testId: string;
  title: string;
  category: MistakeCategory;
  whatWentWrong: string;
  correctMethod: string;
  preventionNote: string;
  date: string;
  reattemptDate: string;
  status: MistakeStatus;
  reattemptCount: number;
  linkedRevisionId: string;
  linkedTaskId: string;
  archived: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

// ---------------------------------------------------------------------------
// Section 18: Tests & Exams
// ---------------------------------------------------------------------------

export type TestType =
  | 'chapter_test'
  | 'subject_test'
  | 'mock_exam'
  | 'school_exam'
  | 'practice_paper';

export const TEST_TYPE_OPTIONS: { value: TestType; label: string; shortLabel: string }[] = [
  { value: 'chapter_test', label: 'Chapter Test', shortLabel: 'Chapter' },
  { value: 'subject_test', label: 'Subject Test', shortLabel: 'Subject' },
  { value: 'mock_exam', label: 'Mock Exam', shortLabel: 'Mock' },
  { value: 'school_exam', label: 'School Exam', shortLabel: 'School' },
  { value: 'practice_paper', label: 'Practice Paper', shortLabel: 'Practice' },
];

export interface TestAttachment {
  name: string;
  url: string;
  kind: 'link' | 'file_ref';
}

export interface TestRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  name: string;
  subjectId: string;
  subjectIds: string[];
  chapterIds: string[];
  testType: TestType;
  date: string;
  maxMarks: number;
  marksObtained: number | null;
  percentage: number | null;
  timeAllowedMinutes: number;
  timeTakenMinutes: number;
  grade: string;
  weakTopics: string[];
  mistakesSummary: string;
  improvementNotes: string;
  attachments: TestAttachment[];
  linkedEventId: string;
  archived: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

// ---------------------------------------------------------------------------
// Section 5: Configurable Home Dashboard Modules
// ---------------------------------------------------------------------------

export type HomeModuleId =
  | 'primaryMetrics'
  | 'notesMetrics'
  | 'subjectProgress'
  | 'continueStudying'
  | 'reviewQueue'
  | 'tasksAndSchedule'
  | 'revisionQueue'
  | 'practiceAndMistakes'
  | 'testsOverview'
  | 'weeklyActivity'
  | 'notesLibrary'
  | 'notesStudio'
  | 'aiAssistant'
  | 'recentActivity';

export interface HomeModuleMeta {
  id: HomeModuleId;
  label: string;
  description: string;
}

export const HOME_MODULES: HomeModuleMeta[] = [
  { id: 'primaryMetrics', label: 'Primary Study Metrics', description: 'Overall syllabus, completed, and in-progress cards.' },
  { id: 'notesMetrics', label: 'Notes & Pending Counts', description: 'Not started, soft-copy, and hard-copy readiness strip.' },
  { id: 'subjectProgress', label: 'Subject Progress', description: 'Mastery bars and breakdowns for every subject.' },
  { id: 'continueStudying', label: 'Continue Studying', description: 'Recently opened chapters with quick resume.' },
  { id: 'reviewQueue', label: 'Needs Review & Low Confidence', description: 'Flagged and low-confidence chapters.' },
  { id: 'tasksAndSchedule', label: "Today's Tasks & Schedule", description: 'Pending tasks, daily review, events, and focus timer.' },
  { id: 'revisionQueue', label: 'Revision Queue', description: 'Spaced-revision items due today or overdue.' },
  { id: 'practiceAndMistakes', label: 'Practice & Mistake Queue', description: 'Incorrect questions, reattempts due, and open mistakes.' },
  { id: 'testsOverview', label: 'Upcoming & Recent Tests', description: 'Test schedule, normalised scores, and weak topics.' },
  { id: 'weeklyActivity', label: 'Weekly Study Activity', description: 'Last 7 days logged study minutes from real sessions.' },
  { id: 'notesLibrary', label: 'Notes Library & Resources', description: 'Counts and shortcuts for saved files, links, and notes.' },
  { id: 'notesStudio', label: 'Notes Studio Production', description: 'Recent A4 study notes and drafts.' },
  { id: 'aiAssistant', label: 'AI Study Assistant', description: 'Quick study prompts and recent chats.' },
  { id: 'recentActivity', label: 'Recent Activity', description: 'Latest real actions across your workspace.' },
];

export const DEFAULT_HOME_MODULE_ORDER: HomeModuleId[] = HOME_MODULES.map((m) => m.id);

export interface HomeLayoutPrefs {
  order: HomeModuleId[];
  hidden: HomeModuleId[];
}

// ---------------------------------------------------------------------------
// Section 21: In-App Notifications
// ---------------------------------------------------------------------------

export type NotificationKind =
  | 'task_overdue'
  | 'task_due'
  | 'revision_overdue'
  | 'revision_due'
  | 'test_upcoming'
  | 'session_today'
  | 'mistake_reattempt'
  | 'question_reattempt';

export interface InAppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  subtitle: string;
  severity: 'urgent' | 'soon' | 'info';
  dateKey: string;
  targetPage: string;
  targetQuery: Record<string, string | boolean | undefined>;
}
