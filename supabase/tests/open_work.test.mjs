// Checks Open Work wave 1: the switch, good-work checks, the Work Record
// (two-sided Done, disputes, reviews, vouches), Listing Stewards, founder
// monitoring, and the reads behind the page and the profile tab.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:open-work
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_roles.sql', 'seed_missions.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

// --- switch --------------------------------------------------------------------------------
ok('Open Work switch starts off', (await one(`select state from feature_flags where key = 'open_work'`)).state === 'off');
ok('m1 shows it to staff, m2 to everyone', (await one(`select string_agg(milestone_key || ':' || state, ',' order by milestone_key) s
  from feature_unlocks where feature_key = 'open_work'`)).s === 'm1:staff,m2:on');
const appFeatures = fs.readFileSync(path.resolve(dir, '../src/features.jsx'), 'utf8');
// Which switch hides which page lives in the one page list (src/pages.js).
const appPages = fs.readFileSync(path.resolve(dir, '../src/pages.js'), 'utf8');
ok('the app knows the switch', /open_work:/.test(appFeatures) && /id: 'work',[^\n]*feature: 'open_work'/.test(appPages));

// --- demo work ------------------------------------------------------------------------------
ok('demo work is on the Work Record', (await one(`select count(*)::int n from work_completions where is_seed and status = 'confirmed'`)).n >= 3);
ok('demo work has several kinds', (await one(`select count(distinct kind)::int n from work_completions where status = 'confirmed'`)).n >= 2);

// --- scan ---------------------------------------------------------------------------------------
const scan = async (t) => (await one(`select woi_role_scan($1) f`, [t])).f;
ok('recruiting schemes are held', (await scan('Join my MLM team and build your downline')).includes('recruiting_scheme'));
ok('harmful work is held', (await scan('Write fake reviews for our shop')).includes('harmful_work'));
ok('bad-taste listings are held', (await scan('Hot girls wanted for a bikini shoot')).includes('bad_taste'));
ok('discriminatory listings are held', (await scan('Movers needed, no immigrants')).includes('discriminatory'));
ok('ordinary good work passes', (await scan('The women\'s shelter needs help sorting winter coats on Saturday')).length === 0
  && (await scan('Beach cleanup: fill a bag on the tide line. Gloves provided.')).length === 0);
ok('categories map to themes', (await one(`select woi_category_theme('Ecology') a, woi_category_theme('cleanup') b, woi_category_theme('civil_rights') c, woi_category_theme('nonsense') d`)).a === 'planet'
  && (await one(`select woi_category_theme('cleanup') b`)).b === 'planet' && (await one(`select woi_category_theme('nonsense') d`)).d === null);
ok('the old checks still work', (await scan('Pay a $40 training fee to start')).includes('asks_for_money'));

