import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Crown, Loader2, LogOut, Trash2, User, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';

function getInitials(name: string | null | undefined): string {
  if (!name) return 'TS';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function MembersPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    activeWorkspace,
    activeRole,
    members,
    loadingMembers,
    refreshMembers,
    removeMember,
    leaveWorkspace,
  } = useWorkspace();

  useEffect(() => {
    if (activeWorkspace?.id) {
      void refreshMembers(true);
    }
  }, [activeWorkspace?.id, refreshMembers]);

  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ownerCount = members.filter((m) => m.role === 'owner').length;
  const isSoleOwner = activeRole === 'owner' && ownerCount <= 1;

  const handleLeave = async () => {
    if (!activeWorkspace) return;
    setError(null);
    setLeaving(true);
    try {
      await leaveWorkspace(activeWorkspace.id);
      navigate('/workspaces', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not leave workspace.');
      setLeaving(false);
    }
  };

  const handleRemove = async (memberId: string) => {
    setError(null);
    setRemovingId(memberId);
    try {
      await removeMember(memberId);
      setConfirmRemoveId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove member.');
    } finally {
      setRemovingId(null);
    }
  };

  if (!activeWorkspace) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-dashed border-border-strong bg-bg-surface p-8 text-center space-y-3">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-text">
          <Users className="h-5 w-5" />
        </div>
        <h1 className="text-base font-semibold text-text-primary">No workspace selected</h1>
        <p className="text-xs text-text-muted">
          Create or join a workspace to collaborate with group members.
        </p>
        <Link
          to="/workspaces"
          className="inline-flex items-center justify-center rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover"
        >
          Manage Workspaces
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
            Members
          </h1>
          <p className="mt-0.5 text-sm text-text-muted">
            {members.length} {members.length === 1 ? 'person' : 'people'} in{' '}
            <strong className="text-text-primary">{activeWorkspace.name}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeRole === 'owner' && (
            <Link
              to="/invite"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover transition-colors"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Invite Members
            </Link>
          )}
          {!isSoleOwner && !confirmLeave && (
            <button
              type="button"
              onClick={() => setConfirmLeave(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Leave Workspace
            </button>
          )}
        </div>
      </div>

      {confirmLeave && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-red-300/60 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200">
          <span>
            Leave <strong>{activeWorkspace.name}</strong>? You will lose access until re-invited.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmLeave(false)}
              disabled={leaving}
              className="rounded-lg px-2.5 py-1.5 font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleLeave}
              disabled={leaving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
            >
              {leaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm Leave
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {loadingMembers ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-accent-primary" />
        </div>
      ) : (
        <div className="divide-y divide-border-subtle rounded-2xl border border-border-subtle bg-bg-surface">
          {members.map((member) => {
            const isSelf = member.user_id === user?.id;
            const displayName = member.profile?.full_name || 'TaskSync User';
            const canRemove = activeRole === 'owner' && !isSelf;

            return (
              <div
                key={member.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-soft-text">
                    {getInitials(displayName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-text-primary">
                        {displayName}
                      </p>
                      {isSelf && (
                        <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-[10px] font-medium text-text-muted">
                          You
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-text-muted">
                      Joined {new Date(member.joined_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                      member.role === 'owner'
                        ? 'bg-accent-soft text-accent-soft-text'
                        : 'bg-bg-subtle text-text-secondary'
                    }`}
                  >
                    {member.role === 'owner' ? (
                      <Crown className="h-3.5 w-3.5" />
                    ) : (
                      <User className="h-3.5 w-3.5" />
                    )}
                    {member.role}
                  </span>

                  {canRemove && (
                    <>
                      {confirmRemoveId === member.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(null)}
                            disabled={removingId === member.id}
                            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-text-muted hover:bg-bg-subtle cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemove(member.id)}
                            disabled={removingId === member.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                          >
                            {removingId === member.id && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            Remove
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(member.id)}
                          aria-label={`Remove ${displayName}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
