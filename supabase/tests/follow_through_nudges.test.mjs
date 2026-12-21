// Follow-through nudges and "Your to-dos": one mission reminder, proof that
// waits 2 days nudges the poster or stewards, 4 days tells staff once, seeds
// never nudge, and my_todos() lists what each member has on.
// Applies every migration to an in-process Postgres (PGlite).
//   npm run test:follow-through
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); if (!cond) failed++; };
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
};
const asAnon = async (fn) => { await db.exec(`set role anon;`); try { return await fn(); } finally { await db.exec(`reset role;`); } };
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
console.log('migrations applied');

const P = 'aaaaaaaa-0000-4000-8000-000000000001'; // poster and idea author
const D = 'bbbbbbbb-0000-4000-8000-000000000002'; // doer
const L = 'cccccccc-0000-4000-8000-000000000003'; // slow doer (claimed a week ago)
const M = '99999999-0000-4000-8000-000000000009'; // moderator
const S = '55555555-0000-4000-8000-000000000005'; // example (seed) account
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${P}', 'p@test.dev', '{"display_name":"Pat","age_band":"18+"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Dee","age_band":"18+"}'),
  ('${L}', 'l@test.dev', '{"display_name":"Lou","age_band":"18+"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Mo","age_band":"18+"}'),
  ('${S}', 's@test.dev', '{"display_name":"Sam","age_band":"18+"}');`);
await db.exec(`update profiles set role = 'moderator' where id = '${M}'; update profiles set is_seed = true where id = '${S}';`);
const notes = async (uid, type) => (await one(`select count(*)::int n from notifications where user_id = $1 and type = $2`, [uid, type])).n;

// A real idea with a claimed task and a proof waiting 3 days; an example idea with the same.
const idea = (await one(`insert into ideas (title, author_id) values ('Fix the creek trail', '${P}') returning id`)).id;
const seedIdea = (await one(`insert into ideas (title, author_id, is_seed) values ('Example idea', '${S}', true) returning id`)).id;
const task = (await one(`insert into plan_tasks (idea_id, title, status, claimed_by, claimed_at) values ($1, 'Photograph 10 spots', 'review', '${D}', now() - interval '4 days') returning id`, [idea])).id;
await db.exec(`insert into proofs (idea_id, task_id, submitted_by, kind, note, created_at) values ('${idea}', '${task}', '${D}', 'note', 'Done, photos in the folder', now() - interval '3 days')`);
const seedTask = (await one(`insert into plan_tasks (idea_id, title, status, claimed_by, claimed_at, is_seed) values ($1, 'Example task', 'review', '${S}', now() - interval '9 days', true) returning id`, [seedIdea])).id;
await db.exec(`insert into proofs (idea_id, task_id, submitted_by, kind, note, created_at) values ('${seedIdea}', '${seedTask}', '${S}', 'note', 'example', now() - interval '9 days')`);

// Missions: one ending tomorrow, one with a slow doer, one with proof waiting 5 days, and an example one.
const mission = async (title, deadline, seed = false) => (await one(
  `insert into missions (creator_id, title, is_remote, deadline, status, is_seed) values ($1, $2, true, $3, 'open', $4) returning id`,
  [seed ? S : P, title, deadline, seed])).id;
const soon = await mission('Map litter spots', new Date(Date.now() + 30 * 3600e3).toISOString());
const later = await mission('Write a how-to', new Date(Date.now() + 20 * 864e5).toISOString());
const waiting = await mission('Fix a bench', new Date(Date.now() + 10 * 864e5).toISOString());
const seedMission = await mission('Example mission', new Date(Date.now() + 30 * 3600e3).toISOString(), true);
await db.exec(`
  insert into mission_claims (mission_id, user_id, status, created_at) values
    ('${soon}', '${D}', 'claimed', now() - interval '2 days'),
    ('${later}', '${L}', 'claimed', now() - interval '8 days'),
    ('${seedMission}', '${S}', 'claimed', now() - interval '8 days');
  insert into mission_claims (mission_id, user_id, status, proof_note, submitted_at, created_at) values
    ('${waiting}', '${D}', 'submitted', 'New slats on', now() - interval '5 days', now() - interval '6 days'),
    ('${seedMission}', '${P}', 'submitted', 'example', now() - interval '5 days', now() - interval '6 days');
`);

// An event and a big day the doer joined, and a role they applied for.
const ev = (await one(`insert into volunteer_events (idea_id, organizer_id, title, starts_at, ends_at, is_online) values ('${idea}', '${P}', 'Trail work day', now() + interval '3 days', now() + interval '3 days 3 hours', true) returning id`)).id;
await db.exec(`insert into event_signups (event_id, user_id, status) values ('${ev}', '${D}', 'going')`);
const big = await one(`select slug from flagship_missions where ends_on >= current_date order by starts_on limit 1`);
if (big) await db.exec(`insert into flagship_joins (slug, user_id, way) values ('${big.slug}', '${D}', 'own')`);
const role = (await one(`insert into roles (idea_id, poster_id, title, status, is_remote) values ('${idea}', '${P}', 'Trail mapper', 'open', true) returning id`)).id;
await db.exec(`insert into role_applications (role_id, applicant_id, message) values ('${role}', '${D}', 'I map trails on weekends')`);

// --- nudges -----------------------------------------------------------------------------
const before = await one(`select count(*)::int n from notifications`);
const r1 = await one(`select woi_follow_through_nudges() r`);
ok('a mission ending soon reminds the doer once', (await notes(D, 'mission_reminder')) === 1, JSON.stringify(r1.r));
ok('a week with no proof reminds the slow doer', (await notes(L, 'mission_reminder')) === 1);
ok('the poster hears about proof waiting 2 days', (await notes(P, 'mission_proof_waiting')) === 1);
ok('the idea author hears about task proof waiting 2 days', (await notes(P, 'proof_waiting')) === 1);
ok('staff hear once about proof waiting 4 days', (await notes(M, 'proof_waiting_staff')) === 1);
ok('example accounts and missions never nudge', (await notes(S, 'mission_reminder')) === 0 && (await notes(S, 'proof_waiting')) === 0
  && (await one(`select count(*)::int n from notifications where message ilike '%example%'`)).n === 0);
const mid = await one(`select count(*)::int n from notifications`);
await one(`select woi_follow_through_nudges() r`);
ok('running again sends nothing new', (await one(`select count(*)::int n from notifications`)).n === mid.n, `${before.n} -> ${mid.n}`);
ok('members cannot run the nudges', !!(await fails(() => as(D, () => q(`select woi_follow_through_nudges()`)))));

// --- to-dos -------------------------------------------------------------------------------
const doer = await as(D, () => q(`select * from my_todos()`));
const kinds = new Set(doer.map((t) => t.kind));
ok('the doer sees missions, tasks, events and roles', ['mission', 'task', 'event', 'role'].every((k) => kinds.has(k)), [...kinds].join(','));
ok('and the big day they joined', !big || kinds.has('big_day'));
ok('a sent proof reads as waiting', doer.some((t) => t.kind === 'mission' && /waiting/.test(t.detail) && !t.needs_me));
ok('every to-do links somewhere in the app', doer.every((t) => /^\/\?(mission|idea|event|flagship|role)=/.test(t.link)));
const poster = await as(P, () => q(`select * from my_todos()`));
ok('the poster sees proof to check first', poster[0]?.needs_me && /^confirm_/.test(poster[0]?.kind), JSON.stringify(poster[0]));
ok('both mission and task proof are listed for the poster', poster.some((t) => t.kind === 'confirm_mission') && poster.some((t) => t.kind === 'confirm_task'));
ok('nobody sees someone else\'s to-dos', (await as(L, () => q(`select * from my_todos()`))).every((t) => t.item_id !== ev));
ok('visitors get nothing', !!(await fails(() => asAnon(() => q(`select * from my_todos()`)))));

console.log(failed ? `\n${failed} follow-through check(s) failed` : '\nall follow-through checks passed');
process.exit(failed ? 1 : 0);
