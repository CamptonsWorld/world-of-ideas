// Checks missions and the globe: posting rules, bounties held in escrow, claiming,
// proof and review, points and coins, reports, upkeep, and globe pins.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:missions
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_roles.sql', 'seed_missions.sql', 'seed_missions.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (missions seed twice)');

const balanced = async () => (await one(`select count(*)::int n from (select txn_id from ledger_entries group by 1 having sum(amount) <> 0) x`)).n === 0;
const escrow = async (id) => Number((await one(`select woi_mission_escrow($1) b`, [id])).b);
const coins = async (uid) => Number((await one(`select coins from profiles where id = $1`, [uid])).coins);

// --- demo missions ---------------------------------------------------------------------
ok('demo local missions', (await one(`select count(*)::int n from missions where is_seed and not is_remote`)).n >= 15);
ok('demo beach and lakefront cleanups', (await one(`select count(*)::int n from missions where is_seed and category = 'cleanup' and (title ilike '%beach%' or title ilike '%lakefront%' or title ilike '%shoreline%')`)).n >= 3);
ok('demo remote missions', (await one(`select count(*)::int n from missions where is_seed and is_remote`)).n >= 3);
ok('all three kinds', (await one(`select count(distinct kind)::int n from missions where is_seed`)).n === 3);
ok('demo missions seeded once', (await one(`select count(*)::int n from (select idea_id, title from missions where is_seed group by 1, 2 having count(*) > 1) d`)).n === 0);
ok('demo bounties held in escrow', (await one(`select count(*)::int n from missions m where is_seed and kind = 'reward' and woi_mission_escrow(m.id) > 0`)).n >= 3);
ok('demo work credited', (await one(`select count(*)::int n from impact_events where kind = 'mission_done'`)).n >= 1);
ok('demo missions stay within slots', (await one(`select count(*)::int n from missions m where woi_mission_taken(m.id) > m.slots`)).n === 0);
ok('demo in-person events placed on the globe', (await one(`select count(*)::int n from volunteer_events where is_seed and not is_online and lat is null`)).n === 0);
ok('ledger balanced after seeding', await balanced());

await asAnon(async () => {
  const pins = await q(`select * from globe_pins()`);
  ok('globe has idea pins', pins.some((p) => p.pin_type === 'idea'));
  ok('globe has event pins', pins.some((p) => p.pin_type === 'event'));
  ok('globe has mission pins', pins.some((p) => p.pin_type === 'mission'));
  ok('mission pins show the reward', pins.filter((p) => p.pin_type === 'mission').every((p) => p.reward));
  ok('event and mission pins are rounded to about 1 km', pins.filter((p) => p.pin_type !== 'idea')
    .every((p) => Math.abs(p.lat * 100 - Math.round(p.lat * 100)) < 1e-6 && Math.abs(p.lng * 100 - Math.round(p.lng * 100)) < 1e-6));
  ok('filter pins by type', (await q(`select * from globe_pins(array['mission'])`)).every((p) => p.pin_type === 'mission'));
  ok('anyone can browse missions', (await q(`select * from list_missions('open')`)).length >= 15);
  ok('filter by kind', (await q(`select * from list_missions('open', 'reward')`)).every((m) => m.kind === 'reward'));
  ok('filter remote', (await q(`select * from list_missions('open', null, null, true)`)).every((m) => m.is_remote));
  ok('visitors see no claims or flags', (await q(`select * from list_missions('open')`)).every((m) => m.scan_flags.length === 0 && !m.can_manage && m.my_status === null));
  ok('visitors cannot read claims', !!(await fails(() => db.query(`select * from mission_claims`))));
  ok('visitors cannot read event addresses through pins', !Object.keys((await q(`select * from globe_pins(array['event'])`))[0] || {}).includes('address'));
});

