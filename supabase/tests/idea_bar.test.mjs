// Checks the idea bar, mini ideas, polls, and laws and bills. Applies every
// migration and seed to PGlite, then acts as members, staff and visitors.
//   npm run test:idea-bar
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { scoreIdeaText, spamSignals, wordCount } from '../../src/quality/ideaQuality.js';
process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) failed++; };
const as = async (uid, fn, role = 'authenticated') => {
  await db.exec(`set role ${role === 'service_role' ? 'service_role' : 'authenticated'}; select set_config('request.jwt.claim.sub', '${uid || ''}', false); select set_config('request.jwt.claim.role', '${role}', false);`);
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
for (const f of ['seed.sql', 'seed_commons.sql', 'seed_civic.sql', 'seed_civic.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (civic seed twice)');

// --- demo data and switches ----------------------------------------------------------
ok('four new switches, all off', (await one(`select count(*)::int n from feature_flags where key in ('idea_quality','mini_ideas','polls','bills') and state = 'off'`)).n === 4);
ok('unlocks planned', (await one(`select count(*)::int n from feature_unlocks where feature_key in ('idea_quality','mini_ideas','polls','bills')`)).n === 5);
ok('demo mini ideas, polls and bills', (await one(`select (select count(*) from mini_ideas where is_seed)::int m, (select count(*) from polls where is_seed)::int p, (select count(*) from bills where is_seed and status = 'published')::int b`)).b === 3);
ok('demo ideas are exempt from the bar', (await one(`select count(*)::int n from ideas where is_seed and quality_state = 'exempt'`)).n > 0);

// --- the browser and the database agree on the score -----------------------------------
const samples = [
  { title: 'Free wifi everywhere', pitch: '', body: 'we should have free wifi' },
  { title: 'Shade maps for hot cities', pitch: 'Walk the coolest route home, not the shortest one.',
    body: 'In Phoenix, kids walk to school in 110 degree heat because today no map shows shade. We would build a map app that uses tree cover and building shadows by hour. First step: a pilot with two schools and 30 families. We are looking for a volunteer who knows GIS.' },
  { title: 'BUY NOW CHEAP FOLLOWERS', pitch: '', body: 'BUY NOW cheap followers for sale, DM me on WhatsApp! http://a.example http://b.example http://c.example' },
  { title: 'Community fridge network', pitch: 'Fridges on porches where neighbours share extra food.',
    body: `Families throw away good food while others go without. ${'A fridge on a porch, a sign-up sheet, and a weekly clean rota. '.repeat(3)}We want to start with five fridges in one town and track how much food moves each month.` },
  { title: 'Idea', pitch: 'x', body: 'aaaaaaaaaa hello hello hello hello hello hello' },
  { title: 'Un mapa de sombra para ciudades calientes', pitch: 'Caminar por la ruta más fresca.', body: 'Hoy los niños caminan al sol. Una app mostraría la sombra de árboles y edificios por hora, con datos abiertos y voluntarios. Empezaríamos con dos escuelas este mes.' },
  { title: 'Lots of punctuation!!!', pitch: '-- -- --', body: 'Hello... world??? This is a test, with: punctuation; and "quotes" and (brackets) [like] {this}.\n\n\n\n\n\n\n\n----------\nDone.' },
];
for (const [i, s] of samples.entries()) {
  const js = scoreIdeaText({ ...s, tags: i % 2, media: i === 1, place: false, asks: i === 3 ? 1 : 0 });
  const sql = (await one(`select woi_idea_quality_text($1, $2, $3, $4, $5, false, $6) r`, [s.title, s.pitch, s.body, i % 2, i === 1, i === 3 ? 1 : 0])).r;
  const same = js.score === sql.score && js.checks.every((c, k) => c.points === sql.checks[k].points);
  ok(`sample ${i + 1}: same score in the browser and the database (${js.score})`, same, same ? '' : JSON.stringify({ js: js.checks, sql: sql.checks }));
  const sigJs = spamSignals(`${s.title} ${s.pitch} ${s.body}`);
  const sigSql = (await one(`select woi_spam_signals($1) s`, [`${s.title} ${s.pitch} ${s.body}`])).s;
  ok(`sample ${i + 1}: same spam signs (${sigJs.join(',') || 'none'})`, sigJs.join() === sigSql.join(), JSON.stringify({ sigJs, sigSql }));
  ok(`sample ${i + 1}: same word count`, wordCount(s.body) === (await one(`select woi_word_count($1) n`, [s.body])).n);
}
ok('a thin idea scores under the bar', scoreIdeaText(samples[0]).score < 50);
ok('a good idea passes the bar', scoreIdeaText({ ...samples[1], tags: 1 }).score >= 50);
ok('spam is spotted', spamSignals(`${samples[2].title} ${samples[2].body}`).includes('promo'));
ok('blank lines and dividers are not spam', spamSignals(samples[6].body).length === 0);

// --- people --------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // admin
const T = 'bbbbbbbb-0000-4000-8000-000000000002'; // trusted builder
const C = 'cccccccc-0000-4000-8000-000000000003'; // member, 30 days
const D = 'dddddddd-0000-4000-8000-000000000004'; // member, 30 days
const N = 'eeeeeeee-0000-4000-8000-000000000005'; // brand new (2 hours), confirmed
const U = 'ffffffff-0000-4000-8000-000000000006'; // unconfirmed
const M = '99999999-0000-4000-8000-000000000007'; // moderator
const E = '88888888-0000-4000-8000-000000000008'; // member, 3 days
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${A}', 'a@test.dev', now(), '{"display_name":"Ada"}'), ('${T}', 't@test.dev', now(), '{"display_name":"Tao"}'),
  ('${C}', 'c@test.dev', now(), '{"display_name":"Cy"}'), ('${D}', 'd@test.dev', now(), '{"display_name":"Di"}'),
  ('${N}', 'n@test.dev', now(), '{"display_name":"Nu"}'), ('${U}', 'u@test.dev', null, '{"display_name":"Un"}'),
  ('${M}', 'm@test.dev', now(), '{"display_name":"Mo"}'), ('${E}', 'e@test.dev', now(), '{"display_name":"Ed"}');`);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id in ('${A}','${T}','${C}','${D}','${M}');
  update profiles set created_at = now() - interval '2 hours' where id in ('${N}','${U}');
  update profiles set created_at = now() - interval '3 days' where id = '${E}';
  update profiles set role = 'admin' where id = '${A}'; update profiles set role = 'moderator' where id = '${M}';
  insert into impact_events (user_id, kind, points, base_points, source_type, source_id) values ('${T}', 'adjustment', 400, 400, 'test', gen_random_uuid());`);

const GOOD = { title: 'Shade maps for hot cities', pitch: 'Walk the coolest route home, not the shortest one.', body: samples[1].body };
const insertIdea = (uid, i, extra = {}) => as(uid, () => db.query(
  `insert into ideas (title, description, markdown_body, category, tags, idea_data, author_id) values ($1, $2, $3, 'apps', $4, $5, $6) returning id, quality_state, quality_score`,
  [i.title, i.pitch || '', i.body, extra.tags || ['apps'], JSON.stringify({ subtitle: i.pitch || '' }), uid]));

// --- the idea bar --------------------------------------------------------------------
{
  const r = await insertIdea(C, samples[0]);
  ok('switch off: a thin idea is still posted, marked below the bar', r.rows[0].quality_state === 'below' && r.rows[0].quality_score < 50);
}
await db.exec(`update feature_flags set state = 'on' where key in ('idea_quality','mini_ideas','polls','bills')`);
{
  const msg = await fails(() => insertIdea(D, { title: 'Better buses', pitch: '', body: 'More buses please, they are always late.' }));
  ok('switch on: a thin idea is stopped with what to add', /Below the idea bar/.test(msg) && /mini idea/.test(msg) && /one-line pitch/.test(msg), msg);
  const r = await insertIdea(D, GOOD);
  ok('a good idea passes', r.rows[0].quality_state === 'passed' && r.rows[0].quality_score >= 50, JSON.stringify(r.rows[0]));
  const goodId = r.rows[0].id;
  const msg2 = await fails(() => as(D, () => db.query(`update ideas set markdown_body = 'short now' where id = $1`, [goodId])));
  ok('an edit cannot take an idea under the bar', /Below the idea bar/.test(msg2), msg2);
  await as(D, () => db.query(`update ideas set quality_state = 'held', quality_score = 99 where id = $1`, [goodId]));
  ok('the browser cannot set the result itself', (await one(`select quality_state, quality_score from ideas where id = $1`, [goodId])).quality_score < 99);
  const check = (await as(D, () => one(`select idea_bar_check($1, $2, $3, 1, false, false, 0) r`, [GOOD.title, GOOD.pitch, GOOD.body]))).r;
  ok('the form check sees the duplicate', check.signals.includes('duplicate') && check.lane === 'review' && check.enforced === true);
  const check2 = (await as(D, () => one(`select idea_bar_check($1, $2, $3, 1, false, false, 0, $4) r`, [GOOD.title, GOOD.pitch, GOOD.body, goodId]))).r;
  ok('but not when editing the same idea', !check2.signals.includes('duplicate') && check2.lane === 'idea');
  // An idea from before the bar (no result yet) can still be edited.
  const legacy = (await one(`insert into ideas (title, markdown_body, category, author_id) values ('Old idea', 'From before the bar.', 'apps', $1) returning id`, [M])).id;
  await db.query(`update ideas set quality_state = null where id = $1`, [legacy]);
  const msg3 = await fails(() => as(M, () => db.query(`update ideas set markdown_body = 'From before the bar, fixed a typo.' where id = $1`, [legacy])));
  ok('ideas from before the bar can still be edited', msg3 === false, String(msg3));
  ok('and are marked below the bar', (await one(`select quality_state from ideas where id = $1`, [legacy])).quality_state === 'below');
}
let heldId;
{
  const spam = { title: 'Make money fast with this plan', pitch: 'Guaranteed income for every family in your town.',
    body: 'Families struggle because rent is too expensive today. Our program would help you start with a small budget this month. Click here to join, it works for students and seniors. DM me on WhatsApp for the first step. https://a.example https://b.example https://c.example' };
  const r = await insertIdea(C, spam);
  heldId = r.rows[0].id;
  ok('spam signs: posted but held for a check', r.rows[0].quality_state === 'held');
  ok('held: out of the ranked feed', (await one(`select hidden from idea_rank_overrides where idea_id = $1`, [heldId])).hidden === true);
  ok('held: not in fetch_feed_rank', !(await q(`select idea_id from fetch_feed_rank(500)`)).some((x) => x.idea_id === heldId));
  ok('held: flagged for moderators', (await one(`select count(*)::int n from content_flags where target_type = 'idea' and target_id = $1 and status = 'open' and category = 'spam'`, [heldId])).n === 1);
  ok('held: the author is told why', /lots of links/.test((await one(`select message from notifications where user_id = $1 and type = 'idea_bar' order by created_at desc limit 1`, [C])).message));
  const seen = async () => (await one(`select count(*)::int n from ideas where id = $1`, [heldId])).n;
  ok('held: hidden from visitors', (await asAnon(seen)) === 0);
  ok('held: hidden from other members', (await as(D, seen)) === 0);
  ok('held: the author still sees it', (await as(C, seen)) === 1);
  ok('held: staff see it', (await as(M, seen)) === 1);
  const t = await insertIdea(T, { ...spam, title: 'Trusted builder idea with links' });
  ok('trusted members skip the spam signs', t.rows[0].quality_state === 'passed');
}
await as(C, async () => {
  ok('members cannot review held ideas', !!(await fails(() => db.query(`select idea_bar_review($1, 'clear')`, [heldId]))));
  ok('members cannot see the stats', !!(await fails(() => db.query(`select idea_bar_stats()`))));
  await db.query(`select idea_bar_log(32, 'shown')`); await db.query(`select idea_bar_log(32, 'posted_mini')`);
  ok('members cannot read the nudge log', (await q(`select * from idea_bar_nudges`)).length === 0);
});
await as(M, async () => {
  const qu = (await one(`select civic_queue() q`)).q;
  ok('the held idea is in the staff queue', qu.ideas.some((i) => i.id === heldId));
  await db.query(`select idea_bar_review($1, 'clear')`, [heldId]);
  const st = (await one(`select idea_bar_stats(7) s`)).s;
  ok('stats count nudges and posts', st.nudges.posted_mini === 1 && st.ideas.posted >= 3);
});
ok('cleared: back in the ranked feed', (await one(`select quality_state from ideas where id = $1`, [heldId])).quality_state === 'cleared'
  && !(await one(`select count(*)::int n from idea_rank_overrides where idea_id = $1 and hidden`, [heldId])).n);
ok('cleared: flag closed and author told', (await one(`select count(*)::int n from content_flags where target_id = $1 and status = 'cleared' and category = 'spam'`, [heldId])).n === 1);
await as(A, async () => {
  await db.query(`select set_idea_bar_settings('{"bar": 40}')`);
  ok('admins can move the bar', (await one(`select bar from idea_bar_settings`)).bar === 40);
  await db.query(`select set_idea_bar_settings('{"bar": 50}')`);
});
await as(M, async () => ok('moderators cannot move the bar', !!(await fails(() => db.query(`select set_idea_bar_settings('{"bar": 10}')`)))));

// --- mini ideas ----------------------------------------------------------------------
let mini;
await as(C, async () => {
  ok('too short', /few words/.test(await fails(() => db.query(`select mini_idea_post('hi there', 'apps')`))));
  mini = (await one(`select * from mini_idea_post('Better buses: a live map of where every bus is, on a screen at each stop.', 'Infra!')`));
  ok('posted, topic cleaned', mini.topic === 'infra' && mini.author_name === 'Cy' && mini.held_at === null);
  ok('no posting the same twice', /already/.test(await fails(() => db.query(`select mini_idea_post('Better buses: a live map of where every bus is, on a screen at each stop.', 'infra')`))));
  ok('cannot spark your own', /own/.test(await fails(() => db.query(`select mini_idea_react($1, 'spark')`, [mini.id]))));
  ok('no direct writes', !!(await fails(() => db.query(`insert into mini_ideas (body) values ('sneaky direct insert here')`))));
});
await as(U, async () => ok('unconfirmed cannot spark', /Confirm your email/.test(await fails(() => db.query(`select mini_idea_react($1, 'spark')`, [mini.id])))));
await as(N, async () => {
  ok('brand-new can spark', (await one(`select mini_idea_react($1, 'spark') r`, [mini.id])).r.sparks === 1);
  ok('but not grow yet', /day old/.test(await fails(() => db.query(`select mini_idea_react($1, 'grow')`, [mini.id]))));
  for (let i = 0; i < 3; i++) await db.query(`select mini_idea_post($1, 'apps')`, [`New member mini idea number ${i} about parks and benches.`]);
  ok('new accounts: 3 mini ideas a day', /rate limit/.test(await fails(() => db.query(`select mini_idea_post('One more mini idea about parks and benches.', 'apps')`))));
});
await db.exec(`update idea_bar_settings set mini_grow_goal = 3`);
for (const u of [D, T, E]) await as(u, () => db.query(`select mini_idea_react($1, 'grow')`, [mini.id]));
{
  const m = await one(`select grows, ready_at from mini_ideas where id = $1`, [mini.id]);
  ok('grows counted and ready at the goal', m.grows === 3 && m.ready_at !== null);
  ok('author told it is ready', /want to help grow/.test((await one(`select message from notifications where user_id = $1 and type = 'mini_idea' order by created_at desc limit 1`, [C])).message));
}
await as(D, async () => {
  const r = (await one(`select mini_idea_react($1, 'grow', false) r`, [mini.id])).r;
  ok('take a grow back', r.grows === 2 && r.my_grow === false);
  await db.query(`select mini_idea_react($1, 'grow', true)`, [mini.id]);
});
await as(D, async () => {
  const r = (await one(`select * from mini_idea_reply($1, 'Yes, and show when the next bus is full.')`, [mini.id]));
  ok('reply posted', r.author_name === 'Di');
  const feed = await q(`select * from mini_ideas_feed('hot', null, 50, 0)`);
  ok('feed shows it with my reactions', feed.some((f) => f.id === mini.id && f.my_grow === true && f.replies === 1));
  ok('ready tab', (await q(`select id from mini_ideas_feed('ready', null, 50, 0)`)).some((f) => f.id === mini.id));
});
{
  const idea = (await insertIdea(D, { title: 'Live bus screens at every stop', pitch: 'See where every bus is before you wait in the heat.',
    body: 'Riders wait in the heat today because nobody knows when the bus will come. We would install low-cost screens at each stop that use the city bus data feed. First step: a pilot on one line for a month, and we need a volunteer who can build the screen kit.' }, { tags: ['apps'] })).rows[0];
  await as(D, async () => ok('others cannot adopt before the wait', /author/.test(await fails(() => db.query(`select mini_idea_promote($1, $2)`, [mini.id, idea.id])))));
  await db.exec(`update mini_ideas set ready_at = now() - interval '20 days' where id = '${mini.id}'`);
  await as(D, async () => {
    await db.query(`select mini_idea_promote($1, $2)`, [mini.id, idea.id]);
    ok('a grower adopts it after the wait', (await one(`select promoted_idea_id from mini_ideas where id = $1`, [mini.id])).promoted_idea_id === idea.id);
  });
  ok('the full idea credits the mini idea', (await one(`select idea_data->>'mini_author' a from ideas where id = $1`, [idea.id])).a === 'Cy');
  ok('backers and author are told', (await one(`select count(*)::int n from notifications where type = 'mini_idea' and message like '%grew into%'`)).n >= 3);
}
let spamMini;
await as(E, async () => {
  spamMini = (await one(`select * from mini_idea_post('Cheap followers for sale, DM me on telegram for a discount code today', 'apps')`));
  ok('spam mini idea is held', spamMini.held_at !== null);
});
await as(D, async () => ok('held mini ideas are hidden from others', !(await q(`select id from mini_ideas where id = $1`, [spamMini.id])).length));
await as(E, async () => ok('but the author still sees it', (await q(`select id from mini_ideas where id = $1`, [spamMini.id])).length === 1));
await as(M, async () => {
  await db.query(`select civic_moderate('mini_idea', $1, 'remove', 'Spam')`, [spamMini.id]);
  ok('moderator removes it', !(await q(`select id from mini_ideas where id = $1`, [spamMini.id])).length);
});

// --- reports -------------------------------------------------------------------------
{
  const target = (await one(`select id from mini_ideas where is_seed order by created_at limit 1`)).id;
  await as(N, () => db.query(`select civic_report('mini_idea', $1, 'spam')`, [target]));
  await as(C, () => db.query(`select civic_report('mini_idea', $1, 'spam')`, [target]));
  ok('two reports do not hold', (await one(`select held_at from mini_ideas where id = $1`, [target])).held_at === null);
  await as(D, () => db.query(`select civic_report('mini_idea', $1, 'spam')`, [target]));
  ok('a brand-new reporter does not count toward the hold', (await one(`select held_at from mini_ideas where id = $1`, [target])).held_at === null);
  await as(E, () => db.query(`select civic_report('mini_idea', $1, 'spam')`, [target]));
  ok('three established reporters hold it', (await one(`select held_at from mini_ideas where id = $1`, [target])).held_at !== null);
  await as(M, async () => {
    ok('held item in the queue', (await one(`select civic_queue() q`)).q.items.some((i) => i.id === target));
    await db.query(`select civic_moderate('mini_idea', $1, 'release')`, [target]);
  });
  ok('released', (await one(`select held_at from mini_ideas where id = $1`, [target])).held_at === null
    && (await one(`select count(*)::int n from civic_reports where target_id = $1 and status = 'cleared'`, [target])).n === 4);
}

// --- polls ---------------------------------------------------------------------------
let poll, opts;
await as(N, async () => ok('brand-new accounts cannot ask yet', /day old/.test(await fails(() => db.query(`select poll_create('Should parks have more shade?', '{}', 'yes_no')`)))));
const anyBill = (await one(`select id from bills limit 1`)).id;
await as(E, async () => {
  ok('needs two different choices', /two different/.test(await fails(() => db.query(`select poll_create('Which park needs shade first?', array['North', ' north '])`))));
  ok('members cannot tie polls to bills', /curated/.test(await fails(() => db.query(`select poll_create('Which part of the bill?', array['A','B'], 'choice', '', 'community', 'general', 7, 'after_vote', 2, $1)`, [anyBill]))));
  poll = (await one(`select poll_create('Should every park have shade by 2030?', '{}', 'yes_no', 'Trees or canopies.', 'world', 'ecology', 14) id`)).id;
  ok('accounts under a week: one poll a day', /rate limit/.test(await fails(() => db.query(`select poll_create('Second poll question today?', array['A','B'])`))));
});
opts = (await q(`select id, label from poll_options where poll_id = $1 order by sort`, [poll])).map((o) => o.id);
ok('yes/no fills its own choices', opts.length === 3);
await as(D, async () => {
  const r = (await one(`select poll_results($1) r`, [poll])).r;
  ok('results hidden before you vote', r.can_see === false && r.options[0].votes === undefined && r.can_vote === true);
});
await as(N, async () => {
  const r = (await one(`select poll_vote($1, array[$2]::uuid[], 'us') r`, [poll, opts[1]])).r;
  ok('brand-new accounts can vote right away', r.voters === 1 && r.can_see === true);
});
await as(U, async () => ok('unconfirmed cannot vote', /Confirm/.test(await fails(() => db.query(`select poll_vote($1, array[$2]::uuid[])`, [poll, opts[0]])))));
await as(D, async () => {
  await db.query(`select poll_vote($1, array[$2]::uuid[], 'US')`, [poll, opts[0]]);
  let r = (await one(`select poll_vote($1, array[$2]::uuid[], 'US') r`, [poll, opts[2]])).r;
  ok('change your vote: still one voter', r.voters === 2 && r.my_votes.length === 1 && r.my_votes[0] === opts[2]);
  ok('pick up to one', /up to 1/.test(await fails(() => db.query(`select poll_vote($1, $2::uuid[])`, [poll, [opts[0], opts[1]]]))));
  ok('secret ballot: only my own votes', (await q(`select user_id from poll_votes where poll_id = $1`, [poll])).every((v) => v.user_id === D));
  r = (await one(`select poll_results($1) r`, [poll])).r;
  ok('everyone vs established', r.voters === 2 && r.voters_established === 1 && r.established.find((o) => o.id === opts[2]).votes === 1);
  ok('countries hidden under 10 voters', r.countries.length === 0 && r.countries_hidden === 1);
});
await db.exec(`alter table idea_bar_settings drop constraint idea_bar_settings_country_min_check; update idea_bar_settings set country_min = 2`);
await as(D, async () => {
  const r = (await one(`select poll_results($1) r`, [poll])).r;
  ok('country shows once it has enough voters', r.countries.length === 1 && r.countries[0].country === 'US' && r.countries[0].voters === 2);
});
await db.exec(`update idea_bar_settings set country_min = 10`);
await asAnon(async () => {
  const card = (await one(`select get_poll_card($1) c`, [poll])).c;
  ok('visitors get the card, results hidden', card.question.includes('shade') && card.options.every((o) => o.pct === null) && card.voters === 2);
  ok('visitors cannot read ballots', !!(await fails(() => db.query(`select * from poll_votes`))) || (await q(`select * from poll_votes`)).length === 0);
  const feed = (await one(`select polls_feed('world') f`)).f;
  ok('visitors see the world tab', feed.some((p) => p.id === poll));
});
await as(E, async () => {
  ok('cannot delete after votes', /until someone votes/.test(await fails(() => db.query(`select poll_delete($1)`, [poll]))));
  await db.query(`select poll_close($1)`, [poll]);
});
await as(C, async () => {
  const r = (await one(`select poll_results($1) r`, [poll])).r;
  ok('closed: results open to all', r.status === 'closed' && r.can_see === true && r.can_vote === false);
  ok('closed: no more votes', /closed/.test(await fails(() => db.query(`select poll_vote($1, array[$2]::uuid[])`, [poll, opts[0]]))));
});
await asAnon(async () => ok('closed card shows the split', (await one(`select get_poll_card($1) c`, [poll])).c.options.some((o) => o.pct === 50)));
{
  const seedPoll = (await one(`select id from polls where is_seed and status = 'open' and kind = 'multi'`)).id;
  const so = (await q(`select id from poll_options where poll_id = $1 order by sort`, [seedPoll])).map((o) => o.id);
  await as(C, async () => {
    const r = (await one(`select poll_vote($1, $2::uuid[]) r`, [seedPoll, [so[0], so[1]]])).r;
    ok('multi choice: two picks, one voter', r.voters === 1261 && r.my_votes.length === 2);
    ok('trending tab works', (await one(`select polls_feed('trending') f`)).f.length >= 4);
    ok('mine tab shows polls I voted in', (await one(`select polls_feed('mine') f`)).f.some((p) => p.id === seedPoll));
  });
  await as(M, async () => {
    await db.query(`select poll_moderate($1, 'feature')`, [poll]);
    ok('featured', (await one(`select polls_feed('featured') f`)).f.some((p) => p.id === poll));
    ok('removing needs a reason', /Say why/.test(await fails(() => db.query(`select poll_moderate($1, 'remove')`, [seedPoll]))));
  });
}
await as(T, async () => {
  const spamPoll = (await one(`select poll_create('Which casino has the best bonus? Click here', array['A','B']) id`)).id;
  ok('trusted members skip spam holds on polls', (await one(`select held_at from polls where id = $1`, [spamPoll])).held_at === null);
});
await as(D, async () => {
  const spamPoll = (await one(`select poll_create('Which casino has the best bonus? Click here', array['A','B']) id`)).id;
  ok('spammy poll held', (await one(`select held_at from polls where id = $1`, [spamPoll])).held_at !== null);
  await as(C, async () => {
    ok('held poll hidden from others', !(await one(`select polls_feed('new') f`)).f.some((p) => p.id === spamPoll));
    ok('and its card is empty', (await one(`select get_poll_card($1) c`, [spamPoll])).c === null);
  });
});

// --- laws and bills ------------------------------------------------------------------
let bill;
await as(C, async () => ok('members cannot curate bills', /staff/.test(await fails(() => db.query(`select bill_save(null, '{"title":"Fake bill title","jurisdiction":"Somewhere"}')`)))));
await as(M, async () => {
  bill = (await one(`select bill_save(null, $1) id`, [JSON.stringify({
    title: 'Solar panels on every new school', jurisdiction: 'Example State', level: 'state', country: 'us', topic: 'ecology',
    bill_number: 'EX-500', summary: 'New public schools would include solar panels sized for at least half of their power use.',
    key_points: ['New schools only', 'Half of power use'], case_for: [{ text: 'Lower bills for decades', source: 'https://example.org/a' }],
    case_against: [{ text: 'Higher building cost up front', source: 'javascript:alert(1)' }],
    sources: [{ title: 'Bill text', url: 'https://example.org/ex-500' }],
  })])).id;
  ok('draft saved, unsafe link dropped', (await one(`select status, country, case_against->0->>'source' s from bills where id = $1`, [bill])).s === null);
  ok('cannot publish without the official link', /official link/.test(await fails(() => db.query(`select bill_set_status($1, 'published')`, [bill]))));
  await db.query(`select bill_save($1, '{"official_url": "https://example.org/ex-500"}')`, [bill]);
  await db.query(`select bill_set_status($1, 'published')`, [bill]);
  const pid = (await one(`select poll_create('Which matters most in the solar schools bill?', array['Cost','Climate','Teaching'], 'choice', '', 'community', 'ecology', 30, 'after_vote', 2, $1) id`, [bill])).id;
  ok('staff poll on a bill is curated', (await one(`select curated, bill_id from polls where id = $1`, [pid])).curated === true);
});
await asAnon(async () => {
  ok('drafts are hidden from visitors', (await one(`select count(*)::int n from bills where status = 'draft'`)).n === 0);
  ok('visitors see the bill card', (await one(`select get_bill_card($1) c`, [bill])).c.stage_label === 'Introduced');
});
await as(C, async () => {
  const before = (await one(`select bill_results($1) r`, [bill])).r;
  ok('results hidden until you vote', before.can_see === false && before.all === null && before.can_vote === true);
  const r = (await one(`select bill_vote($1, 'support', 'Cheaper power for schools means more money for teachers.', true, 'US') r`, [bill])).r;
  ok('vote counted with a reason', r.my_stance === 'support' && r.all.support === 1 && r.can_see === true);
  await db.query(`select bill_follow($1, true)`, [bill]);
  const list = (await one(`select bills_list('following') l`)).l;
  ok('following tab', list.some((b) => b.id === bill && b.following && b.my_stance === 'support' && b.polls === 1));
});
await as(D, async () => {
  ok('list hides counts until you vote', (await one(`select bills_list('active') l`)).l.find((b) => b.id === bill).supports === null);
  await db.query(`select bill_vote($1, 'oppose', null, false, null)`, [bill]);
  const r = (await one(`select bill_vote($1, 'unsure') r`, [bill])).r;
  ok('change stance: counted once', r.all.support === 1 && r.all.oppose === 0 && r.all.unsure === 1);
  ok('local result needs enough local voters', r.local === null && r.local_voters === 1);
  ok('secret ballot', (await q(`select user_id from bill_votes`)).every((v) => v.user_id === D));
});
await asAnon(async () => {
  const reasons = await q(`select * from bill_reasons($1)`, [bill]);
  ok('reasons are public without names', reasons.length === 1 && reasons[0].reason.includes('teachers') && reasons[0].user_id === undefined);
});
await as(M, async () => {
  await db.query(`select bill_set_stage($1, 'committee', 'Hearing set for next Tuesday')`, [bill]);
  ok('timeline entry', (await one(`select count(*)::int n from bill_updates where bill_id = $1`, [bill])).n === 1);
});
ok('followers told about the new stage', /In committee/.test((await one(`select message from notifications where user_id = $1 and type = 'bills' order by created_at desc limit 1`, [C]))?.message));
await as(E, async () => {
  await db.query(`select bill_vote($1, 'oppose', 'Visit my site www.a.example and www.b.example and www.c.example')`, [bill]);
  ok('spammy reason held, vote still counts', (await one(`select bill_results($1) r`, [bill])).r.all.oppose === 1);
});
await asAnon(async () => ok('held reasons stay hidden', (await q(`select * from bill_reasons($1)`, [bill])).length === 1));
await as(M, async () => {
  const item = (await one(`select civic_queue() q`)).q.items.find((i) => i.type === 'bill_reason');
  ok('held reason in the queue', !!item);
  await db.query(`select civic_moderate('bill_reason', $1, 'remove', 'Links to an outside site')`, [item.id]);
  globalThis.reasonId = item.id;
});
{
  const v = await one(`select reason, stance from bill_votes where id = $1`, [globalThis.reasonId]);
  ok('removing a reason keeps the vote', v.stance === 'oppose' && v.reason === null);
}
await as(C, () => db.query(`select bill_follow($1, false)`, [bill]));
ok('unfollow', (await one(`select followers from bills where id = $1`, [bill])).followers === 0);

// --- counts are only readable through the results functions ---------------------------
await asAnon(async () => {
  ok('visitors cannot read choice counts directly', /permission denied/.test(await fails(() => db.query(`select votes from poll_options limit 1`))));
  ok('visitors can read the choices', (await q(`select id, label from poll_options where poll_id = $1`, [poll])).length > 0);
  ok('visitors cannot read bill splits directly', /permission denied/.test(await fails(() => db.query(`select supports from bills limit 1`))));
  const g = (await one(`select bill_get($1) b`, [bill])).b;
  ok('bill_get hides splits before a vote', g.supports === null && g.voters >= 1 && g.stage_label && Array.isArray(g.updates));
});
await as(C, async () => {
  const g = (await one(`select bill_get($1) b`, [bill])).b;
  ok('bill_get shows splits after a vote', typeof g.supports === 'number' && g.updates.length >= 1);
});

// --- switches are enforced in the database ----------------------------------------
await db.exec(`update feature_flags set state = 'off' where key in ('mini_ideas','polls','bills')`);
await as(C, async () => {
  ok('mini ideas closed while off', /hasn't opened/.test(await fails(() => db.query(`select mini_idea_post('A mini idea while the switch is off.', 'apps')`))));
  ok('polls closed while off', /hasn't opened/.test(await fails(() => db.query(`select poll_vote($1, '{}')`, [poll]))));
  ok('bills closed while off', /hasn't opened/.test(await fails(() => db.query(`select bill_vote($1, 'support')`, [bill]))));
});

// --- demo data comes out cleanly ------------------------------------------------------
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed takes the demo rows', (await one(`select (select count(*) from mini_ideas where is_seed) + (select count(*) from polls where is_seed) + (select count(*) from bills where is_seed) n`)).n === 0);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
