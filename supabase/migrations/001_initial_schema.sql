-- ============================================================================
-- TaskSync Initial Database Schema, RLS Policies, RPC & Storage Setup
-- 100% Compatible with Supabase Free Tier (PostgreSQL 15+)
-- ============================================================================

-- 1. TABLES (8 Core Tables)
-- ----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  invite_code text not null unique check (char_length(invite_code) = 6 and invite_code = upper(invite_code)),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_date date,
  completion_note text,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.task_assignees (
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (task_id, user_id)
);

create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  parent_folder_id uuid references public.folders (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete set null,
  name text not null check (char_length(trim(name)) > 0),
  is_system_evidence boolean not null default false,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  folder_id uuid references public.folders (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete set null,
  name text not null check (char_length(trim(name)) > 0),
  file_url text not null,
  item_type text not null check (item_type in ('file', 'link')),
  file_size bigint,
  uploaded_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token_or_subscription jsonb not null,
  created_at timestamptz not null default now()
);

-- Helpful Indexes for Free-Tier Query Performance
create index if not exists idx_workspace_members_user on public.workspace_members (user_id);
create index if not exists idx_workspace_members_ws on public.workspace_members (workspace_id);
create index if not exists idx_tasks_workspace_status on public.tasks (workspace_id, status);
create index if not exists idx_task_assignees_user on public.task_assignees (user_id);
create index if not exists idx_folders_workspace_parent on public.folders (workspace_id, parent_folder_id);
create index if not exists idx_folders_task on public.folders (task_id);
create index if not exists idx_documents_folder on public.documents (folder_id);
create index if not exists idx_documents_task on public.documents (task_id);
create index if not exists idx_push_subscriptions_user on public.push_subscriptions (user_id);

-- 2. TRIGGERS (Auto-Profile Creation & Task updated_at)
-- ----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- 3. RLS HELPER FUNCTIONS (Prevent Recursive Policy Evaluation)
-- ----------------------------------------------------------------------------

create or replace function public.is_workspace_member(ws_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = ws_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_owner(ws_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = ws_id
      and user_id = auth.uid()
      and role = 'owner'
  );
$$;

create or replace function public.is_evidence_subfolder(f_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.folders f
    left join public.folders p on p.id = f.parent_folder_id
    where f.id = f_id
      and (f.is_system_evidence = true or p.is_system_evidence = true)
  );
$$;

create or replace function public.can_manage_task_assignees(p_task_id uuid, p_target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and (
        public.is_workspace_owner(t.workspace_id)
        or t.created_by = auth.uid()
        or (
          public.is_workspace_member(t.workspace_id)
          and p_target_user_id = auth.uid()
          and not exists (
            select 1 from public.task_assignees ta where ta.task_id = p_task_id
          )
        )
      )
  );
$$;

-- 4. JOIN WORKSPACE BY CODE RPC (SECURITY DEFINER)
-- ----------------------------------------------------------------------------
-- Allows authenticated users to join via a 6-char invite code without exposing
-- the entire workspaces table to unrestricted SELECT queries.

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

  delete from public.task_assignees ta
  where ta.user_id = v_user_id
    and exists (
      select 1
      from public.tasks t
      where t.id = ta.task_id
        and t.workspace_id = p_workspace_id
        and t.status <> 'done'
    );

  delete from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_user_id;
end;
$$;

revoke all on function public.leave_workspace_cleanly(uuid) from public, anon;
grant execute on function public.leave_workspace_cleanly(uuid) to authenticated;

-- 5. ENABLE ROW LEVEL SECURITY, TABLE GRANTS & POLICIES
-- ----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated, service_role;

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

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignees enable row level security;
alter table public.folders enable row level security;
alter table public.documents enable row level security;
alter table public.push_subscriptions enable row level security;

-- PROFILES
create policy "Profiles readable by self or workspace peers"
  on public.profiles for select
  to authenticated
  using (
    auth.uid() = id
    or exists (
      select 1
      from public.workspace_members wm_self
      join public.workspace_members wm_other
        on wm_self.workspace_id = wm_other.workspace_id
      where wm_self.user_id = auth.uid()
        and wm_other.user_id = profiles.id
    )
  );

create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- WORKSPACES
create policy "Members or creator can view workspace"
  on public.workspaces for select
  to authenticated
  using (public.is_workspace_member(id) or created_by = auth.uid());

create policy "Authenticated users can create workspace"
  on public.workspaces for insert
  to authenticated
  with check (auth.uid() = created_by);

create policy "Owners can update workspace"
  on public.workspaces for update
  to authenticated
  using (public.is_workspace_owner(id))
  with check (public.is_workspace_owner(id));

create policy "Owners can delete workspace"
  on public.workspaces for delete
  to authenticated
  using (public.is_workspace_owner(id));

-- WORKSPACE MEMBERS
create policy "Members can view workspace roster"
  on public.workspace_members for select
  to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Creator can add self as owner or owners can add members"
  on public.workspace_members for insert
  to authenticated
  with check (
    public.is_workspace_owner(workspace_id)
    or (
      auth.uid() = user_id
      and role = 'owner'
      and exists (
        select 1
        from public.workspaces w
        where w.id = workspace_id
          and w.created_by = auth.uid()
      )
    )
  );

create policy "Owners can update member roles"
  on public.workspace_members for update
  to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));

