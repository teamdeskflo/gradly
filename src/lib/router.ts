import type {
  ChapterDifficulty,
  ChapterStatus,
  NavSectionId,
  ResourceType,
} from '../types/kmax';

export type NotesFilterKey =
  | 'all'
  | 'soft'
  | 'hard'
  | 'both'
  | 'textbookPdf'
  | 'questionBank'
  | 'handwritten'
  | 'printable'
  | 'all6'
  | 'missing'
  | 'none6';

export type ResourceAvailabilityFilter =
  | 'all'
  | 'soft'
  | 'hard'
  | 'both'
  | 'reviewed'
  | 'printed'
  | 'unreviewed'
  | 'missing';

export type SubjectWorkspaceTab =
  | 'overview'
  | 'syllabus'
  | 'notes'
  | 'resources'
  | 'practice'
  | 'revision'
  | 'tests'
  | 'analytics';

export type SyllabusSortKey = 'order' | 'title' | 'progress' | 'priority' | 'targetDate' | 'recent';
export type ConfidenceFilterKey = 'all' | 'low' | 'unrated' | 'strong';
export type AppPageId = NavSectionId | 'progress' | 'activity' | 'subjectWorkspace' | 'account' | 'join';

export interface RouteQuery {
  subject?: string;
  unit?: string;
  chapter?: string;
  status?: 'all' | ChapterStatus;
  notes?: NotesFilterKey;
  difficulty?: 'all' | ChapterDifficulty;
  confidence?: ConfidenceFilterKey;
  review?: boolean;
  archived?: boolean;
  sort?: SyllabusSortKey;
  q?: string;
  type?: NotesFilterKey;
  tab?: string;
  resourceType?: 'all' | ResourceType;
  availability?: ResourceAvailabilityFilter;
  folder?: string;
  noteId?: string;
  mode?: string;
  threadId?: string;
  resourceId?: string;
  taskId?: string;
  date?: string;
  view?: string;
  eventId?: string;
  sessionId?: string;
  revisionId?: string;
  questionId?: string;
  mistakeId?: string;
  testId?: string;
  collectionId?: string;
  code?: string;
}

export interface AppRoute {
  page: AppPageId;
  query: RouteQuery;
}

const VALID_SECTIONS = new Set<NavSectionId>([
  'home',
  'subjects',
  'syllabus',
  'notesStudio',
  'notes',
  'tasks',
  'planner',
  'timetable',
  'calendar',
  'sessions',
  'revision',
  'tests',
  'questions',
  'mistakes',
  'analytics',
  'ai',
  'integrations',
  'settings',
]);

const VALID_STATUSES = new Set<ChapterStatus>([
  'Not started',
  'In progress',
  'Completed',
  'Needs review',
]);

const VALID_NOTES = new Set<NotesFilterKey>([
  'all',
  'soft',
  'hard',
  'both',
  'textbookPdf',
  'questionBank',
  'handwritten',
  'printable',
  'all6',
  'missing',
  'none6',
]);

const VALID_RESOURCE_TYPES = new Set<ResourceType>([
  'generated_notes',
  'personal_notes',
  'pdf',
  'docx',
  'text',
  'image',
  'textbook',
  'question_bank',
  'formula_sheet',
  'past_paper',
  'notebooklm',
  'website',
  'video',
  'other',
]);

const VALID_AVAILABILITY = new Set<ResourceAvailabilityFilter>([
  'all',
  'soft',
  'hard',
  'both',
  'reviewed',
  'printed',
  'unreviewed',
  'missing',
]);

const VALID_DIFFICULTY = new Set<ChapterDifficulty>(['Easy', 'Medium', 'Hard']);
const VALID_CONFIDENCE = new Set<ConfidenceFilterKey>(['all', 'low', 'unrated', 'strong']);
const VALID_SORT = new Set<SyllabusSortKey>([
  'order',
  'title',
  'progress',
  'priority',
  'targetDate',
  'recent',
]);

