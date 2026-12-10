-- ============================================================================
-- TaskSync: Multi-Device E2EE Chat Keys (Choice 1: Zero-PIN Multi-Device)
-- Allows 2+ devices on the same account to stay unlocked simultaneously.
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Support multiple devices per user in user_chat_keys
alter table public.user_chat_keys
  drop constraint if exists user_chat_keys_pkey;

alter table public.user_chat_keys
  add constraint user_chat_keys_pkey primary key (user_id, device_key_id);

-- 2. Support one wrapped thread key per (thread, user, device)
alter table public.chat_thread_keys
  drop constraint if exists chat_thread_keys_pkey;

alter table public.chat_thread_keys
  add constraint chat_thread_keys_pkey primary key (thread_id, user_id, wrapped_for_device_key_id);

-- 3. Update create_or_update_dm_thread RPC for multi-device composite PK
create or replace function public.create_or_update_dm_thread(
  p_peer_user_id uuid,
  p_my_encrypted_key text,
  p_my_device_key_id text,
  p_peer_encrypted_key text,
  p_peer_device_key_id text,
  p_existing_thread_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_thread_id uuid;
  v_shares_workspace boolean;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if p_peer_user_id is null or p_peer_user_id = v_user_id then
    raise exception 'Invalid DM recipient.';
  end if;

  select exists (
    select 1
    from public.workspace_members wm1
    join public.workspace_members wm2
      on wm1.workspace_id = wm2.workspace_id
    where wm1.user_id = v_user_id
      and wm2.user_id = p_peer_user_id
  ) into v_shares_workspace;

  if not v_shares_workspace then
    raise exception 'You can only message teammates who share a workspace with you.';
  end if;

  if p_existing_thread_id is not null then
    select ct.id
      into v_thread_id
    from public.chat_threads ct
    where ct.id = p_existing_thread_id
      and ct.type = 'dm'
      and (
        ct.created_by = v_user_id
        or exists (
          select 1 from public.chat_thread_keys ctk
          where ctk.thread_id = ct.id and ctk.user_id = v_user_id
        )
      )
    limit 1;
  end if;

  if v_thread_id is null then
    select ct.id
      into v_thread_id
    from public.chat_threads ct
    where ct.type = 'dm'
      and exists (
        select 1 from public.chat_thread_keys k1
        where k1.thread_id = ct.id and k1.user_id = v_user_id
      )
      and exists (
        select 1 from public.chat_thread_keys k2
        where k2.thread_id = ct.id and k2.user_id = p_peer_user_id
      )
    order by ct.created_at asc
    limit 1;
  end if;

  if v_thread_id is null then
    insert into public.chat_threads (workspace_id, type, created_by)
    values (null, 'dm', v_user_id)
    returning id into v_thread_id;
  end if;

  insert into public.chat_thread_keys (
    thread_id,
    user_id,
    encrypted_aes_key,
    wrapped_for_device_key_id,
    status,
    updated_at
  )
  values
    (v_thread_id, v_user_id, p_my_encrypted_key, p_my_device_key_id, 'active', now()),
    (v_thread_id, p_peer_user_id, p_peer_encrypted_key, p_peer_device_key_id, 'active', now())
  on conflict (thread_id, user_id, wrapped_for_device_key_id) do update set
    encrypted_aes_key = excluded.encrypted_aes_key,
    status = 'active',
    updated_at = now();

  return v_thread_id;
end;
$$;
