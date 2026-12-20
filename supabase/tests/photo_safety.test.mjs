// Checks photo safety: upload rules for photos in posts, the photo list the
// Edge Function works from, holds and notices, the staff queue, and moderator
// decisions (put back, remove, strike, child-safety rules). Uses a small stand-in
// for Supabase's storage schema. In-process Postgres (PGlite).
//   npm run test:photos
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
const asServer = async (fn) => {
  await db.exec(`set role service_role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', 'service_role', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.role', '', false); select set_config('request.jwt.claim.sub', '', false);`); }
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

  -- A small stand-in for Supabase Storage.
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text,
    owner uuid, owner_id text, metadata jsonb, created_at timestamptz default now(), unique (bucket_id, name));
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on all tables in schema storage to authenticated, service_role;
`);
const migrations = fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort();
for (const f of migrations) {
  try { await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8')); }
  catch (e) { console.log(`ERROR in ${f}:`, e.message, e.where || '', e.detail || ''); process.exit(2); }
}
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
await db.exec(`update rate_limits set max_count = 100000`);
console.log(`applied ${migrations.length} migrations and the seed`);

const U = (n) => `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`;
const ADMIN = U(1), MOD = U(2), MEMBER = U(3), OTHER = U(4), BANNED = U(5), BUSY = U(6);
for (const id of [ADMIN, MOD, MEMBER, OTHER, BANNED, BUSY]) {
  await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3)`,
    [id, `${id.slice(-3)}@test.dev`, JSON.stringify({ display_name: `Person ${id.slice(-3)}` })]);
}
await db.exec(`
  update profiles set role = 'admin' where id = '${ADMIN}';
  update profiles set role = 'moderator' where id = '${MOD}';
  update profiles set is_banned = true where id = '${BANNED}';
  update profiles set created_at = now() - interval '60 days';
`);
const notes = async (uid, like) => Number((await one(`select count(*) n from notifications where user_id = $1 and message like $2`, [uid, like])).n);
const upload = (uid, name, mime = 'image/webp', bucket = 'idea-images') => as(uid, () => q(
  `insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, $3, $4)`,
  [bucket, name, uid, JSON.stringify({ mimetype: mime, size: 1000 })]));
const photo = async (p) => one(`select * from post_photos where path = $1`, [p]);

// --- 1. Settings -----------------------------------------------------------------
{
  const b = await as(ADMIN, () => one(`select founder_ai_budget() b`));
  ok('photo checks are a Claude job, on by default, on Opus 5.5', b.b.jobs.photo_check === true && b.b.models.photo_check === 'claude-opus-5-5', JSON.stringify(b.b));
  const s = await as(ADMIN, () => one(`select set_ai_settings('{"models":{"photo_check":"claude-haiku-5-5"},"jobs":{"photo_check":false}}') s`));
  ok('an admin can change the photo check model and switch it off', s.s.models.photo_check === 'claude-haiku-5-5' && s.s.jobs.photo_check === false);
  await as(ADMIN, () => q(`select set_ai_settings('{"models":{"photo_check":"claude-opus-5-5"},"jobs":{"photo_check":true}}')`));
  await asServer(() => q(`select founder_ai_log_usage('photo_check','claude-opus-5-5',1500,80,0,0,0.8)`));
  ok('photo check calls are logged under their own job', Number((await one(`select count(*) n from ai_usage where job = 'photo_check'`)).n) === 1);
  ok('the private held-photos bucket exists', (await one(`select public from storage.buckets where id = 'held-photos'`))?.public === false);
}

// --- 2. Upload rules ---------------------------------------------------------------
const P1 = `posts/${MEMBER}/1-aaaa.webp`, P2 = `posts/${MEMBER}/2-bbbb.webp`, P3 = `posts/${MEMBER}/3-cccc.gif`, P4 = `posts/${MEMBER}/4-dddd.jpg`;
{
  await upload(MEMBER, P1);
  const r = await photo(P1);
  ok('an upload under posts/ is listed as pending', r?.status === 'pending' && r.owner_id === MEMBER, JSON.stringify(r));
  ok('uploading into someone else\'s folder is refused', !!(await fails(() => upload(OTHER, `posts/${MEMBER}/x.webp`))));
  ok('a file type other than JPG/PNG/WebP/GIF is refused', !!(await fails(() => upload(MEMBER, `posts/${MEMBER}/x.svg`, 'image/svg+xml'))));
  ok('a banned account cannot upload photos', !!(await fails(() => upload(BANNED, `posts/${BANNED}/x.webp`))));
  await db.exec(`update profiles set posting_suspended_until = now() + interval '1 day' where id = '${OTHER}'`);
  ok('a suspended account cannot upload photos', !!(await fails(() => upload(OTHER, `posts/${OTHER}/x.webp`))));
  await db.exec(`update profiles set posting_suspended_until = null where id = '${OTHER}'`);
  await upload(OTHER, `posts/${OTHER}/ok.webp`);
  ok('once the suspension ends they can', (await photo(`posts/${OTHER}/ok.webp`))?.status === 'pending');
  await upload(MEMBER, `ideas/cover-${Date.now()}.webp`, 'image/avif');
  ok('other idea-images uploads are not affected', Number((await one(`select count(*) n from post_photos where path like 'ideas/%'`)).n) === 0);
  for (let i = 0; i < 30; i++) await upload(BUSY, `posts/${BUSY}/${i}.webp`);
  const msg = await fails(() => upload(BUSY, `posts/${BUSY}/31.webp`));
  ok('more than 30 photos in an hour is refused with a plain message', !!msg && /lot of photos/.test(msg), msg);
  await upload(MEMBER, P2); await upload(MEMBER, P3, 'image/gif'); await upload(MEMBER, P4, 'image/jpeg');
}

