import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, FolderCheck, Loader2, Plus } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';

export function CreateWorkspacePage() {
  const navigate = useNavigate();
  const { createWorkspace } = useWorkspace();

  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Please enter a workspace name.');
      return;
    }

    setSubmitting(true);
    try {
      await createWorkspace(name);
      navigate('/tasks', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create workspace.');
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
          Create Workspace
        </h1>
        <p className="mt-0.5 text-sm text-text-muted">
          Start a shared space for your team, club, or organization.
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
          <label
            htmlFor="workspace-name"
            className="block text-xs font-medium text-text-secondary"
          >
            Workspace name
          </label>
          <input
            id="workspace-name"
            type="text"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Marketing Launch Team"
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
          />
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-bg-subtle p-3.5 text-xs text-text-secondary">
          <FolderCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-primary" />
          <span>
            TaskSync will automatically assign you as <strong>Owner</strong>, generate a unique
            6-character invite code, and create a pinned <strong>&ldquo;Task Evidence&rdquo;</strong>{' '}
            folder in Documents.
          </span>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 transition-colors cursor-pointer"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          {submitting ? 'Creating workspace...' : 'Create Workspace'}
        </button>
      </form>
    </div>
  );
}
