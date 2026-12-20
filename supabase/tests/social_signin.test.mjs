// Social and email-link sign-ups: provider names, the age step, under-13 removal,
// against an in-process Postgres (PGlite).
//   npm run test:social
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); if (!cond) failed++; };
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
};
const asAnon = async (fn) => { await db.exec(`set role anon;`); try { return await fn(); } finally { await db.exec(`reset role;`); } };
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
const migrations = fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort();
for (const f of migrations) {
  try { await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8')); }
  catch (e) { console.log(`ERROR in ${f}:`, e.message, e.where || '', e.detail || ''); process.exit(2); }
}
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
await db.exec(`update rate_limits set max_count = 100000`);
console.log(`applied ${migrations.length} migrations and the seed`);

const U = (n) => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
const addUser = (id, meta, createdAt = 'now()') => db.query(
  `insert into auth.users (id, email, raw_user_meta_data, created_at) values ($1, $2, $3, ${createdAt})`,
  [id, `${id.slice(-3)}@test.dev`, JSON.stringify(meta)]);
const profile = (id) => one(`select display_name, handle, avatar_url from profiles where id = $1`, [id]);
const band = async (id) => (await one(`select age_band from profile_private where user_id = $1`, [id]))?.age_band ?? null;

// --- 1. provider names and pictures -------------------------------------------
await addUser(U(1), { full_name: 'Rowan Pikeworth', picture: 'https://lh3.googleusercontent.com/a/abc' });
let p = await profile(U(1));
ok('Google full_name becomes the display name', p.display_name === 'Rowan Pikeworth', JSON.stringify(p));
ok('Google picture becomes the avatar', p.avatar_url === 'https://lh3.googleusercontent.com/a/abc', JSON.stringify(p));
ok('a handle is picked', !!p.handle);
ok('no age band yet', (await band(U(1))) === null);

await addUser(U(2), { user_name: 'octocat', avatar_url: 'https://avatars.githubusercontent.com/u/1' });
p = await profile(U(2));
ok('GitHub user_name becomes the display name', p.display_name === 'octocat', JSON.stringify(p));

await addUser(U(3), { name: 'Someone', avatar_url: 'javascript:alert(1)' });
p = await profile(U(3));
ok('non-https avatar is dropped', p.avatar_url === null || !String(p.avatar_url).startsWith('javascript'), JSON.stringify(p));

await addUser(U(4), {});
p = await profile(U(4));
ok('no name at all still makes a profile with a fallback', !!p && !!p.display_name && !!p.handle, JSON.stringify(p));

await addUser(U(5), { display_name: 'Magic Linker', age_band: '18+' });
ok('email-link sign-up keeps its age band from metadata', (await band(U(5))) === '18+');

// --- 2. set_my_age_band -------------------------------------------------------
ok('anon cannot set an age band', !!(await fails(() => asAnon(() => q(`select set_my_age_band('18+')`)))));
ok('bad band is refused', !!(await fails(() => as(U(1), () => q(`select set_my_age_band('21+')`)))));
ok('member sets own band', (await as(U(1), () => one(`select set_my_age_band('13-17') b`))).b === '13-17');
await as(U(1), () => q(`select set_my_age_band('18+')`));
ok('band can only be set once', (await band(U(1))) === '13-17');
ok('member can read own band', (await as(U(1), () => one(`select age_band from profile_private where user_id = $1`, [U(1)])))?.age_band === '13-17');
ok('others cannot read it', (await as(U(2), () => q(`select age_band from profile_private where user_id = $1`, [U(1)]))).length === 0);

// --- 3. decline_underage_signup ----------------------------------------------
ok('a member with a band is not removed', (await as(U(1), () => one(`select decline_underage_signup() d`))).d === false);
ok('still there', !!(await profile(U(1))));
await addUser(U(6), { full_name: 'Old Account' }, `now() - interval '30 days'`);
ok('an older account is not removed', (await as(U(6), () => one(`select decline_underage_signup() d`))).d === false);
ok('older account still there', !!(await profile(U(6))));
ok('a brand-new account with no band is removed', (await as(U(2), () => one(`select decline_underage_signup() d`))).d === true);
ok('its auth user is gone', !(await one(`select 1 x from auth.users where id = $1`, [U(2)])));
ok('its profile is gone', !(await profile(U(2))));

// --- 4. paused sign-ups stop social accounts too -----------------------------
await db.exec(`update site_controls set signups_paused = true where id = 1`);
ok('paused sign-ups block a new provider account', !!(await fails(() => addUser(U(7), { full_name: 'Late Comer' }))));
await db.exec(`update site_controls set signups_paused = false where id = 1`);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