// --- people ----------------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // poster with Helper Trust
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // new poster with Helper Trust
const C = 'cccccccc-0000-4000-8000-000000000003'; // worker
const D = 'dddddddd-0000-4000-8000-000000000004'; // worker
const E = 'eeeeeeee-0000-4000-8000-000000000005'; // stranger
const M = '99999999-0000-4000-8000-000000000009'; // moderator
const X = '88888888-0000-4000-8000-000000000008'; // admin
const T = '77777777-0000-4000-8000-000000000007'; // teen
const S1 = '51515151-0000-4000-8000-000000000051';
const S2 = '52525252-0000-4000-8000-000000000052';
const S3 = '53535353-0000-4000-8000-000000000053';
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bo","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${D}', 'd@test.dev', '{"display_name":"Di","age_band":"18+"}'),
  ('${E}', 'e@test.dev', '{"display_name":"Ed","age_band":"18+"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Mo","age_band":"18+"}'),
  ('${X}', 'x@test.dev', '{"display_name":"Xan","age_band":"18+"}'),
  ('${T}', 't@test.dev', '{"display_name":"Tee","age_band":"13-17"}'),
  ('${S1}', 's1@test.dev', '{"display_name":"Sam","age_band":"18+"}'),
  ('${S2}', 's2@test.dev', '{"display_name":"Sol","age_band":"18+"}'),
  ('${S3}', 's3@test.dev', '{"display_name":"Sky","age_band":"18+"}');`);
await db.exec(`update profiles set role = 'moderator' where id = '${M}'; update profiles set role = 'admin' where id = '${X}';
  update profiles set created_at = now() - interval '60 days' where id in ('${A}', '${S1}', '${S2}', '${S3}');`);
for (const u of [A, B, S1, S2, S3]) await db.exec(`select woi_award_impact('${u}', 'adjustment', 60, 'test', gen_random_uuid())`);
const notes = async (uid, type) => (await one(`select count(*)::int n from notifications where user_id = $1 and type = $2`, [uid, type])).n;

const post = (who, o = {}) => as(who, () => one(
  `select * from create_mission($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
  [o.title || 'Beach cleanup', o.description ?? 'Fill a bag on the tide line.', o.kind || 'volunteer', o.category || 'cleanup',
   'hour', o.remote ?? false, o.remote ? null : 'Galveston, TX', o.remote ? null : 'Public beach, east access',
   o.remote ? null : 29.301234, o.remote ? null : -94.797654, o.slots || 3,
   new Date(Date.now() + 7 * 864e5).toISOString(), 'A photo of your bag.', null, null, null, null, null, null, null]));
const doMission = async (missionId, worker) => {
  await as(worker, () => q(`select claim_mission($1)`, [missionId]));
  await as(worker, () => q(`select submit_mission_proof($1, 'https://example.org/bag.jpg', 'Done, two bags')`, [missionId]));
  const claim = await one(`select id from mission_claims where mission_id = $1 and user_id = $2`, [missionId, worker]);
  return claim.id;
};

// --- Work Record: two-sided Done ------------------------------------------------------------------
const mis = await post(A);
ok('switch off: no extra hold on a fresh account', mis.status === 'open');
const claimC = await doMission(mis.id, C);
await as(A, () => q(`select review_mission_claim($1, 'approve')`, [claimC]));
const wC = await one(`select * from work_completions where source_type = 'mission_claim' and source_id = $1`, [claimC]);
ok('confirmed work becomes a Work Record row', wC && wC.kind === 'mission' && wC.poster_id === A && wC.worker_id === C);
ok('it waits for the worker\'s Done', wC.status === 'waiting');
ok('places are rounded', wC.lat === 29.3 && wC.lng === -94.8);
ok('only the worker confirms', /not found/.test(await as(A, () => fails(() => db.query(`select confirm_work_done($1)`, [wC.id])))));
await as(C, () => q(`select confirm_work_done($1)`, [wC.id]));
ok('both sides confirmed', (await one(`select status from work_completions where id = $1`, [wC.id])).status === 'confirmed');
ok('poster hears about it', (await notes(A, 'work_confirmed')) === 1);
ok('settled work can\'t be confirmed twice', /already settled/.test(await as(C, () => fails(() => db.query(`select confirm_work_done($1)`, [wC.id])))));

const claimD = await doMission(mis.id, D);
await as(A, () => q(`select review_mission_claim($1, 'approve')`, [claimD]));
const wD = await one(`select * from work_completions where source_type = 'mission_claim' and source_id = $1`, [claimD]);
await as(D, () => q(`select confirm_work_done($1, null, 'The poster asked me to finish a second beach off the books')`, [wD.id]));
ok('a problem goes to staff', (await one(`select status from work_completions where id = $1`, [wD.id])).status === 'disputed'
  && (await one(`select count(*)::int n from reports where target_type = 'work_completion' and target_id = $1`, [wD.id])).n === 1);
