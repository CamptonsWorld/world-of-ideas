// Checks the December 2026 security hardening: members can't post under
// someone else's name, rewrite other people's words, or set their own scores.
//   npm run test:security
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

const U = (n) => `00000000-0000-4000-8000-0000000007${String(n).padStart(2, '0')}`;
const FOUNDER = U(1), MALLORY = U(2), CAROL = U(3), ADMIN = U(4);
for (const [id, name] of [[FOUNDER, 'Dana Rivers'], [MALLORY, 'Mallory'], [CAROL, 'Carol'], [ADMIN, 'Admin Person']]) {
  await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3)`,
    [id, `${id.slice(-3)}@test.dev`, JSON.stringify({ display_name: name })]);
}
await db.exec(`
  update profiles set created_at = now() - interval '90 days';
  update profiles set display_name = 'Dana Rivers', avatar_url = 'https://example.org/founder.png' where id = '${FOUNDER}';
  update profiles set display_name = 'Mallory' where id = '${MALLORY}';
  update profiles set display_name = 'Carol' where id = '${CAROL}';
  update profiles set role = 'admin' where id = '${ADMIN}';
`);

// --- 1. names come from the profile ---------------------------------------------
const [idea] = await as(MALLORY, () => q(`insert into ideas (title, description, category, author_name, author_avatar)
  values ('A perfectly normal idea', 'Some words about it.', 'tech', 'Dana Rivers', 'https://example.org/founder.png')
  returning id, author_name, author_avatar`));
ok('an idea shows its real author, not the name the browser sent', idea.author_name === 'Mallory' && idea.author_avatar === null, JSON.stringify(idea));
const [fIdea] = await as(FOUNDER, () => q(`insert into ideas (title, description, category) values ('Founder idea here', 'Words.', 'tech') returning id, author_name, author_avatar`));
ok('a member\'s own name and picture are filled in for them', fIdea.author_name === 'Dana Rivers' && fIdea.author_avatar === 'https://example.org/founder.png', JSON.stringify(fIdea));

const [cm] = await as(MALLORY, () => q(`insert into idea_comments (idea_id, user_id, text, author, author_avatar, votes)
  values ('${fIdea.id}', '${MALLORY}', 'hello', 'Dana Rivers', 'https://example.org/founder.png', 250) returning id, author, votes`));
ok('a comment can\'t borrow someone else\'s name', cm.author === 'Mallory', cm.author);
ok('a new comment starts at zero votes', cm.votes === 0, String(cm.votes));
const chat = await as(MALLORY, () => one(`insert into chat_messages (idea_id, user_id, text, author) values ('${fIdea.id}', '${MALLORY}', 'hi all', 'Dana Rivers') returning author`));
ok('an idea chat line can\'t borrow someone else\'s name', chat.author === 'Mallory', chat.author);
const disc = await as(MALLORY, () => one(`insert into discussions (title, body, category, author, "authorAvatar") values ('A discussion title', 'Body text', 'general', 'Dana Rivers', 'x') returning author, "authorAvatar" av`));
ok('a discussion can\'t borrow someone else\'s name', disc.author === 'Mallory' && disc.av === null, JSON.stringify(disc));
const guide = await as(MALLORY, () => one(`insert into guides (title, category, snippet, content, author_name) values ('A guide title', 'general', 'short', 'long text', 'Dana Rivers') returning author_name`));
ok('a guide can\'t borrow someone else\'s name', guide.author_name === 'Mallory', guide.author_name);
const res = await as(MALLORY, () => one(`insert into resources (idea_id, name, type, pledger_name) values ('${fIdea.id}', 'Laptop', 'equipment', 'Dana Rivers') returning id, pledger_name`));
ok('a pledge can\'t borrow someone else\'s name', res.pledger_name === 'Mallory', res.pledger_name);
const resAfter = await as(FOUNDER, () => one(`update resources set status = 'received', estimated_value = 999999 where id = '${res.id}' returning status, estimated_value::int v`));
ok('the idea author can move a pledge along but not change what was pledged', resAfter.status === 'received' && resAfter.v === 0, JSON.stringify(resAfter));

// --- 2. direct messages ----------------------------------------------------------
const dm = await as(CAROL, () => one(`insert into messages (to_id, text, read) values ('${MALLORY}', 'see you at the meetup', true) returning id, read`));
ok('a new message starts unread', dm.read === false);
const forged = await as(MALLORY, () => one(`update messages set text = 'I will hurt you', from_id = '${FOUNDER}', created_at = now() - interval '9 days', read = true
  where id = '${dm.id}' returning text, from_id, read, created_at < now() - interval '1 day' backdated`));
ok('the recipient can\'t rewrite a message, its sender or its date', forged.text === 'see you at the meetup' && forged.from_id === CAROL && !forged.backdated, JSON.stringify(forged));
ok('the recipient can still mark it read', forged.read === true);

// --- 3. comments keep their place and score --------------------------------------
const moved = await as(MALLORY, () => one(`update idea_comments set text = 'hello (edited)', idea_id = '${idea.id}', votes = 500, created_at = now() - interval '3 years'
  where id = '${cm.id}' returning text, idea_id, votes, created_at < now() - interval '1 day' backdated`));
ok('authors can edit their comment\'s words', moved.text === 'hello (edited)');
ok('but not move it, score it or backdate it', moved.idea_id === fIdea.id && moved.votes === 0 && !moved.backdated, JSON.stringify(moved));
await as(CAROL, () => q(`select * from set_idea_comment_vote('${cm.id}', '${CAROL}', 1)`));
ok('real votes still count', (await one(`select votes from idea_comments where id = '${cm.id}'`)).votes === 1);
const dsc = await as(CAROL, () => one(`insert into discussion_comments (discussion_id, user_id, content, votes) values ((select id from discussions limit 1), '${CAROL}', 'a reply', 77) returning id, votes`));
const dscEdit = await as(CAROL, () => one(`update discussion_comments set votes = 900 where id = '${dsc.id}' returning votes`));
ok('discussion replies can\'t set their own votes', dsc.votes === 0 && dscEdit.votes === 0, JSON.stringify([dsc, dscEdit]));

// --- 4. applications -------------------------------------------------------------
const app = await as(MALLORY, () => one(`insert into applications (idea_id, applicant_id, role_name, message, status) values ('${fIdea.id}', '${MALLORY}', 'dev', 'let me in', 'accepted') returning id, status`));
ok('an application always starts pending', app.status === 'pending', app.status);
ok('so filing one doesn\'t put you on the crew', !(await one(`select woi_is_crew('${fIdea.id}', '${MALLORY}') c`)).c);
const rewritten = await as(FOUNDER, () => one(`update applications set message = 'forged words', applicant_id = '${CAROL}', status = 'accepted' where id = '${app.id}' returning message, applicant_id, status`));
ok('the idea author can accept but not rewrite the application', rewritten.status === 'accepted' && rewritten.message === 'let me in' && rewritten.applicant_id === MALLORY, JSON.stringify(rewritten));
ok('an accepted applicant joins the crew', (await one(`select woi_is_crew('${fIdea.id}', '${MALLORY}') c`)).c === true);

// --- 5. AMA ----------------------------------------------------------------------
const ama = await as(CAROL, () => one(`insert into ama_questions (idea_id, question, answer, commitment)
  values ('${fIdea.id}', '{"text":"Will you open source it?","askerName":"Dana Rivers","askerId":"${FOUNDER}"}', 'Yes, refunds for all', 'promise') returning id, question, answer, commitment`));
const amaQ = JSON.parse(ama.question);
ok('askers can\'t pre-fill the answer', ama.answer === null && ama.commitment === null, JSON.stringify(ama));
ok('the question shows the real asker', amaQ.askerName === 'Carol' && amaQ.askerId === CAROL && amaQ.text === 'Will you open source it?', ama.question);
const answered = await as(FOUNDER, () => one(`update ama_questions set answer = 'Yes, under AGPL', question = '{"text":"I think this is a scam"}' where id = '${ama.id}' returning answer, question`));
ok('the idea author can answer but not rewrite the question', answered.answer === 'Yes, under AGPL' && JSON.parse(answered.question).text === 'Will you open source it?', JSON.stringify(answered));

// --- 6. red team -----------------------------------------------------------------
const rt = await as(CAROL, () => one(`insert into red_team_analyses (idea_id, user_id, analysis, votes)
  values ('${fIdea.id}', '${CAROL}', '{"content":"Risky supply chain","author":"Dana Rivers"}', 999) returning id, votes, analysis`));
ok('a red-team note starts at zero votes under its real author', rt.votes === 0 && rt.analysis.author === 'Carol' && rt.analysis.content === 'Risky supply chain', JSON.stringify(rt));
const hijack = await as(MALLORY, () => q(`update red_team_analyses set analysis = '{"content":"rewritten"}', votes = 999 where id = '${rt.id}' returning id`));
ok('other members can\'t rewrite someone\'s red-team note', hijack.length === 0 && (await one(`select analysis->>'content' c from red_team_analyses where id = '${rt.id}'`)).c === 'Risky supply chain');
const v1 = await as(MALLORY, () => one(`select * from vote_red_team_analysis('${rt.id}', 1)`));
const v2 = await as(MALLORY, () => one(`select * from vote_red_team_analysis('${rt.id}', 1)`));
await as(FOUNDER, () => q(`select * from vote_red_team_analysis('${rt.id}', 1)`));
const v4 = await as(MALLORY, () => one(`select * from vote_red_team_analysis('${rt.id}', -1)`));
ok('red-team votes count once per person and toggle', v1.net_votes === 1 && v2.net_votes === 0 && v2.my_vote === 0 && v4.net_votes === 0 && v4.my_vote === -1, JSON.stringify([v1, v2, v4]));
ok('signed-out visitors can\'t vote on red-team notes', !!(await asAnon(() => fails(() => q(`select * from vote_red_team_analysis('${rt.id}', 1)`)))));
ok('members can\'t write red-team votes directly', !!(await as(MALLORY, () => fails(() => q(`insert into red_team_votes (analysis_id, user_id, direction) values ('${rt.id}', '${MALLORY}', 1)`)))));
const own = await as(CAROL, () => one(`update red_team_analyses set analysis = '{"content":"Risky supply chain, updated"}' where id = '${rt.id}' returning analysis, votes`));
ok('authors can still edit their own note, keeping its votes and name', own.analysis.content === 'Risky supply chain, updated' && own.analysis.author === 'Carol' && own.votes === 0, JSON.stringify(own));

// --- 7. badges -------------------------------------------------------------------
const b = await as(MALLORY, () => one(`update profiles set badges = '["Founder","Staff"]', bio = 'hi there' where id = '${MALLORY}' returning badges, bio`));
ok('members can\'t give themselves badges', JSON.stringify(b.badges) === '[]' && b.bio === 'hi there', JSON.stringify(b));
await db.exec(`update profiles set badges = '["Early supporter"]' where id = '${CAROL}'`);
ok('the server can still award badges', (await one(`select badges from profiles where id = '${CAROL}'`)).badges[0] === 'Early supporter');

// --- 8. IP claim links -----------------------------------------------------------
ok('an IP claim link must be a web link', !!(await fails(() => q(`insert into ip_claims (idea_id, claimant_id, claimant_name, claimant_contact, original_work, original_url, details, good_faith, accurate, signature)
  values ('${fIdea.id}', '${CAROL}', 'Carol C', 'carol@test.dev', 'My book', 'javascript:alert(document.cookie)', 'copied chapter', true, true, 'Carol C')`))));

// --- 9. lookups closed to signed-out visitors -------------------------------------
await as(CAROL, () => q(`insert into user_blocks (blocker_id, blocked_id) values ('${CAROL}', '${MALLORY}')`));
ok('signed-out visitors can\'t ask who blocked whom', !!(await asAnon(() => fails(() => q(`select woi_is_blocked('${CAROL}', '${MALLORY}')`)))));
ok('signed-out visitors can\'t read club vote results', !!(await asAnon(() => fails(() => q(`select woi_group_proposal_result(gen_random_uuid())`)))));
ok('blocks still stop messages', !!(await as(MALLORY, () => fails(() => q(`insert into messages (to_id, text) values ('${CAROL}', 'hey')`)))));
const dm2 = await as(FOUNDER, () => one(`insert into messages (to_id, text) values ('${CAROL}', 'thanks for the note') returning id`));
ok('signed-in members can still message each other', !!dm2?.id);

// --- staff and server paths are untouched -----------------------------------------
await db.exec(`update idea_comments set votes = 42 where id = '${cm.id}'`);
ok('server jobs can still correct counts', (await one(`select votes from idea_comments where id = '${cm.id}'`)).votes === 42);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
