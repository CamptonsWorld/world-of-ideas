// Turns what other sites publish into Open Work listings.
//
// Each adapter fetches one source and returns plain items:
//   { external_id, title, summary, url, org, kind, theme, category, remote,
//     city, country, lat, lng, starts_at, ends_at, paid, skills }
// The database (outside_upsert) checks every field again, strips tags, runs
// the scam scan, and drops anything without an https link back.
//
// Plain JavaScript so the Edge Function (Deno) and the Node test share it.
// Only sources an admin turned on (after checking their terms) are fetched.

const UA = 'WorldOfIdeas-OpenWork/1.0 (+https://worldofideas.earth/agents.md)';
const MAX_BYTES = 2_000_000;

const text = (v) => (v == null ? '' : String(v));
const clip = (v, n) => text(v).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const https = (u) => (/^https:\/\/[^\s/@]+\.[^\s/@]+(\/|$)/i.test(text(u).trim()) ? text(u).trim() : null);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(text(v)) ? text(v) : null);

// Fetch with a time limit and a size cap. https only.
export async function getJson(url, { headers = {}, method = 'GET', body, fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  const raw = await getText(url, { headers: { Accept: 'application/json', ...headers }, method, body, fetchImpl, timeoutMs });
  return JSON.parse(raw);
}

export async function getText(url, { headers = {}, method = 'GET', body, fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  if (!https(url)) throw new Error(`not an https address: ${url}`);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method, body, signal: ctl.signal, redirect: 'follow',
      headers: { 'User-Agent': UA, ...headers },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
    const raw = await res.text();
    if (raw.length > MAX_BYTES) throw new Error(`reply too large from ${new URL(url).host}`);
    return raw;
  } finally {
    clearTimeout(timer);
  }
}

// --- Zooniverse: people-powered research you can do from home -----------------------------
export function mapZooniverse(body) {
  const list = Array.isArray(body?.projects) ? body.projects : [];
  return list
    .filter((p) => p && p.launch_approved !== false && (p.state == null || p.state === 'live') && p.slug)
    .map((p) => ({
      external_id: text(p.id || p.slug),
      title: clip(p.display_name || p.title, 200),
      summary: clip(p.description || p.introduction, 600),
      url: `https://www.zooniverse.org/projects/${text(p.slug).replace(/^\/+/, '')}`,
      org: 'Zooniverse',
      kind: 'task',
      remote: true,
      skills: ['citizen science'],
    }));
}

export async function zooniverse(source, opts = {}) {
  const page = Math.min(source.max_items || 100, 100);
  const body = await getJson(`https://www.zooniverse.org/api/projects?launch_approved=true&page_size=${page}`, {
    ...opts, headers: { Accept: 'application/vnd.api+json; version=1', 'Content-Type': 'application/json' },
  });
  return mapZooniverse(body);
}

// --- ReliefWeb jobs (needs an approved appname; their terms limit reuse) ------------------
export function mapReliefweb(body) {
  const list = Array.isArray(body?.data) ? body.data : [];
  return list.map((row) => {
    const f = row?.fields || {};
    const first = (a) => (Array.isArray(a) && a[0] ? a[0].name || a[0].shortname : null);
    return {
      external_id: text(row.id || f.id),
      title: clip(f.title, 200),
      // Their terms: title, organization, place, closing date and a link back. No full text.
      summary: '',
      url: https(f.url_alias) || https(f.url) || (row.id ? `https://reliefweb.int/job/${row.id}` : null),
      org: clip(first(f.source), 120) || null,
      kind: 'role',
      city: clip(first(f.city), 80) || null,
      country: clip(first(f.country), 80) || null,
      ends_at: day(f.date?.closing),
      paid: true,
      skills: (Array.isArray(f.career_categories) ? f.career_categories : []).map((c) => clip(c?.name, 40)).filter(Boolean).slice(0, 4),
    };
  });
}

export async function reliefweb(source, opts = {}, env = () => '') {
  const appname = env('RELIEFWEB_APPNAME');
  if (!appname) throw new Error('RELIEFWEB_APPNAME secret is not set');
  const endpoint = source.config?.endpoint === 'training' ? 'training' : 'jobs';
  const body = await getJson(`https://api.reliefweb.int/v2/${endpoint}?appname=${encodeURIComponent(appname)}`, {
    ...opts,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      limit: Math.min(source.max_items || 100, 200),
      sort: ['date.created:desc'],
      fields: { include: ['title', 'url', 'url_alias', 'source.name', 'country.name', 'city.name', 'date.closing', 'career_categories.name'] },
    }),
  });
  return mapReliefweb(body);
}

// --- HOT Tasking Manager: remote mapping for disaster response ------------------------------
export function mapHot(body, siteBase = 'https://tasks.hotosm.org') {
  const list = Array.isArray(body?.results) ? body.results : Array.isArray(body) ? body : [];
  return list
    .filter((p) => p && (p.projectId || p.id) && (p.status == null || p.status === 'PUBLISHED'))
    .map((p) => {
      const id = p.projectId || p.id;
      return {
        external_id: text(id),
        title: clip(p.name || p.projectInfo?.name, 200),
        summary: clip(p.shortDescription || p.projectInfo?.shortDescription, 600),
        url: `${siteBase}/projects/${id}`,
        org: clip(p.organisationName || p.organisationTag, 120) || 'Humanitarian OpenStreetMap Team',
        kind: 'mission',
        theme: 'community',
        remote: true,
        skills: ['mapping'],
      };
    });
}

