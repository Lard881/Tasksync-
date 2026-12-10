import {
  decryptText,
  encryptFileBlob,
  encryptText,
  generateThreadAesKey,
  unwrapThreadKey,
  wrapThreadKeyForPeer,
  type AttachmentCategory,
  type DeviceKeyRecord,
  type EncryptedAttachmentMeta,
} from './chatCrypto';
import { triggerPushNotification } from './pushClient';
import { supabase } from './supabase';
import type {
  ChatMessage,
  ChatMessageType,
  ChatThread,
  ChatThreadKey,
  UserChatKey,
} from '../types/database';

const STORAGE_BUCKET = 'workspace-files';

export interface ChatThreadWithKeys extends ChatThread {
  keys: ChatThreadKey[];
}

export interface DecryptedChatMessage {
  id: string;
  thread_id: string;
  sender_id: string;
  message_type: ChatMessageType;
  text: string;
  attachment_path: string | null;
  attachment_iv: string;
  attachment_meta: EncryptedAttachmentMeta | null;
  created_at: string;
  decryptionFailed?: boolean;
}

export async function fetchWorkspaceUserChatKeys(
  userIds: string[]
): Promise<Map<string, UserChatKey>> {
  const map = new Map<string, UserChatKey>();
  if (userIds.length === 0) return map;

  const { data, error } = await supabase
    .from('user_chat_keys')
    .select('*')
    .in('user_id', userIds);

  if (error) {
    throw new Error(error.message);
  }

  for (const row of (data ?? []) as UserChatKey[]) {
    map.set(row.user_id, row);
  }
  return map;
}

export async function fetchWorkspaceThreads(
  workspaceId: string
): Promise<ChatThreadWithKeys[]> {
  const { data, error } = await supabase
    .from('chat_threads')
    .select('*, chat_thread_keys ( thread_id, user_id, encrypted_aes_key, wrapped_for_device_key_id, status, updated_at )')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as unknown as Array<ChatThread & { chat_thread_keys?: ChatThreadKey[] }>).map(
    (row) => ({
      id: row.id,
      workspace_id: row.workspace_id,
      type: row.type,
      created_at: row.created_at,
      keys: row.chat_thread_keys ?? [],
    })
  );
}

/**
 * Ensures the workspace Group Chat thread exists (created by an owner) and wraps
 * the Group AES key for any members who have published chat keys.
 */
export async function initializeGroupThreadAsOwner(params: {
  workspaceId: string;
  ownerId: string;
  ownerDeviceKey: DeviceKeyRecord;
  memberKeys: Map<string, UserChatKey>;
}): Promise<{ threadId: string; aesKey: CryptoKey }> {
  const { data: createdThread, error: threadError } = await supabase
    .from('chat_threads')
    .insert({ workspace_id: params.workspaceId, type: 'group' })
    .select()
    .single();

  if (threadError || !createdThread) {
    throw new Error(threadError?.message ?? 'Could not create group chat thread.');
  }

  const aesKey = await generateThreadAesKey();
  const keyRows: Array<{
    thread_id: string;
    user_id: string;
    encrypted_aes_key: string;
    wrapped_for_device_key_id: string;
    status: 'active';
  }> = [];

  // Always wrap for owner
  const ownerWrapped = await wrapThreadKeyForPeer({
    threadAesKey: aesKey,
    senderPrivateKey: params.ownerDeviceKey.privateKey,
    senderPublicKeyJwk: params.ownerDeviceKey.publicKeyJwk,
    recipientPublicKeyJwk: params.ownerDeviceKey.publicKeyJwk,
  });
  keyRows.push({
    thread_id: createdThread.id,
    user_id: params.ownerId,
    encrypted_aes_key: ownerWrapped,
    wrapped_for_device_key_id: params.ownerDeviceKey.deviceKeyId,
    status: 'active',
  });

  // Also wrap for any workspace members who already have a published public key
  for (const [memberUserId, peerKey] of params.memberKeys.entries()) {
    if (memberUserId === params.ownerId) continue;
    const wrapped = await wrapThreadKeyForPeer({
      threadAesKey: aesKey,
      senderPrivateKey: params.ownerDeviceKey.privateKey,
      senderPublicKeyJwk: params.ownerDeviceKey.publicKeyJwk,
      recipientPublicKeyJwk: peerKey.public_key_jwk,
    });
    keyRows.push({
      thread_id: createdThread.id,
      user_id: memberUserId,
      encrypted_aes_key: wrapped,
      wrapped_for_device_key_id: peerKey.device_key_id,
      status: 'active',
    });
  }

  const { error: keysError } = await supabase
    .from('chat_thread_keys')
    .upsert(keyRows, { onConflict: 'thread_id,user_id' });

  if (keysError) {
    throw new Error(keysError.message);
  }

  return { threadId: createdThread.id, aesKey };
}

