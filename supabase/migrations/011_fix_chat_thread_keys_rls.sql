-- ============================================================================
-- TaskSync Fix: Security-definer RLS helper for chat_thread_keys INSERT/UPDATE
-- Fixes "new row violates row-level security policy for table chat_thread_keys"
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

create or replace function public.can_write_chat_thread_key(p_thread_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.chat_threads ct
    where ct.id = p_thread_id
      and (
        ct.created_by = auth.uid()
        or (
          ct.type = 'group'
          and ct.workspace_id is not null
          and public.is_workspace_member(ct.workspace_id)
        )
        or (
          ct.type = 'dm'
          and exists (
            select 1
            from public.chat_thread_keys ctk
            where ctk.thread_id = ct.id
              and ctk.user_id = auth.uid()
          )
        )
      )
  );
$$;

drop policy if exists "Creators or thread participants can insert thread keys" on public.chat_thread_keys;
drop policy if exists "Workspace members can insert thread keys" on public.chat_thread_keys;
create policy "Creators or thread participants can insert thread keys"
  on public.chat_thread_keys for insert
  to authenticated
  with check (public.can_write_chat_thread_key(thread_id));

drop policy if exists "Thread participants can update thread keys" on public.chat_thread_keys;
drop policy if exists "Workspace members can update thread keys" on public.chat_thread_keys;
create policy "Thread participants can update thread keys"
  on public.chat_thread_keys for update
  to authenticated
  using (public.can_write_chat_thread_key(thread_id))
  with check (public.can_write_chat_thread_key(thread_id));

-- Clean up any empty orphan DM threads left behind before this RLS fix
delete from public.chat_threads ct
where ct.type = 'dm'
  and not exists (
    select 1 from public.chat_thread_keys ctk where ctk.thread_id = ct.id
  );
