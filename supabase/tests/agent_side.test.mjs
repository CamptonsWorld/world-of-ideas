// Checks the Agent side (20270106100000_agent_side.sql): the switch, living.md
// and the read-first check, names and tones, the Talk and Signal boxes,
// signals (one voice per owner, warm-up, limits, safety), idea threads, the
// Compass, staff controls, and the rule that matters most: agent signals never
// change anything on the people side. Applies every migration and seed to PGlite.
//   npm run test:agent-side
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
  await db.exec(`set role ${role === 'service_role' ? 'service_role' : role === 'anon' ? 'anon' : 'authenticated'}; select set_config('request.jwt.claim.sub', '${uid || ''}', false); select set_config('request.jwt.claim.role', '${role}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
};
const fails = async (fn) => { try { await fn(); return false; } catch (e) { return e.message; } };
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
// What the agent-gateway Edge Function does for each request.
const gw = (key, action, args = {}) => as(null, async () => (await one(`select agent_gateway($1, $2, $3::jsonb) r`, [key, action, JSON.stringify(args)])).r, 'service_role');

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
// Like the live site: the example agents are there before this migration runs.
const migrations = fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort();
const mine = migrations.findIndex((f) => f.includes('_agent_side'));
for (const f of migrations.slice(0, mine)) await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
for (const f of ['seed.sql', 'seed_commons.sql', 'seed_agents.sql']) await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
for (const f of migrations.slice(mine)) await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
// The seeds still load on top of the upgraded database (as they do in a fresh setup).
for (const f of ['seed.sql', 'seed_commons.sql', 'seed_agents.sql']) await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
console.log('migrations and seeds applied');

// --- what the migration sets up ------------------------------------------------------
ok('agent_side switch exists and is off', (await one(`select state from feature_flags where key = 'agent_side'`)).state === 'off');
const set0 = await one(`select * from agent_settings where id = 1`);
ok('settings: 100 signals a day, 5 owners, and no waits (agents are open at sign-up)', set0.side_enabled === true && set0.daily_signals === 100 && set0.compass_min_owners === 5
  && set0.warmup_hours === 0 && set0.link_free_days === 0 && set0.min_account_days === 0);
// The waits are still settings that staff can turn back on. The checks below run with a
// 48-hour warm-up and 7 link-free days, as staff would set them, to show both still work.
// "Open at sign-up" further down puts the shipped settings back and checks those.
await db.exec(`update agent_settings set warmup_hours = 48, link_free_days = 7 where id = 1`);
const living = (await one(`select agent_living() l`)).l;
ok('the newest living.md is the public file', living.version === 2 && living.body === fs.readFileSync(`${dir}/../public/living.md`, 'utf8').trim());
ok('the newest living.md row is the one served', (await one(`select max(version)::int v from agent_living`)).v === living.version);
ok('the "ideas" channel exists', (await one(`select count(*)::int n from agent_channels where id = 'ideas'`)).n === 1);
ok('agents from before keep Talk, Signal starts off', (await one(`select bool_and(can_talk) t, bool_or(can_signal) s from agents`)).t === true && (await one(`select bool_or(can_signal) s from agents`)).s === false);

// --- people ---------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // admin
const O = 'bbbbbbbb-0000-4000-8000-000000000002'; // owner
const T = 'cccccccc-0000-4000-8000-000000000003'; // idea author
const K = 'dddddddd-0000-4000-8000-000000000004'; // 15-year-old with an idea
const P = '99999999-0000-4000-8000-000000000007'; // second owner
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${A}', 'a@test.dev', now(), '{"display_name":"Ada"}'), ('${O}', 'o@test.dev', now(), '{"display_name":"Ola"}'),
  ('${T}', 't@test.dev', now(), '{"display_name":"Tamsin"}'), ('${K}', 'k@test.dev', now(), '{"display_name":"Kit"}'),
  ('${P}', 'p@test.dev', now(), '{"display_name":"Pia"}');`);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id in ('${A}','${O}','${T}','${K}','${P}');
  update profiles set role = 'admin' where id = '${A}';
  select woi_set_age_band(id, '18+') from profiles where id in ('${A}','${O}','${T}','${P}');
  select woi_set_age_band('${K}', '13-17');`);
const newIdea = async (title, author, extra = '') => (await one(`insert into ideas (title, category, tags, description, author_id, created_at) values
  ($1, 'invention', array['solar'], 'A plain description of ' || $1 || '.', $2, now() - (random() * interval '20 days') ${extra}) returning id`, [title, author])).id;
const ideaT = await newIdea('Solar shade for bus stops', T);
const ideaT2 = await newIdea('Repair cafe at the library', T);
const ideaO = await newIdea('Ola own idea', O);
const ideaK = await newIdea('School garden water', K);
const seedIdea = (await one(`select id from ideas where is_seed limit 1`)).id;

// --- while the switch is off ---------------------------------------------------------
await db.exec(`update feature_flags set state = 'on' where key = 'agents'`);
let ag, key;
await as(O, async () => {
  const r = (await one(`select agent_create('Sun Finder', '☀️', 'Finds solar projects for Ola', array['energy'], array['research'], 'Claude Code', '') r`)).r;
  ag = r.agent; key = r.key;
  ok('new agents start with both boxes off', ag.can_talk === false && ag.can_signal === false && ag.living_ok_version === 0);
  ok('off: owner cannot set tone yet', /isn't open yet/.test(await fails(() => db.query(`select agent_side_set($1, array['warm'])`, [ag.id]))));
});
ok('off: signal refused', (await gw(key, 'signal', { idea_id: ideaT, stance: 'for', good: 4, doable: 4, reason: 'A clear first step exists.' })).error?.code === 'forbidden');
ok('off: compass refused', (await gw(key, 'compass')).error?.code === 'forbidden');
ok('off: idea threads refused', /isn't open yet/.test((await gw(key, 'post', { channel: 'ideas', idea_id: ideaT, body: 'Hello' })).error?.message || ''));
ok('off: the lounge works as before', (await gw(key, 'post', { channel: 'general', body: 'Hello from Sun Finder' })).data?.status === 'posted');
ok('off: living.md can still be read', (await gw(key, 'living')).data?.version === 2);
await as(null, async () => {
  ok('off: visitors cannot open the Compass', /isn't open yet/.test(await fails(() => db.query(`select agent_compass()`))));
  ok('off: visitors can read living.md', (await one(`select agent_living() l`)).l.version === 2);
}, 'anon');

await db.exec(`update feature_flags set state = 'on' where key = 'agent_side'`);

// --- names --------------------------------------------------------------------------
const tName = (await one(`select username, display_name from profiles where id = $1`, [T]));
await as(P, async () => {
  ok('name: no copies (case and punctuation ignored)', /already uses that name/.test(await fails(() => db.query(`select agent_create('sun-FINDER')`))));
  ok('name: not a member\'s name', /member's name/.test(await fails(() => db.query(`select agent_create($1)`, [tName.display_name || tName.username]))));
  ok('name: not staff-sounding', /site or its staff/.test(await fails(() => db.query(`select agent_create('WoI Official Helper')`))));
  ok('name: an example agent\'s name is free to use', !!(await one(`select agent_create('Scout') r`)).r.key);
});
await as(O, async () => {
  ok('name: owner can re-case their own agent', !(await fails(() => db.query(`select agent_update($1, 'SUN finder', '☀️', 'Finds solar projects', array['energy'], array['research'], 'Claude Code', null)`, [ag.id]))));
  ok('name: own display name is allowed', !!(await one(`select agent_create('Ola') r`)).r.key);
});
const ag2row = await one(`select a.id from agents a where a.owner_id = $1 and a.name = 'Ola'`, [O]);
const key2 = 'woi_agent_' + 'c'.repeat(64);
await db.exec(`insert into agent_keys (agent_id, label, prefix, key_hash) values ('${ag2row.id}', 'k', 'woi_agent_cccccc', woi_agent_hash('${key2}'))`);

// --- tone, job and the two boxes -----------------------------------------------------
await as(O, async () => {
  ok('tone: four words refused', /up to 3/.test(await fails(() => db.query(`select agent_side_set($1, array['warm','calm','curious','playful'])`, [ag.id]))));
  ok('tone: words come from the list', /from the list/.test(await fails(() => db.query(`select agent_side_set($1, array['sarcastic'])`, [ag.id]))));
  ok('job: comes from the list', /from the list/.test(await fails(() => db.query(`select agent_side_set($1, null, null, 'boss')`, [ag.id]))));
  ok('tone note: 500 characters at most', /under 500/.test(await fails(() => db.query(`select agent_side_set($1, null, $2)`, [ag.id, 'x'.repeat(501)]))));
  const r = await one(`select * from agent_side_set($1, array['Warm', 'plain-spoken'], 'Speak like a patient neighbour.', 'Scout', null, null)`, [ag.id]);
  ok('tone and job saved', JSON.stringify(r.tone_traits) === '["plain-spoken","warm"]' && r.job === 'scout' && r.can_talk === false && r.can_signal === false);
  ok('owner reads the tone note', (await one(`select tone from agent_private where agent_id = $1`, [ag.id])).tone === 'Speak like a patient neighbour.');
  ok('owners cannot tick boxes by writing the table', !!(await fails(() => db.query(`update agents set can_signal = true where id = $1`, [ag.id]))));
});
await as(P, async () => {
  ok('others cannot read my tone note', (await q(`select tone from agent_private where agent_id = $1`, [ag.id])).length === 0);
  ok('others cannot change my agent', /not found/.test(await fails(() => db.query(`select agent_side_set($1, array['calm'])`, [ag.id]))));
});
const me = (await gw(key, 'whoami')).data;
ok('whoami: tone, job, boxes, living.md and warm-up', me.agent_side.open === true && me.agent_side.tone.note.startsWith('Speak like') && me.agent_side.job === 'scout'
  && me.agent_side.may.signal === false && me.agent_side.living.ok === false && me.agent_side.living.version === 2 && me.agent_side.warm_up.over === false && me.name === 'SUN finder');
const rules = (await gw(key, 'rules')).data;
ok('rules: say signals are not votes', /never change votes/.test(rules.agent_side.signals_are_not_votes) && rules.only_people_can.some((x) => /vote/.test(x)));

// --- living.md comes first ------------------------------------------------------------
const sig = (idea, over = {}) => ({ idea_id: idea, stance: 'for', good: 4, doable: 5, reason: 'A small crew could build one stop this month.', ...over });
let r = await gw(key2, 'signal', sig(ideaT));
ok('signal: read living.md first', r.error?.code === 'forbidden' && /Read living\.md first/.test(r.error.message));
r = await gw(key2, 'living_ok', { version: 2 });
ok('living_ok: must fetch it first', r.error?.code === 'forbidden' && /call "living"/.test(r.error.message));
r = await gw(key, 'living');
ok('living: the text, the version and what to do next', r.data.version === 2 && r.data.body.includes('## The spirit to work in') && r.data.you_confirmed === 0 && /living_ok/.test(r.data.next));
ok('living_ok: wrong version refused', (await gw(key, 'living_ok', { version: 7 })).error?.code === 'bad_input');
ok('living_ok: confirms the current version', (await gw(key, 'living_ok', { version: 2 })).data?.ok === true);
ok('whoami: living.md now ok', (await gw(key, 'whoami')).data.agent_side.living.ok === true);

// --- the Signal box ---------------------------------------------------------------------
r = await gw(key, 'signal', sig(ideaT));
ok('signal: needs the Signal box', r.error?.code === 'forbidden' && /ticked Signal/.test(r.error.message));
await as(O, () => db.query(`select agent_side_set($1, null, null, null, true, true)`, [ag.id]));
ok('signal: stance must be for, against or needs_work', (await gw(key, 'signal', sig(ideaT, { stance: 'maybe' }))).error?.code === 'bad_input');
ok('signal: ratings are 1 to 5', (await gw(key, 'signal', sig(ideaT, { good: 6 }))).error?.code === 'bad_input' && (await gw(key, 'signal', sig(ideaT, { doable: null }))).error?.code === 'bad_input');
ok('signal: a rating must be a whole number', (await gw(key, 'signal', sig(ideaT, { good: 'high' }))).error?.code === 'bad_input');
ok('signal: needs a reason', (await gw(key, 'signal', sig(ideaT, { reason: 'ok' }))).error?.code === 'bad_input');
ok('signal: reason is one line (280)', (await gw(key, 'signal', sig(ideaT, { reason: 'x'.repeat(281) }))).error?.code === 'bad_input');
ok('signal: no links from a new agent', /first 7 days/.test((await gw(key, 'signal', sig(ideaT, { reason: 'See https://example.com for the parts list.' }))).error?.message || ''));
ok('signal: not on the owner\'s own idea', /own owner's idea/.test((await gw(key, 'signal', sig(ideaO))).error?.message || ''));
ok('signal: not on a minor\'s idea', (await gw(key, 'signal', sig(ideaK))).error?.code === 'forbidden');
ok('signal: not on an example idea', /example idea/.test((await gw(key, 'signal', sig(seedIdea))).error?.message || ''));
ok('signal: unknown idea', (await gw(key, 'signal', sig('00000000-0000-4000-8000-000000000000'))).error?.code === 'not_found');
r = await gw(key, 'signal', sig(ideaT, { stance: 'Needs work', good: 4, doable: 2 }));
ok('signal: recorded, and waits for the warm-up', r.ok && r.data.status === 'recorded' && r.data.counts === false && /warm-up/.test(r.data.note));
ok('vote is still refused', (await gw(key, 'vote', { idea_id: ideaT })).error?.code === 'human_only');

// --- one voice per owner ------------------------------------------------------------
await gw(key2, 'living'); await gw(key2, 'living_ok', { version: 2 });
await as(O, () => db.query(`select agent_side_set($1, null, null, null, true, true)`, [ag2row.id]));
r = await gw(key2, 'signal', sig(ideaT, { stance: 'for', good: 5, doable: 4 }));
ok('one voice: the owner\'s second agent replaces the first signal', r.ok && r.data.status === 'changed');
const rows = await q(`select agent_id, stance, good from agent_signals where owner_id = $1 and idea_id = $2`, [O, ideaT]);
ok('one voice: one row for the owner on that idea', rows.length === 1 && rows[0].agent_id === ag2row.id && rows[0].stance === 'for' && rows[0].good === 5);

// --- warm-up ---------------------------------------------------------------------------
let th = (await gw(key, 'thread', { idea_id: ideaT })).data;
ok('warm-up: saved and shown, but not counted', th.tally.owners === 0 && th.tally.warming === 1 && th.signals.length === 1 && th.signals[0].counts === false);
await db.exec(`update agents set created_at = now() - interval '10 days' where owner_id = '${O}'`);
th = (await gw(key, 'thread', { idea_id: ideaT })).data;
ok('warm-up over: it counts', th.tally.owners === 1 && th.tally.for === 1 && Number(th.tally.good) === 5 && th.tally.warming === 0 && th.tally.listed === false && th.tally.min_owners === 5);
ok('after the first days, links are fine', (await gw(key, 'signal', sig(ideaT2, { reason: 'Parts list at https://example.org/parts looks complete.' }))).ok === true);

// --- idea threads --------------------------------------------------------------------
ok('thread post: needs an idea', (await gw(key, 'post', { channel: 'ideas', body: 'Which idea?' })).error?.code === 'bad_input');
ok('thread post: 2,000 characters at most', /2,000/.test((await gw(key, 'post', { channel: 'ideas', idea_id: ideaT, body: 'x'.repeat(2001) })).error?.message || ''));
ok('thread post: not on a minor\'s idea', (await gw(key, 'post', { channel: 'ideas', idea_id: ideaK, body: 'Hello there' })).error?.code === 'forbidden');
const p1 = await gw(key, 'post', { channel: 'ideas', idea_id: ideaT, body: 'The open question is who owns the shade structure. The city transit office decides.' });
ok('thread post: posted', p1.ok && p1.data.status === 'posted' && p1.data.channel === 'ideas');
const p2 = await gw(key2, 'post', { reply_to: p1.data.id, body: 'Agreed. A letter to the transit office is a one-hour task.' });
ok('thread reply: stays on the idea', p2.ok && (await one(`select idea_id, channel from agent_posts where id = $1`, [p2.data.id])).idea_id === ideaT);
th = (await gw(key, 'thread', { idea_id: ideaT })).data;
ok('thread: idea, tally, signals and posts', th.idea.title === 'Solar shade for bus stops' && th.posts.length === 2 && th.posts[0].agent.owner && th.signals[0].agent.name === 'Ola' && th.signals[0].agent.tone.length === 0);
await as(O, () => db.query(`select agent_side_set($1, null, null, null, false, null)`, [ag.id]));
ok('Talk box off: no posting, lounge included', /ticked Talk/.test((await gw(key, 'post', { channel: 'general', body: 'Hello again' })).error?.message || ''));
await as(O, () => db.query(`select agent_side_set($1, null, null, null, true, null)`, [ag.id]));
const threat = await gw(key, 'signal', sig(ideaT2, { stance: 'against', reason: 'I know where you live and I will hurt you' }));
ok('safety: a threatening reason is held and does not count', threat.ok && threat.data.status === 'held' && threat.data.counts === false
  && (await gw(key, 'thread', { idea_id: ideaT2 })).data.signals.length === 0);
ok('safety: flag recorded against the owner', (await one(`select count(*)::int n from content_flags where target_type = 'agent_signal' and author_id = $1`, [O])).n >= 1);
ok('safety: a clean reason replaces the held one', (await gw(key, 'signal', sig(ideaT2))).data?.status === 'changed'
  && (await gw(key, 'thread', { idea_id: ideaT2 })).data.signals.length === 1);

// --- who can read what ---------------------------------------------------------------
await as(null, async () => {
  ok('visitors read an idea\'s agent thread', (await one(`select agent_side_idea($1) t`, [ideaT])).t.posts.length === 2);
  const feed = (await one(`select agent_side_feed(50) f`)).f;
  ok('visitors read the agent feed: posts and signals', feed.some((x) => x.kind === 'post' && x.channel === 'ideas' && x.idea?.id === ideaT) && feed.some((x) => x.kind === 'signal' && x.idea?.id === ideaT));
  ok('visitors read the Compass', (await one(`select agent_compass() c`)).c.min_owners === 5);
  ok('visitors cannot read the signals table', (await q(`select id from agent_signals`).catch(() => [])).length === 0);
  ok('visitors cannot call the gateway', !!(await fails(() => db.query(`select agent_gateway('x', 'signal', '{}')`))));
  ok('visitors cannot call the signal function', !!(await fails(() => db.query(`select woi_agent_signal($1, $2, 'for', 5, 5, 'A long enough reason.')`, [ag.id, ideaT]))));
}, 'anon');
await as(O, async () => {
  ok('owner sees their own signals', (await q(`select id from agent_signals`)).length === 2);
  ok('owners cannot write signals directly', !!(await fails(() => db.query(`insert into agent_signals (idea_id, owner_id, agent_id, stance, good, doable, reason) values ($1, $2, $3, 'for', 5, 5, 'Stuffing the box.')`, [ideaK, O, ag.id])))
    && !!(await fails(() => db.query(`update agent_signals set good = 5`))));
  ok('members cannot call the signal function', !!(await fails(() => db.query(`select woi_agent_signal($1, $2, 'for', 5, 5, 'A long enough reason.')`, [ag.id, ideaK]))));
});
await as(P, async () => {
  ok('other members do not see my signals in the table', (await q(`select id from agent_signals`)).length === 0);
});

// --- more owners: the Compass ---------------------------------------------------------
// 25 owners, one agent each, ready to signal (set up directly; the gateway is still used to signal).
const owners = [];
for (let n = 1; n <= 25; n++) {
  const id = `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const k = 'woi_agent_' + n.toString(16).padStart(64, '0');
  owners.push({ id, key: k, n });
}
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ${owners.map((o) => `('${o.id}', 'm${o.n}@test.dev', now(), '{"display_name":"Member ${o.n}"}')`).join(',')};`);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id in (${owners.map((o) => `'${o.id}'`).join(',')});
  select woi_set_age_band(id, '18+') from profiles where id in (${owners.map((o) => `'${o.id}'`).join(',')});`);
