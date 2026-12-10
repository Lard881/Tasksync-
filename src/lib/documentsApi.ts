import { supabase } from './supabase';
import { triggerPushNotification } from './pushClient';
import type { DocumentItem, Folder } from '../types/database';

const STORAGE_BUCKET = 'workspace-files';
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB free-tier guardrail
const IMAGE_COMPRESS_THRESHOLD_BYTES = 1024 * 1024; // 1 MB
const MAX_IMAGE_DIMENSION = 1600;
const COMPRESSIBLE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function validateFileSize(file: File): string | null {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `"${file.name}" is ${formatFileSize(file.size)}, which exceeds the 10 MB maximum file size limit.`;
  }
  return null;
}

export async function compressImageIfNeeded(file: File): Promise<File> {
  if (
    !COMPRESSIBLE_IMAGE_TYPES.has(file.type) ||
    file.size <= IMAGE_COMPRESS_THRESHOLD_BYTES
  ) {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    let { width, height } = img;
    if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
      const scale = Math.min(MAX_IMAGE_DIMENSION / width, MAX_IMAGE_DIMENSION / height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, width, height);

    const targetMime = file.type === 'image/png' ? 'image/webp' : file.type;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, 0.82)
    );

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const nextName =
      targetMime === 'image/webp' && !file.name.toLowerCase().endsWith('.webp')
        ? file.name.replace(/\.[^.]+$/, '.webp')
        : file.name;

    return new File([blob], nextName, {
      type: targetMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function buildStoragePath(workspaceId: string, scope: string, fileName: string): string {
  const uniquePrefix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${workspaceId}/${scope}/${uniquePrefix}-${sanitizeFileName(fileName)}`;
}

export function formatFileSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function fetchWorkspaceFolders(workspaceId: string): Promise<Folder[]> {
  const { data, error } = await supabase
    .from('folders')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('is_system_evidence', { ascending: false })
    .order('name', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as Folder[];
}

export async function fetchWorkspaceDocuments(workspaceId: string): Promise<DocumentItem[]> {
  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as DocumentItem[];
}

export async function fetchTaskDocuments(taskId: string): Promise<DocumentItem[]> {
  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .eq('task_id', taskId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as DocumentItem[];
}

export async function ensureTaskEvidenceRootFolder(
  workspaceId: string,
  userId: string
): Promise<Folder> {
  const { data: existing, error: findError } = await supabase
    .from('folders')
    .select('*')
    .eq('workspace_id', workspaceId)
    .eq('is_system_evidence', true)
    .maybeSingle();

  if (findError) {
    throw new Error(findError.message);
  }

  if (existing) {
    return existing as Folder;
  }

  const { data: created, error: createError } = await supabase
    .from('folders')
    .insert({
      workspace_id: workspaceId,
      parent_folder_id: null,
      task_id: null,
      name: 'Task Evidence',
      is_system_evidence: true,
      created_by: userId,
    })
    .select()
    .single();

  if (createError || !created) {
    throw new Error(createError?.message ?? 'Could not locate Task Evidence folder.');
  }

  return created as Folder;
}

export async function ensureTaskEvidenceSubfolder(
  workspaceId: string,
  taskId: string,
  taskTitle: string,
  userId: string
): Promise<Folder> {
  const rootFolder = await ensureTaskEvidenceRootFolder(workspaceId, userId);

  const { data: existing, error: findError } = await supabase
    .from('folders')
    .select('*')
    .eq('workspace_id', workspaceId)
    .eq('parent_folder_id', rootFolder.id)
    .eq('task_id', taskId)
    .limit(1)
    .maybeSingle();

  if (findError) {
    throw new Error(findError.message);
  }

  if (existing) {
    return existing as Folder;
  }

  const { data: created, error: createError } = await supabase
    .from('folders')
    .insert({
      workspace_id: workspaceId,
      parent_folder_id: rootFolder.id,
      task_id: taskId,
      name: taskTitle.trim() || 'Task Proof',
      is_system_evidence: false,
      created_by: userId,
    })
    .select()
    .single();

  if (createError || !created) {
    throw new Error(createError?.message ?? 'Could not create task evidence subfolder.');
  }

  return created as Folder;
}

export async function createCustomFolder(params: {
  workspaceId: string;
  parentFolderId: string | null;
  name: string;
  createdBy: string;
}): Promise<Folder> {
  const trimmed = params.name.trim();
  if (!trimmed) {
    throw new Error('Folder name is required.');
  }

  const { data, error } = await supabase
    .from('folders')
    .insert({
      workspace_id: params.workspaceId,
      parent_folder_id: params.parentFolderId,
      task_id: null,
      name: trimmed,
      is_system_evidence: false,
      created_by: params.createdBy,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Could not create folder.');
  }

  return data as Folder;
}

export async function uploadFileDocument(params: {
  workspaceId: string;
  folderId: string | null;
  taskId: string | null;
  file: File;
  uploadedBy: string;
}): Promise<DocumentItem> {
  const rawSizeError = validateFileSize(params.file);
  if (rawSizeError) {
    throw new Error(rawSizeError);
  }

  const preparedFile = await compressImageIfNeeded(params.file);
  const preparedSizeError = validateFileSize(preparedFile);
  if (preparedSizeError) {
    throw new Error(preparedSizeError);
  }

  const scope = params.taskId ? `evidence-${params.taskId}` : `folder-${params.folderId ?? 'root'}`;
  const storagePath = buildStoragePath(params.workspaceId, scope, preparedFile.name);

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, preparedFile, {
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(uploadError.message);
  }

  const { data, error: insertError } = await supabase
    .from('documents')
    .insert({
      workspace_id: params.workspaceId,
      folder_id: params.folderId,
      task_id: params.taskId,
      name: preparedFile.name,
      file_url: storagePath,
      item_type: 'file',
      file_size: preparedFile.size,
      uploaded_by: params.uploadedBy,
    })
    .select()
    .single();

  if (insertError || !data) {
    // Clean up orphaned storage file if DB insert failed
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    throw new Error(insertError?.message ?? 'Could not save document record.');
  }

  return data as DocumentItem;
}

export async function createLinkDocument(params: {
  workspaceId: string;
  folderId: string | null;
  taskId: string | null;
  name: string;
  url: string;
  uploadedBy: string;
}): Promise<DocumentItem> {
  let normalizedUrl = params.url.trim();
  if (!/^https?:\/\//i.test(normalizedUrl)) {
    normalizedUrl = `https://${normalizedUrl}`;
  }

  const displayName = params.name.trim() || normalizedUrl;

  const { data, error } = await supabase
    .from('documents')
    .insert({
      workspace_id: params.workspaceId,
      folder_id: params.folderId,
      task_id: params.taskId,
      name: displayName,
      file_url: normalizedUrl,
      item_type: 'link',
      file_size: null,
      uploaded_by: params.uploadedBy,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Could not save link.');
  }

  return data as DocumentItem;
}

export interface SubmitEvidenceParams {
  workspaceId: string;
  taskId: string;
  taskTitle: string;
  userId: string;
  completionNote: string;
  files: File[];
  links: Array<{ name: string; url: string }>;
}

export async function submitTaskEvidence(params: SubmitEvidenceParams): Promise<Folder> {
  // 1 & 2. Find "Task Evidence" root folder & auto-create task subfolder if missing
  const taskFolder = await ensureTaskEvidenceSubfolder(
    params.workspaceId,
    params.taskId,
    params.taskTitle,
    params.userId
  );

  // 3a. Upload each file into private storage & link to both folder_id and task_id
  for (const file of params.files) {
    await uploadFileDocument({
      workspaceId: params.workspaceId,
      folderId: taskFolder.id,
      taskId: params.taskId,
      file,
      uploadedBy: params.userId,
    });
  }

  // 3b. Insert each external deliverable link linked to both folder_id and task_id
  for (const link of params.links) {
    if (!link.url.trim()) continue;
    await createLinkDocument({
      workspaceId: params.workspaceId,
      folderId: taskFolder.id,
      taskId: params.taskId,
      name: link.name,
      url: link.url,
      uploadedBy: params.userId,
    });
  }

  // 4. Update task status to 'done' and persist completion_note
  const trimmedNote = params.completionNote.trim();
  const { error: updateError } = await supabase
    .from('tasks')
    .update({
      status: 'done',
      completion_note: trimmedNote || null,
    })
    .eq('id', params.taskId);

  if (updateError) {
    throw new Error(updateError.message);
  }

  // 5. Notify task creator + workspace owners (excluding the submitter) asynchronously
  try {
    const [{ data: taskRow }, { data: ownerRows }] = await Promise.all([
      supabase.from('tasks').select('created_by').eq('id', params.taskId).maybeSingle(),
      supabase
        .from('workspace_members')
        .select('user_id')
        .eq('workspace_id', params.workspaceId)
        .eq('role', 'owner'),
    ]);

    const recipientSet = new Set<string>();
    if (taskRow?.created_by) recipientSet.add(taskRow.created_by as string);
    for (const owner of ownerRows ?? []) {
      if (owner.user_id) recipientSet.add(owner.user_id as string);
    }
    recipientSet.delete(params.userId);

    if (recipientSet.size > 0) {
      triggerPushNotification({
        recipientUserIds: [...recipientSet],
        title: 'Task Completed with Evidence',
        body: `"${params.taskTitle}" was marked Done with proof.`,
        url: `/tasks/${params.taskId}`,
        tag: `task-done-${params.taskId}`,
      });
    }
  } catch {
    // Non-blocking notification lookup
  }

  return taskFolder;
}

export async function getDocumentOpenUrl(doc: DocumentItem): Promise<string> {
  if (doc.item_type === 'link') {
    return doc.file_url;
  }

  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(doc.file_url, 300);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Could not generate secure download URL.');
  }

  return data.signedUrl;
}

export async function deleteDocumentItem(doc: DocumentItem): Promise<void> {
  if (doc.item_type === 'file') {
    const { error: storageError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove([doc.file_url]);
    if (storageError) {
      throw new Error(storageError.message);
    }
  }

  const { error } = await supabase.from('documents').delete().eq('id', doc.id);
  if (error) {
    throw new Error(error.message);
  }
}

export async function deleteFolderWithFiles(
  folderId: string,
  allFolders: Folder[],
  allDocuments: DocumentItem[]
): Promise<void> {
  // Collect this folder and all descendant folder IDs so storage objects get cleaned up too
  const folderIds = new Set<string>([folderId]);
  let added = true;
  while (added) {
    added = false;
    for (const folder of allFolders) {
      if (folder.parent_folder_id && folderIds.has(folder.parent_folder_id) && !folderIds.has(folder.id)) {
        folderIds.add(folder.id);
        added = true;
      }
    }
  }

  const storagePaths = allDocuments
    .filter((doc) => doc.folder_id && folderIds.has(doc.folder_id) && doc.item_type === 'file')
    .map((doc) => doc.file_url);

  if (storagePaths.length > 0) {
    const { error: storageError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove(storagePaths);
    if (storageError) {
      throw new Error(storageError.message);
    }
  }

  const { error } = await supabase.from('folders').delete().eq('id', folderId);
  if (error) {
    throw new Error(error.message);
  }
}
