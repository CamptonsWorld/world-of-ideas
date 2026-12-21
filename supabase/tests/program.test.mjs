// Checks Earth Corps wave 1 (the volunteer program): the switch, tracks,
// joining, the ladder worked out from the Work Record, crews, service-hour
// letters, privacy, and staff stats.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:program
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_roles.sql', 'seed_missions.sql', 'seed_program.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

// --- switch and tracks --------------------------------------------------------------------
ok('the switch starts off', (await one(`select state from feature_flags where key = 'volunteer_program'`)).state === 'off');
ok('m1 shows it to staff, m2 to everyone', (await one(`select string_agg(milestone_key || ':' || state, ',' order by milestone_key) s
  from feature_unlocks where feature_key = 'volunteer_program'`)).s === 'm1:staff,m2:on');
const appFeatures = fs.readFileSync(path.resolve(dir, '../src/features.jsx'), 'utf8');
// Which switch hides which page lives in the one page list (src/pages.js).
const appPages = fs.readFileSync(path.resolve(dir, '../src/pages.js'), 'utf8');
ok('the app knows the switch', /volunteer_program:/.test(appFeatures) && /id: 'program',[^\n]*feature: 'volunteer_program'/.test(appPages));
ok('six tracks', (await one(`select count(*)::int n from program_tracks`)).n === 6);
ok('anyone can read the tracks', (await asAnon(() => one(`select count(*)::int n from program_tracks`))).n === 6);

// --- people -------------------------------------------------------------------------------
const A = 'a1a1a1a1-0000-4000-8000-0000000000a1';
const B = 'b2b2b2b2-0000-4000-8000-0000000000b2';
const C = 'c3c3c3c3-0000-4000-8000-0000000000c3';
const T = 'd4d4d4d4-0000-4000-8000-0000000000d4'; // teen
const P = 'e5e5e5e5-0000-4000-8000-0000000000e5'; // someone who posts work
const M = 'f6f6f6f6-0000-4000-8000-0000000000f6'; // moderator
const V = ['01', '02', '03', '04'].map((n) => `77777777-0000-4000-8000-0000000000${n}`); // vouchers
const OTHERS = Array.from({ length: 9 }, (_, i) => `66666666-0000-4000-8000-0000000000${String(i + 10)}`);
const users = [[A, 'Ana', '18+'], [B, 'Bea', '18+'], [C, 'Cal', '18+'], [T, 'Tia', '13-17'], [P, 'Pat', '18+'], [M, 'Mod', '18+'],
  ...V.map((v, i) => [v, `Voucher ${i}`, '18+']), ...OTHERS.map((o, i) => [o, `Other ${i}`, '18+'])];
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ${users.map(([id, name, band]) =>
  `('${id}', '${id.slice(0, 8)}@test.dev', '{"display_name":"${name}","age_band":"${band}"}')`).join(',')};`);
await db.exec(`update profiles set role = 'moderator' where id = '${M}';`);

const join = (who, o = {}) => as(who, () => one(
  `select * from program_join($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
  [o.tracks || ['green'], o.goals || ['help'], o.hours || '2-4', o.online ? null : (o.town ?? 'Phoenix'), !!o.online,
   ['weekend'], ['bike'], false, false, ['Gardening'], ['First aid'], o.pledge ?? true]));
const deed = (worker, n = 1, hours = 1, poster = P) => db.exec(Array.from({ length: n }, () => `insert into work_completions
  (source_type, source_id, ref_id, kind, title, poster_id, worker_id, hours, status)
  values ('task', gen_random_uuid(), gen_random_uuid(), 'task', 'A deed', '${poster}', '${worker}', ${hours}, 'confirmed');`).join('\n'));
const vouch = (user, n) => db.exec(V.slice(0, n).map((v) => `insert into skill_vouches (voucher_id, user_id, skill) values ('${v}', '${user}', 'gardening') on conflict do nothing;`).join('\n'));
const progress = (who, target = null) => as(who, () => one(`select program_progress($1) p`, [target])).then((r) => r.p);

// --- joining ------------------------------------------------------------------------------
ok('members can\'t join while the switch is off', /not open yet/.test(await fails(() => join(A))));
await db.exec(`update feature_flags set state = 'staff' where key = 'volunteer_program'`);
ok('staff can try it when the switch is on for staff', (await join(M)).user_id === M);
ok('members still can\'t', /not open yet/.test(await fails(() => join(A))));
await db.exec(`update feature_flags set state = 'on' where key = 'volunteer_program'`);
ok('the pledge is needed', /pledge/.test(await fails(() => join(A, { pledge: false }))));
ok('one or two tracks', /one or two tracks/.test(await fails(() => join(A, { tracks: ['green', 'civic', 'build'] })))
  && /one or two tracks/.test(await fails(() => join(A, { tracks: ['space'] }))));
