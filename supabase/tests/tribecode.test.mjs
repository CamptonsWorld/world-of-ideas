// Checks TribeCode build spaces: who can add one, suggestions, who sees what,
// safe names only, limits, the switch, and clean-up when an idea or club goes.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:tribecode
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
for (const f of ['seed.sql', 'seed_team_spaces.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

const flag = await one(`select state, ready from feature_flags where key = 'tribecode_builds'`);
ok('the switch exists and starts on', flag?.state === 'on' && flag?.ready === true);

// --- people ----------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // idea owner and club leader, adult
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // adult, not on the crew
const C = 'cccccccc-0000-4000-8000-000000000003'; // teen
const D = 'dddddddd-0000-4000-8000-000000000004'; // no age given
const E = 'eeeeeeee-0000-4000-8000-000000000005'; // adult crew member
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Ada","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bo","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"13-17"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Di"}'),
  ('${E}', 'e@test.dev', '{"display_name":"Ed","age_band":"18+"}');`);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id in ('${A}','${B}','${C}','${D}','${E}');`);

let idea; let club;
await as(A, async () => {
  idea = (await one(`insert into ideas (title, category, author_id) values ('Neighbourhood tool library app', 'apps', $1) returning id`, [A])).id;
  await db.query(`insert into groups (name, description, leader_id) values ('Tool Crew', 'Lending tools', $1)`, [A]);
  club = (await one(`select id from groups where name = 'Tool Crew'`)).id;
  await db.query(`insert into group_members (group_id, user_id, role) values ($1, $2, 'leader') on conflict (group_id, user_id) do update set role = excluded.role`, [club, A]);
});
await as(E, () => db.query(`select set_commitment('idea', $1, 'contribute')`, [idea]));
await db.query(`update commitments set level = 'crew' where user_id = $1 and space_type = 'idea' and space_id = $2`, [E, idea]);
await as(B, () => db.query(`insert into group_members (group_id, user_id) values ($1, $2)`, [club, B]));

const add = (type, id, name, title = '') => db.query(`select * from add_build_space($1, $2, $3, $4)`, [type, id, name, title]).then((r) => r.rows[0]);

// --- the owner adds one ----------------------------------------------------------
let first;
await as(A, async () => {
  first = await add('idea', idea, '  Tool-Library ', 'Tool library');
  ok('owner adds a build space and it is live', first?.status === 'live' && first.tribe_name === 'tool-library');
  ok('a second add of the same name is refused', /already here/.test(await fails(() => add('idea', idea, 'tool-library'))));
});

// --- names: only real TribeCode tribe names ----------------------------------------
await as(A, async () => {
  for (const bad of ['https://evil.example', 'a', '-bad', 'bad-', 'has space', 'start', 'www', 'x'.repeat(41), 'Ünïcode']) {
    ok(`refuses the name "${bad.slice(0, 20)}"`, /TribeCode tribe link/.test(await fails(() => add('idea', idea, bad))));
  }
  ok('direct inserts are refused', !!(await fails(() => db.query(
    `insert into build_spaces (space_type, space_id, tribe_name, status) values ('idea', $1, 'sneaky', 'live')`, [idea]))));
  ok('direct edits do nothing or fail', await (async () => {
    const r = await fails(() => db.query(`update build_spaces set tribe_name = 'elsewhere' where id = $1`, [first.id]));
    return !!r || (await one(`select tribe_name from build_spaces where id = $1`, [first.id])).tribe_name === 'tool-library';
  })());
});

// --- everyone sees an idea's live one --------------------------------------------
await asAnon(async () => {
  const rows = await q(`select tribe_name, status from build_spaces where space_id = $1`, [idea]);
  ok('visitors see the live build space of an idea', rows.length === 1 && rows[0].tribe_name === 'tool-library');
  ok('visitors cannot add one', !!(await fails(() => add('idea', idea, 'visitor-tribe'))));
});

// --- others suggest ----------------------------------------------------------------
let sug;
await as(B, async () => {
  sug = await add('idea', idea, 'bos-build');
  ok('someone not on the crew only suggests', sug?.status === 'suggested');
  ok('they see their own suggestion', (await q(`select 1 from build_spaces where id = $1`, [sug.id])).length === 1);
  ok('they cannot put it live', /Only the people who run this idea/.test(await fails(() => db.query(`select use_build_space($1)`, [sug.id]))));
  ok('they cannot remove the live one', /can't remove/.test(await fails(() => db.query(`select remove_build_space($1)`, [first.id]))));
});
await asAnon(async () => {
  ok('visitors do not see suggestions', (await q(`select 1 from build_spaces where id = $1`, [sug.id])).length === 0);
});
await as(E, async () => {
  ok('crew members see suggestions', (await q(`select 1 from build_spaces where id = $1`, [sug.id])).length === 1);
});

// --- ages and the switch -----------------------------------------------------------
await as(C, async () => {
  ok('teens cannot add one yet', /18 and over/.test(await fails(() => add('idea', idea, 'teen-tribe'))));
});
await as(D, async () => {
  ok('no age given: asked first', /18 and over/.test(await fails(() => add('idea', idea, 'di-tribe'))));
});
await db.query(`update feature_flags set state = 'off' where key = 'tribecode_builds'`);
await as(A, async () => {
  ok('switch off: nobody can add', /isn't open yet/.test(await fails(() => add('idea', idea, 'later-tribe'))));
});
await db.query(`update feature_flags set state = 'on' where key = 'tribecode_builds'`);

// --- the crew picks a suggestion ----------------------------------------------------
await as(E, async () => {
  const used = (await one(`select (use_build_space($1)).*`, [sug.id]));
  ok('crew puts a suggestion live', used.status === 'live');
  ok('the old live one steps aside as a suggestion', (await one(`select status from build_spaces where id = $1`, [first.id])).status === 'suggested');
  ok('only one is live', (await one(`select count(*)::int n from build_spaces where space_id = $1 and status = 'live'`, [idea])).n === 1);
});
await as(A, async () => {
  const back = await add('idea', idea, 'tool-library');
  ok('adding a suggested name again brings it back live', back.id === first.id && back.status === 'live');
  ok('…and the other one steps aside', (await one(`select status from build_spaces where id = $1`, [sug.id])).status === 'suggested');
});
await as(B, async () => {
  await db.query(`select remove_build_space($1)`, [sug.id]);
  ok('you can remove your own suggestion', (await one(`select count(*)::int n from build_spaces where id = $1`, [sug.id])).n === 0);
});

// --- clubs: members only ------------------------------------------------------------
let clubSpace;
await as(A, async () => {
  clubSpace = await add('group', club, 'tool-crew', 'Tool Crew build');
  ok('club leader adds a live build space', clubSpace.status === 'live');
});
await as(B, async () => {
  ok('members see the club build space', (await q(`select 1 from build_spaces where id = $1`, [clubSpace.id])).length === 1);
  ok('members suggest, not replace', (await add('group', club, 'bo-club-idea')).status === 'suggested');
});
await as(E, async () => {
  ok('non-members do not see it', (await q(`select 1 from build_spaces where id = $1`, [clubSpace.id])).length === 0);
  ok('non-members cannot suggest', /Join the club first/.test(await fails(() => add('group', club, 'outsider-tribe'))));
});
await asAnon(async () => {
  ok('visitors do not see a club build space', (await q(`select 1 from build_spaces where space_type = 'group'`)).length === 0);
});

// --- limits ---------------------------------------------------------------------------
await as(B, async () => {
  for (let i = 0; i < 5; i++) await add('idea', idea, `spare-${i}`);
  ok('five suggestions per idea at most', /already a few suggested/.test(await fails(() => add('idea', idea, 'one-too-many'))));
});
await as(A, async () => {
  for (let i = 0; i < 8; i++) await add('idea', idea, `owner-${i}`);
  ok('ten a day per person', /a lot of build spaces today/.test(await fails(() => add('idea', idea, 'owner-last'))));
});

// --- clean-up ---------------------------------------------------------------------------
await db.query(`delete from ideas where id = $1`, [idea]);
ok('deleting an idea removes its build spaces', (await one(`select count(*)::int n from build_spaces where space_id = $1`, [idea])).n === 0);
await db.query(`delete from groups where id = $1`, [club]);
ok('deleting a club removes its build spaces', (await one(`select count(*)::int n from build_spaces where space_id = $1`, [club])).n === 0);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
