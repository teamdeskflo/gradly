import { useMemo, useState } from 'react';
import { ArrowRight, Plus, Search } from 'lucide-react';
import type { ActivityEvent, Chapter, Subject } from '../types/kmax';
import type { AppPageId, RouteQuery } from '../lib/router';
import { Breadcrumbs } from './Breadcrumbs';

interface ActivityViewProps {
  activities: ActivityEvent[];
  subjects: Subject[];
  chapters: Chapter[];
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onOpenQuickAdd: (tab: 'chapter' | 'subject') => void;
}

type EntityFilter = 'all' | ActivityEvent['entityType'];

export function ActivityView({
  activities,
  subjects,
  chapters,
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onOpenQuickAdd,
}: ActivityViewProps) {
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState<EntityFilter>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter((ev) => {
      if (entityFilter !== 'all' && ev.entityType !== entityFilter) return false;
      if (q) {
        return `${ev.action} ${ev.entityTitle} ${ev.entityType}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [activities, search, entityFilter]);

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Home', href: '#/', onClick: () => onNavigateRoute('home') },
          { label: 'Recent Activity' },
        ]}
        onBack={onBack}
      />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            Recent Activity
          </h1>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] mt-1 tabular-nums">
            Real history from your workspace actions ({activities.length} entries).
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenQuickAdd('chapter')}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          Add Chapter
        </button>
      </div>

      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[#665F54] dark:text-[#A9A193] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actions or items…"
            className="w-full pl-9 pr-3 py-1.5 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 shrink-0">
          {(
            [
              ['all', 'All'],
              ['chapter', 'Chapters'],
              ['subject', 'Subjects'],
              ['workspace', 'Workspace'],
            ] as [EntityFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setEntityFilter(key)}
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg border transition-colors ${
                entityFilter === key
                  ? 'bg-[#292723] text-[#F5F0E6] border-[#292723] dark:bg-[#FF6A00] dark:text-[#292723] dark:border-[#FF6A00]'
                  : 'bg-[#F5F0E6] dark:bg-[#10100E] text-[#665F54] dark:text-[#A9A193] border-[#DDD4C3] dark:border-[#2F2C27]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-10 text-center space-y-3">
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
            {activities.length === 0
              ? 'No activity recorded yet. Add a chapter or finish a study session to populate your log.'
              : 'No activity entries match your filters.'}
          </p>
          <button
            type="button"
            onClick={() =>
              activities.length === 0 ? onOpenQuickAdd('chapter') : (setSearch(''), setEntityFilter('all'))
            }
            className="px-4 py-2 text-[15px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
          >
            {activities.length === 0 ? 'Add Chapter' : 'Clear filters'}
          </button>
        </div>
      ) : (
        <ul className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
          {filtered.map((ev) => {
            const chapter =
              ev.entityType === 'chapter' && ev.entityId
                ? chapters.find((c) => c.id === ev.entityId)
                : undefined;
            const subject =
              ev.entityType === 'subject' && ev.entityId
                ? subjects.find((s) => s.id === ev.entityId)
                : undefined;

            const handleOpen = () => {
              if (chapter) onOpenChapter(chapter);
              else if (subject) onNavigateRoute('progress', { subject: subject.id });
              else if (ev.entityType === 'workspace') onNavigateRoute('settings');
              else onNavigateRoute('syllabus');
            };

            return (
              <li key={ev.id}>
                <button
                  type="button"
                  onClick={handleOpen}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#EAE2D3]/50 dark:hover:bg-[#24221E]/50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6] truncate">
                      {ev.action}
                      {ev.entityTitle ? ` · ${ev.entityTitle}` : ''}
                    </p>
                    <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] capitalize">
                      {ev.entityType}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                    <span>
                      {ev.createdAt?.toDate
                        ? ev.createdAt.toDate().toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })
                        : 'Just now'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#FF6A00]" />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
