-- ============================================================================
-- TaskSync: Per-user "Delete for me" message tracking
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

create table if not exists public.chat_message_deletions (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists idx_chat_message_deletions_user
  on public.chat_message_deletions (user_id);

grant select, insert, update, delete on table public.chat_message_deletions to authenticated;
grant all on table public.chat_message_deletions to service_role;

alter table public.chat_message_deletions enable row level security;

create policy "Users manage their own hidden chat messages"
  on public.chat_message_deletions for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