export function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  const [rawPath, rawSearch = ''] = cleaned.split('?');
  const path = rawPath.replace(/^\/+|\/+$/g, '');
  const pathLower = path.toLowerCase();
  const params = new URLSearchParams(rawSearch);

  let page: AppPageId = 'home';
  if (!pathLower || pathLower === 'home' || pathLower === 'overview') {
    page = 'home';
  } else if (pathLower === 'syllabus/progress' || pathLower === 'progress') {
    page = 'progress';
  } else if (pathLower === 'notes-studio' || pathLower === 'notesstudio') {
    page = 'notesStudio';
  } else if (pathLower === 'activity') {
    page = 'activity';
  } else if (pathLower === 'account') {
    page = 'account';
  } else if (pathLower === 'join' || pathLower === 'invite') {
    page = 'join';
  } else if (pathLower === 'review') {
    page = 'syllabus';
    if (!params.has('review') && !params.has('status')) {
      params.set('review', '1');
    }
  } else if (pathLower === 'chapters') {
    page = 'syllabus';
  } else if (pathLower.startsWith('subjects/')) {
    // Preserve exact case of Firestore subject IDs
    const subjId = path.slice('subjects/'.length).split('/')[0];
    page = 'subjectWorkspace';
    if (subjId && !params.has('subject')) {
      params.set('subject', subjId);
    }
  } else if (VALID_SECTIONS.has(pathLower as NavSectionId)) {
    page = pathLower as NavSectionId;
  }

  const query: RouteQuery = {};

  const subject = params.get('subject');
  if (subject) query.subject = subject;

  const unit = params.get('unit');
  if (unit) query.unit = unit;

  const chapter = params.get('chapter');
  if (chapter) query.chapter = chapter;

  const status = params.get('status');
  if (status && VALID_STATUSES.has(status as ChapterStatus)) {
    query.status = status as ChapterStatus;
  } else if (status === 'all') {
    query.status = 'all';
  }

  const notes = params.get('notes');
  if (notes && VALID_NOTES.has(notes as NotesFilterKey)) {
    query.notes = notes as NotesFilterKey;
  }

  const type = params.get('type');
  if (type && VALID_NOTES.has(type as NotesFilterKey)) {
    query.type = type as NotesFilterKey;
  }

  const tab = params.get('tab');
  if (tab) query.tab = tab;

  const resourceType = params.get('resourceType');
  if (resourceType && VALID_RESOURCE_TYPES.has(resourceType as ResourceType)) {
    query.resourceType = resourceType as ResourceType;
  }

  const availability = params.get('availability');
  if (availability && VALID_AVAILABILITY.has(availability as ResourceAvailabilityFilter)) {
    query.availability = availability as ResourceAvailabilityFilter;
  }

  const folder = params.get('folder');
  if (folder) query.folder = folder;

  const difficulty = params.get('difficulty');
  if (difficulty && VALID_DIFFICULTY.has(difficulty as ChapterDifficulty)) {
    query.difficulty = difficulty as ChapterDifficulty;
  }

  const confidence = params.get('confidence');
  if (confidence && VALID_CONFIDENCE.has(confidence as ConfidenceFilterKey)) {
    query.confidence = confidence as ConfidenceFilterKey;
  }

  if (params.get('review') === '1' || params.get('review') === 'true') {
    query.review = true;
  }

  if (params.get('archived') === '1' || params.get('archived') === 'true') {
    query.archived = true;
  }

  const sort = params.get('sort');
  if (sort && VALID_SORT.has(sort as SyllabusSortKey)) {
    query.sort = sort as SyllabusSortKey;
  }

  const q = params.get('q');
  if (q) query.q = q;

  const noteId = params.get('noteId');
  if (noteId) query.noteId = noteId;

  const mode = params.get('mode');
  if (mode) query.mode = mode;

  const threadId = params.get('threadId');
  if (threadId) query.threadId = threadId;

  const resourceId = params.get('resourceId');
  if (resourceId) query.resourceId = resourceId;

  const taskId = params.get('taskId');
  if (taskId) query.taskId = taskId;

  const date = params.get('date');
  if (date) query.date = date;

  const view = params.get('view');
  if (view) query.view = view;

  const eventId = params.get('eventId');
  if (eventId) query.eventId = eventId;

  const sessionId = params.get('sessionId');
  if (sessionId) query.sessionId = sessionId;

  const revisionId = params.get('revisionId');
  if (revisionId) query.revisionId = revisionId;

  const questionId = params.get('questionId');
  if (questionId) query.questionId = questionId;

  const mistakeId = params.get('mistakeId');
  if (mistakeId) query.mistakeId = mistakeId;

  const testId = params.get('testId');
  if (testId) query.testId = testId;

  const collectionId = params.get('collectionId');
  if (collectionId) query.collectionId = collectionId;

  const code = params.get('code') || params.get('invite');
  if (code) query.code = code;

  return { page, query };
}

