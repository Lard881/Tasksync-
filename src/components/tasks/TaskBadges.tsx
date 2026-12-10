import { Calendar } from 'lucide-react';
import type { TaskPriority, TaskStatus } from '../../types/database';
import type { TaskAssigneeWithProfile } from '../../lib/tasksApi';

export function isTaskOverdue(dueDate: string | null, status: TaskStatus): boolean {
  if (!dueDate || status === 'done') return false;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  return dueDate < today;
}

export function DueDateBadge({
  dueDate,
  status,
  fullDate = false,
}: {
  dueDate: string | null;
  status: TaskStatus;
  fullDate?: boolean;
}) {
  if (!dueDate) return null;
  const overdue = isTaskOverdue(dueDate, status);
  const formatted = new Date(dueDate + 'T00:00:00').toLocaleDateString(
    undefined,
    fullDate ? undefined : { month: 'short', day: 'numeric' }
  );

  if (overdue) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300">
        <Calendar className="h-3 w-3" />
        Overdue · {formatted}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-xs text-text-muted">
      <Calendar className="h-3.5 w-3.5" />
      {fullDate ? `Due ${formatted}` : formatted}
    </span>
  );
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return 'TS';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const PRIORITY_STYLES: Record<TaskPriority, { label: string; className: string }> = {
  low: {
    label: 'Low',
    className: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
  medium: {
    label: 'Medium',
    className: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  },
  high: {
    label: 'High',
    className: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
  },
};

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const style = PRIORITY_STYLES[priority];
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${style.className}`}
    >
      {style.label}
    </span>
  );
}

const STATUS_STYLES: Record<TaskStatus, { label: string; className: string }> = {
  todo: {
    label: 'To Do',
    className: 'bg-bg-subtle text-text-secondary',
  },
  in_progress: {
    label: 'In Progress',
    className: 'bg-accent-soft text-accent-soft-text',
  },
  done: {
    label: 'Done',
    className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${style.className}`}
    >
      {style.label}
    </span>
  );
}

export function AssigneeAvatars({ assignees }: { assignees: TaskAssigneeWithProfile[] }) {
  if (assignees.length === 0) {
    return (
      <span className="inline-flex items-center rounded-full bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-text-muted">
        Open
      </span>
    );
  }

  const visible = assignees.slice(0, 3);
  const overflow = assignees.length - visible.length;

  return (
    <div className="flex items-center gap-1.5">
      <div className="flex -space-x-1.5">
        {visible.map((assignee) => {
          const name = assignee.profile?.full_name ?? 'Member';
          return (
            <span
              key={assignee.user_id}
              title={name}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-bg-surface bg-accent-soft text-[10px] font-semibold text-accent-soft-text"
            >
              {getInitials(name)}
            </span>
          );
        })}
        {overflow > 0 && (
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-bg-surface bg-bg-subtle text-[10px] font-semibold text-text-secondary">
            +{overflow}
          </span>
        )}
      </div>
      {assignees.length >= 2 && (
        <span className="text-[11px] text-text-muted">Shared</span>
      )}
    </div>
  );
}
