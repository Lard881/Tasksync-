import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, KeyRound, Layers, Plus, UserPlus } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';

export function MobileTopBar() {
  const navigate = useNavigate();
  const { workspaces, activeWorkspace, selectWorkspace, loadingWorkspaces } = useWorkspace();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border-subtle bg-bg-surface px-4 md:hidden">
      <div className="relative min-w-0">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="flex min-w-0 items-center gap-2 rounded-lg py-1 pr-2 text-left cursor-pointer"
        >
          <img
            src="/icons/icon-192.svg"
            alt="TaskSync logo"
            className="h-7 w-7 shrink-0 rounded-lg"
          />
          <span className="truncate text-sm font-semibold text-text-primary">
            {loadingWorkspaces
              ? 'Loading...'
              : activeWorkspace?.name ?? 'Select Workspace'}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-text-muted transition-transform ${
              menuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {menuOpen && (
          <div className="absolute left-0 top-full z-30 mt-2 w-64 rounded-xl border border-border-subtle bg-bg-surface p-1.5 shadow-lg">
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
                      setMenuOpen(false);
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
                setMenuOpen(false);
                navigate('/workspaces');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-text-secondary hover:bg-bg-subtle cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              All Workspaces
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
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
                setMenuOpen(false);
                navigate('/workspaces/join');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-text-secondary hover:bg-bg-subtle cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Join by Code
            </button>
          </div>
        )}
      </div>

      {activeWorkspace && (
        <button
          type="button"
          onClick={() => navigate('/invite')}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-primary-hover transition-colors cursor-pointer"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Invite
        </button>
      )}
    </header>
  );
}
