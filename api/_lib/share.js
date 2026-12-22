// Shared helpers for the link-preview endpoints (api/share.js and api/og.js).
// These run on Vercel's edge runtime: no Node APIs, no window/document.

export { SITE_NAME } from '../../src/share/cardTemplate.js';
import { getFlagshipMission } from '../../src/data/flagshipMissions.js';
import { getChallenge } from '../../src/data/challenges.js';
import { getCoreCampaign } from '../../src/data/coreCampaigns.js';

// kind in the URL -> table, columns to read, and the in-app link
export const KINDS = {
  i: { table: 'ideas', template: 'idea', app: (id) => `/?idea=${id}`,
       cols: 'id,title,description,category,tags,author_name,author_avatar,title_image,thumbnail_url,votes,base_votes,comment_count,forks,city' },
  u: { table: 'profiles', template: 'profile', app: (id) => `/?profile=${id}`,
       cols: 'id,display_name,username,avatar_url,border_color,bio,job,location,followers_count,influence,submissions' },
  c: { table: 'groups', template: 'club', app: (id) => `/?club=${id}`,
       cols: 'id,name,description,badge,category,color,banner_url,is_public' },
  // Flagship missions are words in src/data/flagshipMissions.js plus live totals.
  m: { template: 'flagship', app: (id) => `/?flagship=${id}` },
  // Polls and bills come from card functions that decide what a preview may
  // show (a poll's results stay hidden on its card until they are public).
  p: { rpc: 'get_poll_card', arg: 'p_poll', template: 'poll', app: (id) => `/?page=polls&poll=${id}` },
  b: { rpc: 'get_bill_card', arg: 'p_bill', template: 'bill', app: (id) => `/?page=bills&bill=${id}` },
  // The daily question (daily_question_card: the question, never the results).
  q: { template: 'question', app: (id) => `/?question=${id}` },
  // Missions (one real thing to go and do). Only listed ones get a card.
  mi: { table: 'missions', template: 'mission', app: (id) => `/?mission=${id}`,
        cols: 'id,title,description,kind,category,effort,is_remote,city,place_name,deadline,status,is_seed' },
  // Challenges are words in src/data/challenges.js plus live totals.
  ch: { template: 'challenge', app: (id) => `/?challenge=${id}` },
  // Core campaigns are words in src/data/coreCampaigns.js plus how many towns take part.
  go: { template: 'core', app: (id) => `/?page=causes&core=${id}` },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isValidId = (id) => typeof id === 'string' && UUID.test(id);
const SLUG = /^[a-z0-9-]{3,40}$/;
// Ideas, profiles, clubs and questions use uuids; flagship missions, challenges and core campaigns use their slug.
export const isValidFor = (kind, id) => {
  if (kind === 'm') return typeof id === 'string' && SLUG.test(id) && !!getFlagshipMission(id);
  if (kind === 'ch') return typeof id === 'string' && SLUG.test(id) && !!getChallenge(id);
  if (kind === 'go') return typeof id === 'string' && SLUG.test(id) && !!getCoreCampaign(id);
  return isValidId(id);
};

const env = (name) => (typeof process !== 'undefined' && process.env ? process.env[name] : undefined);

export const siteOrigin = (req) => {
  const configured = env('SITE_URL') || env('VITE_SITE_URL');
  if (configured) return configured.replace(/\/+$/, '');
  const url = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') || url.host;
  const proto = req.headers.get('x-forwarded-proto') || url.protocol.replace(':', '');
  return `${proto}://${host}`;
};

// Badge keys in ?badge= (see badge_catalog in the profile showcase migration).
export const cleanBadge = (value) => (/^[a-z0-9_]{2,40}$/.test(String(value || '')) ? String(value) : null);

// Profiles come from get_profile_card(): pinned badges, Trust level, featured
// work and (for ?badge=) one badge they earned. Falls back to the plain row
// until that migration has run.
async function fetchProfileCard(base, key, id, badge) {
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/rest/v1/rpc/get_profile_card`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_user_id: id, p_badge: badge || null }),
    });
    if (!res.ok) return undefined;
    const card = await res.json();
    return card && typeof card === 'object' ? card : null;
  } catch {
    return undefined;
  }
}

async function fetchCard(base, key, spec, id) {
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/rest/v1/rpc/${spec.rpc}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ [spec.arg]: id }),
    });
    if (!res.ok) return null;
    const card = await res.json();
    return card && typeof card === 'object' && card.id ? card : null;
  } catch {
    return null;
  }
}

// Reads one public row with the anon key, the same access an anonymous
// visitor has, so row-level security decides what a preview may show.
export async function fetchRow(kind, id, { badge = null } = {}) {
  const spec = KINDS[kind];
  const base = env('SUPABASE_URL') || env('VITE_SUPABASE_URL');
  const key = env('SUPABASE_ANON_KEY') || env('VITE_SUPABASE_ANON_KEY');
  if (kind === 'm') return fetchFlagship(base, key, id);
  if (kind === 'ch') return fetchChallenge(base, key, id);
  if (kind === 'go') return fetchCore(base, key, id);
  if (kind === 'q') return isValidId(id) && base && key ? rpc(base, key, 'daily_question_card', { p_id: id }) : null;
  if (!spec || !isValidId(id) || !base || !key) return null;
  if (kind === 'u') {
    const card = await fetchProfileCard(base, key, id, cleanBadge(badge));
    if (card !== undefined) return card;
  }
  if (spec.rpc) return fetchCard(base, key, spec, id);
  const url = `${base.replace(/\/+$/, '')}/rest/v1/${spec.table}?id=eq.${id}&select=${spec.cols}&limit=1`;
  try {
    const res = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' } });
    if (!res.ok) return null;
    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return null;
    if (kind === 'c' && row.is_public === false) return null;
    if (kind === 'mi' && !['open', 'full', 'done'].includes(row.status)) return null;
    if (kind === 'i') row.votes = ideaVotes(row);  // demo ideas keep a starting count in base_votes
    if (kind === 'c') row.member_count = await countRows(base, key, `group_members?group_id=eq.${id}`);
    return row;
  } catch {
    return null;
  }
}

// A flagship mission card: the words from the data file, plus real totals when
// the database answers (the card still works without them).
async function fetchFlagship(base, key, slug) {
  const f = isValidFor('m', slug) ? getFlagshipMission(slug) : null;
  if (!f) return null;
  const row = { ...f, people: 0, crews: 0, cities: 0 };
  if (!base || !key) return row;
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/rest/v1/rpc/flagship_overview`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: slug }),
    });
    if (res.ok) {
      const [o] = await res.json();
      if (o?.real) Object.assign(row, { people: o.real.people, crews: o.real.crews, cities: o.real.cities, states: o.real.states || 0 });
    }
  } catch { /* words only */ }
  return row;
}

