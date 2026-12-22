import { useState } from 'react';
import { History, RotateCcw, Save, X } from 'lucide-react';
import type { StudioNoteRecord, StudioNoteVersion } from '../types/notesStudio';
import { ConfirmDialog } from './ConfirmDialog';

interface StudioVersionsDrawerProps {
  open: boolean;
  note: StudioNoteRecord | null;
  versions: StudioNoteVersion[];
  onClose: () => void;
  onSaveSnapshot: (versionNote: string) => Promise<void>;
  onRestoreVersion: (snapshot: StudioNoteVersion) => Promise<void>;
}

export function StudioVersionsDrawer({
  open,
  note,
  versions,
  onClose,
  onSaveSnapshot,
  onRestoreVersion,
}: StudioVersionsDrawerProps) {
  const [versionNote, setVersionNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState<StudioNoteVersion | null>(null);

  if (!open || !note) return null;

  const sortedVersions = [...versions].sort((a, b) => b.version - a.version);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSnapshot(versionNote.trim() || `Manual snapshot of v${note.version}`);
      setVersionNote('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Version history">
      <div className="fixed inset-0 bg-[#10100E]/60 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg h-full bg-[#FCF9F4] dark:bg-[#191815] border-l border-[#DDD4C3] dark:border-[#2F2C27] flex flex-col">
        <div className="px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-5 h-5 text-[#FF6A00] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-[18px] font-bold truncate">Version History</h2>
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                Current version: v{note.version} · Snapshots never overwrite earlier saves
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <form onSubmit={handleSave} className="bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl p-4 space-y-3">
            <label className="block text-[13px] font-semibold">
              Save new immutable snapshot (archives v{note.version} → opens v{note.version + 1})
            </label>
            <input
              type="text"
              maxLength={200}
              value={versionNote}
              onChange={(e) => setVersionNote(e.target.value)}
              placeholder="e.g. Added Assamese definitions and formula table"
              className="w-full px-3 py-2 text-[14px] rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-lg disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving Snapshot…' : 'Save Snapshot'}
            </button>
          </form>

          <div className="space-y-2.5">
            <h3 className="text-[13px] font-semibold uppercase tracking-wider text-[#665F54] dark:text-[#A9A193]">
              Saved Snapshots ({sortedVersions.length})
            </h3>
            {sortedVersions.length === 0 ? (
              <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] py-4">
                No previous snapshots yet. Click “Save Snapshot” above to archive your current draft before major edits.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {sortedVersions.map((ver) => (
                  <li
                    key={ver.id}
                    className="p-4 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[14px] truncate tabular-nums">
                          v{ver.version} · {ver.title}
                        </p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                          {ver.createdAt?.toDate ? ver.createdAt.toDate().toLocaleString() : 'Saved'}
                          {ver.aiProvider && ver.aiProvider !== 'none' ? ` · AI: ${ver.aiProvider}` : ''}
                        </p>
                        {ver.note && (
                          <p className="text-[12px] text-[#292723] dark:text-[#F5F0E6] mt-1">
                            {ver.note}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmRestore(ver)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-semibold border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-lg shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-[#FF6A00]" />
                        Restore
                      </button>
                    </div>
                    <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] line-clamp-2 font-mono">
                      {ver.content.slice(0, 180)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmRestore)}
        title={confirmRestore ? `Restore v${confirmRestore.version} as latest?` : ''}
        description="Your current content will be saved first as a new snapshot before restoring the selected version, so nothing is lost."
        confirmLabel="Restore Snapshot"
        onCancel={() => setConfirmRestore(null)}
        onConfirm={async () => {
          if (!confirmRestore) return;
          const target = confirmRestore;
          setConfirmRestore(null);
          await onRestoreVersion(target);
        }}
      />
    </div>
  );
}
