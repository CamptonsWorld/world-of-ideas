// Checks the roles marketplace: posting rules, scam checks, moderation, applying and completing.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:roles
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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
for (const f of fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
}
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_spread.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

// --- demo data ----------------------------------------------------------------------
const seedTotal = async () => (await one(`select sum(spread_points)::int n from profiles where is_seed`)).n;
const before = await seedTotal();
ok('demo people have Spread', before > 0, `(${before})`);
await db.exec(fs.readFileSync(`${dir}/seed_spread.sql`, 'utf8'));
ok('the demo seed can run twice', (await seedTotal()) === before);
ok('the board shows demo people', (await q(`select * from get_spread_board('all', 10)`)).length >= 3);
// Demo events between demo people must not use up real limits.
const seedPair = await one(`select user_id, actor_id from spread_events where is_seed and kind = 'share_engaged' group by 1, 2 order by count(*) desc limit 1`);
ok('demo events do not count toward limits', (await one(`select woi_award_spread($1, 'share_engaged', 3, 'test', gen_random_uuid(), $2) n`, [seedPair.user_id, seedPair.actor_id])).n === 3);

// --- people -------------------------------------------------------------------------
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S = id(1), V = id(2), N = id(3), C = id(4), Y = id(5), M = id(6), X = id(7), T = id(8);
const U = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].map(id);
const all = [S, V, N, C, Y, M, X, T, ...U];
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ${all.map((u, i) =>
  `('${u}', 'p${i}@test.dev', '{"display_name":"P${i}","age_band":"18+"}')`).join(',')};`);
// Everyone but N (brand new) and Y (two days old) has been here a while.
await db.exec(`update profiles set created_at = now() - interval '30 days' where id in (${all.filter((u) => u !== N && u !== Y).map((u) => `'${u}'`).join(',')})`);
await db.exec(`update profiles set created_at = now() - interval '2 days' where id = '${Y}'`);
await db.exec(`update profiles set role = 'moderator' where id = '${M}'`);
const I1 = (await one(`select md5('woi-seed-idea-1')::uuid id`)).id;
const I2 = (await one(`select md5('woi-seed-idea-2')::uuid id`)).id;
const I3 = (await one(`select md5('woi-seed-idea-3')::uuid id`)).id;
const I4 = (await one(`select md5('woi-seed-idea-4')::uuid id`)).id;
const spread = async (u) => (await one(`select spread_points n from profiles where id = $1`, [u])).n;
const trustBefore = (await one(`select woi_trust_score($1) n`, [S])).n;

// --- share codes ---------------------------------------------------------------------
let code;
await as(S, async () => {
  code = (await one(`select get_my_share_code() c`)).c;
  ok('members get a share code', /^[a-z0-9]{8}$/.test(code));
  ok('the code stays the same', (await one(`select get_my_share_code() c`)).c === code);
  ok('your own link does nothing', (await one(`select record_share_arrival($1, 'idea', $2) r`, [code, I1])).r.recorded === false);
});
let xcode;
await as(X, async () => { xcode = (await one(`select get_my_share_code() c`)).c; });
await asAnon(async () => {
  ok('visitors who are not signed in get no code', !!(await fails(() => db.query(`select get_my_share_code()`))));
});

// --- shares that bring people in --------------------------------------------------------
const arrive = (who, c, kind, target, seen = null) => as(who, () => one(`select record_share_arrival($1, $2, $3, $4) r`, [c, kind, target, seen]).then((x) => x.r));
ok('unknown codes are ignored', (await arrive(V, 'zzzzzzzz', 'idea', I1)).recorded === false);
ok('unknown ideas are ignored', (await arrive(V, code, 'idea', id(999))).recorded === false);
const a1 = await arrive(V, code, 'idea', I1);
ok('an arrival is recorded', a1.recorded === true && a1.new_member === false);
ok('opening a link pays nothing', (await spread(S)) === 0);
await as(V, async () => { await db.query(`select set_idea_vote($1, $2, 1)`, [I1, V]); });
ok('the visitor voted: sharer gets 3', (await spread(S)) === 3);
ok('sharer told', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'spread_points'`, [S])).n === 1);
await db.query(`insert into idea_comments (idea_id, user_id, text) values ($1, $2, 'Count me in')`, [I1, V]);
ok('one credit per person per idea', (await spread(S)) === 3);

