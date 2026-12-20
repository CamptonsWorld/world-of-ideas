// Checks message requests and who-can-message settings
// (supabase/migrations/20261231900000_dm_message_requests.sql).
// Applies every migration and seed to an in-process Postgres (PGlite), with a
// small stand-in for Supabase Realtime.
//   npm run test:dms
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
const as = async (uid, fn, role = 'authenticated') => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${uid || ''}', false); select set_config('request.jwt.claim.role', '${role}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
};
const asService = (fn) => as(null, fn, 'service_role');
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

  -- Enough of Realtime to see the live-update hints.
  create schema realtime;
  create table realtime.sent (topic text, event text, payload jsonb, private boolean);
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language sql as $$ insert into realtime.sent values (topic, event, payload, private) $$;
  grant usage on schema realtime to anon, authenticated, service_role;
  grant all on realtime.sent to anon, authenticated, service_role;
`);
for (const f of fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
}
for (const f of ['seed.sql', 'seed_team_spaces.sql']) await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
console.log('migrations and seeds applied');

// --- people ----------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-0000000000a1'; // Ada, adult
const B = 'bbbbbbbb-0000-4000-8000-0000000000b2'; // Bo, adult
const C = 'cccccccc-0000-4000-8000-0000000000c3'; // Cy, adult stranger
const D = 'dddddddd-0000-4000-8000-0000000000d4'; // Di, in a club with Bo
const N = '11111111-0000-4000-8000-0000000000e5'; // Nell, signed up today
const T = '22222222-0000-4000-8000-0000000000f6'; // Tia, 15
const K = '33333333-0000-4000-8000-000000000007'; // Kai, 16
const S = '44444444-0000-4000-8000-000000000008'; // Sam, moderator
const Z = '55555555-0000-4000-8000-000000000009'; // Zed, admin
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@t.dev', '{"display_name":"Ada"}'), ('${B}', 'b@t.dev', '{"display_name":"Bo"}'),
  ('${C}', 'c@t.dev', '{"display_name":"Cy"}'), ('${D}', 'd@t.dev', '{"display_name":"Di"}'),
  ('${N}', 'n@t.dev', '{"display_name":"Nell"}'), ('${T}', 't@t.dev', '{"display_name":"Tia","age_band":"13-17"}'),
  ('${K}', 'k@t.dev', '{"display_name":"Kai","age_band":"13-17"}'), ('${S}', 's@t.dev', '{"display_name":"Sam"}'),
  ('${Z}', 'z@t.dev', '{"display_name":"Zed"}');`);
await db.exec(`update profiles set created_at = now() - interval '60 days' where id <> '${N}';
  update profiles set role = 'moderator' where id = '${S}';
  update profiles set role = 'admin' where id = '${Z}';`);
await db.exec(`select woi_set_age_band('${T}', '13-17'), woi_set_age_band('${K}', '13-17'), woi_set_age_band('${A}', '18+')`);
const send = (from, to, text) => as(from, () => one(
  `insert into messages (from_id, to_id, text) values ($1, $2, $3) returning *`, [from, to, text]));
const status = (from, to) => as(from, async () => (await one(`select dm_status($1) s`, [to])).s);

// --- requests ----------------------------------------------------------------------
let s = await status(A, B);
ok('a stranger lands in requests', s.state === 'request' && /one message, words only/.test(s.note));
ok('no links in a request', /Links can be sent once/.test(await fails(() => send(A, B, 'see www.mysite.com'))));
ok('no bare domains either', /Links can be sent once/.test(await fails(() => send(A, B, 'join us at t.me/spamgroup'))));
const links = await one(`select woi_has_link('I use Node.js and React. See you at 5.') a, woi_has_link('go to bit.ly/abc') b, woi_has_link('https://x.org') c, woi_has_link('e.g. this, i.e. that') d`);
ok('ordinary sentences are not links', links.a === false && links.d === false);
ok('short links and addresses are', links.b === true && links.c === true);
ok('long first messages are refused', /under 1,000/.test(await fails(() => send(A, B, 'x'.repeat(1001)))));
const r1 = await send(A, B, 'Hi Bo, I love your creek idea.');
ok('the first message is a request', r1.is_request === true && r1.request_hidden === false);
ok('one message until they answer', /request is waiting/.test(await fails(() => send(A, B, 'Hello?'))));
ok('the composer knows it is waiting', (await status(A, B)).state === 'waiting');
ok('you cannot send as someone else', /as yourself/.test(await fails(() => as(A, () => db.query(`insert into messages (from_id, to_id, text) values ($1, $2, 'hi')`, [C, B])))));
ok("you cannot ask about other people's inboxes", /forbidden/.test(await fails(() => as(A, () => db.query(`select woi_dm_state($1, $2)`, [C, B])))));