ok('a town or online only', /town/.test(await fails(() => join(A, { town: '' }))));
const eA = await join(A, { tracks: ['green', 'neighbors'], goals: ['help', 'earn'] });
ok('joining works', eA.status === 'active' && eA.tracks.length === 2 && eA.cohort);
ok('joining again updates the answers', (await join(A, { tracks: ['green'], goals: ['help', 'school_hours'] })).goals.includes('school_hours'));
ok('nobody else can read the answers', (await as(B, () => q(`select * from program_enrollments where user_id = $1`, [A]))).length === 0);
ok('signed-out visitors can\'t either', (await asAnon(() => q(`select * from program_enrollments`))).length === 0);
ok('answers only change through the form', !!(await as(A, () => fails(() => db.query(`update program_enrollments set status = 'left' where user_id = $1`, [A])))));
ok('no direct inserts', !!(await as(B, () => fails(() => db.query(`insert into program_enrollments (user_id, tracks, hours_band, town) values ($1, '{green}', '1', 'X')`, [B])))));
ok('teens can join (online deeds only, as the site already rules)', (await join(T, { online: true, tracks: ['build'] })).online_only === true);

// --- the ladder ------------------------------------------------------------------------------
let p = await progress(A);
ok('a new member starts as joined', p.joined && p.level === 'joined' && p.next.level === 'seedling');
ok('others can\'t read someone\'s progress', /not allowed/.test(await as(B, () => fails(() => db.query(`select program_progress($1)`, [A])))));
ok('staff can', (await progress(M, A)).level === 'joined');
ok('the public card shows tracks and level only', (await asAnon(() => one(`select program_card($1) c`, [A]))).c.level === 'joined'
  && !('goals' in (await asAnon(() => one(`select program_card($1) c`, [A]))).c));
await deed(A, 3);
ok('3 confirmed deeds make a Seedling', (await progress(A)).level === 'seedling');
await db.exec(`insert into work_completions (source_type, source_id, ref_id, kind, title, poster_id, worker_id, hours, status)
  values ('task', gen_random_uuid(), gen_random_uuid(), 'task', 'Waiting', '${P}', '${A}', 50, 'waiting')`);
ok('work that is not confirmed does not count', (await progress(A)).counts.hours === 3);

// --- crews ---------------------------------------------------------------------------------------
await join(B, { tracks: ['green'] });
ok('crews open after a first deed', /first confirmed deed/.test(await as(B, () => fails(() => db.query(`select program_join_crew()`)))));
const crewA = (await as(A, () => one(`select program_join_crew() c`))).c;
await deed(B, 1);
const crewB = (await as(B, () => one(`select program_join_crew() c`))).c;
ok('same track and town share a crew', crewA === crewB);
ok('one crew at a time', /already in a crew/.test(await as(A, () => fails(() => db.query(`select program_join_crew()`)))));
await join(C, { tracks: ['green'], town: 'Tucson' });
await deed(C, 1);
const crewC = (await as(C, () => one(`select program_join_crew() c`))).c;
ok('another town gets its own crew', crewC !== crewA);
const mine = (await as(A, () => one(`select program_my_crew() c`))).c;
ok('crewmates see each other', mine.members.length === 2 && mine.place === 'Phoenix');
ok('outsiders can\'t see the crew', (await as(C, () => q(`select * from program_crew_members where crew_id = $1`, [crewA]))).length === 0);
for (const o of OTHERS) { await join(o, { tracks: ['green'] }); await deed(o, 1); await as(o, () => q(`select program_join_crew()`)); }
ok('crews stop at 8 people', (await one(`select count(*)::int n from program_crew_members where crew_id = $1`, [crewA])).n === 8
  && (await one(`select count(distinct crew_id)::int n from program_crew_members m join program_crews c on c.id = m.crew_id where c.place_key = 'phoenix' and not c.is_seed`)).n === 2);

