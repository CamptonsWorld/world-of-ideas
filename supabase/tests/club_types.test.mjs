// Checks club types, public clubs, read-only mode, the links area, creation
// protections, the checkable governance log, mentions, announcements and live
// update hints (supabase/migrations/20261231500000_club_types_and_protections.sql).
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:clubs
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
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

// A stand-in for Supabase Realtime, so the live-update hints can be checked.
await db.exec(`
  create schema realtime;
  create table realtime.sent (topic text, event text, payload jsonb, private boolean);
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language sql as $$ insert into realtime.sent values (topic, event, payload, private) $$;
  grant usage on schema realtime to anon, authenticated;
`);

// --- demo data ------------------------------------------------------------------
ok('demo clubs are public causes', (await one(`select count(*) filter (where is_public and kind = 'cause' and posting = 'members')::int n, count(*)::int t from groups`)).n
   === (await one(`select count(*)::int t from groups`)).t);
ok('demo logs are chained', (await q(`select id from groups`)).length > 0
   && (await q(`select club_log_verify(id) v from groups`)).every((r) => r.v.ok));

// --- people ----------------------------------------------------------------------
const A = 'aaaaaaaa-0000-4000-8000-0000000000a1'; // founder
const B = 'bbbbbbbb-0000-4000-8000-0000000000b2'; // another member
const M = 'cccccccc-0000-4000-8000-0000000000c3'; // member
const N = 'dddddddd-0000-4000-8000-0000000000d4'; // brand-new account
const S = 'eeeeeeee-0000-4000-8000-0000000000e5'; // site admin
const V = 'ffffffff-0000-4000-8000-0000000000f6'; // verified organization
const O = '99999999-0000-4000-8000-000000000097'; // outsider
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${A}', 'a@t.dev', '{"display_name":"Ada"}'), ('${B}', 'b@t.dev', '{"display_name":"Bo"}'),
  ('${M}', 'm@t.dev', '{"display_name":"Mia"}'), ('${N}', 'n@t.dev', '{"display_name":"Nell"}'),
  ('${S}', 's@t.dev', '{"display_name":"Sam"}'), ('${V}', 'v@t.dev', '{"display_name":"Val"}'),
  ('${O}', 'o@t.dev', '{"display_name":"Oz"}');`);
await db.exec(`update profiles set created_at = now() - interval '30 days' where id <> '${N}';
  update profiles set role = 'admin' where id = '${S}';
  update profiles set is_verified = true, verified_name = 'Valley Trust' where id = '${V}';
  update profiles set handle = 'mia_m' where id = '${M}';
  update profiles set handle = 'oz_out' where id = '${O}';`);
await db.query(`insert into ideas (title, description, author_id) values ('Creek cleanup kit', 'A kit for cleaning creeks', $1)`, [A]);
const ideaId = (await one(`select id from ideas where title = 'Creek cleanup kit'`)).id;

const create = (row) => db.query(
  `insert into groups (name, description, leader_id, kind, idea_id, place, is_public) values ($1, $2, $3, $4, $5, $6, $7) returning *`,
  [row.name, row.description || '', row.leader, row.kind || 'cause', row.idea || null, row.place || null, row.isPublic ?? true]);
const lead = (gid, uid) => db.query(`insert into group_members (group_id, user_id, role) values ($1, $2, 'leader') on conflict (group_id, user_id) do update set role = excluded.role`, [gid, uid]);

// --- creating clubs ------------------------------------------------------------------
let g;
await as(A, async () => {
  g = (await create({ name: '  Creek   Crew ', description: 'Cleaning the creek', leader: A, isPublic: false })).rows[0];
  await lead(g.id, A);
  ok('a new club is a public cause where members post', g.kind === 'cause' && g.is_public === true && g.posting === 'members');
  ok('name is tidied', g.name === 'Creek Crew');
  ok('creator is recorded', g.created_by === A);
  ok('too short', /3 to 60/.test(await fails(() => create({ name: 'ab', leader: A }))));
  ok('no web addresses in names', /web addresses/.test(await fails(() => create({ name: 'Join www.spam.com', leader: A }))));
  ok('no web addresses in names (bare domain)', /web addresses/.test(await fails(() => create({ name: 'freestuff.xyz club', leader: A }))));
  ok('one club per name', /already a club called "Creek Crew"/.test(await fails(() => create({ name: 'creek crew', leader: A }))));
  ok('lookalike names count as the same', /already a club/.test(await fails(() => create({ name: 'CreekCrevv', leader: A }))));
  ok('staff words are reserved', /reserved for the World of Ideas team/.test(await fails(() => create({ name: 'Official Admins', leader: A }))));
  ok('offensive names refused', /isn't allowed/.test(await fails(() => create({ name: 'Shitty club', leader: A }))));
  ok('safety check on the description', /may break the rule/.test(await fails(() => create({ name: 'Number club', description: 'call 123-45-6789 now', leader: A }))));
  ok('official clubs are staff only', /run by the World of Ideas team/.test(await fails(() => create({ name: 'Site news', kind: 'official', leader: A }))));
  ok('organization clubs need a verified account', /verified account/.test(await fails(() => create({ name: 'Valley Org', kind: 'org', leader: A }))));
  ok('local clubs say where', /Say where/.test(await fails(() => create({ name: 'Tempe Helpers', kind: 'local', leader: A }))));
  ok('idea teams need an idea', /Pick the idea/.test(await fails(() => create({ name: 'Kit team', kind: 'idea_team', leader: A }))));
  const t = (await create({ name: 'Kit team', kind: 'idea_team', idea: ideaId, leader: A })).rows[0];
  ok('the idea author starts its team', t.idea_id === ideaId);
  ok('daily limit of 2 new clubs', /up to 2 clubs a day/.test(await fails(() => create({ name: 'Third club', leader: A }))));
  const chk = (await one(`select club_creation_check('creek crew') r`)).r;
  ok('the form can check a name first', /already a club/.test(chk.problem) && chk.similar.some((s) => s.name === 'Creek Crew'));
});
await as(B, async () => {
  ok("only the idea's author starts its team", /Only the person who posted/.test(await fails(() => create({ name: 'Rival kit team', kind: 'idea_team', idea: ideaId, leader: B }))));
  const loc = (await create({ name: 'Tempe Helpers', kind: 'local', place: '  Tempe,  AZ ', leader: B })).rows[0];
  ok('local club keeps its place', loc.place === 'Tempe, AZ');
  ok('cause clubs drop an idea link', (await create({ name: 'Bo causes', kind: 'cause', idea: ideaId, leader: B })).rows[0].idea_id === null);
});
await as(S, async () => {
  const off = (await create({ name: 'Site news', kind: 'official', leader: S })).rows[0];
  ok('official clubs start as announcement boards', off.posting === 'leads');
  ok('one team per idea, even for staff', /already has a team: Kit team/.test(await fails(() => create({ name: 'Kit team two', kind: 'idea_team', idea: ideaId, leader: S }))));
});
await as(V, async () => {
  ok('verified accounts start organization clubs', (await create({ name: 'Valley Org', kind: 'org', leader: V })).rows[0].kind === 'org');
});
await as(N, async () => {
  ok('a brand-new account can start one club', (await create({ name: 'Nell first', leader: N })).rows[0].created_by === N);
  ok('but not a second in its first 3 days', /first 3 days/.test(await fails(() => create({ name: 'Nell second', leader: N }))));
});
await as(O, async () => {
  ok('an ordinary name passes the check', (await one(`select club_creation_check('Desert Gardeners', 'cause') r`)).r.problem === null);
});
await asAnon(async () => {
  ok('signed-out visitors cannot run the creation check', !!(await fails(() => db.query(`select club_creation_check('x')`))));
});
ok('creation starts the log', (await one(`select count(*)::int n from group_audit_log where group_id = $1 and action = 'club_created' and seq = 1`, [g.id])).n === 1);

// --- renaming and settings -------------------------------------------------------------
for (const u of [B, M]) await as(u, () => db.query(`insert into group_members (group_id, user_id) values ($1, $2)`, [g.id, u]));
await db.query(`update group_members set joined_at = now() - interval '30 days' where group_id = $1`, [g.id]);
await as(A, async () => {
  ok('rename to a taken name refused', /already a club/.test(await fails(() => db.query(`update groups set name = 'Tempe Helpers' where id = $1`, [g.id]))));
  await db.query(`update groups set name = 'Creek Crew AZ', join_policy = 'request' where id = $1`, [g.id]);
});
const changed = await one(`select detail from group_audit_log where group_id = $1 and action = 'settings_changed' order by seq desc limit 1`, [g.id]);
ok('settings changes are logged', changed?.detail?.name === 'Creek Crew AZ' && changed?.detail?.join_policy === 'request');
await as(B, async () => {
  ok('members cannot change settings', (await q(`update groups set posting = 'closed' where id = $1 returning id`, [g.id])).length === 0);
});

// --- public reading -------------------------------------------------------------------
await as(M, () => db.query(`insert into group_chat_messages (group_id, text) values ($1, 'hello creek')`, [g.id]));
await asAnon(async () => {
  ok('anyone reads club chat', (await q(`select text from group_chat_messages where group_id = $1`, [g.id])).some((r) => r.text === 'hello creek'));
  ok('anyone sees the club', (await q(`select id from groups where id = $1`, [g.id])).length === 1);
});
await as(O, async () => {
  ok('outsiders read chat too', (await q(`select text from group_chat_messages where group_id = $1`, [g.id])).length >= 1);
  ok('but cannot post', !!(await fails(() => db.query(`insert into group_chat_messages (group_id, text) values ($1, 'drive-by')`, [g.id]))));
});

// --- links ----------------------------------------------------------------------------
const addLink = (url, extra = {}) => db.query(
  `insert into group_files (group_id, name, kind, url, link_kind, pinned, is_public) values ($1, $2, 'link', $3, $4, $5, $6) returning *`,
  [g.id, extra.name || 'Link', url, extra.kind || null, !!extra.pinned, extra.isPublic ?? false]);
await as(M, async () => {
  ok('short links refused', /Short links/.test(await fails(() => addLink('https://bit.ly/abc'))));
  ok('passwords in links refused', /username or password/.test(await fails(() => addLink('https://user:pw@example.org/'))));
  ok('bare IP addresses refused', /IP address/.test(await fails(() => addLink('https://192.168.1.10/login'))));
  ok('lookalike letters refused', /lookalike/.test(await fails(() => addLink('https://xn--pple-43d.com/'))));
  ok('not https refused', !!(await fails(() => addLink('http://example.org'))));
  const l = (await addLink('https://github.com/creek/crew', { name: 'Code', kind: 'code', isPublic: false })).rows[0];
  ok('good links are added, public, with a kind', l.is_public === true && l.link_kind === 'code' && l.pinned === false);
  ok('a link without a kind is "other"', (await addLink('https://example.org/notes', { name: 'Notes' })).rows[0].link_kind === 'other');
  ok('members cannot pin', /Only club leads pin/.test(await fails(() => addLink('https://example.org/pin', { pinned: true }))));
});
// 11 pinned already (added server-side, to stay under the hourly add limit).
for (let i = 1; i < 12; i++) {
  await db.query(`insert into group_files (group_id, name, kind, url, pinned, uploaded_by) values ($1, $2, 'link', $3, true, $4)`, [g.id, `P${i}`, `https://example.org/p${i}`, B]);
}
await as(A, async () => {
  ok('leads pin links', (await addLink('https://example.org/p0', { name: 'P0', pinned: true })).rows[0].pinned === true);
  ok('up to 12', /up to 12/.test(await fails(() => addLink('https://example.org/p12', { pinned: true }))));
});
await as(A, async () => {
  await db.query(`update group_files set pinned = false where group_id = $1 and name = 'P0'`, [g.id]);
  ok("leads pin a member's link", (await q(`update group_files set pinned = true where group_id = $1 and name = 'Code' returning pinned`, [g.id]))[0]?.pinned === true);
});
await as(M, async () => {
  ok('members cannot unpin, even their own link', /Only club leads unpin/.test(await fails(() => db.query(`update group_files set pinned = false where group_id = $1 and name = 'Code'`, [g.id]))));
  ok("members cannot touch others' links", (await q(`update group_files set pinned = false where group_id = $1 and name = 'P1' returning id`, [g.id])).length === 0);
});
await asAnon(async () => {
  ok('visitors see the links', (await one(`select count(*)::int n from group_files where group_id = $1 and pinned`, [g.id])).n === 12);
});