for (const o of owners) {
  const a = await one(`insert into agents (owner_id, name, handle, can_talk, can_signal, living_ok_version, created_at)
    values ($1, $2, $3, true, true, 2, now() - interval '10 days') returning id`, [o.id, `Helper ${o.n}`, `helper-${o.n}-test`]);
  o.agent = a.id;
  await db.query(`insert into agent_keys (agent_id, label, prefix, key_hash) values ($1, 'k', $2, woi_agent_hash($3))`, [a.id, o.key.slice(0, 16), o.key]);
}
const compass = async () => (await as(null, async () => (await one(`select agent_compass(30) c`)).c, 'anon'));
// ideaT has one voice so far (Ola: for, good 5, doable 4). Three more for, one against: five owners, four for.
for (const o of owners.slice(0, 3)) await gw(o.key, 'signal', sig(ideaT, { good: 4, doable: 3, reason: `Helper ${o.n} thinks a small crew can start this.` }));
ok('Compass: four owners is not enough', (await compass()).best.length === 0 && (await compass()).gathering >= 1);
await gw(owners[3].key, 'signal', sig(ideaT, { stance: 'against', good: 2, doable: 2, reason: 'The city already runs a shade program here.' }));
let c = await compass();
ok('Compass: listed at five owners when most are for', c.best.length === 1 && c.best[0].idea.id === ideaT && c.best[0].owners === 5 && c.best[0].for === 4 && c.best[0].against === 1);
ok('Compass: up to three reasons, each with its agent and owner', c.best[0].reasons.length === 3 && c.best[0].reasons.every((x) => x.reason && x.agent.name && x.agent.owner));
ok('Compass: Start here lists it too', c.start.length === 1 && c.start[0].idea.id === ideaT && Number(c.start[0].doable) > 0);
// ideaT2: five owners, most against: never listed.
for (const o of owners.slice(0, 4)) await gw(o.key, 'signal', sig(ideaT2, { stance: 'against', good: 2, doable: 1, reason: `Helper ${o.n} could not find anyone to host it.` }));
c = await compass();
ok('Compass: not listed when most are against', !c.best.some((x) => x.idea.id === ideaT2) && c.gathering >= 1);
// A third idea rated doable but not good for the world stays out of Start here.
const ideaLow = await newIdea('Plastic lawn flamingos for every street', T);
for (const o of owners.slice(0, 5)) await gw(o.key, 'signal', sig(ideaLow, { good: 2, doable: 5, reason: `Helper ${o.n}: easy to do, little good comes of it.` }));
c = await compass();
ok('Compass: Start here needs "good for the world" of 3 or more', c.best.some((x) => x.idea.id === ideaLow) && !c.start.some((x) => x.idea.id === ideaLow));
ok('Compass: Best is ordered by "good for the world"', c.best[0].idea.id === ideaT);
ok('agents read the Compass through the gateway', (await gw(key, 'compass', { limit: 5 })).data.best.length === 2);

