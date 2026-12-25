// Checks Phase 1: plans, tasks, proof of done, idea stages and commitments.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:db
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (seeds twice)');

// --- seeds ---------------------------------------------------------------------
ok('36 starter plans', (await one(`select count(*)::int n from plans where is_seed`)).n === 36);
ok('starter ideas are planned', (await one(`select count(*)::int n from ideas where idea_data->>'starterSet' = 'solarpunk' and stage = 'planned'`)).n === 36);
const zh = await one(`select id from ideas where title = 'Zero Hunger Grid'`);
const zhMs = await q(`select title, done_when from plan_milestones where idea_id = $1 order by position`, [zh.id]);
ok('milestones parsed from the plan', zhMs.length === 3 && zhMs[0].title === 'Rescue' && zhMs[0].done_when.startsWith('a shared app'), JSON.stringify(zhMs[0]));
const zhTasks = await q(`select title, is_remote, size from plan_tasks where idea_id = $1 order by position`, [zh.id]);
ok('tasks parsed from the first 90 days', zhTasks.length === 3 && zhTasks[0].title.startsWith('Pick one city'), zhTasks[0]?.title);
ok('success measure saved', (await one(`select success_measure s from plans where idea_id = $1`, [zh.id])).s.startsWith('Pounds of food'));
ok('local starter idea has in-person tasks', (await one(`select bool_and(not t.is_remote) b from plan_tasks t join ideas i on i.id = t.idea_id where i.city = 'Houston, TX'`)).b === true);
ok('every author is steward of their ideas', (await one(`select count(*)::int n from ideas i where author_id is not null and not exists (
    select 1 from commitments c where c.space_type = 'idea' and c.space_id = i.id and c.user_id = i.author_id and c.level = 'steward')`)).n === 0);
ok('club members mirrored', (await one(`select count(*)::int n from group_members gm where not exists (
    select 1 from commitments c where c.space_type = 'group' and c.space_id = gm.group_id and c.user_id = gm.user_id)`)).n === 0);
ok('other demo ideas stay sparks', (await one(`select count(*)::int n from ideas where is_seed and idea_data->>'starterSet' is distinct from 'solarpunk' and stage <> 'spark'`)).n === 0);

// --- people ----------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // founder, adult
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // no age yet, later a teen
const C = 'cccccccc-0000-4000-8000-000000000003'; // adult helper
const D = 'dddddddd-0000-4000-8000-000000000004'; // adult crew member
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bo"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Di","age_band":"nonsense"}');`);
ok('age band from sign-up', (await one(`select woi_age_band($1) b`, [A])).b === '18+');
ok('no age band when not given or invalid', (await one(`select count(*)::int n from profile_private where user_id in ($1, $2)`, [B, D])).n === 0);
await asAnon(async () => {
  ok('visitors cannot read anyone\'s age band', !!(await fails(() => db.query(`select * from profile_private`))));
});
ok('profiles no longer carry the age band', (await one(`select count(*)::int n from information_schema.columns where table_name = 'profiles' and column_name like 'age%'`)).n === 0);

let ideaId, t1, t2, t3, tLocal, ms1;
await as(A, async () => {
  ok('you can read your own age band', (await one(`select age_band from profile_private where user_id = $1`, [A])).age_band === '18+');
  ok('but not anyone else\'s', (await q(`select age_band from profile_private where user_id = $1`, [C])).length === 0);
  ok('cannot change own age band directly', !!(await fails(() => db.query(`update profile_private set age_band = '13-17' where user_id = $1`, [A]))));
  ok('cannot call the internal age functions', !!(await fails(() => db.query(`select woi_age_band($1)`, [C]))));

  await db.query(`insert into ideas (title, category, author_id, lat, lng) values ('Fix the creek', 'ecology', $1, 37.774929, -122.419416)`, [A]);
  const idea = await one(`select id, stage, lat, lng from ideas where title = 'Fix the creek'`);
  ideaId = idea.id;
  ok('new idea starts as spark', idea.stage === 'spark');
  ok('location rounded to about 1 km', idea.lat === 37.77 && idea.lng === -122.42, `${idea.lat},${idea.lng}`);
  ok('founder is steward', (await one(`select level from commitments where space_id = $1 and user_id = $2`, [ideaId, A])).level === 'steward');
  await db.query(`update ideas set stage = 'proven' where id = $1`, [ideaId]);
  ok('cannot set stage directly', (await one(`select stage from ideas where id = $1`, [ideaId])).stage === 'spark');

  await db.query(`insert into plans (idea_id, goal, success_measure) values ($1, 'Clear 2 km of creek by June', 'Bags of trash removed')`, [ideaId]);
  ok('goal makes it shaped', (await one(`select stage from ideas where id = $1`, [ideaId])).stage === 'shaped');
  await db.query(`insert into plan_milestones (idea_id, title, done_when, position, status) values ($1, 'First cleanup day', '30 people turn up', 1, 'done')`, [ideaId]);
  ms1 = await one(`select id, status from plan_milestones where idea_id = $1`, [ideaId]);
  ok('milestone status cannot be set directly', ms1.status === 'open');
  for (const [title, remote, skills] of [['Design the flyer', true, '{design}'], ['Call the parks office', true, '{}'], ['Map the trash hotspots', true, '{mapping}'], ['Haul bags on cleanup day', false, '{}']]) {
    await db.query(`insert into plan_tasks (idea_id, milestone_id, title, is_remote, city, skills, status, claimed_by) values ($1, $2, $3, $4, $5, $6, 'done', $7)`,
      [ideaId, ms1.id, title, remote, remote ? null : 'San Francisco, CA', skills, A]);
  }
  const tasks = await q(`select id, title, status, claimed_by from plan_tasks where idea_id = $1 order by created_at, title`, [ideaId]);
  ok('task status and claimer cannot be set directly', tasks.every((t) => t.status === 'open' && t.claimed_by === null));
  [t1, t2, t3, tLocal] = ['Design the flyer', 'Call the parks office', 'Map the trash hotspots', 'Haul bags on cleanup day'].map((n) => tasks.find((t) => t.title === n).id);
  ok('milestone and 3 tasks make it planned', (await one(`select stage from ideas where id = $1`, [ideaId])).stage === 'planned');
  ok('founder cannot step down', /always its steward/.test(await fails(() => db.query(`select set_commitment('idea', $1, 'watch')`, [ideaId]))));
});

