// Checks the money model: coin sales and refunds, coin holds, tip limits,
// idea pots, the monthly split (Coin Match, costs, founder share, reserve,
// surplus) and the public money report.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:money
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
const setRole = (role, uid = '') => db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claim.role', '${role}', false);`);
const reset = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`);
const as = async (uid, fn) => { await setRole('authenticated', uid); try { return await fn(); } finally { await reset(); } };
const asService = async (fn) => { await setRole('service_role'); try { return await fn(); } finally { await reset(); } };
const asAnon = async (fn) => { await db.exec('set role anon;'); try { return await fn(); } finally { await reset(); } };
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_fund.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

const coins = async (uid) => Number((await one(`select coins from profiles where id = $1`, [uid])).coins);
const pot = async (ideaId) => Number((await one(`select woi_idea_pot($1) n`, [ideaId])).n);
const balanced = async () => (await one(`select count(*)::int n from (select txn_id from ledger_entries group by txn_id having sum(amount) <> 0) t`)).n === 0;
const fundCount = async () => (await one(`select count(*)::int n from fund_entries`)).n;
const setFlag = (key, state) => db.query(`update feature_flags set state = $2 where key = $1`, [key, state]);

// --- people ----------------------------------------------------------------------
const ADMIN = 'aaaaaaaa-0000-4000-8000-00000000000a';
const TREAS = 'bbbbbbbb-0000-4000-8000-00000000000b';
const A = 'a1a1a1a1-0000-4000-8000-000000000001'; // idea author, buyer
const B = 'b2b2b2b2-0000-4000-8000-000000000002'; // buyer who spends then charges back
const C = 'c3c3c3c3-0000-4000-8000-000000000003'; // helper with confirmed work, backer
const D = 'd4d4d4d4-0000-4000-8000-000000000004'; // backer
const E = 'e5e5e5e5-0000-4000-8000-000000000005'; // backer without a confirmed email
const T = '77777777-0000-4000-8000-000000000007'; // teen
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${ADMIN}', 'admin@test.dev', now(), '{"display_name":"Ada","age_band":"18+"}'),
  ('${TREAS}', 'treas@test.dev', now(), '{"display_name":"Tess","age_band":"18+"}'),
  ('${A}', 'a@test.dev', now(), '{"display_name":"Alice","age_band":"18+"}'),
  ('${B}', 'b@test.dev', now(), '{"display_name":"Bo","age_band":"18+"}'),
  ('${C}', 'c@test.dev', now(), '{"display_name":"Cy","age_band":"18+"}'),
  ('${D}', 'd@test.dev', now(), '{"display_name":"Di","age_band":"18+"}'),
  ('${E}', 'e@test.dev', null, '{"display_name":"Ed","age_band":"18+"}'),
  ('${T}', 't@test.dev', now(), '{"display_name":"Tee","age_band":"13-17"}');
  update profiles set role = 'admin' where id = '${ADMIN}';`);
await as(ADMIN, () => db.query(`select fund_set_council($1, 'treasurer')`, [TREAS]));

// --- reading and writing the books ---------------------------------------------------
await asAnon(async () => {
  const p = await one(`select coin_match_bps, founder_share_bps, reserve_months, surplus_founder_bps from money_policy`);
  ok('anyone can read the split', p.coin_match_bps === 2000 && p.founder_share_bps === 1000 && Number(p.reserve_months) === 3 && p.surplus_founder_bps === 5000);
  ok('report is closed while the switch is off', (await one(`select money_public_summary() s`)).s.open === false);
  ok('anon cannot record money', !!(await fails(() => db.query(`select money_record_entry('in', 'sponsor_spot', 100)`))));
});
await as(A, async () => {
  ok('members cannot record money', /admins only/.test(await fails(() => db.query(`select money_record_entry('in', 'sponsor_spot', 100)`))));
  ok('members cannot credit a sale', !!(await fails(() => db.query(`select record_coin_sale($1, 'stripe:x', 'pi_x', 'pack', 'coins_300', 350, 499, 45)`, [A]))));
  ok('members cannot write the books directly', !!(await fails(() => db.query(`insert into money_entries (direction, category, amount_cents) values ('in', 'sponsor_spot', 5)`))));
  ok('members cannot change the split', /admins only/.test(await fails(() => db.query(`select money_set_policy('{"founder_share_bps": 5000}')`))));
});