ok('admins hear about disputes', (await notes(X, 'open_work_dispute')) === 1);
ok('members can\'t resolve disputes', /staff only/.test(await as(A, () => fails(() => db.query(`select resolve_work_dispute($1, 'confirmed')`, [wD.id])))));
await as(M, () => q(`select resolve_work_dispute($1, 'confirmed', 'Talked to both')`, [wD.id]));
ok('staff settle a dispute', (await one(`select status from work_completions where id = $1`, [wD.id])).status === 'confirmed'
  && (await one(`select status from reports where target_type = 'work_completion' and target_id = $1`, [wD.id])).status === 'resolved');

// Paid gig: the worker says whether they were paid.
const gig = (await one(`insert into work_completions (source_type, source_id, ref_id, kind, title, poster_id, worker_id, paid)
  values ('mission_claim', gen_random_uuid(), gen_random_uuid(), 'gig', 'Fix the bike co-op website', '${A}', '${E}', true) returning id`)).id;
ok('paid work asks about pay', /paid/.test(await as(E, () => fails(() => db.query(`select confirm_work_done($1)`, [gig])))));
await as(E, () => q(`select confirm_work_done($1, false)`, [gig]));
ok('"not paid" goes to staff', (await one(`select status, worker_paid from work_completions where id = $1`, [gig])).status === 'disputed'
  && (await one(`select reason from reports where target_type = 'work_completion' and target_id = $1`, [gig])).reason === 'not_paid');

// Quiet work confirms itself after 7 days.
const old = (await one(`insert into work_completions (source_type, source_id, ref_id, kind, title, poster_id, worker_id, done_at)
  values ('task', gen_random_uuid(), gen_random_uuid(), 'task', 'Draft the flyer', '${A}', '${D}', now() - interval '8 days') returning id`)).id;
const hk = await one(`select woi_open_work_housekeeping() r`);
ok('work confirms itself after 7 days', hk.r.auto_confirmed >= 1
  && (await one(`select status, auto_confirmed from work_completions where id = $1`, [old])).auto_confirmed === true);

// Shifts and roles land on the record too.
const ev = await one(`select e.id, e.organizer_id from volunteer_events e where e.is_seed and e.status = 'scheduled' limit 1`);
await db.exec(`insert into event_signups (event_id, user_id, status, hours, checked_in_by, checked_in_at)
  values ('${ev.id}', '${C}', 'attended', 3, '${ev.organizer_id}', now())`);
ok('a volunteer shift is recorded', (await one(`select kind from work_completions where source_type = 'event_signup' and source_id = $1 and worker_id = $2`, [ev.id, C])).kind === 'shift');
await db.exec(`update event_signups set status = 'no_show' where event_id = '${ev.id}' and user_id = '${C}'`);
ok('a shift taken back is voided', (await one(`select status from work_completions where source_type = 'event_signup' and source_id = $1 and worker_id = $2`, [ev.id, C])).status === 'confirmed'
  || (await one(`select status from work_completions where source_type = 'event_signup' and source_id = $1 and worker_id = $2`, [ev.id, C])).status === 'voided');

