import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Building2,
  ChevronRight,
  ExternalLink,
  FileText,
  FileUp,
  Folder as FolderIcon,
  FolderLock,
  FolderPlus,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useWorkspaceLiveSync } from '../hooks/useWorkspaceLiveSync';
import {
  createCustomFolder,
  createLinkDocument,
  deleteDocumentItem,
  deleteFolderWithFiles,
  fetchWorkspaceDocuments,
  fetchWorkspaceFolders,
  formatFileSize,
  getDocumentOpenUrl,
  uploadFileDocument,
  validateFileSize,
} from '../lib/documentsApi';
import { getCachedVault, setCachedVault } from '../lib/viewCache';
import type { DocumentItem, Folder } from '../types/database';

export function DocumentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { activeWorkspace, activeRole, loadingWorkspaces } = useWorkspace();

  const currentFolderId = searchParams.get('folder');

  const [folders, setFolders] = useState<Folder[]>(() =>
    activeWorkspace?.id ? getCachedVault(activeWorkspace.id)?.folders ?? [] : []
  );
  const [documents, setDocuments] = useState<DocumentItem[]>(() =>
    activeWorkspace?.id ? getCachedVault(activeWorkspace.id)?.documents ?? [] : []
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Action states
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  const [addLinkOpen, setAddLinkOpen] = useState(false);
  const [linkName, setLinkName] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [savingLink, setSavingLink] = useState(false);

  const [uploadingFile, setUploadingFile] = useState(false);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);
  const [deletingFolderId, setDeletingFolderId] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  const loadVault = useCallback(
    async (silent = false) => {
      if (!activeWorkspace?.id) {
        setFolders([]);
        setDocuments([]);
        return;
      }

      const cached = getCachedVault(activeWorkspace.id);
      if (cached) {
        setFolders(cached.folders);
        setDocuments(cached.documents);
      }

      const shouldShowLoader = !silent && !cached;
      if (shouldShowLoader) setLoading(true);
      if (!silent) setError(null);
      try {
        const [fetchedFolders, fetchedDocs] = await Promise.all([
          fetchWorkspaceFolders(activeWorkspace.id),
          fetchWorkspaceDocuments(activeWorkspace.id),
        ]);
        setCachedVault(activeWorkspace.id, {
          folders: fetchedFolders,
          documents: fetchedDocs,
        });
        setFolders(fetchedFolders);
        setDocuments(fetchedDocs);
      } catch (err) {
        if (!silent && !cached) {
          setError(err instanceof Error ? err.message : 'Could not load documents vault.');
        }
      } finally {
        if (shouldShowLoader) setLoading(false);
      }
    },
    [activeWorkspace?.id]
  );

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  useWorkspaceLiveSync({
    workspaceId: activeWorkspace?.id,
    tables: ['folders', 'documents'],
    onSync: () => {
      void loadVault(true);
    },
  });

  const folderMap = useMemo(() => {
    const map = new Map<string, Folder>();
    for (const f of folders) map.set(f.id, f);
    return map;
  }, [folders]);

  const currentFolder = currentFolderId ? folderMap.get(currentFolderId) ?? null : null;

  const breadcrumbs = useMemo(() => {
    const trail: Folder[] = [];
    let cursor = currentFolder;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      trail.unshift(cursor);
      cursor = cursor.parent_folder_id ? folderMap.get(cursor.parent_folder_id) ?? null : null;
    }
    return trail;
  }, [currentFolder, folderMap]);

  const isInsideEvidenceTree = useCallback(
    (folderId: string | null): boolean => {
      let cursorId = folderId;
      const seen = new Set<string>();
      while (cursorId && !seen.has(cursorId)) {
        seen.add(cursorId);
        const folder = folderMap.get(cursorId);
        if (!folder) return false;
        if (folder.is_system_evidence) return true;
        cursorId = folder.parent_folder_id;
      }
      return false;
    },
    [folderMap]
  );

  const visibleFolders = useMemo(() => {
    const list = folders.filter((f) => f.parent_folder_id === (currentFolder?.id ?? null));
    // Always keep "Task Evidence" pinned first
    return [...list].sort((a, b) => {
      if (a.is_system_evidence && !b.is_system_evidence) return -1;
      if (!a.is_system_evidence && b.is_system_evidence) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [folders, currentFolder]);

  const visibleDocuments = useMemo(
    () => documents.filter((d) => d.folder_id === (currentFolder?.id ?? null)),
    [documents, currentFolder]
  );

  const openFolder = (folderId: string | null) => {
    setConfirmDeleteFolderId(null);
    if (folderId) {
      setSearchParams({ folder: folderId });
    } else {
      setSearchParams({});
    }
  };

  const handleCreateFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id || !user?.id || !newFolderName.trim()) return;

    setCreatingFolder(true);
    setError(null);
    try {
      await createCustomFolder({
        workspaceId: activeWorkspace.id,
        parentFolderId: currentFolder?.id ?? null,
        name: newFolderName,
        createdBy: user.id,
      });
      setNewFolderName('');
      setNewFolderOpen(false);
      void loadVault(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create folder.');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length === 0 || !activeWorkspace?.id || !user?.id) return;

    for (const file of picked) {
      const sizeError = validateFileSize(file);
      if (sizeError) {
        setError(sizeError);
        return;
      }
    }

    setUploadingFile(true);
    setError(null);
    try {
      for (const file of picked) {
        const created = await uploadFileDocument({
          workspaceId: activeWorkspace.id,
          folderId: currentFolder?.id ?? null,
          taskId: currentFolder?.task_id ?? null,
          file,
          uploadedBy: user.id,
        });
        setDocuments((prev) => {
          const next = [created, ...prev];
          setCachedVault(activeWorkspace.id, { folders, documents: next });
          return next;
        });
      }
      void loadVault(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload file.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleAddLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id || !user?.id || !linkUrl.trim()) return;

    setSavingLink(true);
    setError(null);
    try {
      const created = await createLinkDocument({
        workspaceId: activeWorkspace.id,
        folderId: currentFolder?.id ?? null,
        taskId: currentFolder?.task_id ?? null,
        name: linkName,
        url: linkUrl,
        uploadedBy: user.id,
      });
      setDocuments((prev) => {
        const next = [created, ...prev];
        setCachedVault(activeWorkspace.id, { folders, documents: next });
        return next;
      });
      setLinkName('');
      setLinkUrl('');
      setAddLinkOpen(false);
      void loadVault(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save link.');
    } finally {
      setSavingLink(false);
    }
  };

  const handleOpenDoc = async (doc: DocumentItem) => {
    setOpeningDocId(doc.id);
    setError(null);
    try {
      const url = await getDocumentOpenUrl(doc);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open item.');
    } finally {
      setOpeningDocId(null);
    }
  };

  const handleDeleteDoc = async (doc: DocumentItem) => {
    setDeletingDocId(doc.id);
    setError(null);
    try {
      await deleteDocumentItem(doc);
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete document.');
    } finally {
      setDeletingDocId(null);
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    setDeletingFolderId(folderId);
    setError(null);
    try {
      await deleteFolderWithFiles(folderId, folders, documents);
      setConfirmDeleteFolderId(null);
      void loadVault(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete folder.');
    } finally {
      setDeletingFolderId(null);
    }
  };

  if (loadingWorkspaces) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-accent-primary" />
      </div>
    );
  }

  if (!activeWorkspace) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-dashed border-border-strong bg-bg-surface p-8 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-text">
          <Building2 className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-semibold text-text-primary">No workspace selected</h1>
        <p className="text-xs text-text-muted">
          Create or join a workspace to access shared documents and Task Evidence.
        </p>
        <div className="flex flex-col justify-center gap-2.5 sm:flex-row">
          <Link
            to="/workspaces/new"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white"
          >
            <Plus className="h-4 w-4" />
            Create Workspace
          </Link>
          <Link
            to="/workspaces/join"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-border-subtle bg-bg-canvas px-4 py-2 text-xs font-medium text-text-primary"
          >
            <KeyRound className="h-4 w-4" />
            Join by Code
          </Link>
        </div>
      </div>
    );
  }

  // Disable manual file/folder creation directly inside the root "Task Evidence" container
  const isAtEvidenceRoot = Boolean(currentFolder?.is_system_evidence);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header + Vault Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
            Documents Vault
          </h1>
          <p className="mt-0.5 text-sm text-text-muted">
            {activeWorkspace.name} · Shared files &amp; automated task completion proof
          </p>
        </div>

        {!isAtEvidenceRoot && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setNewFolderOpen((prev) => !prev);
                setAddLinkOpen(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-xs font-medium text-text-primary hover:bg-bg-subtle transition-colors cursor-pointer"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              New Folder
            </button>

            <button
              type="button"
              onClick={() => {
                setAddLinkOpen((prev) => !prev);
                setNewFolderOpen(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-xs font-medium text-text-primary hover:bg-bg-subtle transition-colors cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5" />
              Add Link
            </button>

            <label className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover transition-colors cursor-pointer">
              {uploadingFile ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileUp className="h-3.5 w-3.5" />
              )}
              {uploadingFile ? 'Uploading...' : 'Upload File'}
              <input
                type="file"
                multiple
                disabled={uploadingFile}
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>
        )}
      </div>

      {/* Breadcrumbs */}
      <nav aria-label="Folder breadcrumbs" className="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          type="button"
          onClick={() => openFolder(null)}
          className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
            currentFolder === null
              ? 'bg-accent-soft text-accent-soft-text'
              : 'text-text-muted hover:bg-bg-subtle hover:text-text-primary'
          }`}
        >
          Documents
        </button>

        {breadcrumbs.map((crumb, idx) => {
          const isLast = idx === breadcrumbs.length - 1;
          return (
            <div key={crumb.id} className="flex items-center gap-1.5">
              <ChevronRight className="h-3.5 w-3.5 text-text-muted" />
              <button
                type="button"
                onClick={() => openFolder(crumb.id)}
                className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                  isLast
                    ? 'bg-accent-soft text-accent-soft-text'
                    : 'text-text-muted hover:bg-bg-subtle hover:text-text-primary'
                }`}
              >
                {crumb.name}
              </button>
            </div>
          );
        })}

        {currentFolder?.task_id && (
          <Link
            to={`/tasks/${currentFolder.task_id}`}
            className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-accent-primary hover:underline"
          >
            View Linked Task
            <ExternalLink className="h-3 w-3" />
          </Link>
        )}
      </nav>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Inline New Folder Form */}
      {newFolderOpen && (
        <form
          onSubmit={handleCreateFolder}
          className="flex flex-col gap-2.5 rounded-xl border border-border-subtle bg-bg-surface p-4 sm:flex-row sm:items-center"
        >
          <input
            type="text"
            required
            maxLength={80}
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Folder name (e.g. Design Assets)"
            className="flex-1 rounded-lg border border-border-subtle bg-bg-canvas px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={creatingFolder}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 cursor-pointer"
            >
              {creatingFolder && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create
            </button>
            <button
              type="button"
              onClick={() => setNewFolderOpen(false)}
              className="rounded-lg p-2 text-text-muted hover:bg-bg-subtle cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {/* Inline Add Link Form */}
      {addLinkOpen && (
        <form
          onSubmit={handleAddLink}
          className="flex flex-col gap-2.5 rounded-xl border border-border-subtle bg-bg-surface p-4 sm:flex-row sm:items-center"
        >
          <input
            type="text"
            value={linkName}
            onChange={(e) => setLinkName(e.target.value)}
            placeholder="Label (optional)"
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none sm:w-48"
          />
          <input
            type="text"
            required
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://drive.google.com/..."
            className="flex-1 rounded-lg border border-border-subtle bg-bg-canvas px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={savingLink}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 cursor-pointer"
            >
              {savingLink && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Link
            </button>
            <button
              type="button"
              onClick={() => setAddLinkOpen(false)}
              className="rounded-lg p-2 text-text-muted hover:bg-bg-subtle cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {isAtEvidenceRoot && (
        <div className="rounded-xl border border-border-subtle bg-accent-soft px-4 py-3 text-xs text-accent-soft-text">
          Subfolders here are created automatically when members mark tasks Done with evidence.
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-accent-primary" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Folders Grid */}
          {visibleFolders.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                Folders
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visibleFolders.map((folder) => {
                  const insideEvidence = isInsideEvidenceTree(folder.id);
                  const canDeleteFolder =
                    !folder.is_system_evidence &&
                    (activeRole === 'owner' ||
                      (folder.created_by === user?.id && !folder.task_id && !insideEvidence));

                  return (
                    <div
                      key={folder.id}
                      className="flex flex-col justify-between rounded-xl border border-border-subtle bg-bg-surface p-4 transition-colors hover:border-border-strong"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openFolder(folder.id)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                        >
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                              folder.is_system_evidence
                                ? 'bg-accent-soft text-accent-soft-text'
                                : 'bg-bg-subtle text-text-secondary'
                            }`}
                          >
                            {folder.is_system_evidence ? (
                              <FolderLock className="h-5 w-5" />
                            ) : (
                              <FolderIcon className="h-5 w-5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-text-primary">
                              {folder.name}
                            </p>
                            <p className="text-[11px] text-text-muted">
                              {folder.is_system_evidence
                                ? 'Pinned · Auto-filed proof'
                                : folder.task_id
                                ? 'Task evidence folder'
                                : 'Folder'}
                            </p>
                          </div>
                        </button>

                        {canDeleteFolder && confirmDeleteFolderId !== folder.id && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFolderId(folder.id)}
                            aria-label={`Delete folder ${folder.name}`}
                            className="rounded-lg p-1.5 text-text-muted hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      {confirmDeleteFolderId === folder.id && (
                        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-red-50 px-2.5 py-2 text-[11px] text-red-700 dark:bg-red-950/40 dark:text-red-300">
                          <span>Delete folder &amp; contents?</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFolderId(null)}
                              className="rounded px-2 py-1 font-medium hover:bg-black/5 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteFolder(folder.id)}
                              disabled={deletingFolderId === folder.id}
                              className="inline-flex items-center gap-1 rounded bg-red-600 px-2 py-1 font-medium text-white cursor-pointer"
                            >
                              {deletingFolderId === folder.id && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Documents List */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Files &amp; Links
            </h2>

            {visibleDocuments.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border-strong bg-bg-surface p-8 text-center">
                <p className="text-sm font-medium text-text-primary">
                  {isAtEvidenceRoot
                    ? 'No task evidence subfolders yet'
                    : 'This folder is empty'}
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  {isAtEvidenceRoot
                    ? 'When teammates complete a task and attach proof, a subfolder appears here automatically.'
                    : 'Upload files or add links using the buttons above.'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border-subtle rounded-2xl border border-border-subtle bg-bg-surface">
                {visibleDocuments.map((doc) => {
                  const insideEvidence = isInsideEvidenceTree(doc.folder_id);
                  const canDeleteDoc =
                    activeRole === 'owner' ||
                    (doc.uploaded_by === user?.id && !doc.task_id && !insideEvidence);

                  return (
                    <li
                      key={doc.id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-bg-canvas text-accent-primary">
                          {doc.item_type === 'file' ? (
                            <FileText className="h-4 w-4" />
                          ) : (
                            <ExternalLink className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-text-primary">
                            {doc.name}
                          </p>
                          <p className="truncate text-xs text-text-muted">
                            {doc.item_type === 'file'
                              ? `${formatFileSize(doc.file_size) || 'File'} · ${new Date(
                                  doc.created_at
                                ).toLocaleDateString()}`
                              : doc.file_url}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        {doc.item_type === 'link' ? (
                          <a
                            href={doc.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-canvas px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-subtle"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Open
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenDoc(doc)}
                            disabled={openingDocId === doc.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-canvas px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-subtle cursor-pointer"
                          >
                            {openingDocId === doc.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ExternalLink className="h-3.5 w-3.5" />
                            )}
                            Open
                          </button>
                        )}

                        {canDeleteDoc && (
                          <button
                            type="button"
                            onClick={() => handleDeleteDoc(doc)}
                            disabled={deletingDocId === doc.id}
                            aria-label={`Delete ${doc.name}`}
                            className="rounded-lg border border-border-subtle bg-bg-canvas p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            {deletingDocId === doc.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
