// Checks "best ideas rise": confirmed work in the feed score, credits and the fork trail.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:rise
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { rankIdeas, DEFAULT_RANKING_WEIGHTS } from '../../src/utils/feedRanking.js';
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

// --- people -------------------------------------------------------------------------
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ADMIN = id(1), FOUNDER = id(2), NEWBIE = id(3), BANNED = id(4);
const W = Array.from({ length: 12 }, (_, i) => id(100 + i)); // workers
const everyone = [ADMIN, FOUNDER, NEWBIE, BANNED, ...W];
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ${everyone.map((u, i) =>
  `('${u}', 'u${i}@test.dev', '{"display_name":"Person ${i}","age_band":"18+"}')`).join(',')};`);
await q(`update profiles set created_at = now() - interval '60 days' where id = any($1::uuid[]) and id <> $2`, [everyone, NEWBIE]);
await q(`update profiles set role = 'admin' where id = $1`, [ADMIN]);
await q(`update profiles set is_banned = true where id = $1`, [BANNED]);

// Two ideas alike in every way, 10 days old, no author (so no author spacing).
const idea = async (title, extra = '') => (await one(
  `insert into ideas (title, category, votes, created_at${extra ? ', forked_from' : ''})
   values ($1, 'ecology', 6, now() - interval '10 days'${extra ? ', $2' : ''}) returning id`, extra ? [title, extra] : [title])).id;
const X = await idea('Rise test X');
const Y = await idea('Rise test Y');

let n = 0;
const work = (user, ideaId, { kind = 'task_done', by = FOUNDER, ago = '1 day', points = 10, reversed = false } = {}) => q(
  `insert into impact_events (user_id, kind, points, base_points, source_type, source_id, confirmed_by, idea_id, created_at, reversed_at)
   values ($1, $2, $3, $3, 'test', $4, $5, $6, now() - $7::interval, $8)`,
  [user, kind, points, id(900000 + n++), by, ideaId, ago, reversed ? new Date().toISOString() : null]);
const parts = async (ideaId) => one(`select *, score / diversity_mult as pre from woi_idea_rank_scores(null) where idea_id = $1`, [ideaId]);
const close = (a, b) => Math.abs(Number(a) - Number(b)) <= 1e-9 * Math.max(1, Math.abs(Number(a)), Math.abs(Number(b)));

ok('the alike ideas start level', close((await parts(X)).pre, (await parts(Y)).pre));

// --- what counts ----------------------------------------------------------------------
await work(W[0], X);
let x = await parts(X);
ok('confirmed work adds progress points', Number(x.progress_pts) === 4 && x.progress_people === 1, `${x.progress_pts}`);
ok('an idea with confirmed work scores higher', Number(x.pre) > Number((await parts(Y)).pre));

await work(W[1], Y, { by: W[1] });                        // confirmed their own work
await work(W[2], Y, { kind: 'review', points: 2 });       // reviewing is not building
await work(W[3], Y, { kind: 'event_organized', by: null, points: 20 });
await work(NEWBIE, Y);                                    // account under a week old
await work(BANNED, Y);
await work(W[4], Y, { reversed: true });
await work(W[5], Y, { ago: '31 days' });                  // too long ago
let y = await parts(Y);
ok('self-confirmed, review, organizer, new, banned, reversed and old work do not count', y.progress_people === 0 && Number(y.progress_pts) === 0 && y.last_work_hours === null, JSON.stringify({ p: y.progress_people }));

await work(W[0], X, { ago: '2 days' });                   // same person again
ok('people are counted, not pieces of work', (await parts(X)).progress_people === 1);

// --- the clock ------------------------------------------------------------------------
x = await parts(X);
const g = DEFAULT_RANKING_WEIGHTS;
const expectDecay = (age, workH, people) => 1 / Math.pow(age - (Math.min(people, 3) / 3) * Math.max(age - workH, 0) + g.age_offset_hours, g.gravity);
ok('one person turns the clock a third of the way back', close(x.time_decay, expectDecay(Number(x.age_hours), Number(x.last_work_hours), 1)) && Math.abs(Number(x.last_work_hours) - 24) < 0.1,
  `${x.time_decay} vs ${expectDecay(Number(x.age_hours), Number(x.last_work_hours), 1)}`);
await work(W[6], X, { ago: '3 hours' });
await work(W[7], X, { by: ADMIN, ago: '5 days' });
x = await parts(X);
ok('three people: age counts from the latest work', x.progress_people === 3 && Math.abs(Number(x.last_work_hours) - 3) < 0.1
  && close(x.time_decay, 1 / Math.pow(Number(x.last_work_hours) + g.age_offset_hours, g.gravity)), `${x.time_decay}`);
ok('an active 10-day-old idea beats an idle one by a lot', Number(x.pre) > 20 * Number((await parts(Y)).pre));

for (let i = 0; i < 12; i++) await work(W[i], Y, { by: ADMIN, ago: '6 hours' });
y = await parts(Y);
ok('progress counts at most 10 people', y.progress_people === 10 && Number(y.progress_pts) === 40, `${y.progress_people}`);

// --- the feed order and the browser copy ------------------------------------------------
const pos = async (ideaId) => (await q(`select idea_id from fetch_feed_rank(1000)`)).findIndex((r) => r.idea_id === ideaId);
ok('the active idea rises in the feed', (await pos(Y)) >= 0 && (await pos(Y)) < 10, `#${(await pos(Y)) + 1}`);

const rows = await q(`
  select i.*, p.influence author_influence, p.submissions author_submissions,
         (select count(*)::int from saved_ideas s where s.idea_id = i.id) saves,
         g.people progress_people, g.last_work_at
  from ideas i left join profiles p on p.id = i.author_id
  left join woi_idea_progress() g on g.idea_id = i.id`);
