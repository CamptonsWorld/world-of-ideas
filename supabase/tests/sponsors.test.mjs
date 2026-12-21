// Checks sponsors and grants: asks, pledges, the two-sided confirmation, the
// sponsor wall, scam holds and moderation.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:sponsors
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_roles.sql',
  'seed_missions.sql', 'seed_sponsors.sql', 'seed_sponsors.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (sponsors seed twice)');
// Sponsors and grants is a money feature, off until its wave (20270105500000_money_guards.sql).
await db.exec(`update feature_flags set state = 'on' where key in ('sponsors_grants', 'roles_paid')`);

// --- demo data --------------------------------------------------------------------------
ok('demo sponsors are verified organizations', (await one(`select count(*)::int n from profiles where is_seed and verified_type = 'organization'`)).n === 2);
ok('demo asks', (await one(`select count(*)::int n from sponsor_asks where is_seed and status = 'open'`)).n >= 5);
ok('demo pledges at every stage', (await one(`select count(distinct status)::int n from sponsor_pledges where is_seed`)).n >= 4);
ok('demo seeded once', (await one(`select count(*)::int n from sponsor_pledges where is_seed`)).n === (await one(`select count(distinct id)::int n from sponsor_pledges where is_seed`)).n);
ok('demo pledges come in cash, goods and grants', (await one(`select count(distinct kind)::int n from sponsor_pledges where is_seed`)).n === 3);
const seedUsd = await one(`select coalesce(sum(amount) filter (where status = 'fulfilled'), 0) fulfilled,
  coalesce(sum(amount) filter (where status in ('accepted', 'delivered', 'fulfilled')), 0) live from sponsor_pledges where currency = 'USD'`);
await asAnon(async () => {
  const wall = await q(`select * from list_pledges('wall')`);
  ok('anyone can see the sponsor wall', wall.length >= 3);
  ok('the wall shows only accepted, delivered and fulfilled pledges', wall.every((p) => ['accepted', 'delivered', 'fulfilled'].includes(p.status)));
  ok('the wall hides team notes and flags', wall.every((p) => p.team_note === null && p.scan_flags.length === 0));
  const totals = await q(`select * from sponsor_wall_totals()`);
  const usd = totals.find((t) => t.currency === 'USD');
  ok('totals count only fulfilled money as received', !!usd && Number(usd.received) === Number(seedUsd.fulfilled) && Number(usd.pledged) === Number(seedUsd.live)
    && Number(usd.received) < Number(usd.pledged), JSON.stringify(usd));
  ok('anyone can browse asks', (await q(`select * from list_sponsor_asks('open')`)).length >= 5);
  ok('asks show what is pledged', (await q(`select * from list_sponsor_asks('open')`)).some((a) => Number(a.pledged) > 0));
});

// --- people ---------------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // mission poster
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // verified brand
const C = 'cccccccc-0000-4000-8000-000000000003'; // newcomer
const D = 'dddddddd-0000-4000-8000-000000000004'; // Builder Trust individual, not verified
const M = '99999999-0000-4000-8000-000000000009'; // moderator
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bay Bikes","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Di","age_band":"18+"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Mo","age_band":"18+"}');`);
await db.exec(`update profiles set role = 'moderator' where id = '${M}'`);
await db.exec(`update profiles set is_verified = true, verified_type = 'organization', verified_name = 'Bay Bikes Co' where id = '${B}'`);
await db.exec(`select woi_award_impact('${A}', 'adjustment', 60, 'test', gen_random_uuid())`);
await db.exec(`select woi_award_impact('${D}', 'adjustment', 320, 'test', gen_random_uuid())`);
const notes = async (uid, type) => (await one(`select count(*)::int n from notifications where user_id = $1 and type = $2`, [uid, type])).n;

const mission = await as(A, () => one(`select * from create_mission('Bay cleanup', 'Fill bags', 'volunteer', 'cleanup', 'hour', false,
  'Oakland, CA', 'Lake park', 37.8, -122.26, 10, now() + interval '20 days')`));
const ask = (who, o = {}) => as(who, () => one(`select * from create_sponsor_ask($1, $2, $3, $4, $5, $6, $7)`,
  [o.mission === undefined ? mission.id : o.mission, o.idea ?? null, o.title || 'Gear for the cleanup', o.whatFor ?? 'Gloves and bags',
   o.goal ?? 300, o.currency ?? 'usd', o.accepts ?? null]));
