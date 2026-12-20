-- =============================================================================
-- World of Ideas: ranking for polls, mini ideas, bills and policy drafts
--
-- Low-effort polls and legislation should get less weight and less presence,
-- and featured polls should come through the ranking too. This file gives
-- polls, mini ideas and policy drafts a quality score (like the idea bar), and
-- ranks them, and bills, with the same kind of formula as the idea feed:
--
--   points = engagement (long-time accounts count most) + quality points
--   score  = points / (age_hours + offset) ^ gravity
--            x low-effort cut x staff boost x same-author spacing
--
-- Every number is a row in feed_ranking_weights (groups Polls, Mini ideas, Laws
-- and policy), so staff tune them in the Feed Ranking panel without a deploy.
--
-- Low effort never hides a post. A poll or mini idea under its floor stays in
-- New, on its link and in the asker's own list, and the asker is told why it
-- isn't in Trending or Hot (no shadow bans).
--
--   1. Weights
--   2. Quality scores (polls, mini ideas, policy drafts; bills use completeness)
--   3. Staff boosts, pins and hides (civic_rank_overrides)
--   4. Scores
--   5. The lists use the scores
--   6. Staff preview
--
-- src/quality/civicQuality.js mirrors the quality checks for the forms;
-- `npm run test:civic-ranking` keeps the two in step.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Weights
-- -----------------------------------------------------------------------------
insert into public.feed_ranking_weights
  (key, value, default_value, min_value, max_value, label, description, group_name, sort_order) values
  ('poll_voters',          1,    1,    0, 10,   'Voters (7+ days)',      'Points per voter whose account is at least a week old.', 'Polls', 300),
  ('poll_new_voters',      0.25, 0.25, 0, 10,   'Voters (new accounts)', 'Points per voter from an account under a week old. Kept small so a wave of new accounts can''t lift a poll.', 'Polls', 301),
  ('poll_recent',          2,    2,    0, 10,   'Recent voters',         'Extra points per 7+ day voter in the last 48 hours, so live questions rise.', 'Polls', 302),
  ('poll_shares',          3,    3,    0, 10,   'Shares',                'Points per person who shared the poll.', 'Polls', 303),
  ('poll_quality',         15,   15,   0, 100,  'Question quality',      'Points for a poll that scores 100 on the question check (scaled down for lower scores).', 'Polls', 304),
  ('poll_low_effort_cut',  0.6,  0.6,  0, 1,    'Low-effort cut',        'Share of the score taken off a poll that scores 0 on the question check (less for higher scores, none at 100).', 'Polls', 305),
  ('poll_min_quality',     40,   40,   0, 100,  'Trending floor',        'Polls scoring under this stay out of Trending, World and Featured. They still show in New and on their link, and the asker is told why.', 'Polls', 306),
  ('poll_gravity',         0.8,  0.8,  0, 3,    'Gravity',               'How fast polls fade with age. 0 = never fade.', 'Polls', 307),
  ('poll_feature_quality', 70,   70,   0, 100,  'Top picks: quality',    'Polls need at least this question score to be featured by the ranking.', 'Polls', 308),
  ('poll_feature_voters',  20,   20,   0, 1000, 'Top picks: voters',     'And at least this many voters with accounts 7+ days old.', 'Polls', 309),
  ('poll_feature_slots',   6,    6,    0, 50,   'Top picks: how many',   'How many top-ranked polls are featured next to the ones staff pick. 0 = staff picks only.', 'Polls', 310),
  ('mini_sparks',          1,    1,    0, 10,   'Sparks',                'Points per spark.', 'Mini ideas', 320),
  ('mini_grows',           3,    3,    0, 10,   'Grow votes',            'Points per "grow this" vote.', 'Mini ideas', 321),
  ('mini_replies',         2,    2,    0, 10,   'Replies',               'Points per reply.', 'Mini ideas', 322),
  ('mini_quality',         6,    6,    0, 50,   'Clarity',               'Points for a mini idea that scores 100 on the clarity check.', 'Mini ideas', 323),
  ('mini_low_effort_cut',  0.6,  0.6,  0, 1,    'Low-effort cut',        'Share of the score taken off a mini idea that scores 0 on the clarity check.', 'Mini ideas', 324),
  ('mini_min_quality',     35,   35,   0, 100,  'Hot floor',             'Mini ideas scoring under this stay out of Hot. They still show in New, and the author is told why.', 'Mini ideas', 325),
  ('mini_gravity',         1.3,  1.3,  0, 3,    'Gravity',               'How fast mini ideas fade with age.', 'Mini ideas', 326),
  ('bill_voters',          1,    1,    0, 10,   'Bill voters',           'Points per 7+ day voter on a bill (new accounts count a quarter).', 'Laws and policy', 340),
  ('bill_reasons',         2,    2,    0, 10,   'Bill reasons',          'Points per written reason on a bill.', 'Laws and policy', 341),
  ('bill_followers',       2,    2,    0, 10,   'Bill followers',        'Points per person following a bill.', 'Laws and policy', 342),
  ('bill_complete',        20,   20,   0, 100,  'Full write-up',         'Points for a bill with a full write-up: a long summary, key points, two or more points each way, two or more sources, a contact link and a next step.', 'Laws and policy', 343),
  ('bill_thin_cut',        0.5,  0.5,  0, 1,    'Thin write-up cut',     'Share of the score taken off a bill with the thinnest write-up that can be published.', 'Laws and policy', 344),
  ('bill_soon',            15,   15,   0, 100,  'Vote coming up',        'Points for a bill whose next step is in the next 14 days.', 'Laws and policy', 345),
  ('bill_gravity',         0.4,  0.4,  0, 3,    'Bill gravity',          'How fast bills fade, counted from the latest stage change.', 'Laws and policy', 346),
  ('policy_signatures',    2,    2,    0, 10,   'Policy signatures',     'Points per signature on a policy draft.', 'Laws and policy', 350),
  ('policy_quality',       20,   20,   0, 100,  'Policy quality',        'Points for a policy draft that scores 100 on the draft check.', 'Laws and policy', 351),
  ('policy_low_effort_cut', 0.6, 0.6,  0, 1,    'Policy low-effort cut', 'Share of the score taken off a policy draft that scores 0 on the draft check.', 'Laws and policy', 352),
  ('policy_gravity',       0.6,  0.6,  0, 3,    'Policy gravity',        'How fast policy drafts fade, counted from the latest edit.', 'Laws and policy', 353)
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- 2. Quality scores
-- -----------------------------------------------------------------------------

