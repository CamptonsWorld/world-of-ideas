// Checks that demo ideas, guides and threads get believable views, comments and
// shares for their votes, in the database seed and in the in-browser mock.
// Applies every migration and seed to an in-process Postgres (PGlite).
//   npm run test:engagement
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { ideaEngagement, guideViews, threadReplies } from '../../src/utils/mockEngagement.js';
process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) failed++; };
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
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_spread.sql']) {
  await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
}
// Old order on the live site: engagement ran before the demo comments existed.
await db.exec(fs.readFileSync(`${dir}/seed_engagement.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${dir}/seed_comments.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${dir}/seed_comments.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${dir}/seed_engagement.sql`, 'utf8'));
console.log('migrations and seeds applied');

// Ratio bands a real post would sit in. Each check runs on every demo idea.
const checkIdeas = (label, rows) => {
  const bad = (pred) => rows.filter((r) => r.votes > 0 && !pred(r));
  const show = (rs) => rs.slice(0, 3).map((r) => `${r.title || r.key}: ${r.votes}/${r.views}/${r.comments}/${r.shares}`).join('; ');
  let b = bad((r) => r.votes / r.views >= 0.02 && r.votes / r.views <= 0.18);
  ok(`${label}: 2-18 votes per 100 views`, b.length === 0, show(b));
  b = bad((r) => r.comments <= r.votes * 0.15 && (r.votes < 40 || r.comments >= 1));
  ok(`${label}: comments under 15 per 100 votes, and some once an idea has 40+ votes`, b.length === 0, show(b));
  b = bad((r) => r.shares <= r.votes && r.shares / r.views <= 0.02);
  ok(`${label}: shares never beat votes or 2% of views`, b.length === 0, show(b));
  const big = rows.filter((r) => r.votes >= 500);
  const small = rows.filter((r) => r.votes > 0 && r.votes < 150);
  const avgRate = (rs) => rs.reduce((s, r) => s + r.votes / r.views, 0) / rs.length;
  if (big.length && small.length) ok(`${label}: big ideas reach more casual readers than small ones`, avgRate(big) < avgRate(small),
    `(${avgRate(big).toFixed(3)} vs ${avgRate(small).toFixed(3)})`);
  const ratios = new Set(rows.map((r) => (r.views / r.votes).toFixed(2)));
  ok(`${label}: ratios vary from idea to idea`, ratios.size > rows.length * 0.8);
};

// --- database seed -----------------------------------------------------------------
const ideas = await q(`select id, title, category, votes, view_count views, comment_count comments, shares from ideas where is_seed`);
ok('every demo idea has views', ideas.every((r) => r.views > 0), `(${ideas.length} ideas)`);
checkIdeas('database', ideas);
const top = ideas.sort((a, b) => b.votes - a.votes)[0];
console.log(`      top idea: ${top.title}: ${top.votes} votes, ${top.views} views, ${top.comments} comments, ${top.shares} shares`);
const debate = ideas.filter((r) => ['policy', 'philosophy', 'civil_rights', 'economics'].includes(r.category));
const practical = ideas.filter((r) => ['food', 'ecology', 'arts'].includes(r.category));
const per = (rs, k) => rs.reduce((s, r) => s + r[k], 0) / rs.reduce((s, r) => s + r.votes, 0);
ok('debate topics draw more comments per vote than practical ones', per(debate, 'comments') > per(practical, 'comments'),
  `(${per(debate, 'comments').toFixed(3)} vs ${per(practical, 'comments').toFixed(3)})`);
const rowCounts = await q(`select i.id, i.comment_count, count(c.id)::int n from ideas i left join idea_comments c on c.idea_id = i.id where i.is_seed group by i.id`);
ok('every comment count matches the comments an idea shows', rowCounts.every((r) => r.comment_count === r.n));
const dupes = await one(`select count(*)::int n from (select idea_id, text from idea_comments group by 1, 2 having count(*) > 1) d`);
ok('no comment repeats within an idea', dupes.n === 0);
const voices = await one(`select min(n)::int lo from (select idea_id, count(distinct user_id) n from idea_comments c join ideas i on i.id = c.idea_id where i.is_seed and i.comment_count >= 20 group by 1) x`);
ok('busy ideas have many different voices', voices.lo >= 10, `(fewest: ${voices.lo})`);
const held = await one(`select count(*)::int n from idea_comments where held_at is not null`);
ok('no demo comment is held by the safety checks', held.n === 0, `(${held.n})`);
const orphans = await one(`select count(*)::int n from idea_comments c join idea_comments p on p.id = c.parent_id where c.idea_id <> p.idea_id or c.created_at < p.created_at`);
ok('replies sit under a parent on the same idea, after it', orphans.n === 0);
const future = await one(`select count(*)::int n from idea_comments c join ideas i on i.id = c.idea_id where c.created_at < i.created_at or c.created_at > now()`);
ok('comments are dated between the idea and now', future.n === 0);
const liked = await one(`select count(*) filter (where votes > 0)::int up, count(*)::int n from idea_comments`);
ok('some comments have upvotes, most short ones do not', liked.up > liked.n * 0.1 && liked.up < liked.n * 0.6, `(${liked.up} of ${liked.n})`);
const ages = await one(`select count(*)::int n from profiles where is_seed and id > '5eed0000-0000-4000-8000-0000000000a0' and id < '5eed0000-0000-4000-8000-0000000000f0' and public.woi_age_band(id) is distinct from '18+'`);
ok('the new demo people are adults', ages.n === 0, `(${ages.n} not)`);

