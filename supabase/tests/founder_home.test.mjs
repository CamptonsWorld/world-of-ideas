// Checks Founder home: AI settings and the spend cap, Claude's suggestions and
// how approving them applies, the post-review work list, notes, library,
// pitch, feature switches and milestone unlocks, emergency switches, and the
// read-only lookups Claude uses. In-process Postgres (PGlite).
//   npm run test:founder-home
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
const asServer = async (fn) => {
  await db.exec(`set role service_role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', 'service_role', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.role', '', false); select set_config('request.jwt.claim.sub', '', false);`); }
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
const U = (n) => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
const ADMIN = U(1), ADMIN2 = U(2), MOD = U(3), MEMBER = U(4), NEWBIE = U(5), REPORTER = U(6), REPORTER2 = U(7);
for (const id of [ADMIN, ADMIN2, MOD, MEMBER, NEWBIE, REPORTER, REPORTER2]) {
  await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3)`,
    [id, `${id.slice(-3)}@test.dev`, JSON.stringify({ display_name: `Person ${id.slice(-3)}` })]);
}
await db.exec(`
  update profiles set role = 'admin', created_at = now() - interval '200 days' where id = '${ADMIN}';
  update profiles set role = 'admin', created_at = now() - interval '100 days' where id = '${ADMIN2}';
  update profiles set role = 'moderator', created_at = now() - interval '90 days' where id = '${MOD}';
  update profiles set created_at = now() - interval '60 days' where id in ('${MEMBER}', '${REPORTER}', '${REPORTER2}');
  update profiles set created_at = now() - interval '2 days' where id = '${NEWBIE}';
