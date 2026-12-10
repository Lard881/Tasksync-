import { useMemo, useState } from 'react';
import { Check, Forward, Hash, Loader2, X } from 'lucide-react';
import type { WorkspaceMemberWithProfile } from '../../context/WorkspaceContext';
import {
  createOrResetDmThreadKeys,
  unwrapMyThreadKey,
  type ChatThreadWithKeys,
  type ForwardTargetThread,
  type GlobalTeammate,
} from '../../lib/chatApi';
import type { DeviceKeyRecord } from '../../lib/chatCrypto';
import type { UserChatKey } from '../../types/database';
import { getInitials } from '../tasks/TaskBadges';

interface ForwardMessageModalProps {
  workspaceId: string;
  workspaceName: string;
  threads: ChatThreadWithKeys[];
  otherWorkspaceMembers: WorkspaceMemberWithProfile[];
  globalTeammates: GlobalTeammate[];
  userChatKeys: Map<string, UserChatKey[]>;
  myUserId: string;
  myDeviceKey: DeviceKeyRecord;
  selectedCount: number;
  onCancel: () => void;
  onForward: (targets: ForwardTargetThread[]) => Promise<void>;
}

interface ForwardOption {
  key: string;
  label: string;
  sublabel: string;
  kind: 'group' | 'dm';
  peerUserId?: string;
}

