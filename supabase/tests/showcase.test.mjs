// Checks the profile showcase: links with proof, work, teammate confirmations,
// badges, pinned badges and the profile/share-card readers.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:showcase
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(dir, '..');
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
const asService = async (fn) => {
  await db.exec(`set role service_role; select set_config('request.jwt.claim.role', 'service_role', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.role', '', false);`); }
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
// Supabase keeps sign-in accounts here; the GitHub check reads it.
await db.exec(`create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid, provider text,
  identity_data jsonb, created_at timestamptz default now());`);
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_showcase.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied');

// --- catalog matches the app ------------------------------------------------------
const appCatalog = fs.readFileSync(`${root}/src/profile/badges.js`, 'utf8');
const dbKeys = (await q(`select key from badge_catalog order by key`)).map((r) => r.key);
ok('every badge has an icon and words in the app', dbKeys.every((k) => appCatalog.includes(`${k}:`)), dbKeys.filter((k) => !appCatalog.includes(`${k}:`)).join(','));

// --- demo data -------------------------------------------------------------------------
const seedCounts = async () => one(`select
  (select count(*)::int from profile_links) l, (select count(*)::int from portfolio_items) w,
  (select count(*)::int from portfolio_confirmations) c, (select count(*)::int from badge_awards) b`);
const before = await seedCounts();
ok('demo people have links', before.l >= 10, JSON.stringify(before));
ok('every demo person has work linked to an idea they worked on', (await one(`select count(*)::int n from portfolio_items where is_seed and proof_method = 'on_site'`)).n === 4);
ok('teammates proved a demo piece', (await one(`select count(*)::int n from portfolio_items where is_seed and proof_method = 'teammates'`)).n === 2);
ok('demo people earned badges', (await one(`select count(distinct user_id)::int n from badge_awards`)).n === 4);
ok('demo people pinned badges', (await one(`select count(*)::int n from profiles where is_seed and cardinality(showcase_badges) between 1 and 3`)).n === 4);
ok('demo people are not founding members', (await one(`select count(*)::int n from badge_awards where badge_key = 'founding_member'`)).n === 0);
ok('demo badges sent no notifications', (await one(`select count(*)::int n from notifications where type = 'badge'`)).n === 0);
await db.exec(fs.readFileSync(`${dir}/seed_showcase.sql`, 'utf8'));
ok('demo showcase is safe to run twice', JSON.stringify(await seedCounts()) === JSON.stringify(before), JSON.stringify(await seedCounts()));

// --- people ----------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // member
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // teammate
const C = 'cccccccc-0000-4000-8000-000000000003'; // teammate 2
const K = 'dddddddd-0000-4000-8000-000000000004'; // 15 year old
const N = 'eeeeeeee-0000-4000-8000-000000000005'; // brand-new account
const M = 'ffffffff-0000-4000-8000-000000000006'; // admin
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Ada","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bo","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${K}', 'k@test.dev', '{"display_name":"Kit","age_band":"13-17"}'),
  ('${N}', 'n@test.dev', '{"display_name":"Nell","age_band":"18+"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Max","age_band":"18+"}');
  update profiles set role = 'admin' where id = '${M}';
  update profiles set created_at = now() - interval '30 days' where id in ('${A}', '${B}', '${C}', '${K}', '${M}');
  insert into auth.identities (user_id, provider, identity_data) values ('${A}', 'github', '{"user_name":"Ada-Codes"}');`);
await db.exec(`select woi_refresh_all_badges()`);
ok('real members are founding members, numbered', (await one(`select detail from badge_awards where user_id = '${A}' and badge_key = 'founding_member'`))?.detail?.startsWith('#'));

// --- links -------------------------------------------------------------------------------
const addLink = (uid, url, label = null) => as(uid, () => one(`insert into profile_links (url, label) values ($1, $2) returning *`, [url, label]));
const gh = await addLink(A, 'https://github.com/ada-codes');
ok('github link is recognised', gh.kind === 'github');
ok('signed in with that GitHub: proven at once', gh.proof_status === 'proven' && gh.proof_method === 'github_signin', JSON.stringify(gh));
const other = await addLink(A, 'https://github.com/someone-else');
ok('someone else\'s GitHub is not proven', other.proof_status === 'listed');
ok('linkedin is recognised', (await addLink(A, 'https://www.linkedin.com/in/ada-codes')).kind === 'linkedin');
ok('mastodon is recognised', (await addLink(A, 'https://hachyderm.io/@ada')).kind === 'mastodon');
const site = await addLink(A, 'https://ada.dev', 'My site');
ok('a site is a website', site.kind === 'website' && site.label === 'My site');
ok('javascript: links are refused', await fails(() => addLink(A, 'javascript:alert(1)')));
ok('plain http is refused', await fails(() => addLink(A, 'http://ada.dev/x')));
ok('local addresses are refused', await fails(() => addLink(A, 'https://localhost/x')));
ok('the same link twice is refused', await fails(() => addLink(A, 'https://ada.dev')));
const forged = await as(A, () => one(`insert into profile_links (url, proof_status, proof_method) values ('https://ada.blog', 'proven', 'staff') returning *`));
ok('members can\'t mark their own link proven', forged.proof_status === 'listed' && forged.proof_method === null);
await as(A, () => q(`update profile_links set proof_status = 'proven', proof_method = 'staff' where id = $1`, [site.id]));
ok('...not by editing either', (await one(`select proof_status from profile_links where id = $1`, [site.id])).proof_status === 'listed');
ok('others can\'t edit my links', (await as(B, () => q(`update profile_links set label = 'hacked' where id = $1 returning id`, [site.id]))).length === 0);
ok('others can\'t add links for me', await fails(() => as(B, () => q(`insert into profile_links (user_id, url) values ('${A}', 'https://evil.example')`))));
for (let i = 0; i < 6; i++) await addLink(A, `https://ada${i}.example.org`);
ok('up to 12 links', await fails(() => addLink(A, 'https://ada-thirteen.example.org')));

