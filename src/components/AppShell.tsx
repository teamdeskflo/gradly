import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  Clock,
  FileText,
  FolderOpen,
  HelpCircle,
  Home,
  LayoutGrid,
  Link2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Target,
  Timer,
  X,
} from 'lucide-react';
import { NAV_ITEMS, type NavSectionId, type Workspace } from '../types/kmax';
import type { InAppNotification } from '../types/assessment';
import type { AppPageId, RouteQuery } from '../lib/router';
import { GradlyLogo } from './GradlyLogo';
import { NotificationsPopover } from './NotificationsPopover';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const NAV_ICONS: Record<NavSectionId, React.ComponentType<{ className?: string }>> = {
  home: Home,
  subjects: BookOpen,
  syllabus: FolderOpen,
  notesStudio: PenLine,
  notes: FileText,
  tasks: CheckSquare,
  planner: LayoutGrid,
  timetable: Clock,
  calendar: Calendar,
  sessions: Timer,
  revision: RefreshCw,
  tests: Target,
  questions: CalendarDays,
  mistakes: AlertTriangle,
  analytics: BarChart3,
  ai: Sparkles,
  integrations: Link2,
  settings: Settings,
};

interface AppShellProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  workspace: Workspace;
  workspaces?: Workspace[];
  onSwitchWorkspace?: (workspaceId: string) => void;
  onCreateWorkspace?: () => void;
  sidebarCollapsed?: boolean;
  onToggleSidebarCollapsed?: () => void;
  userEmail: string;
  userDisplayName: string;
  saveStatus: SaveStatus;
  onOpenSearch: () => void;
  onOpenQuickAdd: () => void;
  onOpenShortcuts?: () => void;
  notifications?: InAppNotification[];
  onNavigateRoute?: (page: AppPageId, query?: RouteQuery) => void;
  breadcrumbLabel?: string;
  studioJobState?: 'idle' | 'running' | 'ready';
  onOpenReadyNotesDraft?: () => void;
  fullBleed?: boolean;
  hasActiveTimer?: boolean;
  children: React.ReactNode;
}

const GROUPS = ['Core', 'Planning', 'Assessment', 'Intelligence', 'System'] as const;

