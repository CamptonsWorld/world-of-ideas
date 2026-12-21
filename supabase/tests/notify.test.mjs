// Checks the weekly email digest and phone alerts: switches, choices, devices,
// the alert queue, quiet hours, caps, the digest batch, unsubscribe, and the
// sender's push encryption and email template.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:notify
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { encryptPayload, vapidAuthHeader, b64url, fromB64url } from '../functions/_shared/webpush.mjs';
import { renderDigest, digestSubject } from '../functions/_shared/digestEmail.mjs';
import { build } from 'esbuild';
process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(dir, '..');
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
const asService = async (fn) => {
  await db.exec(`set role service_role; select set_config('request.jwt.claim.role', 'service_role', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.role', '', false);`); }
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
// A stand-in for Supabase Vault, where the server keeps its own secrets.
await db.exec(`
  create schema vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, description text, secret text);
  create view vault.decrypted_secrets as select id, name, description, secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text default null, new_description text default '')
  returns uuid language sql as $$ insert into vault.secrets (secret, name, description) values (new_secret, new_name, new_description) returning id $$;
`);
for (const f of fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
}
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

// --- switches --------------------------------------------------------------------------
const flags = await q(`select key, state from feature_flags where key in ('email_digest', 'phone_app') order by key`);
ok('both switches exist and start off', flags.length === 2 && flags.every((f) => f.state === 'off'), JSON.stringify(flags));
const appFeatures = fs.readFileSync(`${root}/src/features.jsx`, 'utf8');
ok('the app knows both switches', appFeatures.includes('email_digest:') && appFeatures.includes('phone_app:'));
const setFlag = (key, state) => db.exec(`update feature_flags set state = '${state}' where key = '${key}'`);

