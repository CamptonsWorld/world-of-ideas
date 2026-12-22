// Checks the exec board (AI leadership team) and cause campaigns: who can see
// and do what, recommendations and how approving them applies, the room and
// mentions, the scorecard, the money plan rules, rule checks without AI, the
// AI server calls, cause agents, forks, tallies, confirms, flags and the
// launch simulation. In-process Postgres (PGlite).
//   npm run test:exec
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
const fails = async (fn) => { try { await fn(); return false; } catch (e) { return e.message || 'failed'; } };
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
await db.exec(fs.readFileSync(`${dir}/seed_causes.sql`, 'utf8'));
await db.exec(`update rate_limits set max_count = 100000`);
console.log(`applied ${migrations.length} migrations, the seed and seed_causes.sql`);

const U = (n) => `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`;
const ADMIN = U(1), MOD = U(2), MEMBER = U(3), FRIEND = U(4), NEWBIE = U(5), OTHER = U(6);
for (const id of [ADMIN, MOD, MEMBER, FRIEND, NEWBIE, OTHER]) {
  await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3)`,
    [id, `${id.slice(-3)}@test.dev`, JSON.stringify({ display_name: `Person ${id.slice(-3)}` })]);
}
await db.exec(`
  update profiles set role = 'admin', created_at = now() - interval '200 days' where id = '${ADMIN}';
  update profiles set role = 'moderator', created_at = now() - interval '90 days' where id = '${MOD}';
  update profiles set created_at = now() - interval '60 days' where id in ('${MEMBER}', '${FRIEND}', '${OTHER}');
  update profiles set created_at = now() - interval '1 hour' where id = '${NEWBIE}';