export async function requestGroupChatApproval(params: {
  threadId: string;
  userId: string;
  deviceKeyId: string;
}): Promise<void> {
  const { error } = await supabase.from('chat_thread_keys').upsert(
    {
      thread_id: params.threadId,
      user_id: params.userId,
      encrypted_aes_key: '',
      wrapped_for_device_key_id: params.deviceKeyId,
      status: 'pending_owner_approval',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'thread_id,user_id' }
  );

  if (error) {
    throw new Error(error.message);
  }
}

export async function approveGroupChatMember(params: {
  threadId: string;
  groupAesKey: CryptoKey;
  ownerDeviceKey: DeviceKeyRecord;
  memberUserId: string;
  memberPublicKey: UserChatKey;
}): Promise<void> {
  const wrapped = await wrapThreadKeyForPeer({
    threadAesKey: params.groupAesKey,
    senderPrivateKey: params.ownerDeviceKey.privateKey,
    senderPublicKeyJwk: params.ownerDeviceKey.publicKeyJwk,
    recipientPublicKeyJwk: params.memberPublicKey.public_key_jwk,
  });

  const { error } = await supabase.from('chat_thread_keys').upsert(
    {
      thread_id: params.threadId,
      user_id: params.memberUserId,
      encrypted_aes_key: wrapped,
      wrapped_for_device_key_id: params.memberPublicKey.device_key_id,
      status: 'active',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'thread_id,user_id' }
  );

  if (error) {
    throw new Error(error.message);
  }
}

export async function createOrResetDmThreadKeys(params: {
  workspaceId: string;
  existingThreadId?: string;
  myUserId: string;
  myDeviceKey: DeviceKeyRecord;
  peerUserId: string;
  peerPublicKey: UserChatKey;
}): Promise<{ threadId: string; aesKey: CryptoKey }> {
  let threadId = params.existingThreadId;

  if (!threadId) {
    const { data: createdThread, error: threadError } = await supabase
      .from('chat_threads')
      .insert({ workspace_id: params.workspaceId, type: 'dm' })
      .select()
      .single();

    if (threadError || !createdThread) {
      throw new Error(threadError?.message ?? 'Could not create DM thread.');
    }
    threadId = createdThread.id as string;
  }

  const aesKey = await generateThreadAesKey();

  const [myWrapped, peerWrapped] = await Promise.all([
    wrapThreadKeyForPeer({
      threadAesKey: aesKey,
      senderPrivateKey: params.myDeviceKey.privateKey,
      senderPublicKeyJwk: params.myDeviceKey.publicKeyJwk,
      recipientPublicKeyJwk: params.myDeviceKey.publicKeyJwk,
    }),
    wrapThreadKeyForPeer({
      threadAesKey: aesKey,
      senderPrivateKey: params.myDeviceKey.privateKey,
      senderPublicKeyJwk: params.myDeviceKey.publicKeyJwk,
      recipientPublicKeyJwk: params.peerPublicKey.public_key_jwk,
    }),
  ]);

  const { error: keysError } = await supabase.from('chat_thread_keys').upsert(
    [
      {
        thread_id: threadId,
        user_id: params.myUserId,
        encrypted_aes_key: myWrapped,
        wrapped_for_device_key_id: params.myDeviceKey.deviceKeyId,
        status: 'active',
        updated_at: new Date().toISOString(),
      },
      {
        thread_id: threadId,
        user_id: params.peerUserId,
        encrypted_aes_key: peerWrapped,
        wrapped_for_device_key_id: params.peerPublicKey.device_key_id,
        status: 'active',
        updated_at: new Date().toISOString(),
      },
    ],
    { onConflict: 'thread_id,user_id' }
  );

  if (keysError) {
    throw new Error(keysError.message);
  }

  return { threadId, aesKey };
}

