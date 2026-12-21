// notify: sends phone alerts (Web Push) and the weekly email digest (Resend).
//
//   POST { job: 'push' | 'digest' }        from pg_cron (header x-notify-cron)
//   POST { job: 'digest_test' }            a test copy to admins (select woi_notify_kick('digest_test'))
//   POST ?unsubscribe=<token>              one-click unsubscribe (RFC 8058), from mail apps
//   GET  ?unsubscribe=<token>              sends the person to the site's unsubscribe page
//   GET  ?vapid=1                          the public push key, for the browser
//
// Deploy without JWT checks (mail apps and pg_cron have no Supabase session):
//   supabase functions deploy notify --no-verify-jwt
//
// Secrets (supabase secrets set NAME=value):
//   RESEND_API_KEY       re_...  (digest only; without it the digest is skipped)
//   VAPID_SUBJECT        optional, mailto: contact for the push services
//   SITE_URL             optional, defaults to https://worldofideas.earth
// The timers' secret and the push key pair live in Supabase Vault, made by the
// server itself (20270106400000_alerts_setup.sql).
// Setup steps: docs/NOTIFICATIONS.md.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { generateVapidKeys, sendPush } from '../_shared/webpush.mjs';
import { renderDigest } from '../_shared/digestEmail.mjs';
import { FIRST_CHUNK, roomAfter, outOfQuota } from '../_shared/emailQuota.mjs';

const env = (name: string) => Deno.env.get(name) || '';
const service = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const siteUrl = () => (env('SITE_URL') || 'https://worldofideas.earth').replace(/\/+$/, '');
const functionUrl = () => `${env('SUPABASE_URL').replace(/\/+$/, '')}/functions/v1/notify`;

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...extra } });

// The push key pair, from Vault. Made once, the first time anyone asks.
let vapidKeys: { publicKey: string; privateKey: string } | null = null;
const getVapid = async () => {
  if (vapidKeys) return vapidKeys;
  let { data, error } = await service.rpc('notify_push_keys');
  if (!error && !data) {
    const made = await generateVapidKeys();
    ({ data, error } = await service.rpc('notify_push_keys', { p_public: made.publicKey, p_private: made.privateKey }));
  }
  if (error) throw new Error(`notify_push_keys: ${error.message}`);
  vapidKeys = data?.publicKey && data?.privateKey ? data : null;
  return vapidKeys;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Phone alerts
// ---------------------------------------------------------------------------
type Device = { id: string; endpoint: string; p256dh: string; auth: string };
type Alert = { id: number; title: string; body: string; link: string; tag: string; kind: string; devices: Device[] };

const runPush = async () => {
  const keys = await getVapid();
  if (!keys) return { skipped: 'no push keys' };
  const vapid = { ...keys, subject: env('VAPID_SUBJECT') || 'mailto:hello@worldofideas.earth' };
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

// Sends up to 100 emails in one Resend request.
const sendEmails = async (key: string, from: string, emails: DigestEmail[], { test = false } = {}) => {
  const site = siteUrl();
  const payload = emails.map((e) => {
    const unsubscribePage = `${site}/?unsubscribe=${e.token}`;
    const oneClick = `${functionUrl()}?unsubscribe=${e.token}`;
    const mail = renderDigest(e.digest, { siteUrl: site, unsubscribeUrl: unsubscribePage });
    return {
      from, to: [e.email], subject: test ? `[Test] ${mail.subject}` : mail.subject, html: mail.html, text: mail.text,
      headers: {
        'List-Unsubscribe': `<${oneClick}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      tags: [{ name: 'kind', value: test ? 'digest_test' : 'digest' }],
    };
  });
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  // Same people, same week: a retried request is not sent twice.
  if (!test) headers['Idempotency-Key'] = `digest-${emails[0].week}-${emails.map((e) => e.user_id.slice(0, 8)).join('').slice(0, 200)}`;
  const res = await fetch('https://api.resend.com/emails/batch', { method: 'POST', headers, body: JSON.stringify(payload) });
  const body = await res.json().catch(() => ({}));
  const ids: Array<{ id?: string }> = Array.isArray(body?.data) ? body.data : [];
  const later = outOfQuota(res.status, body);
  const results = emails.map((e, i) => res.ok && ids[i]?.id
    ? { user_id: e.user_id, ok: true, provider_id: ids[i].id }
    : { user_id: e.user_id, ok: false, later, error: String(body?.message || body?.name || `HTTP ${res.status}`).slice(0, 300) });
  return { results, res, later };
};

// The weekly emails due now. Sign-in emails share the same Resend allowance, so
// this sends a few first, reads how much of today's is used, and only then
// decides how many more may go (_shared/emailQuota.mjs).
const runDigest = async () => {
  const key = env('RESEND_API_KEY');
  if (!key) return { skipped: 'RESEND_API_KEY not set' };
  let sent = 0, failed = 0, waiting = 0, reason = '';
  let room = FIRST_CHUNK;
  for (let round = 0; round < 20 && room > 0; round++) {
    const { data, error } = await service.rpc('digest_batch', { p_limit: Math.min(room, 100) });
    if (error) throw new Error(`digest_batch: ${error.message}`);
    const emails = (data?.emails || []) as DigestEmail[];
    if (!emails.length) { reason = data?.reason || 'nobody else due'; break; }
    const { results, res, later } = await sendEmails(key, String(data?.from || ''), emails);
    const { error: doneErr } = await service.rpc('digest_done', { p_results: results });
    if (doneErr) throw new Error(`digest_done: ${doneErr.message}`);
    sent += results.filter((r) => r.ok).length;
    if (later) { waiting += results.length; reason = 'Resend quota used up'; break; }
    failed += results.filter((r) => !r.ok).length;
    if (!res.ok) { reason = `HTTP ${res.status}`; break; }
    room = roomAfter(res.headers);
    if (room <= 0) reason = 'keeping the rest of today for sign-in emails';
  }
  return { sent, failed, waiting, reason };
};

const runDigestTest = async () => {
  const key = env('RESEND_API_KEY');
  if (!key) return { skipped: 'RESEND_API_KEY not set' };
  const { data, error } = await service.rpc('digest_test_batch');
  if (error) throw new Error(`digest_test_batch: ${error.message}`);
  const emails = (data?.emails || []) as DigestEmail[];
  if (!emails.length) return { sent: 0, reason: 'no admins' };
  const { results } = await sendEmails(key, String(data?.from || ''), emails, { test: true });
  return { sent: results.filter((r) => r.ok).length, errors: results.filter((r) => !r.ok).map((r) => r.error) };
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
    const key = (await getVapid().catch((e) => { console.error('[notify] keys', e); return null; }))?.publicKey || null;
    return json({ publicKey: key }, 200, {
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': key ? 'public, max-age=3600' : 'no-store',
    });
  }
  if (req.method === 'OPTIONS') {
    return new Response('', { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET' } });
  }

  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const secret = req.headers.get('x-notify-cron') || '';
  const allowed = secret.length >= 32 && (await service.rpc('notify_cron_ok', { p_secret: secret })).data === true;
  if (!allowed) return json({ error: 'Not allowed' }, 401);
  const { job } = await req.json().catch(() => ({ job: null }));
  try {
    if (job === 'push') return json(await runPush());
    if (job === 'digest') return json(await runDigest());
    if (job === 'digest_test') return json(await runDigestTest());
    return json({ error: 'Unknown job' }, 400);
  } catch (e) {
    console.error('[notify]', job, e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
