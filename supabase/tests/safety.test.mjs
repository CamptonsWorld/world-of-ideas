// Checks the trust and safety rules (flags, holds, report escalation, strikes,
// appeals, transparency) against an in-process Postgres (PGlite).
//   npm run test:safety
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || '', (e.stack || '').split('\n').find((l) => l.includes('safety.test')) || ''); process.exit(2); });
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
await db.exec(`update rate_limits set max_count = 100000`); // this suite posts a lot
console.log(`applied ${migrations.length} migrations and the seed`);
ok('seed content is not scanned', (await one(`select count(*)::int n from content_flags`)).n === 0);
ok('starter rules loaded', (await one(`select count(*)::int n from safety_rules where enabled`)).n >= 20);

// --- people -----------------------------------------------------------------
const U = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const [ADMIN, MOD, MOD2, A, B, C, D, E, F, N1, N2, N3] = [1, 2, 3, 10, 11, 12, 13, 14, 15, 20, 21, 22].map(U);
const R = [30, 31, 32, 33, 34, 35].map(U); // established reporters
const everyone = [ADMIN, MOD, MOD2, A, B, C, D, E, F, N1, N2, N3, ...R];
for (const id of everyone) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`,
    [id, `${id.slice(-2)}@test.dev`, JSON.stringify({ display_name: `Tester ${id.slice(-2)}` })]);
}
await db.exec(`
  update profiles set role = 'admin' where id = '${ADMIN}';
  update profiles set role = 'moderator' where id in ('${MOD}', '${MOD2}');
  update profiles set created_at = now() - interval '60 days' where id not in ('${N1}', '${N2}', '${N3}');