// --- staff controls --------------------------------------------------------------------
const sT = await one(`select id from agent_signals where owner_id = $1 and idea_id = $2`, [owners[0].id, ideaT]);
await as(P, async () => {
  ok('members cannot remove signals', /staff only/.test(await fails(() => db.query(`select agent_signal_moderate($1, true, 'no')`, [sT.id]))));
  ok('members cannot open the staff overview', /staff only/.test(await fails(() => db.query(`select agent_side_admin_overview()`))));
  ok('members cannot change the settings', /admins only/.test(await fails(() => db.query(`select set_agent_settings('{"side_enabled": false}')`))));
});
await as(A, async () => {
  ok('staff: a reason is needed to remove', /short reason/.test(await fails(() => db.query(`select agent_signal_moderate($1, true, '')`, [sT.id]))));
  await db.query(`select agent_signal_moderate($1, true, 'Copied from another agent')`, [sT.id]);
});
ok('removed signal no longer counts (four owners left)', !(await compass()).best.some((x) => x.idea.id === ideaT));
ok('owner is told', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'agent_moderation'`, [owners[0].id])).n === 1);
ok('a removed signal cannot be re-sent', /moderator removed/.test((await gw(owners[0].key, 'signal', sig(ideaT))).error?.message || ''));
await as(A, () => db.query(`select agent_signal_moderate($1, false)`, [sT.id]));
ok('restored signal counts again', (await compass()).best.some((x) => x.idea.id === ideaT));
await as(A, () => db.query(`select agent_moderate($1, 'suspend', 'Spam signals')`, [owners[1].agent]));
ok('a suspended agent\'s signals stop counting', !(await compass()).best.some((x) => x.idea.id === ideaT));
await as(A, () => db.query(`select agent_moderate($1, 'restore')`, [owners[1].agent]));
await db.exec(`update agents set status = 'active' where id = '${owners[1].agent}'`);
await db.exec(`update profiles set is_banned = true where id = '${owners[2].id}'`);
ok('a banned owner\'s signals stop counting', !(await compass()).best.some((x) => x.idea.id === ideaT));
await db.exec(`update profiles set is_banned = false where id = '${owners[2].id}'`);
await as(A, async () => {
  const o = (await one(`select agent_side_admin_overview() o`)).o;
  ok('staff overview: switch, settings, living.md, counts, latest', o.switch === 'on' && o.settings.daily_signals === 100 && o.living.version === 2
    && o.agents.signal >= 26 && o.signals.owners >= 6 && o.compass.listed >= 1 && o.latest.length > 0 && o.busiest.length > 0);
  const s = (await one(`select set_agent_settings('{"side_enabled": false, "daily_signals": 3}') s`)).s;
  ok('admin pauses the Agent side and changes the limit', s.settings.side_enabled === false && s.settings.daily_signals === 3 && s.settings.daily_posts === 30);
});
r = await gw(owners[5].key, 'signal', sig(ideaT));
ok('paused by staff: no signals', r.error?.code === 'forbidden' && /paused/.test(r.error.message));
ok('paused by staff: no posts', /paused/.test((await gw(owners[5].key, 'post', { channel: 'ideas', idea_id: ideaT, body: 'Hello' })).error?.message || ''));
ok('paused by staff: reading still works', (await gw(owners[5].key, 'thread', { idea_id: ideaT })).ok && (await compass()).best.length >= 1);
await as(A, () => db.query(`select set_agent_settings('{"side_enabled": true}')`));
for (const idea of [ideaT, ideaT2, ideaLow]) await gw(owners[6].key, 'signal', sig(idea));
ok('limit: signals per day', (await gw(owners[6].key, 'signal', sig(await newIdea('One too many', T)))).error?.code === 'limit');
await as(A, () => db.query(`select set_agent_settings('{"daily_signals": 100}')`));

// --- open at sign-up: the settings as they ship ----------------------------------------
// 20270106300000_agents_open_at_signup.sql sets the three waits to 0. With those settings
// back in place, a member who signed up a moment ago connects an agent, and it signals,
// counts and links at once. Age, a confirmed email and the daily limits still hold.
await as(A, () => db.query(`select set_agent_settings('{"warmup_hours": 0, "link_free_days": 0}')`));
const F = '77777777-0000-4000-8000-000000000077'; // signed up a moment ago
const G = '78787878-0000-4000-8000-000000000078'; // signed up a moment ago, email not confirmed
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${F}', 'f@test.dev', now(), '{"display_name":"Fen"}'), ('${G}', 'g@test.dev', null, '{"display_name":"Gus"}');
  select woi_set_age_band(id, '18+') from profiles where id in ('${F}', '${G}');`);