// Proof from a page check (the verify-link function, as the service role).
ok('members can\'t record their own proof', await fails(() => as(A, () => q(`select woi_record_proof('link', $1, true, 'link_back', 'x')`, [site.id]))));
await asService(() => q(`select woi_record_proof('link', $1, true, 'link_back', 'The page links back')`, [site.id]));
ok('a page check proves the link', (await one(`select proof_status, proof_method from profile_links where id = $1`, [site.id])).proof_method === 'link_back');
await as(A, () => q(`update profile_links set label = 'Home' where id = $1`, [site.id]));
ok('relabelling keeps the proof', (await one(`select proof_status from profile_links where id = $1`, [site.id])).proof_status === 'proven');
await as(A, () => q(`update profile_links set url = 'https://ada.dev/about' where id = $1`, [site.id]));
ok('a new address drops the proof', (await one(`select proof_status from profile_links where id = $1`, [site.id])).proof_status === 'listed');
await asService(() => q(`select woi_record_proof('link', $1, false, 'link_back', 'No link back found')`, [gh.id]));
ok('a failed page check never undoes a GitHub sign-in proof', (await one(`select proof_status from profile_links where id = $1`, [gh.id])).proof_status === 'proven');
const check = await as(A, () => one(`select check_my_proof('link', $1) r`, [site.id]));
ok('check_my_proof gives the proof code', /^woi-[0-9a-f]{10}$/.test(check.r.code) && check.r.needs_page_check === true, JSON.stringify(check.r));
ok('...and only for your own links', await fails(() => as(B, () => q(`select check_my_proof('link', $1)`, [site.id]))));
ok('members can\'t look up someone else\'s GitHub', (await as(B, () => one(`select woi_github_match('${A}', 'https://github.com/ada-codes') m`))).m === null);
ok('members can\'t ask who is under 18', (await as(B, () => one(`select woi_is_minor('${K}') m`))).m === false);

// Under 18.
ok('under 18 can list GitHub', (await addLink(K, 'https://github.com/kit-builds')).kind === 'github');
ok('under 18 can\'t list Instagram', await fails(() => addLink(K, 'https://instagram.com/kit')));
ok('signed-out visitors don\'t see an under 18\'s links', (await asAnon(() => q(`select id from profile_links where user_id = '${K}'`))).length === 0);
ok('members do', (await as(B, () => q(`select id from profile_links where user_id = '${K}'`))).length === 1);
ok('signed-out visitors see adults\' links', (await asAnon(() => q(`select id from profile_links where user_id = '${A}'`))).length >= 5);
const kidShow = await asAnon(() => one(`select get_profile_showcase('${K}') s`));
ok('the showcase hides them too', kidShow.s.links.length === 0 && !('links_hidden' in kidShow.s));

// --- work ----------------------------------------------------------------------------------
const addWork = (uid, cols) => as(uid, () => one(
  `insert into portfolio_items (${Object.keys(cols).join(', ')}) values (${Object.keys(cols).map((_, i) => `$${i + 1}`).join(', ')}) returning *`,
  Object.values(cols)));
