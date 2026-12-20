// marketing-post: sends the founder's approved X posts and gathers replies.
//
// POST { job: 'publish' }  approved X posts whose time has come (every 10 min)
// POST { job: 'gather' }   replies and mentions of our X account (every 30 min)
// Called by pg_cron (header x-founder-ai-cron) or by an admin ("Post now").
//
// Rules this file keeps:
//   * It only sends posts the founder approved, word for word
//     (marketing_due_posts checks review = 'approved' and auto_post).
//   * It posts from the founder's own X account, through X's official API.
//   * Reddit is never posted here: Reddit's API needs its approval and labels
//     app accounts, so Reddit posts are one tap by the founder.
//
// Secrets: X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET (the
// founder's own app keys, from console.x.com, with read and write access) and
// FOUNDER_AI_CRON_SECRET. Without the X keys both jobs do nothing.
//
// X bills per call (pay per use). As of 2026-12-20: about $0.20 a post that
// has a link, and $0.001 for each reply or mention read from our own account.
import { createClient } from 'npm:@supabase/supabase-js@2';

type Json = Record<string, unknown>;
class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const env = (name: string) => Deno.env.get(name) || '';
const service = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const siteUrl = () => (env('SITE_URL') || 'https://worldofideas.earth').replace(/\/+$/, '');
const X_API = 'https://api.x.com/2';