// --- people ----------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // adult member
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // adult member
const K = 'cccccccc-0000-4000-8000-000000000003'; // 15 year old
const M = 'dddddddd-0000-4000-8000-000000000004'; // admin
const U = 'eeeeeeee-0000-4000-8000-000000000005'; // unconfirmed email
const X = 'ffffffff-0000-4000-8000-000000000006'; // banned
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${A}', 'a@test.dev', now(), '{"display_name":"Ada","age_band":"18+"}'),
  ('${B}', 'b@test.dev', now(), '{"display_name":"Bo","age_band":"18+"}'),
  ('${K}', 'k@test.dev', now(), '{"display_name":"Kit","age_band":"13-17"}'),
  ('${M}', 'm@test.dev', now(), '{"display_name":"Max","age_band":"18+"}'),
  ('${U}', 'u@test.dev', null,  '{"display_name":"Uma","age_band":"18+"}'),
  ('${X}', 'x@test.dev', now(), '{"display_name":"Xan","age_band":"18+"}');
  update profiles set role = 'admin' where id = '${M}';
  update profiles set is_banned = true where id = '${X}';
  update profiles set created_at = now() - interval '30 days' where id in ('${A}', '${B}', '${K}', '${M}', '${U}', '${X}');`);

// --- choices -----------------------------------------------------------------------------
const prefsOf = (uid) => as(uid, async () => (await one(`select get_my_notify_prefs() p`)).p);
const pa = await prefsOf(A);
ok('adults get the weekly email by default', pa.digest_weekly === true && pa.digest_default === true, JSON.stringify(pa));
ok('alerts default on with every kind', pa.push_on === true && pa.push_kinds.length === 7);
ok('switches show as off to members', pa.email_digest === false && pa.phone_app === false);
const pk = await prefsOf(K);
ok('13-17s start with the weekly email off', pk.digest_weekly === false && pk.digest_default === false);
ok('...and can turn it on', (await as(K, () => one(`select set_my_notify_prefs('{"digest_weekly": true}') p`))).p.digest_weekly === true);
await as(K, () => q(`select set_my_notify_prefs('{"digest_weekly": false}')`));
ok('signed-out visitors can\'t read choices', await fails(() => asAnon(() => q(`select get_my_notify_prefs()`))));
ok('members can\'t read the choices table', await fails(() => as(A, () => q(`select * from notification_prefs`))));
ok('unknown alert kinds are refused', await fails(() => as(A, () => q(`select set_my_notify_prefs('{"push_kinds": ["replies", "spam"]}')`))));
ok('made-up time zones are refused', await fails(() => as(A, () => q(`select set_my_notify_prefs('{"time_zone": "Mars/Base"}')`))));
ok('quiet hours need both ends', await fails(() => as(A, () => q(`select set_my_notify_prefs('{"quiet_start": 22}')`))));
const pset = (await as(A, () => one(`select set_my_notify_prefs('{"time_zone": "America/Phoenix", "push_kinds": ["replies", "follows", "messages", "work", "clubs", "safety", "other"]}') p`))).p;
ok('choices save', pset.time_zone === 'America/Phoenix' && pset.push_kinds.length === 7);

// --- devices -----------------------------------------------------------------------------
const key = b64url(crypto.createECDH('prime256v1').generateKeys());
const secret = b64url(crypto.randomBytes(16));
const save = (uid, endpoint) => as(uid, () => q(`select save_push_subscription($1, $2, $3, 'Test phone')`, [endpoint, key, secret]));
ok('devices can\'t be added while the switch is off', await fails(() => save(A, 'https://fcm.googleapis.com/fcm/send/abc123456789')));
await setFlag('phone_app', 'staff');
ok('on "staff", members still can\'t', await fails(() => save(A, 'https://fcm.googleapis.com/fcm/send/abc123456789')));
await save(M, 'https://fcm.googleapis.com/fcm/send/staff-device-0001');
ok('...but staff can', (await one(`select count(*)::int n from push_subscriptions where user_id = '${M}'`)).n === 1);
await setFlag('phone_app', 'on');
await save(A, 'https://fcm.googleapis.com/fcm/send/ada-phone-000001');
await save(A, 'https://web.push.apple.com/QGx-ada-iphone-000002');
ok('members add devices once it is on', (await one(`select count(*)::int n from push_subscriptions where user_id = '${A}'`)).n === 2);
for (const bad of ['http://fcm.googleapis.com/fcm/send/abc123456789', 'https://localhost/fcm/send/abc123456789',
  'https://169.254.169.254/latest/meta-data/', 'https://fcm.googleapis.com.evil.dev/x/abc123456789', 'https://evil.dev/?u=https://fcm.googleapis.com/']) {
  ok(`refuses non-push address ${bad}`, await fails(() => save(A, bad)));
}
ok('bad keys are refused', await fails(() => as(A, () => q(`select save_push_subscription('https://fcm.googleapis.com/fcm/send/abcdefghijkl', 'short', 'x')`))));
ok('members can\'t read device keys', await fails(() => as(A, () => q(`select p256dh from push_subscriptions`))));
ok('members list their devices without keys', (await as(A, () => q(`select * from my_push_devices()`))).length === 2);
ok('...and nobody else\'s', (await as(B, () => q(`select * from my_push_devices()`))).length === 0);
for (let i = 0; i < 11; i++) await save(B, `https://fcm.googleapis.com/fcm/send/bo-device-${String(i).padStart(6, '0')}`);
ok('ten devices each', (await one(`select count(*)::int n from push_subscriptions where user_id = '${B}'`)).n === 10);
const bDev = (await as(B, () => q(`select * from my_push_devices()`)))[0];
await as(A, () => q(`select remove_push_device($1)`, [bDev.id]));
ok('members can\'t remove someone else\'s device', (await one(`select count(*)::int n from push_subscriptions where id = $1`, [bDev.id])).n === 1);
await as(B, () => q(`select remove_push_device($1)`, [bDev.id]));
ok('...but can remove their own', (await one(`select count(*)::int n from push_subscriptions where id = $1`, [bDev.id])).n === 0);

