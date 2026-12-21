// Checks launch season: the three new big days and their ways in, the
// every-state board, the daily question (bank, one answer, results, state
// split, suggestions), the starter challenges, the Start here checklist, the
// switches, and that demo rows stay apart from real ones.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:launch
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
const SEEDS = ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_roles.sql', 'seed_missions.sql', 'seed_flagship.sql', 'seed_launch.sql'];
for (const f of [...SEEDS, 'seed_launch.sql']) await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
console.log('migrations and seeds applied (launch seed twice)');

const { FLAGSHIP_MISSIONS, FLAGSHIP_WAYS, FLAGSHIP_UNITS, flagshipKind } = await import('../../src/data/flagshipMissions.js');
const { CHALLENGES } = await import('../../src/data/challenges.js');
const { US_STATES } = await import('../../src/data/usStates.js');
const { MISSION_TEMPLATES } = await import('../../src/components/missions/templates.js');

// --- words and database agree ------------------------------------------------------------
const states = await q(`select code, name from us_states order by code`);
ok('51 states (50 plus DC)', states.length === 51 && US_STATES.length === 51);
ok('site and database list the same states', states.map((s) => `${s.code}:${s.name}`).join() === [...US_STATES].sort((a, b) => a.code.localeCompare(b.code)).map((s) => `${s.code}:${s.name}`).join());
ok('every state has its own tile on the map', new Set(US_STATES.map((s) => `${s.row},${s.col}`)).size === 51
  && US_STATES.every((s) => s.row >= 0 && s.row < 8 && s.col >= 0 && s.col < 12));

const days = await q(`select slug, title, starts_on::text s, ends_on::text e, unit, kind from flagship_missions order by sort`);
ok('nine big days', days.length === 9 && FLAGSHIP_MISSIONS.length === 9);
ok('database and site list the big days in the same order', days.map((r) => r.slug).join() === FLAGSHIP_MISSIONS.map((m) => m.slug).join());
for (const m of FLAGSHIP_MISSIONS) {
  const r = days.find((x) => x.slug === m.slug) || {};
  ok(`${m.slug}: same dates, unit, title and kind`, r.s === m.startsOn && r.e === m.endsOn && r.unit === m.unit && r.title === m.name && r.kind === flagshipKind(m));
  ok(`${m.slug}: ways for its kind, a unit and a template that exist`, !!FLAGSHIP_WAYS[flagshipKind(m)] && !!FLAGSHIP_UNITS[m.unit]
    && m.templateIds.every((id) => MISSION_TEMPLATES.some((t) => t.id === id)));
}
const weekday = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
ok('World Creativity and Innovation Day 2027 is Wednesday April 21', weekday('2027-04-21') === 'Wednesday');
ok('Earth Day rally day is Saturday April 24', weekday('2027-04-24') === 'Saturday');
ok('Friendship Day 2027 is Friday July 30', weekday('2027-07-30') === 'Friday');
ok('International Volunteer Day 2027 is Sunday December 5', weekday('2027-12-05') === 'Sunday');
ok('Earth Day has its rally plan', !!FLAGSHIP_MISSIONS.find((m) => m.slug === 'earth-day').rally?.steps?.length);

const chs = await q(`select slug, title, steps, days from challenges order by sort`);
ok('ten challenges', chs.length === 10 && CHALLENGES.length === 10);
ok('database and site list the same challenges', chs.map((c) => c.slug).join() === CHALLENGES.map((c) => c.slug).join());
for (const c of CHALLENGES) {
  const r = chs.find((x) => x.slug === c.slug) || {};
  ok(`${c.slug}: same title, steps and days`, r.title === c.title && r.steps === c.steps.length && r.days === c.days
    && c.steps.every((s) => s.length >= 5 && s.length <= 160) && c.share?.line && c.hook);
}

const bank = await one(`select count(*)::int n, count(distinct question)::int d, count(*) filter (where status = 'ready')::int r from daily_questions`);
ok('a bank of 90 different questions', bank.n === 90 && bank.d === 90, JSON.stringify(bank));

