import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  GraduationCap,
  Pencil,
  Play,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import type { Chapter, Subject, Workspace } from '../types/kmax';
import {
  SCHEDULE_EVENT_KINDS,
  type ScheduleEventKind,
  type ScheduleEventRecord,
  type ScheduleEventStatus,
  type StudyTaskRecord,
  type WeekdayKey,
} from '../types/planning';
import type { CreateScheduleEventInput } from '../lib/planningService';
import {
  addDaysToDateKey,
  expandCalendarItemsForRange,
  formatShortDate,
  getLocalDateKey,
  getMonthGridDateKeys,
  getWeekDateKeys,
  type ExpandedCalendarItem,
} from '../lib/planningMath';
import type { AppPageId, RouteQuery } from '../lib/router';
import { Breadcrumbs } from './Breadcrumbs';
import { ConfirmDialog } from './ConfirmDialog';

type CalendarViewMode = 'day' | 'week' | 'month' | 'timetable';
type KindFilter = 'all' | 'blocks' | 'deadlines' | 'tests' | 'tasks';

const WEEKDAYS: { key: WeekdayKey; label: string; short: string }[] = [
  { key: 'mon', label: 'Monday', short: 'Mon' },
  { key: 'tue', label: 'Tuesday', short: 'Tue' },
  { key: 'wed', label: 'Wednesday', short: 'Wed' },
  { key: 'thu', label: 'Thursday', short: 'Thu' },
  { key: 'fri', label: 'Friday', short: 'Fri' },
  { key: 'sat', label: 'Saturday', short: 'Sat' },
  { key: 'sun', label: 'Sunday', short: 'Sun' },
];

interface CalendarTimetableViewProps {
  mode: 'timetable' | 'calendar';
  workspace: Workspace;
  subjects: Subject[];
  chapters: Chapter[];
  tasks: StudyTaskRecord[];
  scheduleEvents: ScheduleEventRecord[];
  rulesBlocked?: boolean;
  initialDate?: string;
  initialView?: string;
  initialSubjectId?: string;
  initialChapterId?: string;
  initialEventId?: string;
  onNavigateRoute: (page: AppPageId, query?: RouteQuery) => void;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onStartFocusForEvent: (params: {
    subjectId?: string;
    chapterId?: string;
    taskId?: string;
    title: string;
  }) => void;
  onCreateEvent: (input: CreateScheduleEventInput) => Promise<void>;
  onUpdateEvent: (
    eventId: string,
    updates: Partial<
      Omit<ScheduleEventRecord, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt'>
    >
  ) => Promise<void>;
  onDeleteEvent: (event: ScheduleEventRecord) => Promise<void>;
}

function kindBadgeStyle(kind: ExpandedCalendarItem['kind']): string {
  switch (kind) {
    case 'test_exam':
      return 'bg-[#FF6A00] text-[#292723]';
    case 'deadline':
      return 'bg-[#292723] text-[#F5F0E6] dark:bg-[#F5F0E6] dark:text-[#292723]';
    case 'class_block':
      return 'bg-[#0F766E]/15 text-[#0F766E] dark:text-[#5EEAD4]';
    case 'revision_block':
      return 'bg-[#7C3AED]/15 text-[#6D28D9] dark:text-[#C4B5FD]';
    case 'task_planned':
      return 'bg-[#EAE2D3] dark:bg-[#24221E] text-[#665F54] dark:text-[#A9A193]';
    default:
      return 'bg-[#FF6A00]/15 text-[#FF6A00]';
  }
}

function kindLabel(kind: ExpandedCalendarItem['kind']): string {
  if (kind === 'task_planned') return 'Planned task';
  return SCHEDULE_EVENT_KINDS.find((k) => k.value === kind)?.shortLabel ?? 'Block';
}

