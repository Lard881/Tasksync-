import { compressImageIfNeeded, validateFileSize } from './documentsApi';
import { supabase } from './supabase';

const IDB_NAME = 'tasksync_e2ee_db';
const IDB_STORE = 'device_keys';
const IDB_VERSION = 1;

export interface DeviceKeyRecord {
  userId: string;
  deviceKeyId: string;
  publicKeyJwk: JsonWebKey;
  privateKey: CryptoKey;
}

interface WrappedThreadKeyPayload {
  v: 1;
  senderPublicKeyJwk: JsonWebKey;
  iv: string;
  wrappedKey: string;
}

export type AttachmentCategory = 'image' | 'document' | 'file';

export interface EncryptedAttachmentMeta {
  name: string;
  mimeType: string;
  size: number;
  category?: AttachmentCategory;
  caption?: string;
  forwarded?: boolean;
}

// ----------------------------------------------------------------------------
// Base64 & IndexedDB Helpers
// ----------------------------------------------------------------------------

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return window.btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'userId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB.'));
  });
}

async function readDeviceKeyFromIdb(userId: string): Promise<DeviceKeyRecord | null> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(userId);
    req.onsuccess = () => resolve((req.result as DeviceKeyRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Could not read E2EE key.'));
  });
}

async function writeDeviceKeyToIdb(record: DeviceKeyRecord): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Could not store E2EE key.'));
  });
}

// ----------------------------------------------------------------------------
// 1. Device Identity Key Pair (ECDH P-256 stored in IndexedDB)
// ----------------------------------------------------------------------------

export async function getOrCreateDeviceKeyPair(userId: string): Promise<DeviceKeyRecord> {
  const existing = await readDeviceKeyFromIdb(userId);
  if (existing && existing.privateKey && existing.publicKeyJwk && existing.deviceKeyId) {
    return existing;
  }

  const keyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey']
  );

  const publicKeyJwk = await window.crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const record: DeviceKeyRecord = {
    userId,
    deviceKeyId: window.crypto.randomUUID(),
    publicKeyJwk,
    privateKey: keyPair.privateKey,
  };

  await writeDeviceKeyToIdb(record);
  return record;
}

/**
 * Ensures the user has a local ECDH key pair in IndexedDB AND publishes
 * the public key + deviceKeyId to Supabase `user_chat_keys`.
 */
