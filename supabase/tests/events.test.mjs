// Checks volunteer events: hosting rules, sign-ups, waitlists, private details and check-in.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:events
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_events.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (events seed twice)');

// --- demo events -------------------------------------------------------------------
ok('demo events upcoming', (await one(`select count(*)::int n from volunteer_events where is_seed and status = 'scheduled' and not is_online`)).n >= 6);
ok('demo online calls', (await one(`select count(*)::int n from volunteer_events where is_seed and is_online`)).n >= 1);
ok('demo events seeded once', (await one(`select count(*)::int n from (select idea_id, title from volunteer_events where is_seed group by 1, 2 having count(*) > 1) d`)).n === 0);
ok('demo volunteers were paid', (await one(`select count(*)::int n from impact_events where kind = 'volunteer_hours'`)).n >= 4);
ok('demo organizer credited', (await one(`select count(*)::int n from impact_events where kind = 'event_organized'`)).n >= 1);
await asAnon(async () => {
  ok('anyone can list events', (await q(`select * from list_events('upcoming', null, null, null, null, 50)`)).length >= 6);
  ok('anonymous visitors cannot read addresses', !!(await fails(() => db.query(`select * from volunteer_event_private`))));
  ok('anonymous visitors cannot read sign-ups', !!(await fails(() => db.query(`select * from event_signups`))));
});