// --- 3. Who can read and call what -------------------------------------------------
{
  ok('people see their own photo rows', Number((await as(MEMBER, () => one(`select count(*) n from post_photos`))).n) === 4);
  ok('but not other people\'s', Number((await as(OTHER, () => one(`select count(*) n from post_photos`))).n) === 1);
  ok('staff see all of them', Number((await as(MOD, () => one(`select count(*) n from post_photos`))).n) >= 35);
  ok('members cannot write the photo list', !!(await as(MEMBER, () => fails(() => q(`update post_photos set status = 'ok'`)))));
  ok('members cannot record a verdict', !!(await as(MEMBER, () => fails(() => q(`select photo_check_record($1, 'ok', 'none', 1, '', 'x')`, [P1])))));
  ok('members cannot read the check queue', !!(await as(MEMBER, () => fails(() => q(`select photo_check_queue(10)`)))));
  ok('members cannot decide photos', !!(await as(MOD, () => fails(() => q(`select photo_review_decide(gen_random_uuid(), 'release', $1)`, [MOD])))));
  ok('members cannot open the staff queue', !!(await as(MEMBER, () => fails(() => q(`select photo_review_queue(10)`)))));
}

// --- 4. Verdicts -------------------------------------------------------------------
{
  const got = await asServer(() => one(`select photo_check_get($1, $2) r`, [`posts/${OTHER}/late.webp`, OTHER]));
  ok('the server can list a photo the trigger missed, for its owner only', got.r?.status === 'pending');
  const wrong = await asServer(() => one(`select photo_check_get($1, $2) r`, [`posts/${OTHER}/nope.webp`, MEMBER]));
  ok('but not into someone else\'s folder', wrong.r === null);

  await db.exec(`update post_photos set created_at = now() - interval '5 minutes' where owner_id = '${MEMBER}'`);
  const queue = (await asServer(() => one(`select photo_check_queue(50) r`))).r;
  ok('the sweep queue has photos waiting more than a minute', queue.some((r) => r.path === P1) && !queue.some((r) => r.path === `posts/${OTHER}/ok.webp`));

  const okRow = (await asServer(() => one(`select photo_check_record($1, 'ok', 'none', 0.97, 'A community garden.', 'claude-opus-5-5') r`, [P1]))).r;
  ok('an ok verdict marks the photo ok', okRow.status === 'ok' && okRow.category === null);
  const again = (await asServer(() => one(`select photo_check_record($1, 'hold', 'sexual', 0.9, 'x', 'm') r`, [P1]))).r;
  ok('a photo is only judged once', again.status === 'ok');

  const before = await notes(MEMBER, '%photo you added is hidden%');
  const held = (await asServer(() => one(`select photo_check_record($1, 'hold', 'graphic', 0.8, 'Shows a serious injury.', 'claude-opus-5-5') r`, [P2]))).r;
  ok('a hold verdict holds the photo under its rule', held.status === 'held' && held.category === 'graphic' && held.quarantined === false);
  ok('the author is told, with the rule', (await notes(MEMBER, '%photo you added is hidden%graphic content%')) === before + 1);
  ok('held photos not yet moved are in the sweep queue', (await asServer(() => one(`select photo_check_queue(50) r`))).r.some((r) => r.path === P2));
  await asServer(() => q(`select photo_check_moved($1)`, [P2]));
  ok('once moved they leave the queue', !(await asServer(() => one(`select photo_check_queue(50) r`))).r.some((r) => r.path === P2));

  const urgentBefore = await notes(ADMIN, 'Urgent: a photo%');
  const cs = (await asServer(() => one(`select photo_check_record($1, 'escalate', 'sexual', 0.6, 'May show a minor.', 'claude-opus-5-5') r`, [P3]))).r;
  ok('escalate always means child safety', cs.status === 'held' && cs.category === 'child_safety');
  ok('every admin is alerted at once', (await notes(ADMIN, 'Urgent: a photo%')) === urgentBefore + 1);
  await asServer(() => q(`select photo_check_moved($1)`, [P3]));

  await asServer(() => q(`select photo_check_failed($1, 'API 529')`, [P4]));
  ok('a failed check counts an attempt and keeps the photo pending', (await photo(P4)).attempts === 1 && (await photo(P4)).status === 'pending');
  for (let i = 0; i < 4; i++) await asServer(() => q(`select photo_check_failed($1, 'API 529')`, [P4]));
  ok('after five failures the sweep stops retrying it', !(await asServer(() => one(`select photo_check_queue(50) r`))).r.some((r) => r.path === P4));
}

