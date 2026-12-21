// Checks that the demo (is_seed) numbers are sized like a small, young
// community: no demo idea, poll or bill above 400 votes, and comment rows that
// match the engagement model. Also replays the live upgrade: the old big
// numbers (from git history) brought down by seed_small_platform.sql.
//   npm run test:small-platform
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { bootDb, supabaseDir } from './_harness.mjs';
import { ideaEngagement } from '../../src/utils/mockEngagement.js';

const CAP = 400;
const SEEDS = ['seed.sql', 'seed_solarpunk.sql', 'seed_comments.sql', 'seed_civic.sql', 'seed_engagement.sql'];
const { db, ok, q, one, done } = await bootDb(SEEDS);

const biggest = async () => one(`select
  (select max(votes) from public.ideas where is_seed) as ideas,
  (select max(voters) from public.polls where is_seed) as polls,
  (select max(o.votes) from public.poll_options o join public.polls p on p.id = o.poll_id where p.is_seed) as options,
  (select max(supports + opposes + unsures) from public.bills where is_seed) as bills`);

let b = await biggest();
ok('fresh seeds: no demo idea over the cap', b.ideas > 0 && b.ideas <= CAP, JSON.stringify(b));
ok('fresh seeds: no demo poll or option over the cap', b.polls > 0 && b.polls <= CAP && b.options <= CAP);
ok('fresh seeds: no demo bill over the cap', b.bills > 0 && b.bills <= CAP);

// Comment rows match the model (hand-written threads can add a few more on small ideas).
const ideas = await q(`select id, votes, category, comment_count from public.ideas where is_seed`);
const off = ideas.filter((i) => i.comment_count < ideaEngagement({ key: i.id, votes: i.votes, category: i.category }).commentCount);
ok('every demo idea has at least the model comment count', off.length === 0, `${off.length} short`);
const maxComments = Math.max(...ideas.map((i) => i.comment_count));
ok('no demo idea has more than 40 comments', maxComments <= 40, String(maxComments));

// The upgrade script is a no-op on fresh seeds (ideas already match).
const before = await q(`select id, votes, view_count, comment_count from public.ideas where is_seed order by id`);
await db.exec(fs.readFileSync(`${supabaseDir}/seed_small_platform.sql`, 'utf8'));
const after = await q(`select id, votes, view_count, comment_count from public.ideas where is_seed order by id`);
ok('upgrade script leaves fresh seeds alone', JSON.stringify(before) === JSON.stringify(after));

// Replay the live upgrade on a database seeded with the old numbers.
const old = await bootDb([]);
const git = (f) => execSync(`git show aaa2c6e:supabase/${f}`, { cwd: supabaseDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
let oldSql;
try { oldSql = SEEDS.map(git); } catch { oldSql = null; }
if (!oldSql) {
  console.log('SKIP  old-seed replay (git history not available)');
} else {
  for (const s of oldSql) await old.db.exec(s);
  const pollId = (await old.one(`select id from public.polls where is_seed order by voters desc limit 1`)).id;
  await old.db.exec(`update public.polls set voters = voters + 2 where id = '${pollId}'`); // stand-in for 2 real voters
  const oldBig = await old.one(`select max(votes) as v, (select count(*) from public.idea_comments) as c from public.ideas where is_seed`);
  ok('old seeds had the big numbers', oldBig.v > 1000, JSON.stringify(oldBig));
  const sql = fs.readFileSync(`${supabaseDir}/seed_small_platform.sql`, 'utf8');
  await old.db.exec(sql);
  const ob = await old.one(`select
    (select max(votes) from public.ideas where is_seed) as ideas,
    (select max(voters) from public.polls where is_seed) as polls,
    (select max(supports + opposes + unsures) from public.bills where is_seed) as bills,
    (select count(*) from public.idea_comments) as comments,
    (select max(view_count) from public.ideas where is_seed) as views`);
  ok('upgrade: ideas, polls and bills under the cap', ob.ideas <= CAP && ob.polls <= CAP + 2 && ob.bills <= CAP, JSON.stringify(ob));
  const kept = await old.one(`select voters from public.polls where id = $1`, [pollId]);
  ok('upgrade: real poll voters kept on top of the demo count', kept.voters === 382, String(kept.voters));
  const fresh = (await q(`select count(*)::int as c from public.idea_comments`))[0].c;
  ok('upgrade: comment rows match a fresh seed', Number(ob.comments) === fresh, `${ob.comments} vs ${fresh}`);
  const same = await old.q(`select id, votes, view_count, comment_count from public.ideas where is_seed order by id`);
  const diff = same.filter((r, i) => JSON.stringify(r) !== JSON.stringify(after[i]));
  ok('upgrade: ideas end up exactly like a fresh seed', diff.length === 0, `${diff.length} differ`);
  await old.db.exec(sql);
  const again = await old.one(`select voters from public.polls where id = $1`, [pollId]);
  ok('upgrade: running it twice changes nothing', again.voters === 382, String(again.voters));
}
done('small platform');