const ctx = await as(B, async () => (await one(`select message_request_context($1) c`, [A])).c);
ok('the receiver sees who is writing', ctx.joined && ctx.new_account === false && ctx.connected === false && Array.isArray(ctx.shared_clubs));

await as(B, () => db.query(`select answer_message_request($1, false)`, [A]));
ok('declining is quiet: still unread for the sender', (await one(`select read, is_request from messages where id = $1`, [r1.id])).read === false);
ok('the sender still just sees "waiting"', (await status(A, B)).state === 'waiting');
await as(B, () => db.query(`select answer_message_request($1, true)`, [A]));
ok('accepting lets them in', (await one(`select is_request from messages where id = $1`, [r1.id])).is_request === false
   && (await status(A, B)).state === 'open');
ok('and the sender can write again', (await send(A, B, 'Thanks! Here is my plan.')).is_request === false);

// Replying accepts.
const r2 = await send(C, B, 'Hey, can I help with the creek?');
await send(B, C, 'Yes please!');
ok('replying accepts the request', (await one(`select is_request from messages where id = $1`, [r2.id])).is_request === false
   && (await one(`select status from message_permissions where owner_id = $1 and other_id = $2`, [B, C])).status === 'accepted');

// Browsers can't flip request fields.
await as(B, () => db.query(`update messages set is_request = true, request_hidden = true, read = true where id = $1`, [r2.id]));
const r2b = await one(`select is_request, request_hidden, read from messages where id = $1`, [r2.id]);
ok('the receiver can only mark read', r2b.read === true && r2b.is_request === false && r2b.request_hidden === false);
const sneaky = await as(N, () => one(
  `insert into messages (from_id, to_id, text, request_hidden, is_request) values ($1, $2, 'sneaky', false, false) returning is_request, request_hidden`, [N, D]));
ok("a sender can't skip the request or unhide it", sneaky.is_request === true && sneaky.request_hidden === true);
await db.exec(`delete from messages where from_id = '${N}' and to_id = '${D}'`);

// New accounts.
const people = [];
for (let i = 0; i < 4; i++) {
  const id = `66666666-0000-4000-8000-00000000000${i}`;
  people.push(id);
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${id}', 'p${i}@t.dev', '{"display_name":"P${i}"}'); update profiles set created_at = now() - interval '60 days' where id = '${id}';`);
}
const rn = await send(N, people[0], 'hello from a new account');
ok('requests from brand-new accounts go to Hidden requests', rn.is_request && rn.request_hidden === true);
await send(N, people[1], 'hello two');
await send(N, people[2], 'hello three');
ok('new accounts can write to 3 new people a day', /up to 3 new people/.test(await fails(() => send(N, people[3], 'hello four'))));
await as(people[0], () => db.query(`insert into dm_settings (user_id, filter_requests) values ($1, false)`, [people[0]]));
await db.exec(`delete from messages where from_id = '${N}' and to_id = '${people[0]}'`);
await db.exec(`update messages set created_at = now() - interval '2 days' where from_id = '${N}'`);
ok('people can turn the filter off', (await send(N, people[0], 'hello again')).request_hidden === false);

