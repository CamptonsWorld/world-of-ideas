// The weekly digest email: HTML (tables and inline styles, so it looks right in
// Gmail, Outlook and Apple Mail) plus a plain-text copy. Plain JavaScript so it
// runs in the notify Edge Function (Deno) and in Node for tests and previews.
//
// Everything a member wrote (names, titles, club names) is escaped, and every
// link is built from the site address plus an in-site path, so a crafted title
// or link can't add markup or point somewhere else.

const C = {
  canvas: '#f5f1e6', surface: '#ffffff', ink: '#1f2328', ink2: '#57606a', ink3: '#8c959f', line: '#e9e5da',
  ideas: '#c44a35', needs: '#0f7f61', clubs: '#6d4ad8', people: '#2563c9', you: '#be185d',
};
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, Helvetica, Arial, sans-serif";

export const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const n = (v) => Math.max(0, Number(v) || 0);
const plural = (count, one, many) => `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;

// An in-site path ("/?idea=...") becomes a full link; anything else is home.
const siteLink = (siteUrl, path, campaign = 'digest') => {
  const p = typeof path === 'string' && /^\/(?!\/)[^\s]*$/.test(path) ? path : '/';
  const url = new URL(p, `${siteUrl}/`);
  url.searchParams.set('utm_source', 'email');
  url.searchParams.set('utm_medium', campaign);
  return url.toString();
};
const idPart = (v) => encodeURIComponent(String(v ?? '').slice(0, 64));

export const digestSubject = (d) => {
  const parts = [];
  if (n(d?.sparks)) parts.push(plural(n(d.sparks), 'spark', 'sparks'));
  if (n(d?.comments)) parts.push(plural(n(d.comments), 'comment', 'comments'));
  if (n(d?.new_followers)) parts.push(plural(n(d.new_followers), 'new follower', 'new followers'));
  if (!parts.length) return 'This week on World of Ideas';
  const last = parts.pop();
  return `Your week: ${parts.length ? `${parts.join(', ')} and ${last}` : last}`;
};

const button = (href, label, color) => `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 0"><tr>
    <td style="border-radius:999px;background:${color}"><a href="${esc(href)}" style="display:inline-block;padding:11px 20px;font:600 15px/1 ${FONT};color:#ffffff;text-decoration:none;border-radius:999px">${esc(label)}</a></td>
  </tr></table>`;

const section = (title, color, inner) => `
  <tr><td style="padding:0 24px 8px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.surface};border:1px solid ${C.line};border-radius:16px">
      <tr><td style="padding:18px 20px">
        <div style="font:700 12px/1 ${FONT};letter-spacing:.06em;text-transform:uppercase;color:${color};margin:0 0 10px">${esc(title)}</div>
        ${inner}
      </td></tr>
    </table>
  </td></tr>`;

const row = (href, title, meta, color) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${C.line}"><tr>
    <td width="6" style="background:${color};border-radius:3px">&nbsp;</td>
    <td style="padding:10px 0 10px 12px">
      <a href="${esc(href)}" style="font:600 15px/1.35 ${FONT};color:${C.ink};text-decoration:none">${esc(title)}</a>
      ${meta ? `<div style="font:400 13px/1.4 ${FONT};color:${C.ink2};margin-top:2px">${esc(meta)}</div>` : ''}
    </td>
  </tr></table>`;

const stat = (value, label, color) => `
  <td align="center" style="padding:6px 4px">
    <div style="font:800 26px/1.1 ${FONT};color:${color}">${esc(value.toLocaleString('en-US'))}</div>
    <div style="font:500 12px/1.3 ${FONT};color:${C.ink2}">${esc(label)}</div>
  </td>`;

/**
 * @param {Record<string, any>} d the digest from woi_digest_for()
 * @param {{ siteUrl?: string, unsubscribeUrl?: string, settingsUrl?: string }} [opts]
 * @returns {{ subject: string, html: string, text: string }}
 */
