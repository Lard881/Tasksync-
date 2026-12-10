-- ============================================================================
-- TaskSync: Fix chat_message_deletions UPDATE grant + Enable Unified Cross-Workspace DMs
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Fix GRANT for chat_message_deletions (upsert needs UPDATE)
grant select, insert, update, delete on table public.chat_message_deletions to authenticated;

-- 2. Allow unified DM threads & messages without tying them to a single workspace
alter table public.chat_threads
  add column if not exists created_by uuid references public.profiles (id) on delete set null default auth.uid();

alter table public.chat_threads
  alter column workspace_id drop not null;

alter table public.chat_messages
  alter column workspace_id drop not null;

-- 3. Security-definer helpers to avoid RLS recursion
create or replace function public.can_access_chat_thread(p_thread_id uuid)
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
        (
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

create or replace function public.is_chat_thread_owner(p_thread_id uuid)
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
      and ct.type = 'group'
      and ct.workspace_id is not null
      and public.is_workspace_owner(ct.workspace_id)
  );
$$;

-- 4. Update RLS policies for chat_threads, chat_thread_keys, chat_messages
drop policy if exists "Workspace members can view chat threads" on public.chat_threads;
create policy "Members or DM participants can view chat threads"
  on public.chat_threads for select
  to authenticated
  using (public.can_access_chat_thread(id) or created_by = auth.uid());

drop policy if exists "Workspace members can create chat threads" on public.chat_threads;
create policy "Members can create group or DM chat threads"
  on public.chat_threads for insert
  to authenticated
  with check (
    (type = 'group' and workspace_id is not null and public.is_workspace_member(workspace_id))
    or (type = 'dm' and auth.uid() is not null)
  );

drop policy if exists "Workspace owners can delete chat threads" on public.chat_threads;
create policy "Workspace owners can delete group chat threads"
  on public.chat_threads for delete
  to authenticated
  using (public.is_chat_thread_owner(id));

drop policy if exists "Workspace members can view thread keys" on public.chat_thread_keys;
create policy "Thread participants can view thread keys"
  on public.chat_thread_keys for select
  to authenticated
  using (public.can_access_chat_thread(thread_id));

drop policy if exists "Workspace members can insert thread keys" on public.chat_thread_keys;
create policy "Creators or thread participants can insert thread keys"
  on public.chat_thread_keys for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.chat_threads ct
      where ct.id = thread_id
        and (
          ct.created_by = auth.uid()
          or (ct.type = 'group' and ct.workspace_id is not null and public.is_workspace_member(ct.workspace_id))
          or public.can_access_chat_thread(ct.id)
        )
    )
  );

drop policy if exists "Workspace members can update thread keys" on public.chat_thread_keys;
create policy "Thread participants can update thread keys"
  on public.chat_thread_keys for update
  to authenticated
  using (public.can_access_chat_thread(thread_id))
  with check (public.can_access_chat_thread(thread_id));

drop policy if exists "Users or owners can delete thread keys" on public.chat_thread_keys;
create policy "Users or group owners can delete thread keys"
  on public.chat_thread_keys for delete
  to authenticated
  using (auth.uid() = user_id or public.is_chat_thread_owner(thread_id));

drop policy if exists "Workspace members can view encrypted chat messages" on public.chat_messages;
create policy "Thread participants can view encrypted chat messages"
  on public.chat_messages for select
  to authenticated
  using (public.can_access_chat_thread(thread_id));

drop policy if exists "Workspace members can send encrypted chat messages" on public.chat_messages;
create policy "Thread participants can send encrypted chat messages"
  on public.chat_messages for insert
  to authenticated
  with check (auth.uid() = sender_id and public.can_access_chat_thread(thread_id));

drop policy if exists "Senders or workspace owners can delete chat messages" on public.chat_messages;
create policy "Senders or group owners can delete chat messages"
  on public.chat_messages for delete
  to authenticated
  using (auth.uid() = sender_id or public.is_chat_thread_owner(thread_id));

-- 5. Storage RLS policies for unified DM attachments ("dm/<thread_id>/<uuid>.enc")
drop policy if exists "DM participants can read DM storage files" on storage.objects;
create policy "DM participants can read DM storage files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'workspace-files'
    and (storage.foldername(name))[1] = 'dm'
    and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    and public.can_access_chat_thread(((storage.foldername(name))[2])::uuid)
  );

drop policy if exists "DM participants can upload DM storage files" on storage.objects;
create policy "DM participants can upload DM storage files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'workspace-files'
    and (storage.foldername(name))[1] = 'dm'
    and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    and public.can_access_chat_thread(((storage.foldername(name))[2])::uuid)
  );

drop policy if exists "DM uploaders can delete DM storage files" on storage.objects;
create policy "DM uploaders can delete DM storage files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'workspace-files'
    and (storage.foldername(name))[1] = 'dm'
    and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    and owner = auth.uid()
    and public.can_access_chat_thread(((storage.foldername(name))[2])::uuid)
  );