await as(B, async () => {
  ok('non-steward cannot add tasks', !!(await fails(() => db.query(`insert into plan_tasks (idea_id, title) values ($1, 'sneaky')`, [ideaId]))));
  await db.query(`update plan_tasks set title = 'hacked' where id = $1`, [t1]);
  ok('non-steward cannot edit tasks', (await one(`select title from plan_tasks where id = $1`, [t1])).title === 'Design the flyer');
  ok('cannot write commitments directly', !!(await fails(() => db.query(`insert into commitments (space_type, space_id, level) values ('idea', $1, 'steward')`, [ideaId]))));
  ok('cannot write proofs directly', !!(await fails(() => db.query(`insert into proofs (idea_id, task_id, submitted_by, note) values ($1, $2, $3, 'x')`, [ideaId, t1, B]))));

  ok('watch', (await one(`select (set_commitment('idea', $1, 'watch')).level l`, [ideaId])).l === 'watch');
  ok('support', (await one(`select (set_commitment('idea', $1, 'support', '', '{writing}', 2)).level l`, [ideaId])).l === 'support');
  ok('skills and hours kept', (await one(`select skills, hours_per_week h from commitments where space_id = $1 and user_id = $2`, [ideaId, B])).h === 2);
  ok('cannot make yourself steward', /invited/.test(await fails(() => db.query(`select set_commitment('idea', $1, 'steward')`, [ideaId]))));

  const claimed = await one(`select * from claim_task($1)`, [t1]);
  ok('claim a remote task', claimed.status === 'claimed' && claimed.claimed_by === B);
  ok('claiming makes you a contributor', (await one(`select level from commitments where space_id = $1 and user_id = $2`, [ideaId, B])).level === 'contribute');
  ok('cannot claim a taken task', /already taken/.test(await fails(() => db.query(`select claim_task($1)`, [t1]))));
  ok('in-person task needs an age', /confirm your age/.test(await fails(() => db.query(`select claim_task($1)`, [tLocal]))));
  ok('under 13 refused', /at least 13/.test(await fails(() => db.query(`select confirm_age((current_date - interval '10 years')::date)`))));
  ok('teen age confirmed', (await one(`select confirm_age((current_date - interval '15 years')::date) b`)).b === '13-17');
  ok('age cannot be re-confirmed', (await one(`select confirm_age('1980-01-01') b`)).b === '13-17');
  ok('teens cannot take in-person tasks', /for adults/.test(await fails(() => db.query(`select claim_task($1)`, [tLocal]))));
  ok('teens do not see in-person tasks', (await q(`select * from fetch_needs_you(100) where idea_id = $1`, [ideaId])).every((r) => r.is_remote));

  ok('proof needs https', /https/.test(await fails(() => db.query(`select submit_proof('task', $1, 'link', 'http://x.test', '')`, [t1]))));
  ok('proof needs something', /link or a note/.test(await fails(() => db.query(`select submit_proof('task', $1, 'note', '', '')`, [t1]))));
  ok('cannot prove a task you are not doing', !!(await fails(() => db.query(`select submit_proof('task', $1, 'note', null, 'done')`, [t2]))));
  const proof = await one(`select * from submit_proof('task', $1, 'link', 'https://example.org/flyer.pdf', 'Flyer done')`, [t1]);
  ok('proof submitted, task in review', proof.status === 'pending' && (await one(`select status from plan_tasks where id = $1`, [t1])).status === 'review');
  ok('cannot confirm your own work', /someone else/.test(await fails(() => db.query(`select review_proof($1, true)`, [proof.id]))));
  ok('contributor cannot mark a milestone', /only the crew/.test(await fails(() => db.query(`select submit_proof('milestone', $1, 'note', null, 'done')`, [ms1.id]))));

  ok('release a task', (await one(`select (claim_task($1)).status s`, [t2])).s === 'claimed' && (await one(`select (release_task($1)).status s`, [t2])).s === 'open');
});