export async function ensurePublishedChatIdentity(userId: string): Promise<DeviceKeyRecord> {
  const localKey = await getOrCreateDeviceKeyPair(userId);

  const { data: remoteKey } = await supabase
    .from('user_chat_keys')
    .select('device_key_id')
    .eq('user_id', userId)
    .eq('device_key_id', localKey.deviceKeyId)
    .maybeSingle();

  if (!remoteKey) {
    const { error } = await supabase.from('user_chat_keys').upsert(
      {
        user_id: userId,
        public_key_jwk: localKey.publicKeyJwk,
        device_key_id: localKey.deviceKeyId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,device_key_id' }
    );
    if (error) {
      throw new Error(error.message);
    }
  }

  return localKey;
}

// ----------------------------------------------------------------------------
// 2. Thread AES-GCM Key Generation & ECDH Key Wrapping / Unwrapping
// ----------------------------------------------------------------------------

export async function generateThreadAesKey(): Promise<CryptoKey> {
  return window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

async function deriveEcdhWrappingKey(
  localPrivateKey: CryptoKey,
  peerPublicKeyJwk: JsonWebKey
): Promise<CryptoKey> {
  const peerPublicKey = await window.crypto.subtle.importKey(
    'jwk',
    peerPublicKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  return window.crypto.subtle.deriveKey(
    { name: 'ECDH', public: peerPublicKey },
    localPrivateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function wrapThreadKeyForPeer(params: {
  threadAesKey: CryptoKey;
  senderPrivateKey: CryptoKey;
  senderPublicKeyJwk: JsonWebKey;
  recipientPublicKeyJwk: JsonWebKey;
}): Promise<string> {
  const wrappingKey = await deriveEcdhWrappingKey(
    params.senderPrivateKey,
    params.recipientPublicKeyJwk
  );

  const rawThreadKey = await window.crypto.subtle.exportKey('raw', params.threadAesKey);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const wrappedBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    wrappingKey,
    rawThreadKey
  );

  const payload: WrappedThreadKeyPayload = {
    v: 1,
    senderPublicKeyJwk: params.senderPublicKeyJwk,
    iv: bytesToBase64(iv),
    wrappedKey: bytesToBase64(new Uint8Array(wrappedBuffer)),
  };

  return JSON.stringify(payload);
}

export async function unwrapThreadKey(params: {
  encryptedAesKeyPayload: string;
  recipientPrivateKey: CryptoKey;
}): Promise<CryptoKey> {
  const parsed = JSON.parse(params.encryptedAesKeyPayload) as WrappedThreadKeyPayload;
  const wrappingKey = await deriveEcdhWrappingKey(
    params.recipientPrivateKey,
    parsed.senderPublicKeyJwk
  );

  const iv = base64ToBytes(parsed.iv);
  const wrappedBytes = base64ToBytes(parsed.wrappedKey);

  const rawThreadKey = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    wrappingKey,
    wrappedBytes.buffer as ArrayBuffer
  );

  return window.crypto.subtle.importKey(
    'raw',
    rawThreadKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

// ----------------------------------------------------------------------------
// 3. Message Text & File Attachment Encryption / Decryption
// ----------------------------------------------------------------------------

export async function encryptText(
  aesKey: CryptoKey,
  plaintext: string
): Promise<{ ciphertext: string; iv: string }> {
  const encoder = new TextEncoder();
  const data = encoder.encode(plaintext);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  const encrypted = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    data
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(iv),
  };
}

export async function decryptText(
  aesKey: CryptoKey,
  ciphertextBase64: string,
  ivBase64: string
): Promise<string> {
  const ciphertext = base64ToBytes(ciphertextBase64);
  const iv = base64ToBytes(ivBase64);

  const decrypted = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    aesKey,
    ciphertext.buffer as ArrayBuffer
  );

  return new TextDecoder().decode(decrypted);
}

export async function encryptFileBlob(
  aesKey: CryptoKey,
  file: File,
  category?: AttachmentCategory,
  forwarded?: boolean,
  caption?: string
): Promise<{
  encryptedBlob: Blob;
  iv: string;
  attachmentMetaEncrypted: string;
  isImage: boolean;
}> {
  const sizeError = validateFileSize(file);
  if (sizeError) {
    throw new Error(sizeError);
  }

  const preparedFile = await compressImageIfNeeded(file);
  const preparedError = validateFileSize(preparedFile);
  if (preparedError) {
    throw new Error(preparedError);
  }

  const plainBuffer = await preparedFile.arrayBuffer();
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encryptedBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    plainBuffer
  );

  const isImage = (preparedFile.type || '').startsWith('image/');
  const trimmedCaption = caption?.trim();
  const meta: EncryptedAttachmentMeta = {
    name: preparedFile.name,
    mimeType: preparedFile.type || 'application/octet-stream',
    size: preparedFile.size,
    category: category ?? (isImage ? 'image' : 'file'),
    caption: trimmedCaption || undefined,
    forwarded: forwarded || undefined,
  };
  const encryptedMeta = await encryptText(aesKey, JSON.stringify(meta));

  return {
    encryptedBlob: new Blob([encryptedBuffer], { type: 'application/octet-stream' }),
    iv: bytesToBase64(iv),
    attachmentMetaEncrypted: JSON.stringify(encryptedMeta),
    isImage: category === 'image' || isImage,
  };
}

export async function decryptFileBlob(
  aesKey: CryptoKey,
  encryptedBuffer: ArrayBuffer,
  ivBase64: string,
  mimeType = 'application/octet-stream'
): Promise<Blob> {
  const iv = base64ToBytes(ivBase64);
  const decryptedBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    aesKey,
    encryptedBuffer
  );

  return new Blob([decryptedBuffer], { type: mimeType });
}
