// Checks the shared events calendar: who can add entries, in-person safety rules,
// private details, RSVPs, repeats, scam holds, reports, and the combined feed of
// club entries, volunteer days and mission deadlines.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:calendar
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_roles.sql', 'seed_missions.sql', 'seed_team_spaces.sql', 'seed_calendar.sql', 'seed_calendar.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (calendar seed twice)');

const DAY = 864e5;
const iso = (ms) => new Date(ms).toISOString();
const feed = (from, to, scope = 'all', o = {}) => q(
  `select * from calendar_feed($1, $2, $3, $4, $5, $6, $7, $8)`,
  [iso(from), iso(to), scope, o.group ?? null, o.mission ?? null, o.idea ?? null, o.sources ?? null, o.event ?? null]);
const now = Date.now();

// --- demo entries ----------------------------------------------------------------------
ok('demo club entries', (await one(`select count(*)::int n from calendar_events where is_seed and group_id is not null`)).n >= 6);
ok('demo mission kickoffs', (await one(`select count(*)::int n from calendar_events where is_seed and mission_id is not null`)).n >= 1);
ok('demo seeded once', (await one(`select count(*)::int n from calendar_events where is_seed`)).n
  === (await one(`select count(distinct title)::int n from calendar_events where is_seed`)).n);
await asAnon(async () => {
  const rows = await feed(now, now + 30 * DAY);
  ok('anyone can read the calendar', rows.length >= 6);
  ok('it mixes club entries, volunteer days and mission deadlines', new Set(rows.map((r) => r.source)).size === 3, JSON.stringify([...new Set(rows.map((r) => r.source))]));
  ok('weekly calls repeat', rows.filter((r) => r.title === 'Weekly build call').length >= 4);
  ok('sorted by time', rows.every((r, i) => i === 0 || new Date(rows[i - 1].starts_at) <= new Date(r.starts_at)));
  ok('filter by source', (await feed(now, now + 30 * DAY, 'all', { sources: ['mission'] })).every((r) => r.source === 'mission'));
  ok('visitors cannot read addresses', !!(await fails(() => db.query(`select * from calendar_event_private`))));
  ok('visitors get no private details', (await q(`select * from calendar_event_details($1)`, [(await one(`select id from calendar_events where is_seed limit 1`)).id])).length === 0);
  ok('visitors have no "mine"', (await feed(now, now + 30 * DAY, 'mine')).length === 0);
  ok('ranges are capped at 100 days', (await feed(now, now + 400 * DAY)).every((r) => new Date(r.starts_at) < new Date(now + 101 * DAY)));
});

