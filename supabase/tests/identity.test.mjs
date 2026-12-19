// Checks handles, protected names, lookalikes, verification and impersonation
// reports against an in-process Postgres (PGlite).
//   npm run test:identity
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

// The earliest migration builds everything; a seed account made before the
// identity migration checks that existing users get handles.
const migrations = fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort();
await db.exec(fs.readFileSync(`${dir}/migrations/${migrations[0]}`, 'utf8'));
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
for (const f of migrations.slice(1)) await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
await db.exec(fs.readFileSync(`${dir}/migrations/20261219140100_protected_names_list.sql`, 'utf8')); // re-runnable
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
console.log(`applied ${migrations.length} migrations and the seed`);

ok('list: thousands of protected names', (await one(`select count(*)::int n from protected_names`)).n > 5000);
ok('backfill: existing accounts got handles',
  (await one(`select handle from profiles where display_name = 'NovaScout'`)).handle === 'novascout');

// --- people -----------------------------------------------------------------
const U = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const [ADMIN, MOD, A, B, C, D, E, F, G] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(U);
const signUp = (id, name) => db.query(
  `insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`,
  [id, `${id.slice(-2)}@test.dev`, JSON.stringify(name ? { display_name: name } : {})]);
await signUp(ADMIN, 'Campton'); await signUp(MOD, 'Mod Person'); await signUp(A, 'Alice Rivera');
await signUp(B, 'Elon Musk'); await signUp(C, 'Emily'); await signUp(D, 'Dee'); await signUp(E, 'Eve');
await signUp(F, 'Frank Ocean Fan'); await signUp(G, 'Gus');
await db.exec(`update profiles set role = 'admin' where id = '${ADMIN}'; update profiles set role = 'moderator' where id = '${MOD}';`);

ok('signup: protected display name falls back quietly',
  (await one(`select display_name from profiles where id = $1`, [B])).display_name === `user_${B.slice(0, 8)}`);
ok('signup: ordinary name keeps it and gets a handle',
  (await one(`select display_name, handle from profiles where id = $1`, [A])).handle === 'alice_rivera');
ok('signup: a first name alone gets a numbered handle',
  /^emily_\d+$/.test((await one(`select handle from profiles where id = $1`, [C])).handle));

// --- check_handle -----------------------------------------------------------
const check = async (h, uid = A) => as(uid, async () => (await one(`select check_handle($1) r`, [h])).r);
const blocked = async (h, why) => { const r = await check(h); ok(`handle blocked: ${h}${why ? ` (${why})` : ''}`, !r.ok, JSON.stringify(r)); return r; };
const allowed = async (h) => { const r = await check(h); ok(`handle allowed: ${h}`, r.ok, JSON.stringify(r)); };

const john = await blocked('john', 'single first name');
ok('first-name message suggests a fix', /john_rivera/.test(john.message), john.message);
await allowed('john_rivera');
await allowed('johnny_builds');
await blocked('elonmusk', 'public figure');
await blocked('elon_musk', 'separators');
await blocked('therealelonmusk', 'decorated');
await blocked('elonmusk_official', 'decorated');
await blocked('elonmusk2024', 'trailing numbers');
await blocked('3l0nmusk', 'leetspeak');
await blocked('taylorswift');
await blocked('mrbeast');
await blocked('nasa', 'agency');
await blocked('nasa_hq', 'agency decorated');
await blocked('whitehouse');
await blocked('apple', 'brand');
await blocked('applesupport', 'brand + support');
await blocked('microsoft');
await blocked('rnicrosoft', 'rn looks like m');
await blocked('admin', 'staff word');
await blocked('adm1n', 'staff lookalike');
await blocked('the_admin', 'staff decorated');
await blocked('worldofideas', 'site name');
await blocked('woi_support', 'site support');
await blocked('moderator');
await blocked('login', 'system word');
await blocked('fuckthis', 'profanity inside');
await blocked('fvck_off'.replace('v', 'u'), 'profanity');
await blocked('tim_scott', 'member of Congress');
await blocked('elonmusk_ideas', 'famous name + extra');
await blocked('fan_of_taylorswift', 'famous name at the end');
await blocked('novascout', 'taken');
await blocked('nova_scout', 'taken lookalike');
await blocked('n0vascout', 'taken leet lookalike');
await blocked('ab', 'too short');
await blocked('Has Space', 'format');
await blocked('_edge_', 'underscore edges');
await blocked('12345', 'digits only');
await allowed('classroom');
await allowed('therapist');
await allowed('grapefruit');
await allowed('assistant_coach');
await allowed('solar_builder');
await allowed('tim_scott_builds');
ok('blocked handles come with suggestions', (await check('elonmusk')).suggestions.length === 0 && (await check('john')).suggestions.length > 0);
ok('anon can check handles', (await asAnon(async () => (await one(`select check_handle('free_handle_123') r`)).r)).ok);
ok('anon cannot read the list', !!(await fails(() => asAnon(() => q(`select * from protected_names limit 1`)))));
ok('users cannot add to the list', !!(await fails(() => as(A, () => q(`insert into protected_names (label, category, policy) values ('x', 'system', 'blocked')`)))));
ok('users cannot assign handles directly', !!(await fails(() => as(A, () => q(`select woi_assign_handle('${A}', 'stolen')`)))));

