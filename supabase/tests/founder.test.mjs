// Checks the founder inbox, report-brigade protection and the daily briefing
// against an in-process Postgres (PGlite).
//   npm run test:founder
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
const migrations = fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort();
for (const f of migrations) {
  try { await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8')); }
  catch (e) { console.log(`ERROR in ${f}:`, e.message, e.where || '', e.detail || ''); process.exit(2); }
}
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
await db.exec(`update rate_limits set max_count = 100000`);
console.log(`applied ${migrations.length} migrations and the seed`);

// --- people -----------------------------------------------------------------
const U = (n) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
const ADMIN = U(1), MOD = U(2), AUTHOR = U(3), AUTHOR2 = U(4), OUTSIDER = U(5);
const OLD = [10, 11, 12, 13, 14, 15, 16].map(U);       // 60-day-old accounts, no history
const RING = [20, 21, 22, 23, 24].map(U);              // 60 days old, all follow each other
const FRESH = [30, 31, 32, 33, 34].map(U);             // 10 days old
const BABY = U(40);                                    // 1 day old
const everyone = [ADMIN, MOD, AUTHOR, AUTHOR2, OUTSIDER, ...OLD, ...RING, ...FRESH, BABY];
for (const id of everyone) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`,
    [id, `${id.slice(-3)}@test.dev`, JSON.stringify({ display_name: `Person ${id.slice(-3)}` })]);
}
await db.exec(`
  update profiles set role = 'admin' where id = '${ADMIN}';
  update profiles set role = 'moderator' where id = '${MOD}';
  update profiles set created_at = now() - interval '60 days' where id in (${[ADMIN, MOD, AUTHOR, AUTHOR2, OUTSIDER, ...OLD, ...RING].map((x) => `'${x}'`).join(',')});
  update profiles set created_at = now() - interval '10 days' where id in (${FRESH.map((x) => `'${x}'`).join(',')});
  update profiles set created_at = now() - interval '1 day' where id = '${BABY}';
`);
for (const a of RING) for (const b of RING) if (a !== b) await db.query(`insert into follows (follower_id, following_id) values ($1, $2)`, [a, b]);

const newIdea = async (author, title) => (await one(
  `insert into ideas (title, description, author_id, author_name) values ($1, 'An idea worth discussing', $2, 'Author') returning id`, [title, author])).id;
const newComment = async (author, ideaId, text) => (await one(
  `insert into idea_comments (idea_id, user_id, author, text) values ($1, $2, 'Author', $3) returning id`, [ideaId, author, text])).id;
const report = (uid, type, id, reason = 'spam', details = null) => as(uid, async () =>
  db.query(`insert into reports (reporter_id, target_type, target_id, reason, details) values ($1, $2, $3, $4, $5)`, [uid, type, id, reason, details]));
const held = async (id) => (await one(`select held_at is not null h from idea_comments where id = $1`, [id])).h;
const age = (type, id, interval) => db.query(`update reports set created_at = now() - $3::interval where target_type = $1 and target_id = $2 and created_at > now() - interval '1 minute'`, [type, id, interval]);

const idea = await newIdea(AUTHOR, 'Community fridges on every block');

// --- 1. weights ----------------------------------------------------------------
const w = async (u) => Number((await one(`select woi_report_weight($1) w`, [u])).w);
ok('established reporter with no history counts 1', await w(OLD[0]) === 1);
ok('a 10-day-old account counts half', await w(FRESH[0]) === 0.5);
ok('a 1-day-old account counts nothing', await w(BABY) === 0);
ok('accuracy starts at 0.5', Number((await one(`select woi_reporter_accuracy($1) a`, [OLD[0]])).a) === 0.5);
ok('anon cannot read weights', !!(await fails(() => asAnon(() => q(`select woi_report_weight($1)`, [OLD[0]])))));

// --- 2. five established reporters over a few hours still hide a comment -----
const c1 = await newComment(AUTHOR, idea, 'This plan is a waste of money and you know it');
for (let i = 0; i < 5; i++) {
  await report(OLD[i], 'idea_comment', c1, 'spam');
  await age('idea_comment', c1, `${(5 - i) * 2} hours`);   // spread out: no burst
}
ok('5 spread-out established reports hide the comment', await held(c1));
ok('no brigade for spread-out reports', (await one(`select count(*)::int n from report_brigades where target_id = $1`, [c1])).n === 0);

// --- 3. a connected ring reporting in one burst does NOT hide it -------------
const c2 = await newComment(AUTHOR2, idea, 'I disagree with the club leadership about the budget');
for (const r of RING) await report(r, 'idea_comment', c2, 'harassment');
const b2 = await one(`select * from report_brigades where target_id = $1`, [c2]);
ok('burst from a follow ring is marked as a brigade', !!b2 && b2.status === 'open', JSON.stringify(b2));
ok('brigade names the connected signal', b2 && b2.signals.includes('burst') && b2.signals.includes('connected'), JSON.stringify(b2?.signals));
ok('brigade lists all 5 reporters', b2 && b2.reporter_ids.length === 5 && b2.report_count === 5);
ok('brigaded comment stays up', !(await held(c2)));
ok('staff were told about the brigade once',
  (await one(`select count(*)::int n from notifications where type = 'brigade' and user_id = $1`, [MOD])).n === 1);

// --- 4. burst of new accounts is a brigade too --------------------------------
const c3 = await newComment(AUTHOR2, idea, 'The mayor should publish the contract');
for (const r of FRESH.slice(0, 4)) await report(r, 'idea_comment', c3, 'misinformation');
const b3 = await one(`select * from report_brigades where target_id = $1`, [c3]);
ok('4 new accounts in an hour = brigade with new_accounts', b3 && b3.signals.includes('new_accounts'), JSON.stringify(b3));

// --- 5. three reports are not a burst -------------------------------------------
const c4 = await newComment(AUTHOR, idea, 'Totally normal comment');
for (const r of OLD.slice(0, 3)) await report(r, 'idea_comment', c4, 'spam');
ok('3 reports never make a brigade', (await one(`select count(*)::int n from report_brigades where target_id = $1`, [c4])).n === 0);

// --- 6. threats during a brigade need 3 trusted reporters ----------------------
const c5 = await newComment(AUTHOR2, idea, 'Another opinion people dislike');
// 4 reporters with a bad record (3 dismissed reports each)
const BAD = [50, 51, 52, 53].map(U);
for (const id of BAD) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}')`, [id, `${id.slice(-3)}@test.dev`]);
  await db.query(`update profiles set created_at = now() - interval '90 days' where id = $1`, [id]);
  for (let k = 0; k < 3; k++) {
    await db.query(`insert into reports (reporter_id, target_type, target_id, reason, status, created_at) values ($1, 'idea', $2, 'spam', 'dismissed', now() - interval '30 days')`,
      [id, `00000000-0000-4000-8000-00000000${String(900 + k)}0`]);
  }
}
ok('a reporter with 3 dismissed reports has accuracy 0.2', Number((await one(`select woi_reporter_accuracy($1) a`, [BAD[0]])).a) === 0.2);
await report(BAD[0], 'idea_comment', c5, 'threat');
await report(BAD[1], 'idea_comment', c5, 'threat');
ok('2 threat reports still hide at once before any burst (unchanged rule)', await held(c5));
await db.exec(`update idea_comments set held_at = null, held_reason = null where id = '${c5}'`);
await report(BAD[2], 'idea_comment', c5, 'threat');
await report(BAD[3], 'idea_comment', c5, 'threat');
await db.exec(`update idea_comments set held_at = null where id = '${c5}'`);
const b5 = await one(`select * from report_brigades where target_id = $1`, [c5]);
ok('low-accuracy burst is a brigade', b5 && b5.signals.includes('low_accuracy'), JSON.stringify(b5));
await report(OLD[5], 'idea_comment', c5, 'threat');
ok('during a brigade, untrusted threat reports do not hide it', !(await held(c5)));
await report(OLD[6], 'idea_comment', c5, 'threat');
await report(OUTSIDER, 'idea_comment', c5, 'threat');
ok('3 trusted threat reporters hide it even during a brigade', await held(c5));