const cors = (origin: string | null) => {
  const allowed = [siteUrl(), 'http://localhost:5173', 'http://localhost:4173'];
  const ok = origin && (allowed.includes(origin) || /^https:\/\/world-of-ideas[a-z0-9-]*\.vercel\.app$/.test(origin));
  return {
    'Access-Control-Allow-Origin': ok ? origin! : siteUrl(),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
};
const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

// ---------------------------------------------------------------------------
// OAuth 1.0a request signing (user context), as X's API needs for posting.
// ---------------------------------------------------------------------------
const pct = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

const xKeys = () => {
  const k = { key: env('X_API_KEY'), secret: env('X_API_SECRET'), token: env('X_ACCESS_TOKEN'), tokenSecret: env('X_ACCESS_TOKEN_SECRET') };
  return k.key && k.secret && k.token && k.tokenSecret ? k : null;
};

async function xFetch(method: 'GET' | 'POST', url: string, body?: Json) {
  const k = xKeys();
  if (!k) throw new HttpError(503, 'X is not connected. Add the four X_ keys in Supabase, Edge Functions, Secrets.');
  const u = new URL(url);
  const oauth: Record<string, string> = {
    oauth_consumer_key: k.key,
    oauth_nonce: crypto.randomUUID().replaceAll('-', ''),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: k.token,
    oauth_version: '1.0',
  };
  // A JSON body is not signed; query parameters are.
  const params = [...Object.entries(oauth), ...u.searchParams.entries()]
    .map(([a, b]) => [pct(a), pct(b)]).sort(([a1, b1], [a2, b2]) => a1 === a2 ? (b1 < b2 ? -1 : 1) : (a1 < a2 ? -1 : 1))
    .map(([a, b]) => `${a}=${b}`).join('&');
  const base = [method, pct(`${u.origin}${u.pathname}`), pct(params)].join('&');
  const cryptoKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(`${pct(k.secret)}&${pct(k.tokenSecret)}`),
    { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(base)));
  oauth.oauth_signature = btoa(String.fromCharCode(...sig));
  const header = 'OAuth ' + Object.entries(oauth).map(([a, b]) => `${pct(a)}="${pct(b)}"`).join(', ');
  const res = await fetch(url, {
    method,
    headers: { Authorization: header, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (data as Json)?.detail || (data as Json)?.title || `HTTP ${res.status}`;
    throw new Error(`X said: ${String(detail).slice(0, 200)}`);
  }
  return data as Json;
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------
async function publish() {
  if (!xKeys()) return { skipped: 'X is not connected' };
  const { data: due, error } = await service.rpc('marketing_due_posts');
  if (error) throw error;
  let sent = 0;
  for (const p of (due || []) as Json[]) {
    const link = String(p.idea_link || '');
    const body = String(p.body || '').trim();
    const text = link && !body.includes(link) ? `${body}\n\n${link}` : body;
    try {
      const out = await xFetch('POST', `${X_API}/tweets`, { text });
      const id = String(((out.data as Json) || {}).id || '');
      if (!/^[0-9]+$/.test(id)) throw new Error('X did not return a post id');
      await service.rpc('marketing_mark_posted', { p_id: p.id, p_external_id: id, p_error: null });
      sent++;
    } catch (e) {
      // Recorded on the post (and the founder is told); it is not retried until he looks.
      await service.rpc('marketing_mark_posted', { p_id: p.id, p_external_id: null, p_error: (e as Error).message });
    }
  }
  return { sent };
}

async function gather() {
  if (!xKeys()) return { skipped: 'X is not connected' };
  const { data: w, error } = await service.rpc('marketing_watch_list');
  if (error) throw error;
  const watch = w as { since_id: string | null; user_id: string | null; posts: { id: string; external_id: string }[] };
  let userId = watch.user_id;
  if (!userId) {
    const me = await xFetch('GET', `${X_API}/users/me`);
    userId = String(((me.data as Json) || {}).id || '');
    if (!/^[0-9]+$/.test(userId)) throw new Error('X did not return our account id');
    await service.rpc('marketing_set_x_user', { p_id: userId });
  }
  const byConversation = new Map(watch.posts.map((p) => [p.external_id, p.id]));
  const url = new URL(`${X_API}/users/${userId}/mentions`);
  url.searchParams.set('max_results', '100');
  url.searchParams.set('tweet.fields', 'conversation_id,created_at,author_id');
  url.searchParams.set('expansions', 'author_id');
  url.searchParams.set('user.fields', 'username');
  if (watch.since_id) url.searchParams.set('since_id', watch.since_id);
  else url.searchParams.set('start_time', new Date(Date.now() - 7 * 86400e3).toISOString());
  const out = await xFetch('GET', url.toString());
  const users = new Map((((out.includes as Json)?.users as Json[]) || []).map((u) => [String(u.id), String(u.username)]));
  const rows = ((out.data as Json[]) || []).map((t) => {
    const who = users.get(String(t.author_id)) || '';
    return {
      source_id: String(t.id),
      item_id: byConversation.get(String(t.conversation_id)) ?? null,
      author: who ? `@${who}` : '',
      body: String(t.text || ''),
      url: who ? `https://x.com/${who}/status/${t.id}` : null,
      written_at: t.created_at ?? null,
    };
  });
  const newest = String(((out.meta as Json) || {}).newest_id || '') || null;
  const { data: n, error: e2 } = await service.rpc('marketing_save_comments', { p_item: null, p_rows: rows, p_since_id: newest });
  if (e2) throw e2;
  return { gathered: n };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
const safeEqual = (a: string, b: string) => {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

Deno.serve(async (req) => {
  const headers = cors(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405, headers);
  try {
    const body = await req.json().catch(() => ({})) as Json;
    const job = String(body.job || '');
    if (job !== 'publish' && job !== 'gather') throw new HttpError(400, 'Unknown job.');
    const fromCron = safeEqual(req.headers.get('x-founder-ai-cron') || '', env('FOUNDER_AI_CRON_SECRET'));
    if (!fromCron) {
      const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
      const { data: auth } = await service.auth.getUser(jwt);
      if (!auth?.user) throw new HttpError(401, 'Please log in first.');
      const { data: profile } = await service.from('profiles').select('role, is_banned').eq('id', auth.user.id).maybeSingle();
      if (!profile || profile.is_banned || profile.role !== 'admin') throw new HttpError(403, 'Founder home is for admins.');
    }
    return json(job === 'publish' ? await publish() : await gather(), 200, headers);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status, headers);
    console.error('marketing-post failed', err);
    return json({ error: (err as Error).message?.startsWith('X said') ? (err as Error).message : 'Something went wrong on our side.' }, 500, headers);
  }
});
