// Checks the public Idea Fund: ledger, grants, council approvals, demo data.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:fund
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_fund.sql', 'seed.sql', 'seed_solarpunk.sql', 'seed_fund.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (seeds twice)');

const rpc = async (sql, params) => (await db.query(sql, params)).rows[0];
const sum = (demo) => one(`select fund_summary($1) s`, [demo]).then((r) => r.s);

// --- demo data -----------------------------------------------------------------
ok('13 demo entries, seeded once', (await one(`select count(*)::int n from fund_entries where is_seed`)).n === 13);
ok('4 demo grants', (await one(`select count(*)::int n from fund_grants where is_seed`)).n === 4);
ok('demo approvals on approved and paid demo grants', (await one(`select count(*)::int n from fund_grant_decisions`)).n === 6);
let demo = await sum(true);
ok('demo balance adds up', demo.balance_cents === 50000 + 2500 + 10000 - 700 + 100000 + 5000 + 75000 - 120000 + 2000 - 50000 + 25000 - 1750 + 1500, String(demo.balance_cents));
ok('demo in/out split', demo.total_in_cents - demo.total_out_cents === demo.balance_cents && demo.granted_cents === 170000);
ok('demo earmarks', demo.earmarks.length >= 2, JSON.stringify(demo.earmarks));
ok('demo approved grant counts as committed', demo.committed_cents === 80000);
let real = await sum(false);
ok('real totals start at zero and ignore demo', real.balance_cents === 0 && real.entry_count === 0 && real.real_entries_exist === false);

