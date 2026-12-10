import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Loader2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';

export function JoinByCodePage() {
  const navigate = useNavigate();
  const { joinWorkspaceByCode } = useWorkspace();

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleaned = code.trim().toUpperCase();
    if (cleaned.length !== 6) {
      setError('Please enter the full 6-character invite code.');
      return;
    }

    setSubmitting(true);
    try {
      await joinWorkspaceByCode(cleaned);
      navigate('/tasks', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <Link
        to="/workspaces"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text-primary"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Workspaces
      </Link>

      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
          Join Workspace by Code
        </h1>
        <p className="mt-0.5 text-sm text-text-muted">
          Enter the 6-character code shared by your workspace owner.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-border-subtle bg-bg-surface p-6 space-y-5"
      >
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="invite-code" className="block text-xs font-medium text-text-secondary">
            6-character invite code
          </label>
          <input
            id="invite-code"
            type="text"
            required
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            placeholder="AB12CD"
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-4 py-3 text-center font-mono text-lg font-semibold uppercase tracking-[0.35em] text-text-primary placeholder:tracking-normal placeholder:text-sm placeholder:font-sans placeholder:text-text-muted focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || code.trim().length !== 6}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 transition-colors cursor-pointer"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <KeyRound className="h-4 w-4" />
          )}
          {submitting ? 'Joining workspace...' : 'Join Workspace'}
        </button>
      </form>
    </div>
  );
}
