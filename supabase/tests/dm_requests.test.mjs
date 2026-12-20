// Checks message requests, who-can-message settings, photos in messages and
// photo safety checks (supabase/migrations/20261231720000_dm_requests_and_photo_checks.sql).
// Applies every migration and seed to an in-process Postgres (PGlite), with
// small stand-ins for Supabase Storage and Realtime.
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

  -- Enough of Supabase Storage for the bucket rules to run.
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now());
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
    name text not null, owner uuid default auth.uid(), metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now(),
    unique (bucket_id, name));
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)] $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  grant select on storage.buckets to anon, authenticated, service_role;

  -- And of Realtime, to see the live-update hints.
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

ok('photo buckets exist and are private', (await q(`select id from storage.buckets where id in ('dm-photos', 'photo-quarantine') and not public`)).length === 2);
ok('photos in messages start switched off', (await one(`select state from feature_flags where key = 'dm_photos'`)).state === 'off');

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
const send = (from, to, text, photo = null) => as(from, () => one(
  `insert into messages (from_id, to_id, text, photo_path) values ($1, $2, $3, $4) returning *`, [from, to, text, photo]));
const status = (from, to) => as(from, async () => (await one(`select dm_status($1) s`, [to])).s);

// --- requests ----------------------------------------------------------------------
let s = await status(A, B);
ok('a stranger lands in requests', s.state === 'request' && /one message, words only/.test(s.note) && s.photos === false);
ok('no links in a request', /Links can be sent once/.test(await fails(() => send(A, B, 'see www.mysite.com'))));
ok('no bare domains either', /Links can be sent once/.test(await fails(() => send(A, B, 'join us at t.me/spamgroup'))));
const links = await one(`select woi_has_link('I use Node.js and React. See you at 5.') a, woi_has_link('go to bit.ly/abc') b, woi_has_link('https://x.org') c, woi_has_link('e.g. this, i.e. that') d`);
ok('ordinary sentences are not links', links.a === false && links.d === false);
ok('short links and addresses are', links.b === true && links.c === true);
ok('no photos in a request', /Photos can be sent once/.test(await fails(() => send(A, B, '', `${A}/abcdefgh.webp`))));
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

// Browsers can't flip request or photo fields.
await as(B, () => db.query(`update messages set is_request = true, request_hidden = true, photo_state = 'clear', read = true where id = $1`, [r2.id]));
const r2b = await one(`select is_request, request_hidden, photo_state, read from messages where id = $1`, [r2.id]);
ok('the receiver can only mark read', r2b.read === true && r2b.is_request === false && r2b.request_hidden === false && r2b.photo_state === null);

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

// --- photos in messages ----------------------------------------------------------------
const upload = (uid, name, bucket = 'dm-photos', mime = 'image/webp') => as(uid, () => db.query(
  `insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, $3, $4)`,
  [bucket, name, uid, JSON.stringify({ mimetype: mime, size: 1000, eTag: `"${name}"` })]));
ok('uploads are refused while the switch is off', !!(await fails(() => upload(A, `${A}/photo0001.webp`))));
ok('photo messages are refused while the switch is off', /switched on/.test(await fails(() => send(A, B, '', `${A}/photo0001.webp`))));
await db.exec(`update feature_flags set state = 'on' where key = 'dm_photos'`);
ok('the composer offers photos once it is on', (await status(A, B)).photos === true);
ok("you can't upload into someone else's folder", !!(await fails(() => upload(A, `${B}/photo0001.webp`))));
await upload(A, `${A}/photo0001.webp`);
ok("you can't send a photo you didn't upload", /didn't finish uploading/.test(await fails(() => send(A, B, '', `${A}/missing01.webp`))));
ok("you can't send someone else's file", /can't be sent/.test(await fails(() => send(A, B, '', `${B}/photo0001.webp`))));
const p1 = await send(A, B, '', `${A}/photo0001.webp`);
ok('a photo can go without words', p1.photo_path && p1.text === '');
ok('with AI off it shows right away, unchecked', p1.photo_state === 'unchecked');
const chk1 = await one(`select * from photo_checks where id = $1`, [p1.photo_check_id]);
ok('the photo is listed for a check anyway', chk1.status === 'pending' && chk1.source === 'dm' && chk1.owner_id === A);
ok('one photo, one message', /already sent/.test(await fails(() => send(A, B, 'again', `${A}/photo0001.webp`))));
const canRead = (uid, name, bucket = 'dm-photos') => as(uid, async () => (await q(`select 1 from storage.objects where bucket_id = $1 and name = $2`, [bucket, name])).length === 1);
ok('the receiver can load it', await canRead(B, `${A}/photo0001.webp`));
ok('nobody else can', !(await canRead(C, `${A}/photo0001.webp`)) && !(await canRead(D, `${A}/photo0001.webp`)));
ok('moderators can', await canRead(S, `${A}/photo0001.webp`));
await as(A, () => db.query(`delete from storage.objects where bucket_id = 'dm-photos' and name = $1`, [`${A}/photo0001.webp`]));
ok('a sent photo cannot be deleted (it is the record)', await canRead(A, `${A}/photo0001.webp`));
await upload(A, `${A}/unsent001.webp`);
await as(A, () => db.query(`delete from storage.objects where bucket_id = 'dm-photos' and name = $1`, [`${A}/unsent001.webp`]));
ok('an upload that was never sent can be deleted', !(await canRead(A, `${A}/unsent001.webp`)));
ok("message photo fields can't be set by hand", /can't be sent/.test(await fails(() => as(A, () => db.query(
  `insert into messages (from_id, to_id, text, photo_path, photo_state) values ($1, $2, '', 'elsewhere/x.webp', 'clear')`, [A, B])))));

