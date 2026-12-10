import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Check,
  CheckSquare,
  Copy,
  File as FileIcon,
  FileText,
  Forward,
  Hash,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  MoreVertical,
  Paperclip,
  Plus,
  Reply,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useWorkspaceLiveSync } from '../hooks/useWorkspaceLiveSync';
import { supabase } from '../lib/supabase';
import {
  approveGroupChatMember,
  createOrResetDmThreadKeys,
  deleteMessagesForEveryone,
  deleteMessagesForMe,
  fetchAllTeammatesAcrossWorkspaces,
  fetchAndDecryptThreadMessages,
  fetchWorkspaceThreads,
  fetchWorkspaceUserChatKeys,
  forwardMessagesToThreads,
  initializeGroupThreadAsOwner,
  requestGroupChatApproval,
  sendEncryptedAttachmentMessage,
  sendEncryptedTextMessage,
  unwrapMyThreadKey,
  wrapThreadKeyForDevice,
  type ChatThreadWithKeys,
  type DecryptedChatMessage,
  type ForwardTargetThread,
  type GlobalTeammate,
  type ReplyToInfo,
} from '../lib/chatApi';
import {
  ensurePublishedChatIdentity,
  type AttachmentCategory,
  type DeviceKeyRecord,
} from '../lib/chatCrypto';
import { validateFileSize } from '../lib/documentsApi';
import {
  getCachedChatBootstrap,
  getCachedThreadMessages,
  setCachedChatBootstrap,
  setCachedThreadMessages,
} from '../lib/viewCache';
import { getInitials } from '../components/tasks/TaskBadges';
import { EncryptedAttachment } from '../components/chat/EncryptedAttachment';
import { AttachmentPreviewModal } from '../components/chat/AttachmentPreviewModal';
import { DeleteMessageModal, type DeleteMode } from '../components/chat/DeleteMessageModal';
import { ForwardMessageModal } from '../components/chat/ForwardMessageModal';
import type { UserChatKey } from '../types/database';

type SelectedChatTarget =
  | { kind: 'group' }
  | { kind: 'dm'; peerUserId: string };