const maxInfluence = Math.max(1, ...((await q(`select influence from profiles`)).map((r) => Number(r.influence))));
// Scores and "now" from one statement, so the browser copy ages ideas to the same moment.
const sqlScores = await q(`select idea_id, score, now() t from woi_idea_rank_scores(null) where not hidden`);
const now = new Date(sqlScores[0].t).getTime();
const js = new Map(rankIdeas(rows.map((r) => ({ ...r, created_at: new Date(r.created_at).toISOString(), last_work_at: r.last_work_at && new Date(r.last_work_at).toISOString() })),
  DEFAULT_RANKING_WEIGHTS, { maxInfluence, now }).map((r) => [r.id, r.score]));
const off = sqlScores.filter((r) => !(Math.abs(js.get(r.idea_id) - Number(r.score)) <= 1e-6 * Math.max(1e-12, Number(r.score))));
ok('the browser copy scores every idea like the database', off.length === 0 && js.size === sqlScores.length, `${off.length} differ`);
ok('the browser copy counts progress', js.get(Y) > js.get(X) * 0 && js.get(Y) !== rankIdeas(rows.filter((r) => r.id === Y).map((r) => ({ ...r, progress_people: 0, last_work_at: null })), DEFAULT_RANKING_WEIGHTS, { maxInfluence, now })[0].score);

// --- weights ------------------------------------------------------------------------------
ok('the new weights are listed', (await asAnon(() => q(`select key from feed_ranking_weights where group_name = 'Progress' order by sort_order`))).map((r) => r.key).join() === 'progress,work_freshness');
await as(ADMIN, () => q(`select set_feed_ranking_weight('progress', 0)`));
await as(ADMIN, () => q(`select set_feed_ranking_weight('work_freshness', 0)`));
x = await parts(X);
ok('with both weights at 0 work changes nothing', Number(x.progress_pts) === 0 && close(x.pre, (await one(`select score / diversity_mult pre from woi_idea_rank_scores(null) where idea_id = $1`, [X])).pre)
  && close(x.time_decay, 1 / Math.pow(Number(x.age_hours) + g.age_offset_hours, g.gravity)));
await as(ADMIN, () => q(`select reset_feed_ranking_weights()`));
ok('reset brings them back', Number((await one(`select value from feed_ranking_weights where key = 'progress'`)).value) === 4);

const preview = await as(ADMIN, () => q(`select * from admin_feed_ranking_preview(500)`));
const py = preview.find((r) => r.idea_id === Y);
ok('the staff preview shows progress', Number(py?.progress_pts) === 40 && py.progress_people === 10 && py.last_work_hours != null);
ok('members cannot call the progress helper', !!(await fails(() => as(W[0], () => q(`select * from woi_idea_progress()`)))));
ok('anon cannot call the raw scorer', !!(await fails(() => asAnon(() => q(`select * from woi_idea_rank_scores(null)`)))));

// --- credits --------------------------------------------------------------------------------
const credits = await asAnon(() => q(`select * from get_idea_credits($1)`, [X]));
ok('credits list the people who built it', credits.length === 3 && credits[0].user_id === W[0] && credits[0].points === 20 && credits[0].pieces === 2, JSON.stringify(credits.map((c) => [c.display_name, c.points])));
const yCredits = (await asAnon(() => q(`select user_id from get_idea_credits($1, 200)`, [Y]))).map((r) => r.user_id);
ok('credits include newcomers', yCredits.includes(NEWBIE));
const yc = Object.fromEntries((await asAnon(() => q(`select * from get_idea_credits($1, 200)`, [Y]))).map((r) => [r.user_id, r]));
ok('credits leave out banned people, self-confirmed work, reviews and organizing',
  !yc[BANNED] && yc[W[1]]?.pieces === 1 && yc[W[2]]?.kinds.join() === 'task_done' && yc[W[3]]?.kinds.join() === 'task_done');
ok('W4 counts only for the work that was not reversed', (await asAnon(() => q(`select pieces from get_idea_credits($1, 200) where user_id = $2`, [Y, W[4]])))[0]?.pieces === 1);
ok('credits do not show who confirmed', !Object.keys(credits[0]).some((k) => k.includes('confirm')));

const demo = await one(`select e.idea_id, count(distinct e.user_id)::int n from impact_events e join ideas i on i.id = e.idea_id and i.is_seed
  where e.kind = 'task_done' group by 1 order by 2 desc limit 1`);
ok('demo ideas have credits', demo && (await asAnon(() => q(`select * from get_idea_credits($1)`, [demo.idea_id]))).length >= 1);

// --- the fork trail ---------------------------------------------------------------------------
await q(`update ideas set license = 'cc-by-4.0' where id = $1`, [X]);
const B = await idea('Rise fork B', X);
const C = await idea('Rise fork C', B);
const trail = await asAnon(() => q(`select * from get_idea_lineage($1)`, [C]));
ok('the trail lists every idea it builds on, nearest first', trail.map((r) => r.idea_id).join() === [B, X].join() && trail[0].depth === 1 && trail[1].depth === 2);
ok('the trail carries licenses', trail[1].license === 'cc-by-4.0' && trail[0].license === null);
ok('an original idea has no trail', (await asAnon(() => q(`select * from get_idea_lineage($1)`, [X]))).length === 0);
await q(`update ideas set forked_from = $1 where id = $2`, [C, X]); // a loop, which the app never makes
const loop = await asAnon(() => q(`select * from get_idea_lineage($1)`, [C]));
ok('a loop in the trail ends', loop.length === 2, `${loop.length}`);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