export function ForwardMessageModal({
  workspaceId,
  workspaceName,
  threads,
  otherWorkspaceMembers,
  globalTeammates,
  userChatKeys,
  myUserId,
  myDeviceKey,
  selectedCount,
  onCancel,
  onForward,
}: ForwardMessageModalProps) {
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [forwarding, setForwarding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const groupThread = useMemo(
    () => threads.find((t) => t.type === 'group' && t.workspace_id === workspaceId) ?? null,
    [threads, workspaceId]
  );

  const isGroupUnlocked = useMemo(() => {
    if (!groupThread) return false;
    const myKey = groupThread.keys.find(
      (k) =>
        k.user_id === myUserId &&
        k.wrapped_for_device_key_id === myDeviceKey.deviceKeyId &&
        k.status === 'active' &&
        Boolean(k.encrypted_aes_key)
    );
    return Boolean(myKey);
  }, [groupThread, myUserId, myDeviceKey.deviceKeyId]);

  const options = useMemo<ForwardOption[]>(() => {
    const list: ForwardOption[] = [];
    if (isGroupUnlocked) {
      list.push({
        key: 'group',
        label: workspaceName,
        sublabel: 'Workspace Group Chat',
        kind: 'group',
      });
    }

    for (const teammate of globalTeammates) {
      const peerKeys = userChatKeys.get(teammate.userId) ?? [];
      if (peerKeys.length === 0) continue;

      const dmThread = threads.find(
        (t) =>
          t.type === 'dm' &&
          t.keys.some((k) => k.user_id === myUserId) &&
          t.keys.some((k) => k.user_id === teammate.userId)
      );

      if (dmThread) {
        const myRow = dmThread.keys.find(
          (k) =>
            k.user_id === myUserId &&
            k.wrapped_for_device_key_id === myDeviceKey.deviceKeyId &&
            k.status === 'active' &&
            Boolean(k.encrypted_aes_key)
        );
        const peerHasValidKey = dmThread.keys.some(
          (k) =>
            k.user_id === teammate.userId &&
            k.status === 'active' &&
            Boolean(k.encrypted_aes_key) &&
            peerKeys.some((pk) => pk.device_key_id === k.wrapped_for_device_key_id)
        );
        if (!myRow && peerHasValidKey) continue;
      }

      list.push({
        key: `dm-${teammate.userId}`,
        label: teammate.fullName,
        sublabel: 'Direct Message',
        kind: 'dm',
        peerUserId: teammate.userId,
      });
    }

    return list;
  }, [
    isGroupUnlocked,
    workspaceName,
    globalTeammates,
    userChatKeys,
    threads,
    myUserId,
    myDeviceKey.deviceKeyId,
  ]);

  const toggleOption = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleConfirm = async () => {
    if (selectedKeys.length === 0) return;
    setForwarding(true);
    setError(null);

    try {
      const resolvedTargets: ForwardTargetThread[] = [];

      for (const optKey of selectedKeys) {
        const opt = options.find((o) => o.key === optKey);
        if (!opt) continue;

        if (opt.kind === 'group' && groupThread) {
          const myKeyRow = groupThread.keys.find(
            (k) =>
              k.user_id === myUserId &&
              k.wrapped_for_device_key_id === myDeviceKey.deviceKeyId &&
              k.status === 'active'
          );
          if (!myKeyRow) continue;
          const aesKey = await unwrapMyThreadKey(myKeyRow, myDeviceKey);
          resolvedTargets.push({
            threadId: groupThread.id,
            threadType: 'group',
            aesKey,
            recipientUserIds: otherWorkspaceMembers.map((m) => m.user_id),
          });
        } else if (opt.kind === 'dm' && opt.peerUserId) {
          const peerPubs = userChatKeys.get(opt.peerUserId) ?? [];
          if (peerPubs.length === 0) continue;

          const existingDm = threads.find(
            (t) =>
              t.type === 'dm' &&
              t.keys.some((k) => k.user_id === myUserId) &&
              t.keys.some((k) => k.user_id === opt.peerUserId)
          );

          let threadId: string;
          let aesKey: CryptoKey;

          if (existingDm) {
            const myRow = existingDm.keys.find(
              (k) =>
                k.user_id === myUserId &&
                k.wrapped_for_device_key_id === myDeviceKey.deviceKeyId &&
                k.status === 'active' &&
                Boolean(k.encrypted_aes_key)
            );

            if (myRow) {
              threadId = existingDm.id;
              aesKey = await unwrapMyThreadKey(myRow, myDeviceKey);
            } else {
              const reset = await createOrResetDmThreadKeys({
                existingThreadId: existingDm.id,
                myUserId,
                myDeviceKey,
                myOtherDevices: userChatKeys.get(myUserId) ?? [],
                peerUserId: opt.peerUserId,
                peerPublicKeys: peerPubs,
              });
              threadId = reset.threadId;
              aesKey = reset.aesKey;
            }
          } else {
            const created = await createOrResetDmThreadKeys({
              myUserId,
              myDeviceKey,
              myOtherDevices: userChatKeys.get(myUserId) ?? [],
              peerUserId: opt.peerUserId,
              peerPublicKeys: peerPubs,
            });
            threadId = created.threadId;
            aesKey = created.aesKey;
          }

          resolvedTargets.push({
            threadId,
            threadType: 'dm',
            aesKey,
            recipientUserIds: [opt.peerUserId],
          });
        }
      }

      if (resolvedTargets.length === 0) {
        throw new Error('No unlocked target chats selected.');
      }

      await onForward(resolvedTargets);
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not forward message.');
    } finally {
      setForwarding(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="forward-msg-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md rounded-t-2xl border border-border-subtle bg-bg-surface p-5 shadow-xl sm:rounded-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="forward-msg-title" className="text-base font-semibold text-text-primary">
              Forward {selectedCount === 1 ? 'Message' : `${selectedCount} Messages`}
            </h2>
            <p className="text-xs text-text-muted">Choose one or more chats</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close forward modal"
            className="rounded-lg p-1 text-text-muted hover:bg-bg-subtle cursor-pointer"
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

        <div className="max-h-64 divide-y divide-border-subtle overflow-y-auto rounded-xl border border-border-subtle bg-bg-canvas">
          {options.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-text-muted">
              No unlocked destination chats available yet.
            </p>
          ) : (
            options.map((opt) => {
              const isSelected = selectedKeys.includes(opt.key);
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => toggleOption(opt.key)}
                  className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    isSelected ? 'bg-accent-soft/50' : 'hover:bg-bg-subtle/70'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {opt.kind === 'group' ? (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-primary text-white">
                        <Hash className="h-4 w-4" />
                      </span>
                    ) : (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-soft-text">
                        {getInitials(opt.label)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-text-primary">{opt.label}</p>
                      <p className="text-[11px] text-text-muted">{opt.sublabel}</p>
                    </div>
                  </div>

                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                      isSelected
                        ? 'border-accent-primary bg-accent-primary text-white'
                        : 'border-border-strong bg-bg-surface'
                    }`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={forwarding}
            className="rounded-lg border border-border-subtle px-3.5 py-2 text-xs font-medium text-text-secondary hover:bg-bg-subtle cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={forwarding || selectedKeys.length === 0}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:bg-accent-primary-hover disabled:opacity-50 cursor-pointer"
          >
            {forwarding ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Forward className="h-3.5 w-3.5" />
            )}
            Forward {selectedKeys.length > 0 ? `(${selectedKeys.length})` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