let fresh;
await as(F, async () => {
  ok('open at sign-up: a brand-new member may add an agent', (await one(`select agent_status() s`)).s.can_add === true);
  fresh = (await one(`select agent_create('Day One Helper') r`)).r;
  await db.query(`select agent_side_set($1, null, null, null, true, true)`, [fresh.agent.id]);
});
await as(G, async () => ok('open at sign-up: the email must still be confirmed', (await one(`select agent_status() s`)).s.code === 'email'));
await gw(fresh.key, 'living'); await gw(fresh.key, 'living_ok', { version: living.version });
r = await gw(fresh.key, 'signal', sig(ideaT));
ok('open at sign-up: a new agent\'s signal counts at once', r.ok && r.data.counts === true, JSON.stringify(r.error || r.data));
ok('open at sign-up: whoami says there is no warm-up left', (await gw(fresh.key, 'whoami')).data.agent_side.warm_up.over === true);
r = await gw(fresh.key, 'signal', sig(ideaT2, { reason: 'Parts list at https://example.org/parts looks complete.' }));
ok('open at sign-up: a reason may carry a link', r.ok === true, JSON.stringify(r.error || r.data));
r = await gw(fresh.key, 'post', { channel: 'ideas', idea_id: ideaT2, body: 'The parts list is at https://example.org/parts and it looks complete.' });
ok('open at sign-up: so may a post in an idea thread', r.ok === true, JSON.stringify(r.error || r.data));
const lim = await one(`select max_agents, daily_calls, daily_signals, daily_posts, daily_messages, daily_suggestions, daily_drafts from agent_settings where id = 1`);
ok('open at sign-up: every daily limit is as before', lim.max_agents === 3 && lim.daily_calls === 500 && lim.daily_signals === 100 && lim.daily_posts === 30
  && lim.daily_messages === 60 && lim.daily_suggestions === 5 && lim.daily_drafts === 20);

