// Checks the Marketing tab: posts on the campaign board, their numbers,
// communities and cool-downs, and that only admins can see or change any of it.
// In-process Postgres (PGlite).
//   npm run test:marketing
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); if (!cond) failed++; };
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
};
const asServer = async (fn) => {
  await db.exec(`set role service_role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', 'service_role', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.role', '', false); select set_config('request.jwt.claim.sub', '', false);`); }
};
const asAnon = async (fn) => { await db.exec(`set role anon;`); try { return await fn(); } finally { await db.exec(`reset role;`); } };
const fails = async (fn) => { try { await fn(); return false; } catch (e) { return e.message; } };
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz,
    confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);
const migrations = fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort();
for (const f of migrations) {
  try { await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8')); }
  catch (e) { console.log(`ERROR in ${f}:`, e.message, e.where || '', e.detail || ''); process.exit(2); }
}
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
await db.exec(`update rate_limits set max_count = 100000`);
console.log(`applied ${migrations.length} migrations and the seed`);

// --- people -----------------------------------------------------------------
const U = (n) => `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`;
const ADMIN = U(1), MOD = U(2), MEMBER = U(3);
for (const id of [ADMIN, MOD, MEMBER]) {
  await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3)`,
    [id, `${id.slice(-3)}@test.dev`, JSON.stringify({ display_name: `Person ${id.slice(-3)}` })]);
}
await db.exec(`
  update profiles set role = 'admin' where id = '${ADMIN}';
  update profiles set role = 'moderator' where id = '${MOD}';
`);

// --- 1. who can see it -------------------------------------------------------
{
  ok('members cannot read the Marketing tab', !!(await as(MEMBER, () => fails(() => q(`select marketing_overview()`)))));
  ok('moderators cannot read the Marketing tab', !!(await as(MOD, () => fails(() => q(`select marketing_overview()`)))));
  ok('visitors cannot read the Marketing tab', !!(await asAnon(() => fails(() => q(`select marketing_overview()`)))));
  const rows = await as(MEMBER, () => q(`select * from marketing_communities`));
  ok('members see no communities', rows.length === 0);
  ok('members cannot add a community', !!(await as(MEMBER, () => fails(() => q(`insert into marketing_communities (name) values ('r/test')`)))));
  ok('visitors cannot read post numbers', !!(await asAnon(() => fails(() => q(`select * from marketing_post_checks`)))));
  const o = await as(ADMIN, () => one(`select marketing_overview() o`));
  ok('the plan\'s subreddits are there to start', o.o.communities.length >= 9 && o.o.communities.some((c) => c.name === 'r/startups' && c.promo_rule === 'thread_only'));
}

// --- 2. a post from draft to live -----------------------------------------------
let itemId;
{
  const d = await as(ADMIN, () => one(`insert into launch_campaign_items (title, channel, community, status, body, idea_link, scheduled_at)
    values ('Solar canopies on r/solarpunk', 'Reddit', 'r/solarpunk', 'scheduled', 'Full post text', 'https://worldofideas.earth/i/abc', now() + interval '1 day')
    returning id, posted_at`));
  itemId = d.id;
  ok('a scheduled post has no posted time yet', d.posted_at === null);
  ok('an idea link must be https', !!(await as(ADMIN, () => fails(() => q(`update launch_campaign_items set idea_link = 'http://x.dev' where id = $1`, [itemId])))));
  const live = await as(ADMIN, () => one(`update launch_campaign_items set status = 'live', link = 'https://reddit.com/r/solarpunk/comments/1' where id = $1 returning posted_at`, [itemId]));
  ok('going live stamps the posted time', live.posted_at !== null);
  await as(ADMIN, () => q(`update launch_campaign_items set posted_at = now() - interval '3 days' where id = $1`, [itemId]));
  const done = await as(ADMIN, () => one(`update launch_campaign_items set status = 'done' where id = $1 returning posted_at`, [itemId]));
  ok('finishing a post keeps its first posted time', new Date(done.posted_at) < new Date(Date.now() - 2 * 86400e3));
  ok('members cannot add posts', !!(await as(MEMBER, () => fails(() => q(`insert into launch_campaign_items (title) values ('x')`)))));
}

// --- 3. numbers over time --------------------------------------------------------
{
  await as(ADMIN, () => q(`insert into marketing_post_checks (item_id, checked_at, likes, comments, shares) values ($1, now() - interval '2 days', 12, 4, 1)`, [itemId]));
  await as(ADMIN, () => q(`insert into marketing_post_checks (item_id, likes, comments, shares, views, note) values ($1, 40, 18, 3, 900, 'mods pinned it')`, [itemId]));
  ok('numbers cannot be negative', !!(await as(ADMIN, () => fails(() => q(`insert into marketing_post_checks (item_id, likes) values ($1, -1)`, [itemId])))));
  ok('members cannot add numbers', !!(await as(MEMBER, () => fails(() => q(`insert into marketing_post_checks (item_id, likes) values ($1, 1)`, [itemId])))));
  const o = await as(ADMIN, () => one(`select marketing_overview() o`));
  const item = o.o.items.find((i) => i.id === itemId);
  ok('the tab shows the newest numbers first', item.checks.length === 2 && item.checks[0].likes === 40 && item.checks[1].likes === 12, JSON.stringify(item.checks));
  ok('the tab never shows who typed the numbers', !('created_by' in item.checks[0]));
  ok('the post keeps its text and community', item.body === 'Full post text' && item.community === 'r/solarpunk');
  ok('sign-ups by share code read 0 without a code', item.signups === 0);
}

// --- 4. communities and cool-downs ---------------------------------------------
{
  const o = await as(ADMIN, () => one(`select marketing_overview() o`));
  const sp = o.o.communities.find((c) => c.name === 'r/solarpunk');
  ok('a community knows when it was last posted to', !!sp.last_posted_at);
  const gap = (new Date(sp.next_ok_at) - new Date(sp.last_posted_at)) / 86400e3;
  ok('the next post waits the cool-down (30 days)', Math.round(gap) === 30, String(gap));
  const fresh = o.o.communities.find((c) => c.name === 'r/volunteer');
  ok('a community never posted to has no wait', fresh.last_posted_at === null && fresh.next_ok_at === null);
  await as(ADMIN, () => q(`update marketing_communities set warmup_comments = warmup_comments + 1, rules = 'No links outside Sunday thread' where name = 'r/volunteer'`));
  const v = await as(ADMIN, () => one(`select warmup_comments, rules from marketing_communities where name = 'r/volunteer'`));
  ok('an admin counts warm-up comments and notes the rules', v.warmup_comments === 1 && v.rules.startsWith('No links'));
  ok('community names are unique per platform', !!(await as(ADMIN, () => fails(() => q(`insert into marketing_communities (platform, name) values ('reddit', 'R/SOLARPUNK')`)))));
  ok('an unknown promo rule is refused', !!(await as(ADMIN, () => fails(() => q(`insert into marketing_communities (name, promo_rule) values ('r/new', 'maybe')`)))));
  await as(ADMIN, () => q(`delete from launch_campaign_items where id = $1`, [itemId]));
  const n = await one(`select count(*)::int n from marketing_post_checks where item_id = $1`, [itemId]);
  ok('deleting a post deletes its numbers', n.n === 0);
}

// --- 5. Claude drafts, the founder decides -----------------------------------------
let draftId, xDraft;
{
  const real = await one(`insert into ideas (title, description, author_id, votes) values ('Repair cafe kits', 'Fix-it nights in every library', $1, 9) returning id`, [MEMBER]);
  const seed = await one(`select id from ideas where is_seed limit 1`);
  const ctx = await asServer(() => one(`select marketing_ai_context() c`));
  ok('Claude only sees real ideas', ctx.c.ideas.some((i) => i.id === real.id) && !ctx.c.ideas.some((i) => i.id === seed.id));
  ok('Claude only sees subreddits that allow posts', ctx.c.communities.every((c) => ['allowed', 'thread_only'].includes(c.promo_rule)));
  ok('admins cannot call the server-only context', !!(await as(ADMIN, () => fails(() => q(`select marketing_ai_context()`)))));
  ok('members cannot save drafts', !!(await as(MEMBER, () => fails(() => q(`select marketing_ai_save_draft('X', '', 't', 'b', null, '')`)))));
  ok('demo ideas are never marketed', !!(await asServer(() => fails(() => q(`select marketing_ai_save_draft('X', '', 't', 'b', $1, '')`, [seed.id])))));
  ok('no drafts for subreddits whose rules are unknown', !!(await asServer(() => fails(() => q(`select marketing_ai_save_draft('Reddit', 'r/solarpunk', 't', 'b', null, '')`)))));
  const d = await asServer(() => one(`select marketing_ai_save_draft('Reddit', 'r/SideProject', 'Repair cafes', 'I built a place for...', $1, 'Fits r/SideProject') id`, [real.id]));
  draftId = d.id;
  const x = await asServer(() => one(`select marketing_ai_save_draft('X', '', 'Repair cafes on X', 'Fix-it nights', $1, '') id`, [real.id]));
  xDraft = x.id;
  const row = await one(`select * from launch_campaign_items where id = $1`, [draftId]);
  ok('a draft waits for the founder', row.review === 'waiting' && row.status === 'drafting' && row.ai_drafted && !row.auto_post);
  ok('a draft links the idea and its share card', row.idea_link.endsWith(`/i/${real.id}`) && row.image_url.endsWith(`/og/i/${real.id}.png`));
  const h = new Date(row.scheduled_at).getUTCHours();
  ok('a draft is given a weekday morning slot', h >= 13 && h < 16 && ![0, 6].includes(new Date(row.scheduled_at).getUTCDay()), row.scheduled_at);
  const xrow = await one(`select scheduled_at from launch_campaign_items where id = $1`, [xDraft]);
  ok('the founder\'s own time zone sees 6 to 9 AM', (() => { const p = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Phoenix', hour: 'numeric', hour12: false }).format(new Date(xrow.scheduled_at))); return p >= 6 && p < 9; })());
  ok('a draft cannot post itself', !!(await one(`update launch_campaign_items set auto_post = true where id = $1 returning auto_post`, [xDraft])).auto_post === false);
}

// --- 6. approve, skip, and posting X on its own ------------------------------------------
{
  ok('members cannot approve', !!(await as(MEMBER, () => fails(() => q(`select marketing_review($1, 'approve')`, [xDraft])))));
  let r = await as(ADMIN, () => one(`select marketing_review($1, 'approve', '{"body":"Fix-it nights, edited"}') r`, [xDraft]));
  ok('approving schedules it with the founder\'s edit', r.r.review === 'approved' && r.r.status === 'scheduled' && r.r.body === 'Fix-it nights, edited');
  ok('with auto-post off, an approved X post waits for a tap', r.r.auto_post === false);
  ok('admins change settings only through the call', !!(await as(ADMIN, () => fails(() => q(`update marketing_settings set x_auto_post = true`)))));
  await as(ADMIN, () => q(`select set_marketing_settings('{"x_auto_post":true,"x_handle":"@woi","pace_per_week":7,"voice":"Plain, warm, first person"}')`));
  r = await as(ADMIN, () => one(`select marketing_review($1, 'approve') r`, [xDraft]));
  ok('with auto-post on, an approved X post goes out at its time', r.r.auto_post === true);
  let due = await asServer(() => one(`select marketing_due_posts() d`));
  ok('nothing is sent before its time', due.d.length === 0);
  await q(`update launch_campaign_items set scheduled_at = now() - interval '1 minute' where id = $1`, [xDraft]);
  due = await asServer(() => one(`select marketing_due_posts() d`));
  ok('it is sent once its time comes', due.d.length === 1 && due.d[0].id === xDraft);
  const rd = await as(ADMIN, () => one(`select marketing_review($1, 'approve') r`, [draftId]));
  ok('Reddit posts never go out on their own', rd.r.auto_post === false);
  await asServer(() => q(`select marketing_mark_posted($1, '1880000000000000001')`, [xDraft]));
  const live = await one(`select status, link, posted_at from launch_campaign_items where id = $1`, [xDraft]);
  ok('a sent post is live with its X link', live.status === 'live' && live.link === 'https://x.com/woi/status/1880000000000000001' && !!live.posted_at);
  ok('a live post cannot be approved again', !!(await as(ADMIN, () => fails(() => q(`select marketing_review($1, 'skip')`, [xDraft])))));
  const sk = await asServer(() => one(`select marketing_ai_save_draft('X', '', 'Skip me', 'meh', null, '') id`));
  await as(ADMIN, () => q(`select marketing_review($1, 'skip')`, [sk.id]));
  const skr = await one(`select review, status, auto_post from launch_campaign_items where id = $1`, [sk.id]);
  ok('skipping a draft parks it', skr.review === 'skipped' && skr.status === 'idea' && !skr.auto_post);
}

// --- 7. replies: only what matters is shown ---------------------------------------------
{
  const rows = [
    { source_id: '1', author: 'ana', body: 'This is great, how do I start one in Tucson?' },
    { source_id: '2', author: 'troll', body: 'lol this is dumb' },
    { source_id: '3', author: 'sam', body: 'nice' },
    { source_id: '4', author: 'x', body: 'I know where you live' },
  ];
  const n = await asServer(() => one(`select marketing_save_comments($1, $2, '1880000000000000099') n`, [xDraft, JSON.stringify(rows)]));
  ok('replies are stored once', n.n === 4);
  const again = await asServer(() => one(`select marketing_save_comments($1, $2) n`, [xDraft, JSON.stringify(rows)]));
  ok('the same reply is not stored twice', again.n === 0);
  const m = await asServer(() => one(`select marketing_save_comments(null, $1) n`, [JSON.stringify([{ source_id: '5', author: 'lee', body: 'Saw @woi mentioned on a podcast!' }])]));
  ok('a mention that is not a reply is kept too', m.n === 1);
  ok('members cannot read replies', (await as(MEMBER, () => q(`select * from marketing_comments`))).length === 0);
  const un = await asServer(() => one(`select marketing_unsorted_comments() u`));
  ok('unsorted replies wait for Claude', un.u.length === 5 && un.u.some((u) => u.post === null));
  const ids = Object.fromEntries((await q(`select source_id, id from marketing_comments`)).map((r) => [r.source_id, r.id]));
  await asServer(async () => {
    await q(`select marketing_save_label($1, 'boost', 'Wants to start one', 'Here is how...', 'positive')`, [ids['1']]);
    await q(`select marketing_save_label($1, 'hidden', 'Rude', 'should not keep this', 'negative')`, [ids['2']]);
    await q(`select marketing_save_label($1, 'routine', '', '', 'positive')`, [ids['3']]);
    await q(`select marketing_save_label($1, 'needs_you', 'A threat against the founder', 'none', 'negative')`, [ids['4']]);
    await q(`select marketing_save_label($1, 'boost', 'A podcast mention', 'Thanks!', 'positive')`, [ids['5']]);
  });
  const o = await as(ADMIN, () => one(`select marketing_overview() o`));
  ok('the feed shows only replies worth the founder\'s time', o.o.feed.length === 3 && o.o.feed[0].label === 'needs_you' && o.o.feed.slice(1).every((f) => f.label === 'boost'), JSON.stringify(o.o.feed.map((f) => f.label)));
  ok('a mention shows without a post', o.o.feed.some((f) => f.post === null && f.author === 'lee'));
  ok('rude replies are counted, never listed', o.o.kept_out.hidden === 1 && !o.o.feed.some((f) => f.body.includes('dumb')));
  ok('hidden replies keep no suggested reply', (await one(`select suggested_reply from marketing_comments where source_id = '2'`)).suggested_reply === '');
  ok('the mood counts every reply', o.o.tone_7d.positive === 3 && o.o.tone_7d.negative === 2);
  const notes = await one(`select count(*)::int n from notifications where message like 'A reply to one of our posts needs you%'`);
  ok('a threat also notifies the founder', notes.n >= 1);
  const item = o.o.items.find((i) => i.id === xDraft);
  ok('each post shows how many replies were kept out', item.replies.shown === 2 && item.replies.hidden === 1 && item.replies.routine === 1);
  const kept = await as(ADMIN, () => one(`select marketing_kept_out('hidden') k`));
  ok('the founder can open hidden replies on purpose', kept.k.length === 1);
  await as(ADMIN, () => q(`select marketing_comment_done($1)`, [o.o.feed[1].id]));
  const o2 = await as(ADMIN, () => one(`select marketing_overview() o`));
  ok('a handled reply leaves the feed', o2.o.feed.length === 2);
  const since = await one(`select x_since_id from marketing_settings`);
  ok('the last X reply read is remembered', since.x_since_id === '1880000000000000099');
  ok('the settings never show the X read marker', !('x_since_id' in o2.o.settings) && !('x_user_id' in o2.o.settings));
  const pasted = await asServer(() => one(`select marketing_save_comments($1, $2) n`, [xDraft, JSON.stringify([{ source_id: 'paste-1', body: 'you suck', label: 'hidden', tone: 'negative', suggested_reply: 'x' }])]));
  const pr = await one(`select label, tone, suggested_reply, sorted_at from marketing_comments where source_id = 'paste-1'`);
  ok('pasted replies can arrive already sorted', pasted.n === 1 && pr.label === 'hidden' && pr.tone === 'negative' && pr.suggested_reply === '' && !!pr.sorted_at);
  const pc = await asServer(() => one(`select marketing_pulse_context() p`));
  ok('the mood summary reads replies, posts and shares', pc.p.replies.length === 6 && pc.p.posts.length >= 1 && pc.p.tone.positive === 3);
  await asServer(() => q(`select founder_ai_save_digest('marketing_pulse', current_date, 'Mostly warm', 'People ask how to start', 'claude-opus-5-5')`));
  const o3 = await as(ADMIN, () => one(`select marketing_overview() o`));
  ok('the tab shows the latest mood summary', o3.o.pulse?.headline === 'Mostly warm');
  const ai = await as(ADMIN, () => one(`select set_ai_settings('{"jobs":{"marketing_sort":false}}') b`));
  ok('the new AI jobs can be switched off', ai.b.jobs.marketing_sort === false);
  ok('an unknown AI job is still refused', !!(await as(ADMIN, () => fails(() => q(`select set_ai_settings('{"jobs":{"nope":true}}')`)))));
  await asServer(() => q(`select founder_ai_log_usage('marketing_draft', 'claude-opus-5-5', 1, 1, 0, 0, 0.01)`));
  ok('AI spend on drafts is logged', (await one(`select count(*)::int n from ai_usage where job = 'marketing_draft'`)).n === 1);
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
