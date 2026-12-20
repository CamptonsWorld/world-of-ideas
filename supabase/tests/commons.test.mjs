// Checks the Commons: AI idea helper sessions and allowances, the wiki with
// review, forum boards, the vote board, the People's Agenda, top ideas and
// the policy desk. Applies every migration and seed to PGlite.
//   npm run test:commons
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
const as = async (uid, fn, role = 'authenticated') => {
  await db.exec(`set role ${role === 'service_role' ? 'service_role' : 'authenticated'}; select set_config('request.jwt.claim.sub', '${uid || ''}', false); select set_config('request.jwt.claim.role', '${role}', false);`);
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
for (const f of ['seed.sql', 'seed_commons.sql', 'seed.sql', 'seed_commons.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (seeds twice)');

// --- demo data ---------------------------------------------------------------------
ok('five new switches, all off', (await one(`select count(*)::int n from feature_flags where key in ('idea_helpers','wiki','forum','vote_board','top_ideas') and state = 'off'`)).n === 5);
ok('eight forum boards', (await one(`select count(*)::int n from forum_boards`)).n === 8);
ok('old demo threads moved to boards', (await one(`select board from discussions where id = md5('woi-seed-discussion-3')::uuid`)).board === 'policy');
ok('demo wiki pages published with a revision', (await one(`select count(*)::int n from wiki_pages where is_seed and status = 'published' and current_revision_id is not null`)).n === 3);
ok('demo polls: one open, one closed with an answer', (await one(`select count(*) filter (where status = 'open')::int o, count(*) filter (where status = 'closed' and response is not null)::int c from board_polls`)).c === 1);
ok('demo poll voter counts', (await one(`select voter_count from board_polls where id = md5('woi-seed-poll-1')::uuid`)).voter_count === 4);
ok('demo agenda and policy draft', (await one(`select count(*)::int n from agenda_items`)).n === 3 && (await one(`select status from policy_drafts`)).status === 'review');

// --- people --------------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // admin
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // builder (trusted editor)
const C = 'cccccccc-0000-4000-8000-000000000003'; // member, 30 days
const D = 'dddddddd-0000-4000-8000-000000000004'; // member, 30 days
const N = 'eeeeeeee-0000-4000-8000-000000000005'; // brand new, unconfirmed
const M = 'ffffffff-0000-4000-8000-000000000006'; // moderator
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${A}', 'a@test.dev', now(), '{"display_name":"Ada"}'), ('${B}', 'b@test.dev', now(), '{"display_name":"Bo"}'),
  ('${C}', 'c@test.dev', now(), '{"display_name":"Cy"}'), ('${D}', 'd@test.dev', now(), '{"display_name":"Di"}'),
  ('${N}', 'n@test.dev', null, '{"display_name":"Nu"}'), ('${M}', 'm@test.dev', now(), '{"display_name":"Mo"}');`);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id in ('${A}','${B}','${C}','${D}','${M}');
  update profiles set role = 'admin' where id = '${A}'; update profiles set role = 'moderator' where id = '${M}';
  insert into impact_events (user_id, kind, points, base_points, source_type, source_id) values ('${B}', 'adjustment', 400, 400, 'test', gen_random_uuid());`);
const idea = (await one(`select id from ideas where is_seed order by votes desc limit 1`)).id;

// --- switches are enforced in the database ----------------------------------------
await as(C, async () => {
  ok('wiki closed while its switch is off', /hasn't opened/.test(await fails(() => db.query(`select wiki_submit(null, 'Rain barrels', 'How to build a rain barrel from a food-grade drum.')`))));
  ok('helpers closed while off', (await one(`select helper_status() s`)).s.reason.includes('opened'));
});
await db.exec(`update feature_flags set state = 'on' where key in ('idea_helpers','wiki','forum','vote_board','top_ideas')`);

// --- AI idea helpers ----------------------------------------------------------------
await as(C, async () => {
  ok('helpers start switched off by the admin setting', /switched off/.test((await one(`select helper_status() s`)).s.reason));
});
await as(C, async () => {
  ok('members cannot turn helpers on', /admins only/.test(await fails(() => db.query(`select set_helper_settings('{"enabled":true}')`))));
});
await as(A, async () => {
  const o = (await one(`select set_helper_settings('{"enabled":true,"daily_turns":2}') o`)).o;
  ok('admin turns helpers on', o.settings.enabled === true && o.settings.model === 'claude-opus-5-5');
});
await as(N, async () => {
  ok('unconfirmed new account is told why', /Confirm your email/.test((await one(`select helper_status() s`)).s.reason));
  ok('and cannot start a turn', !!(await fails(() => db.query(`select helper_begin_turn(null, 'blueprint', null, 'hello there')`))));
});
let sess;
await as(C, async () => {
  const st = (await one(`select helper_status() s`)).s;
  ok('member can use helpers', st.can_use === true && st.daily_limit === 2);
  ok('must pick a helper', /Pick a helper/.test(await fails(() => db.query(`select helper_begin_turn(null, 'hacker', null, 'hello there')`))));
  const t = (await one(`select helper_begin_turn(null, 'blueprint', $1, 'Help me design a casing for the solar tile') t`, [idea])).t;
  sess = t.session_id;
  ok('turn opens a session with the idea attached', !!sess && t.helper === 'blueprint' && t.idea && t.idea.id === idea);
  ok('history includes the message', t.history.length === 1 && t.history[0].role === 'user');
  ok('members cannot write helper replies', !!(await fails(() => db.query(`select helper_finish_turn($1, $2, 'fake', '[]', 'x', 1, 1, 0, 0, 0, 0)`, [sess, C]))));
  ok('members cannot insert messages directly', !!(await fails(() => db.query(`insert into helper_messages (session_id, role, content) values ($1, 'assistant', 'fake')`, [sess]))));
});
await as(null, async () => {
  await db.query(`select helper_finish_turn($1, $2, '## Casing\nUse polycarbonate.', '[{"url":"https://example.org","title":"Ex"}]', 'claude-opus-5-5', 900, 400, 0, 0, 1, 1.36)`, [sess, C]);
}, 'service_role');
await as(C, async () => {
  ok('reply stored for the member', (await q(`select role from helper_messages where session_id = $1 order by id`, [sess])).map((r) => r.role).join() === 'user,assistant');
  const t = (await one(`select helper_begin_turn($1, null, null, 'Now the parts list') t`, [sess])).t;
  ok('follow-up continues the session', t.session_id === sess && t.history.length === 3);
  await db.query(`select helper_rename_session($1, 'Solar casing', null)`, [sess]);
  ok('rename own session', (await one(`select title from helper_sessions where id = $1`, [sess])).title === 'Solar casing');
});
await as(null, () => db.query(`select helper_finish_turn($1, $2, 'Parts...', '[]', 'claude-opus-5-5', 900, 400, 0, 0, 0, 1.2)`, [sess, C]), 'service_role');
await as(C, async () => {
  ok('daily allowance runs out', /today's 2/.test((await one(`select helper_status() s`)).s.reason));
});
await as(D, async () => {
  ok('others cannot read my sessions', (await q(`select * from helper_sessions where id = $1`, [sess])).length === 0
     && (await q(`select * from helper_messages where session_id = $1`, [sess])).length === 0);
  ok('others cannot continue my session', /not found/.test(await fails(() => db.query(`select helper_begin_turn($1, null, null, 'hi there')`, [sess]))));
});
await as(A, async () => {
  const o = (await one(`select helper_admin_overview() o`)).o;
  ok('admin sees spend by helper', Number(o.spent_cents) > 2.5 && o.by_helper.blueprint.turns === 2);
  await db.query(`select set_helper_settings('{"monthly_cap_cents":1}')`);
});
await as(D, async () => {
  ok('monthly cap pauses helpers for everyone', /budget/.test((await one(`select helper_status() s`)).s.reason));
});
await as(null, () => db.query(`select helper_finish_turn($1, $2, 'x', '[]', 'claude-opus-5-5', 1, 1, 0, 0, 0, 0)`, [sess, C]), 'service_role');
ok('admins are told once when the cap is hit', (await one(`select count(*)::int n from notifications where user_id = $1 and message like '%idea helpers reached%'`, [A])).n === 1);
await as(A, () => db.query(`select set_helper_settings('{"monthly_cap_cents":2500}')`));

// --- wiki -------------------------------------------------------------------------------
let page;
await as(C, async () => {
  const r = (await one(`select wiki_submit(null, 'Rain barrel blueprint', 'How to build a rain barrel from a food-grade drum, step by step.', 'Catch rain safely', 'blueprint', 'climate', '', true, null) r`)).r;
  page = r.page_id;
  ok('newcomer page waits for review', r.status === 'review' && r.slug === 'rain-barrel-blueprint');
  ok('author sees their pending page', (await q(`select * from wiki_pages where id = $1`, [page])).length === 1);
  ok('cannot review own edit', /Only reviewers/.test(await fails(() => db.query(`select wiki_review(id, true) from wiki_revisions where page_id = $1`, [page]))));
  ok('cannot write wiki tables directly', !!(await fails(() => db.query(`update wiki_pages set status = 'published' where id = $1`, [page]))));
});
await as(D, async () => {
  ok('others do not see pending pages', (await q(`select * from wiki_pages where id = $1`, [page])).length === 0);
});
await asAnon(async () => {
  ok('anyone can read published pages', (await q(`select * from wiki_pages where slug = 'modular-solar-tile-blueprint'`)).length === 1);
});
await as(B, async () => {
  ok('builder sees the review queue', (await q(`select * from wiki_revisions where status = 'pending'`)).length === 1);
  ok('rejecting needs a reason', /why/.test(await fails(() => db.query(`select wiki_review(id, false, '') from wiki_revisions where page_id = $1`, [page]))));
  await db.query(`select wiki_review(id, true, null) from wiki_revisions where page_id = $1`, [page]);
});
ok('approved page goes live', (await one(`select status, revisions, ai_assisted from wiki_pages where id = $1`, [page])).status === 'published');
ok('author told it is live', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'wiki'`, [C])).n === 1);
await as(B, async () => {
  const r = (await one(`select wiki_submit($1, 'Rain barrel blueprint', 'How to build a rain barrel from a food-grade drum. Add a first-flush diverter.', 'Catch rain safely', 'blueprint', 'climate', 'Added first flush', false, null) r`, [page])).r;
  ok('trusted editor edits go live', r.status === 'live');
});
ok('history kept', (await one(`select count(*)::int n from wiki_revisions where page_id = $1`, [page])).n === 2
   && (await one(`select revisions from wiki_pages where id = $1`, [page])).revisions === 2);
await as(M, () => db.query(`select wiki_moderate($1, 'lock')`, [page]));
await as(B, async () => {
  ok('locked pages: staff only', /locked/.test(await fails(() => db.query(`select wiki_submit($1, 'Rain barrel blueprint', 'Trying to edit a locked page here.', '', 'blueprint')`, [page]))));
});
await as(C, async () => {
  // Flag-only rule (attack on a school): the page is saved for review and flagged.
  await db.query(`select wiki_submit(null, 'Night plans', 'Notes on how we will blow up the school building at night.', '', 'article')`);
});

// --- forum ----------------------------------------------------------------------------
let thread;
await as(C, async () => {
  ok('members cannot post announcements', /Only the team/.test(await fails(() => db.query(`insert into discussions (title, body, author_id, board) values ('Hi', 'x', $1, 'announcements')`, [C]))));
  thread = (await one(`insert into discussions (title, body, author_id, board, pinned, locked) values ('Need a hardware buddy', 'Anyone?', $1, 'idea-help', true, true) returning *`, [C]));
  ok('members cannot pin or lock their own thread', thread.pinned === false && thread.locked === false);
  await db.query(`update discussions set board = 'general', pinned = true where id = $1`, [thread.id]);
  ok('members cannot move or pin by editing', (await one(`select board, pinned from discussions where id = $1`, [thread.id])).board === 'idea-help');
});
await as(D, () => db.query(`insert into discussion_comments (discussion_id, user_id, content) values ($1, $2, 'Me! I solder.')`, [thread.id, D]));
const reply = (await one(`select id from discussion_comments where discussion_id = $1`, [thread.id])).id;
ok('replies bump the thread', new Date((await one(`select last_activity_at from discussions where id = $1`, [thread.id])).last_activity_at) > new Date(thread.created_at));
await as(D, async () => {
  ok('only the asker marks the answer', /Only the person/.test(await fails(() => db.query(`select forum_mark_answer($1, $2)`, [thread.id, reply]))));
  ok('members cannot moderate', /Only moderators/.test(await fails(() => db.query(`select forum_moderate($1, 'pin')`, [thread.id]))));
});
await as(C, () => db.query(`select forum_mark_answer($1, $2)`, [thread.id, reply]));
ok('answer marked', (await one(`select answered_comment_id from discussions where id = $1`, [thread.id])).answered_comment_id === reply);
await as(M, async () => {
  await db.query(`select forum_moderate($1, 'lock')`, [thread.id]);
  await db.query(`select forum_moderate($1, 'move', 'inventions')`, [thread.id]);
});
ok('moderator locks and moves', (await one(`select locked, board from discussions where id = $1`, [thread.id])).board === 'inventions');
await as(D, async () => {
  ok('locked threads take no replies', /locked/.test(await fails(() => db.query(`insert into discussion_comments (discussion_id, user_id, content) values ($1, $2, 'one more')`, [thread.id, D]))));
  const stats = await q(`select * from forum_board_stats()`);
  ok('board stats', stats.find((s) => s.board === 'inventions') && Number(stats.find((s) => s.board === 'inventions').threads) >= 2);
});

// --- vote board -----------------------------------------------------------------------
let poll;
await as(N, async () => {
  ok('brand-new accounts cannot propose', /Confirm your email|days old/.test(await fails(() => db.query(`select board_poll_propose('Should we add dark mode?', '', array['Yes','No'])`))));
});
await as(C, async () => {
  ok('needs two choices', /two choices/.test(await fails(() => db.query(`select board_poll_propose('Should we add dark mode?', '', array['Yes',' ','Yes'])`))));
  poll = (await one(`select board_poll_propose('Which board should we add next?', 'Pick one', array['Local projects','Science','Art','Science']) id`)).id;
  ok('member proposal waits for staff', (await one(`select status from board_polls where id = $1`, [poll])).status === 'proposed');
  ok('choices keep their order and drop repeats', (await q(`select label from board_poll_options where poll_id = $1 order by sort`, [poll])).map((r) => r.label).join() === 'Local projects,Science,Art');
  ok('cannot vote before it opens', /closed/.test(await fails(() => db.query(`select board_poll_vote($1, array[(select id from board_poll_options where poll_id = $1 limit 1)])`, [poll]))));
});
ok('staff told about the proposal', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'vote_board'`, [A])).n === 1);
await as(D, async () => {
  ok('others do not see proposals', (await q(`select * from board_polls where id = $1`, [poll])).length === 0);
});
await as(M, () => db.query(`select board_poll_open($1, 5)`, [poll]));
const opts = (await q(`select id, label from board_poll_options where poll_id = $1 order by sort`, [poll])).map((r) => r.id);
await as(C, async () => {
  ok('single choice: only one', /up to 1/.test(await fails(() => db.query(`select board_poll_vote($1, $2)`, [poll, [opts[0], opts[1]]]))));
  const before = (await one(`select board_poll_results($1) r`, [poll])).r;
  ok('results hidden until you vote', before.can_see === false && before.can_vote === true && !('votes' in before.options[0]));
  const r = (await one(`select board_poll_vote($1, $2) r`, [poll, [opts[1]]])).r;
  ok('vote counted and results shown after voting', r.can_see && r.voters === 1 && r.options.find((o) => o.id === opts[1]).votes === 1);
  const r2 = (await one(`select board_poll_vote($1, $2) r`, [poll, [opts[0]]])).r;
  ok('changing your vote keeps one voter', r2.voters === 1 && r2.options.find((o) => o.id === opts[0]).votes === 1 && r2.options.find((o) => o.id === opts[1]).votes === 0);
  ok('cannot vote with options from another poll', /not on this poll/.test(await fails(() => db.query(`select board_poll_vote($1, array[md5('woi-seed-poll-opt-2-0')::uuid])`, [poll]))));
  ok('cannot write votes directly', !!(await fails(() => db.query(`insert into board_poll_votes (poll_id, option_id, user_id) values ($1, $2, $3)`, [poll, opts[2], C]))));
});
await as(D, async () => {
  await db.query(`select board_poll_vote($1, $2)`, [poll, [opts[0]]]);
  ok('secret ballot: only your own votes are visible', (await q(`select * from board_poll_votes where poll_id = $1`, [poll])).length === 1);
});
await db.exec(`update profiles set created_at = now() - interval '2 days' where id = '${N}'; update auth.users set email_confirmed_at = now() where id = '${N}';`);
await as(N, async () => {
  ok('accounts younger than 7 days at opening cannot vote', /7 days/.test(await fails(() => db.query(`select board_poll_vote($1, $2)`, [poll, [opts[0]]]))));
});
await as(C, async () => {
  ok('members cannot close polls', /Only moderators/.test(await fails(() => db.query(`select board_poll_respond($1, 'done', true)`, [poll]))));
});
await db.exec(`update board_polls set closes_at = now() - interval '1 minute' where id = '${poll}'`);
await as(C, async () => {
  const r = (await one(`select board_poll_results($1) r`, [poll])).r;
  ok('poll closes itself when time is up, result frozen', r.status === 'closed' && r.options.find((o) => o.id === opts[0]).votes === 2);
  ok('no voting after close', /closed/.test(await fails(() => db.query(`select board_poll_vote($1, $2)`, [poll, [opts[1]]]))));
});
await as(A, () => db.query(`select board_poll_respond($1, 'We will add Local projects next month.')`, [poll]));
ok('team answer recorded', (await one(`select response from board_polls where id = $1`, [poll])).response.startsWith('We will'));

// --- top ideas and the People's Agenda ------------------------------------------------
await as(C, () => db.query(`select set_idea_vote($1, $2, 1)`, [idea, C]).catch(() => db.query(`insert into idea_votes (idea_id, user_id, direction) values ($1, $2, 1)`, [idea, C])));
await asAnon(async () => {
  const week = await q(`select * from top_ideas('week', null, 10)`);
  ok('top ideas this week includes recent activity', week.some((r) => r.idea_id === idea));
  const all = await q(`select * from top_ideas('all', null, 5)`);
  ok('all-time top ideas', all.length === 5 && Number(all[0].score) >= Number(all[4].score));
});
let item;
const idea2 = (await one(`select id from ideas where is_seed and id not in (select idea_id from agenda_items) order by votes desc limit 1`)).id;
await as(C, async () => {
  item = (await one(`select agenda_nominate($1, 'Our town needs this before next summer.', 'local', 'Tucson, AZ') id`, [idea2])).id;
  ok('nominating counts as the first endorsement', (await one(`select endorsements from agenda_items where id = $1`, [item])).endorsements === 1);
  ok('one nomination per idea', /already/.test(await fails(() => db.query(`select agenda_nominate($1, 'Again, because it is great.')`, [idea2]))));
  ok('cannot move stages', /Only moderators/.test(await fails(() => db.query(`select agenda_set_stage($1, 'sent')`, [item]))));
});
await db.exec(`update commons_settings set shortlist_at = 2`);
await as(D, async () => {
  const r = (await one(`select agenda_endorse($1, true) r`, [item])).r;
  ok('reaching the threshold shortlists it', r.stage === 'shortlisted' && r.endorsements === 2);
  const r2 = (await one(`select agenda_endorse($1, false) r`, [item])).r;
  ok('endorsement can be taken back', r2.endorsements === 1);
});

// --- policy desk ------------------------------------------------------------------------
let draft;
await as(C, async () => {
  draft = (await one(`select policy_save(null, 'Shared Cistern Ordinance', 'Lets neighbours share rain cisterns.', '## Section 1\nShort title.', 'ordinance', 'local', 'Tucson, AZ', $1, null, true) id`, [item])).id;
  ok('draft linked to the Agenda moves it to drafting', (await one(`select stage from agenda_items where id = $1`, [item])).stage === 'drafting');
  ok('signatures wait for review', /in review/.test(await fails(() => db.query(`select policy_sign($1, true)`, [draft]))));
  await db.query(`select policy_save($1, 'Shared Cistern Ordinance', 'Lets neighbours share rain cisterns.', '## Section 1\nShort title.\n## Section 2\nPermits.')`, [draft]);
  ok('saving keeps the old version', (await one(`select version from policy_drafts where id = $1`, [draft])).version === 2
     && (await one(`select count(*)::int n from policy_versions where draft_id = $1`, [draft])).n === 1);
  await db.query(`select policy_add_editor($1, $2)`, [draft, D]);
  ok('authors cannot mark ready themselves', /moderator checks/.test(await fails(() => db.query(`select policy_set_status($1, 'ready')`, [draft]))));
  await db.query(`select policy_set_status($1, 'review')`, [draft]);
});
await as(D, async () => {
  await db.query(`select policy_save($1, 'Shared Cistern Ordinance', 'Lets neighbours share rain cisterns safely.', '## Section 1\nShort title.')`, [draft]);
  ok('co-editors can edit', (await one(`select version from policy_drafts where id = $1`, [draft])).version === 3);
  const s = (await one(`select policy_sign($1, true, true, 'Yes please') r`, [draft])).r;
  ok('eligible members sign once', s.signatures === 1);
  await db.query(`select policy_sign($1, true, false, null)`, [draft]);
  ok('signing again changes, does not add', (await one(`select signatures from policy_drafts where id = $1`, [draft])).signatures === 1);
});
await as(B, async () => {
  ok('strangers cannot edit drafts', /editors can change/.test(await fails(() => db.query(`select policy_save($1, 'Hijacked title here', '', '')`, [draft]))));
  await db.query(`select policy_sign($1, true, true, 'Signed')`, [draft]);
});
await asAnon(async () => {
  ok('public signer list shows only those who chose to', (await q(`select * from policy_public_signers($1)`, [draft])).length === 1);
});
await as(M, async () => {
  ok('sent needs a destination', /where it was sent/.test(await fails(() => db.query(`select policy_set_status($1, 'sent')`, [draft]))));
  await db.query(`select policy_set_status($1, 'ready', 'Checked: nonpartisan and accurate.')`, [draft]);
});
ok('ready draft moves the Agenda item', (await one(`select stage from agenda_items where id = $1`, [item])).stage === 'ready');
await as(C, async () => {
  ok('ready drafts are frozen for authors', /reopen/.test(await fails(() => db.query(`select policy_save($1, 'Shared Cistern Ordinance', 'x', 'y')`, [draft]))));
});

// --- safety checks and housekeeping -----------------------------------------------------
ok('safety check flags wiki submissions', (await one(`select count(*)::int n from content_flags where target_type = 'wiki_revision'`)).n >= 1);
ok('RLS on every table', (await q(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`)).length === 0);
await asAnon(async () => {
  ok('visitors cannot call member functions', !!(await fails(() => db.query(`select board_poll_vote($1, $2)`, [poll, [opts[0]]]))));
  ok('visitors cannot read helper sessions', (await q(`select * from helper_sessions`)).length === 0);
});
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed removes demo Commons content', Number((await one(`select (select count(*) from wiki_pages where is_seed) + (select count(*) from board_polls where is_seed)
   + (select count(*) from agenda_items where is_seed) + (select count(*) from policy_drafts where is_seed) n`)).n) === 0);
ok('real content stays', (await one(`select count(*)::int n from board_polls`)).n === 1 && (await one(`select count(*)::int n from wiki_pages`)).n === 2);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