// --- buying coins ------------------------------------------------------------------------
const check = (uid, cents) => asService(() => one(`select woi_coin_purchase_check($1, $2) r`, [uid, cents])).then((r) => r.r);
ok('no sales while the coin store is off', /not on sale/.test(await check(A, 499)));
await setFlag('coin_store', 'on');
ok('adults may buy', (await check(A, 499)) === null);
ok('buying is 18+', /18 and over/.test(await check(T, 499)));
ok('members cannot run the purchase check', !!(await as(A, () => fails(() => db.query(`select woi_coin_purchase_check($1, 499)`, [A])))));

const sale = (uid, ext, pi, item, c, cents, fee, kind = 'pack') => asService(() =>
  one(`select record_coin_sale($1, $2, $3, $4, $5, $6, $7, $8, $9) r`, [uid, ext, pi, kind, item, c, cents, fee, 'Bought ' + item])).then((r) => r.r);
const fundBefore = await fundCount();
const a0 = await coins(A);
ok('a sale is recorded', (await sale(A, 'stripe:cs_1', 'pi_1', 'coins_700', 850, 999, 59)) === true);
ok('coins credited', (await coins(A)) === a0 + 850);
ok('same payment twice is ignored', (await sale(A, 'stripe:cs_1', 'pi_1', 'coins_700', 850, 999, 59)) === false && (await coins(A)) === a0 + 850);
const lines = await q(`select category, amount_cents from money_entries where purchase_id = (select id from coin_purchases where external_id = 'stripe:cs_1') order by id`);
ok('sale and card fee on the books', lines.length === 2 && lines[0].category === 'coin_sale' && Number(lines[0].amount_cents) === 999
  && lines[1].category === 'processor_fee' && Number(lines[1].amount_cents) === 59);
ok('coins never reach the fund ledger', (await fundCount()) === fundBefore);
await sale(A, 'stripe:cs_2', 'pi_2', 'coins_700', 850, 999, 59);
await sale(A, 'stripe:in_3', 'pi_3', 'plan_visionary', 2500, 2199, 94, 'plan');
ok('plan payments count as plan sales', (await one(`select category from money_entries where external_ref = 'stripe:in_3'`)).category === 'plan_sale');
ok('daily limit', /\$100 a day/.test(await check(A, 9000)));
await db.exec(`update coin_purchases set created_at = now() - interval '2 days' where user_id = '${A}'`);
ok('limit resets the next day', (await check(A, 2499)) === null);
await asService(() => db.query(`select record_coin_sale($1, 'stripe:cs_big', 'pi_big', 'pack', 'coins_2000', 2500, 24999, 755)`, [A]));
await db.exec(`update coin_purchases set created_at = now() - interval '3 days' where external_id = 'stripe:cs_big'`);
ok('30-day limit', /\$250 on coins in 30 days/.test(await check(A, 2499)));
ok('ledger balanced after sales', await balanced());

// --- refunds and chargebacks -----------------------------------------------------------------
const refund = (pi, cents, kind, ref, fee = 0) => asService(() => one(`select refund_coin_purchase($1, $2, $3, $4, $5) r`, [pi, cents, kind, ref, fee])).then((r) => r.r);
let a1 = await coins(A);
let r = await refund('pi_2', 500, 'refund', 'stripe:refund:ch_2:500');
ok('half refund takes back half the coins', r.coins_taken === 426 && r.coins_owed === 0 && (await coins(A)) === a1 - 426, JSON.stringify(r));
ok('repeat refund event is ignored', (await refund('pi_2', 500, 'refund', 'stripe:refund:ch_2:500')).duplicate === true);
r = await refund('pi_2', 499, 'refund', 'stripe:refund:ch_2:999');
ok('the rest of the refund takes the rest of the coins', r.coins_taken === 424 && (await coins(A)) === a1 - 850);
ok('purchase marked refunded', (await one(`select status, refunded_cents from coin_purchases where payment_ref = 'pi_2'`)).status === 'refunded');
ok('refund cannot go past the payment', (await refund('pi_2', 100, 'refund', 'stripe:refund:ch_2:1099')).nothing_left === true);

