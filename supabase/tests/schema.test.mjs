// Applies the migration and seed to an in-process Postgres (PGlite) and checks
// that the app's queries work and the security rules hold.
//   npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || '', e.position ? 'pos ' + e.position : ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || '', e.position ? 'pos ' + e.position : ''); process.exit(2); });

const dir = process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) failed++; };
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
};
const asAnon = async (fn) => {
  await db.exec(`set role anon;`);
  try { return await fn(); } finally { await db.exec(`reset role;`); }
};
const fails = async (fn) => { try { await fn(); return false; } catch (e) { return e.message; } };

// --- minimal stand-in for Supabase's auth schema ---
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz,
    confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
  grant usage on schema auth to anon, authenticated, service_role;
  -- mimic Supabase default privileges (everything granted to the API roles)
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);

const migrations = fs.readdirSync(`${dir}/migrations`).filter(f => f.endsWith('.sql')).sort();
// Supabase records each migration by the number before the first "_" and
// refuses two files with the same number, so every file needs its own.
const versions = migrations.map(f => f.split('_')[0]);
const clashes = [...new Set(versions.filter((v, i) => versions.indexOf(v) !== i))];
ok('every migration has its own version number', clashes.length === 0, clashes.length ? `clashing: ${clashes.join(', ')}` : '');
for (const f of migrations) await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
console.log(`migrations applied: ${migrations.join(', ')}`);
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${dir}/seed_solarpunk.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${dir}/seed_solarpunk.sql`, 'utf8'));
console.log('seeds applied twice');

const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

ok('seed: 4 profiles', (await one(`select count(*)::int n from profiles where is_seed`)).n === 4);
ok('seed: 26 demo + 36 solarpunk ideas', (await one(`select count(*)::int n from ideas where is_seed`)).n === 62);
ok('solarpunk: roles and body saved', (await one(`select jsonb_array_length(roles_needed) r, length(markdown_body) b, votes v from ideas where title='Zero Hunger Grid'`)).r === 4);
ok('solarpunk: found by search', (await q(`select * from search_ideas('hunger')`)).some(r => r.title === 'Zero Hunger Grid'));
ok('seed: welcome bonus 100 each', (await q(`select coins from profiles`)).every(r => Number(r.coins) === 100));
ok('seed: comment_count maintained', (await one(`select comment_count n from ideas where title='Micro-Modular Solar Grids'`)).n === 2);
ok('seed: follower counts', (await one(`select followers_count n from profiles where display_name='NovaScout'`)).n === 2);
ok('seed: club leaders are members', (await one(`select count(*)::int n from group_members where role='leader'`)).n === 3);
ok('ledger balances to zero', Number((await one(`select coalesce(sum(amount),0) s from ledger_entries`)).s) === 0);

// two real users sign up
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002';
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${A}', 'a@test.dev', '{"display_name":"Alice"}'), ('${B}', 'b@test.dev', '{}');`);
ok('signup creates profile with name', (await one(`select display_name d from profiles where id='${A}'`)).d === 'Alice');
ok('signup fallback name', (await one(`select display_name d from profiles where id='${B}'`)).d.startsWith('user_'));

// anon reads
await asAnon(async () => {
  ok('anon can read feed', (await q(`select * from fetch_ideas_feed(120)`)).length === 62);
  ok('anon search works', (await q(`select title from search_ideas('solar')`)).length >= 2);
  ok('anon trending works', (await q(`select title from fetch_trending_ideas(5)`)).length === 5);
  ok('anon cannot insert idea', !!(await fails(() => db.query(`insert into ideas (title) values ('x')`))));
  ok('anon cannot read messages', !!(await fails(() => db.query(`select * from messages`))));
  ok('anon cannot read ledger', !!(await fails(() => db.query(`select * from ledger_entries`))));
  ok('anon cannot tip', !!(await fails(() => db.query(`select tip_user('${A}', 5)`))));
});