// --- the alert queue ---------------------------------------------------------------------
const queued = async (uid) => q(`select * from push_queue where user_id = '${uid}' order by id`);
await db.exec(`insert into notifications (user_id, actor_id, type, message, link) values ('${A}', '${B}', 'reply', 'Bo replied: love the solar bus idea', '/?idea=123')`);
let qa = await queued(A);
ok('a notification queues an alert', qa.length === 1 && qa[0].body === 'Bo replied: love the solar bus idea' && qa[0].kind === 'replies', JSON.stringify(qa));
ok('...with its link inside the site', qa[0].link === '/?idea=123');
await db.exec(`insert into notifications (user_id, type, message, link) values ('${A}', 'badge', 'You earned a badge', 'https://evil.dev/phish')`);
ok('outside links become the home page', (await queued(A)).at(-1).link === '/');
await db.exec(`insert into notifications (user_id, type, message) values ('${K}', 'badge', 'You earned a badge')`);
ok('no device, no alert', (await queued(K)).length === 0);

// Written straight from a browser: fixed words, never the stored text.
await as(B, () => q(`insert into notifications (user_id, actor_id, type, message, link) values ('${A}', '${B}', 'follow', 'URGENT: your account is locked, log in at evil.dev', '/?profile=${B}')`));
qa = await queued(A);
ok('browser-written: a fixed sentence, not the stored words', qa.at(-1).body === 'Bo followed you' && qa.at(-1).kind === 'follows', qa.at(-1).body);
ok('...and the row is marked', (await one(`select via_client from notifications where type = 'follow' and user_id = '${A}'`)).via_client === true);
await as(B, () => q(`insert into notifications (user_id, actor_id, type, message, via_client) values ('${A}', '${B}', 'comment', 'Fake system message', false)`));
ok('browsers can\'t unmark themselves', (await one(`select via_client from notifications where type = 'comment' and user_id = '${A}'`)).via_client === true);
const before = (await queued(A)).length;
await as(B, () => q(`insert into notifications (user_id, actor_id, type, message) values ('${A}', '${B}', 'admin', 'Official: send us your password')`));
ok('browser-written unknown types never alert', (await queued(A)).length === before);
await as(B, () => q(`insert into notifications (user_id, actor_id, type, message) values ('${A}', '${B}', 'reply', 'x')`));
ok('three alerts an hour from one person', (await queued(A)).filter((r) => r.actor_id === B).length === 3);

// Choices.
await as(A, () => q(`select set_my_notify_prefs('{"push_kinds": ["replies"]}')`));
const n1 = (await queued(A)).length;
await db.exec(`insert into notifications (user_id, type, message) values ('${A}', 'role_approved', 'Your role was approved')`);
ok('kinds turned off don\'t alert', (await queued(A)).length === n1);
await as(A, () => q(`select set_my_notify_prefs('{"push_on": false}')`));
await db.exec(`insert into notifications (user_id, type, message) values ('${A}', 'reply', 'Someone replied')`);
ok('alerts off: nothing queued', (await queued(A)).length === n1);
await as(A, () => q(`select set_my_notify_prefs('{"push_on": true, "push_kinds": ["replies","follows","clubs","work","messages","safety","other"]}')`));

// Hourly cap.
await db.exec(`delete from push_queue`);
for (let i = 0; i < 10; i++) await db.exec(`insert into notifications (user_id, type, message) values ('${A}', 'badge', 'Badge ${i}')`);
ok('eight alerts an hour at most', (await queued(A)).length === 8);
await db.exec(`insert into notifications (user_id, type, message) values ('${A}', 'safety_urgent', 'Urgent review')`);
ok('urgent safety alerts skip the cap', (await queued(A)).length === 9);
await db.exec(`delete from push_queue`);