await sale(B, 'stripe:cs_b1', 'pi_b1', 'coins_700', 850, 999, 59);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id in ('${B}', '${A}', '${C}', '${D}')`);
await as(B, () => db.query(`select tip_user($1, 700)`, [C]));
const b0 = await coins(B);
r = await refund('pi_b1', 999, 'chargeback', 'stripe:dispute:dp_1', 1500);
ok('chargeback takes what is left and holds the rest', r.coins_taken === b0 && r.coins_owed === 850 - b0 && (await coins(B)) === 0, JSON.stringify(r));
await as(A, () => db.query(`select tip_user($1, 20)`, [B]));  // coins from someone else are held too
ok('dispute fee recorded', Number((await one(`select amount_cents from money_entries where external_ref = 'stripe:dispute:dp_1:fee'`)).amount_cents) === 1500);
ok('held wallet cannot tip', /on hold/.test(await as(B, () => fails(() => db.query(`select tip_user($1, 1)`, [C])))));
ok('held wallet cannot back ideas', /on hold/.test(await as(B, () => fails(async () => {
  const idea = (await one(`select id from ideas limit 1`)).id;
  await db.query(`select stake_on_idea($1, 1)`, [idea]);
}))));
await sale(B, 'stripe:cs_b2', 'pi_b2', 'coins_300', 350, 499, 45);
ok('a new purchase pays the hold first', (await coins(B)) === 20 && Number((await one(`select woi_coin_debt($1) n`, [B])).n) === 600 - 350);
ok('still on hold until it is paid', /on hold/.test(await as(B, () => fails(() => db.query(`select tip_user($1, 1)`, [C])))));
r = await asService(() => one(`select restore_disputed_purchase('pi_b1', 'stripe:dispute-won:dp_1') r`)).then((x) => x.r);
ok('won dispute returns the coins taken and lifts the hold', r.coins_returned === 250 + 350 && Number((await one(`select woi_coin_debt($1) n`, [B])).n) === 0 && (await coins(B)) === 620, JSON.stringify(r));
ok('won dispute reverses the chargeback on the books', Number((await one(`select coalesce(sum(cents), 0) n from money_lines where category = 'chargeback'`)).n) === 0);
ok('repeat dispute-won event is ignored', (await asService(() => one(`select restore_disputed_purchase('pi_b1', 'stripe:dispute-won:dp_1') r`))).r.duplicate === true);
ok('ledger balanced after refunds', await balanced());

// --- tip limits (once coins are on sale) ---------------------------------------------------------
await db.exec(`update profiles set created_at = now() where id = '${D}'`);
await sale(D, 'stripe:cs_d1', 'pi_d1', 'coins_2000', 2500, 2499, 102);
ok('new accounts wait to tip', /tipping opens 7 days/.test(await as(D, () => fails(() => db.query(`select tip_user($1, 5)`, [C])))));
await db.exec(`update profiles set created_at = now() - interval '8 days' where id = '${D}'`);
await as(D, () => db.query(`select tip_user($1, 900)`, [C]));
ok('daily tip cap', /up to 1000 coins a day/.test(await as(D, () => fails(() => db.query(`select tip_user($1, 101)`, [C])))));
ok('up to the cap is fine', !(await as(D, () => fails(() => db.query(`select tip_user($1, 100)`, [C])))));

// --- idea pots and backing ---------------------------------------------------------------------
let ideaId;
await as(A, async () => {
  await db.query(`insert into ideas (title, category, author_id) values ('Solar bus shelters', 'energy', $1)`, [A]);
  ideaId = (await one(`select id from ideas where title = 'Solar bus shelters'`)).id;
});
await as(ADMIN, () => db.query(`select money_set_policy('{"backed_min_backers": 2}')`));
await as(C, () => db.query(`select stake_on_idea($1, 40)`, [ideaId]));
await as(A, () => db.query(`select stake_on_idea($1, 100)`, [ideaId]));
await db.exec(`update profiles set created_at = now() - interval '30 days' where id = '${E}'`);
await sale(E, 'stripe:cs_e1', 'pi_e1', 'coins_300', 350, 499, 45);
await as(E, () => db.query(`select stake_on_idea($1, 50)`, [ideaId]));
let back = (await one(`select idea_backing($1) b`, [ideaId])).b;
ok('the author and unconfirmed emails do not count as backers', back.backers === 1 && back.community_backed === false, JSON.stringify(back));
await as(D, () => db.query(`select stake_on_idea($1, 60)`, [ideaId]));
back = (await asAnon(() => one(`select idea_backing($1) b`, [ideaId]))).b;
ok('two real backers make it community-backed', back.backers === 2 && back.community_backed === true && back.pot === 250, JSON.stringify(back));
await as(B, () => db.query(`select stake_on_idea($1, 5)`, [ideaId]));
ok('tiny backings do not count', (await one(`select idea_backing($1) b`, [ideaId])).b.backers === 2);

ok('pot thanks need confirmed work', /confirmed/.test(await as(A, () => fails(() => db.query(`select idea_pot_thank($1, $2, 5)`, [ideaId, C])))));
await db.query(`insert into plan_tasks (idea_id, title, status, claimed_by) values ($1, 'Measure the stop', 'done', $2)`, [ideaId, C]);
const c0 = await coins(C);
ok('steward thanks a helper from the pot', Number((await as(A, () => one(`select idea_pot_thank($1, $2, 25, 'Great measurements') n`, [ideaId, C]))).n) === 230 && (await coins(C)) === c0 + 25);
ok('helper told', (await one(`select count(*)::int n from notifications where user_id = $1 and message like '%from the pot%'`, [C])).n === 1);
ok('non-stewards cannot spend the pot', /stewards/.test(await as(D, () => fails(() => db.query(`select idea_pot_thank($1, $2, 5)`, [ideaId, C])))));
ok('stewards cannot pay themselves', /someone else/.test(await as(A, () => fails(() => db.query(`select idea_pot_thank($1, $2, 5)`, [ideaId, A])))));
ok('thank-you size limit', /1 to 500/.test(await as(A, () => fails(() => db.query(`select idea_pot_thank($1, $2, 501)`, [ideaId, C])))));
ok('cannot spend more than the pot', /does not have/.test(await as(A, () => fails(() => db.query(`select idea_pot_thank($1, $2, 400)`, [ideaId, C])))));
ok('nobody moves pot coins directly', !!(await as(A, () => fails(() => db.query(`select woi_transfer($1, $2, 5, 'x')`, ['idea:' + ideaId, 'user:' + A])))));

const aBefore = await coins(A);
const mission = await as(A, () => one(
  `select * from create_mission('Count riders at dusk', 'Count riders at the stop for an hour.', 'reward', 'research', 'hour', true, null, null, null, null, 2, $1, 'A photo of your tally.', 20, null, null, null, $2, null, null)`,
  [new Date(Date.now() + 7 * 864e5).toISOString(), ideaId]));
ok('bounty set aside from the poster', (await coins(A)) === aBefore - 40);
ok('pot pays the bounty back to the poster', Number((await as(A, () => one(`select idea_pot_fund_mission($1) n`, [mission.id]))).n) === 190 && (await coins(A)) === aBefore);
ok('only once', /already paid/.test(await as(A, () => fails(() => db.query(`select idea_pot_fund_mission($1)`, [mission.id])))));
await as(A, () => db.query(`select cancel_mission($1)`, [mission.id]));
ok('unused pot bounty goes back to the pot, not the poster', (await pot(ideaId)) === 230 && (await coins(A)) === aBefore);
ok('ledger balanced after pot spending', await balanced());

ok('only admins return a pot', /admins only/.test(await as(A, () => fails(() => db.query(`select idea_pot_return($1, 'x')`, [ideaId])))));
const before = { a: await coins(A), c: await coins(C), d: await coins(D), e: await coins(E), b: await coins(B) };
await as(ADMIN, () => db.query(`select idea_pot_return($1, 'Removed for breaking the rules')`, [ideaId]));
const got = { a: (await coins(A)) - before.a, c: (await coins(C)) - before.c, d: (await coins(D)) - before.d, e: (await coins(E)) - before.e, b: (await coins(B)) - before.b };
ok('pot returned to backers in proportion', (await pot(ideaId)) === 0 && got.a + got.c + got.d + got.e + got.b === 230
  && got.a === 90 + 1 && got.d === 54 && got.e === 45 && got.c === 36 && got.b === 4, JSON.stringify(got));

// --- the monthly split ----------------------------------------------------------------------------
const month = (n) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 10); };
const M1 = month(3), M2 = month(2);
// Move the test sales out of the way: these months get a clean, known set of lines.
for (const m of [M1, M2]) {
  await db.query(`insert into money_entries (occurred_on, direction, category, amount_cents, source, memo) values ($1, 'in', 'coin_sale', 40000, 'stripe', 'test')`, [m]);
  await as(ADMIN, async () => {
    await db.query(`select money_record_entry('in', 'sponsor_spot', 30000, $1, 'Tidewater Outfitters', 'Feed card')`, [m]);
    await db.query(`select money_record_entry('out', 'processor_fee', 2560, $1, 'Stripe', 'Card fees')`, [m]);
    await db.query(`select money_record_entry('out', 'refund', 800, $1, 'Member', 'Refunds')`, [m]);
    await db.query(`select money_record_entry('out', 'hosting', 4500, $1, 'Vercel and Supabase', 'Pro plans')`, [m]);
    await db.query(`select money_record_entry('out', 'ai', 7500, $1, 'Anthropic', 'AI helpers')`, [m]);
    await db.query(`select money_record_entry('out', 'tools', 3000, $1, 'Resend, Sentry', 'Email and errors')`, [m]);
  });
}
ok('costs need a receipt or a note', /receipt link or a note/.test(await as(ADMIN, () => fails(() => db.query(`select money_record_entry('out', 'tools', 100, $1)`, [M1])))));
ok('sales come from Stripe only', /from Stripe/.test(await as(ADMIN, () => fails(() => db.query(`select money_record_entry('in', 'coin_sale', 100)`)))));
ok('the current month cannot close', /once it is over/.test(await as(ADMIN, () => fails(() => db.query(`select money_close_month(current_date)`)))));
ok('months close in order', /earlier months first/.test(await as(ADMIN, () => fails(() => db.query(`select money_close_month($1)`, [M2])))));
const m1 = await as(ADMIN, () => one(`select * from money_close_month($1, 'First month')`, [M1]));
ok('net = sales minus fees and refunds', Number(m1.sales_cents) === 70000 && Number(m1.deductions_cents) === 3360 && Number(m1.net_cents) === 66640);
ok('Coin Match is 20% of net', Number(m1.coin_match_cents) === 13328);
ok('founder share is 10% of net after costs', Number(m1.costs_cents) === 15000 && Number(m1.founder_share_cents) === 6664);
ok('the rest fills the reserve first', Number(m1.reserve_change_cents) === 31648 && Number(m1.reserve_target_cents) === 45000 && Number(m1.surplus_fund_cents) === 0);
ok('a month closes once', /already closed/.test(await as(ADMIN, () => fails(() => db.query(`select money_close_month($1)`, [M1])))));
const m2 = await as(ADMIN, () => one(`select * from money_close_month($1)`, [M2]));
ok('reserve tops up to three months of costs', Number(m2.reserve_change_cents) === 13352 && Number(m2.reserve_after_cents) === 45000);
ok('surplus above the reserve splits half and half', Number(m2.surplus_fund_cents) === 9148 && Number(m2.surplus_founder_cents) === 9148);

// payouts
ok('fund payouts need the bank reference', /reference/.test(await as(ADMIN, () => fails(() => db.query(`select money_record_entry('out', 'coin_match', 13328, current_date, 'Idea Fund at HCB', '', null, null, $1)`, [M1])))));
await as(ADMIN, () => db.query(`select money_record_entry('out', 'coin_match', 13328, current_date, 'Idea Fund at HCB', 'Coin Match', null, 'hcb-tx-1', $1, 'bank')`, [M1]));
ok('cannot send more than the month owes', /already recorded/.test(await as(ADMIN, () => fails(() => db.query(`select money_record_entry('out', 'coin_match', 1, current_date, 'Idea Fund at HCB', '', null, 'hcb-tx-1b', $1)`, [M1])))));
ok('founder share capped at what the month says', /already recorded/.test(await as(ADMIN, () => fails(() => db.query(`select money_record_entry('out', 'founder_share', 6665, current_date, 'Campton', 'Owner draw', null, null, $1)`, [M1])))));
await as(ADMIN, () => db.query(`select money_record_entry('out', 'founder_share', 6664, current_date, 'Campton', 'Owner draw', null, null, $1)`, [M1]));
ok('payouts need a closed month', /close the month first/.test(await as(ADMIN, () => fails(() => db.query(`select money_record_entry('out', 'founder_share', 1, current_date, 'Campton', 'x', null, null, $1)`, [month(1)])))));
ok('a month with payouts cannot reopen', /reverse them first|latest/.test(await as(ADMIN, () => fails(() => db.query(`select money_reopen_month($1, 'fix')`, [M1])))));
await as(ADMIN, () => db.query(`select money_reopen_month($1, 'Missed a receipt')`, [M2]));
await as(ADMIN, () => db.query(`select money_close_month($1)`, [M2]));
ok('latest month reopens and closes again', (await one(`select count(*)::int n from money_months`)).n === 2);

// the public report
await as(TREAS, () => db.query(`select fund_record_entry('in', 13328, 'platform_contribution', 'World of Ideas (Coin Match)', current_date, null, 'bank', 'hcb-tx-1')`));
let pub = (await asAnon(() => one(`select money_public_summary() s`))).s;
ok('report stays closed for the public while the switch is off', pub.open === false && pub.months.length === 0);
ok('admins see the report early', (await as(ADMIN, () => one(`select money_public_summary() s`))).s.months.length === 2);
await setFlag('money_page', 'on');
pub = (await asAnon(() => one(`select money_public_summary() s`))).s;
const p1 = pub.months.find((m) => m.month === M1.slice(0, 7));
ok('report opens with the switch', pub.open === true && pub.months.length === 2);
ok('report shows the Coin Match sent and confirmed by the fund ledger', p1.to_fund_owed_cents === 13328 && p1.to_fund_sent_cents === 13328 && p1.fund_confirmed === true, JSON.stringify(p1));
ok('report shows the founder share', p1.founder_owed_cents === 6664 && p1.founder_paid_cents === 6664);
ok('report shows costs by kind', p1.costs.hosting === 4500 && p1.costs.ai === 7500 && p1.costs_cents === 15000);
ok('anon still cannot read the lines', (await asAnon(() => q(`select * from money_entries`))).length === 0);
ok('members cannot read the lines', (await as(C, () => q(`select * from money_entries`))).length === 0);
ok('admins read the lines', (await as(ADMIN, () => q(`select * from money_entries`))).length > 10);
ok('buyers see their own purchases only', (await as(A, () => q(`select * from coin_purchases`))).every((p) => p.user_id === A));

// reversals
const fee = await one(`select id from money_entries where category = 'tools' and occurred_on = $1`, [M2]);
await as(ADMIN, () => db.query(`select money_reverse_entry($1, 'Charged twice')`, [fee.id]));
ok('reversal cancels a line', Number((await one(`select coalesce(sum(cents), 0) n from money_lines where category = 'tools' and id >= $1`, [fee.id])).n) === 0);
ok('a line reverses once', /already reversed/.test(await as(ADMIN, () => fails(() => db.query(`select money_reverse_entry($1, 'again')`, [fee.id])))));
ok('lines cannot be edited', /append-only/.test(await fails(() => db.query(`update money_entries set amount_cents = 1 where id = $1`, [fee.id]))));

// settings
const pol = await as(ADMIN, () => one(`select * from money_set_policy('{"coin_match_bps": 2500}')`));
ok('admins change the split, and it is logged', pol.coin_match_bps === 2500 && (await one(`select count(*)::int n from money_audit where action = 'set_policy'`)).n === 2);
ok('unknown settings refused', /unknown setting/.test(await as(ADMIN, () => fails(() => db.query(`select money_set_policy('{"founder_cut": 9000}')`)))));
ok('founder share capped at 50%', !!(await as(ADMIN, () => fails(() => db.query(`select money_set_policy('{"founder_share_bps": 6000}')`)))));

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
