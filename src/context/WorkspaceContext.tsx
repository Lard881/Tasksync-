import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { supabase } from '../lib/supabase';
import { triggerPushNotification } from '../lib/pushClient';
import { generateInviteCode } from '../lib/workspaceHelpers';
import { clearAllViewCache } from '../lib/viewCache';
import { useWorkspaceLiveSync } from '../hooks/useWorkspaceLiveSync';
import type { Profile, Workspace, WorkspaceRole } from '../types/database';

export interface WorkspaceWithRole extends Workspace {
  role: WorkspaceRole;
}

export interface WorkspaceMemberWithProfile {
  id: string;
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  joined_at: string;
  profile: Pick<Profile, 'id' | 'full_name' | 'avatar_url'> | null;
}

interface WorkspaceContextValue {
  workspaces: WorkspaceWithRole[];
  activeWorkspace: WorkspaceWithRole | null;
  activeRole: WorkspaceRole | null;
  members: WorkspaceMemberWithProfile[];
  loadingWorkspaces: boolean;
  loadingMembers: boolean;
  selectWorkspace: (workspaceId: string) => void;
  refreshWorkspaces: (silent?: boolean) => Promise<void>;
  refreshMembers: (silent?: boolean) => Promise<void>;
  createWorkspace: (name: string) => Promise<WorkspaceWithRole>;
  joinWorkspaceByCode: (code: string) => Promise<{ id: string; name: string }>;
  regenerateInviteCode: (workspaceId: string) => Promise<string>;
  renameWorkspace: (workspaceId: string, name: string) => Promise<void>;
  deleteWorkspace: (workspaceId: string) => Promise<void>;
  removeMember: (memberId: string) => Promise<void>;
  leaveWorkspace: (workspaceId: string) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined);