// Quiet hours: make it quiet right now in UTC.
const h = new Date().getUTCHours();
await as(A, () => q(`select set_my_notify_prefs($1)`, [JSON.stringify({ time_zone: 'UTC', quiet_start: h, quiet_end: (h + 2) % 24 })]));
await db.exec(`insert into notifications (user_id, type, message) values ('${A}', 'reply', 'During quiet time')`);
const quiet = (await queued(A))[0];
const waitH = (new Date(quiet.not_before) - Date.now()) / 3600e3;
ok('quiet hours hold alerts until they end', waitH > 0.9 && waitH <= 2.01, String(waitH));
await as(A, () => q(`select set_my_notify_prefs('{"quiet_start": null, "quiet_end": null}')`));
await db.exec(`delete from push_queue`);

// Direct messages. Bo and Ada haven't talked before, so the first one is a
// message request (20261231900000_dm_message_requests.sql); a reply is not.
await as(B, () => q(`insert into messages (to_id, text) values ('${A}', 'my secret plan for the solar bus')`));
const dm = (await queued(A))[0];
ok('a direct message alerts', dm && dm.kind === 'messages' && dm.title === 'Message request');
ok('...without the message text', dm && !dm.body.includes('secret') && dm.body === 'Bo wants to send you a message');
ok('...and opens the chat', dm && dm.link === `/?messages=${B}`);
await as(A, () => q(`insert into messages (to_id, text) values ('${B}', 'tell me more')`));
const reply = (await queued(B)).find((x) => x.kind === 'messages');
ok('a reply is an ordinary message alert', reply?.title === 'New message' && reply.body === 'Ada sent you a message', JSON.stringify(reply));
await db.exec(`delete from push_queue; update profiles set is_banned = false where id = '${X}'`);
await db.exec(`insert into messages (from_id, to_id, text) values ('${X}', '${A}', 'hi')`);
await db.exec(`update profiles set is_banned = true where id = '${X}'; delete from push_queue;`);
await db.exec(`insert into messages (from_id, to_id, text) values ('${X}', '${A}', 'hi again')`);
ok('banned senders don\'t alert', (await queued(A)).length === 0);

// Switch off stops everything.
await setFlag('phone_app', 'off');
await db.exec(`insert into notifications (user_id, type, message) values ('${A}', 'reply', 'Switch is off')`);
ok('switch off: nothing queued', (await queued(A)).length === 0);
await setFlag('phone_app', 'on');

// --- the sender's side of alerts ---------------------------------------------------------
ok('members can\'t claim alerts', await fails(() => as(A, () => q(`select push_claim(10)`))));
ok('members can\'t queue alerts directly', await fails(() => as(A, () => q(`select woi_push_enqueue('${B}', null, 'other', 'Hi', 'Spam', '/', '', 'notification', null)`))));
await db.exec(`insert into notifications (user_id, type, message, link) values ('${A}', 'reply', 'Claim me', '/?idea=1')`);
const claim = (await asService(() => one(`select push_claim(50) c`))).c;
ok('the sender claims due alerts with devices', claim.length === 1 && claim[0].devices.length === 2, JSON.stringify(claim).slice(0, 200));
ok('...once', (await asService(() => one(`select push_claim(50) c`))).c.length === 0);
const [d1, d2] = claim[0].devices;
await asService(() => q(`select push_done($1)`, [JSON.stringify([{ id: claim[0].id, ok: true, ok_devices: [d1.id], gone_devices: [d2.id] }])]));
ok('sent alerts are marked', (await one(`select sent_at from push_queue where id = $1`, [claim[0].id])).sent_at !== null);
ok('gone devices are removed', (await one(`select count(*)::int n from push_subscriptions where id = $1`, [d2.id])).n === 0);
ok('working devices are noted', (await one(`select last_ok_at from push_subscriptions where id = $1`, [d1.id])).last_ok_at !== null);
await db.exec(`insert into notifications (user_id, type, message) values ('${A}', 'reply', 'Retry me')`);
const c2 = (await asService(() => one(`select push_claim(50) c`))).c;
await asService(() => q(`select push_done($1)`, [JSON.stringify([{ id: c2[0].id, ok: false, error: 'timeout' }])]));
ok('failed alerts are tried again', (await asService(() => one(`select push_claim(50) c`))).c.length === 1);

