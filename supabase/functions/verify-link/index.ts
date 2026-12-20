// verify-link: checks that a profile link or a piece of work really belongs
// to the member who listed it, then records the answer.
//
// POST { target: 'link' | 'work', id }   with the member's session token.
//
// How a page proves it's yours (any one is enough):
//   * GitHub repo        you're a contributor (GitHub API), when you signed in with GitHub
//   * GitHub account     your bio, website field or profile README links back
//   * Bluesky / Mastodon your bio or profile fields link back
//   * any https page     the page links back to your World of Ideas profile,
//                        or shows your proof code (woi-xxxxxxxxxx) anywhere
//   * your own domain    a DNS TXT record on it holds your proof code
// LinkedIn, X, Instagram, TikTok and Facebook block automatic checks; the app
// tells people so instead of calling this.
//
// Safety: https only, no IP addresses or internal names, at most 3 redirects
// (each one checked again), 7 second timeout, first 600 KB of a page only.
// 20 checks an hour per member. Nothing from the page is stored except a
// one-line note of what was found.
//
// Secrets: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY come with every Edge
// Function. Optional: GITHUB_TOKEN (any read-only token) lifts GitHub's limit
// of 60 checks an hour, SITE_URL (defaults to https://worldofideas.earth).
import { createClient } from 'npm:@supabase/supabase-js@2';

type Target = 'link' | 'work';
type Verdict = { ok: boolean; method?: string; detail: string; recorded?: boolean; reason?: string };

const env = (name: string) => Deno.env.get(name) || '';
const service = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const siteUrl = () => (env('SITE_URL') || 'https://worldofideas.earth').replace(/\/+$/, '');
const SITE_HOSTS = ['worldofideas.earth', 'world-of-ideas.vercel.app'];
const UA = 'WorldOfIdeasLinkCheck/1.0 (+https://worldofideas.earth/agents.md)';
const HOURLY_LIMIT = 20;
const NO_AUTO_CHECK = new Set(['linkedin', 'x', 'instagram', 'tiktok', 'facebook', 'threads']);

const cors = (origin: string | null) => {
  const allowed = [siteUrl(), 'http://localhost:5173', 'http://localhost:4173',
    ...env('ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean)];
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

// The same code as public.woi_proof_code() in the database.
const proofCode = async (userId: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`woi-proof:${userId}`));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `woi-${hex.slice(0, 10)}`;
};

// ---------------------------------------------------------------------------
// Fetching other people's pages carefully
// ---------------------------------------------------------------------------
const BLOCKED_NAME = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa)$/i;
const IP_LIKE = /^(\d{1,3}\.){3}\d{1,3}$|^\[?[0-9a-f]*:[0-9a-f:.]*\]?$/i;

const checkUrl = (raw: string) => {
  const u = new URL(raw);
  if (u.protocol !== 'https:') throw new Error('only https pages can be checked');
  if (u.username || u.password) throw new Error('links with a user name can\'t be checked');
  if (u.port && u.port !== '443') throw new Error('only the normal https port can be checked');
  if (!u.hostname.includes('.') || BLOCKED_NAME.test(u.hostname) || IP_LIKE.test(u.hostname)) {
    throw new Error('that address can\'t be checked');
  }
  return u;
};

const safeFetch = async (raw: string, accept = 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5', headers: Record<string, string> = {}) => {
  let current = raw;
  for (let hop = 0; hop < 4; hop++) {
    const u = checkUrl(current);
    const res = await fetch(u, {
      redirect: 'manual',
      signal: AbortSignal.timeout(7000),
      headers: { 'user-agent': UA, accept, ...headers },
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const next = res.headers.get('location');
      await res.body?.cancel();
      if (!next) throw new Error('the page redirected nowhere');
      current = new URL(next, u).toString();
      continue;
    }
    return { res, url: current };
  }
  throw new Error('too many redirects');
};

const readText = async (res: Response, max = 600_000) => {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(Math.min(size, max));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, Math.max(0, Math.min(c.length, all.length - at)));
    all.set(part, at);
    at += part.length;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(all);
};

const fetchText = async (url: string, accept?: string, headers?: Record<string, string>) => {
  try {
    const { res } = await safeFetch(url, accept, headers);
    if (!res.ok) { await res.body?.cancel(); return null; }
    return await readText(res);
  } catch {
    return null;
  }
};

