import { supabase } from './supabase';
import { triggerPushNotification } from './pushClient';
import type { Profile, Task, TaskPriority, TaskStatus } from '../types/database';

export interface TaskAssigneeWithProfile {
  user_id: string;
  assigned_at: string;
  profile: Pick<Profile, 'id' | 'full_name' | 'avatar_url'> | null;
}

export interface TaskWithAssignees extends Task {
  assignees: TaskAssigneeWithProfile[];
}

interface RawTaskRow extends Task {
  task_assignees?: Array<{
    user_id: string;
    assigned_at: string;
    profiles:
      | Pick<Profile, 'id' | 'full_name' | 'avatar_url'>
      | Array<Pick<Profile, 'id' | 'full_name' | 'avatar_url'>>
      | null;
  }>;
}

function normalizeTaskRow(row: RawTaskRow): TaskWithAssignees {
  const assignees: TaskAssigneeWithProfile[] = (row.task_assignees ?? []).map((item) => ({
    user_id: item.user_id,
    assigned_at: item.assigned_at,
    profile: Array.isArray(item.profiles) ? item.profiles[0] ?? null : item.profiles,
  }));

  const { task_assignees: _ignored, ...taskFields } = row;
  return {
    ...taskFields,
    assignees,
  };
}

export async function fetchWorkspaceTasks(workspaceId: string): Promise<TaskWithAssignees[]> {
  const { data, error } = await supabase
    .from('tasks')
    .select(
      '*, task_assignees ( user_id, assigned_at, profiles ( id, full_name, avatar_url ) )'
    )
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as unknown as RawTaskRow[]).map(normalizeTaskRow);
}

export async function fetchTaskById(taskId: string): Promise<TaskWithAssignees | null> {
  const { data, error } = await supabase
    .from('tasks')
    .select(
      '*, task_assignees ( user_id, assigned_at, profiles ( id, full_name, avatar_url ) )'
    )
    .eq('id', taskId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? normalizeTaskRow(data as unknown as RawTaskRow) : null;
}

export interface CreateTaskInput {
  workspaceId: string;
  createdBy: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  dueDate: string | null;
  assigneeIds: string[];
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  const { data, error } = await supabase
    .from('tasks')
    .insert({
      workspace_id: input.workspaceId,
      created_by: input.createdBy,
      title: input.title.trim(),
      description: input.description?.trim() ? input.description.trim() : null,
      status: 'todo',
      priority: input.priority,
      due_date: input.dueDate || null,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Could not create task.');
  }

  const created = data as Task;

  if (input.assigneeIds.length > 0) {
    const rows = input.assigneeIds.map((userId) => ({
      task_id: created.id,
      user_id: userId,
    }));
    const { error: assignError } = await supabase.from('task_assignees').insert(rows);
    if (assignError) {
      throw new Error(assignError.message);
    }

    triggerPushNotification({
      recipientUserIds: input.assigneeIds,
      title: 'New Task Assigned',
      body: `You were assigned to "${created.title}"`,
      url: `/tasks/${created.id}`,
      tag: `task-assign-${created.id}`,
    });
  }

  return created;
}

export interface UpdateTaskInput {
  taskId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  assigneeIds?: string[];
}

export async function updateTask(input: UpdateTaskInput): Promise<void> {
  const { error } = await supabase
    .from('tasks')
    .update({
      title: input.title.trim(),
      description: input.description?.trim() ? input.description.trim() : null,
      status: input.status,
      priority: input.priority,
      due_date: input.dueDate || null,
    })
    .eq('id', input.taskId);

  if (error) {
    throw new Error(error.message);
  }

  if (input.assigneeIds !== undefined) {
    await syncTaskAssignees(input.taskId, input.assigneeIds, input.title);
  }
}

export async function updateTaskStatus(taskId: string, status: TaskStatus): Promise<void> {
  const { error } = await supabase
    .from('tasks')
    .update({ status })
    .eq('id', taskId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function claimTask(
  taskId: string,
  userId: string,
  currentStatus?: TaskStatus
): Promise<void> {
  const { error } = await supabase
    .from('task_assignees')
    .upsert({ task_id: taskId, user_id: userId }, { onConflict: 'task_id,user_id' });

  if (error) {
    throw new Error(error.message);
  }

  // Auto-transition unassigned 'todo' tasks straight into 'in_progress' on Claim
  if (currentStatus === 'todo') {
    await updateTaskStatus(taskId, 'in_progress');
  }
}

export async function syncTaskAssignees(
  taskId: string,
  nextUserIds: string[],
  taskTitle?: string
): Promise<void> {
  const { data: existing, error: fetchError } = await supabase
    .from('task_assignees')
    .select('user_id')
    .eq('task_id', taskId);

  if (fetchError) {
    throw new Error(fetchError.message);
  }

  const currentIds = new Set((existing ?? []).map((row) => row.user_id as string));
  const targetIds = new Set(nextUserIds);

  const toAdd = [...targetIds].filter((id) => !currentIds.has(id));
  const toRemove = [...currentIds].filter((id) => !targetIds.has(id));

  if (toAdd.length > 0) {
    const { error: insertError } = await supabase.from('task_assignees').insert(
      toAdd.map((userId) => ({
        task_id: taskId,
        user_id: userId,
      }))
    );
    if (insertError) {
      throw new Error(insertError.message);
    }

    triggerPushNotification({
      recipientUserIds: toAdd,
      title: 'Task Assigned',
      body: taskTitle ? `You were assigned to "${taskTitle}"` : 'You were assigned to a task.',
      url: `/tasks/${taskId}`,
      tag: `task-assign-${taskId}`,
    });
  }

  if (toRemove.length > 0) {
    const { error: deleteError } = await supabase
      .from('task_assignees')
      .delete()
      .eq('task_id', taskId)
      .in('user_id', toRemove);
    if (deleteError) {
      throw new Error(deleteError.message);
    }
  }
}

export async function deleteTask(taskId: string): Promise<void> {
  const { error } = await supabase.from('tasks').delete().eq('id', taskId);
  if (error) {
    throw new Error(error.message);
  }
}