// --- mentions and announcements -------------------------------------------------------
const ann = (await one(`select id from group_channels where group_id = $1 and name = 'announcements'`, [g.id])).id;
await as(A, async () => {
  await db.query(`insert into group_chat_messages (group_id, text) values ($1, 'Thanks @mia_m and @oz_out and @mia_m!')`, [g.id]);
  await db.query(`insert into group_chat_messages (group_id, channel_id, text) values ($1, $2, 'Cleanup on Saturday at 9')`, [g.id, ann]);
});
ok('members are told when mentioned, once', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'club_mention'`, [M])).n === 1);
ok('non-members are not', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'club_mention'`, [O])).n === 0);
ok('announcements reach every member but the author',
   (await one(`select count(distinct user_id)::int n from notifications where type = 'club_announcement' and link like $1`, [`/?club=${g.id}%`])).n === 2
   && (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'club_announcement'`, [A])).n === 0);
await as(M, async () => {
  await db.query(`insert into group_posts (group_id, author_id, title, body) values ($1, $2, 'Question for @ada', 'hi')`, [g.id, M]);
});

// --- live update hints -----------------------------------------------------------------
const sent = await q(`select * from realtime.sent where topic = $1`, [`club:${g.id}`]);
ok('club changes send a private hint on the club topic', sent.length > 0 && sent.every((s) => s.private === true && s.event === 'changed'));
ok('hints carry no content', sent.every((s) => Object.keys(s.payload).every((k) => ['kind', 'channel_id'].includes(k))));
await as(M, () => db.query(`insert into messages (from_id, to_id, text) values ($1, $2, 'hi Ada')`, [M, A]));
ok('a direct message pings both people\'s own topics',
   (await q(`select topic from realtime.sent where topic in ($1, $2)`, [`user:${A}`, `user:${M}`])).length === 2);

// --- read-only modes -----------------------------------------------------------------
const thread = (await one(`select id from group_posts where group_id = $1 limit 1`, [g.id])).id;
await as(A, () => db.query(`update groups set posting = 'leads' where id = $1`, [g.id]));
await as(M, async () => {
  ok('leads-only: members cannot chat', /only leads and moderators post/.test(await fails(() => db.query(`insert into group_chat_messages (group_id, text) values ($1, 'hey')`, [g.id]))));
  ok('leads-only: members cannot start threads', /only leads/.test(await fails(() => db.query(`insert into group_posts (group_id, author_id, title, body) values ($1, $2, 'T', 'b')`, [g.id, M]))));
  ok('leads-only: members cannot reply', /only leads/.test(await fails(() => db.query(`insert into group_post_replies (post_id, body) values ($1, 'r')`, [thread]))));
  ok('leads-only: members can still upvote', !(await fails(() => db.query(`insert into group_post_votes (post_id) values ($1)`, [thread]))));
});
await as(A, async () => {
  ok('leads-only: leads still post', !(await fails(() => db.query(`insert into group_chat_messages (group_id, text) values ($1, 'lead note')`, [g.id]))));
  await db.query(`update groups set posting = 'closed', join_policy = 'open', governance = 'council' where id = $1`, [g.id]);
  ok('read-only: even leads cannot post', /read-only/.test(await fails(() => db.query(`insert into group_chat_messages (group_id, text) values ($1, 'x')`, [g.id]))));
  ok('read-only: no new links', /read-only/.test(await fails(() => addLink('https://example.org/late'))));
});
await as(O, async () => {
  ok('read-only: nobody joins', /isn't taking new members/.test(await fails(() => db.query(`select request_to_join_club($1, '')`, [g.id]))));
});
await as(M, async () => {
  ok('read-only: no ordinary proposals', /only propose reopening/.test(await fails(() => db.query(`select propose_in_club($1, 'general', 'Plant trees', '', '{}')`, [g.id]))));
  ok('read-only: anyone can still read', (await q(`select * from group_chat_messages where group_id = $1`, [g.id])).length > 0);
  const pid = (await one(`select propose_in_club($1, 'settings', 'Reopen the club', 'We have work to do', '{"posting":"members"}') id`, [g.id])).id;
  await as(B, () => db.query(`select sponsor_club_proposal($1)`, [pid]));
  for (const u of [A, B, M]) await as(u, () => db.query(`select vote_on_club_proposal($1, 'yes')`, [pid]));
  await db.exec(`reset role`);
  await db.query(`update group_proposals set closes_at = now() - interval '1 minute' where id = $1`, [pid]);
  await db.query(`select close_club_proposal($1)`, [pid]);
});
ok('members can vote to reopen it (binding in a council club)', (await one(`select posting from groups where id = $1`, [g.id])).posting === 'members');
await as(A, () => db.query(`update groups set governance = 'member_run' where id = $1`, [g.id]));
await as(A, async () => {
  ok('member-run: who can post changes by vote', /change by vote/.test(await fails(() => db.query(`update groups set posting = 'leads' where id = $1`, [g.id]))));
  ok('member-run: type changes by vote', /change by vote/.test(await fails(() => db.query(`update groups set kind = 'local', place = 'Tempe' where id = $1`, [g.id]))));
});

// --- the governance log ---------------------------------------------------------------
const v1 = (await one(`select club_log_verify($1) v`, [g.id])).v;
const rows = await q(`select * from group_audit_log where group_id = $1 order by seq`, [g.id]);
ok('the log checks out', v1.ok === true && v1.entries === rows.length && v1.head === rows.at(-1).hash);
ok('entries are numbered without gaps', rows.every((r, i) => Number(r.seq) === i + 1));
// The app recomputes fingerprints in the browser the same way (src/team/logCheck.js).
const { entryText } = await import('../../src/team/logCheck.js');
let browserOk = true;
let prev = null;
for (const r of await q(`select *, detail::text detail_text, created_at::text created_text from group_audit_log where group_id = $1 order by seq`, [g.id])) {
  const text = entryText({ ...r, prev_hash: prev, created_at: new Date(r.created_at).toISOString() });
  const hash = createHash('sha256').update(text, 'utf8').digest('hex');
  if (hash !== r.hash || r.prev_hash !== prev) { browserOk = false; break; }
  prev = r.hash;
}
ok('browsers can recompute every fingerprint', browserOk);
ok('the log still cannot be edited', /append-only/.test(await fails(() => db.query(`update group_audit_log set action = 'x' where group_id = $1`, [g.id]))));
await db.exec(`alter table group_audit_log disable trigger trg_group_audit_no_update`);
await db.query(`update group_audit_log set detail = '{"name":"Someone else"}' where group_id = $1 and seq = 2`, [g.id]);
const v2 = (await one(`select club_log_verify($1) v`, [g.id])).v;
ok('a changed entry is caught', v2.ok === false && v2.broken_at === 2);
await db.exec(`alter table group_audit_log enable trigger trg_group_audit_no_update`);
await asAnon(async () => {
  ok('anyone can check a log', (await one(`select club_log_verify($1) v`, [g.id])).v.ok === false);
});

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
