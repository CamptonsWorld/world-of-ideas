-- Swipe feed: a full-screen, one-card-at-a-time feed for phones (src/swipe/).
--
-- What this adds: only the "swipe_feed" switch, off until its wave (Founding
-- members, milestone m1), like every new feature. The feed itself needs no new
-- tables:
--   * Ideas come in the same order as For You (woi_idea_rank_scores via
--     fetch_feed_rank), so staff weights, pins, hides and Claude's quality and
--     spam scores apply to it unchanged. Held, hidden and paused ideas are left out.
--   * Tasks come from fetch_needs_you (it already applies the age and in-person rules).
--   * People and clubs come from the same public reads as the People and Clubs pages.
--   * Polls come from polls_feed / poll_results / poll_vote once the polls feature lands.
-- What each person lingers on, opens or skips is learned on their own device
-- (localStorage) and never sent to the server, so there is nothing new to protect here.

insert into public.feature_flags (key, label, description, state, sort) values
  ('swipe_feed', 'Swipe feed', 'Full-screen phone feed: ideas, tasks, people, clubs and polls, one card at a time, with a break reminder.', 'off', 37)
on conflict (key) do nothing;

insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m1', 'swipe_feed', 'on', '')
on conflict do nothing;
