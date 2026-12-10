-- ============================================================================
-- TaskSync Security Update: Restrict task assignment/reassignment
-- Only workspace owners OR the task creator can assign/reassign tasks.
-- Any workspace member can still claim an unassigned ("Open") task for themselves.
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

create or replace function public.can_manage_task_assignees(p_task_id uuid, p_target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and (
        public.is_workspace_owner(t.workspace_id)
        or t.created_by = auth.uid()
        or (
          public.is_workspace_member(t.workspace_id)
          and p_target_user_id = auth.uid()
          and not exists (
            select 1 from public.task_assignees ta where ta.task_id = p_task_id
          )
        )
      )
  );
$$;

drop policy if exists "Workspace members can assign tasks" on public.task_assignees;
create policy "Owners, creators, or claimers on open tasks can assign"
  on public.task_assignees for insert
  to authenticated
  with check (public.can_manage_task_assignees(task_id, user_id));

drop policy if exists "Workspace members can unassign tasks" on public.task_assignees;
create policy "Only owners or task creators can unassign tasks"
  on public.task_assignees for delete
  to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id
        and (public.is_workspace_owner(t.workspace_id) or t.created_by = auth.uid())
    )
  );