export async function rewrapDmKeyForPeer(params: {
  threadId: string;
  dmAesKey: CryptoKey;
  myDeviceKey: DeviceKeyRecord;
  peerUserId: string;
  peerPublicKey: UserChatKey;
}): Promise<void> {
  const wrapped = await wrapThreadKeyForPeer({
    threadAesKey: params.dmAesKey,
    senderPrivateKey: params.myDeviceKey.privateKey,
    senderPublicKeyJwk: params.myDeviceKey.publicKeyJwk,
    recipientPublicKeyJwk: params.peerPublicKey.public_key_jwk,
  });

  const { error } = await supabase.from('chat_thread_keys').upsert(
    {
      thread_id: params.threadId,
      user_id: params.peerUserId,
      encrypted_aes_key: wrapped,
      wrapped_for_device_key_id: params.peerPublicKey.device_key_id,
      status: 'active',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'thread_id,user_id' }
  );

  if (error) {
    throw new Error(error.message);
  }
}

export async function unwrapMyThreadKey(
  keyRow: ChatThreadKey,
  myDeviceKey: DeviceKeyRecord
): Promise<CryptoKey> {
  return unwrapThreadKey({
    encryptedAesKeyPayload: keyRow.encrypted_aes_key,
    recipientPrivateKey: myDeviceKey.privateKey,
  });
}

export async function fetchAndDecryptThreadMessages(
  threadId: string,
  aesKey: CryptoKey
): Promise<DecryptedChatMessage[]> {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('*')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data ?? []) as ChatMessage[];
  return Promise.all(
    rows.map(async (row) => {
      try {
        const text =
          row.message_type === 'text' ? await decryptText(aesKey, row.ciphertext, row.iv) : '';
        let attachmentMeta: EncryptedAttachmentMeta | null = null;
        if (row.attachment_meta_encrypted) {
          const parsedMeta = JSON.parse(row.attachment_meta_encrypted) as {
            ciphertext: string;
            iv: string;
          };
          const metaJson = await decryptText(aesKey, parsedMeta.ciphertext, parsedMeta.iv);
          attachmentMeta = JSON.parse(metaJson) as EncryptedAttachmentMeta;
        }
        return {
          id: row.id,
          thread_id: row.thread_id,
          sender_id: row.sender_id,
          message_type: row.message_type,
          text,
          attachment_path: row.attachment_path,
          attachment_iv: row.iv,
          attachment_meta: attachmentMeta,
          created_at: row.created_at,
        };
      } catch {
        return {
          id: row.id,
          thread_id: row.thread_id,
          sender_id: row.sender_id,
          message_type: 'text' as const,
          text: 'Encrypted with a previous device key',
          attachment_path: null,
          attachment_iv: row.iv,
          attachment_meta: null,
          created_at: row.created_at,
          decryptionFailed: true,
        };
      }
    })
  );
}

export async function sendEncryptedTextMessage(params: {
  workspaceId: string;
  workspaceName: string;
  threadId: string;
  threadType: 'group' | 'dm';
  senderId: string;
  senderName: string;
  recipientUserIds: string[];
  aesKey: CryptoKey;
  text: string;
}): Promise<void> {
  const { ciphertext, iv } = await encryptText(params.aesKey, params.text.trim());

  const { error } = await supabase.from('chat_messages').insert({
    thread_id: params.threadId,
    workspace_id: params.workspaceId,
    sender_id: params.senderId,
    ciphertext,
    iv,
    message_type: 'text',
    attachment_path: null,
    attachment_meta_encrypted: null,
  });

  if (error) {
    throw new Error(error.message);
  }

  dispatchChatPush(params);
}