export const renderDigest = (d, { siteUrl = 'https://worldofideas.earth', unsubscribeUrl, settingsUrl } = {}) => {
  const site = String(siteUrl).replace(/\/+$/, '');
  const name = String(d?.name || 'there').split(/\s+/)[0].slice(0, 40);
  const sparks = n(d?.sparks), comments = n(d?.comments), followers = n(d?.new_followers), unread = n(d?.unread);
  const updates = (Array.isArray(d?.updates) ? d.updates : []).slice(0, 5);
  const mine = (Array.isArray(d?.my_ideas) ? d.my_ideas : []).slice(0, 3);
  const clubs = (Array.isArray(d?.clubs) ? d.clubs : []).slice(0, 3);
  const trending = (Array.isArray(d?.trending) ? d.trending : []).slice(0, 3);
  const tasks = (Array.isArray(d?.tasks) ? d.tasks : []).slice(0, 3);
  const unsub = unsubscribeUrl && /^https:\/\//.test(unsubscribeUrl) ? unsubscribeUrl : siteLink(site, '/');
  const settings = settingsUrl && /^https:\/\//.test(settingsUrl) ? settingsUrl : siteLink(site, '/?settings=notifications');
  const subject = digestSubject(d);
  const preheader = sparks || comments || followers
    ? `${subject}. Here is what happened on World of Ideas.`
    : 'Ideas, clubs and tasks worth a look this week.';

  const parts = [];
  const text = [`Hi ${name},`, ''];

  if (sparks || comments || followers) {
    parts.push(section('Your week', C.you, `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        ${stat(sparks, sparks === 1 ? 'spark' : 'sparks', C.ideas)}
        ${stat(comments, comments === 1 ? 'comment' : 'comments', C.people)}
        ${stat(followers, followers === 1 ? 'new follower' : 'new followers', C.clubs)}
      </tr></table>
      ${mine.map((i) => row(siteLink(site, `/?idea=${idPart(i.id)}`), i.title, `${plural(n(i.sparks), 'spark', 'sparks')} this week`, C.ideas)).join('')}`));
    text.push(`Your week: ${plural(sparks, 'spark', 'sparks')}, ${plural(comments, 'comment', 'comments')}, ${plural(followers, 'new follower', 'new followers')}.`);
    mine.forEach((i) => text.push(`- ${i.title} (${plural(n(i.sparks), 'spark', 'sparks')}): ${siteLink(site, `/?idea=${idPart(i.id)}`)}`));
    text.push('');
  }

  if (updates.length) {
    const more = unread > updates.length ? `<div style="font:400 13px/1.4 ${FONT};color:${C.ink2};padding-top:8px">and ${plural(unread - updates.length, 'more update', 'more updates')} waiting</div>` : '';
    parts.push(section('For you', C.people, updates.map((u) => row(siteLink(site, u.link), u.text, '', C.people)).join('') + more));
    text.push('For you:');
    updates.forEach((u) => text.push(`- ${u.text}: ${siteLink(site, u.link)}`));
    text.push('');
  }

  if (clubs.length) {
    parts.push(section('Your clubs', C.clubs, clubs.map((c) => row(siteLink(site, `/?club=${idPart(c.id)}`), c.name,
      `${plural(n(c.joined), 'person', 'people')} joined this week`, C.clubs)).join('')));
    text.push('Your clubs:');
    clubs.forEach((c) => text.push(`- ${c.name}: ${plural(n(c.joined), 'person', 'people')} joined. ${siteLink(site, `/?club=${idPart(c.id)}`)}`));
    text.push('');
  }

  if (trending.length) {
    parts.push(section('Rising this week', C.ideas, trending.map((i) => row(siteLink(site, `/?idea=${idPart(i.id)}`), i.title,
      `${plural(n(i.sparks), 'spark', 'sparks')} this week`, C.ideas)).join('')));
    text.push('Rising this week:');
    trending.forEach((i) => text.push(`- ${i.title}: ${siteLink(site, `/?idea=${idPart(i.id)}`)}`));
    text.push('');
  }

  if (tasks.length) {
    const size = { hour: 'About an hour', day: 'About a day', week: 'About a week' };
    parts.push(section('Needs you', C.needs, tasks.map((t) => row(siteLink(site, `/?idea=${idPart(t.idea_id)}`), t.title,
      [t.idea, size[t.size]].filter(Boolean).join(' · '), C.needs)).join('')
      + button(siteLink(site, '/?page=needs'), 'See more tasks', C.needs)));
    text.push('Needs you:');
    tasks.forEach((t) => text.push(`- ${t.title} (${t.idea}): ${siteLink(site, `/?idea=${idPart(t.idea_id)}`)}`));
    text.push('');
  }

  text.push(`Open World of Ideas: ${siteLink(site, '/')}`, '',
    'You get this weekly email because you have a World of Ideas account.',
    `Change your email and alert settings: ${settings}`,
    `Stop these emails: ${unsub}`);

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.canvas}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.canvas}"><tr><td align="center" style="padding:24px 8px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
    <tr><td style="padding:0 24px 18px">
      <a href="${esc(siteLink(site, '/'))}" style="text-decoration:none">
        <img src="${esc(`${site}/icons/icon-192.png`)}" width="36" height="36" alt="" style="vertical-align:middle;border:0;border-radius:10px">
        <span style="font:700 17px/36px ${FONT};color:${C.ink};vertical-align:middle;padding-left:8px">World of Ideas</span>
      </a>
    </td></tr>
    <tr><td style="padding:0 24px 16px">
      <h1 style="margin:0;font:800 26px/1.2 ${FONT};color:${C.ink}">Hi ${esc(name)}, here's your week</h1>
      <p style="margin:8px 0 0;font:400 15px/1.5 ${FONT};color:${C.ink2}">What happened on your ideas and clubs, and a few things worth a look.</p>
    </td></tr>
    ${parts.join('')}
    <tr><td align="center" style="padding:8px 24px 0">${button(siteLink(site, '/'), 'Open World of Ideas', C.ideas)}</td></tr>
    <tr><td style="padding:28px 24px 0;font:400 12px/1.6 ${FONT};color:${C.ink3}" align="center">
      You get this weekly email because you have a World of Ideas account.<br>
      <a href="${esc(settings)}" style="color:${C.ink2}">Email and alert settings</a> &nbsp;·&nbsp;
      <a href="${esc(unsub)}" style="color:${C.ink2}">Stop these emails</a>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;

  return { subject, html, text: text.join('\n') };
};
