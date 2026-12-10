import { Loader2, Trash2 } from 'lucide-react';

export type DeleteMode = 'me' | 'everyone' | null;

interface DeleteMessageModalProps {
  count: number;
  canDeleteForEveryone: boolean;
  deletingMode: DeleteMode;
  onCancel: () => void;
  onDeleteForMe: () => void;
  onDeleteForEveryone: () => void;
}

export function DeleteMessageModal({
  count,
  canDeleteForEveryone,
  deletingMode,
  onCancel,
  onDeleteForMe,
  onDeleteForEveryone,
}: DeleteMessageModalProps) {
  const isBusy = deletingMode !== null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-msg-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
    >
      <div className="w-full max-w-sm rounded-t-2xl border border-border-subtle bg-bg-surface p-5 shadow-xl sm:rounded-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400">
            <Trash2 className="h-4 w-4" />
          </div>
          <div>
            <h2 id="delete-msg-title" className="text-base font-semibold text-text-primary">
              Delete {count === 1 ? 'message' : `${count} messages`}?
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">
              {canDeleteForEveryone
                ? 'Choose whether to remove this just for yourself or for everyone in the chat.'
                : 'You can remove this message from your own view.'}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {canDeleteForEveryone && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onDeleteForEveryone}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
            >
              {deletingMode === 'everyone' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Delete for everyone
            </button>
          )}

          <button
            type="button"
            disabled={isBusy}
            onClick={onDeleteForMe}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-border-subtle bg-bg-canvas px-4 py-2.5 text-xs font-semibold text-text-primary hover:bg-bg-subtle disabled:opacity-60 cursor-pointer"
          >
            {deletingMode === 'me' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Delete for me
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="w-full rounded-lg py-2 text-xs font-medium text-text-muted hover:bg-bg-subtle disabled:opacity-60 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