`);
const notes = async (uid, like) => Number((await one(`select count(*) n from notifications where user_id = $1 and message like $2`, [uid, like])).n);

// --- 1. AI settings and the cap ---------------------------------------------------
{
  const b = await as(ADMIN, () => one(`select founder_ai_budget() b`));
  ok('AI starts switched off with a $75 cap', b.b.enabled === false && b.b.cap_cents === 7500, JSON.stringify(b.b));
  ok('every job starts on Claude Opus 5.5', Object.values(b.b.models).every((m) => m === 'claude-opus-5-5'));
  ok('grant checks start off until the Idea Fund wave', b.b.jobs.fund_check === false && b.b.jobs.post_review === true);
  ok('members cannot read the AI budget', !!(await as(MEMBER, () => fails(() => q(`select founder_ai_budget()`)))));
  ok('members cannot change AI settings', !!(await as(MEMBER, () => fails(() => q(`select set_ai_settings('{"enabled":true}')`)))));
  ok('an unknown model is refused', !!(await as(ADMIN, () => fails(() => q(`select set_ai_settings('{"models":{"ask":"gpt-4"}}')`)))));
  const s = await as(ADMIN, () => one(`select set_ai_settings('{"enabled":true,"models":{"post_review":"claude-haiku-5-5"},"monthly_cap_cents":5000}') s`));
  ok('an admin turns AI on and changes a model and the cap', s.s.enabled && s.s.models.post_review === 'claude-haiku-5-5' && s.s.cap_cents === 5000);
  ok('the browser cannot log AI usage', !!(await as(ADMIN, () => fails(() => q(`select founder_ai_log_usage('ask','claude-opus-5-5',1,1,0,0,1)`)))));
  const r1 = await asServer(() => one(`select founder_ai_log_usage('ask','claude-opus-5-5',1000,500,0,0,3000) r`));
  ok('usage under the cap is logged', r1.r.over_cap === false && Number(r1.r.spent_cents) === 3000);
  const r2 = await asServer(() => one(`select founder_ai_log_usage('post_review','claude-haiku-5-5',1000,500,0,0,2500) r`));
  ok('crossing the cap is reported', r2.r.over_cap === true);
  ok('admins hear about the cap once', (await notes(ADMIN, '%cap%')) === 1 && (await notes(ADMIN2, '%cap%')) === 1);
  await asServer(() => q(`select founder_ai_log_usage('ask','claude-opus-5-5',1,1,0,0,1)`));
  ok('and not again the same month', (await notes(ADMIN, '%cap%')) === 1);
  const b2 = await as(ADMIN, () => one(`select founder_ai_budget() b`));
  ok('the budget shows spend by job', Number(b2.b.by_job.ask.cents) === 3001 && b2.b.by_job.post_review.calls === 1, JSON.stringify(b2.b.by_job));
  await as(ADMIN, () => q(`select set_ai_settings('{"monthly_cap_cents":7500,"models":{"post_review":"claude-opus-5-5"}}')`));
}

// --- 2. Post review work list ------------------------------------------------------
const idea = (await one(`insert into ideas (title, description, author_id, author_name) values ('Solar benches downtown', 'Benches that charge phones', $1, 'M') returning id`, [MEMBER])).id;
const seedIdea = (await one(`select id from ideas where is_seed limit 1`)).id;
const c1 = (await one(`insert into idea_comments (idea_id, user_id, author, text) values ($1, $2, 'N', 'Buy cheap followers at my site') returning id`, [idea, NEWBIE])).id;
const c2 = (await one(`insert into idea_comments (idea_id, user_id, author, text) values ($1, $2, 'N', 'Something awful') returning id`, [idea, NEWBIE])).id;
const c3 = (await one(`insert into idea_comments (idea_id, user_id, author, text) values ($1, $2, 'M', 'Rude reply') returning id`, [idea, MEMBER])).id;
await as(REPORTER, () => q(`insert into reports (reporter_id, target_type, target_id, reason) values ($1, 'idea_comment', $2, 'harassment')`, [REPORTER, c3]));
await as(REPORTER, () => q(`insert into reports (reporter_id, target_type, target_id, reason) values ($1, 'idea_comment', $2, 'child safety')`, [REPORTER, c2]));
{
  ok('the browser cannot read the work list', !!(await as(ADMIN, () => fails(() => q(`select founder_ai_review_queue(20)`)))));
  const list = (await asServer(() => one(`select founder_ai_review_queue(50) v`))).v;
  const has = (type, id) => list.find((x) => x.target_type === type && x.target_id === id);
  ok('a new real idea is on the list', !!has('idea', idea));
  ok('Example ideas are not', !has('idea', seedIdea));
  ok('a new account\'s comment is on the list', !!has('idea_comment', c1) && has('idea_comment', c1).why === 'new_account_comment');
  ok('a reported comment is on the list, with its reasons', has('idea_comment', c3)?.why === 'reported' && has('idea_comment', c3).report_reasons.includes('harassment'));
  ok('a post with a child-safety report is never sent to Claude', !has('idea_comment', c2));
  ok('reported posts come first', list[0].why === 'reported');

  const ideaItem = has('idea', idea);
  await asServer(() => q(`select founder_ai_record_review('idea', $1, $2, 'claude-opus-5-5', $3)`,
    [idea, ideaItem.hash, JSON.stringify({ verdict: 'ok', quality: 0.8, spam_risk: 0.05, confidence: 0.9, reason: 'Clear plan', summary: 'Phone-charging benches', tags: ['Solar', 'city'] })]));
  const sig = await one(`select quality, spam_risk, suggested_tags from idea_ai_signals where idea_id = $1`, [idea]);
  ok('an idea review writes the feed signals', Number(sig.quality) === 0.8 && sig.suggested_tags.includes('solar'));
  const list2 = (await asServer(() => one(`select founder_ai_review_queue(50) v`))).v;
  ok('an unchanged idea is not read twice', !list2.find((x) => x.target_id === idea));
  ok('a fine idea makes no suggestion', Number((await one(`select count(*) n from ai_suggestions`)).n) === 0);

  await asServer(() => q(`select founder_ai_record_review('idea_comment', $1, 'h1', 'claude-opus-5-5', $2)`,
    [c1, JSON.stringify({ verdict: 'hold', category: 'spam', confidence: 0.92, reason: 'Selling followers' })]));
  await asServer(() => q(`select founder_ai_record_review('idea', $1, 'h2', 'claude-opus-5-5', $2)`,
    [idea, JSON.stringify({ verdict: 'hold', category: 'scam', confidence: 0.4, reason: 'Unsure' })]));
  const sIdea = await one(`select * from ai_suggestions where target_id = $1`, [idea]);
  ok('a hold on an idea becomes a remove suggestion (ideas cannot be held)', sIdea.payload.action === 'remove' && sIdea.title === 'Remove this idea?');
  await asServer(() => q(`select founder_ai_record_review('idea_comment', $1, 'h3', 'claude-opus-5-5', $2)`,
    [c3, JSON.stringify({ verdict: 'remove', category: 'child_safety', confidence: 0.7, reason: 'Possible risk to a child' })]));
  const sEsc = await one(`select * from ai_suggestions where target_id = $1`, [c3]);
  ok('a child-safety read becomes an escalation, not a verdict', sEsc.payload.action === 'escalate');
  ok('and staff are told right away', (await notes(MOD, '%child-safety check%')) === 1 && (await notes(ADMIN, '%child-safety check%')) === 1);
  await asServer(() => q(`select founder_ai_record_review('idea_comment', $1, 'h1b', 'claude-opus-5-5', $2)`,
    [c1, JSON.stringify({ verdict: 'hold', category: 'spam', confidence: 0.95, reason: 'Selling followers, again' })]));
  const sC1 = await one(`select payload from ai_suggestions where target_id = $1`, [c1]);
  ok('a suggestion carries the excerpt, the author and the idea to open',
    /cheap followers/.test(sC1.payload.excerpt) && sC1.payload.author === 'N' && sC1.payload.idea_id === idea, JSON.stringify(sC1.payload));
  ok('a second read refreshes the pending suggestion instead of adding one',
    Number((await one(`select count(*) n from ai_suggestions where target_id = $1`, [c1])).n) === 1);
}

// --- 3. Approving suggestions --------------------------------------------------------
{
  const sHold = await one(`select id from ai_suggestions where target_id = $1`, [c1]);
  ok('members cannot see suggestions', (await as(MEMBER, () => q(`select * from ai_suggestions`))).length === 0);
  ok('moderators see post suggestions', (await as(MOD, () => q(`select * from ai_suggestions where kind = 'post_review'`))).length === 3);
  ok('members cannot decide one', !!(await as(MEMBER, () => fails(() => q(`select decide_ai_suggestion($1, true)`, [sHold.id])))));
  await as(MOD, () => q(`select decide_ai_suggestion($1, true, 'Clear spam')`, [sHold.id]));
  ok('approving a hold holds the comment', (await one(`select held_at is not null h from idea_comments where id = $1`, [c1])).h);
  ok('and marks the suggestion applied', (await one(`select status from ai_suggestions where id = $1`, [sHold.id])).status === 'applied');
  ok('a decided suggestion cannot be decided again', !!(await as(MOD, () => fails(() => q(`select decide_ai_suggestion($1, false)`, [sHold.id])))));

  // A pending suggestion on a post that later gets a child-safety report cannot be applied.
  const c4 = (await one(`insert into idea_comments (idea_id, user_id, author, text) values ($1, $2, 'N', 'odd') returning id`, [idea, NEWBIE])).id;
  await asServer(() => q(`select founder_ai_record_review('idea_comment', $1, 'h4', 'claude-opus-5-5', $2)`,
    [c4, JSON.stringify({ verdict: 'remove', category: 'spam', confidence: 0.6, reason: 'Looks like spam' })]));
  await as(REPORTER2, () => q(`insert into reports (reporter_id, target_type, target_id, reason) values ($1, 'idea_comment', $2, 'child safety')`, [REPORTER2, c4]));
  const s4 = await one(`select id from ai_suggestions where target_id = $1`, [c4]);
  const err = await as(MOD, () => fails(() => q(`select decide_ai_suggestion($1, true)`, [s4.id])));
  ok('approval is refused once a child-safety report is open', /Safety Queue/.test(err || ''), err);
  ok('so the comment is still there', !!(await one(`select id from idea_comments where id = $1`, [c4])));

  const sIdea = await one(`select id from ai_suggestions where target_id = $1`, [idea]);
  await as(MOD, () => q(`select decide_ai_suggestion($1, false, 'It is fine')`, [sIdea.id]));
  ok('dismissing leaves the idea up', !!(await one(`select id from ideas where id = $1`, [idea])));
  ok('and records who dismissed it', (await one(`select status, decided_by from ai_suggestions where id = $1`, [sIdea.id])).decided_by === MOD);

  // Change before approving: the moderator picks remove instead of hold.
  const c5 = (await one(`insert into idea_comments (idea_id, user_id, author, text) values ($1, $2, 'N', 'spam spam') returning id`, [idea, NEWBIE])).id;
  await asServer(() => q(`select founder_ai_record_review('idea_comment', $1, 'h5', 'claude-opus-5-5', $2)`,
    [c5, JSON.stringify({ verdict: 'hold', category: 'spam', confidence: 0.8, reason: 'Spam' })]));
  const s5 = await one(`select id from ai_suggestions where target_id = $1`, [c5]);
  await as(MOD, () => q(`select decide_ai_suggestion($1, true, 'Remove instead', '{"action":"remove"}')`, [s5.id]));
  ok('"Change" lets a person pick a different action', !(await one(`select id from idea_comments where id = $1`, [c5])));

  // Feed weights: admins only.
  await asServer(() => q(`select founder_ai_suggest('feed_weight', 'weight', 'comments', 'Weigh comments more', 'Real discussion is rising', '{"value":3}', 0.6, 'claude-opus-5-5')`));
  const sw = await one(`select * from ai_suggestions where kind = 'feed_weight'`);
  ok('a weight suggestion records the current value', Number(sw.payload.current) === 2 && Number(sw.payload.value) === 3);
  ok('moderators do not see weight suggestions', (await as(MOD, () => q(`select * from ai_suggestions where kind = 'feed_weight'`))).length === 0);
  ok('moderators cannot approve them', !!(await as(MOD, () => fails(() => q(`select decide_ai_suggestion($1, true)`, [sw.id])))));
  await as(ADMIN, () => q(`select decide_ai_suggestion($1, true)`, [sw.id]));
  ok('an admin approval changes the weight', Number((await one(`select value from feed_ranking_weights where key = 'comments'`)).value) === 3);
  ok('an unknown weight is refused', !!(await asServer(() => fails(() => q(`select founder_ai_suggest('feed_weight','weight','nope','x','y','{}',0.5,'m')`)))));

  await asServer(() => q(`select founder_ai_suggest('fund_check', 'grant', '7', 'Grant 7 is missing a budget line', 'Ask for quotes', '{"checks":[]}', 0.7, 'claude-opus-5-5')`));
  const sf = await one(`select id from ai_suggestions where kind = 'fund_check'`);
  await as(ADMIN, () => q(`select decide_ai_suggestion($1, true)`, [sf.id]));
  ok('approving a fund check only records it', (await one(`select status from ai_suggestions where id = $1`, [sf.id])).status === 'applied');
}

// --- 4. Lookups -----------------------------------------------------------------------
{
  ok('members cannot use lookups', !!(await as(MEMBER, () => fails(() => q(`select founder_ai_lookup('overview')`)))));
  const ov = (await as(ADMIN, () => one(`select founder_ai_lookup('overview') v`))).v;
  ok('overview has members, AI spend and the next milestone', typeof ov.members === 'number' && ov.ai && ov.next_milestone?.key === 'm0', JSON.stringify(ov).slice(0, 200));
  const inbox = (await as(ADMIN, () => one(`select founder_ai_lookup('inbox', '{"limit":10}') v`))).v;
  ok('inbox lookup returns Founder inbox items', Array.isArray(inbox));
  const inboxServer = (await asServer(() => one(`select founder_ai_lookup('inbox') v`))).v;
  ok('the server can read the inbox for scheduled jobs', Array.isArray(inboxServer));
  const id1 = (await as(ADMIN, () => one(`select founder_ai_lookup('idea', $1) v`, [JSON.stringify({ id: idea })]))).v;
  ok('idea lookup includes the AI read', id1.title === 'Solar benches downtown' && id1.ai?.quality !== undefined);
  const s = (await as(ADMIN, () => one(`select founder_ai_lookup('search_ideas', '{"query":"solar"}') v`))).v;
  ok('idea search finds by words', s.some((x) => x.id === idea));
  const w = (await as(ADMIN, () => one(`select founder_ai_lookup('feed_weights') v`))).v;
  ok('feed weights lookup lists every weight', w.length >= 10);
  const f = (await as(ADMIN, () => one(`select founder_ai_lookup('fund') v`))).v;
  ok('fund lookup returns the fund totals and open grants (or says it is not installed)',
    f.available === false || Array.isArray(f.open_grants), JSON.stringify(f).slice(0, 200));
  ok('an unknown lookup is refused', !!(await as(ADMIN, () => fails(() => q(`select founder_ai_lookup('drop_tables')`)))));
  const l = (await as(ADMIN, () => one(`select founder_ai_lookup('library') v`))).v;
  ok('library lookup lists the docs', l.some((x) => x.title === 'Terms of Service'));
}

// --- 5. Notes, library, pitch ---------------------------------------------------------
{
  await as(ADMIN, () => q(`insert into founder_notes (body, tags) values ('Merch: tote bags with the globe', '{brand}')`));
  await as(ADMIN, () => q(`insert into founder_notes (body, tags, pinned) values ('Ask a lawyer about DUNA', '{legal}', true)`));
  ok('notes are private to their writer', (await as(ADMIN2, () => q(`select * from founder_notes`))).length === 0);
  ok('members cannot start notes', !!(await as(MEMBER, () => fails(() => q(`insert into founder_notes (body) values ('x')`)))));
  ok('the writer sees their notes', (await as(ADMIN, () => q(`select * from founder_notes`))).length === 2);
  const found = (await as(ADMIN, () => one(`select founder_ai_lookup('notes', '{"query":"merch"}') v`))).v;
  ok('Claude can search the asking admin\'s notes', found.length === 1 && found[0].tags.includes('brand'));
  const other = (await as(ADMIN2, () => one(`select founder_ai_lookup('notes') v`))).v;
  ok('but not someone else\'s', other.length === 0);
  const serverNotes = (await asServer(() => one(`select founder_ai_lookup('notes') v`))).v;
  ok('scheduled jobs see the longest-serving admin\'s notes only', serverNotes.length === 2);
  await as(ADMIN, () => q(`update founder_notes set done = true where body like 'Merch%'`));
  ok('a note can be marked done', (await as(ADMIN, () => one(`select count(*) n from founder_notes where done`))).n == 1);

  ok('members cannot read the library', (await as(MEMBER, () => q(`select * from founder_library`))).length === 0);
  ok('the library starts with the legal and brand docs', (await as(ADMIN, () => q(`select * from founder_library`))).length >= 8);
  ok('library links must be https', !!(await as(ADMIN, () => fails(() => q(`insert into founder_library (section, title, url) values ('legal', 'x', 'javascript:alert(1)')`)))));
  await as(ADMIN, () => q(`update founder_library set status = 'lawyer_review' where title = 'Terms of Service'`));
  ok('an admin can move a doc to lawyer review', (await one(`select status from founder_library where title = 'Terms of Service'`)).status === 'lawyer_review');

  ok('members cannot read the pitch', (await as(MEMBER, () => q(`select * from site_pitch`))).length === 0);
  await as(ADMIN, () => q(`update site_pitch set body = 'Ideas into action, together.' where key = 'one_line'`));
  ok('an admin edits the one-line pitch', (await one(`select body from site_pitch where key = 'one_line'`)).body === 'Ideas into action, together.');
  ok('members cannot edit it', (await as(MEMBER, () => q(`update site_pitch set body = 'x' where key = 'one_line' returning key`))).length === 0);
}

// --- 6. Feature switches and milestones ----------------------------------------------
{
  const anonFlags = await asAnon(() => q(`select key, state from feature_flags`));
  ok('anyone can read the switches', anonFlags.length >= 9 && anonFlags.length === (await one(`select count(*)::int n from feature_flags`)).n);
  ok('an unknown feature counts as on', (await asAnon(() => one(`select woi_feature_on('ideas') v`))).v === true);
  ok('a switched-off feature is off for members', (await as(MEMBER, () => one(`select woi_feature_on('volunteer_days') v`))).v === false);
  await as(ADMIN, () => q(`select set_feature('missions_globe', 'staff')`));
  ok('staff-only shows to moderators', (await as(MOD, () => one(`select woi_feature_on('missions_globe') v`))).v === true);
  ok('and not to members', (await as(MEMBER, () => one(`select woi_feature_on('missions_globe') v`))).v === false);
  ok('members cannot flip switches', !!(await as(MEMBER, () => fails(() => q(`select set_feature('idea_fund', 'on')`)))));
  await as(ADMIN, () => q(`select set_feature('missions_globe', 'off')`));

  const count = async () => (await as(ADMIN, () => one(`select woi_real_member_count() n`))).n;
  const before = await count();
  await db.exec(`insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000299', 'unverified@test.dev')`);
  ok('unverified emails do not count as members', (await count()) === before);
  ok('Example accounts do not count', before === 7, `got ${before}`);

  // 250 verified members reach m0 (50, a gate) and m1 (250, an unlock step).
  await db.exec(`insert into auth.users (id, email, email_confirmed_at)
                 select gen_random_uuid(), 'm' || g || '@test.dev', now() from generate_series(1, 250) g`);
  ok('250 new members are counted', (await count()) === 257);
  await as(ADMIN, () => q(`select set_feature('volunteer_days', null, true)`));   // ready before the milestone
  await asServer(() => q(`select run_launch_unlocks()`));
  const fl = Object.fromEntries((await q(`select key, state from feature_flags`)).map((r) => [r.key, r.state]));
  ok('a ready feature turns on when its milestone is reached', fl.volunteer_days === 'on');
  ok('a feature not marked ready stays off', fl.spread_score === 'off' && fl.missions_globe === 'off');
  ok('admins hear what turned on', (await notes(ADMIN, 'Founding members:%Volunteer days%')) === 1);
  await as(ADMIN, () => q(`select set_feature('missions_globe', null, true)`));
  ok('marking a feature ready later applies its reached unlock', (await one(`select state from feature_flags where key = 'missions_globe'`)).state === 'staff');
  await as(ADMIN, () => q(`select set_feature('volunteer_days', 'off')`));
  await asServer(() => q(`select run_launch_unlocks()`));
  ok('a feature switched back off by hand stays off', (await one(`select state from feature_flags where key = 'volunteer_days'`)).state === 'off');
  await as(ADMIN, () => q(`select set_feature('spread_score', 'staff')`));
  await as(ADMIN, () => q(`select set_feature('spread_score', null, true)`));
  ok('a state set by hand wins over a waiting unlock', (await one(`select state from feature_flags where key = 'spread_score'`)).state === 'staff');

  // A gate needs its tick as well as the member count.
  await db.exec(`update launch_milestones set member_target = 200 where key = 'm2'`);
  await as(ADMIN, () => q(`select set_feature('club_spaces', null, true)`));
  await asServer(() => q(`select run_launch_unlocks()`));
  ok('a gate milestone waits for "gate met"', (await one(`select state from feature_flags where key = 'club_spaces'`)).state === 'off');
  ok('members cannot tick a gate', !!(await as(MEMBER, () => fails(() => q(`select set_milestone_gate('m2', true)`)))));
  await as(ADMIN, () => q(`select set_milestone_gate('m2', true)`));
  const fl2 = Object.fromEntries((await q(`select key, state from feature_flags`)).map((r) => [r.key, r.state]));
  ok('ticking the gate applies its unlocks', fl2.club_spaces === 'on' && fl2.missions_globe === 'on', JSON.stringify(fl2));
  const lo = await as(ADMIN, () => one(`select launch_overview() v`));
  ok('the launch overview shows members, milestones and features', lo.v.members.real === 257 && lo.v.milestones.length === 5 && lo.v.features.length >= 9);
  ok('it shows which unlocks were applied', lo.v.milestones.find((m) => m.key === 'm1').unlocks.find((u) => u.feature === 'volunteer_days').applied === true);
  ok('it counts Example posts near the top of the feed', lo.v.example_share.of > 0);
  ok('members cannot read the launch overview', !!(await as(MEMBER, () => fails(() => q(`select launch_overview()`)))));
}

