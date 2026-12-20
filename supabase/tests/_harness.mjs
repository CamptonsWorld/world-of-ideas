// Shared test harness: an in-process Postgres (PGlite) with Supabase's auth
// roles faked, every migration applied, then the seeds you name.
// Newer tests use this; older ones carry their own copy of the same setup.
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });

export const supabaseDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function bootDb(seeds = ['seed.sql']) {
  const db = new PGlite();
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
  for (const f of fs.readdirSync(`${supabaseDir}/migrations`).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(fs.readFileSync(`${supabaseDir}/migrations/${f}`, 'utf8'));
  }
  for (const f of seeds) await db.exec(fs.readFileSync(`${supabaseDir}/${f}`, 'utf8'));

  let failed = 0;
  const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) failed++; };
  const as = async (uid, fn, role = 'authenticated') => {
    await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claim.role', '${role}', false);`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
  };
  const asAnon = async (fn) => {
    await db.exec('set role anon;');
    try { return await fn(); } finally { await db.exec('reset role;'); }
  };
  const asService = async (fn) => {
    await db.exec(`set role service_role; select set_config('request.jwt.claim.role', 'service_role', false);`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.role', '', false);`); }
  };
  const fails = async (fn) => { try { await fn(); return false; } catch (e) { return e.message; } };
  const q = async (sql, params) => (await db.query(sql, params)).rows;
  const one = async (sql, params) => (await q(sql, params))[0];
  const addUsers = async (users) => {
    const rows = users.map((u) => `('${u.id}', '${u.email || `${u.id.slice(0, 8)}@test.dev`}', now(), '${JSON.stringify({ display_name: u.name, age_band: u.age || '18+' }).replace(/'/g, "''")}'::jsonb)`);
    await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ${rows.join(',\n')};`);
  };
  const done = (label) => {
    console.log(failed ? `\n${failed} ${label} check(s) failed` : `\nall ${label} checks passed`);
    process.exit(failed ? 1 : 0);
  };
  return { db, ok, as, asAnon, asService, fails, q, one, addUsers, done };
}