let ideaId;
await as(A, async () => {
  // the exact payload the app sends
  await db.query(`insert into ideas (title, description, category, tags, author_id, author_name, author_avatar, markdown_body, status, votes)
                  values ('Alice idea', 'd', 'invention', '{invention}', $1, 'Alice', null, 'body', 'open', 999)`, [A]);
  const row = await one(`select id, votes, author_id from ideas where title='Alice idea'`);
  ideaId = row.id;
  ok('idea insert ok, votes forced to 0', row.votes === 0 && row.author_id === A);
  ok('cannot insert idea as someone else', !!(await fails(() => db.query(`insert into ideas (title, author_id) values ('x', $1)`, [B]))));

  await db.query(`update profiles set coins = 999999, role = 'admin', influence = 5000, bio = 'hi' where id = $1`, [A]);
  const p = await one(`select coins, role, influence, bio from profiles where id=$1`, [A]);
  ok('self-update keeps coins/role/influence, saves bio', Number(p.coins) === 100 && p.role === 'user' && p.influence === 0 && p.bio === 'hi');
  await db.query(`update profiles set bio = 'hacked' where id = $1`, [B]);
  ok("cannot edit another profile", (await one(`select bio from profiles where id=$1`, [B])).bio !== 'hacked');

  ok('rpc setup_profile', (await one(`select (setup_profile('Alice2', 'Alice2', null)).display_name d`)).d === 'Alice2');
  ok('can_create_idea', (await one(`select * from can_create_idea($1)`, [A])).allowed === true);
  ok('can_create_idea for someone else rejected', !!(await fails(() => db.query(`select * from can_create_idea($1)`, [B]))));
});