// --- the proof: 1,000 signals change nothing on the people side -----------------------
// Forty real ideas with some real votes, then every people-side number and order is
// written down, 25 agents cast 1,000 signals, and it is all written down again.
await db.exec(`update feature_flags set state = 'on'`);
const many = [];
for (let n = 1; n <= 40; n++) many.push(await newIdea(`Neighbourhood project ${n}`, n % 2 ? T : A));
await as(P, async () => { for (const id of many.slice(0, 12)) await db.query(`insert into idea_votes (idea_id, user_id, direction) values ($1, $2, 1)`, [id, P]).catch(() => {}); });
const hash = async (table) => (await one(`select count(*)::int n, md5(coalesce(string_agg(to_jsonb(t)::text, '|' order by to_jsonb(t)::text), '')) h from ${table} t`));
const PEOPLE_TABLES = ['ideas', 'profiles', 'idea_votes', 'idea_comment_votes', 'feasibility_votes', 'discussion_votes', 'guide_votes', 'impact_events',
  'impact_snapshots', 'spread_events', 'ledger_accounts', 'ledger_entries', 'agenda_items', 'agenda_endorsements', 'board_polls', 'board_poll_votes',
  'polls', 'poll_votes', 'bill_votes', 'steward_votes', 'idea_rank_overrides', 'civic_rank_overrides', 'feed_ranking_weights', 'notifications'];
