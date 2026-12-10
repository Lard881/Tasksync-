import { useEffect, useState } from 'react';
import { Download, File as FileIcon, FileText, Loader2 } from 'lucide-react';
import { decryptFileBlob, type EncryptedAttachmentMeta } from '../../lib/chatCrypto';
import { formatFileSize } from '../../lib/documentsApi';
import { supabase } from '../../lib/supabase';

const STORAGE_BUCKET = 'workspace-files';

interface EncryptedAttachmentProps {
  aesKey: CryptoKey;
  messageType: 'image' | 'file';
  attachmentPath: string;
  iv: string;
  meta: EncryptedAttachmentMeta | null;
  isOwnMessage: boolean;
}

export function EncryptedAttachment({
  aesKey,
  messageType,
  attachmentPath,
  iv,
  meta,
  isOwnMessage,
}: EncryptedAttachmentProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(messageType === 'image');
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (messageType !== 'image') return;

    let active = true;
    let createdObjectUrl: string | null = null;

    const loadEncryptedImage = async () => {
      setLoadingPreview(true);
      setError(null);
      try {
        const { data, error: dlError } = await supabase.storage
          .from(STORAGE_BUCKET)
          .download(attachmentPath);

        if (dlError || !data) {
          throw new Error(dlError?.message ?? 'Could not download encrypted image.');
        }

        const buffer = await data.arrayBuffer();
        const decryptedBlob = await decryptFileBlob(
          aesKey,
          buffer,
          iv,
          meta?.mimeType || 'image/jpeg'
        );

        if (!active) return;
        createdObjectUrl = URL.createObjectURL(decryptedBlob);
        setImageUrl(createdObjectUrl);
      } catch {
        if (active) {
          setError('Unable to decrypt image.');
        }
      } finally {
        if (active) {
          setLoadingPreview(false);
        }
      }
    };

    loadEncryptedImage();

    return () => {
      active = false;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [messageType, attachmentPath, aesKey, iv, meta?.mimeType]);

  const handleDownload = async () => {
    setDownloading(true);
    setError(null);
    try {
      const { data, error: dlError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .download(attachmentPath);

      if (dlError || !data) {
        throw new Error(dlError?.message ?? 'Could not download encrypted file.');
      }

      const buffer = await data.arrayBuffer();
      const decryptedBlob = await decryptFileBlob(
        aesKey,
        buffer,
        iv,
        meta?.mimeType || 'application/octet-stream'
      );

      const url = URL.createObjectURL(decryptedBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = meta?.name || 'attachment';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Could not decrypt file.');
    } finally {
      setDownloading(false);
    }
  };

  if (messageType === 'image') {
    if (loadingPreview) {
      return (
        <div className="flex h-40 w-56 items-center justify-center rounded-lg bg-black/10 dark:bg-white/10">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      );
    }

    if (error || !imageUrl) {
      return (
        <p className="text-xs opacity-80">{error || 'Image unavailable.'}</p>
      );
    }

    return (
      <div className="space-y-1.5">
        <a href={imageUrl} target="_blank" rel="noopener noreferrer" className="block">
          <img
            src={imageUrl}
            alt={meta?.name || 'Encrypted image'}
            className="max-h-64 max-w-full rounded-lg object-contain"
          />
        </a>
        <div className="flex items-center justify-between gap-2 text-[11px] opacity-80">
          <span className="truncate">{meta?.name || 'Image'}</span>
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="inline-flex shrink-0 items-center gap-1 underline cursor-pointer"
          >
            <Download className="h-3 w-3" />
            Save
          </button>
        </div>
        {meta?.caption && (
          <p className="whitespace-pre-wrap break-words pt-0.5 text-sm">{meta.caption}</p>
        )}
      </div>
    );
  }

  const isDocument = meta?.category === 'document';

  return (
    <div className="space-y-1.5">
      <div
        className={`flex items-center gap-2.5 rounded-lg p-2.5 ${
          isOwnMessage ? 'bg-white/15' : 'bg-bg-surface border border-border-subtle'
        }`}
      >
        {isDocument ? (
          <FileText className="h-5 w-5 shrink-0" />
        ) : (
          <FileIcon className="h-5 w-5 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium">{meta?.name || 'Encrypted file'}</p>
          <p className="text-[10px] opacity-75">
            {isDocument ? 'Document' : 'File'}
            {meta?.size ? ` · ${formatFileSize(meta.size)}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          aria-label={`Download ${meta?.name || 'file'}`}
          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
            isOwnMessage
              ? 'bg-white text-accent-primary hover:bg-white/90'
              : 'bg-accent-primary text-white hover:bg-accent-primary-hover'
          }`}
        >
          {downloading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          Download
        </button>
      </div>
      {meta?.caption && (
        <p className="whitespace-pre-wrap break-words pt-0.5 text-sm">{meta.caption}</p>
      )}
      {error && <p className="text-[11px] text-red-400">{error}</p>}
    </div>
  );
}