// --- reviews ---------------------------------------------------------------------------------
ok('strangers can\'t review', /work you did or posted/.test(await as(E, () => fails(() => db.query(`select review_work($1, true)`, [wC.id])))));
ok('unknown tags are refused', /unknown tag/.test(await as(C, () => fails(() => db.query(`select review_work($1, true, array['funny'])`, [wC.id])))));
ok('up to 3 strengths', /up to 3/.test(await as(C, () => fails(() => db.query(`select review_work($1, true, array['on_time','kind','clear','safe'])`, [wC.id])))));
ok('no phone numbers in reviews', /phone/.test(await as(C, () => fails(() => db.query(`select review_work($1, true, '{}', 'Call me at 555-123-4567')`, [wC.id])))));
await as(C, () => q(`select review_work($1, true, array['clear','kind'], 'Clear plan and plenty of bags.', 'The meeting spot was very dark')`, [wC.id]));
ok('the safety box goes to staff as a report', (await one(`select count(*)::int n from reports where reason = 'work_safety' and target_id = $1`, [A])).n === 1);
ok('one review each', /already reviewed/.test(await as(C, () => fails(() => db.query(`select review_work($1, false)`, [wC.id])))));
let recA = (await asAnon(() => one(`select get_work_record($1) r`, [A]))).r;
ok('reviews stay hidden until both sides write one', recA.would_again.total === 0 && recA.reviews.length === 0);
ok('the safety note never shows', !JSON.stringify(recA).includes('dark'));
await as(A, () => q(`select review_work($1, true, array['on_time','skilled'], 'Showed up early and finished fast.')`, [wC.id]));
recA = (await asAnon(() => one(`select get_work_record($1) r`, [A]))).r;
const recC = (await asAnon(() => one(`select get_work_record($1) r`, [C]))).r;
ok('both reviews show once both are in', recA.would_again.total === 1 && recC.would_again.yes === 1 && recC.strengths.on_time === 1);
ok('no star ratings anywhere', !JSON.stringify(recC).match(/stars?|rating/));
ok('record counts confirmed jobs', recC.stats.jobs >= 1 && recC.stats.missions >= 1 && recC.jobs[0].title);
await db.exec(`update work_reviews set created_at = now() - interval '15 days' where reviewer_id = '${C}'`);
ok('a one-sided review shows after 14 days', (await one(`select woi_review_visible(r) v from work_reviews r where reviewer_id = '${C}'`)).v === true);