// --- people --------------------------------------------------------------------
const ADMIN = 'aaaaaaaa-0000-4000-8000-000000000001';
const TREAS = 'bbbbbbbb-0000-4000-8000-000000000002';
const C1 = 'cccccccc-0000-4000-8000-000000000003';
const C2 = 'dddddddd-0000-4000-8000-000000000004';
const STEW = 'eeeeeeee-0000-4000-8000-000000000005';
const RAND = 'ffffffff-0000-4000-8000-000000000006';
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${ADMIN}', 'a@test.dev', '{"display_name":"Ada"}'), ('${TREAS}', 't@test.dev', '{"display_name":"Tess"}'),
  ('${C1}', 'c1@test.dev', '{"display_name":"Cal"}'), ('${C2}', 'c2@test.dev', '{"display_name":"Cleo"}'),
  ('${STEW}', 's@test.dev', '{"display_name":"Stu"}'), ('${RAND}', 'r@test.dev', '{"display_name":"Rae"}');
  update profiles set role = 'admin' where id = '${ADMIN}';`);

// --- nobody writes directly ------------------------------------------------------
await asAnon(async () => {
  ok('anyone can read the ledger', (await q(`select count(*)::int n from fund_entries`))[0].n === 13);
  ok('anyone can read the summary', (await one(`select fund_summary(true) s`)).s.entry_count === 13);
  ok('anon cannot insert', !!(await fails(() => db.query(`insert into fund_entries (direction, amount_cents, category) values ('in', 100, 'donation')`))));
  ok('anon cannot record via rpc', !!(await fails(() => db.query(`select fund_record_entry('in', 100, 'donation')`))));
});
await as(RAND, async () => {
  ok('user cannot insert entries', !!(await fails(() => db.query(`insert into fund_entries (direction, amount_cents, category) values ('in', 100, 'donation')`))));
  ok('user cannot record money', /treasurer/.test(await fails(() => db.query(`select fund_record_entry('in', 100, 'donation')`))));
  ok('user cannot add themselves to the council', /admins only/.test(await fails(() => db.query(`select fund_set_council($1, 'treasurer')`, [RAND]))));
  ok('user cannot change settings', /admins only/.test(await fails(() => db.query(`select fund_update_settings('{"accepting_requests":true}')`))));
});

// --- council set up -------------------------------------------------------------
await as(ADMIN, async () => {
  await db.query(`select fund_set_council($1, 'treasurer')`, [TREAS]);
  await db.query(`select fund_set_council($1, 'council')`, [C1]);
  await db.query(`select fund_set_council($1, 'council')`, [C2]);
  await db.query(`select fund_set_council($1, 'council')`, [ADMIN]);
  ok('unknown setting refused', /unknown setting/.test(await fails(() => db.query(`select fund_update_settings('{"balance":1}')`))));
  ok('bad donate link refused', !!(await fails(() => db.query(`select fund_update_settings('{"donate_url":"http://x"}')`))));
});
ok('council listed publicly', (await one(`select count(*)::int n from fund_council`)).n === 4);
ok('council changes are logged', (await one(`select count(*)::int n from fund_audit where action = 'council_set'`)).n === 4);

// --- money in --------------------------------------------------------------------
const zh = await one(`select id from ideas where title = 'Zero Hunger Grid' limit 1`);
let d1;
await as(TREAS, async () => {
  d1 = await rpc(`select * from fund_record_entry('in', 50000, 'donation', 'Jo Donor', current_date, null, 'fiscal_sponsor', 'hcb:tx_1')`);
  ok('treasurer records a donation', d1.amount_cents === '50000' || d1.amount_cents === 50000);
  ok('same external id cannot be recorded twice', !!(await fails(() => db.query(`select fund_record_entry('in', 50000, 'donation', 'Jo', current_date, null, 'fiscal_sponsor', 'hcb:tx_1')`))));
  await db.query(`select fund_record_entry('in', 20000, 'donation', '', current_date, $1, 'fiscal_sponsor', 'hcb:tx_2')`, [zh.id]);
  ok('blank donor name becomes Anonymous', (await one(`select counterparty from fund_entries where external_ref = 'hcb:tx_2'`)).counterparty === 'Anonymous');
  ok('wrong category for direction refused', !!(await fails(() => db.query(`select fund_record_entry('in', 100, 'expense')`))));
  ok('future date refused', /future/.test(await fails(() => db.query(`select fund_record_entry('in', 100, 'donation', 'x', current_date + 3)`))));
  ok('grant payments only via fund_pay_grant', /fund_pay_grant/.test(await fails(() => db.query(`select fund_record_entry('out', 100, 'grant_paid', 'x', current_date, null, 'manual', null, null, 'memo')`))));
  ok('money out needs a memo', /memo/.test(await fails(() => db.query(`select fund_record_entry('out', 100, 'processing_fee')`))));
  ok('expense needs a receipt', /receipt/.test(await fails(() => db.query(`select fund_record_entry('out', 100, 'expense', 'Printer', current_date, null, 'manual', null, null, 'flyers')`))));
  ok('cannot spend more than the fund holds', /enough money/.test(await fails(() => db.query(`select fund_record_entry('out', 9999999, 'expense', 'x', current_date, null, 'manual', null, 'https://r.example/1', 'big')`))));
  await db.query(`select fund_record_entry('out', 1500, 'sponsor_fee', 'Sponsor', current_date, null, 'fiscal_sponsor', 'hcb:fee_1', null, '7% sponsor fee')`);
});
ok('entries cannot be edited', /permanent/.test(await fails(() => db.query(`update fund_entries set amount_cents = 1 where id = $1`, [d1.id]))));
ok('real entries cannot be deleted', /permanent/.test(await fails(() => db.query(`delete from fund_entries where id = $1`, [d1.id]))));
real = await sum(false);
ok('real balance', real.balance_cents === 68500 && real.total_in_cents === 70000 && real.fees_cents === 1500, JSON.stringify([real.balance_cents, real.total_in_cents]));
ok('real earmark', real.earmarks.length === 1 && real.earmarks[0].balance_cents === 20000);
ok('demo still separate', (await sum(true)).balance_cents === demo.balance_cents);

// --- reversal ---------------------------------------------------------------------
await as(TREAS, async () => {
  ok('reversal needs a reason', /why/.test(await fails(() => db.query(`select fund_reverse_entry($1, '')`, [d1.id]))));
  await db.query(`select fund_reverse_entry($1, 'chargeback')`, [d1.id]);
  ok('cannot reverse twice', /already/.test(await fails(() => db.query(`select fund_reverse_entry($1, 'again')`, [d1.id]))));
  await db.query(`select fund_record_entry('in', 100000, 'sponsorship', 'Acme Outdoor', current_date, null, 'bank', 'bank:wire_9')`);
});
real = await sum(false);
ok('reversal cancels the donation in totals', real.balance_cents === 118500 && real.total_in_cents === 120000, String(real.balance_cents));

// --- grants -------------------------------------------------------------------------
await db.query(`update ideas set author_id = $1 where id = $2`, [STEW, zh.id]);
await as(STEW, async () => {
  ok('requests closed until legal setup', /not taking/.test(await fails(() => db.query(`select fund_request_grant($1, 'Pantry fridges', 'Fridges for the pantry so it can take fresh food', 50000)`, [zh.id]))));
});
await as(ADMIN, async () => db.query(`select fund_update_settings('{"accepting_requests":true}')`));
let g;
await as(RAND, async () => {
  ok('only people running the idea can ask', /running this idea/.test(await fails(() => db.query(`select fund_request_grant($1, 'Pantry fridges', 'Fridges for the pantry so it can take fresh food', 50000)`, [zh.id]))));
});
await as(STEW, async () => {
  ok('over the max refused', /largest grant/.test(await fails(() => db.query(`select fund_request_grant($1, 'Huge', 'A very large request that is too big for the fund', 9000000)`, [zh.id]))));
  ok('budget must add up', /add up/.test(await fails(() => db.query(`select fund_request_grant($1, 'Fridges', 'Fridges for the pantry so it can take fresh food', 50000, '[{"item":"a","cents":100}]')`, [zh.id]))));
  g = await rpc(`select * from fund_request_grant($1, 'Pantry fridges', 'Fridges for the pantry so it can take fresh food', 50000, '[{"item":"fridge","cents":50000}]')`, [zh.id]);
  ok('grant requested', g.status === 'requested' && g.approvals_needed === 2);
  ok('one open request per idea', /already has an open/.test(await fails(() => db.query(`select fund_request_grant($1, 'Second', 'Another request for the same idea while one is open', 1000)`, [zh.id]))));
  ok('requester cannot decide', /forbidden|conflict/.test(await fails(() => db.query(`select fund_decide_grant($1, 'approve')`, [g.id]))));
});
await as(C1, async () => {
  ok('vote ref format checked', !!(await fails(() => db.query(`select fund_link_vote($1, 'bogus')`, [g.id]))));
  await db.query(`select fund_link_vote($1, 'proposal:11111111-2222-4333-8444-555555555555')`, [g.id]);
  ok('sync vote is a no-op without group proposals', (await one(`select fund_sync_vote($1) r`, [g.id])).r === null);
  ok('decline needs a reason', /why/.test(await fails(() => db.query(`select fund_decide_grant($1, 'decline')`, [g.id]))));
  const r = await rpc(`select * from fund_decide_grant($1, 'approve', 'looks good')`, [g.id]);
  ok('one approval is not enough', r.status === 'community_vote');
});
await as(TREAS, async () => {
  ok('cannot pay before approval', /approved/.test(await fails(() => db.query(`select fund_pay_grant($1)`, [g.id]))));
});
await as(C1, async () => {
  await db.query(`select fund_decide_grant($1, 'approve', 'changed note')`, [g.id]);
  ok('same member twice still one approval', (await one(`select status from fund_grants where id = $1`, [g.id])).status === 'community_vote');
});
await as(C2, async () => {
  const r = await rpc(`select * from fund_decide_grant($1, 'approve')`, [g.id]);
  ok('second council member approves it', r.status === 'approved');
});
ok('approved money shows as committed', (await sum(false)).committed_cents === 50000);
await as(C1, async () => {
  ok('decided grants are closed', /already been decided/.test(await fails(() => db.query(`select fund_decide_grant($1, 'decline', 'no')`, [g.id]))));
});
let pay;
await as(TREAS, async () => {
  pay = await rpc(`select * from fund_pay_grant($1, current_date, 'fiscal_sponsor', 'hcb:grant_1', 'https://hcb.example/r/1')`, [g.id]);
  ok('treasurer pays', pay.category === 'grant_paid' && Number(pay.amount_cents) === 50000);
  ok('cannot pay twice', /approved/.test(await fails(() => db.query(`select fund_pay_grant($1)`, [g.id]))));
});
ok('grant marked paid', (await one(`select status from fund_grants where id = $1`, [g.id])).status === 'paid');
real = await sum(false);
ok('paid grant leaves the balance', real.balance_cents === 68500 && real.granted_cents === 50000 && real.grants_paid === 1);
await as(TREAS, async () => db.query(`select fund_reverse_entry($1, 'bounced')`, [pay.id]));
ok('reversed payment puts the grant back to approved', (await one(`select status from fund_grants where id = $1`, [g.id])).status === 'approved'
   && (await sum(false)).granted_cents === 0);

// conflict of interest for a treasurer
await as(ADMIN, async () => db.query(`select fund_set_council($1, 'treasurer')`, [STEW]));
await as(STEW, async () => {
  ok('treasurer cannot pay a grant for their own idea', /conflict/.test(await fails(() => db.query(`select fund_pay_grant($1)`, [g.id]))));
});
await as(ADMIN, async () => db.query(`select fund_set_council($1, null)`, [STEW]));

// large grant needs 3, declines
const cw = await one(`select id from ideas where title = 'Clean Water Commons' limit 1`);
await db.query(`update ideas set author_id = $1 where id = $2`, [RAND, cw.id]);
let big;
await as(RAND, async () => {
  big = await rpc(`select * from fund_request_grant($1, 'Lab testing', 'Lab tests for every school tap in the district', 200000)`, [cw.id]);
  ok('large grant needs 3 approvals', big.approvals_needed === 3);
});
await as(C1, async () => db.query(`select fund_decide_grant($1, 'approve')`, [big.id]));
await as(C2, async () => db.query(`select fund_decide_grant($1, 'approve')`, [big.id]));
ok('two of three is not enough', (await one(`select status from fund_grants where id = $1`, [big.id])).status === 'requested');
await as(RAND, async () => {
  await db.query(`select fund_withdraw_grant($1)`, [big.id]);
  ok('requester can withdraw', (await one(`select status from fund_grants where id = $1`, [big.id])).status === 'withdrawn');
});
await as(C1, async () => {
  ok('others cannot withdraw', !!(await fails(() => db.query(`select fund_withdraw_grant($1)`, [g.id]))));
});
const more = await q(`select id from ideas where is_seed and title in ('Trillion Trees, Counted Honestly', 'The Free Learning Commons') order by title`);
await db.query(`update ideas set author_id = $1 where id = any($2)`, [RAND, more.map((r) => r.id)]);
await as(RAND, async () => {
  await db.query(`select fund_request_grant($1, 'Saplings', 'Saplings for a schoolyard grove with the students', 30000)`, [more[0].id]);
  ok('rate limit on requests', /every 30 days/.test(await fails(() => db.query(`select fund_request_grant($1, 'Books', 'Books for a free learning corner in the library', 20000)`, [more[1].id]))));
});

ok('banned council member loses power', await (async () => {
  await db.query(`update profiles set is_banned = true where id = $1`, [C2]);
  const r = await as(C2, async () => fails(() => db.query(`select fund_link_vote($1, 'proposal:11111111-2222-4333-8444-555555555555')`, [g.id])));
  await db.query(`update profiles set is_banned = false where id = $1`, [C2]);
  return /council only/.test(r);
})());

ok('audit log is public and complete', (await asAnon(async () => (await q(`select count(*)::int n from fund_audit`))[0].n)) >= 10);
ok('RLS on every table', (await q(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`)).length === 0);

await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed removes demo fund rows', (await one(`select count(*)::int n from fund_entries where is_seed`)).n === 0
   && (await one(`select count(*)::int n from fund_grants where is_seed`)).n === 0);
ok('real fund rows survive remove_seed', (await one(`select count(*)::int n from fund_entries where not is_seed`)).n === 7);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