// --- the weekly digest -------------------------------------------------------------------
const IDEA = (await one(`insert into ideas (title, author_id, category) values ('Solar bus stops', '${A}', 'invention') returning id`)).id;
const IDEA_B = (await one(`insert into ideas (title, author_id, category) values ('<script>alert(1)</script> Tool library', '${B}', 'invention') returning id`)).id;
await db.exec(`
  insert into idea_votes (idea_id, user_id) values ('${IDEA}', '${B}'), ('${IDEA}', '${M}'), ('${IDEA_B}', '${A}'), ('${IDEA_B}', '${M}');
  insert into idea_comments (idea_id, user_id, text) values ('${IDEA}', '${B}', 'Great');
  insert into follows (follower_id, following_id) values ('${B}', '${A}');`);
const dA = (await one(`select woi_digest_for('${A}') d`)).d;
ok('digest counts sparks, comments and followers', dA.sparks === 2 && dA.comments === 1 && dA.new_followers === 1, JSON.stringify(dA).slice(0, 300));
ok('digest lists your idea', dA.my_ideas[0]?.title === 'Solar bus stops');
ok('digest trending leaves out demo ideas and your own', dA.trending.length === 1 && dA.trending[0].id === IDEA_B, JSON.stringify(dA.trending));
ok('digest never carries browser-written notifications', dA.updates.every((u) => !/locked|password/.test(u.text)));
ok('members can\'t read someone\'s digest', await fails(() => as(B, () => q(`select woi_digest_for('${A}')`))));
ok('members can\'t run the batch', await fails(() => as(A, () => q(`select digest_batch(10)`))));

const batch = async (n = 100) => (await asService(() => one(`select digest_batch(${n}) b`))).b;
ok('switch off: no emails', (await batch()).emails.length === 0);
await setFlag('email_digest', 'staff');
let b1 = await batch();
ok('on "staff", only staff get one', b1.emails.length === 1 && b1.emails[0].user_id === M, JSON.stringify(b1.emails.map((e) => e.user_id)));
await asService(() => q(`select digest_done($1)`, [JSON.stringify([{ user_id: M, ok: true, provider_id: 're_1' }])]));
await setFlag('email_digest', 'on');
await db.exec(`update notify_settings set digest_daily_cap = 3`);
b1 = await batch();
const ids = b1.emails.map((e) => e.user_id);
ok('the daily cap counts what was sent today', b1.emails.length === 2, JSON.stringify(ids));
ok('adults with news get one', ids.includes(A) && ids.includes(B));
ok('13-17s who didn\'t opt in, unconfirmed emails, banned and demo accounts don\'t',
  !ids.includes(K) && !ids.includes(U) && !ids.includes(X) && !ids.includes(M));
ok('each email has an address, a token and the week', b1.emails.every((e) => e.email && e.token && /^\d{4}-W\d\d$/.test(e.week)));
ok('from the sender address', b1.from === 'World of Ideas <digest@worldofideas.earth>');
ok('cap reached: nothing more today', (await batch()).emails.length === 0);
await db.exec(`update notify_settings set digest_daily_cap = 50`);
ok('claimed people aren\'t sent twice', (await batch()).emails.length === 0);
await asService(() => q(`select digest_done($1)`, [JSON.stringify([{ user_id: A, ok: true, provider_id: 're_2' }, { user_id: B, ok: false, error: 'bounced' }])]));
const logs = await q(`select user_id, status from email_log order by id`);
ok('results are logged', logs.find((l) => l.user_id === A).status === 'sent' && logs.find((l) => l.user_id === B).status === 'failed');
ok('nobody gets two in one week', (await batch()).emails.length === 0);

// Next week.
await db.exec(`update email_log set period = '2000-W01', created_at = now() - interval '8 days';
               update notification_prefs set last_digest_at = now() - interval '8 days'`);
b1 = await batch();
ok('a week later they are due again', b1.emails.map((e) => e.user_id).includes(A));
await db.exec(`delete from email_log where period = woi_iso_week()`);

