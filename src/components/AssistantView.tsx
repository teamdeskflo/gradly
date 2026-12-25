import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Layers,
  ListChecks,
  Loader2,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Chapter, ResourceRecord, Subject, Topic } from '../types/kmax';
import type {
  AiProviderStatusResponse,
  StudioNoteRecord,
  UserAiSettings,
} from '../types/notesStudio';
import { OUTPUT_LANGUAGES } from '../types/notesStudio';
import {
  ASSISTANT_MODES,
  getAssistantModeMeta,
  getGroundingLabel,
  parseStructuredPayload,
  type AssistantAnswerReview,
  type AssistantChecklistItem,
  type AssistantFlashcard,
  type AssistantGrounding,
  type AssistantGroundingMode,
  type AssistantMessageRecord,
  type AssistantMode,
  type AssistantQuizQuestion,
  type AssistantRevisionItem,
  type AssistantSourceRef,
  type AssistantStudyPlanDay,
  type AssistantThreadRecord,
  type AssistantUploadedFileMeta,
} from '../types/assistant';
import {
  appendAssistantExchange,
  buildAssistantContextBundle,
  createAssistantThread,
  deleteAssistantThread,
  loadAssistantMessages,
  updateAssistantThread,
  type AssistantContextSourcePayload,
} from '../lib/assistantService';
import {
  askAssistantStreamWithAi,
  extractSourceViaServer,
  StudioAiApiError,
} from '../lib/studioApi';
import { updateUserAiSettings } from '../lib/notesStudioService';
import {
  parseMarkdownMathSegments,
  stripStreamingMarkers,
} from '../lib/markdownMath';