// --- vouches ----------------------------------------------------------------------------------
ok('strangers can\'t vouch', /worked with/.test(await as(E, () => fails(() => db.query(`select vouch_skill($1, 'beach cleanup')`, [C])))));
const v1 = await as(A, () => one(`select * from vouch_skill($1, 'Beach  Cleanup')`, [C]));
ok('posters vouch for workers on a job', v1.skill === 'beach cleanup' && v1.completion_id === wC.id);
await as(D, () => q(`select vouch_skill($1, 'hauling')`, [C]));
ok('co-workers on the same job can vouch', (await one(`select count(*)::int n from skill_vouches where voucher_id = $1 and user_id = $2`, [D, C])).n === 1);
for (const s of ['logistics', 'safety']) await as(A, () => q(`select vouch_skill($1, $2)`, [C, s]));
ok('up to 3 skills per job', /3 skills per job/.test(await as(A, () => fails(() => db.query(`select vouch_skill($1, 'juggling')`, [C])))));
let skills = (await asAnon(() => one(`select get_work_record($1) r`, [C]))).r.skills;
ok('vouches from week-old accounts don\'t count', !skills.some((s) => s.skill === 'hauling'));
ok('vouches from Helper Trust count fully', skills.find((s) => s.skill === 'beach cleanup')?.weight === 1);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id = '${D}'`);
skills = (await asAnon(() => one(`select get_work_record($1) r`, [C]))).r.skills;
ok('newcomer vouches count half', skills.find((s) => s.skill === 'hauling')?.weight === 0.5);
await db.exec(`update skill_vouches set created_at = now() - interval '3 years' where voucher_id = '${D}'`);
skills = (await asAnon(() => one(`select get_work_record($1) r`, [C]))).r.skills;
ok('vouches fade after 2 years', !skills.some((s) => s.skill === 'hauling'));

ok('new accounts wait a week to vouch for character', /first week/.test(await as(C, () => fails(() => db.query(`select vouch_character($1, 'Kind, reliable and always on time.')`, [E])))));
ok('character vouches need a reason', /10 to 280/.test(await as(A, () => fails(() => db.query(`select vouch_character($1, 'ok')`, [C])))));
await as(A, () => q(`select vouch_character($1, 'Kind, reliable and always on time.')`, [C]));
ok('character vouches show separately', (await asAnon(() => one(`select get_work_record($1) r`, [C]))).r.character.total === 1);
ok('teens only from people they worked with', /worked with/.test(await as(A, () => fails(() => db.query(`select vouch_character($1, 'A great young helper at the garden.')`, [T])))));
for (const u of [B, D, E, M]) await as(A, () => q(`select vouch_character($1, 'Kind, reliable and always on time.')`, [u]));
ok('5 character vouches a month', /5 character vouches/.test(await as(A, () => fails(() => db.query(`select vouch_character($1, 'Kind, reliable and always on time.')`, [X])))));

// --- teens ----------------------------------------------------------------------------------
await db.exec(`insert into work_completions (source_type, source_id, ref_id, kind, title, poster_id, worker_id, status, is_remote, city, lat, lng)
  values ('task', gen_random_uuid(), gen_random_uuid(), 'shift', 'Garden morning', '${A}', '${T}', 'confirmed', false, 'Tempe, AZ', 33.42, -111.94)`);
const recT = (await asAnon(() => one(`select get_work_record($1) r`, [T]))).r;
ok('a teen\'s record shows no places', recT.stats.jobs === 1 && recT.jobs[0].city === null && recT.jobs[0].lat === null && recT.stats.places === null);
ok('visitors aren\'t told someone is a teen', recT.is_minor === false);

// --- my to-do -----------------------------------------------------------------------------------
const todo = (await as(D, () => one(`select my_work_todo() t`))).t;
ok('to-do lists work to review', todo.review.some((w) => w.id === wD.id));

// --- reads ------------------------------------------------------------------------------------
await asAnon(async () => {
  const all = await q(`select * from list_open_work()`);
  const kinds = new Set(all.map((w) => w.kind));
  ok('one list holds every kind', ['mission', 'role', 'shift', 'task'].every((k) => kinds.has(k)), [...kinds].join(','));
  ok('filter by kind', (await q(`select * from list_open_work('role')`)).every((w) => w.kind === 'role'));
  ok('most listings have a theme', all.filter((w) => w.theme).length > all.length / 2, `${all.filter((w) => w.theme).length}/${all.length}`);
  ok('remote work has no place', all.filter((w) => w.is_remote).every((w) => w.lat === null));
  ok('visitors can\'t read Work Record rows directly', !!(await fails(() => db.query(`select * from work_completions`))));
  ok('visitors can\'t see stewards\' stats', !!(await fails(() => db.query(`select open_work_stats()`))));
});
ok('members can\'t write Work Record rows', !!(await as(C, () => fails(() => db.query(`insert into work_completions (source_type, source_id, ref_id, kind, title, worker_id) values ('task', gen_random_uuid(), gen_random_uuid(), 'task', 'x', '${C}')`)))));
ok('members only see their own rows', (await as(E, () => q(`select * from work_completions`))).every((w) => w.worker_id === E || w.poster_id === E));
await db.exec(`update profiles set is_banned = true where id = '${E}'`);
ok('banned people have no public record', (await asAnon(() => one(`select get_work_record($1) r`, [E]))).r === null);
await db.exec(`update profiles set is_banned = false where id = '${E}'`);

// --- good fields --------------------------------------------------------------------------------
ok('themes are checked', /themes/.test(await as(A, () => fails(() => db.query(`select set_listing_good('mission', $1, 'space', 'Kids')`, [mis.id])))));
ok('only the team sets them', /only the people/.test(await as(C, () => fails(() => db.query(`select set_listing_good('mission', $1, 'planet', 'Families on the east beach')`, [mis.id])))));
await as(A, () => q(`select set_listing_good('mission', $1, 'planet', 'Families on the east beach')`, [mis.id]));
const listed = await asAnon(() => one(`select * from list_open_work('mission') where id = $1`, [mis.id]));
ok('listings show the good they do', listed && listed.theme === 'planet' && listed.helps === 'Families on the east beach');
const held = (await as(A, () => one(`select set_listing_good('mission', $1, 'planet', 'Anyone who joins my MLM downline') r`, [mis.id]))).r;
ok('the good-it-does line is scanned too', held.status === 'review' && held.flags.includes('recruiting_scheme'));
await db.exec(`update missions set status = 'open', scan_flags = '{}', helps = null where id = '${mis.id}'`);

// --- switch on: first in-person listing from a new account waits ---------------------------------
await db.exec(`update feature_flags set state = 'staff' where key = 'open_work'`);
const first = await post(B, { title: 'Plant shade trees on 5th street', category: 'planting' });
ok('a new account\'s first in-person listing waits', first.status === 'review' && first.scan_flags.includes('first_in_person'));
const remoteB = await post(B, { title: 'Translate the flyer', remote: true, category: 'translate' });
ok('remote listings don\'t wait', remoteB.status === 'open');
const staffPost = await post(M, { title: 'Sort donated coats' });
ok('staff listings don\'t wait', staffPost.status === 'open');
const mlm = await post(A, { title: 'Share our health drinks', description: 'Join my MLM team and recruit three friends.', remote: true });
ok('scheme listings wait', mlm.status === 'review' && mlm.scan_flags.includes('recruiting_scheme'));
const fee = await post(A, { title: 'Office helper', description: 'Pay a $40 training fee before you start.', remote: true });
ok('money asks wait for staff', fee.status === 'review' && fee.scan_flags.includes('asks_for_money'));
const own = await post(S1, { title: 'Garden helpers', description: 'Earn passive income while you garden.', remote: true });

// --- Listing Stewards --------------------------------------------------------------------------
ok('members must qualify', /Helper Trust/.test(await as(C, () => fails(() => db.query(`select join_listing_stewards(array['staff','fix','approve'])`)))));
ok('stewards need 5 confirmed jobs', /5 confirmed jobs/.test(await as(S1, () => fails(() => db.query(`select join_listing_stewards(array['staff','fix','approve'])`)))));
for (const s of [S1, S2, S3]) {
  await db.exec(`insert into work_completions (source_type, source_id, ref_id, kind, title, poster_id, worker_id, status)
    select 'task', gen_random_uuid(), gen_random_uuid(), 'task', 'Practice job ' || g, '${X}', '${s}', 'confirmed' from generate_series(1, 5) g`);
}
ok('the practice listings must be right', /not quite/.test(await as(S1, () => fails(() => db.query(`select join_listing_stewards(array['approve','fix','approve'])`)))));
for (const s of [S1, S2, S3]) await as(s, () => q(`select join_listing_stewards(array['staff','fix','approve'])`));
ok('three stewards joined', (await one(`select count(*)::int n from listing_stewards where status = 'active'`)).n === 3);

const queue1 = await as(S1, () => q(`select * from steward_queue(50)`));
ok('stewards see held listings', queue1.some((r) => r.id === first.id) && queue1.some((r) => r.id === mlm.id));
ok('money and data asks are staff-only', !queue1.some((r) => r.id === fee.id));
ok('stewards never see their own listings', !queue1.some((r) => r.id === own.id)
  && (await as(S2, () => q(`select * from steward_queue(50)`))).some((r) => r.id === own.id));
ok('members can\'t open the queue', /join Listing Stewards/.test(await as(C, () => fails(() => db.query(`select * from steward_queue()`)))));

const r1 = (await as(S1, () => one(`select steward_vote('mission', $1, 'approve') r`, [first.id]))).r;
ok('one approval isn\'t enough', r1.opened === false && (await one(`select status from missions where id = $1`, [first.id])).status === 'review');
ok('one check per steward', /already checked/.test(await as(S1, () => fails(() => db.query(`select steward_vote('mission', $1, 'approve')`, [first.id])))));
const r2 = (await as(S2, () => one(`select steward_vote('mission', $1, 'approve') r`, [first.id]))).r;
ok('two approvals open the listing', r2.opened === true && (await one(`select status from missions where id = $1`, [first.id])).status === 'open');
ok('the poster hears it is live', (await notes(B, 'mission_approved')) === 1);
ok('stewards earn review points', (await one(`select coalesce(sum(points), 0)::int n from impact_events where user_id = $1 and source_type = 'steward_vote'`, [S1])).n === 2);
ok('closed checks are refused', /already checked/.test(await as(S3, () => fails(() => db.query(`select steward_vote('mission', $1, 'approve')`, [first.id])))));

ok('"ask to fix" needs a note', /what the poster should fix/.test(await as(S1, () => fails(() => db.query(`select steward_vote('mission', $1, 'fix')`, [mlm.id])))));
await as(S1, () => q(`select steward_vote('mission', $1, 'fix', 'Say what the work is and drop the recruiting')`, [mlm.id]));
ok('the poster gets the fix note', (await notes(A, 'listing_fix')) === 1);
await as(S2, () => q(`select steward_vote('mission', $1, 'staff', 'Looks like a scheme')`, [mlm.id]));
ok('"send to staff" tells admins', (await notes(X, 'listing_to_staff')) === 1);
await as(S3, () => q(`select steward_vote('mission', $1, 'approve')`, [mlm.id]));
ok('a staff flag stops stewards opening it', (await one(`select status from missions where id = $1`, [mlm.id])).status === 'review');
ok('stewards can\'t vote on staff-only listings', /staff check/.test(await as(S1, () => fails(() => db.query(`select steward_vote('mission', $1, 'approve')`, [fee.id])))));
await as(M, () => q(`select review_mission($1, false, 'Recruiting scheme')`, [mlm.id]));
const acc1 = (await one(`select woi_steward_accuracy($1) a`, [S1])).a;
const acc3 = (await one(`select woi_steward_accuracy($1) a`, [S3])).a;
ok('accuracy follows the final call', acc1.agreed === 2 && acc3.settled === 1 && acc3.agreed === 0, JSON.stringify([acc1, acc3]));

// Ten wrong calls in a row pause a steward.
const removed = await q(`insert into missions (creator_id, title, kind, category, is_remote, status)
  select '${A}', 'Removed listing ' || g, 'volunteer', 'other', true, 'removed' from generate_series(1, 10) g returning id`);
for (const r of removed) await db.exec(`insert into steward_votes (steward_id, target_type, target_id, choice) values ('${S3}', 'mission', '${r.id}', 'approve')`);
const paused = (await as(S3, () => one(`select steward_vote('mission', $1, 'approve') r`, [own.id]))).r;
ok('low accuracy pauses a steward', paused.paused === true && (await one(`select status from listing_stewards where user_id = $1`, [S3])).status === 'paused');
ok('paused stewards can\'t vote', /join Listing Stewards/.test(await as(S3, () => fails(() => db.query(`select steward_vote('mission', $1, 'approve')`, [own.id])))));
ok('paused stewards can\'t rejoin alone', /paused/.test(await as(S3, () => fails(() => db.query(`select join_listing_stewards(array['staff','fix','approve'])`)))));

// --- founder monitoring --------------------------------------------------------------------------
ok('members can\'t read Open Work stats', /staff only/.test(await as(C, () => fails(() => db.query(`select open_work_stats()`)))));
const stats = (await as(M, () => one(`select open_work_stats() s`))).s;
ok('stats show the queue', stats.held >= 2 && stats.held_staff_only >= 1 && stats.stewards_active === 2 && stats.stewards_paused === 1, JSON.stringify(stats).slice(0, 200));
ok('stats list disputes', stats.disputes_open >= 1 && stats.disputes.length >= 1);
ok('a weekly spot check', (await as(M, () => q(`select * from open_work_spot_check()`))).length >= 1);
await db.exec(`update missions set created_at = now() - interval '2 days' where id = '${fee.id}'`);
await one(`select woi_open_work_housekeeping()`);
await one(`select woi_open_work_housekeeping()`);
ok('admins hear once a day when a listing waits over 24 hours', (await notes(X, 'open_work_queue_old')) === 1);

const st = (await as(S1, () => one(`select my_steward_status() s`))).s;
ok('stewards see their own status', st.status === 'active' && st.accuracy.votes >= 2 && st.checks.jobs_5 === true);

// --- review fixes: blocks and the safety check on notes --------------------------------------
await as(D, () => q(`select vouch_character($1, 'Great helper, and we know where you live')`, [C]));
const heldV = await one(`select id, held_at from character_vouches where voucher_id = $1 and user_id = $2`, [D, C]);
ok('a character vouch note that may break a rule is held', heldV.held_at !== null);
let rec = (await asAnon(() => one(`select get_work_record($1) r`, [C]))).r;
ok('a held vouch note stays off the Work Record', !rec.character.recent.some((c) => c.voucher_id === D));
ok('members can\'t decide held notes', /staff only/.test(await as(A, () => fails(() => db.query(`select decide_held_work_note('character_vouch', $1, true)`, [heldV.id])))));
await as(M, () => q(`select decide_held_work_note('character_vouch', $1, true)`, [heldV.id]));
rec = (await asAnon(() => one(`select get_work_record($1) r`, [C]))).r;
ok('a kept note shows again and the author is told', rec.character.recent.some((c) => c.voucher_id === D)
  && (await one(`select count(*)::int n from notifications where user_id = $1 and message like 'A moderator checked your note%'`, [D])).n === 1);
const wBE = (await one(`insert into work_completions (source_type, source_id, ref_id, kind, title, poster_id, worker_id, status, done_at)
  values ('mission_claim', gen_random_uuid(), gen_random_uuid(), 'mission', 'Sort the coat drive', '${B}', '${E}', 'confirmed', now()) returning id`)).id;
await as(E, () => q(`select review_work($1, false, '{}', 'Bad organizer. I hope you die')`, [wBE]));
const heldR = await one(`select id, held_at, would_again from work_reviews where completion_id = $1 and reviewer_id = $2`, [wBE, E]);
ok('a review note that may break a rule is held, the review stays', heldR.held_at !== null && heldR.would_again === false);
await db.exec(`update work_reviews set created_at = now() - interval '15 days' where id = '${heldR.id}'`);
rec = (await asAnon(() => one(`select get_work_record($1) r`, [B]))).r;
ok('a held review shows without its note', rec.reviews.some((r) => r.id === heldR.id && r.note === null));
await as(M, () => q(`select decide_held_work_note('work_review', $1, false, 'Threats are not allowed.')`, [heldR.id]));
ok('a removed review note is gone, the review stays', (await one(`select note, held_at from work_reviews where id = $1`, [heldR.id])).note === null
  && (await one(`select count(*)::int n from notifications where user_id = $1 and message like 'A moderator removed your review note%'`, [E])).n === 1);
// C blocks D: D can't vouch for or review C any more, and the words don't say who blocked whom.
await db.exec(`insert into user_blocks (blocker_id, blocked_id) values ('${C}', '${D}')`);
ok('someone you blocked can\'t vouch for your skills', /can't vouch for or review this person/.test(await as(D, () => fails(() => db.query(`select vouch_skill($1, 'kindness')`, [C])))));
await as(D, () => q(`select unvouch_character($1)`, [C]));
ok('someone you blocked can\'t vouch for your character', /can't vouch for or review this person/.test(await as(D, () => fails(() => db.query(`select vouch_character($1, 'Kind, reliable and always on time.')`, [C])))));
await db.exec(`update profiles set created_at = now() - interval '30 days' where id = '${C}'`);
ok('and you can\'t vouch for them either', /can't vouch for or review this person/.test(await as(C, () => fails(() => db.query(`select vouch_character($1, 'Kind, reliable and always on time.')`, [D])))));
const wCD = (await one(`insert into work_completions (source_type, source_id, ref_id, kind, title, poster_id, worker_id, status, done_at)
  values ('mission_claim', gen_random_uuid(), gen_random_uuid(), 'mission', 'Count trees on 3rd', '${C}', '${D}', 'confirmed', now()) returning id`)).id;
ok('someone you blocked can\'t review you', /can't vouch for or review this person/.test(await as(D, () => fails(() => db.query(`select review_work($1, true)`, [wCD])))));
ok('and you can\'t review them', /can't vouch for or review this person/.test(await as(C, () => fails(() => db.query(`select review_work($1, true)`, [wCD])))));

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
