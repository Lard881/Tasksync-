import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Edit3,
  ExternalLink,
  FileCheck2,
  FileText,
  FolderOpen,
  Hand,
  Loader2,
  Paperclip,
  Play,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useWorkspaceLiveSync } from '../../hooks/useWorkspaceLiveSync';
import {
  claimTask,
  deleteTask,
  fetchTaskById,
  updateTaskStatus,
  type TaskWithAssignees,
} from '../../lib/tasksApi';
import {
  deleteDocumentItem,
  fetchTaskDocuments,
  formatFileSize,
  getDocumentOpenUrl,
} from '../../lib/documentsApi';
import {
  DueDateBadge,
  getInitials,
  PriorityBadge,
  StatusBadge,
} from '../../components/tasks/TaskBadges';
import { AssignMembersModal } from '../../components/tasks/AssignMembersModal';
import type { DocumentItem, TaskStatus } from '../../types/database';

const STATUS_OPTIONS: { id: TaskStatus; label: string }[] = [
  { id: 'todo', label: 'To Do' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'done', label: 'Done' },
];

export function TaskDetailPage() {
  const { taskId = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeRole, members } = useWorkspace();

  const [task, setTask] = useState<TaskWithAssignees | null>(null);
  const [evidenceDocs, setEvidenceDocs] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTask = useCallback(
    async (silent = false) => {
      if (!taskId) return;
      if (!silent) setLoading(true);
      if (!silent) setError(null);
      try {
        const [taskData, docsData] = await Promise.all([
          fetchTaskById(taskId),
          fetchTaskDocuments(taskId),
        ]);
        setTask(taskData);
        setEvidenceDocs(docsData);
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Could not load task.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [taskId]
  );

  useEffect(() => {
    loadTask();
  }, [loadTask]);

  useWorkspaceLiveSync({
    workspaceId: task?.workspace_id,
    tables: ['tasks', 'task_assignees', 'documents'],
    onSync: () => {
      void loadTask(true);
    },
  });

  const handleStatusChange = async (nextStatus: TaskStatus) => {
    if (!task || task.status === nextStatus) return;

    // Marking a task 'done' routes to Submit Evidence / Proof screen
    if (nextStatus === 'done') {
      navigate(`/tasks/${task.id}/evidence`);
      return;
    }

    setUpdatingStatus(true);
    setError(null);
    try {
      await updateTaskStatus(task.id, nextStatus);
      setTask((prev) => (prev ? { ...prev, status: nextStatus } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleClaim = async () => {
    if (!task || !user?.id) return;
    setClaiming(true);
    setError(null);
    try {
      await claimTask(task.id, user.id, task.status);
      await loadTask();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not claim task.');
    } finally {
      setClaiming(false);
    }
  };

  const handleDelete = async () => {
    if (!task) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteTask(task.id);
      navigate('/tasks', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete task.');
      setDeleting(false);
    }
  };

  const handleOpenEvidence = async (doc: DocumentItem) => {
    setError(null);
    setOpeningDocId(doc.id);
    try {
      const url = await getDocumentOpenUrl(doc);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open item.');
    } finally {
      setOpeningDocId(null);
    }
  };

  const handleDeleteEvidence = async (doc: DocumentItem) => {
    setError(null);
    setDeletingDocId(doc.id);
    try {
      await deleteDocumentItem(doc);
      setEvidenceDocs((prev) => prev.filter((item) => item.id !== doc.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete evidence item.');
    } finally {
      setDeletingDocId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-accent-primary" />
      </div>
    );
  }

  if (!task) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center space-y-3">
        <h1 className="text-base font-semibold text-text-primary">Task not found</h1>
        <p className="text-xs text-text-muted">
          This task may have been deleted or you no longer have access to it.
        </p>
        <Link
          to="/tasks"
          className="inline-flex items-center justify-center rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover"
        >
          Back to Task Board
        </Link>
      </div>
    );
  }

  const canEdit = activeRole === 'owner' || task.created_by === user?.id;
  const canDelete = activeRole === 'owner';
  const isOpen = task.assignees.length === 0;
  const isAssignedToMe = task.assignees.some((a) => a.user_id === user?.id);
  const showStartButton = task.status === 'todo' && !isOpen && isAssignedToMe;
  const assignmentModeLabel =
    task.assignees.length === 0
      ? 'Open in Group Pool'
      : task.assignees.length === 1
      ? 'Single Owner'
      : 'Shared Responsibility';
  const evidenceFolderId = evidenceDocs[0]?.folder_id ?? null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/tasks"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Task Board
        </Link>

        <div className="flex items-center gap-2">
          {canEdit && (
            <Link
              to={`/tasks/${task.id}/edit`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-subtle transition-colors"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </Link>
          )}
          {canDelete && !confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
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

      {confirmDelete && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300/60 bg-red-50 p-4 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200">
          <span>Delete this task permanently? This action cannot be undone.</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
              className="rounded-lg px-3 py-1.5 font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
            >
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm Delete
            </button>
          </div>
        </div>
      )}

      {/* Main Task Info Card */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-6 space-y-5">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={task.status} />
            <PriorityBadge priority={task.priority} />
            <DueDateBadge dueDate={task.due_date} status={task.status} fullDate />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
            {task.title}
          </h1>
        </div>

        <div className="rounded-xl bg-bg-canvas p-4 text-sm text-text-secondary whitespace-pre-wrap">
          {task.description || 'No description provided.'}
        </div>

        {/* Status Selector */}
        <div className="space-y-2 border-t border-border-subtle pt-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">Status</span>
            <div className="flex items-center gap-2">
              {showStartButton && (
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => handleStatusChange('in_progress')}
                  className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-soft-text hover:bg-accent-primary hover:text-white transition-colors cursor-pointer"
                >
                  <Play className="h-3 w-3" />
                  Start Task
                </button>
              )}
              {updatingStatus && <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-primary" />}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {STATUS_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                disabled={updatingStatus}
                onClick={() => handleStatusChange(option.id)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  task.status === option.id
                    ? 'border-accent-primary bg-accent-soft text-accent-soft-text'
                    : 'border-border-subtle bg-bg-canvas text-text-secondary hover:border-border-strong'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Assignees Card */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">Assignees</h2>
            <p className="text-xs text-text-muted">{assignmentModeLabel}</p>
          </div>

          <div className="flex items-center gap-2">
            {isOpen && (
              <button
                type="button"
                onClick={handleClaim}
                disabled={claiming}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 transition-colors cursor-pointer"
              >
                {claiming ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Hand className="h-3.5 w-3.5" />
                )}
                + Claim Task
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => setAssignModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2 text-xs font-medium text-text-primary hover:bg-bg-subtle transition-colors cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Assign Members
              </button>
            )}
          </div>
        </div>

        {task.assignees.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-border-strong bg-bg-canvas p-4 text-xs text-text-muted">
            <Users className="h-4 w-4 shrink-0" />
            <span>
              No one is assigned yet. Any workspace member can click <strong>Claim Task</strong>{' '}
              to take ownership, or assign teammates above.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {task.assignees.map((assignee) => {
              const name = assignee.profile?.full_name || 'TaskSync Member';
              const isSelf = assignee.user_id === user?.id;
              return (
                <div
                  key={assignee.user_id}
                  className="flex items-center gap-3 rounded-xl border border-border-subtle bg-bg-canvas px-3.5 py-2.5"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-soft-text">
                    {getInitials(name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text-primary">
                      {name} {isSelf && <span className="text-xs text-text-muted">(You)</span>}
                    </p>
                    <p className="text-[11px] text-text-muted">
                      Assigned {new Date(assignee.assigned_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Task Evidence & Proof Section */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-soft-text">
              <FileCheck2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-text-primary">
                Task Evidence &amp; Proof
              </h2>
              <p className="text-xs text-text-muted">
                {evidenceDocs.length === 0
                  ? 'No proof attached yet.'
                  : `${evidenceDocs.length} ${
                      evidenceDocs.length === 1 ? 'item' : 'items'
                    } archived in Task Evidence`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {evidenceFolderId && (
              <Link
                to={`/documents?folder=${evidenceFolderId}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-canvas px-3 py-2 text-xs font-medium text-text-primary hover:bg-bg-subtle transition-colors"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Open in Vault
              </Link>
            )}
            <Link
              to={`/tasks/${task.id}/evidence`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover transition-colors"
            >
              <Paperclip className="h-3.5 w-3.5" />
              {task.status === 'done' ? 'Attach More Evidence' : 'Submit Evidence / Mark as Done'}
            </Link>
          </div>
        </div>

        {task.completion_note && (
          <div className="rounded-xl bg-bg-canvas p-3.5 text-xs text-text-secondary">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Completion Note
            </p>
            <p className="whitespace-pre-wrap">{task.completion_note}</p>
          </div>
        )}

        {evidenceDocs.length > 0 && (
          <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-bg-canvas">
            {evidenceDocs.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-bg-surface text-accent-primary border border-border-subtle">
                    {doc.item_type === 'file' ? (
                      <FileText className="h-4 w-4" />
                    ) : (
                      <ExternalLink className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text-primary">{doc.name}</p>
                    <p className="text-[11px] text-text-muted">
                      {doc.item_type === 'file'
                        ? formatFileSize(doc.file_size) || 'Uploaded file'
                        : doc.file_url}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  {doc.item_type === 'link' ? (
                    <a
                      href={doc.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-subtle"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenEvidence(doc)}
                      disabled={openingDocId === doc.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-subtle cursor-pointer"
                    >
                      {openingDocId === doc.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ExternalLink className="h-3.5 w-3.5" />
                      )}
                      Open
                    </button>
                  )}

                  {activeRole === 'owner' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteEvidence(doc)}
                      disabled={deletingDocId === doc.id}
                      aria-label={`Delete ${doc.name}`}
                      className="rounded-lg border border-border-subtle bg-bg-surface p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      {deletingDocId === doc.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {assignModalOpen && (
        <AssignMembersModal
          taskId={task.id}
          taskTitle={task.title}
          members={members}
          initialSelectedIds={task.assignees.map((a) => a.user_id)}
          currentUserId={user?.id}
          onClose={() => setAssignModalOpen(false)}
          onSaved={loadTask}
        />
      )}
    </div>
  );
}