// --- 7. child safety always hides ---------------------------------------------
await report(FRESH[4], 'idea_comment', c3, 'child_safety');
ok('child-safety report hides a brigaded comment at once', await held(c3));

const b3row = await one(`select id from report_brigades where target_id = $1`, [c3]);
const cserr = await fails(() => as(MOD, () => q(`select decide_brigade($1, 'protect')`, [b3row.id])));
ok('a brigade with a child-safety report cannot be protected from the inbox', !!cserr && /Safety Queue/.test(cserr), cserr);

// --- 8. the inbox -------------------------------------------------------------
const verr = await fails(() => as(OUTSIDER, () => q(`select * from founder_inbox()`)));
ok('ordinary members cannot open the inbox', !!verr && /moderators only/.test(verr), verr);
ok('anon cannot open the inbox', !!(await fails(() => asAnon(() => q(`select * from founder_inbox()`)))));
const inbox = await as(MOD, () => q(`select * from founder_inbox()`));
const brigadeRow = inbox.find((r) => r.lane === 'brigade' && r.meta.target_id === c2);
ok('inbox shows the brigade row', !!brigadeRow, JSON.stringify(inbox.map((r) => [r.lane, r.title])));
ok('brigade row lists reporters with accuracy and age', brigadeRow && brigadeRow.meta.reporters.length === 5
  && brigadeRow.meta.reporters.every((r) => r.accuracy !== undefined && r.days_old >= 59));
