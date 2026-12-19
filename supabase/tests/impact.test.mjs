// Checks impact points, Trust, skill vouches and the scoreboard.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:impact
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

// --- demo progress -----------------------------------------------------------------
const seedCounts = async () => one(`select
  (select count(*)::int from impact_events) ev,
  (select count(*)::int from proofs where status = 'confirmed') pr,
  (select count(*)::int from skill_vouches) sv,
  (select sum(impact_points)::int from profiles) pts`);
const before = await seedCounts();
ok('demo people earned points', (await one(`select count(*)::int n from profiles where is_seed and impact_points > 0`)).n >= 3, JSON.stringify(before));
ok('cached totals match the events', (await one(`select count(*)::int n from profiles p where p.impact_points <> coalesce((select sum(points) from impact_events e where e.user_id = p.id and e.reversed_at is null), 0)`)).n === 0);
ok('some demo ideas are active', (await one(`select count(*)::int n from ideas where is_seed and stage = 'active'`)).n >= 5);
ok('one demo idea is proven', (await one(`select count(*)::int n from ideas where is_seed and stage = 'proven'`)).n === 1);
ok('demo milestone paid its crew', (await one(`select count(*)::int n from impact_events where kind = 'milestone_done'`)).n >= 2);
ok('demo points spread over weeks', (await one(`select count(distinct date_trunc('week', created_at))::int n from impact_events`)).n >= 4);
ok('demo teammates vouched', before.sv > 0);
await db.exec(fs.readFileSync(`${dir}/seed_impact.sql`, 'utf8'));
ok('demo progress is safe to run twice', JSON.stringify(await seedCounts()) === JSON.stringify(before), JSON.stringify(await seedCounts()));

