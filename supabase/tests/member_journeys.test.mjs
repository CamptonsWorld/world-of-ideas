// Member journeys tracker: member_journeys() counts how far real members get
// (join, ideas, missions, tasks, events, profiles), lists who is stuck, leaves
// example accounts out, and only staff can call it.
// Applies every migration to an in-process Postgres (PGlite).
//   npm run test:journeys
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

const P = 'aaaaaaaa-0000-4000-8000-000000000001'; // posts ideas and missions, joined a month ago
const A = 'bbbbbbbb-0000-4000-8000-000000000002'; // new, active, full profile
const Q = 'cccccccc-0000-4000-8000-000000000003'; // new, quiet for 5 days
const N = 'dddddddd-0000-4000-8000-000000000004'; // brand new today (too soon to call quiet)
const M = '99999999-0000-4000-8000-000000000009'; // moderator
const S = '55555555-0000-4000-8000-000000000005'; // example (seed) account
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${P}', 'p@test.dev', '{"display_name":"Pat","age_band":"18+"}'),
  ('${A}', 'a@test.dev', '{"display_name":"Ari","age_band":"18+"}'),
  ('${Q}', 'q@test.dev', '{"display_name":"Quinn","age_band":"18+"}'),
  ('${N}', 'n@test.dev', '{"display_name":"Nell"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Mo","age_band":"18+"}'),
  ('${S}', 's@test.dev', '{"display_name":"Sam","age_band":"18+"}');`);
await db.exec(`
  update profiles set role = 'moderator', created_at = now() - interval '60 days' where id = '${M}';
  update profiles set is_seed = true where id = '${S}';
  update profiles set created_at = now() - interval '30 days' where id = '${P}';
  update profiles set created_at = now() - interval '3 days', avatar_url = 'https://x.test/a.png',
         bio = 'I fix bikes and trails.', skills = array['repair'] where id = '${A}';
  update profiles set created_at = now() - interval '5 days' where id = '${Q}';
  update profiles set created_at = now() - interval '2 hours' where id = '${N}';
`);

// Ideas: one answered after 6 hours, one nobody answered for a day, one the author only replied to
// themselves, one too new to count as stuck, and an example idea nobody answered.
const idea = async (title, author, ago, seed = false) => (await one(
  `insert into ideas (title, author_id, created_at, is_seed) values ($1, $2, now() - $3::interval, $4) returning id`, [title, author, ago, seed])).id;
const answered = await idea('Repair cafe at the library', P, '3 days');
const lonely = await idea('Bike lanes on 5th', P, '1 day');
const selfOnly = await idea('Seed library swap', A, '2 days');
await idea('Night market', A, '2 hours');
await idea('Example idea', S, '5 days', true);
await db.exec(`
  insert into idea_comments (idea_id, user_id, text, created_at) values
    ('${answered}', '${A}', 'I can help with chairs', now() - interval '3 days' + interval '6 hours'),
    ('${selfOnly}', '${A}', 'Adding a photo later', now() - interval '1 day');
`);

// A mission Ari took and sent proof for 3 days ago (still waiting), and an example one.
const mission = (await one(`insert into missions (creator_id, title, is_remote, deadline, status) values ('${P}', 'Fix a bench', true, now() + interval '10 days', 'open') returning id`)).id;
await db.exec(`insert into mission_claims (mission_id, user_id, status, proof_note, submitted_at, created_at) values
  ('${mission}', '${A}', 'submitted', 'New slats on', now() - interval '3 days', now() - interval '3 days')`);
const seedMission = (await one(`insert into missions (creator_id, title, is_remote, deadline, status, is_seed) values ('${S}', 'Example mission', true, now() + interval '10 days', 'open', true) returning id`)).id;
await db.exec(`insert into mission_claims (mission_id, user_id, status, proof_note, submitted_at, created_at) values
  ('${seedMission}', '${P}', 'submitted', 'example', now() - interval '5 days', now() - interval '6 days')`);

// --- staff only -------------------------------------------------------------------------------
ok('visitors cannot read journeys', !!(await fails(() => asAnon(() => q(`select member_journeys()`)))));
ok('members cannot read journeys', !!(await fails(() => as(A, () => q(`select member_journeys()`)))));

const j = (await as(M, () => one(`select member_journeys(14) j`))).j;
ok('sign-ups count real members who joined in the window', j.join.signups === 3, `got ${j.join.signups}`);
ok('only members who did something count as acted', j.join.acted === 1, `got ${j.join.acted}`);
ok('ideas posted leave example ideas out', j.ideas.posted === 4, `got ${j.ideas.posted}`);
ok('an idea counts as replied only when someone else answers', j.ideas.replied === 1, `got ${j.ideas.replied}`);
ok('median time to first reply is in hours', Number(j.ideas.median_hours_to_reply) === 6, `got ${j.ideas.median_hours_to_reply}`);
ok('missions taken and proof sent are counted', j.missions.taken === 1 && j.missions.proof_sent === 1, JSON.stringify(j.missions));
ok('a full profile counts photo, bio and skills', j.profiles.photo === 1 && j.profiles.bio === 1 && j.profiles.skills === 1, JSON.stringify(j.profiles));

const firstReply = j.first_reply.map((x) => x.title);
ok('ideas over 12 hours with no reply from others are listed', firstReply.includes('Bike lanes on 5th') && firstReply.includes('Seed library swap'), firstReply.join(','));
ok('answered, too-new and example ideas are not', !firstReply.includes('Repair cafe at the library') && !firstReply.includes('Night market') && !firstReply.includes('Example idea'));
ok('oldest unanswered idea comes first', firstReply[0] === 'Seed library swap', firstReply.join(','));
ok('proof waiting over 2 days is listed with a link', j.proof_waiting.length === 1 && j.proof_waiting[0].link === `/?mission=${mission}`, JSON.stringify(j.proof_waiting));
const quiet = j.quiet_newcomers.map((x) => x.id);
ok('a newcomer quiet for 5 days is listed', quiet.includes(Q), JSON.stringify(j.quiet_newcomers));
ok('active, brand-new, older and example members are not', !quiet.includes(A) && !quiet.includes(N) && !quiet.includes(P) && !quiet.includes(S));

// 60 days reaches Pat (30 days ago) but not the moderator, who joined just over 60 days ago.
const wide = (await as(M, () => one(`select member_journeys(60) j`))).j;
ok('a longer window picks up older sign-ups', wide.join.signups === 4 && wide.days === 60, `got ${wide.join.signups}`);
ok('the window is capped at 180 days', (await as(M, () => one(`select member_journeys(9999) j`))).j.days === 180);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