await as(B, async () => {
  const v1 = await one(`select * from set_idea_vote($1, $2, 1)`, [ideaId, B]);
  ok('vote up', v1.net_votes === 1 && v1.my_vote === 1);
  const v2 = await one(`select * from set_idea_vote($1, $2, 1)`, [ideaId, B]);
  ok('vote toggles off', v2.net_votes === 0 && v2.my_vote === 0);
  const seedIdea = (await one(`select id, votes from ideas where title='Open-Source Earthship Blueprints'`));
  const v3 = await one(`select * from set_idea_vote($1, $2, 1)`, [seedIdea.id, B]);
  ok('vote on demo idea keeps base count', v3.net_votes === seedIdea.votes + 1, `(${seedIdea.votes} -> ${v3.net_votes})`);
  ok('vote as someone else rejected', !!(await fails(() => db.query(`select * from set_idea_vote($1, $2, 1)`, [ideaId, A]))));

  const c = await one(`select * from add_idea_comment($1, 'nice', null)`, [ideaId]);
  ok('add_idea_comment', c.text === 'nice' && c.user_id === B);
  await db.query(`insert into idea_comments (idea_id, text, author, user_id, author_avatar, parent_id, votes) values ($1, 'second', 'B', $2, null, null, 0)`, [ideaId, B]);
  ok('comment_count = 2', (await one(`select comment_count n from ideas where id=$1`, [ideaId])).n === 2);
  await db.query(`update ideas set comment_count = 500, title = 'stolen' where id = $1`, [ideaId]);
  const i = await one(`select comment_count n, title from ideas where id=$1`, [ideaId]);
  ok('non-owner cannot edit idea', i.n === 2 && i.title === 'Alice idea');

  // coins
  ok('tip 30', Number((await one(`select tip_user($1, 30) b`, [A])).b) === 70);
  ok('boost costs 5', Number((await one(`select boost_idea($1) b`, [ideaId])).b) === 65);
  ok('stake 20', Number((await one(`select stake_on_idea($1, 20) b`, [ideaId])).b) === 45);
  ok('overspend rejected', /insufficient/.test(await fails(() => db.query(`select tip_user($1, 46)`, [A]))));
  ok('negative tip rejected', !!(await fails(() => db.query(`select tip_user($1, -5)`, [A]))));
  ok('self tip rejected', !!(await fails(() => db.query(`select tip_user($1, 5)`, [B]))));
  ok('direct ledger insert rejected', !!(await fails(() => db.query(`insert into ledger_entries (txn_id, account_id, amount, kind) values (gen_random_uuid(), 'user:${B}', 1000, 'grant')`))));
  ok('direct woi_transfer rejected', !!(await fails(() => db.query(`select woi_transfer('system:mint', 'user:${B}', 1000, 'grant')`))));
  ok('admin_grant_coins rejected for normal user', !!(await fails(() => db.query(`select admin_grant_coins($1, 1000, 'x')`, [B]))));
  ok('sees only own ledger rows', (await q(`select distinct account_id from ledger_entries`)).every(r => r.account_id === `user:${B}`));
  ok('set_user_role rejected', !!(await fails(() => db.query(`select set_user_role($1, 'admin')`, [B]))));

  // social
  await db.query(`insert into follows (follower_id, following_id) values ($1, $2)`, [B, A]);
  await db.query(`insert into messages (from_id, to_id, text, read) values ($1, $2, 'hello', false)`, [B, A]);
  await db.query(`insert into notifications (user_id, type, message, link, read) values ($1, 'info', 'yo', null, false)`, [A]);
  await db.query(`insert into discussions (title, body, category, author, "authorAvatar", votes) values ('Thread', 'b', 'general', 'B', null, 0)`);
  const d = await one(`select id, author_id from discussions where title='Thread'`);
  ok('discussion author defaults to me', d.author_id === B);
  await db.query(`insert into discussion_comments (discussion_id, user_id, content, parent_id, votes) values ($1, $2, 'c', null, 0)`, [d.id, B]);
  ok('discussion comments counted', (await one(`select comments n from discussions where id=$1`, [d.id])).n === 1);
  await db.query(`insert into groups (name, description, banner_url, color, badge, leader_id) values ('Club', null, null, '#fff', '🏠', $1)`, [B]);
  const g = await one(`select id from groups where name='Club'`);
  await db.query(`insert into group_members (group_id, user_id, role) values ($1, $2, 'leader') on conflict (group_id, user_id) do update set role = excluded.role`, [g.id, B]);
  ok('club created with leader', (await one(`select role from group_members where group_id=$1 and user_id=$2`, [g.id, B])).role === 'leader');
  await db.query(`insert into guides (title, category, snippet, content, author_id, author_name, votes) values ('G', 'Invention', 's', 'c', $1, 'B', 0)`, [B]);
  const gd = await one(`select id from guides where title='G'`);
  await db.query(`insert into guide_votes (guide_id, user_id, direction) values ($1, $2, 1) on conflict (guide_id, user_id) do update set direction = excluded.direction`, [gd.id, B]);
  ok('guide vote counted', (await one(`select votes n from guides where id=$1`, [gd.id])).n === 1);
  await db.query(`insert into feasibility_votes (idea_id, user_id, score) values ($1, $2, 80)`, [ideaId, B]);
  ok('feasibility averaged', (await one(`select feasibility f from ideas where id=$1`, [ideaId])).f === 80);
  await db.query(`insert into reports (reporter_id, target_type, target_id, reason, details, status) values ($1, 'idea', $2, 'spam', null, 'open')`, [B, ideaId]);
  await db.query(`insert into saved_ideas (idea_id, user_id) values ($1, $2)`, [ideaId, B]);
  await db.query(`insert into user_action_events (user_id, action_type, metadata) values ($1, 'create_idea', '{}')`, [B]);
  await db.query(`insert into ama_questions (idea_id, question) values ($1, '{"text":"why"}')`, [ideaId]);
  await db.query(`insert into resources (idea_id, status, name, type, pledged_by, pledger_name, quantity, estimated_value) values ($1, 'pending', 'Drill', 'other', $2, 'B', 1, 0)`, [ideaId, B]);
  await db.query(`insert into applications (idea_id, status, applicant_id, role_name, message) values ($1, 'pending', $2, 'Dev', '')`, [ideaId, B]);
  await db.query(`insert into idea_wiki_entries (idea_id, user_id, title, entry_type, url, content) values ($1, $2, 'T', 'resource', null, '')`, [ideaId, B]);
  await db.query(`insert into red_team_analyses (idea_id, votes, analysis) values ($1, 0, '{"content":"x"}')`, [ideaId]);
  await db.query(`insert into chat_messages (idea_id, text, author, "authorAvatar") values ($1, 'hi', 'B', null)`, [ideaId]);
  await db.query(`insert into category_requests (name, requested_by, status) values ('robots', 'B', 'pending')`);
  await db.query(`insert into guide_comments (guide_id, text, author, author_avatar) values ($1, 'gc', 'B', null)`, [gd.id]);
  ok('all app insert shapes accepted', true);
  ok('share increments once per hour', (await one(`select * from increment_idea_shares_limited($1, $2)`, [ideaId, B])).incremented === true
     && (await one(`select * from increment_idea_shares_limited($1, $2)`, [ideaId, B])).incremented === false);
  ok('cannot self-join as leader of another club', !!(await fails(() => db.query(`insert into group_members (group_id, user_id, role) select id, $1, 'leader' from groups where name='Technomancers'`, [B]))));
  ok('cannot read reports of others / own visible', (await q(`select * from reports`)).length === 1);
});

