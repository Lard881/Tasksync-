-- ============================================================================
-- TaskSync: Enable Supabase Realtime for collaborative workspace tables
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

alter table public.workspace_members replica identity full;
alter table public.tasks replica identity full;
alter table public.task_assignees replica identity full;
alter table public.folders replica identity full;
alter table public.documents replica identity full;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'workspace_members',
    'tasks',
    'task_assignees',
    'folders',
    'documents'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then
        null;
    end;
  end loop;
end $$;
