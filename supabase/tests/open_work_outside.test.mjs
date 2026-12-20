// Checks Open Work: work from other sites and work alerts. Sources start off
// and need an admin's terms check; imported listings keep credit and a link,
// pass the scam scan, can be hidden or reported; alerts send one note a day.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:open-work-outside
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath, pathToFileURL } from 'node:url';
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


const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // established member
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // established member
const C = 'cccccccc-0000-4000-8000-000000000003'; // established member
const N = 'dddddddd-0000-4000-8000-000000000004'; // brand-new account
const M = '99999999-0000-4000-8000-000000000009'; // moderator
const X = '88888888-0000-4000-8000-000000000008'; // admin
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Alice","age_band":"18+"}'),
  ('${B}', 'b@test.dev', '{"display_name":"Bo","age_band":"18+"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy","age_band":"18+"}'),
  ('${N}', 'n@test.dev', '{"display_name":"Nu","age_band":"18+"}'),
  ('${M}', 'm@test.dev', '{"display_name":"Mo","age_band":"18+"}'),
  ('${X}', 'x@test.dev', '{"display_name":"Xan","age_band":"18+"}');`);
await db.exec(`update profiles set role = 'moderator' where id = '${M}'; update profiles set role = 'admin' where id = '${X}';
  update profiles set created_at = now() - interval '60 days' where id in ('${A}', '${B}', '${C}');`);
const svc = async (fn) => { await db.exec(`set role service_role`); try { return await fn(); } finally { await db.exec(`reset role`); } };
const upsert = (src, items, complete = true) => svc(() => one(`select outside_upsert($1, $2::jsonb, $3) r`, [src, JSON.stringify(items), complete])).then((x) => x.r);
const listAs = (uid, args = '') => as(uid, () => q(`select * from list_outside_work(${args})`));

// --- switch and sources --------------------------------------------------------------------
ok('the switch starts off', (await one(`select state from feature_flags where key = 'open_work_outside'`)).state === 'off');
const appFeatures = fs.readFileSync(path.resolve(dir, '../src/features.jsx'), 'utf8');
ok('the app knows the switch', /open_work_outside:/.test(appFeatures));
ok('every source starts off', (await one(`select count(*)::int n from outside_sources where enabled`)).n === 0
  && (await one(`select count(*)::int n from outside_sources`)).n >= 6);
ok('nothing is due while everything is off', (await svc(() => q(`select * from outside_sources_due()`))).length === 0);
ok('members can\'t turn sources on', /admins only/.test(await as(M, () => fails(() => db.query(`select set_outside_source('zooniverse', true, 'ok')`)))));
ok('a source needs a terms note to go on', /terms/.test(await as(X, () => fails(() => db.query(`select set_outside_source('zooniverse', true)`)))));
const on = await as(X, () => one(`select * from set_outside_source('zooniverse', true, 'Public API, credit Zooniverse and link back')`));
ok('an admin turns a source on and the check is recorded', on.enabled && on.terms_checked_by === X && on.terms_checked_at);
ok('the switch off keeps the importer idle', (await svc(() => q(`select * from outside_sources_due()`))).length === 0);
await db.exec(`update feature_flags set state = 'staff' where key = 'open_work_outside'`);
ok('with the switch on for staff, the source is due', (await svc(() => q(`select key from outside_sources_due()`))).map((r) => r.key).join() === 'zooniverse');
ok('members can\'t run the importer by hand', /admins only/.test(await as(A, () => fails(() => db.query(`select run_outside_import()`)))));
ok('an admin can (it does nothing without secrets)', await as(X, () => fails(() => db.query(`select run_outside_import()`))) === false);

// --- import -------------------------------------------------------------------------------
ok('members can\'t send listings', /permission denied/.test(await as(A, () => fails(() => db.query(`select outside_upsert('zooniverse', '[]'::jsonb)`)))));
ok('anon can\'t send listings', /permission denied/.test(await asAnon(() => fails(() => db.query(`select outside_upsert('zooniverse', '[]'::jsonb)`)))));
const items = [
  { external_id: 'p1', title: 'Count <b>penguins</b> in Antarctic photos', summary: 'Help scientists &amp; count penguins.', url: 'https://www.zooniverse.org/projects/penguin', org: 'Penguin Watch', theme: 'planet', skills: ['Photos', 'counting'] },
  { external_id: 'p2', title: 'Transcribe old weather logs', summary: 'Ships logs from the 1800s.', url: 'https://www.zooniverse.org/projects/weather', category: 'climate' },
  { external_id: 'p3', title: 'Make $5000 a week from home, join my MLM downline', url: 'https://www.zooniverse.org/projects/scam' },
  { external_id: 'p4', title: 'Bad link', url: 'javascript:alert(1)' },
  { external_id: 'p5', title: 'No https', url: 'http://example.org/x' },
  { title: 'No id', url: 'https://example.org/y' },
  { external_id: 'p6', title: 'Map a flood zone in person', url: 'https://example.org/flood', remote: false, city: 'Tempe', lat: 33.42567, lng: -111.94001, ends_at: '2020-01-01' },
];
const r1 = await upsert('zooniverse', items);
ok('good listings come in, bad ones are skipped', r1.new === 4 && r1.skipped === 3, JSON.stringify(r1));
ok('a scam-looking listing waits for staff', r1.held === 1 && (await one(`select status from outside_listings where external_id = 'p3'`)).status === 'held');
const p1 = await one(`select * from outside_listings where external_id = 'p1'`);
ok('tags are stripped to plain text', p1.title === 'Count penguins in Antarctic photos' && p1.summary === 'Help scientists & count penguins.');
ok('skills are tidied', p1.skills.join() === 'counting,photos');
ok('a category becomes a theme', (await one(`select theme from outside_listings where external_id = 'p2'`)).theme === 'planet');
ok('places are rounded', (await one(`select lat from outside_listings where external_id = 'p6'`)).lat !== 33.42567);
ok('the source records its run', (await one(`select last_status, last_count from outside_sources where key = 'zooniverse'`)).last_status === 'ok');

// --- what members see -----------------------------------------------------------------------
ok('anon sees nothing while the switch is staff-only', (await asAnon(() => q(`select * from list_outside_work()`))).length === 0);
ok('members see nothing while the switch is staff-only', (await listAs(A)).length === 0);
const seen = await listAs(M);
ok('staff see live listings with credit and link', seen.length === 2 && seen.every((r) => r.credit === 'Zooniverse' && r.url.startsWith('https://')));
ok('held and ended listings stay out', !seen.some((r) => r.title.includes('MLM')) && !seen.some((r) => r.title.includes('flood')));
await db.exec(`update feature_flags set state = 'on' where key = 'open_work_outside'`);
ok('with the switch on, everyone sees them', (await listAs(A)).length === 2 && (await asAnon(() => q(`select * from list_outside_work()`))).length === 2);
ok('filters work', (await listAs(A, `p_theme => 'planet'`)).length === 2 && (await listAs(A, `p_remote => false`)).length === 0);
ok('members can\'t read the tables directly', (await as(A, () => q(`select * from outside_listings`))).length === 0
  && /permission denied/.test(await asAnon(() => fails(() => db.query(`select * from outside_listings`)))));

// --- staff decisions --------------------------------------------------------------------------
ok('members can\'t hide listings', /staff only/.test(await as(A, () => fails(() => db.query(`select decide_outside_listing($1, false, 'x')`, [p1.id])))));
ok('hiding needs a reason', /why/.test(await as(M, () => fails(() => db.query(`select decide_outside_listing($1, false)`, [p1.id])))));
await as(M, () => db.query(`select decide_outside_listing($1, false, 'Off-topic')`, [p1.id]));
const r2 = await upsert('zooniverse', items);
ok('a hidden listing stays hidden after the next import', (await one(`select status from outside_listings where id = $1`, [p1.id])).status === 'hidden' && r2.new === 0);
const p3 = await one(`select id from outside_listings where external_id = 'p3'`);
ok('staff see held listings', (await as(M, () => q(`select * from held_outside_listings()`))).some((r) => r.id === p3.id));
ok('members can\'t see the held list', /staff only/.test(await as(A, () => fails(() => db.query(`select * from held_outside_listings()`)))));
const adm = (await as(M, () => one(`select outside_sources_admin() s`))).s;
ok('staff see sources with counts', adm.find((s) => s.key === 'zooniverse').hidden === 1 && adm.find((s) => s.key === 'zooniverse').held === 1);
await upsert('zooniverse', items.filter((i) => i.external_id !== 'p2'));
ok('a listing the source dropped is marked gone', (await one(`select status from outside_listings where external_id = 'p2'`)).status === 'gone');
await upsert('zooniverse', items.slice(0, 2), false);
ok('a listing that comes back is live again', (await one(`select status from outside_listings where external_id = 'p2'`)).status === 'live');
const r3 = await svc(() => one(`select outside_upsert('zooniverse', null, true, 'HTTP 503') r`));
ok('an error is recorded and nothing is removed', r3.r.error === 'HTTP 503' && (await one(`select last_status from outside_sources where key = 'zooniverse'`)).last_status === 'error'
  && (await one(`select status from outside_listings where external_id = 'p2'`)).status === 'live');

// --- reports --------------------------------------------------------------------------------
const p2 = await one(`select id from outside_listings where external_id = 'p2'`);
ok('signed-out people can\'t report', /permission denied/.test(await asAnon(() => fails(() => db.query(`select report_outside_listing($1, 'scam')`, [p2.id])))));
await as(A, () => db.query(`select report_outside_listing($1, 'scam')`, [p2.id]));
await as(A, () => db.query(`select report_outside_listing($1, 'scam')`, [p2.id]));
await as(N, () => db.query(`select report_outside_listing($1, 'scam')`, [p2.id]));
await as(B, () => db.query(`select report_outside_listing($1, 'scam')`, [p2.id]));
ok('repeat and brand-new reporters don\'t count yet', (await one(`select status from outside_listings where id = $1`, [p2.id])).status === 'live');
await as(C, () => db.query(`select report_outside_listing($1, 'scam', 'asks for a fee')`, [p2.id]));
ok('three established reporters hold it for staff', (await one(`select status from outside_listings where id = $1`, [p2.id])).status === 'held');
await as(M, () => db.query(`select decide_outside_listing($1, true)`, [p2.id]));
ok('staff put it back and the reports close', (await one(`select status from outside_listings where id = $1`, [p2.id])).status === 'live'
  && (await one(`select count(*)::int n from reports where target_type = 'outside_listing' and target_id = $1 and status = 'open'`, [p2.id])).n === 0);
await upsert('zooniverse', items.slice(0, 2), false);
ok('a kept listing stays live after the next import', (await one(`select status from outside_listings where id = $1`, [p2.id])).status === 'live');

// --- added by hand ------------------------------------------------------------------------------
ok('members can\'t add listings', /staff only/.test(await as(A, () => fails(() => db.query(`select add_outside_listing('Beach day', 'https://example.org/b', 'Surfrider')`)))));
ok('a hand-added listing needs a link and a credit', /link/.test(await as(M, () => fails(() => db.query(`select add_outside_listing('Beach day', 'ftp://x', 'Surfrider')`))))
  && /credit/.test(await as(M, () => fails(() => db.query(`select add_outside_listing('Beach day', 'https://example.org/b', '')`)))));
const man = await as(M, () => one(`select * from add_outside_listing('Beach cleanup day', 'https://example.org/beach', 'Surfrider', 'Bring gloves', 'shift', 'planet', false, 'San Diego', 32.71, -117.16)`));
ok('staff add one by hand', man.status === 'live' && man.added_by === M && man.source_key === 'manual');
ok('the hand source needs no terms note', (await as(X, () => one(`select enabled e from set_outside_source('manual', true)`))).e === true);
ok('hand-added work shows with its place', (await listAs(A, `p_kind => 'shift'`)).some((r) => r.title === 'Beach cleanup day' && r.lat !== null));
await as(X, () => db.query(`select set_outside_source('zooniverse', false)`));
ok('turning a source off takes its listings down', (await listAs(A)).every((r) => r.source_key !== 'zooniverse')
  && (await one(`select count(*)::int n from outside_listings where source_key = 'zooniverse' and status in ('live','held')`)).n === 0);
ok('turning it back on keeps the earlier terms check', (await as(X, () => one(`select enabled e from set_outside_source('zooniverse', true)`))).e === true);
await upsert('zooniverse', items.slice(0, 2));

// --- alerts ----------------------------------------------------------------------------------
ok('signed-out people can\'t save alerts', /permission denied/.test(await asAnon(() => fails(() => db.query(`select save_work_alert('Beach')`)))));
ok('alerts check their fields', /kind/.test(await as(A, () => fails(() => db.query(`select save_work_alert('Bad', array['spaceship'])`))))
  && /theme/.test(await as(A, () => fails(() => db.query(`select save_work_alert('Bad', '{}', 'nonsense')`)))));
const al = await as(A, () => one(`select * from save_work_alert('Old logs', '{}', 'planet', 'any', 'weather')`));
await as(A, () => db.query(`select save_work_alert('Near home', array['shift'], null, 'local', null, 32.7157, -117.1611, 25)`));
ok('alert spots are rounded', (await as(A, () => q(`select * from my_work_alerts()`))).find((r) => r.name === 'Near home').near_lat === 32.7);
ok('people only see their own alerts', (await as(B, () => q(`select * from my_work_alerts()`))).length === 0
  && (await as(B, () => q(`select * from work_alerts`))).length === 0);
for (let i = 0; i < 9; i++) await as(B, () => db.query(`select save_work_alert($1)`, [`Alert ${i}`]));
await as(B, () => db.query(`select save_work_alert('Alert 10')`));
ok('ten alerts at most', /10 alerts/.test(await as(B, () => fails(() => db.query(`select save_work_alert('Alert 11')`)))));
await db.exec(`delete from work_alerts where user_id = '${B}'`);
await db.exec(`update work_alerts set checked_at = now() - interval '1 day'`);
ok('no alerts while Open Work is off', (await one(`select woi_run_work_alerts() n`)).n === 0);
await db.exec(`update feature_flags set state = 'on' where key = 'open_work'`);
// Something new nearby, and something new far away.
await db.exec(`update outside_listings set first_seen_at = now() where source_key = 'zooniverse'`);
await as(M, () => db.query(`select add_outside_listing('River cleanup in Phoenix', 'https://example.org/river', 'Keep Phoenix Beautiful', '', 'shift', 'planet', false, 'Phoenix', 33.45, -112.07)`));
const sent = (await one(`select woi_run_work_alerts() n`)).n;
const notes = await q(`select message, link from notifications where user_id = $1 and type = 'work_alert'`, [A]);
ok('matching alerts send one note each', sent === 2 && notes.length === 2, `${sent} ${JSON.stringify(notes)}`);
ok('the words alert matched the weather-log listing', notes.some((n) => /Old logs/.test(n.message) && n.link === '/?page=work'));
ok('the near-home alert matched the San Diego shift, not Phoenix', notes.some((n) => /1 new listing matches "Near home"/.test(n.message)));
await db.exec(`update work_alerts set checked_at = now() - interval '1 day'`);
ok('at most one note a day per alert', (await one(`select woi_run_work_alerts() n`)).n === 0);
await as(A, () => db.query(`select delete_work_alert($1)`, [al.id]));
const keep = (await as(A, () => one(`select id from my_work_alerts() limit 1`))).id;
await as(B, () => db.query(`select delete_work_alert($1)`, [keep]));
ok('people delete their own alerts only', (await as(A, () => q(`select * from my_work_alerts()`))).length === 1);
ok('a member who can\'t see Open Work gets no alerts', await (async () => {
  await db.exec(`update feature_flags set state = 'staff' where key = 'open_work'; update work_alerts set checked_at = now() - interval '2 days', last_sent_at = null`);
  return (await one(`select woi_run_work_alerts() n`)).n === 0;
})());

// --- importers (fixtures, no network) ---------------------------------------------------------
const A_ = await import(pathToFileURL(path.resolve(dir, 'functions/_shared/outsideAdapters.mjs')).href);
const zoo = A_.mapZooniverse({ projects: [
  { id: '11', display_name: 'Snapshot Safari', description: 'Spot animals in camera-trap photos', slug: 'zooniverse/snapshot-safari', launch_approved: true, state: 'live' },
  { id: '12', display_name: 'Unapproved test', slug: 'someone/test', launch_approved: false },
  { id: '13', display_name: 'Paused one', slug: 'x/paused', launch_approved: true, state: 'paused' },
] });
ok('Zooniverse: only approved, live projects, linked back', zoo.length === 1 && zoo[0].url === 'https://www.zooniverse.org/projects/zooniverse/snapshot-safari');
const rw = A_.mapReliefweb({ data: [{ id: 501, fields: { title: 'WASH Officer', url_alias: 'https://reliefweb.int/job/501/wash-officer',
  source: [{ name: 'Oxfam' }], country: [{ name: 'Kenya' }], city: [{ name: 'Nairobi' }], date: { closing: '2099-02-01T00:00:00+00:00' },
  body: 'Full text we must not copy' } }] });
ok('ReliefWeb: title, org, place, closing date and link only', rw[0].summary === '' && rw[0].org === 'Oxfam' && rw[0].city === 'Nairobi'
  && rw[0].ends_at.startsWith('2099-02-01') && rw[0].url.includes('reliefweb.int/job/501') && rw[0].paid === true);
const hot = A_.mapHot({ results: [{ projectId: 9001, name: 'Map buildings after the flood', shortDescription: 'Trace roofs', organisationName: 'HOT', status: 'PUBLISHED' }] });
ok('HOT: projects become remote mapping missions', hot[0].url === 'https://tasks.hotosm.org/projects/9001' && hot[0].kind === 'mission' && hot[0].remote);
const gh = A_.mapGithubIssues('ushahidi/platform', [
  { number: 7, title: 'Fix the map legend', body: '## Steps\nClick the **legend**', html_url: 'https://github.com/ushahidi/platform/issues/7', labels: [{ name: 'good first issue' }, { name: 'javascript' }] },
  { number: 8, title: 'A pull request', html_url: 'https://github.com/ushahidi/platform/pull/8', pull_request: {} },
]);
ok('GitHub: issues only, label skills kept', gh.length === 1 && gh[0].external_id === 'ushahidi/platform#7' && gh[0].skills.join() === 'javascript');
const feed = A_.mapOpenWorkFeed({ org: 'Phoenix Food Bank', items: [
  { id: 'a1', title: 'Pack food boxes', summary: 'Saturday morning', url: 'https://food.example.org/a1', kind: 'shift', theme: 'community', remote: false,
    city: 'Phoenix', lat: 33.45, lng: -112.07, starts_at: '2099-01-10T09:00:00Z', skills: ['lifting'] },
  { title: 'No id' },
] }, 'https://food.example.org/open-work.json');
ok('Open Work feed: fields pass through, org credit kept', feed.length === 1 && feed[0].external_id === 'food.example.org:a1' && feed[0].org === 'Phoenix Food Bank' && feed[0].lat === 33.45);
const rssItems = A_.mapRss(`<?xml version="1.0"?><rss><channel><title>Green Corps</title>
  <item><title>Tree planting crew</title><link>https://green.example.org/jobs/1</link><guid>g1</guid><description><![CDATA[<p>Plant <b>trees</b></p>]]></description></item>
  <item><title>Bad link</title><link>javascript:alert(1)</link></item></channel></rss>`, 'https://green.example.org/feed.xml');
const atomItems = A_.mapRss(`<feed><title>Atom Org</title><entry><title>Atom role</title><link href="https://atom.example.org/r/2"/><id>urn:2</id><summary>Hi</summary></entry></feed>`, 'https://atom.example.org/feed');
ok('RSS and Atom: items with https links, feed title as credit', rssItems.length === 1 && rssItems[0].org === 'Green Corps' && rssItems[0].summary === 'Plant trees'
  && atomItems.length === 1 && atomItems[0].url === 'https://atom.example.org/r/2');
ok('fetching refuses plain http', /https/.test(await fails(() => A_.getText('http://example.org/feed'))));
ok('a source without its secret says so', /RELIEFWEB_APPNAME/.test(await fails(() => A_.reliefweb({ config: {} }, {}, () => ''))));
await db.exec(`update outside_sources set enabled = true, terms_note = 'test' where key in ('reliefweb_jobs', 'partner_feeds')`);
const rr = await upsert('reliefweb_jobs', rw);
const fr = await upsert('partner_feeds', feed);
ok('importer output goes into the database', rr.new === 1 && fr.new === 1, JSON.stringify([rr, fr]));
const fed = await one(`select kind, theme, is_remote, city, lat from outside_listings where source_key = 'partner_feeds'`);
ok('a partner shift keeps its kind, theme and rounded place', fed.kind === 'shift' && fed.theme === 'community' && fed.is_remote === false && fed.city === 'Phoenix');

console.log(failed ? `\n${failed} FAILED` : "\nall passed");
process.exit(failed ? 1 : 0);