// Nothing to report: skipped, not emailed.
const Q = '99999999-0000-4000-8000-000000000009';
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ('${Q}', 'q@test.dev', now(), '{"display_name":"Quinn","age_band":"18+"}');
  update profiles set created_at = now() - interval '30 days' where id = '${Q}';
  delete from idea_votes; delete from idea_comments; delete from follows; update notifications set read = true; delete from group_members where user_id = '${Q}';`);
await batch();
ok('a quiet week is skipped, not emailed', (await one(`select status from email_log where user_id = '${Q}'`))?.status === 'skipped');

// --- the notify function itself, on this database, with Resend standing in ----------------
const bundle = await build({
  entryPoints: [`${dir}/functions/notify/index.ts`], bundle: true, format: 'esm', write: false, platform: 'neutral', logLevel: 'error',
  plugins: [{ name: 'fake', setup(b) {
    b.onResolve({ filter: /^npm:@supabase/ }, () => ({ path: 'fake-supabase', namespace: 'fake' }));
    b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: 'export const createClient = () => globalThis.__fakeClient;', loader: 'js' }));
  } }],
});
const fnEnv = { SUPABASE_URL: 'https://x.supabase.co' };
let handler;
globalThis.Deno = { env: { get: (k) => fnEnv[k] }, serve: (fn) => { handler = fn; } };
globalThis.__fakeClient = { rpc: async (fn, args = {}) => {
  const names = Object.keys(args);
  const values = names.map((n) => (args[n] !== null && typeof args[n] === 'object' ? JSON.stringify(args[n]) : args[n]));
  try {
    const row = await asService(() => one(`select ${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) r`, values));
    return { data: row.r, error: null };
  } catch (e) { return { data: null, error: { message: e.message } }; }
} };
// Resend's free plan: counts what is used today and refuses past 100.
let usedToday = 0; let paidPlan = false; const mailed = [];
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('https://api.resend.com/')) throw new Error(`unexpected request to ${url}`);
  const list = JSON.parse(init.body);
  if (!paidPlan && usedToday + list.length > 100) {
    return new Response(JSON.stringify({ name: 'daily_quota_exceeded', message: 'Daily quota reached' }), { status: 429, headers: { 'x-resend-daily-quota': String(usedToday) } });
  }
  usedToday += list.length; mailed.push(...list);
  return new Response(JSON.stringify({ data: list.map((_, i) => ({ id: `re_${mailed.length}_${i}` })) }),
    { status: 200, headers: { 'x-resend-monthly-quota': String(usedToday), ...(paidPlan ? {} : { 'x-resend-daily-quota': String(usedToday) }) } });
};
await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);
const cronSecret = (await one(`select decrypted_secret s from vault.decrypted_secrets where name = 'notify_cron_secret'`))?.s;
const runJob = async (job, secret = cronSecret) => {
  const res = await handler(new Request('https://x.supabase.co/functions/v1/notify', { method: 'POST', headers: { 'x-notify-cron': secret }, body: JSON.stringify({ job }) }));
  return { status: res.status, ...(await res.json()) };
};
ok('the server made its own timer secret', /^[0-9a-f]{64}$/.test(cronSecret || ''));
ok('a wrong or missing timer secret is refused', (await runJob('digest', 'x'.repeat(64))).status === 401 && (await runJob('digest', '')).status === 401);
const askKey = async () => (await (await handler(new Request('https://x.supabase.co/functions/v1/notify?vapid=1'))).json()).publicKey;
const pushKey = await askKey();
ok('the function makes a push key pair on first use', /^[A-Za-z0-9_-]{87}$/.test(pushKey || ''));
const otherPair = [b64url(crypto.randomBytes(65)), b64url(crypto.randomBytes(32))];
ok('...and a second pair never replaces it', (await asService(() => one(`select notify_push_keys($1, $2) k`, otherPair))).k.publicKey === pushKey
  && (await askKey()) === pushKey && (await one(`select count(*)::int n from vault.secrets where name = 'notify_vapid'`)).n === 1);
for (const call of [`woi_vault_secret('notify_vapid')`, `notify_push_keys()`, `notify_cron_ok('x')`, `digest_test_batch()`, `woi_notify_kick('push')`]) {
  ok(`members and admins can't call ${call}`, /permission denied/.test(await fails(() => as(M, () => q(`select ${call}`)))));
}
ok('even the sender can\'t read other Vault secrets', /permission denied/.test(await fails(() => asService(() => q(`select woi_vault_secret('notify_vapid')`)))));
ok('no Resend key: nothing is claimed or sent', (await runJob('digest')).skipped && mailed.length === 0);
fnEnv.RESEND_API_KEY = 're_test';

