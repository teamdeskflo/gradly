import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCheck,
  CheckSquare,
  Clock,
  HelpCircle,
  Info,
  RotateCcw,
  Target,
  X,
} from 'lucide-react';
import type { InAppNotification, NotificationKind } from '../types/assessment';
import type { AppPageId, RouteQuery } from '../lib/router';

interface NotificationsPopoverProps {
  workspaceId: string;
  notifications: InAppNotification[];
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
}

const READ_STORAGE_PREFIX = 'gradly_read_notifications_v1:';

function loadReadIds(workspaceId: string): Set<string> {
  try {
    const raw = localStorage.getItem(`${READ_STORAGE_PREFIX}${workspaceId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveReadIds(workspaceId: string, ids: Set<string>) {
  try {
    const arr = Array.from(ids).slice(-250);
    localStorage.setItem(`${READ_STORAGE_PREFIX}${workspaceId}`, JSON.stringify(arr));
  } catch {
    // ignore quota errors
  }
}

function kindIcon(kind: NotificationKind) {
  switch (kind) {
    case 'task_overdue':
    case 'task_due':
      return CheckSquare;
    case 'revision_overdue':
    case 'revision_due':
      return RotateCcw;
    case 'test_upcoming':
      return Target;
    case 'session_today':
      return Clock;
    case 'mistake_reattempt':
      return AlertTriangle;
    case 'question_reattempt':
      return HelpCircle;
    default:
      return Calendar;
  }
}

export function NotificationsPopover({
  workspaceId,
  notifications,
  onNavigateRoute,
}: NotificationsPopoverProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread' | 'urgent'>('all');
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadIds(workspaceId));
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReadIds(loadReadIds(workspaceId));
  }, [workspaceId]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readIds.has(n.id)).length,
    [notifications, readIds]
  );

  const visibleItems = useMemo(() => {
    if (filter === 'unread') return notifications.filter((n) => !readIds.has(n.id));
    if (filter === 'urgent') return notifications.filter((n) => n.severity === 'urgent');
    return notifications;
  }, [notifications, filter, readIds]);

  const markRead = (id: string) => {
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      saveReadIds(workspaceId, next);
      return next;
    });
  };

  const markAllRead = () => {
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const n of notifications) next.add(n.id);
      saveReadIds(workspaceId, next);
      return next;
    });
  };

  return (
    <div ref={rootRef} className="relative shrink-0 print:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative p-2 text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF6A00] text-[#292723] text-[10px] font-bold tabular-nums flex items-center justify-center leading-none border border-[#FCF9F4] dark:border-[#10100E]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="In-app notifications"
          className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-[68px] sm:top-full sm:mt-2 sm:w-[380px] max-h-[75vh] flex flex-col bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-[#DDD4C3] dark:border-[#2F2C27] flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[15px] font-bold text-[#292723] dark:text-[#F5F0E6]">
                Notifications
              </h2>
              <p className="text-[11px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                {notifications.length} active · {unreadCount} unread
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#FF6A00] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] rounded-lg"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1 text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6] rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-3 py-2 border-b border-[#DDD4C3]/70 dark:border-[#2F2C27] flex items-center gap-1">
            {(['all', 'unread', 'urgent'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-2.5 py-1 text-[12px] font-semibold rounded-lg capitalize transition-colors ${
                  filter === tab
                    ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                    : 'text-[#665F54] dark:text-[#A9A193] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#DDD4C3]/60 dark:divide-[#2F2C27]">
            {visibleItems.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell className="w-5 h-5 text-[#665F54] dark:text-[#A9A193] mx-auto mb-2 opacity-60" />
                <p className="text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6]">
                  {filter === 'unread'
                    ? 'All caught up'
                    : filter === 'urgent'
                    ? 'No urgent overdue alerts'
                    : 'No due reminders right now'}
                </p>
                <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
                  Tasks, revisions, tests, and reattempts due today or soon appear here live.
                </p>
              </div>
            ) : (
              visibleItems.map((n) => {
                const Icon = kindIcon(n.kind);
                const isRead = readIds.has(n.id);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      markRead(n.id);
                      setOpen(false);
                      onNavigateRoute(n.targetPage as AppPageId, n.targetQuery);
                    }}
                    className={`w-full px-4 py-3 flex items-start gap-3 text-left hover:bg-[#EAE2D3]/60 dark:hover:bg-[#24221E]/60 transition-colors ${
                      isRead ? 'opacity-70' : ''
                    }`}
                  >
                    <span
                      className={`mt-0.5 p-1.5 rounded-lg shrink-0 ${
                        n.severity === 'urgent'
                          ? 'bg-rose-600/15 text-rose-700 dark:text-rose-400'
                          : n.severity === 'soon'
                          ? 'bg-[#FF6A00]/15 text-[#FF6A00]'
                          : 'bg-[#EAE2D3] dark:bg-[#24221E] text-[#665F54] dark:text-[#A9A193]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6] leading-snug line-clamp-2">
                          {n.title}
                        </span>
                        {!isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-[#FF6A00] shrink-0 mt-1.5"
                            aria-label="Unread"
                          />
                        )}
                      </span>
                      <span className="block text-[12px] text-[#665F54] dark:text-[#A9A193] truncate mt-0.5">
                        {n.subtitle}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] flex items-start gap-2 text-[11px] text-[#665F54] dark:text-[#A9A193]">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              In-app reminders only, derived live from your records. Browser/background push notifications are not active.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