export function buildHashUrl(page: AppPageId, query: RouteQuery = {}): string {
  const path =
    page === 'home'
      ? '/'
      : page === 'progress'
      ? '/syllabus/progress'
      : page === 'subjectWorkspace' && query.subject && query.subject !== 'all'
      ? `/subjects/${query.subject}`
      : page === 'subjectWorkspace'
      ? '/subjects'
      : page === 'notesStudio'
      ? '/notes-studio'
      : `/${page}`;

  const params = new URLSearchParams();
  if (page !== 'subjectWorkspace' && query.subject && query.subject !== 'all') {
    params.set('subject', query.subject);
  }
  if (query.unit) params.set('unit', query.unit);
  if (query.chapter && query.chapter !== 'all') params.set('chapter', query.chapter);
  if (query.status && query.status !== 'all') params.set('status', query.status);
  if (query.notes && query.notes !== 'all') params.set('notes', query.notes);
  if (query.type && query.type !== 'all') params.set('type', query.type);
  if (query.tab) params.set('tab', query.tab);
  if (query.resourceType && query.resourceType !== 'all') {
    params.set('resourceType', query.resourceType);
  }
  if (query.availability && query.availability !== 'all') {
    params.set('availability', query.availability);
  }
  if (query.folder && query.folder !== 'all') params.set('folder', query.folder);
  if (query.difficulty && query.difficulty !== 'all') params.set('difficulty', query.difficulty);
  if (query.confidence && query.confidence !== 'all') params.set('confidence', query.confidence);
  if (query.review) params.set('review', '1');
  if (query.archived) params.set('archived', '1');
  if (query.sort && query.sort !== 'order') params.set('sort', query.sort);
  if (query.q && query.q.trim()) params.set('q', query.q.trim());
  if (query.noteId) params.set('noteId', query.noteId);
  if (query.mode) params.set('mode', query.mode);
  if (query.threadId) params.set('threadId', query.threadId);
  if (query.resourceId) params.set('resourceId', query.resourceId);
  if (query.taskId) params.set('taskId', query.taskId);
  if (query.date) params.set('date', query.date);
  if (query.view) params.set('view', query.view);
  if (query.eventId) params.set('eventId', query.eventId);
  if (query.sessionId) params.set('sessionId', query.sessionId);
  if (query.revisionId) params.set('revisionId', query.revisionId);
  if (query.questionId) params.set('questionId', query.questionId);
  if (query.mistakeId) params.set('mistakeId', query.mistakeId);
  if (query.testId) params.set('testId', query.testId);
  if (query.collectionId) params.set('collectionId', query.collectionId);
  if (query.code && query.code.trim()) params.set('code', query.code.trim());

  const qs = params.toString();
  return `#${path}${qs ? `?${qs}` : ''}`;
}

export function getNavSectionForPage(page: AppPageId): NavSectionId {
  if (page === 'progress') return 'syllabus';
  if (page === 'subjectWorkspace') return 'subjects';
  if (page === 'activity') return 'home';
  if (page === 'account') return 'settings';
  if (page === 'join') return 'analytics';
  return page;
}

export type MetricPanelId =
  | { kind: 'overall' }
  | { kind: 'subjects' }
  | { kind: 'allChapters' }
  | { kind: 'status'; status: ChapterStatus }
  | { kind: 'reviewQueue' }
  | { kind: 'lowConfidence' }
  | { kind: 'notes'; filter: NotesFilterKey }
  | { kind: 'subject'; subjectId: string; status?: ChapterStatus; notes?: NotesFilterKey }
  | { kind: 'recent' }
  | { kind: 'activity' };

export function getFullRouteForPanel(panel: MetricPanelId): { page: AppPageId; query: RouteQuery } {
  switch (panel.kind) {
    case 'overall':
      return { page: 'progress', query: {} };
    case 'subjects':
      return { page: 'subjects', query: {} };
    case 'allChapters':
      return { page: 'syllabus', query: {} };
    case 'status':
      return { page: 'syllabus', query: { status: panel.status } };
    case 'reviewQueue':
      return { page: 'syllabus', query: { review: true } };
    case 'lowConfidence':
      return { page: 'syllabus', query: { confidence: 'low' } };
    case 'notes':
      return { page: 'notes', query: { type: panel.filter } };
    case 'subject':
      if (panel.notes && panel.notes !== 'all') {
        return { page: 'notes', query: { subject: panel.subjectId, type: panel.notes } };
      }
      if (panel.status) {
        return { page: 'syllabus', query: { subject: panel.subjectId, status: panel.status } };
      }
      return { page: 'subjectWorkspace', query: { subject: panel.subjectId, tab: 'overview' } };
    case 'recent':
      return { page: 'syllabus', query: { sort: 'recent' } };
    case 'activity':
      return { page: 'activity', query: {} };
  }
}
