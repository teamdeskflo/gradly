import type { Timestamp } from 'firebase/firestore';

export type StudioNotesType =
  | 'freeform'
  | 'complete_chapter'
  | 'detailed_explanatory'
  | 'short_revision'
  | 'last_minute_sheet'
  | 'definitions'
  | 'formula_sheet'
  | 'dates_facts'
  | 'qa_notes'
  | 'topic_summary'
  | 'custom';

export interface StudioNotesTypeMeta {
  id: StudioNotesType;
  label: string;
  shortLabel: string;
  description: string;
  recommendedTemplate: StudioTemplateId;
}

export const STUDIO_NOTES_TYPES: StudioNotesTypeMeta[] = [
  {
    id: 'complete_chapter',
    label: '1. Complete chapter notes',
    shortLabel: 'Complete Chapter',
    description: 'Comprehensive structured study notes covering every concept, subtopic, and takeaway.',
    recommendedTemplate: 'classic_academic',
  },
  {
    id: 'detailed_explanatory',
    label: '2. Detailed explanatory notes',
    shortLabel: 'Detailed Explanatory',
    description: 'Deep step-by-step explanations with examples, intuition, and clearly labelled added context.',
    recommendedTemplate: 'detailed_chapter',
  },
  {
    id: 'short_revision',
    label: '3. Short revision notes',
    shortLabel: 'Short Revision',
    description: 'Concise high-yield bullet points designed for rapid chapter review.',
    recommendedTemplate: 'quick_revision',
  },
  {
    id: 'last_minute_sheet',
    label: '4. Last-minute revision sheet',
    shortLabel: 'Last-Minute Sheet',
    description: 'Ultra-compact exam-morning summary of must-remember points, traps, and key triggers.',
    recommendedTemplate: 'quick_revision',
  },
  {
    id: 'definitions',
    label: '5. Definitions and terminology',
    shortLabel: 'Definitions',
    description: 'Clean glossary of exact definitions, key terms, units, and distinctions.',
    recommendedTemplate: 'minimal',
  },
  {
    id: 'formula_sheet',
    label: '6. Formula sheet',
    shortLabel: 'Formula Sheet',
    description: 'All formulas, laws, equations, constants, and variable meanings in clean tables and math blocks.',
    recommendedTemplate: 'formula_sheet',
  },
  {
    id: 'dates_facts',
    label: '7. Dates and important facts',
    shortLabel: 'Dates & Facts',
    description: 'Chronological timeline, key events, names, locations, and factual recall tables.',
    recommendedTemplate: 'minimal',
  },
  {
    id: 'qa_notes',
    label: '8. Question-and-answer notes',
    shortLabel: 'Q&A Notes',
    description: 'Exam-oriented questions paired with structured model answers and marking points.',
    recommendedTemplate: 'qa_sheet',
  },
  {
    id: 'topic_summary',
    label: '9. Topic summary',
    shortLabel: 'Topic Summary',
    description: 'Focused summary for one specific topic or subtopic inside a chapter.',
    recommendedTemplate: 'classic_academic',
  },
  {
    id: 'custom',
    label: '10. Custom notes',
    shortLabel: 'Custom',
    description: 'Tailored structure driven by your custom instructions and selected sources.',
    recommendedTemplate: 'classic_academic',
  },
  {
    id: 'freeform',
    label: 'Manual / Blank note',
    shortLabel: 'Manual Note',
    description: 'Write and design directly in Notes Studio without AI.',
    recommendedTemplate: 'classic_academic',
  },
];

export type StudioTemplateId =
  | 'classic_academic'
  | 'minimal'
  | 'detailed_chapter'
  | 'quick_revision'
  | 'formula_sheet'
  | 'qa_sheet';

export type StudioFontFamily =
  | 'Noto Sans'
  | 'Noto Serif'
  | 'Noto Sans Bengali'
  | 'Noto Serif Bengali'
  | 'Figtree'
  | 'Outfit';