async function rpc(base, key, name, args) {
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {}),
    });
    if (!res.ok) return null;
    const out = await res.json();
    return out && typeof out === 'object' ? out : null;
  } catch {
    return null;
  }
}

// A challenge card: the words from the data file, plus real totals when the
// database answers (the card still works without them).
async function fetchChallenge(base, key, slug) {
  const c = isValidFor('ch', slug) ? getChallenge(slug) : null;
  if (!c) return null;
  const row = { ...c, people: 0, finished: 0 };
  if (!base || !key) return row;
  const all = await rpc(base, key, 'challenge_overview', {});
  const o = Array.isArray(all) ? all.find((x) => x?.slug === slug) : null;
  if (o?.real) Object.assign(row, { people: Number(o.real.people) || 0, finished: Number(o.real.finished) || 0 });
  return row;
}

// A core campaign card: the words, plus the towns taking part when the database answers.
async function fetchCore(base, key, slug) {
  const c = isValidFor('go', slug) ? getCoreCampaign(slug) : null;
  if (!c) return null;
  const all = base && key ? await rpc(base, key, 'core_campaigns', {}) : null;
  const o = Array.isArray(all) ? all.find((x) => x?.core_slug === slug) : null;
  return { ...c, towns: Array.isArray(o?.towns) ? o.towns.length : 0 };
}

async function countRows(base, key, path) {
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/rest/v1/${path}&select=group_id`, {
      method: 'HEAD',
      headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact', Range: '0-0' },
    });
    const total = Number((res.headers.get('content-range') || '').split('/')[1]);
    return Number.isFinite(total) ? total : undefined;
  } catch {
    return undefined;
  }
}

const stripTags = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/[#*_`>~]/g, '').replace(/\s+/g, ' ').trim();
export const clip = (s, n) => {
  const t = stripTags(s);
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

export const escapeHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const ideaVotes = (row) => Number(row?.votes || 0) + Number(row?.base_votes || 0);
