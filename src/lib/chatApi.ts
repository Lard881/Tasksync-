import {
  decryptFileBlob,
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

export interface ReplyToInfo {
  id: string;
  senderName: string;
  preview: string;
}

export interface DecryptedChatMessage {
  id: string;
  thread_id: string;
  sender_id: string;
  message_type: ChatMessageType;
  text: string;
  replyTo?: ReplyToInfo;
  forwarded?: boolean;
  attachment_path: string | null;
  attachment_iv: string;
  attachment_meta: EncryptedAttachmentMeta | null;
  created_at: string;
  decryptionFailed?: boolean;
}

function encodeTextPayload(
  text: string,
  options?: { replyTo?: ReplyToInfo; forwarded?: boolean }
): string {
  if (!options?.replyTo && !options?.forwarded) {
    return text;
  }
  return JSON.stringify({
    __ts_msg: 1,
    text,
    replyTo: options.replyTo,
    forwarded: options.forwarded || undefined,
  });
}

function decodeTextPayload(raw: string): {
  text: string;
  replyTo?: ReplyToInfo;
  forwarded?: boolean;
} {
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as {
        __ts_msg?: number;
        text?: string;
        replyTo?: ReplyToInfo;
        forwarded?: boolean;
      };
      if (parsed && parsed.__ts_msg === 1) {
        return {
          text: String(parsed.text ?? ''),
          replyTo: parsed.replyTo,
          forwarded: Boolean(parsed.forwarded),
        };
      }
    } catch {
      // Plain text that happened to start with '{'
    }
  }
  return { text: raw };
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
    .or(`workspace_id.eq.${workspaceId},type.eq.dm`)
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
      .insert({ workspace_id: null, type: 'dm', created_by: params.myUserId })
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
  aesKey: CryptoKey,
  currentUserId?: string
): Promise<DecryptedChatMessage[]> {
  const [{ data, error }, hiddenResult] = await Promise.all([
    supabase
      .from('chat_messages')
      .select('*')
      .eq('thread_id', threadId)
      .order('created_at', { ascending: true }),
    currentUserId
      ? supabase
          .from('chat_message_deletions')
          .select('message_id')
          .eq('user_id', currentUserId)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (error) {
    throw new Error(error.message);
  }

  const hiddenIds = new Set<string>(
    ((hiddenResult.data ?? []) as Array<{ message_id: string }>).map((r) => r.message_id)
  );

  const rows = ((data ?? []) as ChatMessage[]).filter((row) => !hiddenIds.has(row.id));

  return Promise.all(
    rows.map(async (row) => {
      try {
        const rawText =
          row.message_type === 'text' ? await decryptText(aesKey, row.ciphertext, row.iv) : '';
        const decoded = decodeTextPayload(rawText);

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
          text: decoded.text,
          replyTo: decoded.replyTo,
          forwarded: decoded.forwarded || attachmentMeta?.forwarded,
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
  replyTo?: ReplyToInfo;
  forwarded?: boolean;
}): Promise<void> {
  const encoded = encodeTextPayload(params.text.trim(), {
    replyTo: params.replyTo,
    forwarded: params.forwarded,
  });
  const { ciphertext, iv } = await encryptText(params.aesKey, encoded);

  const { error } = await supabase.from('chat_messages').insert({
    thread_id: params.threadId,
    workspace_id: params.threadType === 'group' ? params.workspaceId : null,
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
  forwarded?: boolean;
}): Promise<void> {
  const encrypted = await encryptFileBlob(
    params.aesKey,
    params.file,
    params.category,
    params.forwarded,
    params.caption
  );
  const storagePath =
    params.threadType === 'dm'
      ? `dm/${params.threadId}/${window.crypto.randomUUID()}.enc`
      : `${params.workspaceId}/chat/${params.threadId}/${window.crypto.randomUUID()}.enc`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, encrypted.encryptedBlob, {
      contentType: 'application/octet-stream',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(uploadError.message);
  }

  const { error: insertError } = await supabase.from('chat_messages').insert({
    thread_id: params.threadId,
    workspace_id: params.threadType === 'group' ? params.workspaceId : null,
    sender_id: params.senderId,
    ciphertext: '',
    iv: encrypted.iv,
    message_type: encrypted.isImage ? 'image' : 'file',
    attachment_path: storagePath,
    attachment_meta_encrypted: encrypted.attachmentMetaEncrypted,
  });

  if (insertError) {
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    throw new Error(insertError.message);
  }

  dispatchChatPush(params);
}

export async function deleteMessagesForMe(
  messageIds: string[],
  userId: string
): Promise<void> {
  if (messageIds.length === 0) return;

  const rows = messageIds.map((messageId) => ({
    message_id: messageId,
    user_id: userId,
  }));

  const { error } = await supabase
    .from('chat_message_deletions')
    .upsert(rows, { onConflict: 'message_id,user_id', ignoreDuplicates: true });

  if (error) {
    throw new Error(error.message);
  }
}

export async function deleteMessagesForEveryone(
  messages: Array<{ id: string; attachment_path: string | null }>
): Promise<void> {
  if (messages.length === 0) return;

  const attachmentPaths = messages
    .map((m) => m.attachment_path)
    .filter((p): p is string => Boolean(p));

  if (attachmentPaths.length > 0) {
    await supabase.storage.from(STORAGE_BUCKET).remove(attachmentPaths);
  }

  const { error } = await supabase
    .from('chat_messages')
    .delete()
    .in(
      'id',
      messages.map((m) => m.id)
    );

  if (error) {
    throw new Error(error.message);
  }
}

export interface ForwardTargetThread {
  threadId: string;
  threadType: 'group' | 'dm';
  aesKey: CryptoKey;
  recipientUserIds: string[];
}

export async function forwardMessagesToThreads(params: {
  workspaceId: string;
  workspaceName: string;
  senderId: string;
  senderName: string;
  sourceAesKey: CryptoKey;
  messages: DecryptedChatMessage[];
  targets: ForwardTargetThread[];
}): Promise<void> {
  // Decrypt each attachment once and reuse across all forward targets
  const decryptedFileCache = new Map<string, File>();

  for (const msg of params.messages) {
    if (msg.decryptionFailed) continue;

    if (msg.message_type !== 'text' && msg.attachment_path) {
      const { data, error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .download(msg.attachment_path);

      if (error || !data) {
        throw new Error(error?.message ?? 'Could not download attachment to forward.');
      }

      const buffer = await data.arrayBuffer();
      const blob = await decryptFileBlob(
        params.sourceAesKey,
        buffer,
        msg.attachment_iv,
        msg.attachment_meta?.mimeType || 'application/octet-stream'
      );
      const file = new File([blob], msg.attachment_meta?.name || 'forwarded-file', {
        type: msg.attachment_meta?.mimeType || 'application/octet-stream',
      });
      decryptedFileCache.set(msg.id, file);
    }
  }

  for (const target of params.targets) {
    for (const msg of params.messages) {
      if (msg.decryptionFailed) continue;

      if (msg.message_type === 'text') {
        await sendEncryptedTextMessage({
          workspaceId: params.workspaceId,
          workspaceName: params.workspaceName,
          threadId: target.threadId,
          threadType: target.threadType,
          senderId: params.senderId,
          senderName: params.senderName,
          recipientUserIds: target.recipientUserIds,
          aesKey: target.aesKey,
          text: msg.text,
          forwarded: true,
        });
      } else {
        const file = decryptedFileCache.get(msg.id);
        if (!file) continue;
        await sendEncryptedAttachmentMessage({
          workspaceId: params.workspaceId,
          workspaceName: params.workspaceName,
          threadId: target.threadId,
          threadType: target.threadType,
          senderId: params.senderId,
          senderName: params.senderName,
          recipientUserIds: target.recipientUserIds,
          aesKey: target.aesKey,
          file,
          category: msg.attachment_meta?.category,
          caption: msg.attachment_meta?.caption,
          forwarded: true,
        });
      }
    }
  }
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
