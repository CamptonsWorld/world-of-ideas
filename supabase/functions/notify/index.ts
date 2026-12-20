// notify: sends phone alerts (Web Push) and the weekly email digest (Resend).
//
//   POST { job: 'push' | 'digest' }        from pg_cron (header x-notify-cron)
//   POST ?unsubscribe=<token>              one-click unsubscribe (RFC 8058), from mail apps
//   GET  ?unsubscribe=<token>              sends the person to the site's unsubscribe page
//   GET  ?vapid=1                          the public push key, for the browser
//
// Deploy without JWT checks (mail apps and pg_cron have no Supabase session):
//   supabase functions deploy notify --no-verify-jwt
//
// Secrets (supabase secrets set NAME=value):
//   NOTIFY_CRON_SECRET   shared with the Vault secret notify_cron_secret
//   RESEND_API_KEY       re_...  (digest only; without it the digest is skipped)
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)  (alerts only)
//   SITE_URL             optional, defaults to https://worldofideas.earth
// Setup steps: docs/NOTIFICATIONS.md.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { sendPush } from '../_shared/webpush.mjs';
import { renderDigest } from '../_shared/digestEmail.mjs';

const env = (name: string) => Deno.env.get(name) || '';
const service = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const siteUrl = () => (env('SITE_URL') || 'https://worldofideas.earth').replace(/\/+$/, '');
const functionUrl = () => `${env('SUPABASE_URL').replace(/\/+$/, '')}/functions/v1/notify`;

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...extra } });

