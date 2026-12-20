// delete-account: a member deletes their own account.
//
// POST { confirm: 'DELETE', keep_posts: boolean }   with the member's session token.
//
// Steps: check the session, require a sign-in within the last 24 hours (so an
// old, forgotten session on a shared computer can't do it), refuse admins until
// they hand over their role, then
//   1. woi_prepare_account_deletion(): delete posts, or keep them as "Former member"
//   2. remove the member's uploaded files (avatars, idea images)
//   3. delete the sign-in; the database's cascade rules remove or unlink the rest
// Nothing about the person is kept except an anonymous count (account_deletions).
//
// Secrets: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY come with every Edge
// Function. Optional SITE_URL, ALLOWED_ORIGINS.
// Deploy: supabase functions deploy delete-account
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (name: string) => Deno.env.get(name) || '';
const service = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const siteUrl = () => (env('SITE_URL') || 'https://worldofideas.earth').replace(/\/+$/, '');
const RECENT_SIGN_IN_SECONDS = 24 * 60 * 60;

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

// When did this session last sign in? Supabase puts it in the token's "amr" list.
const lastSignIn = (token: string): number | null => {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    const times = (payload.amr || []).map((a: { timestamp?: number }) => Number(a.timestamp)).filter(Number.isFinite);
    return times.length ? Math.max(...times) : null;
  } catch {
    return null;
  }
};

Deno.serve(async (req) => {
  const headers = cors(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405, headers);

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: who, error: whoError } = await service.auth.getUser(token);
  const user = who?.user;
  if (whoError || !user) return json({ error: 'Please sign in again.' }, 401, headers);

  let body: { confirm?: string; keep_posts?: boolean } = {};
  try { body = await req.json(); } catch { /* checked below */ }
  if (body.confirm !== 'DELETE') return json({ error: 'Type DELETE to confirm.' }, 400, headers);

  const signedInAt = lastSignIn(token);
  if (!signedInAt || Date.now() / 1000 - signedInAt > RECENT_SIGN_IN_SECONDS) {
    return json({ error: 'For your safety, sign out and sign in again, then delete within 24 hours.', reauth: true }, 401, headers);
  }

  // 1. Posts, and the admin check (the database refuses admins).
  const prep = await service.rpc('woi_prepare_account_deletion', { p_user: user.id, p_keep_posts: !!body.keep_posts });
  if (prep.error) {
    const msg = /hand over/.test(prep.error.message)
      ? 'You are an admin. Make someone else an admin and remove your own admin role first.'
      : 'Your account could not be deleted. Nothing was changed. Please try again or write to support.';
    return json({ error: msg }, 409, headers);
  }

  // 2. Uploaded files. A failure here doesn't stop the deletion; the files are
  //    no longer linked from anywhere and the storage owner link is cleared.
  const files = await service.rpc('woi_account_storage_paths', { p_user: user.id });
  const byBucket = new Map<string, string[]>();
  for (const f of (files.data || []) as { bucket: string; path: string }[]) {
    byBucket.set(f.bucket, [...(byBucket.get(f.bucket) || []), f.path]);
  }
  for (const [bucket, paths] of byBucket) {
    for (let i = 0; i < paths.length; i += 100) await service.storage.from(bucket).remove(paths.slice(i, i + 100));
  }

  // 3. The sign-in itself; cascades remove or unlink everything else.
  const del = await service.auth.admin.deleteUser(user.id);
  if (del.error) {
    return json({ error: 'Your posts were handled but the sign-in could not be removed. Please try again; it is safe to repeat.' }, 500, headers);
  }
  return json({ ok: true }, 200, headers);
});
