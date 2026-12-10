import { supabase } from './supabase';

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim() || '';
const PUSH_SERVER_URL =
  (import.meta.env.VITE_PUSH_SERVER_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isVapidConfigured(): boolean {
  return Boolean(VAPID_PUBLIC_KEY);
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

export async function enableDevicePush(userId: string): Promise<void> {
  if (!isPushSupported()) {
    throw new Error('Web Push is not supported in this browser.');
  }
  if (!isVapidConfigured()) {
    throw new Error('Missing VITE_VAPID_PUBLIC_KEY in environment variables.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted.');
  }

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const applicationServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
    });
  }

  const subscriptionJson = subscription.toJSON();
  const endpoint = subscription.endpoint;

  // Remove any stale row with the same endpoint for this user before inserting
  const { data: existingRows } = await supabase
    .from('push_subscriptions')
    .select('id, token_or_subscription')
    .eq('user_id', userId);

  const duplicateIds = (existingRows ?? [])
    .filter((row) => {
      const stored = row.token_or_subscription as { endpoint?: string } | null;
      return stored?.endpoint === endpoint;
    })
    .map((row) => row.id as string);

  if (duplicateIds.length > 0) {
    await supabase.from('push_subscriptions').delete().in('id', duplicateIds);
  }

  const { error } = await supabase.from('push_subscriptions').insert({
    user_id: userId,
    token_or_subscription: subscriptionJson,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function disableDevicePush(userId: string): Promise<void> {
  if (!isPushSupported()) return;

  const subscription = await getCurrentPushSubscription();
  const endpoint = subscription?.endpoint;

  if (subscription) {
    await subscription.unsubscribe();
  }

  if (endpoint) {
    const { data: existingRows } = await supabase
      .from('push_subscriptions')
      .select('id, token_or_subscription')
      .eq('user_id', userId);

    const matchingIds = (existingRows ?? [])
      .filter((row) => {
        const stored = row.token_or_subscription as { endpoint?: string } | null;
        return stored?.endpoint === endpoint;
      })
      .map((row) => row.id as string);

    if (matchingIds.length > 0) {
      await supabase.from('push_subscriptions').delete().in('id', matchingIds);
    }
  }
}

export interface PushTriggerPayload {
  recipientUserIds: string[];
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

/**
 * Fire-and-forget notification trigger.
 * Never blocks UI loading states (handles Render free-tier cold starts gracefully).
 */
export function triggerPushNotification(payload: PushTriggerPayload): void {
  if (!PUSH_SERVER_URL || payload.recipientUserIds.length === 0) return;

  void (async () => {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;

      await fetch(`${PUSH_SERVER_URL}/api/notify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
    } catch {
      // Intentionally swallowed: push delivery is best-effort and non-blocking.
    }
  })();
}