`);

// --- 1. Seats and access ---------------------------------------------------------
{
  const seats = await q(`select key, enabled from exec_seats order by sort`);
  ok('eight seats, including finance and legal', seats.length === 8 && seats.some((s) => s.key === 'cfo'));
  ok('members cannot read the board', (await as(MEMBER, () => q(`select * from exec_recs`))).length === 0
     && !!(await as(MEMBER, () => fails(() => q(`select exec_overview()`)))));
  ok('moderators cannot read the board either', !!(await as(MOD, () => fails(() => q(`select exec_overview()`)))));
  ok('anon cannot read seats', await asAnon(async () => { try { return (await q(`select * from exec_seats`)).length === 0; } catch { return true; } }));
  const o = (await as(ADMIN, () => one(`select exec_overview() o`))).o;
  ok('the overview shows seats, scorecard and money', o.seats.length === 8 && Array.isArray(o.scorecard) && o.money.budget_cents === 0);
  ok('the Chief of Staff cannot be switched off', !!(await as(ADMIN, () => fails(() => q(`select set_exec_seat('chief_of_staff', '{"enabled":false}')`)))));
  await as(ADMIN, () => q(`select set_exec_seat('impact', '{"mandate":"Watch causes and real tallies closely, every day."}')`));
  ok('an admin edits a seat mandate', (await one(`select mandate from exec_seats where key = 'impact'`)).mandate.startsWith('Watch causes'));
  ok('the browser cannot write recommendations directly', !!(await as(ADMIN, () => fails(() => q(`insert into exec_recs (seat_key, kind, title) values ('cto', 'fix', 'x y z')`)))));
}

// --- 2. AI jobs are registered under the cap ----------------------------------------
{
  const b = (await as(ADMIN, () => one(`select founder_ai_budget() b`))).b;
  ok('exec jobs start on Opus 5.5', b.models.exec_meeting === 'claude-opus-5-5' && b.models.exec_reply === 'claude-opus-5-5');
  ok('cause agents start switched off', b.jobs.cause_agent === false && b.jobs.exec_meeting === true);
  await as(ADMIN, () => q(`select set_ai_settings('{"jobs":{"exec_reply":false}}')`));
  ok('an admin can switch an exec job off', (await one(`select jobs->>'exec_reply' j from ai_settings`)).j === 'false');
  await as(ADMIN, () => q(`select set_ai_settings('{"jobs":{"exec_reply":true}}')`));
  await asServer(() => q(`select founder_ai_log_usage('exec_meeting','claude-opus-5-5',100,100,0,0,1)`));
  ok('exec usage can be logged', Number((await one(`select count(*) n from ai_usage where job = 'exec_meeting'`)).n) === 1);
}

// --- 3. The morning meeting (server) and recommendations ------------------------------
{
  ok('the browser cannot read the AI context', !!(await as(ADMIN, () => fails(() => q(`select exec_ai_context()`)))));
  const ctx = (await asServer(() => one(`select exec_ai_context() c`))).c;
  ok('the AI context has the day, seats, scorecard, money and member voice',
     ctx.today && ctx.seats.length === 8 && Array.isArray(ctx.scorecard) && ctx.money && ctx.member_voice && ctx.causes);
  ok('the browser cannot save a meeting', !!(await as(ADMIN, () => fails(() => q(`select exec_ai_save_meeting('[]','[]','[]',null,'m')`)))));
  const briefs = [{ seat: 'cto', light: 'amber', headline: 'Two checks failed overnight', body: 'Backup check and push queue.' },
    { seat: 'nobody', light: 'red', headline: 'ignored', body: '' }];
  const recs = [
    { seat: 'cmo', kind: 'post', title: 'Spotlight the first real idea', body: 'A short founder post.', priority: 1, effort: 'small', payload: { channel: 'X', text: 'Meet the first idea built here.' } },
    { seat: 'cto', kind: 'fix', title: 'Fix the push queue retry', body: 'Retries stop after one try.', priority: 2, effort: 'medium', payload: {} },
    { seat: 'community', kind: 'feedback', title: 'Answer the question about forks', body: '', priority: 3, effort: 'small', payload: {} },
    { seat: 'cto', kind: 'hack', title: 'Bad kind is dropped', body: '', priority: 1, effort: 'small', payload: {} },
  ];
  const spend = [{ title: 'Company filing fee', why: 'Form the company.', vendor: 'State', amount_cents: 5000, cadence: 'once',
    category: 'setup', payback: 'Needed to open a business account and take sponsor money later.', payback_months: 12, needs_pro: 'accountant' }];
  const ceo = { light: 'amber', headline: 'Three things need you today\nApprove the spotlight post', body: '1. ...' };
  const saved = (await asServer(() => one(`select exec_ai_save_meeting($1, $2, $3, $4, 'claude-opus-5-5') s`,
    [JSON.stringify(briefs), JSON.stringify(recs), JSON.stringify(spend), JSON.stringify(ceo)]))).s;
  ok('a meeting saves briefs, recommendations and spend asks', saved.briefs === 1 && saved.recs === 3 && saved.spend === 1, JSON.stringify(saved));
  ok('the CEO brief is the Chief of Staff brief', (await one(`select headline from exec_briefs where seat_key = 'chief_of_staff'`)).headline.startsWith('Three things'));
  ok('the meeting opens a forum topic', Number((await one(`select count(*) n from exec_topics where channel_slug = 'board-meetings'`)).n) === 1);
  ok('admins are told the brief is ready', Number((await one(`select count(*) n from notifications where user_id = $1 and type = 'exec'`, [ADMIN])).n) === 1);
  await asServer(() => q(`select exec_ai_save_meeting('[]', $1, '[]', null, 'm')`, [JSON.stringify(recs.slice(0, 1))]));
  ok('a repeat recommendation refreshes instead of duplicating', Number((await one(`select count(*) n from exec_recs where title = 'Spotlight the first real idea'`)).n) === 1);

  const post = await one(`select id from exec_recs where kind = 'post'`);
  ok('members cannot decide recommendations', !!(await as(MEMBER, () => fails(() => q(`select decide_exec_rec($1, 'approve')`, [post.id])))));
  const r = await as(ADMIN, () => one(`select * from decide_exec_rec($1, 'approve', 'Good one')`, [post.id]));
  ok('approving a post makes a Marketing draft', r.status === 'approved' && r.payload.campaign_item_id);
  const item = await one(`select status, notes from launch_campaign_items where id = $1`, [r.payload.campaign_item_id]);
  ok('the draft is a draft, not posted', item.status === 'drafting' && item.notes.includes('Meet the first idea'));
  ok('the decision is written to the decision log', Number((await one(`select count(*) n from exec_messages where channel_slug = 'decisions' and kind = 'decision'`)).n) >= 1);
  ok('the same item cannot be approved twice', !!(await as(ADMIN, () => fails(() => q(`select decide_exec_rec($1, 'approve')`, [post.id])))));

  const fix = await one(`select id from exec_recs where kind = 'fix'`);
  await as(ADMIN, () => q(`select decide_exec_rec($1, 'approve')`, [fix.id]));
  await as(ADMIN, () => q(`select decide_exec_rec($1, 'start', null, '{"owner":"Build team"}')`, [fix.id]));
  const done = await as(ADMIN, () => one(`select * from decide_exec_rec($1, 'done')`, [fix.id]));
  ok('a fix goes approved, in progress, done', done.status === 'done' && done.owner === 'Build team' && done.done_at);
  const fb = await one(`select id from exec_recs where kind = 'feedback'`);
  await as(ADMIN, () => q(`select decide_exec_rec($1, 'dismiss', 'Not now')`, [fb.id]));
  await asServer(() => q(`select exec_ai_save_meeting('[]', $1, '[]', null, 'm')`, [JSON.stringify(recs.slice(2, 3))]));
  ok('a dismissed idea is not suggested again for 30 days', Number((await one(`select count(*) n from exec_recs where title = 'Answer the question about forks'`)).n) === 1);
  const mine = await as(ADMIN, () => one(`select * from add_exec_rec('coo', 'ops', 'Book the first volunteer day', 'Pick a park.', 1)`));
  ok('the founder adds a to-do by hand', mine.status === 'approved' && mine.source === 'person');
  const sn = await as(ADMIN, () => one(`select * from decide_exec_rec($1, 'snooze', null, null, 2)`, [mine.id]));
  ok('snoozing sets a wake-up day', sn.status === 'snoozed' && sn.snooze_until);
  await db.exec(`update exec_recs set snooze_until = current_date - 1 where id = '${mine.id}'`);
  await as(ADMIN, () => q(`select run_exec_rules()`));
  ok('snoozed items come back on their day', (await one(`select status from exec_recs where id = $1`, [mine.id])).status === 'proposed');
}

// --- 4. The room: chat, forum, mentions and AI replies ---------------------------------
{
  ok('members cannot post in the room', !!(await as(MEMBER, () => fails(() => q(`select exec_post_message('general', 'hi')`)))));
  const m = await as(ADMIN, () => one(`select * from exec_post_message('general', 'Morning! @cto how is the site, and @CMO what should we post?')`));
  ok('mentions are found by key or short name', m.mentions.includes('cto') && m.mentions.includes('cmo'), JSON.stringify(m.mentions));
  ok('each mention waits for its seat', Number((await one(`select count(*) n from exec_ai_queue where message_id = $1`, [m.id])).n) === 2);
  ok('nobody writes into the decision log by hand', !!(await as(ADMIN, () => fails(() => q(`select exec_post_message('decisions', 'hi')`)))));
  ok('forum posts need a topic', !!(await as(ADMIN, () => fails(() => q(`select exec_post_message('strategy', 'hi')`)))));
  const t = await as(ADMIN, () => one(`select * from exec_start_topic('strategy', 'Should we launch on Earth Day?', 'Thoughts @board')`));
  ok('a forum topic starts with its first post', t.posts === 1);
  ok('@board reaches the Chief of Staff', Number((await one(`select count(*) n from exec_ai_queue where seat_key = 'chief_of_staff'`)).n) === 1);
  const taken = (await asServer(() => one(`select exec_ai_queue_take(10) t`))).t;
  ok('the server takes waiting mentions with their thread', taken.length === 3 && taken.every((x) => x.mandate && Array.isArray(x.thread ?? [])));
  ok('taking twice does not hand out the same mention', (await asServer(() => one(`select exec_ai_queue_take(10) t`))).t.length === 0);
  const cto = taken.find((x) => x.seat === 'cto');
  await asServer(() => q(`select exec_ai_reply($1, 'All green except the push queue.', $2, 'claude-opus-5-5')`,
    [cto.queue_id, JSON.stringify([{ kind: 'fix', title: 'Retry the push queue twice', body: '', priority: 2 }])]));
  const thread = (await as(ADMIN, () => one(`select exec_read('general') r`))).r;
  const reply = thread.find((x) => x.seat_key === 'cto');
  ok('the AI reply shows in the room, labeled AI, as a reply', reply && reply.is_ai && reply.reply_to === m.id);
  ok('a reply can file a recommendation that waits', (await one(`select status from exec_recs where title = 'Retry the push queue twice'`)).status === 'proposed');
  const topicRead = (await as(ADMIN, () => one(`select exec_read('strategy', $1) r`, [t.id]))).r;
  ok('a topic reads back its posts', topicRead.length === 1);
  await as(ADMIN, () => q(`select exec_set_topic($1, true, null)`, [t.id]));
  ok('topics list pinned first', (await as(ADMIN, () => one(`select exec_topics_list('strategy') l`))).l[0].pinned === true);
  ok('channels overview lists every channel', (await as(ADMIN, () => one(`select exec_channels_overview() c`))).c.length === 11);
  ok('you can only hide your own messages', !!(await as(ADMIN, () => fails(() => q(`select exec_delete_message($1)`, [reply.id])))));
  const feed = (await as(ADMIN, () => one(`select exec_feed(100) f`))).f;
  ok('the feed mixes briefs, recommendations, chat, forum, decisions and spend',
     ['brief', 'rec', 'chat', 'forum', 'decision', 'spend'].every((k) => feed.some((f) => f.kind === k)), JSON.stringify([...new Set(feed.map((f) => f.kind))]));
  await as(ADMIN, () => q(`select set_exec_settings('{"ai_replies":false}')`));
  await as(ADMIN, () => q(`select exec_post_message('general', '@cto quiet now?')`));
  ok('with AI replies off, mentions are not queued', Number((await one(`select count(*) n from exec_ai_queue where status = 'waiting'`)).n) === 0);
}

// --- 5. Money plan ----------------------------------------------------------------------
{
  const ask = await one(`select id from exec_spend where title = 'Company filing fee'`);
  ok('a spend cannot be approved before a budget is set', !!(await as(ADMIN, () => fails(() => q(`select decide_exec_spend($1, 'approve')`, [ask.id])))));
  await as(ADMIN, () => q(`select set_exec_settings('{"budget_cents":20000,"single_cap_cents":8000}')`));
  const a = await as(ADMIN, () => one(`select * from decide_exec_spend($1, 'approve')`, [ask.id]));
  ok('within budget with a payback plan, it is approved', a.status === 'approved');
  const big = await as(ADMIN, () => one(`select * from add_exec_spend('{"title":"Year of design software","amount_cents":1200,"cadence":"monthly","category":"software","payback":"Makes share cards that bring sign-ups.","payback_months":6}')`));
  const over = await as(ADMIN, () => fails(() => q(`select decide_exec_spend($1, 'approve')`, [big.id])));
  ok('a monthly cost counts its first year against the budget and the single limit', !!over, over);
  const ok2 = await as(ADMIN, () => one(`select * from decide_exec_spend($1, 'approve', 'Worth it for launch art')`, [big.id]));
  ok('over the single limit, a written reason approves it', ok2.status === 'approved');
  const noPay = await as(ADMIN, () => one(`select * from add_exec_spend('{"title":"Stickers","amount_cents":1000,"category":"marketing"}')`));
  ok('no payback plan, no yes', !!(await as(ADMIN, () => fails(() => q(`select decide_exec_spend($1, 'approve')`, [noPay.id])))));
  const tooMuch = await as(ADMIN, () => one(`select * from add_exec_spend('{"title":"Booth at a fair","amount_cents":9000,"category":"events","payback":"Sign-ups at the fair, 100 expected.","payback_months":3}')`));
  const msg = await as(ADMIN, () => fails(() => q(`select decide_exec_spend($1, 'approve', 'big day')`, [tooMuch.id])));
  ok('over the remaining budget is refused with the gap', !!msg && msg.includes('over the budget'), msg);
  ok('only approved spends can be marked bought', !!(await as(ADMIN, () => fails(() => q(`select decide_exec_spend($1, 'bought')`, [tooMuch.id])))));
  const b = await as(ADMIN, () => one(`select * from decide_exec_spend($1, 'bought', null, '{"paid_cents":5000,"receipt_link":"https://example.com/r"}')`, [ask.id]));
  ok('a person marks a spend bought after paying by hand', b.status === 'bought' && b.paid_cents === 5000);
  const money = (await as(ADMIN, () => one(`select exec_money_overview() m`))).m;
  ok('money math: committed, paid, remaining', money.committed_cents === 5000 + 14400 && money.paid_cents === 5000 && money.remaining_cents === 20000 - 19400, JSON.stringify(money));
  await as(ADMIN, () => q(`select save_exec_setup_step('form_company', '{"area":"company","label":"File the company","who":"either","cost_cents":5000}')`));
  await as(ADMIN, () => q(`select save_exec_setup_step('form_company', '{"status":"done"}')`));
  const st = await one(`select status, done_at from exec_setup_steps where key = 'form_company'`);
  ok('setup steps save and tick done', st.status === 'done' && st.done_at);
  ok('members cannot see the money plan', (await as(MEMBER, () => q(`select * from exec_spend`))).length === 0);
}

// --- 6. Scorecard and rule checks ---------------------------------------------------------
{
  const sc = (await as(ADMIN, () => one(`select exec_scorecard() s`))).s;
  ok('starting goals come from the first launch gate', sc.some((g) => g.key === 'm0_members' && g.target === 50));
  await as(ADMIN, () => q(`select set_exec_goal('late_goal', '{"label":"Old goal","metric":"real_ideas","target":1000,"due_date":"2026-01-01","seat_key":"cmo"}')`));
  ok('an unknown number is refused', !!(await as(ADMIN, () => fails(() => q(`select set_exec_goal('x_goal', '{"metric":"vibes"}')`)))));
  await db.exec(`insert into reports (reporter_id, target_type, target_id, reason, status, created_at)
                 select '${MEMBER}', 'idea', id::text, 'spam', 'open', now() - interval '2 days' from ideas limit 1`);
  const made = (await as(ADMIN, () => one(`select run_exec_rules() n`))).n;
  ok('rule checks file recommendations without AI', made >= 2);
  ok('an old report becomes a safety item', (await one(`select seat_key, priority from exec_recs where rule_key = 'reports_overdue'`)).seat_key === 'safety');
  ok('a missed goal becomes a decision', !!(await one(`select 1 x from exec_recs where rule_key = 'goal_late_goal'`)));
  ok('spend waiting becomes a finance item', !!(await one(`select 1 x from exec_recs where rule_key = 'spend_waiting'`)));
  await as(ADMIN, () => q(`select run_exec_rules()`));
  ok('rules do not repeat themselves', Number((await one(`select count(*) n from exec_recs where rule_key = 'reports_overdue'`)).n) === 1);
  await db.exec(`update reports set status = 'resolved'`);
  await as(ADMIN, () => q(`select run_exec_rules()`));
  ok('a rule item closes itself once fixed', (await one(`select status from exec_recs where rule_key = 'reports_overdue'`)).status === 'done');
  const brief = await one(`select light, source from exec_briefs where seat_key = 'coo'`);
  ok('each seat gets a plain brief from the checks when AI has not run', brief && brief.source === 'rule');
}

// --- 7. Cause campaigns: switch, agents, campaigns ---------------------------------------
const C = async (title) => one(`select * from cause_campaigns where title = $1`, [title]);
{
  ok('cause campaigns start switched off', (await one(`select state from feature_flags where key = 'cause_campaigns'`)).state === 'off');
  ok('while off, the page says so', (await as(MEMBER, () => one(`select causes_overview() o`))).o.open === false);
  ok('nine cause agents, all labeled AI in the overview', Number((await one(`select count(*) n from cause_agents where kind <> 'lead'`)).n) === 9);
  const seeds = await q(`select status, agent_key, is_seed from cause_campaigns where core_slug is null`);
  ok('seeded campaigns start as drafts run by agents', seeds.length >= 9 && seeds.every((c) => c.status === 'draft' && c.agent_key && c.is_seed));
  await as(ADMIN, () => q(`select set_feature('cause_campaigns', 'on')`));
  const hunger = await one(`select id from cause_campaigns where core_slug is null and agent_key = 'hunger'`);
  ok('drafts are hidden from members', (await as(MEMBER, () => one(`select causes_overview() o`))).o.campaigns.length === 0);
  ok('only admins launch a campaign', !!(await as(MOD, () => fails(() => q(`select set_cause_campaign($1, '{"status":"live"}')`, [hunger.id])))));
  await as(ADMIN, () => q(`select set_cause_campaign($1, '{"status":"live"}')`, [hunger.id]));
  const ov = (await as(MEMBER, () => one(`select causes_overview() o`))).o;
  ok('a live campaign shows with its AI agent', ov.campaigns.length === 1 && ov.campaigns[0].agent.is_ai === true && ov.show_examples === false);
  ok('a paused campaign needs a reason', !!(await as(ADMIN, () => fails(() => q(`select set_cause_campaign($1, '{"status":"paused"}')`, [hunger.id])))));
}

// --- 8. Tallies, confirms, flags --------------------------------------------------------------
{
  const hunger = await one(`select id from cause_campaigns where core_slug is null and agent_key = 'hunger'`);
  ok('anon cannot log an action', !!(await asAnon(() => fails(() => q(`select log_cause_action($1, 5)`, [hunger.id])))));
  ok('a brand-new account waits a day', !!(await as(NEWBIE, () => fails(() => q(`select log_cause_action($1, 5)`, [hunger.id])))));
  const a1 = await as(MEMBER, () => one(`select * from log_cause_action($1, 40, null, 'Phoenix', 'Food bank shift')`, [hunger.id]));
  ok('a member logs real meals', a1.status === 'counted' && !a1.is_simulated);
  ok('the future is refused', !!(await as(MEMBER, () => fails(() => q(`select log_cause_action($1, 5, current_date + 3)`, [hunger.id])))));
  ok('one entry has a cap', !!(await as(MEMBER, () => fails(() => q(`select log_cause_action($1, 5000)`, [hunger.id])))));
  const big = await as(FRIEND, () => one(`select * from log_cause_action($1, 300, null, 'Tempe')`, [hunger.id]));
  ok('a big entry without proof is flagged, not refused', big.status === 'flagged' && big.flag_reason.includes('proof'));
  const proof = await as(OTHER, () => one(`select * from log_cause_action($1, 300, null, 'Mesa', '', 'https://example.com/photo')`, [hunger.id]));
  ok('a big entry with proof counts', proof.status === 'counted');
  ok('you cannot confirm your own entry', !!(await as(MEMBER, () => fails(() => q(`select confirm_cause_action($1)`, [a1.id])))));
  await as(FRIEND, () => q(`select confirm_cause_action($1)`, [a1.id]));
  ok('one person confirms once', !!(await as(FRIEND, () => fails(() => q(`select confirm_cause_action($1)`, [a1.id])))));
  const c2 = await as(OTHER, () => one(`select * from confirm_cause_action($1)`, [a1.id]));
  ok('two confirms make it confirmed', c2.status === 'confirmed' && c2.confirms === 2);
  ok('members cannot read other people\'s entries directly', (await as(OTHER, () => q(`select * from cause_actions where user_id = $1`, [MEMBER]))).length === 0);
  const detail = (await as(OTHER, () => one(`select cause_campaign($1) d`, [hunger.id]))).d;
  ok('real totals count counted and confirmed only', detail.totals.real === 340 && detail.totals.people === 2 && detail.totals.example === undefined, JSON.stringify(detail.totals));
  ok('the campaign page lists recent entries without notes', detail.recent.length === 2 && detail.recent.every((r) => r.note === undefined));
  ok('members cannot review tallies', !!(await as(MEMBER, () => fails(() => q(`select review_cause_action($1, 'confirm')`, [big.id])))));
  ok('removing a tally needs a reason', !!(await as(MOD, () => fails(() => q(`select review_cause_action($1, 'remove')`, [big.id])))));
  await as(MOD, () => q(`select review_cause_action($1, 'confirm', 'Photo sent by email')`, [big.id]));
  ok('a moderator confirms a flagged tally', (await one(`select status from cause_actions where id = $1`, [big.id])).status === 'confirmed');
  const mineNow = await as(MEMBER, () => one(`select * from log_cause_action($1, 3)`, [hunger.id]));
  await as(MEMBER, () => q(`select remove_my_cause_action($1)`, [mineNow.id]));
  ok('you can remove your own entry for a day', !(await one(`select 1 x from cause_actions where id = $1`, [mineNow.id])));
}

// --- 9. Forks and updates ----------------------------------------------------------------------
{
  const hunger = await one(`select id, target from cause_campaigns where core_slug is null and agent_key = 'hunger'`);
  ok('a new account cannot fork', !!(await as(NEWBIE, () => fails(() => q(`select fork_cause_campaign($1, 'Tucson')`, [hunger.id])))));
  ok('a fork needs a place', !!(await as(MEMBER, () => fails(() => q(`select fork_cause_campaign($1, '')`, [hunger.id])))));
  const f = await as(MEMBER, () => one(`select * from fork_cause_campaign($1, 'Tucson')`, [hunger.id]));
  ok('a fork waits for review, owned by the member', f.status === 'review' && f.owner_id === MEMBER && f.parent_id === hunger.id && f.agent_key === null);
  ok('the fork copies the action and picks a local target', f.unit && f.target === Math.max(1, Math.floor(hunger.target / 20)));
  ok('staff are told about the new fork', Number((await one(`select count(*) n from notifications where user_id = $1 and type = 'causes'`, [ADMIN])).n) >= 1);
  ok('the same fork twice is refused', !!(await as(MEMBER, () => fails(() => q(`select fork_cause_campaign($1, 'tucson')`, [hunger.id])))));
  ok('a fork in review takes no tallies', !!(await as(FRIEND, () => fails(() => q(`select log_cause_action($1, 5)`, [f.id])))));
  ok('declining needs a reason', !!(await as(MOD, () => fails(() => q(`select review_cause_campaign($1, false)`, [f.id])))));
  await as(MOD, () => q(`select review_cause_campaign($1, true, 'Looks good')`, [f.id]));
  ok('the owner hears their fork is live', Number((await one(`select count(*) n from notifications where user_id = $1 and type = 'causes'`, [MEMBER])).n) === 1);
  await as(FRIEND, () => q(`select log_cause_action($1, 25, null, 'Tucson')`, [f.id]));
  const parent = (await as(OTHER, () => one(`select cause_campaign($1) d`, [hunger.id]))).d;
  ok('fork tallies roll up into the parent', parent.totals.real === 340 + 300 + 25 && parent.fork_list.length === 1, JSON.stringify(parent.totals));
  ok('only the fork owner posts updates', !!(await as(FRIEND, () => fails(() => q(`select post_cause_update($1, 'We did it!')`, [f.id])))));
  const u = await as(MEMBER, () => one(`select * from post_cause_update($1, 'First shift done at the Tucson food bank.')`, [f.id]));
  ok('a member update waits for staff', u.status === 'proposed');
  ok('others do not see it yet', (await as(FRIEND, () => one(`select cause_campaign($1) d`, [f.id]))).d.updates.length === 0);
  await as(MOD, () => q(`select review_cause_update($1, true)`, [u.id]));
  ok('approved, everyone sees it', (await as(FRIEND, () => one(`select cause_campaign($1) d`, [f.id]))).d.updates.length === 1);
}

// --- 10. Agents: AI drafts and the launch simulation -----------------------------------------
{
  const hunger = await one(`select id from cause_campaigns where core_slug is null and agent_key = 'hunger'`);
  ok('the browser cannot read agent context', !!(await as(ADMIN, () => fails(() => q(`select cause_ai_context()`)))));
  const ctx = (await asServer(() => one(`select cause_ai_context() c`))).c;
  ok('agents get only live agent campaigns, real totals only', ctx.length === 1 && ctx[0].totals.example === undefined);
  const id = (await asServer(() => one(`select cause_ai_propose($1, 'update', 'Day 3: 665 meals. Thank you Phoenix, Tempe, Mesa and Tucson!', 'claude-opus-5-5') id`, [hunger.id]))).id;
  ok('an agent draft waits, never published', (await one(`select status, source from cause_updates where id = $1`, [id])).status === 'proposed');
  ok('members do not see agent drafts', (await as(OTHER, () => one(`select cause_campaign($1) d`, [hunger.id]))).d.updates.every((x) => x.id !== id));
  await as(ADMIN, () => q(`select set_cause_settings('{"agents_paused":true}')`));
  ok('the kill switch stops agent drafts', (await asServer(() => one(`select cause_ai_propose($1, 'update', 'Should not save', 'm') id`, [hunger.id]))).id === null
     && (await asServer(() => one(`select cause_ai_context() c`))).c.length === 0);
  ok('the simulation is off by default', (await as(ADMIN, () => one(`select run_cause_sim() r`))).r.skipped);
  await as(ADMIN, () => q(`select set_cause_settings('{"agents_paused":false,"sim_running":true}')`));
  const sim = (await as(ADMIN, () => one(`select run_cause_sim(0.42) r`))).r;
  ok('the simulation adds Example progress for live agent campaigns', sim.actions >= 1, JSON.stringify(sim));
  ok('it runs once a day', (await as(ADMIN, () => one(`select run_cause_sim() r`))).r.actions === 0);
  const memberView = (await as(OTHER, () => one(`select cause_campaign($1) d`, [hunger.id]))).d;
  ok('Example numbers never reach real totals or members', memberView.totals.real === 665 && memberView.totals.example === undefined && memberView.show_examples === false);
  const staffView = (await as(MOD, () => one(`select cause_campaign($1) d`, [hunger.id]))).d;
  ok('staff see Example numbers apart', staffView.totals.example > 0 && staffView.totals.real === 665);
  ok('simulated rows are marked and run by an agent', Number((await one(`select count(*) n from cause_actions where is_simulated and agent_key = 'hunger' and user_id is null`)).n) >= 1);
  ok('an agent cannot log a real action (the table refuses it)', !!(await fails(() => q(`insert into cause_actions (campaign_id, agent_key, amount, did_on) values ($1, 'hunger', 5, current_date)`, [hunger.id]))));
  await as(ADMIN, () => q(`select set_cause_settings('{"sim_public":true}')`));
  ok('with Examples public, members see them labeled', (await as(OTHER, () => one(`select cause_campaign($1) d`, [hunger.id]))).d.show_examples === true);
  const cleared = (await as(ADMIN, () => one(`select clear_cause_sim() c`))).c;
  ok('clearing the simulation removes every Example row', cleared.actions >= 1 && Number((await one(`select count(*) n from cause_actions where is_simulated`)).n) === 0);
  const staff = (await as(MOD, () => one(`select cause_staff_overview() s`))).s;
  ok('staff overview has agents, campaigns, queues and totals', staff.agents.length === 9 && staff.campaigns.length >= 9 && staff.totals.real === 665 && Array.isArray(staff.updates_waiting));
  ok('members cannot open the staff overview', !!(await as(MEMBER, () => fails(() => q(`select cause_staff_overview()`)))));
  const feed = (await as(ADMIN, () => one(`select exec_feed(200) f`))).f;
  ok('cause events join the exec feed', feed.some((x) => x.kind === 'cause'));
  await as(ADMIN, () => q(`select run_exec_rules()`));
  ok('waiting cause drafts become an Impact item', (await one(`select seat_key from exec_recs where rule_key = 'causes_waiting'`)).seat_key === 'impact');
  ok('real actions show on the scorecard metric', Number((await one(`select woi_exec_metric('real_actions') n`)).n) === 665);
}

// --- 10b. Category leads: core ideas, weekly pulse, questions from members and their agents ---
{
  const cats = fs.readFileSync(path.resolve(dir, '../src/data/categories.js'), 'utf8');
  const pairs = [...cats.matchAll(/\{ id: '([a-z_]+)', label: '[^']*', icon: '[^']*', placeholder: '[^']*', theme: '([a-z]+)' \}/g)].map((m) => [m[1], m[2]]);
  const leads = await q(`select key, categories from cause_agents where kind = 'lead' order by sort`);
  const leadOf = Object.fromEntries(leads.flatMap((l) => l.categories.map((c) => [c, l.key])));
  ok('nine leads, one for each theme', leads.length === 9);
  const wrong = pairs.filter(([id, theme]) => leadOf[id] !== `lead_${theme}`);
  ok('every idea category has the lead for its theme', pairs.length >= 39 && wrong.length === 0, JSON.stringify(wrong));
  ok('a category finds its lead', (await one(`select woi_lead_for_category('AI') k`)).k === 'lead_tech');
  ok('leads are not cause agents on the causes list', (await as(MEMBER, () => one(`select causes_overview() o`))).o.agents.every((a) => a.kind !== 'lead'));

  const [real] = await q(`insert into ideas (title, category, author_id, votes) values ('Solar canopies over parking', 'energy', $1, 12) returning id`, [FRIEND]);
  const seedIdea = await one(`select id from ideas where is_seed limit 1`);
  ok('members cannot pin core ideas', !!(await as(MEMBER, () => fails(() => q(`select set_lead_core_idea('lead_planet', $1, true)`, [real.id])))));
  ok('demo ideas cannot be core ideas', !!(await as(MOD, () => fails(() => q(`select set_lead_core_idea('lead_planet', $1, true)`, [seedIdea.id])))));
  await as(MOD, () => q(`select set_lead_core_idea('lead_planet', $1, true, 'Shade and power at once')`, [real.id]));
  const dir1 = (await as(MEMBER, () => one(`select lead_directory() d`))).d;
  const planet = dir1.find((l) => l.key === 'lead_planet');
  ok('the directory lists nine AI leads', dir1.length === 9 && dir1.every((l) => l.is_ai === true));
  ok('a pinned core idea shows first', planet.core_ideas[0].id === real.id && planet.core_ideas[0].pinned === true);
  ok('demo ideas never show as core ideas', dir1.every((l) => l.core_ideas.every((c) => c.id !== seedIdea.id)));

  await db.query(`insert into idea_comments (idea_id, user_id, text) values ($1, $2, 'Love this, our lot bakes in July')`, [real.id, MEMBER]);
  ok('members cannot run the pulse', !!(await as(MEMBER, () => fails(() => q(`select run_lead_pulses()`)))));
  ok('the weekly numbers run for every lead', (await as(ADMIN, () => one(`select run_lead_pulses() n`))).n === 9);
  const planet2 = (await as(OTHER, () => one(`select lead_directory() d`))).d.find((l) => l.key === 'lead_planet');
  ok('the plain numbers publish on their own', planet2.pulse.source === 'rule' && planet2.numbers.ideas_7d === 1 && planet2.numbers.comments_7d === 1, JSON.stringify(planet2.pulse));

  ok('the browser cannot read the pulse context', !!(await as(ADMIN, () => fails(() => q(`select lead_ai_pulse_context()`)))));
  const pctx = (await asServer(() => one(`select lead_ai_pulse_context() c`))).c;
  const pc = pctx.find((x) => x.lead === 'lead_planet');
  ok('the pulse context has the week\'s real comments', pctx.length === 9 && pc.comments.length === 1 && pc.comments[0].text.includes('July'));
  await asServer(() => q(`select lead_ai_save_pulse('lead_planet', 'positive', 'People want shade and cheap power.', '{shade,solar}', $1, 'claude-opus-5-5')`,
    [JSON.stringify([real.id, seedIdea.id])]));
  ok('an AI pulse waits for staff', (await as(OTHER, () => one(`select lead_directory() d`))).d.find((l) => l.key === 'lead_planet').pulse.source === 'rule');
  ok('the pulse context skips leads already summed up this week', (await asServer(() => one(`select lead_ai_pulse_context() c`))).c.length === 8);
  const lstaff = (await as(MOD, () => one(`select lead_staff_overview() s`))).s;
  ok('staff see the pulse waiting', lstaff.pulses_waiting.length === 1);
  ok('AI never proposes demo ideas as core ideas', Number((await one(`select count(*) n from lead_core_ideas where status = 'proposed'`)).n) === 0);
  await as(MOD, () => q(`select review_lead_pulse($1, true)`, [lstaff.pulses_waiting[0].id]));
  const pub = (await as(OTHER, () => one(`select lead_directory() d`))).d.find((l) => l.key === 'lead_planet').pulse;
  ok('published, members see the mood', pub.source === 'ai' && pub.mood === 'positive' && pub.themes.includes('solar'));

  ok('a brand-new account cannot ask a lead yet', !!(await as(NEWBIE, () => fails(() => q(`select ask_category_lead('lead_planet', 'What should I build?')`)))));
  const qn = await as(MEMBER, () => one(`select * from ask_category_lead('lead_planet', 'Which climate ideas need coders?')`));
  ok('a member asks a lead', qn.status === 'waiting' && qn.asker_id === MEMBER);
  ok('others cannot read someone else\'s question', (await as(FRIEND, () => q(`select * from lead_questions`))).length === 0);
  ok('the browser cannot use the agent gateway', !!(await as(MEMBER, () => fails(() => q(`select lead_gateway($1, null, 'leads')`, [MEMBER])))));
  const AGENT = '00000000-0000-4000-8000-00000000a6e1';
  const viaAgent = (await asServer(() => one(`select lead_gateway($1, $2, 'ask_lead', '{"lead":"lead_tech","question":"Any open robotics builds?"}') g`, [FRIEND, AGENT]))).g;
  ok('a member\'s agent asks a lead through the gateway', !!viaAgent.question_id);
  ok('the gateway lists the leads', (await asServer(() => one(`select lead_gateway($1, $2, 'leads') g`, [FRIEND, AGENT]))).g.length === 9);
  ok('unknown gateway actions are refused', !!(await asServer(() => fails(() => q(`select lead_gateway($1, $2, 'vote')`, [FRIEND, AGENT])))));
  await db.query(`update profiles set is_banned = true where id = $1`, [OTHER]);
  ok('a banned owner\'s agent is refused', !!(await asServer(() => fails(() => q(`select lead_gateway($1, null, 'leads')`, [OTHER])))));
  await db.query(`update profiles set is_banned = false where id = $1`, [OTHER]);

  ok('the browser cannot take questions', !!(await as(ADMIN, () => fails(() => q(`select lead_ai_take_questions()`)))));
  const taken = (await asServer(() => one(`select lead_ai_take_questions(5) t`))).t;
  ok('the AI takes both questions with the lead\'s core ideas', taken.length === 2 && taken.some((t) => t.from_agent) && taken.find((t) => t.lead.key === 'lead_planet').core_ideas.length >= 1);
  ok('questions in progress are not handed out twice', (await asServer(() => one(`select lead_ai_take_questions(5) t`))).t.length === 0);
  await asServer(() => q(`select lead_ai_answer($1, 'Solar canopies needs a map coder.', $2, 'claude-opus-5-5')`, [qn.id, JSON.stringify([real.id, '00000000-0000-4000-8000-00000000dead'])]));
  const mine = (await as(MEMBER, () => one(`select my_lead_questions() m`))).m;
  ok('the asker reads the answer with only real linked ideas', mine[0].status === 'answered' && mine[0].ideas.length === 1 && mine[0].ideas[0].id === real.id);
  ok('the asker is told (labeled AI)', Number((await one(`select count(*) n from notifications where user_id = $1 and message like '%(AI)%'`, [MEMBER])).n) === 1);
  await asServer(() => q(`select lead_ai_answer($1, 'Two robotics builds are open.', '[]', 'claude-opus-5-5')`, [viaAgent.question_id]));
  const ans = (await asServer(() => one(`select lead_gateway($1, $2, 'lead_answers') g`, [FRIEND, AGENT]))).g;
  ok('the agent reads its own answers', ans.length === 1 && ans[0].answer.startsWith('Two robotics'));
  ok('members cannot hide questions', !!(await as(MEMBER, () => fails(() => q(`select hide_lead_question($1)`, [qn.id])))));
  await as(MOD, () => q(`select hide_lead_question($1)`, [qn.id]));
  ok('a hidden answer disappears for the asker', (await as(MEMBER, () => one(`select my_lead_questions() m`))).m.length === 0);
  for (let i = 0; i < 9; i++) await as(MEMBER, () => q(`select ask_category_lead('lead_civic', $1)`, [`Question number ${i}`]));
  ok('ten questions a day', !!(await as(MEMBER, () => fails(() => q(`select ask_category_lead('lead_civic', 'One too many')`)))));
  await as(ADMIN, () => q(`select set_feature('cause_campaigns', 'off')`));
  ok('with the switch off, members see no leads', (await as(MEMBER, () => one(`select lead_directory() d`))).d.length === 0);
  ok('with the switch off, staff still see the leads', (await as(ADMIN, () => one(`select lead_staff_overview() o`))).o.leads.length === 9);
  ok('with the switch off, agents cannot ask', !!(await asServer(() => fails(() => q(`select lead_gateway($1, $2, 'leads')`, [FRIEND, AGENT])))));
  await as(ADMIN, () => q(`select set_feature('cause_campaigns', 'on')`));
}

// --- 11. Every new table has row-level security --------------------------------------------
{
  const off = await q(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
                       where n.nspname = 'public' and c.relkind = 'r' and (c.relname like 'exec_%' or c.relname like 'cause_%' or c.relname like 'lead_%')
                       and not c.relrowsecurity`);
  ok('row-level security is on for every exec, cause and lead table', off.length === 0, JSON.stringify(off));
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