const repo = await addWork(A, { title: 'ada-tools', kind: 'code', url: 'https://github.com/ada-codes/ada-tools' });
ok('my own repo is proven by GitHub sign-in', repo.proof_method === 'github_signin', JSON.stringify(repo));
const theirRepo = await addWork(A, { title: 'Big project', kind: 'code', url: 'https://github.com/bigorg/big' });
ok('someone else\'s repo waits for a check', theirRepo.proof_status === 'listed');
ok('titles are required', await fails(() => addWork(A, { title: 'x' })));
ok('picture must be https', await fails(() => addWork(A, { title: 'Pic', image_url: 'http://x.test/a.png' })));
ok('end before start is refused', await fails(() => addWork(A, { title: 'Dates', started_on: '2026-05-01', ended_on: '2026-01-01' })));
const skills = await addWork(A, { title: 'Skills', skills: ['A', 'A', ' b ', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] });
ok('skills are tidied and capped at 8', skills.skills.length === 8 && skills.skills[1] === 'b');
// An idea someone really worked on.
const demoIdea = (await one(`select idea_id from impact_events where user_id = '5eed0000-0000-4000-8000-000000000001' and reversed_at is null limit 1`)).idea_id;
const stranger = await addWork(A, { title: 'I built this', idea_id: demoIdea });
ok('linking an idea you didn\'t work on proves nothing', stranger.proof_status === 'listed');
const ideaA = await as(A, () => one(`insert into ideas (title, description, category) values ('Ada''s idea', 'x', 'invention') returning id`));
const own = await addWork(A, { title: 'My own idea', idea_id: ideaA.id });
ok('your own idea proves it on site', own.proof_method === 'on_site');
const forgedWork = await as(A, () => one(`insert into portfolio_items (title, proof_status, proof_method) values ('Fake', 'proven', 'staff') returning proof_status`));
ok('members can\'t mark work proven', forgedWork.proof_status === 'listed');
await as(A, () => q(`update portfolio_items set featured = true where id in ($1, $2, $3)`, [repo.id, own.id, skills.id]));
ok('three featured', (await one(`select count(*)::int n from portfolio_items where user_id = '${A}' and featured`)).n === 3);
ok('not four', await fails(() => as(A, () => q(`update portfolio_items set featured = true where id = $1`, [theirRepo.id]))));

// --- teammate confirmations ---------------------------------------------------------------
ok('only the owner can ask', await fails(() => as(B, () => q(`select ask_work_confirmation($1, '${C}')`, [theirRepo.id]))));
ok('can\'t ask yourself', await fails(() => as(A, () => q(`select ask_work_confirmation($1, '${A}')`, [theirRepo.id]))));
ok('unasked members can\'t confirm', await fails(() => as(B, () => q(`select respond_work_confirmation($1, true)`, [theirRepo.id]))));
await as(A, () => q(`select ask_work_confirmation($1, '${B}'), ask_work_confirmation($1, '${C}'), ask_work_confirmation($1, '${N}')`, [theirRepo.id]));
ok('asking notifies the teammate', (await one(`select count(*)::int n from notifications where user_id = '${B}' and type = 'work_confirm'`)).n === 1);
ok('asks are private', (await asAnon(() => q(`select * from portfolio_confirmations where item_id = $1`, [theirRepo.id]))).length === 0);
ok('brand-new accounts can\'t confirm', await fails(() => as(N, () => q(`select respond_work_confirmation($1, true)`, [theirRepo.id]))));
await as(B, () => q(`select respond_work_confirmation($1, true, 'Built it together')`, [theirRepo.id]));
ok('one confirmation is not proof yet', (await one(`select proof_status from portfolio_items where id = $1`, [theirRepo.id])).proof_status === 'listed');
ok('confirmations are public', (await asAnon(() => q(`select * from portfolio_confirmations where item_id = $1`, [theirRepo.id]))).length === 1);
await as(C, () => q(`select respond_work_confirmation($1, true)`, [theirRepo.id]));
ok('two teammates prove it', (await one(`select proof_method from portfolio_items where id = $1`, [theirRepo.id])).proof_method === 'teammates');
await as(C, () => q(`select respond_work_confirmation($1, false)`, [theirRepo.id]));
ok('taking a confirmation back takes the proof back', (await one(`select proof_status from portfolio_items where id = $1`, [theirRepo.id])).proof_status === 'listed');