// --- people ----------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // founder
const C = 'cccccccc-0000-4000-8000-000000000003'; // helper
const D = 'dddddddd-0000-4000-8000-000000000004'; // crew
const E = 'eeeeeeee-0000-4000-8000-000000000005'; // stranger
const M = 'ffffffff-0000-4000-8000-000000000006'; // moderator
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Di","age_band":"18+"}'),
  ('${E}', 'e@test.dev', '{"display_name":"Ed","age_band":"18+"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Mo","age_band":"18+"}');
  update profiles set role = 'moderator' where id = '${M}';`);

let ideaId, ms1;
const tasks = {};
await as(A, async () => {
  await db.query(`insert into ideas (title, category, author_id) values ('Fix the creek', 'ecology', $1)`, [A]);
  ideaId = (await one(`select id from ideas where title = 'Fix the creek'`)).id;
  await db.query(`insert into plans (idea_id, goal) values ($1, 'Clear 2 km of creek')`, [ideaId]);
  await db.query(`insert into plan_milestones (idea_id, title, position) values ($1, 'First cleanup day', 1)`, [ideaId]);
  ms1 = (await one(`select id from plan_milestones where idea_id = $1`, [ideaId])).id;
  const list = [['flyer', 'day', true, null], ['call', 'hour', true, null], ['map', 'hour', true, null], ['post', 'hour', true, null],
    ['haul', 'week', false, 'Houston, TX'], ['extra', 'hour', true, null]];
  for (const [title, size, remote, city] of list) {
    await db.query(`insert into plan_tasks (idea_id, milestone_id, title, size, is_remote, city) values ($1, $2, $3, $4, $5, $6)`,
      [ideaId, title === 'extra' ? null : ms1, title, size, remote, city]);
  }
  for (const r of await q(`select id, title from plan_tasks where idea_id = $1`, [ideaId])) tasks[r.title] = r.id;
});

const doTask = async (who, title) => as(who, async () => {
  await db.query(`select claim_task($1)`, [tasks[title]]);
  return (await one(`select id from submit_proof('task', $1, 'note', null, 'done')`, [tasks[title]])).id;
});
const review = async (who, proofId, approve = true) => as(who, () => db.query(`select review_proof($1, $2)`, [proofId, approve]));
const pts = async (u) => (await one(`select impact_points p from profiles where id = $1`, [u])).p;

// --- earning -----------------------------------------------------------------------
await as(C, async () => {
  ok('cannot write impact events', !!(await fails(() => db.query(`insert into impact_events (user_id, kind, points, base_points, source_type, source_id) values ($1, 'adjustment', 999, 999, 'x', gen_random_uuid())`, [C]))));
  await db.query(`update profiles set impact_points = 5000 where id = $1`, [C]);
  ok('cannot set own points', (await pts(C)) === 0);
  ok('cannot call the award function', !!(await fails(() => db.query(`select woi_award_impact($1, 'adjustment', 999, 'x', gen_random_uuid())`, [C]))));
});

const pFlyer = await doTask(C, 'flyer');
ok('nothing paid before confirmation', (await pts(C)) === 0);
await review(A, pFlyer);
ok('day task pays 30', (await pts(C)) === 30);
ok('reviewer gets 2', (await pts(A)) === 2);
const ev = await one(`select * from impact_events where user_id = $1 and kind = 'task_done'`, [C]);
ok('event keeps its evidence', ev.confirmed_by === A && ev.idea_id === ideaId && ev.category === 'ecology' && ev.note === 'flyer');

const pCall = await doTask(C, 'call');
await review(A, pCall, false);
ok('sent-back work pays nothing', (await pts(C)) === 30);

// pair rule: from one confirmer, the 4th confirmation in 30 days is halved
await as(C, async () => { await db.query(`select (submit_proof('task', $1, 'note', null, 'again')).id`, [tasks.call]); });
await review(A, (await one(`select id from proofs where task_id = $1 and status = 'pending'`, [tasks.call])).id);
await review(A, await doTask(C, 'map'));
ok('2nd and 3rd from the same confirmer pay in full', (await pts(C)) === 50);
await review(A, await doTask(C, 'post'));
ok('4th from the same confirmer is halved', (await pts(C)) === 55, String(await pts(C)));

// in-person week task, confirmed by someone else: full points and a city
await as(D, async () => { await db.query(`select set_commitment('idea', $1, 'crew', 'Lead', '{organizing}', 4, 'hi')`, [ideaId]); });
await as(A, async () => {
  const c = await one(`select id from commitments where space_id = $1 and user_id = $2`, [ideaId, D]);
  await db.query(`select review_commitment($1, true)`, [c.id]);
});
const pHaul = await doTask(C, 'haul');
await review(D, pHaul);
ok('week task from a new confirmer pays 100', (await pts(C)) === 155);
ok('in-person task records the city', (await one(`select city from impact_events where source_id = $1 and kind = 'task_done'`, [pHaul])).city === 'Houston, TX');

// milestone: everyone who finished a task on it, plus the sender, gets 50
await as(D, async () => { await db.query(`select submit_proof('milestone', $1, 'note', null, 'Cleanup day happened')`, [ms1]); });
const msProof = (await one(`select id from proofs where milestone_id = $1`, [ms1])).id;
await review(A, msProof);
// A has already confirmed C's work 4 times this month, so C's milestone share is halved too.
ok('milestone pays the people who did it', (await pts(C)) === 180, String(await pts(C)));
ok('milestone pays the sender', (await one(`select count(*)::int n from impact_events where user_id = $1 and kind = 'milestone_done'`, [D])).n === 1);
ok('idea is proven', (await one(`select stage from ideas where id = $1`, [ideaId])).stage === 'proven');

// review credit is capped at 20 a day
await db.exec(`insert into impact_events (user_id, kind, points, base_points, source_type, source_id)
  select '${A}', 'review', 2, 2, 'test', gen_random_uuid() from generate_series(1, 8);
  update profiles set impact_points = impact_points + 16 where id = '${A}';`);
const aBefore = await pts(A);
await review(A, await doTask(C, 'extra'));
ok('reviews stop paying at 20 a day', (await pts(A)) === aBefore, `${aBefore} -> ${await pts(A)}`);

// --- Trust -------------------------------------------------------------------------
const trustC = await one(`select get_trust($1) t`, [C]);
ok('trust score and level', trustC.t.score === (await pts(C)) && trustC.t.level === 'helper', JSON.stringify(trustC.t).slice(0, 200));
ok('next level shown', trustC.t.next_level === 'builder' && trustC.t.next_at === 300);
ok('counts by kind', trustC.t.counts.task_done === 6 && trustC.t.counts.milestone_done === 1, JSON.stringify(trustC.t.counts));
ok('recent evidence with idea titles', trustC.t.recent.length > 0 && trustC.t.recent[0].idea_title === 'Fix the creek');
await db.exec(`update impact_events set created_at = now() - interval '13 months' where user_id = '${C}' and kind = 'milestone_done'`);
const msPts = (await one(`select points from impact_events where user_id = $1 and kind = 'milestone_done'`, [C])).points;
ok('points older than a year count half', (await one(`select woi_trust_score($1) s`, [C])).s === Math.round((await pts(C)) - msPts / 2));
ok('levels', (await one(`select woi_trust_level(0) a, woi_trust_level(50) b, woi_trust_level(300) c, woi_trust_level(1000) d, woi_trust_level(3000) e`)).e === 'mentor');

// --- vouches -------------------------------------------------------------------------
await as(E, async () => {
  ok('strangers cannot vouch', /worked with/.test(await fails(() => db.query(`select vouch_skill($1, 'design')`, [C]))));
  ok('stranger sees no vouch button', (await one(`select get_trust($1) t`, [C])).t.can_vouch === false);
});
await as(C, async () => {
  ok('cannot vouch for yourself', /yourself/.test(await fails(() => db.query(`select vouch_skill($1, 'design')`, [C]))));
});
await as(A, async () => {
  ok('teammate sees the vouch button', (await one(`select get_trust($1) t`, [C])).t.can_vouch === true);
  const v = await one(`select * from vouch_skill($1, '  Graphic   Design ')`, [C]);
  ok('teammate vouches, skill tidied', v.skill === 'graphic design' && v.idea_id === ideaId);
  for (const s of ['writing', 'mapping', 'phone calls', 'hauling']) await db.query(`select vouch_skill($1, $2)`, [C, s]);
  ok('up to 5 skills per person', /up to 5/.test(await fails(() => db.query(`select vouch_skill($1, 'juggling')`, [C]))));
  await db.query(`select unvouch_skill($1, 'hauling')`, [C]);
  ok('take a vouch back', (await one(`select count(*)::int n from skill_vouches where voucher_id = $1 and user_id = $2`, [A, C])).n === 4);
  ok('cannot write vouches directly', !!(await fails(() => db.query(`insert into skill_vouches (user_id, skill) values ($1, 'cheating')`, [C]))));
});
await as(D, async () => { await db.query(`select vouch_skill($1, 'graphic design')`, [C]); });
const skills = (await one(`select get_trust($1) t`, [C])).t.skills;
ok('vouches counted per skill', skills[0].skill === 'graphic design' && skills[0].n === 2, JSON.stringify(skills));
ok('person told about a vouch', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'skill_vouch'`, [C])).n >= 1);