// --- people --------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // adult poster with Helper Trust
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // adult newcomer (no Trust)
const C = 'cccccccc-0000-4000-8000-000000000003'; // adult doer
const D = 'dddddddd-0000-4000-8000-000000000004'; // adult doer
const E = 'eeeeeeee-0000-4000-8000-000000000005'; // adult doer
const M = '99999999-0000-4000-8000-000000000009'; // moderator
const N = '66666666-0000-4000-8000-000000000006'; // no age band yet
const T = '77777777-0000-4000-8000-000000000007'; // teen
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bo","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Di","age_band":"18+"}'),
  ('${E}', 'e@test.dev', '{"display_name":"Ed","age_band":"18+"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Mo","age_band":"18+"}'),
  ('${N}', 'n@test.dev', '{"display_name":"Nell"}'),
  ('${T}', 't@test.dev', '{"display_name":"Tee","age_band":"13-17"}');`);
await db.exec(`update profiles set role = 'moderator' where id = '${M}'`);
await db.exec(`select woi_award_impact('${A}', 'adjustment', 60, 'test', gen_random_uuid())`);
const notes = async (uid, type) => (await one(`select count(*)::int n from notifications where user_id = $1 and type = $2`, [uid, type])).n;

const post = (who, o = {}) => as(who, () => one(
  `select * from create_mission($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
  [o.title || 'Beach cleanup', o.description ?? 'Fill a bag on the tide line.', o.kind || 'volunteer', o.category || 'cleanup',
   o.effort || 'hour', o.remote ?? false, o.city === undefined ? 'Galveston, TX' : o.city, o.place ?? 'Public beach, east access',
   o.lat === undefined ? 29.301234 : o.lat, o.lng === undefined ? -94.797654 : o.lng, o.slots || 2,
   o.deadline || new Date(Date.now() + 7 * 864e5).toISOString(), o.proof ?? 'A photo of your bag.',
   o.reward ?? null, o.pay ?? null, o.currency ?? null, o.payNote ?? null, o.idea ?? null, o.group ?? null, o.event ?? null]));

// --- posting rules -----------------------------------------------------------------------
ok('in-person missions need Helper Trust', /Helper Trust/.test(await fails(() => post(B))));
ok('teens cannot post in-person missions', /adults/.test(await fails(() => post(T))));
ok('in-person missions need a place on the map', /map/.test(await fails(() => post(A, { lat: null, lng: null }))));
ok('in-person missions need a city', /city/.test(await fails(() => post(A, { city: null }))));
ok('deadlines must be ahead', /deadline/.test(await fails(() => post(A, { deadline: new Date(Date.now() - 864e5).toISOString() }))));
ok('deadlines max 180 days', /180 days/.test(await fails(() => post(A, { deadline: new Date(Date.now() + 200 * 864e5).toISOString() }))));
const vol = await post(A);
ok('post a volunteer mission', vol.status === 'open' && vol.kind === 'volunteer');
ok('public spot is rounded to about 1 km', vol.lat === 29.3 && vol.lng === -94.8);
const remote = await post(B, { title: 'Translate the summary', remote: true, city: null, lat: null, lng: null, place: null, category: 'translate' });
ok('newcomers post remote missions', remote.status === 'open' && remote.is_remote);
ok('reward missions need an amount', /how many coins/.test(await fails(() => post(A, { kind: 'reward' }))));
ok('bounties need the coins', /you need 500 coins/.test(await fails(() => post(A, { kind: 'reward', reward: 250, slots: 2 }))));
const startA = await coins(A);
const rew = await post(A, { kind: 'reward', title: 'Map shady bus stops', category: 'research', reward: 20, slots: 3 });
ok('reward mission posted', rew.status === 'open' && Number(rew.reward_coins) === 20);
ok('the whole bounty is set aside', (await escrow(rew.id)) === 60 && (await coins(A)) === startA - 60);
ok('ledger balanced', await balanced());
ok('paid missions need Builder Trust or a verified identity', /Builder Trust/.test(await fails(() => post(A, { kind: 'paid', pay: 100, currency: 'USD' }))));
await db.exec(`update profiles set is_verified = true, verified_type = 'person', verified_name = 'Alice' where id = '${A}'`);
ok('paid missions show their pay', /show their pay/.test(await fails(() => post(A, { kind: 'paid' }))));
ok('paid missions refused while roles_paid is off', /open later/.test(await fails(() => post(A, { kind: 'paid', title: 'Photograph rooftops', category: 'research', pay: 150, currency: 'usd', payNote: 'Paid on delivery by bank transfer.' }))));
await db.exec(`update feature_flags set state = 'on' where key = 'roles_paid'`);
const paid = await post(A, { kind: 'paid', title: 'Photograph rooftops', category: 'research', pay: 150, currency: 'usd', payNote: 'Paid on delivery by bank transfer.' });
ok('a first paid mission waits for a moderator', paid.status === 'review' && paid.pay_currency === 'USD');
await asAnon(async () => {
  ok('missions in review are hidden', (await q(`select id from list_missions('open')`)).every((m) => m.id !== paid.id));
  ok('and off the globe', (await q(`select id from globe_pins()`)).every((p) => p.id !== paid.id));
});
await as(M, async () => {
  ok('moderators see the queue', (await q(`select id from list_missions('review')`)).some((m) => m.id === paid.id));
  ok('removing needs a reason', /say why/.test(await fails(() => db.query(`select review_mission($1, false)`, [paid.id]))));
  ok('moderator approves', (await one(`select (review_mission($1, true)).status s`, [paid.id])).s === 'open');
});
ok('poster told it is live', (await notes(A, 'mission_approved')) === 1);
const scam = await post(A, { title: 'Easy cleanup', description: 'Pay a $20 registration fee and message me on WhatsApp.' });
ok('flagged missions wait for a moderator', scam.status === 'review' && scam.scan_flags.includes('asks_for_money') && scam.scan_flags.includes('off_site_contact'));
await as(E, async () => {
  ok('cannot write missions directly', !!(await fails(() => db.query(`insert into missions (creator_id, title, is_remote) values ($1, 'x', true)`, [E]))));
  ok('cannot write claims directly', !!(await fails(() => db.query(`insert into mission_claims (mission_id, user_id) values ($1, $2)`, [vol.id, E]))));
  ok('cannot move bounty coins', !!(await fails(() => db.query(`select woi_transfer($1, 'user:${E}', 60, 'x')`, ['mission:' + rew.id]))));
});
let ideaId;
await as(A, async () => {
  await db.query(`insert into ideas (title, category, author_id) values ('Clean the bay', 'ecology', $1)`, [A]);
  ideaId = (await one(`select id from ideas where title = 'Clean the bay'`)).id;
});
ok('strangers cannot post missions for an idea', /stewards/.test(await fails(() => post(C, { remote: true, city: null, lat: null, lng: null, idea: ideaId }))));