export interface StudioDesignConfig {
  fontFamily: StudioFontFamily;
  fontSizePt: number;
  marginMm: number;
  lineSpacing: number;
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  showSubjectHeader: boolean;
  inkFriendly: boolean;
}

export interface StudioTemplateMeta {
  id: StudioTemplateId;
  name: string;
  description: string;
  defaultDesign: StudioDesignConfig;
  starterContent: string;
}

export const DEFAULT_STUDIO_DESIGN: StudioDesignConfig = {
  fontFamily: 'Noto Sans',
  fontSizePt: 11,
  marginMm: 16,
  lineSpacing: 1.5,
  headerText: '',
  footerText: 'Gradly Study Notes',
  showPageNumbers: true,
  showSubjectHeader: true,
  inkFriendly: false,
};

export const STUDIO_TEMPLATES: StudioTemplateMeta[] = [
  {
    id: 'classic_academic',
    name: 'Classic Academic Notes',
    description: 'Balanced hierarchy with subject header, clear section headings, tables, and page numbers.',
    defaultDesign: { ...DEFAULT_STUDIO_DESIGN, fontFamily: 'Noto Sans', fontSizePt: 11, marginMm: 16, lineSpacing: 1.5 },
    starterContent: `# Chapter Overview

## Core Concepts
- Key concept 1 — concise explanation
- Key concept 2 — concise explanation

## Important Comparison
| Concept | Key Property | Example |
| --- | --- | --- |
| Item A | Summary detail | Textbook case |
| Item B | Summary detail | Practical case |

## Practice & Takeaways
- [ ] Review all core definitions
- [ ] Solve 5 application problems
`,
  },
  {
    id: 'minimal',
    name: 'Minimal Notes',
    description: 'Clean, airy single-column A4 page with generous whitespace and crisp serif or sans type.',
    defaultDesign: { ...DEFAULT_STUDIO_DESIGN, fontFamily: 'Noto Serif', fontSizePt: 11, marginMm: 20, lineSpacing: 1.6, showSubjectHeader: false },
    starterContent: `# Key Terms & Ideas

## Definitions
1. **Primary Term:** Clear, textbook-accurate definition.
2. **Secondary Term:** Concise boundary and contrast.

## Summary Notes
Write focused notes here without visual clutter.
`,
  },
  {
    id: 'detailed_chapter',
    name: 'Detailed Chapter Notes',
    description: 'Comprehensive multi-section layout with derivations, examples, diagrams, and page breaks.',
    defaultDesign: { ...DEFAULT_STUDIO_DESIGN, fontFamily: 'Noto Sans', fontSizePt: 10.5, marginMm: 15, lineSpacing: 1.55 },
    starterContent: `# Complete Chapter Breakdown

## 1. Learning Objectives
- Understand the core principles and real-world applications.
- Master derivations and common exam problem patterns.

## 2. Detailed Explanation
Break down each subtopic clearly. Use callouts to distinguish textbook-grounded points from extra intuition.

> [Source-Supported] State core facts and definitions taken directly from your syllabus or textbook here.

> [Added Explanation] Add intuitive analogies, step-by-step hints, or memory aids clearly marked as supplementary.

<!-- PAGEBREAK -->

## 3. Worked Examples & Checklist
- [ ] Attempt worked example independently
- [ ] Verify units and edge cases
`,
  },
  {
    id: 'quick_revision',
    name: 'Quick Revision Sheet',
    description: 'High-density compact layout fitting maximum high-yield revision points per A4 sheet.',
    defaultDesign: { ...DEFAULT_STUDIO_DESIGN, fontFamily: 'Noto Sans', fontSizePt: 10, marginMm: 12, lineSpacing: 1.35, inkFriendly: true },
    starterContent: `# Quick Revision Sheet

## High-Yield Summary
- **Must-Know Point 1:** Core rule or exception
- **Must-Know Point 2:** Fast recall trigger
- **Common Exam Trap:** Watch out for sign / unit errors

## Rapid Recall Table
| Topic | Core Rule | Watch Out For |
| --- | --- | --- |
| Topic 1 | Main takeaway | Common mistake |
`,
  },
  {
    id: 'formula_sheet',
    name: 'Formula Sheet',
    description: 'Structured equation blocks, symbol legends, constants, and units optimized for STEM.',
    defaultDesign: { ...DEFAULT_STUDIO_DESIGN, fontFamily: 'Noto Sans', fontSizePt: 10.5, marginMm: 14, lineSpacing: 1.45 },
    starterContent: `# Formula & Equation Sheet

## Core Equations

$$E = mc^2$$

$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$

## Symbol & Units Reference
| Symbol | Quantity | SI Unit |
| --- | --- | --- |
| $E$ | Energy | Joule ($\text{J}$) |
| $m$ | Mass | Kilogram ($\text{kg}$) |
| $c$ | Speed of light | $\text{m s}^{-1}$ |
`,
  },
  {
    id: 'qa_sheet',
    name: 'Question-Answer Sheet',
    description: 'Structured exam questions, model answers, and marking-scheme key points.',
    defaultDesign: { ...DEFAULT_STUDIO_DESIGN, fontFamily: 'Noto Sans', fontSizePt: 11, marginMm: 16, lineSpacing: 1.5 },
    starterContent: `# Question & Answer Practice Sheet

## Q1. Explain the main principle with one example.
**Answer:** Write a crisp, full-mark structured response covering definition, mechanism, and example.

- **Key marking point 1:** Accurate terminology
- **Key marking point 2:** Correct example or diagram

## Q2. Compare the two cases in brief.
| Feature | Case A | Case B |
| --- | --- | --- |
| Mechanism | Direct | Indirect |
| Outcome | Primary effect | Secondary effect |
`,
  },
];