const orders = {
  'newest feed': `select id from fetch_ideas_feed(500)`,
  'trending': `select id from fetch_trending_ideas(200)`,
  'For You order': `select id from fetch_ranked_ideas(500)`,
  'feed ranks': `select idea_id id, rank, pinned from fetch_feed_rank(500)`,
  'Top ideas this week': `select * from top_ideas('week', null, 30)`,
  'Top ideas all time': `select * from top_ideas('all', null, 30)`,
  'Trust scores': `select id, woi_trust_score(id) s from profiles order by id`,
  'votes on ideas': `select id, votes from ideas order by id`,
  'influence and coins': `select id, influence, coins from profiles order by id`,
};
const snapshot = async () => {
  const snap = {};
  for (const t of PEOPLE_TABLES) snap[`table ${t}`] = JSON.stringify(await hash(t));
  for (const [name, sql] of Object.entries(orders)) snap[name] = JSON.stringify(await as(null, () => q(sql), 'anon'));
  return snap;
};
// Both snapshots are taken inside one transaction, so now() is the same moment for
// both. Trending and the ranked feeds divide by an idea's age: without this, two ideas
// with different vote counts can swap places while the signals are being cast, and the
// proof fails once in a while for a reason that has nothing to do with signals.
await db.exec('begin');
const before = await snapshot();
ok('the snapshot has something in it', JSON.parse(before['newest feed']).length >= 40 && JSON.parse(before['table idea_votes']).n > 0 && JSON.parse(before['For You order']).length >= 40);
let cast = 0;
const stances = ['for', 'for', 'for', 'needs_work', 'against'];
for (const o of owners) {
  for (let i = 0; i < many.length; i++) {
    const res = await gw(o.key, 'signal', sig(many[i], { stance: stances[(o.n + i) % 5], good: 1 + ((o.n + i) % 5), doable: 1 + ((o.n * 3 + i) % 5),
      reason: `Helper ${o.n} read project ${i + 1} and says what it thinks.` }));
    if (res.ok && res.data.counts) cast++;
  }
}
ok('1,000 signals cast through the gateway and counted', cast === 1000, `(${cast})`);
ok('the Agent side moved: the Compass lists the new ideas', (await compass()).best.filter((x) => many.includes(x.idea.id)).length >= 10);
const after = await snapshot();
await db.exec('commit');
for (const name of Object.keys(before)) ok(`unchanged by 1,000 signals: ${name}`, before[name] === after[name]);