// --- people --------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // club leader, adult with Helper Trust
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // adult club member, no Trust
const C = 'cccccccc-0000-4000-8000-000000000003'; // adult stranger
const M = '99999999-0000-4000-8000-000000000009'; // moderator
const T = '77777777-0000-4000-8000-000000000007'; // teen member
const R1 = 'f1000000-0000-4000-8000-000000000001', R2 = 'f2000000-0000-4000-8000-000000000002', R3 = 'f3000000-0000-4000-8000-000000000003';
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bo","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Mo","age_band":"18+"}'),
  ('${T}', 't@test.dev', '{"display_name":"Tee","age_band":"13-17"}'),
  ('${R1}', 'r1@test.dev', '{"display_name":"R1","age_band":"18+"}'),
  ('${R2}', 'r2@test.dev', '{"display_name":"R2","age_band":"18+"}'),
  ('${R3}', 'r3@test.dev', '{"display_name":"R3","age_band":"18+"}');`);
await db.exec(`update profiles set role = 'moderator' where id = '${M}'`);
await db.exec(`update profiles set created_at = now() - interval '10 days' where id in ('${R1}', '${R2}', '${R3}')`);
await db.exec(`select woi_award_impact('${A}', 'adjustment', 60, 'test', gen_random_uuid())`);
const notes = async (uid, type) => (await one(`select count(*)::int n from notifications where user_id = $1 and type = $2`, [uid, type])).n;

let club, secret;
club = (await one(`insert into groups (name, description, leader_id) values ('Creek Crew', 'Fixing the creek', $1) returning id`, [A])).id;
secret = (await one(`insert into groups (name, description, leader_id, is_public) values ('Quiet Crew', 'Private', $1, false) returning id`, [A])).id;
await db.exec(`insert into group_members (group_id, user_id, role) values ('${club}', '${A}', 'leader'), ('${secret}', '${A}', 'leader') on conflict do nothing`);
await db.exec(`insert into group_members (group_id, user_id, role) values ('${club}', '${B}', 'member'), ('${club}', '${T}', 'member') on conflict do nothing`);

const add = (who, o = {}) => as(who, () => one(
  `select * from create_calendar_event($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
  [o.group === undefined ? club : o.group, o.mission ?? null, o.idea ?? null, o.title || 'Creek planning call',
   o.description ?? 'Plan the next cleanup.', o.kind || 'call',
   iso(o.start ?? now + 3 * DAY), iso(o.end ?? (o.start ?? now + 3 * DAY) + 3600e3), false, 'America/Phoenix',
   o.online ?? true, o.city ?? null, o.place ?? null, o.spots ?? null,
   o.repeat || 'none', o.until ?? null, o.address ?? null, o.link === undefined ? 'https://meet.example.org/creek' : o.link]));

await as(A, async () => {
  const spaces = await q(`select * from list_schedulable_spaces()`);
  ok('leads see the clubs they can schedule for', spaces.some((s) => s.kind === 'club' && s.id === club));
});
await as(C, async () => { ok('strangers have nowhere to add', (await q(`select * from list_schedulable_spaces()`)).every((s) => s.id !== club)); });

// --- who can add --------------------------------------------------------------------------
ok('members who are not leads cannot add', /club leads/.test(await fails(() => add(B))));
ok('strangers cannot add', /club leads/.test(await fails(() => add(C))));
ok('it must belong to something', /club, mission or idea/.test(await fails(() => add(A, { group: null }))));
ok('no dates in the past', /future/.test(await fails(() => add(A, { start: now - 2 * DAY }))));
ok('ends after it starts', /before the start/.test(await fails(() => add(A, { end: now + 2 * DAY }))));
ok('meeting links are https', /https/.test(await fails(() => add(A, { link: 'http://evil.example/x' }))));
ok('repeats need an end', /repeats stop/.test(await fails(() => add(A, { repeat: 'weekly' }))));
ok('repeats run up to 6 months', /6 months/.test(await fails(() => add(A, { repeat: 'weekly', until: iso(now + 300 * DAY).slice(0, 10) }))));
const call = await add(A, { repeat: 'weekly', until: iso(now + 60 * DAY).slice(0, 10) });
ok('a lead adds a weekly call', call.status === 'scheduled' && call.repeat_rule === 'weekly');
ok('club members told', (await notes(B, 'club_calendar')) === 1 && (await notes(C, 'club_calendar')) === 0);
ok('host is going', (await one(`select status from calendar_rsvps where event_id = $1 and user_id = $2`, [call.id, A])).status === 'going');
await as(C, async () => {
  ok('cannot write entries directly', !!(await fails(() => db.query(`insert into calendar_events (group_id, host_id, title, starts_at, ends_at) values ($1, $2, 'x x x', now(), now())`, [club, C]))));
  ok('cannot RSVP for others', !!(await fails(() => db.query(`insert into calendar_rsvps (event_id, user_id, status) values ($1, $2, 'going')`, [call.id, B]))));
  const rows = await feed(now, now + 60 * DAY, 'all', { group: club });
  ok('weekly entries expand in the feed', rows.filter((r) => r.source_id === call.id).length >= 8);
  ok('occurrences have their own keys', new Set(rows.map((r) => r.item_key)).size === rows.length);
  ok('strangers cannot manage', rows.every((r) => !r.can_manage));
});

