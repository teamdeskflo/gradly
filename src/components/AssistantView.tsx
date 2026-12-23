import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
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
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Shuffle,
  Sparkles,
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
  askAssistantWithAi,
  extractSourceViaServer,
  StudioAiApiError,
} from '../lib/studioApi';
import { updateUserAiSettings } from '../lib/notesStudioService';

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

function formatShortDate(ms: number | undefined): string {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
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

function renderInlineFormatting(text: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-[#171613] dark:text-[#F5F0E6]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-[#EDE5D7] px-1.5 py-0.5 font-mono text-[12px] text-[#292723] dark:bg-[#2A2823] dark:text-[#F5F0E6]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`${keyPrefix}-i-${idx}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
    idx += 1;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function SafeMarkdownBlock({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={`code-${i}`}
          className="overflow-x-auto rounded-lg border border-[#DED4C3] bg-[#EFE9DD] p-3 font-mono text-xs leading-relaxed text-[#292723] dark:border-[#2E2C27] dark:bg-[#141310] dark:text-[#E8E2D6]"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? 'font-display text-lg font-bold tracking-tight text-[#171613] dark:text-[#F5F0E6]'
          : level === 2
            ? 'font-display text-[15px] font-bold tracking-tight text-[#171613] dark:text-[#F5F0E6] mt-2'
            : 'text-sm font-semibold text-[#292723] dark:text-[#F5F0E6] mt-1';
      blocks.push(
        <div key={`h-${i}`} className={cls}>
          {renderInlineFormatting(text, `h-${i}`)}
        </div>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="border-l-2 border-[#FF6A00] bg-[#FAF5EC] px-3 py-2 text-xs leading-relaxed text-[#45413A] dark:bg-[#22201C] dark:text-[#CBC5B9]"
        >
          {quoteLines.map((q, qi) => (
            <p key={qi}>{renderInlineFormatting(q, `bq-${i}-${qi}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal space-y-1 pl-5 text-sm leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Regular paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="text-sm leading-relaxed">
        {renderInlineFormatting(paraLines.join(' '), `p-${i}`)}
      </p>
    );
  }

  return <div className="space-y-2.5 text-[#312E29] dark:text-[#DDD7CB]">{blocks}</div>;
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
    <div className="mt-3 rounded-xl border border-[#DED4C3] bg-[#FBF8F2] p-4 dark:border-[#2E2C27] dark:bg-[#141310]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#5E594F] dark:text-[#A9A396]">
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
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#B85000] dark:text-[#FF9547]">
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
    <div className="mt-3 space-y-3 rounded-xl border border-[#DED4C3] bg-[#FBF8F2] p-4 dark:border-[#2E2C27] dark:bg-[#141310]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#5E594F] dark:text-[#A9A396]">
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
    <div className="mt-3 space-y-3 rounded-xl border border-[#DED4C3] bg-[#FBF8F2] p-4 dark:border-[#2E2C27] dark:bg-[#141310]">
      <div className="flex items-center justify-between border-b border-[#E5DDD0] pb-2.5 dark:border-[#2A2823]">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#5E594F] dark:text-[#A9A396]">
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
          <div className="mb-1.5 text-xs font-semibold text-[#292723] dark:text-[#F5F0E6]">
            Improved Model Answer
          </div>
          <SafeMarkdownBlock content={review.improvedAnswer} />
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
    <div className="mt-3 rounded-xl border border-[#DED4C3] bg-[#FBF8F2] p-4 dark:border-[#2E2C27] dark:bg-[#141310]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#5E594F] dark:text-[#A9A396]">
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
              <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[#7A7469] dark:text-[#9D978B]">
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
    <div className="mt-3 space-y-2.5 rounded-xl border border-[#DED4C3] bg-[#FBF8F2] p-4 dark:border-[#2E2C27] dark:bg-[#141310]">
      <div className="text-xs font-semibold text-[#5E594F] dark:text-[#A9A396]">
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
                  <span className="text-[11px] font-medium text-[#7A7469] dark:text-[#9D978B]">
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
    <div className="mt-3 space-y-2.5 rounded-xl border border-[#DED4C3] bg-[#FBF8F2] p-4 dark:border-[#2E2C27] dark:bg-[#141310]">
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
                    <span className={`text-[10px] font-bold uppercase tracking-wider ${priorityColor}`}>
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

  // Composer state
  const [promptText, setPromptText] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [studentAnswer, setStudentAnswer] = useState('');
  const [sending, setSending] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastFailedSend, setLastFailedSend] = useState<(() => void) | null>(null);
  const [saveBlockedWarning, setSaveBlockedWarning] = useState<string | null>(null);

  // Left sidebar state
  const [threadSearch, setThreadSearch] = useState('');
  const [threadSubjectFilter, setThreadSubjectFilter] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteThread, setConfirmDeleteThread] = useState<AssistantThreadRecord | null>(null);
  const [deletingThread, setDeletingThread] = useState(false);

  // Mobile drawers
  const [showThreadsMobile, setShowThreadsMobile] = useState(false);
  const [showContextMobile, setShowContextMobile] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [savingStudioMsgId, setSavingStudioMsgId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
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
  }, [initialSubjectId, initialChapterId, initialNoteId, initialResourceId, initialMode, initialThreadId, chaptersById]);

  // Load messages when active thread changes
  useEffect(() => {
    if (!activeThreadId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMessages(true);
    setLastError(null);
    loadAssistantMessages(uid, workspaceId, activeThreadId)
      .then((loaded) => {
        if (!cancelled) {
          setMessages(loaded);
          const th = threads.find((t) => t.id === activeThreadId);
          if (th) {
            setMode(th.mode);
            setSelectedSubjectId(th.subjectId || '');
            setSelectedChapterId(th.chapterId || '');
            setSelectedNoteIds(th.studioNoteIds || []);
            setSelectedResourceIds(th.resourceIds || []);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLastError(err instanceof Error ? err.message : 'Could not load chat history.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, workspaceId, activeThreadId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const filteredThreads = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    return threads
      .filter((t) => !t.archived)
      .filter((t) => (!threadSubjectFilter ? true : t.subjectId === threadSubjectFilter))
      .filter((t) => {
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.lastMessagePreview.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ta = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0;
        const tb = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0;
        return tb - ta;
      });
  }, [threads, threadSearch, threadSubjectFilter]);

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
  const aiUnavailable = aiStatus !== null && !aiStatus.gemini.configured && !aiStatus.openai.configured;

  const startNewChat = useCallback(
    (overrideMode?: AssistantMode, keepContext = true) => {
      setActiveThreadId('');
      setMessages([]);
      setLastError(null);
      setLastFailedSend(null);
      if (overrideMode) setMode(overrideMode);
      if (!keepContext) {
        setSelectedSubjectId('');
        setSelectedChapterId('');
        setSelectedNoteIds([]);
        setSelectedResourceIds([]);
        setUploadedSources([]);
      }
      setShowThreadsMobile(false);
    },
    []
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

  const executeSend = async (customPrompt?: string, overrideMode?: AssistantMode) => {
    const sendMode = overrideMode ?? mode;
    const modeMeta = getAssistantModeMeta(sendMode);
    const trimmedPrompt = (customPrompt ?? promptText).trim() || modeMeta.defaultPrompt;

    if (sendMode === 'answer_review' && !studentAnswer.trim() && !(customPrompt ?? promptText).trim()) {
      setLastError('Paste your written answer before clicking Review.');
      return;
    }
    if (sendMode !== 'answer_review' && !trimmedPrompt) {
      setLastError('Type a question or choose a quick mode starter.');
      return;
    }

    setSending(true);
    setLastError(null);
    setLastFailedSend(null);

    try {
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

      const apiRes = await askAssistantWithAi({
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
        questionText: sendMode === 'answer_review' ? questionText.trim() : undefined,
        studentAnswer: sendMode === 'answer_review' ? studentAnswer.trim() : undefined,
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
        history: messages.slice(-10).map((m) => ({
          role: m.role,
          content: m.content.slice(0, 1200),
        })),
      });

      const userDisplayContent =
        sendMode === 'answer_review'
          ? [
              questionText.trim() ? `**Question:** ${questionText.trim()}` : '',
              studentAnswer.trim() ? `**My Answer:**\n${studentAnswer.trim()}` : '',
              (customPrompt ?? promptText).trim()
                ? `**Notes:** ${(customPrompt ?? promptText).trim()}`
                : '',
            ]
              .filter(Boolean)
              .join('\n\n')
          : trimmedPrompt;

      const structuredJson = apiRes.structured ? JSON.stringify(apiRes.structured) : '';
      const tempUserMsgId = `local-u-${Date.now()}`;
      const tempAssistantMsgId = `local-a-${Date.now()}`;
      const localThreadId = activeThreadId || `local-t-${Date.now()}`;

      // Show the AI reply immediately so a Firestore save issue never discards a generated answer.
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
      const assistantMsgRecord: AssistantMessageRecord = {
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

      setMessages((prev) => [...prev, userMsgRecord, assistantMsgRecord]);
      setPromptText('');
      if (sendMode === 'answer_review') {
        setQuestionText('');
        setStudentAnswer('');
      }

      // Persist thread & exchange to Firestore independently
      try {
        let targetThreadId = activeThreadId;
        let targetMessageCount = activeThread?.messageCount ?? messages.length;
        let targetTitle = activeThread?.title ?? '';

        if (!targetThreadId) {
          const autoTitle = (
            selectedChapter
              ? `${modeMeta.shortLabel}: ${selectedChapter.title}`
              : selectedSubject
                ? `${modeMeta.shortLabel}: ${selectedSubject.name}`
                : userDisplayContent.replace(/[#>*_`]/g, ' ')
          )
            .trim()
            .slice(0, 64);
          targetTitle = autoTitle || `${modeMeta.shortLabel} Chat`;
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

        const { userMsgId, assistantMsgId } = await appendAssistantExchange(
          uid,
          workspaceId,
          { id: targetThreadId, messageCount: targetMessageCount, title: targetTitle },
          {
            mode: sendMode,
            content: userDisplayContent,
            sourcesUsed: bundle.sourceRefs,
          },
          {
            mode: sendMode,
            content: apiRes.content,
            grounding: apiRes.grounding,
            sourcesUsed: apiRes.sourcesUsed,
            providerUsed: apiRes.providerUsed,
            modelUsed: apiRes.modelUsed,
            structuredJson,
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
          setActiveThreadId(targetThreadId);
        }
        setSaveBlockedWarning(null);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempUserMsgId
              ? { ...m, id: userMsgId, threadId: targetThreadId }
              : m.id === tempAssistantMsgId
                ? { ...m, id: assistantMsgId, threadId: targetThreadId }
                : m
          )
        );
      } catch (persistErr) {
        const rawMsg = persistErr instanceof Error ? persistErr.message : String(persistErr);
        const isPerm = /permission|insufficient/i.test(rawMsg);
        setSaveBlockedWarning(
          isPerm
            ? "Reply generated, but chat history couldn't be saved yet because Firestore rules for assistantThreads/assistantMessages aren't published in trygradly."
            : `Reply generated, but saving chat history failed: ${rawMsg}`
        );
      }

      const today = new Date().toISOString().slice(0, 10);
      const nextRequestsToday =
        aiSettings?.usageDate === today ? (aiSettings.requestsToday || 0) + 1 : 1;
      void updateUserAiSettings(uid, {
        usageDate: today,
        requestsToday: nextRequestsToday,
        totalRequests: (aiSettings?.totalRequests || 0) + 1,
      }).catch(() => {});
    } catch (err) {
      const msg =
        err instanceof StudioAiApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Could not reach the AI Assistant.';
      setLastError(msg);
      setLastFailedSend(() => () => {
        void executeSend(customPrompt, overrideMode);
      });
    } finally {
      setSending(false);
    }
  };

  const handleRenameThread = async (threadId: string) => {
    const clean = renameDraft.trim();
    setRenamingId(null);
    if (!clean) return;
    try {
      await updateAssistantThread(threadId, { title: clean });
      onToast('Chat renamed.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Rename failed.', 'error');
    }
  };

  const handleConfirmDeleteThread = async () => {
    if (!confirmDeleteThread) return;
    setDeletingThread(true);
    try {
      await deleteAssistantThread(uid, workspaceId, confirmDeleteThread);
      if (activeThreadId === confirmDeleteThread.id) {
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
      setTimeout(() => setCopiedMsgId(null), 1600);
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
      <div className="flex items-center justify-between border-b border-[#E3DACB] px-3.5 py-3 dark:border-[#292723]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#FF6A00]" />
          <span className="font-display text-sm font-bold text-[#171613] dark:text-[#F5F0E6]">
            Saved Chats
          </span>
        </div>
        <button
          type="button"
          onClick={() => startNewChat()}
          className="inline-flex items-center gap-1 rounded-lg bg-[#FF6A00] px-2.5 py-1.5 text-xs font-semibold text-[#292723] transition hover:bg-[#ff7a1a]"
        >
          <Plus className="h-3.5 w-3.5" />
          New
        </button>
      </div>

      <div className="space-y-2 border-b border-[#E3DACB] p-3 dark:border-[#292723]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8A8478]" />
          <input
            type="text"
            value={threadSearch}
            onChange={(e) => setThreadSearch(e.target.value)}
            placeholder="Search chats…"
            className="w-full rounded-lg border border-[#DED4C3] bg-white py-1.5 pl-8 pr-2.5 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
          />
        </div>
        <select
          value={threadSubjectFilter}
          onChange={(e) => setThreadSubjectFilter(e.target.value)}
          className="w-full rounded-lg border border-[#DED4C3] bg-white px-2.5 py-1.5 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
        >
          <option value="">All subjects</option>
          {activeSubjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
        {filteredThreads.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-[#7A7469] dark:text-[#9D978B]">
            No saved chats yet. Pick a mode and ask your first question.
          </div>
        ) : (
          filteredThreads.map((t) => {
            const isActive = t.id === activeThreadId;
            const subj = t.subjectId ? subjectsById.get(t.subjectId) : undefined;
            const ch = t.chapterId ? chaptersById.get(t.chapterId) : undefined;
            const gMeta = t.lastGrounding ? getGroundingLabel(t.lastGrounding) : null;
            return (
              <div
                key={t.id}
                className={`group rounded-lg border px-2.5 py-2 transition ${
                  isActive
                    ? 'border-[#FF6A00] bg-[#FFF4EB] dark:border-[#FF6A00] dark:bg-[#2B1D13]'
                    : 'border-transparent hover:border-[#DED4C3] hover:bg-white dark:hover:border-[#2E2C27] dark:hover:bg-[#1C1A16]'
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
                      className="min-w-0 flex-1 rounded border border-[#FF6A00] bg-white px-2 py-1 text-xs dark:bg-[#141310] dark:text-[#F5F0E6]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRenameThread(t.id)}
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
                          setShowThreadsMobile(false);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-semibold text-[#171613] dark:text-[#F5F0E6]">
                          {t.title}
                        </div>
                        <div className="mt-0.5 line-clamp-1 text-[11px] text-[#7A7469] dark:text-[#9D978B]">
                          {t.lastMessagePreview || getAssistantModeMeta(t.mode).label}
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(t.id);
                            setRenameDraft(t.title);
                          }}
                          title="Rename chat"
                          className="rounded p-1 text-[#7A7469] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteThread(t)}
                          title="Delete chat"
                          className="rounded p-1 text-[#7A7469] hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[#7A7469] dark:text-[#9D978B]">
                      {gMeta && (
                        <span className="font-medium text-[#B85000] dark:text-[#FF9547]">
                          {gMeta.label}
                        </span>
                      )}
                      <span>{t.messageCount} msgs</span>
                      {subj && <span>· {subj.shortCode || subj.name}</span>}
                      {ch && <span className="truncate">· {ch.title}</span>}
                      {t.updatedAt && (
                        <span>· {formatShortDate(t.updatedAt.toMillis?.())}</span>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  const renderContextPanel = () => (
    <div className="flex h-full flex-col bg-[#FCF9F4] dark:bg-[#151411]">
      <div className="flex items-center justify-between border-b border-[#E3DACB] px-3.5 py-3 dark:border-[#292723]">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#FF6A00]" />
          <span className="font-display text-sm font-bold text-[#171613] dark:text-[#F5F0E6]">
            Study Context
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowContextMobile(false)}
          className="rounded p-1 text-[#7A7469] lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3.5 text-xs">
        {/* Grounding control */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6A6459] dark:text-[#A09A8E]">
            Source Grounding
          </label>
          <select
            value={groundingMode}
            onChange={(e) => setGroundingMode(e.target.value as AssistantGroundingMode)}
            className="w-full rounded-lg border border-[#DED4C3] bg-white px-2.5 py-2 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
          >
            <option value="auto">Auto (source + general)</option>
            <option value="source_only">Strict source only</option>
          </select>
          <p className="text-[11px] leading-snug text-[#7A7469] dark:text-[#9D978B]">
            {readableSourceCount > 0 || hasSnapshotForMode
              ? `${readableSourceCount} readable source${readableSourceCount === 1 ? '' : 's'} attached${hasSnapshotForMode ? ' + workspace progress snapshot' : ''}.`
              : 'No readable notes or files attached — answers will be clearly marked General.'}
          </p>
        </div>

        {/* Language */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6A6459] dark:text-[#A09A8E]">
            Reply Language
          </label>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="w-full rounded-lg border border-[#DED4C3] bg-white px-2.5 py-2 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
          >
            {OUTPUT_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        {/* Subject */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6A6459] dark:text-[#A09A8E]">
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
              if (
                selectedChapterId &&
                chaptersById.get(selectedChapterId)?.subjectId !== nextSubj
              ) {
                setSelectedChapterId('');
              }
            }}
            className="w-full rounded-lg border border-[#DED4C3] bg-white px-2.5 py-2 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
          >
            <option value="">All subjects (workspace)</option>
            {activeSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {/* Chapter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6A6459] dark:text-[#A09A8E]">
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
            className="w-full rounded-lg border border-[#DED4C3] bg-white px-2.5 py-2 text-xs text-[#292723] outline-none focus:border-[#FF6A00] dark:border-[#32302B] dark:bg-[#1C1A16] dark:text-[#F5F0E6]"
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

        {/* Studio Notes */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6A6459] dark:text-[#A09A8E]">
            Notes Studio ({selectedNoteIds.length} selected)
          </div>
          {filteredNotesForContext.length === 0 ? (
            <p className="text-[11px] text-[#7A7469] dark:text-[#9D978B]">
              No Studio notes for this selection.
            </p>
          ) : (
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[#E3DACB] bg-white p-1.5 dark:border-[#2E2C27] dark:bg-[#1B1916]">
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

        {/* Library Resources */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6A6459] dark:text-[#A09A8E]">
            Library Files & Links ({selectedResourceIds.length} selected)
          </div>
          {filteredResourcesForContext.length === 0 ? (
            <p className="text-[11px] text-[#7A7469] dark:text-[#9D978B]">
              No library resources for this selection.
            </p>
          ) : (
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[#E3DACB] bg-white p-1.5 dark:border-[#2E2C27] dark:bg-[#1B1916]">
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

        {/* Upload file */}
        <div className="space-y-2 border-t border-[#E3DACB] pt-3 dark:border-[#292723]">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.md,image/*"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
          />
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
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#DED4C3] bg-white px-2.5 py-1.5 text-[11px] dark:border-[#32302B] dark:bg-[#1B1916]"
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

        {/* Provider summary */}
        <div className="rounded-lg border border-[#E3DACB] bg-[#F5F0E6] p-2.5 text-[11px] text-[#5E594F] dark:border-[#2E2C27] dark:bg-[#1B1916] dark:text-[#A9A396]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#292723] dark:text-[#F5F0E6]">
              AI Provider
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-medium text-[#B85000] hover:underline dark:text-[#FF9547]"
            >
              Settings
            </button>
          </div>
          <div className="mt-1">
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
    <div className="flex h-[calc(100dvh-64px)] min-h-[600px] overflow-hidden rounded-2xl border border-[#DFD5C5] bg-[#F5F0E6] dark:border-[#292723] dark:bg-[#10100E]">
      {/* Desktop Left Threads Sidebar */}
      <aside className="hidden w-[256px] shrink-0 border-r border-[#DFD5C5] lg:block dark:border-[#292723]">
        {renderThreadsPanel()}
      </aside>

      {/* Mobile Left Drawer */}
      {showThreadsMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[280px] max-w-[85vw] border-r border-[#DFD5C5] shadow-xl dark:border-[#292723]">
            {renderThreadsPanel()}
          </div>
          <button
            type="button"
            aria-label="Close saved chats"
            onClick={() => setShowThreadsMobile(false)}
            className="flex-1 bg-black/35"
          />
        </div>
      )}

      {/* Center Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col bg-[#F5F0E6] dark:bg-[#10100E]">
        {/* Header & Mode Strip */}
        <div className="border-b border-[#DFD5C5] bg-[#FCF9F4] px-4 py-3 dark:border-[#292723] dark:bg-[#151411]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowThreadsMobile(true)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DED4C3] text-[#292723] lg:hidden dark:border-[#32302B] dark:text-[#F5F0E6]"
                title="Saved chats"
              >
                <PanelLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate font-display text-lg font-bold tracking-tight text-[#171613] dark:text-[#F5F0E6]">
                  {activeThread ? activeThread.title : 'AI Study Assistant'}
                </h1>
                <p className="truncate text-xs text-[#6A6459] dark:text-[#A09A8E]">
                  {activeModeMeta.description}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowContextMobile(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DED4C3] px-2.5 py-1.5 text-xs font-medium text-[#292723] lg:hidden dark:border-[#32302B] dark:text-[#F5F0E6]"
              >
                <PanelRight className="h-3.5 w-3.5" />
                Context ({contextBundle.sourceRefs.length})
              </button>
              <button
                type="button"
                onClick={() => startNewChat()}
                className="hidden items-center gap-1 rounded-lg border border-[#DED4C3] px-2.5 py-1.5 text-xs font-medium text-[#292723] hover:bg-[#EFE9DD] sm:inline-flex dark:border-[#32302B] dark:text-[#F5F0E6] dark:hover:bg-[#23211D]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Chat
              </button>
            </div>
          </div>

          {/* 9-Mode Selector */}
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {ASSISTANT_MODES.map((m) => {
              const Icon = MODE_ICONS[m.id];
              const isSelected = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    isSelected
                      ? 'border-[#292723] bg-[#292723] text-[#F5F0E6] dark:border-[#FF6A00] dark:bg-[#FF6A00] dark:text-[#292723]'
                      : 'border-[#DED4C3] bg-white text-[#4A453D] hover:border-[#FF6A00] dark:border-[#2E2C27] dark:bg-[#1C1A16] dark:text-[#D5CFC2]'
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
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-semibold text-[#6A6459] dark:text-[#A09A8E]">Context:</span>
              {contextBundle.sourceRefs.map((ref, idx) => {
                const clickable = ref.kind !== 'file' && Boolean(ref.id);
                return clickable ? (
                  <button
                    key={`${ref.kind}-${ref.id}-${idx}`}
                    type="button"
                    onClick={() => handleSourceDrillDown(ref)}
                    className="inline-flex items-center gap-1 rounded border border-[#DED4C3] bg-white px-2 py-0.5 font-medium text-[#292723] hover:border-[#FF6A00] dark:border-[#34312C] dark:bg-[#1C1A16] dark:text-[#EAE4D9]"
                  >
                    {ref.kind === 'note' ? (
                      <FileText className="h-3 w-3 text-[#FF6A00]" />
                    ) : ref.kind === 'resource' ? (
                      <FolderOpen className="h-3 w-3 text-[#FF6A00]" />
                    ) : (
                      <BookOpen className="h-3 w-3 text-[#FF6A00]" />
                    )}
                    <span className="max-w-[160px] truncate">{ref.label}</span>
                  </button>
                ) : (
                  <span
                    key={`file-${idx}`}
                    className="inline-flex items-center gap-1 rounded border border-[#DED4C3] bg-white px-2 py-0.5 font-medium text-[#5E594F] dark:border-[#34312C] dark:bg-[#1C1A16] dark:text-[#B5AEA1]"
                  >
                    <Upload className="h-3 w-3 text-[#FF6A00]" />
                    <span className="max-w-[160px] truncate">{ref.label}</span>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* Provider unavailable notice */}
        {aiUnavailable && (
          <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                No AI provider key is configured on the server yet. Add <strong>GEMINI_API_KEY</strong> (or OpenAI) in server environment variables to run prompts.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-semibold underline"
            >
              AI Settings
            </button>
          </div>
        )}

        {/* Chat-history rules notice */}
        {(persistenceBlocked || saveBlockedWarning) && (
          <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {saveBlockedWarning ||
                'AI replies work right now, but saving chat history requires publishing the updated firestore.rules (with assistantThreads & assistantMessages) in your trygradly Firebase console.'}
            </span>
          </div>
        )}

        {/* Messages Timeline */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5">
          {loadingMessages ? (
            <div className="flex h-40 items-center justify-center gap-2 text-sm text-[#6A6459]">
              <Loader2 className="h-4 w-4 animate-spin text-[#FF6A00]" />
              Loading conversation…
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto max-w-2xl py-6">
              <div className="rounded-2xl border border-[#DFD5C5] bg-[#FCF9F4] p-6 dark:border-[#2A2823] dark:bg-[#171613]">
                <h2 className="font-display text-xl font-bold text-[#171613] dark:text-[#F5F0E6]">
                  Study smarter with your own Gradly context
                </h2>
                <p className="mt-1.5 text-sm text-[#5E594F] dark:text-[#A9A396]">
                  Attach a subject, chapter, Studio note, library file, or PDF/image on the right. Every reply explicitly tells you whether it is <strong>Source-based</strong>, <strong>Source + General</strong>, or <strong>General</strong>.
                </p>
                <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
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
                      prompt: 'Recommend what I should revise first based on mastery and review flags.',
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
                        }}
                        className="flex flex-col items-start rounded-xl border border-[#DED4C3] bg-white p-3 text-left transition hover:border-[#FF6A00] dark:border-[#2E2C27] dark:bg-[#1D1B17] dark:hover:border-[#FF6A00]"
                      >
                        <Icon className="mb-2 h-4 w-4 text-[#FF6A00]" />
                        <span className="text-xs font-semibold text-[#171613] dark:text-[#F5F0E6]">
                          {starter.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const gMeta = getGroundingLabel(msg.grounding as AssistantGrounding | '');
              const structured = !isUser ? parseStructuredPayload(msg.structuredJson) : null;

              if (isUser) {
                return (
                  <div key={msg.id} className="ml-auto max-w-2xl">
                    <div className="mb-1 flex items-center justify-end gap-2 text-[11px] text-[#7A7469] dark:text-[#9D978B]">
                      <span>You</span>
                      <span>· {getAssistantModeMeta(msg.mode).shortLabel}</span>
                    </div>
                    <div className="rounded-2xl border border-[#292723] bg-[#292723] px-4 py-3 text-sm leading-relaxed text-[#F5F0E6] dark:border-[#3A3731] dark:bg-[#23211C]">
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="max-w-3xl">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-semibold text-[#171613] dark:text-[#F5F0E6]">
                      Gradly AI
                    </span>
                    <span
                      title={gMeta.description}
                      className={`inline-flex items-center gap-1 font-semibold ${
                        msg.grounding === 'source_based'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : msg.grounding === 'mixed'
                            ? 'text-[#B85000] dark:text-[#FF9547]'
                            : 'text-[#6A6459] dark:text-[#A09A8E]'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {gMeta.label}
                    </span>
                    {msg.providerUsed && (
                      <span className="text-[#7A7469] dark:text-[#9D978B]">
                        · {msg.providerUsed === 'openai' ? 'OpenAI' : 'Gemini'} ({msg.modelUsed})
                      </span>
                    )}
                  </div>

                  <div className="rounded-2xl border border-[#DFD5C5] bg-[#FCF9F4] p-4 dark:border-[#2A2823] dark:bg-[#171613]">
                    <SafeMarkdownBlock content={msg.content} />

                    {structured?.flashcards && structured.flashcards.length > 0 && (
                      <FlashcardsWidget cards={structured.flashcards} />
                    )}
                    {structured?.quiz && structured.quiz.length > 0 && (
                      <QuizWidget questions={structured.quiz} />
                    )}
                    {structured?.answerReview && (
                      <AnswerReviewWidget review={structured.answerReview} />
                    )}
                    {structured?.checklist && structured.checklist.length > 0 && (
                      <ChecklistWidget
                        items={structured.checklist}
                        selectedChapter={selectedChapter}
                        onAddToTopics={onAddChecklistToTopics}
                      />
                    )}
                    {structured?.studyPlan && structured.studyPlan.length > 0 && (
                      <StudyPlanWidget
                        days={structured.studyPlan}
                        chaptersById={chaptersById}
                        onOpenChapter={onOpenChapter}
                      />
                    )}
                    {structured?.revisionSuggestions &&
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
                          }}
                        />
                      )}

                    {/* Sources used drill-down */}
                    {msg.sourcesUsed && msg.sourcesUsed.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#E8E0D2] pt-2.5 text-[11px] dark:border-[#292723]">
                        <span className="font-medium text-[#7A7469] dark:text-[#9D978B]">
                          Sources used:
                        </span>
                        {msg.sourcesUsed.map((s, si) =>
                          s.id && s.kind !== 'file' ? (
                            <button
                              key={si}
                              type="button"
                              onClick={() => handleSourceDrillDown(s)}
                              className="rounded border border-[#DED4C3] bg-white px-2 py-0.5 text-[#292723] hover:border-[#FF6A00] dark:border-[#34312C] dark:bg-[#1E1C18] dark:text-[#EAE4D9]"
                            >
                              {s.label}
                            </button>
                          ) : (
                            <span
                              key={si}
                              className="rounded border border-[#DED4C3] bg-white px-2 py-0.5 text-[#5E594F] dark:border-[#34312C] dark:bg-[#1E1C18] dark:text-[#B5AEA1]"
                            >
                              {s.label}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {/* Actions */}
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E8E0D2] pt-2.5 dark:border-[#292723]">
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(msg)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DED4C3] px-2.5 py-1 text-[11px] font-medium text-[#292723] hover:bg-[#EFE9DD] dark:border-[#34312C] dark:text-[#E8E2D6] dark:hover:bg-[#23211D]"
                      >
                        {copiedMsgId === msg.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedMsgId === msg.id ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        disabled={savingStudioMsgId === msg.id}
                        onClick={() => void handleSaveMsgToStudio(msg)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DED4C3] px-2.5 py-1 text-[11px] font-medium text-[#292723] hover:border-[#FF6A00] disabled:opacity-50 dark:border-[#34312C] dark:text-[#E8E2D6]"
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
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-center gap-2.5 rounded-xl border border-[#DFD5C5] bg-[#FCF9F4] px-4 py-3 text-sm text-[#5E594F] dark:border-[#2A2823] dark:bg-[#171613] dark:text-[#B5AEA1]">
              <Loader2 className="h-4 w-4 animate-spin text-[#FF6A00]" />
              Thinking with {getAssistantModeMeta(mode).label}…
            </div>
          )}

          {lastError && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{lastError}</span>
              </div>
              <div className="flex items-center gap-2">
                {lastFailedSend && (
                  <button
                    type="button"
                    onClick={lastFailedSend}
                    className="rounded-lg bg-rose-700 px-2.5 py-1 font-semibold text-white"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="font-semibold underline"
                >
                  AI Settings
                </button>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Composer */}
        <div className="border-t border-[#DFD5C5] bg-[#FCF9F4] p-3.5 dark:border-[#292723] dark:bg-[#151411]">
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

          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (!sending) void executeSend();
                }
              }}
              placeholder={activeModeMeta.placeholder}
              className="flex-1 resize-none rounded-xl border-[1.5px] border-[#292723]/70 bg-white px-3.5 py-2.5 text-sm text-[#292723] outline-none transition focus:border-[#FF6A00] dark:border-[#444038] dark:bg-[#1B1916] dark:text-[#F5F0E6] dark:focus:border-[#FF6A00]"
            />
            <button
              type="button"
              disabled={sending}
              onClick={() => void executeSend()}
              className="inline-flex h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FF6A00] px-4 text-sm font-semibold text-[#292723] transition hover:bg-[#ff7a1a] disabled:opacity-50"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7A7469] dark:text-[#9D978B]">
            <span>
              Mode: <strong className="text-[#292723] dark:text-[#EAE4D9]">{activeModeMeta.label}</strong>
              {' · '}
              {groundingMode === 'source_only' ? 'Strict source only' : 'Auto (source + general)'}
            </span>
            <span>Enter to send · Shift+Enter for new line</span>
          </div>
        </div>
      </div>

      {/* Desktop Right Context Sidebar */}
      <aside className="hidden w-[280px] shrink-0 border-l border-[#DFD5C5] lg:block dark:border-[#292723]">
        {renderContextPanel()}
      </aside>

      {/* Mobile Right Drawer */}
      {showContextMobile && (
        <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
          <button
            type="button"
            aria-label="Close context panel"
            onClick={() => setShowContextMobile(false)}
            className="flex-1 bg-black/35"
          />
          <div className="w-[300px] max-w-[88vw] border-l border-[#DFD5C5] shadow-xl dark:border-[#292723]">
            {renderContextPanel()}
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {confirmDeleteThread && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#DFD5C5] bg-[#FCF9F4] p-5 shadow-2xl dark:border-[#2E2C27] dark:bg-[#191815]">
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
                className="rounded-lg border border-[#DED4C3] px-3 py-1.5 text-xs font-medium text-[#292723] dark:border-[#34312C] dark:text-[#EAE4D9]"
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