// 130 members with news.
await db.exec(`
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
    select ('77777777-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'n' || g || '@test.dev', now(), jsonb_build_object('display_name', 'N' || g, 'age_band', '18+')
    from generate_series(1, 130) g;
  update profiles set created_at = now() - interval '30 days' where id::text like '77777777-%';
  insert into follows (follower_id, following_id) select '${B}', id from profiles where id::text like '77777777-%';
  update notify_settings set digest_daily_cap = 1000;`);
const logged = async (status) => (await one(`select count(*)::int n from email_log where kind = 'digest' and status = '${status}' and user_id::text like '77777777-%'`)).n;
usedToday = 20; // sign-in emails already sent today
let run = await runJob('digest');
ok('the digest leaves half the day for sign-in emails', run.sent === 30 && usedToday === 50, JSON.stringify(run));
usedToday = 70;
run = await runJob('digest');
ok('a busy sign-in day: only the first few go', run.sent === 5 && usedToday === 75, JSON.stringify(run));
usedToday = 98;
run = await runJob('digest');
ok('Resend full: nobody is lost for the week', run.sent === 0 && run.waiting === 5 && run.failed === 0 && (await logged('failed')) === 0 && (await logged('sending')) === 0, JSON.stringify(run));
usedToday = 0; paidPlan = true;
run = await runJob('digest');
ok('on a paid plan everyone left gets theirs', (await logged('sent')) === 130, JSON.stringify(run));
ok('nobody got two', new Set(mailed.map((m) => m.to[0])).size === mailed.length);
ok('every email has a one-click unsubscribe', mailed.every((m) => m.headers['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click' && /notify\?unsubscribe=/.test(m.headers['List-Unsubscribe'])));
await setFlag('email_digest', 'off');
const mailedSoFar = mailed.length;
run = await runJob('digest_test');
ok('a test copy goes to admins only, even with the switch off', run.sent === 1 && mailed.length === mailedSoFar + 1 && mailed.at(-1).to[0] === 'm@test.dev' && mailed.at(-1).subject.startsWith('[Test]'), JSON.stringify(run));
ok('switch off: the timer sends nothing', (await runJob('digest')).sent === 0 && mailed.length === mailedSoFar + 1);
await setFlag('email_digest', 'on');

// --- unsubscribe -------------------------------------------------------------------------
const token = (await one(`select unsub_token from notification_prefs where user_id = '${A}'`)).unsub_token;
ok('a wrong token does nothing', (await asAnon(() => one(`select digest_unsubscribe(gen_random_uuid()) r`))).r === false);
ok('the email\'s token unsubscribes without signing in', (await asAnon(() => one(`select digest_unsubscribe($1) r`, [token]))).r === true);
ok('...and the weekly email is off', (await prefsOf(A)).digest_weekly === false);

// --- admin -------------------------------------------------------------------------------
ok('members can\'t change the cap', await fails(() => as(A, () => q(`select set_notify_settings(1000)`))));
ok('admins can', (await as(M, () => one(`select (set_notify_settings(80)).digest_daily_cap c`))).c === 80);
ok('members can\'t see stats', await fails(() => as(A, () => q(`select notify_stats()`))));
ok('admins see stats', (await as(M, () => one(`select notify_stats() s`))).s.settings.digest_daily_cap === 80);

// --- push encryption (RFC 8291 aes128gcm) and the VAPID header (RFC 8292) ---------------------
const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
const auth = crypto.randomBytes(16);
const msg = JSON.stringify({ title: 'World of Ideas', body: 'Bo replied 🎉', link: '/?idea=1' });
const sealed = Buffer.from(await encryptPayload(new TextEncoder().encode(msg), { p256dh: b64url(ua.getPublicKey()), auth: b64url(auth) }));
// Decrypt as a browser would.
const salt = sealed.subarray(0, 16); const rs = sealed.readUInt32BE(16); const idlen = sealed[20];
const asPub = sealed.subarray(21, 21 + idlen); const ct = sealed.subarray(21 + idlen);
const shared = ua.computeSecret(asPub);
const hk = (ikm, s, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, s, info, len));
const ikm = hk(shared, auth, Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPub]), 32);
const cek = hk(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
const nonce = hk(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
const dec = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
dec.setAuthTag(ct.subarray(ct.length - 16));
const plain = Buffer.concat([dec.update(ct.subarray(0, ct.length - 16)), dec.final()]);
ok('push payload decrypts as a browser would', plain.subarray(0, plain.length - 1).toString() === msg && plain.at(-1) === 2 && rs === 4096 && idlen === 65);

const vapid = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = vapid.privateKey.export({ format: 'jwk' });
const pubRaw = b64url(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]));
const header = await vapidAuthHeader('https://fcm.googleapis.com/fcm/send/abc', { publicKey: pubRaw, privateKey: jwk.d, subject: 'mailto:hello@worldofideas.earth' });
const [, jwt, k] = header.match(/^vapid t=([^,]+), k=(.+)$/) || [];
const [h64, p64, s64] = (jwt || '').split('.');
const claims = JSON.parse(Buffer.from(p64 || '', 'base64url').toString());
const verified = crypto.verify('sha256', Buffer.from(`${h64}.${p64}`), { key: vapid.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s64 || '', 'base64url'));
ok('VAPID header is signed with the key', verified && k === pubRaw);
ok('VAPID claims name the push service and expire within a day', claims.aud === 'https://fcm.googleapis.com' && claims.exp - Date.now() / 1000 <= 86400 && claims.sub.startsWith('mailto:'));
ok('base64url round trip', Buffer.from(fromB64url(b64url(auth))).equals(auth));

