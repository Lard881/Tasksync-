// Core TypeScript definitions matching our 8 Supabase PostgreSQL tables.

export type WorkspaceRole = 'owner' | 'member';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';
export type DocumentItemType = 'file' | 'link';
export type TaskFilter = 'all' | 'mine' | 'open';

export interface Profile {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface Workspace {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
  created_at: string;
}

export interface WorkspaceMember {
  id: string;
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  joined_at: string;
}

export interface Task {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  completion_note: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface TaskAssignee {
  task_id: string;
  user_id: string;
  assigned_at: string;
}

export interface Folder {
  id: string;
  workspace_id: string;
  parent_folder_id: string | null;
  task_id: string | null;
  name: string;
  is_system_evidence: boolean;
  created_by: string;
  created_at: string;
}

export interface DocumentItem {
  id: string;
  workspace_id: string;
  folder_id: string | null;
  task_id: string | null;
  name: string;
  file_url: string;
  item_type: DocumentItemType;
  file_size: number | null;
  uploaded_by: string;
  created_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  token_or_subscription: Record<string, unknown>;
  created_at: string;
}

export type ChatThreadType = 'group' | 'dm';
export type ChatThreadKeyStatus = 'active' | 'pending_owner_approval';
export type ChatMessageType = 'text' | 'image' | 'file';

export interface UserChatKey {
  user_id: string;
  public_key_jwk: JsonWebKey;
  device_key_id: string;
  updated_at: string;
}

export interface ChatThread {
  id: string;
  workspace_id: string | null;
  type: ChatThreadType;
  created_at: string;
}

export interface ChatThreadKey {
  thread_id: string;
  user_id: string;
  encrypted_aes_key: string;
  wrapped_for_device_key_id: string;
  status: ChatThreadKeyStatus;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  thread_id: string;
  workspace_id: string | null;
  sender_id: string;
  ciphertext: string;
  iv: string;
  message_type: ChatMessageType;
  attachment_path: string | null;
  attachment_meta_encrypted: string | null;
  created_at: string;
}
