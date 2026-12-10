import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { fetchTaskById, updateTask } from '../../lib/tasksApi';
import { AssigneePicker } from '../../components/tasks/AssigneePicker';
import type { TaskPriority, TaskStatus } from '../../types/database';

const PRIORITIES: { id: TaskPriority; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const STATUSES: { id: TaskStatus; label: string }[] = [
  { id: 'todo', label: 'To Do' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'done', label: 'Done' },
];

export function EditTaskPage() {
  const { taskId = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeRole, members } = useWorkspace();

  const [loading, setLoading] = useState(true);
  const [createdBy, setCreatedBy] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const task = await fetchTaskById(taskId);
        if (!active) return;
        if (!task) {
          setError('Task not found.');
          setLoading(false);
          return;
        }
        setTitle(task.title);
        setDescription(task.description ?? '');
        setStatus(task.status);
        setPriority(task.priority);
        setDueDate(task.due_date ?? '');
        setAssigneeIds(task.assignees.map((a) => a.user_id));
        setCreatedBy(task.created_by);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not load task.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [taskId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Task title is required.');
      return;
    }

    setSubmitting(true);
    try {
      await updateTask({
        taskId,
        title,
        description: description || null,
        status,
        priority,
        dueDate: dueDate || null,
        assigneeIds,
      });
      navigate(`/tasks/${taskId}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-accent-primary" />
      </div>
    );
  }

  const canEdit = activeRole === 'owner' || createdBy === user?.id;
  if (!canEdit) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center space-y-3">
        <h1 className="text-base font-semibold text-text-primary">Permission Required</h1>
        <p className="text-xs text-text-muted">
          Only the workspace owner or the task creator can edit or reassign this task.
        </p>
        <Link
          to={`/tasks/${taskId}`}
          className="inline-flex items-center justify-center rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white"
        >
          Back to Task Detail
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        to={`/tasks/${taskId}`}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text-primary"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Task Detail
      </Link>

      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
          Edit Task
        </h1>
        <p className="mt-0.5 text-sm text-text-muted">Update details, status, and assignees.</p>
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
          <label htmlFor="edit-title" className="block text-xs font-medium text-text-secondary">
            Title
          </label>
          <input
            id="edit-title"
            type="text"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="edit-description"
            className="block text-xs font-medium text-text-secondary"
          >
            Description
          </label>
          <textarea
            id="edit-description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-text-secondary">Status</span>
          <div className="grid grid-cols-3 gap-2">
            {STATUSES.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setStatus(option.id)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  status === option.id
                    ? 'border-accent-primary bg-accent-soft text-accent-soft-text'
                    : 'border-border-subtle bg-bg-canvas text-text-secondary hover:border-border-strong'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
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
            <label htmlFor="edit-due" className="block text-xs font-medium text-text-secondary">
              Due date
            </label>
            <input
              id="edit-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2 text-sm text-text-primary focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
            />
          </div>
        </div>

        <div className="space-y-2 border-t border-border-subtle pt-4">
          <span className="block text-xs font-medium text-text-secondary">Assign Members</span>
          <AssigneePicker
            members={members}
            selectedIds={assigneeIds}
            onChange={setAssigneeIds}
            currentUserId={user?.id}
          />
        </div>

        <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <Link
            to={`/tasks/${taskId}`}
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
              <Save className="h-4 w-4" />
            )}
            {submitting ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
