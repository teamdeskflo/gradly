import { useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import type { ChapterDifficulty, ChapterPriority, Subject } from '../types/kmax';
import type { CsvChapterImportRow } from '../lib/firestoreService';

interface CsvImportModalProps {
  open: boolean;
  subjects: Subject[];
  defaultSubjectId?: string;
  onClose: () => void;
  onImport: (rows: CsvChapterImportRow[]) => Promise<{ imported: number; createdUnits: number }>;
}

const VALID_DIFFICULTIES = new Set<ChapterDifficulty>(['Easy', 'Medium', 'Hard']);
const VALID_PRIORITIES = new Set<ChapterPriority>(['Low', 'Normal', 'High', 'Critical']);

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const TEMPLATE_CSV = [
  'subject,unit,category,number,title,difficulty,priority,estimatedMinutes,targetDate,importance,tags,description',
  'Mathematics,Unit 1: Number Systems,,1,Real Numbers,Medium,High,120,2027-01-15,4,board;formulas,Euclid division lemma and prime factorization',
  'General Science,Chemistry,Chemistry,1,Chemical Reactions and Equations,Easy,Normal,90,,3,equations,Balancing equations and reaction types',
].join('\n');

export function CsvImportModal({
  open,
  subjects,
  defaultSubjectId,
  onClose,
  onImport,
}: CsvImportModalProps) {
  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const [fallbackSubjectId, setFallbackSubjectId] = useState(
    defaultSubjectId && defaultSubjectId !== 'all'
      ? defaultSubjectId
      : activeSubjects[0]?.id ?? ''
  );
  const [csvText, setCsvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => {
    const rawRows = parseCsvLines(csvText.trim());
    if (rawRows.length === 0) {
      return { validRows: [] as CsvChapterImportRow[], errors: [] as string[] };
    }

    const headerCells = rawRows[0].map(normalizeHeader);
    const hasHeader =
      headerCells.includes('title') ||
      headerCells.includes('chaptertitle') ||
      headerCells.includes('chapter');

    const dataRows = hasHeader ? rawRows.slice(1) : rawRows;
    const findCol = (names: string[]) => headerCells.findIndex((h) => names.includes(h));

    const col = hasHeader
      ? {
          subject: findCol(['subject', 'subjectname', 'subjectcode']),
          unit: findCol(['unit', 'section', 'unitname', 'sectionname']),
          category: findCol(['category', 'subsubject', 'branch']),
          number: findCol(['number', 'no', 'num', 'chapternumber', 'chapterno']),
          title: findCol(['title', 'chaptertitle', 'chapter', 'name']),
          difficulty: findCol(['difficulty', 'level']),
          priority: findCol(['priority']),
          estimatedMinutes: findCol(['estimatedminutes', 'minutes', 'estmins', 'estminutes']),
          targetDate: findCol(['targetdate', 'duedate', 'date']),
          importance: findCol(['importance', 'weightage']),
          tags: findCol(['tags', 'tag']),
          description: findCol(['description', 'summary', 'notes']),
        }
      : {
          subject: -1,
          unit: -1,
          category: -1,
          number: 0,
          title: 1,
          difficulty: -1,
          priority: -1,
          estimatedMinutes: -1,
          targetDate: -1,
          importance: -1,
          tags: -1,
          description: -1,
        };

    const fallbackSubject =
      activeSubjects.find((s) => s.id === fallbackSubjectId) ?? activeSubjects[0];

    const validRows: CsvChapterImportRow[] = [];
    const errors: string[] = [];

    dataRows.forEach((cells, idx) => {
      const lineNum = hasHeader ? idx + 2 : idx + 1;
      const rawTitle = col.title >= 0 ? (cells[col.title] ?? '').trim() : (cells[0] ?? '').trim();
      if (!rawTitle) {
        errors.push(`Row ${lineNum}: Missing chapter title.`);
        return;
      }

      const rawSubject = col.subject >= 0 ? (cells[col.subject] ?? '').trim() : '';
      let matchedSubject = fallbackSubject;
      if (rawSubject) {
        const found = activeSubjects.find(
          (s) =>
            s.name.toLowerCase() === rawSubject.toLowerCase() ||
            (s.shortCode ?? '').toLowerCase() === rawSubject.toLowerCase()
        );
        if (!found) {
          errors.push(`Row ${lineNum}: Subject "${rawSubject}" not found in workspace.`);
          return;
        }
        matchedSubject = found;
      }

      if (!matchedSubject) {
        errors.push(`Row ${lineNum}: No subject selected.`);
        return;
      }

      const rawDiff = col.difficulty >= 0 ? (cells[col.difficulty] ?? '').trim() : '';
      const diffTitle = rawDiff
        ? (rawDiff.charAt(0).toUpperCase() + rawDiff.slice(1).toLowerCase()) as ChapterDifficulty
        : 'Medium';
      const difficulty: ChapterDifficulty = VALID_DIFFICULTIES.has(diffTitle) ? diffTitle : 'Medium';

      const rawPrio = col.priority >= 0 ? (cells[col.priority] ?? '').trim() : '';
      const prioTitle = rawPrio
        ? (rawPrio.charAt(0).toUpperCase() + rawPrio.slice(1).toLowerCase()) as ChapterPriority
        : 'Normal';
      const priority: ChapterPriority = VALID_PRIORITIES.has(prioTitle) ? prioTitle : 'Normal';

      const rawMins = col.estimatedMinutes >= 0 ? Number(cells[col.estimatedMinutes]) : 0;
      const estimatedMinutes =
        Number.isFinite(rawMins) && rawMins >= 0 && rawMins <= 10000 ? Math.round(rawMins) : 0;

      const rawImp = col.importance >= 0 ? Number(cells[col.importance]) : 3;
      const importance =
        Number.isFinite(rawImp) && rawImp >= 1 && rawImp <= 5 ? Math.round(rawImp) : 3;

      const rawTags = col.tags >= 0 ? (cells[col.tags] ?? '') : '';
      const tags = rawTags
        .split(/[;|]/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 15);

      const rawDate = col.targetDate >= 0 ? (cells[col.targetDate] ?? '').trim() : '';
      const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';

      validRows.push({
        subjectName: matchedSubject.name,
        subjectId: matchedSubject.id,
        unitName: col.unit >= 0 ? (cells[col.unit] ?? '').trim() : '',
        category: col.category >= 0 ? (cells[col.category] ?? '').trim() : '',
        number: col.number >= 0 ? (cells[col.number] ?? '').trim() : '',
        title: rawTitle,
        difficulty,
        priority,
        estimatedMinutes,
        targetDate,
        importance,
        tags,
        description: col.description >= 0 ? (cells[col.description] ?? '').trim() : '',
      });
    });

    return { validRows, errors };
  }, [csvText, activeSubjects, fallbackSubjectId]);

  if (!open) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setError('CSV file must be under 1 MB.');
      return;
    }
    setError(null);
    const text = await file.text();
    setCsvText(text);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([TEMPLATE_CSV], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gradly-chapters-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async () => {
    if (parsed.validRows.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await onImport(parsed.validRows);
      setCsvText('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import CSV rows.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[#FF6A00]" />
            <h2
              id="csv-import-title"
              className="font-display text-[20px] font-semibold text-[#292723] dark:text-[#F5F0E6]"
            >
              Import Chapters from CSV
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close CSV import"
            className="p-1.5 text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6] rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="px-4 py-3 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-xl">
              {error}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="flex-1 min-w-0">
              <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                Default subject (used if CSV has no subject column)
              </label>
              <select
                value={fallbackSubjectId}
                onChange={(e) => setFallbackSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
              >
                {activeSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] text-[#292723] dark:text-[#F5F0E6] rounded-xl hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27]"
              >
                <Download className="w-3.5 h-3.5" />
                Template CSV
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium bg-[#292723] dark:bg-[#F5F0E6] text-[#F5F0E6] dark:text-[#292723] rounded-xl"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload File
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFile}
                className="hidden"
              />
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
              Paste CSV content (columns: subject, unit, category, number, title, difficulty, priority, estimatedMinutes, targetDate, importance, tags, description)
            </label>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={TEMPLATE_CSV}
              className="w-full px-3.5 py-2.5 text-[13px] font-mono bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
            />
          </div>

          {parsed.errors.length > 0 && (
            <div className="p-4 rounded-xl bg-[#292723] text-[#F5F0E6] border border-[#FF6A00] space-y-1.5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#FF6A00]">
                <AlertCircle className="w-4 h-4" />
                <span>{parsed.errors.length} row issue{parsed.errors.length === 1 ? '' : 's'} detected (skipped on import)</span>
              </div>
              <ul className="text-[13px] text-[#EAE2D3] space-y-0.5 max-h-28 overflow-y-auto pl-6 list-disc">
                {parsed.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {parsed.validRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                <CheckCircle2 className="w-4 h-4 text-[#FF6A00]" />
                <span>
                  Preview: {parsed.validRows.length} valid chapter{parsed.validRows.length === 1 ? '' : 's'} ready to import
                </span>
              </div>
              <div className="border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl overflow-x-auto max-h-56">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-[#EAE2D3] dark:bg-[#24221E] text-[#665F54] dark:text-[#A9A193] sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-medium">Subject</th>
                      <th className="px-3 py-2 font-medium">Unit</th>
                      <th className="px-3 py-2 font-medium">#</th>
                      <th className="px-3 py-2 font-medium">Title</th>
                      <th className="px-3 py-2 font-medium">Difficulty</th>
                      <th className="px-3 py-2 font-medium">Priority</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDD4C3]/60 dark:divide-[#2F2C27]">
                    {parsed.validRows.slice(0, 50).map((row, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 whitespace-nowrap">{row.subjectName}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-[#665F54] dark:text-[#A9A193]">
                          {row.unitName || '—'}
                        </td>
                        <td className="px-3 py-2 tabular-nums">{row.number || '—'}</td>
                        <td className="px-3 py-2 font-medium">{row.title}</td>
                        <td className="px-3 py-2">{row.difficulty}</td>
                        <td className="px-3 py-2">{row.priority}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {parsed.validRows.length > 50 && (
                  <p className="px-3 py-2 text-[13px] text-[#665F54] dark:text-[#A9A193] bg-[#F5F0E6] dark:bg-[#10100E]">
                    Showing first 50 of {parsed.validRows.length} rows.
                  </p>
                )}
              </div>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                Missing unit names will be created automatically under their matching subject. Existing chapters are never overwritten or deleted.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-[#DDD4C3] dark:border-[#2F2C27] shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={busy || parsed.validRows.length === 0}
            className="px-5 py-2 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl disabled:opacity-50"
          >
            {busy ? 'Importing…' : `Import ${parsed.validRows.length || ''} Chapter${parsed.validRows.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