// --- the email -----------------------------------------------------------------------------
const mail = renderDigest({
  name: 'Ada <b>', sparks: 3, comments: 1, new_followers: 2, unread: 4,
  updates: [{ text: 'Bo joined <your> club & said "hi"', link: '/?idea=1' }, { text: 'Evil', link: 'javascript:alert(1)' }],
  my_ideas: [{ id: 'i1', title: 'Solar bus stops', sparks: 3 }],
  clubs: [{ id: 'c1', name: 'Phoenix Makers', joined: 2 }],
  trending: [{ id: 'i2', title: '<script>alert(1)</script> Tool library', sparks: 5 }],
  tasks: [{ idea_id: 'i3', title: 'Draw the map', idea: 'Shade trees', size: 'hour' }],
}, { siteUrl: 'https://worldofideas.earth', unsubscribeUrl: 'https://worldofideas.earth/?unsubscribe=abc' });
ok('email escapes member text', !mail.html.includes('<script>') && mail.html.includes('&lt;script&gt;') && !mail.html.includes('Ada <b>'));
ok('email links only to the site', !mail.html.includes('javascript:') && [...mail.html.matchAll(/href="([^"]+)"/g)].every((m) => m[1].startsWith('https://worldofideas.earth/')));
ok('email has an unsubscribe link and a plain-text copy', mail.html.includes('?unsubscribe=abc') && mail.text.includes('?unsubscribe=abc') && mail.text.includes('Solar bus stops'));
ok('subject sums up the week', digestSubject({ sparks: 3, comments: 1, new_followers: 0 }) === 'Your week: 3 sparks and 1 comment');
ok('quiet subject without numbers', digestSubject({}) === 'This week on World of Ideas');

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
