export type AssistantMode =
  | 'chat'
  | 'explain'
  | 'summarise'
  | 'flashcards'
  | 'quizzes'
  | 'answer_review'
  | 'checklists'
  | 'study_plans'
  | 'revision_suggestions';

export type AssistantGrounding = 'source_based' | 'mixed' | 'general';

export type AssistantGroundingMode = 'auto' | 'source_only';

export type AssistantSourceKind = 'subject' | 'chapter' | 'note' | 'resource' | 'file';

export interface AssistantSourceRef {
  kind: AssistantSourceKind;
  id: string;
  label: string;
}

export interface AssistantUploadedFileMeta {
  name: string;
  kind: string;
}

export interface AssistantFlashcard {
  front: string;
  back: string;
  sourceLabel?: string;
}

export interface AssistantQuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AssistantChecklistItem {
  text: string;
  done?: boolean;
  priority?: 'low' | 'medium' | 'high';
}

export interface AssistantStudyPlanDay {
  day: string;
  focus: string;
  durationMinutes: number;
  tasks: string[];
  chapterId?: string;
}

export interface AssistantRevisionItem {
  chapterTitle: string;
  chapterId?: string;
  priority: 'high' | 'medium' | 'low';
  reason: string;
  nextAction: string;
}

export interface AssistantAnswerReview {
  scoreLabel: string;
  strengths: string[];
  gaps: string[];
  improvedAnswer: string;
}

export interface AssistantStructuredPayload {
  flashcards?: AssistantFlashcard[];
  quiz?: AssistantQuizQuestion[];
  checklist?: AssistantChecklistItem[];
  studyPlan?: AssistantStudyPlanDay[];
  revisionSuggestions?: AssistantRevisionItem[];
  answerReview?: AssistantAnswerReview;
}

export interface AssistantThreadRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  title: string;
  mode: AssistantMode;
  subjectId: string;
  chapterId: string;
  studioNoteIds: string[];
  resourceIds: string[];
  uploadedFiles: AssistantUploadedFileMeta[];
  lastGrounding: AssistantGrounding | '';
  messageCount: number;
  lastMessagePreview: string;
  archived: boolean;
  createdAt?: { toMillis?: () => number };
  updatedAt?: { toMillis?: () => number };
}

export interface AssistantMessageRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  threadId: string;
  role: 'user' | 'assistant';
  mode: AssistantMode;
  content: string;
  grounding: AssistantGrounding | '';
  sourcesUsed: AssistantSourceRef[];
  providerUsed: '' | 'gemini' | 'openai';
  modelUsed: string;
  structuredJson: string;
  createdAt?: { toMillis?: () => number };
}

export interface AssistantModeMeta {
  id: AssistantMode;
  label: string;
  shortLabel: string;
  description: string;
  placeholder: string;
  defaultPrompt: string;
}

export const ASSISTANT_MODES: AssistantModeMeta[] = [
  {
    id: 'chat',
    label: 'Chat Q&A',
    shortLabel: 'Chat',
    description: 'Ask any study question grounded in your selected context.',
    placeholder: 'Ask a question about your subject, chapter, note, or file…',
    defaultPrompt: '',
  },
  {
    id: 'explain',
    label: 'Explain',
    shortLabel: 'Explain',
    description: 'Clear step-by-step explanations with examples.',
    placeholder: 'Which concept or topic should I explain?',
    defaultPrompt: 'Explain the key concepts clearly with simple examples.',
  },
  {
    id: 'summarise',
    label: 'Summarise',
    shortLabel: 'Summarise',
    description: 'Concise structured summary of selected notes, files, or chapters.',
    placeholder: 'What should I summarise? Leave brief to summarise all attached context.',
    defaultPrompt: 'Summarise the selected context into clear revision bullet points and key takeaways.',
  },
  {
    id: 'flashcards',
    label: 'Flashcards',
    shortLabel: 'Flashcards',
    description: 'Interactive front/back flip cards for active recall.',
    placeholder: 'Topic or focus for flashcards (e.g., key definitions, formulas)…',
    defaultPrompt: 'Create 8 active-recall flashcards covering the most important concepts and formulas.',
  },
  {
    id: 'quizzes',
    label: 'Quizzes',
    shortLabel: 'Quiz',
    description: 'Interactive multiple-choice quiz with instant answer checking.',
    placeholder: 'Topic, difficulty, or question count (e.g., 5 medium MCQs)…',
    defaultPrompt: 'Create a 5-question multiple-choice quiz with explanations for each answer.',
  },
  {
    id: 'answer_review',
    label: 'Answer Review',
    shortLabel: 'Review',
    description: 'Get rubric feedback, strengths, gaps, and an improved model answer.',
    placeholder: 'Any extra grading notes or mark weight (e.g., 5-mark exam answer)…',
    defaultPrompt: 'Review my written answer and highlight strengths, missing points, and how to improve it.',
  },
  {
    id: 'checklists',
    label: 'Checklists',
    shortLabel: 'Checklist',
    description: 'Actionable study checklist you can tick off or save as chapter topics.',
    placeholder: 'Goal for this checklist (e.g., exam prep, chapter completion)…',
    defaultPrompt: 'Build a concise, ordered study checklist to master this chapter.',
  },
  {
    id: 'study_plans',
    label: 'Study Plan',
    shortLabel: 'Plan',
    description: 'Realistic session-by-session plan using your chapter times and status.',
    placeholder: 'Timeframe or daily limit (e.g., 5 days, 90 min/day)…',
    defaultPrompt: 'Create a realistic 5-day study plan based on my selected chapters and progress.',
  },
  {
    id: 'revision_suggestions',
    label: 'Revision Suggestions',
    shortLabel: 'Revision',
    description: 'Prioritised revision order using mastery, confidence, and review flags.',
    placeholder: 'Focus area or upcoming exam date (optional)…',
    defaultPrompt: 'Suggest what I should revise first based on my mastery, confidence, and needs-review flags.',
  },
];

export const VALID_ASSISTANT_MODES = new Set<AssistantMode>(ASSISTANT_MODES.map((m) => m.id));

export function getAssistantModeMeta(mode: AssistantMode): AssistantModeMeta {
  return ASSISTANT_MODES.find((m) => m.id === mode) ?? ASSISTANT_MODES[0];
}

export function getGroundingLabel(grounding: AssistantGrounding | ''): {
  label: string;
  description: string;
} {
  switch (grounding) {
    case 'source_based':
      return {
        label: 'Source-based',
        description: 'Grounded in your selected notes, chapter details, or files.',
      };
    case 'mixed':
      return {
        label: 'Source + General',
        description: 'Uses your selected sources plus clearly marked general explanations.',
      };
    default:
      return {
        label: 'General',
        description: 'General academic guidance (no readable source text was attached).',
      };
  }
}

export function parseStructuredPayload(raw: string | undefined): AssistantStructuredPayload | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as AssistantStructuredPayload;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}