-- Leading or insulting wording, for polls.
create function public.woi_is_leading(p text)
returns boolean language sql immutable as $$
  select lower(coalesce(p, '')) ~ '(obviously|everyone knows|everybody knows|don.?t you (agree|think)|wouldn.?t you agree|isn.?t it (true|obvious)|only an idiot|any idiot|of course|stupid|idiots?|morons?|clearly the best|clearly the worst)';
$$;

-- A poll's question check, out of 100.
create function public.woi_poll_quality(p_question text, p_details text, p_kind text, p_options text[], p_topic text)
returns jsonb language plpgsql immutable as $$
declare
  v_q text := trim(coalesce(p_question, ''));
  v_d text := trim(coalesce(p_details, ''));
  wq integer := public.woi_word_count(v_q);
  wd integer := public.woi_word_count(v_d);
  -- Choices with at least two characters: "A" and "B" say nothing.
  n integer := (select count(*)::integer from unnest(coalesce(p_options, '{}')) o where length(trim(o)) >= 2);
  c_question integer := 0; c_context integer := 0; c_choices integer := 0; c_topic integer := 0; c_fair integer := 0; c_clean integer := 0;
begin
  c_question := case when wq between 5 and 30 and (p_kind = 'scale' or v_q ~ '[?？؟]\s*$') then 25
                     when wq between 5 and 30 then 15
                     when wq >= 3 then 8 else 0 end;
  c_context := case when wd >= 20 then 25 when wd >= 8 then 12 else 0 end;
  if p_kind in ('yes_no', 'scale') then
    c_choices := 20;
  else
    c_choices := case when n >= 3 then 12 when n = 2 then 8 else 0 end
      + case when exists (select 1 from unnest(coalesce(p_options, '{}')) o
                          where lower(trim(o)) ~ '^(other|none|none of (these|the above)|not sure|unsure|don.?t know|no opinion|neither|undecided|something else)')
             then 8 else 0 end;
  end if;
  c_topic := case when coalesce(p_topic, 'general') <> 'general' then 10 else 0 end;
  c_fair := case when public.woi_is_leading(v_q || ' ' || v_d) then 0 else 10 end;
  c_clean := case when public.woi_is_shouting(v_q || ' ' || v_d, 15)
                    or cardinality(public.woi_spam_signals(v_q || ' ' || v_d || ' ' || array_to_string(coalesce(p_options, '{}'), ' '))) > 0
                  then 0 else 10 end;
  return jsonb_build_object(
    'score', c_question + c_context + c_choices + c_topic + c_fair + c_clean,
    'checks', jsonb_build_array(
      jsonb_build_object('key', 'question', 'points', c_question, 'max', 25),
      jsonb_build_object('key', 'context', 'points', c_context, 'max', 25),
      jsonb_build_object('key', 'choices', 'points', c_choices, 'max', 20),
      jsonb_build_object('key', 'topic', 'points', c_topic, 'max', 10),
      jsonb_build_object('key', 'fair', 'points', c_fair, 'max', 10),
      jsonb_build_object('key', 'clean', 'points', c_clean, 'max', 10)));
end $$;

-- A mini idea's clarity check, out of 100.
create function public.woi_mini_quality(p_body text, p_topic text)
returns jsonb language plpgsql immutable as $$
declare
  v text := trim(coalesce(p_body, ''));
  w integer := public.woi_word_count(v);
  c_length integer; c_purpose integer := 0; c_topic integer := 0; c_words integer := 0; c_clean integer := 0;
begin
  c_length := case when w between 8 and 60 then 35 when w between 5 and 7 then 20 when w >= 3 then 8 else 0 end;
  if lower(v) ~ '(^|[^a-z])(for|so|to|because|help|helps|lets|would|could|instead|without|using|with)([^a-z]|$)' then c_purpose := 25; end if;
  c_topic := case when coalesce(p_topic, 'general') <> 'general' then 15 else 0 end;
  if w >= 3 and public.woi_unique_word_ratio(v) >= 0.6 then c_words := 10; end if;
  if not public.woi_is_shouting(v, 15) and cardinality(public.woi_spam_signals(v)) = 0 then c_clean := 15; end if;
  return jsonb_build_object(
    'score', c_length + c_purpose + c_topic + c_words + c_clean,
    'checks', jsonb_build_array(
      jsonb_build_object('key', 'length', 'points', c_length, 'max', 35),
      jsonb_build_object('key', 'purpose', 'points', c_purpose, 'max', 25),
      jsonb_build_object('key', 'topic', 'points', c_topic, 'max', 15),
      jsonb_build_object('key', 'words', 'points', c_words, 'max', 10),
      jsonb_build_object('key', 'clean', 'points', c_clean, 'max', 15)));
end $$;

