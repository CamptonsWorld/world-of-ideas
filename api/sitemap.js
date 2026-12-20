// Serves /sitemap.xml (see vercel.json rewrites and public/robots.txt).
// Reads with the anon key, the same access an anonymous visitor has, so
// row-level security decides what can be listed; a table that can't be read
// (or a missing database setting) just leaves its part out.
import { LIMITS, sitemapEntries, sitemapXml } from './_lib/sitemap.js';
import { siteOrigin } from './_lib/share.js';

export const config = { runtime: 'edge' };

const env = (name) => (typeof process !== 'undefined' && process.env ? process.env[name] : undefined);

async function read(base, key, path) {
  if (!base || !key) return [];
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/rest/v1/${path}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export default async function handler(req) {
  const base = env('SUPABASE_URL') || env('VITE_SUPABASE_URL');
  const key = env('SUPABASE_ANON_KEY') || env('VITE_SUPABASE_ANON_KEY');
  const flags = await read(base, key, 'feature_flags?select=key,state');
  const on = new Set(flags.filter((f) => f.state === 'on').map((f) => f.key));
  const [ideas, clubs, wiki, threads] = await Promise.all([
    read(base, key, `ideas?select=id,created_at,is_seed&is_seed=eq.false&order=created_at.desc&limit=${LIMITS.ideas}`),
    read(base, key, `groups?select=id,created_at,is_seed,is_public&is_seed=eq.false&is_public=eq.true&order=created_at.desc&limit=${LIMITS.clubs}`),
    on.has('wiki') ? read(base, key, `wiki_pages?select=slug,updated_at,status,is_seed&status=eq.published&is_seed=eq.false&order=updated_at.desc&limit=${LIMITS.wiki}`) : [],
    on.has('forum') ? read(base, key, `discussions?select=id,created_at,last_activity_at,is_seed,held_at&is_seed=eq.false&held_at=is.null&order=last_activity_at.desc&limit=${LIMITS.threads}`) : [],
  ]);
  const xml = sitemapXml(sitemapEntries({ origin: siteOrigin(req), flags, ideas, clubs, wiki, threads }));
  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
