// Checks AI discussion summaries: the switch, who may turn a summary on,
// what Claude is given to read (and what it never sees), cleaning and safety
// checks on what comes back, refresh limits, feedback, staff hide, the
// spend cap and the example data. Applies every migration and seed to PGlite.
//   npm run test:summaries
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
const as = async (uid, fn, role = 'authenticated') => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${uid || ''}', false); select set_config('request.jwt.claim.role', '${role}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
};
const fails = async (fn) => { try { await fn(); return false; } catch (e) { return e.message; } };
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
const get = (uid, type, id, role = 'authenticated') => as(uid, async () => (await one(`select summary_get($1, $2) r`, [type, id])).r, role);
const server = (fn) => as(null, fn, 'service_role');
const queue = () => server(async () => (await one(`select summary_queue() r`)).r);
const save = (id, hash, count, result, cost = 1.5) => server(async () =>
  (await one(`select summary_save($1, $2, $3, 'claude-opus-5-5', $4, $5::jsonb) r`, [id, hash, count, cost, JSON.stringify(result)])).r);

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
for (const f of ['seed.sql', 'seed_commons.sql', 'seed_summaries.sql', 'seed.sql', 'seed_commons.sql', 'seed_summaries.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (seeds twice)');

const IDEA1 = (await one(`select md5('woi-seed-idea-1')::uuid id`)).id;

// --- switch, AI job, examples -------------------------------------------------------
ok('switch exists and is off', (await one(`select state from feature_flags where key = 'idea_summaries'`)).state === 'off');
ok('unlocks: staff at m1, on at m2', (await one(`select string_agg(milestone_key || ':' || state, ',' order by milestone_key) s from feature_unlocks where feature_key = 'idea_summaries'`)).s === 'm1:staff,m2:on');
const ai = await one(`select models->>'idea_summary' m, jobs->>'idea_summary' j from ai_settings`);
ok('AI job added on Claude Opus 5.5, under the main cap', ai.m === 'claude-opus-5-5' && ai.j === 'true');
ok('ai_usage accepts the new job', !(await fails(() => db.query(`insert into ai_usage (job, model, cost_cents) values ('idea_summary', 'claude-opus-5-5', 0)`))));
await db.exec(`delete from ai_usage`);
ok('four example summaries, not doubled by a second seed run', (await one(`select count(*)::int n from ai_summaries where is_seed`)).n === 4);
ok('example mood history, not doubled', (await one(`select count(*)::int n from ai_summary_history`)).n === 9);
ok('summary settings: $10 cap, 5 comments, 12 thread replies', await one(`select 1 from summary_settings where monthly_cap_cents = 1000 and min_comments = 5 and thread_min_replies = 12`));

await as(null, async () => {
  ok('switch off: visitors get nothing', (await one(`select summary_get('idea', $1) r`, [IDEA1])).r.feature === false);
  ok('visitors cannot read the tables', !!(await fails(() => db.query(`select summary from ai_summaries`))));
  ok('visitors cannot turn summaries on', !!(await fails(() => db.query(`select summary_set('idea', $1, true)`, [IDEA1]))));
  ok('visitors cannot read the queue', !!(await fails(() => db.query(`select summary_queue()`))));
}, 'anon');

await db.exec(`update feature_flags set state = 'on' where key = 'idea_summaries'`);
const ex = await get(null, 'idea', IDEA1, 'anon');
ok('switch on: visitors see the example summary', ex.status === 'ready' && ex.mood === 'mostly_positive' && ex.example === true && ex.questions.length === 3);
ok('examples carry a mood history and reach numbers', ex.history.length === 3 && typeof ex.reach.comments_7d === 'number');
ok('visitors cannot manage it', ex.can_manage === false && ex.can_hide === false);
ok('examples are never sent to Claude', (await queue()).items.length === 0);

// --- people -----------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // admin
const O = 'bbbbbbbb-0000-4000-8000-000000000002'; // idea author
const M = 'cccccccc-0000-4000-8000-000000000003'; // member
const B = 'dddddddd-0000-4000-8000-000000000004'; // banned member
const S = 'eeeeeeee-0000-4000-8000-000000000005'; // author whose posting is paused
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${A}', 'a@test.dev', now(), '{"display_name":"Ada"}'), ('${O}', 'o@test.dev', now(), '{"display_name":"Ola"}'),
  ('${M}', 'm@test.dev', now(), '{"display_name":"Max"}'), ('${B}', 'b@test.dev', now(), '{"display_name":"Bo"}'),
  ('${S}', 's@test.dev', now(), '{"display_name":"Sam"}');`);
await db.exec(`update profiles set created_at = now() - interval '30 days';
  update profiles set role = 'admin' where id = '${A}';
  update profiles set is_banned = true where id = '${B}';
  update profiles set posting_suspended_until = now() + interval '3 days' where id = '${S}';`);
const IDEA = (await one(`insert into ideas (title, description, author_id) values ('Rain gardens on every block', 'Turn kerb strips into rain gardens.', '${O}') returning id`)).id;
const IDEA_S = (await one(`insert into ideas (title, author_id) values ('Paused author idea', '${S}') returning id`)).id;
const comment = async (uid, text, idea = IDEA) => (await one(`insert into idea_comments (idea_id, user_id, text) values ($1, $2, $3) returning id`, [idea, uid, text])).id;
const c1 = await comment(M, 'Love this. Which plants survive dry summers?');
await comment(M, 'The city might pay for the curb cuts.');
await comment(A, 'Worried about mosquitoes in standing water.');

// --- turning it on ----------------------------------------------------------------------
ok('a member cannot turn it on for someone else\'s idea', /Only the author/.test(await as(M, () => fails(() => db.query(`select summary_set('idea', $1, true)`, [IDEA])))));
ok('an author with paused posting cannot turn it on', /paused/.test(await as(S, () => fails(() => db.query(`select summary_set('idea', $1, true)`, [IDEA_S])))));
let g = await as(O, async () => (await one(`select summary_set('idea', $1, true) r`, [IDEA])).r);
ok('the author turns it on: too few comments yet', g.status === 'too_few' && g.comments === 3 && g.min_comments === 5 && g.can_manage);
ok('visitors see nothing until a summary is ready', (await get(null, 'idea', IDEA, 'anon')).status === 'too_few' && !(await get(null, 'idea', IDEA, 'anon')).summary);
ok('too few comments: nothing is sent', (await queue()).items.length === 0);

await comment(M, 'Could the school next door help plant them?');
const bannedC = await comment(B, 'This is a dumb waste of money.');
const heldC = await comment(M, 'Held comment text that must not be read.');
await db.exec(`update idea_comments set held_at = now(), held_reason = 'test' where id = '${heldC}'`);
ok('held comments and banned members are left out', (await one(`select woi_summary_count('idea', $1) n`, [IDEA])).n === 4);
await comment(O, 'Thanks all! I will map the first street this week.');
let qd = await queue();
ok('five readable comments: the summary is due', qd.items.length === 1 && qd.items[0].id === g.id && qd.items[0].count === 5);
const item = qd.items[0];
ok('Claude gets the title, the idea and the comments, oldest first', item.title === 'Rain gardens on every block' && /kerb strips/.test(item.about) && item.sources.length === 5
  && new Date(item.sources[0].at) <= new Date(item.sources[4].at));
ok('Claude never sees held or banned members\' words', !item.sources.some((x) => x.id === heldC || x.id === bannedC));
ok('the status moved from too few to waiting', (await one(`select status from ai_summaries where id = $1`, [g.id])).status === 'waiting');
ok('members cannot save a summary', !!(await as(O, () => fails(() => db.query(`select summary_save($1, 'x', 1, 'm', 0, '{}'::jsonb)`, [g.id])))));

// --- saving Claude's answer ---------------------------------------------------------------
let r = await save(g.id, item.hash, item.count, {
  summary: 'People like the idea and want to know which plants cope with dry summers. One worry is standing water.',
  mood: 'jubilant',
  counts: { positive: 3, neutral: '1', critical: 1 },
  themes: [{ label: 'Plants for dry summers', count: 2, mood: 'neutral' }, { label: 'x'.repeat(80), count: 'lots', mood: 'angry' }, 'junk'],
  questions: [{ text: 'Which plants survive dry summers?', comment_id: c1, answered: false },
              { text: 'Made-up link', comment_id: '11111111-1111-4111-8111-111111111111', answered: 'maybe' }],
  suggestions: [{ text: 'Ask the school next door to help plant', count: 1 }],
  concerns: [{ text: 'Mosquitoes in standing water', comment_id: heldC }],
});
const row = await one(`select * from ai_summaries where id = $1`, [g.id]);
ok('saved and showing', r.ok && row.status === 'ready' && row.source_count === 5 && row.runs === 1 && Number(row.cost_cents) === 1.5);
ok('an unknown mood becomes mixed', row.mood === 'mixed');
ok('counts that are not numbers become 0', row.counts.positive === 3 && row.counts.neutral === 0 && row.counts.critical === 1);
ok('labels are clipped, bad moods and non-objects dropped', row.themes.length === 2 && row.themes[1].label.length === 40 && !row.themes[1].mood && !row.themes[1].count);
ok('links only to comments that were really there', row.questions[0].comment_id === c1 && !row.questions[1].comment_id && row.questions[1].answered === undefined);
ok('no links to held comments', !row.concerns[0].comment_id);
ok('a mood snapshot is kept', (await one(`select count(*)::int n from ai_summary_history where summary_id = $1`, [g.id])).n === 1);
g = await get(null, 'idea', IDEA, 'anon');
ok('visitors now see it', g.status === 'ready' && /dry summers/.test(g.summary) && g.source_count === 5 && g.new_since === 0);
ok('nothing new: not due again', (await queue()).items.length === 0);

// --- refresh ------------------------------------------------------------------------------
ok('refresh with no new comments is refused', /No new comments/.test(await as(O, () => fails(() => db.query(`select summary_refresh('idea', $1)`, [IDEA])))));
await comment(M, 'Our street would sign up.');
ok('a member cannot refresh', !!(await as(M, () => fails(() => db.query(`select summary_refresh('idea', $1)`, [IDEA])))));
ok('new comment but too soon: not due by itself', (await queue()).items.length === 0);
g = await as(O, async () => (await one(`select summary_refresh('idea', $1) r`, [IDEA])).r);
ok('the author asks for a refresh', g.requested === true && g.refreshes_left === 1 && g.new_since === 1);
qd = await queue();
ok('a requested refresh is due', qd.items.length === 1 && qd.items[0].count === 6);
await save(g.id, qd.items[0].hash, qd.items[0].count, { summary: 'Still positive; a street has offered to sign up first.', mood: 'mostly_positive', counts: { positive: 4, neutral: 1, critical: 1 }, themes: [], questions: [], suggestions: [], concerns: [] });
ok('history grows with each run', (await one(`select count(*)::int n from ai_summary_history where summary_id = $1`, [g.id])).n === 2);
await comment(M, 'One more thought on drainage.');
await as(O, () => db.query(`select summary_refresh('idea', $1)`, [IDEA]));
await comment(M, 'And another.');
ok('two refreshes a day, then the limit', /rate limit/.test(await as(O, () => fails(() => db.query(`select summary_refresh('idea', $1)`, [IDEA])))));
ok('staff have no refresh limit', !(await as(A, () => fails(() => db.query(`select summary_refresh('idea', $1)`, [IDEA])))));

// --- feedback -----------------------------------------------------------------------------
const sid = g.id;
let fb = await as(M, async () => (await one(`select summary_feedback($1, true) r`, [sid])).r);
ok('a member says it is fair', fb.accurate === 1 && fb.inaccurate === 0);
fb = await as(M, async () => (await one(`select summary_feedback($1, false) r`, [sid])).r);
ok('changing the answer moves the count', fb.accurate === 0 && fb.inaccurate === 1);
fb = await as(M, async () => (await one(`select summary_feedback($1, null) r`, [sid])).r);
ok('taking it back removes it', fb.accurate === 0 && fb.inaccurate === 0);
ok('banned members cannot give feedback', !!(await as(B, () => fails(() => db.query(`select summary_feedback($1, true)`, [sid])))));
ok('visitors cannot give feedback', !!(await as(null, () => fails(() => db.query(`select summary_feedback($1, true)`, [sid])), 'anon')));

// --- safety and staff ------------------------------------------------------------------------
qd = await queue();
await save(sid, qd.items[0].hash, qd.items[0].count, { summary: 'One comment says i know where you live, which is a threat.', mood: 'mixed', counts: {}, themes: [], questions: [], suggestions: [], concerns: [] });
ok('the safety check holds a summary that repeats a threat', (await one(`select status from ai_summaries where id = $1`, [sid])).status === 'held');
ok('visitors see nothing while held', !(await get(null, 'idea', IDEA, 'anon')).summary);
ok('the author sees it is waiting for a check', (await get(O, 'idea', IDEA)).status === 'held');
ok('members cannot hide or release', !!(await as(M, () => fails(() => db.query(`select summary_hide($1, false, null)`, [sid])))));
await as(A, () => db.query(`select summary_hide($1, false, null)`, [sid]));
ok('staff release a held summary', (await one(`select status from ai_summaries where id = $1`, [sid])).status === 'ready');
ok('hiding needs a reason', /reason/.test(await as(A, () => fails(() => db.query(`select summary_hide($1, true, '')`, [sid])))));
await as(A, () => db.query(`select summary_hide($1, true, 'Misreads the discussion')`, [sid]));
g = await get(O, 'idea', IDEA);
ok('staff hide: the author sees why, visitors see nothing', g.status === 'hidden' && g.hidden_reason === 'Misreads the discussion' && !(await get(M, 'idea', IDEA)).summary);
ok('staff still see a hidden summary', (await get(A, 'idea', IDEA)).summary && (await get(A, 'idea', IDEA)).can_hide === true);
ok('the author is told and it is logged', (await one(`select count(*)::int n from notifications where user_id = '${O}' and message like 'A moderator hid the AI summary%'`)).n === 1
  && (await one(`select count(*)::int n from moderation_actions where target_type = 'ai_summary'`)).n === 2);
ok('hidden summaries are not refreshed', !!(await as(O, () => fails(() => db.query(`select summary_refresh('idea', $1)`, [IDEA])))));
await as(A, () => db.query(`select summary_hide($1, false, null)`, [sid]));

// --- turning off, failures, the caps ------------------------------------------------------------
await as(O, () => db.query(`select summary_set('idea', $1, false)`, [IDEA]));
ok('turned off: visitors see nothing, nothing is sent', !(await get(null, 'idea', IDEA, 'anon')).summary && (await queue()).items.length === 0);
await as(O, () => db.query(`select summary_set('idea', $1, true)`, [IDEA]));
ok('turned back on: the old summary shows again', (await get(null, 'idea', IDEA, 'anon')).status === 'ready');

const IDEA2 = (await one(`insert into ideas (title, author_id) values ('Tool library', '${O}') returning id`)).id;
for (let i = 0; i < 5; i++) await comment(M, `Tool library comment ${i}`, IDEA2);
await as(O, () => db.query(`select summary_set('idea', $1, true)`, [IDEA2]));
const s2 = (await one(`select id from ai_summaries where target_id = $1`, [IDEA2])).id;
ok('a new summary waits for the next run', (await get(O, 'idea', IDEA2)).status === 'waiting');
await server(() => db.query(`select summary_fail($1, 'API 500', 0.2)`, [s2]));
ok('a failed run is logged and backs off', (await one(`select status from ai_summaries where id = $1`, [s2])).status === 'failed' && !(await queue()).items.some((x) => x.id === s2));
ok('members cannot mark a run failed', (await as(O, async () => { await db.query(`select summary_fail($1, 'x', 0)`, [s2]).catch(() => null); return true; })) && (await one(`select runs from ai_summaries where id = $1`, [s2])).runs === 1);
await db.exec(`update ai_summaries set failed_at = now() - interval '7 hours' where id = '${s2}'`);
ok('after 6 hours it is tried again', (await queue()).items.some((x) => x.id === s2));
await db.exec(`insert into ai_usage (job, model, cost_cents) values ('idea_summary', 'claude-opus-5-5', 1000)`);
ok('the summary cap stops all runs', /budget/.test((await queue()).skip));
await db.exec(`update summary_settings set monthly_cap_cents = 5000; update feature_flags set state = 'off' where key = 'idea_summaries'`);
ok('switch off stops all runs', /off/.test((await queue()).skip));
await db.exec(`update feature_flags set state = 'staff' where key = 'idea_summaries'`);
ok('staff-only: members see nothing', (await get(M, 'idea', IDEA)).feature === false && (await get(A, 'idea', IDEA)).feature === true);
ok('staff-only: members cannot turn it on', /aren't open/.test(await as(O, () => fails(() => db.query(`select summary_set('idea', $1, true)`, [IDEA2])))));
await db.exec(`update feature_flags set state = 'on' where key = 'idea_summaries'`);

// --- forum threads ----------------------------------------------------------------------------
const T = (await one(`insert into discussions (title, body, author_id, board) values ('Where do we start?', 'Ideas welcome.', '${O}', 'general') returning id`)).id;
for (let i = 0; i < 11; i++) await db.query(`insert into discussion_comments (discussion_id, user_id, content) values ($1, $2, $3)`, [T, M, `Reply ${i}`]);
g = await as(O, async () => (await one(`select summary_set('thread', $1, true) r`, [T])).r);
ok('threads need 12 replies', g.status === 'too_few' && g.comments === 11 && g.min_comments === 12);
await db.query(`insert into discussion_comments (discussion_id, user_id, content) values ($1, $2, 'Reply 12')`, [T, M]);
await db.exec(`update ai_summaries set failed_at = now() where id = '${s2}'`);
qd = await queue();
ok('then the thread summary is due', qd.items.some((x) => x.target_type === 'thread' && x.count === 12));
ok('a forum thread linked to an idea feeds the idea summary', await (async () => {
  await db.query(`insert into discussions (title, body, author_id, board, idea_id) values ('Rain garden plants', 'Swap list', $1, 'general', $2)`, [M, IDEA]);
  return (await one(`select woi_summary_count('idea', $1) n`, [IDEA])).n === 9;
})());
ok('thread example summary shows', (await get(null, 'thread', (await one(`select md5('woi-seed-forum-5')::uuid id`)).id, 'anon')).status === 'ready');

// --- staff overview and settings -----------------------------------------------------------------
ok('members cannot see the overview', !!(await as(M, () => fails(() => db.query(`select summary_overview()`)))));
const ov = await as(A, async () => (await one(`select summary_overview() r`)).r);
ok('overview: spend, status counts and mood totals (real ideas only)', Number(ov.spent_cents) >= 1000 && ov.by_status.ready >= 1 && ov.mood.ideas === 1 && ov.mood.by_mood.mixed === 1 && ov.by_status.waiting === 1);
ok('members cannot change the settings', !!(await as(M, () => fails(() => db.query(`select set_summary_settings('{"min_comments": 2}'::jsonb)`)))));
await as(A, () => db.query(`select set_summary_settings('{"min_comments": 3, "owner_refreshes": 5}'::jsonb)`));
ok('admins change the settings', await one(`select 1 from summary_settings where min_comments = 3 and owner_refreshes = 5`));
ok('admins can pick the model for the job', !(await as(A, () => fails(() => db.query(`select set_ai_settings('{"models": {"idea_summary": "claude-haiku-5-5"}}'::jsonb)`)))));

// --- clean-up ----------------------------------------------------------------------------------------
await db.exec(`delete from ideas where id = '${IDEA2}'`);
ok('deleting an idea deletes its summary', (await one(`select count(*)::int n from ai_summaries where target_id = '${IDEA2}'`)).n === 0);
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed removes the example summaries', (await one(`select count(*)::int n from ai_summaries where is_seed`)).n === 0
  && (await one(`select count(*)::int n from ai_summaries`)).n === 2);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