// --- 7. Campaign board ------------------------------------------------------------------
{
  await as(ADMIN, () => q(`insert into launch_campaign_items (title, channel, status, phase, share_code) values ('Founding builders thread', 'X', 'drafting', 0, 'camptonx1')`));
  ok('members cannot read the campaign board', (await as(MEMBER, () => q(`select * from launch_campaign_items`))).length === 0);
  ok('bad links are refused', !!(await as(ADMIN, () => fails(() => q(`insert into launch_campaign_items (title, link) values ('x', 'http://insecure.example')`)))));
  const lo = await as(ADMIN, () => one(`select launch_overview() v`));
  ok('campaign items show sign-ups by share code', lo.v.campaign[0].signups === 0);
  if ((await one(`select to_regclass('public.share_arrivals') is not null t`)).t) {
    await q(`insert into share_codes (user_id, code) values ($1, 'camptonx1') on conflict (user_id) do update set code = excluded.code`, [ADMIN]);
    await q(`insert into share_arrivals (sharer_id, visitor_id, kind, target_id, new_member) values ($1, $2, 'idea', $3, true)`, [ADMIN, NEWBIE, idea]);
    const lo2 = await as(ADMIN, () => one(`select launch_overview() v`));
    ok('a new member who came through the code is counted', lo2.v.campaign[0].signups === 1, JSON.stringify(lo2.v.campaign[0]));
  }
}

