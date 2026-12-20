// Vercel Routing Middleware: keeps the staff screens' code off the public site.
//
// The build puts the founder dashboard and admin tools in /admin-assets (see
// vite.config.js). Before Vercel serves any file there, this checks the staff
// pass cookie that src/utils/staffPass.js sets: it must be a valid Supabase
// sign-in token for an admin or moderator who isn't banned. Everyone else gets
// a plain 404, as if the files didn't exist. Runs before Vercel's cache, so a
// cached copy is never handed to someone this would turn away.
//
// This only hides code. The database checks every staff read and write itself.

export const config = { matcher: ['/admin-assets/:path*'] };

const COOKIE = 'woi_staff';
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const TIMEOUT_MS = 5000;
const REMEMBER_MS = 60 * 1000;

// Tokens already checked by this instance, so loading several files costs one lookup.
const remembered = new Map();

const env = (name) => (typeof process !== 'undefined' && process.env ? process.env[name] : undefined);

const reply = (status, text) => new Response(text, {
  status,
  headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
});
const notFound = () => reply(404, 'Not found');
const unavailable = () => reply(503, 'Staff tools are unavailable right now. Try again in a minute.');

export function readCookie(header, name) {
  if (!header) return null;
  for (const part of header.split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    if (part.slice(0, at).trim() !== name) continue;
    try { return decodeURIComponent(part.slice(at + 1).trim()); } catch { return null; }
  }
  return null;
}

async function isStaff(base, key, token) {
  const headers = { apikey: key, Authorization: `Bearer ${token}`, Accept: 'application/json' };
  const who = await fetch(`${base}/auth/v1/user`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (who.status === 401 || who.status === 403) return false;
  if (!who.ok) throw new Error(`auth ${who.status}`);
  const user = await who.json();
  if (!user || typeof user.id !== 'string') return false;
  const check = await fetch(`${base}/rest/v1/rpc/woi_is_admin_or_moderator`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_user_id: user.id }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!check.ok) throw new Error(`role ${check.status}`);
  return (await check.json()) === true;
}

export default async function middleware(request) {
  const token = readCookie(request.headers.get('cookie'), COOKIE);
  if (!token || token.length > 8192 || !JWT.test(token)) return notFound();

  const base = String(env('SUPABASE_URL') || env('VITE_SUPABASE_URL') || '').replace(/\/+$/, '');
  const key = env('SUPABASE_ANON_KEY') || env('VITE_SUPABASE_ANON_KEY');
  if (!base || !key) return unavailable();

  const now = Date.now();
  const seen = remembered.get(token);
  if (seen && seen > now) return undefined;

  try {
    if (!(await isStaff(base, key, token))) return notFound();
  } catch {
    return unavailable();
  }
  if (remembered.size > 500) remembered.clear();
  remembered.set(token, now + REMEMBER_MS);
  return undefined; // let the file through
}
