import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Chapter, ResourceRecord, Subject } from '../types/kmax';
import {
  GENERATION_STEP_META,
  OUTPUT_LANGUAGES,
  STUDIO_NOTES_TYPES,
  type AiProviderStatusResponse,
  type GenerationStepKey,
  type PreferredAiProvider,
  type StudioGenerationJob,
  type StudioNotesType,
  type StudioSourceItem,
  type UserAiSettings,
} from '../types/notesStudio';
import type { CreateGenerationJobInput } from '../lib/notesStudioService';
import {
  extractSourceViaServer,
  fetchAiProviderStatus,
  testAiProviderConnection,
} from '../lib/studioApi';

interface StudioAiPanelProps {
  noteId?: string;
  subject?: Subject;
  chapter?: Chapter;
  resources: ResourceRecord[];
  aiSettings: UserAiSettings | null;
  studioGenerationJobs: StudioGenerationJob[];
  liveJobStreams: Record<string, string>;
  onUpdateAiSettings: (
    updates: Partial<{
      preferredProvider: PreferredAiProvider;
      geminiModel: string;
      geminiLiteModel: string;
      openaiModel: string;
      paidCallConsentGranted: boolean;
      dailyRequestLimit: number;
      requestsToday: number;
      usageDate: string;
      totalRequests: number;
      lastTestedProvider: string;
      lastTestedAt: string;
      lastTestOk: boolean;
    }>
  ) => Promise<void>;
  onStartGenerationJob: (input: CreateGenerationJobInput) => Promise<string>;
  onRetryGenerationJob: (
    jobId: string,
    overrides?: { taskMode?: 'standard' | 'lite'; paidCallConsentGranted?: boolean }
  ) => Promise<void>;
  onCancelGenerationJob: (jobId: string) => Promise<void>;
  onOpenGeneratedDraft: (jobId: string, resultNoteId: string) => void;
  onApplyGeneratedDraft?: (payload: {
    content: string;
    suggestedTitle: string;
    notesType: StudioNotesType;
    language: string;
    providerUsed: 'gemini' | 'openai';
    modelUsed: string;
    hasAddedExplanations: boolean;
    sourcesUsed: string[];
    mode: 'replace' | 'append';
  }) => void;
  onOpenSettings: () => void;
}

const LITE_RECOMMENDED_TYPES = new Set<StudioNotesType>([
  'short_revision',
  'last_minute_sheet',
  'definitions',
  'topic_summary',
]);