// Running it again changes nothing; real activity on top is kept.
const snapshot = JSON.stringify(await q(`select id, view_count, comment_count, shares from ideas order by id`));
await db.exec(fs.readFileSync(`${dir}/seed_engagement.sql`, 'utf8'));
ok('the seed can run twice', JSON.stringify(await q(`select id, view_count, comment_count, shares from ideas order by id`)) === snapshot);
await db.exec(`select increment_idea_views('${top.id}')`);
const afterView = await one(`select view_count from ideas where id = $1`, [top.id]);
ok('a real view adds on top', afterView.view_count === top.views + 1);
await db.exec(fs.readFileSync(`${dir}/seed_engagement.sql`, 'utf8'));
ok('re-running keeps the real view', (await one(`select view_count from ideas where id = $1`, [top.id])).view_count === top.views + 1);
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-4000-8000-000000000099', 'real@test.dev', '{"display_name":"RealPerson","age_band":"18+"}')`);
await db.exec(`insert into idea_comments (idea_id, user_id, text) values ('${top.id}', '00000000-0000-4000-8000-000000000099', 'A real comment')`);
await db.exec(fs.readFileSync(`${dir}/seed_comments.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${dir}/seed_engagement.sql`, 'utf8'));
ok('a real comment still counts after both re-run', (await one(`select comment_count from ideas where id = $1`, [top.id])).comment_count === top.comments + 1);
ok('real (non-demo) ideas are untouched', (await one(`select count(*)::int n from ideas where not is_seed and (view_count > 0 or shares > 0)`)).n === 0);

const guides = await q(`select title, votes, views from guides where is_seed`);
ok('demo guides: 1.5-6 votes per 100 views', guides.length > 0 && guides.every((g) => g.votes / g.views >= 0.015 && g.votes / g.views <= 0.06),
  guides.map((g) => `${g.votes}/${g.views}`).join(', '));
const threads = await q(`select title, votes, comments from discussions where is_seed`);
ok('demo threads: about 1 reply per 2 votes', threads.length > 0 && threads.every((t) => t.comments >= 1 && t.comments <= t.votes),
  threads.map((t) => `${t.votes}/${t.comments}`).join(', '));

// --- in-browser mock (same formula) ------------------------------------------------
const mockRows = [];
for (const category of ['policy', 'food', 'ai', 'arts', 'invention', 'ecology', 'philosophy', 'gaming']) {
  for (const votes of [3, 12, 42, 89, 156, 312, 640, 1284]) {
    const e = ideaEngagement({ key: `${category}-${votes}`, votes, category });
    mockRows.push({ key: `${category}-${votes}`, votes, views: e.views, comments: e.commentCount, shares: e.shares });
  }
}
checkIdeas('mock', mockRows);
ok('mock: same input, same numbers', JSON.stringify(ideaEngagement({ key: 'x', votes: 100, category: 'food' })) === JSON.stringify(ideaEngagement({ key: 'x', votes: 100, category: 'food' })));
ok('mock: zero votes means zero everything', JSON.stringify(ideaEngagement({ key: 'x', votes: 0 })) === JSON.stringify({ views: 0, commentCount: 0, shares: 0 }));
const gv = guideViews({ key: 'g', votes: 156 });
ok('mock: guide views', 156 / gv >= 0.015 && 156 / gv <= 0.06, `(${gv})`);
const tr = threadReplies({ key: 't', votes: 45 });
ok('mock: thread replies', tr >= 10 && tr <= 45, `(${tr})`);

// The bigger demo crowd must not flood the Spread board.
const spreadBefore = (await one(`select coalesce(sum(spread_points), 0)::int n from profiles where is_seed`)).n;
await db.exec(fs.readFileSync(`${dir}/seed_spread.sql`, 'utf8'));
ok('re-running seed_spread after the comments adds no demo points', (await one(`select coalesce(sum(spread_points), 0)::int n from profiles where is_seed`)).n === spreadBefore);

console.log(failed ? `\n${failed} check(s) failed` : '\nall engagement checks passed');
process.exit(failed ? 1 : 0);
