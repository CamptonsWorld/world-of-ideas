// Checks the launch starter content (supabase/seed_starter.sql): it loads on
// top of the demo seeds, is real (never is_seed / "Example"), starts every
// count at zero, is visible to signed-out visitors, and is safe to re-run.
//   npm run test:starter
import { bootDb } from './_harness.mjs';
import fs from 'node:fs';
import { supabaseDir } from './_harness.mjs';

const T = '0a7e0000-0000-4000-8000-00000000c0de';
const { db, ok, q, one, asAnon, done } = await bootDb(['seed.sql', 'seed_causes.sql', 'seed_starter.sql']);

const team = await one(`select display_name, is_verified, verified_type, is_seed from public.profiles where id = $1`, [T]);
ok('team account exists, verified staff, not demo', team && team.display_name === 'World of Ideas Team' && team.is_verified && team.verified_type === 'staff' && !team.is_seed, JSON.stringify(team));

const ideas = await one(`select count(*)::int n, count(*) filter (where is_seed)::int seed, coalesce(sum(votes), 0)::int votes,
  count(*) filter (where quality_state = 'passed')::int passed from public.ideas where author_id = $1`, [T]);
ok('28 starter ideas, none demo, zero votes', ideas.n === 28 && ideas.seed === 0 && ideas.votes === 0, JSON.stringify(ideas));
ok('every starter idea passes the idea bar', ideas.passed === 28, JSON.stringify(ideas));
const minScore = await one(`select min(quality_score) s from public.ideas where author_id = $1`, [T]);
ok('lowest idea score', true, String(minScore.s));
console.log('  lowest idea bar score:', minScore.s);

const pins = await one(`select count(*)::int n, count(distinct agent_key)::int leads from public.lead_core_ideas where idea_id in (select id from public.ideas where author_id = $1)`, [T]);
ok('every idea pinned to a lead, all 9 leads covered', pins.n === 28 && pins.leads === 9, JSON.stringify(pins));

const camps = await q(`select agent_key, status, idea_id is not null linked, is_seed from public.cause_campaigns where agent_key is not null and core_slug is null order by agent_key`);
ok('9 cause campaigns live, linked, not demo', camps.length === 9 && camps.every((c) => c.status === 'live' && c.linked && !c.is_seed), JSON.stringify(camps));
const kick = await one(`select count(*)::int n, count(*) filter (where status = 'published' and source = 'ai' and not is_simulation and agent_key is not null)::int good from public.cause_updates where id::text like '%'`);
ok('9 published kickoff posts from labeled agents', kick.good === 9, JSON.stringify(kick));
const tallies = await one(`select count(*)::int n from public.cause_actions`);
ok('no invented campaign tallies', tallies.n === 0);

const polls = await one(`select count(*)::int n, coalesce(sum(voters), 0)::int v, count(*) filter (where is_seed)::int seed from public.polls where created_by = $1`, [T]);
const opts = await one(`select count(*)::int n, coalesce(sum(votes), 0)::int v from public.poll_options where poll_id in (select id from public.polls where created_by = $1)`, [T]);
ok('8 polls, zero voters, real', polls.n === 8 && polls.v === 0 && polls.seed === 0, JSON.stringify(polls));
ok('poll options present, zero votes', opts.n >= 30 && opts.v === 0, JSON.stringify(opts));

const ms = await one(`select count(*)::int n, count(*) filter (where status = 'open' and kind = 'volunteer' and not is_seed)::int good from public.missions where creator_id = $1`, [T]);
ok('8 open volunteer missions', ms.n === 8 && ms.good === 8, JSON.stringify(ms));

const anonIdeas = await asAnon(() => q(`select count(*)::int n from public.ideas where author_id = '${T}'`));
ok('signed-out visitors can read the starter ideas', anonIdeas[0].n === 28, JSON.stringify(anonIdeas));
const anonCamps = await asAnon(() => q(`select count(*)::int n from public.cause_campaigns where status = 'live'`));
ok('signed-out visitors can see live campaigns', anonCamps[0].n === 9, JSON.stringify(anonCamps));
const anonKick = await asAnon(() => q(`select count(*)::int n from public.cause_updates`));
ok('signed-out visitors can see kickoff posts', anonKick[0].n === 9, JSON.stringify(anonKick));

// Re-run is safe and doesn't duplicate.
await db.exec(fs.readFileSync(`${supabaseDir}/seed_starter.sql`, 'utf8'));
const again = await one(`select (select count(*) from public.ideas where author_id = $1)::int i, (select count(*) from public.polls where created_by = $1)::int p,
  (select count(*) from public.missions where creator_id = $1)::int m, (select count(*) from public.cause_updates)::int u`, [T]);
ok('re-running adds nothing new', again.i === 28 && again.p === 8 && again.m === 8 && again.u === 9, JSON.stringify(again));

// remove_seed.sql leaves the real starter content alone.
await db.exec(fs.readFileSync(`${supabaseDir}/remove_seed.sql`, 'utf8'));
const after = await one(`select (select count(*) from public.ideas where author_id = $1)::int i, (select count(*) from public.cause_campaigns where status = 'live')::int c`, [T]);
ok('remove_seed.sql keeps the starter content', after.i === 28 && after.c === 9, JSON.stringify(after));

done('starter content');
