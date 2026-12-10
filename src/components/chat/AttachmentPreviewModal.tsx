import { useEffect, useState, type FormEvent } from 'react';
import { File as FileIcon, FileText, Loader2, Lock, Send, X } from 'lucide-react';
import type { AttachmentCategory } from '../../lib/chatCrypto';
import { formatFileSize } from '../../lib/documentsApi';

interface AttachmentPreviewModalProps {
  file: File;
  category: AttachmentCategory;
  sending: boolean;
  error: string | null;
  onCancel: () => void;
  onSend: (caption: string) => Promise<void>;
}

export function AttachmentPreviewModal({
  file,
  category,
  sending,
  error,
  onCancel,
  onSend,
}: AttachmentPreviewModalProps) {
  const [caption, setCaption] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const isImage = category === 'image' || file.type.startsWith('image/');

  useEffect(() => {
    if (!isImage) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file, isImage]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    await onSend(caption);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="attach-preview-title"
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-t-2xl border border-border-subtle bg-bg-surface p-5 shadow-xl sm:rounded-2xl space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 id="attach-preview-title" className="text-base font-semibold text-text-primary">
              Send {isImage ? 'Image' : category === 'document' ? 'Document' : 'File'}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-soft-text">
              <Lock className="h-2.5 w-2.5" />
              E2EE
            </span>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onCancel}
            aria-label="Cancel attachment"
            className="rounded-lg p-1 text-text-muted hover:bg-bg-subtle disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Preview Area */}
        <div className="rounded-xl border border-border-subtle bg-bg-canvas p-3">
          {isImage && previewUrl ? (
            <div className="space-y-2">
              <img
                src={previewUrl}
                alt={file.name}
                className="mx-auto max-h-64 w-auto rounded-lg object-contain"
              />
              <p className="truncate text-center text-xs text-text-muted">
                {file.name} · {formatFileSize(file.size)}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-3 p-2">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-text">
                {category === 'document' ? (
                  <FileText className="h-6 w-6" />
                ) : (
                  <FileIcon className="h-6 w-6" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-text-primary">{file.name}</p>
                <p className="text-xs text-text-muted">
                  {category === 'document' ? 'Document' : 'File'} ·{' '}
                  {formatFileSize(file.size) || 'Ready to encrypt'}
                </p>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {/* Optional Caption Input */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            disabled={sending}
            placeholder="Add a message or caption (optional)..."
            className="flex-1 rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
          />
          <button
            type="submit"
            disabled={sending}
            aria-label="Send encrypted attachment"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent-primary px-4 text-xs font-semibold text-white hover:bg-accent-primary-hover disabled:opacity-60 cursor-pointer"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {sending ? 'Encrypting...' : 'Send'}
          </button>
        </div>
      </form>
    </div>
  );
}