ok('founder told about the proof', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'proof_submitted'`, [A])).n === 1);

await as(C, async () => {
  const p = await one(`select id from proofs where task_id = $1`, [t1]);
  ok('outsider cannot confirm', /only the crew/.test(await fails(() => db.query(`select review_proof($1, true)`, [p.id]))));
  ok('adult can take in-person task', (await one(`select (claim_task($1)).status s`, [tLocal])).s === 'claimed');
  await db.query(`select release_task($1)`, [tLocal]);
  await db.query(`update profiles set skills = '{Design}', location = 'Oakland, CA' where id = $1`, [C]);
});

await as(A, async () => {
  const p = await one(`select id from proofs where task_id = $1`, [t1]);
  const r = await one(`select (review_proof($1, true, 'Looks great')).status s`, [p.id]);
  ok('steward confirms', r === undefined ? false : r.s === 'confirmed');
  ok('task done', (await one(`select status, done_at from plan_tasks where id = $1`, [t1])).status === 'done');
  ok('work by someone else makes it active', (await one(`select stage from ideas where id = $1`, [ideaId])).stage === 'active');
  ok('done tasks cannot be deleted', (await q(`delete from plan_tasks where id = $1 returning id`, [t1])).length === 0);
});
ok('helper told it was confirmed', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'proof_reviewed'`, [B])).n === 1);
ok('activity log records the finished task', (await one(`select count(*)::int n from activity_log where user_id = $1 and action = 'task_done'`, [B])).n === 1);

// the Apply form on an idea: the author reads the applicant's words with the request
await as(C, () => db.query(`insert into applications (idea_id, applicant_id, role_name, message) values ($1, $2, 'Organizer', 'Why this idea: I live nearby')`, [ideaId, C]));
await as(A, async () => {
  const r = await one(`select requested_level, role, message from commitments where space_id = $1 and user_id = $2`, [ideaId, C]);
  ok('an application reaches the idea\'s author with its message', r?.requested_level === 'crew' && r.role === 'Organizer' && r.message === 'Why this idea: I live nearby', JSON.stringify(r));
});
const applied = async (uid) => q(`select message, link, actor_id from notifications where user_id = $1 and type = 'crew_request' and actor_id = $2`, [uid, C]);
{
  const n = await applied(A);
  ok('the author is told someone applied, with a link to the idea', n.length === 1 && / applied to help with ".+"\. Answer on its Plan tab\.$/.test(n[0].message)
    && n[0].link === `/?idea=${ideaId}`, JSON.stringify(n));
  ok('the notification leaves out what they wrote and the role', !/I live nearby|Organizer/.test(n[0]?.message));
  ok('the applicant is not told about their own application', (await applied(C)).length === 0);
  const again = () => as(C, () => db.query(`insert into applications (idea_id, applicant_id, role_name) values ($1, $2, 'Designer')`, [ideaId, C]));
  await again();
  ok('a second application does not notify again while the first is unread', (await applied(A)).length === 1);
  await db.query(`update notifications set read = true where user_id = $1 and actor_id = $2`, [A, C]);
  await again();
  ok('but it does once the author has read it', (await applied(A)).length === 2);
}