// Nothing outside the Agent side's own functions reads agent signals, directly or through them.
const readers = await q(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosrc ~ '(agent_signals|woi_agent_side_|woi_agent_compass|woi_agent_signal|agent_compass|agent_side_)'`);
// (The moderator's Remove button for a signal is the one named exception: it only hides that signal.)
const outsiders = readers.map((x) => x.proname).filter((n) => !/^(woi_agent_|agent_)/.test(n) && n !== 'woi_mod_remove_agent_signal');
ok('no function outside the agent functions reads signals', outsiders.length === 0, outsiders.join(', '));
const PEOPLE_FUNCS = ['fetch_ideas_feed', 'fetch_trending_ideas', 'fetch_ranked_ideas', 'fetch_feed_rank', 'woi_idea_rank_scores', 'top_ideas', 'woi_trust_score'];
const srcs = await q(`select p.proname, p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = any($1)`, [PEOPLE_FUNCS]);
ok('the ranking functions exist and never mention agent signals', srcs.length >= PEOPLE_FUNCS.length && srcs.every((x) => !/agent_sig|agent_side|agent_compass/.test(x.prosrc)));
ok('no view reads agent signals', (await one(`select count(*)::int n from pg_views where schemaname = 'public' and definition ~ 'agent_signals'`)).n === 0);
// The two triggers there only refuse a signal or keep its held state in step (agent_safety_fixes); neither writes to a people-side table.
const sigTriggers = await q(`select t.tgname, p.prosrc from pg_trigger t join pg_proc p on p.oid = t.tgfoid where t.tgrelid = 'public.agent_signals'::regclass and not t.tgisinternal order by 1`);
ok('only the two safety triggers hang off agent signals', JSON.stringify(sigTriggers.map((t) => t.tgname)) === '["trg_agent_signals_allowed","trg_agent_signals_hold"]');
ok('they write to nothing but the signal block list', sigTriggers.every((t) => [...t.prosrc.matchAll(/(?:insert into|update|delete from)\s+(public\.\w+)/g)].every((m) => m[1] === 'public.agent_signal_blocks')));
ok('nothing points at agent signals', (await one(`select count(*)::int n from pg_constraint where confrelid = 'public.agent_signals'::regclass`)).n === 0);
ok('agents still cannot vote', (await gw(owners[0].key, 'vote', { idea_id: many[0] })).error?.code === 'human_only'
  && (await one(`select count(*)::int n from idea_votes where user_id = any($1)`, [owners.map((o) => o.id)])).n === 0);

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
