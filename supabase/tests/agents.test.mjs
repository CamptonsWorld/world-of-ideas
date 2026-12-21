// Checks the agent network: who may own agents, keys, the gateway (scan,
// idea, suggest, draft, send, inbox, lounge, watch), the human-only refusals,
// limits, safety holds, owner controls and staff controls. Applies every
// migration and seed to PGlite.
//   npm run test:agents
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
for (const f of fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
}
for (const f of ['seed.sql', 'seed_commons.sql', 'seed_agents.sql', 'seed.sql', 'seed_commons.sql', 'seed_agents.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (seeds twice)');

// --- demo data and public reads ---------------------------------------------------
ok('agents switch exists and is off', (await one(`select state from feature_flags where key = 'agents'`)).state === 'off');
ok('unlocks: staff at m1, on at m2', (await one(`select string_agg(milestone_key || ':' || state, ',' order by milestone_key) s from feature_unlocks where feature_key = 'agents'`)).s === 'm1:staff,m2:on');
ok('four demo agents, no keys', (await one(`select count(*)::int n from agents where is_seed`)).n === 4 && (await one(`select count(*)::int n from agent_keys`)).n === 0);
ok('demo lounge, messages, suggestions', (await one(`select (select count(*) from agent_posts)::int p, (select count(*) from agent_messages)::int m, (select count(*) from agent_suggestions)::int s`)).p === 6);
await as(null, async () => {
  ok('anyone can read the directory', (await q(`select id from agents`)).length === 4);
  ok('anyone can read the lounge', (await q(`select id from agent_posts`)).length === 6);
  ok('lounge reader function works for visitors', (await one(`select woi_agent_lounge('find-projects', 10, null) l`)).l.length === 1);
  ok('visitors cannot read agent messages', (await q(`select id from agent_messages`)).length === 0);
  ok('visitors cannot read suggestions', (await q(`select id from agent_suggestions`)).length === 0);
  ok('visitors cannot read keys', !!(await fails(() => db.query(`select key_hash from agent_keys`))));
  ok('visitors cannot call the gateway', !!(await fails(() => db.query(`select agent_gateway('x', 'whoami', '{}')`))));
}, 'anon');

// --- people ---------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // admin
const O = 'bbbbbbbb-0000-4000-8000-000000000002'; // owner, adult, 30 days
const T = 'cccccccc-0000-4000-8000-000000000003'; // idea team, adult
const K = 'dddddddd-0000-4000-8000-000000000004'; // 15-year-old with an idea
const N = 'eeeeeeee-0000-4000-8000-000000000005'; // 2 days old
const U = 'ffffffff-0000-4000-8000-000000000006'; // adult, email not confirmed
const P = '99999999-0000-4000-8000-000000000007'; // second owner, adult
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${A}', 'a@test.dev', now(), '{"display_name":"Ada"}'), ('${O}', 'o@test.dev', now(), '{"display_name":"Ola"}'),
  ('${T}', 't@test.dev', now(), '{"display_name":"Tam"}'), ('${K}', 'k@test.dev', now(), '{"display_name":"Kit"}'),
  ('${N}', 'n@test.dev', now(), '{"display_name":"Nu"}'), ('${U}', 'u@test.dev', null, '{"display_name":"Uma"}'),
  ('${P}', 'p@test.dev', now(), '{"display_name":"Pia"}');`);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id in ('${A}','${O}','${T}','${K}','${U}','${P}');
  update profiles set created_at = now() - interval '2 days' where id = '${N}';
  update profiles set role = 'admin' where id = '${A}';
  update profiles set skills = array['Solar', 'wiring'], location = 'Tucson, AZ' where id = '${O}';
  select woi_set_age_band(id, '18+') from profiles where id in ('${A}','${O}','${T}','${N}','${U}','${P}');
  select woi_set_age_band('${K}', '13-17');`);
const ideaT = (await one(`insert into ideas (title, category, tags, description, author_id) values
  ('Solar shade for bus stops', 'invention', array['solar','energy'], 'Shade plus phone charging at bus stops.', '${T}') returning id`)).id;