export function AppShell({
  activeSection,
  onSelectSection,
  workspace,
  workspaces = [],
  onSwitchWorkspace,
  onCreateWorkspace,
  sidebarCollapsed = false,
  onToggleSidebarCollapsed,
  userEmail,
  userDisplayName,
  saveStatus,
  onOpenSearch,
  onOpenQuickAdd,
  onOpenShortcuts,
  notifications = [],
  onNavigateRoute,
  breadcrumbLabel,
  studioJobState = 'idle',
  onOpenReadyNotesDraft,
  fullBleed = false,
  hasActiveTimer = false,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [wsMenuOpen, setWsMenuOpen] = useState(false);

  const activeItem = NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0];
  const activeWorkspaces = workspaces.filter((w) => !w.archived);

  const handleNavClick = (id: NavSectionId) => {
    onSelectSection(id);
    setMobileOpen(false);
    setWsMenuOpen(false);
  };

  const renderSidebarContent = (collapsed: boolean) => (
    <div className="flex flex-col h-full bg-[#F5F0E6] dark:bg-[#10100E]">
      <div
        className={`h-16 flex items-center border-b border-[#DDD4C3] dark:border-[#2F2C27] shrink-0 ${
          collapsed ? 'px-2 justify-center' : 'px-4 justify-between gap-2'
        }`}
      >
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          aria-label="Go to Gradly home"
          title="Gradly"
          className="inline-flex items-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded-md"
        >
          <GradlyLogo
            variant={collapsed ? 'symbol' : 'lockup'}
            heightClass={collapsed ? 'h-7' : 'h-8'}
          />
        </button>
        {!collapsed && onToggleSidebarCollapsed && (
          <button
            type="button"
            onClick={onToggleSidebarCollapsed}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="hidden lg:inline-flex p-1.5 text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6] hover:bg-[#EAE2D3] dark:hover:bg-[#191815] rounded-lg transition-colors"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6] rounded-lg"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Expand button when collapsed */}
      {collapsed && onToggleSidebarCollapsed && (
        <div className="px-2 pt-3 pb-1 flex justify-center shrink-0">
          <button
            type="button"
            onClick={onToggleSidebarCollapsed}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="p-2 text-[#665F54] hover:text-[#292723] dark:text-[#A9A193] dark:hover:text-[#F5F0E6] hover:bg-[#EAE2D3] dark:hover:bg-[#191815] rounded-xl transition-colors"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Workspace Switcher */}
      {!collapsed && (
        <div className="relative px-4 py-3 border-b border-[#DDD4C3]/80 dark:border-[#2F2C27] shrink-0">
          <button
            type="button"
            onClick={() => setWsMenuOpen((v) => !v)}
            aria-expanded={wsMenuOpen}
            aria-haspopup="listbox"
            className="w-full flex items-center justify-between gap-2 text-left rounded-xl px-2 py-1.5 -mx-2 hover:bg-[#EAE2D3]/70 dark:hover:bg-[#191815] transition-colors"
          >
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#292723] dark:text-[#F5F0E6] truncate">
                {workspace.name}
              </p>
              <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] truncate mt-0.5">
                {workspace.grade}
                {workspace.board ? ` · ${workspace.board}` : ''}
              </p>
            </div>
            {(activeWorkspaces.length > 1 || onCreateWorkspace) && (
              <ChevronDown
                className={`w-4 h-4 text-[#665F54] dark:text-[#A9A193] shrink-0 transition-transform ${
                  wsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            )}
          </button>

          {wsMenuOpen && (
            <div
              role="listbox"
              aria-label="Switch workspace"
              className="absolute left-3 right-3 top-full mt-1 z-40 bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl shadow-xl py-1.5 space-y-0.5"
            >
              {activeWorkspaces.map((ws) => {
                const isCurrent = ws.id === workspace.id;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    role="option"
                    aria-selected={isCurrent}
                    onClick={() => {
                      setWsMenuOpen(false);
                      if (!isCurrent && onSwitchWorkspace) {
                        onSwitchWorkspace(ws.id);
                      }
                    }}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[13px] transition-colors ${
                      isCurrent
                        ? 'bg-[#FF6A00]/12 text-[#292723] dark:text-[#F5F0E6] font-semibold'
                        : 'text-[#665F54] dark:text-[#A9A193] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[#292723] dark:text-[#F5F0E6]">{ws.name}</p>
                      <p className="text-[12px] text-[#665F54] dark:text-[#A9A193] truncate">
                        {ws.academicYear}
                      </p>
                    </div>
                    {isCurrent && <Check className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />}
                  </button>
                );
              })}

              {onCreateWorkspace && (
                <div className="border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] mt-1 pt-1 px-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setWsMenuOpen(false);
                      setMobileOpen(false);
                      onCreateWorkspace();
                    }}
                    className="w-full px-2 py-1.5 flex items-center gap-2 text-[13px] font-medium text-[#FF6A00] hover:bg-[#EAE2D3]/70 dark:hover:bg-[#24221E] rounded-lg transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New workspace
                  </button>
                </div>
              )}
              <div className="px-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setWsMenuOpen(false);
                    handleNavClick('settings');
                  }}
                  className="w-full px-2 py-1.5 flex items-center gap-2 text-[13px] text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] hover:bg-[#EAE2D3]/70 dark:hover:bg-[#24221E] rounded-lg transition-colors"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Manage workspaces
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <nav
        aria-label="Primary"
        className={`flex-1 overflow-y-auto py-3 ${collapsed ? 'px-2 space-y-3' : 'px-3 space-y-5'}`}
      >
        {GROUPS.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group);
          return (
            <div key={group}>
              {!collapsed && (
                <p className="px-3 mb-1.5 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] tracking-wide">
                  {group}
                </p>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = NAV_ICONS[item.id];
                  const isActive = item.id === activeSection;
                  const isNotesStudio = item.id === 'notesStudio';
                  const showRunningDot = isNotesStudio && studioJobState === 'running';
                  const showReadyBadge = isNotesStudio && studioJobState === 'ready';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (showReadyBadge && onOpenReadyNotesDraft) {
                          onOpenReadyNotesDraft();
                          setMobileOpen(false);
                          setWsMenuOpen(false);
                        } else {
                          handleNavClick(item.id);
                        }
                      }}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={
                        collapsed
                          ? `${item.label}${showRunningDot ? ' (generating notes)' : showReadyBadge ? ' (Notes ready)' : ''}`
                          : undefined
                      }
                      title={
                        collapsed
                          ? `${item.label}${showRunningDot ? ' · Generating notes…' : showReadyBadge ? ' · Notes ready' : !item.built ? ` (Stage ${item.stage})` : ''}`
                          : undefined
                      }
                      className={`relative w-full flex items-center rounded-xl transition-colors ${
                        collapsed
                          ? 'justify-center p-2.5'
                          : 'justify-between gap-2 px-3 py-2 text-[15px] text-left'
                      } ${
                        isActive
                          ? 'bg-[#FF6A00] text-[#292723] font-medium'
                          : item.built
                          ? 'text-[#292723] dark:text-[#F5F0E6] hover:bg-[#EAE2D3] dark:hover:bg-[#191815]'
                          : 'text-[#665F54] dark:text-[#A9A193] hover:bg-[#EAE2D3]/70 dark:hover:bg-[#191815]/70'
                      }`}
                    >
                      <span className={`flex items-center min-w-0 ${collapsed ? '' : 'gap-2.5'}`}>
                        <Icon className="w-4 h-4 shrink-0" />
                        {!collapsed && (
                          <span className="truncate whitespace-nowrap">{item.label}</span>
                        )}
                      </span>
                      {showRunningDot && (
                        <span
                          className={`relative flex h-2.5 w-2.5 shrink-0 ${
                            collapsed ? 'absolute top-1.5 right-1.5' : ''
                          }`}
                          title="AI notes generation running"
                          aria-label="Generating notes"
                        >
                          <span
                            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                              isActive ? 'bg-[#292723]' : 'bg-[#FF6A00]'
                            }`}
                          />
                          <span
                            className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                              isActive ? 'bg-[#292723]' : 'bg-[#FF6A00]'
                            }`}
                          />
                        </span>
                      )}
                      {showReadyBadge && !collapsed && (
                        <span
                          className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-md shrink-0 whitespace-nowrap ${
                            isActive
                              ? 'bg-[#292723] text-[#F5F0E6]'
                              : 'bg-[#0F766E] text-[#FCF9F4]'
                          }`}
                        >
                          Notes ready
                        </span>
                      )}
                      {showReadyBadge && collapsed && (
                        <span
                          className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[#0F766E]"
                          aria-label="Notes ready"
                        />
                      )}
                      {!collapsed && !item.built && !showRunningDot && !showReadyBadge && (
                        <span
                          className={`text-[13px] tabular-nums shrink-0 ${
                            isActive
                              ? 'text-[#292723]/75'
                              : 'text-[#665F54]/80 dark:text-[#A9A193]/70'
                          }`}
                        >
                          S{item.stage}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {!collapsed ? (
        <div className="px-5 py-4 border-t border-[#DDD4C3] dark:border-[#2F2C27] shrink-0 space-y-1">
          <div className="text-[13px] text-[#665F54] dark:text-[#A9A193] truncate">
            {saveStatus === 'saving' && 'Saving changes…'}
            {saveStatus === 'saved' && 'All changes saved'}
            {saveStatus === 'error' && (
              <span className="text-[#FF6A00] font-medium">Save failed — retry</span>
            )}
            {saveStatus === 'idle' && 'Synced with cloud'}
          </div>
          <div className="text-[13px] text-[#292723] dark:text-[#F5F0E6] font-medium truncate pt-0.5">
            {userDisplayName || workspace.studentName || 'Student'}
          </div>
          <div className="text-[13px] text-[#665F54] dark:text-[#A9A193] truncate">
            {userEmail}
          </div>
        </div>
      ) : (
        <div
          className="px-2 py-3 border-t border-[#DDD4C3] dark:border-[#2F2C27] flex justify-center shrink-0"
          title={`${userDisplayName || workspace.studentName || 'Student'} (${userEmail})`}
        >
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              saveStatus === 'error'
                ? 'bg-[#FF6A00]'
                : saveStatus === 'saving'
                ? 'bg-[#665F54] animate-pulse'
                : 'bg-[#292723] dark:bg-[#F5F0E6]/70'
            }`}
            aria-label={
              saveStatus === 'saving'
                ? 'Saving changes'
                : saveStatus === 'error'
                ? 'Save failed'
                : 'Synced with cloud'
            }
          />
        </div>
      )}
    </div>
  );

  return (
    <div
      className={`${
        fullBleed ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      } flex bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6]`}
    >
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-[#DDD4C3] dark:border-[#2F2C27] sticky top-0 ${
          fullBleed ? 'h-full' : 'h-screen'
        } transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[256px]'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#10100E]/60 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[276px] max-w-[85vw] h-full border-r border-[#DDD4C3] dark:border-[#2F2C27] z-10 shadow-2xl">
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className={`flex-1 min-w-0 flex flex-col ${fullBleed ? 'min-h-0 overflow-hidden' : ''}`}>
        <header
          className={`${
            fullBleed ? 'shrink-0' : 'sticky top-0'
          } z-30 h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 bg-[#F5F0E6]/95 dark:bg-[#10100E]/95 backdrop-blur border-b border-[#DDD4C3] dark:border-[#2F2C27]`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="relative lg:hidden p-2 -ml-2 text-[#292723] dark:text-[#F5F0E6] hover:bg-[#EAE2D3] dark:hover:bg-[#191815] rounded-xl shrink-0"
            >
              <Menu className="w-5 h-5" />
              {studioJobState === 'running' && (
                <span
                  className="absolute top-1.5 right-1.5 flex h-2.5 w-2.5"
                  aria-label="Notes Studio generating"
                >
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FF6A00] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FF6A00]" />
                </span>
              )}
              {studioJobState === 'ready' && (
                <span
                  className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[#0F766E]"
                  aria-label="Notes ready"
                />
              )}
            </button>
            <div className="flex items-center gap-2.5 text-[15px] min-w-0">
              <GradlyLogo variant="symbol" heightClass="h-5" />
              <span className="hidden sm:inline font-medium text-[#665F54] dark:text-[#A9A193] whitespace-nowrap shrink-0">
                Gradly
              </span>
              <span className="hidden sm:inline text-[#DDD4C3] dark:text-[#2F2C27]" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-[#292723] dark:text-[#F5F0E6] truncate whitespace-nowrap">
                {breadcrumbLabel ?? activeItem.label}
              </span>
            </div>
            {studioJobState === 'running' && (
              <button
                type="button"
                onClick={() => handleNavClick('notesStudio')}
                className="lg:hidden inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#FF6A00]/15 text-[12px] font-semibold text-[#FF6A00] shrink-0 whitespace-nowrap"
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FF6A00] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#FF6A00]" />
                </span>
                Notes Studio
              </button>
            )}
            {studioJobState === 'ready' && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenReadyNotesDraft) onOpenReadyNotesDraft();
                  else handleNavClick('notesStudio');
                }}
                className="lg:hidden inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0F766E] text-[#FCF9F4] text-[12px] font-semibold shrink-0 whitespace-nowrap"
              >
                Notes ready
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 print:hidden">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search subjects, chapters, and sections"
              className="inline-flex items-center gap-2 px-3 py-2 text-[13px] sm:text-[15px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden md:inline text-[13px] font-sans tabular-nums text-[#665F54] dark:text-[#A9A193] pl-1">
                ⌘K
              </kbd>
            </button>

            {onNavigateRoute && (
              <NotificationsPopover
                workspaceId={workspace.id}
                notifications={notifications}
                onNavigateRoute={onNavigateRoute}
              />
            )}

            {onOpenShortcuts && (
              <button
                type="button"
                onClick={onOpenShortcuts}
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
                className="hidden sm:inline-flex p-2 text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl transition-colors shrink-0"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenQuickAdd}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-[13px] sm:text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 stroke-[2.5] shrink-0" />
              <span className="hidden sm:inline">Quick Add</span>
              <span className="sm:hidden">Add</span>
            </button>
          </div>
        </header>

        <main
          className={
            fullBleed
              ? 'flex-1 min-h-0 overflow-hidden w-full flex flex-col'
              : `flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8 ${hasActiveTimer ? 'pb-28' : ''} max-w-[1360px] w-full mx-auto`
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}