// --- people ---------------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // adult host with Helper Trust
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const C = 'cccccccc-0000-4000-8000-000000000003';
const D = 'dddddddd-0000-4000-8000-000000000004';
const E = 'eeeeeeee-0000-4000-8000-000000000005';
const S = 'ffffffff-0000-4000-8000-000000000006'; // staff
const X = '99999999-0000-4000-8000-000000000009'; // banned
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bo","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Di","age_band":"18+"}'),
  ('${E}', 'e@test.dev', '{"display_name":"Ed","age_band":"18+"}'),
  ('${S}', 's@test.dev', '{"display_name":"Staff","age_band":"18+"}'),
  ('${X}', 'x@test.dev', '{"display_name":"Xan","age_band":"18+"}');`);
await db.exec(`select woi_award_impact('${A}', 'adjustment', 60, 'test', gen_random_uuid())`);
await db.exec(`update profiles set is_banned = true where id = '${X}'`);
await db.exec(`update profiles set role = 'admin' where id = '${S}'`);
const join = (who, slug, way, city = null, state = null) => as(who, () => one(`select * from flagship_join($1, $2, $3, $4)`, [slug, way, city, state]));
const board = async (slug) => (await asAnon(() => one(`select flagship_states($1) b`, [slug]))).b;

// --- big days: ways and states ---------------------------------------------------------------
ok('meetups take "join online"', (await join(B, 'big-meetup', 'online')).way === 'online');
ok('meetups have no "own people" way', /how you will take part/.test(await fails(() => join(B, 'big-meetup', 'own'))));
ok('service days have no "join online"', /how you will take part/.test(await fails(() => join(B, 'earth-day', 'online'))));
ok('online days take teams and your own people', (await join(C, 'idea-jam', 'own')).way === 'own' && (await join(D, 'idea-jam', 'crew')).way === 'crew');
ok('saying "host" needs a crew first', /post your crew first/.test(await fails(() => join(B, 'earth-day', 'host'))));
const jz = await join(B, 'earth-day', 'crew', 'Tempe', ' az ');
ok('a state is optional and tidied', jz.state_code === 'AZ');
ok('a made-up state is refused', /US state/.test(await fails(() => join(B, 'earth-day', 'crew', null, 'ZZ'))));
ok('joining again without a state keeps it', (await join(B, 'earth-day', 'own')).state_code === 'AZ');
ok('the old three-argument call still works', (await as(E, () => one(`select * from flagship_join('forest-day', 'crew', 'Mesa')`))).city === 'Mesa');
const ov = await as(B, () => one(`select flagship_overview('earth-day') o`));
ok('overview shows the kind, my state and a real states count', ov.o[0].kind === 'service' && ov.o[0].mine.state === 'AZ' && ov.o[0].real.states === 1);
ok('only staff set the online room', /only staff/.test(await fails(() => as(B, () => q(`select flagship_set_live_url('big-meetup', 'https://example.org/live')`)))));
ok('the online room must be an https link', /https/.test(await fails(() => as(S, () => q(`select flagship_set_live_url('big-meetup', 'javascript:alert(1)')`)))));
await as(S, () => q(`select flagship_set_live_url('big-meetup', 'https://example.org/live')`));
ok('staff set the online room', (await asAnon(() => one(`select flagship_overview('big-meetup') o`))).o[0].live_url === 'https://example.org/live');

// The board: example shading until the first real person, real after.
let b = await board('oceans-day');
ok('example board from the demo set while nobody real is in', b.example === true && b.lit >= 3 && b.total === 51, `lit ${b?.lit}`);
ok('example hosts show where demo crews run', b.hosted >= 1);
b = await board('earth-day');
ok('one real person switches the board to real', b.example === false && b.lit === 1 && b.hosted === 0);
const az = () => b.states.find((s) => s.code === 'AZ');
ok('under 3 people a state says "a few"', az().lit && az().few && az().people === null && b.top.length === 0);
await join(C, 'earth-day', 'crew', null, 'AZ');
await join(D, 'earth-day', 'crew', null, 'AZ');
b = await board('earth-day');
ok('from 3 people the count shows and the state tops the race', az().people === 3 && !az().few && b.top[0]?.code === 'AZ');
ok('states with nobody stay dark', b.states.find((s) => s.code === 'WY').lit === false);
const post = (who, days) => as(who, () => one(
  `select * from create_mission('Block cleanup', 'Fill a bag on our block.', 'volunteer', 'cleanup', 'hour', false, 'Tempe, AZ', 'Library parking lot',
     33.42, -111.94, 10, $1, 'A photo of your bag.', null, null, null, null, null, null, null)`,
  [new Date(Date.now() + days * 864e5).toISOString()]));
await db.exec(`insert into flagship_missions (slug, title, starts_on, ends_on, unit, sort) values ('test-day', 'Test day', current_date + 3, current_date + 4, 'bags', 99)`);
const crew = await post(A, 5);
await as(A, () => q(`select link_mission_to_flagship($1, 'test-day')`, [crew.id]));
await join(A, 'test-day', 'host', 'Tempe', 'AZ');
b = await board('test-day');
ok('a host with a live crew lights the state as hosted', b.hosted === 1 && b.states.find((s) => s.code === 'AZ').hosts === 1);
await db.exec(`update missions set status = 'cancelled' where id = '${crew.id}'`);
b = await board('test-day');
ok('a cancelled crew no longer counts as hosted', b.hosted === 0 && b.lit === 1);
ok('unknown days have no board', (await board('nope-day')) === null);

// --- daily question ---------------------------------------------------------------------------
ok('switch off: no question', /hasn.t opened/.test(await fails(() => asAnon(() => q(`select daily_question()`)))));
await db.exec(`update feature_flags set state = 'on' where key in ('daily_question', 'challenges', 'get_going')`);
const today = (await one(`select woi_utc_today()::text d`)).d;
const dq = async (who, day = null) => (who ? await as(who, () => one(`select daily_question($1) d`, [day])) : await asAnon(() => one(`select daily_question($1) d`, [day]))).d;
let t = await dq(null);
ok('today has a question (taken from the bank when the seed ran)', t && t.ask_on === today && t.choices.length >= 2);
ok('signed out: the question, but no results until it closes', t.results === null && t.mine === null && t.closed === false);
ok('the same question all day', (await dq(B)).id === t.id && (await dq(C, today)).id === t.id);
const tomorrow = (await one(`select (woi_utc_today() + 1)::text d`)).d;
const t2 = await dq(B, tomorrow);
ok('tomorrow (somewhere already past midnight) gets the next one', t2.id !== t.id && t2.ask_on === tomorrow);
ok('a far-off day falls back to today', (await dq(B, '2030-01-01')).id === t.id);
ok('one bank question per day', (await one(`select count(*)::int n from daily_questions where status = 'used'`)).n === 2);

const ans = (who, id, choice, state = null) => as(who, () => one(`select daily_answer($1, $2, $3) d`, [id, choice, state]));
ok('signed-out people cannot answer', !!(await fails(() => asAnon(() => q(`select daily_answer($1, 0, null)`, [t.id])))));
ok('banned people cannot answer', /sign in/.test(await fails(() => ans(X, t.id, 0))));
ok('pick one of the answers', /pick one/.test(await fails(() => ans(B, t.id, 7))));
const before = await dq(S);
ok('before the first real answer, results are labelled example numbers', before.results.example === true && before.results.total > 0);
let r = (await ans(B, t.id, 1, 'az')).d;
ok('after answering: my answer and results, real only', r.mine === 1 && r.results.example === false && r.results.total === 1 && r.results.counts[1] === 1);
ok('a share link opens the same question by id', (await asAnon(() => one(`select daily_question_get($1) d`, [t.id]))).d.question === t.question);
ok('the answer is final', /already answered/.test(await fails(() => ans(B, t.id, 0))));
ok('my state shows, but its split waits for 3 answers', r.results.state.code === 'AZ' && r.results.state.counts === null);
await ans(C, t.id, 1, 'AZ');
r = (await ans(D, t.id, 0, 'AZ')).d;
ok('from 3 answers my state has its own split', r.results.state.total === 3 && r.results.state.counts[1] === 2 && r.results.state.counts[0] === 1);
ok('demo answers stay out of real results', r.results.total === 3);
const staffView = await dq(S, tomorrow);
ok('before any real answer, staff see labelled example numbers or none', staffView.results !== null && staffView.results.total === 0 && staffView.results.example === false);
const seedView = await as(S, () => one(`select woi_daily_view($1) v`, [t.id])).catch(() => null);
ok('the view helper is not callable directly', seedView === null);
ok('answers are private', (await as(C, () => q(`select * from daily_answers`))).every((x) => x.user_id === C));
ok('no direct writes to answers', !!(await fails(() => as(C, () => q(`insert into daily_answers (question_id, user_id, choice) values ($1, $2, 0)`, [t2.id, C])))));
const card = await asAnon(() => one(`select daily_question_card($1) c`, [t.id]));
ok('the share card has the question and a count, no percentages', card.c.question === t.question && card.c.answers === 3 && !('counts' in card.c));
// Close the question by moving it back in time.
await db.exec(`update daily_questions set ask_on = ask_on - 5 where id = '${t.id}'`);
ok('a closed question takes no answers', /closed/.test(await fails(() => ans(E, t.id, 0))));
const arch = await asAnon(() => one(`select daily_archive(5) a`));
ok('closed questions show results to everyone in the archive', arch.a.length === 1 && arch.a[0].results.total === 3 && arch.a[0].closed === true);
await db.exec(`update feature_flags set state = 'off' where key = 'daily_question'`);
ok('no share card while the switch is off', (await asAnon(() => one(`select daily_question_card($1) c`, [t.id]))).c === null);
await db.exec(`update feature_flags set state = 'on' where key = 'daily_question'`);

// Suggestions.
const sug = (who, text, choices, theme = 'fun') => as(who, () => one(`select daily_suggest($1, $2, $3) id`, [text, choices, theme]));
ok('a question needs 2 to 4 different answers', /2 to 4/.test(await fails(() => sug(B, 'Pick a crew snack?', ['Fruit']))) && /2 to 4/.test(await fails(() => sug(B, 'Pick a crew snack?', ['Fruit', 'fruit']))));
ok('a question needs a real length', /8 to 160/.test(await fails(() => sug(B, 'Hm?', ['Yes', 'No']))));
const s1 = (await sug(B, 'Which bridge in town needs paint most?', ['North bridge', 'South bridge', ' '], 'city')).id;
ok('a suggestion waits for staff', (await one(`select status from daily_questions where id = $1`, [s1])).status === 'suggested');
ok('staff hear about it', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'daily_question'`, [S])).n === 1);
ok('suggestions are hidden from other members', (await as(C, () => q(`select id from daily_questions where id = $1`, [s1]))).length === 0
  && (await as(B, () => q(`select id from daily_questions where id = $1`, [s1]))).length === 1);