-- A policy draft's check, out of 100.
create function public.woi_policy_quality(p_title text, p_summary text, p_body text, p_scope text, p_place text)
returns jsonb language plpgsql immutable as $$
declare
  v_s text := coalesce(p_summary, '');
  v_b text := coalesce(p_body, '');
  v_text text := lower(v_s || ' ' || v_b);
  ws integer := public.woi_word_count(v_s);
  wb integer := public.woi_word_count(v_b);
  v_sections integer;
  c_summary integer; c_depth integer; c_sections integer; c_place integer := 0; c_problem integer := 0; c_how integer := 0; c_own integer := 0;
begin
  v_sections := (select count(*) from regexp_matches(v_b, '(^|\n)\s*(#{1,4}\s|section\s+[0-9]|sec\.\s*[0-9]|[0-9]{1,2}[.)]\s)', 'gi'));
  c_summary := case when ws >= 25 then 20 when ws >= 10 then 10 else 0 end;
  c_depth := case when wb >= 300 then 25 when wb >= 120 then 15 when wb >= 40 then 6 else 0 end;
  c_sections := case when v_sections >= 3 then 15 when v_sections >= 1 then 7 else 0 end;
  if coalesce(p_scope, '') in ('global', 'organization') or trim(coalesce(p_place, '')) <> '' then c_place := 10; end if;
  if v_text ~ '(^|[^a-z])(problem|issue|because|today|currently|right now|lack|shortage|cannot|can.?t|too expensive|unsafe|families|residents|students|workers|communit)' then c_problem := 10; end if;
  if v_text ~ '(cost|fund|budget|pay for|paid for|enforce|penalt|fine[sd]? |report|deadline|takes effect|effective date|within [0-9]+|by 20[0-9]{2})' then c_how := 10; end if;
  if wb >= 40 and public.woi_unique_word_ratio(v_b) >= 0.35 and not public.woi_is_shouting(v_b, 30) then c_own := 10; end if;
  return jsonb_build_object(
    'score', c_summary + c_depth + c_sections + c_place + c_problem + c_how + c_own,
    'checks', jsonb_build_array(
      jsonb_build_object('key', 'summary', 'points', c_summary, 'max', 20),
      jsonb_build_object('key', 'depth', 'points', c_depth, 'max', 25),
      jsonb_build_object('key', 'sections', 'points', c_sections, 'max', 15),
      jsonb_build_object('key', 'place', 'points', c_place, 'max', 10),
      jsonb_build_object('key', 'problem', 'points', c_problem, 'max', 10),
      jsonb_build_object('key', 'how', 'points', c_how, 'max', 10),
      jsonb_build_object('key', 'own', 'points', c_own, 'max', 10)));
end $$;

-- A bill's write-up, 0 to 1. Bills are written by staff, so this is about how
-- complete the write-up is, not effort.
create function public.woi_bill_completeness(b public.bills)
returns numeric language sql immutable as $$
  select (
      (case when length(b.summary) >= 200 then 1 else 0 end)
    + (case when jsonb_array_length(b.key_points) >= 2 then 1 else 0 end)
    + (case when jsonb_array_length(b.case_for) >= 2 then 1 else 0 end)
    + (case when jsonb_array_length(b.case_against) >= 2 then 1 else 0 end)
    + (case when jsonb_array_length(b.sources) >= 2 then 1 else 0 end)
    + (case when b.contact_url is not null then 1 else 0 end)
    + (case when b.next_step_at is not null or b.stage in ('signed', 'enacted', 'vetoed', 'failed', 'withdrawn') then 1 else 0 end)
  )::numeric / 7;
$$;

alter table public.polls add column quality_score integer, add column quality_report jsonb;
alter table public.mini_ideas add column quality_score integer;
alter table public.policy_drafts add column quality_score integer;

