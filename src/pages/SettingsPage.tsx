import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  Check,
  Edit3,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { supabase } from '../lib/supabase';
import {
  disableDevicePush,
  enableDevicePush,
  getCurrentPushSubscription,
  isPushSupported,
  isVapidConfigured,
} from '../lib/pushClient';

const THEME_OPTIONS: {
  id: ThemeMode;
  label: string;
  description: string;
  icon: typeof Sun;
}[] = [
  {
    id: 'light',
    label: 'Light',
    description: 'Clean bright workspace',
    icon: Sun,
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'Low-glare dark slate',
    icon: Moon,
  },
  {
    id: 'system',
    label: 'System',
    description: 'Match device preference',
    icon: Monitor,
  },
];

export function SettingsPage() {
  const navigate = useNavigate();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { user, profile, refreshProfile, signOut } = useAuth();
  const {
    activeWorkspace,
    activeRole,
    members,
    refreshMembers,
    renameWorkspace,
    deleteWorkspace,
    leaveWorkspace,
  } = useWorkspace();

  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const [editingWsName, setEditingWsName] = useState(false);
  const [wsNameInput, setWsNameInput] = useState('');
  const [savingWsName, setSavingWsName] = useState(false);
  const [wsActionError, setWsActionError] = useState<string | null>(null);
  const [confirmDeleteWs, setConfirmDeleteWs] = useState(false);
  const [deletingWs, setDeletingWs] = useState(false);

  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  const [pushEnabled, setPushEnabled] = useState(false);
  const [checkingPush, setCheckingPush] = useState(true);
  const [togglingPush, setTogglingPush] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);

  const pushSupported = isPushSupported();
  const vapidReady = isVapidConfigured();

  useEffect(() => {
    let active = true;
    const checkSubscription = async () => {
      if (!pushSupported) {
        if (active) setCheckingPush(false);
        return;
      }
      try {
        const sub = await getCurrentPushSubscription();
        if (active) setPushEnabled(Boolean(sub));
      } catch {
        if (active) setPushEnabled(false);
      } finally {
        if (active) setCheckingPush(false);
      }
    };
    checkSubscription();
    return () => {
      active = false;
    };
  }, [pushSupported]);

  const handleTogglePush = async () => {
    if (!user?.id || togglingPush) return;
    setPushError(null);
    setTogglingPush(true);
    try {
      if (pushEnabled) {
        await disableDevicePush(user.id);
        setPushEnabled(false);
      } else {
        await enableDevicePush(user.id);
        setPushEnabled(true);
      }
    } catch (err) {
      setPushError(
        err instanceof Error ? err.message : 'Could not update push notification settings.'
      );
    } finally {
      setTogglingPush(false);
    }
  };

  const displayName =
    profile?.full_name || (user?.user_metadata?.full_name as string | undefined) || 'TaskSync Member';

  const startEditingName = () => {
    setNameInput(displayName);
    setNameError(null);
    setEditingName(true);
  };

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed || !user?.id) {
      setNameError('Name cannot be empty.');
      return;
    }

    setSavingName(true);
    setNameError(null);
    try {
      const { error: profileError } = await supabase
        .from('profiles')
        .upsert({ id: user.id, full_name: trimmed }, { onConflict: 'id' });
      if (profileError) throw new Error(profileError.message);

      await supabase.auth.updateUser({ data: { full_name: trimmed } });
      await Promise.all([refreshProfile(), refreshMembers()]);
      setEditingName(false);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'Could not update name.');
    } finally {
      setSavingName(false);
    }
  };

  const ownerCount = members.filter((m) => m.role === 'owner').length;
  const isSoleOwner = activeRole === 'owner' && ownerCount <= 1;

  const handleLeaveWorkspace = async () => {
    if (!activeWorkspace) return;
    setLeaveError(null);
    setLeaving(true);
    try {
      await leaveWorkspace(activeWorkspace.id);
      setConfirmLeave(false);
      navigate('/workspaces', { replace: true });
    } catch (err) {
      setLeaveError(err instanceof Error ? err.message : 'Could not leave workspace.');
    } finally {
      setLeaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">
          Settings
        </h1>
        <p className="mt-0.5 text-sm text-text-muted">
          Manage your account, appearance preferences, and device push notifications.
        </p>
      </div>

      {/* Account Section */}
      <section className="rounded-xl border border-border-subtle bg-bg-surface p-5 space-y-3">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-soft-text">
              <User className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold text-text-primary">{displayName}</p>
                {!editingName && (
                  <button
                    type="button"
                    onClick={startEditingName}
                    aria-label="Edit display name"
                    className="rounded p-1 text-text-muted hover:bg-bg-subtle hover:text-text-primary cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="truncate text-xs text-text-muted">{user?.email}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2 text-xs font-medium text-text-primary hover:bg-bg-subtle transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>

        {editingName && (
          <form onSubmit={handleSaveName} className="space-y-2 border-t border-border-subtle pt-3">
            {nameError && (
              <p className="text-xs text-red-600 dark:text-red-400">{nameError}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                required
                maxLength={60}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Your full name"
                className="flex-1 min-w-44 rounded-lg border border-border-subtle bg-bg-canvas px-3 py-1.5 text-sm text-text-primary focus:border-accent-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingName}
                className="inline-flex items-center gap-1 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 cursor-pointer"
              >
                {savingName ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingName(false)}
                className="rounded-lg p-1.5 text-text-muted hover:bg-bg-subtle cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Appearance Section (ONLY lives in Settings per spec) */}
      <section className="rounded-xl border border-border-subtle bg-bg-surface p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Appearance</h2>
          <p className="mt-0.5 text-xs text-text-muted">
            Choose how TaskSync looks on this device. Currently displaying{' '}
            <span className="font-medium capitalize text-text-primary">{resolvedTheme}</span> mode.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const isSelected = theme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setTheme(option.id)}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'border-accent-primary bg-accent-soft ring-1 ring-accent-primary'
                    : 'border-border-subtle bg-bg-canvas hover:border-border-strong'
                }`}
              >
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    isSelected
                      ? 'bg-accent-primary text-white'
                      : 'bg-bg-surface text-text-secondary border border-border-subtle'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-medium text-text-primary">{option.label}</p>
                  <p className="text-xs text-text-muted">{option.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Workspace: Edit / Delete (Owner) or Leave (Member) */}
      {activeWorkspace && (
        <section className="rounded-xl border border-border-subtle bg-bg-surface p-5 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 min-w-0">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bg-subtle text-text-secondary">
                <Building2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-text-primary">
                  Workspace Management
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
                  <span>Currently in</span>
                  <strong className="text-text-primary">{activeWorkspace.name}</strong>
                  {activeRole === 'owner' && !editingWsName && (
                    <button
                      type="button"
                      onClick={() => {
                        setWsNameInput(activeWorkspace.name);
                        setWsActionError(null);
                        setEditingWsName(true);
                      }}
                      aria-label="Edit workspace name"
                      className="rounded p-1 text-text-muted hover:bg-bg-subtle hover:text-text-primary cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <span>
                    as <span className="capitalize">{activeRole}</span>.
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeRole === 'owner' && !confirmDeleteWs && (
                <button
                  type="button"
                  onClick={() => {
                    setWsActionError(null);
                    setConfirmDeleteWs(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Workspace
                </button>
              )}

              {!isSoleOwner && !confirmLeave && (
                <button
                  type="button"
                  onClick={() => setConfirmLeave(true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Leave Workspace
                </button>
              )}
            </div>
          </div>

          {editingWsName && activeRole === 'owner' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setWsActionError(null);
                setSavingWsName(true);
                try {
                  await renameWorkspace(activeWorkspace.id, wsNameInput);
                  setEditingWsName(false);
                } catch (err) {
                  setWsActionError(
                    err instanceof Error ? err.message : 'Could not rename workspace.'
                  );
                } finally {
                  setSavingWsName(false);
                }
              }}
              className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3"
            >
              <input
                type="text"
                required
                maxLength={60}
                value={wsNameInput}
                onChange={(e) => setWsNameInput(e.target.value)}
                placeholder="Workspace name"
                className="flex-1 min-w-44 rounded-lg border border-border-subtle bg-bg-canvas px-3 py-1.5 text-sm text-text-primary focus:border-accent-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingWsName}
                className="inline-flex items-center gap-1 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 cursor-pointer"
              >
                {savingWsName ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingWsName(false)}
                className="rounded-lg p-1.5 text-text-muted hover:bg-bg-subtle cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          )}

          {(wsActionError || leaveError) && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
            >
              {wsActionError || leaveError}
            </div>
          )}

          {confirmDeleteWs && activeRole === 'owner' && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-red-300/60 bg-red-50 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200">
              <span>
                Permanently delete <strong>{activeWorkspace.name}</strong>? All tasks, files, and
                every member will be removed.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteWs(false)}
                  disabled={deletingWs}
                  className="rounded-lg px-2.5 py-1.5 font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setWsActionError(null);
                    setDeletingWs(true);
                    try {
                      await deleteWorkspace(activeWorkspace.id);
                      setConfirmDeleteWs(false);
                      navigate('/workspaces', { replace: true });
                    } catch (err) {
                      setWsActionError(
                        err instanceof Error ? err.message : 'Could not delete workspace.'
                      );
                    } finally {
                      setDeletingWs(false);
                    }
                  }}
                  disabled={deletingWs}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                >
                  {deletingWs && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm Delete
                </button>
              </div>
            </div>
          )}

          {confirmLeave && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-red-300/60 bg-red-50 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200">
              <span>
                Leave <strong>{activeWorkspace.name}</strong>? You will need a new invite code to
                rejoin.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmLeave(false)}
                  disabled={leaving}
                  className="rounded-lg px-2.5 py-1.5 font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleLeaveWorkspace}
                  disabled={leaving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                >
                  {leaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm Leave
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Device Push Notifications */}
      <section className="rounded-xl border border-border-subtle bg-bg-surface p-5 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bg-subtle text-text-secondary">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-text-primary">
                Device Push Notifications
              </h2>
              <p className="mt-0.5 text-xs text-text-muted">
                Get alerted on this device when you are assigned a task or evidence is submitted.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={pushEnabled}
            aria-label="Toggle device push notifications"
            disabled={!pushSupported || !vapidReady || checkingPush || togglingPush}
            onClick={handleTogglePush}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
              !pushSupported || !vapidReady || checkingPush
                ? 'cursor-not-allowed bg-bg-subtle opacity-60'
                : pushEnabled
                ? 'cursor-pointer bg-accent-primary'
                : 'cursor-pointer bg-border-strong'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                pushEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {!pushSupported && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Web Push is not supported in this browser.
          </p>
        )}

        {pushSupported && !vapidReady && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Set <code>VITE_VAPID_PUBLIC_KEY</code> in your <code>.env</code> to enable push
            subscriptions.
          </p>
        )}

        {pushError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
          >
            {pushError}
          </div>
        )}
      </section>
    </div>
  );
}
