// Checks the ranking for polls, mini ideas, bills and policy drafts: quality
// scores (same in the browser and the database), low-effort posts staying out
// of Trending and Hot but not hidden, top picks, staff controls and the weights.
//   npm run test:civic-ranking
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { scorePoll, scoreMini, scorePolicy } from '../../src/quality/civicQuality.js';
process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) failed++; };
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid || ''}', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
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
for (const f of ['seed.sql', 'seed_commons.sql', 'seed_civic.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

// --- weights live with the feed's -------------------------------------------------------
{
  const r = await one(`select count(*) filter (where group_name = 'Polls')::int p, count(*) filter (where group_name = 'Mini ideas')::int m,
                              count(*) filter (where group_name = 'Laws and policy')::int l from feed_ranking_weights`);
  ok('new weights sit in the Feed Ranking panel', r.p === 11 && r.m === 7 && r.l === 11, JSON.stringify(r));
  ok('every weight starts at its default', (await one(`select count(*)::int n from feed_ranking_weights where value <> default_value`)).n === 0);
}

// --- the browser and the database agree ----------------------------------------------------
const polls = [
  { question: 'Pizza or tacos', details: '', kind: 'choice', options: ['A', 'B'], topic: 'general' },
  { question: 'Should every city publish its budget as a simple, searchable website?', details: 'Most budgets today are long PDFs. A searchable site would let anyone see where the money goes, line by line, without filing a request.', kind: 'yes_no', options: [], topic: 'government' },
  { question: 'Which should our town fix first?', details: 'The council has money for one project this year.', kind: 'choice', options: ['Sidewalks', 'Bus stops', 'Parks', 'Not sure'], topic: 'cities' },
  { question: 'Obviously cars are ruining cities, don\u2019t you agree?', details: '', kind: 'yes_no', options: [], topic: 'cities' },
  { question: 'Remote work is good for small towns.', details: 'Agree or disagree, from where you live.', kind: 'scale', options: [], topic: 'work' },
  { question: 'WHICH CASINO HAS THE BEST BONUS CLICK HERE', details: '', kind: 'choice', options: ['One', 'Two'], topic: 'general' },
  { question: '\u00bfDeber\u00edan las ciudades plantar m\u00e1s \u00e1rboles en las calles?', details: 'Sombra, aire m\u00e1s limpio y calles m\u00e1s frescas en verano.', kind: 'yes_no', options: [], topic: 'ecology' },
];
for (const [i, p] of polls.entries()) {
  const js = scorePoll(p);
  const opts = p.kind === 'yes_no' ? ['Yes', 'No', 'Not sure'] : p.kind === 'scale' ? ['Strongly disagree', 'Disagree', 'Not sure', 'Agree', 'Strongly agree'] : p.options;
  const sql = (await one(`select woi_poll_quality($1, $2, $3, $4, $5) r`, [p.question, p.details, p.kind, opts, p.topic])).r;
  const same = js.score === sql.score && js.checks.every((c, k) => c.points === sql.checks[k].points);
  ok(`poll ${i + 1}: same score in the browser and the database (${js.score})`, same, same ? '' : JSON.stringify({ js: js.checks, sql: sql.checks }));
}
ok('a two-word poll with A/B choices is low effort', scorePoll(polls[0]).score < 40);
ok('a clear poll with context scores high', scorePoll(polls[1]).score >= 70);
ok('leading wording costs points', scorePoll(polls[3]).checks.find((c) => c.key === 'fair').points === 0);
ok('a "Not sure" choice earns points', scorePoll(polls[2]).checks.find((c) => c.key === 'choices').points === 20);

const minis = [
  { body: 'cool idea here', topic: 'general' },
  { body: 'A tool library in every apartment building so renters can borrow a drill instead of buying one.', topic: 'cities' },
  { body: 'BUY NOW CHEAP FOLLOWERS DM ME', topic: 'general' },
  { body: 'Shade sails over bus stops', topic: 'cities' },
  { body: 'Bancos de semillas en las bibliotecas para cada barrio', topic: 'ecology' },
];
for (const [i, m] of minis.entries()) {
  const js = scoreMini(m);
  const sql = (await one(`select woi_mini_quality($1, $2) r`, [m.body, m.topic])).r;
  const same = js.score === sql.score && js.checks.every((c, k) => c.points === sql.checks[k].points);
  ok(`mini ${i + 1}: same score in the browser and the database (${js.score})`, same, same ? '' : JSON.stringify({ js: js.checks, sql: sql.checks }));
}

const LONG = `## Section 1. Purpose\nToday many families cannot find safe places for kids to play after school. ${'Each city park would stay open until 9 pm with lights and a staff member on duty. '.repeat(4)}\n## Section 2. Funding\nThe cost is paid for by the parks budget, with a report to the council every year.\n## Section 3. Takes effect\nThis takes effect within 90 days.\n`;
const drafts = [
  { title: 'Fix parks', summary: 'parks', body: 'make parks better', scope: 'local', place: '' },
  { title: 'Parks open late', summary: 'Keep city parks open and lit until 9 pm so families have a safe place for kids after school, paid for by the parks budget.', body: LONG, scope: 'local', place: 'Example City' },
  { title: 'Open data for every school', summary: 'Every school publishes its budget.', body: '1. Publish the budget.\n2. Publish test results.', scope: 'global', place: '' },
];
for (const [i, d] of drafts.entries()) {
  const js = scorePolicy(d);
  const sql = (await one(`select woi_policy_quality($1, $2, $3, $4, $5) r`, [d.title, d.summary, d.body, d.scope, d.place])).r;
  const same = js.score === sql.score && js.checks.every((c, k) => c.points === sql.checks[k].points);
  ok(`policy draft ${i + 1}: same score in the browser and the database (${js.score})`, same, same ? '' : JSON.stringify({ js: js.checks, sql: sql.checks }));
}

// --- people -------------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // admin
const C = 'cccccccc-0000-4000-8000-000000000003'; // member, 30 days
const D = 'dddddddd-0000-4000-8000-000000000004'; // member, 30 days
const F = 'ffffffff-0000-4000-8000-000000000009'; // member, 30 days
const N = 'eeeeeeee-0000-4000-8000-000000000005'; // 2 days old
const E = '88888888-0000-4000-8000-000000000008'; // 3 days old
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${A}', 'a@test.dev', now(), '{"display_name":"Ada"}'), ('${C}', 'c@test.dev', now(), '{"display_name":"Cy"}'),
  ('${D}', 'd@test.dev', now(), '{"display_name":"Di"}'), ('${F}', 'f@test.dev', now(), '{"display_name":"Fe"}'),
  ('${N}', 'n@test.dev', now(), '{"display_name":"Nu"}'), ('${E}', 'e@test.dev', now(), '{"display_name":"Ed"}');
  update profiles set created_at = now() - interval '30 days' where id in ('${A}','${C}','${D}','${F}');
  update profiles set created_at = now() - interval '2 days' where id = '${N}';
  update profiles set created_at = now() - interval '3 days' where id = '${E}';
  update profiles set role = 'admin' where id = '${A}';
  update feature_flags set state = 'on' where key in ('polls', 'mini_ideas', 'bills', 'top_ideas');`);

// --- polls ----------------------------------------------------------------------------------
ok('the form check matches', (await as(C, () => one(`select poll_quality_check('Pizza or tacos', '', 'choice', array['A','B']) r`))).r.score === scorePoll(polls[0]).score);
ok('the form check says where the floor is', Number((await as(C, () => one(`select poll_quality_check('Pizza or tacos') r`))).r.floor) === 40);
ok('demo polls were scored', (await one(`select count(*) filter (where quality_score is null)::int n from polls`)).n === 0);

const low = (await as(C, () => one(`select poll_create('Pizza or tacos', array['A','B']) id`))).id;
const good = (await as(D, () => one(`select poll_create($1, '{}', 'yes_no', $2, 'world', 'government', 14) id`, [polls[1].question, polls[1].details]))).id;
ok('scores are saved when a poll is made', (await one(`select quality_score s from polls where id = $1`, [low])).s === scorePoll(polls[0]).score
  && (await one(`select quality_score s from polls where id = $1`, [good])).s === scorePoll(polls[1]).score);

const feed = async (uid, tab) => (await as(uid, () => one(`select polls_feed($1) f`, [tab]))).f;
{
  const trending = await feed(F, 'trending');
  ok('a low-effort poll stays out of Trending', !trending.some((p) => p.id === low));
  ok('a clear poll is in Trending', trending.some((p) => p.id === good));
  ok('a low-effort poll is still in New', (await feed(F, 'new')).some((p) => p.id === low));
  ok('a low-effort poll stays out of World', !(await feed(F, 'world')).some((p) => p.id === low));
  const mine = (await feed(C, 'mine')).find((p) => p.id === low);
  ok('the asker is told it is limited, with its score and checks', mine && mine.limited === true && mine.quality === scorePoll(polls[0]).score && mine.quality_checks.length === 6);
  const other = (await feed(F, 'new')).find((p) => p.id === low);
  ok('other people do not see the score', other && other.limited === null && other.quality === null);
  ok('swipe feed fields are unchanged', ['id', 'question', 'kind', 'options', 'voted', 'voters'].every((k) => k in trending[0]));
}

// Votes from 7+ day accounts lift a poll more than votes from new accounts.
const p2 = (await as(F, () => one(`select poll_create($1, array['Sidewalks','Bus stops','Parks','Not sure'], 'choice', $2, 'community', 'cities', 7) id`, [polls[2].question, polls[2].details]))).id;
const p3 = (await as(A, () => one(`select poll_create('Which should our county fix first this year?', array['Roads','Libraries','Clinics','Not sure'], 'choice', 'The county has money for one project this year.', 'community', 'cities', 7) id`))).id;
const opt = async (poll, i) => (await one(`select id from poll_options where poll_id = $1 order by sort limit 1 offset $2`, [poll, i])).id;
const vote = async (u, poll, i) => { const o = await opt(poll, i); await as(u, () => q(`select poll_vote($1, array[$2]::uuid[])`, [poll, o])); };
for (const u of [C, D]) await vote(u, p2, 0);
for (const u of [N, E]) await vote(u, p3, 0);
{
  const t = await feed(F, 'trending');
  ok('7+ day votes count more than new-account votes', t.findIndex((p) => p.id === p2) < t.findIndex((p) => p.id === p3));
}

// Top picks: the ranking features clear polls with enough long-time voters.
await as(A, () => q(`select set_feed_ranking_weight('poll_feature_voters', 2)`));
{
  const f = await feed(F, 'featured');
  const pick = f.find((p) => p.id === p2);
  ok('a clear poll with enough 7+ day voters is a top pick', pick && pick.top_pick === true && pick.is_featured === false);
  ok('a poll without enough 7+ day voters is not', !f.some((p) => p.id === p3));
  ok('staff picks come first', f.findIndex((p) => p.is_featured) <= 0);
}
// Raid guard: when new accounts swing a poll, it is not picked.
for (const u of [N, E]) await vote(u, p2, 1);
ok('a poll swung by new accounts is not a top pick', !(await feed(F, 'featured')).some((p) => p.id === p2));
await as(A, () => q(`select reset_feed_ranking_weights()`));

// Staff controls.
ok('members cannot change the ranking', /staff/.test(await fails(() => as(C, () => q(`select civic_rank_set('poll', $1, 1, true)`, [good]))) || ''));
await as(A, () => q(`select civic_rank_set('poll', $1, 1, true, null, 'Test hide')`, [good]));
ok('a poll staff hide leaves Trending', !(await feed(F, 'trending')).some((p) => p.id === good));
ok('but stays in New', (await feed(F, 'new')).some((p) => p.id === good));
await as(A, () => q(`select civic_rank_clear('poll', $1)`, [good]));
ok('clearing brings it back', (await feed(F, 'trending')).some((p) => p.id === good));
ok('members cannot read overrides', (await as(C, () => q(`select * from civic_rank_overrides`))).length === 0);
ok('anon cannot call the score functions', !!(await fails(() => asAnon(() => q(`select * from woi_poll_rank_scores()`)))));
ok('members cannot see the staff preview', /staff/.test(await fails(() => as(C, () => q(`select admin_civic_ranking('poll')`))) || ''));
{
  const prev = (await as(A, () => one(`select admin_civic_ranking('poll', 100) r`))).r;
  ok('staff preview lists polls with their parts', prev.length > 2 && ['score', 'quality', 'listed', 'engagement', 'low_effort_mult', 'gap'].every((k) => k in prev[0]));
  ok('staff preview is best first', prev.every((r, i) => i === 0 || Number(prev[i - 1].score) >= Number(r.score)));
}

// --- mini ideas ------------------------------------------------------------------------------
{
  const lowMini = (await as(C, () => one(`select (mini_idea_post('cool idea here')).id`))).id;
  const goodMini = (await as(D, () => one(`select (mini_idea_post($1, 'cities')).id`, [minis[1].body]))).id;
  const hot = await as(F, () => q(`select * from mini_ideas_feed('hot')`));
  ok('a low-effort mini idea stays out of Hot', !hot.some((m) => m.id === lowMini));
  ok('a clear mini idea is in Hot', hot.some((m) => m.id === goodMini));
  ok('a low-effort mini idea is still in New', (await as(F, () => q(`select * from mini_ideas_feed('new')`))).some((m) => m.id === lowMini));
  const mine = (await as(C, () => q(`select * from mini_ideas_feed('mine')`))).find((m) => m.id === lowMini);
  ok('the author is told it is limited', mine && mine.limited === true && mine.quality === scoreMini(minis[0]).score);
  const seen = (await as(F, () => q(`select * from mini_ideas_feed('new')`))).find((m) => m.id === lowMini);
  ok('others do not see the score', seen && seen.limited === null && seen.quality === null);
  await db.exec(`update mini_ideas set held_at = now() where id = '${goodMini}'`);
  ok('held mini ideas stay hidden from others', !(await as(F, () => q(`select * from mini_ideas_feed('new')`))).some((m) => m.id === goodMini));
  ok('but their author still sees them', (await as(D, () => q(`select * from mini_ideas_feed('mine')`))).some((m) => m.id === goodMini));
}

// --- bills -----------------------------------------------------------------------------------
{
  const list = async () => (await as(F, () => one(`select bills_list('active') b`))).b;
  const before = await list();
  ok('published bills are listed', before.length >= 2);
  const last = before[before.length - 1].id;
  await as(A, () => q(`select civic_rank_set('bill', $1, 1, false, 7, 'Vote this week')`, [last]));
  const after = await list();
  ok('a pinned bill comes first', after[0].id === last && after[0].pinned === true);
  ok('members do not see completeness', !('completeness' in after[0]));
  ok('staff see completeness', 'completeness' in (await as(A, () => one(`select bills_list('active') b`))).b[0]);
  const thin = (await one(`select id from bills where status = 'published' and id <> $1 limit 1`, [last])).id;
  await db.exec(`update bills set summary = left(summary, 60), key_points = '[]', sources = '[]', contact_url = null where id = '${thin}'`);
  const prev = (await as(A, () => one(`select admin_civic_ranking('bill') r`))).r;
  const t = prev.find((r) => r.id === thin);
  ok('a thin write-up is marked down', t && Number(t.completeness) < 0.5 && Number(t.thin_mult) < 1);
}

// --- policy drafts ---------------------------------------------------------------------------
{
  const ins = async (uid, d) => (await one(`insert into policy_drafts (title, summary, body, scope, place, author_id) values ($1, $2, $3, $4, $5, $6) returning id, quality_score`,
    [d.title, d.summary, d.body, d.scope, d.place, uid]));
  const thin = await ins(C, drafts[0]);
  const full = await ins(D, drafts[1]);
  ok('policy drafts are scored when saved', thin.quality_score === scorePolicy(drafts[0]).score && full.quality_score === scorePolicy(drafts[1]).score);
  const ranked = await asAnon(() => q(`select * from policy_drafts_ranked()`));
  ok('a full draft ranks above a thin one', ranked.findIndex((r) => r.id === full.id) < ranked.findIndex((r) => r.id === thin.id));
  await db.exec(`update policy_drafts set body = body || ' More detail.' where id = '${thin.id}'`);
  ok('editing a draft re-scores it', (await one(`select quality_score s from policy_drafts where id = $1`, [thin.id])).s === scorePolicy({ ...drafts[0], body: `${drafts[0].body} More detail.` }).score);
}

console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
