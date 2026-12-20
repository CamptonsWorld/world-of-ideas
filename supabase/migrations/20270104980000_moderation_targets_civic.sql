-- World of Ideas: register the idea bar's new posts with moderation.
--
-- Mini ideas, their replies and bill vote reasons are scanned by the safety
-- check (20270104900000_idea_bar_polls_and_bills.sql), so moderators need them
-- in moderation_targets (20270103100000_moderation_targets.sql) to preview,
-- hold and remove them like every other kind of post. Safe to run twice.
insert into public.moderation_targets (target_type, tbl, author_col, holdable, noun, title_col, body_col, remove_fn, in_safety_queue) values
  ('mini_idea',   'mini_ideas',        'author_id', true, 'mini idea',         null, 'body',   null, true),
  ('mini_reply',  'mini_idea_replies', 'author_id', true, 'mini idea reply',   null, 'body',   null, true),
  ('bill_reason', 'bill_votes',        'user_id',   true, 'reason on a bill',  null, 'reason', null, true)
on conflict (target_type) do nothing;
