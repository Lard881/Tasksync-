import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Check,
  CheckCircle2,
  Crown,
  Edit3,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';

export function WorkspacesListPage() {
  const navigate = useNavigate();
  const {
    workspaces,
    activeWorkspace,
    loadingWorkspaces,
    selectWorkspace,
    renameWorkspace,
    deleteWorkspace,
    leaveWorkspace,
  } = useWorkspace();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<{
    id: string;
    mode: 'delete' | 'leave';
  } | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleOpenWorkspace = (workspaceId: string) => {
    selectWorkspace(workspaceId);
    navigate('/tasks');
  };

  const handleRenameSubmit = async (e: FormEvent, workspaceId: string) => {
    e.preventDefault();
    setError(null);
    setSavingId(workspaceId);
    try {
      await renameWorkspace(workspaceId, editName);
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename workspace.');
    } finally {
      setSavingId(null);
    }
  };

  const handleConfirmAction = async (workspaceId: string, mode: 'delete' | 'leave') => {
    setError(null);
    setBusyActionId(workspaceId);
    try {
      if (mode === 'delete') {
        await deleteWorkspace(workspaceId);
      } else {
        await leaveWorkspace(workspaceId);
      }
      setConfirmAction(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === 'delete'
          ? 'Could not delete workspace.'
          : 'Could not leave workspace.'
      );
    } finally {
      setBusyActionId(null);
    }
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

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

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
            const isEditing = editingId === ws.id;
            const isConfirming = confirmAction?.id === ws.id;

            return (
              <div
                key={ws.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-all ${
                  isActive
                    ? 'border-accent-primary bg-accent-soft/40 ring-1 ring-accent-primary'
                    : 'border-border-subtle bg-bg-surface hover:border-border-strong'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => handleRenameSubmit(e, ws.id)}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            required
                            maxLength={60}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-bg-canvas px-2.5 py-1 text-sm text-text-primary focus:border-accent-primary focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={savingId === ws.id}
                            aria-label="Save workspace name"
                            className="rounded-lg bg-accent-primary p-1.5 text-white hover:bg-accent-primary-hover disabled:opacity-60 cursor-pointer"
                          >
                            {savingId === ws.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel rename"
                            className="rounded-lg p-1.5 text-text-muted hover:bg-bg-subtle cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenWorkspace(ws.id)}
                          className="block w-full truncate text-left text-base font-semibold text-text-primary hover:text-accent-primary cursor-pointer"
                        >
                          {ws.name}
                        </button>
                      )}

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

                    <div className="flex shrink-0 items-center gap-1">
                      {isActive && (
                        <span className="mr-1 inline-flex items-center gap-1 rounded-full bg-accent-primary px-2.5 py-0.5 text-[11px] font-medium text-white">
                          <CheckCircle2 className="h-3 w-3" />
                          Active
                        </span>
                      )}

                      {ws.role === 'owner' && !isEditing && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(ws.id);
                              setEditName(ws.name);
                              setConfirmAction(null);
                              setError(null);
                            }}
                            aria-label={`Rename ${ws.name}`}
                            className="rounded-lg p-1.5 text-text-muted hover:bg-bg-subtle hover:text-text-primary cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmAction({ id: ws.id, mode: 'delete' });
                              setEditingId(null);
                              setError(null);
                            }}
                            aria-label={`Delete ${ws.name}`}
                            className="rounded-lg p-1.5 text-text-muted hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}

                      {ws.role === 'member' && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmAction({ id: ws.id, mode: 'leave' });
                            setError(null);
                          }}
                          aria-label={`Leave ${ws.name}`}
                          className="rounded-lg p-1.5 text-text-muted hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="space-y-2 rounded-lg border border-red-300/60 bg-red-50 p-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200">
                      <p>
                        {confirmAction.mode === 'delete'
                          ? 'Delete this workspace, all tasks/files, and remove every member?'
                          : 'Remove yourself from this workspace? Other members stay intact.'}
                      </p>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmAction(null)}
                          disabled={busyActionId === ws.id}
                          className="rounded px-2 py-1 font-medium hover:bg-black/5 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirmAction(ws.id, confirmAction.mode)}
                          disabled={busyActionId === ws.id}
                          className="inline-flex items-center gap-1 rounded bg-red-600 px-2.5 py-1 font-medium text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                        >
                          {busyActionId === ws.id && (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          )}
                          {confirmAction.mode === 'delete' ? 'Delete' : 'Leave'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenWorkspace(ws.id)}
                  className="mt-4 text-left text-xs font-medium text-accent-primary hover:underline cursor-pointer"
                >
                  {isActive ? 'Open task board →' : 'Switch to workspace →'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