// With Claude switched on, photos wait for the check.
await db.exec(`update ai_settings set enabled = true where id = 1`);
await upload(A, `${A}/photo0002.webp`);
const p2 = await send(A, B, 'look', `${A}/photo0002.webp`);
ok('with AI on, a new photo waits', p2.photo_state === 'pending' && !(await canRead(B, `${A}/photo0002.webp`)));
ok('...the sender still sees it', await canRead(A, `${A}/photo0002.webp`));

// --- the photo job (service role) ---------------------------------------------------------
await upload(B, `${B}/avatar.png`, 'avatars', 'image/png');
await upload(C, `posts/${C}/pic1.webp`, 'idea-images', 'image/webp');
await upload(C, `posts/${C}/notes.txt`, 'idea-images', 'text/plain');
ok('members cannot run the photo job', !!(await fails(() => as(A, () => db.query(`select founder_ai_photo_work(10)`)))));
ok('members cannot record verdicts', !!(await fails(() => as(A, () => db.query(`select founder_ai_record_photo($1, 'ok', null, 1, 'fine', 'x')`, [p2.photo_check_id])))));
const work = await asService(async () => (await one(`select founder_ai_photo_work(10) w`)).w);
ok('the job lists new pictures from the site buckets', work.swept === 2, JSON.stringify(work.swept));
ok('message photos are checked first', work.checks[0].source === 'dm' && work.checks.length === 4 && work.ai === true);
ok('checks are leased', (await one(`select count(*)::int n from photo_checks where status = 'checking'`)).n === 4);
const again = await asService(async () => (await one(`select founder_ai_photo_work(10) w`)).w);
ok('a second run does not hand out the same photos', again.checks.length === 0 && again.swept === 0);

const sha = (c) => c.repeat(64);
const hash = (id, h) => asService(async () => (await one(`select founder_ai_photo_hash($1, $2) r`, [id, h])).r);
const verdict = (id, v, cat, reason, conf = 0.9) => asService(async () => (await one(
  `select founder_ai_record_photo($1, $2, $3, $4, $5, 'claude-haiku-5-5') r`, [id, v, cat, conf, reason])).r);
await db.exec(`delete from realtime.sent`);
ok('a new fingerprint is not decided', (await hash(p2.photo_check_id, sha('a'))).decided === false);
await verdict(p2.photo_check_id, 'ok', 'none', 'A creek at sunset.');
ok('a passed photo shows', (await one(`select photo_state from messages where id = $1`, [p2.id])).photo_state === 'clear'
   && await canRead(B, `${A}/photo0002.webp`));
ok('the inbox hears about it', (await q(`select 1 from realtime.sent where topic = $1`, [`user:${B}`])).length >= 1);

const avatar = await one(`select * from photo_checks where bucket = 'avatars'`);
const post = await one(`select * from photo_checks where bucket = 'idea-images'`);
ok('a repeat of a passed photo reuses the answer', (await hash(avatar.id, sha('a'))).decided === true
   && (await one(`select status, checked_by from photo_checks where id = $1`, [avatar.id])).checked_by === 'repeat');

