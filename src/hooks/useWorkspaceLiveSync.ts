import { useEffect, useRef } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type SyncTable =
  | 'workspace_members'
  | 'tasks'
  | 'task_assignees'
  | 'folders'
  | 'documents'
  | 'chat_messages'
  | 'chat_thread_keys'
  | 'user_chat_keys';

interface UseWorkspaceLiveSyncOptions {
  workspaceId: string | null | undefined;
  tables: SyncTable[];
  onSync: () => void;
  debounceMs?: number;
}

/**
 * Keeps a workspace view automatically in sync via:
 * 1. Supabase Realtime (postgres_changes) for live teammate updates
 * 2. Tab focus / visibilitychange for PWA & mobile background resume
 */
export function useWorkspaceLiveSync({
  workspaceId,
  tables,
  onSync,
  debounceMs = 250,
}: UseWorkspaceLiveSyncOptions) {
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  const tablesKey = tables.join(',');

  useEffect(() => {
    if (!workspaceId || !isSupabaseConfigured) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleSync = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        onSyncRef.current();
      }, debounceMs);
    };

    const channelName = `ws-sync-${workspaceId}-${tablesKey}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;

    let channel = supabase.channel(channelName);
    for (const table of tablesKey.split(',') as SyncTable[]) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        () => {
          scheduleSync();
        }
      );
    }

    channel.subscribe();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        scheduleSync();
      }
    };

    const handleWindowFocus = () => {
      scheduleSync();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
      void supabase.removeChannel(channel);
    };
  }, [workspaceId, tablesKey, debounceMs]);
}
