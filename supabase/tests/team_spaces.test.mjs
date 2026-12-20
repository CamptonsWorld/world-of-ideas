// Checks club team spaces: join policies, roles, rules, channels, forum, files,
// removals, proposals and voting, connections and message requests.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:teams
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
for (const f of ['seed.sql', 'seed_team_spaces.sql', 'seed.sql', 'seed_team_spaces.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
console.log('migrations and seeds applied (seeds twice)');

// --- demo data -------------------------------------------------------------------
const seedGroup = async (n) => (await one(`select md5($1)::uuid id`, [`woi-seed-group-${n}`])).id;
const techId = await seedGroup(1);
const greenId = await seedGroup(2);
ok('every demo club has rules', (await one(`select count(distinct group_id)::int n from group_rules where is_seed`)).n === 3);
ok('every club has general and announcements', (await one(`select count(*)::int n from group_channels where name in ('general', 'announcements')`)).n
   === 2 * (await one(`select count(*)::int n from groups`)).n);
ok('demo chat lands in channels', (await one(`select count(*)::int n from group_chat_messages where channel_id is null`)).n === 0
   && (await one(`select count(*)::int n from group_chat_messages`)).n === 9);
ok('demo forum threads and replies', (await one(`select count(*)::int n from group_posts where is_seed`)).n === 5
   && (await one(`select reply_count n from group_posts where id = md5('woi-seed-post-1a')::uuid`)).n === 2);
ok('demo votes: one passed, two open', (await one(`select count(*) filter (where status = 'passed')::int p, count(*) filter (where status = 'open')::int o from group_proposals`)).o === 2);
ok('demo clubs use all three modes', (await one(`select count(distinct governance)::int n from groups where is_seed`)).n === 3);
ok('demo connection', (await one(`select count(*)::int n from connections where status = 'accepted'`)).n === 2);
ok('governance log records demo changes', (await one(`select count(*)::int n from group_audit_log`)).n > 0);

// --- people ----------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-000000000001'; // club founder
const B = 'bbbbbbbb-0000-4000-8000-000000000002'; // co-lead
const C = 'cccccccc-0000-4000-8000-000000000003'; // moderator
const D = 'dddddddd-0000-4000-8000-000000000004'; // member
const E = 'eeeeeeee-0000-4000-8000-000000000005'; // joins late
const F = 'ffffffff-0000-4000-8000-000000000006'; // stranger
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@test.dev', '{"display_name":"Ada"}'), ('${B}', 'b@test.dev', '{"display_name":"Bo"}'),
  ('${C}', 'c@test.dev', '{"display_name":"Cy"}'), ('${D}', 'd@test.dev', '{"display_name":"Di"}'),
  ('${E}', 'e@test.dev', '{"display_name":"Ed"}'), ('${F}', 'f@test.dev', '{"display_name":"Fay"}');`);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id in ('${A}','${B}','${C}','${D}','${F}');`);

let g;
await as(A, async () => {
  await db.query(`insert into groups (name, description, leader_id) values ('Creek Crew', 'Cleaning the creek', $1)`, [A]);
  g = (await one(`select * from groups where name = 'Creek Crew'`));
  ok('new club: led, open, 3-day votes', g.governance === 'led' && g.join_policy === 'open' && g.vote_days === 3 && g.quorum_pct === 20);
  ok('new club gets general and announcements', (await q(`select name from group_channels where group_id = $1 order by position`, [g.id])).map((r) => r.name).join() === 'general,announcements');
  // the app's createGroup upserts the leader row
  await db.query(`insert into group_members (group_id, user_id, role) values ($1, $2, 'leader') on conflict (group_id, user_id) do update set role = excluded.role`, [g.id, A]);
  ok('leader row', (await one(`select role from group_members where group_id = $1 and user_id = $2`, [g.id, A])).role === 'leader');
});
for (const u of [B, C, D]) await as(u, () => db.query(`insert into group_members (group_id, user_id) values ($1, $2)`, [g.id, u]));
ok('open club: anyone joins', (await one(`select count(*)::int n from group_members where group_id = $1`, [g.id])).n === 4);

// --- join policies -----------------------------------------------------------------
await as(A, () => db.query(`update groups set join_policy = 'request' where id = $1`, [g.id]));
await as(E, async () => {
  ok('request club: cannot just join', /request to join/.test(await fails(() => db.query(`insert into group_members (group_id, user_id) values ($1, $2)`, [g.id, E]))));
  ok('request to join', (await one(`select request_to_join_club($1, 'I live by the creek') r`, [g.id])).r === 'requested');
  ok('asking twice keeps one request', (await one(`select request_to_join_club($1, 'still keen') r`, [g.id])).r === 'requested'
     && (await one(`select count(*)::int n from group_join_requests where user_id = $1`, [E])).n === 1);
  ok('cannot approve yourself', /club leads/.test(await fails(() => db.query(`select decide_club_join_request(id, true) from group_join_requests where user_id = $1`, [E]))));
});
ok('leads are told about the request', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'club_join_request'`, [A])).n >= 1);
await as(D, async () => {
  ok('members cannot see join requests', (await q(`select * from group_join_requests where group_id = $1`, [g.id])).length === 0);
});
await as(A, async () => {
  await db.query(`select decide_club_join_request(id, true) from group_join_requests where user_id = $1`, [E]);
});
ok('approved request joins the club', (await q(`select 1 from group_members where group_id = $1 and user_id = $2`, [g.id, E])).length === 1);
ok('they are told', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'club_join_decision'`, [E])).n === 1);