ok('brigade row says when a child-safety report is open', inbox.find((r) => r.lane === 'brigade' && r.meta.target_id === c3)?.meta.child_safety === true
  && brigadeRow.meta.child_safety === false);
ok('brigaded post is not listed twice in safety', !inbox.some((r) => r.lane === 'safety' && r.meta.target_id === c2));
ok('held comment shows as urgent safety', inbox.some((r) => r.lane === 'safety' && r.meta.target_id === c1 && r.urgency === 3));
ok('urgent rows come first', inbox.findIndex((r) => r.urgency < 3) === -1 || inbox.slice(0, inbox.findIndex((r) => r.urgency < 3)).every((r) => r.urgency === 3));
const newbieIdea = await newIdea(BABY, 'Brand new idea from a brand new account');
const inbox2 = await as(MOD, () => q(`select * from founder_inbox()`));
ok('new idea from a new account is in Ideas to review', inbox2.some((r) => r.lane === 'ideas' && r.item_id === newbieIdea));
ok('moderators do not see the briefing lane', !inbox2.some((r) => r.lane === 'briefing'));
const summary = await as(MOD, () => one(`select founder_inbox_summary() s`));
ok('summary has counters', summary.s && typeof summary.s.done_today === 'number' && summary.s.is_admin === false, JSON.stringify(summary));

// --- 9. protect a brigaded post -------------------------------------------------
const accBefore = Number((await one(`select woi_reporter_accuracy($1) a`, [RING[0]])).a);
const notesBefore = (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'report_update'`, [RING[0]])).n;
ok('only staff can decide a brigade', !!(await fails(() => as(OUTSIDER, () => q(`select decide_brigade($1, 'protect')`, [b2.id])))));
const res = await as(MOD, () => one(`select decide_brigade($1, 'protect', 'Disagreement, not harassment') r`, [b2.id]));
ok('decide_brigade returns the decision', res.r.decision === 'protect', JSON.stringify(res));
ok('brigade marked protected', (await one(`select status from report_brigades where id = $1`, [b2.id])).status === 'protected');
ok('its reports are dismissed', (await one(`select count(*)::int n from reports where target_id = $1 and status = 'open'`, [c2])).n === 0);
ok('reporters\' accuracy drops', Number((await one(`select woi_reporter_accuracy($1) a`, [RING[0]])).a) < accBefore);
ok('reporters are told', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'report_update'`, [RING[0]])).n === notesBefore + 1);
const prot = await one(`select * from report_protections where target_type = 'idea_comment' and target_id = $1`, [c2]);
ok('post is protected for about 30 days', prot && new Date(prot.protected_until) - Date.now() > 29 * 864e5);
ok('a decided brigade cannot be decided again', !!(await fails(() => as(MOD, () => q(`select decide_brigade($1, 'protect')`, [b2.id])))));