export function ChatPage() {
  const { user, profile } = useAuth();
  const { activeWorkspace, activeRole, members, loadingWorkspaces } = useWorkspace();

  const [target, setTarget] = useState<SelectedChatTarget>({ kind: 'group' });
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const initialChatCache = activeWorkspace?.id
    ? getCachedChatBootstrap(activeWorkspace.id)
    : undefined;

  const [deviceKey, setDeviceKey] = useState<DeviceKeyRecord | null>(
    initialChatCache?.deviceKey ?? null
  );
  const [globalTeammates, setGlobalTeammates] = useState<GlobalTeammate[]>(
    initialChatCache?.globalTeammates ?? []
  );
  const [userChatKeys, setUserChatKeys] = useState<Map<string, UserChatKey[]>>(
    initialChatCache?.userChatKeys ?? new Map()
  );
  const [threads, setThreads] = useState<ChatThreadWithKeys[]>(
    initialChatCache?.threads ?? []
  );
  const [loadingChatState, setLoadingChatState] = useState(!initialChatCache);

  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [activeAesKey, setActiveAesKey] = useState<CryptoKey | null>(null);
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [messages, setMessages] = useState<DecryptedChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<{
    file: File;
    category: AttachmentCategory;
  } | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [approvingUserId, setApprovingUserId] = useState<string | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ReplyToInfo | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [openMenuMsgId, setOpenMenuMsgId] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [deleteTargets, setDeleteTargets] = useState<DecryptedChatMessage[] | null>(null);
  const [deletingMode, setDeletingMode] = useState<DeleteMode>(null);
  const [forwardTargets, setForwardTargets] = useState<DecryptedChatMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const resolvingRef = useRef(false);
  const activePeerIdsInThreadRef = useRef<Set<string>>(new Set());

  const myDisplayName =
    profile?.full_name ||
    (user?.user_metadata?.full_name as string | undefined) ||
    user?.email?.split('@')[0] ||
    'Teammate';

  const memberMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const tm of globalTeammates) {
      map.set(tm.userId, tm.fullName);
    }
    for (const m of members) {
      map.set(m.user_id, m.profile?.full_name || 'TaskSync Member');
    }
    return map;
  }, [members, globalTeammates]);

  const otherMembers = useMemo(
    () => members.filter((m) => m.user_id !== user?.id),
    [members, user?.id]
  );

  const loadIdentityAndThreads = useCallback(
    async (silent = false) => {
      if (!user?.id || !activeWorkspace?.id) {
        setLoadingChatState(false);
        return;
      }

      const cached = getCachedChatBootstrap(activeWorkspace.id);
      if (cached) {
        setDeviceKey(cached.deviceKey);
        setGlobalTeammates(cached.globalTeammates);
        setUserChatKeys(cached.userChatKeys);
        setThreads(cached.threads);
      }

      const shouldShowLoader = !silent && !cached;
      if (shouldShowLoader) setLoadingChatState(true);
      try {
        const [localKey, allTeammates, wsThreads] = await Promise.all([
          ensurePublishedChatIdentity(user.id),
          fetchAllTeammatesAcrossWorkspaces(user.id),
          fetchWorkspaceThreads(activeWorkspace.id),
        ]);

        const allUserIds = [
          ...new Set([
            user.id,
            ...members.map((m) => m.user_id),
            ...allTeammates.map((t) => t.userId),
          ]),
        ];
        const peerKeys = await fetchWorkspaceUserChatKeys(allUserIds);

        setCachedChatBootstrap(activeWorkspace.id, {
          deviceKey: localKey,
          threads: wsThreads,
          userChatKeys: peerKeys,
          globalTeammates: allTeammates,
        });
        setDeviceKey(localKey);
        setGlobalTeammates(allTeammates);
        setUserChatKeys(peerKeys);
        setThreads(wsThreads);
      } catch (err) {
        if (!silent && !cached) {
          setError(err instanceof Error ? err.message : 'Could not initialize encrypted chat.');
        }
      } finally {
        if (shouldShowLoader) setLoadingChatState(false);
      }
    },
    [user?.id, activeWorkspace?.id, members]
  );

  useEffect(() => {
    loadIdentityAndThreads();
  }, [loadIdentityAndThreads]);

  // Resolve the active thread's AES key whenever target, threads, or keys update
  useEffect(() => {
    if (!user?.id || !activeWorkspace?.id || !deviceKey || resolvingRef.current) return;

    let active = true;
    const resolveThreadKey = async () => {
      resolvingRef.current = true;
      setError(null);

      try {
        if (target.kind === 'group') {
          const groupThread =
            threads.find((t) => t.type === 'group' && t.workspace_id === activeWorkspace.id) ??
            null;

          if (!groupThread) {
            if (activeRole === 'owner') {
              const init = await initializeGroupThreadAsOwner({
                workspaceId: activeWorkspace.id,
                ownerId: user.id,
                ownerDeviceKey: deviceKey,
                memberKeys: userChatKeys,
              });
              if (!active) return;
              setActiveThreadId(init.threadId);
              setActiveAesKey(init.aesKey);
              setLockMessage(null);
              void loadIdentityAndThreads(true);
            } else {
              if (!active) return;
              setActiveThreadId(null);
              setActiveAesKey(null);
              setMessages([]);
              setLockMessage(
                'Waiting for Workspace Owner to grant group chat access on this device.'
              );
            }
            return;
          }

          const myKeyRow =
            groupThread.keys.find(
              (k) =>
                k.user_id === user.id &&
                k.wrapped_for_device_key_id === deviceKey.deviceKeyId
            ) ?? null;
          const isMyKeyValid = Boolean(
            myKeyRow && myKeyRow.status === 'active' && myKeyRow.encrypted_aes_key
          );

          if (isMyKeyValid && myKeyRow) {
            const unwrapped = await unwrapMyThreadKey(myKeyRow, deviceKey);
            if (!active) return;
            setActiveThreadId(groupThread.id);
            setActiveAesKey(unwrapped);
            setLockMessage(null);

            // Multi-device self-sync: wrap Group key for any other device on my own account
            const myDevices = userChatKeys.get(user.id) ?? [];
            for (const dev of myDevices) {
              if (dev.device_key_id === deviceKey.deviceKeyId) continue;
              const existing = groupThread.keys.find(
                (k) =>
                  k.user_id === user.id &&
                  k.wrapped_for_device_key_id === dev.device_key_id &&
                  k.status === 'active' &&
                  Boolean(k.encrypted_aes_key)
              );
              if (!existing) {
                await wrapThreadKeyForDevice({
                  threadId: groupThread.id,
                  aesKey: unwrapped,
                  senderDeviceKey: deviceKey,
                  targetUserId: user.id,
                  targetPublicKey: dev,
                });
                void loadIdentityAndThreads(true);
              }
            }
          } else {
            if (
              !myKeyRow ||
              myKeyRow.status !== 'pending_owner_approval' ||
              myKeyRow.wrapped_for_device_key_id !== deviceKey.deviceKeyId
            ) {
              await requestGroupChatApproval({
                threadId: groupThread.id,
                userId: user.id,
                deviceKeyId: deviceKey.deviceKeyId,
              });
              void loadIdentityAndThreads(true);
            }

            if (!active) return;
            setActiveThreadId(groupThread.id);
            setActiveAesKey(null);
            setMessages([]);
            setLockMessage(
              'Waiting for Workspace Owner (or your other device) to grant group chat access on this device.'
            );
          }
          return;
        }

        // 1-on-1 DM Thread Resolution (Unified Global + Multi-Device Auto-Sync)
        const peerId = target.peerUserId;
        const peerPublicKeys = userChatKeys.get(peerId) ?? [];
        const dmThread =
          threads.find(
            (t) =>
              t.type === 'dm' &&
              t.keys.some((k) => k.user_id === user.id) &&
              t.keys.some((k) => k.user_id === peerId)
          ) ?? null;

        if (peerPublicKeys.length === 0) {
          if (!active) return;
          setActiveThreadId(dmThread?.id ?? null);
          setActiveAesKey(null);
          setMessages([]);
          const peerName = memberMap.get(peerId) || 'your teammate';
          setLockMessage(
            `Waiting for ${peerName} to open Chat once to initialize their encryption key.`
          );
          return;
        }

        const myDevices = userChatKeys.get(user.id) ?? [];

        if (!dmThread) {
          const created = await createOrResetDmThreadKeys({
            myUserId: user.id,
            myDeviceKey: deviceKey,
            myOtherDevices: myDevices,
            peerUserId: peerId,
            peerPublicKeys,
          });
          if (!active) return;
          setActiveThreadId(created.threadId);
          setActiveAesKey(created.aesKey);
          setLockMessage(null);
          void loadIdentityAndThreads(true);
          return;
        }

        const myKeyRow =
          dmThread.keys.find(
            (k) =>
              k.user_id === user.id &&
              k.wrapped_for_device_key_id === deviceKey.deviceKeyId &&
              k.status === 'active' &&
              Boolean(k.encrypted_aes_key)
          ) ?? null;

        const hasAnyOtherActiveKey = dmThread.keys.some((k) => {
          if (k.status !== 'active' || !k.encrypted_aes_key) return false;
          if (k.user_id === user.id) {
            return myDevices.some((d) => d.device_key_id === k.wrapped_for_device_key_id);
          }
          if (k.user_id === peerId) {
            return peerPublicKeys.some((d) => d.device_key_id === k.wrapped_for_device_key_id);
          }
          return false;
        });

        if (myKeyRow) {
          const unwrapped = await unwrapMyThreadKey(myKeyRow, deviceKey);
          if (!active) return;
          setActiveThreadId(dmThread.id);
          setActiveAesKey(unwrapped);
          setLockMessage(null);

          // Multi-device & peer auto-sync: wrap DM key for any missing device of self or peer
          let syncedAny = false;
          for (const selfDev of myDevices) {
            if (selfDev.device_key_id === deviceKey.deviceKeyId) continue;
            const hasKey = dmThread.keys.some(
              (k) =>
                k.user_id === user.id &&
                k.wrapped_for_device_key_id === selfDev.device_key_id &&
                k.status === 'active' &&
                Boolean(k.encrypted_aes_key)
            );
            if (!hasKey) {
              await wrapThreadKeyForDevice({
                threadId: dmThread.id,
                aesKey: unwrapped,
                senderDeviceKey: deviceKey,
                targetUserId: user.id,
                targetPublicKey: selfDev,
              });
              syncedAny = true;
            }
          }
          for (const peerDev of peerPublicKeys) {
            const hasKey = dmThread.keys.some(
              (k) =>
                k.user_id === peerId &&
                k.wrapped_for_device_key_id === peerDev.device_key_id &&
                k.status === 'active' &&
                Boolean(k.encrypted_aes_key)
            );
            if (!hasKey) {
              await wrapThreadKeyForDevice({
                threadId: dmThread.id,
                aesKey: unwrapped,
                senderDeviceKey: deviceKey,
                targetUserId: peerId,
                targetPublicKey: peerDev,
              });
              syncedAny = true;
            }
          }
          if (syncedAny) {
            void loadIdentityAndThreads(true);
          }
        } else if (hasAnyOtherActiveKey) {
          if (!active) return;
          setActiveThreadId(dmThread.id);
          setActiveAesKey(null);
          setMessages([]);
          const peerName = memberMap.get(peerId) || 'your teammate';
          setLockMessage(
            `Syncing encrypted DM key with your other device or ${peerName}. As soon as one is open, this device will unlock automatically.`
          );
        } else {
          // No active device holds the old DM key: mint a fresh DM key seamlessly
          const reset = await createOrResetDmThreadKeys({
            existingThreadId: dmThread.id,
            myUserId: user.id,
            myDeviceKey: deviceKey,
            myOtherDevices: myDevices,
            peerUserId: peerId,
            peerPublicKeys,
          });
          if (!active) return;
          setActiveThreadId(reset.threadId);
          setActiveAesKey(reset.aesKey);
          setLockMessage(null);
          void loadIdentityAndThreads(true);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not unlock encrypted chat.');
        }
      } finally {
        resolvingRef.current = false;
      }
    };

    resolveThreadKey();
    return () => {
      active = false;
    };
  }, [
    user?.id,
    activeWorkspace?.id,
    activeRole,
    deviceKey,
    threads,
    userChatKeys,
    target,
    memberMap,
    loadIdentityAndThreads,
  ]);

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!activeThreadId || !activeAesKey) {
        setMessages([]);
        return;
      }

      const cached = getCachedThreadMessages(activeThreadId);
      if (cached) {
        setMessages(cached);
      }

      const shouldShowLoader = !silent && !cached;
      if (shouldShowLoader) setLoadingMessages(true);
      try {
        const decrypted = await fetchAndDecryptThreadMessages(
          activeThreadId,
          activeAesKey,
          user?.id
        );
        setCachedThreadMessages(activeThreadId, decrypted);
        setMessages(decrypted);
      } catch (err) {
        if (!silent && !cached) {
          setError(err instanceof Error ? err.message : 'Could not load messages.');
        }
      } finally {
        if (shouldShowLoader) setLoadingMessages(false);
      }
    },
    [activeThreadId, activeAesKey, user?.id]
  );

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useWorkspaceLiveSync({
    workspaceId: activeWorkspace?.id,
    tables: ['chat_messages', 'chat_thread_keys', 'user_chat_keys'],
    onSync: () => {
      void loadIdentityAndThreads(true);
      void loadMessages(true);
    },
    debounceMs: 200,
  });

  // Track which teammates currently have this exact chat thread open & visible
  useEffect(() => {
    activePeerIdsInThreadRef.current = new Set();
    if (!activeThreadId || !activeAesKey || !user?.id) return;

    const channel = supabase.channel(`chat-presence-${activeThreadId}`, {
      config: { presence: { key: user.id } },
    });

    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<{ user_id?: string }>();
      const activeSet = new Set<string>();
      for (const [presenceKey, entries] of Object.entries(state)) {
        if (presenceKey) activeSet.add(presenceKey);
        for (const entry of entries) {
          if (entry.user_id) activeSet.add(entry.user_id);
        }
      }
      activePeerIdsInThreadRef.current = activeSet;
    });

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED' && document.visibilityState === 'visible') {
        void channel.track({ user_id: user.id });
      }
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void channel.track({ user_id: user.id });
      } else {
        void channel.untrack();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      activePeerIdsInThreadRef.current = new Set();
      void supabase.removeChannel(channel);
    };
  }, [activeThreadId, activeAesKey, user?.id]);

  // Compute members awaiting Group Chat key approval (visible to Workspace Owner)
  const pendingGroupApprovals = useMemo(() => {
    if (target.kind !== 'group' || activeRole !== 'owner' || !activeAesKey) return [];
    const groupThread = threads.find(
      (t) => t.type === 'group' && t.workspace_id === activeWorkspace?.id
    );
    if (!groupThread) return [];

    const pending: Array<{ userId: string; name: string; publicKeys: UserChatKey[] }> = [];
    for (const member of otherMembers) {
      const peerDevices = userChatKeys.get(member.user_id) ?? [];
      if (peerDevices.length === 0) continue;

      const missingDevices = peerDevices.filter((dev) => {
        const keyRow = groupThread.keys.find(
          (k) =>
            k.user_id === member.user_id &&
            k.wrapped_for_device_key_id === dev.device_key_id
        );
        return (
          !keyRow ||
          keyRow.status === 'pending_owner_approval' ||
          !keyRow.encrypted_aes_key
        );
      });

      if (missingDevices.length > 0) {
        pending.push({
          userId: member.user_id,
          name: member.profile?.full_name || 'Member',
          publicKeys: missingDevices,
        });
      }
    }
    return pending;
  }, [target.kind, activeRole, activeAesKey, activeWorkspace?.id, threads, otherMembers, userChatKeys]);

  const handleApproveMember = async (memberUserId: string, publicKeys: UserChatKey[]) => {
    if (!activeThreadId || !activeAesKey || !deviceKey) return;
    setApprovingUserId(memberUserId);
    setError(null);
    try {
      await approveGroupChatMember({
        threadId: activeThreadId,
        groupAesKey: activeAesKey,
        ownerDeviceKey: deviceKey,
        memberUserId,
        memberPublicKeys: publicKeys,
      });
      await loadIdentityAndThreads(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve member.');
    } finally {
      setApprovingUserId(null);
    }
  };

  const handleApproveAll = async () => {
    if (!activeThreadId || !activeAesKey || !deviceKey || pendingGroupApprovals.length === 0) {
      return;
    }
    setApprovingAll(true);
    setError(null);
    try {
      for (const item of pendingGroupApprovals) {
        await approveGroupChatMember({
          threadId: activeThreadId,
          groupAesKey: activeAesKey,
          ownerDeviceKey: deviceKey,
          memberUserId: item.userId,
          memberPublicKeys: item.publicKeys,
        });
      }
      await loadIdentityAndThreads(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve members.');
    } finally {
      setApprovingAll(false);
    }
  };

  const recipientUserIds = useMemo(() => {
    if (target.kind === 'dm') return [target.peerUserId];
    return otherMembers.map((m) => m.user_id);
  }, [target, otherMembers]);

  const getOfflineRecipientIds = useCallback(() => {
    const activeInChat = activePeerIdsInThreadRef.current;
    return recipientUserIds.filter((id) => !activeInChat.has(id));
  }, [recipientUserIds]);

  // Clear reply & selection when switching conversations
  useEffect(() => {
    setReplyingTo(null);
    setSelectionMode(false);
    setSelectedMsgIds([]);
    setOpenMenuMsgId(null);
  }, [activeThreadId]);

  const selectedMessages = useMemo(
    () => messages.filter((m) => selectedMsgIds.includes(m.id)),
    [messages, selectedMsgIds]
  );

  const toggleSelectMsg = (msgId: string) => {
    setSelectedMsgIds((prev) =>
      prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId]
    );
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedMsgIds([]);
  };

  const handleCopyMessages = async (items: DecryptedChatMessage[]) => {
    const textLines = items
      .filter((m) => m.message_type === 'text' && !m.decryptionFailed && m.text)
      .map((m) => m.text);
    if (textLines.length === 0) return;

    try {
      await navigator.clipboard.writeText(textLines.join('\n'));
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 1800);
      setOpenMenuMsgId(null);
      exitSelectionMode();
    } catch {
      setError('Clipboard copy was blocked by your browser.');
    }
  };

  const startReplyTo = (msg: DecryptedChatMessage) => {
    const senderName =
      msg.sender_id === user?.id ? 'You' : memberMap.get(msg.sender_id) || 'Teammate';
    const preview =
      msg.message_type === 'text'
        ? msg.text
        : msg.attachment_meta?.name || (msg.message_type === 'image' ? 'Image' : 'Attachment');
    setReplyingTo({ id: msg.id, senderName, preview: preview.slice(0, 120) });
    setOpenMenuMsgId(null);
  };

  const handleConfirmDeleteForMe = async () => {
    if (!deleteTargets || !user?.id || !activeThreadId) return;
    const targetIds = new Set(deleteTargets.map((m) => m.id));
    const previousMessages = messages;
    setMessages((prev) => {
      const next = prev.filter((m) => !targetIds.has(m.id));
      setCachedThreadMessages(activeThreadId, next);
      return next;
    });
    setDeleteTargets(null);
    exitSelectionMode();
    setError(null);
    try {
      await deleteMessagesForMe([...targetIds], user.id);
      void loadMessages(true);
    } catch (err) {
      setMessages(previousMessages);
      setCachedThreadMessages(activeThreadId, previousMessages);
      setError(err instanceof Error ? err.message : 'Could not delete messages.');
    } finally {
      setDeletingMode(null);
    }
  };

  const handleConfirmDeleteForEveryone = async () => {
    if (!deleteTargets || !activeThreadId) return;
    const targetIds = new Set(deleteTargets.map((m) => m.id));
    const payload = deleteTargets.map((m) => ({
      id: m.id,
      attachment_path: m.attachment_path,
    }));
    const previousMessages = messages;
    setMessages((prev) => {
      const next = prev.filter((m) => !targetIds.has(m.id));
      setCachedThreadMessages(activeThreadId, next);
      return next;
    });
    setDeleteTargets(null);
    exitSelectionMode();
    setError(null);
    try {
      await deleteMessagesForEveryone(payload);
      void loadMessages(true);
    } catch (err) {
      setMessages(previousMessages);
      setCachedThreadMessages(activeThreadId, previousMessages);
      setError(err instanceof Error ? err.message : 'Could not delete messages for everyone.');
    } finally {
      setDeletingMode(null);
    }
  };

  const handleForwardExecute = async (targets: ForwardTargetThread[]) => {
    if (!activeWorkspace || !user?.id || !activeAesKey || !forwardTargets) return;
    await forwardMessagesToThreads({
      workspaceId: activeWorkspace.id,
      workspaceName: activeWorkspace.name,
      senderId: user.id,
      senderName: myDisplayName,
      sourceAesKey: activeAesKey,
      messages: forwardTargets,
      targets,
    });
    setForwardTargets(null);
    exitSelectionMode();
  };

  const handleSendText = async (e: FormEvent) => {
    e.preventDefault();
    if (!draftText.trim() || !activeWorkspace || !activeThreadId || !activeAesKey || !user?.id) {
      return;
    }

    const textToSend = draftText.trim();
    const replyPayload = replyingTo ?? undefined;
    const optimisticId = `optimistic-${Date.now()}`;
    const optimisticMsg: DecryptedChatMessage = {
      id: optimisticId,
      thread_id: activeThreadId,
      sender_id: user.id,
      message_type: 'text',
      text: textToSend,
      replyTo: replyPayload,
      attachment_path: null,
      attachment_iv: '',
      attachment_meta: null,
      created_at: new Date().toISOString(),
    };

    setDraftText('');
    setReplyingTo(null);
    setError(null);
    setMessages((prev) => {
      const next = [...prev, optimisticMsg];
      setCachedThreadMessages(activeThreadId, next);
      return next;
    });

    try {
      await sendEncryptedTextMessage({
        workspaceId: activeWorkspace.id,
        workspaceName: activeWorkspace.name,
        threadId: activeThreadId,
        threadType: target.kind,
        senderId: user.id,
        senderName: myDisplayName,
        recipientUserIds: getOfflineRecipientIds(),
        aesKey: activeAesKey,
        text: textToSend,
        replyTo: replyPayload,
      });
      void loadMessages(true);
    } catch (err) {
      setMessages((prev) => {
        const rolledBack = prev.filter((m) => m.id !== optimisticId);
        setCachedThreadMessages(activeThreadId, rolledBack);
        return rolledBack;
      });
      setDraftText(textToSend);
      setReplyingTo(replyPayload ?? null);
      setError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handlePickAttachment = (
    e: ChangeEvent<HTMLInputElement>,
    category: AttachmentCategory
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachMenuOpen(false);
    if (!file || !activeWorkspace || !activeThreadId || !activeAesKey || !user?.id) return;

    const sizeError = validateFileSize(file);
    if (sizeError) {
      setError(sizeError);
      return;
    }

    setError(null);
    setAttachmentError(null);
    setPendingAttachment({ file, category });
  };

  const handleSendPendingAttachment = async (caption: string) => {
    if (
      !pendingAttachment ||
      !activeWorkspace ||
      !activeThreadId ||
      !activeAesKey ||
      !user?.id
    ) {
      return;
    }

    setUploadingAttachment(true);
    setAttachmentError(null);
    try {
      await sendEncryptedAttachmentMessage({
        workspaceId: activeWorkspace.id,
        workspaceName: activeWorkspace.name,
        threadId: activeThreadId,
        threadType: target.kind,
        senderId: user.id,
        senderName: myDisplayName,
        recipientUserIds: getOfflineRecipientIds(),
        aesKey: activeAesKey,
        file: pendingAttachment.file,
        category: pendingAttachment.category,
        caption,
      });
      setPendingAttachment(null);
      await loadMessages(true);
    } catch (err) {
      setAttachmentError(
        err instanceof Error ? err.message : 'Could not send encrypted attachment.'
      );
    } finally {
      setUploadingAttachment(false);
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
          Create or join a workspace to use End-to-End Encrypted team chat.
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

  const activeChatTitle =
    target.kind === 'group'
      ? `${activeWorkspace.name} Group Chat`
      : memberMap.get(target.peerUserId) || 'Direct Message';

  return (
    <div
      onClick={() => {
        if (openMenuMsgId) setOpenMenuMsgId(null);
        if (attachMenuOpen) setAttachMenuOpen(false);
      }}
      className="mx-auto flex h-[calc(100dvh-10.5rem)] max-w-6xl overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface md:h-[calc(100dvh-3.5rem)]"
    >
      {/* Left Thread List (Group Chat + 1-on-1 DMs) */}
      <aside
        className={`w-full shrink-0 flex-col border-r border-border-subtle bg-bg-canvas md:flex md:w-72 ${
          mobileShowThread ? 'hidden' : 'flex'
        }`}
      >
        <div className="border-b border-border-subtle px-4 py-3.5">
          <div className="flex items-center justify-between">
            <h1 className="text-sm font-semibold text-text-primary">Workspace Chat</h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-soft-text">
              <Lock className="h-2.5 w-2.5" />
              E2EE
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-text-muted">{activeWorkspace.name}</p>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
          {/* Workspace Group Chat */}
          <div className="space-y-1">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Group
            </p>
            <button
              type="button"
              onClick={() => {
                setTarget({ kind: 'group' });
                setMobileShowThread(true);
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                target.kind === 'group'
                  ? 'bg-accent-soft text-accent-soft-text'
                  : 'text-text-primary hover:bg-bg-subtle'
              }`}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-primary text-white">
                <Hash className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{activeWorkspace.name}</p>
                <p className="text-[11px] opacity-75">{members.length} members</p>
              </div>
            </button>
          </div>

          {/* Direct Messages (Unified & Deduplicated Across All Workspaces) */}
          <div className="space-y-1">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Direct Messages
            </p>
            {globalTeammates.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-text-muted">
                Invite teammates to start 1-on-1 encrypted DMs.
              </p>
            ) : (
              globalTeammates.map((teammate) => {
                const isSelected =
                  target.kind === 'dm' && target.peerUserId === teammate.userId;

                return (
                  <button
                    key={teammate.userId}
                    type="button"
                    onClick={() => {
                      setTarget({ kind: 'dm', peerUserId: teammate.userId });
                      setMobileShowThread(true);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-accent-soft text-accent-soft-text'
                        : 'text-text-primary hover:bg-bg-subtle'
                    }`}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-bg-surface border border-border-subtle text-xs font-semibold text-accent-primary">
                      {getInitials(teammate.fullName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{teammate.fullName}</p>
                      <p className="text-[11px] opacity-70">
                        Direct Message
                        {teammate.sharedWorkspacesCount > 1
                          ? ` · ${teammate.sharedWorkspacesCount} workspaces`
                          : ''}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* Right Active Conversation Pane */}
      <section
        className={`min-w-0 flex-1 flex-col bg-bg-surface ${
          mobileShowThread ? 'flex' : 'hidden md:flex'
        }`}
      >
        {/* Chat Header (or Selection Mode Bar) */}
        {selectionMode ? (
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-accent-soft px-3 py-2.5 text-xs text-accent-soft-text sm:px-4 sm:py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exitSelectionMode}
                aria-label="Exit selection mode"
                className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              <span className="font-semibold">{selectedMsgIds.length} selected</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {selectedMessages.some(
                (m) => m.message_type === 'text' && !m.decryptionFailed && m.text
              ) && (
                <button
                  type="button"
                  onClick={() => handleCopyMessages(selectedMessages)}
                  className="inline-flex items-center gap-1 rounded-lg bg-bg-surface px-2 py-1 text-[11px] font-medium text-text-primary hover:bg-bg-subtle sm:px-2.5 sm:py-1.5 sm:text-xs cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </button>
              )}
              <button
                type="button"
                disabled={selectedMessages.length === 0}
                onClick={() => setForwardTargets(selectedMessages)}
                className="inline-flex items-center gap-1 rounded-lg bg-bg-surface px-2 py-1 text-[11px] font-medium text-text-primary hover:bg-bg-subtle disabled:opacity-50 sm:px-2.5 sm:py-1.5 sm:text-xs cursor-pointer"
              >
                <Forward className="h-3.5 w-3.5" />
                Forward
              </button>
              <button
                type="button"
                disabled={selectedMessages.length === 0}
                onClick={() => setDeleteTargets(selectedMessages)}
                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-700 disabled:opacity-50 sm:px-2.5 sm:py-1.5 sm:text-xs cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </header>
        ) : (
          <header className="flex items-center justify-between gap-3 border-b border-border-subtle px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileShowThread(false)}
                aria-label="Back to conversations"
                className="rounded-lg p-1.5 text-text-muted hover:bg-bg-subtle md:hidden cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-text-primary">
                  {activeChatTitle}
                </h2>
                <p className="flex items-center gap-1 text-[11px] text-text-muted">
                  <Lock className="h-3 w-3 text-emerald-500" />
                  End-to-End Encrypted
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {copiedNotice && (
                <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                  Copied
                </span>
              )}
              {activeAesKey && messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectionMode(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-canvas px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:bg-bg-subtle hover:text-text-primary cursor-pointer"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  Select
                </button>
              )}
            </div>
          </header>
        )}

        {/* Owner Approval Banner for Group Chat */}
        {pendingGroupApprovals.length > 0 && (
          <div className="border-b border-border-subtle bg-accent-soft px-4 py-3 text-xs text-accent-soft-text space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Approve Group Chat Access ({pendingGroupApprovals.length})</span>
              </div>
              {pendingGroupApprovals.length > 1 && (
                <button
                  type="button"
                  onClick={handleApproveAll}
                  disabled={approvingAll}
                  className="inline-flex items-center gap-1 rounded-lg bg-accent-primary px-2.5 py-1 font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 cursor-pointer"
                >
                  {approvingAll && <Loader2 className="h-3 w-3 animate-spin" />}
                  Approve All
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {pendingGroupApprovals.map((item) => (
                <div
                  key={item.userId}
                  className="flex items-center gap-2 rounded-lg bg-bg-surface px-2.5 py-1.5 text-text-primary border border-border-subtle"
                >
                  <span>{item.name}</span>
                  <button
                    type="button"
                    onClick={() => handleApproveMember(item.userId, item.publicKeys)}
                    disabled={approvingUserId === item.userId || approvingAll}
                    className="inline-flex items-center gap-1 rounded bg-accent-primary px-2 py-0.5 text-[11px] font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 cursor-pointer"
                  >
                    {approvingUserId === item.userId ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    Approve
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loadingChatState || loadingMessages ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-accent-primary" />
            </div>
          ) : lockMessage ? (
            <div className="flex h-full items-center justify-center">
              <div className="max-w-sm rounded-2xl border border-dashed border-border-strong bg-bg-canvas p-6 text-center space-y-2.5">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
                  <Lock className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-text-primary">{lockMessage}</p>
              </div>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full items-center justify-center text-center">
              <div className="max-w-xs space-y-1.5">
                <p className="text-sm font-medium text-text-primary">No messages yet</p>
                <p className="text-xs text-text-muted">
                  Messages and attachments sent here are end-to-end encrypted in your browser.
                </p>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isOwn = msg.sender_id === user?.id;
              const senderName = memberMap.get(msg.sender_id) || 'Teammate';
              const isSelected = selectedMsgIds.includes(msg.id);
              const isMenuOpen = openMenuMsgId === msg.id;

              return (
                <div
                  key={msg.id}
                  onClick={() => {
                    if (selectionMode) toggleSelectMsg(msg.id);
                  }}
                  className={`group/msg flex items-start gap-2 ${
                    selectionMode ? 'cursor-pointer rounded-xl p-1 -mx-1 hover:bg-bg-canvas/60' : ''
                  } ${isSelected ? 'bg-accent-soft/30' : ''}`}
                >
                  {selectionMode && (
                    <span
                      className={`mt-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        isSelected
                          ? 'border-accent-primary bg-accent-primary text-white'
                          : 'border-border-strong bg-bg-surface'
                      }`}
                    >
                      {isSelected && <Check className="h-3.5 w-3.5" />}
                    </span>
                  )}

                  <div className={`flex flex-1 flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
                    {!isOwn && target.kind === 'group' && (
                      <span className="mb-1 px-1 text-[11px] font-medium text-text-muted">
                        {senderName}
                      </span>
                    )}

                    <div
                      className={`relative flex max-w-[85%] items-start gap-1 sm:max-w-[72%] ${
                        isOwn ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      <div
                        className={`rounded-2xl px-3.5 py-2.5 text-sm space-y-1.5 ${
                          isOwn
                            ? 'bg-accent-primary text-white rounded-br-sm'
                            : 'bg-bg-canvas text-text-primary border border-border-subtle rounded-bl-sm'
                        }`}
                      >
                        {msg.forwarded && (
                          <p className="flex items-center gap-1 text-[10px] italic opacity-75">
                            <Forward className="h-3 w-3" />
                            Forwarded
                          </p>
                        )}

                        {msg.replyTo && (
                          <div
                            className={`rounded-lg border-l-2 px-2.5 py-1.5 text-xs ${
                              isOwn
                                ? 'border-white/60 bg-black/15 text-white/90'
                                : 'border-accent-primary bg-bg-surface text-text-secondary'
                            }`}
                          >
                            <p className="font-semibold text-[11px]">{msg.replyTo.senderName}</p>
                            <p className="line-clamp-2 opacity-85">{msg.replyTo.preview}</p>
                          </div>
                        )}

                        {msg.decryptionFailed ? (
                          <p className="text-xs italic opacity-75">{msg.text}</p>
                        ) : msg.message_type === 'text' ? (
                          <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                        ) : msg.attachment_path && activeAesKey ? (
                          <EncryptedAttachment
                            aesKey={activeAesKey}
                            messageType={msg.message_type}
                            attachmentPath={msg.attachment_path}
                            iv={msg.attachment_iv}
                            meta={msg.attachment_meta}
                            isOwnMessage={isOwn}
                          />
                        ) : null}
                      </div>

                      {!selectionMode && (
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuMsgId((prev) => (prev === msg.id ? null : msg.id));
                            }}
                            aria-label="Message actions"
                            className="rounded-lg p-1 text-text-muted opacity-70 hover:bg-bg-subtle hover:text-text-primary md:opacity-0 md:group-hover/msg:opacity-100 focus:opacity-100 cursor-pointer"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>

                          {isMenuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={`absolute top-full z-30 mt-1 w-36 rounded-xl border border-border-subtle bg-bg-surface p-1 shadow-lg space-y-0.5 ${
                                isOwn ? 'right-0' : 'left-0'
                              }`}
                            >
                              {!msg.decryptionFailed && (
                                <button
                                  type="button"
                                  onClick={() => startReplyTo(msg)}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-text-primary hover:bg-bg-subtle cursor-pointer"
                                >
                                  <Reply className="h-3.5 w-3.5" />
                                  Reply
                                </button>
                              )}
                              {msg.message_type === 'text' && !msg.decryptionFailed && (
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessages([msg])}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-text-primary hover:bg-bg-subtle cursor-pointer"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                  Copy
                                </button>
                              )}
                              {!msg.decryptionFailed && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuMsgId(null);
                                    setForwardTargets([msg]);
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-text-primary hover:bg-bg-subtle cursor-pointer"
                                >
                                  <Forward className="h-3.5 w-3.5" />
                                  Forward
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuMsgId(null);
                                  setSelectionMode(true);
                                  setSelectedMsgIds([msg.id]);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-text-primary hover:bg-bg-subtle cursor-pointer"
                              >
                                <CheckSquare className="h-3.5 w-3.5" />
                                Select
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuMsgId(null);
                                  setDeleteTargets([msg]);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <span className="mt-1 px-1 text-[10px] text-text-muted">
                      {new Date(msg.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Reply Quote Bar */}
        {replyingTo && (
          <div className="flex items-center justify-between gap-3 border-t border-border-subtle bg-bg-canvas px-4 py-2 text-xs">
            <div className="min-w-0 border-l-2 border-accent-primary pl-2.5">
              <p className="font-semibold text-accent-primary">
                Replying to {replyingTo.senderName}
              </p>
              <p className="truncate text-text-muted">{replyingTo.preview}</p>
            </div>
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              aria-label="Cancel reply"
              className="rounded p-1 text-text-muted hover:bg-bg-subtle cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Message Composer */}
        <form
          onSubmit={handleSendText}
          className="relative flex items-center gap-2 border-t border-border-subtle bg-bg-canvas px-3 py-2.5"
        >
          <div className="relative">
            <button
              type="button"
              disabled={!activeAesKey || uploadingAttachment}
              onClick={(e) => {
                e.stopPropagation();
                setAttachMenuOpen((prev) => !prev);
              }}
              aria-label="Attach encrypted image, document, or file"
              title="Attach encrypted image, document, or file (max 10 MB)"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-bg-surface text-text-secondary transition-colors ${
                !activeAesKey || uploadingAttachment
                  ? 'cursor-not-allowed opacity-50'
                  : 'hover:bg-bg-subtle hover:text-text-primary cursor-pointer'
              }`}
            >
              {uploadingAttachment ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Paperclip className="h-4 w-4" />
              )}
            </button>

            {attachMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-full left-0 z-30 mb-2 w-48 rounded-xl border border-border-subtle bg-bg-surface p-1.5 shadow-lg space-y-0.5"
              >
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                  Send Encrypted
                </p>
                <label className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-bg-subtle cursor-pointer">
                  <ImageIcon className="h-4 w-4 text-accent-primary" />
                  <span>Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={!activeAesKey || uploadingAttachment}
                    onChange={(e) => handlePickAttachment(e, 'image')}
                    className="sr-only"
                  />
                </label>
                <label className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-bg-subtle cursor-pointer">
                  <FileText className="h-4 w-4 text-emerald-500" />
                  <span>Document</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods"
                    disabled={!activeAesKey || uploadingAttachment}
                    onChange={(e) => handlePickAttachment(e, 'document')}
                    className="sr-only"
                  />
                </label>
                <label className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-bg-subtle cursor-pointer">
                  <FileIcon className="h-4 w-4 text-text-secondary" />
                  <span>File</span>
                  <input
                    type="file"
                    disabled={!activeAesKey || uploadingAttachment}
                    onChange={(e) => handlePickAttachment(e, 'file')}
                    className="sr-only"
                  />
                </label>
              </div>
            )}
          </div>

          <input
            type="text"
            disabled={!activeAesKey || sending}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder={
              activeAesKey ? 'Write an encrypted message...' : 'Chat locked until key syncs...'
            }
            className="flex-1 rounded-lg border border-border-subtle bg-bg-surface px-3.5 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={!activeAesKey || sending || !draftText.trim()}
            aria-label="Send message"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-primary text-white hover:bg-accent-primary-hover disabled:opacity-50 transition-colors cursor-pointer"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      </section>

      {pendingAttachment && (
        <AttachmentPreviewModal
          file={pendingAttachment.file}
          category={pendingAttachment.category}
          sending={uploadingAttachment}
          error={attachmentError}
          onCancel={() => {
            if (!uploadingAttachment) {
              setPendingAttachment(null);
              setAttachmentError(null);
            }
          }}
          onSend={handleSendPendingAttachment}
        />
      )}

      {deleteTargets && (
        <DeleteMessageModal
          count={deleteTargets.length}
          canDeleteForEveryone={deleteTargets.every(
            (m) => m.sender_id === user?.id || activeRole === 'owner'
          )}
          deletingMode={deletingMode}
          onCancel={() => setDeleteTargets(null)}
          onDeleteForMe={handleConfirmDeleteForMe}
          onDeleteForEveryone={handleConfirmDeleteForEveryone}
        />
      )}

      {forwardTargets && deviceKey && user?.id && (
        <ForwardMessageModal
          workspaceId={activeWorkspace.id}
          workspaceName={activeWorkspace.name}
          threads={threads}
          otherWorkspaceMembers={otherMembers}
          globalTeammates={globalTeammates}
          userChatKeys={userChatKeys}
          myUserId={user.id}
          myDeviceKey={deviceKey}
          selectedCount={forwardTargets.length}
          onCancel={() => setForwardTargets(null)}
          onForward={handleForwardExecute}
        />
      )}
    </div>
  );
}
