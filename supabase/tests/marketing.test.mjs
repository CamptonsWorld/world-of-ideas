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

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
