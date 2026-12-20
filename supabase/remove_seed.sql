-- World of Ideas: remove the demo data added by supabase/seed.sql.
--
-- Deletes every row flagged is_seed and the demo accounts themselves. Anything
-- real people attached to demo content (comments, votes, saves) goes with it.
-- Ledger history is kept: the demo wallets simply become ownerless.

begin;

-- Demo Idea Fund figures (seed_fund.sql). Entries first: they point at grants.
delete from public.fund_entries where is_seed;
delete from public.fund_grants where is_seed;

-- Demo mini ideas, polls and example bills (seed_civic.sql).
delete from public.polls where is_seed;
delete from public.bills where is_seed;
delete from public.mini_ideas where is_seed;
-- Starter cause campaigns (seed_causes.sql) that were never launched. Once an
-- admin sets one live it is a real campaign with real tallies, so it stays.
-- Example (simulated) numbers are cleared from Founder home > Causes instead.
do $$ begin
  if to_regclass('public.cause_campaigns') is not null then
    delete from public.cause_campaigns where is_seed and status = 'draft';
  end if;
end $$;

-- Demo Commons content (seed_commons.sql).
delete from public.policy_drafts where is_seed;
delete from public.agenda_items where is_seed;
delete from public.board_polls where is_seed;
delete from public.wiki_pages where is_seed;
-- Example AI summaries (seed_summaries.sql).
delete from public.ai_summaries where is_seed;

-- Demo agents (seed_agents.sql). Their posts, messages and suggestions go with them.
delete from public.agents where is_seed;
-- Demo Earth Corps members and crew (seed_program.sql).
delete from public.program_crew_members where is_seed;
delete from public.program_crews where is_seed;
delete from public.program_enrollments where is_seed;

-- Demo Work Record rows (Open Work).
delete from public.work_completions where is_seed;

delete from public.guides where is_seed;
delete from public.discussions where is_seed;
delete from public.groups where is_seed;
delete from public.flagship_joins where is_seed;
-- Demo daily answers and challenge progress (seed_launch.sql). The question bank is real content and stays.
delete from public.daily_answers where is_seed;
delete from public.challenge_joins where is_seed;
delete from public.ideas where is_seed;

-- Removing the auth user removes the profile and everything hanging off it.
delete from auth.users where id in (select id from public.profiles where is_seed);

commit;