// --- scoreboard -------------------------------------------------------------------------
await as(C, async () => { await db.query(`select set_commitment('group', (select id from groups where is_public and is_seed limit 1), 'crew')`); });
const week = await q(`select * from get_scoreboard('week', 'people', null, 50)`);
ok('people board ranks by points', week.length > 0 && week.every((r, i) => i === 0 || week[i - 1].points >= r.points));
ok('helper is on this week\'s board', week.some((r) => r.id === C));
const eco = await q(`select * from get_scoreboard('all', 'people', 'ecology', 50)`);
ok('cause filter', eco.some((r) => r.id === C) && eco.every((r) => r.points > 0));
const clubs = await q(`select * from get_scoreboard('week', 'clubs', null, 50)`);
ok('club board counts members\' points', clubs.some((r) => r.people >= 1 && r.points >= 100), JSON.stringify(clubs[0]));
const cities = await q(`select * from get_scoreboard('all', 'cities', null, 50)`);
ok('city board', cities.some((r) => r.name === 'Houston, TX'));
await as(C, async () => {
  const me = (await one(`select get_my_impact('week') m`)).m;
  const weekPts = (await one(`select sum(points)::int s from impact_events where user_id = $1 and created_at > now() - interval '7 days'`, [C])).s;
  ok('my rank and points', me.points === weekPts && me.rank >= 1 && me.ranked >= 1, JSON.stringify(me));
});
await asAnon(async () => {
  ok('anyone can see the scoreboard', (await q(`select * from get_scoreboard('month', 'people', null, 10)`)).length > 0);
  ok('anyone can see a Trust panel', (await one(`select get_trust($1) t`, [C])).t.score > 0);
  ok('evidence is public', (await one(`select count(*)::int n from impact_events where user_id = $1`, [C])).n > 0);
});
await db.exec(`update profiles set is_banned = true where id = '${C}'`);
ok('banned people leave the board', !(await q(`select * from get_scoreboard('week', 'people', null, 100)`)).some((r) => r.id === C));
await db.exec(`update profiles set is_banned = false where id = '${C}'`);

// --- reversal ---------------------------------------------------------------------------
const target = await one(`select id, points from impact_events where user_id = $1 and kind = 'task_done' and source_id = $2`, [C, pHaul]);
await as(E, async () => {
  ok('only moderators reverse points', /moderators/.test(await fails(() => db.query(`select reverse_impact($1, 'nope')`, [target.id]))));
});
const cBefore = await pts(C);
await as(M, async () => {
  ok('moderator must say why', /say why/.test(await fails(() => db.query(`select reverse_impact($1, '  ')`, [target.id]))));
  await db.query(`select reverse_impact($1, 'Proof photo was from another event')`, [target.id]);
  ok('cannot reverse twice', /nothing to reverse/.test(await fails(() => db.query(`select reverse_impact($1, 'again')`, [target.id]))));
});
ok('reversal takes the points back', (await pts(C)) === cBefore - target.points);
ok('reversed evidence is hidden', !(await asAnon(() => q(`select id from impact_events where id = $1`, [target.id]))).length);
ok('person told about the reversal', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'impact_reversed'`, [C])).n === 1);

// --- RLS, cleanup --------------------------------------------------------------------------
ok('RLS on new tables', (await one(`select bool_and(relrowsecurity) b from pg_class where relname in ('impact_events', 'skill_vouches')`)).b === true);
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed removes demo points', (await one(`select count(*)::int n from impact_events e left join profiles p on p.id = e.user_id where p.id is null or p.is_seed`)).n === 0);
ok('real points survive', (await pts(C)) > 0 && (await one(`select count(*)::int n from impact_events where user_id = $1`, [C])).n > 0);

console.log(failed ? `\n${failed} impact check(s) failed` : '\nall impact checks passed');
process.exit(failed ? 1 : 0);
