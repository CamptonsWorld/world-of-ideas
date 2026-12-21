// Checks the roles marketplace: posting rules, scam checks, moderation, applying and completing.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:roles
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_roles.sql', 'seed_roles.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (roles seed twice)');

// --- demo roles --------------------------------------------------------------------
ok('demo volunteer roles', (await one(`select count(*)::int n from roles where is_seed and kind = 'volunteer' and status = 'open'`)).n >= 30);
ok('demo paid roles show pay', (await one(`select count(*)::int n from roles where is_seed and kind = 'paid' and status = 'open' and pay_min > 0 and pay_currency = 'USD'`)).n === 3);
ok('demo roles seeded once', (await one(`select count(*)::int n from (select idea_id, title from roles where is_seed group by 1, 2 having count(*) > 1) d`)).n === 0);
ok('demo applications', (await one(`select count(*)::int n from role_applications`)).n >= 10);
ok('demo finished roles paid points', (await one(`select count(*)::int n from impact_events where kind = 'role_completed'`)).n >= 1);
ok('demo in-person roles have a city', (await one(`select count(*)::int n from roles where is_seed and not is_remote and city is null`)).n === 0);
await asAnon(async () => {
  ok('anyone can browse roles', (await q(`select * from list_roles('open')`)).length >= 30);
  ok('filter by paid', (await q(`select * from list_roles('open', 'paid')`)).every((r) => r.kind === 'paid'));
  ok('filter by skill', (await q(`select * from list_roles('open', null, 'data')`)).length >= 1);
  ok('filter in person', (await q(`select * from list_roles('open', null, null, null, false)`)).every((r) => !r.is_remote && r.city));
  ok('visitors do not see scan flags', (await q(`select * from list_roles('open')`)).every((r) => r.scan_flags.length === 0 && !r.can_manage));
  ok('anonymous visitors cannot read applications', !!(await fails(() => db.query(`select * from role_applications`))));
});

// --- people ----------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // idea founder, adult
const C = 'cccccccc-0000-4000-8000-000000000003'; // adult applicant
const D = 'dddddddd-0000-4000-8000-000000000004'; // adult, club leader
const E = 'eeeeeeee-0000-4000-8000-000000000005'; // adult stranger
const F = '88888888-0000-4000-8000-000000000008'; // adult
const M = '99999999-0000-4000-8000-000000000009'; // moderator
const N = '66666666-0000-4000-8000-000000000006'; // no age band yet
const T = '77777777-0000-4000-8000-000000000007'; // teen
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Di","age_band":"18+"}'),
  ('${E}', 'e@test.dev', '{"display_name":"Ed","age_band":"18+"}'),
  ('${F}', 'f@test.dev', '{"display_name":"Fay","age_band":"18+"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Mo","age_band":"18+"}'),
  ('${N}', 'n@test.dev', '{"display_name":"Nell"}'),
  ('${T}', 't@test.dev', '{"display_name":"Tee","age_band":"13-17"}');`);
await db.exec(`update profiles set role = 'moderator' where id = '${M}'`);
let ideaId;
await as(A, async () => {
  await db.query(`insert into ideas (title, category, author_id) values ('Fix the creek', 'ecology', $1)`, [A]);
  ideaId = (await one(`select id from ideas where title = 'Fix the creek'`)).id;
});
const notes = async (uid, type) => (await one(`select count(*)::int n from notifications where user_id = $1 and type = $2`, [uid, type])).n;
const post = (who, o = {}) => as(who, () => one(`select * from create_role($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
  [o.idea === undefined ? ideaId : o.idea, o.group || null, o.title || 'Data volunteer', o.description ?? 'Map the creek with us.',
   o.kind || 'volunteer', o.skills || ['Data', ' data ', 'Mapping'], o.hours ?? 3, o.duration || 'months',
   o.remote ?? true, o.city ?? null, o.openings || 1, o.payMin ?? null, o.payMax ?? null, o.currency ?? null, o.period ?? null]));
const scan = async (text, kind = 'volunteer', min = null, period = null) => (await one(`select woi_role_scan($1, $2, $3, $4) f`, [text, kind, min, period])).f;

