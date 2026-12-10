-- ============================================================================
-- TaskSync Stage 1: End-to-End Encrypted (E2EE) Workspace Chat Schema
-- Tables: user_chat_keys, chat_threads, chat_thread_keys, chat_messages
-- Reuses existing private 'workspace-files' Storage bucket & RLS helpers.
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. TABLES
-- ----------------------------------------------------------------------------

create table if not exists public.user_chat_keys (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  public_key_jwk jsonb not null,
  device_key_id text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  type text not null check (type in ('group', 'dm')),
  created_at timestamptz not null default now()
);

-- Enforce at most one group chat thread per workspace
create unique index if not exists idx_chat_threads_unique_group
  on public.chat_threads (workspace_id)
  where type = 'group';

create table if not exists public.chat_thread_keys (
  thread_id uuid not null references public.chat_threads (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  encrypted_aes_key text not null,
  wrapped_for_device_key_id text not null,
  status text not null default 'active' check (status in ('active', 'pending_owner_approval')),
  updated_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.chat_threads (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  ciphertext text not null,
  iv text not null,
  message_type text not null default 'text' check (message_type in ('text', 'image', 'file')),
  attachment_path text,
  attachment_meta_encrypted text,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_threads_workspace on public.chat_threads (workspace_id);
create index if not exists idx_chat_thread_keys_user on public.chat_thread_keys (user_id);
create index if not exists idx_chat_messages_thread_created on public.chat_messages (thread_id, created_at);
create index if not exists idx_chat_messages_workspace on public.chat_messages (workspace_id);

-- 2. GRANTS & ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------

grant select, insert, update, delete on table
  public.user_chat_keys,
  public.chat_threads,
  public.chat_thread_keys,
  public.chat_messages
to authenticated;

grant all on table
  public.user_chat_keys,
  public.chat_threads,
  public.chat_thread_keys,
  public.chat_messages
to service_role;

alter table public.user_chat_keys enable row level security;
alter table public.chat_threads enable row level security;
alter table public.chat_thread_keys enable row level security;
alter table public.chat_messages enable row level security;

-- USER CHAT KEYS
create policy "Workspace peers can view each other's public chat keys"
  on public.user_chat_keys for select
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1
      from public.workspace_members wm_self
      join public.workspace_members wm_other
        on wm_self.workspace_id = wm_other.workspace_id
      where wm_self.user_id = auth.uid()
        and wm_other.user_id = user_chat_keys.user_id
    )
  );

create policy "Users can publish own chat public key"
  on public.user_chat_keys for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own chat public key"
  on public.user_chat_keys for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own chat public key"
  on public.user_chat_keys for delete
  to authenticated
  using (auth.uid() = user_id);

-- CHAT THREADS
create policy "Workspace members can view chat threads"
  on public.chat_threads for select
  to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Workspace members can create chat threads"
  on public.chat_threads for insert
  to authenticated
  with check (public.is_workspace_member(workspace_id));

create policy "Workspace owners can delete chat threads"
  on public.chat_threads for delete
  to authenticated
  using (public.is_workspace_owner(workspace_id));

-- CHAT THREAD KEYS
create policy "Workspace members can view thread keys"
  on public.chat_thread_keys for select
  to authenticated
  using (
    exists (
      select 1
      from public.chat_threads ct
      where ct.id = thread_id
        and public.is_workspace_member(ct.workspace_id)
    )
  );

create policy "Workspace members can insert thread keys"
  on public.chat_thread_keys for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.chat_threads ct
      where ct.id = thread_id
        and public.is_workspace_member(ct.workspace_id)
    )
  );

create policy "Workspace members can update thread keys"
  on public.chat_thread_keys for update
  to authenticated
  using (
    exists (
      select 1
      from public.chat_threads ct
      where ct.id = thread_id
        and public.is_workspace_member(ct.workspace_id)
    )
  )
  with check (
    exists (
      select 1
      from public.chat_threads ct
      where ct.id = thread_id
        and public.is_workspace_member(ct.workspace_id)
    )
  );

create policy "Users or owners can delete thread keys"
  on public.chat_thread_keys for delete
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1
      from public.chat_threads ct
      where ct.id = thread_id
        and public.is_workspace_owner(ct.workspace_id)
    )
  );

-- CHAT MESSAGES
create policy "Workspace members can view encrypted chat messages"
  on public.chat_messages for select
  to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Workspace members can send encrypted chat messages"
  on public.chat_messages for insert
  to authenticated
  with check (
    public.is_workspace_member(workspace_id)
    and auth.uid() = sender_id
  );

create policy "Senders or workspace owners can delete chat messages"
  on public.chat_messages for delete
  to authenticated
  using (
    auth.uid() = sender_id
    or public.is_workspace_owner(workspace_id)
  );

-- 3. ENABLE SUPABASE REALTIME
-- ----------------------------------------------------------------------------

alter table public.chat_messages replica identity full;
alter table public.chat_thread_keys replica identity full;
alter table public.user_chat_keys replica identity full;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'chat_messages',
    'chat_thread_keys',
    'user_chat_keys'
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