// Constant-time compare for the cron secret.
const sameSecret = (a: string, b: string) => {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Phone alerts
// ---------------------------------------------------------------------------
type Device = { id: string; endpoint: string; p256dh: string; auth: string };
type Alert = { id: number; title: string; body: string; link: string; tag: string; kind: string; devices: Device[] };

const runPush = async () => {
  const vapid = { publicKey: env('VAPID_PUBLIC_KEY'), privateKey: env('VAPID_PRIVATE_KEY'), subject: env('VAPID_SUBJECT') || 'mailto:hello@worldofideas.earth' };
  if (!vapid.publicKey || !vapid.privateKey) return { skipped: 'VAPID keys not set' };
  let sent = 0, failed = 0, gone = 0;
  // A few rounds, so a burst drains in one call without running forever.
  for (let round = 0; round < 5; round++) {
    const { data, error } = await service.rpc('push_claim', { p_limit: 200 });
    if (error) throw new Error(`push_claim: ${error.message}`);
    const alerts = (data || []) as Alert[];
    if (!alerts.length) break;
    const results = [];
    // Ten devices at a time keeps the function well inside its limits.
    const jobs = alerts.flatMap((a) => a.devices.map((d) => ({ a, d })));
    const outcome = new Map<string, { ok: boolean; gone: boolean; error?: string }>();
    for (let i = 0; i < jobs.length; i += 10) {
      await Promise.all(jobs.slice(i, i + 10).map(async ({ a, d }) => {
        const r = await sendPush(d, { title: a.title, body: a.body, link: a.link, tag: a.tag },
          vapid, { urgency: a.kind === 'safety' || a.kind === 'messages' ? 'high' : 'normal' });
        outcome.set(`${a.id}:${d.id}`, { ok: r.ok, gone: r.gone, error: r.error || (r.ok ? undefined : `HTTP ${r.status}`) });
      }));
    }
    for (const a of alerts) {
      const per = a.devices.map((d) => ({ d, r: outcome.get(`${a.id}:${d.id}`)! }));
      const okDevices = per.filter((x) => x.r.ok).map((x) => x.d.id);
      const goneDevices = per.filter((x) => x.r.gone).map((x) => x.d.id);
      const failedDevices = per.filter((x) => !x.r.ok && !x.r.gone).map((x) => x.d.id);
      // Done when at least one device got it, or every device is gone.
      const done = okDevices.length > 0 || per.length === 0 || goneDevices.length === per.length;
      results.push({ id: a.id, ok: done, error: done ? null : (per.find((x) => !x.r.ok)?.r.error || 'no device'),
        ok_devices: okDevices, gone_devices: goneDevices, failed_devices: failedDevices });
      if (okDevices.length) sent++; else if (done) gone++; else failed++;
    }
    const { error: doneErr } = await service.rpc('push_done', { p_results: results });
    if (doneErr) throw new Error(`push_done: ${doneErr.message}`);
    if (alerts.length < 200) break;
  }
  return { sent, failed, gone };
};

// ---------------------------------------------------------------------------
// Weekly email digest
// ---------------------------------------------------------------------------
type DigestEmail = { user_id: string; email: string; token: string; week: string; digest: Record<string, unknown> };

const runDigest = async () => {
  const key = env('RESEND_API_KEY');
  if (!key) return { skipped: 'RESEND_API_KEY not set' };
  const { data, error } = await service.rpc('digest_batch', { p_limit: 100 });
  if (error) throw new Error(`digest_batch: ${error.message}`);
  const from = String(data?.from || '');
  const emails = (data?.emails || []) as DigestEmail[];
  if (!emails.length) return { sent: 0, reason: data?.reason || 'nobody due' };

  const site = siteUrl();
  const payload = emails.map((e) => {
    const unsubscribePage = `${site}/?unsubscribe=${e.token}`;
    const oneClick = `${functionUrl()}?unsubscribe=${e.token}`;
    const mail = renderDigest(e.digest, { siteUrl: site, unsubscribeUrl: unsubscribePage });
    return {
      from, to: [e.email], subject: mail.subject, html: mail.html, text: mail.text,
      headers: {
        'List-Unsubscribe': `<${oneClick}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      tags: [{ name: 'kind', value: 'digest' }],
    };
  });

  // Resend takes up to 100 emails a request; digest_batch never returns more.
  const res = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      // Same people, same week: a retried request is not sent twice.
      'Idempotency-Key': `digest-${emails[0].week}-${emails.map((e) => e.user_id.slice(0, 8)).join('').slice(0, 200)}`,
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  const ids: Array<{ id?: string }> = Array.isArray(body?.data) ? body.data : [];
  const results = emails.map((e, i) => res.ok && ids[i]?.id
    ? { user_id: e.user_id, ok: true, provider_id: ids[i].id }
    : { user_id: e.user_id, ok: false, error: String(body?.message || body?.name || `HTTP ${res.status}`).slice(0, 300) });
  const { error: doneErr } = await service.rpc('digest_done', { p_results: results });
  if (doneErr) throw new Error(`digest_done: ${doneErr.message}`);
  return { sent: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, status: res.status };
};

// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  const url = new URL(req.url);
  const token = url.searchParams.get('unsubscribe');

  if (token !== null) {
    if (!UUID.test(token)) return new Response('', { status: 400 });
    if (req.method === 'POST') {
      // One click from the mail app's Unsubscribe button: an empty 200.
      await service.rpc('digest_unsubscribe', { p_token: token });
      return new Response('', { status: 200 });
    }
    return Response.redirect(`${siteUrl()}/?unsubscribe=${token}`, 303);
  }

  if (req.method === 'GET' && url.searchParams.has('vapid')) {
    const key = env('VAPID_PUBLIC_KEY');
    return json({ publicKey: key || null }, 200, {
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600',
    });
  }
  if (req.method === 'OPTIONS') {
    return new Response('', { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET' } });
  }

  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  if (!sameSecret(req.headers.get('x-notify-cron') || '', env('NOTIFY_CRON_SECRET'))) {
    return json({ error: 'Not allowed' }, 401);
  }
  const { job } = await req.json().catch(() => ({ job: null }));
  try {
    if (job === 'push') return json(await runPush());
    if (job === 'digest') return json(await runDigest());
    return json({ error: 'Unknown job' }, 400);
  } catch (e) {
    console.error('[notify]', job, e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