// --- in person ---------------------------------------------------------------------------
await db.exec(`update group_members set role = 'co_lead' where group_id = '${club}' and user_id = '${B}'`);
ok('in-person hosts need Helper Trust', /Helper Trust/.test(await fails(() => add(B, { online: false, city: 'Austin', place: 'Central library' }))));
await db.exec(`update group_members set role = 'co_lead' where group_id = '${club}' and user_id = '${T}'`);
ok('teens cannot host in person', /adults/.test(await fails(() => add(T, { online: false, city: 'Austin', place: 'Central library' }))));
ok('teen leads can host online', (await add(T, { title: 'Teen study call' })).status === 'scheduled');
await db.exec(`update group_members set role = 'member' where group_id = '${club}' and user_id = '${T}'`);
ok('in person needs a public place', /public meeting place/.test(await fails(() => add(A, { online: false, city: 'Austin' }))));
const meetup = await add(A, { title: 'Creek walk', kind: 'social', online: false, city: 'Austin', place: 'Shoal Creek trailhead', spots: 2, address: '123 Example St', link: '' });
ok('in-person entry added', meetup.status === 'scheduled' && !meetup.is_online);
await asAnon(async () => {
  const row = (await feed(now, now + 10 * DAY, 'all', { event: meetup.id }))[0];
  ok('public listing shows place and city only', row && row.place_name === 'Shoal Creek trailhead' && !('address' in row));
});

// --- RSVPs and private details ---------------------------------------------------------
const rsvp = (who, id, s) => as(who, () => one(`select rsvp_calendar_event($1, $2) s`, [id, s]));
const details = (who, id) => as(who, () => q(`select * from calendar_event_details($1)`, [id]));
ok('no details before RSVP', (await details(C, meetup.id)).length === 0);
ok('teens cannot go to in-person events', /adults/.test(await fails(() => rsvp(T, meetup.id, 'going'))));
ok('teens can join online calls', (await rsvp(T, call.id, 'going')).s === 'going');
ok('say going', (await rsvp(C, meetup.id, 'going')).s === 'going');
ok('address after RSVP', (await details(C, meetup.id))[0]?.address === '123 Example St');
ok('full when spots run out', /full/.test(await fails(() => rsvp(B, meetup.id, 'going'))));
ok('maybe still sees details', (await rsvp(B, meetup.id, 'maybe')).s === 'maybe' && (await details(B, meetup.id)).length === 1);
ok('hosts cannot un-RSVP', /hosting/.test(await fails(() => rsvp(A, meetup.id, 'no'))));
await as(C, async () => {
  ok('RSVPs show in the feed', (await feed(now, now + 10 * DAY, 'all', { event: meetup.id }))[0].my_status === 'going');
  ok('"mine" has what I said yes to', (await feed(now, now + 10 * DAY, 'mine')).some((r) => r.source_id === meetup.id));
  ok('people only read their own RSVPs', (await q(`select * from calendar_rsvps`)).every((r) => r.user_id === C));
});
await as(B, async () => {
  ok('"mine" has my clubs', (await feed(now, now + 10 * DAY, 'mine')).some((r) => r.source_id === call.id));
});

