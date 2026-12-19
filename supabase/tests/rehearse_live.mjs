// Rehearses the one-off upgrade of the original project: builds a small fake
// copy of the February 2026 schema (old tables, a signup trigger, a view, an
// enum, data), then runs retire + migration + backfill + seeds in one go.
//   node supabase/tests/rehearse_live.mjs
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
const read = (f) => fs.readFileSync(`${dir}/${f}`, 'utf8');
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz,
    confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select 'anon' $$;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  -- fake February 2026 schema
  create type public.idea_status as enum ('draft', 'live');
  create table public.profiles (id uuid primary key references auth.users(id), username text, display_name text, avatar_url text, bio text, cash int);
  create table public.ideas (id uuid primary key default gen_random_uuid(), title text, author_id uuid references public.profiles(id), status public.idea_status);
  create view public.comments as select id, title from public.ideas;
  create function public.handle_new_user() returns trigger language plpgsql as $$ begin insert into public.profiles(id) values (new.id); return new; end $$;
  create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
  create function public.setup_profile(p text) returns void language sql as $$ select 1 $$;
  insert into auth.users (id, email, raw_user_meta_data) values ('11111111-1111-4111-8111-111111111111', 'owner@example.org', '{}');
  update public.profiles set username = 'owner', display_name = 'The Owner', bio = 'hi';
  insert into public.ideas (title, author_id, status) values ('hey', '11111111-1111-4111-8111-111111111111', 'live');
`);
await db.exec(`begin;\n${read('maintenance/20261219_retire_feb2026_schema.sql')}\n${read('migrations/20261219000000_initial_schema.sql')}\n${read('maintenance/20261219_backfill_existing_users.sql')}\n${read('seed.sql')}\n${read('seed_solarpunk.sql')}\ncommit;`);
const one = async (s) => (await db.query(s)).rows[0];
const checks = {
  'old ideas kept in legacy': (await one(`select count(*)::int n from legacy_feb2026.ideas`)).n === 1,
  'old view moved': (await one(`select count(*)::int n from legacy_feb2026.comments`)).n === 1,
  'old trigger recorded': (await one(`select count(*)::int n from legacy_feb2026._retired_objects where kind = 'auth.users trigger'`)).n === 1,
  'owner has new profile': (await one(`select display_name, role, coins from public.profiles where id = '11111111-1111-4111-8111-111111111111'`))?.role === 'admin',
  'owner kept name': (await one(`select display_name from public.profiles where id = '11111111-1111-4111-8111-111111111111'`)).display_name === 'The Owner',
  'owner got welcome coins': Number((await one(`select coins from public.profiles where id = '11111111-1111-4111-8111-111111111111'`)).coins) === 100,
  'new ideas: 62 seed': (await one(`select count(*)::int n from public.ideas where is_seed`)).n === 62,
  'only the new signup trigger': (await one(`select count(*)::int n from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal`)).n === 1,
};
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('22222222-2222-4222-8222-222222222222', 'new@example.org', '{"display_name":"Newbie"}')`);
checks['new signups get a profile'] = (await one(`select display_name from public.profiles where id = '22222222-2222-4222-8222-222222222222'`))?.display_name === 'Newbie';
let bad = 0;
for (const [k, v] of Object.entries(checks)) { console.log(`${v ? 'PASS' : 'FAIL'}  ${k}`); if (!v) bad++; }
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
