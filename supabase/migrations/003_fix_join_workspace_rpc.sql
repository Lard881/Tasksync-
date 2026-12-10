-- ============================================================================
-- TaskSync Fix: Resolve ambiguous "workspace_id" in join_workspace_by_code RPC
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

create or replace function public.join_workspace_by_code(code text)
returns table (
  workspace_id uuid,
  workspace_name text,
  invite_code text
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_user_id uuid;
  v_clean_code text;
  v_workspace record;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required to join a workspace.';
  end if;

  v_clean_code := upper(trim(coalesce(code, '')));
  if char_length(v_clean_code) <> 6 then
    raise exception 'Invite code must be 6 characters.';
  end if;

  select w.id, w.name, w.invite_code
    into v_workspace
  from public.workspaces w
  where w.invite_code = v_clean_code
  limit 1;

  if v_workspace.id is null then
    raise exception 'Invalid invite code. Please check the code and try again.';
  end if;

  -- Ensure profile exists even for older auth users
  insert into public.profiles (id)
  values (v_user_id)
  on conflict (id) do nothing;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace.id, v_user_id, 'member')
  on conflict (workspace_id, user_id) do nothing;

  return query select v_workspace.id, v_workspace.name, v_workspace.invite_code;
end;
$$;

revoke all on function public.join_workspace_by_code(text) from public, anon;
grant execute on function public.join_workspace_by_code(text) to authenticated;