create policy "Owners can remove members or users can leave"
  on public.workspace_members for delete
  to authenticated
  using (public.is_workspace_owner(workspace_id) or auth.uid() = user_id);

-- TASKS
create policy "Workspace members can view tasks"
  on public.tasks for select
  to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Workspace members can create tasks"
  on public.tasks for insert
  to authenticated
  with check (public.is_workspace_member(workspace_id) and auth.uid() = created_by);

create policy "Workspace members can update tasks"
  on public.tasks for update
  to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy "Workspace owners can delete tasks"
  on public.tasks for delete
  to authenticated
  using (public.is_workspace_owner(workspace_id));

-- TASK ASSIGNEES
create policy "Workspace members can view task assignees"
  on public.task_assignees for select
  to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id and public.is_workspace_member(t.workspace_id)
    )
  );

create policy "Owners, creators, or claimers on open tasks can assign"
  on public.task_assignees for insert
  to authenticated
  with check (public.can_manage_task_assignees(task_id, user_id));

create policy "Only owners or task creators can unassign tasks"
  on public.task_assignees for delete
  to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id
        and (public.is_workspace_owner(t.workspace_id) or t.created_by = auth.uid())
    )
  );

-- FOLDERS
create policy "Workspace members can view folders"
  on public.folders for select
  to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Workspace members can create folders"
  on public.folders for insert
  to authenticated
  with check (public.is_workspace_member(workspace_id) and auth.uid() = created_by);

create policy "Owners or folder creators can update non-system folders"
  on public.folders for update
  to authenticated
  using (
    not is_system_evidence
    and (public.is_workspace_owner(workspace_id) or auth.uid() = created_by)
  )
  with check (
    not is_system_evidence
    and (public.is_workspace_owner(workspace_id) or auth.uid() = created_by)
  );

create policy "Owners can delete evidence subfolders; members can delete own general folders"
  on public.folders for delete
  to authenticated
  using (
    not is_system_evidence
    and (
      public.is_workspace_owner(workspace_id)
      or (
        auth.uid() = created_by
        and task_id is null
        and not public.is_evidence_subfolder(id)
      )
    )
  );

-- DOCUMENTS
create policy "Workspace members can view documents"
  on public.documents for select
  to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Workspace members can upload documents"
  on public.documents for insert
  to authenticated
  with check (public.is_workspace_member(workspace_id) and auth.uid() = uploaded_by);

create policy "Owners can delete any document; members can delete own general documents"
  on public.documents for delete
  to authenticated
  using (
    public.is_workspace_owner(workspace_id)
    or (
      auth.uid() = uploaded_by
      and task_id is null
      and (folder_id is null or not public.is_evidence_subfolder(folder_id))
    )
  );

-- PUSH SUBSCRIPTIONS
create policy "Users manage their own push subscriptions"
  on public.push_subscriptions for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 6. SUPABASE STORAGE BUCKET & RLS POLICIES (workspace-files)
-- ----------------------------------------------------------------------------
-- Files are stored using paths prefixed with "{workspace_id}/..."

insert into storage.buckets (id, name, public)
values ('workspace-files', 'workspace-files', false)
on conflict (id) do nothing;

create policy "Workspace members can read workspace storage files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'workspace-files'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Workspace members can upload workspace storage files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'workspace-files'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Owners or uploaders can delete workspace storage files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'workspace-files'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and (
      public.is_workspace_owner(((storage.foldername(name))[1])::uuid)
      or (
        owner = auth.uid()
        and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
      )
    )
  );