// --- 5. Staff queue and decisions --------------------------------------------------
{
  const queue = (await as(MOD, () => one(`select photo_review_queue(50) r`))).r;
  ok('moderators see held photos, child safety first', queue.held.length === 2 && queue.held[0].category === 'child_safety', JSON.stringify(queue.held.map((h) => h.category)));
  ok('with counts of photos waiting and stuck', Number(queue.pending) >= 30 && Number(queue.stuck) === 1, JSON.stringify({ p: queue.pending, s: queue.stuck }));

  // Stand-in copies of the moved files, to check who can open them.
  await db.query(`insert into storage.objects (bucket_id, name) values ('held-photos', $1), ('held-photos', $2)`, [P2, P3]);
  const seen = (await as(MOD, () => q(`select name from storage.objects where bucket_id = 'held-photos'`))).map((r) => r.name);
  ok('staff can open held photos, but never a child-safety one', seen.includes(P2) && !seen.includes(P3), JSON.stringify(seen));
  ok('members cannot open held photos', (await as(MEMBER, () => q(`select name from storage.objects where bucket_id = 'held-photos'`))).length === 0);

  const csId = (await photo(P3)).id;
  const graphicId = (await photo(P2)).id;
  const modRelease = await asServer(() => fails(() => q(`select photo_review_decide($1, 'release', $2)`, [csId, MOD])));
  ok('a moderator cannot put back a child-safety photo', !!modRelease && /admin/.test(modRelease), modRelease);
  ok('a strike needs a removal', !!(await asServer(() => fails(() => q(`select photo_review_decide($1, 'release', $2, null, 'strike')`, [graphicId, MOD])))));
  ok('only staff can decide', !!(await asServer(() => fails(() => q(`select photo_review_decide($1, 'remove', $2)`, [graphicId, OTHER])))));

  const strikesBefore = Number((await one(`select count(*) n from user_strikes where user_id = $1`, [MEMBER])).n);
  const removed = (await asServer(() => one(`select photo_review_decide($1, 'remove', $2, 'Please keep injury photos out of posts.', 'strike') r`, [graphicId, MOD]))).r;
  ok('a moderator removes a held photo', removed.status === 'removed' && removed.reviewed_by === MOD);
  const strike = await one(`select * from user_strikes where user_id = $1 order by created_at desc limit 1`, [MEMBER]);
  ok('with a strike recorded as theirs', Number((await one(`select count(*) n from user_strikes where user_id = $1`, [MEMBER])).n) === strikesBefore + 1
    && strike.issued_by === MOD && strike.category === 'graphic', JSON.stringify(strike));
  ok('the author is told why, with the note', (await notes(MEMBER, '%removed a photo%graphic content%injury photos%')) === 1);
  ok('a photo is decided once', !!(await asServer(() => fails(() => q(`select photo_review_decide($1, 'release', $2)`, [graphicId, ADMIN])))));

  const released = (await asServer(() => one(`select photo_review_decide($1, 'release', $2) r`, [csId, ADMIN]))).r;
  ok('an admin can put back a wrongly held photo', released.status === 'ok');
  await asServer(() => q(`select photo_review_restored($1)`, [csId]));
  ok('and it is marked as back in the public bucket', (await photo(P3)).quarantined === false);
  ok('the author hears it is fine', (await notes(MEMBER, "%checked your photo and it's fine%")) === 1);
}

// --- 6. Sweep schedule hook --------------------------------------------------------
{
  ok('the sweep kick runs quietly without the vault set up', !(await fails(() => q(`select woi_photo_sweep_kick()`))));
  ok('the browser cannot run the sweep kick', !!(await as(ADMIN, () => fails(() => q(`select woi_photo_sweep_kick()`)))));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
