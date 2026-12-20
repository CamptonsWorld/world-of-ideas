// Checks the public impact dashboard: totals, demo numbers kept apart from real
// ones, city privacy, private clubs, and the 10-minute cache.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:impact-dashboard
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_roles.sql', 'seed_missions.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

const dash = async (group = null, examples = false) => (await one(`select impact_dashboard($1, $2) d`, [group, examples])).d;
const fresh = () => db.exec(`delete from impact_snapshots`);

await asAnon(async () => {
  const ex = await dash(null, true);
  ok('anyone can read the dashboard', !!ex);
  ok('examples count demo tasks', ex.tasks_done > 0, `tasks=${ex.tasks_done}`);
  ok('examples count demo hours', Number(ex.volunteer_hours) > 0, `hours=${ex.volunteer_hours}`);
  ok('examples are labelled', ex.examples === true);
  ok('12 months of trend', ex.by_month.length === 12);
  ok('themes listed', ex.by_theme.length > 0);
  ok('recent wins have no names', ex.recent.length > 0 && ex.recent.every((w) => !('person' in w) && !('user_id' in w)));
  const real = await dash();
  ok('real totals leave demo content out', real.tasks_done === 0 && Number(real.volunteer_hours) === 0 && real.people_helping === 0,
    JSON.stringify({ t: real.tasks_done, h: real.volunteer_hours, p: real.people_helping }));
  ok('visitors cannot read the cache', !!(await fails(() => db.query(`select * from impact_snapshots`))));
  ok('visitors cannot run the raw count', !!(await fails(() => db.query(`select woi_impact_compute(null, true)`))));
});

// --- real work ------------------------------------------------------------------------------
const people = ['a1', 'a2', 'a3', 'a4'].map((k, i) => `${k}${'0'.repeat(6)}-0000-4000-8000-00000000000${i + 1}`);
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ${people.map((id, i) => `('${id}', 'p${i}@test.dev', '{"display_name":"P${i}","age_band":"18+"}')`).join(', ')};`);
const idea = (await one(`insert into ideas (title, category, author_id, city) values ('Shade the bus stops', 'urban', $1, 'Tucson') returning id`, [people[0]])).id;
// Three people finish tasks in Tucson, one in Flagstaff.
for (const [i, who] of people.entries()) {
  await db.query(`insert into plan_tasks (idea_id, title, size, status, claimed_by, done_at, city, is_remote)
                  values ($1, $2, $3, 'done', $4, now() - interval '2 days', $5, false)`,
    [idea, `Task ${i}`, i === 0 ? 'day' : 'hour', who, i < 3 ? 'Tucson' : 'Flagstaff']);
}
const ev = (await one(`insert into volunteer_events (idea_id, organizer_id, title, starts_at, ends_at, city, place_name, status)
  values ($1, $2, 'Shade build', now() - interval '3 days', now() - interval '3 days' + interval '3 hours', 'Tucson', 'Library', 'completed') returning id`, [idea, people[0]])).id;
await db.query(`insert into event_signups (event_id, user_id, status, hours, checked_in_at) values ($1, $2, 'attended', 3, now() - interval '3 days'), ($1, $3, 'attended', 2.5, now() - interval '3 days')`, [ev, people[1], people[2]]);
await fresh();
const real = await dash();
ok('real tasks counted', real.tasks_done === 4);
ok('checked-in hours counted', Number(real.volunteer_hours) === 5.5);
ok('task hours estimated from size', Number(real.task_hours_estimate) === 6 + 3);
ok('events held', real.events_held === 1);
ok('people helping', real.people_helping === 4);
ok('a city shows once 3 people did something there', real.top_places.some((p) => p.city === 'Tucson'));
ok('a city with fewer than 3 people stays hidden', real.top_places.every((p) => p.city !== 'Flagstaff') && real.places === 1);
ok('this month in the trend', real.by_month.at(-1).tasks + real.by_month.at(-2).tasks >= 4);

// --- cache -------------------------------------------------------------------------------------
await db.query(`insert into plan_tasks (idea_id, title, status, claimed_by, done_at) values ($1, 'Late task', 'done', $2, now())`, [idea, people[3]]);
ok('cached for 10 minutes', (await dash()).tasks_done === 4);
await db.exec(`update impact_snapshots set computed_at = now() - interval '11 minutes'`);
ok('then counted again', (await dash()).tasks_done === 5);

// --- clubs ---------------------------------------------------------------------------------------
const pub = (await one(`insert into groups (name, leader_id) values ('Shade Club', $1) returning id`, [people[0]])).id;
const priv = (await one(`insert into groups (name, leader_id, is_public) values ('Hidden Club', $1, false) returning id`, [people[0]])).id;
await db.exec(`insert into group_members (group_id, user_id, role) values ('${pub}', '${people[1]}', 'member')`);
const clubDash = await dash(pub);
ok('a club\'s numbers cover its members\' work', clubDash.tasks_done === 2, `tasks=${clubDash.tasks_done}`);
await asAnon(async () => {
  // Every club is public now (club types and protections), so its dashboard is readable.
  ok('a club made private is public now and its dashboard opens', !!(await db.query(`select impact_dashboard($1)`, [priv])).rows.length);
});
await as(people[0], async () => {
  ok('members can see their private club', !!(await one(`select impact_dashboard($1) d`, [priv])).d);
});

console.log(failed ? `\n${failed} impact dashboard check(s) failed` : '\nall impact dashboard checks passed');
process.exit(failed ? 1 : 0);
