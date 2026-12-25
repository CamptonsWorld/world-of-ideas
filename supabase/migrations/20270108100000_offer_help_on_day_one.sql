-- =============================================================================
-- People can offer to help from the day they join.
--
-- Until now every team made new accounts wait before "Offer to help" worked:
-- 7 days for Social and Build, 14 for Growth and Welcome, 30 for Moderators
-- and Safety. This drops the wait to 0 for Social, Build, Growth and Welcome,
-- and takes the matching "A member for N days" line off their cards.
--
-- Moderators and the Safety committee keep their 30 days, because they judge
-- other people's posts. Listings, Fund and Admins are not taking offers and
-- keep theirs too.
--
-- Nothing else moves: 18+, three offers a day, a person reads every offer, a
-- 30-day trial, and staff tools stay a separate step. A wait the founder has
-- already changed in Founder home is left alone.
--
-- To undo, set min_account_days back to the old numbers above.
-- =============================================================================
update public.team_groups g
set min_account_days = 0,
    needs = array_remove(g.needs, format('A member for %s days', o.days))
from (values ('social_team', 7), ('build_committee', 7), ('growth_committee', 14), ('welcome_committee', 14)) as o(key, days)
where g.key = o.key and g.min_account_days = o.days;