// --- changes and cancelling --------------------------------------------------------------
await as(A, async () => {
  await db.query(`select update_calendar_event($1, 'Creek walk', 'Bring water', 'social', $2, $3, false, 'America/Chicago', false, 'Austin', 'Shoal Creek trailhead', 2, 'none', null, '123 Example St', null)`,
    [meetup.id, iso(now + 5 * DAY), iso(now + 5 * DAY + 7200e3)]);
});
ok('time change tells RSVPs', (await notes(C, 'club_calendar')) === 1);
ok('strangers cannot change or cancel', /only the host/.test(await fails(() => as(C, () => db.query(`select cancel_calendar_event($1)`, [meetup.id])))));
await as(A, async () => { await db.query(`select cancel_calendar_event($1, 'Rain')`, [meetup.id]); });
ok('cancel tells RSVPs', (await notes(C, 'club_calendar')) === 2);
ok('cancelled entries leave the calendar', (await feed(now, now + 10 * DAY)).every((r) => r.source_id !== meetup.id));
ok('no RSVPs after cancelling', /isn't open|not found/.test(await fails(() => rsvp(C, meetup.id, 'going'))));

// --- every club is public (20261231600000_club_types_and_protections.sql) ------------------
const hidden = await add(A, { group: secret, title: 'Quiet planning' });
ok('a club asked to be private is public', (await one(`select is_public from groups where id = $1`, [secret])).is_public === true);
await asAnon(async () => { ok('so its entries show to everyone', (await feed(now, now + 10 * DAY)).some((r) => r.source_id === hidden.id)); });
await as(C, async () => { ok('signed-in strangers too', (await feed(now, now + 10 * DAY)).some((r) => r.source_id === hidden.id)); });

// --- missions ------------------------------------------------------------------------------
const mission = (await one(`select id, creator_id from missions where is_seed and status = 'open' order by id limit 1`));
ok('mission runners add a kickoff', (await as(mission.creator_id, () => one(`select (create_calendar_event(null, $1, null, 'Mission kickoff', '', 'call', $2, $3)).status s`,
  [mission.id, iso(now + DAY), iso(now + DAY + 1800e3)]))).s === 'scheduled');
ok('others cannot add to a mission', /mission/.test(await fails(() => add(C, { group: null, mission: mission.id }))));
await asAnon(async () => {
  const rows = await feed(now - DAY, now + 100 * DAY, 'all', { mission: mission.id });
  ok('a mission\'s calendar has its kickoff and deadline', rows.some((r) => r.source === 'calendar') && rows.some((r) => r.source === 'mission'));
});

// --- scam holds and reports ------------------------------------------------------------------
const scam = await add(A, { title: 'Free training', description: 'Pay a $20 registration fee first and text me on WhatsApp.' });
ok('scam-looking entries wait for a moderator', scam.status === 'review' && scam.scan_flags.includes('asks_for_money'));
await asAnon(async () => { ok('held entries are hidden', (await feed(now, now + 10 * DAY)).every((r) => r.source_id !== scam.id)); });
await as(A, async () => { ok('the host still sees it', (await feed(now, now + 10 * DAY)).some((r) => r.source_id === scam.id && r.status === 'review')); });
ok('only moderators review', /moderators only/.test(await fails(() => as(A, () => db.query(`select review_calendar_event($1, true)`, [scam.id])))));
await as(M, async () => { await db.query(`select review_calendar_event($1, false)`, [scam.id]); });
ok('moderator removes it', (await one(`select status from calendar_events where id = $1`, [scam.id])).status === 'removed');
for (const r of [R1, R2]) await as(r, () => db.query(`select report_calendar_event($1, 'spam')`, [call.id]));
ok('two reports are not enough', (await one(`select status from calendar_events where id = $1`, [call.id])).status === 'scheduled');
await as(R3, () => db.query(`select report_calendar_event($1, 'spam')`, [call.id]));
ok('three reports pause it', (await one(`select status from calendar_events where id = $1`, [call.id])).status === 'review');
await as(M, async () => { await db.query(`select review_calendar_event($1, true)`, [call.id]); });
ok('a moderator puts it back', (await one(`select status from calendar_events where id = $1`, [call.id])).status === 'scheduled');

// --- limits ---------------------------------------------------------------------------------
for (let i = 0; i < 10; i++) { try { await add(B, { title: `Call number ${i}` }); } catch { /* counted below */ } }
ok('up to 10 entries a day', /10 calendar entries/.test(await fails(() => add(B, { title: 'One too many' }))));

console.log(failed ? `\n${failed} calendar check(s) failed` : '\nall calendar checks passed');
process.exit(failed ? 1 : 0);
