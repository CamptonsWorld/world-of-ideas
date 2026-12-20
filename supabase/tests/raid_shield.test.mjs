// Checks the Raid Shield (surge detector, newcomer holds, slow mode, Calm mode,
// release, newcomer votes in the feed) and follow-through (due dates,
// check-ins, quiet releases, stall nudges) against an in-process Postgres.
//   npm run test:raids
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); if (!cond) failed++; };
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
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
const migrations = fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort();
for (const f of migrations) {
  try { await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8')); }
  catch (e) { console.log(`ERROR in ${f}:`, e.message, e.where || '', e.detail || ''); process.exit(2); }
}
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
await db.exec(`update rate_limits set max_count = 100000`);
console.log(`applied ${migrations.length} migrations and the seed`);

// --- people -----------------------------------------------------------------
const U = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const [ADMIN, MOD, A, B, H, W] = [1, 2, 10, 11, 12, 13].map(U); // A owns the idea, B plain member, H helper, W worker
const NEW = Array.from({ length: 12 }, (_, i) => U(40 + i));
for (const id of [ADMIN, MOD, A, B, H, W, ...NEW]) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`,
    [id, `${id.slice(-2)}@test.dev`, JSON.stringify({ display_name: `Tester ${id.slice(-2)}` })]);
}
await db.exec(`
  update profiles set role = 'admin' where id = '${ADMIN}';
  update profiles set role = 'moderator' where id = '${MOD}';
  update profiles set created_at = now() - interval '90 days' where id in ('${ADMIN}', '${MOD}', '${A}', '${B}', '${H}', '${W}');
  update profiles set created_at = now() - interval '1 day' where id in (${NEW.map((n) => `'${n}'`).join(',')});
`);
await db.query(`insert into impact_events (user_id, kind, points, base_points, source_type, source_id)
                values ($1, 'adjustment', 80, 80, 'test', gen_random_uuid())`, [H]);

const ideaId = (await one(`insert into ideas (title, description, author_id, author_name) values ('Shade for bus stops', 'Trees and canopies', $1, 'A') returning id`, [A])).id;
const comment = (uid, text) => as(uid, async () => one(
  `insert into idea_comments (idea_id, user_id, text, author) values ($1, $2, $3, 'x') returning id, held_at, held_reason`, [ideaId, uid, text]));
const visibleTo = async (uid, id) => as(uid, async () => (await one(`select count(*)::int n from idea_comments where id = $1`, [id])).n === 1);
const notes = async (uid, type) => q(`select message from notifications where user_id = $1 and type = $2`, [uid, type]);

// --- before any surge ----------------------------------------------------------
ok('new accounts are new', (await one(`select woi_is_new_account($1) b`, [NEW[0]])).b === true);
ok('old accounts are not new', (await one(`select woi_is_new_account($1) b`, [B])).b === false);
const calmBefore = await comment(NEW[0], 'First! Love this.');
ok('without a shield a newcomer comment shows', calmBefore.held_at === null && await visibleTo(B, calmBefore.id));
ok('detector does nothing on a quiet page', (await one(`select woi_detect_raids() n`)).n === 0);

// --- a raid --------------------------------------------------------------------
for (const n of NEW.slice(1)) await comment(n, 'this idea is stupid lol');
for (const n of NEW) await as(n, () => q(`insert into idea_votes (idea_id, user_id, direction) values ($1, $2, -1)`, [ideaId, n]));
ok('detector turns a shield on', (await one(`select woi_detect_raids() n`)).n === 1);
const shield = await one(`select * from raid_shields where target_id = $1`, [ideaId]);
ok('shield is automatic and lasts 24 hours', shield.kind === 'auto' && Math.round((new Date(shield.ends_at) - new Date(shield.starts_at)) / 3600000) === 24);
ok('staff are told', (await notes(ADMIN, 'raid_shield')).length === 1);
ok('the idea owner is told', (await notes(A, 'raid_shield')).length === 1);
ok('detector does not stack shields', (await one(`select woi_detect_raids() n`)).n === 0);
const pub = await as(B, () => one(`select fetch_raid_shield('idea', $1) s`, [ideaId]));
ok('anyone can see the shield is on', pub.s.active === true && pub.s.can_release === false);

// newcomer posts wait; slow mode
await db.exec(`update idea_comments set created_at = created_at - interval '10 minutes'`);
const raider = await comment(NEW[2], 'another drive-by comment');
ok('newcomer comment is held for review', raider.held_reason === 'raid_shield');
ok('held comment is hidden from members', !(await visibleTo(B, raider.id)));
ok('author still sees their held comment', await visibleTo(NEW[2], raider.id));
ok('slow mode stops a second quick post', /Slow mode/.test(await fails(() => comment(NEW[2], 'again'))));
const member = await comment(B, 'I think the canopy cost is too high.');
ok('established member is not held', member.held_at === null);
ok('slow mode applies to members too', /Slow mode/.test(await fails(() => comment(B, 'and another thing'))));
const owner1 = await comment(A, 'Thanks all, keep it kind.');
const owner2 = await comment(A, 'Pinned the FAQ.');
ok('page leaders are exempt from slow mode', !!owner1.id && !!owner2.id && owner2.held_at === null);

// release
ok('plain member cannot open the queue', /Helper Trust/.test(await fails(() => as(B, () => q(`select * from fetch_shield_queue('idea', $1)`, [ideaId])))));
const queue = await as(H, () => q(`select * from fetch_shield_queue('idea', $1)`, [ideaId]));
ok('helper sees the waiting comment', queue.some((r) => r.post_id === raider.id));
ok('newcomer cannot release their own', !!(await fails(() => as(NEW[2], () => q(`select release_shield_post('idea_comment', $1)`, [raider.id])))));
await as(H, () => q(`select release_shield_post('idea_comment', $1)`, [raider.id]));
ok('released comment shows to members', await visibleTo(B, raider.id));

// safety holds stay with moderators
await db.exec(`update profiles set created_at = now() - interval '2 days' where id = '${NEW[3]}'`);
await db.query(`update idea_comments set created_at = created_at - interval '10 minutes' where user_id = $1`, [NEW[3]]);
const threat = await comment(NEW[3], "I'm going to kill you if you post that again");
ok('safety check keeps its own reason', threat.held_at !== null && threat.held_reason !== 'raid_shield', threat.held_reason);
ok('helper cannot release a safety hold', /not waiting/.test(await fails(() => as(H, () => q(`select release_shield_post('idea_comment', $1)`, [threat.id])))));

// calm mode
ok('owner cannot end an automatic shield', /moderator can end/.test(await fails(() => as(A, () => q(`select set_calm_mode('idea', $1, false)`, [ideaId])))));
await as(MOD, () => q(`select set_calm_mode('idea', $1, false)`, [ideaId]));
ok('staff can end it', (await as(B, () => one(`select fetch_raid_shield('idea', $1) s`, [ideaId]))).s.active === false);
ok('plain member cannot turn on Calm mode', !!(await fails(() => as(B, () => q(`select set_calm_mode('idea', $1, true)`, [ideaId])))));
for (let i = 0; i < 3; i++) {
  await as(A, () => q(`select set_calm_mode('idea', $1, true)`, [ideaId]));
  await as(A, () => q(`select set_calm_mode('idea', $1, false)`, [ideaId]));
}
ok('Calm mode is limited to 3 times in 30 days', /3 times/.test(await fails(() => as(A, () => q(`select set_calm_mode('idea', $1, true)`, [ideaId])))));
ok('calm shields are labeled calm', (await one(`select count(*)::int n from raid_shields where target_id = $1 and kind = 'calm'`, [ideaId])).n === 3);

// newcomer votes in the feed
const eng = async () => Number((await one(`select engagement from woi_idea_rank_scores() where idea_id = $1`, [ideaId])).engagement);
const recount = () => db.query(`update ideas set votes = base_votes + (select coalesce(sum(direction), 0) from idea_votes where idea_id = $1) where id = $1`, [ideaId]);
await recount();
const engBefore = await eng();
ok('newcomer downvotes count 0 toward ranking', Number((await one(`select votes from ideas where id = $1`, [ideaId])).votes) === -12 && engBefore > 0, `${engBefore}`);
await as(B, () => q(`insert into idea_votes (idea_id, user_id, direction) values ($1, $2, 1)`, [ideaId, B]));
await recount();
const engAfter = await eng();
ok('an established vote still counts', engAfter === engBefore + 1, `${engBefore} -> ${engAfter}`);
ok('newcomer votes are still recorded', (await one(`select count(*)::int n from idea_votes where idea_id = $1 and direction = -1`, [ideaId])).n === 12);

// sign-up surge warning
for (let i = 0; i < 25; i++) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), $1, '{}')`, [`s${i}@test.dev`]);
}
await db.query(`select woi_detect_raids()`);
ok('admins are warned about a sign-up surge', (await notes(ADMIN, 'signup_surge')).length === 1);
await db.query(`select woi_detect_raids()`);
ok('sign-up warning is not repeated within the hour', (await notes(ADMIN, 'signup_surge')).length === 1);
ok('sign-ups are never paused automatically', (await one(`select signups_paused from site_controls limit 1`)).signups_paused === false);

