import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  Link2,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { buildInviteUrl } from '../../lib/workspaceHelpers';

export function ShareInvitePage() {
  const { activeWorkspace, activeRole, regenerateInviteCode } = useWorkspace();
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copyText = async (value: string, field: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setError('Clipboard copy was blocked by your browser. Please select and copy manually.');
    }
  };

  const handleRegenerate = async () => {
    if (!activeWorkspace) return;
    setError(null);
    setRegenerating(true);
    try {
      await regenerateInviteCode(activeWorkspace.id);
      setConfirmRegen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate invite code.');
    } finally {
      setRegenerating(false);
    }
  };

  if (!activeWorkspace) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center space-y-3">
        <h1 className="text-base font-semibold text-text-primary">No workspace selected</h1>
        <p className="text-xs text-text-muted">
          Create or select a workspace before sharing an invite link.
        </p>
        <Link
          to="/workspaces"
          className="inline-flex items-center justify-center rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover"
        >
          Go to Workspaces
        </Link>
      </div>
    );
  }

  if (activeRole !== 'owner') {
    return (
      <div className="mx-auto max-w-lg space-y-5">
        <Link
          to="/tasks"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Tasks
        </Link>

        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-bg-subtle text-text-secondary">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="text-base font-semibold text-text-primary">Owner Permission Required</h1>
          <p className="text-xs text-text-muted">
            Only workspace owners can view, copy, or regenerate the invite code for{' '}
            <strong className="text-text-primary">{activeWorkspace.name}</strong>.
          </p>
        </div>
      </div>
    );
  }

  const inviteUrl = buildInviteUrl(activeWorkspace.invite_code);

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <Link
        to="/tasks"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text-primary"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Tasks
      </Link>

      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
          Share Invite
        </h1>
        <p className="mt-0.5 text-sm text-text-muted">
          Invite teammates to <strong className="text-text-primary">{activeWorkspace.name}</strong>.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* 6-Char Invite Code Card */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">6-Character Invite Code</h2>
          <p className="text-xs text-text-muted">
            Teammates can enter this code on the &ldquo;Join by Code&rdquo; screen.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-canvas px-4 py-3">
          <span className="font-mono text-xl font-bold tracking-[0.3em] text-text-primary">
            {activeWorkspace.invite_code}
          </span>
          <button
            type="button"
            onClick={() => copyText(activeWorkspace.invite_code, 'code')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-primary-hover transition-colors cursor-pointer"
          >
            {copiedField === 'code' ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Code
              </>
            )}
          </button>
        </div>
      </section>

      {/* Direct Invite Link Card */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Direct Invite Link</h2>
          <p className="text-xs text-text-muted">
            If someone opens this link while logged out, they&apos;ll be guided through Sign In or
            Sign Up and added automatically.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border-subtle bg-bg-canvas px-3 py-2 text-xs text-text-secondary">
            <Link2 className="h-3.5 w-3.5 shrink-0 text-text-muted" />
            <span className="truncate">{inviteUrl}</span>
          </div>
          <button
            type="button"
            onClick={() => copyText(inviteUrl, 'link')}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2 text-xs font-medium text-text-primary hover:bg-bg-subtle transition-colors cursor-pointer"
          >
            {copiedField === 'link' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                Copied Link
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Link
              </>
            )}
          </button>
        </div>
      </section>

      {/* Regenerate Code Card */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Regenerate Invite Code</h2>
          <p className="text-xs text-text-muted">
            Invalidate the old code and generate a fresh 6-character code immediately.
          </p>
        </div>

        {!confirmRegen ? (
          <button
            type="button"
            onClick={() => setConfirmRegen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2 text-xs font-medium text-text-primary hover:bg-bg-subtle transition-colors cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Regenerate Code
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
            <span className="flex-1">
              Old invite links will stop working immediately. Continue?
            </span>
            <button
              type="button"
              onClick={() => setConfirmRegen(false)}
              disabled={regenerating}
              className="rounded-lg px-2.5 py-1.5 font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleRegenerate}
              disabled={regenerating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 cursor-pointer"
            >
              {regenerating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm Regenerate
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