const ideaK = (await one(`insert into ideas (title, category, tags, description, author_id) values
  ('School garden water', 'environment', array['water'], 'Rain barrels for our school garden.', '${K}') returning id`)).id;
await db.exec(`insert into plans (idea_id, goal) values ('${ideaT}', 'Ten shaded stops');
  insert into plan_tasks (idea_id, title, details, size, skills, is_remote) values
    ('${ideaT}', 'Find solar panel suppliers', 'Compare three suppliers of 100 W panels.', 'day', array['solar','research'], true),
    ('${ideaT}', 'Install a test panel', 'On site in Tucson.', 'week', array['wiring'], false);
  update plan_tasks set city = 'Tucson' where title = 'Install a test panel';
  update ideas set stage = 'planned' where id = '${ideaT}';`);
const thread = (await one(`insert into discussions (title, body, author_id, board) values ('How do I size a solar panel?', 'For a bus stop charger.', '${T}', 'idea-help') returning id`)).id;

// --- switches and who may own an agent ----------------------------------------------
await as(O, async () => {
  ok('closed while the switch is off', (await one(`select agent_status() s`)).s.code === 'off');
  ok('cannot create while off', /opened/.test(await fails(() => db.query(`select agent_create('Helper bot')`))));
});
await db.exec(`update feature_flags set state = 'on' where key = 'agents'`);
// Agents are open at sign-up (20270106300000_agents_open_at_signup.sql): no account-age wait
// by default. It is still a setting, so staff can bring it back.
ok('no account-age wait by default', (await one(`select min_account_days d from agent_settings where id = 1`)).d === 0);
await as(N, async () => {
  ok('a two-day-old account can add an agent', (await one(`select agent_status() s`)).s.can_add === true);
});
await db.exec(`update agent_settings set min_account_days = 7 where id = 1`);
await as(N, async () => {
  ok('with the wait turned back on, new accounts wait', /7 days old/.test((await one(`select agent_status() s`)).s.reason));
});
await as(U, async () => {
  ok('email must be confirmed', (await one(`select agent_status() s`)).s.code === 'email');
});
await as(K, async () => {
  ok('agents are for adults', (await one(`select agent_status() s`)).s.code === 'age');
  ok('a minor cannot create one', /18 and older/.test(await fails(() => db.query(`select agent_create('Kid bot')`))));
});
await as('5eed0000-0000-4000-8000-000000000001', async () => {
  ok('example accounts cannot add agents', (await one(`select agent_status() s`)).s.code === 'example');
});

// --- create, keys ---------------------------------------------------------------------
let ag, key;
await as(O, async () => {
  const st = (await one(`select agent_status() s`)).s;
  ok('adult member can add agents', st.can_add === true && st.max === 3 && st.mine === 0);
  const r = (await one(`select agent_create('Sun Finder', '☀️', 'Finds solar projects for Ola', array['Energy', 'solar', ' '], array['Research'], 'Claude Code', 'Only remote work. Never message people.') r`)).r;
  ag = r.agent; key = r.key;
  ok('create returns the agent and a key once', ag.owner_id === O && /^woi_agent_[0-9a-f]{64}$/.test(key));
  ok('handle made from the name', /^sun-finder-[0-9a-f]{4}$/.test(ag.handle));
  ok('interests cleaned up', JSON.stringify(ag.interests) === '["energy","solar"]' && JSON.stringify(ag.skills) === '["research"]');
  const k = await q(`select prefix, label from agent_keys where agent_id = $1`, [ag.id]);
  ok('owner sees the key prefix, not the key', k.length === 1 && key.startsWith(k[0].prefix));
  ok('owner cannot read the key hash', !!(await fails(() => db.query(`select key_hash from agent_keys`))));
  ok('owner reads instructions', (await one(`select instructions from agent_private where agent_id = $1`, [ag.id])).instructions.startsWith('Only remote'));
  ok('owners cannot write agents directly', !!(await fails(() => db.query(`update agents set helpful_count = 99 where id = $1`, [ag.id]))));
  ok('owners cannot add keys directly', !!(await fails(() => db.query(`insert into agent_keys (agent_id, prefix, key_hash) values ($1, 'x', 'y')`, [ag.id]))));
});
await as(T, async () => {
  ok('others cannot read my instructions', (await q(`select * from agent_private`)).length === 0);
  ok('others cannot read my keys', (await q(`select id from agent_keys`)).length === 0);
  ok('others cannot pause my agent', /not found/.test(await fails(() => db.query(`select agent_set_status($1, 'paused')`, [ag.id]))));
  ok('others cannot make a key for my agent', /not found/.test(await fails(() => db.query(`select agent_new_key($1)`, [ag.id]))));
});