export const STUDIO_FONT_OPTIONS: { value: StudioFontFamily; label: string; note: string }[] = [
  { value: 'Noto Sans', label: 'Noto Sans (Universal + Assamese fallback)', note: 'Crisp Latin + Unicode' },
  { value: 'Noto Serif', label: 'Noto Serif (Classic Academic)', note: 'Formal print serif' },
  { value: 'Noto Sans Bengali', label: 'Noto Sans Bengali / Assamese (অসমীয়া)', note: 'Full Assamese script' },
  { value: 'Noto Serif Bengali', label: 'Noto Serif Bengali / Assamese (অসমীয়া)', note: 'Assamese editorial serif' },
  { value: 'Figtree', label: 'Figtree (Clean Modern Sans)', note: 'Matches Gradly UI' },
  { value: 'Outfit', label: 'Outfit (Geometric Display)', note: 'Modern structured look' },
];

export const OUTPUT_LANGUAGES = [
  'English',
  'Assamese (অসমীয়া)',
  'Hindi (हिन्दी)',
  'Bengali (বাংলা)',
  'Bilingual (English + Assamese)',
] as const;

export type StudioAiProvider = 'none' | 'gemini' | 'openai';
export type PreferredAiProvider = 'auto' | 'gemini' | 'openai';

export interface StudioNoteRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  chapterId?: string;
  title: string;
  notesType: StudioNotesType;
  status: 'draft' | 'final';
  content: string;
  language: string;
  templateId: StudioTemplateId;
  design: StudioDesignConfig;
  sourcesSummary: string[];
  aiProvider: StudioAiProvider;
  aiModel?: string;
  hasAddedExplanations: boolean;
  linkedResourceId?: string;
  version: number;
  archived: boolean;
  lastOpenedAt?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StudioNoteVersion {
  id: string;
  ownerId: string;
  workspaceId: string;
  noteId: string;
  version: number;
  title: string;
  content: string;
  templateId?: StudioTemplateId;
  design?: StudioDesignConfig;
  aiProvider?: StudioAiProvider;
  aiModel?: string;
  note?: string;
  createdAt?: Timestamp | null;
}