// --- display names ----------------------------------------------------------
const setName = (uid, name) => as(uid, () => q(`update profiles set display_name = $1 where id = $2`, [name, uid]));
ok('display: "John" is fine', !(await fails(() => setName(A, 'John'))));
ok('display: congress namesake "Tim Scott" is fine', !(await fails(() => setName(A, 'Tim Scott'))));
ok('display: "Mike Johnson" (Speaker) blocked', !!(await fails(() => setName(A, 'Mike Johnson'))));
ok('display: "Taylor Swift" blocked', /protected name/.test(await fails(() => setName(A, 'Taylor Swift'))));
ok('display: Cyrillic "Еlon Musk" blocked', !!(await fails(() => setName(A, 'Еlon Musk'))));
ok('display: full-width "Ｅｌｏｎ Ｍｕｓｋ" blocked', !!(await fails(() => setName(A, 'Ｅｌｏｎ Ｍｕｓｋ'))));
ok('display: "The Real Elon Musk" blocked', !!(await fails(() => setName(A, 'The Real Elon Musk'))));
ok('display: "Support Team" blocked for users', /team/.test(await fails(() => setName(A, 'Support Team'))));
ok('display: "Support Team" fine for staff', !(await fails(() => setName(MOD, 'Support Team'))));
ok('display: slur word blocked', !!(await fails(() => setName(A, 'big faggot energy'))));
ok('display: setup_profile RPC is checked too', !!(await fails(() => as(A, () => q(`select setup_profile(null, 'Barack Obama', null)`)))));
await setName(A, 'Alice Rivera');

// --- handles: change, cooldown, hold, protected columns --------------------
ok('change_handle works', (await as(A, () => one(`select (change_handle('alice_builds')).handle h`))).h === 'alice_builds');
ok('second change within 14 days refused', /14 days/.test(await fails(() => as(A, () => q(`select change_handle('alice_two')`)))));
await as(A, () => q(`update profiles set handle = 'hacked', is_verified = true, verified_type = 'staff', identity_status = 'ok' where id = $1`, [A]));
const a1 = await one(`select handle, is_verified from profiles where id = $1`, [A]);
ok('browser cannot set handle or badge directly', a1.handle === 'alice_builds' && a1.is_verified === false, JSON.stringify(a1));
ok('released handle is held for others', /on hold/.test(await fails(() => as(D, () => q(`select change_handle('alice_rivera')`)))));
await db.exec(`update profiles set handle_changed_at = now() - interval '15 days' where id = '${A}'`);
ok('old owner can take it back', (await as(A, () => one(`select (change_handle('alice_rivera')).handle h`))).h === 'alice_rivera');

// --- verification and handle claims -----------------------------------------
// C squats "mrbeast" (set by hand, as if from before these rules).
await db.exec(`update profiles set handle = 'mrbeast' where id = '${C}'`);
const req = await as(B, () => one(
  `select (request_verification('creator', 'MrBeast', '[{"url":"https://youtube.com/@mrbeast","note":"link in my channel About"}]'::jsonb, 'mrbeast', 'It is me')).id`));
ok('verification request filed', !!req.id);
ok('one pending request at a time', /already have a request/.test(await fails(() => as(B, () => q(
  `select request_verification('creator', 'MrBeast', '["https://x.com/mrbeast"]'::jsonb)`)))));
ok('evidence must be https', /https/.test(await fails(() => as(D, () => q(
  `select request_verification('person', 'Dee', '["http://example.com"]'::jsonb)`)))));
