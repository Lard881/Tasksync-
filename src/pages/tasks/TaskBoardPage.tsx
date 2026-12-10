import { useCallback, useEffect, useMemo, useState, type DragEvent, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Hand,
  KeyRound,
  Loader2,
  Play,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useWorkspaceLiveSync } from '../../hooks/useWorkspaceLiveSync';
import { getCachedTasks, setCachedTasks } from '../../lib/viewCache';
import {
  claimTask,
  fetchWorkspaceTasks,
  updateTaskStatus,
  type TaskWithAssignees,
} from '../../lib/tasksApi';
import {
  AssigneeAvatars,
  DueDateBadge,
  PriorityBadge,
  StatusBadge,
} from '../../components/tasks/TaskBadges';
import type { TaskFilter, TaskPriority, TaskStatus } from '../../types/database';

interface TaskBoardPageProps {
  activeFilter: TaskFilter;
  onFilterChange: (filter: TaskFilter) => void;
}

const COLUMNS: { id: TaskStatus; title: string }[] = [
  { id: 'todo', title: 'To Do' },
  { id: 'in_progress', title: 'In Progress' },
  { id: 'done', title: 'Done' },
];

export function TaskBoardPage({ activeFilter, onFilterChange }: TaskBoardPageProps) {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { activeWorkspace, loadingWorkspaces } = useWorkspace();

  const [tasks, setTasks] = useState<TaskWithAssignees[]>(() =>
    activeWorkspace?.id ? getCachedTasks(activeWorkspace.id) ?? [] : []
  );
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = useCallback(
    async (silent = false) => {
      if (!activeWorkspace?.id) {
        setTasks([]);
        return;
      }

      const cached = getCachedTasks(activeWorkspace.id);
      if (cached) {
        setTasks(cached);
      }

      const shouldShowLoader = !silent && !cached;
      if (shouldShowLoader) setLoadingTasks(true);
      setError(null);
      try {
        const data = await fetchWorkspaceTasks(activeWorkspace.id);
        setCachedTasks(activeWorkspace.id, data);
        setTasks(data);
      } catch (err) {
        if (!silent && !cached) {
          setError(err instanceof Error ? err.message : 'Could not load tasks.');
        }
      } finally {
        if (shouldShowLoader) setLoadingTasks(false);
      }
    },
    [activeWorkspace?.id]
  );

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useWorkspaceLiveSync({
    workspaceId: activeWorkspace?.id,
    tables: ['tasks', 'task_assignees'],
    onSync: () => {
      void loadTasks(true);
    },
  });

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (activeFilter === 'open' && task.assignees.length !== 0) return false;
      if (activeFilter === 'mine' && !task.assignees.some((a) => a.user_id === user?.id)) {
        return false;
      }
      if (priorityFilter !== 'all' && task.priority !== priorityFilter) return false;
      if (q) {
        const inTitle = task.title.toLowerCase().includes(q);
        const inDesc = (task.description ?? '').toLowerCase().includes(q);
        if (!inTitle && !inDesc) return false;
      }
      return true;
    });
  }, [tasks, activeFilter, user?.id, priorityFilter, searchQuery]);

  const handleColumnDrop = async (e: DragEvent, targetStatus: TaskStatus) => {
    e.preventDefault();
    setDragOverColumn(null);
    const taskId = e.dataTransfer.getData('text/plain') || draggedTaskId;
    setDraggedTaskId(null);
    if (!taskId) return;

    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === targetStatus) return;

    if (targetStatus === 'done') {
      navigate(`/tasks/${task.id}/evidence`);
      return;
    }

    const previousStatus = task.status;
    setTasks((prev) => {
      const next = prev.map((t) => (t.id === task.id ? { ...t, status: targetStatus } : t));
      if (activeWorkspace?.id) setCachedTasks(activeWorkspace.id, next);
      return next;
    });
    setError(null);
    try {
      await updateTaskStatus(task.id, targetStatus);
      void loadTasks(true);
    } catch (err) {
      setTasks((prev) => {
        const rolledBack = prev.map((t) =>
          t.id === task.id ? { ...t, status: previousStatus } : t
        );
        if (activeWorkspace?.id) setCachedTasks(activeWorkspace.id, rolledBack);
        return rolledBack;
      });
      setError(err instanceof Error ? err.message : 'Could not move task.');
    }
  };

  const handleClaim = async (e: MouseEvent, task: TaskWithAssignees) => {
    e.stopPropagation();
    if (!user?.id || !activeWorkspace?.id) return;

    const previousTasks = tasks;
    const nextStatus: TaskStatus = task.status === 'todo' ? 'in_progress' : task.status;
    setTasks((prev) => {
      const next = prev.map((t) =>
        t.id === task.id
          ? {
              ...t,
              status: nextStatus,
              assignees: t.assignees.some((a) => a.user_id === user.id)
                ? t.assignees
                : [
                    ...t.assignees,
                    {
                      task_id: task.id,
                      user_id: user.id,
                      assigned_at: new Date().toISOString(),
                      profile: {
                        id: user.id,
                        full_name: profile?.full_name ?? 'You',
                        avatar_url: profile?.avatar_url ?? null,
                      },
                    },
                  ],
            }
          : t
      );
      setCachedTasks(activeWorkspace.id, next);
      return next;
    });
    setError(null);
    try {
      await claimTask(task.id, user.id, task.status);
      void loadTasks(true);
    } catch (err) {
      setTasks(previousTasks);
      setCachedTasks(activeWorkspace.id, previousTasks);
      setError(err instanceof Error ? err.message : 'Could not claim task.');
    } finally {
      setClaimingId(null);
    }
  };

  const handleStartTask = async (e: MouseEvent, taskId: string) => {
    e.stopPropagation();
    if (!activeWorkspace?.id) return;

    const previousTasks = tasks;
    setTasks((prev) => {
      const next = prev.map((t) =>
        t.id === taskId ? { ...t, status: 'in_progress' as TaskStatus } : t
      );
      setCachedTasks(activeWorkspace.id, next);
      return next;
    });
    setError(null);
    try {
      await updateTaskStatus(taskId, 'in_progress');
      void loadTasks(true);
    } catch (err) {
      setTasks(previousTasks);
      setCachedTasks(activeWorkspace.id, previousTasks);
      setError(err instanceof Error ? err.message : 'Could not start task.');
    } finally {
      setStartingId(null);
    }
  };

  if (loadingWorkspaces) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-accent-primary" />
      </div>
    );
  }

  if (!activeWorkspace) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-dashed border-border-strong bg-bg-surface p-8 text-center sm:p-10">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-text">
          <Building2 className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-semibold text-text-primary">
          Create or Join a Workspace to Start
        </h1>
        <p className="mx-auto mt-1 max-w-md text-xs text-text-muted">
          Tasks live inside shared workspaces. Create a new group workspace or join one using a
          6-character invite code.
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
    );
  }

  const filterLabel =
    activeFilter === 'all' ? 'All Tasks' : activeFilter === 'mine' ? 'My Tasks' : 'Open Pool';

  const counts: Record<TaskFilter, number> = {
    all: tasks.length,
    mine: tasks.filter((t) => t.assignees.some((a) => a.user_id === user?.id)).length,
    open: tasks.filter((t) => t.assignees.length === 0).length,
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
            {filterLabel}
          </h1>
          <p className="mt-0.5 text-sm text-text-muted">
            {activeWorkspace.name} · {filteredTasks.length}{' '}
            {filteredTasks.length === 1 ? 'task' : 'tasks'}
          </p>
        </div>

        <Link
          to="/tasks/new"
          className="hidden md:inline-flex items-center gap-2 rounded-lg bg-accent-primary px-4 py-2 text-sm font-medium text-white hover:bg-accent-primary-hover transition-colors"
        >
          <Plus className="h-4 w-4" />
          New Task
        </Link>
      </div>

      {/* Search & Priority Filter Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tasks by title or description..."
            className="w-full rounded-lg border border-border-subtle bg-bg-surface py-2 pl-9 pr-8 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-text-muted hover:text-text-primary cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
          className="rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-xs font-medium text-text-primary focus:border-accent-primary focus:outline-none sm:w-40"
        >
          <option value="all">All Priorities</option>
          <option value="high">High Priority</option>
          <option value="medium">Medium Priority</option>
          <option value="low">Low Priority</option>
        </select>
      </div>

      {/* Mobile Filter Pills */}
      <div className="flex items-center gap-2 md:hidden">
        {(['all', 'mine', 'open'] as TaskFilter[]).map((filter) => (
          <button
            key={filter}
            type="button"
            onClick={() => onFilterChange(filter)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
              activeFilter === filter
                ? 'bg-accent-primary text-white'
                : 'border border-border-subtle bg-bg-surface text-text-secondary'
            }`}
          >
            <span>{filter}</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                activeFilter === filter ? 'bg-white/20 text-white' : 'bg-bg-subtle text-text-muted'
              }`}
            >
              {counts[filter]}
            </span>
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {loadingTasks ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-accent-primary" />
        </div>
      ) : (
        <>
          {/* Desktop 3-Column Kanban Board (>= 768px) */}
          <div className="hidden md:grid md:grid-cols-3 md:gap-5">
            {COLUMNS.map((column) => {
              const columnTasks = filteredTasks.filter((t) => t.status === column.id);
              return (
                <section
                  key={column.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverColumn !== column.id) setDragOverColumn(column.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverColumn === column.id) setDragOverColumn(null);
                  }}
                  onDrop={(e) => handleColumnDrop(e, column.id)}
                  className={`flex flex-col rounded-xl border bg-bg-surface p-4 transition-colors ${
                    dragOverColumn === column.id
                      ? 'border-accent-primary ring-2 ring-accent-primary/25'
                      : 'border-border-subtle'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-text-primary">{column.title}</h2>
                    <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-xs font-medium text-text-muted">
                      {columnTasks.length}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {columnTasks.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border-subtle py-8 text-center text-xs text-text-muted">
                        No tasks in {column.title}
                      </div>
                    ) : (
                      columnTasks.map((task) => {
                        const isOpen = task.assignees.length === 0;
                        const isAssignedToMe = task.assignees.some((a) => a.user_id === user?.id);
                        const showStartButton = task.status === 'todo' && !isOpen && isAssignedToMe;
                        return (
                          <article
                            key={task.id}
                            draggable
                            onDragStart={(e) => {
                              setDraggedTaskId(task.id);
                              e.dataTransfer.setData('text/plain', task.id);
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragEnd={() => {
                              setDraggedTaskId(null);
                              setDragOverColumn(null);
                            }}
                            onClick={() => navigate(`/tasks/${task.id}`)}
                            className={`group rounded-xl border border-border-subtle bg-bg-canvas p-3.5 space-y-3 hover:border-border-strong transition-colors cursor-pointer ${
                              draggedTaskId === task.id ? 'opacity-50' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-sm font-medium text-text-primary leading-snug group-hover:text-accent-primary transition-colors">
                                {task.title}
                              </h3>
                              <PriorityBadge priority={task.priority} />
                            </div>

                            {task.description && (
                              <p className="line-clamp-2 text-xs text-text-muted">
                                {task.description}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-text-muted">
                              <div className="flex items-center gap-2">
                                <DueDateBadge dueDate={task.due_date} status={task.status} />
                              </div>

                              <div className="flex items-center gap-2">
                                <AssigneeAvatars assignees={task.assignees} />
                                {isOpen && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleClaim(e, task)}
                                    disabled={claimingId === task.id}
                                    className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-1 text-[11px] font-medium text-accent-soft-text hover:bg-accent-primary hover:text-white transition-colors cursor-pointer"
                                  >
                                    {claimingId === task.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Hand className="h-3 w-3" />
                                    )}
                                    + Claim Task
                                  </button>
                                )}
                                {showStartButton && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleStartTask(e, task.id)}
                                    disabled={startingId === task.id}
                                    className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-1 text-[11px] font-medium text-accent-soft-text hover:bg-accent-primary hover:text-white transition-colors cursor-pointer"
                                  >
                                    {startingId === task.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Play className="h-3 w-3" />
                                    )}
                                    Start Task
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Mobile Single-Column Vertical Task List (< 768px) */}
          <div className="space-y-3 md:hidden">
            {filteredTasks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border-strong bg-bg-surface p-8 text-center space-y-2">
                <p className="text-sm font-medium text-text-primary">No tasks found</p>
                <p className="text-xs text-text-muted">
                  Tap the + button below to create a task for your team.
                </p>
              </div>
            ) : (
              filteredTasks.map((task) => {
                const isOpen = task.assignees.length === 0;
                const isAssignedToMe = task.assignees.some((a) => a.user_id === user?.id);
                const showStartButton = task.status === 'todo' && !isOpen && isAssignedToMe;
                return (
                  <article
                    key={task.id}
                    onClick={() => navigate(`/tasks/${task.id}`)}
                    className="rounded-xl border border-border-subtle bg-bg-surface p-4 space-y-2.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={task.status} />
                      <PriorityBadge priority={task.priority} />
                    </div>

                    <h3 className="text-sm font-semibold text-text-primary">{task.title}</h3>

                    {task.description && (
                      <p className="line-clamp-2 text-xs text-text-muted">{task.description}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-text-muted">
                      <span>
                        {task.due_date ? (
                          <DueDateBadge dueDate={task.due_date} status={task.status} />
                        ) : (
                          'No due date'
                        )}
                      </span>

                      <div className="flex items-center gap-2">
                        <AssigneeAvatars assignees={task.assignees} />
                        {isOpen && (
                          <button
                            type="button"
                            onClick={(e) => handleClaim(e, task)}
                            disabled={claimingId === task.id}
                            className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2.5 py-1 text-[11px] font-medium text-accent-soft-text cursor-pointer"
                          >
                            {claimingId === task.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Hand className="h-3 w-3" />
                            )}
                            + Claim Task
                          </button>
                        )}
                        {showStartButton && (
                          <button
                            type="button"
                            onClick={(e) => handleStartTask(e, task.id)}
                            disabled={startingId === task.id}
                            className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2.5 py-1 text-[11px] font-medium text-accent-soft-text cursor-pointer"
                          >
                            {startingId === task.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Play className="h-3 w-3" />
                            )}
                            Start Task
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Mobile Floating '+' Action Button */}
      <Link
        to="/tasks/new"
        aria-label="Create task"
        className="fixed bottom-20 right-4 z-20 flex h-13 w-13 items-center justify-center rounded-full bg-accent-primary text-white shadow-lg hover:bg-accent-primary-hover transition-colors md:hidden"
      >
        <Plus className="h-6 w-6" />
      </Link>
    </div>
  );
}