// crew request, approval and a proven milestone
await as(D, async () => {
  const c = await one(`select * from set_commitment('idea', $1, 'crew', 'Volunteer lead', '{organizing}', 5, 'I run cleanups')`, [ideaId]);
  ok('crew request is pending', c.level === 'watch' && c.requested_level === 'crew');
  ok('crew request files an application', (await one(`select status, role_name from applications where idea_id = $1 and applicant_id = $2`, [ideaId, D])).role_name === 'Volunteer lead');
  ok('cannot approve own request', !!(await fails(() => db.query(`select review_commitment($1, true)`, [c.id]))));
});
ok('stewards told about crew request, once', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'crew_request' and actor_id = $2`, [A, D])).n === 1);
await as(A, async () => {
  const c = await one(`select id from commitments where space_id = $1 and user_id = $2`, [ideaId, D]);
  ok('steward approves crew', (await one(`select (review_commitment($1, true)).level l`, [c.id])).l === 'crew');
  ok('application marked accepted', (await one(`select status from applications where idea_id = $1 and applicant_id = $2`, [ideaId, D])).status === 'accepted');
});
await as(D, async () => {
  const p = await one(`select id from submit_proof('milestone', $1, 'photo', 'https://example.org/day1.jpg', '34 people came')`, [ms1.id]);
  ok('crew can send milestone proof', !!p.id);
});
await as(A, async () => {
  const p = await one(`select id from proofs where milestone_id = $1`, [ms1.id]);
  await db.query(`select review_proof($1, true)`, [p.id]);
  ok('confirmed milestone makes it proven', (await one(`select stage from ideas where id = $1`, [ideaId])).stage === 'proven');
  await db.query(`update plans set paused = true where idea_id = $1`, [ideaId]);
  ok('pausing the plan', (await one(`select stage from ideas where id = $1`, [ideaId])).stage === 'paused');
  await db.query(`update plans set paused = false where idea_id = $1`, [ideaId]);
  const d = await one(`select id from commitments where space_id = $1 and user_id = $2`, [ideaId, D]);
  ok('steward can promote', (await one(`select (set_member_level($1, 'steward')).level l`, [d.id])).l === 'steward');
});
await as(D, async () => {
  ok('new steward can edit the plan', (await q(`update plans set goal = 'Clear 3 km by June' where idea_id = $1 returning goal`, [ideaId])).length === 1);
});

// Needs you
await as(C, async () => {
  const rows = await q(`select * from fetch_needs_you(50)`);
});
await as(A, async () => {
  await db.query(`insert into plan_tasks (idea_id, title, skills) values ($1, 'Make a logo', '{design}')`, [ideaId]);
});
await as(C, async () => {
  const top = (await q(`select * from fetch_needs_you(5)`))[0];
  ok('a task matching your skills comes first', top.title === 'Make a logo' && top.reason === 'Matches your skills', JSON.stringify(top));
});
await asAnon(async () => {
  ok('anonymous visitors see needs you', (await q(`select * from fetch_needs_you(10)`)).length === 10);
  ok('anonymous cannot claim', !!(await fails(() => db.query(`select claim_task($1)`, [t2]))));
});

// clubs and saved ideas share the same model
const club = await one(`select id from groups where name = 'Technomancers'`);
await as(C, async () => {
  ok('joining a public club as crew joins it', (await one(`select (set_commitment('group', $1, 'crew')).level l`, [club.id])).l === 'crew'
     && (await q(`select 1 from group_members where group_id = $1 and user_id = $2`, [club.id, C])).length === 1);
  ok('stepping down to watch leaves the club', (await one(`select (set_commitment('group', $1, 'watch')).level l`, [club.id])).l === 'watch'
     && (await q(`select 1 from group_members where group_id = $1 and user_id = $2`, [club.id, C])).length === 0);
  await db.query(`select leave_space('group', $1)`, [club.id]);
  ok('leave a club', (await q(`select 1 from commitments where space_id = $1 and user_id = $2`, [club.id, C])).length === 0);
  await db.query(`insert into saved_ideas (idea_id, user_id) values ($1, $2)`, [zh.id, C]);
  ok('saving an idea watches it', (await one(`select level from commitments where space_id = $1 and user_id = $2`, [zh.id, C])).level === 'watch');
  await db.query(`delete from saved_ideas where idea_id = $1 and user_id = $2`, [zh.id, C]);
  ok('unsaving stops watching', (await q(`select 1 from commitments where space_id = $1 and user_id = $2`, [zh.id, C])).length === 0);
  await db.query(`select claim_task(id) from plan_tasks where idea_id = $1 and status = 'open' and is_remote limit 1`, [zh.id]);
  await db.query(`select leave_space('idea', $1)`, [zh.id]);
  ok('leaving an idea gives its tasks back', (await one(`select count(*)::int n from plan_tasks where idea_id = $1 and claimed_by = $2`, [zh.id, C])).n === 0);
});

ok('RLS on every table', (await q(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`)).length === 0);

await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed removes demo plans', (await one(`select count(*)::int n from plans where is_seed`)).n === 0
   && (await one(`select count(*)::int n from plan_tasks where is_seed`)).n === 0);
ok('remove_seed leaves no orphan commitments', (await one(`select count(*)::int n from commitments c where c.space_type = 'idea' and not exists (select 1 from ideas i where i.id = c.space_id)`)).n === 0);
ok('real plan survives', (await one(`select count(*)::int n from plan_tasks where idea_id = $1`, [ideaId])).n === 5);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