const fetchJson = async (url: string, headers?: Record<string, string>) => {
  const text = await fetchText(url, 'application/json', headers);
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
};

// ---------------------------------------------------------------------------
// What counts as "links back"
// ---------------------------------------------------------------------------
type Who = { id: string; handle: string | null; code: string; github: string | null };

const mentions = (text: string | null | undefined, who: Who) => {
  if (!text) return null;
  const t = text.toLowerCase().replace(/&amp;/g, '&');
  if (t.includes(who.code)) return 'shows your proof code';
  const id = who.id.toLowerCase();
  for (const host of SITE_HOSTS) {
    if (t.includes(`${host}/u/${id}`) || t.includes(`${host}/profile/${id}`) || t.includes(`${host}/?profile=${id}`)) {
      return 'links back to your profile';
    }
    if (who.handle && new RegExp(`${host.replace(/\./g, '\\.')}/u/@?${who.handle}(?![a-z0-9_])`).test(t)) {
      return 'links back to your profile';
    }
  }
  return null;
};

const kindOf = (url: string) => {
  const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'github.com') return 'github';
  if (host === 'bsky.app') return 'bluesky';
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com') || host === 'lnkd.in') return 'linkedin';
  if (host === 'x.com' || host === 'twitter.com') return 'x';
  if (host === 'instagram.com') return 'instagram';
  if (host === 'tiktok.com') return 'tiktok';
  if (host === 'facebook.com' || host === 'fb.com' || host === 'm.facebook.com') return 'facebook';
  if (host === 'threads.net' || host === 'threads.com') return 'threads';
  if (/^\/@[A-Za-z0-9_.]+\/?$/.test(new URL(url).pathname)) return 'mastodon';
  return 'website';
};

const githubHeaders = () => {
  const token = env('GITHUB_TOKEN');
  return { 'x-github-api-version': '2022-11-28', ...(token ? { authorization: `Bearer ${token}` } : {}) };
};

const checkGithub = async (url: string, who: Who, target: Target): Promise<Verdict | null> => {
  const m = new URL(url).pathname.match(/^\/([A-Za-z0-9-]{1,39})(?:\/([A-Za-z0-9_.-]{1,100}))?/);
  if (!m) return null;
  const [, owner, repo] = m;
  if (repo && repo !== '' && !['tab', 'repositories'].includes(repo)) {
    if (who.github && target === 'work') {
      const people = await fetchJson(`https://api.github.com/repos/${owner}/${repo}/contributors?per_page=100`, githubHeaders());
      if (Array.isArray(people) && people.some((p) => String(p?.login || '').toLowerCase() === who.github)) {
        return { ok: true, method: 'github_contributor', detail: `@${who.github} is a contributor on GitHub` };
      }
    }
    const readme = await fetchText(`https://raw.githubusercontent.com/${owner}/${repo}/HEAD/README.md`, 'text/plain');
    const found = mentions(readme, who);
    if (found) return { ok: true, method: 'link_back', detail: `The README ${found}` };
    return null;
  }
  const user = await fetchJson(`https://api.github.com/users/${owner}`, githubHeaders());
  const found = mentions([user?.bio, user?.blog].filter(Boolean).join(' '), who)
    || mentions(await fetchText(`https://raw.githubusercontent.com/${owner}/${owner}/HEAD/README.md`, 'text/plain'), who);
  if (found) return { ok: true, method: 'link_back', detail: `The GitHub profile ${found}` };
  return null;
};