// --- follow-through ---------------------------------------------------------------
await db.query(`insert into plans (idea_id, goal, success_measure) values ($1, 'Shade 20 stops', 'Stops with shade')`, [ideaId]);
const ms = (await one(`insert into plan_milestones (idea_id, title) values ($1, 'Pilot') returning id`, [ideaId])).id;
const mkTask = async (title, size = 'hour') => (await one(`insert into plan_tasks (idea_id, milestone_id, title, size) values ($1, $2, $3, $4) returning id`, [ideaId, ms, title, size])).id;
const t1 = await mkTask('Photograph Route 4 stops');
const t2 = await mkTask('Draft council letter', 'day');
const t3 = await mkTask('Count shaded stops');

const c1 = await as(W, () => one(`select * from claim_task($1)`, [t1]));
ok('claiming sets a 7-day due date for an hour task', Math.round((new Date(c1.due_at) - new Date(c1.claimed_at)) / 86400000) === 7);
const c2 = await as(W, () => one(`select * from claim_task($1)`, [t2]));
ok('a day task gets 14 days', Math.round((new Date(c2.due_at) - new Date(c2.claimed_at)) / 86400000) === 14);
await as(W, () => q(`update plan_tasks set due_at = now() + interval '1 year' where id = $1`, [t1]));
ok('browser cannot move the due date', Math.round((new Date((await one(`select due_at from plan_tasks where id = $1`, [t1])).due_at) - new Date(c1.claimed_at)) / 86400000) === 7);
ok('someone else cannot check in', !!(await fails(() => as(B, () => q(`select task_checkin($1, 'on_track')`, [t1])))));
await as(W, () => q(`select task_checkin($1, 'need_help', 'Need a ladder')`, [t2]));
ok('need help tells the stewards', (await notes(A, 'task_help')).some((n) => n.message.includes('Need a ladder')));
await as(W, () => q(`select task_checkin($1, 'let_go')`, [t2]));
const t2row = await one(`select status, claimed_by, due_at from plan_tasks where id = $1`, [t2]);
ok('let it go opens the task again', t2row.status === 'open' && t2row.claimed_by === null && t2row.due_at === null);
ok('let it go is logged', (await one(`select count(*)::int n from task_releases where task_id = $1 and reason = 'let_go'`, [t2])).n === 1);

