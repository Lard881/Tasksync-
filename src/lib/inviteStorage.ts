const PENDING_INVITE_KEY = 'tasksync_pending_invite';

export function savePendingInviteCode(code: string): string {
  const normalized = code.trim().toUpperCase();
  if (normalized) {
    window.sessionStorage.setItem(PENDING_INVITE_KEY, normalized);
  }
  return normalized;
}

export function getPendingInviteCode(): string | null {
  const raw = window.sessionStorage.getItem(PENDING_INVITE_KEY);
  return raw ? raw.trim().toUpperCase() : null;
}

export function clearPendingInviteCode(): void {
  window.sessionStorage.removeItem(PENDING_INVITE_KEY);
}