// --- 8. Emergency switches and the banner ----------------------------------------------
{
  ok('anyone can read the site controls', (await asAnon(() => q(`select * from site_controls`))).length === 1);
  ok('members cannot change them', !!(await as(MEMBER, () => fails(() => q(`select set_site_controls('{"posting_paused":true}')`)))));
  await as(ADMIN, () => q(`select set_site_controls('{"posting_paused":true,"banner_text":"Back in 10 minutes","banner_tone":"warning"}')`));
  const err = await as(MEMBER, () => fails(() => q(`insert into ideas (title, author_id) values ('Paused?', $1)`, [MEMBER])));
  ok('posting paused stops a member\'s new idea', /paused/.test(err || ''), err);
  ok('staff can still post', !(await as(MOD, () => fails(() => q(`insert into ideas (title, author_id) values ('Staff note', $1)`, [MOD])))));
  ok('members can still vote while posting is paused', !(await as(MEMBER, () => fails(() => q(`insert into idea_votes (idea_id, user_id) values ($1, $2)`, [idea, MEMBER])))));
  await as(ADMIN, () => q(`select set_site_controls('{"posting_paused":false,"read_only":true}')`));
  const err2 = await as(REPORTER, () => fails(() => q(`insert into idea_votes (idea_id, user_id) values ($1, $2)`, [idea, REPORTER])));
  ok('read-only stops votes too', /read-only/.test(err2 || ''), err2);
  await as(ADMIN, () => q(`select set_site_controls('{"read_only":false,"signups_paused":true}')`));
  const err3 = await fails(() => db.exec(`insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000298', 'late@test.dev')`));
  ok('paused sign-ups stop new accounts', /Sign-ups are paused/.test(err3 || ''), err3);
  await as(ADMIN, () => q(`select set_site_controls('{"signups_paused":false,"banner_text":""}')`));
  const c = await one(`select * from site_controls`);
  ok('an empty banner clears it', c.banner_text === null);
  ok('every switch change is logged', Number((await one(`select count(*) n from site_control_log`)).n) === 4);
}