await arrive(V, xcode, 'idea', I2);
// PGlite's clock counts in milliseconds, so two calls in a row can share one
// timestamp and "latest" becomes a coin toss. Wait so the second link is later.
await new Promise((r) => setTimeout(r, 5));
await arrive(V, code, 'idea', I2);
await db.query(`insert into commitments (user_id, space_type, space_id, level) values ($1, 'idea', $2, 'support')`, [V, I2]);
ok('joining counts, and the latest link wins', (await spread(S)) === 6 && (await spread(X)) === 0);

await arrive(Y, code, 'idea', I1);
await as(Y, async () => { await db.query(`select set_idea_vote($1, $2, 1)`, [I1, Y]); });
ok('accounts under 7 days old earn nobody share points', (await spread(S)) === 6);

await arrive(V, code, 'idea', I3);
await db.query(`insert into idea_votes (idea_id, user_id) values ($1, $2)`, [I3, V]);
await arrive(V, code, 'idea', I4);
await db.query(`insert into idea_votes (idea_id, user_id) values ($1, $2)`, [I4, V]);
ok('one person earns you share points at most 3 times in 30 days', (await spread(S)) === 9);

// --- new members ----------------------------------------------------------------------
const seen = new Date(Date.now() - 5 * 60 * 1000).toISOString();
const a2 = await arrive(N, code, 'idea', I1, seen);
ok('someone who signed up after opening the link is a new member', a2.new_member === true);
ok('sharer told a new member joined', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'spread_new_member'`, [S])).n === 1);
await as(S, async () => { ok('the sharer sees them on their way', (await one(`select get_my_spread('week') m`)).m.on_their_way === 1); });
await as(N, async () => { await db.query(`select set_idea_vote($1, $2, 1)`, [I1, N]); });
ok('a new member voting pays nothing yet', (await spread(S)) === 9);
await db.query(`select woi_award_impact($1, 'task_done', 10, 'proof', $2, $3, $4)`, [N, id(500), S, I1]);
ok('work the sharer confirmed does not count', (await spread(S)) === 9);
await db.query(`select woi_award_impact($1, 'task_done', 10, 'proof', $2, $3, $4)`, [N, id(501), T, I1]);
ok('their first work confirmed by someone else pays 25', (await spread(S)) === 34);
await db.query(`select woi_award_impact($1, 'task_done', 10, 'proof', $2, $3, $4)`, [N, id(502), T, I1]);
ok('only once', (await spread(S)) === 34);
await as(S, async () => { ok('no longer on their way', (await one(`select get_my_spread('week') m`)).m.on_their_way === 0); });
ok('Spread never changes Trust', (await one(`select woi_trust_score($1) n`, [S])).n === trustBefore);

// --- daily cap --------------------------------------------------------------------------
for (const u of U) await db.query(`select woi_award_spread($1, 'share_engaged', 3, 'test', $2, $3)`, [X, id(600), u]);
ok('share points stop at 30 a day', (await spread(X)) === 30);

// --- comment upvotes ----------------------------------------------------------------------
const c1 = (await one(`insert into idea_comments (idea_id, user_id, text, created_at) values ($1, $2, 'Try a tool library', now() - interval '2 hours') returning id`, [I1, C])).id;
const vote = (who, cid, dir = 1) => as(who, () => db.query(`select set_idea_comment_vote($1, $2, $3)`, [cid, who, dir]));
await vote(U[0], c1);
ok('an upvote pays the commenter 1', (await spread(C)) === 1);
await vote(U[0], c1);
ok('taking the vote back takes the point back', (await spread(C)) === 0);
await vote(U[0], c1);
ok('voting again gives it back', (await spread(C)) === 1);
await vote(U[0], c1, -1);
ok('switching to a downvote takes it back', (await spread(C)) === 0);
await vote(Y, c1);
ok('accounts under 3 days old do not count', (await spread(C)) === 0);
await as(C, async () => { await db.query(`insert into user_blocks (blocker_id, blocked_id) values ($1, $2)`, [C, U[1]]); });
await vote(U[1], c1);
ok('blocked people do not count', (await spread(C)) === 0);
for (const u of [S, V, X, T, M, ...U.slice(2)]) await db.query(`insert into idea_comment_votes (comment_id, user_id) values ($1, $2)`, [c1, u]);
ok('up to 10 a comment', (await spread(C)) === 10);
await vote(C, c1);
ok('your own upvote does not count', (await spread(C)) === 10);

const more = [];
for (let k = 0; k < 6; k++) {
  more.push((await one(`insert into idea_comments (idea_id, user_id, text, created_at) values ($1, $2, $3, now() - interval '3 hours') returning id`, [I2, C, `Point ${k}`])).id);
}
for (const cid of more) await db.query(`insert into idea_comment_votes (comment_id, user_id) values ($1, $2)`, [cid, U[11]]);
ok('one person gives you at most 5 in 30 days', (await spread(C)) === 15);
await db.query(`delete from idea_comments where id = $1`, [more[0]]);
ok('deleting a comment takes its points back', (await spread(C)) === 14);

const d = (await one(`select id from discussions where is_seed limit 1`)).id;
const dc = (await one(`insert into discussion_comments (discussion_id, user_id, content, created_at) values ($1, $2, 'Agreed', now() - interval '1 hour') returning id`, [d, V])).id;
await as(U[0], async () => { await db.query(`select set_discussion_comment_vote($1, $2, 1)`, [dc, U[0]]); });
ok('discussion comments count too', (await spread(V)) === 1);

// --- reading and privacy -----------------------------------------------------------------------
await as(S, async () => {
  const m = (await one(`select get_my_spread('week') m`)).m;
  ok('my Spread', m.points === 34 && m.rank >= 1 && m.counts.member_brought === 1 && m.counts.share_engaged === 3, JSON.stringify(m.counts));
  ok('my recent events do not name the other person', m.recent.every((r) => !('actor_id' in r)));
  ok('cannot read the events table', !!(await fails(() => db.query(`select * from spread_events`))));
  ok('cannot read who opened whose link', !!(await fails(() => db.query(`select * from share_arrivals`))));
  ok('cannot write my own total', (await one(`update profiles set spread_points = 9999 where id = $1 returning spread_points`, [S])).spread_points === 34);
  ok('members cannot list events', /moderators/.test(await fails(() => db.query(`select * from list_spread_events($1)`, [S]))));
  ok('members cannot take points back', /moderators/.test(await fails(() => db.query(`select reverse_spread(gen_random_uuid(), 'x')`))));
});
const board = await q(`select * from get_spread_board('week', 50)`);
ok('the weekly board ranks real people', board.some((r) => r.id === S && r.points === 34 && r.brought === 4));
await asAnon(async () => {
  ok('visitors can see the board', (await q(`select * from get_spread_board('month', 5)`)).length > 0);
  ok('visitors have no Spread of their own', (await one(`select get_my_spread('week') m`)).m === null);
});
await as(M, async () => {
  const ev = await q(`select * from list_spread_events($1)`, [S]);
  ok('moderators see who triggered each point', ev.length === 4 && ev.every((e) => e.actor_name));
  await db.query(`select reverse_spread($1, 'Votes from a ring of new accounts')`, [ev.find((e) => e.kind === 'member_brought').id]);
});
ok('moderators can take points back', (await spread(S)) === 9);

console.log(failed ? `\n${failed} spread check(s) failed` : '\nall spread checks passed');
process.exit(failed ? 1 : 0);
