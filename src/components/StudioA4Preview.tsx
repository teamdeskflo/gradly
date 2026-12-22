import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileDown,
  Printer,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import {
  STUDIO_FONT_OPTIONS,
  STUDIO_TEMPLATES,
  type StudioDesignConfig,
  type StudioFontFamily,
  type StudioTemplateId,
} from '../types/notesStudio';
import {
  paginateBlocksForA4,
  parseMarkdownToBlocks,
  renderDisplayMathHtml,
  renderInlineRichHtml,
} from '../lib/studioBlocks';

interface StudioA4PreviewProps {
  title: string;
  subjectName?: string;
  chapterTitle?: string;
  templateId: StudioTemplateId;
  design: StudioDesignConfig;
  content: string;
  onSelectTemplate: (templateId: StudioTemplateId, applyDefaults: boolean) => void;
  onChangeDesign: (next: StudioDesignConfig) => void;
  onExportPdf: () => Promise<void>;
  onExportDocx: () => Promise<void>;
  exportingPdf: boolean;
  exportingDocx: boolean;
}

function resolveCssFont(font: StudioFontFamily): string {
  switch (font) {
    case 'Noto Serif':
      return '"Noto Serif", "Noto Serif Bengali", Georgia, serif';
    case 'Noto Sans Bengali':
      return '"Noto Sans Bengali", "Noto Sans", sans-serif';
    case 'Noto Serif Bengali':
      return '"Noto Serif Bengali", "Noto Serif", serif';
    case 'Figtree':
      return '"Figtree", "Noto Sans Bengali", "Noto Sans", sans-serif';
    case 'Outfit':
      return '"Outfit", "Noto Sans Bengali", "Noto Sans", sans-serif';
    default:
      return '"Noto Sans", "Noto Sans Bengali", sans-serif';
  }
}