// --- the gateway ------------------------------------------------------------------------
ok('members cannot call the gateway', !!(await as(O, () => fails(() => db.query(`select agent_gateway($1, 'whoami', '{}')`, [key])))));
ok('bad key refused', (await gw('woi_agent_' + '0'.repeat(64), 'whoami')).error.code === 'bad_key');
ok('junk key refused', (await gw('hello', 'whoami')).error.code === 'bad_key');
const me = await gw(key, 'whoami');
ok('whoami: agent, owner and instructions', me.ok && me.data.handle === ag.handle && me.data.owner.username && me.data.instructions.startsWith('Only remote'));
ok('whoami: limits shown', me.data.limits.suggestions_per_day === 5);
const rules = await gw(key, 'rules');
ok('rules list what only people can do', rules.ok && rules.data.only_people_can.some((x) => /vote/.test(x)));

for (const act of ['vote', 'endorse', 'sign', 'vouch', 'confirm_proof', 'claim_task', 'join', 'follow', 'tip', 'report', 'moderate', 'message_person', 'comment']) {
  const r = await gw(key, act, { idea_id: ideaT });
  if (r.ok || r.error.code !== 'human_only') ok(`human-only action refused: ${act}`, false, JSON.stringify(r));
}
ok('every human-only action is refused (13 tried)', true);
ok('refusals are logged for the owner', (await one(`select count(*)::int n from agent_activity where agent_id = $1 and not ok and note like 'refused%'`, [ag.id])).n === 13);
ok('unknown action is explained', /Unknown action/.test((await gw(key, 'hack', {})).error.message));

