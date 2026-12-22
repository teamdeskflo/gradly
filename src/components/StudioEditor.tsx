import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  CheckSquare,
  Code,
  FileSpreadsheet,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Plus,
  Quote,
  Redo2,
  Search,
  Sigma,
  Trash2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import {
  nextBlockId,
  parseMarkdownToBlocks,
  renderDisplayMathHtml,
  serializeBlocksToMarkdown,
  type StudioBlock,
  type StudioBlockType,
} from '../lib/studioBlocks';

interface StudioEditorProps {
  value: string;
  onChange: (nextMarkdown: string) => void;
  title: string;
  onChangeTitle: (nextTitle: string) => void;
}

export function StudioEditor({
  value,
  onChange,
  title,
  onChangeTitle,
}: StudioEditorProps) {
  const [mode, setMode] = useState<'blocks' | 'markdown'>('blocks');
  const [blocks, setBlocks] = useState<StudioBlock[]>(() => parseMarkdownToBlocks(value));
  const lastSerializedRef = useRef<string>(value);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);

  // Undo / Redo stacks storing markdown strings
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  // Find inside document
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Sync external value changes (e.g. template apply, version restore, AI insert, note switch)
  useEffect(() => {
    if (value !== lastSerializedRef.current) {
      lastSerializedRef.current = value;
      setBlocks(parseMarkdownToBlocks(value));
    }
  }, [value]);

  const commitBlocks = (nextBlocks: StudioBlock[], recordHistory = true) => {
    const serialized = serializeBlocksToMarkdown(nextBlocks);
    if (recordHistory && serialized !== lastSerializedRef.current) {
      setUndoStack((prev) => [...prev.slice(-39), lastSerializedRef.current]);
      setRedoStack([]);
    }
    lastSerializedRef.current = serialized;
    setBlocks(nextBlocks);
    onChange(serialized);
  };

  const commitRawMarkdown = (nextRaw: string) => {
    if (nextRaw !== lastSerializedRef.current) {
      setUndoStack((prev) => [...prev.slice(-39), lastSerializedRef.current]);
      setRedoStack([]);
    }
    lastSerializedRef.current = nextRaw;
    setBlocks(parseMarkdownToBlocks(nextRaw));
    onChange(nextRaw);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r.slice(-39), lastSerializedRef.current]);
    lastSerializedRef.current = prev;
    setBlocks(parseMarkdownToBlocks(prev));
    onChange(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s.slice(-39), lastSerializedRef.current]);
    lastSerializedRef.current = next;
    setBlocks(parseMarkdownToBlocks(next));
    onChange(next);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 20);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const insertBlock = (type: StudioBlockType) => {
    const blank: StudioBlock = (() => {
      switch (type) {
        case 'heading1':
          return { id: nextBlockId(), type: 'heading1', text: 'New Main Heading' };
        case 'heading2':
          return { id: nextBlockId(), type: 'heading2', text: 'New Section Heading' };
        case 'heading3':
          return { id: nextBlockId(), type: 'heading3', text: 'New Subheading' };
        case 'bulletList':
          return { id: nextBlockId(), type: 'bulletList', text: '', items: ['Key point 1', 'Key point 2'] };
        case 'orderedList':
          return { id: nextBlockId(), type: 'orderedList', text: '', items: ['Step 1', 'Step 2'] };
        case 'checklist':
          return {
            id: nextBlockId(),
            type: 'checklist',
            text: '',
            checklist: [
              { text: 'Concept reviewed', checked: false },
              { text: 'Practice solved', checked: false },
            ],
          };
        case 'table':
          return {
            id: nextBlockId(),
            type: 'table',
            text: '',
            rows: [
              ['Concept', 'Formula / Rule', 'Note'],
              ['Item 1', '$a^2 + b^2 = c^2$', 'Right triangle'],
              ['Item 2', '$F = ma$', 'Newton second law'],
            ],
          };
        case 'equation':
          return { id: nextBlockId(), type: 'equation', text: 'E = mc^2' };
        case 'image':
          return { id: nextBlockId(), type: 'image', text: 'Study Diagram', imageAlt: 'Study Diagram', imageSrc: '' };
        case 'callout':
          return {
            id: nextBlockId(),
            type: 'callout',
            text: 'Key concept directly supported by textbook or syllabus.',
            calloutTag: 'source',
          };
        case 'pageBreak':
          return { id: nextBlockId(), type: 'pageBreak', text: '' };
        default:
          return { id: nextBlockId(), type: 'paragraph', text: '' };
      }
    })();

    const activeIdx = activeBlockId ? blocks.findIndex((b) => b.id === activeBlockId) : -1;
    const next = [...blocks];
    if (activeIdx >= 0) {
      next.splice(activeIdx + 1, 0, blank);
    } else {
      next.push(blank);
    }
    commitBlocks(next);
    setActiveBlockId(blank.id);
  };

  const wrapActiveTextToken = (prefix: string, suffix: string, sample: string) => {
    const targetId = activeBlockId || blocks.find((b) => ['paragraph', 'heading1', 'heading2', 'heading3', 'callout'].includes(b.type))?.id;
    if (!targetId) return;
    const next = blocks.map((b) => {
      if (b.id !== targetId) return b;
      return {
        ...b,
        text: `${b.text}${b.text && !b.text.endsWith(' ') ? ' ' : ''}${prefix}${sample}${suffix}`,
      };
    });
    commitBlocks(next);
  };

  const updateBlock = (id: string, patch: Partial<StudioBlock>) => {
    commitBlocks(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    commitBlocks(next);
  };

  const deleteBlock = (id: string) => {
    const next = blocks.filter((b) => b.id !== id);
    commitBlocks(next.length > 0 ? next : [{ id: nextBlockId(), type: 'paragraph', text: '' }]);
  };

  const handleImageFileUpload = (blockId: string, file: File) => {
    if (!file.type.startsWith('image/')) return;
    if (file.size > 1.5 * 1024 * 1024) {
      window.alert?.('Please keep embedded note images under 1.5 MB so sync & PDF export stay fast.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (dataUrl) {
        updateBlock(blockId, { imageSrc: dataUrl, imageAlt: file.name.replace(/\.[^.]+$/, '') });
      }
    };
    reader.readAsDataURL(file);
  };

  const matchIds = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return new Set<string>();
    const set = new Set<string>();
    for (const b of blocks) {
      const hay = [
        b.text,
        ...(b.items ?? []),
        ...(b.checklist ?? []).map((c) => c.text),
        ...(b.rows ?? []).flat(),
      ]
        .join(' ')
        .toLowerCase();
      if (hay.includes(q)) set.add(b.id);
    }
    return set;
  }, [blocks, searchTerm]);

  return (
    <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl flex flex-col overflow-hidden">
      {/* Note Title */}
      <div className="px-5 pt-4 pb-3 border-b border-[#DDD4C3] dark:border-[#2F2C27]">
        <input
          type="text"
          maxLength={160}
          value={title}
          onChange={(e) => onChangeTitle(e.target.value)}
          placeholder="Untitled Study Note"
          className="w-full font-display text-[22px] font-bold text-[#292723] dark:text-[#F5F0E6] bg-transparent focus:outline-none placeholder:text-[#665F54]/50"
        />
      </div>

      {/* Rich Editor Toolbar */}
      <div className="px-4 py-2.5 bg-[#F5F0E6] dark:bg-[#10100E] border-b border-[#DDD4C3] dark:border-[#2F2C27] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo"
            className="p-1.5 rounded-lg text-[#292723] dark:text-[#F5F0E6] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] disabled:opacity-30"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo"
            className="p-1.5 rounded-lg text-[#292723] dark:text-[#F5F0E6] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] disabled:opacity-30"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <span className="w-px h-5 bg-[#DDD4C3] dark:bg-[#2F2C27] mx-1" />

          {mode === 'blocks' && (
            <>
              <button type="button" onClick={() => insertBlock('heading1')} title="Heading 1" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Heading1 className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('heading2')} title="Heading 2" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Heading2 className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('heading3')} title="Heading 3" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Heading3 className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('paragraph')} title="Paragraph" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Pilcrow className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('bulletList')} title="Bullet list" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <List className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('orderedList')} title="Numbered list" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <ListOrdered className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('checklist')} title="Checklist" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <CheckSquare className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('table')} title="Insert Table" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <FileSpreadsheet className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('equation')} title="Insert Equation (LaTeX)" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Sigma className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('image')} title="Insert Image / Diagram" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <ImageIcon className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('callout')} title="Insert Callout (Source / Added)" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Quote className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => insertBlock('pageBreak')} title="Insert Page Break" className="px-2 py-1 text-[12px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] flex items-center gap-1 whitespace-nowrap">
                <Minus className="w-3.5 h-3.5" />
                Page Break
              </button>

              <span className="w-px h-5 bg-[#DDD4C3] dark:bg-[#2F2C27] mx-1" />
              <button type="button" onClick={() => wrapActiveTextToken('**', '**', 'bold text')} title="Append Bold" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => wrapActiveTextToken('*', '*', 'italic')} title="Append Italic" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => wrapActiveTextToken('__', '__', 'underlined')} title="Append Underline" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Underline className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => wrapActiveTextToken('==', '==', 'key point')} title="Append Highlight" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Highlighter className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => wrapActiveTextToken('$', '$', 'x^2 + y^2')} title="Append Inline Math" className="p-1.5 rounded-lg hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]">
                <Code className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((v) => !v);
              window.setTimeout(() => searchInputRef.current?.focus(), 20);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            Find
          </button>
          <div className="inline-flex rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] p-0.5 bg-[#FCF9F4] dark:bg-[#191815]">
            <button
              type="button"
              onClick={() => setMode('blocks')}
              className={`px-2.5 py-1 text-[12px] font-semibold rounded-md ${
                mode === 'blocks'
                  ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                  : 'text-[#665F54] dark:text-[#A9A193]'
              }`}
            >
              Visual
            </button>
            <button
              type="button"
              onClick={() => setMode('markdown')}
              className={`px-2.5 py-1 text-[12px] font-semibold rounded-md ${
                mode === 'markdown'
                  ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                  : 'text-[#665F54] dark:text-[#A9A193]'
              }`}
            >
              Markdown
            </button>
          </div>
        </div>
      </div>

      {/* Find bar */}
      {searchOpen && (
        <div className="px-4 py-2 bg-[#EAE2D3]/60 dark:bg-[#24221E] border-b border-[#DDD4C3] dark:border-[#2F2C27] flex items-center gap-2">
          <Search className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Find inside document…"
            className="flex-1 bg-transparent text-[14px] focus:outline-none text-[#292723] dark:text-[#F5F0E6]"
          />
          {searchTerm.trim() && (
            <span className="text-[12px] font-semibold tabular-nums text-[#FF6A00]">
              {matchIds.size} block{matchIds.size === 1 ? '' : 's'} matched
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchTerm('');
            }}
            className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Body */}
      {mode === 'markdown' ? (
        <div className="p-4">
          <textarea
            value={value}
            onChange={(e) => commitRawMarkdown(e.target.value)}
            rows={24}
            placeholder="# Chapter Heading&#10;&#10;Write Markdown, $inline math$, $$display equations$$, tables, or Assamese (অসমীয়া) text…"
            className="w-full p-4 rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] font-mono text-[13px] leading-relaxed text-[#292723] dark:text-[#F5F0E6] focus:outline-none focus:border-[#FF6A00]"
          />
        </div>
      ) : (
        <div className="p-4 space-y-3 max-h-[72vh] overflow-y-auto">
          {blocks.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193]">
                Start writing your notes or insert a heading, table, or equation block.
              </p>
              <button
                type="button"
                onClick={() => insertBlock('paragraph')}
                className="px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
              >
                Add First Paragraph
              </button>
            </div>
          ) : (
            blocks.map((block, idx) => {
              const isMatch = matchIds.has(block.id);
              const isFocused = activeBlockId === block.id;
              return (
                <div
                  key={block.id}
                  onClick={() => setActiveBlockId(block.id)}
                  className={`rounded-xl border p-3 transition-colors ${
                    isMatch
                      ? 'border-[#FF6A00] bg-[#FF6A00]/10'
                      : isFocused
                      ? 'border-[#FF6A00]/70 bg-[#F5F0E6]/60 dark:bg-[#10100E]/60'
                      : 'border-[#DDD4C3]/80 dark:border-[#2F2C27] bg-[#FCF9F4] dark:bg-[#191815]'
                  }`}
                >
                  {/* Block header */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
                      {block.type === 'callout'
                        ? block.calloutTag === 'source'
                          ? 'Source-Supported Callout'
                          : block.calloutTag === 'added'
                          ? 'Added Explanation Callout'
                          : 'Callout'
                        : block.type}
                    </span>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveBlock(idx, -1);
                        }}
                        title="Move up"
                        className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6] disabled:opacity-25"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === blocks.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveBlock(idx, 1);
                        }}
                        title="Move down"
                        className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6] disabled:opacity-25"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteBlock(block.id);
                        }}
                        title="Remove block"
                        className="p-1 text-[#665F54] hover:text-[#FF6A00]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Block Editor Controls */}
                  {(block.type === 'heading1' || block.type === 'heading2' || block.type === 'heading3') && (
                    <input
                      type="text"
                      value={block.text}
                      onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                      className={`w-full bg-transparent font-display font-bold focus:outline-none text-[#292723] dark:text-[#F5F0E6] ${
                        block.type === 'heading1'
                          ? 'text-[20px]'
                          : block.type === 'heading2'
                          ? 'text-[17px]'
                          : 'text-[15px]'
                      }`}
                    />
                  )}

                  {block.type === 'paragraph' && (
                    <textarea
                      rows={Math.max(2, Math.min(10, block.text.split('\n').length + 1))}
                      value={block.text}
                      onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                      placeholder="Write paragraph text (supports **bold**, *italic*, __underline__, ==highlight==, $inline math$, and Assamese অসমীয়া)…"
                      className="w-full bg-transparent text-[14px] leading-relaxed focus:outline-none text-[#292723] dark:text-[#F5F0E6] resize-y"
                    />
                  )}

                  {(block.type === 'bulletList' || block.type === 'orderedList') && (
                    <div className="space-y-1.5">
                      {(block.items ?? []).map((item, itemIdx) => (
                        <div key={itemIdx} className="flex items-center gap-2">
                          <span className="text-[13px] font-semibold text-[#FF6A00] w-5 text-right shrink-0 tabular-nums">
                            {block.type === 'orderedList' ? `${itemIdx + 1}.` : '•'}
                          </span>
                          <input
                            type="text"
                            value={item}
                            onChange={(e) => {
                              const nextItems = [...(block.items ?? [])];
                              nextItems[itemIdx] = e.target.value;
                              updateBlock(block.id, { items: nextItems });
                            }}
                            className="flex-1 px-2.5 py-1 text-[14px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextItems = (block.items ?? []).filter((_, i) => i !== itemIdx);
                              updateBlock(block.id, { items: nextItems.length ? nextItems : [''] });
                            }}
                            className="p-1 text-[#665F54] hover:text-[#FF6A00]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => updateBlock(block.id, { items: [...(block.items ?? []), ''] })}
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#FF6A00] hover:underline pt-1"
                      >
                        <Plus className="w-3 h-3" /> Add item
                      </button>
                    </div>
                  )}

                  {block.type === 'checklist' && (
                    <div className="space-y-1.5">
                      {(block.checklist ?? []).map((item, itemIdx) => (
                        <div key={itemIdx} className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={item.checked}
                            onChange={(e) => {
                              const nextList = [...(block.checklist ?? [])];
                              nextList[itemIdx] = { ...item, checked: e.target.checked };
                              updateBlock(block.id, { checklist: nextList });
                            }}
                            className="w-4 h-4 accent-[#FF6A00]"
                          />
                          <input
                            type="text"
                            value={item.text}
                            onChange={(e) => {
                              const nextList = [...(block.checklist ?? [])];
                              nextList[itemIdx] = { ...item, text: e.target.value };
                              updateBlock(block.id, { checklist: nextList });
                            }}
                            className="flex-1 px-2.5 py-1 text-[14px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextList = (block.checklist ?? []).filter((_, i) => i !== itemIdx);
                              updateBlock(block.id, {
                                checklist: nextList.length ? nextList : [{ text: '', checked: false }],
                              });
                            }}
                            className="p-1 text-[#665F54] hover:text-[#FF6A00]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, {
                            checklist: [...(block.checklist ?? []), { text: '', checked: false }],
                          })
                        }
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#FF6A00] hover:underline pt-1"
                      >
                        <Plus className="w-3 h-3" /> Add task item
                      </button>
                    </div>
                  )}

                  {block.type === 'table' && block.rows && (
                    <div className="space-y-2 overflow-x-auto">
                      <table className="w-full text-[13px] border-collapse">
                        <tbody>
                          {block.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="p-1 border border-[#DDD4C3] dark:border-[#2F2C27]">
                                  <input
                                    type="text"
                                    value={cell}
                                    onChange={(e) => {
                                      const nextRows = block.rows!.map((r) => [...r]);
                                      nextRows[rIdx][cIdx] = e.target.value;
                                      updateBlock(block.id, { rows: nextRows });
                                    }}
                                    className={`w-full px-2 py-1 bg-transparent focus:outline-none ${
                                      rIdx === 0 ? 'font-semibold' : ''
                                    }`}
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="flex flex-wrap gap-3 text-[12px] font-semibold">
                        <button
                          type="button"
                          onClick={() => {
                            const cols = block.rows![0]?.length ?? 2;
                            updateBlock(block.id, {
                              rows: [...block.rows!, Array.from({ length: cols }, () => '')],
                            });
                          }}
                          className="text-[#FF6A00] hover:underline"
                        >
                          + Row
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock(block.id, {
                              rows: block.rows!.map((r, ri) => [...r, ri === 0 ? 'Column' : '']),
                            })
                          }
                          className="text-[#FF6A00] hover:underline"
                        >
                          + Column
                        </button>
                        {block.rows.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateBlock(block.id, { rows: block.rows!.slice(0, -1) })
                            }
                            className="text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                          >
                            - Row
                          </button>
                        )}
                        {(block.rows[0]?.length ?? 0) > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateBlock(block.id, {
                                rows: block.rows!.map((r) => r.slice(0, -1)),
                              })
                            }
                            className="text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
                          >
                            - Column
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {block.type === 'equation' && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={block.text}
                        onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                        placeholder="LaTeX equation, e.g. x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
                        className="w-full px-3 py-2 rounded-lg font-mono text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                      />
                      <div
                        className="px-3 py-2 rounded-lg bg-[#EAE2D3]/40 dark:bg-[#10100E] text-center overflow-x-auto"
                        dangerouslySetInnerHTML={{ __html: renderDisplayMathHtml(block.text) }}
                      />
                    </div>
                  )}

                  {block.type === 'image' && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={block.imageAlt ?? ''}
                          onChange={(e) => updateBlock(block.id, { imageAlt: e.target.value, text: e.target.value })}
                          placeholder="Diagram caption / alt text"
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                        />
                        <label className="px-3 py-1.5 text-[12px] font-semibold bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723] rounded-lg cursor-pointer whitespace-nowrap">
                          Upload Image
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleImageFileUpload(block.id, f);
                            }}
                          />
                        </label>
                      </div>
                      <input
                        type="url"
                        value={block.imageSrc ?? ''}
                        onChange={(e) => updateBlock(block.id, { imageSrc: e.target.value })}
                        placeholder="Or paste HTTPS image URL…"
                        className="w-full px-2.5 py-1.5 text-[12px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                      />
                      {block.imageSrc && (
                        <img
                          src={block.imageSrc}
                          alt={block.imageAlt || 'Diagram'}
                          className="max-h-40 rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] object-contain"
                        />
                      )}
                    </div>
                  )}

                  {block.type === 'callout' && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(['source', 'added', 'note'] as const).map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => updateBlock(block.id, { calloutTag: tag })}
                            className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                              block.calloutTag === tag
                                ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                                : 'border-[#DDD4C3] dark:border-[#2F2C27] text-[#665F54]'
                            }`}
                          >
                            {tag === 'source'
                              ? 'Source-Supported'
                              : tag === 'added'
                              ? 'Added Explanation'
                              : 'Standard Note'}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={2}
                        value={block.text}
                        onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                        className="w-full bg-transparent text-[14px] leading-relaxed focus:outline-none text-[#292723] dark:text-[#F5F0E6]"
                      />
                    </div>
                  )}

                  {block.type === 'pageBreak' && (
                    <div className="py-1 flex items-center gap-3 text-[12px] font-semibold text-[#FF6A00]">
                      <div className="flex-1 border-t border-dashed border-[#FF6A00]" />
                      <span>Manual A4 Page Break</span>
                      <div className="flex-1 border-t border-dashed border-[#FF6A00]" />
                    </div>
                  )}
                </div>
              );
            })
          )}

          <div className="pt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => insertBlock('paragraph')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <Plus className="w-3.5 h-3.5" /> Paragraph
            </button>
            <button
              type="button"
              onClick={() => insertBlock('heading2')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <Plus className="w-3.5 h-3.5" /> Section
            </button>
            <button
              type="button"
              onClick={() => insertBlock('table')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <Plus className="w-3.5 h-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => insertBlock('equation')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <Plus className="w-3.5 h-3.5" /> Equation
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
