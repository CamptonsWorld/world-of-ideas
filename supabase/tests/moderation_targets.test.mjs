// Moderation covers every kind of post: every type the safety check scans is in
// the moderation_targets registry, the queue shows a preview for it, and Remove
// takes it down the right way (archive, revert, decline, refund) instead of
// failing with "unknown content type".
//   npm run test:moderation
import fs from 'node:fs';
import { bootDb, supabaseDir } from './_harness.mjs';

const SEEDS = ['seed.sql', 'seed_commons.sql', 'seed_events.sql', 'seed_missions.sql', 'seed_roles.sql'];
const { db, ok, as, fails, q, one, addUsers, done } = await bootDb(SEEDS);
console.log('migrations and seeds applied');

// --- every scanned type is registered (static, so a new feature can't forget) ---
const scanned = new Set();
for (const f of fs.readdirSync(`${supabaseDir}/migrations`).filter((f) => f.endsWith('.sql'))) {
  const sql = fs.readFileSync(`${supabaseDir}/migrations/${f}`, 'utf8').replace(/--[^\n]*/g, '');
  for (const m of sql.matchAll(/woi_safety_scan\('([a-z_]+)'/g)) scanned.add(m[1]);
  for (const m of sql.matchAll(/woi_safety_match\('([a-z_]+)'/g)) scanned.add(m[1]);
}
const registered = new Set((await q('select target_type from moderation_targets')).map((r) => r.target_type));
const missing = [...scanned].filter((t) => !registered.has(t));
ok('every type the safety check scans is in moderation_targets', missing.length === 0, missing.join(', '));
ok('the original 12 types are still there', ['idea', 'idea_comment', 'discussion', 'discussion_comment', 'guide', 'guide_comment',
  'group', 'group_post', 'group_chat_message', 'chat_message', 'message', 'profile'].every((t) => registered.has(t)));

const regs = await q('select * from moderation_targets');
const badTables = regs.filter((r) => !r.tbl || false);
for (const r of regs) {
  const cols = (await q(`select column_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [r.tbl])).map((c) => c.column_name);
  const need = [r.author_col, r.title_col, r.body_col, 'id'].filter(Boolean).concat(r.holdable ? ['held_at', 'held_reason'] : []);
  const gone = need.filter((c) => !cols.includes(c));
  if (gone.length) badTables.push({ ...r, gone });
}
ok('every registered table and column exists', badTables.length === 0, JSON.stringify(badTables.map((b) => `${b.target_type}: ${b.gone}`)));
const fns = regs.filter((r) => r.remove_fn).map((r) => r.remove_fn);
const haveFns = (await q(`select 'public.' || proname f from pg_proc where pronamespace = 'public'::regnamespace`)).map((r) => r.f);
ok('every remover function exists', fns.every((f) => haveFns.includes(f)), fns.filter((f) => !haveFns.includes(f)).join(', '));
const noRls = await q(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`);
ok('every table in public has row-level security on', noRls.length === 0, noRls.map((r) => r.relname).join(', '));

// --- people ---
const A = '00000000-0000-4000-8000-00000000a0d1';
const B = '00000000-0000-4000-8000-00000000b0d1';
const MOD = '00000000-0000-4000-8000-0000000d0d01';
await addUsers([{ id: A, name: 'Ari Mod' }, { id: B, name: 'Bea Mod' }, { id: MOD, name: 'Mo Derator' }]);
await db.exec(`update profiles set role = 'moderator' where id = '${MOD}'`);

ok('members cannot change the registry', !!(await fails(() => as(A, () => q(`insert into moderation_targets (target_type, tbl, author_col, noun) values ('x', 'ideas', 'author_id', 'x')`)))));
ok('members cannot call the remover', !!(await fails(() => as(A, () => q(`select woi_moderation_remove('poll', gen_random_uuid(), null)`)))));
ok('members cannot moderate', !!(await fails(() => as(A, () => q(`select moderate_content('poll', gen_random_uuid()::text, 'remove')`)))));

const flag = (type, id, author) => db.query(
  `insert into content_flags (target_type, target_id, author_id, category, action, excerpt) values ($1, $2, $3, 'harassment', 'flag', 'test')`,
  [type, String(id), author]);
const report = (who, type, id) => as(who, () => q(
  `insert into reports (reporter_id, target_type, target_id, reason) values ($1, $2, $3, 'Harassment or bullying')`, [who, type, String(id)]));
const moderate = (type, id, action, notes = null) => as(MOD, async () => (await one(
  `select moderate_content($1, $2, $3, null, 'none', $4) r`, [type, String(id), action, notes])).r);
const queue = () => as(MOD, () => q('select * from safety_queue(200)'));

// --- wiki edit: remove reverts the page ---
const page = (await one(`insert into wiki_pages (slug, title, summary, body, status, created_by) values ('mod-test', 'Tool library how-to', 'v1', '', 'pending', $1) returning id`, [A])).id;
const rev1 = (await one(`insert into wiki_revisions (page_id, author_id, title, summary, body, status) values ($1, $2, 'Tool library how-to', 'v1', 'First good version of the page.', 'approved') returning id`, [page, A])).id;
await db.query('select woi_wiki_apply($1)', [rev1]);
const rev2 = (await one(`insert into wiki_revisions (page_id, author_id, title, summary, body, status, base_revision_id) values ($1, $2, 'Tool library how-to', 'v2', 'Vandalised text that breaks the rules.', 'approved', $3) returning id`, [page, B, rev1])).id;
await db.query('select woi_wiki_apply($1)', [rev2]);
ok('the bad edit is live before moderation', (await one('select body from wiki_pages where id = $1', [page])).body.startsWith('Vandalised'));
await flag('wiki_revision', rev2, B);
const q1 = await queue();
const qRev = q1.find((r) => r.target_type === 'wiki_revision' && r.target_id === rev2);
ok('a flagged wiki edit shows in the Safety Queue with a preview and its author', !!qRev && /Vandalised/.test(qRev.preview || '') && qRev.author_name === 'Bea Mod', JSON.stringify(qRev));
const r1 = await moderate('wiki_revision', rev2, 'remove', 'Vandalism');
ok('Remove works on a wiki edit', !!r1);
const pg = await one('select body, current_revision_id, status from wiki_pages where id = $1', [page]);
ok('the page goes back to the last good edit', pg.body.startsWith('First good') && pg.current_revision_id === rev1 && pg.status === 'published', JSON.stringify(pg));
ok('the bad edit is kept, marked rejected, for the record', (await one('select status, review_note from wiki_revisions where id = $1', [rev2])).status === 'rejected');
ok('its flag is closed', (await one(`select status from content_flags where target_type = 'wiki_revision' and target_id = $1`, [rev2])).status === 'actioned');
ok('the author is told', Number((await one(`select count(*) n from notifications where user_id = $1 and type = 'safety' and message like '%wiki edit%'`, [B])).n) === 1);

// removing the only edit archives the page
const page2 = (await one(`insert into wiki_pages (slug, title, status, created_by) values ('mod-test-2', 'Bad page', 'pending', $1) returning id`, [B])).id;
const only = (await one(`insert into wiki_revisions (page_id, author_id, title, body, status) values ($1, $1::uuid, 'Bad page', 'Nothing but rule breaking here.', 'approved') returning id`.replace('$1::uuid', `'${B}'`), [page2])).id;
await db.query('select woi_wiki_apply($1)', [only]);
await flag('wiki_revision', only, B);
await moderate('wiki_revision', only, 'remove');
ok('removing a page\'s only edit archives the page', (await one('select status from wiki_pages where id = $1', [page2])).status === 'archived');

// wiki page itself
await flag('wiki_page', page2, B);
await moderate('wiki_page', page2, 'remove');
ok('a removed wiki page is archived, not deleted', (await one('select status from wiki_pages where id = $1', [page2]))?.status === 'archived');

// --- poll: member report, queue, remove = declined ---
const poll = (await one(`insert into board_polls (title, body, status, created_by) values ('Ban the other club', 'A mean poll', 'proposed', $1) returning id`, [B])).id;
await report(A, 'poll', poll);
const qPoll = (await queue()).find((r) => r.target_type === 'poll' && r.target_id === poll);
ok('a member report on a poll reaches the Safety Queue', !!qPoll && qPoll.report_count === 1 && /Ban the other club: A mean poll/.test(qPoll.preview), JSON.stringify(qPoll));
await moderate('poll', poll, 'remove', 'Targets another club');
const pl = await one('select status, decline_reason, decided_by from board_polls where id = $1', [poll]);
ok('a removed poll is declined with the reason', pl.status === 'declined' && pl.decline_reason === 'Targets another club' && pl.decided_by === MOD, JSON.stringify(pl));
ok('the reporter hears back', Number((await one(`select count(*) n from notifications where user_id = $1 and type = 'report_update' and message like '%poll%'`, [A])).n) === 1);
ok('the report is resolved', (await one(`select status from reports where target_type = 'poll' and target_id = $1`, [poll])).status === 'resolved');

// release keeps it and clears the flag
const poll2 = (await one(`insert into board_polls (title, body, status, created_by) values ('Library hours poll', 'Fine', 'proposed', $1) returning id`, [B])).id;
await flag('poll', poll2, B);
await moderate('poll', poll2, 'release');
ok('release leaves the poll and clears the flag', (await one('select status from board_polls where id = $1', [poll2])).status === 'proposed'
  && (await one(`select status from content_flags where target_type = 'poll' and target_id = $1`, [poll2])).status === 'cleared');

// --- Agenda nomination and policy draft ---
const idea = (await one(`insert into ideas (title, category, author_id, author_name) values ('Safer crossings', 'community', $1, 'Bea Mod') returning id`, [B])).id;
const ag = (await one(`insert into agenda_items (idea_id, nominated_by, why) values ($1, $2, 'Because it is rude and off topic.') returning id`, [idea, B])).id;
await flag('agenda_item', ag, B);
const qAg = (await queue()).find((r) => r.target_type === 'agenda_item' && r.target_id === ag);
ok('an Agenda nomination shows its words in the queue', /rude and off topic/.test(qAg?.preview || ''), JSON.stringify(qAg));
await moderate('agenda_item', ag, 'remove');
const agr = await one('select stage, stage_note from agenda_items where id = $1', [ag]);
ok('a removed nomination is closed with a note', agr.stage === 'closed' && /moderator/.test(agr.stage_note), JSON.stringify(agr));

const pol = (await one(`insert into policy_drafts (title, summary, body, author_id) values ('A rude draft policy', 'Rude summary', 'Body', $1) returning id`, [B])).id;
await flag('policy_draft', pol, B);
await moderate('policy_draft', pol, 'remove');
ok('a removed policy draft is archived', (await one('select status from policy_drafts where id = $1', [pol])).status === 'archived');

// --- missions and roles: previews, own review on remove, not in the Safety Queue ---
const mi = await one(`select id, creator_id from missions where status = 'open' order by created_at limit 1`);
if (mi) {
  await report(A, 'mission', mi.id);
  ok('mission reports stay in the missions review, not the Safety Queue', !(await queue()).some((r) => r.target_type === 'mission'));
  const pv = await one(`select * from woi_report_target('mission', $1)`, [mi.id]);
  ok('a mission report has a preview for the Founder inbox', !!pv?.preview && pv.author_id === mi.creator_id);
  await moderate('mission', mi.id, 'remove', 'Not a real mission');
  ok('removing a mission goes through its own review', (await one('select status, review_note from missions where id = $1', [mi.id])).status === 'removed');
} else ok('seeded missions exist', false);
const ro = await one(`select id from roles where status = 'open' order by created_at limit 1`);
if (ro) {
  await moderate('role', ro.id, 'remove');
  ok('removing a role goes through its own review', (await one('select status from roles where id = $1', [ro.id])).status === 'removed');
} else ok('seeded roles exist', false);

// --- the original types still work ---
const cm = (await one(`insert into idea_comments (idea_id, user_id, author, text) values ($1, $2, 'Bea Mod', 'A rude comment') returning id`, [idea, B])).id;
await flag('idea_comment', cm, B);
await moderate('idea_comment', cm, 'remove');
ok('removing a comment still deletes it', !(await one('select 1 x from idea_comments where id = $1', [cm])));
// Member agents (when that feature's table is there): Remove suspends, never deletes.
if ((await one(`select to_regclass('public.agents') is not null t`)).t) {
  const agent = (await one(`insert into agents (owner_id, name, handle, purpose) values ($1, 'Spam bot', 'spam-bot-test', 'sell things') returning id`, [B])).id;
  ok('agents are registered', registered.has('agent'));
  await moderate('agent', agent, 'remove', 'Spam.');
  const a = await one('select status, suspended_reason from agents where id = $1', [agent]);
  ok('removing an agent suspends it and says why', a?.status === 'suspended' && a?.suspended_reason === 'Spam.');
}

ok('unknown types are still refused', /unknown content type/.test(await fails(() => moderate('nope', idea, 'remove'))));

done('moderation');