ok('staff were notified', (await one(`select count(*)::int n from notifications where type = 'verification_request'`)).n >= 2);
ok('user cannot approve', /staff only/.test(await fails(() => as(D, () => q(`select review_verification($1, true)`, [req.id])))));
ok('moderator cannot approve', /only an admin/.test(await fails(() => as(MOD, () => q(`select review_verification($1, true)`, [req.id])))));
await as(ADMIN, () => q(`select review_verification($1, true, 'checked the channel link')`, [req.id]));
const b1 = await one(`select handle, is_verified, verified_type, display_name from profiles where id = $1`, [B]);
ok('approved: badge, name and claimed handle', b1.is_verified && b1.verified_type === 'creator' && b1.handle === 'mrbeast' && b1.display_name === 'MrBeast', JSON.stringify(b1));
const c1 = await one(`select handle from profiles where id = $1`, [C]);
ok('squatter moved off the handle and told', c1.handle.startsWith('user_')
  && (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'identity'`, [C])).n === 1);
ok('verified name blocked for others', /verified account/.test(await fails(() => setName(D, 'MrBeast'))));
ok('verified lookalike handle blocked', !(await check('mr_beast_official', D)).ok);
ok('verified account cannot rename itself', /Verified accounts/.test(await fails(() => setName(B, 'Someone Else'))));
ok('verified account cannot change handle itself', /Verified accounts/.test(await fails(() => as(B, () => q(`select change_handle('beast_two')`)))));

const req2 = await as(D, () => one(`select (request_verification('person', 'Dee Example', '["https://dee.example.com"]'::jsonb)).id`));
await as(MOD, () => q(`select review_verification($1, false, 'Please link a page that mentions this account')`, [req2.id]));
ok('rejection recorded and user told', (await one(`select status from identity_verifications where id = $1`, [req2.id])).status === 'rejected'
  && (await one(`select message from notifications where user_id = $1 and type = 'verification' order by created_at desc limit 1`, [D])).message.includes('wasn'));
ok('users see only their own requests', (await as(D, () => q(`select * from identity_verifications`))).every((r) => r.user_id === D));

// --- impersonation reports --------------------------------------------------
// G pretends to be someone; three different people report it.
const report = (uid, who = 'someone_else') => as(uid, () => one(
  `select report_impersonation($1, $2, 'Gus Famous', 'copying their photos', 'https://example.com/proof') id`, [G, who]));
await report(A);
ok('duplicate report refused', /already reported/.test(await fails(() => report(A))));
ok('cannot report yourself', !!(await fails(() => as(G, () => q(`select report_impersonation($1, 'me', 'x', null, null)`, [G])))));
await report(C);
ok('two reports: not held yet', (await one(`select identity_status s from profiles where id = $1`, [G])).s === 'ok');
const rep3 = await report(D);
ok('three reports: under review', (await one(`select identity_status s from profiles where id = $1`, [G])).s === 'under_review');
ok('under review: cannot rename', /under review/.test(await fails(() => setName(G, 'Another Name'))));
ok('under review: cannot change handle', /under review/.test(await fails(() => as(G, () => q(`select change_handle('gus_new_name')`)))));
await as(MOD, () => q(`select resolve_impersonation($1, 'reset_identity', 'confirmed copy of a real person')`, [rep3.id]));
const g1 = await one(`select display_name, handle, identity_status from profiles where id = $1`, [G]);
ok('reset_identity renames and clears review', g1.display_name.startsWith('user_') && g1.handle.startsWith('user_') && g1.identity_status === 'ok', JSON.stringify(g1));
ok('all open reports on the account resolved', (await one(`select count(*)::int n from reports where target_id = $1 and status = 'open'`, [G])).n === 0);

// A verified account saying "that's me" holds the impersonator at once.
await as(B, () => q(`select report_impersonation($1, 'me', 'MrBeast', 'uses my name in the bio', null)`, [E]));
ok('verified "this is me" report holds immediately', (await one(`select identity_status s from profiles where id = $1`, [E])).s === 'under_review');
const repE = await one(`select id from reports where target_id = $1`, [E]);
await as(MOD, () => q(`select resolve_impersonation($1, 'dismiss', 'parody, clearly labelled')`, [repE.id]));
ok('dismiss clears the hold', (await one(`select identity_status s from profiles where id = $1`, [E])).s === 'ok');

// --- admin tools ------------------------------------------------------------
await as(ADMIN, () => q(`select add_protected_name('Solar Punk Collective', 'organization')`));
ok('admin adds a protected name', !(await check('solarpunkcollective_hq', A)).ok);
ok('moderator cannot add names', /admins only/.test(await fails(() => as(MOD, () => q(`select add_protected_name('x y z', 'brand')`)))));
await as(ADMIN, () => q(`select admin_set_handle($1, 'john')`, [A]));
ok('admin can hand out a reserved first name', (await one(`select handle from profiles where id = $1`, [A])).handle === 'john');
await as(ADMIN, () => q(`select revoke_verification($1, 'test')`, [B]));
ok('revoke removes badge and frees the name', !(await one(`select is_verified from profiles where id = $1`, [B])).is_verified
  && (await one(`select count(*)::int n from protected_names where claimed_by = $1`, [B])).n === 0);

console.log(failed ? `\n${failed} FAILED` : '\nall identity checks passed');
process.exit(failed ? 1 : 0);
