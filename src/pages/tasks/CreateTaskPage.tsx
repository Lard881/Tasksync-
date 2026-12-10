import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { createTask } from '../../lib/tasksApi';
import { AssigneePicker } from '../../components/tasks/AssigneePicker';
import type { TaskPriority } from '../../types/database';

const PRIORITIES: { id: TaskPriority; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

export function CreateTaskPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeWorkspace, members } = useWorkspace();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!activeWorkspace) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center space-y-3">
        <h1 className="text-base font-semibold text-text-primary">No workspace selected</h1>
        <p className="text-xs text-text-muted">Select or create a workspace before creating tasks.</p>
        <Link
          to="/workspaces"
          className="inline-flex items-center justify-center rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover"
        >
          Go to Workspaces
        </Link>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!user?.id) return;
    if (!title.trim()) {
      setError('Task title is required.');
      return;
    }

    setSubmitting(true);
    try {
      await createTask({
        workspaceId: activeWorkspace.id,
        createdBy: user.id,
        title,
        description: description || null,
        priority,
        dueDate: dueDate || null,
        assigneeIds,
      });
      navigate('/tasks', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        to="/tasks"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text-primary"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Task Board
      </Link>

      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
          Create Task
        </h1>
        <p className="mt-0.5 text-sm text-text-muted">
          Add a task to <strong className="text-text-primary">{activeWorkspace.name}</strong>.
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
          <label htmlFor="task-title" className="block text-xs font-medium text-text-secondary">
            Title
          </label>
          <input
            id="task-title"
            type="text"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Prepare Q1 launch announcement"
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="task-description"
            className="block text-xs font-medium text-text-secondary"
          >
            Description <span className="text-text-muted">(optional)</span>
          </label>
          <textarea
            id="task-description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add context, acceptance criteria, or helpful links..."
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-text-secondary">Priority</span>
            <div className="grid grid-cols-3 gap-2">
              {PRIORITIES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setPriority(option.id)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    priority === option.id
                      ? 'border-accent-primary bg-accent-soft text-accent-soft-text'
                      : 'border-border-subtle bg-bg-canvas text-text-secondary hover:border-border-strong'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="task-due" className="block text-xs font-medium text-text-secondary">
              Due date <span className="text-text-muted">(optional)</span>
            </label>
            <input
              id="task-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2 text-sm text-text-primary focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
            />
          </div>
        </div>

        <div className="space-y-2 border-t border-border-subtle pt-4">
          <span className="block text-xs font-medium text-text-secondary">
            Assign Members <span className="text-text-muted">(leave empty for Open pool)</span>
          </span>
          <AssigneePicker
            members={members}
            selectedIds={assigneeIds}
            onChange={setAssigneeIds}
            currentUserId={user?.id}
          />
        </div>

        <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <Link
            to="/tasks"
            className="inline-flex items-center justify-center rounded-lg border border-border-subtle px-4 py-2.5 text-sm font-medium text-text-secondary hover:bg-bg-subtle"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            {submitting ? 'Creating...' : 'Create Task'}
          </button>
        </div>
      </form>
    </div>
  );
}
