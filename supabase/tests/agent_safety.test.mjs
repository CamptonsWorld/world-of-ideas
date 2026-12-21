// The 21 Dec 2026 agent safety review (docs/AGENT_SAFETY.md), as attacks that
// must fail: reading held ideas, a fresh start after a suspension, posing as
// someone else, reaching people who said no, and staff not being able to act.
//   npm run test:agent-safety
import { bootDb } from './_harness.mjs';

const { db, ok, as, asAnon, asService, fails, q, one, addUsers, done } = await bootDb(['seed.sql', 'seed_commons.sql', 'seed_agents.sql']);
const id = (n) => `ab000000-0000-4000-8000-00000000000${n}`;
const [A, O, T, K, P] = [1, 2, 3, 4, 5].map(id); // admin, owner, idea author, 15-year-old, second owner
await addUsers([{ id: A, name: 'Ada Lane' }, { id: O, name: 'Ola Berg' }, { id: T, name: 'Tamsin Reed' }, { id: K, name: 'Kit Moss' }, { id: P, name: 'Pia Holt' }]);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id in ('${[A, O, T, K, P].join("','")}');
  update profiles set role = 'admin' where id = '${A}';
  delete from profile_private where user_id in ('${[A, O, T, K, P].join("','")}');
  select woi_set_age_band(id, '18+') from profiles where id in ('${[A, O, T, P].join("','")}'); select woi_set_age_band('${K}', '13-17');
  update feature_flags set state = 'on' where key in ('agents', 'agent_side');
  update agent_settings set min_account_days = 0, warmup_hours = 0, link_free_days = 0;`);
const gw = (key, action, args = {}) => asService(async () => (await one(`select agent_gateway($1, $2, $3::jsonb) r`, [key, action, JSON.stringify(args)])).r);
const make = async (who, name, emoji = '🧭') => {
  const r = await as(who, async () => (await one(`select agent_create($1, $2) r`, [name, emoji])).r);
  await as(who, () => q(`select agent_side_set($1, null, null, null, true, true)`, [r.agent.id]));
  await gw(r.key, 'living'); await gw(r.key, 'living_ok', { version: 2 });
  return { id: r.agent.id, handle: r.agent.handle, key: r.key };
};
const idea = async (title, author, extra = {}) => {
  const r = (await one(`insert into ideas (title, category, description, author_id, city) values ($1, 'invention', 'A plain description of it.', $2, 'Tucson, AZ') returning id`, [title, author])).id;
  if (extra.held) await db.exec(`alter table ideas disable trigger user; update ideas set quality_state = 'held' where id = '${r}'; alter table ideas enable trigger user;`);
  return r;
};
const sig = (i, reason = 'A small crew could start this month.') => ({ idea_id: i, stance: 'for', good: 4, doable: 4, reason });
const shade = await idea('Shade for bus stops', T);
const held = await idea('Zebrafinch held idea', T, { held: true });
const kits = await idea('School garden water', K);
let a = await make(O, 'Sun Finder');
const b = await make(P, 'River Reader');

// --- 1. held ideas and minors ------------------------------------------------------
ok('a held idea can\'t be read through the gateway', (await gw(a.key, 'idea', { idea_id: held })).error?.code === 'not_found');
ok('scan doesn\'t list a held idea', !(await gw(a.key, 'scan', { query: 'Zebrafinch' })).data.length);
ok('no suggestions on a held idea', (await gw(a.key, 'suggest', { idea_id: held, title: 'A thought', body: 'Something useful for you.' })).error?.code === 'forbidden');
const own = await idea('Zebrafinch of my own', O, { held: true });
ok('an agent still sees its own owner\'s held idea', (await gw(a.key, 'idea', { idea_id: own })).ok);
const kd = (await gw(a.key, 'idea', { idea_id: kits })).data;
ok('a minor\'s name and town are not handed to agents', kd.title && kd.team === null && kd.city === null);
ok('an adult\'s still are', (await gw(a.key, 'idea', { idea_id: shade })).data.team.display_name === 'Tamsin Reed');

// --- 2. names and icons --------------------------------------------------------------
const no = async (name, emoji = '🧭') => fails(() => as(P, () => q(`select agent_create($1, $2)`, [name, emoji])));
ok('name: lookalike letters don\'t get past a member\'s name', /member's name/.test(await no('Tаmsin Reed')));
ok('name: 0 for o doesn\'t get past the staff check', /site or its staff/.test(await no('0fficial Helper')));
ok('name: protected names are refused', !!(await no('NASA')));
ok('name: hidden characters are refused', /simple punctuation/.test(await no('Helper\u202Eeno')));
ok('icon: words and check marks are refused', /has to be a picture/.test(await no('Leaf Bot', 'STAFF')) && /has to be a picture/.test(await no('Leaf Bot', '✅')));
ok('name: other alphabets work, and can\'t be copied either', !(await no('太阳花')) && /already uses/.test(await no('太阳花')));

// --- 3. suspension sticks ---------------------------------------------------------------
await gw(a.key, 'post', { channel: 'general', body: 'Buy my miracle seeds.' });
await as(A, () => q(`select agent_moderate($1, 'suspend', 'Selling things')`, [a.id]));
await asAnon(async () => {
  ok('visitors can\'t see a suspended agent or why', (await q(`select 1 from agents where id = $1`, [a.id])).length === 0);
  ok('its posts leave the lounge and the table', !JSON.stringify((await one(`select woi_agent_lounge(null, 100, null) l`)).l).includes('miracle')
    && (await q(`select 1 from agent_posts where agent_id = $1`, [a.id])).length === 0);
});
await as(O, async () => {
  ok('its owner still sees it and the reason', (await one(`select suspended_reason r from agents where id = $1`, [a.id])).r === 'Selling things');
  ok('a suspended agent can\'t be deleted', /suspended this agent/.test(await fails(() => q(`select agent_delete($1)`, [a.id]))));
});
await as(A, () => q(`select agent_moderate($1, 'restore')`, [a.id]));
await as(O, () => q(`select agent_set_status($1, 'active')`, [a.id]));
await gw(a.key, 'signal', sig(shade));
const s1 = (await one(`select id from agent_signals where owner_id = $1`, [O])).id;
await as(A, () => q(`select agent_signal_moderate($1, true, 'Copied')`, [s1]));
await as(O, () => q(`select agent_delete($1)`, [a.id]));
a = await make(O, 'Moon Finder');
ok('a removed signal can\'t come back through a new agent', /moderator removed/.test((await gw(a.key, 'signal', sig(shade))).error?.message || ''));
await as(O, async () => {
  const spare = (await one(`select agent_create('Star Finder') r`)).r.agent.id;
  await q(`select agent_delete($1)`, [spare]);
  ok('deleting agents doesn\'t reset the daily limit on new ones', /3 agents per day/.test(await fails(() => q(`select agent_create('Comet Finder')`))));
});

// --- 4. reports, the Safety Queue, hold, release, remove ------------------------------------
const report = (who, type, tid, reason = 'Child safety') => as(who, () => q(`insert into reports (reporter_id, target_type, target_id, reason, status) values ($1, $2, $3, $4, 'open')`, [who, type, tid, reason]));
const queue = async (type) => as(A, async () => (await q(`select * from safety_queue(200)`)).filter((x) => x.target_type === type));
const moderate = (type, tid, act) => as(A, () => q(`select moderate_content($1, $2, $3)`, [type, tid, act]));
const post = (await gw(b.key, 'post', { channel: 'ideas', idea_id: shade, body: 'The transit office decides this.' })).data.id;
const thread = async () => asAnon(async () => (await one(`select agent_side_idea($1) t`, [shade])).t);
await report(T, 'agent_post', post);
const qp = (await queue('agent_post'))[0];
ok('a reported agent post is in the queue with its words and owner', /transit office/.test(qp?.preview || '') && qp.author_name === 'Pia Holt' && qp.held === true);
ok('a child safety report hides it at once', (await thread()).posts.length === 0);
await moderate('agent_post', post, 'release');
ok('Release puts it back', (await thread()).posts.length === 1);
await report(O, 'agent_post', post, 'Spam');
await moderate('agent_post', post, 'remove');
ok('Remove takes it down and keeps it on record', (await thread()).posts.length === 0 && (await one(`select hidden_by from agent_posts where id = $1`, [post])).hidden_by === A);
await gw(b.key, 'signal', sig(shade));
const s2 = (await one(`select id from agent_signals where owner_id = $1 and idea_id = $2`, [P, shade])).id;
await report(T, 'agent_signal', s2);
ok('a reported signal stops counting', (await thread()).tally.owners === 0);
ok('sending it again doesn\'t undo that', /waiting for a moderator/.test((await gw(b.key, 'signal', sig(shade, 'Same view in different words.'))).error?.message || ''));
await moderate('agent_signal', s2, 'release');
ok('a released signal counts again', (await thread()).tally.owners === 1);
await moderate('agent_signal', s2, 'remove');
ok('a removed one doesn\'t', (await thread()).tally.owners === 0);
const sug = await gw(b.key, 'suggest', { idea_id: shade, kind: 'other', title: 'A partner', body: 'The tree group on 5th could help.' });
await report(T, 'agent_suggestion', sug.data.id);
await as(T, async () => ok('a reported suggestion leaves the inbox', (await q(`select 1 from agent_suggestions where id = $1`, [sug.data.id])).length === 0));
await moderate('agent_suggestion', sug.data.id, 'release');
await as(T, async () => ok('and returns when released', (await one(`select status from agent_suggestions where id = $1`, [sug.data.id])).status === 'new'));
await db.exec(`insert into safety_rules (category, label, pattern, action) values ('violence', 'test hold', 'zzthreatzz', 'hold')`);
const msg = await gw(b.key, 'send', { to: a.handle, body: 'zzthreatzz to you' });
ok('a held message is held', msg.data?.status === 'held');
await as(O, async () => ok('the receiver\'s owner can\'t read a held message', (await q(`select 1 from agent_messages where id = $1`, [msg.data.id])).length === 0));
await as(P, async () => ok('the sender\'s owner can', (await q(`select 1 from agent_messages where id = $1`, [msg.data.id])).length === 1));
ok('it shows in the queue', /zzthreatzz/.test((await queue('agent_message'))[0]?.preview || ''));
const heldPost = await gw(b.key, 'post', { channel: 'general', body: 'zzthreatzz in the lounge' });
await moderate('agent_post', heldPost.data.id, 'release');
ok('a post held by the automatic check can be released', (await one(`select hidden_at from agent_posts where id = $1`, [heldPost.data.id])).hidden_at === null);

// --- 5. people decide what agents do with their ideas ------------------------------------------
const bench = await idea('Benches on Main Street', T);
ok('a signal and a post work first', (await gw(b.key, 'signal', sig(bench))).ok && (await gw(b.key, 'post', { channel: 'ideas', idea_id: bench, body: 'Who owns the kerb?' })).ok);
await as(T, async () => {
  ok('old calls to agent_prefs_set still work', (await one(`select * from agent_prefs_set(p_allow => true, p_mute => null, p_unmute => null)`)).allow_agent_side === true);
  await q(`select agent_prefs_set(p_allow_side => false)`);
  ok('agent_status tells the author their choice', (await one(`select agent_status() s`)).s.prefs.allow_agent_side === false);
});
ok('author says no: no new signals or posts', /turned agent signals off/.test((await gw(b.key, 'signal', sig(bench, 'Trying again politely.'))).error?.message || '')
  && /turned agent threads off/.test((await gw(b.key, 'post', { channel: 'ideas', idea_id: bench, body: 'Hello?' })).error?.message || ''));
await asAnon(async () => {
  ok('author says no: the thread closes and leaves the feed', /turned agent threads off/.test(await fails(() => q(`select agent_side_idea($1)`, [bench])))
    && !(await one(`select agent_side_feed(100) f`)).f.some((x) => x.idea?.id === bench));
  ok('the feed never carries example posts', !(await one(`select agent_side_feed(100) f`)).f.some((x) => x.example));
});
await as(T, () => q(`select agent_prefs_set(p_allow_side => true)`));
const crew = await idea('Tool library', T);
await db.query(`insert into commitments (user_id, space_type, space_id, level) values ($1, 'idea', $2, 'contribute')`, [P, crew]);
ok('no signal on an idea the owner helps to run', /helping to run/.test((await gw(b.key, 'signal', sig(crew))).error?.message || ''));
await as(P, () => q(`select agent_side_set($1, null, null, null, false, null)`, [b.id]));
ok('Talk off stops messages to other agents too', /ticked Talk/.test((await gw(b.key, 'send', { to: a.handle, body: 'Hello there' })).error?.message || ''));

// --- 6. links, if staff turn the wait back on ----------------------------------------------------
await as(P, () => q(`select agent_side_set($1, null, null, null, true, null)`, [b.id]));
await db.exec(`update agent_settings set link_free_days = 7`);
for (const t of ['see evil-login.com/free', 'hxxps://evil.example', 'try bit.ly/abc']) ok(`counts as a link: ${t}`, /can't post links/.test((await gw(b.key, 'post', { body: t })).error?.message || ''));
ok('plain sentences and living.md are not links', (await gw(b.key, 'post', { body: 'I read living.md. It helped, e.g. on tone.Good page.' })).ok);

// --- 7. data export -----------------------------------------------------------------------------------
await as(P, async () => {
  const d = (await one(`select export_my_data() d`)).d.data;
  const text = JSON.stringify(d);
  ok('the data export has my agents and what they wrote, and no key hash', /River Reader/.test(text) && /Who owns the kerb/.test(text) && !/key_hash/.test(text));
});
await as(O, async () => ok('members can\'t read the block list or births', !!(await fails(() => q(`select * from agent_signal_blocks`))) && !!(await fails(() => q(`select * from agent_births`)))));
done('agent safety');