// --- 9. Snapshot, digests and questions -----------------------------------------------
{
  await asServer(() => q(`select founder_ai_save_digest('morning', current_date, 'Quiet night: 2 holds, 1 new idea', 'Longer text', 'claude-opus-5-5')`));
  await asServer(() => q(`select founder_ai_save_digest('morning', current_date, 'Quiet night, updated', 'Longer text', 'claude-opus-5-5')`));
  const snap = (await as(ADMIN, () => one(`select founder_home_snapshot() v`))).v;
  ok('the snapshot carries the latest morning summary', snap.morning?.headline === 'Quiet night, updated');
  ok('and counts pending suggestions and open notes', snap.ai.pending >= 1 && snap.notes_open === 1, JSON.stringify({ p: snap.ai.pending, n: snap.notes_open }));
  ok('members cannot read the snapshot', !!(await as(MEMBER, () => fails(() => q(`select founder_home_snapshot()`)))));
  await asServer(() => q(`select founder_ai_save_question($1, 'How many sign-ups today?', '3 so far.', '{members}', 'claude-opus-5-5', 9.5)`, [ADMIN]));
  ok('the asker sees their own questions', (await as(ADMIN, () => q(`select * from ai_questions`))).length === 1);
  ok('other admins do not', (await as(ADMIN2, () => q(`select * from ai_questions`))).length === 0);
  ok('the browser cannot write digests', !!(await as(ADMIN, () => fails(() => q(`select founder_ai_save_digest('morning', current_date, 'x', 'y', 'z')`)))));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
