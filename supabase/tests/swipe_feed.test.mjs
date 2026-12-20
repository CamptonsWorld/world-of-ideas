// Checks the swipe feed's switch: it exists, starts off, anyone can read it,
// and it opens at the Founding members milestone (m1).
// Applies every migration to an in-process Postgres (PGlite).
//   npm run test:swipe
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
console.log('migrations applied');

const flag = await one(`select key, state, label from feature_flags where key = 'swipe_feed'`);
ok('the swipe_feed switch exists', !!flag);
ok('it starts off', flag?.state === 'off');
const unlock = await one(`select milestone_key, state from feature_unlocks where feature_key = 'swipe_feed'`);
ok('it opens for everyone at Founding members (m1)', unlock?.milestone_key === 'm1' && unlock?.state === 'on');

await db.exec(`set role anon;`);
const anon = await q(`select key, state from feature_flags where key = 'swipe_feed'`);
await db.exec(`reset role;`);
ok('signed-out visitors can read it (the app hides what is off)', anon.length === 1 && anon[0].state === 'off');

// Running the migration again changes nothing (safe to re-run in the SQL editor).
await db.exec(`update feature_flags set state = 'staff' where key = 'swipe_feed'`);
await db.exec(fs.readFileSync(`${dir}/migrations/20270104700000_swipe_feed.sql`, 'utf8'));
ok('re-running keeps a state set by hand', (await one(`select state from feature_flags where key = 'swipe_feed'`)).state === 'staff');
ok('and does not add a second unlock', (await one(`select count(*)::int n from feature_unlocks where feature_key = 'swipe_feed'`)).n === 1);

// The app's switch list and the database agree.
const src = fs.readFileSync(path.resolve(dir, '../src/features.jsx'), 'utf8');
ok('src/features.jsx lists swipe_feed', /swipe_feed:\s*\{/.test(src));

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