// --- claiming ------------------------------------------------------------------------------
const claim = (who, id) => as(who, () => one(`select * from claim_mission($1)`, [id]));
ok('posters cannot take their own mission', /you posted/.test(await fails(() => claim(A, vol.id))));
ok('teens cannot take in-person missions', /adults/.test(await fails(() => claim(T, vol.id))));
ok('in-person missions ask for an age first', /confirm your age/.test(await fails(() => claim(N, vol.id))));
ok('teens can take remote missions', (await claim(T, remote.id)).status === 'claimed');
ok('teens cannot take paid missions', /adults/.test(await fails(() => claim(T, paid.id))));
const cC = await claim(C, vol.id);
ok('take a mission', cC.status === 'claimed');
ok('taking twice is harmless', (await claim(C, vol.id)).id === cC.id);
ok('poster told', (await notes(A, 'mission_claimed')) === 1);
await claim(D, vol.id);
ok('a full mission is marked full', (await one(`select status from missions where id = $1`, [vol.id])).status === 'full');
ok('no spots left', /isn't taking people/.test(await fails(() => claim(E, vol.id))));
await as(D, async () => { await db.query(`select drop_mission($1)`, [vol.id]); });
ok('dropping frees the spot', (await one(`select status from missions where id = $1`, [vol.id])).status === 'open');
await db.exec(`insert into user_blocks (blocker_id, blocked_id) values ('${A}', '${E}')`);
ok('blocked people cannot take missions', /can't take/.test(await fails(() => claim(E, vol.id))));
await db.exec(`delete from user_blocks where blocker_id = '${A}' and blocked_id = '${E}'`);

// --- proof and review ------------------------------------------------------------------------
const submit = (who, id, url, note) => as(who, () => one(`select * from submit_mission_proof($1, $2, $3)`, [id, url, note]));
ok('proof needs something', /photo link or a note/.test(await fails(() => submit(C, vol.id, '', ' '))));
ok('proof links are https', /https/.test(await fails(() => submit(C, vol.id, 'javascript:alert(1)', null))));
ok('only people who took it send proof', /take the mission first/.test(await fails(() => submit(E, vol.id, null, 'did it'))));
ok('send proof', (await submit(C, vol.id, 'https://example.org/bag.jpg', 'Two bags, 140 items.')).status === 'submitted');
ok('poster told about proof', (await notes(A, 'mission_proof')) === 1);
await as(C, async () => {
  ok('doers see their status', (await one(`select my_status from list_missions('doing') where id = $1`, [vol.id])).my_status === 'submitted');
  ok('doers cannot read the claim list', (await q(`select * from list_mission_claims($1)`, [vol.id])).length === 0);
  ok('nobody confirms their own work', /only the poster|your own/.test(await fails(() => db.query(`select review_mission_claim($1, 'approve')`, [cC.id]))));
});
const pointsBefore = (await one(`select impact_points from profiles where id = $1`, [C])).impact_points;
await as(A, async () => {
  const list = await q(`select * from list_mission_claims($1)`, [vol.id]);
  ok('poster sees proof with Trust', list.length >= 1 && list[0].proof_url === 'https://example.org/bag.jpg' && typeof list[0].trust === 'number');
  ok('asking for changes needs a note', /say what's missing/.test(await fails(() => db.query(`select review_mission_claim($1, 'changes')`, [cC.id]))));
  ok('ask for changes', (await one(`select (review_mission_claim($1, 'changes', 'Add a photo of the bags please')).status s`, [cC.id])).s === 'claimed');
});
ok('doer told what is missing', (await notes(C, 'mission_changes')) === 1);
await submit(C, vol.id, 'https://example.org/bags.jpg', 'Photo added.');
await as(A, async () => {
  ok('approve', (await one(`select (review_mission_claim($1, 'approve')).status s`, [cC.id])).s === 'approved');
  ok('only once', /no proof waiting/.test(await fails(() => db.query(`select review_mission_claim($1, 'approve')`, [cC.id]))));
});
ok('volunteer missions pay points by effort', (await one(`select impact_points from profiles where id = $1`, [C])).impact_points === pointsBefore + 10);
ok('doer told', (await notes(C, 'mission_approved_work')) === 1);

// Reward: each approved doer is paid from escrow; the rest goes back at the end.
const cRew = await claim(C, rew.id); const dRew = await claim(D, rew.id); const eRew = await claim(E, rew.id);
await submit(C, rew.id, null, 'Mapped route 12.'); await submit(D, rew.id, null, 'Mapped route 40.');
const cBefore = await coins(C);
await as(A, async () => {
  await db.query(`select review_mission_claim($1, 'approve')`, [cRew.id]);
  await db.query(`select review_mission_claim($1, 'reject', 'This route was already mapped')`, [dRew.id]);
});
ok('reward paid in coins', (await coins(C)) === cBefore + 20 && (await escrow(rew.id)) === 40);
ok('no points for coin rewards', (await one(`select count(*)::int n from impact_events where source_id = $1`, [cRew.id])).n === 0);
ok('rejected doers told why', (await notes(D, 'mission_rejected')) === 1);
ok('rejected doers cannot take it again', /turned down/.test(await fails(() => claim(D, rew.id))));
await submit(E, rew.id, null, 'Route 7 done.');
const aBefore = await coins(A);
await as(A, async () => {
  ok('cancel keeps waiting proofs', (await one(`select (cancel_mission($1, 'Plans changed')).status s`, [rew.id])).s === 'cancelled');
});
ok('unused bounty goes back, minus what a waiting proof needs', (await escrow(rew.id)) === 20 && (await coins(A)) === aBefore + 20);
await as(A, async () => { await db.query(`select review_mission_claim($1, 'approve')`, [eRew.id]); });
ok('waiting proof paid after cancel', (await escrow(rew.id)) === 0);
ok('ledger balanced after rewards', await balanced());

// Paid: money moves off the site; no points.
const cPaid = await claim(C, paid.id);
await submit(C, paid.id, 'https://example.org/album', null);
const pBefore = (await one(`select impact_points from profiles where id = $1`, [C])).impact_points;
await as(A, async () => { await db.query(`select review_mission_claim($1, 'approve')`, [cPaid.id]); });
ok('paid missions pay money, not points', (await one(`select impact_points from profiles where id = $1`, [C])).impact_points === pBefore);
ok('paid doers told to settle with the poster', (await one(`select message from notifications where user_id = $1 and type = 'mission_approved_work' order by created_at desc limit 1`, [C])).message.includes('Settle the pay'));

// --- reports pause a mission -----------------------------------------------------------------
const report = (who, id) => as(who, () => db.query(`select report_mission($1, 'Looks unsafe')`, [id]));
await report(C, vol.id); await report(D, vol.id); await report(E, vol.id);
ok('brand-new accounts cannot pause a mission', (await one(`select status from missions where id = $1`, [vol.id])).status === 'open');
await db.exec(`update profiles set created_at = now() - interval '10 days' where id in ('${C}', '${D}', '${E}')`);
await report(C, vol.id); // already reported: no new row
await report(B, vol.id);
ok('three established reporters pause it', (await one(`select status from missions where id = $1`, [vol.id])).status === 'review');
ok('poster told it is paused', (await notes(A, 'mission_paused')) === 1);
await as(M, async () => { await db.query(`select review_mission($1, true, 'Checked with the poster')`, [vol.id]); });
ok('reports closed on review', (await one(`select count(*)::int n from reports where target_type = 'mission' and target_id = $1 and status = 'open'`, [vol.id])).n === 0);

// --- upkeep ----------------------------------------------------------------------------------
const rew2 = await post(A, { kind: 'reward', title: 'Count benches', category: 'research', reward: 10, slots: 2 });
const late = await claim(C, rew2.id);
await db.exec(`update missions set deadline = now() - interval '1 hour' where id = '${rew2.id}'`);
await as(C, async () => { ok('staff only', /staff/.test(await fails(() => db.query(`select run_mission_housekeeping()`)))); });
const aBefore2 = await coins(A);
const hk = await as(M, () => one(`select run_mission_housekeeping() r`));
ok('housekeeping expires late missions', hk.r.missions_expired >= 1 && (await one(`select status from missions where id = $1`, [rew2.id])).status === 'expired');
ok('claims with no proof are let go', (await one(`select status from mission_claims where id = $1`, [late.id])).status === 'expired');
ok('unused bounty refunded', (await coins(A)) === aBefore2 + 20 && (await escrow(rew2.id)) === 0);
ok('housekeeping is safe to repeat', (await as(M, () => one(`select run_mission_housekeeping() r`))).r.coins_refunded === 0);
ok('ledger balanced at the end', await balanced());

// --- event pins --------------------------------------------------------------------------------
const ev = await one(`select id, organizer_id from volunteer_events where is_seed and not is_online limit 1`);
await as(C, async () => { ok('only organizers place events', /only the organizer/.test(await fails(() => db.query(`select set_event_location($1, 1, 2)`, [ev.id])))); });
await as(ev.organizer_id, async () => { await db.query(`select set_event_location($1, 40.712776, -74.005974)`, [ev.id]); });
ok('event pins are rounded', (await one(`select lat, lng from volunteer_events where id = $1`, [ev.id])).lat === 40.71);

await as(A, async () => {
  ok('poster sees their missions', (await q(`select id from list_missions('mine')`)).some((m) => m.id === vol.id));
  ok('one mission by id', (await q(`select id from list_missions('open', null, null, null, null, null, null, 50, $1)`, [rew.id])).length === 1);
});

// --- more mission types, and the "done" layer ------------------------------------------------
await db.exec(`update missions set created_at = created_at - interval '2 days'`); // clear today's posting limit
const creek = await post(A, { title: 'Creek cleanup', category: 'water', place: 'Creek trailhead' });
ok('new mission types: water', creek.category === 'water');
for (const c of ['wildlife', 'animals', 'health', 'civic', 'energy']) {
  ok(`new mission types: ${c}`, (await post(D, { title: `A ${c} mission`, category: c, remote: true, city: null, lat: null, lng: null, place: null })).category === c);
}
ok('unknown types are refused', !!(await fails(() => post(A, { title: 'Odd one', category: 'bogus' }))));
await asAnon(async () => {
  ok('live pins leave out the done layer', (await q(`select pin_type from globe_pins()`)).every((p) => p.pin_type !== 'done'));
  const done = await q(`select * from globe_pins(array['done'])`);
  ok('done layer: only done pins', done.length > 0 && done.every((p) => p.pin_type === 'done'));
  ok('done layer: missions with confirmed work', done.some((p) => p.id === vol.id && p.kind === 'mission' && /^\d+ (person|people)$/.test(p.reward)));
  ok('done layer: finished volunteer days with check-ins', done.some((p) => p.kind === 'event'));
  ok('done layer: nothing still open for claims', done.every((p) => p.spots_left === null && p.deadline === null));
  ok('done layer: rounded spots only', done.every((p) => Math.abs(p.lat * 100 - Math.round(p.lat * 100)) < 1e-6));
  ok('live and done together', new Set((await q(`select pin_type from globe_pins(array['mission', 'done'])`)).map((p) => p.pin_type)).size === 2);
});

console.log(failed ? `\n${failed} missions check(s) failed` : '\nall missions checks passed');
process.exit(failed ? 1 : 0);
