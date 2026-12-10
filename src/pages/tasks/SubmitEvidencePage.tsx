import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  FileUp,
  FolderCheck,
  Link2,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { fetchTaskById, type TaskWithAssignees } from '../../lib/tasksApi';
import { formatFileSize, submitTaskEvidence, validateFileSize } from '../../lib/documentsApi';

interface DraftLink {
  id: string;
  name: string;
  url: string;
}

export function SubmitEvidencePage() {
  const { taskId = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [task, setTask] = useState<TaskWithAssignees | null>(null);
  const [loading, setLoading] = useState(true);
  const [completionNote, setCompletionNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [links, setLinks] = useState<DraftLink[]>([{ id: 'link-1', name: '', url: '' }]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const data = await fetchTaskById(taskId);
        if (!active) return;
        setTask(data);
        if (data?.completion_note) {
          setCompletionNote(data.completion_note);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not load task.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [taskId]);

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length === 0) return;

    const validFiles: File[] = [];
    const errors: string[] = [];

    for (const file of picked) {
      const sizeError = validateFileSize(file);
      if (sizeError) {
        errors.push(sizeError);
      } else {
        validFiles.push(file);
      }
    }

    if (errors.length > 0) {
      setError(errors.join(' '));
    } else {
      setError(null);
    }

    if (validFiles.length > 0) {
      setFiles((prev) => [...prev, ...validFiles]);
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const addLinkRow = () => {
    setLinks((prev) => [...prev, { id: `link-${Date.now()}`, name: '', url: '' }]);
  };

  const updateLinkRow = (id: string, field: 'name' | 'url', value: string) => {
    setLinks((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
  };

  const removeLinkRow = (id: string) => {
    setLinks((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!task || !user?.id) return;

    const validLinks = links
      .map((l) => ({ name: l.name.trim(), url: l.url.trim() }))
      .filter((l) => l.url.length > 0);

    if (files.length === 0 && validLinks.length === 0 && !completionNote.trim()) {
      setError('Please upload at least one file, paste a link, or add a completion note.');
      return;
    }

    setSubmitting(true);
    try {
      await submitTaskEvidence({
        workspaceId: task.workspace_id,
        taskId: task.id,
        taskTitle: task.title,
        userId: user.id,
        completionNote,
        files,
        links: validLinks,
      });
      navigate(`/tasks/${task.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit evidence.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-accent-primary" />
      </div>
    );
  }

  if (!task) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center space-y-3">
        <h1 className="text-base font-semibold text-text-primary">Task not found</h1>
        <Link
          to="/tasks"
          className="inline-flex items-center justify-center rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white"
        >
          Back to Task Board
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        to={`/tasks/${task.id}`}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text-primary"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Task Detail
      </Link>

      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
          Submit Evidence / Proof
        </h1>
        <p className="mt-0.5 text-sm text-text-muted">
          Complete <strong className="text-text-primary">{task.title}</strong> with verified files
          or deliverable links.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-border-subtle bg-bg-surface p-6 space-y-6"
      >
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {/* File Upload Area */}
        <div className="space-y-2.5">
          <label className="block text-xs font-medium text-text-secondary">
            Upload Proof Files <span className="text-text-muted">(screenshots, PDFs, docs)</span>
          </label>

          <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-bg-canvas px-4 py-6 text-center hover:border-accent-primary transition-colors cursor-pointer">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
              <FileUp className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-text-primary">Click to select files</p>
              <p className="text-xs text-text-muted">
                Max 10 MB per file · Images over 1 MB are compressed automatically
              </p>
            </div>
            <input type="file" multiple onChange={handleFilePick} className="sr-only" />
          </label>

          {files.length > 0 && (
            <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-bg-canvas">
              {files.map((file, idx) => (
                <li
                  key={`${file.name}-${idx}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-text-primary">{file.name}</p>
                    <p className="text-[11px] text-text-muted">{formatFileSize(file.size)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    aria-label={`Remove ${file.name}`}
                    className="rounded p-1 text-text-muted hover:bg-bg-subtle hover:text-red-500 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* External Deliverable Links */}
        <div className="space-y-2.5 border-t border-border-subtle pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-text-secondary">
              Deliverable Links <span className="text-text-muted">(GitHub PR, Figma, Drive)</span>
            </span>
            <button
              type="button"
              onClick={addLinkRow}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent-primary hover:underline cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add link
            </button>
          </div>

          <div className="space-y-2.5">
            {links.map((link) => (
              <div
                key={link.id}
                className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-bg-canvas p-3 sm:flex-row sm:items-center"
              >
                <input
                  type="text"
                  value={link.name}
                  onChange={(e) => updateLinkRow(link.id, 'name', e.target.value)}
                  placeholder="Label (e.g. Figma Design)"
                  className="w-full rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none sm:w-44"
                />
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
                  <input
                    type="text"
                    value={link.url}
                    onChange={(e) => updateLinkRow(link.id, 'url', e.target.value)}
                    placeholder="https://github.com/..."
                    className="w-full rounded-lg border border-border-subtle bg-bg-surface py-2 pl-8 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
                  />
                </div>
                {links.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeLinkRow(link.id)}
                    aria-label="Remove link"
                    className="self-end rounded-lg p-2 text-text-muted hover:bg-bg-subtle hover:text-red-500 sm:self-auto cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Completion Note */}
        <div className="space-y-1.5 border-t border-border-subtle pt-4">
          <label
            htmlFor="completion-note"
            className="block text-xs font-medium text-text-secondary"
          >
            Completion Note
          </label>
          <textarea
            id="completion-note"
            rows={3}
            value={completionNote}
            onChange={(e) => setCompletionNote(e.target.value)}
            placeholder="Summarize what was completed or any verification notes for the team..."
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
          />
        </div>

        {/* Auto-Vault Info Banner */}
        <div className="flex items-start gap-2.5 rounded-xl bg-accent-soft p-3.5 text-xs text-accent-soft-text">
          <FolderCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Files and links will be automatically filed into{' '}
            <strong>Documents &gt; Task Evidence &gt; {task.title}</strong> and this task will be
            marked <strong>Done</strong>.
          </span>
        </div>

        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <Link
            to={`/tasks/${task.id}`}
            className="inline-flex items-center justify-center rounded-lg border border-border-subtle px-4 py-2.5 text-sm font-medium text-text-secondary hover:bg-bg-subtle"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {submitting ? 'Submitting Evidence...' : 'Complete & Submit Proof'}
          </button>
        </div>
      </form>
    </div>
  );
}