await as(A, async () => {
  ok('A balance after tip', Number((await one(`select coins from profiles where id=$1`, [A])).coins) === 130);
  ok('A got message + notifications', (await q(`select * from messages`)).length === 1 && (await q(`select * from notifications`)).length >= 3);
  ok('A cannot see B reports', (await q(`select * from reports`)).length === 0);
  ok('A followers_count', (await one(`select followers_count n from profiles where id=$1`, [A])).n === 1);
  ok('activity log has B spark hidden? (public)', (await q(`select * from activity_log`)).length >= 1);
  // owner answers AMA, updates application
  await db.query(`update ama_questions set answer = 'because' where idea_id = $1`, [ideaId]);
  ok('idea owner can answer AMA', (await one(`select answer from ama_questions where idea_id=$1`, [ideaId])).answer === 'because');
  // block B, then B cannot message
  await db.query(`insert into user_blocks (blocked_id) values ($1)`, [B]);
});
await as(B, async () => {
  ok('blocked user cannot DM', !!(await fails(() => db.query(`insert into messages (to_id, text) values ($1, 'again')`, [A]))));
});

// staff
await db.exec(`update profiles set role = 'admin' where id = '${A}'`);
await as(A, async () => {
  ok('admin sees reports', (await q(`select * from reports`)).length === 1);
  await db.query(`select set_user_banned_status($1, true, 'spam')`, [B]);
  ok('admin grant', Number((await one(`select admin_grant_coins($1, 50, 'gift') b`, [A])).b) === 180);
  await db.query(`select set_user_role($1, 'moderator')`, [B]);
});
await as(B, async () => {
  ok('banned user cannot post idea', !!(await fails(() => db.query(`insert into ideas (title) values ('banned post')`))));
  ok('banned user cannot comment via rpc', !!(await fails(() => db.query(`select add_idea_comment($1, 'x', null)`, [ideaId]))));
});

// ledger integrity
ok('ledger still balances', Number((await one(`select coalesce(sum(amount),0) s from ledger_entries`)).s) === 0);
ok('cached coins match ledger', (await q(`select p.coins, b.balance from profiles p join ledger_balances b on b.profile_id = p.id`)).every(r => Number(r.coins) === Number(r.balance)));
ok('ledger is append-only', !!(await fails(() => db.query(`update ledger_entries set amount = 1 where id = 1`))) && !!(await fails(() => db.query(`delete from ledger_entries`))));
ok('unbalanced txn rejected', !!(await fails(() => db.exec(`insert into ledger_entries (txn_id, account_id, amount, kind) values (gen_random_uuid(), 'system:mint', 5, 'grant')`))));
await db.exec(`select set_config('request.jwt.claim.role', 'service_role', false)`);
ok('purchase credit is idempotent', (await one(`select credit_purchase('${A}', 500, 'evt_1', 'pack') r`)).r === true && (await one(`select credit_purchase('${A}', 500, 'evt_1', 'pack') r`)).r === false);
await db.exec(`select set_config('request.jwt.claim.role', '', false)`);