// --- scam checks -------------------------------------------------------------------
ok('plain posts pass the scan', (await scan('Help us plan the community garden and run the seed swap.')).length === 0);
ok('scan: fees to apply', (await scan('Pay a small training fee to start')).includes('asks_for_money'));
ok('scan: gift cards and crypto', (await scan('You will buy gift cards for clients')).includes('money_handling'));
ok('scan: moving to WhatsApp', (await scan('Message me on WhatsApp for details')).includes('off_site_contact'));
ok('scan: phone numbers', (await scan('Call 713-555-0182 today')).includes('off_site_contact'));
ok('scan: years are not phone numbers', !(await scan('Runs 2026 - 2027 in two phases')).includes('off_site_contact'));
ok('scan: ID and bank details', (await scan('Send a copy of your passport and your bank details')).includes('asks_for_personal_data'));
ok('scan: too good to be true', (await scan('Guaranteed income, no experience needed')).includes('too_good_to_be_true'));
ok('scan: unreal hourly pay', (await scan('Data entry', 'paid', 250, 'hour')).includes('too_good_to_be_true'));

// --- posting rules -----------------------------------------------------------------
ok('strangers cannot post roles for an idea', /stewards/.test(await fails(() => post(E))));
const vol = await post(A);
ok('stewards post volunteer roles', vol.status === 'open' && vol.kind === 'volunteer');
// 'mapping' is an alias on the shared skills list (20261231905000_skills_vocabulary.sql).
ok('skills are cleaned', JSON.stringify(vol.skills) === JSON.stringify(['data', 'Maps and GIS']), JSON.stringify(vol.skills));
ok('in-person roles need a city', /city/.test(await fails(() => post(A, { remote: false }))));
ok('paid roles need Builder Trust or a verified identity', /Builder Trust/.test(await fails(() => post(A, { kind: 'paid', payMin: 25, period: 'hour', currency: 'USD' }))));
await db.exec(`update profiles set is_verified = true, verified_type = 'person', verified_name = 'Alice' where id = '${A}'`);
ok('paid roles show pay', /show their pay/.test(await fails(() => post(A, { kind: 'paid', title: 'Paid organizer' }))));
ok('paid roles refused while roles_paid is off', /open later/.test(await fails(() => post(A, { kind: 'paid', title: 'Paid organizer', remote: false, city: 'Houston, TX', payMin: 22, payMax: 26, period: 'hour', currency: 'usd' }))));
await db.exec(`update feature_flags set state = 'on' where key = 'roles_paid'`);
const paid = await post(A, { kind: 'paid', title: 'Paid organizer', remote: false, city: 'Houston, TX', payMin: 22, payMax: 26, period: 'hour', currency: 'usd' });
ok('a first paid role waits for a moderator', paid.status === 'review' && paid.pay_currency === 'USD');
await asAnon(async () => {
  ok('roles in review are hidden', (await q(`select id from list_roles('open')`)).every((r) => r.id !== paid.id));
});
await as(A, async () => {
  ok('the poster sees it under mine', (await q(`select status from list_roles('mine') where id = $1`, [paid.id]))[0]?.status === 'review');
  ok('only moderators review', /moderators/.test(await fails(() => db.query(`select review_role($1, true)`, [paid.id]))));
  ok('posters cannot see the review queue', (await q(`select * from list_roles('review')`)).length === 0);
});
await as(M, async () => {
  ok('moderators see the queue', (await q(`select id from list_roles('review')`)).some((r) => r.id === paid.id));
  ok('removing needs a reason', /say why/.test(await fails(() => db.query(`select review_role($1, false)`, [paid.id]))));
  ok('moderator approves', (await one(`select (review_role($1, true)).status s`, [paid.id])).s === 'open');
});
ok('poster told it is live', (await notes(A, 'role_approved')) === 1);
const paid2 = await post(A, { kind: 'paid', title: 'Paid grant writer', payMin: 30, period: 'hour', currency: 'USD' });
ok('later paid roles go live', paid2.status === 'open');
const scam = await post(A, { title: 'Easy volunteer job', description: 'Pay a $50 training fee and contact me on Telegram.' });
ok('flagged posts wait for a moderator', scam.status === 'review' && scam.scan_flags.includes('asks_for_money') && scam.scan_flags.includes('off_site_contact'));
await as(M, async () => {
  ok('moderator removes with a reason', (await one(`select (review_role($1, false, 'Roles can''t ask for fees.')).status s`, [scam.id])).s === 'removed');
});
ok('poster told why', (await one(`select message from notifications where user_id = $1 and type = 'role_removed'`, [A])).message.includes('ask for fees'));
await as(A, async () => {
  ok('removed roles cannot be edited back', /removed/.test(await fails(() => db.query(`select update_role($1, 'Easy job', 'Fine now', '{}', 2, 'weeks', true, null, 1)`, [scam.id]))));
  const edited = await one(`select * from update_role($1, $2, 'Now with a WhatsApp group for applicants', '{data}', 3, 'months', true, null, 1)`, [vol.id, vol.title]);
  ok('new scam signs send a live role back to review', edited.status === 'review');
});
await as(M, async () => { await db.query(`select review_role($1, true)`, [vol.id]); });
await as(E, async () => {
  ok('cannot write roles directly', !!(await fails(() => db.query(`insert into roles (idea_id, poster_id, title) values ($1, $2, 'x')`, [ideaId, E]))));
  ok('cannot write applications directly', !!(await fails(() => db.query(`insert into role_applications (role_id, applicant_id, message) values ($1, $2, 'hi')`, [vol.id, E]))));
});

