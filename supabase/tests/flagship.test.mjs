// Checks flagship missions: the six days match src/data/flagshipMissions.js,
// joining and leaving, self-reported counts, crews linked from missions,
// public totals that keep demo rows apart, and the feature switch.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:flagship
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
const SEEDS = ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_roles.sql', 'seed_missions.sql', 'seed_flagship.sql'];
for (const f of [...SEEDS, 'seed_flagship.sql']) await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
console.log('migrations and seeds applied (flagship seed twice)');

const { FLAGSHIP_MISSIONS, FLAGSHIP_UNITS, flagshipPhase, flagshipsInOrder } = await import('../../src/data/flagshipMissions.js');

// --- the six days ---------------------------------------------------------------------
const rows = await q(`select slug, title, starts_on::text s, ends_on::text e, unit from flagship_missions order by sort`);
ok('the flagship days (six, plus launch season\'s three)', rows.length === FLAGSHIP_MISSIONS.length && rows.length >= 6);
ok('database and site list the same days in the same order', rows.map((r) => r.slug).join() === FLAGSHIP_MISSIONS.map((m) => m.slug).join());
for (const m of FLAGSHIP_MISSIONS) {
  const r = rows.find((x) => x.slug === m.slug) || {};
  ok(`${m.slug}: same dates, unit and title`, r.s === m.startsOn && r.e === m.endsOn && r.unit === m.unit && r.title === m.name);
  ok(`${m.slug}: has kit, lessons, steps, partner and share line`,
    m.why.length >= 2 && m.learn.length >= 2 && m.bring.length >= 2 && m.steps.before.length && m.steps.day.length && m.steps.after.length
    && /^https:\/\//.test(m.partner.url) && m.share.line && m.share.tags.length && m.sources.every((x) => /^https:\/\//.test(x.url)) && !!FLAGSHIP_UNITS[m.unit]);
  ok(`${m.slug}: main day inside its window`, m.mainDay >= m.startsOn && m.mainDay <= m.endsOn);
}
// Weekdays people will read on the page.
const weekday = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
ok('MLK Day 2027 is Monday January 18', weekday('2027-01-18') === 'Monday');
ok('Earth Day 2027 is Thursday April 22', weekday('2027-04-22') === 'Thursday');
ok('World Oceans Day 2027 is Tuesday June 8', weekday('2027-06-08') === 'Tuesday');
ok('Coastal Cleanup 2027 is Saturday September 18 (third Saturday)', weekday('2027-09-18') === 'Saturday' && weekday('2027-09-11') === 'Saturday' && weekday('2027-09-04') === 'Saturday');
ok('Repair Day 2027 is Saturday October 16 (third Saturday)', weekday('2027-10-16') === 'Saturday' && weekday('2027-10-02') === 'Saturday');
ok('phases: before, during and after', flagshipPhase(FLAGSHIP_MISSIONS[0], Date.parse('2026-12-20')) === 'soon'
  && flagshipPhase(FLAGSHIP_MISSIONS[0], Date.parse('2027-01-12T00:00:00Z')) === 'week'
  && flagshipPhase(FLAGSHIP_MISSIONS[0], Date.parse('2027-01-17T12:00:00Z')) === 'live'
  && flagshipPhase(FLAGSHIP_MISSIONS[0], Date.parse('2027-01-19T00:00:01Z')) === 'done');
ok('next one first, finished ones last', flagshipsInOrder(Date.parse('2027-02-01'))[0].slug === 'forest-day'
  && flagshipsInOrder(Date.parse('2027-02-01')).at(-1).slug === 'day-of-service');

// --- demo crews ------------------------------------------------------------------------
ok('demo crews for every day', (await one(`select count(distinct flagship_slug)::int n from missions where is_seed and flagship_slug is not null`)).n === 6);
ok('at least 15 demo crews', (await one(`select count(*)::int n from missions where is_seed and flagship_slug is not null`)).n >= 15);
ok('demo crews seeded once', (await one(`select count(*)::int n from (select title from missions where is_seed and flagship_slug is not null group by 1 having count(*) > 1) d`)).n === 0);
ok('demo crews are open volunteer missions', (await one(`select bool_and(kind = 'volunteer' and status in ('open', 'full')) b from missions where is_seed and flagship_slug is not null`)).b === true);
ok('demo joins are marked', (await one(`select count(*)::int n from flagship_joins where not is_seed`)).n === 0
  && (await one(`select count(*)::int n from flagship_joins where is_seed`)).n > 0);

// --- people ----------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // adult host with Helper Trust
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // adult member
const C = 'cccccccc-0000-4000-8000-000000000003'; // adult member
const D = 'dddddddd-0000-4000-8000-000000000004'; // adult member
const X = 'eeeeeeee-0000-4000-8000-000000000005'; // banned
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bo","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Di","age_band":"18+"}'),
  ('${X}', 'x@test.dev', '{"display_name":"Xan","age_band":"18+"}');`);
await db.exec(`select woi_award_impact('${A}', 'adjustment', 60, 'test', gen_random_uuid())`);
await db.exec(`update profiles set is_banned = true where id = '${X}'`);

const overview = async (slug, who = null) => {
  const run = () => one(`select flagship_overview($1) o`, [slug]);
  const r = who ? await as(who, run) : await asAnon(run);
  return r.o[0];
};
const join = (who, slug, way, city = null) => as(who, () => one(`select * from flagship_join($1, $2, $3)`, [slug, way, city]));

let o = await overview('earth-day');
ok('real totals start at zero', o.real.people === 0 && o.real.crews === 0 && o.real.cities === 0);
ok('example totals come from the demo set', o.example.people > 0 && o.example.crews >= 3 && o.example.cities >= 3);
ok('anyone can read the totals', !!o && o.mine === null);

ok('signed-out people cannot join', !!(await fails(() => asAnon(() => q(`select flagship_join('earth-day', 'crew', null)`)))));
ok('banned people cannot join', /sign in/.test(await fails(() => join(X, 'earth-day', 'crew'))));
ok('pick a real way to take part', /how you will take part/.test(await fails(() => join(B, 'earth-day', 'watch'))));
ok('unknown days are refused', /not open/.test(await fails(() => join(B, 'nope-day', 'crew'))));
const jb = await join(B, 'earth-day', 'crew', '  Tempe ');
ok('join with a city (trimmed)', jb.way === 'crew' && jb.city === 'Tempe' && jb.is_seed === false);
const jb2 = await join(B, 'earth-day', 'own');
ok('joining again changes the way and keeps the city', jb2.id === jb.id && jb2.way === 'own' && jb2.city === 'Tempe');
await join(C, 'earth-day', 'crew', 'tempe');
o = await overview('earth-day', B);
ok('my row comes back to me', o.mine?.way === 'own' && o.mine?.city === 'Tempe');
ok('real people counted, cities counted case-blind', o.real.people === 2 && o.real.cities === 1);
ok('a city is named only from 3 people', o.real.top_cities.length === 0);
await join(D, 'earth-day', 'crew', 'TEMPE');
o = await overview('earth-day');
ok('3 people name the city', o.real.top_cities.length === 1 && /tempe/i.test(o.real.top_cities[0]));
ok('demo stays out of real totals', o.real.people === 3);
ok('other people\u2019s rows stay private', (await as(C, () => q(`select * from flagship_joins`))).every((r) => r.user_id === C));
ok('no direct writes', !!(await fails(() => as(C, () => q(`update flagship_joins set tally = 500 where user_id = '${C}'`)))) ||
  (await one(`select tally from flagship_joins where user_id = $1`, [C])).tally === null);
ok('no direct inserts', !!(await fails(() => as(C, () => q(`insert into flagship_joins (slug, user_id, way) values ('forest-day', '${C}', 'crew')`)))));

// Logging a count only opens around the day.
ok('too early to log', /from January 15/.test(await fails(() => as(B, () => q(`select flagship_done('day-of-service', 3)`)))) ||
  /say you are in first/.test(await fails(() => as(B, () => q(`select flagship_done('day-of-service', 3)`)))));
await db.exec(`insert into flagship_missions (slug, title, starts_on, ends_on, unit, sort) values ('test-day', 'Test day', current_date - 1, current_date, 'bags', 99)`);
ok('log only after saying you are in', /say you are in first/.test(await fails(() => as(B, () => q(`select flagship_done('test-day', 3)`)))));
await join(B, 'test-day', 'own', 'Mesa');
ok('counts stay between 0 and 500', /0 to 500/.test(await fails(() => as(B, () => q(`select flagship_done('test-day', 900)`)))));
const done = await as(B, () => one(`select * from flagship_done('test-day', 4)`));
ok('log a count', done.did_it === true && done.tally === 4);
ok('done people cannot just leave', await as(B, async () => { await q(`select flagship_leave('test-day')`); return (await q(`select * from flagship_joins where slug = 'test-day'`)).length === 1; }));
o = await overview('test-day');
ok('done and tally add up', o.real.done === 1 && o.real.tally === 4);
await join(C, 'test-day', 'crew');
await as(C, () => q(`select flagship_leave('test-day')`));
ok('leave before the day', (await one(`select count(*)::int n from flagship_joins where slug = 'test-day' and user_id = $1`, [C])).n === 0);
ok('no points or coins for a self-reported count', (await one(`select count(*)::int n from impact_events where user_id = $1`, [B])).n === 0);
await db.exec(`update flagship_missions set starts_on = current_date - 20, ends_on = current_date - 15 where slug = 'test-day'`);
ok('joining closes a week after', /over/.test(await fails(() => join(D, 'test-day', 'crew'))));
ok('logging closes two weeks after', /closed/.test(await fails(() => as(B, () => q(`select flagship_done('test-day', 2)`)))));

// --- crews -----------------------------------------------------------------------------
await db.exec(`update flagship_missions set starts_on = current_date + 3, ends_on = current_date + 4 where slug = 'test-day'`);
const post = (who, days) => as(who, () => one(
  `select * from create_mission('Block cleanup', 'Fill a bag on our block.', 'volunteer', 'cleanup', 'hour', false, 'Tempe, AZ', 'Library parking lot',
     33.42, -111.94, 10, $1, 'A photo of your bag.', null, null, null, null, null, null, null)`,
  [new Date(Date.now() + days * 864e5).toISOString()]));
const early = await post(A, 1);
ok('a crew must run on the day', /end date on or after/.test(await fails(() => as(A, () => q(`select link_mission_to_flagship($1, 'test-day')`, [early.id])))));
const crew = await post(A, 5);
ok('only the host links a crew', /only the person/.test(await fails(() => as(B, () => q(`select link_mission_to_flagship($1, 'test-day')`, [crew.id])))));
await as(A, () => q(`select link_mission_to_flagship($1, 'test-day')`, [crew.id]));
ok('crew linked', (await one(`select flagship_slug from missions where id = $1`, [crew.id])).flagship_slug === 'test-day');
ok('host is in as a host', (await one(`select way, city from flagship_joins where slug = 'test-day' and user_id = $1`, [A])).way === 'host');
const crews = await asAnon(() => one(`select flagship_crews('test-day') c`));
ok('crews list in the missions shape', crews.c.length === 1 && crews.c[0].id === crew.id && crews.c[0].title === 'Block cleanup' && 'taken' in crews.c[0]);
o = await overview('test-day');
ok('crews counted', o.real.crews === 1);
const demoCrews = await asAnon(() => one(`select flagship_crews('earth-day') c`));
ok('demo crews listed for a real day', demoCrews.c.length >= 3 && demoCrews.c.every((m) => m.is_seed));
ok('crews cannot be edited directly', !!(await fails(() => as(A, () => q(`update missions set flagship_slug = null where id = $1`, [crew.id])))) ||
  (await one(`select flagship_slug from missions where id = $1`, [crew.id])).flagship_slug === 'test-day');
await as(A, () => q(`select link_mission_to_flagship($1, null)`, [crew.id]));
ok('unlink a crew', (await one(`select flagship_slug from missions where id = $1`, [crew.id])).flagship_slug === null);

// --- switch and cleanup ----------------------------------------------------------------
ok('switch starts off', (await one(`select state from feature_flags where key = 'flagship_missions'`)).state === 'off');
ok('switch opens at m0', (await one(`select state from feature_unlocks where milestone_key = 'm0' and feature_key = 'flagship_missions'`)).state === 'on');
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed clears demo crews and joins', (await one(`select count(*)::int n from missions where is_seed`)).n === 0
  && (await one(`select count(*)::int n from flagship_joins where is_seed`)).n === 0);
ok('real joins survive remove_seed', (await one(`select count(*)::int n from flagship_joins where not is_seed`)).n >= 3);

console.log(failed ? `\n${failed} check(s) failed` : '\nall flagship checks passed');
process.exit(failed ? 1 : 0);
