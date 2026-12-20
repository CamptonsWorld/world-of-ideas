// Checks ban evasion: signals at sign-in, matching against banned accounts,
// holding a strong match's posts, the person's note, and the moderator's call
// (supabase/migrations/20261231950000_ban_evasion.sql).
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:evasion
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
const esc = (s) => String(s).replace(/'/g, "''");
const as = async (uid, fn, headers = {}, role = 'authenticated') => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${uid || ''}', false);
    select set_config('request.jwt.claim.role', '${role}', false); select set_config('request.headers', '${esc(JSON.stringify(headers))}', false);`);
  try { return await fn(); } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false); select set_config('request.headers', '', false);`);
  }
};
const fails = async (fn) => { try { await fn(); return false; } catch (e) { return e.message; } };
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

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
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);
for (const f of fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
}
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
console.log('migrations and seeds applied');

// --- people ----------------------------------------------------------------------
const id = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const B = id(1);   // will be banned
const F = id(2);   // B's sibling: an old account on the same laptop
const N = id(3);   // new, same email as B under dots and a +tag
const N2 = id(4);  // new, same browser as B
const N3 = id(5);  // new, same home network as B only
const OLD = id(6); // old account, same home network as B only
const S = id(7);   // moderator
const S2 = id(8);  // second moderator
const O = id(9);   // unrelated member
const people = [
  [B, 'Bad Actor', 'bad.actor+trolls@gmail.com', 200], [F, 'Sib', 'sib@example.org', 200],
  [N, 'Fresh Start', 'badactor@googlemail.com', 0], [N2, 'Another Try', 'another@example.org', 0],
  [N3, 'Neighbor', 'neighbor@example.org', 0], [OLD, 'Old Timer', 'old@example.org', 300],
  [S, 'Sam Mod', 'sam@example.org', 400], [S2, 'Sue Mod', 'sue@example.org', 400], [O, 'Ola', 'ola@example.org', 100],
];
for (const [uid, name, email, days] of people) {
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${uid}', '${email}', '{"display_name":"${name}"}');
    update profiles set created_at = now() - interval '${days} days' where id = '${uid}';`);
}
await db.exec(`update profiles set role = 'moderator' where id in ('${S}', '${S2}')`);
const signIn = async (uid, device, ip, extra = {}) => {
  await db.exec(`update account_signals set last_seen = now() - interval '1 hour' where user_id = '${uid}'`);
  return as(uid, async () => (await one(`select note_sign_in($1) r`, [device])).r, { 'cf-connecting-ip': ip, ...extra });
};
const caseOf = (uid) => one(`select * from ban_evasion_cases where user_id = $1 order by created_at desc limit 1`, [uid]);
const notes = async (uid, like) => (await one(`select count(*)::int n from notifications where user_id = $1 and message like $2`, [uid, like])).n;
const DEV_B = 'devBdevBdevBdevB01';
const ideaId = (await one(`insert into ideas (title, description, author_id, author_name) values ('Creek cleanup', 'Weekly cleanups', $1, 'Ola') returning id`, [O])).id;
const comment = (uid, text) => as(uid, () => one(
  `insert into idea_comments (idea_id, user_id, text, author) values ($1, $2, $3, 'x') returning id, held_at, held_reason`, [ideaId, uid, text]));

// --- small pieces -------------------------------------------------------------------
const norm = await one(`select woi_normalize_email('Bad.Actor+trolls@GoogleMail.com') a, woi_normalize_email('bad.actor+x@outlook.com') b, woi_normalize_email('nope') c`);
ok('gmail dots, +tags and googlemail are ignored', norm.a === 'badactor@gmail.com');
ok('other providers keep their dots but lose +tags', norm.b === 'bad.actor@outlook.com' && norm.c === null);
const ipOf = (headers) => as(O, async () => (await one(`select woi_client_ip() ip`)).ip, headers);
ok('the edge address wins', (await ipOf({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1' })) === '203.0.113.9');
ok('a forged x-forwarded-for start is ignored', (await ipOf({ 'x-forwarded-for': '6.6.6.6, 192.0.2.44' })) === '192.0.2.44');
ok('junk is ignored', (await ipOf({ 'cf-connecting-ip': 'not an ip' })) === null);
ok('report reason maps to the category', (await one(`select woi_report_category('Banned person back with a new account') c`)).c === 'ban_evasion');
ok('the rule has a name', (await one(`select woi_safety_label('ban_evasion') l`)).l === 'coming back after a ban');

// --- before the ban -----------------------------------------------------------------
const first = await signIn(B, DEV_B, '203.0.113.5');
ok('sign-in notes device, network and email', first.noted === 3);
ok('...only as hashes', (await q(`select hash from account_signals where user_id = $1`, [B])).every((r) => /^[0-9a-f]{64}$/.test(r.hash)));
ok('...and not again within minutes', (await as(B, async () => (await one(`select note_sign_in($1) r`, [DEV_B])).r, { 'cf-connecting-ip': '203.0.113.5' })).noted === 0);
await signIn(F, DEV_B, '203.0.113.5');
await signIn(OLD, 'devOLDdevOLDdevOLD1', '203.0.113.5');
ok('nothing happens while nobody is banned', (await one(`select count(*)::int n from ban_evasion_cases`)).n === 0);

// --- the ban ------------------------------------------------------------------------
await as(S, () => q(`select issue_strike($1, 'harassment', 'Targeted pile-ons', true)`, [B]));
ok('B is banned', (await one(`select is_banned from profiles where id = $1`, [B])).is_banned === true);
const fc = await caseOf(F);
ok('an older account on the same laptop is only a weak match', fc && fc.strength === 'weak' && fc.holding === false && fc.signals.join() === 'device,network', JSON.stringify(fc));
ok('...so its posts show as usual', (await comment(F, 'Count me in for Saturday')).held_at === null);
ok('an old account on the same network alone is not matched', !(await caseOf(OLD)));

// --- a new account with B's email ---------------------------------------------------
const before = await notes(S, '%Returning accounts%');
await signIn(N, 'devNdevNdevNdevN01', '198.51.100.20');
const nc = await caseOf(N);
ok('a new account with the same email is a strong match', nc && nc.strength === 'strong' && nc.holding && nc.signals.join() === 'email', JSON.stringify(nc));
ok('the person is told, without naming anyone', (await notes(N, '%checked by a moderator%linked to an account that was banned%')) === 1
   && (await notes(N, '%Bad Actor%')) === 0);
ok('moderators are told', (await notes(S, '%Returning accounts%')) === before + 1);
const held = await comment(N, 'Hi all, new here!');
ok('their comments wait for a moderator', held.held_at !== null && /New account review/.test(held.held_reason));
ok('...and show in the Safety Queue', (await as(S, () => q(`select * from safety_queue(200) where target_id = $1`, [held.id])))[0]?.held === true);
ok('...but not to other members', (await as(O, () => q(`select id from idea_comments where id = $1`, [held.id]))).length === 0);
ok('...while they still see their own', (await as(N, () => q(`select id from idea_comments where id = $1`, [held.id]))).length === 1);
const idea = await as(N, () => one(`insert into ideas (title, description, author_id) values ('Solar benches', 'Shade and charging', $1) returning id`, [N]));
ok('their ideas are flagged, not held', (await one(`select action from content_flags where target_id = $1 and category = 'ban_evasion'`, [String(idea.id)])).action === 'flag');
ok('server writes are not held', (await one(`insert into idea_comments (idea_id, user_id, text, author) values ($1, $2, 'imported', 'x') returning held_at`, [ideaId, N])).held_at === null);
await signIn(N, 'devNdevNdevNdevN01', '198.51.100.20');
ok('signing in again does not repeat the notice', (await notes(N, '%checked by a moderator%')) === 1);

// What the person can see.
const mine = await as(N, async () => (await one(`select my_account_review() r`)).r);
ok('their standing page knows', mine.under_review === true && !JSON.stringify(mine).includes(B));
ok('others are never under review for them', (await as(O, async () => (await one(`select my_account_review() r`)).r)).under_review === false);
ok("members can't ask about someone else", (await as(O, async () => (await one(`select woi_under_review($1) r`, [N])).r)) === false);
ok('a note needs a few words', /a little more/.test(await fails(() => as(N, () => q(`select explain_account_review('hi')`)))));
await as(N, () => q(`select explain_account_review('That was my old account, I made a new one after the ban. I will follow the rules.')`));
ok('one note per case', /already sent/.test(await fails(() => as(N, () => q(`select explain_account_review('One more thing to add here.')`)))));

// Locked down.
ok("members can't list cases", /forbidden/.test(await fails(() => as(O, () => q(`select * from returning_accounts()`)))));
ok("members can't read signals", /permission denied/.test(await fails(() => as(O, () => q(`select * from account_signals`)))));
ok("members can't read cases", /permission denied/.test(await fails(() => as(O, () => q(`select * from ban_evasion_cases`)))));
ok("members can't read the salt", /permission denied/.test(await fails(() => as(O, () => q(`select * from woi_signal_salt`)))));
ok("members can't run the matcher", /permission denied/.test(await fails(() => as(O, () => q(`select woi_check_returning($1)`, [N])))));
ok("members can't decide", /forbidden/.test(await fails(() => as(O, () => q(`select decide_returning_account($1, 'different_person')`, [nc.id])))));
ok("anonymous visitors can't note anything", !!(await fails(() => as(null, () => q(`select note_sign_in('xxxxxxxxxxxxxxxxxx')`), {}, 'anon'))));

// Moderators see it.
const list = await as(S, () => q(`select * from returning_accounts()`));
const row = list.find((r) => r.case_id === nc.id);
ok('moderators see the match, strongest first', list[0].strength === 'strong' && row && row.banned_id === B && row.user_held === 1);
ok("...with the person's note", /my old account/.test(row.user_note));

// --- a new account on B's laptop: same person -------------------------------------------
await signIn(N2, DEV_B, '198.51.100.31');
const n2c = await caseOf(N2);
ok('a new account on the same browser is a strong match', n2c?.strength === 'strong' && n2c.signals.join() === 'device');
const n2held = await comment(N2, 'lol you cant stop me');
await as(S, () => q(`select decide_returning_account($1, 'same_person', 'Same browser, same pile-on style')`, [n2c.id]));
const n2 = await one(`select is_banned, ban_reason from profiles where id = $1`, [N2]);
ok('"same person" bans the new account', n2.is_banned === true && /coming back after a ban/.test(n2.ban_reason));
const strike = await one(`select * from user_strikes where user_id = $1`, [N2]);
ok('...with a severe strike they can appeal', strike?.severe === true && strike.outcome === 'banned' && strike.category === 'ban_evasion');
ok('...and their held posts stay hidden', (await one(`select held_at from idea_comments where id = $1`, [n2held.id])).held_at !== null
   && (await one(`select status from content_flags where target_id = $1 and category = 'ban_evasion'`, [n2held.id])).status === 'actioned');
ok('decided cases cannot be decided again', /already decided/.test(await fails(() => as(S2, () => q(`select decide_returning_account($1, 'different_person')`, [n2c.id])))));

// --- N: not the same person ------------------------------------------------------------
const res = await as(S2, async () => (await one(`select decide_returning_account($1, 'different_person', 'Talked it through') r`, [nc.id])).r);
ok('"not the same person" brings held posts back', res.posts_back === 1 && (await one(`select held_at from idea_comments where id = $1`, [held.id])).held_at === null);
ok('...and they show to everyone', (await as(O, () => q(`select id from idea_comments where id = $1`, [held.id]))).length === 1);
ok('...and the person is told', (await notes(N, '%Your posts are visible%')) === 1);
ok('...and new posts show right away', (await comment(N, 'Thanks!')).held_at === null);
await signIn(N, 'devNdevNdevNdevN01', '198.51.100.20');
ok('the same pair is never matched again', (await one(`select count(*)::int n from ban_evasion_cases where user_id = $1`, [N])).n === 1
   && (await as(N, async () => (await one(`select my_account_review() r`)).r)).under_review === false);
ok('the decision is logged', (await q(`select 1 from moderation_actions where action = 'release' and target_id = $1 and category = 'ban_evasion'`, [N])).length === 1);

// --- networks ---------------------------------------------------------------------------
await signIn(N3, 'devN3devN3devN3dev', '203.0.113.5');
const n3c = await caseOf(N3);
ok("a new account on a banned person's network is a weak match", n3c?.strength === 'weak' && !n3c.holding && n3c.signals.join() === 'network');
ok('...with nothing held', (await comment(N3, 'Hello neighbors')).held_at === null);
// A busy network (a campus): many accounts behind one address.
const crowd = [];
for (let i = 20; i < 26; i++) {
  const uid = id(i);
  crowd.push(uid);
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${uid}', 'c${i}@example.org', '{"display_name":"C${i}"}')`);
  await signIn(uid, `devCrowd${i}devCrowd${i}`, '192.0.2.200');
}
const T = id(30);
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${T}', 't@example.org', '{"display_name":"Troll"}'); update profiles set created_at = now() - interval '100 days' where id = '${T}';`);
await signIn(T, 'devTdevTdevTdevT01', '192.0.2.200');
await as(S, () => q(`select issue_strike($1, 'spam', null, true)`, [T]));
const U = id(31);
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${U}', 'u@example.org', '{"display_name":"Student"}')`);
await signIn(U, 'devUdevUdevUdevU01', '192.0.2.200');
const crowdCases = (await one(`select count(*)::int n from ban_evasion_cases where user_id = any($1::uuid[])`, [[...crowd, U]])).n;
ok('a busy shared network matches nobody', crowdCases === 0);

// --- staff and the banned ----------------------------------------------------------------
await signIn(S2, DEV_B, '203.0.113.5');
ok('staff accounts are never matched', !(await caseOf(S2)));
ok('banned accounts still note sign-ins (more to match later)', (await signIn(B, 'devB2devB2devB2dev', '203.0.113.77')).noted === 3);

// --- clean-up ---------------------------------------------------------------------------------
await db.exec(`update account_signals set last_seen = now() - interval '40 days' where user_id = '${OLD}'`);
await db.exec(`select woi_signals_cleanup()`);
const left = await q(`select kind from account_signals where user_id = $1 order by kind`, [OLD]);
ok('network addresses go after 30 days', left.map((r) => r.kind).join() === 'device,email');
await db.exec(`update profiles set banned_at = now() - interval '400 days' where id = '${B}'; select woi_signals_cleanup();`);
ok("a year after a ban, the banned account's signals are gone", (await one(`select count(*)::int n from account_signals where user_id = $1`, [B])).n === 0);

ok('RLS on every table', (await q(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`)).length === 0);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
