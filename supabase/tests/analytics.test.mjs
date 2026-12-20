// Checks launch-gate analytics: visits are recorded safely, nobody but admins
// can read them, the funnel and week-2 return add up, and the gate scorecard.
//   npm run test:analytics
import { bootDb } from './_harness.mjs';

const { db, ok, as, asAnon, fails, q, one, addUsers, done } = await bootDb(['seed.sql']);
console.log('migrations and seeds applied');

const ADMIN = '00000000-0000-4000-8000-0000000ad001';
const A = '00000000-0000-4000-8000-00000000a001';
const B = '00000000-0000-4000-8000-00000000b001';
await addUsers([{ id: ADMIN, name: 'Admin' }, { id: A, name: 'Ari' }, { id: B, name: 'Bea' }]);
await db.exec(`update profiles set role = 'admin' where id = '${ADMIN}'`);
const S1 = 'sess_aaaaaaaaaaaaaaaa1';
const S2 = 'sess_bbbbbbbbbbbbbbbb2';
const visit = (s, o = {}) => db.query(`select log_visit($1, $2, $3, $4, $5, $6, $7)`,
  [s, o.page ?? 'home', o.source ?? '', o.ref ?? null, o.campaign ?? '', o.device ?? 'phone', o.lang ?? 'en-US']);

// --- recording --------------------------------------------------------------------------
await asAnon(() => visit(S1, { source: 'news.ycombinator.com' }));
await asAnon(() => visit(S1, { source: 'news.ycombinator.com' }));
ok('one row per session per day', (await one(`select count(*)::int n from site_visits where session_id = $1`, [S1])).n === 1);
await as(A, () => visit(S1));
ok('signing in attaches the member to the visit', (await one(`select user_id from site_visits where session_id = $1`, [S1])).user_id === A);
await as(B, () => visit(S1));
ok('another member cannot take over a visit', (await one(`select user_id from site_visits where session_id = $1`, [S1])).user_id === A);
await asAnon(() => visit('bad id!', {}));
await asAnon(() => visit(S2, { page: '<script>', source: 'evil.com/<x>', ref: 'NOT VALID!', device: 'toaster', lang: 'xx_bad_lang' }));
const v2 = await one(`select * from site_visits where session_id = $1`, [S2]);
ok('bad session ids are dropped quietly', (await one(`select count(*)::int n from site_visits where session_id = 'bad id!'`)).n === 0);
ok('page, source and device are cleaned', v2.first_page === 'script' && v2.source === 'evil.comx' && v2.device === '' && v2.lang === '' && v2.ref_code === null,
  JSON.stringify(v2));
ok('a good share code is kept', await (async () => {
  await asAnon(() => visit('sess_cccccccccccccccc3', { ref: 'ab12cd34' }));
  return (await one(`select ref_code from site_visits where session_id = 'sess_cccccccccccccccc3'`)).ref_code === 'ab12cd34';
})());

// --- privacy ---------------------------------------------------------------------------
ok('visitors cannot read visits', !!(await fails(() => asAnon(() => q('select * from site_visits')))));
ok('members cannot read visits', !!(await fails(() => as(A, () => q('select * from site_visits')))));
ok('members cannot write visits directly', !!(await fails(() => as(A, () => db.query(`insert into site_visits (session_id) values ('sess_dddddddddddddddd4')`)))));
ok('members cannot see the funnel', /admins only/.test(await fails(() => as(A, () => q('select launch_funnel(28)')))));
ok('members cannot see the scorecard', /admins only/.test(await fails(() => as(A, () => q('select launch_gate_scorecard()')))));
ok('members cannot set launch numbers', /admins only/.test(await fails(() => as(A, () => q(`select set_launch_metric('x_followers', 9999)`)))));
ok('no IP or browser columns exist', (await one(`select count(*)::int n from information_schema.columns where table_name = 'site_visits'
  and column_name in ('ip', 'ip_address', 'user_agent', 'ua', 'fingerprint')`)).n === 0);

// --- daily cap --------------------------------------------------------------------------
await db.exec(`update site_visit_daily_cap set n = 100000`);
await asAnon(() => visit('sess_eeeeeeeeeeeeeeee5'));
ok('calls past the daily cap are ignored', (await one(`select count(*)::int n from site_visits where session_id = 'sess_eeeeeeeeeeeeeeee5'`)).n === 0);
await db.exec(`update site_visit_daily_cap set n = 10`);

// --- week-2 return ------------------------------------------------------------------------
await db.exec(`update profiles set created_at = now() - interval '20 days' where id in ('${A}', '${B}')`);
await db.exec(`insert into site_visits (visit_day, session_id, user_id) values ((now() - interval '10 days')::date, 'sess_ffffffffffffffff6', '${A}')`);
const w2 = (await one(`select woi_week2_return(60) r`)).r;
ok('week-2 return counts who came back on days 7 to 13', w2.cohort === 2 && w2.returned === 1, JSON.stringify(w2));
ok('week-2 return is a percent', w2.pct === 50, String(w2.pct));
ok('visits count toward weekly actives', (await one(`select woi_weekly_actives() n`)).n >= 1);

// --- funnel ----------------------------------------------------------------------------
await as(B, () => db.query(`insert into ideas (title, description, category) values ('Tool library', 'Lend tools', 'community')`).catch(() => null));
const f = await as(ADMIN, async () => (await one('select launch_funnel(28) f')).f);
ok('funnel counts visits', f.visits >= 3, String(f.visits));
ok('funnel counts real sign-ups only', f.signups === 3 && f.confirmed === 3, `${f.signups}/${f.confirmed}`);
ok('funnel has channels, devices and pages', f.channels.some((c) => c.channel === 'news.ycombinator.com') && f.channels.some((c) => c.channel === 'share link')
  && f.devices.phone >= 1 && f.pages.length >= 1, JSON.stringify(f.channels));
ok('funnel has a weekly trend', Array.isArray(f.by_week) && f.by_week.length >= 4);
ok('days are clamped', (await as(ADMIN, async () => (await one('select launch_funnel(5000) f')).f)).days === 180);

// --- scorecard -------------------------------------------------------------------------
await as(ADMIN, () => q(`select set_launch_metric('x_followers', 450)`));
await as(ADMIN, () => q(`select set_launch_metric('waitlist', 60)`));
const sc = await as(ADMIN, async () => (await one('select launch_gate_scorecard() s')).s);
const m0 = sc.gates.find((g) => g.key === 'm0');
ok('scorecard covers the four gates', sc.gates.map((g) => g.key).join() === 'm0,m2,m3,m4', sc.gates.map((g) => g.key).join());
ok('eyes add X followers and the waitlist', Number(sc.actual.eyes) === 510);
ok('m0 eyes check is met at 510 of 500', m0.checks.find((c) => c.metric === 'eyes').met === true);
ok('m0 members check is not met yet', m0.checks.find((c) => c.metric === 'members').met === false);
ok('report age passes with no open reports', m0.checks.find((c) => c.metric === 'oldest_open_report_hours').met === (Number(sc.actual.oldest_open_report_hours) <= 24));
ok('example accounts never count as members', Number(sc.actual.members) === 3, String(sc.actual.members));

// --- pruning ----------------------------------------------------------------------------
await db.exec(`insert into site_visits (visit_day, session_id) values ((now() - interval '500 days')::date, 'sess_gggggggggggggggg7')`);
await db.query('select analytics_prune()');
ok('visits older than 400 days are deleted', (await one(`select count(*)::int n from site_visits where session_id = 'sess_gggggggggggggggg7'`)).n === 0);

done('analytics');
