import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import webpush from 'web-push';
import { createClient } from '@supabase/supabase-js';

const PORT = Number(process.env.PORT || 4000);
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@tasksync.app';
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const isVapidReady = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
if (isVapidReady) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
} else {
  console.warn('Warning: VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY is missing.');
}

const supabaseAdmin =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

if (!supabaseAdmin) {
  console.warn('Warning: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.');
}

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : '';
      if (!normalizedOrigin || allowedOrigins.length === 0 || allowedOrigins.includes(normalizedOrigin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
  })
);
app.use(express.json({ limit: '64kb' }));

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'tasksync-push-server',
    vapidConfigured: isVapidReady,
    supabaseConfigured: Boolean(supabaseAdmin),
  });
});

app.post('/api/notify', async (req, res) => {
  if (!supabaseAdmin || !isVapidReady) {
    return res.status(503).json({
      error: 'Push server is not configured (missing VAPID or Supabase credentials).',
    });
  }

  // 1. Verify caller's Supabase JWT
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token.' });
  }

  const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !userData?.user) {
    return res.status(401).json({ error: 'Invalid or expired Supabase token.' });
  }

  const callerId = userData.user.id;
  const { recipientUserIds, title, body, url, tag } = req.body || {};

  if (!Array.isArray(recipientUserIds) || !title || !body) {
    return res.status(400).json({
      error: 'recipientUserIds (array), title, and body are required.',
    });
  }

  // Deduplicate recipients and never send push alerts back to the actor
  const targetIds = [
    ...new Set(
      recipientUserIds
        .filter((id) => typeof id === 'string' && id.length > 0 && id !== callerId)
    ),
  ];

  if (targetIds.length === 0) {
    return res.json({ sent: 0, cleaned: 0 });
  }

  // 2. Fetch push subscriptions for target users
  const { data: subscriptions, error: subError } = await supabaseAdmin
    .from('push_subscriptions')
    .select('id, user_id, token_or_subscription')
    .in('user_id', targetIds);

  if (subError) {
    return res.status(500).json({ error: subError.message });
  }

  if (!subscriptions || subscriptions.length === 0) {
    return res.json({ sent: 0, cleaned: 0 });
  }

  const payload = JSON.stringify({
    title: String(title),
    body: String(body),
    url: typeof url === 'string' && url.startsWith('/') ? url : '/tasks',
    tag: typeof tag === 'string' ? tag : 'tasksync-alert',
  });

  // 3. Send Web Push notifications and track expired (410/404) subscriptions
  const expiredIds = [];
  let sentCount = 0;

  await Promise.all(
    subscriptions.map(async (row) => {
      try {
        await webpush.sendNotification(row.token_or_subscription, payload);
        sentCount += 1;
      } catch (err) {
        const statusCode = err && typeof err === 'object' ? err.statusCode : undefined;
        if (statusCode === 410 || statusCode === 404) {
          expiredIds.push(row.id);
        } else {
          console.error(`Web Push error for subscription ${row.id}:`, err?.message || err);
        }
      }
    })
  );

  // 4. Clean up expired/unsubscribed endpoints from Supabase
  if (expiredIds.length > 0) {
    await supabaseAdmin.from('push_subscriptions').delete().in('id', expiredIds);
  }

  return res.json({ sent: sentCount, cleaned: expiredIds.length });
});

app.listen(PORT, () => {
  console.log(`TaskSync push server listening on port ${PORT}`);
});