const checkBluesky = async (url: string, who: Who): Promise<Verdict | null> => {
  const actor = new URL(url).pathname.match(/^\/profile\/([^/?#]+)/)?.[1];
  if (!actor) return null;
  const p = await fetchJson(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(actor)}`);
  const found = mentions(p?.description, who);
  return found ? { ok: true, method: 'link_back', detail: `The Bluesky bio ${found}` } : null;
};

const checkMastodon = async (url: string, who: Who): Promise<Verdict | null> => {
  const u = new URL(url);
  const acct = u.pathname.replace(/^\/@/, '').replace(/\/$/, '');
  const p = await fetchJson(`https://${u.host}/api/v1/accounts/lookup?acct=${encodeURIComponent(acct)}`);
  if (!p) return null;
  const fields = Array.isArray(p.fields) ? p.fields.map((f: { value?: string }) => f?.value || '').join(' ') : '';
  const found = mentions(`${p.note || ''} ${fields}`, who);
  return found ? { ok: true, method: 'link_back', detail: `The profile ${found}` } : null;
};

const checkPage = async (url: string, who: Who): Promise<Verdict | null> => {
  const html = await fetchText(url);
  const found = mentions(html, who);
  return found ? { ok: true, method: 'link_back', detail: `The page ${found}` } : null;
};

// TXT records on the site's own domain (or _worldofideas.<domain>).
const checkDns = async (url: string, who: Who): Promise<Verdict | null> => {
  const host = new URL(url).hostname.replace(/^www\./, '');
  for (const name of [host, `_worldofideas.${host}`]) {
    const res = await fetchJson(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=TXT`, { accept: 'application/dns-json' });
    const answers: string[] = Array.isArray(res?.Answer) ? res.Answer.map((a: { data?: string }) => String(a?.data || '')) : [];
    if (answers.some((a) => a.toLowerCase().includes(who.code))) {
      return { ok: true, method: 'dns', detail: `${name} has a DNS record with your proof code` };
    }
  }
  return null;
};

const verify = async (url: string, who: Who, target: Target): Promise<Verdict> => {
  const kind = kindOf(url);
  if (NO_AUTO_CHECK.has(kind)) {
    return { ok: false, reason: 'blocked_site', detail: 'This site blocks automatic checks, so it stays listed without proof for now.' };
  }
  let verdict: Verdict | null = null;
  if (kind === 'github') verdict = await checkGithub(url, who, target);
  else if (kind === 'bluesky') verdict = await checkBluesky(url, who);
  else if (kind === 'mastodon') verdict = await checkMastodon(url, who);
  if (!verdict && kind !== 'github' && kind !== 'bluesky') verdict = await checkPage(url, who);
  if (!verdict && kind === 'website') verdict = await checkDns(url, who);
  return verdict || {
    ok: false,
    reason: 'not_found',
    detail: `We couldn't find a link back or your code (${who.code}) there yet.`,
  };
};

// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  const headers = cors(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405, headers);
  try {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: auth } = await service.auth.getUser(jwt);
    const user = auth?.user;
    if (!user) return json({ error: 'Sign in first.' }, 401, headers);

    const body = await req.json().catch(() => ({}));
    const target = body?.target === 'work' ? 'work' : body?.target === 'link' ? 'link' : null;
    const id = String(body?.id || '');
    if (!target || !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Say which link or work to check.' }, 400, headers);

    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await service.from('proof_checks').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).gte('created_at', since);
    if ((count || 0) >= HOURLY_LIMIT) {
      return json({ error: `That's ${HOURLY_LIMIT} checks this hour. Try again a little later.` }, 429, headers);
    }

    const table = target === 'link' ? 'profile_links' : 'portfolio_items';
    const { data: row } = await service.from(table).select('id, user_id, url').eq('id', id).maybeSingle();
    if (!row || row.user_id !== user.id) return json({ error: 'That isn\'t yours to check.' }, 404, headers);
    if (!row.url) return json({ error: 'Add a link first.' }, 400, headers);

    const { data: profile } = await service.from('profiles').select('handle, is_banned').eq('id', user.id).maybeSingle();
    if (profile?.is_banned) return json({ error: 'This account is banned.' }, 403, headers);
    const githubIdentity = (user.identities || []).find((i) => i.provider === 'github');
    const github = String(githubIdentity?.identity_data?.user_name || githubIdentity?.identity_data?.preferred_username || '').toLowerCase() || null;
    const who: Who = { id: user.id, handle: profile?.handle || null, code: await proofCode(user.id), github };

    const verdict = await verify(row.url, who, target);
    if (verdict.ok || verdict.reason === 'not_found') {
      const { error } = await service.rpc('woi_record_proof', {
        p_target: target, p_id: id, p_ok: verdict.ok,
        p_method: verdict.method || 'link_back', p_detail: verdict.detail,
      });
      if (error) throw error;
      verdict.recorded = true;
    } else {
      await service.from('proof_checks').insert({ user_id: user.id, target, target_id: id, ok: null, method: null, detail: verdict.detail });
    }
    return json({ ...verdict, code: who.code }, 200, headers);
  } catch (err) {
    console.error('verify-link failed', err);
    return json({ error: 'The check failed. Try again in a minute.' }, 500, headers);
  }
});