export interface UserAiSettings {
  ownerId: string;
  preferredProvider: PreferredAiProvider;
  geminiModel: string;
  geminiLiteModel?: string;
  openaiModel: string;
  paidCallConsentGranted: boolean;
  dailyRequestLimit: number;
  requestsToday: number;
  usageDate: string;
  totalRequests: number;
  lastTestedProvider?: string;
  lastTestedAt?: string;
  lastTestOk?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type SourceInputKind =
  | 'pasted_text'
  | 'pdf'
  | 'docx'
  | 'txt_md'
  | 'image'
  | 'gradly_resource'
  | 'external_url'
  | 'notebook_ref'
  | 'personal_notes';

export interface StudioSourceItem {
  id: string;
  name: string;
  kind: SourceInputKind;
  status: 'ready' | 'processing' | 'link_only' | 'error';
  extractedText: string;
  url?: string;
  imageDataUrl?: string;
  mimeType?: string;
  errorMessage?: string;
  errorCode?: string;
  detectedTitle?: string;
  pageCount?: number;
  sourceKind?: 'web_page' | 'pdf_url';
  charCount: number;
}

export type GenerationStepKey =
  | 'fetching_link'
  | 'reading_content'
  | 'extracting_topics'
  | 'writing_notes'
  | 'saving_draft';

export type GenerationStepStatus =
  | 'pending'
  | 'active'
  | 'completed'
  | 'skipped'
  | 'failed'
  | 'cancelled';

export type GenerationJobStatus = 'running' | 'completed' | 'failed' | 'cancelled';

export interface StudioGenerationStepState {
  status: GenerationStepStatus;
  detail?: string;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
}

export const GENERATION_STEP_META: { key: GenerationStepKey; label: string }[] = [
  { key: 'fetching_link', label: 'Fetching link' },
  { key: 'reading_content', label: 'Reading content' },
  { key: 'extracting_topics', label: 'Extracting topics' },
  { key: 'writing_notes', label: 'Writing notes' },
  { key: 'saving_draft', label: 'Saving draft' },
];

export interface StudioGenerationJob {
  id: string;
  ownerId: string;
  workspaceId: string;
  subjectId: string;
  chapterId?: string;
  targetNoteId?: string;
  resultNoteId?: string;
  status: GenerationJobStatus;
  currentStep: GenerationStepKey;
  steps: Record<GenerationStepKey, StudioGenerationStepState>;
  provider: PreferredAiProvider;
  taskMode: 'standard' | 'lite';
  geminiModel: string;
  geminiLiteModel: string;
  openaiModel: string;
  paidCallConsentGranted: boolean;
  userDailyLimit: number;
  notesType: StudioNotesType;
  language: string;
  subjectName: string;
  chapterTitle: string;
  includeAddedExplanations: boolean;
  customInstructions: string;
  sourcesInputJson: string;
  sourcesDigestText: string;
  extractedTopics: string[];
  partialContent: string;
  suggestedTitle: string;
  providerUsed?: 'gemini' | 'openai';
  modelUsed?: string;
  hasAddedExplanations: boolean;
  sourcesUsed: string[];
  errorStep?: GenerationStepKey;
  errorMessage?: string;
  readyUnread: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AiProviderStatusResponse {
  gemini: {
    configured: boolean;
    defaultModel: string;
    defaultLiteModel: string;
    models: { id: string; label: string; tier: 'free' | 'paid'; role?: string; notes: string }[];
  };
  openai: {
    configured: boolean;
    optional?: boolean;
    models: { id: string; label: string; tier: 'paid'; notes: string }[];
  };
  serverDailyLimit: number;
  serverRequestsToday: number;
}