-- Polls: options are added after the poll row, so score after either changes.
create function public.woi_poll_rescore(p_poll uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  select public.woi_poll_quality(p.question, p.details, p.kind,
           (select coalesce(array_agg(o.label order by o.sort), '{}') from public.poll_options o where o.poll_id = p.id), p.topic)
    into r from public.polls p where p.id = p_poll;
  if r is not null then
    update public.polls set quality_score = (r->>'score')::integer, quality_report = r where id = p_poll;
  end if;
end $$;
revoke execute on function public.woi_poll_rescore(uuid) from public, anon, authenticated;

create function public.woi_poll_rescore_trg()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'poll_options' then
    perform public.woi_poll_rescore(new.poll_id);
  else
    perform public.woi_poll_rescore(new.id);
  end if;
  return null;
end $$;
revoke execute on function public.woi_poll_rescore_trg() from public, anon, authenticated;
create trigger trg_polls_rescore after insert or update of question, details, kind, topic on public.polls
  for each row execute function public.woi_poll_rescore_trg();
create trigger trg_poll_options_rescore after insert or update of label on public.poll_options
  for each row execute function public.woi_poll_rescore_trg();

create function public.woi_mini_rescore_trg()
returns trigger language plpgsql as $$
begin
  new.quality_score := (public.woi_mini_quality(new.body, new.topic)->>'score')::integer;
  return new;
end $$;
create trigger trg_mini_ideas_rescore before insert or update of body, topic on public.mini_ideas
  for each row execute function public.woi_mini_rescore_trg();

create function public.woi_policy_rescore_trg()
returns trigger language plpgsql as $$
begin
  new.quality_score := (public.woi_policy_quality(new.title, new.summary, new.body, new.scope, new.place)->>'score')::integer;
  return new;
end $$;
create trigger trg_policy_drafts_rescore before insert or update of title, summary, body, scope, place on public.policy_drafts
  for each row execute function public.woi_policy_rescore_trg();

-- Score what is already there (setting only the score leaves other triggers be).
select public.woi_poll_rescore(id) from public.polls;
update public.mini_ideas set quality_score = (public.woi_mini_quality(body, topic)->>'score')::integer;
update public.policy_drafts set quality_score = (public.woi_policy_quality(title, summary, body, scope, place)->>'score')::integer;

-- The forms' live check, same as the database runs.
create function public.poll_quality_check(p_question text, p_details text default '', p_kind text default 'choice',
                                          p_options text[] default '{}', p_topic text default 'general')
returns jsonb language sql stable security definer set search_path = public as $$
  select public.woi_poll_quality(p_question, p_details, p_kind,
           case when p_kind = 'yes_no' then array['Yes', 'No', 'Not sure']
                when p_kind = 'scale' then array['Strongly disagree', 'Disagree', 'Not sure', 'Agree', 'Strongly agree']
                else p_options end, p_topic)
      || jsonb_build_object('floor', (select value from public.feed_ranking_weights where key = 'poll_min_quality'));
$$;

-- -----------------------------------------------------------------------------
-- 3. Staff boosts, pins and hides
-- -----------------------------------------------------------------------------
create table public.civic_rank_overrides (
  kind       text not null check (kind in ('poll', 'mini', 'bill', 'policy')),
  target_id  uuid not null,
  pinned     boolean not null default false,
  pin_until  timestamptz,
  -- Multiplier on the score: 1 = neutral, above 1 = boost, below 1 = demote.
  boost      numeric not null default 1 check (boost >= 0 and boost <= 10),
  -- Left out of Trending, Hot and Top picks; still on New and its link.
  hidden     boolean not null default false,
  note       text check (length(note) <= 400),
  set_by     uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (kind, target_id)
);
alter table public.civic_rank_overrides enable row level security;
create policy civic_rank_overrides_staff_read on public.civic_rank_overrides for select to authenticated
  using ((select public.woi_is_staff(auth.uid())));
revoke insert, update, delete on public.civic_rank_overrides from anon, authenticated;

create function public.civic_rank_set(p_kind text, p_id uuid, p_boost numeric default 1, p_hidden boolean default false,
                                      p_pin_days integer default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can change the ranking.'; end if;
  if p_kind not in ('poll', 'mini', 'bill', 'policy') then raise exception 'unknown kind %', p_kind; end if;
  insert into public.civic_rank_overrides (kind, target_id, pinned, pin_until, boost, hidden, note, set_by, updated_at)
  values (p_kind, p_id, coalesce(p_pin_days, 0) > 0,
          case when coalesce(p_pin_days, 0) > 0 then now() + make_interval(days => least(p_pin_days, 90)) end,
          least(greatest(coalesce(p_boost, 1), 0), 10), coalesce(p_hidden, false), left(p_note, 400), auth.uid(), now())
  -- p_pin_days: null keeps the current pin, 0 unpins, more pins for that many days.
  on conflict (kind, target_id) do update set
    pinned = case when p_pin_days is null then civic_rank_overrides.pinned else excluded.pinned end,
    pin_until = case when p_pin_days is null then civic_rank_overrides.pin_until else excluded.pin_until end,
    boost = excluded.boost, hidden = excluded.hidden, note = excluded.note, set_by = excluded.set_by, updated_at = now();
end $$;

create function public.civic_rank_clear(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can change the ranking.'; end if;
  delete from public.civic_rank_overrides where kind = p_kind and target_id = p_id;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Scores. Internal: they read staff-only overrides, so only the list
--    functions below call them.
-- -----------------------------------------------------------------------------
create function public.woi_poll_rank_scores()
returns table (poll_id uuid, score numeric, quality integer, listed boolean, hidden boolean, boost numeric,
               top_pick boolean, engagement numeric, quality_pts numeric, low_effort_mult numeric,
               time_decay numeric, spacing_mult numeric, gap numeric)
language sql stable security definer set search_path = public as $$
  with w as (
    select
      coalesce(max(value) filter (where key = 'poll_voters'), 1)           as voters,
      coalesce(max(value) filter (where key = 'poll_new_voters'), 0.25)    as new_voters,
      coalesce(max(value) filter (where key = 'poll_recent'), 2)           as recent,
      coalesce(max(value) filter (where key = 'poll_shares'), 3)           as shares,
      coalesce(max(value) filter (where key = 'poll_quality'), 15)         as quality,
      coalesce(max(value) filter (where key = 'poll_low_effort_cut'), 0.6) as cut,
      coalesce(max(value) filter (where key = 'poll_min_quality'), 40)     as min_quality,
      coalesce(max(value) filter (where key = 'poll_gravity'), 0.8)        as gravity,
      coalesce(max(value) filter (where key = 'poll_feature_quality'), 70) as feature_quality,
      coalesce(max(value) filter (where key = 'poll_feature_voters'), 20)  as feature_voters,
      coalesce(max(value) filter (where key = 'poll_feature_slots'), 6)    as feature_slots
    from public.feed_ranking_weights
  ),
  parts as (
    select p.id, coalesce(p.created_by, p.id) as asker, p.status, p.held_at, p.is_featured, p.curated, p.voters_established,
      coalesce(p.quality_score, 0) as q,
      coalesce(o.hidden, false) as hidden,
      coalesce(o.boost, 1)::numeric as boost,
      greatest(p.voters_established * w.voters + greatest(p.voters - p.voters_established, 0) * w.new_voters
               + coalesce(r.recent, 0) * w.recent + p.shares * w.shares, 0)::numeric as engagement,
      (coalesce(p.quality_score, 0) / 100.0 * w.quality)::numeric as quality_pts,
      (1 - w.cut * (1 - least(coalesce(p.quality_score, 0), 100) / 100.0))::numeric as low_effort_mult,
      (1 / power(greatest(extract(epoch from (now() - p.created_at)) / 3600.0 + 4, 0.1), w.gravity))::numeric as time_decay,
      -- How far everyone and 7+ day accounts differ, in points, on the answer
      -- where they differ most. A big gap means a wave of new accounts.
      (select coalesce(max(abs(op.votes * 100.0 / greatest(p.voters, 1) - op.votes_established * 100.0 / greatest(p.voters_established, 1))), 0)
         from public.poll_options op where op.poll_id = p.id)::numeric as gap,
      (coalesce(p.quality_score, 0) >= w.min_quality or p.curated) as good_enough,
      w.feature_quality, w.feature_voters, w.feature_slots
    from public.polls p
    cross join w
    left join public.civic_rank_overrides o on o.kind = 'poll' and o.target_id = p.id
    left join lateral (select count(distinct v.user_id)::int recent from public.poll_votes v
                       where v.poll_id = p.id and v.established and v.created_at > now() - interval '48 hours') r on true
    where p.status <> 'removed'
  ),
  pre as (
    select x.*, (1 + x.engagement + x.quality_pts) * x.time_decay * x.low_effort_mult * x.boost as pre_score
    from parts x
  ),
  spaced as (
    select s.*, power(0.6, (row_number() over (partition by s.asker order by s.pre_score desc) - 1)::numeric)::numeric as spacing_mult
    from pre s
  ),
  final as (
    select s.*, s.pre_score * s.spacing_mult as score,
      (s.good_enough and not s.hidden and s.held_at is null) as listed,
      (s.status = 'open' and s.held_at is null and not s.hidden and not s.is_featured
        and s.q >= s.feature_quality and s.voters_established >= s.feature_voters and s.gap <= 15) as can_pick
    from spaced s
  ),
  picks as (
    select f.id, row_number() over (order by f.score desc) as n, f.feature_slots
    from final f where f.can_pick
  )
  select f.id, f.score, f.q, f.listed, f.hidden, f.boost,
         exists (select 1 from picks k where k.id = f.id and k.n <= k.feature_slots),
         f.engagement, f.quality_pts, f.low_effort_mult, f.time_decay, f.spacing_mult, f.gap
  from final f;
$$;
revoke execute on function public.woi_poll_rank_scores() from public, anon, authenticated;

create function public.woi_mini_rank_scores()
returns table (mini_id uuid, score numeric, quality integer, listed boolean, pinned boolean, hidden boolean, boost numeric,
               engagement numeric, quality_pts numeric, low_effort_mult numeric, time_decay numeric, spacing_mult numeric)
language sql stable security definer set search_path = public as $$
  with w as (
    select
      coalesce(max(value) filter (where key = 'mini_sparks'), 1)           as sparks,
      coalesce(max(value) filter (where key = 'mini_grows'), 3)            as grows,
      coalesce(max(value) filter (where key = 'mini_replies'), 2)          as replies,
      coalesce(max(value) filter (where key = 'mini_quality'), 6)          as quality,
      coalesce(max(value) filter (where key = 'mini_low_effort_cut'), 0.6) as cut,
      coalesce(max(value) filter (where key = 'mini_min_quality'), 35)     as min_quality,
      coalesce(max(value) filter (where key = 'mini_gravity'), 1.3)        as gravity
    from public.feed_ranking_weights
  ),
  parts as (
    select m.id, coalesce(m.author_id, m.id) as author_key, m.held_at,
      coalesce(m.quality_score, 0) as q,
      coalesce(o.pinned and (o.pin_until is null or o.pin_until > now()), false) as pinned,
      coalesce(o.hidden, false) as hidden,
      coalesce(o.boost, 1)::numeric as boost,
      (m.sparks * w.sparks + m.grows * w.grows + m.replies * w.replies)::numeric as engagement,
      (coalesce(m.quality_score, 0) / 100.0 * w.quality)::numeric as quality_pts,
      (1 - w.cut * (1 - least(coalesce(m.quality_score, 0), 100) / 100.0))::numeric as low_effort_mult,
      (1 / power(greatest(extract(epoch from (now() - m.created_at)) / 3600.0 + 2, 0.1), w.gravity))::numeric as time_decay,
      (coalesce(m.quality_score, 0) >= w.min_quality or m.ready_at is not null or m.promoted_idea_id is not null) as good_enough
    from public.mini_ideas m
    cross join w
    left join public.civic_rank_overrides o on o.kind = 'mini' and o.target_id = m.id
  ),
  pre as (
    select x.*, (1 + x.engagement + x.quality_pts) * x.time_decay * x.low_effort_mult * x.boost as pre_score from parts x
  ),
  spaced as (
    select s.*, power(0.6, (row_number() over (partition by s.author_key order by s.pre_score desc) - 1)::numeric)::numeric as spacing_mult
    from pre s
  )
  select id, pre_score * spacing_mult, q, (good_enough and not hidden and held_at is null), pinned, hidden, boost,
         engagement, quality_pts, low_effort_mult, time_decay, spacing_mult
  from spaced;
$$;
revoke execute on function public.woi_mini_rank_scores() from public, anon, authenticated;

create function public.woi_bill_rank_scores()
returns table (bill_id uuid, score numeric, completeness numeric, pinned boolean, hidden boolean, boost numeric,
               engagement numeric, complete_pts numeric, soon_pts numeric, thin_mult numeric, time_decay numeric)
language sql stable security definer set search_path = public as $$
  with w as (
    select
      coalesce(max(value) filter (where key = 'bill_voters'), 1)      as voters,
      coalesce(max(value) filter (where key = 'bill_reasons'), 2)     as reasons,
      coalesce(max(value) filter (where key = 'bill_followers'), 2)   as followers,
      coalesce(max(value) filter (where key = 'bill_complete'), 20)   as complete,
      coalesce(max(value) filter (where key = 'bill_thin_cut'), 0.5)  as cut,
      coalesce(max(value) filter (where key = 'bill_soon'), 15)       as soon,
      coalesce(max(value) filter (where key = 'bill_gravity'), 0.4)   as gravity
    from public.feed_ranking_weights
  ),
  parts as (
    select b.id,
      public.woi_bill_completeness(b) as c,
      coalesce(o.pinned and (o.pin_until is null or o.pin_until > now()), false) as pinned,
      coalesce(o.hidden, false) as hidden,
      coalesce(o.boost, 1)::numeric as boost,
      (b.voters_established * w.voters + greatest(b.supports + b.opposes + b.unsures - b.voters_established, 0) * w.voters * 0.25
       + coalesce(rs.n, 0) * w.reasons + b.followers * w.followers)::numeric as engagement,
      (public.woi_bill_completeness(b) * w.complete)::numeric as complete_pts,
      (case when b.next_step_at between current_date and current_date + 14 then w.soon else 0 end)::numeric as soon_pts,
      (1 - w.cut * (1 - public.woi_bill_completeness(b)))::numeric as thin_mult,
      (1 / power(greatest(extract(epoch from (now() - greatest(coalesce(b.published_at, b.created_at), coalesce(u.last_at, b.created_at)))) / 3600.0 + 24, 0.1),
                 w.gravity))::numeric as time_decay
    from public.bills b
    cross join w
    left join public.civic_rank_overrides o on o.kind = 'bill' and o.target_id = b.id
    left join lateral (select count(*)::int n from public.bill_votes v where v.bill_id = b.id and v.reason is not null and v.held_at is null) rs on true
    left join lateral (select max(bu.created_at) last_at from public.bill_updates bu where bu.bill_id = b.id) u on true
  )
  select id, (1 + engagement + complete_pts + soon_pts) * time_decay * thin_mult * boost, c, pinned, hidden, boost,
         engagement, complete_pts, soon_pts, thin_mult, time_decay
  from parts;
$$;
revoke execute on function public.woi_bill_rank_scores() from public, anon, authenticated;

create function public.woi_policy_rank_scores()
returns table (draft_id uuid, score numeric, quality integer, pinned boolean, hidden boolean, boost numeric,
               engagement numeric, quality_pts numeric, low_effort_mult numeric, time_decay numeric, spacing_mult numeric)
language sql stable security definer set search_path = public as $$
  with w as (
    select
      coalesce(max(value) filter (where key = 'policy_signatures'), 2)       as signatures,
      coalesce(max(value) filter (where key = 'policy_quality'), 20)         as quality,
      coalesce(max(value) filter (where key = 'policy_low_effort_cut'), 0.6) as cut,
      coalesce(max(value) filter (where key = 'policy_gravity'), 0.6)        as gravity
    from public.feed_ranking_weights
  ),
  parts as (
    select d.id, coalesce(d.author_id, d.id) as author_key,
      coalesce(d.quality_score, 0) as q,
      coalesce(o.pinned and (o.pin_until is null or o.pin_until > now()), false) as pinned,
      coalesce(o.hidden, false) as hidden,
      coalesce(o.boost, 1)::numeric as boost,
      (d.signatures * w.signatures)::numeric as engagement,
      (coalesce(d.quality_score, 0) / 100.0 * w.quality)::numeric as quality_pts,
      (1 - w.cut * (1 - least(coalesce(d.quality_score, 0), 100) / 100.0))::numeric as low_effort_mult,
      (1 / power(greatest(extract(epoch from (now() - d.updated_at)) / 3600.0 + 12, 0.1), w.gravity))::numeric as time_decay
    from public.policy_drafts d
    cross join w
    left join public.civic_rank_overrides o on o.kind = 'policy' and o.target_id = d.id
    where d.status <> 'archived'
  ),
  pre as (
    select x.*, (1 + x.engagement + x.quality_pts) * x.time_decay * x.low_effort_mult * x.boost as pre_score from parts x
  ),
  spaced as (
    select s.*, power(0.6, (row_number() over (partition by s.author_key order by s.pre_score desc) - 1)::numeric)::numeric as spacing_mult
    from pre s
  )
  select id, pre_score * spacing_mult, q, pinned, hidden, boost, engagement, quality_pts, low_effort_mult, time_decay, spacing_mult
  from spaced;
$$;
revoke execute on function public.woi_policy_rank_scores() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. The lists use the scores
-- -----------------------------------------------------------------------------

-- Polls. Trending, World and Featured leave out low-effort polls (still in
-- New and on their link). Featured = staff picks, then the ranking's top
-- picks. The asker (and staff) see the poll's score and whether it is limited.
create or replace function public.polls_feed(p_tab text default 'trending', p_topic text default null, p_bill uuid default null,
                                             p_limit integer default 30, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_staff boolean := public.woi_is_staff(auth.uid()); v_out jsonb;
begin
  perform public.woi_polls_close_due();
  select coalesce(jsonb_agg(item order by ord), '[]'::jsonb) into v_out from (
    select jsonb_build_object(
        'id', p.id, 'question', p.question, 'details', p.details, 'kind', p.kind, 'max_choices', p.max_choices,
        'scope', p.scope, 'topic', p.topic, 'results_mode', p.results_mode, 'status', p.status, 'closes_at', p.closes_at,
        'voters', p.voters, 'shares', p.shares, 'is_featured', p.is_featured, 'curated', p.curated, 'bill_id', p.bill_id,
        'idea_id', p.idea_id, 'created_by', p.created_by, 'author_name', p.author_name, 'held_at', p.held_at,
        'removed_reason', case when p.created_by = v_uid or v_staff then p.removed_reason end,
        'is_seed', p.is_seed, 'created_at', p.created_at,
        'recent', r.recent,
        'top_pick', coalesce(s.top_pick, false),
        'limited', case when p.created_by = v_uid or v_staff then not coalesce(s.listed, false) end,
        'limited_reason', case when (p.created_by = v_uid or v_staff) and not coalesce(s.listed, false)
                               then case when s.hidden then 'staff' when p.held_at is not null then 'held' else 'low_effort' end end,
        'quality', case when p.created_by = v_uid or v_staff then p.quality_score end,
        'quality_checks', case when p.created_by = v_uid or v_staff then p.quality_report->'checks' end,
        'voted', exists (select 1 from public.poll_votes v where v.poll_id = p.id and v.user_id = v_uid),
        'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.sort), '[]'::jsonb)
                    from public.poll_options o where o.poll_id = p.id)) item,
      row_number() over (order by
        case when p_tab in ('trending', 'world') then s.score end desc nulls last,
        case when p_tab = 'closing' then p.closes_at end asc nulls last,
        case when p_tab = 'featured' then p.is_featured end desc nulls last,
        case when p_tab = 'featured' then p.featured_at end desc nulls last,
        case when p_tab = 'featured' then s.score end desc nulls last,
        p.created_at desc) ord
    from public.polls p
    left join public.woi_poll_rank_scores() s on s.poll_id = p.id
    left join lateral (select count(distinct v.user_id)::int recent from public.poll_votes v
                       where v.poll_id = p.id and v.created_at > now() - interval '48 hours') r on true
    where (p.status <> 'removed' or (p_tab = 'mine' and p.created_by = v_uid))
      and (p.held_at is null or p.created_by = v_uid or v_staff)
      and (p_topic is null or p.topic = p_topic)
      and case coalesce(p_tab, 'trending')
            when 'trending' then p.status = 'open' and coalesce(s.listed, false)
            when 'new' then p.status = 'open'
            when 'world' then p.scope = 'world' and coalesce(s.listed, false)
            when 'featured' then p.is_featured or coalesce(s.top_pick, false)
            when 'closing' then p.status = 'open' and p.closes_at is not null and coalesce(s.listed, false)
            when 'results' then p.status = 'closed'
            when 'mine' then p.created_by = v_uid or exists (select 1 from public.poll_votes v where v.poll_id = p.id and v.user_id = v_uid)
            when 'bill' then p.bill_id = p_bill
            when 'held' then v_staff and p.held_at is not null
            else true end
    order by ord
    limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
  ) z;
  return v_out;
end $$;

-- Mini ideas. Hot is ranked and leaves out low-effort ones (still in New).
-- Runs as the definer now, so it hides held posts itself, like the read rule.
drop function public.mini_ideas_feed(text, text, integer, integer);
create function public.mini_ideas_feed(p_sort text default 'hot', p_topic text default null, p_limit integer default 40, p_offset integer default 0)
returns table (
  id uuid, author_id uuid, author_name text, author_avatar text, body text, topic text, sparks integer, grows integer,
  replies integer, ready_at timestamptz, promoted_idea_id uuid, held_at timestamptz, is_seed boolean, created_at timestamptz,
  my_spark boolean, my_grow boolean, grow_goal integer, quality integer, limited boolean
) language sql stable security definer set search_path = public as $$
  select m.id, m.author_id, m.author_name, m.author_avatar, m.body, m.topic, m.sparks, m.grows, m.replies, m.ready_at,
         m.promoted_idea_id, m.held_at, m.is_seed, m.created_at,
         exists (select 1 from public.mini_idea_reactions r where r.mini_id = m.id and r.user_id = auth.uid() and r.kind = 'spark'),
         exists (select 1 from public.mini_idea_reactions r where r.mini_id = m.id and r.user_id = auth.uid() and r.kind = 'grow'),
         (select mini_grow_goal from public.idea_bar_settings where id = 1),
         case when m.author_id = auth.uid() or public.woi_is_staff(auth.uid()) then m.quality_score end,
         case when m.author_id = auth.uid() or public.woi_is_staff(auth.uid()) then not coalesce(s.listed, false) end
  from public.mini_ideas m
  left join public.woi_mini_rank_scores() s on s.mini_id = m.id
  where (m.held_at is null or m.author_id = auth.uid() or public.woi_is_staff(auth.uid()))
    and (p_topic is null or m.topic = p_topic)
    and (coalesce(p_sort, 'hot') <> 'hot' or coalesce(s.listed, false))
    and (coalesce(p_sort, 'hot') <> 'ready' or (m.ready_at is not null and m.promoted_idea_id is null))
    and (coalesce(p_sort, 'hot') <> 'grown' or m.promoted_idea_id is not null)
    and (coalesce(p_sort, 'hot') <> 'mine' or m.author_id = auth.uid())
  order by case when coalesce(p_sort, 'hot') = 'hot' then s.pinned end desc nulls last,
           case when coalesce(p_sort, 'hot') = 'hot' then s.score else 0 end desc,
           case when p_sort = 'ready' then m.grows else 0 end desc,
           m.created_at desc
  limit least(greatest(coalesce(p_limit, 40), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Bills. Active and Following are ranked: pinned first, then the score, so a
-- bill with a thin write-up sinks and a vote coming up rises.
create or replace function public.bills_list(p_tab text default 'active', p_level text default null, p_topic text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(b) - 'curated_by'
      || jsonb_build_object('voters', b.supports + b.opposes + b.unsures,
           'stage_label', public.woi_bill_stage_label(b.stage),
           'my_stance', (select v.stance from public.bill_votes v where v.bill_id = b.id and v.user_id = auth.uid()),
           'following', exists (select 1 from public.bill_follows f where f.bill_id = b.id and f.user_id = auth.uid()),
           'polls', (select count(*) from public.polls p where p.bill_id = b.id and p.status <> 'removed' and p.held_at is null),
           'pinned', coalesce(s.pinned, false))
      || case when public.woi_is_staff(auth.uid()) then jsonb_build_object('completeness', round(s.completeness * 100)) else '{}'::jsonb end
      || case when exists (select 1 from public.bill_votes v where v.bill_id = b.id and v.user_id = auth.uid())
                   or public.woi_is_staff(auth.uid()) or b.status = 'archived'
              then '{}'::jsonb else jsonb_build_object('supports', null, 'opposes', null, 'unsures', null) end
      order by case when coalesce(p_tab, 'active') in ('active', 'following') then s.pinned end desc nulls last,
               case when coalesce(p_tab, 'active') in ('active', 'following') then s.score end desc nulls last,
               b.next_step_at nulls last, b.updated_at desc), '[]'::jsonb)
  from public.bills b
  left join public.woi_bill_rank_scores() s on s.bill_id = b.id
  where (b.status = 'published' or (b.status = 'archived' and p_tab = 'decided') or (b.status = 'draft' and p_tab = 'drafts' and public.woi_is_staff(auth.uid())))
    and (coalesce(p_tab, 'active') not in ('active', 'following') or not coalesce(s.hidden, false) or public.woi_is_staff(auth.uid()))
    and case coalesce(p_tab, 'active')
          when 'active' then b.status = 'published' and b.stage not in ('signed', 'enacted', 'vetoed', 'failed', 'withdrawn')
          when 'decided' then b.status = 'archived' or b.stage in ('signed', 'enacted', 'vetoed', 'failed', 'withdrawn')
          when 'following' then exists (select 1 from public.bill_follows f where f.bill_id = b.id and f.user_id = auth.uid())
          when 'drafts' then b.status = 'draft'
          else true end
    and (p_level is null or b.level = p_level)
    and (p_topic is null or b.topic = p_topic);
$$;

-- Policy drafts: the order for the policy desk list. The app sorts the drafts
-- it can read by this; drafts not listed here go last.
create function public.policy_drafts_ranked(p_limit integer default 100)
returns table (id uuid, score numeric, pinned boolean)
language sql stable security definer set search_path = public as $$
  select s.draft_id, s.score, s.pinned
  from public.woi_policy_rank_scores() s
  where not s.hidden
  order by s.pinned desc, s.score desc
  limit least(greatest(coalesce(p_limit, 100), 1), 200);
$$;

-- -----------------------------------------------------------------------------
-- 6. Staff preview: every item's score and its parts, best first.
-- -----------------------------------------------------------------------------
create function public.admin_civic_ranking(p_kind text default 'poll', p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200); v jsonb;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  if p_kind = 'poll' then
    select coalesce(jsonb_agg(x order by (x->>'score')::numeric desc), '[]'::jsonb) into v from (
      select to_jsonb(s) || jsonb_build_object('id', p.id, 'title', p.question, 'status', p.status, 'voters', p.voters,
               'voters_established', p.voters_established, 'is_featured', p.is_featured, 'curated', p.curated,
               'checks', p.quality_report->'checks', 'example', p.is_seed, 'created_at', p.created_at,
               'note', (select o.note from public.civic_rank_overrides o where o.kind = 'poll' and o.target_id = p.id)) x
      from public.woi_poll_rank_scores() s join public.polls p on p.id = s.poll_id
      order by s.score desc limit v_limit) z;
  elsif p_kind = 'mini' then
    select coalesce(jsonb_agg(x order by (x->>'score')::numeric desc), '[]'::jsonb) into v from (
      select to_jsonb(s) || jsonb_build_object('id', m.id, 'title', m.body, 'sparks', m.sparks, 'grows', m.grows, 'replies', m.replies,
               'held', m.held_at is not null, 'example', m.is_seed, 'created_at', m.created_at,
               'checks', public.woi_mini_quality(m.body, m.topic)->'checks',
               'note', (select o.note from public.civic_rank_overrides o where o.kind = 'mini' and o.target_id = m.id)) x
      from public.woi_mini_rank_scores() s join public.mini_ideas m on m.id = s.mini_id
      order by s.score desc limit v_limit) z;
  elsif p_kind = 'bill' then
    select coalesce(jsonb_agg(x order by (x->>'score')::numeric desc), '[]'::jsonb) into v from (
      select to_jsonb(s) || jsonb_build_object('id', b.id, 'title', b.title, 'status', b.status, 'stage', b.stage,
               'voters', b.supports + b.opposes + b.unsures, 'followers', b.followers, 'next_step_at', b.next_step_at,
               'example', b.is_seed,
               'note', (select o.note from public.civic_rank_overrides o where o.kind = 'bill' and o.target_id = b.id)) x
      from public.woi_bill_rank_scores() s join public.bills b on b.id = s.bill_id
      order by s.score desc limit v_limit) z;
  elsif p_kind = 'policy' then
    select coalesce(jsonb_agg(x order by (x->>'score')::numeric desc), '[]'::jsonb) into v from (
      select to_jsonb(s) || jsonb_build_object('id', d.id, 'title', d.title, 'status', d.status, 'signatures', d.signatures,
               'example', d.is_seed, 'checks', public.woi_policy_quality(d.title, d.summary, d.body, d.scope, d.place)->'checks',
               'note', (select o.note from public.civic_rank_overrides o where o.kind = 'policy' and o.target_id = d.id)) x
      from public.woi_policy_rank_scores() s join public.policy_drafts d on d.id = s.draft_id
      order by s.score desc limit v_limit) z;
  else
    raise exception 'unknown kind %', p_kind;
  end if;
  return v;
end $$;
