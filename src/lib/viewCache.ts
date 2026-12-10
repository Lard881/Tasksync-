import type { DocumentItem, Folder, UserChatKey } from '../types/database';
import type { TaskWithAssignees } from './tasksApi';
import type {
  ChatThreadWithKeys,
  DecryptedChatMessage,
  GlobalTeammate,
} from './chatApi';
import type { DeviceKeyRecord } from './chatCrypto';

interface VaultCacheEntry {
  folders: Folder[];
  documents: DocumentItem[];
}

interface ChatBootstrapCacheEntry {
  deviceKey: DeviceKeyRecord;
  threads: ChatThreadWithKeys[];
  userChatKeys: Map<string, UserChatKey[]>;
  globalTeammates: GlobalTeammate[];
}

const tasksCache = new Map<string, TaskWithAssignees[]>();
const vaultCache = new Map<string, VaultCacheEntry>();
const chatBootstrapCache = new Map<string, ChatBootstrapCacheEntry>();
const threadMessagesCache = new Map<string, DecryptedChatMessage[]>();
const threadAesKeyCache = new Map<string, CryptoKey>();

export function getCachedTasks(workspaceId: string): TaskWithAssignees[] | undefined {
  return tasksCache.get(workspaceId);
}

export function setCachedTasks(workspaceId: string, tasks: TaskWithAssignees[]): void {
  tasksCache.set(workspaceId, tasks);
}

export function getCachedVault(workspaceId: string): VaultCacheEntry | undefined {
  return vaultCache.get(workspaceId);
}

export function setCachedVault(workspaceId: string, entry: VaultCacheEntry): void {
  vaultCache.set(workspaceId, entry);
}

export function getCachedChatBootstrap(workspaceId: string): ChatBootstrapCacheEntry | undefined {
  return chatBootstrapCache.get(workspaceId);
}

export function setCachedChatBootstrap(
  workspaceId: string,
  entry: ChatBootstrapCacheEntry
): void {
  chatBootstrapCache.set(workspaceId, entry);
}

export function getCachedThreadMessages(threadId: string): DecryptedChatMessage[] | undefined {
  return threadMessagesCache.get(threadId);
}

export function setCachedThreadMessages(
  threadId: string,
  messages: DecryptedChatMessage[]
): void {
  threadMessagesCache.set(threadId, messages);
}

export function getCachedThreadAesKey(threadId: string): CryptoKey | undefined {
  return threadAesKeyCache.get(threadId);
}

export function setCachedThreadAesKey(threadId: string, key: CryptoKey): void {
  threadAesKeyCache.set(threadId, key);
}

export function clearAllViewCache(): void {
  tasksCache.clear();
  vaultCache.clear();
  chatBootstrapCache.clear();
  threadMessagesCache.clear();
  threadAesKeyCache.clear();
}
