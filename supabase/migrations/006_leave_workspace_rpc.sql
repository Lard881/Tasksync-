-- ============================================================================
-- TaskSync: Cleanly leave workspace (unassign from incomplete tasks + remove membership)
-- Keeps historical assignees on 'done' tasks intact.
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

create or replace function public.leave_workspace_cleanly(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_owner_count int;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  select wm.role
    into v_role
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_user_id;

  if v_role is null then
    raise exception 'You are not a member of this workspace.';
  end if;

  if v_role = 'owner' then
    select count(*)
      into v_owner_count
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.role = 'owner';

    if v_owner_count <= 1 then
      raise exception 'You are the sole owner of this workspace. Only members or co-owners can leave.';
    end if;
  end if;

  -- Unassign leaving member from incomplete tasks in this workspace
  delete from public.task_assignees ta
  where ta.user_id = v_user_id
    and exists (
      select 1
      from public.tasks t
      where t.id = ta.task_id
        and t.workspace_id = p_workspace_id
        and t.status <> 'done'
    );

  -- Remove workspace membership
  delete from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_user_id;
end;
$$;

revoke all on function public.leave_workspace_cleanly(uuid) from public, anon;
grant execute on function public.leave_workspace_cleanly(uuid) to authenticated;