// After protection: spread-out spam reports from 5 trusted people do not hide it.
for (let i = 0; i < 5; i++) await report(OLD[i], 'idea_comment', c2, 'spam');
ok('protected post is not hidden by 5 ordinary reports', !(await held(c2)));
for (const r of [OLD[0], OLD[1], OLD[2]]) {
  await db.query(`delete from reports where reporter_id = $1 and target_id = $2`, [r, c2]);
  await report(r, 'idea_comment', c2, 'threat');
}
ok('protected post is still hidden by 3 trusted threat reports', await held(c2));

// not_brigade
const r3 = await as(ADMIN, () => one(`select decide_brigade($1, 'not_brigade', 'Reports look genuine') r`, [b3.id]));
ok('not_brigade closes the row without touching reports', r3.r.decision === 'not_brigade'
  && (await one(`select count(*)::int n from reports where target_id = $1 and status = 'open'`, [c3])).n > 0);

// protect_target directly
ok('members cannot protect posts', !!(await fails(() => as(OUTSIDER, () => q(`select protect_target('idea', $1, 30)`, [idea])))));
const until = await as(MOD, () => one(`select protect_target('idea', $1, 500) u`, [idea]));
ok('protection is capped at 90 days', new Date(until.u) - Date.now() < 91 * 864e5);

// --- 10. daily briefing ---------------------------------------------------------
ok('anon cannot run the briefing', !!(await fails(() => asAnon(() => q(`select run_daily_briefing()`)))));
ok('members cannot run the briefing', !!(await fails(() => as(OUTSIDER, () => q(`select run_daily_briefing()`)))));
ok('moderators cannot refresh it', !!(await fails(() => as(MOD, () => q(`select refresh_daily_briefing()`)))));
const brief = await one(`select * from run_daily_briefing()`);
ok('briefing saved for today', !!brief && ['red', 'amber', 'green'].includes(brief.status), JSON.stringify(brief));
console.log('      briefing:', brief.status, JSON.stringify(brief.items.map((i) => `${i.level}: ${i.title}`)));
ok('every public table has row-level security', brief.numbers.tables_without_rls.length === 0, JSON.stringify(brief.numbers.tables_without_rls));
ok('briefing sees the open child-safety item', brief.items.some((i) => i.area === 'Safety' && i.level === 'red' && /child-safety item/.test(i.title)));
ok('briefing counts staff', brief.numbers.admins === 1 && brief.numbers.moderators === 1);
ok('admins get one notification', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'briefing'`, [ADMIN])).n === 1);
await as(ADMIN, () => q(`select refresh_daily_briefing()`));
ok('a refresh does not notify again', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'briefing'`, [ADMIN])).n === 1);
ok('one briefing per day', (await one(`select count(*)::int n from daily_briefings`)).n === 1);
ok('moderators cannot read briefings', (await as(MOD, () => q(`select * from daily_briefings`))).length === 0);
ok('admins can read briefings', (await as(ADMIN, () => q(`select * from daily_briefings`))).length === 1);
const adminInbox = await as(ADMIN, () => q(`select * from founder_inbox()`));
ok('admins see the briefing at the top of the inbox', adminInbox.some((r) => r.lane === 'briefing'));

// new staff since yesterday, a broken ledger and a table without RLS all show red
await db.exec(`update daily_briefings set for_date = current_date - 1`);
await db.exec(`update profiles set role = 'moderator' where id = '${OUTSIDER}'`);
await db.exec(`update profiles set coins = coins + 999 where id = '${AUTHOR}'`);
await db.exec(`create table public.oops_no_rls (id int)`);
const b2nd = await one(`select * from run_daily_briefing()`);
ok('new moderator is flagged red', b2nd.items.some((i) => i.area === 'Security' && i.level === 'red' && /new admin or moderator/.test(i.title)), JSON.stringify(b2nd.items));
ok('balance mismatch is flagged red', b2nd.items.some((i) => i.area === 'Money' && i.level === 'red' && /from the ledger/.test(i.title)));
ok('table without RLS is flagged red', b2nd.items.some((i) => i.area === 'Security' && /without row-level security/.test(i.title) && /oops_no_rls/.test(i.detail)));
ok('status is red', b2nd.status === 'red');

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