// Sensitive.
await upload(A, `${A}/photo0003.webp`);
const p3 = await send(A, B, '', `${A}/photo0003.webp`);
await asService(() => db.query(`select founder_ai_photo_work(10)`));
await hash(p3.photo_check_id, sha('b'));
await verdict(p3.photo_check_id, 'sensitive', 'graphic', 'A bloody injury from a bike crash.');
ok('a sensitive photo still shows (blurred in the app)', (await one(`select photo_state from messages where id = $1`, [p3.id])).photo_state === 'sensitive'
   && await canRead(B, `${A}/photo0003.webp`));
ok('...and a moderator gets a look', (await q(`select 1 from content_flags where target_type = 'photo' and target_id = $1 and action = 'flag'`, [p3.photo_check_id])).length === 1);

// Hold.
await hash(post.id, sha('c'));
const held = await verdict(post.id, 'hold', 'sexual', 'Nudity.');
ok('a risky photo is held and moved out of sight', held.status === 'held' && held.action === 'quarantine');
ok('its owner is told', (await q(`select 1 from notifications where user_id = $1 and type = 'safety' and message like '%photo is hidden%'`, [C])).length === 1);
await asService(() => db.query(`select founder_ai_photo_moved($1, 'quarantine')`, [post.id]));
ok('the job confirms the move', (await one(`select quarantined, action_needed from photo_checks where id = $1`, [post.id])).quarantined === true);
const queue = await as(S, () => q(`select * from safety_queue(100) where target_type = 'photo'`));
const qi = queue.find((x) => x.target_id === post.id);
ok('held photos are in the Safety Queue', qi && qi.held === true && /Photo in an idea or post: Nudity/.test(qi.preview) && qi.author_id === C, JSON.stringify(qi?.preview));
ok('sensitive ones too', queue.some((x) => x.target_id === p3.photo_check_id));

// A moderator brings it back.
await as(S, () => db.query(`select moderate_content('photo', $1, 'release', null, 'none', 'Art, not nudity')`, [post.id]));
const back = await one(`select status, action_needed, held_at from photo_checks where id = $1`, [post.id]);
ok('"leave it up" restores the photo', back.status === 'clear' && back.action_needed === 'restore' && back.held_at === null);
await asService(() => db.query(`select founder_ai_photo_moved($1, 'restore')`, [post.id]));
ok('...and the job moves it back', (await one(`select quarantined, action_needed from photo_checks where id = $1`, [post.id])).quarantined === false);
ok('the owner hears it is visible again', (await q(`select 1 from notifications where user_id = $1 and message like '%visible again%'`, [C])).length === 1);

// A moderator removes one.
await upload(A, `${A}/photo0004.webp`);
const p4 = await send(A, B, '', `${A}/photo0004.webp`);
await asService(() => db.query(`select founder_ai_photo_work(10)`));
await hash(p4.photo_check_id, sha('d'));
await verdict(p4.photo_check_id, 'hold', 'harassment', 'A photo of a threatening note.');
await asService(() => db.query(`select founder_ai_photo_moved($1, 'quarantine')`, [p4.photo_check_id]));
ok('a held message photo is hidden from the receiver', (await one(`select photo_state from messages where id = $1`, [p4.id])).photo_state === 'held'
   && !(await canRead(B, `${A}/photo0004.webp`)));
await as(S, () => db.query(`select moderate_content('photo', $1, 'remove', 'harassment', 'none', 'Threat')`, [p4.photo_check_id]));
const gone = await one(`select status, quarantined, purge_after, action_needed from photo_checks where id = $1`, [p4.photo_check_id]);
ok('"remove" keeps the record and marks it removed', gone.status === 'removed' && gone.quarantined === true && gone.purge_after !== null);
ok('the message shows it was removed', (await one(`select photo_state from messages where id = $1`, [p4.id])).photo_state === 'removed');
ok('its fingerprint is remembered', (await one(`select category from blocked_photos where sha256 = $1`, [sha('d')])).category === 'harassment');
ok('the moderator action is logged', (await q(`select 1 from moderation_actions where target_type = 'photo' and target_id = $1 and action = 'remove'`, [p4.photo_check_id])).length === 1);

ok('moderators can find a removed photo for the record', (await as(S, async () => (await one(`select staff_photo_location('photo', $1) l`, [p4.photo_check_id])).l)).bucket === 'photo-quarantine');
ok('...and the photo in a reported message', (await as(S, async () => (await one(`select staff_photo_location('message', $1) l`, [p3.id])).l)).path === `${A}/photo0003.webp`);
ok('members cannot', /forbidden/.test(await fails(() => as(B, () => db.query(`select staff_photo_location('message', $1)`, [p3.id])))));

