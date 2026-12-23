import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  Eye,
  FilePlus2,
  FileText,
  History,
  LayoutTemplate,
  Library,
  PenTool,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  Chapter,
  ResourceFolder,
  ResourceRecord,
  Subject,
} from '../types/kmax';
import {
  DEFAULT_STUDIO_DESIGN,
  GENERATION_STEP_META,
  OUTPUT_LANGUAGES,
  STUDIO_NOTES_TYPES,
  STUDIO_TEMPLATES,
  type PreferredAiProvider,
  type StudioDesignConfig,
  type StudioGenerationJob,
  type StudioNoteRecord,
  type StudioNotesType,
  type StudioNoteVersion,
  type StudioTemplateId,
  type UserAiSettings,
} from '../types/notesStudio';
import type { CreateGenerationJobInput } from '../lib/notesStudioService';
import type { AppPageId, RouteQuery } from '../lib/router';
import { countWords } from '../lib/studioBlocks';
import { generateA4DocxBlob } from '../lib/exportDocx';
import { exportNoteViaPrintPdf, type PdfExportProgress } from '../lib/printPdfExport';
import { Breadcrumbs } from './Breadcrumbs';
import { ConfirmDialog } from './ConfirmDialog';
import { StudioA4Preview } from './StudioA4Preview';
import { StudioAiPanel } from './StudioAiPanel';
import { StudioEditor } from './StudioEditor';
import { StudioVersionsDrawer } from './StudioVersionsDrawer';

interface NotesStudioViewProps {
  subjects: Subject[];
  chapters: Chapter[];
  folders: ResourceFolder[];
  resources: ResourceRecord[];
  studioNotes: StudioNoteRecord[];
  studioVersions: StudioNoteVersion[];
  studioGenerationJobs: StudioGenerationJob[];
  liveJobStreams: Record<string, string>;
  aiSettings: UserAiSettings | null;
  initialSubjectId?: string;
  initialChapterId?: string;
  initialNoteId?: string;
  initialMode?: string;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onCreateNote: (input: {
    subjectId: string;
    chapterId?: string;
    title: string;
    notesType?: StudioNotesType;
    content: string;
    language?: string;
    templateId?: StudioTemplateId;
    design?: Partial<StudioDesignConfig>;
    sourcesSummary?: string[];
    aiProvider?: 'none' | 'gemini' | 'openai';
    aiModel?: string;
    hasAddedExplanations?: boolean;
  }) => Promise<string>;
  onUpdateNote: (
    noteId: string,
    updates: Partial<{
      subjectId: string;
      chapterId: string;
      title: string;
      notesType: StudioNotesType;
      status: 'draft' | 'final';
      content: string;
      language: string;
      templateId: StudioTemplateId;
      design: Partial<StudioDesignConfig>;
      sourcesSummary: string[];
      aiProvider: 'none' | 'gemini' | 'openai';
      aiModel: string;
      hasAddedExplanations: boolean;
      archived: boolean;
    }>
  ) => Promise<void>;
  onTouchOpened: (noteId: string) => Promise<void>;
  onSaveVersion: (
    note: StudioNoteRecord,
    next: {
      title?: string;
      content?: string;
      status?: 'draft' | 'final';
      templateId?: StudioTemplateId;
      design?: StudioDesignConfig;
      note?: string;
    }
  ) => Promise<number>;
  onRestoreVersion: (
    note: StudioNoteRecord,
    snapshot: StudioNoteVersion
  ) => Promise<number>;
  onDeleteNote: (note: StudioNoteRecord) => Promise<void>;
  onSaveToLibrary: (
    note: StudioNoteRecord,
    options: {
      folderId?: string;
      tags?: string[];
      softCopy?: boolean;
      hardCopy?: boolean;
      versionNote?: string;
    }
  ) => Promise<string>;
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
  onOpenResource: (res: ResourceRecord) => void;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

type HubTab = 'all' | 'drafts' | 'recent' | 'templates';
type WorkspacePane = 'split' | 'edit' | 'preview';

export function NotesStudioView({
  subjects,
  chapters,
  folders,
  resources,
  studioNotes,
  studioVersions,
  studioGenerationJobs,
  liveJobStreams,
  aiSettings,
  initialSubjectId = 'all',
  initialChapterId = 'all',
  initialNoteId,
  initialMode,
  onNavigateRoute,
  onBack,
  onCreateNote,
  onUpdateNote,
  onTouchOpened,
  onSaveVersion,
  onRestoreVersion,
  onDeleteNote,
  onSaveToLibrary,
  onUpdateAiSettings,
  onStartGenerationJob,
  onRetryGenerationJob,
  onCancelGenerationJob,
  onOpenGeneratedDraft,
  onOpenResource,
  onNotify,
}: NotesStudioViewProps) {
  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);