// Settings.
await as(B, () => db.query(`insert into dm_settings (user_id, allow_from) values ($1, 'known')`, [B]));
const E = '77777777-0000-4000-8000-00000000000e';
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${E}', 'e@t.dev', '{"display_name":"Eve"}'); update profiles set created_at = now() - interval '60 days' where id = '${E}';`);
ok('"people I know": strangers are turned away, by name', /Bo only takes messages from people they know/.test(await fails(() => send(E, B, 'hi'))));
ok('...and the composer says so first', (await status(E, B)).state === 'closed');
const club = (await one(`insert into groups (name, description, leader_id) values ('Creek pals', 'x', $1) returning id`, [B])).id;
await db.query(`insert into group_members (group_id, user_id, role) values ($1, $2, 'leader') on conflict (group_id, user_id) do update set role = 'leader'`, [club, B]);
await db.query(`insert into group_members (group_id, user_id) values ($1, $2)`, [club, D]);
ok('"people I know" includes fellow club members', (await status(D, B)).state === 'open');
await as(B, () => db.query(`update dm_settings set allow_from = 'connections' where user_id = $1`, [B]));
ok('"connections only" turns club members away too', (await status(D, B)).state === 'closed');
ok('people Bo already talks with still get through', (await status(A, B)).state === 'open' && (await status(C, B)).state === 'open');
await as(B, () => db.query(`update dm_settings set allow_from = 'anyone' where user_id = $1`, [B]));

// Teens.
ok('adults cannot send requests to teens', (await status(A, T)).state === 'closed');
const teenNote = (await status(A, T)).note;
ok("...and the note doesn't give away anyone's age", !/\b(teens?|age|minors?|18)\b/i.test(teenNote) && /people they know/.test(teenNote));
ok('teens can send requests to teens', (await send(K, T, 'hi from Kai')).is_request === true);
await db.exec(`insert into connections (requester_id, addressee_id, status) values ('${A}', '${T}', 'accepted')`);
ok('connected adults can write', (await status(A, T)).state === 'open');
ok('staff can always write', (await status(S, T)).state === 'open');

// Blocks.
await as(B, () => db.query(`insert into user_blocks (blocker_id, blocked_id) values ($1, $2)`, [B, C]));
ok('blocked people cannot message', (await status(C, B)).state === 'blocked' && /can't message/.test(await fails(() => send(C, B, 'hi'))));
ok('blocking works both ways in the composer', (await status(B, C)).state === 'blocked');

// --- live updates ----------------------------------------------------------------------
await db.exec(`delete from realtime.sent`);
const r3 = await send(D, A, 'Hi Ada, I run the seed library.');
ok('a request reaches both inboxes live', (await q(`select topic from realtime.sent order by topic`)).map((x) => x.topic).join() === `user:${A},user:${D}`);
await db.exec(`delete from realtime.sent`);
await as(A, () => db.query(`select answer_message_request($1, true)`, [D]));
ok('accepting tells the sender live too', (await q(`select 1 from realtime.sent where topic = $1`, [`user:${D}`])).length === 1
   && (await one(`select is_request from messages where id = $1`, [r3.id])).is_request === false);

// --- phone alerts ------------------------------------------------------------------------
await db.exec(`update feature_flags set state = 'on' where key = 'phone_app'`);
for (const u of [A, people[1]]) {
  await db.query(`insert into push_subscriptions (user_id, endpoint, p256dh, auth_secret) values ($1, $2, $3, $4)`,
    [u, `https://fcm.googleapis.com/fcm/send/${u}`, 'B'.repeat(87), 'a'.repeat(22)]);
}
const P = '88888888-0000-4000-8000-000000000088';
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${P}', 'pia@t.dev', '{"display_name":"Pia"}'); update profiles set created_at = now() - interval '60 days' where id = '${P}';`);
await send(P, A, 'Hi Ada, I saw your talk.');
const alert = await one(`select title, body from push_queue where user_id = $1 order by created_at desc limit 1`, [A]);
ok('a request alert says it is a request, without the words', alert?.title === 'Message request' && /Pia wants to send you a message/.test(alert.body)
   && !/talk/.test(alert.body), JSON.stringify(alert));
const N2 = '99999999-0000-4000-8000-000000000099';
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${N2}', 'n2@t.dev', '{"display_name":"Newbie"}')`);
const before = (await one(`select count(*)::int n from push_queue where user_id = $1`, [people[1]])).n;
const hid = await send(N2, people[1], 'Earn money fast, write back');
ok('a hidden request never buzzes a phone', hid.request_hidden === true
   && (await one(`select count(*)::int n from push_queue where user_id = $1`, [people[1]])).n === before);

ok('RLS on every table', (await q(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`)).length === 0);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
