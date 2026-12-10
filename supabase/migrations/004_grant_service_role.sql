-- ============================================================================
-- TaskSync Fix: Grant 'service_role' access to public tables
-- Required so /push-server (Render) can read/clean push_subscriptions
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

grant usage on schema public to service_role;

grant all on table
  public.profiles,
  public.workspaces,
  public.workspace_members,
  public.tasks,
  public.task_assignees,
  public.folders,
  public.documents,
  public.push_subscriptions
to service_role;
