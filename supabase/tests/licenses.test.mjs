// Checks idea licenses and the copyright claim process.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:licenses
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_licenses.sql', 'seed_licenses.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

ok('demo ideas have licenses', (await one(`select count(*)::int n from ideas where is_seed and license like 'cc%'`)).n >= 10);
ok('some demo ideas have none', (await one(`select count(*)::int n from ideas where is_seed and license is null`)).n >= 1);
ok('unknown licenses are refused', !!(await fails(() => db.query(`update ideas set license = 'mit' where is_seed`))));

const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // author
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // claimant
const M = '99999999-0000-4000-8000-000000000009'; // moderator
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bo","age_band":"18+"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Mo","age_band":"18+"}');`);
await db.exec(`update profiles set role = 'moderator' where id = '${M}'`);
let idea;
await as(A, async () => {
  idea = await one(`insert into ideas (title, category, author_id, license) values ('Rain gardens', 'ecology', $1, 'cc-by-sa-4.0') returning *`, [A]);
});
ok('authors pick a license when posting', idea.license === 'cc-by-sa-4.0');
await as(A, async () => {
  ok('authors can change it', (await one(`update ideas set license = 'cc-by-4.0' where id = $1 returning license`, [idea.id])).license === 'cc-by-4.0');
  await db.query(`update ideas set license = 'cc-by-sa-4.0' where id = $1`, [idea.id]);
});
await as(M, async () => {
  await db.query(`update ideas set license = 'all-rights-reserved', title = 'Rain gardens!' where id = $1`, [idea.id]);
});
const afterMod = await one(`select license, title from ideas where id = $1`, [idea.id]);
ok('moderators cannot change the license', afterMod.license === 'cc-by-sa-4.0' && afterMod.title === 'Rain gardens!');
await as(B, async () => {
  ok('others cannot change it', (await q(`update ideas set license = 'cc0-1.0' where id = $1 returning id`, [idea.id])).length === 0);
  const fork = await one(`insert into ideas (title, category, author_id, forked_from, license) values ('Rain gardens 2', 'ecology', $1, $2, 'all-rights-reserved') returning license`, [B, idea.id]);
  ok('forks of ShareAlike ideas stay ShareAlike', fork.license === 'cc-by-sa-4.0');
});
// Forks made by the database owner here (the rate limit allows 2 ideas a minute per person).
const closed = await one(`insert into ideas (title, category, author_id, license) values ('Seed bank', 'ecology', $1, 'all-rights-reserved') returning id`, [B]);
const none = await one(`insert into ideas (title, category, author_id) values ('Tool shed', 'ecology', $1) returning id`, [B]);
const open = await one(`insert into ideas (title, category, author_id, license) values ('Bike bus', 'ecology', $1, 'cc0-1.0') returning id`, [B]);
ok('a new fork of a closed idea starts closed', (await one(`insert into ideas (title, category, author_id, forked_from, license) values ('Seed bank 2', 'ecology', $1, $2, 'cc-by-4.0') returning license`, [B, closed.id])).license === 'all-rights-reserved');
ok('a fork of an unlicensed idea starts unlicensed', (await one(`insert into ideas (title, category, author_id, forked_from, license) values ('Tool shed 2', 'ecology', $1, $2, 'cc0-1.0') returning license`, [B, none.id])).license === null);
ok('a fork of an open idea can pick its own license', (await one(`insert into ideas (title, category, author_id, forked_from, license) values ('Bike bus 2', 'ecology', $1, $2, 'cc-by-4.0') returning license`, [B, open.id])).license === 'cc-by-4.0');
await as(B, async () => {
  ok('the fork author can open it up later', (await one(`update ideas set license = 'cc-by-4.0' where title = 'Seed bank 2' returning license`)).license === 'cc-by-4.0');
});

// --- claims ------------------------------------------------------------------------
const claim = (who, o = {}) => as(who, () => one(`select * from submit_ip_claim($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
  [o.idea === undefined ? idea.id : o.idea, o.url ?? null, 'Bo Builder', 'bo@example.org', 'copyright',
   'My 2024 guide to rain gardens, chapter 2', 'https://example.org/rain', 'The steps and photos are copied word for word.',
   o.goodFaith ?? true, o.accurate ?? true, 'Bo Builder']));
ok('both statements are needed', /tick both/.test(await fails(() => claim(B, { accurate: false }))));
ok('say what is copied', /which idea/.test(await fails(() => claim(B, { idea: null }))));
ok('not about your own idea', /your own/.test(await fails(() => claim(A))));
await asAnon(async () => {
  ok('anonymous visitors cannot read claims', !!(await fails(() => db.query(`select * from ip_claims`))));
});
const c1 = await claim(B);
ok('claim filed', c1.status === 'open');
ok('author told', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'ip_claim'`, [A])).n === 1);
await as(A, async () => {
  ok('author sees the claim', (await q(`select role from list_ip_claims('mine')`)).some((r) => r.role === 'author'));
  ok('author does not get the claimant\'s contact details', (await q(`select claimant_contact from ip_claims`)).length === 0);
  ok('authors cannot decide', /moderators/.test(await fails(() => db.query(`select decide_ip_claim($1, 'rejected', 'no')`, [c1.id]))));
  ok('counter needs a reason and a name', /explain/.test(await fails(() => db.query(`select counter_ip_claim($1, 'no', '')`, [c1.id]))));
  ok('author responds', (await one(`select (counter_ip_claim($1, 'I wrote every word myself in 2023; here is my draft history.', 'Alice Author')).status s`, [c1.id])).s === 'countered');
});
ok('claimant told', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'ip_claim_countered'`, [B])).n === 1);
await as(B, async () => {
  ok('claimant sees the response', (await one(`select counter_statement from list_ip_claims('mine') where id = $1`, [c1.id])).counter_statement.includes('draft history'));
  ok('claimants cannot respond for the author', /author/.test(await fails(() => db.query(`select counter_ip_claim($1, 'I wrote it, honestly.', 'Bo')`, [c1.id]))));
  ok('claimants cannot see the review queue', (await q(`select * from list_ip_claims('review')`)).length === 0);
});
await as(M, async () => {
  ok('moderators see the queue', (await q(`select id from list_ip_claims('review')`)).some((r) => r.id === c1.id));
  ok('decisions need a reason', /reason/.test(await fails(() => db.query(`select decide_ip_claim($1, 'rejected', ' ')`, [c1.id]))));
  ok('moderator decides', (await one(`select (decide_ip_claim($1, 'rejected', 'The author showed earlier drafts.')).status s`, [c1.id])).s === 'rejected');
  ok('closed claims stay closed', /closed/.test(await fails(() => db.query(`select decide_ip_claim($1, 'upheld', 'again')`, [c1.id]))));
});
ok('both sides told', (await one(`select count(*)::int n from notifications where type = 'ip_claim_decided' and user_id in ($1, $2)`, [A, B])).n === 2);
const c2 = await claim(B);
await as(B, async () => {
  ok('claimants can withdraw', (await one(`select (withdraw_ip_claim($1)).status s`, [c2.id])).s === 'withdrawn');
});
ok('claims about a page outside ideas', (await claim(B, { idea: null, url: 'https://world-of-ideas.vercel.app/some/page' })).status === 'open');
await as(B, async () => {
  ok('cannot write claims directly', !!(await fails(() => db.query(`update ip_claims set status = 'upheld' where id = $1`, [c1.id]))));
});

console.log(failed ? `\n${failed} license check(s) failed` : '\nall license checks passed');
process.exit(failed ? 1 : 0);
