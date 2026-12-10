import { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { WorkspaceMemberWithProfile } from '../../context/WorkspaceContext';
import { syncTaskAssignees } from '../../lib/tasksApi';
import { AssigneePicker } from './AssigneePicker';

interface AssignMembersModalProps {
  taskId: string;
  taskTitle: string;
  members: WorkspaceMemberWithProfile[];
  initialSelectedIds: string[];
  currentUserId?: string;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function AssignMembersModal({
  taskId,
  taskTitle,
  members,
  initialSelectedIds,
  currentUserId,
  onClose,
  onSaved,
}: AssignMembersModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelectedIds);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      await syncTaskAssignees(taskId, selectedIds, taskTitle);
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update assignees.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md rounded-t-2xl border border-border-subtle bg-bg-surface p-5 shadow-xl sm:rounded-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="assign-modal-title" className="text-base font-semibold text-text-primary">
              Assign Members
            </h2>
            <p className="truncate text-xs text-text-muted">{taskTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-text-muted hover:bg-bg-subtle hover:text-text-primary cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <AssigneePicker
          members={members}
          selectedIds={selectedIds}
          onChange={setSelectedIds}
          currentUserId={currentUserId}
        />

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-border-subtle px-3.5 py-2 text-xs font-medium text-text-secondary hover:bg-bg-subtle cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save Assignees
          </button>
        </div>
      </div>
    </div>
  );
}
