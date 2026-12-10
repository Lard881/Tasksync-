import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  Crown,
  KeyRound,
  Loader2,
  Plus,
  User,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';

export function WorkspacesListPage() {
  const navigate = useNavigate();
  const { workspaces, activeWorkspace, loadingWorkspaces, selectWorkspace } = useWorkspace();

  const handleOpenWorkspace = (workspaceId: string) => {
    selectWorkspace(workspaceId);
    navigate('/tasks');
  };

  if (loadingWorkspaces) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-accent-primary" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
            Your Workspaces
          </h1>
          <p className="mt-0.5 text-sm text-text-muted">
            Switch between groups, create a new workspace, or join using a 6-character code.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/workspaces/join"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3.5 py-2 text-xs font-medium text-text-primary hover:bg-bg-subtle transition-colors"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Join by Code
          </Link>
          <Link
            to="/workspaces/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Workspace
          </Link>
        </div>
      </div>

      {workspaces.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-strong bg-bg-surface p-8 text-center sm:p-10">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-text">
            <Building2 className="h-6 w-6" />
          </div>
          <h2 className="text-base font-semibold text-text-primary">
            You aren&apos;t in any workspace yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-text-muted">
            Create a workspace for your team or enter a 6-character invite code shared by a
            workspace owner.
          </p>
          <div className="mt-5 flex flex-col justify-center gap-2.5 sm:flex-row">
            <Link
              to="/workspaces/new"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover transition-colors"
            >
              <Plus className="h-4 w-4" />
              Create Workspace
            </Link>
            <Link
              to="/workspaces/join"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-border-subtle bg-bg-canvas px-4 py-2.5 text-sm font-medium text-text-primary hover:bg-bg-subtle transition-colors"
            >
              <KeyRound className="h-4 w-4" />
              Join by Code
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {workspaces.map((ws) => {
            const isActive = activeWorkspace?.id === ws.id;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => handleOpenWorkspace(ws.id)}
                className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-all cursor-pointer ${
                  isActive
                    ? 'border-accent-primary bg-accent-soft/40 ring-1 ring-accent-primary'
                    : 'border-border-subtle bg-bg-surface hover:border-border-strong'
                }`}
              >
                <div className="flex w-full items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-text-primary">
                      {ws.name}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ${
                          ws.role === 'owner'
                            ? 'bg-accent-soft text-accent-soft-text'
                            : 'bg-bg-subtle text-text-secondary'
                        }`}
                      >
                        {ws.role === 'owner' ? (
                          <Crown className="h-3 w-3" />
                        ) : (
                          <User className="h-3 w-3" />
                        )}
                        {ws.role}
                      </span>
                      {ws.role === 'owner' && (
                        <span className="rounded-md bg-bg-subtle px-2 py-0.5 font-mono text-[11px] text-text-muted">
                          Code: {ws.invite_code}
                        </span>
                      )}
                    </div>
                  </div>

                  {isActive && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-primary px-2.5 py-0.5 text-[11px] font-medium text-white">
                      <CheckCircle2 className="h-3 w-3" />
                      Active
                    </span>
                  )}
                </div>

                <p className="mt-4 text-xs font-medium text-accent-primary">
                  {isActive ? 'Open task board →' : 'Switch to workspace →'}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