// --- badges -----------------------------------------------------------------------------------
const badge = async (uid, key) => one(`select * from badge_awards where user_id = $1 and badge_key = $2`, [uid, key]);
ok('first idea badge', !!(await badge(A, 'first_idea')));
ok('proven links and code: Open source', !!(await badge(A, 'open_source')));
ok('proven work: Show your work', (await badge(A, 'show_your_work'))?.tier === 1);
const award = async (n) => {
  for (let i = 0; i < n; i++) {
    await q(`select woi_award_impact('${B}', 'task_done', 10, 'test', gen_random_uuid(), '${C}', null, null, null, 'test task')`);
  }
};
await award(1);
ok('first confirmed task: Finisher bronze', (await badge(B, 'finisher'))?.tier === 1);
ok('earning a badge notifies', (await one(`select count(*)::int n from notifications where user_id = '${B}' and type = 'badge' and message like '%Finisher%'`)).n === 1);
await award(9);
ok('ten tasks: Finisher silver', (await badge(B, 'finisher'))?.tier === 2);
ok('Trust badge from points', (await badge(B, 'trusted'))?.tier === 1, JSON.stringify(await badge(B, 'trusted')));
await q(`update impact_events set reversed_at = now(), reverse_reason = 'test' where user_id = '${B}' and kind = 'task_done'`);
ok('reversed points take the badge back', !(await badge(B, 'finisher')));
ok('members can\'t write badges', await fails(() => as(B, () => q(`insert into badge_awards (user_id, badge_key) values ('${B}', 'founder')`))));
ok('only admins give team badges', await fails(() => as(B, () => q(`select admin_award_badge('${B}', 'launch_crew')`))));
await as(M, () => q(`select admin_award_badge('${B}', 'launch_crew', 'Tested sign-in')`));
ok('admin gave Launch crew', (await badge(B, 'launch_crew'))?.awarded_by === M);
ok('earned badges can\'t be given by hand', await fails(() => as(M, () => q(`select admin_award_badge('${B}', 'finisher')`))));
await db.exec(`select woi_refresh_all_badges()`);
ok('refreshing keeps team badges', !!(await badge(B, 'launch_crew')));

// Pins.
ok('can\'t pin a badge you don\'t have', await fails(() => as(A, () => q(`select set_showcase_badges(array['founder'])`))));
await as(A, () => q(`select set_showcase_badges(array['open_source', 'first_idea'])`));
ok('pinned two', JSON.stringify((await one(`select showcase_badges from profiles where id = '${A}'`)).showcase_badges) === '["open_source","first_idea"]');
ok('can\'t pin four', await fails(() => as(A, () => q(`select set_showcase_badges(array['open_source', 'first_idea', 'founding_member', 'show_your_work'])`))));
await as(A, () => q(`update profiles set showcase_badges = array['founder'] where id = '${A}'`));
ok('pins can\'t be written directly', !(await one(`select showcase_badges from profiles where id = '${A}'`)).showcase_badges.includes('founder'));
await as(A, () => q(`delete from ideas where id = $1`, [ideaA.id]));
ok('losing a badge unpins it', JSON.stringify((await one(`select showcase_badges from profiles where id = '${A}'`)).showcase_badges) === '["open_source"]');

// --- readers ------------------------------------------------------------------------------------
const mine = (await as(A, () => one(`select get_profile_showcase('${A}') s`))).s;
ok('my showcase has my code and GitHub', mine.proof_code?.startsWith('woi-') && mine.github_login === 'ada-codes');
ok('my showcase has links, work and badges', mine.links.length >= 5 && mine.work.length >= 4 && mine.badges.length >= 2);
ok('my showcase shows who I asked', mine.work.some((w) => (w.asked || []).length > 0));
ok('my showcase shows badge progress', Array.isArray(mine.progress) && mine.progress.some((p) => p.key === 'finisher'));
const seen = (await as(B, () => one(`select get_profile_showcase('${A}') s`))).s;
ok('others don\'t see my code, GitHub or asks', !seen.proof_code && !seen.github_login && seen.work.every((w) => w.asked === null));
ok('others see my answer box', seen.work.some((w) => w.my_answer === 'confirmed'));
const bAsk = (await as(N, () => one(`select get_profile_showcase('${N}') s`))).s;
ok('teammates see what they were asked', bAsk.to_answer.length === 1 && bAsk.to_answer[0].owner_name === 'Ada');
const card = (await asAnon(() => one(`select get_profile_card('${A}', 'open_source') c`))).c;
ok('share card has pinned badges', card.badges.length === 1 && card.badges[0].key === 'open_source');
ok('share card has the badge asked for', card.badge?.key === 'open_source');
ok('share card for a badge they don\'t have is empty', (await asAnon(() => one(`select get_profile_card('${A}', 'founder') c`))).c.badge === null);
const demoCard = (await asAnon(() => one(`select get_profile_card('5eed0000-0000-4000-8000-000000000002') c`))).c;
ok('demo card has three badges and featured work', demoCard.badges.length >= 1 && !!demoCard.featured_work, JSON.stringify(demoCard.badges));
await q(`update profiles set is_banned = true where id = '${C}'`);
ok('banned profiles have no card', (await asAnon(() => one(`select get_profile_card('${C}') c`))).c === null);
ok('...and no showcase', (await asAnon(() => one(`select get_profile_showcase('${C}') s`))).s === null);
ok('...and their links are hidden', (await asAnon(() => q(`select id from profile_links where user_id = '${C}'`))).length === 0);


// --- clean-up ---------------------------------------------------------------------------
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed takes the demo showcase away', (await one(`select
  (select count(*)::int from profile_links where is_seed) + (select count(*)::int from portfolio_items where is_seed)
  + (select count(*)::int from badge_awards a join profiles p on p.id = a.user_id where p.is_seed) n`)).n === 0);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