function isPaidGeminiModelClient(model: string): boolean {
  const clean = model.trim().toLowerCase();
  if (
    clean === 'gemini-3.8-flash' ||
    clean === 'gemini-3.5-flash-lite' ||
    clean === 'gemini-helium' ||
    clean.includes('flash')
  ) {
    return false;
  }
  return (
    clean.includes('neon') ||
    clean.includes('carbon') ||
    clean.includes('argon') ||
    clean.includes('-pro')
  );
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

export function StudioAiPanel({
  noteId,
  subject,
  chapter,
  resources,
  aiSettings,
  studioGenerationJobs,
  liveJobStreams,
  onUpdateAiSettings,
  onStartGenerationJob,
  onRetryGenerationJob,
  onCancelGenerationJob,
  onOpenGeneratedDraft,
  onApplyGeneratedDraft,
  onOpenSettings,
}: StudioAiPanelProps) {
  const storageKey = `gradly-studio-ai:${noteId || chapter?.id || subject?.id || 'scratch'}`;
  const pdfUploadInputRef = useRef<HTMLInputElement>(null);
  const pasteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const streamPreviewRef = useRef<HTMLPreElement>(null);

  const [sources, setSources] = useState<StudioSourceItem[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { sources?: StudioSourceItem[] };
        if (Array.isArray(parsed.sources)) return parsed.sources;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [expandedPreviewIds, setExpandedPreviewIds] = useState<Record<string, boolean>>({});
  const [pastedTitle, setPastedTitle] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? ((JSON.parse(raw) as { pastedTitle?: string }).pastedTitle ?? '') : '';
    } catch {
      return '';
    }
  });
  const [pastedText, setPastedText] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? ((JSON.parse(raw) as { pastedText?: string }).pastedText ?? '') : '';
    } catch {
      return '';
    }
  });
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [selectedResourceId, setSelectedResourceId] = useState('');
  const [extractBusy, setExtractBusy] = useState(false);

  const [notesType, setNotesType] = useState<StudioNotesType>('complete_chapter');
  const [taskMode, setTaskMode] = useState<'standard' | 'lite'>('standard');
  const [language, setLanguage] = useState<string>('English');
  const [includeAddedExplanations, setIncludeAddedExplanations] = useState(true);
  const [customInstructions, setCustomInstructions] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw
        ? ((JSON.parse(raw) as { customInstructions?: string }).customInstructions ?? '')
        : '';
    } catch {
      return '';
    }
  });

  const [providerStatus, setProviderStatus] = useState<AiProviderStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connBanner, setConnBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const [startingJob, setStartingJob] = useState(false);
  const [trackedJobId, setTrackedJobId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingConsentPrompt, setPendingConsentPrompt] = useState<{
    provider: 'gemini' | 'openai';
    model: string;
  } | null>(null);

  // Persist user sources & instructions across refreshes/errors (compact large images cleanly)
  useEffect(() => {
    try {
      const compactSources = sources.map((s) =>
        s.imageDataUrl && s.imageDataUrl.length > 80000
          ? { ...s, imageDataUrl: undefined }
          : s
      );
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          sources: compactSources,
          pastedTitle,
          pastedText,
          customInstructions,
        })
      );
    } catch {
      // ignore quota overflow
    }
  }, [storageKey, sources, pastedTitle, pastedText, customInstructions]);

  const refreshStatus = async () => {
    setLoadingStatus(true);
    try {
      const s = await fetchAiProviderStatus();
      setProviderStatus(s);
    } catch {
      // handled cleanly in UI
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    refreshStatus();
  }, []);

  // Reconnect automatically to active or most recent relevant job across navigation or reload
  const trackedJob = useMemo(() => {
    if (trackedJobId) {
      const exact = studioGenerationJobs.find((j) => j.id === trackedJobId);
      if (exact) return exact;
    }
    const running = studioGenerationJobs.find((j) => j.status === 'running');
    if (running) return running;
    if (noteId) {
      const forNote = studioGenerationJobs.find(
        (j) => j.resultNoteId === noteId || j.targetNoteId === noteId
      );
      if (forNote) return forNote;
    }
    return studioGenerationJobs[0] ?? null;
  }, [trackedJobId, studioGenerationJobs, noteId]);

  const streamedTextForJob = trackedJob
    ? liveJobStreams[trackedJob.id] ?? trackedJob.partialContent ?? ''
    : '';

  useEffect(() => {
    if (streamPreviewRef.current && trackedJob?.currentStep === 'writing_notes') {
      streamPreviewRef.current.scrollTop = streamPreviewRef.current.scrollHeight;
    }
  }, [streamedTextForJob, trackedJob?.currentStep]);

  const relevantResources = useMemo(() => {
    const active = resources.filter((r) => !r.archived);
    if (chapter) {
      const chMatch = active.filter(
        (r) => r.chapterId === chapter.id || r.additionalChapterIds?.includes(chapter.id)
      );
      if (chMatch.length > 0) return chMatch;
    }
    if (subject) {
      return active.filter((r) => r.subjectId === subject.id);
    }
    return active.slice(0, 40);
  }, [resources, subject, chapter]);

  const addSource = (item: StudioSourceItem, autoExpandPreview = false) => {
    setSources((prev) => [...prev, item]);
    if (autoExpandPreview && item.status === 'ready' && item.extractedText.trim()) {
      setExpandedPreviewIds((prev) => ({ ...prev, [item.id]: true }));
    }
  };

  const togglePreview = (id: string) => {
    setExpandedPreviewIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAddPasted = () => {
    const text = pastedText.trim();
    if (!text) return;
    const id = `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    addSource(
      {
        id,
        name: pastedTitle.trim() || `Pasted text (${text.slice(0, 28)}…)`,
        kind: 'pasted_text',
        status: 'ready',
        extractedText: text,
        charCount: text.length,
      },
      true
    );
    setPastedTitle('');
    setPastedText('');
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setExtractBusy(true);
    setErrorMsg(null);
    try {
      for (const file of Array.from(files)) {
        const lower = file.name.toLowerCase();
        const kind: 'pdf' | 'docx' | 'txt_md' | 'image' | null =
          lower.endsWith('.pdf')
            ? 'pdf'
            : lower.endsWith('.docx')
            ? 'docx'
            : lower.endsWith('.txt') || lower.endsWith('.md')
            ? 'txt_md'
            : file.type.startsWith('image/')
            ? 'image'
            : null;
        if (!kind) {
          addSource({
            id: `src_${Date.now()}_${file.name}`,
            name: file.name,
            kind: 'txt_md',
            status: 'error',
            extractedText: '',
            charCount: 0,
            errorMessage: 'Unsupported file format. Use PDF, DOCX, TXT, MD, or PNG/JPG/WEBP.',
          });
          continue;
        }
        if (file.size > 10 * 1024 * 1024) {
          addSource({
            id: `src_${Date.now()}_${file.name}`,
            name: file.name,
            kind,
            status: 'error',
            extractedText: '',
            charCount: 0,
            errorMessage: 'File exceeds 10 MB limit.',
          });
          continue;
        }

        const base64Data = await fileToBase64(file);
        const res = await extractSourceViaServer({
          kind,
          name: file.name,
          base64Data,
          mimeType: file.type,
        });
        const id = `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        addSource(
          {
            id,
            name: file.name,
            kind,
            status: res.status,
            extractedText: res.extractedText,
            imageDataUrl: res.imageDataUrl,
            mimeType: res.mimeType,
            errorMessage: res.warning,
            errorCode: res.errorCode,
            charCount: res.charCount,
          },
          true
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to extract uploaded source.');
    } finally {
      setExtractBusy(false);
    }
  };

  const handleAddLink = async () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) return;
    setExtractBusy(true);
    setErrorMsg(null);
    const isNotebook = /notebooklm|gemini\.google/i.test(trimmed);
    const rawLabel = linkLabel.trim();
    try {
      const res = await extractSourceViaServer({
        kind: isNotebook ? 'notebook_ref' : 'external_url',
        name: rawLabel || trimmed,
        url: trimmed,
      });
      const id = `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      addSource(
        {
          id,
          name: rawLabel || res.detectedTitle || trimmed,
          kind: isNotebook ? 'notebook_ref' : 'external_url',
          status: res.status,
          extractedText: res.extractedText,
          url: trimmed,
          detectedTitle: res.detectedTitle,
          pageCount: res.pageCount,
          sourceKind: res.sourceKind,
          errorMessage: res.warning,
          errorCode: res.errorCode,
          charCount: res.charCount,
        },
        res.status === 'ready'
      );
      setLinkUrl('');
      setLinkLabel('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to check external URL.');
    } finally {
      setExtractBusy(false);
    }
  };

  const handleRetryUrlSource = async (src: StudioSourceItem) => {
    if (!src.url) return;
    setExtractBusy(true);
    setErrorMsg(null);
    try {
      const res = await extractSourceViaServer({
        kind: src.kind === 'notebook_ref' ? 'notebook_ref' : 'external_url',
        name: src.name,
        url: src.url,
      });
      setSources((prev) =>
        prev.map((item) =>
          item.id === src.id
            ? {
                ...item,
                name: res.detectedTitle || item.name,
                status: res.status,
                extractedText: res.extractedText,
                detectedTitle: res.detectedTitle,
                pageCount: res.pageCount,
                sourceKind: res.sourceKind,
                errorMessage: res.warning,
                errorCode: res.errorCode,
                charCount: res.charCount,
              }
            : item
        )
      );
      if (res.status === 'ready') {
        setExpandedPreviewIds((prev) => ({ ...prev, [src.id]: true }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not re-fetch URL.');
    } finally {
      setExtractBusy(false);
    }
  };

  const handleAttachLibraryResource = async () => {
    const r = resources.find((item) => item.id === selectedResourceId);
    if (!r) return;
    const inlineText = [r.contentText, r.description, r.comments]
      .filter(Boolean)
      .join('\n\n')
      .trim();

    if (inlineText.length > 0) {
      const id = `src_${Date.now()}_${r.id}`;
      addSource(
        {
          id,
          name: r.title,
          kind: 'gradly_resource',
          status: 'ready',
          extractedText: inlineText,
          url: r.url,
          charCount: inlineText.length,
        },
        true
      );
      setSelectedResourceId('');
      return;
    }

    if (r.url) {
      setExtractBusy(true);
      try {
        const res = await extractSourceViaServer({
          kind: r.resourceType === 'notebooklm' ? 'notebook_ref' : 'external_url',
          name: r.title,
          url: r.url,
        });
        const id = `src_${Date.now()}_${r.id}`;
        addSource(
          {
            id,
            name: r.title,
            kind: 'gradly_resource',
            status: res.status,
            extractedText: res.extractedText,
            url: r.url,
            detectedTitle: res.detectedTitle,
            pageCount: res.pageCount,
            sourceKind: res.sourceKind,
            errorMessage: res.warning,
            errorCode: res.errorCode,
            charCount: res.charCount,
          },
          res.status === 'ready'
        );
      } finally {
        setExtractBusy(false);
      }
      setSelectedResourceId('');
      return;
    }

    addSource({
      id: `src_${Date.now()}_${r.id}`,
      name: r.title,
      kind: 'gradly_resource',
      status: 'error',
      extractedText: '',
      errorMessage:
        'Binary library file has no inline text. Upload the PDF or paste text directly below.',
      charCount: 0,
    });
    setSelectedResourceId('');
  };

  const handleAttachPersonalNotes = () => {
    if (!chapter?.personalNotes?.trim()) return;
    const text = chapter.personalNotes.trim();
    const id = `src_notes_${chapter.id}`;
    addSource(
      {
        id,
        name: `${chapter.title} (Personal Notes)`,
        kind: 'personal_notes',
        status: 'ready',
        extractedText: text,
        charCount: text.length,
      },
      true
    );
  };

  const triggerPdfUpload = () => {
    pdfUploadInputRef.current?.click();
  };

  const focusPasteBox = () => {
    pasteTextareaRef.current?.focus();
    pasteTextareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const preferred = aiSettings?.preferredProvider ?? 'gemini';
  const resolvedProvider: 'gemini' | 'openai' =
    preferred === 'openai'
      ? 'openai'
      : preferred === 'gemini'
      ? 'gemini'
      : providerStatus?.gemini.configured
      ? 'gemini'
      : providerStatus?.openai.configured
      ? 'openai'
      : 'gemini';

  const mainGeminiModel =
    aiSettings?.geminiModel || providerStatus?.gemini.defaultModel || 'gemini-3.8-flash';
  const liteGeminiModel =
    aiSettings?.geminiLiteModel || providerStatus?.gemini.defaultLiteModel || 'gemini-3.5-flash-lite';

  const resolvedModel =
    resolvedProvider === 'gemini'
      ? taskMode === 'lite'
        ? liteGeminiModel
        : mainGeminiModel
      : aiSettings?.openaiModel || 'gpt-4o-mini';

  const requiresConsent =
    resolvedProvider === 'openai' ||
    (resolvedProvider === 'gemini' && isPaidGeminiModelClient(resolvedModel));

  const handleTestQuick = async () => {
    setTestingConn(true);
    setConnBanner(null);
    try {
      const res = await testAiProviderConnection({
        provider: resolvedProvider,
        model: resolvedModel,
        paidCallConsentGranted: Boolean(aiSettings?.paidCallConsentGranted),
      });
      setConnBanner({
        ok: res.ok,
        text: `${res.provider.toUpperCase()} (${res.model}): ${res.message} · ${res.latencyMs}ms`,
      });
    } catch (err) {
      setConnBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingConn(false);
    }
  };

  const startPersistentJob = async (consentOverride = false, modeOverride?: 'standard' | 'lite') => {
    setErrorMsg(null);
    setPendingConsentPrompt(null);

    const activeTaskMode = modeOverride ?? taskMode;
    if (modeOverride && modeOverride !== taskMode) {
      setTaskMode(modeOverride);
    }

    const activeModelForCall =
      resolvedProvider === 'gemini'
        ? activeTaskMode === 'lite'
          ? liteGeminiModel
          : mainGeminiModel
        : aiSettings?.openaiModel || 'gpt-4o-mini';

    // Include unsaved inline pasted text automatically
    const effectiveSources = [...sources];
    if (pastedText.trim() && !sources.some((s) => s.extractedText === pastedText.trim())) {
      effectiveSources.push({
        id: `src_inline_${Date.now()}`,
        name: pastedTitle.trim() || 'Inline Pasted Notes',
        kind: 'pasted_text',
        status: 'ready',
        extractedText: pastedText.trim(),
        charCount: pastedText.trim().length,
      });
    }

    // Never generate from an unread or failed URL alone!
    const readySources = effectiveSources.filter(
      (s) => s.status === 'ready' && (s.extractedText.trim().length > 0 || Boolean(s.imageDataUrl))
    );
    const failedLinkCount = effectiveSources.filter(
      (s) => (s.kind === 'external_url' || s.kind === 'notebook_ref') && s.status !== 'ready'
    ).length;

    if (readySources.length === 0) {
      setErrorMsg(
        failedLinkCount > 0
          ? 'Your attached link could not be read automatically. Upload a PDF or paste the text directly before generating — Gradly never invents notes from an unread link.'
          : 'Add at least one readable source (pasted text, PDF, DOCX, TXT/MD, image, personal notes, or readable URL) before generating.'
      );
      return;
    }

    const callRequiresConsent =
      resolvedProvider === 'openai' ||
      (resolvedProvider === 'gemini' && isPaidGeminiModelClient(activeModelForCall));
    const consentGranted = consentOverride || Boolean(aiSettings?.paidCallConsentGranted);
    if (callRequiresConsent && !consentGranted) {
      setPendingConsentPrompt({ provider: resolvedProvider, model: activeModelForCall });
      return;
    }

    // Trim oversized images when persisting job snapshot to stay comfortably under Firestore doc size
    const serializableSources = readySources.map((s) =>
      s.imageDataUrl && s.imageDataUrl.length > 90000
        ? { ...s, imageDataUrl: s.imageDataUrl.slice(0, 90000) }
        : s
    );

    setStartingJob(true);
    try {
      const jobId = await onStartGenerationJob({
        subjectId: subject?.id || '',
        chapterId: chapter?.id,
        targetNoteId: noteId,
        provider: preferred,
        taskMode: activeTaskMode,
        geminiModel: mainGeminiModel,
        geminiLiteModel: liteGeminiModel,
        openaiModel: aiSettings?.openaiModel || 'gpt-4o-mini',
        paidCallConsentGranted: consentGranted,
        userDailyLimit: aiSettings?.dailyRequestLimit ?? 30,
        notesType,
        language,
        subjectName: subject?.name ?? 'General Study',
        chapterTitle: chapter?.title ?? '',
        includeAddedExplanations,
        customInstructions,
        sourcesInputJson: JSON.stringify(serializableSources),
      });
      setTrackedJobId(jobId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not start generation job. Your sources remain saved.'
      );
    } finally {
      setStartingJob(false);
    }
  };

  const readySourceCount =
    sources.filter((s) => s.status === 'ready').length + (pastedText.trim() ? 1 : 0);
  const jobRunning = trackedJob?.status === 'running';

  return (
    <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-5">
      {/* Header & Provider Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-[18px] font-bold flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#FF6A00]" />
            AI Notes Assistant
          </h2>
          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
            Attach sources, preview extracted text, and run persistent background generation — safe to navigate or refresh while notes generate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="px-2.5 py-1 rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] tabular-nums">
            Quota today: {aiSettings?.requestsToday ?? 0}/
            {Math.min(providerStatus?.serverDailyLimit ?? 40, aiSettings?.dailyRequestLimit ?? 30)}
          </span>
          <button
            type="button"
            onClick={handleTestQuick}
            disabled={testingConn || loadingStatus}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] font-semibold"
          >
            <RefreshCw className={`w-3 h-3 ${testingConn ? 'animate-spin' : ''}`} />
            Test {resolvedProvider.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-2.5 py-1 rounded-lg font-semibold text-[#FF6A00] hover:underline"
          >
            AI Settings
          </button>
        </div>
      </div>

      {connBanner && (
        <div
          className={`px-3.5 py-2 rounded-xl border text-[13px] flex items-center gap-2 ${
            connBanner.ok
              ? 'border-[#0F766E] bg-[#0F766E]/10'
              : 'border-[#FF6A00] bg-[#292723] text-[#F5F0E6]'
          }`}
        >
          {connBanner.ok ? (
            <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#FF6A00] shrink-0" />
          )}
          <span>{connBanner.text}</span>
        </div>
      )}

      {/* Stage 1: Multi-Source Import + Extracted Text Preview */}
      <div className="space-y-3 p-4 rounded-xl bg-[#F5F0E6]/70 dark:bg-[#10100E]/70 border border-[#DDD4C3] dark:border-[#2F2C27]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[13px] font-semibold">
            1. Study Sources ({sources.length})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {chapter?.personalNotes?.trim() && (
              <button
                type="button"
                onClick={handleAttachPersonalNotes}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] bg-[#FCF9F4] dark:bg-[#191815]"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#FF6A00]" />
                Use Chapter Notes
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-semibold rounded-lg bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {extractBusy ? 'Extracting…' : 'Upload PDF / DOCX / TXT / Image'}
              <input
                ref={pdfUploadInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleUploadFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* Paste text */}
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={pastedTitle}
              onChange={(e) => setPastedTitle(e.target.value)}
              placeholder="Source label (e.g. Textbook pp. 14-18)"
              className="flex-1 px-2.5 py-1.5 text-[13px] rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]"
            />
            <button
              type="button"
              disabled={!pastedText.trim()}
              onClick={handleAddPasted}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-semibold rounded-lg bg-[#FF6A00] text-[#292723] disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Add Text
            </button>
          </div>
          <textarea
            ref={pasteTextareaRef}
            rows={3}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder="Paste textbook paragraphs, lecture notes, syllabus bullets, or Assamese text here…"
            className="w-full px-2.5 py-1.5 text-[13px] rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]"
          />
        </div>

        {/* Gradly Resource + External URL / PDF link */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
          <div className="flex gap-1.5">
            <select
              value={selectedResourceId}
              onChange={(e) => setSelectedResourceId(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-1.5 text-[12px] rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]"
            >
              <option value="">Attach from Notes Library…</option>
              {relevantResources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({r.resourceType})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selectedResourceId || extractBusy}
              onClick={handleAttachLibraryResource}
              className="px-2.5 py-1.5 text-[12px] font-semibold rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] disabled:opacity-40"
            >
              Attach
            </button>
          </div>

          <div className="flex gap-1.5">
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && linkUrl.trim() && !extractBusy) {
                  e.preventDefault();
                  void handleAddLink();
                }
              }}
              placeholder="Article URL or direct .pdf link…"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-[12px] rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]"
            />
            <button
              type="button"
              disabled={!linkUrl.trim() || extractBusy}
              onClick={handleAddLink}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-semibold rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] disabled:opacity-40 whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" />
              {extractBusy ? 'Fetching…' : 'Fetch URL'}
            </button>
          </div>
        </div>

        {/* Attached Sources List with Pre-Generation Text Previews & Unreadable Fallback Actions */}
        {sources.length > 0 && (
          <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl bg-[#FCF9F4] dark:bg-[#191815]">
            {sources.map((src) => {
              const isExpanded = Boolean(expandedPreviewIds[src.id]);
              const isUrlSrc = src.kind === 'external_url' || src.kind === 'notebook_ref' || Boolean(src.url);
              const kindBadge =
                src.sourceKind === 'pdf_url'
                  ? 'PDF URL'
                  : src.sourceKind === 'web_page'
                  ? 'Web article'
                  : src.kind.replace(/_/g, ' ');

              return (
                <li key={src.id} className="px-3 py-2.5 text-[12px] space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex items-start gap-2 flex-1">
                      {src.kind === 'image' ? (
                        <ImageIcon className="w-4 h-4 text-[#FF6A00] shrink-0 mt-0.5" />
                      ) : src.status === 'error' || src.status === 'link_only' ? (
                        <AlertTriangle className="w-4 h-4 text-[#FF6A00] shrink-0 mt-0.5" />
                      ) : (
                        <FileText className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold truncate">{src.name}</p>
                          <span className="px-1.5 py-0.5 rounded bg-[#EAE2D3] dark:bg-[#24221E] text-[11px] font-medium">
                            {kindBadge}
                          </span>
                          {src.pageCount ? (
                            <span className="text-[11px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                              {src.pageCount} page{src.pageCount === 1 ? '' : 's'}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[#665F54] dark:text-[#A9A193] tabular-nums mt-0.5">
                          {src.status === 'ready'
                            ? `Ready · ${src.charCount.toLocaleString()} chars extracted`
                            : 'Could not read content — excluded from AI generation'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {src.status === 'ready' && src.extractedText.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => togglePreview(src.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] text-[11px] font-medium"
                        >
                          {isExpanded ? (
                            <>
                              Hide preview <ChevronUp className="w-3 h-3" />
                            </>
                          ) : (
                            <>
                              Preview text <ChevronDown className="w-3 h-3" />
                            </>
                          )}
                        </button>
                      )}
                      {isUrlSrc && src.status !== 'ready' && (
                        <button
                          type="button"
                          disabled={extractBusy}
                          onClick={() => handleRetryUrlSource(src)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] text-[11px] font-medium"
                        >
                          <RefreshCw className="w-3 h-3" /> Retry URL
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Remove ${src.name}`}
                        onClick={() => setSources((prev) => prev.filter((s) => s.id !== src.id))}
                        className="p-1 text-[#665F54] hover:text-[#FF6A00]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Pre-generation extracted text preview */}
                  {isExpanded && src.status === 'ready' && src.extractedText.trim() && (
                    <div className="pl-6">
                      <p className="text-[11px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                        Extracted text preview before generating ({src.charCount.toLocaleString()} chars):
                      </p>
                      <pre className="max-h-36 overflow-y-auto p-2.5 rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] text-[11px] whitespace-pre-wrap font-mono leading-relaxed">
                        {src.extractedText.slice(0, 1800)}
                        {src.extractedText.length > 1800 ? '\n… (full text will be used for generation)' : ''}
                      </pre>
                    </div>
                  )}

                  {/* Unreadable / Blocked Link Error + Quick Fallbacks (never pretends link was read) */}
                  {(src.status === 'error' || src.status === 'link_only') && (
                    <div className="ml-6 p-2.5 rounded-lg bg-[#292723] text-[#F5F0E6] border border-[#FF6A00]/70 space-y-2">
                      <p className="text-[12px] text-[#F5F0E6]">
                        {src.errorMessage ||
                          'Could not extract readable text from this source. Upload a PDF or paste the content instead.'}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={triggerPdfUpload}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FF6A00] text-[#292723] text-[11px] font-semibold"
                        >
                          <Upload className="w-3 h-3" /> Upload PDF
                        </button>
                        <button
                          type="button"
                          onClick={focusPasteBox}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#F5F0E6]/30 text-[#F5F0E6] text-[11px] font-semibold"
                        >
                          Paste Text
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Stage 2: Note Type, Language, Provider & Task Mode */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
            2. Notes Type (All 10 formats)
          </label>
          <select
            value={notesType}
            onChange={(e) => {
              const nextType = e.target.value as StudioNotesType;
              setNotesType(nextType);
              setTaskMode(LITE_RECOMMENDED_TYPES.has(nextType) ? 'lite' : 'standard');
            }}
            className="w-full px-3 py-2 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
          >
            {STUDIO_NOTES_TYPES.filter((t) => t.id !== 'freeform').map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
            Output Language
          </label>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="w-full px-3 py-2 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
          >
            {OUTPUT_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
            Provider
          </label>
          <select
            value={preferred}
            onChange={(e) =>
              onUpdateAiSettings({ preferredProvider: e.target.value as PreferredAiProvider })
            }
            className="w-full px-3 py-2 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
          >
            <option value="gemini">Google Gemini (Default)</option>
            <option value="auto">Auto (Gemini primary)</option>
            <option value="openai">OpenAI (Optional)</option>
          </select>
        </div>

        <div>
          <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
            Task Speed / Model Tier
          </label>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#EAE2D3] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]">
            <button
              type="button"
              onClick={() => setTaskMode('standard')}
              className={`py-1.5 text-[12px] font-semibold rounded-md transition-colors ${
                taskMode === 'standard'
                  ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                  : 'text-[#665F54] dark:text-[#A9A193]'
              }`}
              title={`Main Flash: ${mainGeminiModel}`}
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => setTaskMode('lite')}
              className={`py-1.5 text-[12px] font-semibold rounded-md transition-colors ${
                taskMode === 'lite'
                  ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                  : 'text-[#665F54] dark:text-[#A9A193]'
              }`}
              title={`Flash-Lite for quick tasks: ${liteGeminiModel}`}
            >
              Flash-Lite
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        <label className="inline-flex items-start gap-2 text-[13px] cursor-pointer">
          <input
            type="checkbox"
            checked={includeAddedExplanations}
            onChange={(e) => setIncludeAddedExplanations(e.target.checked)}
            className="mt-1 accent-[#FF6A00]"
          />
          <span>
            Allow AI to add helpful intuition &amp; examples beyond sources —{' '}
            <strong>strictly labelled as</strong> <code>[Added Explanation]</code> separate from{' '}
            <code>[Source-Supported]</code> content.
          </span>
        </label>

        <input
          type="text"
          value={customInstructions}
          onChange={(e) => setCustomInstructions(e.target.value)}
          placeholder="Optional instructions (e.g. Focus on 5-mark board exam questions and Assamese keywords)…"
          className="w-full px-3 py-2 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
        />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="px-3.5 py-3 rounded-xl bg-[#292723] border border-[#FF6A00] text-[#F5F0E6] text-[13px] space-y-2"
        >
          <p>{errorMsg}</p>
          <p className="text-[12px] text-[#A9A193]">
            Your pasted text, sources, and editor draft remain saved.
          </p>
        </div>
      )}

      {/* Paid API Consent Prompt before Paid Calls */}
      {pendingConsentPrompt && (
        <div className="p-4 rounded-xl border-2 border-[#FF6A00] bg-[#FF6A00]/10 space-y-2.5">
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-5 h-5 text-[#FF6A00] shrink-0 mt-0.5" />
            <div className="text-[13px] space-y-1">
              <p className="font-bold">
                Consent Required for Pro / Optional Model ({pendingConsentPrompt.provider.toUpperCase()} · {pendingConsentPrompt.model})
              </p>
              <p className="text-[#665F54] dark:text-[#A9A193]">
                Confirm to grant consent for this Pro/optional call, or switch back to default <strong>Gemini 3.8 Flash</strong> in AI Settings.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                await onUpdateAiSettings({ paidCallConsentGranted: true });
                await startPersistentJob(true);
              }}
              className="px-3.5 py-1.5 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-lg"
            >
              Grant Consent &amp; Generate
            </button>
            <button
              type="button"
              onClick={() => setPendingConsentPrompt(null)}
              className="px-3 py-1.5 text-[13px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
          Active model: <strong>{resolvedModel}</strong> ({requiresConsent ? 'pro / optional tier' : taskMode === 'lite' ? 'flash-lite' : 'default flash'}) · {readySourceCount} ready source{readySourceCount === 1 ? '' : 's'}
        </span>
        <button
          type="button"
          disabled={startingJob || extractBusy || jobRunning}
          onClick={() => startPersistentJob(false)}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl disabled:opacity-50"
        >
          <Sparkles className="w-4 h-4" />
          {jobRunning
            ? 'Generation Running in Background…'
            : startingJob
            ? 'Starting Job…'
            : 'Generate AI Notes Draft'}
        </button>
      </div>

      {/* Live Persistent Step-by-Step Pipeline + Streaming Output */}
      {trackedJob && (
        <div
          className={`p-4 rounded-xl border-2 space-y-4 ${
            trackedJob.status === 'failed'
              ? 'border-[#FF6A00] bg-[#292723] text-[#F5F0E6]'
              : trackedJob.status === 'completed'
              ? 'border-[#0F766E] bg-[#0F766E]/10'
              : 'border-[#FF6A00]/60 bg-[#F5F0E6] dark:bg-[#10100E]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-[14px] flex items-center gap-2">
                {trackedJob.status === 'running' && (
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FF6A00] opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FF6A00]" />
                  </span>
                )}
                {trackedJob.status === 'running'
                  ? 'Notes Generation in Progress (Persisted — safe to switch tabs or refresh)'
                  : trackedJob.status === 'completed'
                  ? `Notes ready${trackedJob.suggestedTitle ? `: ${trackedJob.suggestedTitle}` : ''}`
                  : trackedJob.status === 'failed'
                  ? `Failed at step: ${
                      GENERATION_STEP_META.find((m) => m.key === trackedJob.errorStep)?.label ??
                      trackedJob.currentStep
                    }`
                  : 'Generation Cancelled'}
              </p>
              <p
                className={`text-[12px] mt-0.5 ${
                  trackedJob.status === 'failed'
                    ? 'text-[#D6CEC0]'
                    : 'text-[#665F54] dark:text-[#A9A193]'
                }`}
              >
                {trackedJob.subjectName}
                {trackedJob.chapterTitle ? ` · ${trackedJob.chapterTitle}` : ''} ·{' '}
                {trackedJob.language}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {trackedJob.status === 'running' && (
                <button
                  type="button"
                  onClick={() => onCancelGenerationJob(trackedJob.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] text-[12px] font-semibold"
                >
                  <Square className="w-3 h-3 fill-current" />
                  Cancel
                </button>
              )}
              {(trackedJob.status === 'failed' || trackedJob.status === 'cancelled') && (
                <>
                  <button
                    type="button"
                    onClick={() => onRetryGenerationJob(trackedJob.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF6A00] text-[#292723] text-[12px] font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry Failed Step
                  </button>
                  {trackedJob.errorMessage &&
                    /429|rate limit/i.test(trackedJob.errorMessage) &&
                    trackedJob.taskMode === 'standard' && (
                      <button
                        type="button"
                        onClick={() => onRetryGenerationJob(trackedJob.id, { taskMode: 'lite' })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F5F0E6]/30 text-[12px] font-semibold"
                      >
                        Retry with {trackedJob.geminiLiteModel || liteGeminiModel}
                      </button>
                    )}
                </>
              )}
              {trackedJob.status === 'completed' && trackedJob.resultNoteId && (
                <button
                  type="button"
                  onClick={() => onOpenGeneratedDraft(trackedJob.id, trackedJob.resultNoteId!)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] text-[12px] font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Draft in Editor
                </button>
              )}
            </div>
          </div>

          {/* 5 Real Live Steps (No fake timers or percentages) */}
          <ol className="space-y-2">
            {GENERATION_STEP_META.map((stepMeta, idx) => {
              const st = trackedJob.steps?.[stepMeta.key as GenerationStepKey] ?? {
                status: 'pending',
              };
              const isFailedStep = st.status === 'failed';
              return (
                <li key={stepMeta.key} className="flex items-start gap-2.5 text-[13px]">
                  <span className="mt-0.5 shrink-0">
                    {st.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#0F766E]" />
                    ) : st.status === 'active' ? (
                      <Loader2 className="w-4 h-4 text-[#FF6A00] animate-spin" />
                    ) : isFailedStep ? (
                      <AlertTriangle className="w-4 h-4 text-[#FF6A00]" />
                    ) : (
                      <Circle
                        className={`w-4 h-4 ${
                          trackedJob.status === 'failed'
                            ? 'text-[#A9A193]/60'
                            : 'text-[#665F54]/50 dark:text-[#A9A193]/50'
                        }`}
                      />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          isFailedStep
                            ? 'text-[#FF6A00]'
                            : st.status === 'active'
                            ? 'text-[#FF6A00]'
                            : ''
                        }`}
                      >
                        {idx + 1}. {stepMeta.label}
                      </span>
                      {st.detail && (
                        <span
                          className={`text-[12px] ${
                            trackedJob.status === 'failed'
                              ? 'text-[#D6CEC0]'
                              : 'text-[#665F54] dark:text-[#A9A193]'
                          }`}
                        >
                          {st.detail}
                        </span>
                      )}
                    </div>
                    {st.error && (
                      <p className="text-[12px] text-[#FF9E57] mt-0.5 break-words">{st.error}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          {/* Extracted Topics Preview once Step 3 completes */}
          {trackedJob.extractedTopics && trackedJob.extractedTopics.length > 0 && (
            <div className="space-y-1.5">
              <p
                className={`text-[11px] font-semibold uppercase tracking-wide ${
                  trackedJob.status === 'failed'
                    ? 'text-[#D6CEC0]'
                    : 'text-[#665F54] dark:text-[#A9A193]'
                }`}
              >
                Extracted Topics ({trackedJob.extractedTopics.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {trackedJob.extractedTopics.slice(0, 12).map((topic, i) => (
                  <span
                    key={`${topic}_${i}`}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                      trackedJob.status === 'failed'
                        ? 'border-[#F5F0E6]/20 bg-[#191815] text-[#F5F0E6]'
                        : 'border-[#DDD4C3] dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815]'
                    }`}
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Live Streamed Markdown Text Preview */}
          {streamedTextForJob.trim().length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span
                  className={`font-semibold ${
                    trackedJob.status === 'failed'
                      ? 'text-[#D6CEC0]'
                      : 'text-[#665F54] dark:text-[#A9A193]'
                  }`}
                >
                  {trackedJob.currentStep === 'writing_notes' && trackedJob.status === 'running'
                    ? 'Streaming generated notes live…'
                    : 'Generated notes output'}
                </span>
                <span className="tabular-nums text-[11px] opacity-80">
                  {streamedTextForJob.length.toLocaleString()} chars
                </span>
              </div>
              <pre
                ref={streamPreviewRef}
                className="max-h-56 overflow-y-auto p-3 rounded-lg bg-[#FCF9F4] dark:bg-[#191815] text-[#292723] dark:text-[#F5F0E6] border border-[#DDD4C3] dark:border-[#2F2C27] text-[12px] whitespace-pre-wrap font-mono leading-relaxed"
              >
                {streamedTextForJob}
              </pre>
            </div>
          )}

          {trackedJob.status === 'completed' &&
            onApplyGeneratedDraft &&
            noteId &&
            trackedJob.resultNoteId !== noteId &&
            streamedTextForJob.trim().length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onApplyGeneratedDraft({
                      content: streamedTextForJob,
                      suggestedTitle: trackedJob.suggestedTitle || 'AI Study Notes',
                      notesType: trackedJob.notesType,
                      language: trackedJob.language,
                      providerUsed: trackedJob.providerUsed === 'openai' ? 'openai' : 'gemini',
                      modelUsed: trackedJob.modelUsed || trackedJob.geminiModel,
                      hasAddedExplanations: trackedJob.hasAddedExplanations,
                      sourcesUsed: trackedJob.sourcesUsed,
                      mode: 'replace',
                    })
                  }
                  className="px-3 py-1.5 text-[12px] font-semibold bg-[#292723] text-[#F5F0E6] rounded-lg"
                >
                  Replace Current Editor Note
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyGeneratedDraft({
                      content: streamedTextForJob,
                      suggestedTitle: trackedJob.suggestedTitle || 'AI Study Notes',
                      notesType: trackedJob.notesType,
                      language: trackedJob.language,
                      providerUsed: trackedJob.providerUsed === 'openai' ? 'openai' : 'gemini',
                      modelUsed: trackedJob.modelUsed || trackedJob.geminiModel,
                      hasAddedExplanations: trackedJob.hasAddedExplanations,
                      sourcesUsed: trackedJob.sourcesUsed,
                      mode: 'append',
                    })
                  }
                  className="px-3 py-1.5 text-[12px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg"
                >
                  Append Below Current Editor Content
                </button>
              </div>
            )}
        </div>
      )}
    </div>
  );
}