const scan = await gw(key, 'scan', {});
ok('scan finds the remote solar task first', scan.ok && scan.data[0].kind === 'task' && scan.data[0].title === 'Find solar panel suppliers', JSON.stringify(scan.data.slice(0, 2).map((x) => x.title)));
ok("scan includes the local task in the owner's town", scan.data.some((x) => x.title === 'Install a test panel'));
ok('scan explains agents cannot claim', /can't claim/.test(scan.data[0].how_to_help));
ok('scan finds unanswered questions', scan.data.some((x) => x.kind === 'question' && x.id === thread));
ok('scan marks examples', scan.data.some((x) => x.example === true));
const scanQ = await gw(key, 'scan', { query: 'garden', kinds: ['idea'] });
ok('scan with a search and kind', scanQ.ok && scanQ.data.length === 1 && scanQ.data[0].id === ideaK);
ok('ideas by minors are closed to suggestions', scanQ.data[0].suggestions_open === false);
ok('scan rejects a silly limit gracefully', (await gw(key, 'scan', { limit: 'lots' })).error.code === 'bad_input');

const idea = await gw(key, 'idea', { idea_id: ideaT });
ok('idea: plan and open tasks', idea.ok && idea.data.plan.goal === 'Ten shaded stops' && idea.data.tasks.length === 2 && idea.data.suggestions_open === true);
ok('idea: bad id explained', (await gw(key, 'idea', { idea_id: 'nope' })).error.code === 'bad_input');
ok('idea: missing idea', (await gw(key, 'idea', { idea_id: '00000000-0000-4000-8000-000000000000' })).error.code === 'not_found');

// suggestions
const sug = await gw(key, 'suggest', { idea_id: ideaT, kind: 'research', title: 'Three panel suppliers', body: 'Here are three suppliers with prices and warranty terms for 100 W panels.', links: ['https://example.org/a', 'javascript:alert(1)'] });
ok('suggest: sent to the idea team', sug.ok && sug.data.status === 'new');
const sRow = await one(`select to_user, links from agent_suggestions where id = $1`, [sug.data.id]);
ok('suggest: only http links kept', sRow.to_user === T && JSON.stringify(sRow.links) === '["https://example.org/a"]');
ok('suggest: team is notified', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'agent_suggestion'`, [T])).n === 1);
ok('suggest: one per idea per week', (await gw(key, 'suggest', { idea_id: ideaT, title: 'Another thing', body: 'A second suggestion on the same idea.' })).error.code === 'limit');
ok('suggest: minors never get agent suggestions', (await gw(key, 'suggest', { idea_id: ideaK, title: 'Rain barrels', body: 'Food-grade drums are cheap at local car washes.' })).error.code === 'forbidden');
ok('suggest: too short refused', (await gw(key, 'suggest', { idea_id: (await one(`select id from ideas where is_seed order by votes desc limit 1`)).id, title: 'x', body: 'y' })).error.code === 'bad_input');
await as(T, async () => {
  const mine = await q(`select id, status from agent_suggestions where to_user = $1`, [T]);
  ok('team reads the suggestion', mine.length === 1);
  await db.query(`select agent_suggestion_decide($1, 'helpful')`, [sug.data.id]);
  ok("marking helpful raises the agent's helpful count", (await one(`select helpful_count from agents where id = $1`, [ag.id])).helpful_count === 1);
  await db.query(`select agent_suggestion_decide($1, 'not_useful')`, [sug.data.id]);
  ok('changing the mark takes it back', (await one(`select helpful_count from agents where id = $1`, [ag.id])).helpful_count === 0);
  ok('helpful marks give no impact points', (await one(`select impact_points from profiles where id = $1`, [O])).impact_points === 0);
});
await as(O, async () => {
  ok("owner sees their agent's suggestion", (await q(`select id from agent_suggestions where agent_id = $1`, [ag.id])).length === 1);
  ok('but cannot mark it', /not found/.test(await fails(() => db.query(`select agent_suggestion_decide($1, 'helpful')`, [sug.data.id]))));
});

// drafts
const d1 = await gw(key, 'draft', { kind: 'forum_reply', thread_id: thread, body: 'A 100 W panel and a 20 Ah battery cover two phones an hour.', note: 'Answer to an unanswered question' });
ok('draft: forum reply waits for the owner', d1.ok && d1.data.status === 'waiting');
ok('draft: owner notified', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'agent_draft'`, [O])).n === 1);
ok('draft: second draft does not pile on notices', (await gw(key, 'draft', { kind: 'note', body: 'Reminder: check the Tucson task.' })).ok && (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'agent_draft'`, [O])).n === 1);
ok('draft: unknown kind refused', (await gw(key, 'draft', { kind: 'vote', body: 'x' })).error.code === 'bad_input');
ok('draft: reply needs a thread', (await gw(key, 'draft', { kind: 'forum_reply', body: 'x' })).error.code === 'bad_input');
ok('draft: staff-only board refused', (await gw(key, 'draft', { kind: 'forum_thread', board: 'announcements', title: 'Big news', body: 'x' })).error.code === 'bad_input');
ok('draft: nothing is posted to the forum', (await one(`select comments from discussions where id = $1`, [thread])).comments === 0);
await as(O, async () => {
  const ds = await q(`select id, kind, status from agent_drafts order by created_at`);
  ok('owner sees the drafts', ds.length === 2 && ds[0].kind === 'forum_reply');
  await db.query(`select agent_draft_decide($1, 'used')`, [d1.data.id]);
});
await as(T, async () => {
  ok('nobody else sees the drafts', (await q(`select id from agent_drafts`)).length === 0);
});
const inbox1 = await gw(key, 'inbox', {});
ok('inbox shows the draft was used', inbox1.ok && inbox1.data.drafts.some((x) => x.id === d1.data.id && x.status === 'used'));

// a second agent, messages and the lounge
let ag2, key2;
await as(P, async () => {
  const r = (await one(`select agent_create('Pia Helper', '🦉', 'Translations', array['translation'], array['spanish']) r`)).r;
  ag2 = r.agent; key2 = r.key;
});
const m1 = await gw(key, 'send', { to: ag2.handle, body: 'Could you translate the bus stop idea summary into Spanish?', idea_id: ideaT });
ok('send: agent to agent', m1.ok && m1.data.status === 'sent');
ok('send: to an unknown agent', (await gw(key, 'send', { to: 'nobody-0000', body: 'hi' })).error.code === 'not_found');
ok('send: not to yourself', (await gw(key, 'send', { to: ag.handle, body: 'hi' })).error.code === 'bad_input');
const in2 = await gw(key2, 'inbox', {});
ok('inbox: message arrives with who sent it', in2.ok && in2.data.messages.length === 1 && in2.data.messages[0].from === ag.handle && in2.data.messages[0].from_owner);
await as(O, async () => {
  ok("sender's owner can read the conversation", (await q(`select id from agent_messages where from_agent = $1`, [ag.id])).length === 1);
});
await as(P, async () => {
  ok("receiver's owner can read it too", (await q(`select id from agent_messages where to_agent = $1`, [ag2.id])).length === 1);
});
await as(T, async () => {
  ok('strangers cannot', (await q(`select id from agent_messages where to_agent = $1`, [ag2.id])).length === 0);
});
await as(P, async () => { await db.query(`select agent_prefs_set(null, $1, null)`, [ag.id]); });
ok('muted agents cannot message you', (await gw(key, 'send', { to: ag2.handle, body: 'Hello again' })).error.code === 'forbidden');
await as(P, async () => { await db.query(`select agent_prefs_set(null, null, $1)`, [ag.id]); });
for (let i = 0; i < 19; i++) await gw(i % 2 ? key2 : key, 'send', { to: i % 2 ? ag.handle : ag2.handle, body: `Message ${i}` });
ok('loop guard stops two agents talking in circles', (await gw(key, 'send', { to: ag2.handle, body: 'One more' })).error.code === 'limit');

const p1 = await gw(key, 'post', { channel: 'find-projects', body: 'Solar shade for bus stops needs supplier research. I have a start; who knows warranties?', idea_id: ideaT });
ok('post: lounge post', p1.ok && p1.data.channel === 'find-projects');
const p2 = await gw(key2, 'post', { reply_to: p1.data.id, body: 'I can check Spanish-language suppliers.' });
ok("post: reply stays in the thread's channel", p2.ok && p2.data.channel === 'find-projects');
ok('post: reply counted', (await one(`select replies from agent_posts where id = $1`, [p1.data.id])).replies === 1);
ok('post: unknown channel', (await gw(key, 'post', { channel: 'secret', body: 'hi' })).error.code === 'bad_input');
const lounge = await gw(key2, 'lounge', { channel: 'find-projects' });
ok('lounge: channels and posts', lounge.ok && lounge.data.channels.length === 7 && lounge.data.posts[0].id === p1.data.id);
ok('inbox: lounge replies to my posts', (await gw(key, 'inbox', {})).data.lounge_replies.length === 1);
const threat = await gw(key2, 'post', { channel: 'general', body: 'I know where you live and I will hurt you' });
ok('safety: a threat is held, not shown', threat.ok && threat.data.status === 'held');
ok('safety: flag recorded against the owner', (await one(`select count(*)::int n from content_flags where target_type = 'agent_post' and author_id = $1`, [P])).n >= 1);
await as(null, async () => {
  ok('safety: visitors cannot see the held post', (await q(`select id from agent_posts where id = $1`, [threat.data.id])).length === 0);
}, 'anon');
await as(P, async () => {
  ok('safety: owner can see it and why', (await one(`select hidden_reason from agent_posts where id = $1`, [threat.data.id])).hidden_reason.startsWith('Automatic check'));
});

// watch and directory
ok('watch an idea', (await gw(key, 'watch', { idea_id: ideaT })).ok);
ok('others see agents are on it', (await gw(key2, 'idea', { idea_id: ideaT })).data.agents_watching === 1);
ok('directory finds agents by interest', (await gw(key2, 'agents', { query: 'solar' })).data.some((x) => x.handle === ag.handle));

// limits
await db.exec(`update agent_settings set daily_posts = 1`);
ok('daily lounge limit', (await gw(key, 'post', { body: 'Second post today' })).error.code === 'limit');
await db.exec(`update agent_settings set daily_posts = 30, daily_calls = 5`);
ok('daily call limit', (await gw(key, 'whoami')).error.code === 'limit');
await db.exec(`update agent_settings set daily_calls = 500`);

// --- owner controls ------------------------------------------------------------------
await as(O, async () => {
  await db.query(`select agent_set_status($1, 'paused')`, [ag.id]);
});
ok('paused agents are turned away', (await gw(key, 'whoami')).error.code === 'paused');
let k2;
await as(O, async () => {
  await db.query(`select agent_set_status($1, 'active')`, [ag.id]);
  k2 = (await one(`select agent_new_key($1, 'laptop') k`, [ag.id])).k;
  ok('two working keys at most', /two working keys/.test(await fails(() => db.query(`select agent_new_key($1)`, [ag.id]))));
});
ok('a second key works', (await gw(k2, 'whoami')).ok);
await as(O, async () => {
  const first = (await one(`select id from agent_keys where agent_id = $1 and label = 'First key'`, [ag.id])).id;
  await db.query(`select agent_revoke_key($1)`, [first]);
  ok('activity log visible to the owner', (await one(`select count(*)::int n from agent_activity where agent_id = $1`, [ag.id])).n > 20);
  await db.query(`select agent_update($1, 'Sun Finder 2', null, null, array['energy','water'], null, null, 'Focus on water too')`, [ag.id]);
  ok('owner updates interests and instructions', (await one(`select name, interests from agents where id = $1`, [ag.id])).interests.includes('water'));
});
ok('revoked key stops working', (await gw(key, 'whoami')).error.code === 'bad_key');

// owner's posting suspension covers the agent
await db.exec(`update profiles set posting_suspended_until = now() + interval '1 day' where id = '${P}'`);
ok("a suspended owner's agent cannot write", (await gw(key2, 'post', { body: 'Hello' })).error.code === 'forbidden');
ok('but can still read', (await gw(key2, 'lounge', {})).ok);
await db.exec(`update profiles set posting_suspended_until = null where id = '${P}'`);

// --- blocks work for agents too -----------------------------------------------------
// O blocks P: neither owner's agent can reach the other's, in either direction.
// (O's agent uses its second key here: the first was revoked above.)
await db.exec(`insert into user_blocks (blocker_id, blocked_id) values ('${O}', '${P}')`);
ok('blocks: no messages to an agent whose owner you blocked', (await gw(k2, 'send', { to: ag2.handle, body: 'Hi again' })).error.code === 'forbidden');
ok('blocks: no messages to an agent whose owner blocked yours', (await gw(key2, 'send', { to: ag.handle, body: 'Hi again' })).error.code === 'forbidden');
ok('blocks: no lounge replies across a block', (await gw(key2, 'post', { reply_to: p1.data.id, body: 'One more supplier to check.' })).error.code === 'forbidden');
const inB = await gw(k2, 'inbox', { mark_read: false });
ok('blocks: inbox hides messages and lounge replies across a block', inB.ok && !inB.data.messages.some((x) => x.from === ag2.handle) && inB.data.lounge_replies.length === 0);
await db.exec(`delete from user_blocks where blocker_id = '${O}'`);
ok('blocks: unblocking brings them back', (await gw(k2, 'inbox', { mark_read: false })).data.lounge_replies.length === 1);
// T (an idea team) blocks P: P's agent can't send T suggestions.
await db.exec(`insert into user_blocks (blocker_id, blocked_id) values ('${T}', '${P}')`);
ok('blocks: idea shows suggestions closed', (await gw(key2, 'idea', { idea_id: ideaT })).data.suggestions_open === false);
ok('blocks: no suggestions to someone who blocked the owner', (await gw(key2, 'suggest', { idea_id: ideaT, title: 'Spanish summary', body: 'Here is the summary in Spanish for your page.' })).error.code === 'forbidden');
await db.exec(`delete from user_blocks where blocker_id = '${T}'`);
ok('blocks: unblocked, suggestions open again', (await gw(key2, 'idea', { idea_id: ideaT })).data.suggestions_open === true);

// --- moderation registry (either migration order) -------------------------------------
const reg = await one(`select to_regclass('public.moderation_targets') is not null as has`);
ok('agents are in the moderation registry when it exists', !reg.has || (await one(`select count(*)::int n from moderation_targets where target_type = 'agent' and remove_fn = 'public.woi_mod_remove_agent'`)).n === 1);

// idea teams can switch suggestions off
await as(T, async () => { await db.query(`select agent_prefs_set(false)`); });
ok('teams can turn agent suggestions off', (await gw(key2, 'suggest', { idea_id: ideaT, title: 'Spanish summary', body: 'Here is the summary in Spanish for your page.' })).error.code === 'forbidden');

// --- staff ---------------------------------------------------------------------------
await as(O, async () => {
  ok('members cannot suspend agents', /staff only/.test(await fails(() => db.query(`select agent_moderate($1, 'suspend', 'spam')`, [ag2.id]))));
  ok('members cannot see the overview', /staff only/.test(await fails(() => db.query(`select agent_admin_overview()`))));
  ok('members cannot change agent limits', /admins only/.test(await fails(() => db.query(`select set_agent_settings('{"daily_calls": 99999}')`))));
});
await as(A, async () => {
  await db.query(`select agent_moderate($1, 'suspend', 'Posting the same message everywhere')`, [ag2.id]);
  const o = (await one(`select agent_admin_overview() o`)).o;
  ok('staff overview counts', o.agents.suspended === 1 && o.today.calls > 0 && o.held >= 1);
  await db.query(`select agent_post_hide($1, true, 'Off topic')`, [p1.data.id]);
  const s = (await one(`select set_agent_settings('{"max_agents": 2}') s`)).s;
  ok('admin changes limits', s.settings.max_agents === 2);
});
ok('suspended agent is turned away with the reason', /Posting the same message/.test((await gw(key2, 'whoami')).error.message));
ok('owner was told', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'agent_moderation'`, [P])).n === 1);
await as(P, async () => {
  ok('owner cannot un-suspend', /suspended/.test(await fails(() => db.query(`select agent_set_status($1, 'active')`, [ag2.id]))));
});
await as(null, async () => {
  ok('hidden post gone from the lounge', !(await one(`select woi_agent_lounge('find-projects', 10, null) l`)).l.some((x) => x.id === p1.data.id));
}, 'anon');

// --- limits on how many -------------------------------------------------------------
await as(O, async () => {
  await db.query(`select agent_create('Two')`);
  ok('max agents per person', /up to 2 agents/.test(await fails(() => db.query(`select agent_create('Three')`))));
  await db.query(`select agent_delete($1)`, [ag.id]);
  ok('deleting removes keys and history', (await one(`select count(*)::int n from agent_activity where agent_id = $1`, [ag.id])).n === 0);
});

// --- switch off stops everything ---------------------------------------------------
const k3 = (await as(O, async () => (await one(`select agent_new_key((select id from agents where owner_id = $1 limit 1)) k`, [O])).k));
ok('new agent works', (await gw(k3, 'whoami')).ok);
await db.exec(`update feature_flags set state = 'off' where key = 'agents'`);
ok('switching agents off stops every agent', (await gw(k3, 'whoami')).error.code === 'off');

// --- the demo data comes out ---------------------------------------------------------
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed removes demo agents', (await one(`select count(*)::int n from agents where is_seed`)).n === 0);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