function getStorageKey(userId: string) {
  return `tasksync_active_workspace_${userId}`;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, profile, inviteNotice } = useAuth();
  const [workspaces, setWorkspaces] = useState<WorkspaceWithRole[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [members, setMembers] = useState<WorkspaceMemberWithProfile[]>([]);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(false);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const hasLoadedWorkspacesRef = useRef(false);
  const membersCacheRef = useRef<Map<string, WorkspaceMemberWithProfile[]>>(new Map());

  const selectWorkspace = useCallback(
    (workspaceId: string) => {
      setActiveWorkspaceId(workspaceId);
      if (user?.id) {
        window.localStorage.setItem(getStorageKey(user.id), workspaceId);
      }
    },
    [user?.id]
  );

  const refreshWorkspaces = useCallback(
    async (silent = false) => {
      if (!user?.id) {
        setWorkspaces([]);
        setActiveWorkspaceId(null);
        setMembers([]);
        hasLoadedWorkspacesRef.current = false;
        membersCacheRef.current.clear();
        clearAllViewCache();
        return;
      }

      const shouldShowLoader = !silent && !hasLoadedWorkspacesRef.current;
      if (shouldShowLoader) {
        setLoadingWorkspaces(true);
      }
      const { data, error } = await supabase
        .from('workspace_members')
        .select('role, workspaces ( id, name, invite_code, created_by, created_at )')
        .eq('user_id', user.id)
        .order('joined_at', { ascending: true });

      if (shouldShowLoader) {
        setLoadingWorkspaces(false);
      }

      if (error || !data) {
        return;
      }

      hasLoadedWorkspacesRef.current = true;

    const mapped: WorkspaceWithRole[] = [];
    for (const row of data as unknown as Array<{
      role: WorkspaceRole;
      workspaces: Workspace | Workspace[] | null;
    }>) {
      const ws = Array.isArray(row.workspaces) ? row.workspaces[0] : row.workspaces;
      if (ws) {
        mapped.push({
          ...ws,
          role: row.role,
        });
      }
    }

    setWorkspaces(mapped);

    setActiveWorkspaceId((prev) => {
      const saved = window.localStorage.getItem(getStorageKey(user.id));
      const candidate = prev || saved;
      if (candidate && mapped.some((w) => w.id === candidate)) {
        return candidate;
      }
      const fallback = mapped[0]?.id ?? null;
      if (fallback) {
        window.localStorage.setItem(getStorageKey(user.id), fallback);
      }
      return fallback;
    });
  }, [user?.id]);

  useEffect(() => {
    refreshWorkspaces();
  }, [refreshWorkspaces]);

  // Refresh workspaces when an invite-link auto-join finishes
  useEffect(() => {
    if (inviteNotice?.type === 'success') {
      refreshWorkspaces();
    }
  }, [inviteNotice, refreshWorkspaces]);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? null,
    [workspaces, activeWorkspaceId]
  );

  const refreshMembers = useCallback(async (silent = false) => {
    if (!activeWorkspace?.id) {
      setMembers([]);
      return;
    }

    const cached = membersCacheRef.current.get(activeWorkspace.id);
    if (cached) {
      setMembers(cached);
    }

    const shouldShowLoader = !silent && !cached;
    if (shouldShowLoader) setLoadingMembers(true);
    const { data, error } = await supabase
      .from('workspace_members')
      .select('id, workspace_id, user_id, role, joined_at, profiles ( id, full_name, avatar_url )')
      .eq('workspace_id', activeWorkspace.id)
      .order('joined_at', { ascending: true });

    if (shouldShowLoader) setLoadingMembers(false);

    if (error || !data) {
      return;
    }

    const mapped: WorkspaceMemberWithProfile[] = (
      data as unknown as Array<{
        id: string;
        workspace_id: string;
        user_id: string;
        role: WorkspaceRole;
        joined_at: string;
        profiles:
          | Pick<Profile, 'id' | 'full_name' | 'avatar_url'>
          | Array<Pick<Profile, 'id' | 'full_name' | 'avatar_url'>>
          | null;
      }>
    ).map((row) => ({
      id: row.id,
      workspace_id: row.workspace_id,
      user_id: row.user_id,
      role: row.role,
      joined_at: row.joined_at,
      profile: Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles,
    }));

    membersCacheRef.current.set(activeWorkspace.id, mapped);
    setMembers(mapped);
  }, [activeWorkspace?.id]);

  useEffect(() => {
    refreshMembers();
  }, [refreshMembers]);

  useWorkspaceLiveSync({
    workspaceId: activeWorkspace?.id,
    tables: ['workspace_members'],
    onSync: () => {
      void refreshMembers(true);
      void refreshWorkspaces(true);
    },
  });

  const createWorkspace = useCallback(
    async (name: string): Promise<WorkspaceWithRole> => {
      if (!user?.id) {
        throw new Error('You must be signed in to create a workspace.');
      }

      const trimmedName = name.trim();
      if (!trimmedName) {
        throw new Error('Workspace name is required.');
      }

      // Ensure a profile row exists for this user (handles accounts created before SQL migration)
      const fallbackName =
        (user.user_metadata?.full_name as string | undefined) ||
        user.email?.split('@')[0] ||
        'TaskSync User';
      await supabase.from('profiles').upsert(
        { id: user.id, full_name: fallbackName },
        { onConflict: 'id', ignoreDuplicates: true }
      );

      let createdWorkspace: Workspace | null = null;
      let lastError: string | null = null;

      // Retry up to 3 times in the rare event of a 6-char invite_code collision
      for (let attempt = 0; attempt < 3; attempt++) {
        const inviteCode = generateInviteCode();
        const { data, error } = await supabase
          .from('workspaces')
          .insert({
            name: trimmedName,
            invite_code: inviteCode,
            created_by: user.id,
          })
          .select()
          .single();

        if (!error && data) {
          createdWorkspace = data as Workspace;
          break;
        }
        lastError = error?.message ?? 'Failed to create workspace.';
        if (error?.code !== '23505') break;
      }

      if (!createdWorkspace) {
        throw new Error(lastError || 'Failed to create workspace.');
      }

      // Add creator as 'owner'
      const { error: memberError } = await supabase.from('workspace_members').insert({
        workspace_id: createdWorkspace.id,
        user_id: user.id,
        role: 'owner',
      });

      if (memberError) {
        throw new Error(memberError.message);
      }

      // Auto-create pinned root "Task Evidence" folder
      const { error: folderError } = await supabase.from('folders').insert({
        workspace_id: createdWorkspace.id,
        parent_folder_id: null,
        task_id: null,
        name: 'Task Evidence',
        is_system_evidence: true,
        created_by: user.id,
      });

      if (folderError) {
        throw new Error(folderError.message);
      }

      const newWorkspace: WorkspaceWithRole = {
        ...createdWorkspace,
        role: 'owner',
      };

      await refreshWorkspaces();
      selectWorkspace(newWorkspace.id);
      return newWorkspace;
    },
    [user?.id, refreshWorkspaces, selectWorkspace]
  );

  const joinWorkspaceByCode = useCallback(
    async (code: string): Promise<{ id: string; name: string }> => {
      const normalized = code.trim().toUpperCase();
      if (normalized.length !== 6) {
        throw new Error('Invite code must be exactly 6 characters.');
      }

      const { data, error } = await supabase.rpc('join_workspace_by_code', {
        code: normalized,
      });

      if (error) {
        throw new Error(error.message);
      }

      const joined = Array.isArray(data) ? data[0] : data;
      if (!joined?.workspace_id) {
        throw new Error('Could not join workspace.');
      }

      await refreshWorkspaces();
      selectWorkspace(joined.workspace_id);
      return { id: joined.workspace_id, name: joined.workspace_name };
    },
    [refreshWorkspaces, selectWorkspace]
  );

  const regenerateInviteCode = useCallback(
    async (workspaceId: string): Promise<string> => {
      let nextCode = '';
      for (let attempt = 0; attempt < 3; attempt++) {
        const candidate = generateInviteCode();
        const { data, error } = await supabase
          .from('workspaces')
          .update({ invite_code: candidate })
          .eq('id', workspaceId)
          .select('invite_code')
          .single();

        if (!error && data) {
          nextCode = data.invite_code;
          break;
        }
        if (error?.code !== '23505') {
          throw new Error(error?.message ?? 'Could not regenerate invite code.');
        }
      }

      if (!nextCode) {
        throw new Error('Could not generate a unique invite code. Please try again.');
      }

      await refreshWorkspaces();
      return nextCode;
    },
    [refreshWorkspaces]
  );

  const renameWorkspace = useCallback(
    async (workspaceId: string, name: string): Promise<void> => {
      const trimmed = name.trim();
      if (!trimmed) {
        throw new Error('Workspace name cannot be empty.');
      }

      const { error } = await supabase
        .from('workspaces')
        .update({ name: trimmed })
        .eq('id', workspaceId);

      if (error) {
        throw new Error(error.message);
      }

      await refreshWorkspaces();
    },
    [refreshWorkspaces]
  );

  const deleteWorkspace = useCallback(
    async (workspaceId: string): Promise<void> => {
      if (!user?.id) {
        throw new Error('You must be signed in.');
      }

      // 1. Remove uploaded files from Supabase Storage before cascading DB delete
      const { data: fileDocs } = await supabase
        .from('documents')
        .select('file_url')
        .eq('workspace_id', workspaceId)
        .eq('item_type', 'file');

      const storagePaths = (fileDocs ?? [])
        .map((row) => row.file_url as string)
        .filter(Boolean);

      for (let i = 0; i < storagePaths.length; i += 100) {
        const chunk = storagePaths.slice(i, i + 100);
        await supabase.storage.from('workspace-files').remove(chunk);
      }

      // 2. Delete workspace (cascades to workspace_members, tasks, task_assignees, folders, documents)
      const { error } = await supabase
        .from('workspaces')
        .delete()
        .eq('id', workspaceId);

      if (error) {
        throw new Error(error.message);
      }

      if (activeWorkspaceId === workspaceId) {
        window.localStorage.removeItem(getStorageKey(user.id));
        setActiveWorkspaceId(null);
      }

      await refreshWorkspaces();
    },
    [user?.id, activeWorkspaceId, refreshWorkspaces]
  );

  const removeMember = useCallback(
    async (memberId: string): Promise<void> => {
      const { error } = await supabase
        .from('workspace_members')
        .delete()
        .eq('id', memberId);

      if (error) {
        throw new Error(error.message);
      }

      await refreshMembers();
    },
    [refreshMembers]
  );

  const leaveWorkspace = useCallback(
    async (workspaceId: string): Promise<void> => {
      if (!user?.id) {
        throw new Error('You must be signed in.');
      }

      // Collect workspace name & owner IDs before deleting membership (while RLS still permits reading)
      const [{ data: wsMembers, error: checkError }, { data: wsRow }] = await Promise.all([
        supabase
          .from('workspace_members')
          .select('user_id, role')
          .eq('workspace_id', workspaceId),
        supabase
          .from('workspaces')
          .select('name')
          .eq('id', workspaceId)
          .maybeSingle(),
      ]);

      if (checkError) {
        throw new Error(checkError.message);
      }

      const ownerIds = (wsMembers ?? [])
        .filter((m) => m.role === 'owner' && m.user_id !== user.id)
        .map((m) => m.user_id as string);

      const workspaceName =
        (wsRow?.name as string | undefined) ||
        workspaces.find((w) => w.id === workspaceId)?.name ||
        'the workspace';

      const leavingName =
        profile?.full_name ||
        (user.user_metadata?.full_name as string | undefined) ||
        user.email?.split('@')[0] ||
        'A member';

      const { error } = await supabase.rpc('leave_workspace_cleanly', {
        p_workspace_id: workspaceId,
      });

      if (error) {
        throw new Error(error.message);
      }

      if (activeWorkspaceId === workspaceId) {
        window.localStorage.removeItem(getStorageKey(user.id));
        setActiveWorkspaceId(null);
      }

      await refreshWorkspaces();

      if (ownerIds.length > 0) {
        triggerPushNotification({
          recipientUserIds: ownerIds,
          title: 'Member Left Workspace',
          body: `${leavingName} left "${workspaceName}".`,
          url: '/members',
          tag: `member-left-${workspaceId}`,
        });
      }
    },
    [user, profile?.full_name, workspaces, activeWorkspaceId, refreshWorkspaces]
  );

  return (
    <WorkspaceContext.Provider
      value={{
        workspaces,
        activeWorkspace,
        activeRole: activeWorkspace?.role ?? null,
        members,
        loadingWorkspaces,
        loadingMembers,
        selectWorkspace,
        refreshWorkspaces,
        refreshMembers,
        createWorkspace,
        joinWorkspaceByCode,
        regenerateInviteCode,
        renameWorkspace,
        deleteWorkspace,
        removeMember,
        leaveWorkspace,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return context;
}
