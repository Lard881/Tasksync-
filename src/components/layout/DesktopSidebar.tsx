import { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Check,
  CheckSquare,
  ChevronDown,
  FolderOpen,
  KeyRound,
  Layers,
  Lock,
  MessageSquare,
  Plus,
  Settings,
  UserPlus,
  Users,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { TaskFilter } from '../../types/database';

interface DesktopSidebarProps {
  activeTaskFilter: TaskFilter;
  onSelectTaskFilter: (filter: TaskFilter) => void;
}

const TASK_FILTER_OPTIONS: { id: TaskFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'mine', label: 'Mine' },
  { id: 'open', label: 'Open' },
];

export function DesktopSidebar({
  activeTaskFilter,
  onSelectTaskFilter,
}: DesktopSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { workspaces, activeWorkspace, selectWorkspace, loadingWorkspaces } = useWorkspace();
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const isTasksActive = location.pathname === '/' || location.pathname.startsWith('/tasks');

  const navLinkClass = (isActive: boolean) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-accent-soft text-accent-soft-text'
        : 'text-text-secondary hover:bg-bg-subtle hover:text-text-primary'
    }`;

  return (
    <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-border-subtle md:bg-bg-surface">
      {/* Brand + Workspace Switcher + Invite */}
      <div className="border-b border-border-subtle p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img
              src="/icons/icon-192.svg"
              alt="TaskSync logo"
              className="h-7 w-7 rounded-lg"
            />
            <span className="text-sm font-semibold tracking-tight text-text-primary">
              TaskSync
            </span>
          </div>
          {activeWorkspace && (
            <button
              type="button"
              onClick={() => navigate('/invite')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-subtle transition-colors cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5 text-accent-primary" />
              Invite
            </button>
          )}
        </div>

        {/* Workspace Switcher */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setSwitcherOpen((prev) => !prev)}
            className="flex w-full items-center justify-between rounded-lg border border-border-subtle bg-bg-canvas px-3 py-2 text-left hover:border-border-strong transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text-primary">
                {loadingWorkspaces
                  ? 'Loading...'
                  : activeWorkspace?.name ?? 'No workspace selected'}
              </p>
              <p className="text-[11px] capitalize text-text-muted">
                {activeWorkspace ? activeWorkspace.role : 'Create or join a group'}
              </p>
            </div>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-text-muted transition-transform ${
                switcherOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {switcherOpen && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-xl border border-border-subtle bg-bg-surface p-1.5 shadow-lg">
              <p className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-text-muted">
                Workspaces
              </p>

              {workspaces.length === 0 ? (
                <p className="px-2.5 py-2 text-xs text-text-muted">No workspaces yet</p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  {workspaces.map((ws) => (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => {
                        selectWorkspace(ws.id);
                        setSwitcherOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm hover:bg-bg-subtle cursor-pointer"
                    >
                      <span className="truncate text-text-primary">{ws.name}</span>
                      {ws.id === activeWorkspace?.id && (
                        <Check className="h-4 w-4 shrink-0 text-accent-primary" />
                      )}
                    </button>
                  ))}
                </div>
              )}

              <div className="my-1 border-t border-border-subtle" />

              <button
                type="button"
                onClick={() => {
                  setSwitcherOpen(false);
                  navigate('/workspaces');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-text-secondary hover:bg-bg-subtle hover:text-text-primary cursor-pointer"
              >
                <Layers className="h-3.5 w-3.5" />
                All Workspaces
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwitcherOpen(false);
                  navigate('/workspaces/new');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-accent-primary hover:bg-bg-subtle cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Workspace
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwitcherOpen(false);
                  navigate('/workspaces/join');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-text-secondary hover:bg-bg-subtle hover:text-text-primary cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Join by Code
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-5" aria-label="Primary">
        <div className="space-y-1">
          <NavLink to="/members" className={({ isActive }) => navLinkClass(isActive)}>
            <Users className="h-4 w-4 shrink-0" />
            <span>Members</span>
          </NavLink>
        </div>

        <div className="space-y-1">
          <NavLink to="/tasks" className={() => navLinkClass(isTasksActive)}>
            <CheckSquare className="h-4 w-4 shrink-0" />
            <span>Tasks</span>
          </NavLink>

          {/* Task Filters (All, Mine, Open) */}
          <div className="ml-6 space-y-0.5 border-l border-border-subtle pl-3 pt-1">
            {TASK_FILTER_OPTIONS.map((filter) => {
              const isSelected = isTasksActive && activeTaskFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => {
                    onSelectTaskFilter(filter.id);
                    if (!isTasksActive) navigate('/tasks');
                  }}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-accent-soft text-accent-soft-text'
                      : 'text-text-muted hover:bg-bg-subtle hover:text-text-primary'
                  }`}
                >
                  <span>{filter.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          <NavLink to="/documents" className={({ isActive }) => navLinkClass(isActive)}>
            <FolderOpen className="h-4 w-4 shrink-0" />
            <span>Documents</span>
          </NavLink>

          <NavLink to="/chat" className={({ isActive }) => navLinkClass(isActive)}>
            <MessageSquare className="h-4 w-4 shrink-0" />
            <span className="flex-1">Chat</span>
            <Lock className="h-3 w-3 shrink-0 opacity-70" aria-label="End-to-End Encrypted" />
          </NavLink>
        </div>
      </nav>

      {/* Bottom Settings Link */}
      <div className="border-t border-border-subtle p-3">
        <NavLink to="/settings" className={({ isActive }) => navLinkClass(isActive)}>
          <Settings className="h-4 w-4 shrink-0" />
          <span>Settings</span>
        </NavLink>
      </div>
    </aside>
  );
}