export function StudioA4Preview({
  title,
  subjectName,
  chapterTitle,
  templateId,
  design,
  content,
  onSelectTemplate,
  onChangeDesign,
  onExportPdf,
  onExportDocx,
  exportingPdf,
  exportingDocx,
}: StudioA4PreviewProps) {
  const [showControls, setShowControls] = useState(true);
  const [applyDefaultsOnSwitch, setApplyDefaultsOnSwitch] = useState(true);

  const blocks = useMemo(() => parseMarkdownToBlocks(content), [content]);
  const pages = useMemo(
    () =>
      paginateBlocksForA4(
        blocks,
        design.fontSizePt,
        design.marginMm,
        design.lineSpacing
      ),
    [blocks, design.fontSizePt, design.marginMm, design.lineSpacing]
  );

  const handlePrintIframe = () => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const previewEl = document.getElementById('gradly-a4-print-root');
    const doc = iframe.contentWindow?.document;
    if (!doc || !previewEl) {
      iframe.remove();
      return;
    }

    const katexStyles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((el) => el.outerHTML)
      .join('\n');

    doc.open();
    doc.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${(title || 'Gradly Study Notes').replace(/</g, '&lt;')}</title>
${katexStyles}
<style>
  @page { size: A4; margin: ${design.marginMm}mm; }
  body { background: #fff !important; color: #292723 !important; margin: 0; padding: 0; font-family: ${resolveCssFont(design.fontFamily)}; }
  .print-sheet { break-after: page; page-break-after: always; box-shadow: none !important; border: none !important; width: 100% !important; min-height: auto !important; padding: 0 !important; margin: 0 !important; }
  .print-sheet:last-child { break-after: auto; page-break-after: auto; }
</style>
</head>
<body>${previewEl.innerHTML}</body>
</html>`);
    doc.close();
    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(() => iframe.remove(), 1200);
    }, 350);
  };

  const cssFont = resolveCssFont(design.fontFamily);
  const accentColor = design.inkFriendly ? '#292723' : '#FF6A00';
  const marginPctX = Math.round((design.marginMm / 210) * 1000) / 10;
  const marginPctY = Math.round((design.marginMm / 297) * 1000) / 10;

  return (
    <div className="space-y-4">
      {/* Export & Design Toolbar */}
      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#FF6A00]" />
            <span className="font-display text-[15px] font-semibold">
              A4 Design &amp; Export ({pages.length} page{pages.length === 1 ? '' : 's'})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowControls((v) => !v)}
              className="px-3 py-1.5 text-[13px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              {showControls ? 'Hide Controls' : 'Design Controls'}
            </button>
            <button
              type="button"
              onClick={handlePrintIframe}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print A4
            </button>
            <button
              type="button"
              onClick={onExportDocx}
              disabled={exportingDocx}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold rounded-lg bg-[#292723] text-[#F5F0E6] dark:bg-[#24221E] dark:border dark:border-[#DDD4C3]/30 hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              {exportingDocx ? 'Exporting DOCX…' : 'Export DOCX'}
            </button>
            <button
              type="button"
              onClick={onExportPdf}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-semibold rounded-lg bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingPdf ? 'Generating PDF…' : 'Export Real PDF'}
            </button>
          </div>
        </div>

        {showControls && (
          <div className="pt-3 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] space-y-4">
            {/* A4 Templates */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
                  A4 Template Preset
                </span>
                <label className="inline-flex items-center gap-1.5 text-[12px] text-[#665F54] dark:text-[#A9A193] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyDefaultsOnSwitch}
                    onChange={(e) => setApplyDefaultsOnSwitch(e.target.checked)}
                    className="accent-[#FF6A00]"
                  />
                  Apply template typography &amp; margins
                </label>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {STUDIO_TEMPLATES.map((tpl) => {
                  const active = tpl.id === templateId;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => onSelectTemplate(tpl.id, applyDefaultsOnSwitch)}
                      className={`p-2.5 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-[#FF6A00] bg-[#FF6A00]/10'
                          : 'border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E] hover:border-[#FF6A00]'
                      }`}
                    >
                      <p className="text-[13px] font-semibold truncate">{tpl.name}</p>
                      <p className="text-[11px] text-[#665F54] dark:text-[#A9A193] line-clamp-1 mt-0.5">
                        {tpl.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Typography & Page Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Font family (Latin &amp; Assamese অসমীয়া)
                </label>
                <select
                  value={design.fontFamily}
                  onChange={(e) =>
                    onChangeDesign({ ...design, fontFamily: e.target.value as StudioFontFamily })
                  }
                  className="w-full px-3 py-1.5 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                >
                  {STUDIO_FONT_OPTIONS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Font size ({design.fontSizePt}pt)
                </label>
                <input
                  type="range"
                  min={8.5}
                  max={16}
                  step={0.5}
                  value={design.fontSizePt}
                  onChange={(e) =>
                    onChangeDesign({ ...design, fontSizePt: Number(e.target.value) })
                  }
                  className="w-full accent-[#FF6A00]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  A4 Margins ({design.marginMm}mm)
                </label>
                <input
                  type="range"
                  min={8}
                  max={30}
                  step={1}
                  value={design.marginMm}
                  onChange={(e) =>
                    onChangeDesign({ ...design, marginMm: Number(e.target.value) })
                  }
                  className="w-full accent-[#FF6A00]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Line spacing ({design.lineSpacing.toFixed(2)})
                </label>
                <input
                  type="range"
                  min={1.1}
                  max={2.2}
                  step={0.05}
                  value={design.lineSpacing}
                  onChange={(e) =>
                    onChangeDesign({ ...design, lineSpacing: Number(e.target.value) })
                  }
                  className="w-full accent-[#FF6A00]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Running Header Text
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={design.headerText}
                  onChange={(e) => onChangeDesign({ ...design, headerText: e.target.value })}
                  placeholder="Optional page header"
                  className="w-full px-2.5 py-1.5 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Running Footer Text
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={design.footerText}
                  onChange={(e) => onChangeDesign({ ...design, footerText: e.target.value })}
                  placeholder="Gradly Study Notes"
                  className="w-full px-2.5 py-1.5 text-[13px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-[13px]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.showPageNumbers}
                  onChange={(e) =>
                    onChangeDesign({ ...design, showPageNumbers: e.target.checked })
                  }
                  className="accent-[#FF6A00]"
                />
                Show page numbers (Page X of Y)
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.showSubjectHeader}
                  onChange={(e) =>
                    onChangeDesign({ ...design, showSubjectHeader: e.target.checked })
                  }
                  className="accent-[#FF6A00]"
                />
                Show subject/chapter header
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.inkFriendly}
                  onChange={(e) =>
                    onChangeDesign({ ...design, inkFriendly: e.target.checked })
                  }
                  className="accent-[#FF6A00]"
                />
                Ink-friendly monochrome print
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Live Paginated A4 Sheets */}
      <div
        id="gradly-a4-print-root"
        className="space-y-6 bg-[#EAE2D3]/60 dark:bg-[#10100E] p-4 sm:p-6 rounded-2xl border border-[#DDD4C3] dark:border-[#2F2C27] overflow-x-auto"
      >
        {pages.map((pageBlocks, pageIdx) => (
          <article
            key={pageIdx}
            style={{
              fontFamily: cssFont,
              fontSize: `${design.fontSizePt}pt`,
              lineHeight: design.lineSpacing,
              paddingLeft: `${marginPctX}%`,
              paddingRight: `${marginPctX}%`,
              paddingTop: `${marginPctY}%`,
              paddingBottom: `${marginPctY}%`,
            }}
            className="print-sheet mx-auto w-full max-w-[794px] aspect-[210/297] bg-white text-[#292723] border border-[#DDD4C3] shadow-sm flex flex-col justify-between box-border overflow-hidden"
          >
            <div>
              {/* Optional Running Header */}
              {design.headerText && (
                <div className="text-[8.5pt] text-[#665F54] pb-2 mb-3 border-b border-[#EAE2D3]">
                  {design.headerText}
                </div>
              )}

              {/* First Page Title Banner */}
              {pageIdx === 0 && (
                <header className="mb-4 pb-2.5" style={{ borderBottom: `2px solid ${accentColor}` }}>
                  {design.showSubjectHeader && (subjectName || chapterTitle) && (
                    <p
                      className="text-[9pt] font-bold uppercase tracking-wider mb-1"
                      style={{ color: accentColor }}
                    >
                      {[subjectName, chapterTitle].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <h1 className="font-bold leading-tight text-[#292723]" style={{ fontSize: `${design.fontSizePt + 7}pt` }}>
                    {title || 'Untitled Study Note'}
                  </h1>
                </header>
              )}

              {/* Blocks */}
              <div className="space-y-2.5">
                {pageBlocks.map((block) => {
                  if (block.type === 'heading1') {
                    return (
                      <h1
                        key={block.id}
                        className="font-bold pt-2 text-[#292723]"
                        style={{ fontSize: `${design.fontSizePt + 4.5}pt` }}
                        dangerouslySetInnerHTML={{ __html: renderInlineRichHtml(block.text) }}
                      />
                    );
                  }
                  if (block.type === 'heading2') {
                    return (
                      <h2
                        key={block.id}
                        className="font-bold pt-1.5 text-[#292723]"
                        style={{ fontSize: `${design.fontSizePt + 2.5}pt` }}
                        dangerouslySetInnerHTML={{ __html: renderInlineRichHtml(block.text) }}
                      />
                    );
                  }
                  if (block.type === 'heading3') {
                    return (
                      <h3
                        key={block.id}
                        className="font-semibold pt-1 text-[#292723]"
                        style={{ fontSize: `${design.fontSizePt + 1}pt` }}
                        dangerouslySetInnerHTML={{ __html: renderInlineRichHtml(block.text) }}
                      />
                    );
                  }
                  if (block.type === 'paragraph') {
                    return (
                      <p
                        key={block.id}
                        className="text-[#292723]"
                        dangerouslySetInnerHTML={{ __html: renderInlineRichHtml(block.text) }}
                      />
                    );
                  }
                  if (block.type === 'bulletList') {
                    return (
                      <ul key={block.id} className="list-disc pl-5 space-y-1">
                        {(block.items ?? []).map((item, i) => (
                          <li
                            key={i}
                            dangerouslySetInnerHTML={{ __html: renderInlineRichHtml(item) }}
                          />
                        ))}
                      </ul>
                    );
                  }
                  if (block.type === 'orderedList') {
                    return (
                      <ol key={block.id} className="list-decimal pl-5 space-y-1">
                        {(block.items ?? []).map((item, i) => (
                          <li
                            key={i}
                            dangerouslySetInnerHTML={{ __html: renderInlineRichHtml(item) }}
                          />
                        ))}
                      </ol>
                    );
                  }
                  if (block.type === 'checklist') {
                    return (
                      <ul key={block.id} className="space-y-1 pl-1">
                        {(block.checklist ?? []).map((item, i) => (
                          <li key={i} className="flex items-start gap-2">
                            {item.checked ? (
                              <CheckSquare className="w-3.5 h-3.5 mt-1 shrink-0" style={{ color: accentColor }} />
                            ) : (
                              <Square className="w-3.5 h-3.5 mt-1 shrink-0 text-[#665F54]" />
                            )}
                            <span dangerouslySetInnerHTML={{ __html: renderInlineRichHtml(item.text) }} />
                          </li>
                        ))}
                      </ul>
                    );
                  }
                  if (block.type === 'table' && block.rows) {
                    return (
                      <div key={block.id} className="overflow-x-auto my-2">
                        <table className="w-full border-collapse text-[0.92em]">
                          <thead>
                            <tr>
                              {block.rows[0].map((cell, ci) => (
                                <th
                                  key={ci}
                                  className="border border-[#CFC5B4] px-2 py-1 text-left font-bold"
                                  style={{ backgroundColor: design.inkFriendly ? '#F0F0F0' : '#EAE2D3' }}
                                  dangerouslySetInnerHTML={{ __html: renderInlineRichHtml(cell) }}
                                />
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {block.rows.slice(1).map((row, ri) => (
                              <tr key={ri}>
                                {row.map((cell, ci) => (
                                  <td
                                    key={ci}
                                    className="border border-[#CFC5B4] px-2 py-1 align-top"
                                    dangerouslySetInnerHTML={{ __html: renderInlineRichHtml(cell) }}
                                  />
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }
                  if (block.type === 'equation') {
                    return (
                      <div
                        key={block.id}
                        className="my-2 px-3 py-2 rounded border border-[#DDD4C3] text-center overflow-x-auto"
                        style={{ backgroundColor: design.inkFriendly ? '#FFFFFF' : '#FAF6EE' }}
                        dangerouslySetInnerHTML={{ __html: renderDisplayMathHtml(block.text) }}
                      />
                    );
                  }
                  if (block.type === 'callout') {
                    const stripe = design.inkFriendly
                      ? '#292723'
                      : block.calloutTag === 'source'
                      ? '#0F766E'
                      : block.calloutTag === 'added'
                      ? '#FF6A00'
                      : '#665F54';
                    return (
                      <div
                        key={block.id}
                        className="my-2 px-3 py-2 rounded-r border border-[#DDD4C3]"
                        style={{
                          borderLeftWidth: '4px',
                          borderLeftColor: stripe,
                          backgroundColor: design.inkFriendly ? '#FFFFFF' : '#FAF6EE',
                        }}
                      >
                        {block.calloutTag && block.calloutTag !== 'note' && (
                          <p className="text-[0.8em] font-bold uppercase tracking-wide mb-0.5" style={{ color: stripe }}>
                            {block.calloutTag === 'source' ? 'Source-Supported' : 'Added Explanation'}
                          </p>
                        )}
                        <div
                          className="text-[0.95em]"
                          dangerouslySetInnerHTML={{ __html: renderInlineRichHtml(block.text) }}
                        />
                      </div>
                    );
                  }
                  if (block.type === 'image' && block.imageSrc) {
                    return (
                      <figure key={block.id} className="my-2 text-center">
                        <img
                          src={block.imageSrc}
                          alt={block.imageAlt || 'Diagram'}
                          className="max-h-52 mx-auto object-contain rounded border border-[#DDD4C3]"
                        />
                        {block.imageAlt && (
                          <figcaption className="text-[0.8em] text-[#665F54] mt-1">
                            {block.imageAlt}
                          </figcaption>
                        )}
                      </figure>
                    );
                  }
                  return null;
                })}
              </div>
            </div>

            {/* Page Footer */}
            {(design.footerText || design.showPageNumbers) && (
              <footer className="pt-2 mt-4 border-t border-[#EAE2D3] flex items-center justify-between text-[8.5pt] text-[#665F54] tabular-nums">
                <span>{design.footerText}</span>
                {design.showPageNumbers && (
                  <span>
                    Page {pageIdx + 1} of {pages.length}
                  </span>
                )}
              </footer>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