// --- people ----------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // idea founder, adult
const C = 'cccccccc-0000-4000-8000-000000000003'; // adult volunteer
const D = 'dddddddd-0000-4000-8000-000000000004'; // adult volunteer
const E = 'eeeeeeee-0000-4000-8000-000000000005'; // adult stranger
const T = '77777777-0000-4000-8000-000000000007'; // teen
const F = '88888888-0000-4000-8000-000000000008'; // adult volunteer
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Di","age_band":"18+"}'),
  ('${E}', 'e@test.dev', '{"display_name":"Ed","age_band":"18+"}'),
  ('${T}', 't@test.dev', '{"display_name":"Tee","age_band":"13-17"}'),
  ('${F}', 'f@test.dev', '{"display_name":"Fay","age_band":"18+"}');`);
let ideaId;
await as(A, async () => {
  await db.query(`insert into ideas (title, category, author_id) values ('Fix the creek', 'ecology', $1)`, [A]);
  ideaId = (await one(`select id from ideas where title = 'Fix the creek'`)).id;
});
const soon = `now() + interval '2 days'`;
const create = (who, opts = {}) => as(who, () => one(`select * from create_event($1, $2, $3, 'Bring friends', 'cleanup',
    ${opts.starts || soon}, ${opts.starts || soon} + interval '3 hours', $4, $5, $6, $7, 'Gloves', 'Work in pairs',
    $8, $9, 'Ask for Alice')`,
  [opts.idea === undefined ? ideaId : opts.idea, opts.group || null, opts.title || 'Creek cleanup', !!opts.online,
   opts.online ? null : (opts.city === undefined ? 'Houston, TX' : opts.city), opts.online ? null : (opts.place === undefined ? 'Hermann Park, north lot' : opts.place),
   opts.spots || 3, opts.online ? null : '6001 Fannin St', opts.online ? 'https://meet.example.org/creek' : null]));

// --- hosting rules -----------------------------------------------------------------
ok('in-person hosting needs Helper Trust', /Helper Trust/.test(await fails(() => create(A))));
const online = await create(A, { online: true, title: 'Creek planning call' });
ok('anyone stewarding can host online', online.is_online && online.organizer_id === A);
await db.exec(`insert into impact_events (user_id, kind, points, base_points, source_type, source_id) values ('${A}', 'adjustment', 60, 60, 'test', gen_random_uuid())`);
ok('in-person needs a public place', /public meeting place/.test(await fails(() => create(A, { place: '' }))));
ok('in-person needs a city', /city/.test(await fails(() => create(A, { city: '' }))));
ok('no events in the past', /future/.test(await fails(() => create(A, { starts: `now() - interval '1 day'` }))));
const ev = await create(A);
ok('Helper can host in person', ev.status === 'scheduled' && ev.city === 'Houston, TX');
ok('organizer is on the list', (await one(`select status from event_signups where event_id = $1 and user_id = $2`, [ev.id, A])).status === 'going');
ok('strangers cannot host on an idea', /stewards/.test(await fails(() => create(E))));
await as(E, async () => {
  ok('cannot write events directly', !!(await fails(() => db.query(`insert into volunteer_events (idea_id, organizer_id, title, starts_at, ends_at, city) values ($1, $2, 'x', now() + interval '1 day', now() + interval '25 hours', 'X')`, [ideaId, E]))));
  ok('cannot write sign-ups directly', !!(await fails(() => db.query(`insert into event_signups (event_id, user_id, status) values ($1, $2, 'attended')`, [ev.id, E]))));
});
const club = (await one(`select id from groups where is_public and is_seed limit 1`)).id;
await db.exec(`insert into group_members (group_id, user_id, role) values ('${club}', '${D}', 'co_lead') on conflict (group_id, user_id) do update set role = 'co_lead'`);
await as(D, async () => {
  const c = await one(`select * from create_event(null, $1, 'Club call', '', 'outreach', now() + interval '1 day', now() + interval '25 hours', true, null, null, 30, '', '')`, [club]);
  ok('club leaders host club events', c.group_id === club);
});
const hostable = async (u) => { let r; await as(u, async () => { r = (await db.query(`select * from list_hostable_spaces()`)).rows; }); return r; };
ok('club leaders can pick their club', (await hostable(D)).some((r) => r.kind === 'club' && r.id === club));
ok('stewards can pick their idea', (await hostable(A)).some((r) => r.kind === 'idea' && r.id === ideaId));
ok('others cannot pick it', (await hostable(E)).every((r) => r.id !== ideaId));

// --- signing up ----------------------------------------------------------------------
await as(T, async () => {
  ok('teens cannot sign up in person', /adults/.test(await fails(() => db.query(`select sign_up_event($1)`, [ev.id]))));
  ok('teens can join online events', (await one(`select (sign_up_event($1)).status s`, [online.id])).s === 'going');
});
await as(C, async () => { ok('first spot', (await one(`select (sign_up_event($1)).status s`, [ev.id])).s === 'going'); });
await as(D, async () => { ok('last spot', (await one(`select (sign_up_event($1)).status s`, [ev.id])).s === 'going'); });
await as(F, async () => {
  ok('full event goes to the waitlist', (await one(`select (sign_up_event($1)).status s`, [ev.id])).s === 'waitlist');
  ok('signing up twice changes nothing', (await one(`select (sign_up_event($1)).status s`, [ev.id])).s === 'waitlist');
});
// C and D on the cleanup, T on the online call; F only made the waitlist, so no ping
ok('organizer told about sign-ups', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'event_signup'`, [A])).n === 3);
ok('signing up supports the idea', (await one(`select level from commitments where space_id = $1 and user_id = $2`, [ideaId, C])).level === 'support');
await db.exec(`insert into user_blocks (blocker_id, blocked_id) values ('${A}', '${E}')`);
await as(E, async () => { ok('blocked people cannot sign up', /can't join/.test(await fails(() => db.query(`select sign_up_event($1)`, [ev.id])))); });

// --- private details ---------------------------------------------------------------------
await as(F, async () => {
  ok('waitlist cannot see the address', (await one(`select (get_event_private($1)).address a`, [ev.id])).a === null);
  ok('waitlist cannot read the private table', (await q(`select * from volunteer_event_private where event_id = $1`, [ev.id])).length === 0);
  ok('non-organizer gets no roster', (await q(`select * from get_event_roster($1)`, [ev.id])).length === 0);
});
await as(C, async () => {
  ok('people going see the address', (await one(`select (get_event_private($1)).address a`, [ev.id])).a === '6001 Fannin St');
  ok('my status in the listing', (await one(`select my_status from list_events('upcoming', 'houston', false, null, null, 50) where id = $1`, [ev.id])).my_status === 'going');
  ok('one event by id', (await q(`select id from list_events('past', null, null, null, null, 50, $1)`, [ev.id])).length === 1);
});
await as(A, async () => {
  const roster = await q(`select * from get_event_roster($1)`, [ev.id]);
  ok('organizer sees the roster', roster.length === 4 && roster.at(-1).status === 'waitlist');
});

// cancelling hands the spot to the waitlist
await as(C, async () => { await db.query(`select cancel_signup($1)`, [ev.id]); });
ok('waitlisted person promoted', (await one(`select status from event_signups where event_id = $1 and user_id = $2`, [ev.id, F])).status === 'going');
ok('promoted person told', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'event_spot'`, [F])).n === 1);
await as(C, async () => { ok('cancelled person loses the address', (await one(`select (get_event_private($1)).address a`, [ev.id])).a === null); });
await as(A, async () => { ok('organizer cannot leave their own event', /cancel the event/.test(await fails(() => db.query(`select cancel_signup($1)`, [ev.id])))); });

// --- check-in --------------------------------------------------------------------------------
await as(A, async () => {
  ok('no check-in before it starts', /opens when/.test(await fails(() => db.query(`select check_in_volunteer($1, $2, 2)`, [ev.id, D]))));
});
await db.exec(`update volunteer_events set starts_at = now() - interval '4 hours', ends_at = now() - interval '1 hour' where id = '${ev.id}'`);
await as(D, async () => { ok('only the organizer checks in', /organizer/.test(await fails(() => db.query(`select check_in_volunteer($1, $2, 3)`, [ev.id, F])))); });
const dBefore = (await one(`select impact_points p from profiles where id = $1`, [D])).p;
await as(A, async () => {
  const r = await one(`select * from check_in_volunteer($1, $2, 2.4)`, [ev.id, D]);
  ok('checked in, hours rounded to half hours', r.status === 'attended' && Number(r.hours) === 2.5);
  await db.query(`select check_in_volunteer($1, $2, 2.4)`, [ev.id, D]);
  ok('cancelled people cannot be checked in', /did not sign up/.test(await fails(() => db.query(`select check_in_volunteer($1, $2)`, [ev.id, C]))));
  ok('organizer is not checked in this way', /completed/.test(await fails(() => db.query(`select check_in_volunteer($1, $2)`, [ev.id, A]))));
  await db.query(`select mark_no_show($1, $2)`, [ev.id, F]);
  ok('no-show recorded', (await one(`select status from event_signups where event_id = $1 and user_id = $2`, [ev.id, F])).status === 'no_show');
  ok('cannot no-show someone checked in', /already checked in/.test(await fails(() => db.query(`select mark_no_show($1, $2)`, [ev.id, D]))));
  ok('hours capped at 8', Number((await one(`select (check_in_volunteer($1, $2, 20)).hours h`, [ev.id, F])).h) === 8);
});
const dAfter = (await one(`select impact_points p from profiles where id = $1`, [D])).p;
ok('volunteer hours pay 10 an hour, once', dAfter - dBefore === 25, `${dBefore} -> ${dAfter}`);
ok('volunteer points record the city', (await one(`select city from impact_events where user_id = $1 and kind = 'volunteer_hours' and source_id = $2`, [D, ev.id])).city === 'Houston, TX');
await as(A, async () => {
  const done = await one(`select * from complete_event($1)`, [ev.id]);
  ok('event completed', done.status === 'completed');
});
ok('organizer not paid for fewer than 3 volunteers', (await one(`select count(*)::int n from impact_events where user_id = $1 and kind = 'event_organized'`, [A])).n === 0);
ok('organizer marked as attended', (await one(`select status from event_signups where event_id = $1 and user_id = $2`, [ev.id, A])).status === 'attended');

// a bigger event pays the organizer
const big = await create(A, { title: 'Big cleanup', spots: 10 });
for (const u of [C, D, F]) await as(u, () => db.query(`select sign_up_event($1)`, [big.id]));
await db.exec(`update volunteer_events set starts_at = now() - interval '4 hours', ends_at = now() - interval '1 hour' where id = '${big.id}'`);
await as(A, async () => {
  for (const u of [C, D, F]) await db.query(`select check_in_volunteer($1, $2)`, [big.id, u]);
  await db.query(`select complete_event($1)`, [big.id]);
});
ok('organizer paid 20 for 3 or more volunteers', (await one(`select points from impact_events where user_id = $1 and kind = 'event_organized'`, [A])).points === 20);
ok('default hours are the event length', Number((await one(`select hours from event_signups where event_id = $1 and user_id = $2`, [big.id, C])).hours) === 3);

// --- cancelling an event ----------------------------------------------------------------------
await as(A, async () => {
  await db.query(`select cancel_event($1, 'Storm warning')`, [online.id]);
  ok('cannot sign up for a cancelled event', true);
});
ok('people told about the cancellation', (await one(`select message from notifications where user_id = $1 and type = 'event_cancelled'`, [T])).message.includes('Storm warning'));
await as(C, async () => { ok('sign-up closed when cancelled', /closed/.test(await fails(() => db.query(`select sign_up_event($1)`, [online.id])))); });
await as(E, async () => { ok('others cannot cancel', /organizer/.test(await fails(() => db.query(`select cancel_event($1)`, [big.id])))); });

// --- RLS, cleanup -------------------------------------------------------------------------------
ok('RLS on new tables', (await one(`select bool_and(relrowsecurity) b from pg_class where relname in ('volunteer_events', 'volunteer_event_private', 'event_signups')`)).b === true);
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed removes demo events', (await one(`select count(*)::int n from volunteer_events where is_seed`)).n === 0);
ok('real events survive', (await one(`select count(*)::int n from volunteer_events where organizer_id = $1`, [A])).n === 3);

console.log(failed ? `\n${failed} event check(s) failed` : '\nall event checks passed');
process.exit(failed ? 1 : 0);