// The same file again.
await upload(D, `${D}/copy0001.png`, 'avatars', 'image/png');
await asService(() => db.query(`select founder_ai_photo_work(10)`));
const copy = await one(`select id from photo_checks where path = $1`, [`${D}/copy0001.png`]);
const hc = await hash(copy.id, sha('d'));
ok('a copy of a removed photo is held without asking Claude', hc.decided === true && hc.status === 'held' && hc.action === 'quarantine'
   && (await one(`select checked_by from photo_checks where id = $1`, [copy.id])).checked_by === 'fingerprint');

// Child safety.
await upload(K, `${K}/avatar.png`, 'avatars', 'image/png');
await asService(() => db.query(`select founder_ai_photo_work(10)`));
const cs = await one(`select id from photo_checks where path = $1`, [`${K}/avatar.png`]);
await hash(cs.id, sha('e'));
const before = (await one(`select count(*)::int n from notifications where user_id = $1`, [K])).n;
const esc = await verdict(cs.id, 'escalate', 'child_safety', 'Possible child safety concern.');
ok('child-safety photos are held', esc.status === 'held' && esc.action === 'quarantine');
ok("...admins are told", (await q(`select 1 from notifications where user_id = $1 and message like '%child safety%'`, [Z])).length === 1);
ok("...and the uploader isn't", (await one(`select count(*)::int n from notifications where user_id = $1`, [K])).n === before);
ok('they sort first in the queue', (await as(S, () => q(`select target_id, severity from safety_queue(100)`)))[0].target_id === cs.id);

// Housekeeping.
await db.exec(`update photo_checks set purge_after = now() - interval '1 minute' where id = '${p4.photo_check_id}'`);
const purge = await asService(async () => (await one(`select founder_ai_photo_work(10) w`)).w);
ok('removed files are deleted after their wait', purge.moves.some((m) => m.id === p4.photo_check_id && m.action === 'delete'));
await asService(() => db.query(`select founder_ai_photo_moved($1, 'delete')`, [p4.photo_check_id]));
ok('...once', (await one(`select purged_at from photo_checks where id = $1`, [p4.photo_check_id])).purged_at !== null);
await upload(A, `${A}/photo0005.webp`);
const p5 = await send(A, B, '', `${A}/photo0005.webp`);
await db.exec(`update photo_checks set attempts = 3, status = 'checking', lease_until = now() - interval '1 minute' where id = '${p5.photo_check_id}'`);
await asService(() => db.query(`select founder_ai_photo_work(10)`));
ok('a photo that fails three times is shown unchecked', (await one(`select photo_state from messages where id = $1`, [p5.id])).photo_state === 'unchecked');
await upload(A, `${A}/photo0006.webp`);
const p6 = await send(A, B, '', `${A}/photo0006.webp`);
await db.exec(`update messages set created_at = now() - interval '20 minutes' where id = '${p6.id}'`);
ok('a photo waits at most 15 minutes for a check', await canRead(B, `${A}/photo0006.webp`));

// What owners and others can see.
ok('owners see the checks on their photos', (await as(C, () => q(`select id from photo_checks`))).length === 1);
ok('others see none', (await as(E, () => q(`select id from photo_checks`))).length === 0);
ok('moderators see them all', (await as(S, () => q(`select id from photo_checks`))).length >= 6);
ok('members cannot change checks', /permission denied/.test(await fails(() => as(C, () => db.query(`update photo_checks set status = 'held' where owner_id = $1`, [C])))));
ok('a reported photo message says so in the queue', /\[Photo\]/.test((await one(`select preview from woi_report_target('message', $1)`, [p3.id])).preview));

// AI settings know the job.
const b = await as(Z, async () => (await one(`select set_ai_settings('{"jobs":{"photo_review":false},"models":{"photo_review":"claude-haiku-5-5"}}') b`)).b);
ok('admins can switch the photo job', b.jobs.photo_review === false && b.models.photo_review === 'claude-haiku-5-5');
ok('photo calls are logged like the rest', !(await fails(() => asService(() => db.query(
  `select founder_ai_log_usage('photo_review', 'claude-haiku-5-5', 1300, 80, 0, 0, 0.02)`)))));
await upload(A, `${A}/photo0007.webp`);
ok('with the photo job off, new photos show unchecked', (await send(A, B, '', `${A}/photo0007.webp`)).photo_state === 'unchecked');

ok('RLS on every table', (await q(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`)).length === 0);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