interface AssistantViewProps {
  uid: string;
  workspaceId: string;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  studioNotes: StudioNoteRecord[];
  resources: ResourceRecord[];
  threads: AssistantThreadRecord[];
  aiSettings: UserAiSettings | null;
  aiStatus: AiProviderStatusResponse | null;
  persistenceBlocked?: boolean;
  initialSubjectId?: string;
  initialChapterId?: string;
  initialNoteId?: string;
  initialResourceId?: string;
  initialMode?: AssistantMode;
  initialThreadId?: string;
  onOpenSubject: (subjectId: string, tab?: string) => void;
  onOpenChapter: (chapter: Chapter) => void;
  onOpenStudioNote: (noteId: string) => void;
  onOpenResource: (resourceId: string) => void;
  onOpenSettings: () => void;
  onSaveToStudio: (params: {
    title: string;
    content: string;
    subjectId: string;
    chapterId?: string;
    sourcesSummary: string[];
    providerUsed: 'gemini' | 'openai';
    modelUsed: string;
    hasAddedExplanations: boolean;
  }) => Promise<void>;
  onAddChecklistToTopics: (chapterId: string, items: string[]) => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

interface LocalThreadEntry {
  thread: AssistantThreadRecord;
  messages: AssistantMessageRecord[];
  updatedMs: number;
}

interface FailedTurnInfo {
  tempUserMsgId: string;
  errorMessage: string;
  prompt: string;
  mode: AssistantMode;
  questionText?: string;
  studentAnswer?: string;
  historySnapshot: { role: 'user' | 'assistant'; content: string }[];
  userDisplayContent: string;
  userSourceRefs: AssistantSourceRef[];
}

const MODE_ICONS: Record<AssistantMode, React.ComponentType<{ className?: string }>> = {
  chat: MessageSquare,
  explain: Sparkles,
  summarise: FileText,
  flashcards: Layers,
  quizzes: ClipboardCheck,
  answer_review: CheckCircle2,
  checklists: ListChecks,
  study_plans: CalendarClock,
  revision_suggestions: RotateCcw,
};

const DATE_GROUP_ORDER = ['Today', 'Yesterday', 'Previous 7 days', 'Older'] as const;
type DateGroupLabel = (typeof DATE_GROUP_ORDER)[number];

function getThreadTimestampMs(thread: AssistantThreadRecord, localUpdatedMs?: number): number {
  const upd = thread.updatedAt?.toMillis?.();
  if (typeof upd === 'number' && upd > 0) return upd;
  const crt = thread.createdAt?.toMillis?.();
  if (typeof crt === 'number' && crt > 0) return crt;
  return localUpdatedMs ?? 0;
}

function getDateGroupLabel(timestampMs: number): DateGroupLabel {
  if (!timestampMs) return 'Today';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;
  if (timestampMs >= startOfToday) return 'Today';
  if (timestampMs >= startOfToday - oneDay) return 'Yesterday';
  if (timestampMs >= startOfToday - 6 * oneDay) return 'Previous 7 days';
  return 'Older';
}

function getSidebarStorageKey(uid: string): string {
  return `gradly-ai-sidebar-open:${uid}`;
}

function getLocalThreadsStorageKey(uid: string, workspaceId: string): string {
  return `gradly-ai-local-threads:${uid}:${workspaceId}`;
}

function loadSidebarPreference(uid: string): boolean {
  try {
    const saved = localStorage.getItem(getSidebarStorageKey(uid));
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // ignore storage failures
  }
  return typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
}

function loadLocalThreadsFromStorage(
  uid: string,
  workspaceId: string
): Record<string, LocalThreadEntry> {
  try {
    const raw = localStorage.getItem(getLocalThreadsStorageKey(uid, workspaceId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, LocalThreadEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="my-3.5 overflow-hidden rounded-xl border border-[#DED4C3] bg-[#F2ECE0] dark:border-[#2F2C27] dark:bg-[#141310]">
      <div className="flex items-center justify-between border-b border-[#DED4C3] bg-[#EAE2D3]/70 px-3.5 py-2 dark:border-[#2F2C27] dark:bg-[#1B1916]">
        <span className="font-mono text-[12px] font-medium text-[#5E594F] dark:text-[#A9A193]">
          {lang || 'code'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Copy code block"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CFC4B0] bg-[#FCF9F4] px-2.5 py-1 text-[12px] font-medium text-[#292723] transition hover:border-[#FF6A00] dark:border-[#34312C] dark:bg-[#23211C] dark:text-[#F5F0E6]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed text-[#292723] dark:text-[#EDE7DB]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const PROSE_CLASSES = [
  'text-[15px] leading-[1.68] text-[#292723] dark:text-[#EAE4D9] break-words',
  '[&_h1]:font-display [&_h1]:text-[22px] [&_h1]:font-bold [&_h1]:tracking-tight [&_h1]:text-[#171613] dark:[&_h1]:text-[#F5F0E6] [&_h1]:mt-5 [&_h1]:mb-2.5 [&_h1:first-child]:mt-0',
  '[&_h2]:font-display [&_h2]:text-[18px] [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:text-[#171613] dark:[&_h2]:text-[#F5F0E6] [&_h2]:mt-5 [&_h2]:mb-2 [&_h2:first-child]:mt-0',
  '[&_h3]:font-display [&_h3]:text-[16px] [&_h3]:font-semibold [&_h3]:text-[#171613] dark:[&_h3]:text-[#F5F0E6] [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3:first-child]:mt-0',
  '[&_h4]:text-[15px] [&_h4]:font-semibold [&_h4]:text-[#171613] dark:[&_h4]:text-[#F5F0E6] [&_h4]:mt-3 [&_h4]:mb-1',
  '[&_p]:my-2.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0',
  '[&_ul]:my-2.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1.5',
  '[&_ol]:my-2.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:space-y-1.5',
  '[&_li]:leading-[1.65] [&_li>p]:my-1',
  '[&_strong]:font-semibold [&_strong]:text-[#171613] dark:[&_strong]:text-[#F5F0E6]',
  '[&_em]:italic',
  '[&_a]:text-[#B85000] dark:[&_a]:text-[#FF9547] [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-[#FF6A00]',
  '[&_hr]:my-5 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-[#DDD4C3] dark:[&_hr]:border-[#2F2C27]',
  '[&_blockquote]:my-3.5 [&_blockquote]:rounded-xl [&_blockquote]:border [&_blockquote]:border-[#DED4C3] dark:[&_blockquote]:border-[#2F2C27] [&_blockquote]:bg-[#FCF9F4] dark:[&_blockquote]:bg-[#171613] [&_blockquote]:px-4 [&_blockquote]:py-3 [&_blockquote]:text-[14px] [&_blockquote]:text-[#4A453D] dark:[&_blockquote]:text-[#CBC5B9]',
  '[&_code]:rounded [&_code]:bg-[#EAE2D3] dark:[&_code]:bg-[#25231E] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-[#292723] dark:[&_code]:text-[#F5F0E6]',
  '[&_.katex]:text-[1.03em] [&_.katex-display]:my-0',
].join(' ');

const TABLE_CLASSES = [
  'w-full min-w-max border-collapse text-left text-[13.5px] leading-snug text-[#292723] dark:text-[#EAE4D9]',
  '[&_thead]:bg-[#EAE2D3]/75 dark:[&_thead]:bg-[#1F1D19] [&_thead]:border-b [&_thead]:border-[#CFC4B0] dark:[&_thead]:border-[#34312C]',
  '[&_th]:px-3.5 [&_th]:py-2.5 [&_th]:font-display [&_th]:text-[13px] [&_th]:font-semibold [&_th]:text-[#171613] dark:[&_th]:text-[#F5F0E6] [&_th]:whitespace-nowrap',
  '[&_td]:px-3.5 [&_td]:py-2.5 [&_td]:align-top [&_td]:border-t [&_td]:border-[#E5DDD0] dark:[&_td]:border-[#292723] [&_td]:tabular-nums',
  '[&_tbody_tr:hover]:bg-[#F5F0E6]/65 dark:[&_tbody_tr:hover]:bg-[#201E1A]',
  '[&_code]:rounded [&_code]:bg-[#EAE2D3] dark:[&_code]:bg-[#25231E] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[12px]',
].join(' ');

function MarkdownMathContent({
  content,
  allowWideTables = true,
}: {
  content: string;
  allowWideTables?: boolean;
}) {
  const segments = useMemo(() => parseMarkdownMathSegments(content), [content]);

  if (segments.length === 0) return null;

  return (
    <div className="space-y-3">
      {segments.map((seg, idx) => {
        if (seg.type === 'code') {
          return (
            <div key={idx} className={allowWideTables ? 'mx-auto w-full max-w-[800px]' : 'w-full'}>
              <CodeBlock lang={seg.lang} code={seg.code} />
            </div>
          );
        }

        if (seg.type === 'math-display') {
          return (
            <div
              key={idx}
              className={`${allowWideTables ? 'mx-auto w-full max-w-[800px]' : 'w-full'} overflow-x-auto rounded-xl border border-[#E5DDD0] bg-[#FCF9F4] px-4 py-3 text-center text-[#171613] dark:border-[#2A2823] dark:bg-[#161512] dark:text-[#F5F0E6]`}
              dangerouslySetInnerHTML={{ __html: seg.html }}
            />
          );
        }

        if (seg.type === 'table') {
          return (
            <div
              key={idx}
              className={`${allowWideTables ? 'mx-auto w-full max-w-[1060px]' : 'w-full'} overflow-x-auto rounded-xl border border-[#DDD4C3] bg-[#FCF9F4] dark:border-[#2F2C27] dark:bg-[#161512]`}
            >
              <div className={TABLE_CLASSES} dangerouslySetInnerHTML={{ __html: seg.html }} />
            </div>
          );
        }

        return (
          <div
            key={idx}
            className={`${allowWideTables ? 'mx-auto w-full max-w-[800px]' : 'w-full'} ${PROSE_CLASSES}`}
            dangerouslySetInnerHTML={{ __html: seg.html }}
          />
        );
      })}
    </div>
  );
}

function FlashcardsWidget({ cards }: { cards: AssistantFlashcard[] }) {
  const [deck, setDeck] = useState<AssistantFlashcard[]>(cards);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    setDeck(cards);
    setIndex(0);
    setFlipped(false);
  }, [cards]);

  const current = deck[index];
  if (!current) return null;

  const handleShuffle = () => {
    const next = [...deck];
    for (let i = next.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    setDeck(next);
    setIndex(0);
    setFlipped(false);
  };

  return (
    <div className="mt-4 rounded-xl border border-[#DED4C3] bg-[#FCF9F4] p-4 dark:border-[#2E2C27] dark:bg-[#161512]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tabular-nums text-[#5E594F] dark:text-[#A9A396]">
          Card {index + 1} of {deck.length} · {flipped ? 'Answer' : 'Prompt'}
        </span>
        <button
          type="button"
          onClick={handleShuffle}
          className="inline-flex items-center gap-1 rounded-lg border border-[#DED4C3] px-2.5 py-1 text-xs font-medium text-[#292723] transition hover:bg-[#EFE9DD] dark:border-[#34312C] dark:text-[#E8E2D6] dark:hover:bg-[#23211D]"
        >
          <Shuffle className="h-3.5 w-3.5" />
          Shuffle
        </button>
      </div>

      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className="flex min-h-[140px] w-full flex-col items-center justify-center rounded-xl border border-[#CFC4B0] bg-white px-5 py-6 text-center transition hover:border-[#FF6A00] dark:border-[#34312C] dark:bg-[#1D1B17] dark:hover:border-[#FF6A00]"
      >
        <div className="mb-2 text-[11px] font-semibold tracking-wider text-[#B85000] dark:text-[#FF9547]">
          {flipped ? 'Back' : 'Front'} — tap to flip
        </div>
        <div className="max-w-lg text-sm font-medium leading-relaxed text-[#171613] dark:text-[#F5F0E6]">
          {flipped ? current.back : current.front}
        </div>
        {current.sourceLabel && (
          <div className="mt-3 text-[11px] text-[#7A7469] dark:text-[#9D978B]">
            Source: {current.sourceLabel}
          </div>
        )}
      </button>

      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            setIndex((prev) => (prev - 1 + deck.length) % deck.length);
            setFlipped(false);
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-[#DED4C3] px-3 py-1.5 text-xs font-medium text-[#292723] hover:bg-[#EFE9DD] dark:border-[#34312C] dark:text-[#E8E2D6] dark:hover:bg-[#23211D]"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Previous
        </button>
        <button
          type="button"
          onClick={() => {
            setIndex((prev) => (prev + 1) % deck.length);
            setFlipped(false);
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-[#FF6A00] px-3 py-1.5 text-xs font-semibold text-[#292723] hover:bg-[#ff7a1a]"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

function QuizWidget({ questions }: { questions: AssistantQuizQuestion[] }) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);

  const answeredCount = Object.keys(answers).length;
  const correctCount = questions.reduce(
    (sum, q, idx) => (answers[idx] === q.correctIndex ? sum + 1 : sum),
    0
  );

  return (
    <div className="mt-4 space-y-3 rounded-xl border border-[#DED4C3] bg-[#FCF9F4] p-4 dark:border-[#2E2C27] dark:bg-[#161512]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold tabular-nums text-[#5E594F] dark:text-[#A9A396]">
          Interactive Quiz · {questions.length} questions
          {checked ? ` · Score: ${correctCount}/${questions.length}` : ''}
        </span>
        <div className="flex items-center gap-2">
          {!checked ? (
            <button
              type="button"
              disabled={answeredCount === 0}
              onClick={() => setChecked(true)}
              className="rounded-lg bg-[#FF6A00] px-3 py-1.5 text-xs font-semibold text-[#292723] disabled:opacity-45"
            >
              Check Answers
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAnswers({});
                setChecked(false);
              }}
              className="rounded-lg border border-[#DED4C3] px-3 py-1.5 text-xs font-medium text-[#292723] hover:bg-[#EFE9DD] dark:border-[#34312C] dark:text-[#E8E2D6]"
            >
              Retry Quiz
            </button>
          )}
        </div>
      </div>

      {questions.map((q, qIdx) => {
        const picked = answers[qIdx];
        return (
          <div
            key={qIdx}
            className="rounded-lg border border-[#E5DDD0] bg-white p-3.5 dark:border-[#2A2823] dark:bg-[#1B1916]"
          >
            <div className="mb-2.5 text-sm font-medium text-[#171613] dark:text-[#F5F0E6]">
              {qIdx + 1}. {q.question}
            </div>
            <div className="space-y-1.5">
              {q.options.map((opt, oIdx) => {
                const isSelected = picked === oIdx;
                const isCorrect = q.correctIndex === oIdx;
                let style =
                  'border-[#DED4C3] text-[#292723] hover:bg-[#F5F0E6] dark:border-[#34312C] dark:text-[#DDD7CB] dark:hover:bg-[#25231E]';
                if (checked) {
                  if (isCorrect) {
                    style =
                      'border-emerald-600 bg-emerald-50 text-emerald-950 dark:border-emerald-500/70 dark:bg-emerald-950/40 dark:text-emerald-200';
                  } else if (isSelected && !isCorrect) {
                    style =
                      'border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-500/70 dark:bg-rose-950/40 dark:text-rose-200';
                  }
                } else if (isSelected) {
                  style =
                    'border-[#FF6A00] bg-[#FFF2E8] text-[#292723] dark:border-[#FF6A00] dark:bg-[#3A2413] dark:text-[#F5F0E6]';
                }
                return (
                  <button
                    key={oIdx}
                    type="button"
                    disabled={checked}
                    onClick={() => setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                    className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${style}`}
                  >
                    <span className="font-mono font-semibold">
                      {String.fromCharCode(65 + oIdx)}.
                    </span>
                    <span className="flex-1">{opt}</span>
                    {checked && isCorrect && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
            {checked && q.explanation && (
              <div className="mt-2.5 border-t border-[#ECE4D7] pt-2 text-xs leading-relaxed text-[#5E594F] dark:border-[#2C2A25] dark:text-[#B5AEA1]">
                <strong className="font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  Explanation:
                </strong>{' '}
                {q.explanation}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function AnswerReviewWidget({ review }: { review: AssistantAnswerReview }) {
  return (
    <div className="mt-4 space-y-3 rounded-xl border border-[#DED4C3] bg-[#FCF9F4] p-4 dark:border-[#2E2C27] dark:bg-[#161512]">
      <div className="flex items-center justify-between border-b border-[#E5DDD0] pb-2.5 dark:border-[#2A2823]">
        <span className="text-xs font-semibold text-[#5E594F] dark:text-[#A9A396]">
          Answer Review
        </span>
        <span className="font-display text-sm font-bold text-[#B85000] dark:text-[#FF9547]">
          {review.scoreLabel}
        </span>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {review.strengths.length > 0 && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/25">
            <div className="mb-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              Strengths
            </div>
            <ul className="list-disc space-y-1 pl-4 text-xs text-emerald-950 dark:text-emerald-100">
              {review.strengths.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        {review.gaps.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/50 dark:bg-amber-950/25">
            <div className="mb-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
              What to Improve
            </div>
            <ul className="list-disc space-y-1 pl-4 text-xs text-amber-950 dark:text-amber-100">
              {review.gaps.map((g, idx) => (
                <li key={idx}>{g}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {review.improvedAnswer && (
        <div className="rounded-lg border border-[#E5DDD0] bg-white p-3.5 dark:border-[#2A2823] dark:bg-[#1B1916]">
          <div className="mb-2 text-xs font-semibold text-[#292723] dark:text-[#F5F0E6]">
            Improved Model Answer
          </div>
          <MarkdownMathContent content={review.improvedAnswer} allowWideTables={false} />
        </div>
      )}
    </div>
  );
}

function ChecklistWidget({
  items,
  selectedChapter,
  onAddToTopics,
}: {
  items: AssistantChecklistItem[];
  selectedChapter?: Chapter;
  onAddToTopics: (chapterId: string, texts: string[]) => Promise<void>;
}) {
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!selectedChapter) return;
    setSaving(true);
    try {
      await onAddToTopics(
        selectedChapter.id,
        items.map((it) => it.text)
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-[#DED4C3] bg-[#FCF9F4] p-4 dark:border-[#2E2C27] dark:bg-[#161512]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold tabular-nums text-[#5E594F] dark:text-[#A9A396]">
          Checklist · {Object.values(checked).filter(Boolean).length}/{items.length} done
        </span>
        {selectedChapter && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6A00] px-3 py-1.5 text-xs font-semibold text-[#292723] disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Add to {selectedChapter.title} Topics
          </button>
        )}
      </div>
      <div className="space-y-1.5">
        {items.map((item, idx) => (
          <label
            key={idx}
            className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#E5DDD0] bg-white px-3 py-2 text-xs transition hover:border-[#CFC4B0] dark:border-[#2A2823] dark:bg-[#1B1916]"
          >
            <input
              type="checkbox"
              checked={Boolean(checked[idx])}
              onChange={(e) => setChecked((prev) => ({ ...prev, [idx]: e.target.checked }))}
              className="mt-0.5 h-3.5 w-3.5 accent-[#FF6A00]"
            />
            <span
              className={`flex-1 leading-relaxed ${
                checked[idx]
                  ? 'text-[#8C867B] line-through dark:text-[#787266]'
                  : 'text-[#292723] dark:text-[#EAE4D9]'
              }`}
            >
              {item.text}
            </span>
            {item.priority && (
              <span className="shrink-0 text-[11px] font-medium text-[#7A7469] dark:text-[#9D978B]">
                {item.priority}
              </span>
            )}
          </label>
        ))}
      </div>
    </div>
  );
}

function StudyPlanWidget({
  days,
  chaptersById,
  onOpenChapter,
}: {
  days: AssistantStudyPlanDay[];
  chaptersById: Map<string, Chapter>;
  onOpenChapter: (chapter: Chapter) => void;
}) {
  return (
    <div className="mt-4 space-y-2.5 rounded-xl border border-[#DED4C3] bg-[#FCF9F4] p-4 dark:border-[#2E2C27] dark:bg-[#161512]">
      <div className="text-xs font-semibold tabular-nums text-[#5E594F] dark:text-[#A9A396]">
        Study Plan · {days.length} sessions
      </div>
      <div className="space-y-2">
        {days.map((day, idx) => {
          const ch = day.chapterId ? chaptersById.get(day.chapterId) : undefined;
          return (
            <div
              key={idx}
              className="rounded-lg border border-[#E5DDD0] bg-white p-3 dark:border-[#2A2823] dark:bg-[#1B1916]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-[#B85000] dark:text-[#FF9547]">
                    {day.day}
                  </span>
                  <span className="mx-2 text-[#CFC4B0]">·</span>
                  <span className="text-xs font-semibold text-[#171613] dark:text-[#F5F0E6]">
                    {day.focus}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium tabular-nums text-[#7A7469] dark:text-[#9D978B]">
                    {day.durationMinutes} min
                  </span>
                  {ch && (
                    <button
                      type="button"
                      onClick={() => onOpenChapter(ch)}
                      className="inline-flex items-center gap-1 rounded border border-[#DED4C3] px-2 py-0.5 text-[11px] font-medium text-[#292723] hover:border-[#FF6A00] dark:border-[#34312C] dark:text-[#E8E2D6]"
                    >
                      Open Chapter
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
              {day.tasks.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[#45413A] dark:text-[#CBC5B9]">
                  {day.tasks.map((t, ti) => (
                    <li key={ti}>{t}</li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RevisionSuggestionsWidget({
  items,
  chaptersById,
  onOpenChapter,
  onReviseChapter,
}: {
  items: AssistantRevisionItem[];
  chaptersById: Map<string, Chapter>;
  onOpenChapter: (chapter: Chapter) => void;
  onReviseChapter: (chapter: Chapter) => void;
}) {
  return (
    <div className="mt-4 space-y-2.5 rounded-xl border border-[#DED4C3] bg-[#FCF9F4] p-4 dark:border-[#2E2C27] dark:bg-[#161512]">
      <div className="text-xs font-semibold text-[#5E594F] dark:text-[#A9A396]">
        Revision Suggestions · Prioritised
      </div>
      <div className="space-y-2">
        {items.map((item, idx) => {
          const ch = item.chapterId ? chaptersById.get(item.chapterId) : undefined;
          const priorityColor =
            item.priority === 'high'
              ? 'text-rose-700 dark:text-rose-300'
              : item.priority === 'medium'
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-emerald-700 dark:text-emerald-300';
          return (
            <div
              key={idx}
              className="rounded-lg border border-[#E5DDD0] bg-white p-3 dark:border-[#2A2823] dark:bg-[#1B1916]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#171613] dark:text-[#F5F0E6]">
                      {item.chapterTitle}
                    </span>
                    <span className={`text-[11px] font-semibold ${priorityColor}`}>
                      {item.priority} priority
                    </span>
                  </div>
                  {item.reason && (
                    <p className="mt-1 text-xs text-[#5E594F] dark:text-[#B5AEA1]">
                      {item.reason}
                    </p>
                  )}
                  {item.nextAction && (
                    <p className="mt-1 text-xs font-medium text-[#292723] dark:text-[#E8E2D6]">
                      Next: {item.nextAction}
                    </p>
                  )}
                </div>
                {ch && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenChapter(ch)}
                      className="rounded-lg border border-[#DED4C3] px-2.5 py-1 text-[11px] font-medium text-[#292723] hover:border-[#FF6A00] dark:border-[#34312C] dark:text-[#E8E2D6]"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => onReviseChapter(ch)}
                      className="rounded-lg bg-[#FF6A00] px-2.5 py-1 text-[11px] font-semibold text-[#292723]"
                    >
                      Revise with AI
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function buildPlainTextFromStructured(msg: AssistantMessageRecord): string {
  const payload = parseStructuredPayload(msg.structuredJson);
  const parts: string[] = [msg.content];
  if (payload?.flashcards?.length) {
    parts.push(
      '## Flashcards\n' +
        payload.flashcards.map((c, i) => `**${i + 1}. ${c.front}**\n${c.back}`).join('\n\n')
    );
  }
  if (payload?.quiz?.length) {
    parts.push(
      '## Quiz\n' +
        payload.quiz
          .map(
            (q, i) =>
              `**Q${i + 1}. ${q.question}**\n` +
              q.options.map((o, oi) => `- ${String.fromCharCode(65 + oi)}. ${o}`).join('\n') +
              `\n\nAnswer: **${String.fromCharCode(65 + q.correctIndex)}** — ${q.explanation}`
          )
          .join('\n\n')
    );
  }
  if (payload?.answerReview) {
    const ar = payload.answerReview;
    parts.push(
      `## Answer Review (${ar.scoreLabel})\n` +
        (ar.strengths.length ? `### Strengths\n${ar.strengths.map((s) => `- ${s}`).join('\n')}\n\n` : '') +
        (ar.gaps.length ? `### Areas to Improve\n${ar.gaps.map((g) => `- ${g}`).join('\n')}\n\n` : '') +
        (ar.improvedAnswer ? `### Improved Model Answer\n${ar.improvedAnswer}` : '')
    );
  }
  if (payload?.checklist?.length) {
    parts.push('## Checklist\n' + payload.checklist.map((c) => `- [ ] ${c.text}`).join('\n'));
  }
  if (payload?.studyPlan?.length) {
    parts.push(
      '## Study Plan\n' +
        payload.studyPlan
          .map(
            (d) =>
              `### ${d.day}: ${d.focus} (${d.durationMinutes} min)\n` +
              d.tasks.map((t) => `- ${t}`).join('\n')
          )
          .join('\n\n')
    );
  }
  if (payload?.revisionSuggestions?.length) {
    parts.push(
      '## Revision Suggestions\n' +
        payload.revisionSuggestions
          .map((r) => `- **${r.chapterTitle}** (${r.priority}): ${r.reason} — Next: ${r.nextAction}`)
          .join('\n')
    );
  }
  return parts.filter(Boolean).join('\n\n');
}

export function AssistantView({
  uid,
  workspaceId,
  subjects,
  chapters,
  topics,
  studioNotes,
  resources,
  threads,
  aiSettings,
  aiStatus,
  persistenceBlocked = false,
  initialSubjectId = '',
  initialChapterId = '',
  initialNoteId = '',
  initialResourceId = '',
  initialMode = 'chat',
  initialThreadId = '',
  onOpenSubject,
  onOpenChapter,
  onOpenStudioNote,
  onOpenResource,
  onOpenSettings,
  onSaveToStudio,
  onAddChecklistToTopics,
  onToast,
}: AssistantViewProps) {
  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const activeChapters = useMemo(() => chapters.filter((c) => !c.archived), [chapters]);
  const activeNotes = useMemo(() => studioNotes.filter((n) => !n.archived), [studioNotes]);
  const activeResources = useMemo(() => resources.filter((r) => !r.archived), [resources]);

  const chaptersById = useMemo(
    () => new Map(activeChapters.map((c) => [c.id, c])),
    [activeChapters]
  );
  const subjectsById = useMemo(
    () => new Map(activeSubjects.map((s) => [s.id, s])),
    [activeSubjects]
  );

  // Per-user local fallback cache when Firestore assistant rules aren't published
  const [localThreadsMap, setLocalThreadsMap] = useState<Record<string, LocalThreadEntry>>(() =>
    loadLocalThreadsFromStorage(uid, workspaceId)
  );
  useEffect(() => {
    setLocalThreadsMap(loadLocalThreadsFromStorage(uid, workspaceId));
  }, [uid, workspaceId]);

  const persistLocalThreadsMap = useCallback(
    (updater: (prev: Record<string, LocalThreadEntry>) => Record<string, LocalThreadEntry>) => {
      setLocalThreadsMap((prev) => {
        const next = updater(prev);
        try {
          localStorage.setItem(getLocalThreadsStorageKey(uid, workspaceId), JSON.stringify(next));
        } catch {
          // ignore quota limits
        }
        return next;
      });
    },
    [uid, workspaceId]
  );

  // Per-user persisted history sidebar open/closed state
  const [historyOpen, setHistoryOpen] = useState<boolean>(() => loadSidebarPreference(uid));
  useEffect(() => {
    setHistoryOpen(loadSidebarPreference(uid));
  }, [uid]);

  const setAndPersistHistoryOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setHistoryOpen((prev) => {
        const value = typeof next === 'function' ? next(prev) : next;
        try {
          localStorage.setItem(getSidebarStorageKey(uid), String(value));
        } catch {
          // ignore
        }
        return value;
      });
    },
    [uid]
  );

  // Thread & message state
  const [activeThreadId, setActiveThreadId] = useState<string>(initialThreadId);
  const [messages, setMessages] = useState<AssistantMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // Context & mode state
  const [mode, setMode] = useState<AssistantMode>(initialMode);
  const [groundingMode, setGroundingMode] = useState<AssistantGroundingMode>('auto');
  const [language, setLanguage] = useState<string>('English');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(initialSubjectId);
  const [selectedChapterId, setSelectedChapterId] = useState<string>(initialChapterId);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>(
    initialNoteId ? [initialNoteId] : []
  );
  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>(
    initialResourceId ? [initialResourceId] : []
  );
  const [uploadedSources, setUploadedSources] = useState<AssistantContextSourcePayload[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Composer & streaming state
  const [promptText, setPromptText] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [studentAnswer, setStudentAnswer] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [failedTurn, setFailedTurn] = useState<FailedTurnInfo | null>(null);
  const [saveBlockedWarning, setSaveBlockedWarning] = useState<string | null>(null);

  // History sidebar controls
  const [threadSearch, setThreadSearch] = useState('');
  const [threadSubjectFilter, setThreadSubjectFilter] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteThread, setConfirmDeleteThread] = useState<AssistantThreadRecord | null>(
    null
  );
  const [deletingThread, setDeletingThread] = useState(false);

  // Slide-over Context drawer & copy/save UI state
  const [contextDrawerOpen, setContextDrawerOpen] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [savingStudioMsgId, setSavingStudioMsgId] = useState<string | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const sendingRef = useRef<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const skipNextThreadLoadRef = useRef<string | null>(null);

  // Merge Firestore threads with per-user local fallback threads
  const mergedThreads = useMemo(() => {
    const byId = new Map<string, { thread: AssistantThreadRecord; sortMs: number }>();
    for (const entry of Object.values(localThreadsMap)) {
      if (!entry?.thread || entry.thread.archived) continue;
      byId.set(entry.thread.id, {
        thread: entry.thread,
        sortMs: entry.updatedMs || 0,
      });
    }
    for (const t of threads) {
      if (t.archived) continue;
      byId.set(t.id, {
        thread: t,
        sortMs: getThreadTimestampMs(t),
      });
    }
    return Array.from(byId.values());
  }, [threads, localThreadsMap]);

  const activeThread = useMemo(
    () => mergedThreads.find((x) => x.thread.id === activeThreadId)?.thread ?? null,
    [mergedThreads, activeThreadId]
  );

  // Sync incoming deep-link props
  useEffect(() => {
    if (initialThreadId) {
      setActiveThreadId(initialThreadId);
    }
  }, [initialThreadId]);

  useEffect(() => {
    if (initialThreadId) return;
    if (initialMode) setMode(initialMode);
    if (initialSubjectId) setSelectedSubjectId(initialSubjectId);
    if (initialChapterId) {
      setSelectedChapterId(initialChapterId);
      const ch = chaptersById.get(initialChapterId);
      if (ch && !initialSubjectId) setSelectedSubjectId(ch.subjectId);
    }
    if (initialNoteId) {
      setSelectedNoteIds((prev) => (prev.includes(initialNoteId) ? prev : [...prev, initialNoteId]));
    }
    if (initialResourceId) {
      setSelectedResourceIds((prev) =>
        prev.includes(initialResourceId) ? prev : [...prev, initialResourceId]
      );
    }
  }, [
    initialSubjectId,
    initialChapterId,
    initialNoteId,
    initialResourceId,
    initialMode,
    initialThreadId,
    chaptersById,
  ]);

  // Load messages when selecting an existing thread
  useEffect(() => {
    if (!activeThreadId) {
      setMessages([]);
      setFailedTurn(null);
      return;
    }

    if (skipNextThreadLoadRef.current === activeThreadId) {
      skipNextThreadLoadRef.current = null;
      return;
    }

    const localEntry = localThreadsMap[activeThreadId];
    if (activeThreadId.startsWith('local-t-') && localEntry) {
      setMessages(localEntry.messages);
      setFailedTurn(null);
      setMode(localEntry.thread.mode);
      setSelectedSubjectId(localEntry.thread.subjectId || '');
      setSelectedChapterId(localEntry.thread.chapterId || '');
      setSelectedNoteIds(localEntry.thread.studioNoteIds || []);
      setSelectedResourceIds(localEntry.thread.resourceIds || []);
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setFailedTurn(null);
    loadAssistantMessages(uid, workspaceId, activeThreadId)
      .then((loaded) => {
        if (cancelled) return;
        setMessages(loaded);
        const th = threads.find((t) => t.id === activeThreadId);
        if (th) {
          setMode(th.mode);
          setSelectedSubjectId(th.subjectId || '');
          setSelectedChapterId(th.chapterId || '');
          setSelectedNoteIds(th.studioNoteIds || []);
          setSelectedResourceIds(th.resourceIds || []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          onToast(
            err instanceof Error ? err.message : 'Could not load chat history.',
            'error'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uid, workspaceId, activeThreadId]);

  // Smart auto-scroll: only scroll when near bottom
  const handleMessagesScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < 96;
    isNearBottomRef.current = near;
    setShowJumpToLatest(!near && messages.length > 0);
  }, [messages.length]);

  const scrollToLatest = useCallback((behavior: ScrollBehavior = 'smooth') => {
    isNearBottomRef.current = true;
    setShowJumpToLatest(false);
    endRef.current?.scrollIntoView({ behavior });
  }, []);

  useEffect(() => {
    if (isNearBottomRef.current) {
      endRef.current?.scrollIntoView({ behavior: sending ? 'auto' : 'smooth' });
    }
  }, [messages, sending]);

  // Auto-grow composer textarea up to ~160px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [promptText]);

  // Abort in-flight request if unmounted
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const groupedThreads = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    const filtered = mergedThreads
      .filter(({ thread }) =>
        !threadSubjectFilter ? true : thread.subjectId === threadSubjectFilter
      )
      .filter(({ thread }) => {
        if (!q) return true;
        return (
          thread.title.toLowerCase().includes(q) ||
          thread.lastMessagePreview.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.sortMs - a.sortMs);

    const groups: { label: DateGroupLabel; items: { thread: AssistantThreadRecord; sortMs: number }[] }[] =
      DATE_GROUP_ORDER.map((label) => ({ label, items: [] }));

    for (const item of filtered) {
      const grp = getDateGroupLabel(item.sortMs);
      const bucket = groups.find((g) => g.label === grp);
      if (bucket) bucket.items.push(item);
    }
    return groups.filter((g) => g.items.length > 0);
  }, [mergedThreads, threadSearch, threadSubjectFilter]);

  const filteredChaptersForSubject = useMemo(() => {
    if (!selectedSubjectId) return activeChapters;
    return activeChapters.filter((c) => c.subjectId === selectedSubjectId);
  }, [activeChapters, selectedSubjectId]);

  const filteredNotesForContext = useMemo(() => {
    return activeNotes
      .filter((n) => (!selectedSubjectId ? true : n.subjectId === selectedSubjectId))
      .slice(0, 30);
  }, [activeNotes, selectedSubjectId]);

  const filteredResourcesForContext = useMemo(() => {
    return activeResources
      .filter((r) => (!selectedSubjectId ? true : r.subjectId === selectedSubjectId))
      .slice(0, 30);
  }, [activeResources, selectedSubjectId]);

  const selectedSubject = selectedSubjectId ? subjectsById.get(selectedSubjectId) : undefined;
  const selectedChapter = selectedChapterId ? chaptersById.get(selectedChapterId) : undefined;
  const activeModeMeta = getAssistantModeMeta(mode);

  const contextBundle = useMemo(
    () =>
      buildAssistantContextBundle({
        subjects: activeSubjects,
        chapters: activeChapters,
        topics,
        studioNotes: activeNotes,
        resources: activeResources,
        selectedSubjectId,
        selectedChapterId,
        selectedNoteIds,
        selectedResourceIds,
        uploadedSources,
      }),
    [
      activeSubjects,
      activeChapters,
      topics,
      activeNotes,
      activeResources,
      selectedSubjectId,
      selectedChapterId,
      selectedNoteIds,
      selectedResourceIds,
      uploadedSources,
    ]
  );

  const readableSourceCount = contextBundle.sources.length;
  const hasSnapshotForMode =
    (mode === 'study_plans' || mode === 'revision_suggestions') &&
    (contextBundle.chapterSummary.length > 0 || contextBundle.subjectSummary.length > 0);
  const aiUnavailable =
    aiStatus !== null && !aiStatus.gemini.configured && !aiStatus.openai.configured;

  const closeHistoryOnMobile = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setAndPersistHistoryOpen(false);
    }
  }, [setAndPersistHistoryOpen]);

  const startNewChat = useCallback(
    (overrideMode?: AssistantMode, keepContext = true) => {
      abortControllerRef.current?.abort();
      sendingRef.current = false;
      setSending(false);
      setStreamingMsgId(null);
      setActiveThreadId('');
      setMessages([]);
      setFailedTurn(null);
      if (overrideMode) setMode(overrideMode);
      if (!keepContext) {
        setSelectedSubjectId('');
        setSelectedChapterId('');
        setSelectedNoteIds([]);
        setSelectedResourceIds([]);
        setUploadedSources([]);
      }
      closeHistoryOnMobile();
      window.setTimeout(() => textareaRef.current?.focus(), 20);
    },
    [closeHistoryOnMobile]
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (uploadedSources.length >= 5) {
      onToast('You can attach up to 5 uploaded files per chat.', 'info');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      onToast('File is larger than 12 MB. Please attach a smaller file.', 'error');
      return;
    }
    setUploadingFile(true);
    try {
      const lower = file.name.toLowerCase();
      let kind: 'pdf' | 'docx' | 'txt_md' | 'image' = 'txt_md';
      if (lower.endsWith('.pdf')) kind = 'pdf';
      else if (lower.endsWith('.docx')) kind = 'docx';
      else if (file.type.startsWith('image/')) kind = 'image';

      const base64Data = await fileToBase64(file);
      const extracted = await extractSourceViaServer({
        kind,
        name: file.name,
        base64Data,
        mimeType: file.type || undefined,
      });

      if (extracted.status === 'error') {
        throw new Error(extracted.warning || 'Could not extract text from file.');
      }

      setUploadedSources((prev) => [
        ...prev,
        {
          kind: 'file',
          id: `${Date.now()}`,
          label: file.name,
          text: (extracted.extractedText || '').slice(0, 14000),
          imageDataUrl: extracted.imageDataUrl,
          mimeType: extracted.mimeType,
        },
      ]);
      onToast(`Attached "${file.name}" as study context.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'File upload failed.', 'error');
    } finally {
      setUploadingFile(false);
    }
  };

  const persistExchange = useCallback(
    async (params: {
      sendMode: AssistantMode;
      userMsgId: string;
      assistantMsgId: string;
      userMsgRecord: AssistantMessageRecord;
      assistantMsgRecord: AssistantMessageRecord;
      uploadedMeta: AssistantUploadedFileMeta[];
    }) => {
      const {
        sendMode,
        userMsgId,
        assistantMsgId,
        userMsgRecord,
        assistantMsgRecord,
        uploadedMeta,
      } = params;
      const modeMeta = getAssistantModeMeta(sendMode);
      const isCurrentlyLocalOnly = activeThreadId.startsWith('local-t-');

      const saveLocalFallback = (threadIdToUse: string, titleToUse: string) => {
        const nowMs = Date.now();
        persistLocalThreadsMap((prev) => {
          const existing = prev[threadIdToUse];
          const prevMsgs = existing?.messages ?? messages.filter((m) => m.id !== userMsgId && m.id !== assistantMsgId);
          const nextMsgs = [
            ...prevMsgs,
            { ...userMsgRecord, threadId: threadIdToUse },
            { ...assistantMsgRecord, threadId: threadIdToUse },
          ];
          return {
            ...prev,
            [threadIdToUse]: {
              thread: {
                id: threadIdToUse,
                ownerId: uid,
                workspaceId,
                title: titleToUse,
                mode: sendMode,
                subjectId: selectedSubjectId,
                chapterId: selectedChapterId,
                studioNoteIds: selectedNoteIds,
                resourceIds: selectedResourceIds,
                uploadedFiles: uploadedMeta,
                lastGrounding: assistantMsgRecord.grounding,
                messageCount: nextMsgs.length,
                lastMessagePreview: assistantMsgRecord.content.slice(0, 120),
                archived: false,
              },
              messages: nextMsgs,
              updatedMs: nowMs,
            },
          };
        });
      };

      const autoTitle = (
        selectedChapter
          ? `${modeMeta.shortLabel}: ${selectedChapter.title}`
          : selectedSubject
            ? `${modeMeta.shortLabel}: ${selectedSubject.name}`
            : userMsgRecord.content.replace(/[#>*_`]/g, ' ')
      )
        .trim()
        .slice(0, 64) || `${modeMeta.shortLabel} Chat`;

      if (persistenceBlocked || isCurrentlyLocalOnly) {
        const localId = isCurrentlyLocalOnly ? activeThreadId : `local-t-${Date.now()}`;
        saveLocalFallback(localId, activeThread?.title || autoTitle);
        if (!activeThreadId) {
          skipNextThreadLoadRef.current = localId;
          setActiveThreadId(localId);
        }
        return;
      }

      try {
        let targetThreadId = activeThreadId;
        let targetMessageCount = activeThread?.messageCount ?? messages.length;
        let targetTitle = activeThread?.title ?? autoTitle;

        if (!targetThreadId) {
          targetTitle = autoTitle;
          targetThreadId = await createAssistantThread(uid, workspaceId, {
            title: targetTitle,
            mode: sendMode,
            subjectId: selectedSubjectId,
            chapterId: selectedChapterId,
            studioNoteIds: selectedNoteIds,
            resourceIds: selectedResourceIds,
            uploadedFiles: uploadedMeta,
          });
          targetMessageCount = 0;
        }

        const { userMsgId: savedUId, assistantMsgId: savedAId } = await appendAssistantExchange(
          uid,
          workspaceId,
          { id: targetThreadId, messageCount: targetMessageCount, title: targetTitle },
          {
            mode: sendMode,
            content: userMsgRecord.content,
            sourcesUsed: userMsgRecord.sourcesUsed,
          },
          {
            mode: sendMode,
            content: assistantMsgRecord.content,
            grounding: assistantMsgRecord.grounding || 'general',
            sourcesUsed: assistantMsgRecord.sourcesUsed,
            providerUsed: assistantMsgRecord.providerUsed || 'gemini',
            modelUsed: assistantMsgRecord.modelUsed,
            structuredJson: assistantMsgRecord.structuredJson,
          },
          {
            subjectId: selectedSubjectId,
            chapterId: selectedChapterId,
            studioNoteIds: selectedNoteIds,
            resourceIds: selectedResourceIds,
            uploadedFiles: uploadedMeta,
          }
        );

        if (!activeThreadId) {
          skipNextThreadLoadRef.current = targetThreadId;
          setActiveThreadId(targetThreadId);
        }
        setSaveBlockedWarning(null);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === userMsgId
              ? { ...m, id: savedUId, threadId: targetThreadId }
              : m.id === assistantMsgId
                ? { ...m, id: savedAId, threadId: targetThreadId }
                : m
          )
        );
      } catch (persistErr) {
        const rawMsg = persistErr instanceof Error ? persistErr.message : String(persistErr);
        const isPerm = /permission|insufficient/i.test(rawMsg);
        const localId = activeThreadId || `local-t-${Date.now()}`;
        saveLocalFallback(localId, activeThread?.title || autoTitle);
        if (!activeThreadId) {
          skipNextThreadLoadRef.current = localId;
          setActiveThreadId(localId);
        }
        setSaveBlockedWarning(
          isPerm
            ? "Saved locally on this device. Cloud sync requires publishing the updated firestore.rules for assistantThreads/assistantMessages in trygradly."
            : `Saved locally on this device (cloud save failed: ${rawMsg}).`
        );
      }
    },
    [
      activeThreadId,
      activeThread,
      messages,
      persistenceBlocked,
      persistLocalThreadsMap,
      selectedChapter,
      selectedChapterId,
      selectedNoteIds,
      selectedResourceIds,
      selectedSubject,
      selectedSubjectId,
      uid,
      workspaceId,
    ]
  );

  const runStreamTurn = useCallback(
    async (opts: {
      sendMode: AssistantMode;
      trimmedPrompt: string;
      qText: string;
      sAnswer: string;
      userDisplayContent: string;
      tempUserMsgId: string;
      historySnapshot: { role: 'user' | 'assistant'; content: string }[];
      reuseExistingUserMsg: boolean;
    }) => {
      if (sendingRef.current) return;
      sendingRef.current = true;
      setSending(true);
      setFailedTurn(null);

      const {
        sendMode,
        trimmedPrompt,
        qText,
        sAnswer,
        userDisplayContent,
        tempUserMsgId,
        historySnapshot,
        reuseExistingUserMsg,
      } = opts;

      const bundle = buildAssistantContextBundle({
        subjects: activeSubjects,
        chapters: activeChapters,
        topics,
        studioNotes: activeNotes,
        resources: activeResources,
        selectedSubjectId,
        selectedChapterId,
        selectedNoteIds,
        selectedResourceIds,
        uploadedSources,
      });

      const uploadedMeta: AssistantUploadedFileMeta[] = uploadedSources.map((s) => ({
        name: s.label.slice(0, 120),
        kind: s.mimeType?.startsWith('image/') ? 'image' : 'file',
      }));

      const localThreadId = activeThreadId || `local-t-${Date.now()}`;
      const tempAssistantMsgId = `local-a-${Date.now()}`;

      const userMsgRecord: AssistantMessageRecord = {
        id: tempUserMsgId,
        ownerId: uid,
        workspaceId,
        threadId: localThreadId,
        role: 'user',
        mode: sendMode,
        content: userDisplayContent,
        grounding: '',
        sourcesUsed: bundle.sourceRefs,
        providerUsed: '',
        modelUsed: '',
        structuredJson: '',
      };

      const placeholderAssistantRecord: AssistantMessageRecord = {
        id: tempAssistantMsgId,
        ownerId: uid,
        workspaceId,
        threadId: localThreadId,
        role: 'assistant',
        mode: sendMode,
        content: '',
        grounding: '',
        sourcesUsed: bundle.sourceRefs,
        providerUsed: '',
        modelUsed: '',
        structuredJson: '',
      };

      setStreamingMsgId(tempAssistantMsgId);
      isNearBottomRef.current = true;
      setShowJumpToLatest(false);

      setMessages((prev) => {
        if (reuseExistingUserMsg) {
          return [...prev, placeholderAssistantRecord];
        }
        return [...prev, userMsgRecord, placeholderAssistantRecord];
      });

      const abortController = new AbortController();
      abortControllerRef.current = abortController;
      let streamedRaw = '';

      try {
        const apiRes = await askAssistantStreamWithAi(
          {
            provider: aiSettings?.preferredProvider ?? 'auto',
            taskMode: 'standard',
            geminiModel: aiSettings?.geminiModel || 'gemini-3.8-flash',
            geminiLiteModel: aiSettings?.geminiLiteModel || 'gemini-3.5-flash-lite',
            openaiModel: aiSettings?.openaiModel || 'gpt-4o-mini',
            paidCallConsentGranted: Boolean(aiSettings?.paidCallConsentGranted),
            userDailyLimit: aiSettings?.dailyRequestLimit || 30,
            mode: sendMode,
            groundingMode,
            language,
            prompt: trimmedPrompt,
            questionText: sendMode === 'answer_review' ? qText : undefined,
            studentAnswer: sendMode === 'answer_review' ? sAnswer : undefined,
            subjectSummary: bundle.subjectSummary,
            chapterSummary: bundle.chapterSummary,
            sources: bundle.sources.map((s) => ({
              kind: s.kind,
              id: s.id,
              label: s.label,
              text: s.text,
              imageDataUrl: s.imageDataUrl,
              mimeType: s.mimeType,
            })),
            history: historySnapshot,
          },
          {
            onDelta: (chunk) => {
              streamedRaw += chunk;
              const visible = stripStreamingMarkers(streamedRaw);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantMsgId ? { ...m, content: visible } : m
                )
              );
            },
          },
          abortController.signal
        );

        const structuredJson = apiRes.structured ? JSON.stringify(apiRes.structured) : '';
        const finalAssistantRecord: AssistantMessageRecord = {
          id: tempAssistantMsgId,
          ownerId: uid,
          workspaceId,
          threadId: localThreadId,
          role: 'assistant',
          mode: sendMode,
          content: apiRes.content,
          grounding: apiRes.grounding,
          sourcesUsed: apiRes.sourcesUsed,
          providerUsed: apiRes.providerUsed,
          modelUsed: apiRes.modelUsed,
          structuredJson,
        };

        setMessages((prev) =>
          prev.map((m) => (m.id === tempAssistantMsgId ? finalAssistantRecord : m))
        );
        setStreamingMsgId(null);

        void persistExchange({
          sendMode,
          userMsgId: tempUserMsgId,
          assistantMsgId: tempAssistantMsgId,
          userMsgRecord,
          assistantMsgRecord: finalAssistantRecord,
          uploadedMeta,
        });

        const today = new Date().toISOString().slice(0, 10);
        const nextRequestsToday =
          aiSettings?.usageDate === today ? (aiSettings.requestsToday || 0) + 1 : 1;
        void updateUserAiSettings(uid, {
          usageDate: today,
          requestsToday: nextRequestsToday,
          totalRequests: (aiSettings?.totalRequests || 0) + 1,
        }).catch(() => {});
      } catch (err) {
        const isAbort =
          abortController.signal.aborted ||
          (err instanceof DOMException && err.name === 'AbortError');
        const partialVisible = stripStreamingMarkers(streamedRaw);

        if (isAbort && partialVisible.trim()) {
          const partialRecord: AssistantMessageRecord = {
            ...placeholderAssistantRecord,
            content: `${partialVisible}\n\n*(Stopped)*`,
            grounding: bundle.sources.length > 0 ? 'mixed' : 'general',
          };
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAssistantMsgId ? partialRecord : m))
          );
          setStreamingMsgId(null);
          void persistExchange({
            sendMode,
            userMsgId: tempUserMsgId,
            assistantMsgId: tempAssistantMsgId,
            userMsgRecord,
            assistantMsgRecord: partialRecord,
            uploadedMeta,
          });
        } else {
          // Remove empty placeholder assistant message, keep user message in chat with error + Retry
          setMessages((prev) => prev.filter((m) => m.id !== tempAssistantMsgId));
          setStreamingMsgId(null);
          const errorMessage = isAbort
            ? 'Generation stopped before a reply started.'
            : err instanceof StudioAiApiError
              ? (() => {
                  const statusPrefix = `HTTP ${err.status}`;
                  const codeTag = err.code ? ` (${err.code})` : '';
                  return err.message.startsWith(statusPrefix)
                    ? `${err.message}${codeTag && !err.message.includes(err.code!) ? codeTag : ''}`
                    : `${statusPrefix}${codeTag}: ${err.message}`;
                })()
              : err instanceof Error
                ? err.message
                : 'Could not reach the AI Assistant.';
          setFailedTurn({
            tempUserMsgId,
            errorMessage,
            prompt: trimmedPrompt,
            mode: sendMode,
            questionText: qText,
            studentAnswer: sAnswer,
            historySnapshot,
            userDisplayContent,
            userSourceRefs: bundle.sourceRefs,
          });
        }
      } finally {
        abortControllerRef.current = null;
        sendingRef.current = false;
        setSending(false);
        setStreamingMsgId(null);
      }
    },
    [
      activeChapters,
      activeNotes,
      activeResources,
      activeSubjects,
      activeThreadId,
      aiSettings,
      groundingMode,
      language,
      persistExchange,
      selectedChapterId,
      selectedNoteIds,
      selectedResourceIds,
      selectedSubjectId,
      topics,
      uid,
      uploadedSources,
      workspaceId,
    ]
  );

  const executeSend = useCallback(
    (customPrompt?: string, overrideMode?: AssistantMode) => {
      if (sendingRef.current) return;

      const sendMode = overrideMode ?? mode;
      const modeMeta = getAssistantModeMeta(sendMode);
      const rawInput = customPrompt ?? promptText;
      const trimmedPrompt = rawInput.trim() || modeMeta.defaultPrompt;

      if (sendMode === 'answer_review' && !studentAnswer.trim() && !rawInput.trim()) {
        onToast('Paste your written answer before clicking Review.', 'error');
        return;
      }
      if (sendMode !== 'answer_review' && !trimmedPrompt) {
        onToast('Type a question or choose a quick mode starter.', 'error');
        return;
      }

      const qText = questionText.trim();
      const sAnswer = studentAnswer.trim();
      const userDisplayContent =
        sendMode === 'answer_review'
          ? [
              qText ? `**Question:** ${qText}` : '',
              sAnswer ? `**My Answer:**\n${sAnswer}` : '',
              rawInput.trim() ? `**Notes:** ${rawInput.trim()}` : '',
            ]
              .filter(Boolean)
              .join('\n\n')
          : trimmedPrompt;

      const historySnapshot = messages
        .filter((m) => m.content.trim().length > 0)
        .slice(-10)
        .map((m) => ({
          role: m.role,
          content: m.content.slice(0, 1200),
        }));

      // Clear input immediately before streaming starts
      if (customPrompt === undefined) {
        setPromptText('');
        if (textareaRef.current) {
          textareaRef.current.style.height = 'auto';
        }
      }
      if (sendMode === 'answer_review') {
        setQuestionText('');
        setStudentAnswer('');
      }

      const tempUserMsgId = `local-u-${Date.now()}`;
      void runStreamTurn({
        sendMode,
        trimmedPrompt,
        qText,
        sAnswer,
        userDisplayContent,
        tempUserMsgId,
        historySnapshot,
        reuseExistingUserMsg: false,
      });
    },
    [mode, messages, onToast, promptText, questionText, runStreamTurn, studentAnswer]
  );

  const handleRetryFailedTurn = useCallback(() => {
    if (!failedTurn || sendingRef.current) return;
    const snap = failedTurn;
    void runStreamTurn({
      sendMode: snap.mode,
      trimmedPrompt: snap.prompt,
      qText: snap.questionText ?? '',
      sAnswer: snap.studentAnswer ?? '',
      userDisplayContent: snap.userDisplayContent,
      tempUserMsgId: snap.tempUserMsgId,
      historySnapshot: snap.historySnapshot,
      reuseExistingUserMsg: true,
    });
  }, [failedTurn, runStreamTurn]);

  const handleStopGenerating = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleRenameThread = async (threadId: string) => {
    const clean = renameDraft.trim();
    setRenamingId(null);
    if (!clean) return;

    if (threadId.startsWith('local-t-') || localThreadsMap[threadId]) {
      persistLocalThreadsMap((prev) => {
        const existing = prev[threadId];
        if (!existing) return prev;
        return {
          ...prev,
          [threadId]: {
            ...existing,
            thread: { ...existing.thread, title: clean },
          },
        };
      });
    }

    if (!threadId.startsWith('local-t-')) {
      try {
        await updateAssistantThread(threadId, { title: clean });
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Rename failed.', 'error');
        return;
      }
    }
    onToast('Chat renamed.', 'success');
  };

  const handleConfirmDeleteThread = async () => {
    if (!confirmDeleteThread) return;
    setDeletingThread(true);
    const target = confirmDeleteThread;
    try {
      if (localThreadsMap[target.id]) {
        persistLocalThreadsMap((prev) => {
          const next = { ...prev };
          delete next[target.id];
          return next;
        });
      }
      if (!target.id.startsWith('local-t-')) {
        await deleteAssistantThread(uid, workspaceId, target);
      }
      if (activeThreadId === target.id) {
        startNewChat();
      }
      setConfirmDeleteThread(null);
      onToast('Chat deleted.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete chat.', 'error');
    } finally {
      setDeletingThread(false);
    }
  };

  const handleCopyMessage = async (msg: AssistantMessageRecord) => {
    try {
      await navigator.clipboard.writeText(buildPlainTextFromStructured(msg));
      setCopiedMsgId(msg.id);
      window.setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      onToast('Could not copy to clipboard.', 'error');
    }
  };

  const handleSaveMsgToStudio = async (msg: AssistantMessageRecord) => {
    if (!selectedSubjectId && activeSubjects.length === 0) {
      onToast('Create a subject first to save into Notes Studio.', 'info');
      return;
    }
    const targetSubjectId = selectedSubjectId || activeSubjects[0].id;
    setSavingStudioMsgId(msg.id);
    try {
      const mMeta = getAssistantModeMeta(msg.mode);
      const title = selectedChapter
        ? `${mMeta.shortLabel} — ${selectedChapter.title}`
        : `${mMeta.shortLabel} — ${activeThread?.title || 'AI Study Note'}`;
      await onSaveToStudio({
        title: title.slice(0, 140),
        content: buildPlainTextFromStructured(msg),
        subjectId: targetSubjectId,
        chapterId: selectedChapterId || undefined,
        sourcesSummary: msg.sourcesUsed.map((s) => s.label),
        providerUsed: msg.providerUsed === 'openai' ? 'openai' : 'gemini',
        modelUsed: msg.modelUsed,
        hasAddedExplanations: msg.grounding !== 'source_based',
      });
    } finally {
      setSavingStudioMsgId(null);
    }
  };

  const handleSourceDrillDown = (ref: AssistantSourceRef) => {
    if (ref.kind === 'subject' && ref.id) {
      onOpenSubject(ref.id);
    } else if (ref.kind === 'chapter' && ref.id) {
      const ch = chaptersById.get(ref.id);
      if (ch) onOpenChapter(ch);
    } else if (ref.kind === 'note' && ref.id) {
      onOpenStudioNote(ref.id);
    } else if (ref.kind === 'resource' && ref.id) {
      onOpenResource(ref.id);
    }
  };

  const renderThreadsPanel = () => (
    <div className="flex h-full flex-col bg-[#FCF9F4] dark:bg-[#151411]">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#DDD4C3] px-3.5 dark:border-[#2F2C27]">
        <button
          type="button"
          onClick={() => startNewChat()}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FF6A00] px-3 py-2 text-xs font-semibold text-[#292723] transition hover:bg-[#e55f00] whitespace-nowrap"
        >
          <Plus className="h-4 w-4 shrink-0" />
          New chat
        </button>
        <button
          type="button"
          onClick={() => setAndPersistHistoryOpen(false)}
          aria-label="Close chat history"
          title="Close chat history"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#DDD4C3] text-[#5E594F] transition hover:bg-[#EAE2D3] hover:text-[#292723] dark:border-[#2F2C27] dark:text-[#A9A193] dark:hover:bg-[#23211C] dark:hover:text-[#F5F0E6]"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      <div className="shrink-0 space-y-2 border-b border-[#DDD4C3] p-3 dark:border-[#2F2C27]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8A8478]" />
          <input
            type="text"
            value={threadSearch}
            onChange={(e) => setThreadSearch(e.target.value)}
            placeholder="Search chats…"
            aria-label="Search chats"
            className="w-full rounded-lg border border-[#DDD4C3] bg-white py-1.5 pl-8 pr-7 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
          />
          {threadSearch && (
            <button
              type="button"
              onClick={() => setThreadSearch('')}
              aria-label="Clear search"
              className="absolute right-2 top-2 text-[#8A8478] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <select
          value={threadSubjectFilter}
          onChange={(e) => setThreadSubjectFilter(e.target.value)}
          aria-label="Filter chats by subject"
          className="w-full rounded-lg border border-[#DDD4C3] bg-white px-2.5 py-1.5 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
        >
          <option value="">All subjects</option>
          {activeSubjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-2.5">
        {groupedThreads.length === 0 ? (
          <div className="px-3 py-10 text-center text-xs leading-relaxed text-[#7A7469] dark:text-[#9D978B]">
            {threadSearch || threadSubjectFilter
              ? 'No chats match your filter.'
              : 'No previous chats yet. Ask a question to start your history.'}
          </div>
        ) : (
          groupedThreads.map((group) => (
            <div key={group.label} className="space-y-1">
              <div className="px-2 py-1 text-[11px] font-semibold text-[#7A7469] dark:text-[#9D978B]">
                {group.label}
              </div>
              {group.items.map(({ thread: t }) => {
                const isActive = t.id === activeThreadId;
                const subj = t.subjectId ? subjectsById.get(t.subjectId) : undefined;
                const ch = t.chapterId ? chaptersById.get(t.chapterId) : undefined;
                return (
                  <div
                    key={t.id}
                    className={`group rounded-xl border px-2.5 py-2 transition ${
                      isActive
                        ? 'border-[#FF6A00] bg-[#FFF4EB] dark:border-[#FF6A00] dark:bg-[#2B1D13]'
                        : 'border-transparent hover:border-[#DDD4C3] hover:bg-white dark:hover:border-[#2F2C27] dark:hover:bg-[#1C1A16]'
                    }`}
                  >
                    {renamingId === t.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          autoFocus
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRenameThread(t.id);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="min-w-0 flex-1 rounded border border-[#FF6A00] bg-white px-2 py-1 text-xs text-[#292723] outline-none dark:bg-[#141310] dark:text-[#F5F0E6]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRenameThread(t.id)}
                          aria-label="Save title"
                          className="rounded p-1 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveThreadId(t.id);
                              closeHistoryOnMobile();
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate text-[13px] font-semibold text-[#171613] dark:text-[#F5F0E6]">
                              {t.title}
                            </div>
                            <div className="mt-0.5 line-clamp-1 text-[11px] text-[#7A7469] dark:text-[#9D978B]">
                              {t.lastMessagePreview || getAssistantModeMeta(t.mode).label}
                            </div>
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(t.id);
                                setRenameDraft(t.title);
                              }}
                              aria-label="Rename chat"
                              title="Rename chat"
                              className="rounded p-1 text-[#7A7469] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteThread(t)}
                              aria-label="Delete chat"
                              title="Delete chat"
                              className="rounded p-1 text-[#7A7469] hover:text-rose-600 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        {(subj || ch) && (
                          <div className="mt-1 truncate text-[11px] text-[#7A7469] dark:text-[#9D978B]">
                            {subj ? subj.shortCode || subj.name : ''}
                            {subj && ch ? ' · ' : ''}
                            {ch ? ch.title : ''}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );

  const renderContextPanel = () => (
    <div className="flex h-full flex-col bg-[#FCF9F4] dark:bg-[#151411]">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#DDD4C3] px-4 dark:border-[#2F2C27]">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#FF6A00]" />
          <span className="font-display text-sm font-bold text-[#171613] dark:text-[#F5F0E6]">
            Study Context & Settings
          </span>
        </div>
        <button
          type="button"
          onClick={() => setContextDrawerOpen(false)}
          aria-label="Close context panel"
          className="rounded-lg p-1.5 text-[#7A7469] hover:bg-[#EAE2D3] hover:text-[#292723] dark:hover:bg-[#23211C] dark:hover:text-[#F5F0E6]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-[#6A6459] dark:text-[#A09A8E]">
            Source Grounding
          </label>
          <select
            value={groundingMode}
            onChange={(e) => setGroundingMode(e.target.value as AssistantGroundingMode)}
            className="w-full rounded-lg border border-[#DDD4C3] bg-white px-2.5 py-2 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
          >
            <option value="auto">Auto (source + general)</option>
            <option value="source_only">Strict source only</option>
          </select>
          <p className="text-[11px] leading-snug text-[#7A7469] dark:text-[#9D978B]">
            {readableSourceCount > 0 || hasSnapshotForMode
              ? `${readableSourceCount} readable source${readableSourceCount === 1 ? '' : 's'} attached${hasSnapshotForMode ? ' · workspace snapshot active' : ''}.`
              : 'No notes or files attached — answers will be marked General.'}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-[#6A6459] dark:text-[#A09A8E]">
            Reply Language
          </label>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="w-full rounded-lg border border-[#DDD4C3] bg-white px-2.5 py-2 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
          >
            {OUTPUT_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-[#6A6459] dark:text-[#A09A8E]">
              Subject
            </label>
            {selectedSubject && (
              <button
                type="button"
                onClick={() => onOpenSubject(selectedSubject.id)}
                className="text-[11px] font-medium text-[#B85000] hover:underline dark:text-[#FF9547]"
              >
                Open
              </button>
            )}
          </div>
          <select
            value={selectedSubjectId}
            onChange={(e) => {
              const nextSubj = e.target.value;
              setSelectedSubjectId(nextSubj);
              if (selectedChapterId && chaptersById.get(selectedChapterId)?.subjectId !== nextSubj) {
                setSelectedChapterId('');
              }
            }}
            className="w-full rounded-lg border border-[#DDD4C3] bg-white px-2.5 py-2 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
          >
            <option value="">All subjects (workspace)</option>
            {activeSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-[#6A6459] dark:text-[#A09A8E]">
              Chapter
            </label>
            {selectedChapter && (
              <button
                type="button"
                onClick={() => onOpenChapter(selectedChapter)}
                className="text-[11px] font-medium text-[#B85000] hover:underline dark:text-[#FF9547]"
              >
                Open
              </button>
            )}
          </div>
          <select
            value={selectedChapterId}
            onChange={(e) => {
              const chId = e.target.value;
              setSelectedChapterId(chId);
              const ch = chaptersById.get(chId);
              if (ch && ch.subjectId !== selectedSubjectId) {
                setSelectedSubjectId(ch.subjectId);
              }
            }}
            className="w-full rounded-lg border border-[#DDD4C3] bg-white px-2.5 py-2 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
          >
            <option value="">No specific chapter</option>
            {filteredChaptersForSubject.map((c) => (
              <option key={c.id} value={c.id}>
                {c.number ? `${c.number}. ` : ''}
                {c.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[#6A6459] dark:text-[#A09A8E]">
            Notes Studio ({selectedNoteIds.length} selected)
          </div>
          {filteredNotesForContext.length === 0 ? (
            <p className="text-[11px] text-[#7A7469] dark:text-[#9D978B]">
              No Studio notes for this selection.
            </p>
          ) : (
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[#DDD4C3] bg-white p-1.5 dark:border-[#2E2C27] dark:bg-[#1B1916]">
              {filteredNotesForContext.map((note) => {
                const checked = selectedNoteIds.includes(note.id);
                return (
                  <div
                    key={note.id}
                    className="flex items-center gap-2 rounded px-1.5 py-1 hover:bg-[#F5F0E6] dark:hover:bg-[#24221D]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedNoteIds((prev) =>
                          prev.includes(note.id)
                            ? prev.filter((id) => id !== note.id)
                            : [...prev, note.id].slice(0, 10)
                        )
                      }
                      className="h-3.5 w-3.5 accent-[#FF6A00]"
                    />
                    <span className="min-w-0 flex-1 truncate text-[11px] text-[#292723] dark:text-[#EAE4D9]">
                      {note.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenStudioNote(note.id)}
                      title="Open note"
                      className="shrink-0 text-[#7A7469] hover:text-[#FF6A00]"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[#6A6459] dark:text-[#A09A8E]">
            Library Files & Links ({selectedResourceIds.length} selected)
          </div>
          {filteredResourcesForContext.length === 0 ? (
            <p className="text-[11px] text-[#7A7469] dark:text-[#9D978B]">
              No library resources for this selection.
            </p>
          ) : (
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[#DDD4C3] bg-white p-1.5 dark:border-[#2E2C27] dark:bg-[#1B1916]">
              {filteredResourcesForContext.map((res) => {
                const checked = selectedResourceIds.includes(res.id);
                return (
                  <div
                    key={res.id}
                    className="flex items-center gap-2 rounded px-1.5 py-1 hover:bg-[#F5F0E6] dark:hover:bg-[#24221D]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedResourceIds((prev) =>
                          prev.includes(res.id)
                            ? prev.filter((id) => id !== res.id)
                            : [...prev, res.id].slice(0, 10)
                        )
                      }
                      className="h-3.5 w-3.5 accent-[#FF6A00]"
                    />
                    <span className="min-w-0 flex-1 truncate text-[11px] text-[#292723] dark:text-[#EAE4D9]">
                      {res.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenResource(res.id)}
                      title="Open resource"
                      className="shrink-0 text-[#7A7469] hover:text-[#FF6A00]"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-2 border-t border-[#DDD4C3] pt-3 dark:border-[#292723]">
          <button
            type="button"
            disabled={uploadingFile}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#292723] bg-white px-3 py-2 text-xs font-semibold text-[#292723] transition hover:bg-[#F5F0E6] disabled:opacity-50 dark:border-[#444038] dark:bg-[#1C1A16] dark:text-[#F5F0E6] dark:hover:bg-[#25231E]"
          >
            {uploadingFile ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {uploadingFile ? 'Extracting file…' : 'Attach File (PDF / DOCX / TXT / Img)'}
          </button>

          {uploadedSources.length > 0 && (
            <div className="space-y-1">
              {uploadedSources.map((src, idx) => (
                <div
                  key={`${src.id}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#DDD4C3] bg-white px-2.5 py-1.5 text-[11px] dark:border-[#32302B] dark:bg-[#1B1916]"
                >
                  <span className="min-w-0 flex-1 truncate text-[#292723] dark:text-[#EAE4D9]">
                    {src.label}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setUploadedSources((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-[#7A7469] hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[#DDD4C3] bg-[#F5F0E6] p-3 text-[11px] text-[#5E594F] dark:border-[#2E2C27] dark:bg-[#1B1916] dark:text-[#A9A396]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#292723] dark:text-[#F5F0E6]">AI Provider</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-medium text-[#B85000] hover:underline dark:text-[#FF9547]"
            >
              Settings
            </button>
          </div>
          <div className="mt-1 tabular-nums">
            {aiSettings?.preferredProvider === 'openai'
              ? `OpenAI (${aiSettings.openaiModel || 'gpt-4o-mini'})`
              : `Gemini (${aiSettings?.geminiModel || 'gemini-3.8-flash'})`}
            {aiStatus ? ` · ${aiStatus.serverRequestsToday}/${aiStatus.serverDailyLimit} today` : ''}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative flex flex-1 min-h-0 w-full overflow-hidden bg-[#F5F0E6] dark:bg-[#10100E]">
      {/* Hidden shared file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.txt,.md,image/*"
        onChange={(e) => void handleFileUpload(e)}
        className="hidden"
      />

      {/* Desktop Collapsible Chat History Sidebar */}
      <aside
        aria-label="Chat history"
        className={`hidden lg:block shrink-0 overflow-hidden bg-[#FCF9F4] dark:bg-[#151411] transition-[width] duration-200 ${
          historyOpen
            ? 'w-[272px] border-r border-[#DDD4C3] dark:border-[#2F2C27]'
            : 'w-0 border-r-0'
        }`}
      >
        <div className="h-full w-[272px]">{renderThreadsPanel()}</div>
      </aside>

      {/* Mobile Slide-Over Chat History Sidebar */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <aside
            aria-label="Chat history drawer"
            className="relative z-10 h-full w-[290px] max-w-[85vw] border-r border-[#DDD4C3] shadow-2xl dark:border-[#2F2C27]"
          >
            {renderThreadsPanel()}
          </aside>
          <button
            type="button"
            aria-label="Close chat history"
            onClick={() => setAndPersistHistoryOpen(false)}
            className="flex-1 bg-[#10100E]/45 backdrop-blur-[1px]"
          />
        </div>
      )}

      {/* Main Chat Column */}
      <div className="flex min-w-0 min-h-0 flex-1 flex-col bg-[#F5F0E6] dark:bg-[#10100E]">
        {/* Fixed Header & Mode Strip */}
        <div className="shrink-0 border-b border-[#DDD4C3] bg-[#FCF9F4] px-4 py-2.5 sm:px-6 dark:border-[#2F2C27] dark:bg-[#151411]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setAndPersistHistoryOpen((prev) => !prev)}
                aria-label={historyOpen ? 'Hide chat history' : 'Show chat history'}
                title={historyOpen ? 'Hide chat history' : 'Show chat history'}
                aria-expanded={historyOpen}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#DDD4C3] bg-white text-[#292723] transition hover:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
              >
                {historyOpen ? (
                  <PanelLeftClose className="h-4 w-4" />
                ) : (
                  <PanelLeftOpen className="h-4 w-4" />
                )}
              </button>

              <div className="min-w-0">
                <h1 className="truncate font-display text-[17px] font-bold tracking-tight text-[#171613] dark:text-[#F5F0E6]">
                  {activeThread ? activeThread.title : 'AI Study Assistant'}
                </h1>
                <p className="hidden truncate text-xs text-[#665F54] sm:block dark:text-[#A9A193]">
                  {activeModeMeta.description}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setContextDrawerOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DDD4C3] bg-white px-3 text-xs font-medium text-[#292723] transition hover:border-[#FF6A00] whitespace-nowrap shrink-0 dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#FF6A00]" />
                <span>Context</span>
                {contextBundle.sourceRefs.length > 0 && (
                  <span className="tabular-nums text-[#665F54] dark:text-[#A9A193]">
                    ({contextBundle.sourceRefs.length})
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => startNewChat()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DDD4C3] bg-white px-3 text-xs font-semibold text-[#292723] transition hover:bg-[#EAE2D3] whitespace-nowrap shrink-0 dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6] dark:hover:bg-[#23211C]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">New chat</span>
              </button>
            </div>
          </div>

          {/* 9-Mode Segmented Controls */}
          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5">
            {ASSISTANT_MODES.map((m) => {
              const Icon = MODE_ICONS[m.id];
              const isSelected = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                    isSelected
                      ? 'border-[#292723] bg-[#292723] text-[#F5F0E6] dark:border-[#FF6A00] dark:bg-[#FF6A00] dark:text-[#292723]'
                      : 'border-[#DDD4C3] bg-white text-[#4A453D] hover:border-[#FF6A00] dark:border-[#2E2C27] dark:bg-[#1C1A16] dark:text-[#D5CFC2]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {m.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Active Clickable Context Strip */}
          {contextBundle.sourceRefs.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="font-medium text-[#665F54] dark:text-[#A9A193]">Sources:</span>
              {contextBundle.sourceRefs.map((ref, idx) => {
                const clickable = ref.kind !== 'file' && Boolean(ref.id);
                return clickable ? (
                  <button
                    key={`${ref.kind}-${ref.id}-${idx}`}
                    type="button"
                    onClick={() => handleSourceDrillDown(ref)}
                    className="inline-flex items-center gap-1 font-medium text-[#292723] underline decoration-[#CFC4B0] underline-offset-2 hover:text-[#FF6A00] hover:decoration-[#FF6A00] dark:text-[#EAE4D9]"
                  >
                    {ref.kind === 'note' ? (
                      <FileText className="h-3 w-3 text-[#FF6A00]" />
                    ) : ref.kind === 'resource' ? (
                      <FolderOpen className="h-3 w-3 text-[#FF6A00]" />
                    ) : (
                      <BookOpen className="h-3 w-3 text-[#FF6A00]" />
                    )}
                    <span className="max-w-[180px] truncate">{ref.label}</span>
                  </button>
                ) : (
                  <span
                    key={`file-${idx}`}
                    className="inline-flex items-center gap-1 font-medium text-[#5E594F] dark:text-[#B5AEA1]"
                  >
                    <Upload className="h-3 w-3 text-[#FF6A00]" />
                    <span className="max-w-[180px] truncate">{ref.label}</span>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* Optional Fixed Notices */}
        {aiUnavailable && (
          <div className="shrink-0 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950 sm:px-6 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="mx-auto flex max-w-[800px] flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  No AI provider key is configured on the server yet. Add <strong>GEMINI_API_KEY</strong> (or OpenAI) in server environment variables to run prompts.
                </span>
              </div>
              <button type="button" onClick={onOpenSettings} className="font-semibold underline">
                AI Settings
              </button>
            </div>
          </div>
        )}

        {(persistenceBlocked || saveBlockedWarning) && (
          <div className="shrink-0 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950 sm:px-6 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="mx-auto flex max-w-[800px] items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {saveBlockedWarning ||
                  'AI replies work right now. Chats are saved on this device until the updated firestore.rules (assistantThreads & assistantMessages) are published in trygradly.'}
              </span>
            </div>
          </div>
        )}

        {/* Scrollable Message Timeline (ONLY this area scrolls) */}
        <div className="relative flex-1 min-h-0">
          <div
            ref={scrollContainerRef}
            onScroll={handleMessagesScroll}
            className="h-full overflow-y-auto overscroll-contain px-4 py-6 sm:px-6 lg:px-10"
          >
            {loadingMessages ? (
              <div className="flex h-48 items-center justify-center gap-2 text-sm text-[#665F54] dark:text-[#A9A193]">
                <Loader2 className="h-4 w-4 animate-spin text-[#FF6A00]" />
                Loading conversation…
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto max-w-[800px] py-4 sm:py-8">
                <div className="border-b border-[#DDD4C3] pb-6 dark:border-[#2F2C27]">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-[#171613] dark:text-[#F5F0E6]">
                    Study smarter with your Gradly context
                  </h2>
                  <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#5E594F] dark:text-[#A9A193]">
                    Attach a subject, chapter, Studio note, library file, or PDF/image via Context. Every reply tells you clearly whether it is Source-based, Source + General, or General.
                  </p>
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    {
                      m: 'explain' as AssistantMode,
                      title: 'Explain this chapter',
                      prompt: 'Explain the key concepts clearly with simple worked examples.',
                    },
                    {
                      m: 'summarise' as AssistantMode,
                      title: 'Summarise notes',
                      prompt: 'Summarise my selected notes into high-yield revision bullets.',
                    },
                    {
                      m: 'flashcards' as AssistantMode,
                      title: 'Build flashcards',
                      prompt: 'Create 8 active-recall flashcards for key definitions and formulas.',
                    },
                    {
                      m: 'quizzes' as AssistantMode,
                      title: 'Quiz me (5 MCQs)',
                      prompt: 'Create a 5-question multiple-choice quiz with explanations.',
                    },
                    {
                      m: 'study_plans' as AssistantMode,
                      title: '5-day study plan',
                      prompt: 'Build a realistic 5-day study plan from my chapter progress.',
                    },
                    {
                      m: 'revision_suggestions' as AssistantMode,
                      title: 'What to revise first',
                      prompt:
                        'Recommend what I should revise first based on mastery and review flags.',
                    },
                  ].map((starter) => {
                    const Icon = MODE_ICONS[starter.m];
                    return (
                      <button
                        key={starter.m}
                        type="button"
                        onClick={() => {
                          setMode(starter.m);
                          setPromptText(starter.prompt);
                          textareaRef.current?.focus();
                        }}
                        className="flex flex-col items-start rounded-xl border border-[#DDD4C3] bg-[#FCF9F4] p-4 text-left transition hover:border-[#FF6A00] dark:border-[#2F2C27] dark:bg-[#171613] dark:hover:border-[#FF6A00]"
                      >
                        <Icon className="mb-2.5 h-4 w-4 text-[#FF6A00]" />
                        <span className="text-[13px] font-semibold text-[#171613] dark:text-[#F5F0E6]">
                          {starter.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-7 pb-4">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const isStreamingThis = streamingMsgId === msg.id;
                  const gMeta = getGroundingLabel(msg.grounding as AssistantGrounding | '');
                  const structured = !isUser ? parseStructuredPayload(msg.structuredJson) : null;

                  if (isUser) {
                    const isFailedUserMsg = failedTurn?.tempUserMsgId === msg.id;
                    return (
                      <div key={msg.id} className="mx-auto w-full max-w-[800px]">
                        <div className="flex flex-col items-end">
                          <div className="mb-1 flex items-center gap-2 text-[12px] text-[#665F54] dark:text-[#A9A193]">
                            <span>You</span>
                            <span aria-hidden="true">·</span>
                            <span>{getAssistantModeMeta(msg.mode).shortLabel}</span>
                          </div>
                          <div className="max-w-[90%] sm:max-w-[78%] rounded-2xl border border-[#292723] bg-[#292723] px-4 py-3 text-[15px] leading-relaxed text-[#F5F0E6] dark:border-[#3A3731] dark:bg-[#23211C]">
                            <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                          </div>
                        </div>

                        {isFailedUserMsg && failedTurn && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-800/80 dark:bg-rose-950/35 dark:text-rose-200">
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <AlertCircle className="h-4 w-4 shrink-0" />
                              <span className="break-words">{failedTurn.errorMessage}</span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                onClick={handleRetryFailedTurn}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-800"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Retry
                              </button>
                              <button
                                type="button"
                                onClick={onOpenSettings}
                                className="px-2 py-1 text-xs font-semibold underline"
                              >
                                AI Settings
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="w-full">
                      {/* Assistant turn metadata */}
                      <div className="mx-auto mb-2 flex w-full max-w-[800px] flex-wrap items-center gap-2 text-[12px] text-[#665F54] dark:text-[#A9A193]">
                        <span className="font-semibold text-[#171613] dark:text-[#F5F0E6]">
                          Gradly AI
                        </span>
                        {msg.grounding && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              title={gMeta.description}
                              className={`inline-flex items-center gap-1 font-medium ${
                                msg.grounding === 'source_based'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : msg.grounding === 'mixed'
                                    ? 'text-[#B85000] dark:text-[#FF9547]'
                                    : 'text-[#665F54] dark:text-[#A9A193]'
                              }`}
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              {gMeta.label}
                            </span>
                          </>
                        )}
                        {msg.providerUsed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {msg.providerUsed === 'openai' ? 'OpenAI' : 'Gemini'} ({msg.modelUsed})
                            </span>
                          </>
                        )}
                      </div>

                      {/* Thinking state before first delta */}
                      {isStreamingThis && !msg.content.trim() ? (
                        <div className="mx-auto flex w-full max-w-[800px] items-center gap-2.5 py-2 text-sm text-[#5E594F] dark:text-[#B5AEA1]">
                          <Loader2 className="h-4 w-4 animate-spin text-[#FF6A00]" />
                          <span>Thinking with {getAssistantModeMeta(msg.mode).label}…</span>
                        </div>
                      ) : (
                        <>
                          <MarkdownMathContent content={msg.content} allowWideTables />
                          {isStreamingThis && (
                            <div className="mx-auto mt-2 flex w-full max-w-[800px] items-center gap-2 text-xs text-[#665F54] dark:text-[#A9A193]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF6A00]" />
                              <span>Streaming reply…</span>
                            </div>
                          )}
                        </>
                      )}

                      {/* Interactive structured tools (constrained to 800px) */}
                      {structured && (
                        <div className="mx-auto w-full max-w-[800px]">
                          {structured.flashcards && structured.flashcards.length > 0 && (
                            <FlashcardsWidget cards={structured.flashcards} />
                          )}
                          {structured.quiz && structured.quiz.length > 0 && (
                            <QuizWidget questions={structured.quiz} />
                          )}
                          {structured.answerReview && (
                            <AnswerReviewWidget review={structured.answerReview} />
                          )}
                          {structured.checklist && structured.checklist.length > 0 && (
                            <ChecklistWidget
                              items={structured.checklist}
                              selectedChapter={selectedChapter}
                              onAddToTopics={onAddChecklistToTopics}
                            />
                          )}
                          {structured.studyPlan && structured.studyPlan.length > 0 && (
                            <StudyPlanWidget
                              days={structured.studyPlan}
                              chaptersById={chaptersById}
                              onOpenChapter={onOpenChapter}
                            />
                          )}
                          {structured.revisionSuggestions &&
                            structured.revisionSuggestions.length > 0 && (
                              <RevisionSuggestionsWidget
                                items={structured.revisionSuggestions}
                                chaptersById={chaptersById}
                                onOpenChapter={onOpenChapter}
                                onReviseChapter={(ch) => {
                                  setSelectedSubjectId(ch.subjectId);
                                  setSelectedChapterId(ch.id);
                                  setMode('summarise');
                                  setPromptText(
                                    `Give me a rapid revision summary and top exam traps for "${ch.title}".`
                                  );
                                  textareaRef.current?.focus();
                                }}
                              />
                            )}
                        </div>
                      )}

                      {/* Sources used & Actions */}
                      {!isStreamingThis && msg.content.trim() && (
                        <div className="mx-auto mt-3 w-full max-w-[800px] space-y-2.5 border-t border-[#DDD4C3]/80 pt-3 dark:border-[#2F2C27]">
                          {msg.sourcesUsed && msg.sourcesUsed.length > 0 && (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                              <span className="font-medium text-[#665F54] dark:text-[#A9A193]">
                                Sources used:
                              </span>
                              {msg.sourcesUsed.map((s, si) =>
                                s.id && s.kind !== 'file' ? (
                                  <button
                                    key={si}
                                    type="button"
                                    onClick={() => handleSourceDrillDown(s)}
                                    className="font-medium text-[#292723] underline decoration-[#CFC4B0] underline-offset-2 hover:text-[#FF6A00] hover:decoration-[#FF6A00] dark:text-[#EAE4D9]"
                                  >
                                    {s.label}
                                  </button>
                                ) : (
                                  <span
                                    key={si}
                                    className="font-medium text-[#5E594F] dark:text-[#B5AEA1]"
                                  >
                                    {s.label}
                                  </span>
                                )
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD4C3] bg-[#FCF9F4] px-3 py-1.5 text-xs font-medium text-[#292723] transition hover:bg-[#EAE2D3] dark:border-[#34312C] dark:bg-[#191815] dark:text-[#E8E2D6] dark:hover:bg-[#23211D]"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              {copiedMsgId === msg.id ? 'Copied reply' : 'Copy reply'}
                            </button>
                            <button
                              type="button"
                              disabled={savingStudioMsgId === msg.id}
                              onClick={() => void handleSaveMsgToStudio(msg)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD4C3] bg-[#FCF9F4] px-3 py-1.5 text-xs font-medium text-[#292723] transition hover:border-[#FF6A00] disabled:opacity-50 dark:border-[#34312C] dark:bg-[#191815] dark:text-[#E8E2D6]"
                            >
                              {savingStudioMsgId === msg.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <FileText className="h-3.5 w-3.5" />
                              )}
                              Save to Notes Studio
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>
            )}
          </div>

          {/* Floating Jump to Latest button when user scrolls up */}
          {showJumpToLatest && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
              <button
                type="button"
                onClick={() => scrollToLatest('smooth')}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#292723] bg-[#FCF9F4] px-3.5 py-1.5 text-xs font-semibold text-[#292723] shadow-lg transition hover:border-[#FF6A00] hover:bg-[#FFF4EB] dark:border-[#3A3731] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
              >
                <ChevronDown className="h-3.5 w-3.5 text-[#FF6A00]" />
                Jump to latest
              </button>
            </div>
          )}
        </div>

        {/* Fixed Composer, Attachments & Controls */}
        <div className="shrink-0 border-t border-[#DDD4C3] bg-[#FCF9F4] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 dark:border-[#2F2C27] dark:bg-[#151411]">
          <div className="mx-auto w-full max-w-[800px]">
            {mode === 'answer_review' && (
              <div className="mb-2.5 grid gap-2 sm:grid-cols-2">
                <textarea
                  rows={2}
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  placeholder="Exam or practice question (optional)…"
                  className="w-full resize-none rounded-xl border-[1.5px] border-[#CFC4B0] bg-white px-3 py-2 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#3A3731] dark:bg-[#1B1916] dark:text-[#F5F0E6]"
                />
                <textarea
                  rows={2}
                  value={studentAnswer}
                  onChange={(e) => setStudentAnswer(e.target.value)}
                  placeholder="Paste your written answer to review…"
                  className="w-full resize-none rounded-xl border-[1.5px] border-[#CFC4B0] bg-white px-3 py-2 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#3A3731] dark:bg-[#1B1916] dark:text-[#F5F0E6]"
                />
              </div>
            )}

            {/* Attached files bar */}
            {uploadedSources.length > 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                {uploadedSources.map((src, idx) => (
                  <div
                    key={`${src.id}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD4C3] bg-white px-2.5 py-1 text-xs text-[#292723] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#EAE4D9]"
                  >
                    <Paperclip className="h-3 w-3 text-[#FF6A00]" />
                    <span className="max-w-[160px] truncate">{src.label}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${src.label}`}
                      onClick={() =>
                        setUploadedSources((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-[#7A7469] hover:text-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <button
                type="button"
                disabled={uploadingFile || sending}
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach PDF, DOCX, text, or image"
                title="Attach file (PDF, DOCX, TXT, Image)"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#DDD4C3] bg-white text-[#292723] transition hover:border-[#FF6A00] disabled:opacity-50 dark:border-[#34312C] dark:bg-[#1B1916] dark:text-[#F5F0E6]"
              >
                {uploadingFile ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#FF6A00]" />
                ) : (
                  <Paperclip className="h-4 w-4" />
                )}
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (!sendingRef.current) executeSend();
                  }
                }}
                placeholder={activeModeMeta.placeholder}
                className="max-h-[160px] min-h-[44px] flex-1 resize-none overflow-y-auto rounded-xl border-[1.5px] border-[#292723]/70 bg-white px-3.5 py-2.5 text-[15px] leading-snug text-[#292723] outline-none transition focus:border-[#FF6A00] dark:border-[#444038] dark:bg-[#1B1916] dark:text-[#F5F0E6] dark:focus:border-[#FF6A00]"
              />

              {sending ? (
                <button
                  type="button"
                  onClick={handleStopGenerating}
                  aria-label="Stop generating"
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#292723] px-4 text-sm font-semibold text-[#F5F0E6] transition hover:bg-[#3B3832] dark:bg-[#F5F0E6] dark:text-[#292723] dark:hover:bg-[#EAE2D3]"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => executeSend()}
                  aria-label="Send message"
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FF6A00] px-4 text-sm font-semibold text-[#292723] transition hover:bg-[#e55f00] disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#665F54] dark:text-[#A9A193]">
              <span>
                Mode: <strong className="text-[#292723] dark:text-[#EAE4D9]">{activeModeMeta.label}</strong>
                {' · '}
                {groundingMode === 'source_only' ? 'Strict source only' : 'Auto (source + general)'}
                {selectedSubject ? ` · ${selectedSubject.name}` : ''}
              </span>
              <span className="hidden sm:inline">Enter to send · Shift+Enter for new line</span>
            </div>
          </div>
        </div>
      </div>

      {/* Slide-Over Context & Settings Drawer */}
      {contextDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            aria-label="Close context drawer"
            onClick={() => setContextDrawerOpen(false)}
            className="flex-1 bg-[#10100E]/45 backdrop-blur-[1px]"
          />
          <aside
            aria-label="Study context drawer"
            className="relative z-10 h-full w-[320px] max-w-[88vw] border-l border-[#DDD4C3] shadow-2xl dark:border-[#2F2C27]"
          >
            {renderContextPanel()}
          </aside>
        </div>
      )}

      {/* Delete confirmation modal */}
      {confirmDeleteThread && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#DDD4C3] bg-[#FCF9F4] p-5 shadow-2xl dark:border-[#2E2C27] dark:bg-[#191815]">
            <h3 className="font-display text-base font-bold text-[#171613] dark:text-[#F5F0E6]">
              Delete saved chat?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5E594F] dark:text-[#A9A396]">
              This will permanently remove “{confirmDeleteThread.title}” and all its messages.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingThread}
                onClick={() => setConfirmDeleteThread(null)}
                className="rounded-lg border border-[#DDD4C3] px-3 py-1.5 text-xs font-medium text-[#292723] dark:border-[#34312C] dark:text-[#EAE4D9]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingThread}
                onClick={() => void handleConfirmDeleteThread()}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingThread && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
