// Serves /agents and its pages (kind=page) and
// /i/<id>, /u/<id>, /c/<id>, /m/<slug>, /mi/<id>, /p/<id>, /b/<id>, /q/<id>, /ch/<slug> and /go/<slug> (see vercel.json rewrites).
// Social sites (X, Facebook, LinkedIn, iMessage, Discord...) do not run
// JavaScript, so a single-page app shows them a blank preview. This returns
// the normal app page with that item's title, description and image already in
// the <head>; people who click through get the app as usual.
import { KINDS, SITE_NAME, cleanBadge, escapeHtml, fetchRow, isValidFor, siteOrigin } from './_lib/share.js';
import { pagePreview } from './_lib/pages.js';
import { buildShareMeta } from '../src/share/cardTemplate.js';

export const config = { runtime: 'edge' };

// index.html marks its site-wide tags with these comments; we swap the whole block.
const META_BLOCK = /<!--\s*share-meta:start[\s\S]*?-->[\s\S]*?<!--\s*share-meta:end[\s\S]*?-->/;
// Fallback when there is no marked block: drop the plain <title>.
const TITLE_TAG = /<title>[\s\S]*?<\/title>/i;
const DESCRIPTION_TAG = /<meta\s+name="description"[^>]*>/i;

function metaTags({ title, description, url, image, imageAlt, type }) {
  const e = escapeHtml;
  return [
    `<title>${e(title)}</title>`,
    `<meta name="description" content="${e(description)}" />`,
    `<link rel="canonical" href="${e(url)}" />`,
    `<meta property="og:type" content="${e(type)}" />`,
    `<meta property="og:site_name" content="${e(SITE_NAME)}" />`,
    `<meta property="og:title" content="${e(title)}" />`,
    `<meta property="og:description" content="${e(description)}" />`,
    `<meta property="og:url" content="${e(url)}" />`,
    `<meta property="og:image" content="${e(image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${e(imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${e(title)}" />`,
    `<meta name="twitter:description" content="${e(description)}" />`,
    `<meta name="twitter:image" content="${e(image)}" />`,
    `<meta name="twitter:image:alt" content="${e(imageAlt)}" />`,
  ].join('\n    ');
}

// The app's page with these tags in its <head>. target: where the tiny fallback page sends people.
async function pageWithTags({ origin, tags, target, status }) {
  let html = null;
  try {
    const res = await fetch(`${origin}/index.html`, { headers: { 'x-share-fetch': '1' } });
    if (res.ok) html = await res.text();
    // A protected preview deployment answers with its login page: not our app.
    if (html && !html.includes('id="root"')) html = null;
  } catch { /* fall through to the minimal page */ }

  if (html && META_BLOCK.test(html)) {
    // Our tags include <title> and the description, so drop the page's own.
    html = html.replace(TITLE_TAG, '').replace(DESCRIPTION_TAG, '')
      .replace(META_BLOCK, () => `<!-- share-meta:start -->\n    ${tags}\n    <!-- share-meta:end -->`);
  } else if (html && /<\/head>/i.test(html)) {
    html = html.replace(TITLE_TAG, '').replace(DESCRIPTION_TAG, '').replace(/<\/head>/i, () => `    ${tags}\n  </head>`);
  } else {
    // Could not read the app shell (e.g. a password-protected preview
    // deployment): send a tiny page that still has the tags, then hop to the app
    // using its ?idea= / ?profile= / ?club= form (the /i/ path would land back here).
    html = `<!doctype html><html lang="en"><head><meta charset="UTF-8" />\n    ${tags}\n    <meta http-equiv="refresh" content="0; url=${escapeHtml(target)}" /></head><body><a href="${escapeHtml(target)}">Open on ${escapeHtml(SITE_NAME)}</a></body></html>`;
  }

  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // Cached at Vercel's edge: a viral link costs one database read per 5 minutes, not one per click.
      'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400',
    },
  });
}

export default async function handler(req) {
  const url = new URL(req.url);
  const kind = url.searchParams.get('kind');
  const id = url.searchParams.get('id') || '';
  const origin = siteOrigin(req);
  // /agents, /agents/feed...: fixed words and a fixed picture.
  if (kind === 'page') {
    const p = pagePreview(id, url.searchParams.get('idea'));
    const tags = metaTags({ title: p.title, description: p.description, url: `${origin}${p.path}`, image: `${origin}${p.image}`, imageAlt: p.imageAlt, type: 'website' });
    return pageWithTags({ origin, tags, target: p.app, status: 200 });
  }
  const spec = KINDS[kind];

  // /u/<id>?badge=<key>: "<name> earned <badge>" (only if they really have it).
  const badge = kind === 'u' ? cleanBadge(url.searchParams.get('badge')) : null;
  const row = spec && isValidFor(kind, id) ? await fetchRow(kind, id, { badge }) : null;
  const shownBadge = badge && row?.badge?.key === badge ? badge : null;
  const meta = buildShareMeta({ kind: spec?.template, data: row });
  // ?v= changes when the title changes, so X re-fetches the picture then (and only then).
  // Profiles also change picture when their pinned badges or a shared badge's tier do.
  const badgeLabel = kind === 'u' && row ? `${(Array.isArray(row.badges) ? row.badges : []).map((b) => `${b.key}${b.tier}`).join(',')}${shownBadge ? `:${shownBadge}${row.badge.tier}` : ''}` : '';
  // Polls change picture when they close and as the vote count grows (1, 2, 4, 8... votes).
  const pollLabel = kind === 'p' && row ? `:${row.status}:${row.show_results ? 1 : 0}:${Math.floor(Math.log2((Number(row.voters) || 0) + 1))}` : '';
  const label = row ? String(row.title || row.name || row.display_name || row.question || '') + (kind === 'm' ? `:${row.people}:${row.crews}` : '')
    + (kind === 'ch' ? `:${row.people}:${row.finished}` : '') + (kind === 'q' ? `:${row.answers}` : '') + badgeLabel + pollLabel : '';
  let hash = 0;
  for (let i = 0; i < label.length; i++) hash = (hash * 31 + label.charCodeAt(i)) | 0;
  const version = (hash >>> 0).toString(36);
  const tags = metaTags({
    title: meta.title,
    description: meta.description,
    url: row ? `${origin}/${kind}/${id}${shownBadge ? `?badge=${shownBadge}` : ''}` : origin,
    image: row ? `${origin}/og/${kind}/${id}.png?v=${version}${shownBadge ? `&badge=${shownBadge}` : ''}` : `${origin}/og-default.png?v=3`,
    imageAlt: meta.imageAlt || (row ? `${meta.title} on ${SITE_NAME}` : SITE_NAME),
    type: kind === 'u' ? 'profile' : 'article',
  });
  return pageWithTags({
    origin,
    tags,
    target: spec && isValidFor(kind, id) ? `${spec.app(id)}${shownBadge ? `&badge=${shownBadge}` : ''}` : '/',
    status: row || !spec ? 200 : 404,
  });
}