// --- applying ----------------------------------------------------------------------
const apply = (who, roleId, msg = 'I map rivers for fun.') => as(who, () => one(`select * from apply_to_role($1, $2)`, [roleId, msg]));
ok('a message is needed', /good fit/.test(await fails(() => apply(C, vol.id, '  '))));
ok('apply', (await apply(C, vol.id)).status === 'applied');
ok('poster told about applications', (await notes(A, 'role_application')) === 1);
ok('no double applications', /already applied/.test(await fails(() => apply(C, vol.id))));
ok('posters cannot apply to their own role', /you posted/.test(await fails(() => apply(A, vol.id))));
ok('teens can apply to remote volunteer roles', (await apply(T, vol.id)).status === 'applied');
ok('teens cannot apply to paid roles', /adults/.test(await fails(() => apply(T, paid2.id))));
ok('paid roles ask for an age first', /confirm your age/.test(await fails(() => apply(N, paid2.id))));
await db.exec(`insert into user_blocks (blocker_id, blocked_id) values ('${A}', '${E}')`);
ok('blocked people cannot apply', /can't apply/.test(await fails(() => apply(E, vol.id))));
await as(C, async () => {
  ok('withdraw', (await one(`select (withdraw_application($1)).status s`, [vol.id])).s === 'withdrawn');
});
ok('apply again after withdrawing', (await apply(C, vol.id)).status === 'applied');
await as(C, async () => {
  ok('applicants see what they applied to', (await one(`select my_status from list_roles('applied') where id = $1`, [vol.id])).my_status === 'applied');
  ok('applicants only see their own application', (await q(`select applicant_id from role_applications where role_id = $1`, [vol.id])).every((r) => r.applicant_id === C));
  ok('applicants cannot read the applicant list', (await q(`select * from list_role_applications($1)`, [vol.id])).length === 0);
});

// --- deciding and finishing --------------------------------------------------------
const appC = (await one(`select id from role_applications where role_id = $1 and applicant_id = $2`, [vol.id, C])).id;
await as(C, async () => {
  ok('applicants cannot decide', /only the team/.test(await fails(() => db.query(`select decide_application($1, 'accepted')`, [appC]))));
});
await as(A, async () => {
  const list = await q(`select * from list_role_applications($1)`, [vol.id]);
  ok('team sees applicants with Trust', list.length === 2 && list.every((r) => typeof r.trust === 'number'));
  ok('shortlist', (await one(`select (decide_application($1, 'shortlisted')).status s`, [appC])).s === 'shortlisted');
  ok('accept', (await one(`select (decide_application($1, 'accepted')).status s`, [appC])).s === 'accepted');
});
ok('applicant told', (await notes(C, 'role_shortlisted')) === 1 && (await notes(C, 'role_accepted')) === 1);
ok('accepted people join the crew', (await one(`select level, role from commitments where space_type = 'idea' and space_id = $1 and user_id = $2`, [ideaId, C])).level === 'crew');
ok('a full role is marked filled', (await one(`select status from roles where id = $1`, [vol.id])).status === 'filled');
ok('others told it was filled', (await notes(T, 'role_filled')) === 1);
await asAnon(async () => {
  ok('filled roles leave the marketplace', (await q(`select id from list_roles('open')`)).every((r) => r.id !== vol.id));
});
const before = (await one(`select impact_points from profiles where id = $1`, [C])).impact_points;
await as(A, async () => {
  ok('complete the work', (await one(`select (complete_role_work($1)).status s`, [appC])).s === 'completed');
  ok('only once', /accepted/.test(await fails(() => db.query(`select complete_role_work($1)`, [appC]))));
});
ok('volunteer roles pay 50 points', (await one(`select impact_points from profiles where id = $1`, [C])).impact_points === before + 50);
ok('points name the role', (await one(`select note from impact_events where user_id = $1 and kind = 'role_completed'`, [C])).note === vol.title);

const appF = (await apply(F, paid2.id)).id;
await as(A, async () => {
  await db.query(`select decide_application($1, 'accepted')`, [appF]);
  await db.query(`select complete_role_work($1)`, [appF]);
});
ok('paid roles pay money, not points', (await one(`select count(*)::int n from impact_events where user_id = $1 and kind = 'role_completed'`, [F])).n === 0);
ok('but count as completed', (await one(`select status from role_applications where id = $1`, [appF])).status === 'completed');

// --- reports pause a role --------------------------------------------------------------
const report = (who, id) => as(who, () => db.query(`select report_role($1, 'Looks like a scam')`, [id]));
await report(C, paid.id); await report(C, paid.id); await report(D, paid.id);
ok('two reporters do not pause it', (await one(`select status from roles where id = $1`, [paid.id])).status === 'open');
await report(F, paid.id);
ok('three reporters pause it', (await one(`select status from roles where id = $1`, [paid.id])).status === 'review');
ok('poster told it is paused', (await notes(A, 'role_paused')) === 1);
await as(M, async () => { await db.query(`select review_role($1, true, 'Checked with the team')`, [paid.id]); });
ok('reports closed on review', (await one(`select count(*)::int n from reports where target_type = 'role' and target_id = $1 and status = 'open'`, [paid.id])).n === 0);

// --- club roles ------------------------------------------------------------------------
const club = (await one(`select id from groups where is_public and is_seed limit 1`)).id;
await db.exec(`insert into group_members (group_id, user_id, role) values ('${club}', '${D}', 'co_lead') on conflict (group_id, user_id) do update set role = 'co_lead'`);
const clubRole = await post(D, { idea: null, group: club, title: 'Club newsletter editor' });
ok('club leaders post club roles', clubRole.group_id === club && clubRole.status === 'open');
const appE = (await apply(E, clubRole.id, 'I edit newsletters.')).id;
await as(D, async () => { await db.query(`select decide_application($1, 'accepted')`, [appE]); });
ok('accepted people join the club', (await one(`select count(*)::int n from group_members where group_id = $1 and user_id = $2`, [club, E])).n === 1);

await as(A, async () => {
  ok('close a role', (await one(`select (close_role($1, 'closed')).status s`, [paid2.id])).s === 'closed');
  ok('one role by id', (await q(`select id from list_roles('open', null, null, null, null, null, null, null, null, 50, $1)`, [paid2.id])).length === 1);
});

console.log(failed ? `\n${failed} roles check(s) failed` : '\nall roles checks passed');
process.exit(failed ? 1 : 0);