  const [hubTab, setHubTab] = useState<HubTab>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubjectId);
  const [search, setSearch] = useState('');

  const [activeNoteId, setActiveNoteId] = useState<string | null>(initialNoteId ?? null);
  const [workspacePane, setWorkspacePane] = useState<WorkspacePane>('split');
  const [aiOpen, setAiOpen] = useState(initialMode === 'ai');
  const [versionsOpen, setVersionsOpen] = useState(false);

  // Local editable buffer for active note with safe debounced autosave
  const activeNote = useMemo(
    () => (activeNoteId ? studioNotes.find((n) => n.id === activeNoteId) ?? null : null),
    [activeNoteId, studioNotes]
  );

  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftSubjectId, setDraftSubjectId] = useState('');
  const [draftChapterId, setDraftChapterId] = useState('');
  const [draftNotesType, setDraftNotesType] = useState<StudioNotesType>('freeform');
  const [draftLanguage, setDraftLanguage] = useState('English');
  const [draftTemplateId, setDraftTemplateId] = useState<StudioTemplateId>('classic_academic');
  const [draftDesign, setDraftDesign] = useState<StudioDesignConfig>(DEFAULT_STUDIO_DESIGN);

  const [autosaveState, setAutosaveState] = useState<'saved' | 'dirty' | 'saving'>('saved');
  const loadedNoteIdRef = useRef<string | null>(null);
  const lastPersistedSigRef = useRef<string>('');

  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<PdfExportProgress | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [confirmDeleteNote, setConfirmDeleteNote] = useState<StudioNoteRecord | null>(null);
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [libFolderId, setLibFolderId] = useState('');
  const [libTags, setLibTags] = useState('');
  const [libSoftCopy, setLibSoftCopy] = useState(true);
  const [libHardCopy, setLibHardCopy] = useState(false);
  const [libVersionNote, setLibVersionNote] = useState('');
  const [savingToLib, setSavingToLib] = useState(false);

  useEffect(() => {
    setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);

  useEffect(() => {
    if (initialNoteId) setActiveNoteId(initialNoteId);
  }, [initialNoteId]);

  useEffect(() => {
    if (initialMode === 'ai') setAiOpen(true);
  }, [initialMode]);

  // Populate editor buffer when switching to another note
  useEffect(() => {
    if (!activeNote) {
      loadedNoteIdRef.current = null;
      return;
    }
    if (loadedNoteIdRef.current !== activeNote.id) {
      loadedNoteIdRef.current = activeNote.id;
      setDraftTitle(activeNote.title);
      setDraftContent(activeNote.content);
      setDraftSubjectId(activeNote.subjectId);
      setDraftChapterId(activeNote.chapterId ?? '');
      setDraftNotesType(activeNote.notesType);
      setDraftLanguage(activeNote.language || 'English');
      setDraftTemplateId(activeNote.templateId || 'classic_academic');
      setDraftDesign({ ...DEFAULT_STUDIO_DESIGN, ...(activeNote.design ?? {}) });
      lastPersistedSigRef.current = JSON.stringify({
        title: activeNote.title,
        content: activeNote.content,
        subjectId: activeNote.subjectId,
        chapterId: activeNote.chapterId ?? '',
        notesType: activeNote.notesType,
        language: activeNote.language || 'English',
        templateId: activeNote.templateId || 'classic_academic',
        design: { ...DEFAULT_STUDIO_DESIGN, ...(activeNote.design ?? {}) },
      });
      setAutosaveState('saved');
      onTouchOpened(activeNote.id);
    }
  }, [activeNote, onTouchOpened]);

  const currentSig = useMemo(() => {
    if (!activeNote) return '';
    return JSON.stringify({
      title: draftTitle,
      content: draftContent,
      subjectId: draftSubjectId,
      chapterId: draftChapterId,
      notesType: draftNotesType,
      language: draftLanguage,
      templateId: draftTemplateId,
      design: draftDesign,
    });
  }, [
    activeNote,
    draftTitle,
    draftContent,
    draftSubjectId,
    draftChapterId,
    draftNotesType,
    draftLanguage,
    draftTemplateId,
    draftDesign,
  ]);

  // Safe debounced autosave (1.2s; only when dirty and matching loadedNoteIdRef)
  useEffect(() => {
    if (!activeNote || loadedNoteIdRef.current !== activeNote.id) return;
    if (!currentSig || currentSig === lastPersistedSigRef.current) {
      setAutosaveState('saved');
      return;
    }
    setAutosaveState('dirty');
    const noteIdTarget = activeNote.id;
    const sigSnapshot = currentSig;
    const timer = window.setTimeout(async () => {
      if (loadedNoteIdRef.current !== noteIdTarget) return;
      setAutosaveState('saving');
      try {
        await onUpdateNote(noteIdTarget, {
          title: draftTitle.trim() || 'Untitled Study Note',
          content: draftContent,
          subjectId: draftSubjectId,
          chapterId: draftChapterId,
          notesType: draftNotesType,
          language: draftLanguage,
          templateId: draftTemplateId,
          design: draftDesign,
        });
        lastPersistedSigRef.current = sigSnapshot;
        setAutosaveState('saved');
      } catch {
        setAutosaveState('dirty');
      }
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    activeNote,
    currentSig,
    draftTitle,
    draftContent,
    draftSubjectId,
    draftChapterId,
    draftNotesType,
    draftLanguage,
    draftTemplateId,
    draftDesign,
    onUpdateNote,
  ]);

  const flushSaveNow = async () => {
    if (!activeNote || currentSig === lastPersistedSigRef.current) return;
    setAutosaveState('saving');
    await onUpdateNote(activeNote.id, {
      title: draftTitle.trim() || 'Untitled Study Note',
      content: draftContent,
      subjectId: draftSubjectId,
      chapterId: draftChapterId,
      notesType: draftNotesType,
      language: draftLanguage,
      templateId: draftTemplateId,
      design: draftDesign,
    });
    lastPersistedSigRef.current = currentSig;
    setAutosaveState('saved');
  };

  const handleCreateWithTemplate = async (templateId: StudioTemplateId, openAiImmediately = false) => {
    const tpl = STUDIO_TEMPLATES.find((t) => t.id === templateId) ?? STUDIO_TEMPLATES[0];
    const targetSubjectId =
      subjectFilter !== 'all' ? subjectFilter : activeSubjects[0]?.id ?? '';
    if (!targetSubjectId) {
      onNotify('error', 'Create at least one Subject before creating Studio notes.');
      return;
    }
    const targetChapterId =
      initialChapterId !== 'all' && chapterMap.get(initialChapterId)?.subjectId === targetSubjectId
        ? initialChapterId
        : '';
    const chObj = targetChapterId ? chapterMap.get(targetChapterId) : undefined;
    const subjObj = subjectMap.get(targetSubjectId);
    const defaultTitle = chObj
      ? `${chObj.title} — ${tpl.name}`
      : subjObj
      ? `${subjObj.name} — ${tpl.name}`
      : tpl.name;

    const id = await onCreateNote({
      subjectId: targetSubjectId,
      chapterId: targetChapterId,
      title: defaultTitle,
      notesType: openAiImmediately ? 'complete_chapter' : 'freeform',
      content: tpl.starterContent,
      templateId: tpl.id,
      design: tpl.defaultDesign,
    });
    setActiveNoteId(id);
    setAiOpen(openAiImmediately);
    onNavigateRoute('notesStudio', {
      subject: targetSubjectId,
      chapter: targetChapterId || undefined,
      noteId: id,
    });
  };

  const handleApplyTemplateInEditor = (tplId: StudioTemplateId, applyDefaults: boolean) => {
    setDraftTemplateId(tplId);
    if (applyDefaults) {
      const tpl = STUDIO_TEMPLATES.find((t) => t.id === tplId);
      if (tpl) setDraftDesign({ ...DEFAULT_STUDIO_DESIGN, ...tpl.defaultDesign });
    }
  };

  const activeSubjectObj = subjectMap.get(draftSubjectId);
  const activeChapterObj = draftChapterId ? chapterMap.get(draftChapterId) : undefined;
  const activeNoteVersions = useMemo(
    () => (activeNote ? studioVersions.filter((v) => v.noteId === activeNote.id) : []),
    [activeNote, studioVersions]
  );
  const linkedResource = useMemo(
    () =>
      activeNote?.linkedResourceId
        ? resources.find((r) => r.id === activeNote.linkedResourceId)
        : undefined,
    [activeNote, resources]
  );

  const handleExportPdf = async () => {
    if (!activeNote) return;
    setExportingPdf(true);
    setPdfError(null);
    setPdfProgress({
      stage: 'layout',
      percent: 10,
      message: 'Preparing A4 layout, equations, and tables…',
    });
    // Persist edits in the background without blocking mobile print user activation
    void flushSaveNow().catch(() => {});
    try {
      const result = await exportNoteViaPrintPdf({
        title: draftTitle.trim() || 'Gradly Study Notes',
        subjectName: activeSubjectObj?.name,
        chapterTitle: activeChapterObj?.title,
        design: draftDesign,
        content: draftContent,
        onProgress: (prog) => setPdfProgress(prog),
      });
      if (result.warnings.length > 0) {
        onNotify('error', result.warnings[0]);
      } else {
        onNotify('success', 'Print dialog opened — choose "Save as PDF" for crisp A4 output.');
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'PDF export failed. Please try again.';
      setPdfError(message);
      setPdfProgress(null);
      onNotify('error', message);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportDocx = async () => {
    if (!activeNote) return;
    setExportingDocx(true);
    try {
      await flushSaveNow();
      const blob = await generateA4DocxBlob({
        title: draftTitle.trim() || 'Gradly Study Notes',
        subjectName: activeSubjectObj?.name,
        chapterLabel: activeChapterObj?.title,
        design: draftDesign,
        content: draftContent,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = (draftTitle || 'gradly-notes').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 60);
      a.download = `${slug || 'gradly-notes'}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('success', 'Exported A4 DOCX document.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'DOCX export failed.');
    } finally {
      setExportingDocx(false);
    }
  };

  const handleConfirmSaveToLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNote) return;
    setSavingToLib(true);
    try {
      await flushSaveNow();
      const updatedSnapshot: StudioNoteRecord = {
        ...activeNote,
        title: draftTitle.trim() || activeNote.title,
        content: draftContent,
        subjectId: draftSubjectId,
        chapterId: draftChapterId,
        notesType: draftNotesType,
        language: draftLanguage,
        templateId: draftTemplateId,
        design: draftDesign,
      };
      const parsedTags = libTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await onSaveToLibrary(updatedSnapshot, {
        folderId: libFolderId,
        tags: parsedTags.length > 0 ? parsedTags : undefined,
        softCopy: libSoftCopy,
        hardCopy: libHardCopy,
        versionNote: libVersionNote.trim() || undefined,
      });
      setLibraryModalOpen(false);
      setLibVersionNote('');
    } finally {
      setSavingToLib(false);
    }
  };

  // Filtered studio notes for Hub view
  const activeStudioNotes = useMemo(
    () => studioNotes.filter((n) => !n.archived),
    [studioNotes]
  );

  const visibleHubNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeStudioNotes
      .filter((n) => {
        if (hubTab === 'drafts' && n.status !== 'draft') return false;
        if (subjectFilter !== 'all' && n.subjectId !== subjectFilter) return false;
        if (initialChapterId !== 'all' && n.chapterId !== initialChapterId) return false;
        if (q) {
          const subj = subjectMap.get(n.subjectId)?.name ?? '';
          const ch = n.chapterId ? chapterMap.get(n.chapterId)?.title ?? '' : '';
          if (!`${n.title} ${subj} ${ch} ${n.content.slice(0, 400)}`.toLowerCase().includes(q)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const ta = a.lastOpenedAt || (a.updatedAt?.toDate ? a.updatedAt.toDate().toISOString() : '');
        const tb = b.lastOpenedAt || (b.updatedAt?.toDate ? b.updatedAt.toDate().toISOString() : '');
        return tb.localeCompare(ta);
      });
  }, [activeStudioNotes, hubTab, subjectFilter, initialChapterId, search, subjectMap, chapterMap]);

  const draftCount = activeStudioNotes.filter((n) => n.status === 'draft').length;
  const finalCount = activeStudioNotes.filter((n) => n.status === 'final').length;
  const linkedCount = activeStudioNotes.filter((n) => Boolean(n.linkedResourceId)).length;

  // ---------------------------------------------------------------------------
  // EDITOR WORKSPACE VIEW (when an activeNote is selected)
  // ---------------------------------------------------------------------------
  if (activeNote) {
    const subjectChapters = chapters
      .filter((c) => c.subjectId === draftSubjectId && !c.archived)
      .sort((a, b) => a.order - b.order);

    return (
      <div className="space-y-4">
        <Breadcrumbs
          items={[
            { label: 'Overview', href: '#/', onClick: () => onNavigateRoute('home') },
            {
              label: 'Notes Studio',
              href: '#/notes-studio',
              onClick: async () => {
                await flushSaveNow();
                setActiveNoteId(null);
                onNavigateRoute('notesStudio');
              },
            },
            ...(activeSubjectObj
              ? [
                  {
                    label: activeSubjectObj.name,
                    href: `#/subjects/${activeSubjectObj.id}`,
                    onClick: () =>
                      onNavigateRoute('subjectWorkspace', {
                        subject: activeSubjectObj.id,
                        tab: 'notes',
                      }),
                  },
                ]
              : []),
            { label: draftTitle || activeNote.title },
          ]}
          onBack={async () => {
            await flushSaveNow();
            setActiveNoteId(null);
            onNavigateRoute('notesStudio');
          }}
        />

        {/* Studio Top Control Bar */}
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await flushSaveNow();
                  setActiveNoteId(null);
                  onNavigateRoute('notesStudio');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[13px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Studio Hub
              </button>
              <span className="text-[12px] font-semibold px-2.5 py-1 rounded-lg bg-[#EAE2D3] dark:bg-[#24221E] tabular-nums">
                v{activeNote.version} · {activeNote.status === 'final' ? 'Finalized' : 'Draft'}
              </span>
              <span className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                {autosaveState === 'saving'
                  ? 'Autosaving…'
                  : autosaveState === 'dirty'
                  ? 'Unsaved edits'
                  : 'All changes saved'}
                {' · '}
                {countWords(draftContent)} words
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAiOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold rounded-lg border transition-colors ${
                  aiOpen
                    ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                    : 'border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {aiOpen ? 'Hide AI Assistant' : 'AI Generate'}
              </button>

              <button
                type="button"
                onClick={() => setVersionsOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] tabular-nums"
              >
                <History className="w-3.5 h-3.5" />
                Versions ({activeNoteVersions.length})
              </button>

              <button
                type="button"
                onClick={() => setLibraryModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-semibold rounded-lg bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] whitespace-nowrap"
              >
                <Library className="w-3.5 h-3.5" />
                {linkedResource ? 'Update Notes Library' : 'Save to Notes Library'}
              </button>

              <button
                type="button"
                onClick={() => setConfirmDeleteNote(activeNote)}
                aria-label="Delete studio note"
                className="p-2 text-[#665F54] hover:text-[#FF6A00] rounded-lg"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Linkages & Mode Switcher */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27]">
            <select
              value={draftSubjectId}
              onChange={(e) => {
                setDraftSubjectId(e.target.value);
                setDraftChapterId('');
              }}
              aria-label="Subject"
              className="px-2.5 py-1.5 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
            >
              {activeSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              value={draftChapterId}
              onChange={(e) => setDraftChapterId(e.target.value)}
              aria-label="Chapter"
              className="px-2.5 py-1.5 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
            >
              <option value="">General Subject Note (No chapter)</option>
              {subjectChapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.number ? `${ch.number}. ` : ''}
                  {ch.title}
                </option>
              ))}
            </select>

            <select
              value={draftNotesType}
              onChange={(e) => setDraftNotesType(e.target.value as StudioNotesType)}
              aria-label="Notes type"
              className="px-2.5 py-1.5 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
            >
              {STUDIO_NOTES_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.shortLabel}
                </option>
              ))}
            </select>

            <select
              value={draftLanguage}
              onChange={(e) => setDraftLanguage(e.target.value)}
              aria-label="Note language"
              className="px-2.5 py-1.5 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
            >
              {OUTPUT_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] p-0.5 bg-[#F5F0E6] dark:bg-[#10100E]">
              {(
                [
                  ['edit', 'Editor'],
                  ['split', 'Split'],
                  ['preview', 'A4 Export'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setWorkspacePane(id)}
                  className={`flex-1 py-1 text-[12px] font-semibold rounded-md ${
                    workspacePane === id
                      ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                      : 'text-[#665F54] dark:text-[#A9A193]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Provenance & Library Link Indicator */}
          {(linkedResource || activeNote.aiProvider !== 'none' || activeNote.sourcesSummary.length > 0) && (
            <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#665F54] dark:text-[#A9A193]">
              {activeNote.aiProvider !== 'none' && (
                <span>
                  AI Draft: <strong>{activeNote.aiProvider.toUpperCase()}</strong>
                  {activeNote.aiModel ? ` (${activeNote.aiModel})` : ''}
                </span>
              )}
              {activeNote.hasAddedExplanations && (
                <span className="text-[#FF6A00] font-semibold">
                  Contains labelled [Added Explanation] blocks
                </span>
              )}
              {activeNote.sourcesSummary.length > 0 && (
                <span className="truncate">
                  Sources: {activeNote.sourcesSummary.join(', ')}
                </span>
              )}
              {linkedResource && (
                <button
                  type="button"
                  onClick={() => onOpenResource(linkedResource)}
                  className="text-[#FF6A00] font-semibold hover:underline"
                >
                  Linked in Library: {linkedResource.title} (v{linkedResource.version}) →
                </button>
              )}
            </div>
          )}
        </div>

        {/* Collapsible AI Assistant Panel */}
        {aiOpen && (
          <StudioAiPanel
            noteId={activeNote.id}
            subject={activeSubjectObj}
            chapter={activeChapterObj}
            resources={resources}
            aiSettings={aiSettings}
            studioGenerationJobs={studioGenerationJobs}
            liveJobStreams={liveJobStreams}
            onUpdateAiSettings={onUpdateAiSettings}
            onStartGenerationJob={onStartGenerationJob}
            onRetryGenerationJob={onRetryGenerationJob}
            onCancelGenerationJob={onCancelGenerationJob}
            onOpenGeneratedDraft={onOpenGeneratedDraft}
            onOpenSettings={() => onNavigateRoute('settings')}
            onApplyGeneratedDraft={async (payload) => {
              const nextContent =
                payload.mode === 'append' && draftContent.trim()
                  ? `${draftContent.trim()}\n\n<!-- PAGEBREAK -->\n\n${payload.content}`
                  : payload.content;
              const nextTitle =
                payload.mode === 'replace' && (!draftTitle.trim() || /untitled|classic|notes/i.test(draftTitle))
                  ? payload.suggestedTitle
                  : draftTitle;
              setDraftContent(nextContent);
              setDraftTitle(nextTitle);
              setDraftNotesType(payload.notesType);
              setDraftLanguage(payload.language);
              await onUpdateNote(activeNote.id, {
                title: nextTitle,
                content: nextContent,
                notesType: payload.notesType,
                language: payload.language,
                aiProvider: payload.providerUsed,
                aiModel: payload.modelUsed,
                hasAddedExplanations: payload.hasAddedExplanations,
                sourcesSummary: payload.sourcesUsed,
                status: 'draft',
              });
              setAiOpen(false);
              onNotify(
                'success',
                'Generated draft loaded into Notes Studio editor. Review, edit, and confirm before saving to Notes Library.'
              );
            }}
          />
        )}

        {/* Main Editor + A4 Live Preview Grid */}
        <div
          className={`grid gap-5 ${
            workspacePane === 'split'
              ? 'grid-cols-1 xl:grid-cols-2'
              : 'grid-cols-1'
          }`}
        >
          {(workspacePane === 'split' || workspacePane === 'edit') && (
            <StudioEditor
              title={draftTitle}
              onChangeTitle={setDraftTitle}
              value={draftContent}
              onChange={setDraftContent}
            />
          )}

          {(workspacePane === 'split' || workspacePane === 'preview') && (
            <StudioA4Preview
              title={draftTitle}
              subjectName={activeSubjectObj?.name}
              chapterTitle={activeChapterObj?.title}
              templateId={draftTemplateId}
              design={draftDesign}
              content={draftContent}
              onSelectTemplate={handleApplyTemplateInEditor}
              onChangeDesign={setDraftDesign}
              onExportPdf={handleExportPdf}
              onExportDocx={handleExportDocx}
              exportingPdf={exportingPdf}
              pdfProgress={pdfProgress}
              pdfError={pdfError}
              onClearPdfError={() => setPdfError(null)}
              onClearPdfProgress={() => setPdfProgress(null)}
              exportingDocx={exportingDocx}
            />
          )}
        </div>

        {/* Version History Drawer */}
        <StudioVersionsDrawer
          open={versionsOpen}
          note={activeNote}
          versions={activeNoteVersions}
          onClose={() => setVersionsOpen(false)}
          onSaveSnapshot={async (vNote) => {
            await flushSaveNow();
            await onSaveVersion(
              {
                ...activeNote,
                title: draftTitle,
                content: draftContent,
                templateId: draftTemplateId,
                design: draftDesign,
              },
              {
                title: draftTitle,
                content: draftContent,
                templateId: draftTemplateId,
                design: draftDesign,
                note: vNote,
              }
            );
            loadedNoteIdRef.current = null;
          }}
          onRestoreVersion={async (snapshot) => {
            await onRestoreVersion(activeNote, snapshot);
            loadedNoteIdRef.current = null;
            setVersionsOpen(false);
          }}
        />

        {/* Save to Notes Library Explicit Confirmation Modal */}
        {libraryModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className="fixed inset-0 bg-[#10100E]/60" onClick={() => setLibraryModalOpen(false)} />
            <form
              onSubmit={handleConfirmSaveToLibrary}
              className="relative z-10 w-full max-w-md bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-4 shadow-2xl"
            >
              <div>
                <h2 className="font-display text-[20px] font-bold">
                  {linkedResource ? 'Confirm New Version in Notes Library' : 'Save Note to Notes Library'}
                </h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-1">
                  {linkedResource
                    ? `This note is linked to "${linkedResource.title}" (v${linkedResource.version}). Confirming will save v${linkedResource.version + 1} while preserving earlier versions.`
                    : 'Confirm to publish this studio document into your Notes Library and mark its status as Final.'}
                </p>
              </div>

              {!linkedResource && (
                <>
                  <div>
                    <label className="block text-[13px] font-medium mb-1">Folder (optional)</label>
                    <select
                      value={libFolderId}
                      onChange={(e) => setLibFolderId(e.target.value)}
                      className="w-full px-3 py-2 text-[14px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                    >
                      <option value="">Unfiled</option>
                      {folders
                        .filter((f) => !f.archived)
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[13px] font-medium mb-1">Tags (comma-separated)</label>
                    <input
                      type="text"
                      value={libTags}
                      onChange={(e) => setLibTags(e.target.value)}
                      placeholder="e.g. revision, board-exam, assamese"
                      className="w-full px-3 py-2 text-[14px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                    />
                  </div>
                  <div className="flex items-center gap-5 text-[13px]">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={libSoftCopy}
                        onChange={(e) => setLibSoftCopy(e.target.checked)}
                        className="accent-[#FF6A00]"
                      />
                      Soft-copy available
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={libHardCopy}
                        onChange={(e) => setLibHardCopy(e.target.checked)}
                        className="accent-[#FF6A00]"
                      />
                      Printed / hard-copy
                    </label>
                  </div>
                </>
              )}

              {linkedResource && (
                <div>
                  <label className="block text-[13px] font-medium mb-1">Version summary note</label>
                  <input
                    type="text"
                    value={libVersionNote}
                    onChange={(e) => setLibVersionNote(e.target.value)}
                    placeholder={`Updated from Notes Studio v${activeNote.version}`}
                    className="w-full px-3 py-2 text-[14px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLibraryModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingToLib}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  {savingToLib ? 'Saving…' : 'Confirm & Save to Library'}
                </button>
              </div>
            </form>
          </div>
        )}

        <ConfirmDialog
          open={Boolean(confirmDeleteNote)}
          title="Delete Studio note?"
          description={
            confirmDeleteNote
              ? `Permanently delete "${confirmDeleteNote.title}" and its Studio snapshots? Any already-saved copy in Notes Library will remain intact.`
              : ''
          }
          confirmLabel="Delete Studio Note"
          destructive
          onCancel={() => setConfirmDeleteNote(null)}
          onConfirm={async () => {
            if (!confirmDeleteNote) return;
            const target = confirmDeleteNote;
            setConfirmDeleteNote(null);
            await onDeleteNote(target);
            setActiveNoteId(null);
            onNavigateRoute('notesStudio');
          }}
        />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // STUDIO LANDING HUB (All Notes, Drafts, Recent Production, Templates)
  // ---------------------------------------------------------------------------
  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigateRoute('home') },
          { label: 'Notes Studio' },
        ]}
        onBack={onBack}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            Notes Studio
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1">
            Write and format study notes manually or from sources, design A4 layouts with Assamese &amp; math support, and export crisp PDF &amp; DOCX sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleCreateWithTemplate('classic_academic', true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-[#FF6A00]" />
            Generate with AI
          </button>
          <button
            type="button"
            onClick={() => handleCreateWithTemplate('classic_academic', false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            New Blank Note
          </button>
        </div>
      </div>

      {/* Active / Ready / Failed Background AI Generation Banner in Studio Hub */}
      {(() => {
        const activeOrReadyJob =
          studioGenerationJobs.find((j) => j.status === 'running') ??
          studioGenerationJobs.find((j) => j.status === 'completed' && j.readyUnread && j.resultNoteId) ??
          studioGenerationJobs.find((j) => j.status === 'failed');
        if (!activeOrReadyJob) return null;
        const stepLabel =
          GENERATION_STEP_META.find((m) => m.key === activeOrReadyJob.currentStep)?.label ??
          activeOrReadyJob.currentStep;
        return (
          <div
            className={`rounded-2xl p-4 border-2 flex flex-wrap items-center justify-between gap-3 ${
              activeOrReadyJob.status === 'failed'
                ? 'border-[#FF6A00] bg-[#292723] text-[#F5F0E6]'
                : activeOrReadyJob.status === 'completed'
                ? 'border-[#0F766E] bg-[#0F766E]/10'
                : 'border-[#FF6A00]/70 bg-[#FCF9F4] dark:bg-[#191815]'
            }`}
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-[14px] font-semibold flex items-center gap-2">
                {activeOrReadyJob.status === 'running' && (
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FF6A00] opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FF6A00]" />
                  </span>
                )}
                {activeOrReadyJob.status === 'running'
                  ? `Generating notes (${stepLabel})…`
                  : activeOrReadyJob.status === 'completed'
                  ? `Notes ready: ${activeOrReadyJob.suggestedTitle || activeOrReadyJob.subjectName}`
                  : `Generation failed at "${stepLabel}"`}
              </p>
              <p
                className={`text-[12px] truncate ${
                  activeOrReadyJob.status === 'failed'
                    ? 'text-[#D6CEC0]'
                    : 'text-[#665F54] dark:text-[#A9A193]'
                }`}
              >
                {activeOrReadyJob.status === 'failed'
                  ? activeOrReadyJob.errorMessage
                  : activeOrReadyJob.steps?.[activeOrReadyJob.currentStep]?.detail ||
                    `${activeOrReadyJob.subjectName}${activeOrReadyJob.chapterTitle ? ` · ${activeOrReadyJob.chapterTitle}` : ''}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activeOrReadyJob.status === 'running' && (
                <>
                  {activeOrReadyJob.targetNoteId && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveNoteId(activeOrReadyJob.targetNoteId!);
                        setAiOpen(true);
                      }}
                      className="px-3 py-1.5 text-[12px] font-semibold rounded-lg bg-[#FF6A00] text-[#292723]"
                    >
                      View Live Steps
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onCancelGenerationJob(activeOrReadyJob.id)}
                    className="px-3 py-1.5 text-[12px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27]"
                  >
                    Cancel
                  </button>
                </>
              )}
              {activeOrReadyJob.status === 'failed' && (
                <button
                  type="button"
                  onClick={() => onRetryGenerationJob(activeOrReadyJob.id)}
                  className="px-3 py-1.5 text-[12px] font-semibold rounded-lg bg-[#FF6A00] text-[#292723]"
                >
                  Retry Failed Step
                </button>
              )}
              {activeOrReadyJob.status === 'completed' && activeOrReadyJob.resultNoteId && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenGeneratedDraft(activeOrReadyJob.id, activeOrReadyJob.resultNoteId!)
                  }
                  className="px-3.5 py-1.5 text-[12px] font-semibold rounded-lg bg-[#0F766E] text-[#FCF9F4]"
                >
                  Open Draft
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Live Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Studio Documents', val: activeStudioNotes.length, tab: 'all' as HubTab },
          { label: 'Active Drafts', val: draftCount, tab: 'drafts' as HubTab },
          { label: 'Saved / Finalized', val: finalCount, tab: 'recent' as HubTab },
          { label: 'Saved to Library', val: linkedCount, tab: 'all' as HubTab },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => setHubTab(card.tab)}
            className="text-left rounded-2xl p-4 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] transition-colors"
          >
            <p className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193]">{card.label}</p>
            <p className="font-display text-[26px] font-bold tabular-nums mt-1">{card.val}</p>
          </button>
        ))}
      </div>

      {/* Hub Navigation Tabs & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#DDD4C3] dark:border-[#2F2C27] pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All Notes (${activeStudioNotes.length})`, icon: FileText },
              { id: 'drafts', label: `Drafts (${draftCount})`, icon: PenTool },
              { id: 'recent', label: 'Recent Production', icon: Clock },
              { id: 'templates', label: `A4 Templates (${STUDIO_TEMPLATES.length})`, icon: LayoutTemplate },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = hubTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setHubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-semibold rounded-lg border transition-colors ${
                  active
                    ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                    : 'bg-[#FCF9F4] dark:bg-[#191815] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {hubTab !== 'templates' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#665F54] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search studio notes…"
                className="pl-8 pr-3 py-1.5 text-[13px] rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]"
              />
            </div>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-2.5 py-1.5 text-[13px] rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]"
            >
              <option value="all">All Subjects</option>
              {activeSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Templates Grid */}
      {hubTab === 'templates' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {STUDIO_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <h2 className="font-display text-[17px] font-bold">{tpl.name}</h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] leading-relaxed">
                  {tpl.description}
                </p>
                <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums pt-1">
                  {tpl.defaultDesign.fontFamily} · {tpl.defaultDesign.fontSizePt}pt ·{' '}
                  {tpl.defaultDesign.marginMm}mm margins
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleCreateWithTemplate(tpl.id, false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Start Blank
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateWithTemplate(tpl.id, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#FF6A00]" />
                  With AI Sources
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : visibleHubNotes.length === 0 ? (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
          <BookOpen className="w-7 h-7 text-[#FF6A00] mx-auto" />
          <h2 className="font-display text-[18px] font-bold">
            {hubTab === 'drafts' ? 'No active Studio drafts' : 'Create your first Notes Studio document'}
          </h2>
          <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] max-w-lg mx-auto">
            Draft clean chapter notes, equations, comparison tables, and Assamese-script handouts from scratch or from uploaded PDFs, DOCX, images, and links.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleCreateWithTemplate('classic_academic', false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
            >
              <Plus className="w-4 h-4" />
              New Blank Note
            </button>
            <button
              type="button"
              onClick={() => setHubTab('templates')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-medium border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
            >
              <LayoutTemplate className="w-4 h-4" />
              Browse A4 Templates
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleHubNotes.map((note) => {
            const subj = subjectMap.get(note.subjectId);
            const ch = note.chapterId ? chapterMap.get(note.chapterId) : undefined;
            const tplName = STUDIO_TEMPLATES.find((t) => t.id === note.templateId)?.name ?? note.templateId;
            return (
              <div
                key={note.id}
                className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-2xl p-5 flex flex-col justify-between gap-3 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                    <span className="truncate flex items-center gap-1.5">
                      {subj && (
                        <span
                          className="w-2 h-2 rounded-sm shrink-0"
                          style={{ backgroundColor: subj.color }}
                        />
                      )}
                      {subj?.name ?? 'Subject'}
                      {ch ? ` · ${ch.title}` : ''}
                    </span>
                    <span className="shrink-0 font-semibold text-[#FF6A00]">
                      {note.status === 'final' ? 'Final' : 'Draft'} · v{note.version}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveNoteId(note.id);
                      onNavigateRoute('notesStudio', { noteId: note.id });
                    }}
                    className="font-display text-[17px] font-bold text-left hover:text-[#FF6A00] truncate block w-full"
                  >
                    {note.title}
                  </button>

                  <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] line-clamp-2">
                    {note.content.replace(/[#>*$`_-]/g, ' ').trim().slice(0, 140) || 'Empty note draft'}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                  <span>
                    {tplName} · {note.language}
                    {note.linkedResourceId ? ' · In Library' : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveNoteId(note.id);
                        onNavigateRoute('notesStudio', { noteId: note.id });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 font-semibold bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723] rounded-lg"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Open Studio
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteNote(note)}
                      aria-label={`Delete ${note.title}`}
                      className="p-1 text-[#665F54] hover:text-[#FF6A00]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteNote)}
        title="Delete Studio note?"
        description={
          confirmDeleteNote
            ? `Permanently delete "${confirmDeleteNote.title}" and its Studio snapshots?`
            : ''
        }
        confirmLabel="Delete Studio Note"
        destructive
        onCancel={() => setConfirmDeleteNote(null)}
        onConfirm={async () => {
          if (!confirmDeleteNote) return;
          const target = confirmDeleteNote;
          setConfirmDeleteNote(null);
          await onDeleteNote(target);
        }}
      />
    </div>
  );
}