await sug(B, 'Second question for the bank today?', ['Yes', 'No']);
await sug(B, 'Third question for the bank today?', ['Yes', 'No']);
ok('three suggestions a day', /3 questions a day/.test(await fails(() => sug(B, 'Fourth question for the bank today?', ['Yes', 'No']))));
ok('members cannot review', /only staff/.test(await fails(() => as(C, () => q(`select daily_review($1, true)`, [s1])))));
ok('declining needs a reason', /say why/.test(await fails(() => as(S, () => q(`select daily_review($1, false, '')`, [s1])))));
await as(S, () => q(`select daily_review($1, true, null, 'Which bridge in town needs a fresh coat of paint most?')`, [s1]));
const picked = await one(`select status, question, sort, (select min(sort) from daily_questions where status = 'ready') m from daily_questions where id = $1`, [s1]);
ok('approved: edited, in the bank, next in line', picked.status === 'ready' && /fresh coat/.test(picked.question) && picked.sort === picked.m);
ok('the member hears it was picked', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'daily_question'`, [B])).n === 1);
const dayAfter = (await one(`select (woi_utc_today() - 1)::text d`)).d;
const t3 = await dq(E, dayAfter);
ok('the next new day asks the approved member question', t3.id === s1 && t3.from_member === true);
ok('only staff schedule', /only staff/.test(await fails(() => as(B, () => q(`select daily_schedule($1, current_date + 9)`, [s1])))));
const nextReady = (await one(`select id from daily_questions where status = 'ready' order by sort limit 1`)).id;
await as(S, () => q(`select daily_schedule($1, woi_utc_today() + 9)`, [nextReady]));
ok('staff put a question on a chosen day', (await one(`select ask_on = woi_utc_today() + 9 b from daily_questions where id = $1`, [nextReady])).b === true);
const st = await as(S, () => one(`select daily_bank_status() s`));
ok('staff see the bank, what is scheduled and what to review', st.s.ready >= 80 && st.s.scheduled.length === 2 && st.s.suggested.length === 2 && st.s.next.length === 7);
ok('members cannot see the bank status', /staff only/.test(await fails(() => as(B, () => q(`select daily_bank_status()`)))));

// Staff tools for the bank (20270105400000_daily_question_staff.sql).
ok('the staff alert opens the Daily question tab', (await one(`select link from notifications where user_id = $1 and type = 'daily_question' limit 1`, [S])).link === '/?founder=questions');
const add = (who, text, choices, theme = 'fun', next = false) => as(who, () => one(`select daily_add($1, $2, $3, $4) id`, [text, choices, theme, next]));
ok('members cannot add to the bank', /only staff/.test(await fails(() => add(B, 'Which park needs a cleanup most?', ['North', 'South']))));
ok('staff questions get the same checks', /2 to 4/.test(await fails(() => add(S, 'Which park needs a cleanup most?', ['North'])))
  && /topic/.test(await fails(() => add(S, 'Which park needs a cleanup most?', ['North', 'South'], 'politics'))));
const a1 = (await add(S, '  Which park   needs a cleanup most? ', [' North park ', 'South park', ''])).id;
const a1row = await one(`select status, question, choices, sort, (select max(sort) from daily_questions where status = 'ready') m from daily_questions where id = $1`, [a1]);
ok('added: tidied, in the bank, at the end of the line', a1row.status === 'ready' && a1row.question === 'Which park needs a cleanup most?'
  && a1row.choices.join('|') === 'North park|South park' && a1row.sort === a1row.m);
const a2 = (await add(S, 'What should the first crew snack be?', ['Oranges', 'Granola bars'], 'fun', true)).id;
ok('"ask it next" puts it first in line', (await one(`select sort = (select min(sort) from daily_questions where status = 'ready') b from daily_questions where id = $1`, [a2])).b === true);
ok('the same question twice is refused', /already in the bank/.test(await fails(() => add(S, 'which park needs a cleanup MOST?', ['A', 'B']))));
const sortBefore = (await one(`select sort from daily_questions where id = $1`, [a1])).sort;
await as(S, () => q(`select daily_edit($1, $2, $3, 'city')`, [a1, 'Which park needs a cleanup first?', ['North park', 'South park', 'River park']]));
const a1edit = await one(`select question, choices, theme, sort from daily_questions where id = $1`, [a1]);
ok('edit fixes the words and keeps its place', a1edit.question === 'Which park needs a cleanup first?' && a1edit.choices.length === 3 && a1edit.theme === 'city' && a1edit.sort === sortBefore);
ok('members cannot edit', /only staff/.test(await fails(() => as(B, () => q(`select daily_edit($1, 'Which park needs it most now?', '{A,B}')`, [a1])))));
ok('a question that went out cannot be edited', /already gone out/.test(await fails(() => as(S, () => q(`select daily_edit($1, 'A brand new wording here?', '{A,B}')`, [t.id]))))
  && /already gone out/.test(await fails(() => as(S, () => q(`select daily_edit($1, 'A brand new wording here?', '{A,B}')`, [t2.id])))));
await as(S, () => q(`select daily_edit($1, 'Which street in town needs a fresh coat of paint, most of all?', '{Main street,Side street}')`, [nextReady]));
ok('a question on a day two or more days out can still be fixed', /most of all/.test((await one(`select question from daily_questions where id = $1`, [nextReady])).question));
ok('tomorrow\'s question cannot be taken off its day', /already gone out/.test(await fails(() => as(S, () => q(`select daily_unschedule($1)`, [t2.id])))));
await as(S, () => q(`select daily_unschedule($1)`, [nextReady]));
const un = await one(`select status, ask_on, sort = (select min(sort) from daily_questions where status = 'ready') first from daily_questions where id = $1`, [nextReady]);
ok('taken off its day: back in the bank, next in line', un.status === 'ready' && un.ask_on === null && un.first === true);
ok('members cannot unschedule', /only staff/.test(await fails(() => as(B, () => q(`select daily_unschedule($1)`, [nextReady])))));
const s3 = (await one(`select id from daily_questions where status = 'suggested' order by created_at limit 1`)).id;
await as(S, () => q(`select daily_review($1, false, 'Too close to one we already have')`, [s3]));
const st2 = (await as(S, () => one(`select daily_bank_status() s`))).s;
const pastT = st2.recent.find((x) => x.id === t.id);
ok('bank status: the switch, recent questions with real answers only, and recent declines', st2.switch === 'on' && st2.today === today
  && pastT && pastT.answers === 3 && pastT.counts.join() === '1,2,0,0' && st2.recent.some((x) => x.id === t2.id)
  && st2.declined.length === 1 && st2.declined[0].reason === 'Too close to one we already have' && st2.suggested.length === 1);
ok('bank status: next in line starts with the unscheduled question', st2.next[0].id === nextReady && st2.next.some((x) => x.id === a2));
await as(S, () => q(`select daily_review($1, true)`, [s3]));
ok('a decline can be undone', (await one(`select status from daily_questions where id = $1`, [s3])).status === 'ready');

// --- challenges ----------------------------------------------------------------------------------
const cj = (who, slug) => as(who, () => one(`select * from challenge_join($1)`, [slug]));
const step = (who, slug, n, on = true) => as(who, () => one(`select * from challenge_step($1, $2, $3)`, [slug, n, on]));
let co = await asAnon(() => one(`select challenge_overview() o`));
const walk = () => co.o.find((c) => c.slug === 'walk-your-block');
ok('example progress from demo people, real starts at zero', co.o.length === 10 && co.o.some((c) => c.example.people > 0) && co.o.every((c) => c.real.people === 0));
ok('signed out: no progress of mine', walk().mine === null);
const j1 = await cj(B, 'walk-your-block');
ok('start a challenge', j1.done_steps.length === 0 && j1.finished_at === null);
ok('starting twice is fine', (await cj(B, 'walk-your-block')).started_at.getTime() === j1.started_at.getTime());
ok('steps must be part of the challenge', /not part/.test(await fails(() => step(B, 'walk-your-block', 6))));
ok('tick steps only after starting', /start the challenge first/.test(await fails(() => step(C, 'walk-your-block', 1))));
for (const n of [1, 2, 3, 4]) await step(B, 'walk-your-block', n);
let w = await step(B, 'walk-your-block', 2);
ok('ticking twice keeps one tick', w.done_steps.length === 4 && w.finished_at === null);
w = await step(B, 'walk-your-block', 5);
ok('all steps ticked = finished', w.done_steps.length === 5 && w.finished_at !== null);
w = await step(B, 'walk-your-block', 5, false);
ok('unticking a step un-finishes', w.done_steps.length === 4 && w.finished_at === null);
await step(B, 'walk-your-block', 5);
await as(B, () => q(`select challenge_leave('walk-your-block')`));
ok('finished challenges stay on your record', (await one(`select count(*)::int n from challenge_joins where user_id = $1`, [B])).n === 1);
for (const s of ['good-start', 'meet-five', 'plastic-light', 'fix-one-thing', 'teach-one']) await cj(C, s);
ok('five going at once at most', /5 challenges going/.test(await fails(() => cj(C, 'plant-something'))));
await as(C, () => q(`select challenge_leave('teach-one')`));
ok('dropping one makes room', (await cj(C, 'plant-something')).slug === 'plant-something');
co = await as(B, () => one(`select challenge_overview() o`));
ok('real totals and my progress', walk().real.people === 1 && walk().real.finished === 1 && walk().mine.done_steps.length === 5);
ok('no points or coins for challenges', (await one(`select count(*)::int n from impact_events where user_id = $1`, [B])).n === 0);
ok('progress is private', (await as(C, () => q(`select * from challenge_joins`))).every((x) => x.user_id === C));
await db.exec(`update feature_flags set state = 'off' where key = 'challenges'`);
ok('switch off: no challenges', /hasn.t opened/.test(await fails(() => cj(D, 'good-start'))) && (await asAnon(() => one(`select challenge_overview() o`))).o.length === 0);
await db.exec(`update feature_flags set state = 'on' where key = 'challenges'`);

// --- Start here ----------------------------------------------------------------------------------
const gs = async (who) => (await as(who, () => one(`select get_going_status() g`))).g;
let g = await gs(E);
ok('a new member has nothing ticked yet except what they did', g.answered === false && g.challenge === false && g.big_day === true && g.idea === false && g.club === false);
g = await gs(B);
ok('the checklist follows what people do', g.answered_ever === true && g.challenge === true && g.step_done === true && g.big_day === true && g.state === 'AZ');
ok('signed out: no checklist', (await asAnon(() => one(`select get_going_status() g`))).g === null);

// --- switches and cleanup ------------------------------------------------------------------------
await db.exec(`update feature_flags set state = 'off' where key in ('daily_question', 'challenges', 'get_going')`);
const unl = await q(`select feature_key, state from feature_unlocks where milestone_key = 'm0' and feature_key in ('daily_question', 'challenges', 'get_going')`);
ok('three switches open with the first 50 members', unl.length === 3 && unl.every((u) => u.state === 'on'));
ok('new switches start off', (await one(`select count(*)::int n from feature_flags where key in ('daily_question', 'challenges', 'get_going') and state = 'off'`)).n === 3);
const sid = (await one(`select id from daily_questions where status = 'used' and ask_on = woi_utc_today() + 1`)).id;
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed clears demo answers and challenge progress', (await one(`select count(*)::int n from daily_answers where is_seed`)).n === 0
  && (await one(`select count(*)::int n from challenge_joins where is_seed`)).n === 0);
ok('the question bank and real answers stay', (await one(`select count(*)::int n from daily_questions`)).n >= 93
  && (await one(`select count(*)::int n from daily_answers`)).n === 3 && !!sid);
ok('real challenge progress stays', (await one(`select count(*)::int n from challenge_joins`)).n >= 6);

// --- share links and cards (no database) --------------------------------------------------------
{
  const links = await import('../../src/utils/deepLinks.js');
  const share = await import('../../api/_lib/share.js');
  const card = await import('../../src/share/cardTemplate.js');
  const targets = await import('../../src/share/shareTargets.js');
  const { getChallenge: gc } = await import('../../src/data/challenges.js');
  const qid = '6f1c2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d';
  ok('share paths for questions and challenges', links.SHARE_PATHS.question === 'q' && links.SHARE_PATHS.challenge === 'ch'
    && links.isSharePath(`/q/${qid}`) && links.isSharePath('/ch/meet-five') && !links.isSharePath('/chx/meet-five'));
  ok('question and challenge links are read back', links.extractQuestionIdFromLocation(`https://x.org/q/${qid}`) === qid
    && links.extractQuestionIdFromLocation('https://x.org/q/not-a-uuid') === null
    && links.extractChallengeSlugFromLocation('https://x.org/ch/meet-five') === 'meet-five'
    && links.extractChallengeSlugFromLocation('https://x.org/?challenge=Bad Slug') === null);
  ok('the share server only takes real ids', share.isValidFor('q', qid) && !share.isValidFor('q', 'meet-five')
    && share.isValidFor('ch', 'meet-five') && !share.isValidFor('ch', 'no-such-challenge') && share.isValidFor('m', 'big-meetup'));
  ok('share kinds map to card templates', share.KINDS.q.template === 'question' && share.KINDS.ch.template === 'challenge'
    && share.KINDS.q.app(qid) === `/?question=${qid}`);
  const qData = { id: qid, question: 'Which would you most like on your street?', choices: ['Trees', 'Benches', 'A crosswalk'], theme: 'city', answers: 12 };
  const qMeta = card.buildShareMeta({ kind: 'question', data: qData });
  const words = (n) => (typeof n === 'string' ? [n] : Array.isArray(n) ? n.flatMap(words) : n?.props ? words(n.props.children) : []);
  const qWords = words(card.buildCardTree({ kind: 'question', data: qData })).join(' | ');
  ok('a question card shows the answers, never the results', /Trees, Benches, A crosswalk/.test(qMeta.description)
    && /Trees/.test(qWords) && /A crosswalk/.test(qWords) && !/%/.test(qWords), qWords);
  const cMeta = card.buildShareMeta({ kind: 'challenge', data: gc('meet-five') });
  ok('a challenge card has its title', /Meet 5 Neighbors/.test(cMeta.title) && !!card.buildCardTree({ kind: 'challenge', data: { ...gc('meet-five'), people: 3 } }));
  ok('share text for both', /#DailyQuestion/.test(targets.composePost({ kind: 'question', data: qData }))
    && /Meet/.test(targets.composePost({ kind: 'challenge', data: gc('meet-five') })));
  const vercel = JSON.parse(fs.readFileSync(path.resolve(dir, '..', 'vercel.json'), 'utf8'));
  ok('vercel serves /q/ and /ch/ previews and images', vercel.rewrites.some((r) => r.source === '/q/:id' && /kind=q/.test(r.destination))
    && vercel.rewrites.some((r) => r.source === '/ch/:id' && /kind=ch/.test(r.destination))
    && vercel.rewrites.some((r) => /^\/og\/:kind\((.*)\)\/:file$/.test(r.source) && ['q', 'ch'].every((k) => r.source.match(/\((.*)\)/)[1].split('|').includes(k))));
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall launch season checks passed');
process.exit(failed ? 1 : 0);