// halfway, due, quiet release
await db.query(`update plan_tasks set claimed_at = now() - interval '4 days', due_at = now() + interval '3 days' where id = $1`, [t1]);
let hk = (await one(`select woi_follow_through_housekeeping() r`)).r;
ok('halfway nudge goes out once', hk.halfway === 1 && (await notes(W, 'task_checkin')).length === 1);
hk = (await one(`select woi_follow_through_housekeeping() r`)).r;
ok('halfway nudge is not repeated', hk.halfway === 0);
await db.query(`update plan_tasks set claimed_at = now() - interval '8 days', due_at = now() - interval '1 day' where id = $1`, [t1]);
hk = (await one(`select woi_follow_through_housekeeping() r`)).r;
ok('due nudge goes out', hk.due === 1 && hk.released === 0);
await db.query(`update plan_tasks set due_at = now() - interval '8 days' where id = $1`, [t1]);
const c3 = await as(W, () => one(`select * from claim_task($1)`, [t3]));
await db.query(`update plan_tasks set due_at = now() - interval '8 days', nudged_due_at = now() where id = $1`, [t3]);
await as(W, () => q(`select submit_proof('task', $1, 'note', null, 'Counted 14')`, [t3]));
hk = (await one(`select woi_follow_through_housekeeping() r`)).r;
const t1row = await one(`select status, claimed_by from plan_tasks where id = $1`, [t1]);
ok('quiet task is released after 7 more days', hk.released === 1 && t1row.status === 'open' && t1row.claimed_by === null);
ok('worker is told there is no penalty', (await notes(W, 'task_released')).some((n) => n.message.includes('No penalty')));
ok('a task with proof waiting is not released', (await one(`select status from plan_tasks where id = $1`, [t3])).status === 'review' && !!c3);
ok('worker sees their own releases', (await as(W, () => one(`select count(*)::int n from task_releases`))).n === 2);
ok('others cannot see them', (await as(B, () => one(`select count(*)::int n from task_releases`))).n === 0);

// stalled idea
await db.query(`update plans set created_at = now() - interval '30 days' where idea_id = $1`, [ideaId]);
await db.query(`update proofs set status = 'pending' where idea_id = $1`, [ideaId]);
await db.query(`update ideas set stage = 'planned' where id = $1`, [ideaId]);
const before = (await notes(A, 'idea_stalled')).length;
hk = (await one(`select woi_follow_through_housekeeping() r`)).r;
ok('stewards get a stall nudge with open tasks', hk.stalled >= 1 && (await notes(A, 'idea_stalled')).length === before + 1
  && (await notes(A, 'idea_stalled')).at(-1).message.includes('Photograph Route 4'));
hk = (await one(`select woi_follow_through_housekeeping() r`)).r;
ok('stall nudge waits 21 days before repeating', (await notes(A, 'idea_stalled')).length === before + 1);
let ft = (await as(B, () => one(`select fetch_idea_follow_through($1) f`, [ideaId]))).f;
ok('30 days quiet is not yet "quiet"', ft.is_quiet === false && ft.quiet_days >= 29);
await db.query(`update plans set created_at = now() - interval '50 days' where idea_id = $1`, [ideaId]);
ft = (await as(B, () => one(`select fetch_idea_follow_through($1) f`, [ideaId]))).f;
ok('45+ days without confirmed work shows as quiet', ft.is_quiet === true);
ok('starter plans are never nudged', (await one(`select count(*)::int n from idea_stall_nudges n join plans p on p.idea_id = n.idea_id where p.is_seed`)).n === 0);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