await as(A, () => db.query(`update groups set join_policy = 'invite' where id = $1`, [g.id]));
await as(F, async () => {
  ok('invite club: cannot request', /invite only/.test(await fails(() => db.query(`select request_to_join_club($1, '')`, [g.id]))));
  ok('plans join path respects the policy', !!(await fails(() => db.query(`select set_commitment('group', $1, 'crew')`, [g.id]))));
});
await as(A, () => db.query(`insert into group_invites (group_id, invited_user_id) values ($1, $2)`, [g.id, F]));
await as(F, async () => {
  await db.query(`insert into group_members (group_id, user_id) values ($1, $2)`, [g.id, F]);
  ok('invited person can join', (await q(`select 1 from group_members where group_id = $1 and user_id = $2`, [g.id, F])).length === 1);
  ok('invite marked accepted', (await one(`select status from group_invites where group_id = $1 and invited_user_id = $2`, [g.id, F])).status === 'accepted');
  await db.query(`delete from group_members where group_id = $1 and user_id = $2`, [g.id, F]);
});
await as(A, () => db.query(`update groups set join_policy = 'open' where id = $1`, [g.id]));

// --- roles ---------------------------------------------------------------------------
await as(A, async () => {
  await db.query(`update group_members set role = 'co_lead' where group_id = $1 and user_id = $2`, [g.id, B]);
  ok('leader makes a co-lead', (await one(`select role from group_members where group_id = $1 and user_id = $2`, [g.id, B])).role === 'co_lead');
  ok('only one leader', /one leader/.test(await fails(() => db.query(`update group_members set role = 'leader' where group_id = $1 and user_id = $2`, [g.id, C]))));
  ok('cannot hand the club over by editing it', /Hand over/.test(await fails(() => db.query(`update groups set leader_id = $2 where id = $1`, [g.id, B]))));
});
await as(B, async () => {
  ok('co-lead cannot make co-leads', /leader can make/.test(await fails(() => db.query(`update group_members set role = 'co_lead' where group_id = $1 and user_id = $2`, [g.id, C]))));
  await db.query(`update group_members set role = 'moderator', title = 'Safety lead' where group_id = $1 and user_id = $2`, [g.id, C]);
  ok('co-lead appoints a moderator with a title', (await one(`select role, title from group_members where group_id = $1 and user_id = $2`, [g.id, C])).title === 'Safety lead');
  await db.query(`update groups set description = 'Cleaning the creek, every month' where id = $1`, [g.id]);
  ok('co-lead edits the club', (await one(`select description from groups where id = $1`, [g.id])).description.endsWith('month'));
});
await as(C, async () => {
  await db.query(`update group_members set role = 'co_lead' where group_id = $1 and user_id = $2`, [g.id, C]);
  ok('moderator cannot change roles', (await one(`select role from group_members where group_id = $1 and user_id = $2`, [g.id, C])).role === 'moderator');
});
ok('role changes are logged and announced', (await one(`select count(*)::int n from group_audit_log where group_id = $1 and action = 'role_changed'`, [g.id])).n >= 2
   && (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'club_role'`, [C])).n === 1);

// --- rules ---------------------------------------------------------------------------
let ruleId;
await as(A, async () => {
  await db.query(`insert into group_rules (group_id, position, title, body) values ($1, 1, 'Be kind', 'No insults')`, [g.id]);
  ruleId = (await one(`select id from group_rules where group_id = $1`, [g.id])).id;
  ok('leader adds a rule', !!ruleId);
});
await as(D, async () => {
  ok('member cannot add rules', !!(await fails(() => db.query(`insert into group_rules (group_id, title) values ($1, 'Mine')`, [g.id]))));
  await db.query(`select accept_club_rules($1)`, [g.id]);
  ok('member accepts the rules', !!(await one(`select rules_accepted_at from group_members where group_id = $1 and user_id = $2`, [g.id, D])).rules_accepted_at);
});
await asAnon(async () => {
  ok("anyone reads a public club's rules", (await q(`select * from group_rules where group_id = $1`, [g.id])).length === 1);
  ok('anyone reads the governance log', (await q(`select * from group_audit_log where group_id = $1`, [g.id])).length > 0);
  // Every club is public since 20261231600000_club_types_and_protections.sql.
  ok('anyone reads club chat', Array.isArray(await q(`select * from group_chat_messages where group_id = $1`, [g.id])));
});
ok('the log cannot be edited', /append-only/.test(await fails(() => db.query(`update group_audit_log set action = 'x'`))));

// --- chat ------------------------------------------------------------------------------
await as(D, async () => {
  await db.query(`insert into group_chat_messages (group_id, text) values ($1, 'hello creek')`, [g.id]);
  ok('chat goes to #general by default', (await one(`select c.name from group_chat_messages m join group_channels c on c.id = m.channel_id where m.text = 'hello creek'`)).name === 'general');
  ok('only leads post in #announcements', /Only club leads/.test(await fails(() => db.query(
    `insert into group_chat_messages (group_id, channel_id, text) select $1, id, 'news' from group_channels where group_id = $1 and name = 'announcements'`, [g.id]))));
  ok('members cannot make channels', !!(await fails(() => db.query(`insert into group_channels (group_id, name) values ($1, 'mine')`, [g.id]))));
});
await as(F, async () => {
  ok('non-members cannot chat', !!(await fails(() => db.query(`insert into group_chat_messages (group_id, text) values ($1, 'hi')`, [g.id]))));
});
await as(B, async () => {
  await db.query(`insert into group_chat_messages (group_id, channel_id, text) select $1, id, 'Cleanup on Saturday' from group_channels where group_id = $1 and name = 'announcements'`, [g.id]);
  await db.query(`insert into group_channels (group_id, name, topic) values ($1, 'gear', 'Gloves, bags, grabbers')`, [g.id]);
  ok('co-lead posts news and makes a channel', (await one(`select count(*)::int n from group_channels where group_id = $1`, [g.id])).n === 3);
  ok('channel names are simple', !!(await fails(() => db.query(`insert into group_channels (group_id, name) values ($1, 'Bad Name!')`, [g.id]))));
  ok('#general cannot be deleted', (await q(`delete from group_channels where group_id = $1 and name = 'general' returning id`, [g.id])).length === 0);
});

// --- mute ------------------------------------------------------------------------------
await as(C, async () => {
  await db.query(`select mute_club_member($1, $2, 24, $3)`, [g.id, D, ruleId]);
  ok('moderator cannot mute a co-lead', /Only members/.test(await fails(() => db.query(`select mute_club_member($1, $2)`, [g.id, B]))));
});
await as(D, async () => {
  ok('muted member cannot chat', !!(await fails(() => db.query(`insert into group_chat_messages (group_id, text) values ($1, 'let me talk')`, [g.id]))));
  ok('muted member cannot post', !!(await fails(() => db.query(`insert into group_posts (group_id, author_id, title, body) values ($1, $2, 't', 'b')`, [g.id, D]))));
});
await as(C, () => db.query(`select mute_club_member($1, $2, 0)`, [g.id, D]));

// --- forum -----------------------------------------------------------------------------
let post, reply;
await as(D, async () => {
  await db.query(`insert into group_posts (group_id, author_id, title, body, category, pinned, score) values ($1, $2, 'Where do we meet?', 'Which bridge?', 'question', true, 99)`, [g.id, D]);
  post = await one(`select * from group_posts where title = 'Where do we meet?'`);
  ok('new thread cannot pin itself or fake a score', !post.pinned && post.score === 0 && post.category === 'question');
});
await as(B, async () => {
  await db.query(`insert into group_post_replies (post_id, body) values ($1, 'The red bridge on 5th')`, [post.id]);
  reply = await one(`select * from group_post_replies where post_id = $1`, [post.id]);
  ok('reply counted', reply.group_id === g.id && (await one(`select reply_count from group_posts where id = $1`, [post.id])).reply_count === 1);
  await db.query(`insert into group_post_votes (post_id) values ($1)`, [post.id]);
  ok('upvote once', !!(await fails(() => db.query(`insert into group_post_votes (post_id) values ($1)`, [post.id])))
     && (await one(`select score from group_posts where id = $1`, [post.id])).score === 1);
});
await as(E, async () => {
  ok('only the asker or a moderator marks the answer', /Only the person/.test(await fails(() => db.query(`select moderate_club_thread($1, 'answer', $2)`, [post.id, reply.id]))));
});
await as(D, async () => {
  await db.query(`select moderate_club_thread($1, 'answer', $2)`, [post.id, reply.id]);
  ok('asker marks the answer', (await one(`select answered_reply_id a from group_posts where id = $1`, [post.id])).a === reply.id);
  ok('members cannot lock threads', /moderators/.test(await fails(() => db.query(`select moderate_club_thread($1, 'lock')`, [post.id]))));
});
await as(C, () => db.query(`select moderate_club_thread($1, 'lock')`, [post.id]));
await as(E, async () => {
  ok('locked thread takes no replies', /locked/.test(await fails(() => db.query(`insert into group_post_replies (post_id, body) values ($1, 'late')`, [post.id]))));
});
await as(C, () => db.query(`select moderate_club_thread($1, 'unlock')`, [post.id]));
await as(F, async () => {
  ok('non-members cannot reply', !!(await fails(() => db.query(`insert into group_post_replies (post_id, body) values ($1, 'drive-by')`, [post.id]))));
});

// --- removing content --------------------------------------------------------------------
let spam;
await as(E, async () => {
  await db.query(`insert into group_post_replies (post_id, body) values ($1, 'BUY CHEAP STUFF')`, [post.id]);
  spam = (await one(`select id from group_post_replies where body = 'BUY CHEAP STUFF'`)).id;
});
await as(C, async () => {
  ok('removal must cite a rule', /Pick the club rule/.test(await fails(() => db.query(`select remove_club_content('reply', $1, null)`, [spam]))));
  ok("moderators cannot remove a lead's post", /leads/.test(await fails(() => db.query(`select remove_club_content('reply', $1, $2)`, [reply.id, ruleId]))));
  await db.query(`select remove_club_content('reply', $1, $2, 'spam link')`, [spam, ruleId]);
});
ok('removed, kept for appeal, logged, author told',
   (await q(`select 1 from group_post_replies where id = $1`, [spam])).length === 0
   && (await one(`select rule_title from group_removals where target_id = $1`, [spam])).rule_title === 'Be kind'
   && (await one(`select count(*)::int n from group_audit_log where action = 'content_removed' and target_id = $1`, [spam])).n === 1
   && (await one(`select message from notifications where user_id = $1 and type = 'club_removal'`, [E])).message.includes('Be kind'));
await as(E, async () => {
  ok('author sees what was removed', (await q(`select * from group_removals where author_id = $1`, [E])).length === 1);
});
await as(D, async () => {
  ok('other members do not see removed text', (await q(`select * from group_removals`)).length === 0);
});

// --- files ----------------------------------------------------------------------------------
await as(D, async () => {
  await db.query(`insert into group_files (group_id, folder, name, kind, url, is_public) values ($1, 'Maps', 'Creek map', 'link', 'https://example.org/map', true)`, [g.id]);
  await db.query(`insert into group_files (group_id, name, kind, url) values ($1, 'Phone list', 'link', 'https://example.org/phones')`, [g.id]);
  ok('links must be https', !!(await fails(() => db.query(`insert into group_files (group_id, name, kind, url) values ($1, 'x', 'link', 'javascript:alert(1)')`, [g.id]))));
  ok('no executables', !!(await fails(() => db.query(`insert into group_files (group_id, name, kind, storage_path, mime_type, size_bytes) values ($1, 'x.exe', 'file', $2, 'application/x-msdownload', 10)`, [g.id, `${g.id}/x.exe`]))));
  ok('files go in the club folder', /own folder/.test(await fails(() => db.query(`insert into group_files (group_id, name, kind, storage_path, mime_type, size_bytes) values ($1, 'x.pdf', 'file', 'other/x.pdf', 'application/pdf', 10)`, [g.id]))));
  ok('10 MB cap', !!(await fails(() => db.query(`insert into group_files (group_id, name, kind, storage_path, mime_type, size_bytes) values ($1, 'big.pdf', 'file', $2, 'application/pdf', 20000000)`, [g.id, `${g.id}/big.pdf`]))));
  await db.query(`insert into group_files (group_id, name, kind, storage_path, mime_type, size_bytes) values ($1, 'plan.pdf', 'file', $2, 'application/pdf', 2048)`, [g.id, `${g.id}/1-plan.pdf`]);
  ok('members see all club files', (await q(`select * from group_files where group_id = $1`, [g.id])).length === 3);
  await db.query(`update group_files set name = 'Cleanup plan.pdf', folder = 'Plans', is_public = true where storage_path = $1`, [`${g.id}/1-plan.pdf`]);
  const renamed = await one(`select * from group_files where name = 'Cleanup plan.pdf'`);
  ok('uploader can rename, move and share a file', renamed.folder === 'Plans' && renamed.is_public === true);
  await db.query(`update group_files set storage_path = 'other/secret.pdf', size_bytes = 0, kind = 'link', url = 'https://evil.example',
    group_id = (select id from groups where id <> $2 limit 1) where id = $1`, [renamed.id, g.id]);
  const after = await one(`select * from group_files where id = $1`, [renamed.id]);
  ok('uploader cannot repoint, resize or move a file to another club',
     after.storage_path === `${g.id}/1-plan.pdf` && Number(after.size_bytes) === 2048 && after.kind === 'file' && after.url === null && after.group_id === g.id);
});
await asAnon(async () => {
  // Every club is public: visitors see all of its files and links.
  ok('visitors see every club file', (await q(`select name from group_files where group_id = $1 order by name`, [g.id])).map((r) => r.name).join() === 'Cleanup plan.pdf,Creek map,Phone list');
});

// --- proposals and voting ---------------------------------------------------------------------
await as(D, async () => {
  ok('new members cannot propose yet', /7 days/.test(await fails(() => db.query(`select propose_in_club($1, 'general', 'Monthly cleanups', '')`, [g.id]))));
});
await db.exec(`update group_members set joined_at = now() - interval '10 days' where group_id = '${g.id}' and user_id <> '${E}'`);
// E joined "today": stays ineligible.
let p1;
await as(D, async () => {
  p1 = (await one(`select propose_in_club($1, 'general', 'Hold cleanups monthly', 'First Saturday each month') id`, [g.id])).id;
  ok('proposal waits for a sponsor', (await one(`select status, sponsors_needed from group_proposals where id = $1`, [p1])).sponsors_needed === 1);
  ok('cannot second your own', /Someone else/.test(await fails(() => db.query(`select sponsor_club_proposal($1)`, [p1]))));
  ok('cannot write proposals directly', !!(await fails(() => db.query(`insert into group_proposals (group_id, kind, title) values ($1, 'general', 'sneaky one')`, [g.id]))));
});
await as(E, async () => {
  ok('ineligible member cannot second', /can vote/.test(await fails(() => db.query(`select sponsor_club_proposal($1)`, [p1]))));
});
await as(C, async () => {
  ok('a second opens voting', (await one(`select sponsor_club_proposal($1) s`, [p1])).s === 'open');
});
const open1 = await one(`select * from group_proposals where id = $1`, [p1]);
ok('voters frozen: 4 eligible (the new member is not)', open1.eligible_count === 4 && open1.binding === false, `eligible=${open1.eligible_count}`);
ok('voters told', (await one(`select count(*)::int n from notifications where type = 'club_vote' and link like $1`, [`%${p1}`])).n === 3);
await as(E, async () => {
  ok('late joiner cannot vote', /could vote when it opened/.test(await fails(() => db.query(`select vote_on_club_proposal($1, 'yes')`, [p1]))));
});
for (const [u, c] of [[A, 'yes'], [B, 'yes'], [C, 'no'], [D, 'yes']]) await as(u, () => db.query(`select vote_on_club_proposal($1, $2, 'because')`, [p1, c]));
await as(C, () => db.query(`select vote_on_club_proposal($1, 'yes')`, [p1]));
ok('people can change their vote', (await one(`select yes_count, no_count from group_proposals where id = $1`, [p1])).yes_count === 4);
await as(D, async () => {
  ok('cannot close early', (await one(`select close_club_proposal($1) s`, [p1])).s === 'open');
  ok('cannot write votes directly', !!(await fails(() => db.query(`update group_proposal_votes set choice = 'no'`))));
});
await db.exec(`update group_proposals set closes_at = now() - interval '1 minute', created_at = now() - interval '4 days' where id = '${p1}'`);
await asAnon(async () => { ok('anyone can trigger closing due votes', (await one(`select close_due_club_proposals($1) n`, [g.id])).n === 1); });
const done1 = await one(`select * from group_proposals where id = $1`, [p1]);
ok('passed, advisory in a led club', done1.status === 'passed' && done1.applied_at === null, done1.outcome_note);

// Changing modes
await as(A, async () => {
  await db.query(`update groups set governance = 'council' where id = $1`, [g.id]);
  ok('leader can hand power to members', (await one(`select governance from groups where id = $1`, [g.id])).governance === 'council');
  ok('but cannot take it back directly', /needs a passed vote/.test(await fails(() => db.query(`update groups set governance = 'led' where id = $1`, [g.id]))));
});

const runVote = async (author, kind, title, payload, votes) => {
  const id = await as(author, async () => (await one(`select propose_in_club($1, $2, $3, '', $4::jsonb) id`, [g.id, kind, title, JSON.stringify(payload)])).id);
  const sponsor = [A, B, C, D].find((u) => u !== author);
  await as(sponsor, () => db.query(`select sponsor_club_proposal($1)`, [id]));
  for (const [u, c] of votes) await as(u, () => db.query(`select vote_on_club_proposal($1, $2)`, [id, c]));
  // time passes: voting ends, and the proposal no longer counts toward today's limit
  await db.exec(`update group_proposals set closes_at = now() - interval '1 minute', created_at = now() - interval '4 days' where id = '${id}'`);
  await db.query(`select close_club_proposal($1)`, [id]);
  return one(`select * from group_proposals where id = $1`, [id]);
};

let r = await runVote(D, 'rule_add', 'Add rule: gloves on', { title: 'Gloves on', body: 'Always wear gloves' }, [[A, 'yes'], [B, 'yes'], [C, 'no']]);
ok('exactly two thirds passes a rule', r.status === 'passed' && r.binding === true, r.outcome_note);
ok('council: passed rule is applied', !!r.applied_at && (await q(`select 1 from group_rules where group_id = $1 and title = 'Gloves on'`, [g.id])).length === 1);
r = await runVote(D, 'rule_add', 'Add rule: no dogs', { title: 'No dogs' }, [[A, 'yes'], [B, 'no'], [C, 'yes'], [D, 'no']]);
ok('half is not two thirds', r.status === 'failed' && r.applied_at === null, r.outcome_note);
await as(D, async () => {
  ok('failed proposal cannot be re-filed for 14 days', /14 days/.test(await fails(() => db.query(`select propose_in_club($1, 'rule_add', 'Add rule: no dogs', '', '{"title":"No dogs"}')`, [g.id]))));
});
r = await runVote(B, 'general', 'Buy a canoe', {}, [[A, 'yes']]);
ok('quorum: too few votes fails', r.status === 'failed' && /Not enough votes/.test(r.outcome_note), r.outcome_note);
r = await runVote(B, 'fund_request', 'Fund: 200 trash grabbers', { amount_usd: 400, purpose: 'Trash grabbers for volunteers' }, [[A, 'yes'], [C, 'yes'], [D, 'yes']]);
ok('fund requests pass but never apply', r.status === 'passed' && r.binding === false && r.applied_at === null);
const result = await as(F, async () => (await one(`select woi_group_proposal_result($1) j`, [r.id])).j);
ok('Idea Fund can read the result', result.status === 'passed' && result.yes === 3 && result.payload.amount_usd === 400);
await as(D, async () => {
  ok('payload is checked', /amount/.test(await fails(() => db.query(`select propose_in_club($1, 'fund_request', 'Fund me please', '', '{}')`, [g.id]))));
});

r = await runVote(B, 'governance', 'Become member-run', { mode: 'member_run' }, [[A, 'yes'], [B, 'yes'], [C, 'yes'], [D, 'yes']]);
ok('club votes itself member-run', (await one(`select governance from groups where id = $1`, [g.id])).governance === 'member_run');
await as(A, async () => {
  ok('member-run: rules change only by vote', /by vote/.test(await fails(() => db.query(`insert into group_rules (group_id, title) values ($1, 'Quick one')`, [g.id]))));
  ok('member-run: roles change only by vote', /by vote/.test(await fails(() => db.query(`update group_members set role = 'moderator' where group_id = $1 and user_id = $2`, [g.id, D]))));
  ok('member-run: settings change only by vote', /by vote/.test(await fails(() => db.query(`update groups set vote_days = 7 where id = $1`, [g.id]))));
  ok('member-run: leader is elected', /elected/.test(await fails(() => db.query(`select hand_over_club($1, $2)`, [g.id, B]))));
});
r = await runVote(D, 'role', 'Elect Bo as leader', { user_id: B, role: 'leader' }, [[A, 'yes'], [C, 'yes'], [D, 'yes']]);
const g2 = await one(`select leader_id from groups where id = $1`, [g.id]);
ok('election changes the leader', g2.leader_id === B
   && (await one(`select role from group_members where group_id = $1 and user_id = $2`, [g.id, A])).role === 'co_lead'
   && (await one(`select role from group_members where group_id = $1 and user_id = $2`, [g.id, B])).role === 'leader');
r = await runVote(A, 'settings', 'Week-long votes', { vote_days: 7 }, [[A, 'yes'], [B, 'yes'], [C, 'yes']]);
ok('settings by vote', (await one(`select vote_days from groups where id = $1`, [g.id])).vote_days === 7);

// Spam limits
await as(D, async () => {
  for (const t of ['Idea one here', 'Idea two here', 'Idea three here']) await db.query(`select propose_in_club($1, 'general', $2)`, [g.id, t]);
  ok('only 3 open proposals each', /up to 3/.test(await fails(() => db.query(`select propose_in_club($1, 'general', 'Idea four here')`, [g.id]))));
  const mine = (await one(`select id from group_proposals where title = 'Idea one here'`)).id;
  await db.query(`select cancel_club_proposal($1, 'changed my mind')`, [mine]);
  ok('author withdraws before voting', (await one(`select status from group_proposals where id = $1`, [mine])).status === 'cancelled');
});
await asAnon(async () => {
  ok('visitors cannot propose', !!(await fails(() => db.query(`select propose_in_club($1, 'general', 'From outside')`, [g.id]))));
  ok('visitors see votes of a public club', (await q(`select * from group_proposal_votes v join group_proposals p on p.id = v.proposal_id where p.group_id = $1`, [g.id])).length > 0);
});

// --- connecting people -------------------------------------------------------------------------
await as(F, async () => {
  ok('bad open-to tag refused', !!(await fails(() => db.query(`update profiles set open_to = '{anything}' where id = $1`, [F]))));
  await db.query(`update profiles set open_to = '{cofounder,team}', skills = '{GIS,Rust}', location = 'Portland, OR' where id = $1`, [F]);
  ok('request a connection', (await one(`select request_connection($1, 'Saw your creek club!') s`, [A])).s === 'pending');
  ok('asking again is harmless', (await one(`select request_connection($1) s`, [A])).s === 'pending');
  ok('cannot accept your own request', !!(await fails(() => db.query(`select respond_connection(id, true) from connections where requester_id = $1`, [F]))));
});
ok('they are notified', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'connection_request'`, [A])).n === 1);
await as(B, async () => {
  ok('others do not see pending requests', (await q(`select * from connections where requester_id = $1`, [F])).length === 0);
});
await as(A, async () => {
  ok('asking back accepts', (await one(`select request_connection($1) s`, [F])).s === 'connected');
  ok('connected', (await one(`select woi_are_connected($1, $2) c`, [A, F])).c === true);
});
await as(D, async () => {
  await db.query(`update profiles set skills = '{GIS}', location = 'Portland' where id = $1`, [D]);
  const sug = await q(`select * from suggest_people(10)`);
  const fay = sug.find((s) => s.profile_id === F);
  ok('suggestions explain themselves', !!fay && fay.reasons.some((x) => /GIS/.test(x)) && fay.reasons.some((x) => /Portland/.test(x)), JSON.stringify(fay));
  const ada = sug.find((s) => s.profile_id === A);
  ok('shared clubs are a reason', !!ada && ada.reasons.some((x) => /Creek Crew/.test(x)));
  ok('club suggestions run', Array.isArray(await q(`select * from suggest_clubs(5)`)));
});
await as(B, async () => {
  await db.query(`insert into user_blocks (blocked_id) values ($1)`, [F]);
  ok('blocked people cannot connect', /can't connect/.test(await fails(() => db.query(`select request_connection($1)`, [F]))));
});

// --- message requests ----------------------------------------------------------------------------
const S = '99999999-0000-4000-8000-000000000009';
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${S}', 's@test.dev', '{"display_name":"Stranger"}')`);
await as(S, () => db.query(`insert into messages (to_id, text) values ($1, 'hi, want to collab?')`, [C]));
ok('first message from a stranger is a request', (await one(`select is_request from messages where from_id = $1`, [S])).is_request === true);
await as(D, () => db.query(`insert into messages (to_id, text) values ($1, 'see you Saturday')`, [C]));
ok('fellow club members message freely', (await one(`select is_request from messages where from_id = $1 and to_id = $2`, [D, C])).is_request === false);
await as(C, () => db.query(`insert into messages (to_id, text) values ($1, 'sure, tell me more')`, [S]));
ok('replying accepts the request', (await one(`select bool_or(is_request) r from messages where from_id = $1`, [S])).r === false);
await as(S, () => db.query(`insert into messages (to_id, text) values ($1, 'hello?')`, [E]));
await as(E, () => db.query(`select answer_message_request($1, false)`, [S]));
ok('declined: the sender hears only that the request is waiting', /request is waiting/.test(
  await fails(() => as(S, () => db.query(`insert into messages (to_id, text) values ($1, 'hello??')`, [E])))));
ok('declining does not mark it read', (await one(`select bool_and(read) r, bool_and(is_request) q from messages where from_id = $1 and to_id = $2`, [S, E])).r === false);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id = '${S}'`);
await as(S, async () => {
  await db.query(`insert into messages (to_id, text) values ($1, 'I build pumps, want to team up?')`, [A]);
  await db.query(`select request_connection($1, 'pumps')`, [A]);
});
ok('message from someone new waits in requests', (await one(`select is_request from messages where from_id = $1 and to_id = $2`, [S, A])).is_request === true);
await as(A, () => db.query(`select respond_connection(id, true) from connections where requester_id = $1 and addressee_id = $2`, [S, A]));
ok('accepting their connection clears the message request', (await one(`select is_request from messages where from_id = $1 and to_id = $2`, [S, A])).is_request === false);

// --- housekeeping --------------------------------------------------------------------------------
ok('RLS on every table', (await q(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`)).length === 0);
await db.query(`delete from groups where id = $1`, [g.id]);
ok('deleting a club removes its space and log', (await one(`select count(*)::int n from group_audit_log where group_id = $1`, [g.id])).n === 0
   && (await one(`select count(*)::int n from group_proposals where group_id = $1`, [g.id])).n === 0);
await db.exec(fs.readFileSync(`${dir}/remove_seed.sql`, 'utf8'));
ok('remove_seed removes demo team spaces', Number((await one(`select (select count(*) from group_posts where is_seed) + (select count(*) from group_rules where is_seed)
   + (select count(*) from group_proposals where is_seed) + (select count(*) from group_files where is_seed) n`)).n) === 0);
ok('remove_seed leaves nothing behind', Number((await one(`select (select count(*) from group_posts) + (select count(*) from group_proposals)
   + (select count(*) from connections where requester_id::text like '5eed%' or addressee_id::text like '5eed%') n`)).n) === 0
   && (await one(`select count(*)::int n from connections`)).n === 2);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