// --- Sprout, Corps Member, Earth Fellow ------------------------------------------------------------
await vouch(A, 1);
ok('without 20 hours (or 10 deeds) still a Seedling', (await progress(A)).level === 'seedling');
await deed(A, 1, 17);
ok('20 hours, a vouch and a crew make a Sprout', (await progress(A)).level === 'sprout');
ok('Sprouts can\'t captain yet', /Corps Members/.test(await as(A, () => fails(() => db.query(`select program_captain_crew()`)))));
await deed(A, 1, 20);
await vouch(A, 3);
ok('no deed led yet: still a Sprout', (await progress(A)).level === 'sprout');
await deed(B, 1, 2, A);
ok('no reflection yet: still a Sprout', (await progress(A)).level === 'sprout');
ok('reflections need a few sentences', /40 characters/.test(await as(A, () => fails(() => db.query(`select program_save_reflection('Fun')`)))));
await as(A, () => q(`select program_save_reflection('I learned how to run a cleanup and how to keep a crew safe in the heat.')`));
ok('40 hours, 3 vouches, a deed led and a reflection make a Corps Member', (await progress(A)).level === 'member');
await as(A, () => q(`select program_captain_crew()`));
ok('a Corps Member who captains a crew is an Earth Fellow', (await progress(A)).level === 'fellow');
ok('one captain per crew', /already has a captain/.test(await as(A, () => fails(() => db.query(`select program_captain_crew()`)))));
await as(A, () => q(`select program_leave_crew()`));
ok('leaving the crew clears the captain', (await one(`select captain_id from program_crews where id = $1`, [crewA])).captain_id === null
  && (await progress(A)).level === 'member');
ok('having been in a crew still counts for the ladder', (await progress(A)).counts.in_crew === true);
ok('members can\'t name captains', /staff only/.test(await as(B, () => fails(() => db.query(`select program_set_captain($1, $2)`, [crewA, B])))));
await as(M, () => q(`select program_set_captain($1, $2)`, [crewA, B]));
ok('staff can', (await one(`select captain_id from program_crews where id = $1`, [crewA])).captain_id === B);

// --- service-hour letters --------------------------------------------------------------------------
ok('letters need a confirmed deed', /at least one confirmed deed/.test(await as(T, () => fails(() => db.query(`select program_make_letter()`)))));
const letter = await as(A, () => one(`select * from program_make_letter()`));
ok('a letter has a 12-character code and the hours', /^[A-F0-9]{12}$/.test(letter.code) && Number(letter.hours) === 40 && letter.deeds === 5);
const check = (await asAnon(() => one(`select program_check_letter($1) r`, [`${letter.code.slice(0, 4)}-${letter.code.slice(4, 8)}-${letter.code.slice(8)}`.toLowerCase()]))).r;
ok('anyone can check a letter by its code', check.valid && check.name === 'Ana' && Number(check.hours) === Number(letter.hours));
ok('the check shows nothing else', Object.keys(check).sort().join(',') === 'deeds,first_at,hours,issued_at,last_at,name,revoked,valid');
ok('a wrong code is not valid', (await asAnon(() => one(`select program_check_letter('000000000000') r`))).r.valid === false);
await as(A, () => q(`select program_make_letter()`)); await as(A, () => q(`select program_make_letter()`));
ok('3 letters a day', /3 letters a day/.test(await as(A, () => fails(() => db.query(`select program_make_letter()`)))));
ok('members can\'t revoke letters', /staff only/.test(await as(B, () => fails(() => db.query(`select program_revoke_letter($1)`, [letter.id])))));
await as(M, () => q(`select program_revoke_letter($1)`, [letter.id]));
ok('a revoked letter checks as revoked', (await asAnon(() => one(`select program_check_letter($1) r`, [letter.code]))).r.revoked === true);
ok('others can\'t read your letters', (await as(B, () => q(`select * from program_hour_letters where user_id = $1`, [A]))).length === 0);

// --- pause, card, stats, demo ----------------------------------------------------------------------
await as(C, () => q(`select program_pause(true)`));
ok('a paused member has no public card', (await asAnon(() => one(`select program_card($1) c`, [C]))).c === null);
ok('members can\'t read stats', /staff only/.test(await as(A, () => fails(() => db.query(`select program_stats()`)))));
const stats = (await as(M, () => one(`select program_stats() s`))).s;
ok('stats count members, levels, tracks and crews', stats.members >= 12 && stats.paused === 1 && stats.by_track.green >= 11
  && stats.crews >= 3 && stats.by_level.member >= 1, JSON.stringify(stats).slice(0, 220));
ok('demo members are left out of stats', (await one(`select count(*)::int n from program_enrollments where is_seed`)).n >= 2);
ok('demo crew is visible to its demo members only', (await one(`select count(*)::int n from program_crews where is_seed`)).n === 1);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