export async function hotTasks(source, opts = {}) {
  const base = https(source.config?.api_base);
  if (!base) throw new Error('set config.api_base to the Tasking Manager API address');
  const body = await getJson(`${base.replace(/\/+$/, '')}/projects/?projectStatuses=PUBLISHED&orderBy=priority`, opts);
  return mapHot(body, https(source.config?.site_base) || 'https://tasks.hotosm.org');
}

// --- GitHub good first issues from a chosen list of repositories ----------------------------
export function mapGithubIssues(repo, list) {
  return (Array.isArray(list) ? list : [])
    .filter((i) => i && !i.pull_request && i.state !== 'closed')
    .map((i) => ({
      external_id: `${repo}#${i.number}`,
      title: clip(i.title, 200),
      summary: clip(text(i.body).replace(/[#*_`>[\]]/g, ' '), 300),
      url: https(i.html_url),
      org: repo,
      kind: 'task',
      remote: true,
      skills: (i.labels || []).map((l) => clip(typeof l === 'string' ? l : l?.name, 40))
        .filter((l) => l && !/good first issue|help wanted/i.test(l)).slice(0, 4),
    }));
}

export async function githubIssues(source, opts = {}, env = () => '') {
  const repos = (Array.isArray(source.config?.repos) ? source.config.repos : [])
    .filter((r) => /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(text(r))).slice(0, 30);
  if (!repos.length) return [];
  const token = env('GITHUB_TOKEN');
  const headers = { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const out = [];
  for (const repo of repos) {
    const list = await getJson(`https://api.github.com/repos/${repo}/issues?state=open&per_page=20&labels=${encodeURIComponent('good first issue')}`, { ...opts, headers });
    out.push(...mapGithubIssues(repo, list));
  }
  return out;
}

// --- Open Work feed: our own JSON format, for partners (docs/OPEN_WORK.md) ------------------
export function mapOpenWorkFeed(body, feedUrl = '') {
  const items = Array.isArray(body?.items) ? body.items : [];
  const host = (() => { try { return new URL(feedUrl).host; } catch { return 'feed'; } })();
  const org = clip(body?.org || body?.name, 120) || null;
  return items.map((i) => ({
    external_id: `${host}:${clip(i?.id, 160)}`,
    title: clip(i?.title, 200),
    summary: clip(i?.summary, 600),
    url: https(i?.url),
    org: clip(i?.org, 120) || org,
    kind: text(i?.kind) || null,
    theme: text(i?.theme) || null,
    category: text(i?.category) || null,
    remote: typeof i?.remote === 'boolean' ? i.remote : undefined,
    city: clip(i?.city, 80) || null,
    country: clip(i?.country, 80) || null,
    lat: num(i?.lat),
    lng: num(i?.lng),
    starts_at: day(i?.starts_at),
    ends_at: day(i?.ends_at),
    paid: i?.paid === true,
    skills: (Array.isArray(i?.skills) ? i.skills : []).map((s) => clip(s, 40)).filter(Boolean).slice(0, 8),
  })).filter((i) => i.external_id.length > host.length + 1);
}

// --- RSS 2.0 and Atom ----------------------------------------------------------------------
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  if (!m) return '';
  return m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
};

export function mapRss(xml, feedUrl = '') {
  const host = (() => { try { return new URL(feedUrl).host; } catch { return 'feed'; } })();
  const org = clip(tag(xml.split(/<(?:item|entry)[\s>]/i)[0] || '', 'title'), 120) || host;
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];
  return blocks.map((b) => {
    const atomLink = (b.match(/<link[^>]*?href=["']([^"']+)["'][^>]*>/i) || [])[1];
    const link = https(tag(b, 'link')) || https(atomLink);
    const id = clip(tag(b, 'guid') || tag(b, 'id') || link, 160);
    return {
      external_id: `${host}:${id}`,
      title: clip(tag(b, 'title'), 200),
      summary: clip(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content'), 600),
      url: link,
      org,
    };
  }).filter((i) => i.url && i.title);
}

async function eachUrl(source, opts, load) {
  const urls = (Array.isArray(source.config?.urls) ? source.config.urls : []).map(https).filter(Boolean).slice(0, 20);
  const out = [];
  for (const u of urls) out.push(...(await load(u)));
  return out;
}

export const openWorkFeed = (source, opts = {}) => eachUrl(source, opts, async (u) => mapOpenWorkFeed(await getJson(u, opts), u));
export const rss = (source, opts = {}) => eachUrl(source, opts, async (u) =>
  mapRss(await getText(u, { ...opts, headers: { Accept: 'application/rss+xml, application/atom+xml, text/xml' } }), u));

export const ADAPTERS = {
  zooniverse,
  reliefweb,
  hot_tasks: hotTasks,
  github_issues: githubIssues,
  open_work_feed: openWorkFeed,
  rss,
};