const pledge = (who, o = {}) => as(who, () => one(`select * from pledge_support($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
  [o.mission === undefined ? mission.id : o.mission, o.idea ?? null, o.kind || 'cash', 'amount' in o ? o.amount : 200, o.currency ?? 'USD',
   o.inKind ?? null, o.message ?? 'Glad to help.', o.conditions ?? '', o.showName ?? true, o.ask ?? null]));

// --- asks ------------------------------------------------------------------------------------
ok('only the team asks for sponsors', /only the people running it/.test(await fails(() => ask(C))));
ok('one mission or one idea', /pick one/.test(await fails(() => ask(A, { mission: null }))));
const a1 = await ask(A);
ok('post an ask', a1.status === 'open' && a1.currency === 'USD');
const scamAsk = await ask(A, { title: 'Help us', whatFor: 'Send gift cards to our treasurer on WhatsApp' });
ok('flagged asks wait for a moderator', scamAsk.status === 'review');

// --- pledging ----------------------------------------------------------------------------------
ok('newcomers cannot pledge', /verified identity, or Builder Trust/.test(await fails(() => pledge(C))));
ok('nobody sponsors their own mission', /your own/.test(await fails(() => pledge(A))));
ok('grants need a verified identity', /verified organizations/.test(await fails(() => pledge(D, { kind: 'grant' }))));
ok('cash needs an amount', /how much/.test(await fails(() => pledge(B, { amount: null }))));
ok('in-kind needs a description', /what you're giving/.test(await fails(() => pledge(B, { kind: 'in_kind', amount: null }))));
const p1 = await pledge(B, { ask: a1.id, mission: null });
ok('a verified brand pledges to an ask', p1.status === 'offered' && p1.mission_id === mission.id && p1.ask_id === a1.id);
ok('the team is told', (await notes(A, 'pledge_offered')) === 1, String(await notes(A, 'pledge_offered')));
const p2 = await pledge(D, { kind: 'in_kind', amount: null, inKind: 'Two bike trailers for hauling bags', showName: false });
ok('a Builder individual pledges goods', p2.status === 'offered' && p2.kind === 'in_kind');
const goodsOnly = await ask(A, { accepts: ['in_kind'] });
ok('asks only take what they list', /doesn't take/.test(await fails(() => pledge(B, { ask: goodsOnly.id, mission: null }))));
const scamPledge = await pledge(B, { message: 'To release the funds, pay a $50 processing fee and send your bank login.' });
ok('scam-looking pledges wait for a moderator', scamPledge.status === 'review' && scamPledge.scan_flags.length > 0);
await asAnon(async () => {
  ok('offers are not on the wall yet', (await q(`select id from list_pledges('wall')`)).every((p) => p.id !== p1.id));
});

// --- the two-sided confirmation ------------------------------------------------------------------
await as(B, async () => {
  ok('sponsors cannot answer their own pledge', /only the team/.test(await fails(() => db.query(`select decide_pledge($1, 'accept')`, [p1.id]))));
  ok('cannot mark delivered before it is accepted', /accept it first/.test(await fails(() => db.query(`select update_my_pledge($1, 'delivered')`, [p1.id]))));
});
await as(A, async () => {
  ok('the team sees incoming pledges', (await q(`select id from list_pledges('incoming')`)).some((p) => p.id === p1.id));
  ok('accept', (await one(`select (decide_pledge($1, 'accept')).status s`, [p1.id])).s === 'accepted');
  ok('decline', (await one(`select (decide_pledge($1, 'decline', 'We already have trailers')).status s`, [p2.id])).s === 'declined');
});
ok('sponsor told it was accepted', (await notes(B, 'pledge_accept')) === 1);
await asAnon(async () => {
  ok('accepted pledges show on the wall', (await q(`select id, sponsor_name from list_pledges('wall')`)).some((p) => p.id === p1.id && p.sponsor_name === 'Bay Bikes Co'));
});
await as(B, async () => { ok('sponsor marks it delivered', (await one(`select (update_my_pledge($1, 'delivered')).status s`, [p1.id])).s === 'delivered'); });
ok('team told to confirm', (await notes(A, 'pledge_delivered')) === 1);
await as(A, async () => {
  ok('not received needs a note', /say what happened/.test(await fails(() => db.query(`select decide_pledge($1, 'not_received')`, [p1.id]))));
  ok('not received', (await one(`select (decide_pledge($1, 'not_received', 'Nothing arrived yet')).status s`, [p1.id])).s === 'not_received');
});
await asAnon(async () => {
  ok('pledges that did not arrive leave the wall', (await q(`select id from list_pledges('wall')`)).every((p) => p.id !== p1.id));
});
await as(B, async () => { await db.query(`select update_my_pledge($1, 'delivered')`, [p1.id]); });
await as(A, async () => {
  ok('received', (await one(`select (decide_pledge($1, 'received')).status s`, [p1.id])).s === 'fulfilled');
  const askRow = await one(`select * from list_sponsor_asks('mine') where id = $1`, [a1.id]);
  ok('the ask counts it as received', Number(askRow.received) === 200 && askRow.supporters === 1);
});
const totals = await asAnon(() => q(`select * from sponsor_wall_totals()`));
ok('wall totals include it', totals.some((t) => t.currency === 'USD' && Number(t.received) === Number(seedUsd.fulfilled) + 200));

// --- anonymous sponsors ---------------------------------------------------------------------------
const p3 = await pledge(D, { amount: 50, showName: false });
await as(A, async () => { await db.query(`select decide_pledge($1, 'accept')`, [p3.id]); });
await asAnon(async () => {
  const row = (await q(`select * from list_pledges('wall')`)).find((p) => p.id === p3.id);
  ok('sponsors can stay anonymous', row && row.sponsor_name === 'A supporter' && row.sponsor_id === null);
  ok('and the table does not leak them', (await q(`select id from sponsor_pledges where id = $1`, [p3.id])).length === 0);
});

// --- moderation and staff --------------------------------------------------------------------------
await as(M, async () => {
  ok('moderators see held pledges', (await q(`select id from list_pledges('review')`)).some((p) => p.id === scamPledge.id));
  ok('removing needs a reason', /say why/.test(await fails(() => db.query(`select moderate_sponsorship('pledge', $1, false)`, [scamPledge.id]))));
  await db.query(`select moderate_sponsorship('pledge', $1, false, 'Sponsors never ask teams to pay fees.')`, [scamPledge.id]);
  await db.query(`select moderate_sponsorship('ask', $1, true)`, [scamAsk.id]);
  ok('only admins link fund lines', /only admins/.test(await fails(() => db.query(`select link_pledge_to_fund($1, gen_random_uuid())`, [p1.id]))));
});
ok('removed pledge', (await one(`select status from sponsor_pledges where id = $1`, [scamPledge.id])).status === 'removed');
ok('approved ask opens', (await one(`select status from sponsor_asks where id = $1`, [scamAsk.id])).status === 'open');
ok('sponsor told why', (await one(`select message from notifications where user_id = $1 and type = 'sponsorship_removed'`, [B])).message.includes('fees'));
ok('the team\'s note links to their ask', (await one(`select link from notifications where user_id = $1 and type = 'sponsorship_approved'`, [A])).link === `/?sponsor_ask=${scamAsk.id}`);
ok('the sponsor\'s note links to the pledge', (await one(`select link from notifications where user_id = $1 and type = 'sponsorship_removed'`, [B])).link === `/?pledge=${scamPledge.id}`);
await db.exec(`update profiles set role = 'admin' where id = '${M}'`);
await as(M, async () => { await db.query(`select link_pledge_to_fund($1, '11111111-1111-4111-8111-111111111111')`, [p1.id]); });
ok('admins link a pledge to its Idea Fund line', (await one(`select fund_entry_id from sponsor_pledges where id = $1`, [p1.id])).fund_entry_id === '11111111-1111-4111-8111-111111111111');
await as(C, async () => {
  ok('cannot write pledges directly', !!(await fails(() => db.query(`insert into sponsor_pledges (sponsor_id, mission_id, kind, amount, currency) values ($1, $2, 'cash', 1, 'USD')`, [C, mission.id]))));
  ok('cannot fake a fulfilled pledge', !!(await fails(() => db.query(`update sponsor_pledges set status = 'fulfilled' where id = $1`, [p3.id]))) || (await one(`select status from sponsor_pledges where id = $1`, [p3.id])).status === 'accepted');
});
const p4 = await pledge(B, { amount: 20 });
ok('one waiting offer per sponsor and target', /already have an offer/.test(await fails(() => pledge(B, { amount: 25 }))));
await as(B, async () => {
  ok('withdraw an open pledge', (await one(`select (update_my_pledge($1, 'withdraw')).status s`, [p4.id])).s === 'withdrawn');
});

// --- removing the demo data ---------------------------------------------------------------------
await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`);
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed removes demo sponsors, asks and pledges',
  (await one(`select (select count(*) from sponsor_pledges where is_seed) + (select count(*) from sponsor_asks where is_seed)
              + (select count(*) from profiles where is_seed) as n`)).n == 0);
ok('and keeps real pledges', (await one(`select count(*)::int n from sponsor_pledges where id = $1`, [p1.id])).n === 1);

console.log(failed ? `\n${failed} sponsors check(s) failed` : '\nall sponsors checks passed');
process.exit(failed ? 1 : 0);