// --- launch hardening: limits hold even when the app is skipped ---
ok('rate-limit triggers on 27 tables', (await one(`select count(*)::int n from pg_trigger where tgname like 'trg_%_rate_limit'`)).n === 27);
const C = 'cccccccc-0000-4000-8000-000000000003';
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${C}', 'c@test.dev', '{"display_name":"Carol"}');`);
let seedIdea = (await one(`select id from ideas where is_seed limit 1`)).id;
await as(C, async () => {
  await db.query(`insert into ideas (title) values ('c1')`);
  await db.query(`insert into ideas (title) values ('c2')`);
  const third = await fails(() => db.query(`insert into ideas (title) values ('c3')`));
  ok('direct insert: 3rd idea in a minute is refused', !!third && /rate limit/.test(third), third || '');
});
// age C's ideas past the 1-minute window, then the daily cap of 5 applies
await db.exec(`update ideas set created_at = now() - interval '2 minutes' where author_id = '${C}'`);
await as(C, async () => {
  await db.query(`insert into ideas (title) values ('c3')`);
  await db.query(`insert into ideas (title) values ('c4')`);
});
await db.exec(`update ideas set created_at = now() - interval '2 minutes' where author_id = '${C}'`);
// A follows C, so C's messages to A go straight to A (a message request allows just one).
await db.query(`insert into follows (follower_id, following_id) values ($1, $2) on conflict do nothing`, [A, C]);
await as(C, async () => {
  await db.query(`insert into ideas (title) values ('c5')`);
  ok('daily idea cap reached at 5', !!(await fails(() => db.query(`insert into ideas (title) values ('c6')`))));
  ok('can_create_idea agrees', (await one(`select allowed, used_count from can_create_idea($1)`, [C])).allowed === false);
  ok('length cap on comments', /check constraint|_len/.test(await fails(() => db.query(`insert into guide_comments (guide_id, text) select id, repeat('x', 6000) from guides limit 1`)) || ''));
  for (let i = 0; i < 6; i++) await db.query(`insert into idea_comments (idea_id, text) values ($1, $2)`, [seedIdea, 'hi ' + i]);
  ok('7th comment in a minute refused (shared across comment tables)', !!(await fails(() => db.query(`insert into discussion_comments (discussion_id, content) select id, 'x' from discussions limit 1`))));
  ok('wiki rejects javascript: links', !!(await fails(() => db.query(`insert into idea_wiki_entries (idea_id, title, url) values ($1, 'x', 'javascript:alert(1)')`, [seedIdea]))));
  ok('length cap on idea title', !!(await fails(() => db.query(`update ideas set title = repeat('x', 300) where author_id = $1`, [C]))));
  for (let i = 0; i < 10; i++) await db.query(`insert into messages (to_id, text) values ($1, $2)`, [A, 'm' + i]);
  ok('11th DM in a minute refused', !!(await fails(() => db.query(`insert into messages (to_id, text) values ($1, 'spam')`, [A]))));
  ok('cannot raise own limits', !!(await fails(() => db.query(`update rate_limits set max_count = 9999`))) || (await one(`select max(max_count) m from rate_limits where bucket='idea'`)).m === 5);
});
// staff and server-side writes are exempt
await as(A, async () => {
  for (let i = 0; i < 4; i++) await db.query(`insert into ideas (title) values ($1)`, ['admin ' + i]);
  ok('admin is exempt from limits', true);
});
await db.exec(`insert into ideas (title, author_id) select 'server ' || g, '${C}' from generate_series(1, 3) g`);
ok('server-side insert is exempt', (await one(`select count(*)::int n from ideas where author_id='${C}'`)).n === 8);
// --- billing ---
await db.exec(`select set_config('request.jwt.claim.role', 'service_role', false)`);
await db.exec(`set role service_role`);
await db.query(`insert into billing_customers (user_id, stripe_customer_id) values ($1, 'cus_A')`, [A]);
await db.query(`insert into billing_subscriptions (id, user_id, tier, status) values ('sub_1', $1, 'pro', 'active')`, [A]);
ok('webhook can set tier from subscription', (await one(`select woi_refresh_tier($1) t`, [A])).t === 'pro' && (await one(`select tier from profiles where id=$1`, [A])).tier === 'pro');
await db.query(`update billing_subscriptions set status = 'canceled' where id = 'sub_1'`);
ok('cancelled subscription drops tier to free', (await one(`select woi_refresh_tier($1) t`, [A])).t === 'free');
const before = Number((await one(`select coins from profiles where id=$1`, [A])).coins);
ok('coin pack credited once per checkout session', (await one(`select credit_purchase($1, 350, 'stripe:cs_test_1', 'pack') r`, [A])).r === true
  && (await one(`select credit_purchase($1, 350, 'stripe:cs_test_1', 'pack') r`, [A])).r === false
  && Number((await one(`select coins from profiles where id=$1`, [A])).coins) === before + 350);
await db.exec(`reset role; select set_config('request.jwt.claim.role', '', false)`);
await as(B, async () => {
  ok('users cannot read others\' billing', (await q(`select * from billing_customers`)).length === 0);
  ok('users cannot call credit_purchase', !!(await fails(() => db.query(`select credit_purchase($1, 99999, 'x', 'free money')`, [B]))));
  ok('users cannot set their own tier', !!(await fails(() => db.query(`select woi_refresh_tier($1)`, [B]))));
  ok('users cannot write billing rows', !!(await fails(() => db.query(`insert into billing_subscriptions (id, user_id, tier, status) values ('sub_x', $1, 'visionary', 'active')`, [B]))));
});
await as(A, async () => {
  ok('users can read their own billing', (await q(`select * from billing_customers`)).length === 1);
});
ok('ledger balances after purchases', Number((await one(`select coalesce(sum(amount),0) s from ledger_entries`)).s) === 0);