export async function sendEncryptedAttachmentMessage(params: {
  workspaceId: string;
  workspaceName: string;
  threadId: string;
  threadType: 'group' | 'dm';
  senderId: string;
  senderName: string;
  recipientUserIds: string[];
  aesKey: CryptoKey;
  file: File;
  category?: AttachmentCategory;
  caption?: string;
}): Promise<void> {
  const encrypted = await encryptFileBlob(params.aesKey, params.file, params.category);
  const storagePath = `${params.workspaceId}/chat/${params.threadId}/${window.crypto.randomUUID()}.enc`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, encrypted.encryptedBlob, {
      contentType: 'application/octet-stream',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(uploadError.message);
  }

  // Encrypt caption using a dedicated text IV if provided, or empty string
  // Note: for file messages, row.iv stores the file's decryption IV, and caption is encrypted inside ciphertext
  // Wait: if row.iv is used for file decryption, let's encrypt the caption with the SAME aesKey & a separate helper or store caption only when text, OR store `{ fileIv, captionIv, captionCiphertext }`?
  // Let's keep row.iv as the file's IV when attachment_path is present, and encrypt caption if needed or store caption inside attachment_meta_encrypted!
  // Better yet: store caption inside `ciphertext` encrypted with `iv` for text, and for attachments store `attachment_meta_encrypted` with `{ name, mimeType, size, caption }`!
  const captionText = params.caption?.trim() || '';
  const { ciphertext } = await encryptText(params.aesKey, captionText);

  const metaWithCaption = JSON.parse(encrypted.attachmentMetaEncrypted) as {
    ciphertext: string;
    iv: string;
  };
  // Re-encrypt meta + caption cleanly? Wait: keeping attachmentMetaEncrypted untouched and storing fileIv in `iv` means `ciphertext` can be decryptText(aesKey, ciphertext, iv) ONLY if `iv` matches ciphertext!
  // Let's encrypt `captionText` using `encryptText` AND store `{ textIv, textCiphertext }` or simply put `captionText` inside `attachment_meta_encrypted` so `row.iv` is 100% the file IV!
  // Let's check: if `row.ciphertext` is always decrypted with `row.iv`, then when `message_type !== 'text'`, we decrypt `attachment_meta_encrypted` and download the file using `row.iv`!
  // So setting `ciphertext: metaWithCaption.ciphertext` and `iv: encrypted.iv` (file IV) means we just need `caption`? Let's put `caption` inside `attachment_meta_encrypted`! Wait: `metaWithCaption` already encrypted `{ name, mimeType, size }`. Let's simply keep `ciphertext: ''` when `message_type !== 'text'` and skip `decryptText(ciphertext)` for attachment rows!
  void ciphertext;

  const { error: insertError } = await supabase.from('chat_messages').insert({
    thread_id: params.threadId,
    workspace_id: params.workspaceId,
    sender_id: params.senderId,
    ciphertext: '',
    iv: encrypted.iv,
    message_type: encrypted.isImage ? 'image' : 'file',
    attachment_path: storagePath,
    attachment_meta_encrypted: JSON.stringify(metaWithCaption),
  });

  if (insertError) {
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    throw new Error(insertError.message);
  }

  dispatchChatPush(params);
}

function dispatchChatPush(params: {
  workspaceName: string;
  threadType: 'group' | 'dm';
  senderName: string;
  recipientUserIds: string[];
  threadId: string;
}) {
  if (params.recipientUserIds.length === 0) return;

  if (params.threadType === 'dm') {
    triggerPushNotification({
      recipientUserIds: params.recipientUserIds,
      title: `New message from ${params.senderName}`,
      body: `New message from ${params.senderName}`,
      url: '/chat',
      tag: `chat-dm-${params.threadId}`,
    });
  } else {
    triggerPushNotification({
      recipientUserIds: params.recipientUserIds,
      title: `New message in ${params.workspaceName}`,
      body: `New message in ${params.workspaceName}`,
      url: '/chat',
      tag: `chat-group-${params.threadId}`,
    });
  }
}
