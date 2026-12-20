// Checks "Download my data" and "Delete my account": exports hold only the
// member's own rows, deletion removes or anonymizes posts as chosen, admins
// hand over first, and deleting a busy demo account works with every seed loaded.
//   npm run test:account
import { bootDb } from './_harness.mjs';

const SEEDS = ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_impact.sql', 'seed_events.sql', 'seed_roles.sql',
  'seed_licenses.sql', 'seed_spread.sql', 'seed_fund.sql', 'seed_team_spaces.sql', 'seed_missions.sql', 'seed_sponsors.sql',
  'seed_showcase.sql', 'seed_calendar.sql'];
const { db, ok, as, asAnon, asService, fails, q, one, addUsers, done } = await bootDb(SEEDS);
console.log('migrations and all seeds applied');

const A = '00000000-0000-4000-8000-00000000a001';
const B = '00000000-0000-4000-8000-00000000b001';
const ADMIN = '00000000-0000-4000-8000-0000000ad001';
await addUsers([{ id: A, name: 'Ari' }, { id: B, name: 'Bea' }, { id: ADMIN, name: 'Admin' }]);
await db.exec(`update profiles set role = 'admin' where id = '${ADMIN}'`);

const addIdea = async (uid, title) => (await one(
  `insert into ideas (title, category, author_id, author_name) values ($1, 'community', $2, (select display_name from profiles where id = $2)) returning id`,
  [title, uid])).id;
const ideaA = await addIdea(A, 'Ari tool library');
const ideaB = await addIdea(B, 'Bea seed swap');
await db.query(`insert into idea_comments (idea_id, user_id, author, text) values ($1, $2, 'Ari', 'Love it'), ($3, $4, 'Bea', 'Thanks')`, [ideaB, A, ideaA, B]);

// --- export ----------------------------------------------------------------------------
ok('visitors cannot export', !!(await fails(() => asAnon(() => q('select export_my_data()')))));
const ex = await as(A, async () => (await one('select export_my_data() e')).e);
ok('export has the account and profile', ex.account.id === A && ex.data.profile?.[0]?.id === A);
ok('export has my ideas', ex.data.ideas?.some((i) => i.id === ideaA));
ok('export has my comments', ex.data.idea_comments?.length === 1 && ex.data.idea_comments[0].text === 'Love it');
const blob = JSON.stringify(ex);
ok('export never includes other members\' rows', !blob.includes('Bea seed swap') && !blob.includes('Thanks'));
ok('export leaves out staff columns', !Object.keys(ex.data).some((k) => /reviewed_by|decided_by|set_by|moderation_actions|content_flags/.test(k)));
await as(A, async () => { await q('select export_my_data()'); await q('select export_my_data()'); });
ok('exports are limited to 3 in 10 minutes', /3 times in 10 minutes/.test(await fails(() => as(A, () => q('select export_my_data()')))));

// --- preview -----------------------------------------------------------------------------
const pv = await as(A, async () => (await one('select account_deletion_preview() p')).p);
ok('preview counts posts', Number(pv.posts.ideas) === 1 && Number(pv.posts.comments) === 1, JSON.stringify(pv.posts));
ok('members have no blockers', pv.blockers.length === 0);
const pvAdmin = await as(ADMIN, async () => (await one('select account_deletion_preview() p')).p);
ok('admins must hand over first', pvAdmin.blockers.length === 1);

// --- prepare is service-only ----------------------------------------------------------
ok('members cannot run the deletion step', /service role only|permission denied/.test(await fails(() => as(A, () => q(`select woi_prepare_account_deletion($1, false)`, [A])))));
ok('members cannot list storage paths', !!(await fails(() => as(A, () => q(`select * from woi_account_storage_paths($1)`, [A])))));
ok('admins are refused', /hand over/.test(await fails(() => asService(() => q(`select woi_prepare_account_deletion($1, false)`, [ADMIN])))));

// --- delete, removing posts ---------------------------------------------------------------
await asService(() => q(`select woi_prepare_account_deletion($1, false)`, [A]));
await db.query(`delete from auth.users where id = $1`, [A]);
ok('the profile is gone', (await one('select count(*)::int n from profiles where id = $1', [A])).n === 0);
ok('their idea is gone', (await one('select count(*)::int n from ideas where id = $1', [ideaA])).n === 0);
ok('their comment on someone else\'s idea is gone', (await one(`select count(*)::int n from idea_comments where idea_id = $1`, [ideaB])).n === 0);
ok('the other member\'s idea stays', (await one('select count(*)::int n from ideas where id = $1', [ideaB])).n === 1);
ok('deletion is counted with no personal details', await (async () => {
  const r = await one('select * from account_deletions order by id desc limit 1');
  return r && r.kept_posts === false && Object.keys(r).sort().join() === 'deleted_at,had_days,id,kept_posts';
})());

// --- delete, keeping posts as Former member ---------------------------------------------
await asService(() => q(`select woi_prepare_account_deletion($1, true)`, [B]));
await db.query(`delete from auth.users where id = $1`, [B]);
const kept = await one('select author_id, author_name from ideas where id = $1', [ideaB]);
ok('kept ideas stay up as Former member', kept && kept.author_id === null && kept.author_name === 'Former member', JSON.stringify(kept));
ok('the name is gone from kept comments', (await one(`select count(*)::int n from idea_comments where author = 'Bea'`)).n === 0);

// --- every seed loaded: the busiest demo account can be deleted ---------------------------
const busiest = await one(`select p.id, p.display_name from profiles p where p.is_seed
  order by (select count(*) from ideas where author_id = p.id) + (select count(*) from group_members where user_id = p.id) desc limit 1`);
const err = await fails(async () => {
  await asService(() => q(`select woi_prepare_account_deletion($1, false)`, [busiest.id]));
  await db.query(`delete from auth.users where id = $1`, [busiest.id]);
});
ok('a demo account with ideas, clubs, missions and points deletes cleanly', err === false, err || busiest.display_name);
ok('no rows still point at the deleted account', await (async () => {
  const links = await q('select * from woi_owner_links()');
  for (const l of links) {
    const r = await one(`select count(*)::int n from public.${l.tbl} where ${l.col} = $1`, [busiest.id]);
    if (r.n) { console.log('  left in', l.tbl, l.col, r.n); return false; }
  }
  return true;
})());

done('account');