export function CalendarTimetableView({
  mode,
  workspace,
  subjects,
  chapters,
  tasks,
  scheduleEvents,
  rulesBlocked = false,
  initialDate,
  initialView,
  initialSubjectId,
  initialChapterId,
  initialEventId,
  onNavigateRoute,
  onBack,
  onOpenChapter,
  onStartFocusForEvent,
  onCreateEvent,
  onUpdateEvent,
  onDeleteEvent,
}: CalendarTimetableViewProps) {
  const todayKey = getLocalDateKey();
  const [anchorDate, setAnchorDate] = useState(initialDate || todayKey);
  const [viewMode, setViewMode] = useState<CalendarViewMode>(() => {
    if (
      initialView === 'day' ||
      initialView === 'week' ||
      initialView === 'month' ||
      initialView === 'timetable'
    ) {
      return initialView;
    }
    return mode === 'timetable' ? 'timetable' : 'week';
  });
  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubjectId || 'all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<ScheduleEventRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ScheduleEventRecord | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Modal fields
  const [fTitle, setFTitle] = useState('');
  const [fKind, setFKind] = useState<ScheduleEventKind>('study_block');
  const [fStatus, setFStatus] = useState<ScheduleEventStatus>('scheduled');
  const [fDate, setFDate] = useState(todayKey);
  const [fAllDay, setFAllDay] = useState(false);
  const [fStartTime, setFStartTime] = useState('17:00');
  const [fEndTime, setFEndTime] = useState('18:00');
  const [fRecurring, setFRecurring] = useState(false);
  const [fWeekdays, setFWeekdays] = useState<WeekdayKey[]>(['mon', 'wed', 'fri']);
  const [fRepeatUntil, setFRepeatUntil] = useState('');
  const [fSubjectId, setFSubjectId] = useState('');
  const [fChapterId, setFChapterId] = useState('');
  const [fTaskId, setFTaskId] = useState('');
  const [fSyllabusScope, setFSyllabusScope] = useState('');
  const [fLocationOrLink, setFLocationOrLink] = useState('');
  const [fScoreObtained, setFScoreObtained] = useState('');
  const [fScoreMax, setFScoreMax] = useState('');
  const [fNotes, setFNotes] = useState('');

  useEffect(() => {
    if (initialDate) setAnchorDate(initialDate);
  }, [initialDate]);

  useEffect(() => {
    if (initialSubjectId) setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);

  useEffect(() => {
    if (
      initialView === 'day' ||
      initialView === 'week' ||
      initialView === 'month' ||
      initialView === 'timetable'
    ) {
      setViewMode(initialView);
    } else {
      setViewMode(mode === 'timetable' ? 'timetable' : 'week');
    }
  }, [mode, initialView]);

  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [subjects]
  );
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const eventMap = useMemo(
    () => new Map(scheduleEvents.map((e) => [e.id, e])),
    [scheduleEvents]
  );

  const openCreateModal = (defaults?: {
    date?: string;
    kind?: ScheduleEventKind;
    recurring?: boolean;
    subjectId?: string;
    chapterId?: string;
    startTime?: string;
    endTime?: string;
  }) => {
    setEditingEvent(null);
    setFTitle('');
    setFKind(defaults?.kind ?? (mode === 'timetable' ? 'study_block' : 'study_block'));
    setFStatus('scheduled');
    setFDate(defaults?.date ?? anchorDate ?? todayKey);
    setFAllDay(defaults?.kind === 'deadline');
    setFStartTime(defaults?.startTime ?? '17:00');
    setFEndTime(defaults?.endTime ?? '18:00');
    setFRecurring(defaults?.recurring ?? mode === 'timetable');
    setFWeekdays(['mon', 'wed', 'fri']);
    setFRepeatUntil('');
    setFSubjectId(
      defaults?.subjectId ??
        (subjectFilter !== 'all' ? subjectFilter : activeSubjects[0]?.id ?? '')
    );
    setFChapterId(defaults?.chapterId ?? initialChapterId ?? '');
    setFTaskId('');
    setFSyllabusScope('');
    setFLocationOrLink('');
    setFScoreObtained('');
    setFScoreMax('');
    setFNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (ev: ScheduleEventRecord) => {
    setEditingEvent(ev);
    setFTitle(ev.title);
    setFKind(ev.kind);
    setFStatus(ev.status);
    setFDate(ev.date || todayKey);
    setFAllDay(Boolean(ev.allDay));
    setFStartTime(ev.startTime || '17:00');
    setFEndTime(ev.endTime || '18:00');
    setFRecurring(Boolean(ev.recurring));
    setFWeekdays(ev.weekdays?.length ? [...ev.weekdays] : ['mon']);
    setFRepeatUntil(ev.repeatUntil || '');
    setFSubjectId(ev.subjectId || '');
    setFChapterId(ev.chapterId || '');
    setFTaskId(ev.taskId || '');
    setFSyllabusScope(ev.syllabusScope || '');
    setFLocationOrLink(ev.locationOrLink || '');
    setFScoreObtained(ev.scoreObtained !== null && ev.scoreObtained !== undefined ? String(ev.scoreObtained) : '');
    setFScoreMax(ev.scoreMax !== null && ev.scoreMax !== undefined ? String(ev.scoreMax) : '');
    setFNotes(ev.notes || '');
    setFormError(null);
    setModalOpen(true);
  };

  useEffect(() => {
    if (!initialEventId) return;
    const found = scheduleEvents.find((e) => e.id === initialEventId && !e.archived);
    if (found) {
      openEditModal(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEventId]);

  const monthInfo = useMemo(() => getMonthGridDateKeys(anchorDate), [anchorDate]);
  const weekDays = useMemo(() => getWeekDateKeys(anchorDate), [anchorDate]);

  const { rangeStart, rangeEnd } = useMemo(() => {
    if (viewMode === 'day') return { rangeStart: anchorDate, rangeEnd: anchorDate };
    if (viewMode === 'month') {
      return {
        rangeStart: monthInfo.days[0],
        rangeEnd: monthInfo.days[monthInfo.days.length - 1],
      };
    }
    return { rangeStart: weekDays[0], rangeEnd: weekDays[weekDays.length - 1] };
  }, [viewMode, anchorDate, monthInfo.days, weekDays]);

  const expandedItems = useMemo(() => {
    const raw = expandCalendarItemsForRange({
      events: scheduleEvents,
      chapters,
      tasks,
      workspace,
      startDateKey: rangeStart,
      endDateKey: rangeEnd,
    });
    return raw.filter((item) => {
      if (subjectFilter !== 'all' && item.subjectId !== subjectFilter) return false;
      if (kindFilter === 'blocks') {
        return (
          item.kind === 'study_block' ||
          item.kind === 'class_block' ||
          item.kind === 'revision_block'
        );
      }
      if (kindFilter === 'deadlines') return item.kind === 'deadline';
      if (kindFilter === 'tests') return item.kind === 'test_exam';
      if (kindFilter === 'tasks') {
        return item.source === 'task_due' || item.source === 'task_planned';
      }
      return true;
    });
  }, [
    scheduleEvents,
    chapters,
    tasks,
    workspace,
    rangeStart,
    rangeEnd,
    subjectFilter,
    kindFilter,
  ]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, ExpandedCalendarItem[]>();
    for (const item of expandedItems) {
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [expandedItems]);

  const recurringBlocks = useMemo(() => {
    return scheduleEvents.filter(
      (ev) =>
        !ev.archived &&
        ev.recurring &&
        (subjectFilter === 'all' || ev.subjectId === subjectFilter)
    );
  }, [scheduleEvents, subjectFilter]);

  const upcomingTestsAndDeadlines = useMemo(() => {
    const endHorizon = addDaysToDateKey(todayKey, 30);
    return expandCalendarItemsForRange({
      events: scheduleEvents,
      chapters,
      tasks,
      workspace,
      startDateKey: todayKey,
      endDateKey: endHorizon,
    })
      .filter((item) => {
        if (subjectFilter !== 'all' && item.subjectId !== subjectFilter) return false;
        return item.kind === 'test_exam' || item.kind === 'deadline';
      })
      .slice(0, 12);
  }, [scheduleEvents, chapters, tasks, workspace, todayKey, subjectFilter]);

  const stepNavigation = (direction: -1 | 1) => {
    if (viewMode === 'day') {
      setAnchorDate((d) => addDaysToDateKey(d, direction));
    } else if (viewMode === 'month') {
      const dt = new Date(monthInfo.year, monthInfo.monthIndex + direction, 1, 12, 0, 0);
      setAnchorDate(getLocalDateKey(dt));
    } else {
      setAnchorDate((d) => addDaysToDateKey(d, direction * 7));
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!fTitle.trim()) {
      setFormError('Title is required.');
      return;
    }
    if (fRecurring && fWeekdays.length === 0) {
      setFormError('Select at least one weekday for recurring blocks.');
      return;
    }
    const parsedScoreObtained = fScoreObtained.trim() === '' ? null : Number(fScoreObtained);
    const parsedScoreMax = fScoreMax.trim() === '' ? null : Number(fScoreMax);

    setFormBusy(true);
    try {
      const payload: CreateScheduleEventInput = {
        title: fTitle.trim(),
        kind: fKind,
        status: fStatus,
        date: fDate || todayKey,
        allDay: fAllDay,
        startTime: fAllDay ? '' : fStartTime,
        endTime: fAllDay ? '' : fEndTime,
        recurring: fRecurring,
        weekdays: fRecurring ? fWeekdays : [],
        repeatUntil: fRecurring ? fRepeatUntil : '',
        subjectId: fSubjectId,
        chapterId: fChapterId,
        taskId: fTaskId,
        syllabusScope: fSyllabusScope.trim(),
        locationOrLink: fLocationOrLink.trim(),
        scoreObtained:
          parsedScoreObtained !== null && !Number.isNaN(parsedScoreObtained)
            ? parsedScoreObtained
            : null,
        scoreMax:
          parsedScoreMax !== null && !Number.isNaN(parsedScoreMax) ? parsedScoreMax : null,
        notes: fNotes.trim(),
      };
      if (editingEvent) {
        await onUpdateEvent(editingEvent.id, payload);
      } else {
        await onCreateEvent(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save schedule item.');
    } finally {
      setFormBusy(false);
    }
  };

  const renderItemCard = (item: ExpandedCalendarItem, compact = false) => {
    const subj = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
    const ch = item.chapterId ? chapterMap.get(item.chapterId) : undefined;
    const task = item.taskId ? taskMap.get(item.taskId) : undefined;
    const rawEvent = item.eventId ? eventMap.get(item.eventId) : undefined;
    const isCompleted = item.status === 'completed';

    return (
      <div
        key={item.key}
        className={`rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6] dark:bg-[#10100E] ${
          compact ? 'p-2.5' : 'p-3.5'
        } space-y-1.5 ${isCompleted ? 'opacity-70' : ''}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${kindBadgeStyle(
                  item.kind
                )}`}
              >
                {kindLabel(item.kind)}
              </span>
              {item.recurring && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#665F54] dark:text-[#A9A193]">
                  <Repeat className="w-3 h-3 text-[#FF6A00]" />
                  Weekly
                </span>
              )}
              <span className="text-[11px] font-medium text-[#665F54] dark:text-[#A9A193] tabular-nums">
                {item.allDay
                  ? 'All day'
                  : `${item.startTime || '—'}${item.endTime ? `–${item.endTime}` : ''}`}
              </span>
            </div>
            <p
              className={`font-semibold ${
                compact ? 'text-[13px]' : 'text-[15px]'
              } text-[#292723] dark:text-[#F5F0E6] ${isCompleted ? 'line-through' : ''}`}
            >
              {item.title}
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
              {subj && (
                <button
                  type="button"
                  onClick={() => onNavigateRoute('subjectWorkspace', { subject: subj.id })}
                  className="inline-flex items-center gap-1 hover:text-[#FF6A00]"
                >
                  <span
                    className="w-2 h-2 rounded-sm"
                    style={{ backgroundColor: subj.color }}
                  />
                  {subj.name}
                </button>
              )}
              {ch && (
                <button
                  type="button"
                  onClick={() => onOpenChapter(ch)}
                  className="hover:text-[#FF6A00] hover:underline truncate max-w-[200px]"
                >
                  Ch: {ch.title}
                </button>
              )}
              {task && (
                <button
                  type="button"
                  onClick={() => onNavigateRoute('tasks', { taskId: task.id })}
                  className="inline-flex items-center gap-1 hover:text-[#FF6A00] hover:underline"
                >
                  <CheckSquare className="w-3 h-3" />
                  Task
                </button>
              )}
              {item.scoreObtained !== null &&
                item.scoreObtained !== undefined &&
                item.scoreMax && (
                  <span className="font-display font-bold text-[#FF6A00] tabular-nums">
                    Score: {item.scoreObtained}/{item.scoreMax}
                  </span>
                )}
            </div>
            {!compact && item.syllabusScope && (
              <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] mt-1">
                Syllabus: {item.syllabusScope}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                onStartFocusForEvent({
                  subjectId: item.subjectId,
                  chapterId: item.chapterId,
                  taskId: item.taskId,
                  title: item.title,
                })
              }
              title="Start focus timer"
              aria-label={`Start focus timer for ${item.title}`}
              className="p-1.5 rounded-lg text-[#FF6A00] hover:bg-[#FF6A00]/15"
            >
              <Play className="w-3.5 h-3.5" />
            </button>
            {rawEvent && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEvent(rawEvent.id, {
                      status: rawEvent.status === 'completed' ? 'scheduled' : 'completed',
                    })
                  }
                  title={
                    rawEvent.status === 'completed' ? 'Mark scheduled' : 'Mark completed'
                  }
                  aria-label="Toggle schedule status"
                  className={`p-1.5 rounded-lg ${
                    rawEvent.status === 'completed'
                      ? 'bg-[#0F766E]/15 text-[#0F766E]'
                      : 'text-[#665F54] hover:text-[#FF6A00]'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(rawEvent)}
                  aria-label={`Edit ${rawEvent.title}`}
                  className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(rawEvent)}
                  aria-label={`Delete ${rawEvent.title}`}
                  className="p-1.5 rounded-lg text-[#665F54] hover:text-red-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  const modalChapters = fSubjectId
    ? chapters.filter((c) => c.subjectId === fSubjectId && !c.archived)
    : chapters.filter((c) => !c.archived);

  const modalTasks = tasks.filter(
    (t) => !t.archived && (!fSubjectId || t.subjectId === fSubjectId)
  );

  const inputClass =
    'w-full px-3 py-2 text-[14px] bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/40 focus:border-[#FF6A00]';

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '#/', onClick: () => onNavigateRoute('home') },
          { label: mode === 'timetable' ? 'Timetable' : 'Calendar' },
        ]}
        onBack={onBack}
      />

      {rulesBlocked && (
        <div className="rounded-2xl border border-[#FF6A00] bg-[#FCF9F4] dark:bg-[#191815] px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#FF6A00] shrink-0 mt-0.5" />
          <div className="text-[13px] text-[#292723] dark:text-[#F5F0E6]">
            <p className="font-semibold">
              Firestore rules for <code className="font-mono">scheduleEvents</code> are not published yet on <code className="font-mono">trygradly</code>.
            </p>
            <p className="text-[#665F54] dark:text-[#A9A193] mt-0.5">
              Your timetable blocks and tests are currently saved locally on this device. Chapter target dates, tasks, and exam dates continue syncing via cloud collections.
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6]">
            {mode === 'timetable' ? 'Weekly Timetable & Study Blocks' : 'Calendar, Deadlines & Tests'}
          </h1>
          <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] mt-1">
            Plan recurring study blocks, view chapter targets, track task due dates, and schedule tests with syllabus scope.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateRoute('integrations', { tab: 'calendar' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
          >
            <CalendarIcon className="w-4 h-4 text-[#FF6A00]" />
            Google Calendar
          </button>
          <button
            type="button"
            onClick={() => openCreateModal({ kind: 'test_exam', recurring: false })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
          >
            <GraduationCap className="w-4 h-4 text-[#FF6A00]" />
            Schedule Test
          </button>
          <button
            type="button"
            onClick={() => openCreateModal({ kind: 'study_block', recurring: true })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[14px] font-medium bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] rounded-xl"
          >
            <Repeat className="w-4 h-4 text-[#FF6A00]" />
            Add Recurring Block
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add Event
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* View Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-[#EAE2D3] dark:bg-[#10100E] rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27]">
            {(
              [
                ['day', 'Day'],
                ['week', 'Week'],
                ['month', 'Month'],
                ['timetable', 'Timetable'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setViewMode(key)}
                className={`px-3 py-1.5 text-[13px] font-semibold rounded-lg transition-colors ${
                  viewMode === key
                    ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                    : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepNavigation(-1)}
              aria-label="Previous period"
              className="p-2 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(todayKey)}
              className="px-3 py-1.5 text-[13px] font-semibold rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => stepNavigation(1)}
              aria-label="Next period"
              className="p-2 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={anchorDate}
              onChange={(e) => e.target.value && setAnchorDate(e.target.value)}
              aria-label="Jump to date"
              className="ml-1 px-2.5 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl tabular-nums"
            />
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter by subject"
            className="px-3 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          >
            <option value="all">All subjects</option>
            {activeSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as KindFilter)}
            aria-label="Filter by item type"
            className="px-3 py-1.5 text-[13px] bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl"
          >
            <option value="all">All schedule items</option>
            <option value="blocks">Study &amp; class blocks</option>
            <option value="deadlines">Deadlines only</option>
            <option value="tests">Tests &amp; exams only</option>
            <option value="tasks">Tasks only</option>
          </select>
        </div>
      </div>

      {/* Period Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="font-display text-[18px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
          {viewMode === 'day'
            ? formatShortDate(anchorDate)
            : viewMode === 'month'
            ? monthInfo.monthLabel
            : `${formatShortDate(weekDays[0])} — ${formatShortDate(weekDays[6])}`}
        </p>
        <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
          {expandedItems.length} item{expandedItems.length === 1 ? '' : 's'} shown
        </p>
      </div>

      {/* DAY VIEW */}
      {viewMode === 'day' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-8 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[17px] font-semibold">
                Agenda for {formatShortDate(anchorDate)}
              </h2>
              <button
                type="button"
                onClick={() => openCreateModal({ date: anchorDate })}
                className="text-[13px] font-semibold text-[#FF6A00] hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add block
              </button>
            </div>
            {(itemsByDate.get(anchorDate) ?? []).length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <CalendarIcon className="w-6 h-6 text-[#FF6A00] mx-auto" />
                <p className="text-[14px] text-[#665F54] dark:text-[#A9A193]">
                  Nothing scheduled for {formatShortDate(anchorDate)}.
                </p>
                <button
                  type="button"
                  onClick={() => openCreateModal({ date: anchorDate })}
                  className="px-4 py-2 text-[13px] font-semibold bg-[#FF6A00] text-[#292723] rounded-xl"
                >
                  Schedule Block or Test
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {(itemsByDate.get(anchorDate) ?? []).map((item) => renderItemCard(item))}
              </div>
            )}
          </section>

          <aside className="lg:col-span-4 space-y-4">
            <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-[16px] font-semibold flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#FF6A00]" />
                Upcoming Tests &amp; Deadlines
              </h3>
              {upcomingTestsAndDeadlines.length === 0 ? (
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
                  No upcoming deadlines or tests in the next 30 days.
                </p>
              ) : (
                <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
                  {upcomingTestsAndDeadlines.map((item) => (
                    <li key={item.key} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setAnchorDate(item.date)}
                        className="text-left min-w-0 hover:text-[#FF6A00]"
                      >
                        <p className="text-[13px] font-semibold truncate">{item.title}</p>
                        <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                          {kindLabel(item.kind)} · {formatShortDate(item.date)}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      )}

      {/* WEEK / TIMETABLE VIEW */}
      {(viewMode === 'week' || viewMode === 'timetable') && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3">
          {weekDays.map((dayKey) => {
            const items = itemsByDate.get(dayKey) ?? [];
            const isToday = dayKey === todayKey;
            const dt = new Date(`${dayKey}T12:00:00`);
            const wdLabel = dt.toLocaleDateString(undefined, { weekday: 'short' });
            const dayNum = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
            return (
              <section
                key={dayKey}
                className={`rounded-2xl border p-3 flex flex-col min-h-[260px] ${
                  isToday
                    ? 'bg-[#FCF9F4] dark:bg-[#191815] border-[#FF6A00]'
                    : 'bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 pb-2.5 mb-2.5 border-b border-[#DDD4C3]/70 dark:border-[#2F2C27]">
                  <button
                    type="button"
                    onClick={() => {
                      setAnchorDate(dayKey);
                      setViewMode('day');
                    }}
                    className="text-left hover:text-[#FF6A00]"
                  >
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-[#665F54] dark:text-[#A9A193]">
                      {wdLabel} {isToday ? '· Today' : ''}
                    </p>
                    <p className="font-display text-[15px] font-bold text-[#292723] dark:text-[#F5F0E6]">
                      {dayNum}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openCreateModal({
                        date: dayKey,
                        recurring: viewMode === 'timetable',
                      })
                    }
                    aria-label={`Add item on ${dayNum}`}
                    className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2 flex-1">
                  {items.length === 0 ? (
                    <p className="text-[12px] text-[#665F54]/80 dark:text-[#A9A193]/70 py-4 text-center">
                      No blocks
                    </p>
                  ) : (
                    items.map((item) => renderItemCard(item, true))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* MONTH VIEW */}
      {viewMode === 'month' && (
        <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[#DDD4C3] dark:border-[#2F2C27] bg-[#EAE2D3]/60 dark:bg-[#10100E]">
            {WEEKDAYS.map((w) => (
              <div
                key={w.key}
                className="px-2 py-2.5 text-center text-[12px] font-semibold uppercase tracking-wide text-[#665F54] dark:text-[#A9A193]"
              >
                {w.short}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
            {monthInfo.days.map((dayKey) => {
              const dt = new Date(`${dayKey}T12:00:00`);
              const inCurrentMonth = dt.getMonth() === monthInfo.monthIndex;
              const isToday = dayKey === todayKey;
              const items = itemsByDate.get(dayKey) ?? [];
              return (
                <div
                  key={dayKey}
                  className={`min-h-[108px] p-2 flex flex-col gap-1 ${
                    inCurrentMonth
                      ? 'bg-[#FCF9F4] dark:bg-[#191815]'
                      : 'bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setAnchorDate(dayKey);
                        setViewMode('day');
                      }}
                      className={`w-6 h-6 rounded-md text-[12px] font-display font-bold tabular-nums flex items-center justify-center ${
                        isToday
                          ? 'bg-[#FF6A00] text-[#292723]'
                          : 'text-[#292723] dark:text-[#F5F0E6] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]'
                      }`}
                    >
                      {dt.getDate()}
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreateModal({ date: dayKey })}
                      aria-label={`Add event on ${dayKey}`}
                      className="p-0.5 text-[#665F54] hover:text-[#FF6A00]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {items.slice(0, 3).map((item) => {
                      const rawEv = item.eventId ? eventMap.get(item.eventId) : undefined;
                      const ch = item.chapterId ? chapterMap.get(item.chapterId) : undefined;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            if (rawEv) openEditModal(rawEv);
                            else if (item.taskId) onNavigateRoute('tasks', { taskId: item.taskId });
                            else if (ch) onOpenChapter(ch);
                            else {
                              setAnchorDate(dayKey);
                              setViewMode('day');
                            }
                          }}
                          className={`w-full text-left px-1.5 py-0.5 rounded text-[11px] font-medium truncate ${kindBadgeStyle(
                            item.kind
                          )}`}
                          title={`${item.startTime ? `${item.startTime} ` : ''}${item.title}`}
                        >
                          {item.startTime ? `${item.startTime} ` : ''}
                          {item.title}
                        </button>
                      );
                    })}
                    {items.length > 3 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAnchorDate(dayKey);
                          setViewMode('day');
                        }}
                        className="text-[11px] font-semibold text-[#FF6A00] hover:underline px-1"
                      >
                        +{items.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Summary Strips: Recurring Weekly Blocks & Upcoming Deadlines/Tests */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[17px] font-semibold flex items-center gap-2">
              <Repeat className="w-4 h-4 text-[#FF6A00]" />
              Recurring Weekly Blocks ({recurringBlocks.length})
            </h2>
            <button
              type="button"
              onClick={() => openCreateModal({ kind: 'study_block', recurring: true })}
              className="text-[13px] font-semibold text-[#FF6A00] hover:underline"
            >
              + Add block
            </button>
          </div>
          {recurringBlocks.length === 0 ? (
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
              Create recurring study, class, or revision blocks so your weekly routine automatically fills Calendar &amp; Timetable.
            </p>
          ) : (
            <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {recurringBlocks.map((ev) => {
                const subj = ev.subjectId ? subjectMap.get(ev.subjectId) : undefined;
                return (
                  <li key={ev.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[14px] truncate">{ev.title}</p>
                      <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] tabular-nums">
                        {ev.weekdays.map((w) => w.toUpperCase()).join(', ')} ·{' '}
                        {ev.allDay ? 'All day' : `${ev.startTime || '—'}–${ev.endTime || '—'}`}
                        {subj ? ` · ${subj.name}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(ev)}
                        aria-label={`Edit ${ev.title}`}
                        className="p-1.5 rounded-lg text-[#665F54] hover:text-[#FF6A00]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(ev)}
                        aria-label={`Delete ${ev.title}`}
                        className="p-1.5 rounded-lg text-[#665F54] hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[17px] font-semibold flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#FF6A00]" />
              Deadlines &amp; Tests (Next 30 Days)
            </h2>
            <button
              type="button"
              onClick={() => openCreateModal({ kind: 'test_exam', recurring: false })}
              className="text-[13px] font-semibold text-[#FF6A00] hover:underline"
            >
              + Add test
            </button>
          </div>
          {upcomingTestsAndDeadlines.length === 0 ? (
            <p className="text-[13px] text-[#665F54] dark:text-[#A9A193]">
              Chapter target dates, task due dates, workspace exam dates, and scheduled tests appear here automatically.
            </p>
          ) : (
            <ul className="divide-y divide-[#DDD4C3]/70 dark:divide-[#2F2C27]">
              {upcomingTestsAndDeadlines.map((item) => {
                const subj = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
                const ch = item.chapterId ? chapterMap.get(item.chapterId) : undefined;
                const rawEv = item.eventId ? eventMap.get(item.eventId) : undefined;
                return (
                  <li key={item.key} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (rawEv) openEditModal(rawEv);
                          else if (item.taskId) onNavigateRoute('tasks', { taskId: item.taskId });
                          else if (ch) onOpenChapter(ch);
                          else {
                            setAnchorDate(item.date);
                            setViewMode('day');
                          }
                        }}
                        className="font-semibold text-[14px] hover:text-[#FF6A00] text-left truncate block max-w-full"
                      >
                        {item.title}
                      </button>
                      <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                        {formatShortDate(item.date)} · {kindLabel(item.kind)}
                        {subj ? ` · ${subj.name}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {subj && (
                        <button
                          type="button"
                          onClick={() =>
                            onNavigateRoute('subjectWorkspace', {
                              subject: subj.id,
                              tab: item.kind === 'test_exam' ? 'tests' : 'overview',
                            })
                          }
                          className="text-[12px] font-semibold text-[#FF6A00] hover:underline"
                        >
                          <BookOpen className="w-3.5 h-3.5 inline mr-1" />
                          Subject
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10100E]/65 backdrop-blur-[2px] px-4 py-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl shadow-2xl overflow-hidden my-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27]">
              <h2 className="font-display text-[19px] font-semibold">
                {editingEvent ? 'Edit Schedule Item' : 'Add Schedule Block, Deadline, or Test'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#665F54] hover:text-[#292723] dark:hover:text-[#F5F0E6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {formError && (
                <div className="px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-xl">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={fTitle}
                  onChange={(e) => setFTitle(e.target.value)}
                  placeholder="e.g. Organic Chemistry Practice or Unit Test 2"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Type
                  </label>
                  <select
                    value={fKind}
                    onChange={(e) => {
                      const k = e.target.value as ScheduleEventKind;
                      setFKind(k);
                      if (k === 'deadline') setFRecurring(false);
                    }}
                    className={inputClass}
                  >
                    {SCHEDULE_EVENT_KINDS.map((k) => (
                      <option key={k.value} value={k.value}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Status
                  </label>
                  <select
                    value={fStatus}
                    onChange={(e) => setFStatus(e.target.value as ScheduleEventStatus)}
                    className={inputClass}
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="completed">Completed</option>
                    <option value="missed">Missed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    {fRecurring ? 'Starts on' : 'Date'}
                  </label>
                  <input
                    type="date"
                    value={fDate}
                    onChange={(e) => setFDate(e.target.value)}
                    className={`${inputClass} tabular-nums`}
                  />
                </div>
                {!fAllDay && (
                  <>
                    <div>
                      <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                        Start time
                      </label>
                      <input
                        type="time"
                        value={fStartTime}
                        onChange={(e) => setFStartTime(e.target.value)}
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                        End time
                      </label>
                      <input
                        type="time"
                        value={fEndTime}
                        onChange={(e) => setFEndTime(e.target.value)}
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-5">
                <label className="inline-flex items-center gap-2 text-[13px] font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fAllDay}
                    onChange={(e) => setFAllDay(e.target.checked)}
                    className="accent-[#FF6A00]"
                  />
                  All-day item
                </label>

                <label className="inline-flex items-center gap-2 text-[13px] font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fRecurring}
                    onChange={(e) => setFRecurring(e.target.checked)}
                    className="accent-[#FF6A00]"
                  />
                  Repeat weekly
                </label>
              </div>

              {fRecurring && (
                <div className="rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 p-3.5 space-y-3">
                  <div>
                    <span className="block text-[12px] font-semibold uppercase tracking-wide text-[#665F54] dark:text-[#A9A193] mb-1.5">
                      Repeat on weekdays
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAYS.map((w) => {
                        const active = fWeekdays.includes(w.key);
                        return (
                          <button
                            key={w.key}
                            type="button"
                            onClick={() =>
                              setFWeekdays((prev) =>
                                prev.includes(w.key)
                                  ? prev.filter((x) => x !== w.key)
                                  : [...prev, w.key]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold border ${
                              active
                                ? 'bg-[#FF6A00] border-[#FF6A00] text-[#292723]'
                                : 'bg-[#FCF9F4] dark:bg-[#191815] border-[#DDD4C3] dark:border-[#2F2C27]'
                            }`}
                          >
                            {w.short}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                      Repeat until (optional)
                    </label>
                    <input
                      type="date"
                      value={fRepeatUntil}
                      onChange={(e) => setFRepeatUntil(e.target.value)}
                      className={`${inputClass} tabular-nums`}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Subject
                  </label>
                  <select
                    value={fSubjectId}
                    onChange={(e) => {
                      setFSubjectId(e.target.value);
                      setFChapterId('');
                    }}
                    className={inputClass}
                  >
                    <option value="">None / General</option>
                    {activeSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Linked chapter
                  </label>
                  <select
                    value={fChapterId}
                    onChange={(e) => setFChapterId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">None</option>
                    {modalChapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.number ? `${c.number}. ` : ''}
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                    Linked task
                  </label>
                  <select
                    value={fTaskId}
                    onChange={(e) => setFTaskId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">None</option>
                    {modalTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {fKind === 'test_exam' && (
                <div className="space-y-3 rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27] bg-[#F5F0E6]/60 dark:bg-[#10100E]/60 p-3.5">
                  <div>
                    <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                      Syllabus scope (chapters/topics covered)
                    </label>
                    <input
                      type="text"
                      maxLength={500}
                      value={fSyllabusScope}
                      onChange={(e) => setFSyllabusScope(e.target.value)}
                      placeholder="e.g. Ch 1–4 + Electrostatics PYQs"
                      className={inputClass}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                        Marks obtained (optional)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={10000}
                        value={fScoreObtained}
                        onChange={(e) => setFScoreObtained(e.target.value)}
                        placeholder="e.g. 72"
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                        Max marks (optional)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={1}
                        max={10000}
                        value={fScoreMax}
                        onChange={(e) => setFScoreMax(e.target.value)}
                        placeholder="e.g. 80"
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Location or class link (optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={fLocationOrLink}
                  onChange={(e) => setFLocationOrLink(e.target.value)}
                  placeholder="Room 204 / study desk / meeting link"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={fNotes}
                  onChange={(e) => setFNotes(e.target.value)}
                  placeholder="Reminders, topics to revise beforehand…"
                  className={inputClass}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={formBusy}
                  className="px-4 py-2 text-[14px] font-medium bg-[#EAE2D3] dark:bg-[#24221E] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="px-5 py-2 text-[14px] font-semibold bg-[#FF6A00] hover:bg-[#e55f00] text-[#292723] rounded-xl disabled:opacity-50"
                >
                  {formBusy ? 'Saving…' : editingEvent ? 'Save Changes' : 'Add to Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete schedule item?"
        description={`Remove "${confirmDelete?.title ?? ''}" from your schedule?`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          await onDeleteEvent(confirmDelete);
          setConfirmDelete(null);
        }}
      />
    </div>
  );
}