// --- moderation queue ---
{
  const M = 'dddddddd-0000-4000-8000-000000000004', R1 = 'eeeeeeee-0000-4000-8000-000000000005', R2 = 'ffffffff-0000-4000-8000-000000000006';
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${M}', 'm@test.dev', '{"display_name":"Mod"}'), ('${R1}', 'r1@test.dev', '{}'), ('${R2}', 'r2@test.dev', '{}');`);
  await db.exec(`update profiles set role = 'moderator' where id = '${M}'`);
  const target = (await one(`select id from ideas where is_seed order by title limit 1`)).id;
  const comment = (await one(`select id from idea_comments limit 1`)).id;
  await as(R1, async () => {
    await db.query(`insert into reports (target_type, target_id, reason) values ('idea', $1, 'Spam')`, [target]);
    ok('one open report per person per thing', !!(await fails(() => db.query(`insert into reports (target_type, target_id, reason) values ('idea', $1, 'Spam again')`, [target]))));
    await db.query(`insert into reports (target_type, target_id, reason, details) values ('idea_comment', $1, 'Harassment', 'rude')`, [comment]);
    ok('users cannot read the queue', !!(await fails(() => db.query(`select * from moderation_queue()`))));
    ok('users cannot moderate', !!(await fails(() => db.query(`select moderate_target('idea', $1, 'remove')`, [target]))));
  });
  await as(R2, async () => {
    await db.query(`insert into reports (target_type, target_id, reason) values ('idea', $1, 'Scam or fraud')`, [target]);
    await db.query(`insert into reports (target_type, target_id, reason) values ('feedback', 'site', 'Love it')`);
  });
  await as(M, async () => {
    const queue = await q(`select * from moderation_queue()`);
    const top = queue[0];
    ok('queue groups reports per thing, most reported first', top.target_id === target && top.report_count === 2 && top.reasons.length === 2 && top.still_exists === true, JSON.stringify(top));
    ok('queue shows a preview and author', !!top.preview && !!top.author_name && top.idea_id === target);
    ok('a reported comment links to its idea', !!queue.find(r => r.target_id === comment)?.idea_id);
    ok('feedback stays out of the content queue', queue.every(r => r.target_type !== 'feedback'));
    ok('dismiss closes all reports on it', (await one(`select moderate_target('idea_comment', $1, 'dismiss') n`, [comment])).n === 1);
    ok('remove deletes the content and closes its reports', (await one(`select moderate_target('idea', $1, 'remove', 'spam ring') n`, [target])).n === 2
      && (await one(`select count(*)::int n from ideas where id = $1`, [target])).n === 0);
    ok('removed content is kept in the moderator log', (await one(`select snapshot->>'title' t from moderation_actions where target_id = $1`, [target])).t !== null);
    ok('handled things leave the queue', (await q(`select * from moderation_queue()`)).every(r => r.target_id !== target && r.target_id !== comment));
  });
}

// --- live updates ---
{
  const anIdea = (await one(`select id, votes from ideas order by created_at limit 1`)).id;
  // no realtime schema here: changes must still go through
  await db.query(`update ideas set shares = shares + 1 where id = $1`, [anIdea]);
  ok('idea updates work without Realtime', true);
  await db.exec(`
    create schema if not exists realtime;
    create table realtime.sent (payload jsonb, event text, topic text, private boolean);
    create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
      returns void language sql as $f$ insert into realtime.sent values (payload, event, topic, private) $f$;`);
  await db.query(`update ideas set comment_count = comment_count + 1 where id = $1`, [anIdea]);
  const sent = await q(`select * from realtime.sent`);
  ok('a change sends one public message on idea:<id>', sent.length === 1 && sent[0].topic === `idea:${anIdea}` && sent[0].event === 'changed' && sent[0].private === false && sent[0].payload.comments === true, JSON.stringify(sent));
  await db.query(`update ideas set view_count = view_count + 1 where id = $1`, [anIdea]);
  ok('page views do not send messages', (await q(`select * from realtime.sent`)).length === 1);
  await db.exec(`drop function realtime.send(jsonb, text, text, boolean); create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $f$ begin raise exception 'realtime down'; end $f$;`);
  await db.query(`update ideas set forks = forks + 1 where id = $1`, [anIdea]);
  ok('a Realtime failure never blocks the write', true);
  await db.exec(`drop schema realtime cascade`);
}

// every table has RLS on
ok('RLS enabled on every table', (await q(`select tablename from pg_tables where schemaname='public' and not rowsecurity`)).length === 0);

// seed removal
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed clears demo data', (await one(`select (select count(*) from profiles where is_seed) + (select count(*) from ideas where is_seed) + (select count(*) from groups where is_seed) as n`)).n == 0);
ok('real data survives', (await one(`select count(*)::int n from ideas where not is_seed`)).n > 1);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
