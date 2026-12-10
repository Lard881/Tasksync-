-- ============================================================================
-- TaskSync Fix: Explicit Table Grants for 'authenticated' Role
-- Run this in Supabase Dashboard -> SQL Editor if you see:
-- "permission denied for table workspaces" (or any other table)
-- ============================================================================

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on table
  public.profiles,
  public.workspaces,
  public.workspace_members,
  public.tasks,
  public.task_assignees,
  public.folders,
  public.documents,
  public.push_subscriptions
to authenticated;