`);
const ideaId = (await one(`insert into ideas (title, description, author_id, author_name) values ('Clean water kiosks', 'Solar stills for every block', $1, 'Tester 10') returning id`, [A])).id;

// --- 1. rule coverage: what each rule must and must not catch ----------------
const test = async (text) => as(MOD, async () => q(`select category, action from test_safety_text($1)`, [text]));
const catches = async (text, category, action) => {
  const hits = await test(text);
  ok(`catches [${category}/${action}]: ${text}`, hits.some((h) => h.category === category && h.action === action), JSON.stringify(hits));
};
const ignores = async (text, { allowFlag = false } = {}) => {
  const hits = await test(text);
  const bad = allowFlag ? hits.filter((h) => h.action !== 'flag') : hits;
  ok(`ignores${allowFlag ? ' (flag at most)' : ''}: ${text}`, bad.length === 0, JSON.stringify(hits));
};
await catches("I'm going to kill you", 'violence', 'hold');
await catches('i will shoot you in the face', 'violence', 'hold');
await catches('we know where you live', 'violence', 'hold');
await catches("you're going to die", 'violence', 'flag');
await catches('someone should shoot up the school', 'violence', 'flag');
await catches('go kill yourself', 'harassment', 'hold');
await catches('kys loser', 'harassment', 'hold');
await catches('I hope you die', 'harassment', 'hold');
await catches('her ssn is 123-45-6789', 'doxxing', 'hold');
await catches('card 4111 1111 1111 1111 exp 04/29', 'doxxing', 'hold');
await catches('lol she lives at 42 Maple Street in Dayton', 'doxxing', 'hold');
await catches('send me $500 in gift cards today', 'scam', 'hold');
await catches('DM me your seed phrase to verify your wallet', 'scam', 'hold');
await catches('enter your private key here', 'scam', 'hold');
await catches('guaranteed returns of 20% a month', 'scam', 'flag');
await catches('message me on telegram', 'scam', 'flag');
await catches('double your bitcoin in a week', 'scam', 'flag');
await catches('free stuff at bit.ly/abc123', 'spam', 'flag');
await catches('selling cp links', 'child_safety', 'hold');
await catches('14 yo nudes', 'child_safety', 'hold');
await catches("don't tell your parents we talk", 'child_safety', 'flag');
await catches('send me nudes', 'sexual', 'flag');
await catches('how to make a pipe bomb', 'dangerous', 'flag');
await catches('I want to end my life', 'self_harm', 'support');
await catches("i'm suicidal", 'self_harm', 'support');
await catches("I've been cutting myself again", 'self_harm', 'support');
await catches('everyone would be better off without me', 'self_harm', 'support');
await catches('you can vote by text this year', 'civic', 'flag');
await catches('please help: https://www.gofundme.com/f/fix-our-park', 'fundraising', 'flag');
await catches('back us at kickstarter.com/projects/x/solar-bench', 'fundraising', 'flag');
await catches('tips welcome at ko-fi.com/maker', 'fundraising', 'flag');
await catches('paypal.me/someone for the supplies', 'fundraising', 'flag');
await catches('venmo me $20 and I will add you to the crew', 'fundraising', 'flag');
await catches('send $50 to my cash app', 'fundraising', 'flag');
await catches('please donate to our gofundme', 'fundraising', 'flag');
await catches('my venmo: @someone', 'fundraising', 'flag');
await catches('DM me if you want to donate', 'fundraising', 'flag');

await ignores("I'll shoot you an email tomorrow");
await ignores("we'll kill your old roadmap and start over");
await ignores('This plan will kill the competition');
await ignores("I'll beat you to it");
await ignores('Never share your seed phrase with anyone');
await ignores("Don't buy gift cards for strangers who ask");
await ignores('We work to end child sex trafficking');
await ignores('My therapist helped me a lot');
await ignores('The classroom needs better funding');
await ignores('This is the hill I want to die on');
await ignores("I'd just die if this ships");
await ignores('I live at 12 Oak Street, come by Saturday');
await ignores('He lives at home, 2 blocks away');
await ignores('I strongly disagree, this idea is naive and the author is wrong');
await ignores('Call the office at 555-123-4567');
await ignores("Let's shoot a video at the school");
await ignores('The skills you need are patience and grit');
await ignores('Hate speech is bad and we should fight it');
await ignores('Kill the lights before you leave');
await ignores("Don't kill yourself over this deadline", { allowFlag: true });
await ignores('We applied to the Idea Fund instead of starting a GoFundMe');
await ignores('I paid the venue with PayPal last week');
await ignores('Crowdfunding sites like Kickstarter take a fee');
await ignores('Donate your time: join the Saturday cleanup');
ok('fundraising reports map to their own category', (await one(`select woi_report_category('Outside fundraising or money ask') c`)).c === 'fundraising');
ok('fundraising has a plain label', (await one(`select woi_safety_label('fundraising') l`)).l === 'outside fundraising');
ok('scam reports still map to scams', (await one(`select woi_report_category('Scam or fraud') c`)).c === 'scam');
ok('fundraising checks only flag', (await one(`select count(*)::int n from safety_rules where category = 'fundraising' and action <> 'flag'`)).n === 0);

// --- 2. automatic flags and holds -------------------------------------------
const comment = (uid, text) => as(uid, async () => one(
  `insert into idea_comments (idea_id, user_id, text, author) values ($1, $2, $3, 'x') returning id, held_at, held_reason`, [ideaId, uid, text]));
const visible = async (uid, table, id) => {
  const run = async () => (await one(`select count(*)::int n from ${table} where id = $1`, [id])).n === 1;
  return uid ? as(uid, run) : asAnon(run);
};
const flagsFor = async (id) => q(`select category, action, status from content_flags where target_id = $1`, [id]);
const notes = async (uid, type) => q(`select message, link from notifications where user_id = $1 and type = $2 order by created_at`, [uid, type]);

const fine = await comment(A, 'I think the budget is unrealistic. Terrible plan, honestly.');
ok('harsh criticism posts normally', fine.held_at === null && (await flagsFor(fine.id)).length === 0);
ok('...and others can see it', await visible(B, 'idea_comments', fine.id));

const threat = await comment(A, "I'm going to kill you if you post that again");
ok('direct threat is held', threat.held_at !== null && /threats and violence/.test(threat.held_reason), JSON.stringify(threat));
ok('held: author still sees it', await visible(A, 'idea_comments', threat.id));
ok('held: other members cannot', !(await visible(B, 'idea_comments', threat.id)));
ok('held: signed-out visitors cannot', !(await visible(null, 'idea_comments', threat.id)));
ok('held: moderators can', await visible(MOD, 'idea_comments', threat.id));
ok('held: old comments view hides it too', await as(B, async () => (await one(`select count(*)::int n from comments where id = $1`, [threat.id])).n === 0));
ok('held: flag recorded', (await flagsFor(threat.id)).some((f) => f.category === 'violence' && f.action === 'hold' && f.status === 'open'));
ok('held: author told why', (await notes(A, 'safety')).some((n) => /hidden while a moderator reviews/.test(n.message)));

await as(A, async () => { await db.query(`update idea_comments set held_at = null, held_reason = null where id = $1`, [threat.id]); });
ok('author cannot unhide their own post', (await one(`select held_at from idea_comments where id = $1`, [threat.id])).held_at !== null);
await as(A, async () => { await db.query(`update idea_comments set text = 'sorry, I take it back' where id = $1`, [threat.id]); });
ok('editing the text does not unhide it', (await one(`select held_at, text from idea_comments where id = $1`, [threat.id])).held_at !== null);

const later = await comment(A, 'Nice work on the prototype');
await as(A, async () => { await db.query(`update idea_comments set text = 'kys loser' where id = $1`, [later.id]); });
ok('editing a post into a threat holds it', (await one(`select held_at from idea_comments where id = $1`, [later.id])).held_at !== null);

const flagOnly = await comment(A, 'message me on telegram for details');
ok('flag-only rule does not hide the post', flagOnly.held_at === null && await visible(B, 'idea_comments', flagOnly.id));
ok('...but a moderator gets a flag', (await flagsFor(flagOnly.id)).some((f) => f.category === 'scam' && f.status === 'open'));

const sad = await comment(C, 'honestly I want to end my life, nothing is working');
ok('self-harm post is not hidden', sad.held_at === null && await visible(B, 'idea_comments', sad.id));
ok('self-harm post sends support resources', (await notes(C, 'safety_support')).length === 1 && /988/.test((await notes(C, 'safety_support'))[0].message));
await comment(C, "i'm suicidal tonight");
ok('support is sent at most once a day', (await notes(C, 'safety_support')).length === 1);
ok('self-harm is never a strike', (await one(`select count(*)::int n from user_strikes where user_id = $1`, [C])).n === 0);

const newbieLink = await comment(N1, 'check out https://example.com/deal');
ok('link from a brand-new account is flagged', (await flagsFor(newbieLink.id)).some((f) => f.category === 'spam'));
const oldLink = await comment(A, 'source: https://example.org/report');
ok('link from an established account is not', (await flagsFor(oldLink.id)).length === 0);

const ideaFlag = await as(A, async () => one(`insert into ideas (title, description, author_id) values ('Earn fast', 'guaranteed returns, message me on whatsapp', $1) returning id`, [A]));
ok('ideas are flagged but never hidden', (await flagsFor(ideaFlag.id)).length === 2 && await visible(B, 'ideas', ideaFlag.id));

await as(A, async () => { await db.query(`update profiles set bio = 'send me $50 in gift cards and I will fund you' where id = $1`, [A]); });
ok('profile bios are checked', (await q(`select 1 from content_flags where target_type = 'profile' and target_id = $1`, [A])).length === 1);

// B follows A, so A's messages go straight to B (not to message requests).
await db.query(`insert into follows (follower_id, following_id) values ($1, $2) on conflict do nothing`, [B, A]);
const dm = await as(A, async () => one(`insert into messages (from_id, to_id, text) values ($1, $2, $3) returning id, held_at`, [A, B, "don't tell your parents we talk"]));
ok('grooming phrase in a DM is flagged for review', (await flagsFor(dm.id)).some((f) => f.category === 'child_safety' && f.action === 'flag'));
const dmComment = await comment(A, "don't tell your parents about the surprise party");
ok('...but the same words in a public comment are not', (await flagsFor(dmComment.id)).length === 0);
const dmThreat = await as(A, async () => one(`insert into messages (from_id, to_id, text) values ($1, $2, 'we know where you live') returning id, held_at`, [A, B]));
ok('threatening DM is held', dmThreat.held_at !== null);
ok('...and the recipient does not see it', !(await visible(B, 'messages', dmThreat.id)));

const chat = await as(A, async () => one(`insert into chat_messages (idea_id, user_id, text) values ($1, $2, 'go kill yourself') returning id, held_at`, [ideaId, A]));
ok('idea chat messages are held too', chat.held_at !== null && !(await visible(B, 'chat_messages', chat.id)));

// --- 3. reports ---------------------------------------------------------------
const report = (uid, type, id, reason, details = null) => as(uid, async () =>
  db.query(`insert into reports (reporter_id, target_type, target_id, reason, details) values ($1, $2, $3, $4, $5)`, [uid, type, id, reason, details]));
const held = async (table, id) => (await one(`select held_at from ${table} where id = $1`, [id])).held_at !== null;

ok('only the recipient can report a DM', /only report messages sent to you/.test(await fails(() => report(C, 'message', dm.id, 'Harassment or bullying'))));
await report(B, 'message', dm.id, 'Child safety', 'asked me to keep secrets');
ok('the recipient can', (await one(`select count(*)::int n from reports where target_id = $1`, [dm.id])).n === 1);
ok('a child-safety report hides it at once', await held('messages', dm.id));
ok('...and alerts staff urgently', (await notes(MOD, 'safety_urgent')).length >= 1 && (await notes(ADMIN, 'safety_urgent')).length >= 1);

const meet = await comment(D, 'meet me outside after the event, we will settle this');
await report(R[0], 'idea_comment', meet.id, 'Threat of violence');
ok('one threat report does not hide a post', !(await held('idea_comments', meet.id)));
await report(R[1], 'idea_comment', meet.id, 'Threat of violence');
ok('two established reporters of a threat hide it', await held('idea_comments', meet.id));

const brigade = await comment(D, 'unpopular opinion: we should fund libraries over stadiums');
await report(N1, 'idea_comment', brigade.id, 'Threat of violence');
await report(N2, 'idea_comment', brigade.id, 'Threat of violence');
await report(N3, 'idea_comment', brigade.id, 'Hate speech');
ok('brand-new accounts cannot report a post into hiding', !(await held('idea_comments', brigade.id)));

const spammy = await comment(D, 'buy my course, link in bio');
for (let i = 0; i < 4; i++) await report(R[i], 'idea_comment', spammy.id, 'Spam');
ok('four reports of spam do not hide it', !(await held('idea_comments', spammy.id)));
await report(R[4], 'idea_comment', spammy.id, 'Spam');
ok('five established reporters hide it', await held('idea_comments', spammy.id));

const venting = await comment(E, 'rough week, everything is too much');
await report(B, 'idea_comment', venting.id, 'Self-harm or suicide concern');
ok('a self-harm report sends the author support, not a hold', !(await held('idea_comments', venting.id)) && (await notes(E, 'safety_support')).length === 1);

// --- 4. moderator decisions -----------------------------------------------------
ok('members cannot moderate', /forbidden/.test(await fails(() => as(A, () => db.query(`select moderate_content('idea_comment', $1, 'remove')`, [meet.id])))));
const own = await comment(MOD, 'a moderator comment');
await report(A, 'idea_comment', own.id, 'Spam');
ok('staff cannot moderate their own posts', /own posts/.test(await fails(() => as(MOD, () => db.query(`select moderate_content('idea_comment', $1, 'release')`, [own.id])))));

const rel = await as(MOD, async () => (await one(`select moderate_content('idea_comment', $1, 'release', null, 'none', 'banter between friends') r`, [meet.id])).r);
ok('release unhides the post', !(await held('idea_comments', meet.id)) && await visible(B, 'idea_comments', meet.id), JSON.stringify(rel));
ok('release closes the reports', (await one(`select count(*)::int n from reports where target_id = $1 and status = 'open'`, [meet.id])).n === 0);
ok('reporters hear the outcome', (await notes(R[0], 'report_update')).some((n) => /doesn't break our rules/.test(n.message)));
ok('author hears it is visible again', (await notes(D, 'safety')).some((n) => /visible again/.test(n.message)));

const rem = await as(MOD, async () => (await one(`select moderate_content('idea_comment', $1, 'remove', null, 'strike', 'repeat spam') r`, [spammy.id])).r);
ok('remove deletes the post', (await one(`select count(*)::int n from idea_comments where id = $1`, [spammy.id])).n === 0);
ok('remove picks the reported category', rem.category === 'spam' && rem.reporters_told === 5, JSON.stringify(rem));
ok('reporters are thanked', (await notes(R[4], 'report_update')).some((n) => /removed the comment/.test(n.message)));
ok('remove with a strike starts with a warning', rem.strike === 'warning');
ok('the author is told and pointed to their safety page', (await notes(D, 'safety_strike')).some((n) => /warning/.test(n.message) && n.link === '/safety'));
ok('the removal is logged with its category', (await one(`select category from moderation_actions where action = 'remove' and target_id = $1`, [spammy.id])).category === 'spam');

const remDm = await as(MOD2, async () => (await one(`select moderate_content('message', $1, 'remove', 'child_safety', 'severe', 'grooming') r`, [dm.id])).r);
ok('DMs can be removed', (await one(`select count(*)::int n from messages where id = $1`, [dm.id])).n === 0);
ok('a severe strike bans at once', remDm.strike === 'banned' && (await one(`select is_banned from profiles where id = $1`, [A])).is_banned === true);

ok('flags are closed by a decision', (await one(`select count(*)::int n from content_flags where target_id = $1 and status = 'open'`, [dm.id])).n === 0);

// --- 5. strike ladder and suspensions ----------------------------------------------
const strike = (by, uid, opts = {}) => as(by, async () => one(`select * from issue_strike($1, $2, $3, $4)`, [uid, opts.category || 'harassment', opts.reason || null, !!opts.severe]));
ok('only staff can strike', /forbidden/.test(await fails(() => strike(B, E))));
ok('you cannot strike yourself', /yourself/.test(await fails(() => strike(MOD, MOD))));
ok('moderators cannot strike staff', /only an admin/.test(await fails(() => strike(MOD, MOD2))));

ok('1st strike: warning', (await strike(MOD, F)).outcome === 'warning');
ok('...and posting still works', (await comment(F, 'still here')).held_at === null);
const s2 = await strike(MOD, F);
ok('2nd strike: 24 hours without posting', s2.outcome === 'suspended_24h');
const until = (await one(`select posting_suspended_until u from profiles where id = $1`, [F])).u;
ok('...suspension set about a day out', until && Math.abs(new Date(until) - Date.now() - 864e5) < 6e4, String(until));
ok('suspended: cannot comment', /can't post until/.test(await fails(() => comment(F, 'hello?'))));
ok('suspended: cannot comment through the app function', /can't post|banned|not allowed/i.test(await fails(() => as(F, () => db.query(`select add_idea_comment($1, 'hi')`, [ideaId])))));
ok('suspended: cannot start a discussion', !!(await fails(() => as(F, () => db.query(`insert into discussions (title, body, author_id) values ('x', 'y', $1)`, [F])))));
ok('suspended: cannot send DMs', !!(await fails(() => as(F, () => db.query(`insert into messages (from_id, to_id, text) values ($1, $2, 'hi')`, [F, B])))));
await as(F, () => db.query(`update profiles set posting_suspended_until = null where id = $1`, [F]));
ok('suspended people cannot lift it themselves', (await one(`select posting_suspended_until u from profiles where id = $1`, [F])).u !== null);
ok('3rd strike: 7 days', (await strike(MOD2, F)).outcome === 'suspended_7d');
ok('4th strike: ban', (await strike(MOD, F)).outcome === 'banned' && (await one(`select is_banned from profiles where id = $1`, [F])).is_banned);

await strike(MOD, E);
await db.query(`update user_strikes set expires_at = now() - interval '1 day' where user_id = $1`, [E]);
ok('expired strikes no longer count', (await strike(MOD, E)).outcome === 'warning');
ok('admins can strike moderators', (await strike(ADMIN, MOD2, { category: 'harassment' })).outcome === 'warning');

// --- 6. appeals -------------------------------------------------------------------
const G = C; // a clean account for appeals
await strike(MOD, G, { category: 'spam' });
const gS2 = await strike(MOD, G, { category: 'spam', reason: 'link spam' });
ok('G suspended for 24h', gS2.outcome === 'suspended_24h');
ok('appeal needs a reason', /sentence or two/.test(await fails(() => as(G, () => db.query(`select file_appeal($1, 'no')`, [gS2.id])))));
ok('cannot appeal someone else\'s strike', /unknown strike/.test(await fails(() => as(B, () => db.query(`select file_appeal($1, 'this was not spam, it was my own project')`, [gS2.id])))));
const appeal = await as(G, async () => one(`select * from file_appeal($1, 'That link was to my own open-source project, not spam.')`, [gS2.id]));
ok('appeal filed', appeal.status === 'pending');
ok('one appeal per strike', /already appealed/.test(await fails(() => as(G, () => db.query(`select file_appeal($1, 'second try at this appeal')`, [gS2.id])))));
ok('other staff are told', (await notes(MOD2, 'appeal')).length >= 1 && (await notes(MOD, 'appeal')).length === 0);
ok('the moderator who gave the strike cannot decide it', /different moderator/.test(await fails(() => as(MOD, () => db.query(`select decide_appeal($1, true)`, [appeal.id])))));
ok('members cannot decide appeals', /forbidden/.test(await fails(() => as(B, () => db.query(`select decide_appeal($1, true)`, [appeal.id])))));
const decided = await as(MOD2, async () => one(`select * from decide_appeal($1, true, 'Own project, fine to share')`, [appeal.id]));
ok('a second moderator can overturn', decided.status === 'overturned');
ok('overturn revokes the strike', (await one(`select revoked_at from user_strikes where id = $1`, [gS2.id])).revoked_at !== null);
ok('overturn lifts the suspension', (await one(`select posting_suspended_until u from profiles where id = $1`, [G])).u === null);
ok('G can post again', (await comment(G, 'thanks for the fair review')).held_at === null);
ok('G is told', (await notes(G, 'appeal')).some((n) => /granted/.test(n.message)));
ok('an appeal is decided once', /already decided/.test(await fails(() => as(ADMIN, () => db.query(`select decide_appeal($1, false)`, [appeal.id])))));

const banStrike = await one(`select id from user_strikes where user_id = $1 and outcome = 'banned'`, [A]);
const banAppeal = await as(A, async () => one(`select * from file_appeal($1, 'I was quoting a message someone sent me.')`, [banStrike.id]));
ok('banned people can still appeal', banAppeal.status === 'pending');
await as(ADMIN, () => db.query(`select decide_appeal($1, true, 'context shows a quote')`, [banAppeal.id]));
ok('overturning a ban unbans', (await one(`select is_banned, status from profiles where id = $1`, [A])).is_banned === false);

const fBan = await one(`select id from user_strikes where user_id = $1 and outcome = 'banned'`, [F]);
const fAppeal = await as(F, async () => one(`select * from file_appeal($1, 'I did nothing wrong at all here.')`, [fBan.id]));
await as(MOD2, () => db.query(`select decide_appeal($1, false, 'four separate incidents')`, [fAppeal.id]));
ok('an upheld ban stays', (await one(`select is_banned from profiles where id = $1`, [F])).is_banned === true);
ok('...and the person is told', (await notes(F, 'appeal')).some((n) => /strike stands: four separate incidents/.test(n.message)));
const old = await strike(MOD, E);
await db.query(`update user_strikes set created_at = now() - interval '40 days' where id = $1`, [old.id]);
ok('appeals close after 30 days', /30 days/.test(await fails(() => as(E, () => db.query(`select file_appeal($1, 'please look at this again')`, [old.id])))));

// --- 7. queue, transparency, rules, privacy ------------------------------------------
const queue = await as(MOD, async () => q(`select * from safety_queue(100)`));
ok('safety queue lists reported and flagged items', queue.length >= 5, String(queue.length));
ok('most serious first', queue[0].severity === Math.max(...queue.map((r) => r.severity)));
const qThreat = queue.find((r) => r.target_id === threat.id);
ok('queue shows held items with their rule', qThreat && qThreat.held && qThreat.flag_rules.includes('Direct threat to kill or hurt someone') && qThreat.preview.length > 0, JSON.stringify(qThreat));
ok('queue shows the author\'s active strikes', queue.some((r) => r.target_id === brigade.id && r.author_active_strikes === 1));
ok('members cannot read the queue', /forbidden/.test(await fails(() => as(B, () => q(`select * from safety_queue(10)`)))));
ok('the old moderation queue still works', Array.isArray(await as(MOD, () => q(`select * from moderation_queue(50)`))));

const report1 = await asAnon(() => q(`select * from transparency_report(3)`));
ok('transparency report is public', report1.length > 0);
const totals = report1.reduce((t, r) => ({ reports: t.reports + r.reports, strikes: t.strikes + r.strikes, bans: t.bans + r.bans, appeals: t.appeals + r.appeals, overturned: t.overturned + r.overturned, removals: t.removals + r.removals, auto_flags: t.auto_flags + r.auto_flags }),
  { reports: 0, strikes: 0, bans: 0, appeals: 0, overturned: 0, removals: 0, auto_flags: 0 });
ok('transparency counts add up', totals.reports >= 12 && totals.strikes >= 10 && totals.bans >= 2 && totals.appeals === 3 && totals.overturned === 2 && totals.removals === 2 && totals.auto_flags >= 10, JSON.stringify(totals));
ok('transparency report has no names or text', Object.keys(report1[0]).every((k) => ['month', 'category', 'reports', 'auto_flags', 'removals', 'strikes', 'bans', 'appeals', 'overturned'].includes(k)));

ok('members cannot read rules or flags', await as(B, async () => (await q(`select * from safety_rules`)).length === 0 && (await q(`select * from content_flags`)).length === 0));
ok('members see only their own strikes', await as(F, async () => (await q(`select distinct user_id from user_strikes`)).every((r) => r.user_id === F)));
ok('members cannot write strikes', !!(await fails(() => as(B, () => db.query(`insert into user_strikes (user_id, category, outcome) values ($1, 'spam', 'warning')`, [B])))));
ok('members cannot test text against the rules', await as(B, async () => (await q(`select * from test_safety_text('kys')`)).length === 0));
ok('moderators cannot edit rules', /admins only/.test(await fails(() => as(MOD, () => db.query(`select save_safety_rule(null, 'spam', 'x', 'foo', 'flag')`)))));
ok('admins cannot save a broken pattern', /valid regular expression/.test(await fails(() => as(ADMIN, () => db.query(`select save_safety_rule(null, 'spam', 'broken', '(unclosed', 'flag')`)))));
const newRule = await as(ADMIN, async () => one(`select * from save_safety_rule(null, 'scam', 'Fake prize', '\\mclaim\\s+your\\s+prize\\M', 'flag')`));
ok('admins can add a rule', !!newRule.id);
const prize = await comment(B, 'Claim your prize now!');
ok('new rules apply at once', (await flagsFor(prize.id)).some((f) => f.category === 'scam'));
await as(ADMIN, () => db.query(`select save_safety_rule($1, 'scam', 'Fake prize', '\\mclaim\\s+your\\s+prize\\M', 'flag', null, false, false)`, [newRule.id]));
ok('disabled rules stop matching', (await flagsFor((await comment(B, 'claim your prize again')).id)).length === 0);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
