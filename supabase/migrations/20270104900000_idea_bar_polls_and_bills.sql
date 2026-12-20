-- =============================================================================
-- World of Ideas: the idea bar, mini ideas, polls, and laws and bills
-- =============================================================================
-- Four parts, each behind its own wave switch (all start off):
--
--   idea_quality  The idea bar. Every new idea gets a score out of 100 from
--                 plain checks (a clear title, a one-line pitch, enough detail,
--                 the problem, how it works, a first step, specifics, its own
--                 words). Ideas under the bar are not rejected: the post form
--                 offers to post them as a mini idea instead, or to add more.
--                 Spam signs (lots of links, ad wording, "DM me on WhatsApp",
--                 shouting, repeats, the same text twice, bursts from new
--                 accounts) don't block anything either: the idea is posted,
--                 kept out of the ranked feed, and a moderator takes a quick
--                 look. Trusted members (Trust 300+) and staff skip the spam
--                 signs. Machines score and flag; people decide.
--   mini_ideas    Mini ideas. Quick ideas in 280 characters. People spark the
--                 ones they like and press "Grow it" on the ones they'd help
--                 build. At 5 grows the author is asked to turn it into a full
--                 idea; if they haven't after 14 days, anyone who grew it can
--                 adopt it, with credit to the author.
--   polls         Polls. Community and world questions anyone can ask. Single
--                 choice, several choices, yes/no, or agree/disagree. Results
--                 show after you vote (or live), side by side for everyone and
--                 for accounts 7+ days old, so a pile-on of new accounts is
--                 visible. Voters can add their country (optional) for the
--                 world view; a country shows only with 10+ voters. Every poll
--                 has a share card.
--   bills         Laws and bills. Staff curate real bills and ballot measures
--                 with a plain-language summary, the case for and against with
--                 sources, and where the bill is now. Members say support,
--                 oppose or not sure (with an optional one-line reason, shown
--                 without names), say if they live where it applies, follow
--                 it for stage updates, and answer curated polls about it.
--                 Nonpartisan: bills and measures, never candidates or parties.
--
-- Writes go through the functions below (security definer). Members cannot
-- write these tables directly, ballots are secret (totals only), and every
-- free-text field runs through the same safety check as posts.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Switches and settings
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('idea_quality', 'Idea quality bar', 'New ideas need a score of 50 out of 100 from simple checks; thinner ones are offered as mini ideas. Spam signs send an idea to a quick moderator check.', 'off', 160),
  ('mini_ideas',   'Mini ideas',       'Quick 280-character ideas. Spark, grow and adopt them into full ideas.', 'off', 170),
  ('polls',        'Polls',            'Community and world polls with results by country and share cards.', 'off', 180),
  ('bills',        'Laws and bills',   'Curated real bills with summaries, both sides, support/oppose votes and curated polls.', 'off', 190)
on conflict (key) do nothing;

insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m0', 'idea_quality', 'on', 'Keep the feed worth reading from day one'),
  ('m0', 'mini_ideas', 'on', 'Gives thin ideas a home instead of a rejection'),
  ('m0', 'polls', 'staff', 'Staff seed a few good polls first'),
  ('m1', 'polls', 'on', 'Polls are the easiest thing to share'),
  ('m1', 'bills', 'on', 'Have 5 or more curated bills ready before this opens')
on conflict do nothing;

create table public.idea_bar_settings (
  id               integer primary key default 1 check (id = 1),
  bar              integer not null default 50 check (bar between 0 and 100),
  trusted_trust    integer not null default 300 check (trusted_trust >= 0),
  mini_grow_goal   integer not null default 5 check (mini_grow_goal between 1 and 1000),
  mini_adopt_days  integer not null default 14 check (mini_adopt_days between 1 and 365),
  mini_daily       integer not null default 10 check (mini_daily between 1 and 200),
  poll_daily       integer not null default 3 check (poll_daily between 1 and 100),
  country_min      integer not null default 10 check (country_min between 3 and 1000),
  report_hold_at   integer not null default 3 check (report_hold_at between 1 and 100),
  updated_by       uuid references public.profiles(id) on delete set null,
  updated_at       timestamptz not null default now()
);
insert into public.idea_bar_settings (id) values (1);
alter table public.idea_bar_settings enable row level security;
create policy idea_bar_settings_read on public.idea_bar_settings for select using (true);
revoke insert, update, delete on public.idea_bar_settings from anon, authenticated;

create function public.woi_bar_setting(p_key text)
returns integer language sql stable security definer set search_path = public as $$
  select (to_jsonb(s) ->> p_key)::integer from public.idea_bar_settings s where s.id = 1;
$$;

create function public.set_idea_bar_settings(p jsonb)
returns public.idea_bar_settings language plpgsql security definer set search_path = public as $$
declare r public.idea_bar_settings;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  update public.idea_bar_settings set
    bar             = coalesce((p->>'bar')::integer, bar),
    trusted_trust   = coalesce((p->>'trusted_trust')::integer, trusted_trust),
    mini_grow_goal  = coalesce((p->>'mini_grow_goal')::integer, mini_grow_goal),
    mini_adopt_days = coalesce((p->>'mini_adopt_days')::integer, mini_adopt_days),
    mini_daily      = coalesce((p->>'mini_daily')::integer, mini_daily),
    poll_daily      = coalesce((p->>'poll_daily')::integer, poll_daily),
    country_min     = coalesce((p->>'country_min')::integer, country_min),
    report_hold_at  = coalesce((p->>'report_hold_at')::integer, report_hold_at),
    updated_by = auth.uid(), updated_at = now()
  where id = 1 returning * into r;
  return r;
end $$;

-- A real person who may vote or react: signed in, confirmed email, not banned,
-- not a demo account. (Polls and bills skip the vote board's 7-day rule so a
-- shared link works for newcomers; results show established accounts apart.)
create function public.woi_civic_why_not(p_user uuid)
returns text language plpgsql stable security definer set search_path = public, auth as $$
declare p public.profiles; v_confirmed timestamptz;
begin
  if p_user is null then return 'Sign in to vote.'; end if;
  select * into p from public.profiles where id = p_user;
  if not found then return 'Sign in to vote.'; end if;
  if p.is_banned then return 'Your account can''t take part right now.'; end if;
  if p.is_seed then return 'Example accounts can''t vote.'; end if;
  select email_confirmed_at into v_confirmed from auth.users where id = p_user;
  if v_confirmed is null then return 'Confirm your email first.'; end if;
  return null;
end $$;

-- Account old enough that its vote counts as "established" (same number of
-- days as the vote board, commons_settings.vote_min_days).
create function public.woi_is_established(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.created_at <= now() - make_interval(days => (select vote_min_days from public.commons_settings where id = 1))
                   from public.profiles p where p.id = p_user), false);
$$;

create function public.woi_account_age_hours(p_user uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select extract(epoch from now() - p.created_at) / 3600 from public.profiles p where p.id = p_user), 0);
$$;

create function public.woi_is_trusted(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and (public.woi_is_staff(p_user)
      or public.woi_trust_score(p_user) >= (select trusted_trust from public.idea_bar_settings where id = 1));
$$;

-- -----------------------------------------------------------------------------
-- 1. Text checks. Mirrored in src/quality/ideaQuality.js so the post form can
--    show the score as people type; test:idea-bar keeps the two in step.
-- -----------------------------------------------------------------------------

-- Words: whitespace-separated pieces with at least one character that isn't
-- ASCII punctuation (so any language counts).
create function public.woi_word_count(p text)
returns integer language sql immutable as $$
  select count(*)::integer from regexp_split_to_table(coalesce(p, ''), '\s+') w where w ~ '[^!-/:-@\[-`{-~]';
$$;

create function public.woi_unique_word_ratio(p text)
returns numeric language sql immutable as $$
  select case when count(*) = 0 then 0 else count(distinct x)::numeric / count(*) end
  from (select regexp_replace(lower(w), '^[!-/:-@\[-`{-~]+|[!-/:-@\[-`{-~]+$', '', 'g') x
        from regexp_split_to_table(coalesce(p, ''), '\s+') w where w ~ '[^!-/:-@\[-`{-~]') t;
$$;

create function public.woi_is_shouting(p text, p_min integer default 30)
returns boolean language sql immutable as $$
  select length(regexp_replace(coalesce(p, ''), '[^A-Za-z]', '', 'g')) >= p_min
     and length(regexp_replace(coalesce(p, ''), '[^A-Z]', '', 'g'))::numeric
         / greatest(length(regexp_replace(coalesce(p, ''), '[^A-Za-z]', '', 'g')), 1) > 0.6;
$$;

-- Signs of spam in the text alone. Each is a short key; labels live in the app.
create function public.woi_spam_signals(p_text text)
returns text[] language plpgsql immutable as $$
declare
  t text := left(coalesce(p_text, ''), 6000);
  l text := lower(left(coalesce(p_text, ''), 6000));
  s text[] := '{}';
  v_tok text[];
  v_long integer := 0;
  v_bad integer := 0;
begin
  if (select count(*) from regexp_matches(l, 'https?://|www\.', 'g')) > 2 then s := s || 'links'::text; end if;
  if l ~ '(buy now|discount code|promo code|coupon|limited offer|limited time offer|click here|free money|giveaway|airdrop|guaranteed (income|returns|profit)|make money fast|work from home|casino|betting tips|onlyfans|followers for sale|cheap followers|seo services|forex signals|investment opportunity|double your money)' then
    s := s || 'promo'::text;
  end if;
  if l ~ '(whatsapp|telegram|t\.me/|wa\.me/|dm me|text me at|call me at)' then s := s || 'contact'::text; end if;
  if public.woi_is_shouting(t, 30) then s := s || 'shouting'::text; end if;
  if t ~ '([A-Za-z])\1{7,}' or l ~ '(^|[^a-z])([a-z]{2,})( +\2){4,}([^a-z]|$)' then s := s || 'repeats'::text; end if;
  v_tok := regexp_split_to_array(l, '[^a-z]+');
  select count(*) filter (where length(x) >= 6), count(*) filter (where length(x) >= 6 and x !~ '[aeiouy]')
    into v_long, v_bad from unnest(v_tok) x;
  if v_bad >= 3 and v_bad::numeric / greatest(v_long, 1) > 0.3 then s := s || 'gibberish'::text; end if;
  return s;
end $$;

-- The score out of 100, from the text and a few facts about the idea.
--   p_tags: how many topics/tags, p_media: has a picture, p_place: has a place,
--   p_asks: roles + resources asked for.
create function public.woi_idea_quality_text(
  p_title text, p_pitch text, p_body text, p_tags integer default 0,
  p_media boolean default false, p_place boolean default false, p_asks integer default 0
) returns jsonb language plpgsql immutable as $$
declare
  v_title text := trim(coalesce(p_title, ''));
  v_pitch text := trim(coalesce(p_pitch, ''));
  v_body text := coalesce(p_body, '');
  v_text text := lower(v_pitch || ' ' || v_body);
  w integer := public.woi_word_count(v_body);
  wp integer := public.woi_word_count(v_pitch);
  sentences integer;
  c_title integer := 0; c_pitch integer := 0; c_depth integer := 0; c_problem integer := 0;
  c_how integer := 0; c_next integer := 0; c_specific integer := 0; c_own integer := 0;
begin
  sentences := (select count(*) from regexp_matches(v_body, '[.!?]+(\s|$)', 'g'))
             + case when w > 0 and v_body !~ '[.!?]\s*$' then 1 else 0 end;
  if public.woi_word_count(v_title) >= 3 and length(v_title) between 12 and 140
     and not public.woi_is_shouting(v_title, 8) and lower(v_title) <> 'untitled idea' then c_title := 10; end if;
  c_pitch := case when wp >= 6 then 10 when wp >= 3 then 5 else 0 end;
  c_depth := case when w >= 120 then 25 when w >= 60 then 18 when w >= 25 then 10 when w >= 10 then 4 else 0 end;
  if w >= 10 and v_text ~ '(^|[^a-z])(problem|issue|because|today|currently|right now|struggl|waste|lack|shortage|can.?t|cannot|hard to|too expensive|too slow|costly|expensive|dangerous|unsafe|nobody|no one|people who|families|neighbou?rs|students|farmers|children|kids|seniors|patients|workers|communit|so that|in order to)' then
    c_problem := 15;
  end if;
  if w >= 10 and v_text ~ '(^|[^a-z])(would|will|could|using|uses|build|make|design|install|set up|works|step|app|platform|device|system|kit|program|service|network|plan|prototype|tool|sensor|website|map)' then
    c_how := case when sentences >= 2 then 15 else 8 end;
  end if;
  if coalesce(p_asks, 0) > 0 or v_text ~ '(first step|next step|start by|start with|to start|pilot|prototype|test it|trial|looking for|need help|volunteer|join|partner|budget|week|month)' then
    c_next := 10;
  end if;
  c_specific := least(10, case when coalesce(p_tags, 0) > 0 then 4 else 0 end
                        + case when v_body ~ '[0-9]' then 3 else 0 end
                        + case when coalesce(p_media, false) or coalesce(p_place, false) then 3 else 0 end);
  if w >= 10 and public.woi_unique_word_ratio(v_body) >= 0.45 then c_own := 5; end if;
  return jsonb_build_object(
    'score', c_title + c_pitch + c_depth + c_problem + c_how + c_next + c_specific + c_own,
    'words', w,
    'checks', jsonb_build_array(
      jsonb_build_object('key', 'title', 'points', c_title, 'max', 10),
      jsonb_build_object('key', 'pitch', 'points', c_pitch, 'max', 10),
      jsonb_build_object('key', 'depth', 'points', c_depth, 'max', 25),
      jsonb_build_object('key', 'problem', 'points', c_problem, 'max', 15),
      jsonb_build_object('key', 'how', 'points', c_how, 'max', 15),
      jsonb_build_object('key', 'next', 'points', c_next, 'max', 10),
      jsonb_build_object('key', 'specific', 'points', c_specific, 'max', 10),
      jsonb_build_object('key', 'own', 'points', c_own, 'max', 5)));
end $$;

-- What to add, in words, for the checks that are short of their points.
create function public.woi_idea_bar_tips(p_report jsonb)
returns text language sql immutable as $$
  select coalesce(string_agg(case c->>'key'
      when 'title' then 'a clear title of 3 or more words'
      when 'pitch' then 'a one-line pitch'
      when 'depth' then 'more detail (aim for 60+ words)'
      when 'problem' then 'the problem and who it helps'
      when 'how' then 'how it would work'
      when 'next' then 'a first step or what you need'
      else null end, ', '), '')
  from jsonb_array_elements(coalesce(p_report->'checks', '[]'::jsonb)) c
  where (c->>'points')::integer < (c->>'max')::integer and c->>'key' in ('title', 'pitch', 'depth', 'problem', 'how', 'next');
$$;

-- Ideas: same-text checks need these.
create function public.woi_text_fingerprint(p text)
returns text language sql immutable as $$
  select md5(left(lower(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), 400));
$$;
create index idx_ideas_body_fingerprint on public.ideas (public.woi_text_fingerprint(markdown_body));

-- The full check for one idea: text score + spam signs + this author's recent
-- posts. lane: 'idea' (passes), 'mini' (under the bar), 'review' (spam signs).
create function public.woi_idea_quality(
  p_title text, p_pitch text, p_body text, p_tags integer, p_media boolean, p_place boolean, p_asks integer,
  p_author uuid, p_exclude uuid default null
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb := public.woi_idea_quality_text(p_title, p_pitch, p_body, p_tags, p_media, p_place, p_asks);
  v_sig text[] := public.woi_spam_signals(coalesce(p_title, '') || ' ' || coalesce(p_pitch, '') || ' ' || coalesce(p_body, ''));
  v_bar integer := public.woi_bar_setting('bar');
  v_age numeric := public.woi_account_age_hours(p_author);
  v_trusted boolean := public.woi_is_trusted(p_author);
  v_lane text;
begin
  if p_author is not null then
    if exists (select 1 from public.ideas i where i.author_id = p_author and i.id is distinct from p_exclude
                 and i.created_at > now() - interval '30 days'
                 and (lower(trim(i.title)) = lower(trim(coalesce(p_title, '')))
                      or (length(coalesce(p_body, '')) >= 40 and left(lower(i.markdown_body), 200) = left(lower(p_body), 200)))) then
      v_sig := v_sig || 'duplicate'::text;
    end if;
    if length(coalesce(p_body, '')) >= 80 and exists (
         select 1 from public.ideas i where public.woi_text_fingerprint(i.markdown_body) = public.woi_text_fingerprint(p_body)
           and i.author_id is distinct from p_author and i.id is distinct from p_exclude) then
      v_sig := v_sig || 'copied'::text;
    end if;
    if v_age < 24 * 7 and (select count(*) from public.ideas i where i.author_id = p_author and i.id is distinct from p_exclude
                             and i.created_at > now() - interval '1 hour') >= 3 then
      v_sig := v_sig || 'burst'::text;
    end if;
    if v_age < 24 and lower(coalesce(p_body, '')) ~ 'https?://|www\.' and not ('links' = any(v_sig)) then
      v_sig := v_sig || 'new_link'::text;
    end if;
  end if;
  v_lane := case when cardinality(v_sig) > 0 and not v_trusted then 'review'
                 when (r->>'score')::integer >= v_bar then 'idea'
                 else 'mini' end;
  return r || jsonb_build_object('bar', v_bar, 'signals', to_jsonb(v_sig), 'trusted', v_trusted, 'lane', v_lane);
end $$;

-- The post form's check: the same as the server will run when you post.
create function public.idea_bar_check(
  p_title text, p_pitch text, p_body text, p_tags integer default 0, p_media boolean default false,
  p_place boolean default false, p_asks integer default 0, p_idea uuid default null
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  r := public.woi_idea_quality(p_title, p_pitch, p_body, p_tags, p_media, p_place, p_asks, auth.uid(), p_idea);
  return r || jsonb_build_object('enforced', auth.uid() is not null and public.woi_feature_on('idea_quality', auth.uid()));
end $$;

-- -----------------------------------------------------------------------------
-- 2. The idea bar on ideas
-- -----------------------------------------------------------------------------
alter table public.ideas
  add column quality_score integer,
  add column quality_state text check (quality_state in ('passed', 'below', 'held', 'cleared', 'exempt')),
  add column quality_report jsonb,
  add column quality_checked_at timestamptz;
create index idx_ideas_quality_held on public.ideas (created_at desc) where quality_state = 'held';

create function public.woi_idea_bar_gate()
returns trigger language plpgsql set search_path = public as $$
declare
  r jsonb;
  v_enforce boolean;
  v_pitch text;
  v_old_pitch text;
begin
  -- The browser can't set the result itself.
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.quality_score := null; new.quality_state := null; new.quality_report := null; new.quality_checked_at := null;
    else
      new.quality_score := old.quality_score; new.quality_state := old.quality_state;
      new.quality_report := old.quality_report; new.quality_checked_at := old.quality_checked_at;
    end if;
  end if;
  if new.is_seed then
    new.quality_state := coalesce(new.quality_state, 'exempt');
    return new;
  end if;
  v_pitch := coalesce(nullif(trim(new.idea_data->>'subtitle'), ''),
                      case when position(trim(coalesce(new.description, '')) in coalesce(new.markdown_body, '')) = 1 then '' else new.description end, '');
  if tg_op = 'UPDATE' then
    v_old_pitch := coalesce(nullif(trim(old.idea_data->>'subtitle'), ''),
                            case when position(trim(coalesce(old.description, '')) in coalesce(old.markdown_body, '')) = 1 then '' else old.description end, '');
    if new.title is not distinct from old.title and new.markdown_body is not distinct from old.markdown_body
       and v_pitch is not distinct from v_old_pitch then
      return new;
    end if;
  end if;

  r := public.woi_idea_quality(new.title, v_pitch, new.markdown_body, cardinality(new.tags),
                               coalesce(new.title_image, new.thumbnail_url) is not null, new.city is not null,
                               coalesce(jsonb_array_length(case when jsonb_typeof(new.roles_needed) = 'array' then new.roles_needed end), 0)
                               + coalesce(jsonb_array_length(case when jsonb_typeof(new.resources_needed) = 'array' then new.resources_needed end), 0),
                               coalesce(new.author_id, auth.uid()), case when tg_op = 'UPDATE' then new.id end);
  new.quality_score := (r->>'score')::integer;
  new.quality_report := r;
  new.quality_checked_at := now();
  -- Only the author's own posts are held to the bar; staff edits and the
  -- app's server functions are scored but never stopped.
  v_enforce := auth.uid() is not null and new.author_id = auth.uid() and public.woi_feature_on('idea_quality', auth.uid());

  -- Edits are held to the bar only for ideas that passed it: older ideas
  -- posted before the bar existed can still be fixed up freely.
  if r->>'lane' = 'mini' then
    if v_enforce and (tg_op = 'INSERT' or old.quality_state in ('passed', 'cleared')) then
      raise exception 'Below the idea bar: % of 100, and the bar is %. Add %, or post it as a mini idea.',
        r->>'score', r->>'bar', coalesce(nullif(public.woi_idea_bar_tips(r), ''), 'a bit more detail')
        using errcode = 'P0422', hint = 'idea_bar';
    end if;
    new.quality_state := 'below';
  elsif r->>'lane' = 'review' and v_enforce then
    new.quality_state := 'held';
  elsif tg_op = 'UPDATE' and old.quality_state = 'cleared' and r->>'lane' <> 'review' then
    new.quality_state := 'cleared';
  else
    new.quality_state := 'passed';
  end if;
  return new;
end $$;

create trigger trg_ideas_idea_bar before insert or update on public.ideas
  for each row execute function public.woi_idea_bar_gate();

-- Held: out of the ranked feed, flagged for a moderator, and the author told why.
create function public.woi_idea_bar_hold()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_labels text;
begin
  if new.quality_state = 'held' and (tg_op = 'INSERT' or old.quality_state is distinct from 'held') then
    insert into public.idea_rank_overrides (idea_id, hidden, note, set_by, updated_at)
    values (new.id, true, 'Idea bar: waiting for a quick check', null, now())
    on conflict (idea_id) do update set hidden = true, note = 'Idea bar: waiting for a quick check', updated_at = now();
    insert into public.content_flags (target_type, target_id, author_id, category, action, excerpt)
    values ('idea', new.id::text, new.author_id, 'spam', 'flag', left(coalesce(new.title, '') || ': ' || coalesce(new.markdown_body, ''), 300));
    select string_agg(case x
        when 'links' then 'lots of links' when 'promo' then 'wording that reads like an ad'
        when 'contact' then 'asking people to contact you off the site' when 'shouting' then 'mostly capital letters'
        when 'repeats' then 'repeated words or letters' when 'gibberish' then 'hard-to-read text'
        when 'duplicate' then 'the same as an idea you posted recently' when 'copied' then 'the same text as someone else''s idea'
        when 'burst' then 'several ideas in a short time' when 'new_link' then 'a link from a brand-new account'
        else x end, ', ')
      into v_labels from jsonb_array_elements_text(coalesce(new.quality_report->'signals', '[]'::jsonb)) x;
    if new.author_id is not null then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (new.author_id, null, 'idea_bar',
              format('Your idea "%s" is posted. A moderator will take a quick look before it shows in the feeds, because of %s. Nothing else is needed from you.',
                     left(new.title, 80), coalesce(v_labels, 'an automatic check')), '/?idea=' || new.id);
    end if;
  end if;
  return null;
end $$;

create trigger trg_ideas_idea_bar_hold after insert or update of quality_state on public.ideas
  for each row execute function public.woi_idea_bar_hold();

-- Held ideas stay out of every list until a moderator clears them. The author
-- and staff still see them (the author's notification says why).
create policy ideas_hide_held on public.ideas as restrictive for select using (
  quality_state is distinct from 'held' or author_id = auth.uid() or (select public.woi_is_staff(auth.uid())));

-- A moderator decides on a held idea.
create function public.idea_bar_review(p_idea uuid, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare i public.ideas;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only moderators can do that.'; end if;
  select * into i from public.ideas where id = p_idea for update;
  if not found then raise exception 'That idea was not found.'; end if;
  if p_action = 'clear' then
    update public.ideas set quality_state = 'cleared' where id = p_idea;
    delete from public.idea_rank_overrides where idea_id = p_idea and note like 'Idea bar:%' and not pinned and boost = 1;
    update public.idea_rank_overrides set hidden = false, note = null where idea_id = p_idea and note like 'Idea bar:%';
    update public.content_flags set status = 'cleared', reviewed_by = auth.uid(), reviewed_at = now()
     where target_type = 'idea' and target_id = p_idea::text and status = 'open' and category = 'spam' and rule_id is null;
    if i.author_id is not null then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (i.author_id, auth.uid(), 'idea_bar', format('Your idea "%s" was checked and is now in the feeds. Thanks for your patience.', left(i.title, 80)), '/?idea=' || p_idea);
    end if;
  elsif p_action = 'keep_hidden' then
    if length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Say why, so the author can fix it.'; end if;
    update public.idea_rank_overrides set note = 'Idea bar: kept out by a moderator' where idea_id = p_idea;
    update public.content_flags set status = 'actioned', reviewed_by = auth.uid(), reviewed_at = now()
     where target_type = 'idea' and target_id = p_idea::text and status = 'open' and category = 'spam' and rule_id is null;
    if i.author_id is not null then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (i.author_id, auth.uid(), 'idea_bar',
              format('A moderator kept your idea "%s" out of the feeds: %s. You can edit it, or appeal from your safety page.', left(i.title, 80), left(p_note, 300)),
              '/?idea=' || p_idea);
    end if;
  else
    raise exception 'unknown action %', p_action;
  end if;
end $$;

-- How the bar is doing: nudges shown and what people chose (no text kept).
create table public.idea_bar_nudges (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles(id) on delete cascade,
  score       integer not null check (score between 0 and 100),
  choice      text not null check (choice in ('shown', 'added_more', 'posted_mini', 'posted_idea', 'left')),
  created_at  timestamptz not null default now()
);
create index idx_idea_bar_nudges_time on public.idea_bar_nudges (created_at desc);
alter table public.idea_bar_nudges enable row level security;
revoke insert, update, delete on public.idea_bar_nudges from anon, authenticated;
create policy idea_bar_nudges_staff_read on public.idea_bar_nudges for select to authenticated using (public.woi_is_staff(auth.uid()));

create function public.idea_bar_log(p_score integer, p_choice text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if (select count(*) from public.idea_bar_nudges where user_id = auth.uid() and created_at > now() - interval '1 day') >= 60 then return; end if;
  insert into public.idea_bar_nudges (user_id, score, choice) values (auth.uid(), least(greatest(coalesce(p_score, 0), 0), 100), p_choice);
end $$;

create function public.idea_bar_stats(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 365));
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  return jsonb_build_object(
    'days', p_days,
    'settings', (select to_jsonb(s) from public.idea_bar_settings s where id = 1),
    'ideas', (select jsonb_build_object(
        'posted', count(*), 'passed', count(*) filter (where quality_state in ('passed', 'cleared')),
        'held', count(*) filter (where quality_state = 'held'), 'below', count(*) filter (where quality_state = 'below'),
        'avg_score', round(avg(quality_score)))
      from public.ideas where created_at > v_since and not is_seed),
    'held_now', (select count(*) from public.ideas where quality_state = 'held'),
    'nudges', (select coalesce(jsonb_object_agg(choice, n), '{}'::jsonb)
               from (select choice, count(*) n from public.idea_bar_nudges where created_at > v_since group by choice) x),
    'scores', (select coalesce(jsonb_agg(jsonb_build_object('band', band, 'n', n) order by band), '[]'::jsonb)
               from (select (quality_score / 10) * 10 band, count(*) n from public.ideas
                     where created_at > v_since and quality_score is not null and not is_seed group by 1) b),
    'minis', (select count(*) from public.mini_ideas where created_at > v_since and not is_seed),
    'minis_promoted', (select count(*) from public.mini_ideas where promoted_idea_id is not null and updated_at > v_since)
  );
end $$;

-- -----------------------------------------------------------------------------
-- 3. Mini ideas
-- -----------------------------------------------------------------------------
create table public.mini_ideas (
  id                uuid primary key default gen_random_uuid(),
  author_id         uuid default auth.uid() references public.profiles(id) on delete cascade,
  author_name       text,
  author_avatar     text,
  body              text not null check (length(body) between 10 and 280),
  topic             text not null default 'general' check (topic ~ '^[a-z0-9_-]{1,40}$'),
  sparks            integer not null default 0,
  grows             integer not null default 0,
  replies           integer not null default 0,
  ready_at          timestamptz,
  promoted_idea_id  uuid references public.ideas(id) on delete set null,
  promoted_by       uuid references public.profiles(id) on delete set null,
  held_at           timestamptz,
  held_reason       text,
  is_seed           boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index idx_mini_ideas_new on public.mini_ideas (created_at desc);
create index idx_mini_ideas_author on public.mini_ideas (author_id, created_at desc);
create index idx_mini_ideas_ready on public.mini_ideas (ready_at desc) where ready_at is not null;

create table public.mini_idea_replies (
  id          uuid primary key default gen_random_uuid(),
  mini_id     uuid not null references public.mini_ideas(id) on delete cascade,
  author_id   uuid default auth.uid() references public.profiles(id) on delete cascade,
  author_name text,
  body        text not null check (length(body) between 2 and 280),
  held_at     timestamptz,
  held_reason text,
  is_seed     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index idx_mini_idea_replies_mini on public.mini_idea_replies (mini_id, created_at);

create table public.mini_idea_reactions (
  mini_id    uuid not null references public.mini_ideas(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('spark', 'grow')),
  created_at timestamptz not null default now(),
  primary key (mini_id, user_id, kind)
);
create index idx_mini_idea_reactions_user on public.mini_idea_reactions (user_id);

alter table public.mini_ideas enable row level security;
create policy mini_ideas_read on public.mini_ideas for select using (true);
create policy mini_ideas_hide_held on public.mini_ideas as restrictive for select using (
  held_at is null or author_id = auth.uid() or public.woi_is_staff(auth.uid()));
revoke insert, update, delete on public.mini_ideas from anon, authenticated;
alter table public.mini_idea_replies enable row level security;
create policy mini_idea_replies_read on public.mini_idea_replies for select using (true);
create policy mini_idea_replies_hide_held on public.mini_idea_replies as restrictive for select using (
  held_at is null or author_id = auth.uid() or public.woi_is_staff(auth.uid()));
revoke insert, update, delete on public.mini_idea_replies from anon, authenticated;
alter table public.mini_idea_reactions enable row level security;
create policy mini_idea_reactions_own on public.mini_idea_reactions for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.mini_idea_reactions from anon, authenticated;

create trigger trg_mini_ideas_safety_scan before insert or update of body on public.mini_ideas
  for each row execute function public.woi_safety_scan('mini_idea', 'author_id', 'true', 'body');
create trigger trg_mini_idea_replies_safety_scan before insert on public.mini_idea_replies
  for each row execute function public.woi_safety_scan('mini_reply', 'author_id', 'true', 'body');

-- Shared by the posting functions below: spam signs hold the post and tell
-- the author (trusted members and staff skip this).
create function public.woi_civic_spam_hold(p_type text, p_id uuid, p_author uuid, p_text text, p_extra text[] default '{}')
returns boolean language plpgsql security definer set search_path = public as $$
declare v_sig text[] := public.woi_spam_signals(p_text) || coalesce(p_extra, '{}');
begin
  if cardinality(v_sig) = 0 or public.woi_is_trusted(p_author) then return false; end if;
  insert into public.content_flags (target_type, target_id, author_id, category, action, excerpt)
  values (p_type, p_id::text, p_author, 'spam', 'hold', left(p_text, 300));
  insert into public.notifications (user_id, actor_id, type, message)
  values (p_author, null, 'safety', 'Your post is waiting for a quick check by a moderator because it looked like it might be spam. If it isn''t, it will show again soon.');
  return true;
end $$;
revoke execute on function public.woi_civic_spam_hold(text, uuid, uuid, text, text[]) from public, anon, authenticated;

create function public.mini_idea_post(p_body text, p_topic text default 'general')
returns public.mini_ideas language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_body text := trim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  p public.profiles; m public.mini_ideas; n integer; v_max integer; v_extra text[] := '{}';
begin
  perform public.woi_require_feature('mini_ideas');
  if v_uid is null then raise exception 'Sign in to post a mini idea.'; end if;
  if not public.woi_can_post() then raise exception 'Your account can''t post right now.'; end if;
  if length(v_body) < 10 or public.woi_word_count(v_body) < 3 then raise exception 'Say a little more: at least a few words.'; end if;
  if length(v_body) > 280 then raise exception 'Mini ideas are 280 characters at most. For more, post a full idea.'; end if;
  select * into p from public.profiles where id = v_uid;
  v_max := case when public.woi_account_age_hours(v_uid) < 24 then least(3, public.woi_bar_setting('mini_daily')) else public.woi_bar_setting('mini_daily') end;
  select count(*) into n from public.mini_ideas where author_id = v_uid and created_at > now() - interval '24 hours';
  perform public.woi_commons_rate('mini ideas', n, v_max, 'day');
  if exists (select 1 from public.mini_ideas where author_id = v_uid and lower(body) = lower(v_body) and created_at > now() - interval '7 days') then
    raise exception 'You posted this mini idea already.';
  end if;
  if public.woi_account_age_hours(v_uid) < 24 and lower(v_body) ~ 'https?://|www\.' then v_extra := v_extra || 'new_link'::text; end if;
  if (select count(*) from public.mini_ideas where author_id = v_uid and created_at > now() - interval '10 minutes') >= 5 then v_extra := v_extra || 'burst'::text; end if;
  insert into public.mini_ideas (author_id, author_name, author_avatar, body, topic)
  values (v_uid, coalesce(p.display_name, p.username, 'Member'), p.avatar_url, v_body,
          coalesce(nullif(lower(regexp_replace(coalesce(p_topic, ''), '[^a-zA-Z0-9_-]', '', 'g')), ''), 'general'))
  returning * into m;
  if public.woi_civic_spam_hold('mini_idea', m.id, v_uid, v_body, v_extra) and m.held_at is null then
    update public.mini_ideas set held_at = now(), held_reason = 'Automatic check: spam' where id = m.id returning * into m;
  end if;
  return m;
end $$;

create function public.mini_idea_reply(p_mini uuid, p_body text)
returns public.mini_idea_replies language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_body text := trim(coalesce(p_body, '')); p public.profiles; r public.mini_idea_replies; m public.mini_ideas; n integer;
begin
  perform public.woi_require_feature('mini_ideas');
  if v_uid is null then raise exception 'Sign in to reply.'; end if;
  if not public.woi_can_post() then raise exception 'Your account can''t post right now.'; end if;
  if length(v_body) < 2 or length(v_body) > 280 then raise exception 'Replies are 2 to 280 characters.'; end if;
  select * into m from public.mini_ideas where id = p_mini;
  if not found or (m.held_at is not null and m.author_id is distinct from v_uid and not public.woi_is_staff(v_uid)) then
    raise exception 'That mini idea was not found.';
  end if;
  select count(*) into n from public.mini_idea_replies where author_id = v_uid and created_at > now() - interval '24 hours';
  perform public.woi_commons_rate('replies', n, case when public.woi_account_age_hours(v_uid) < 24 then 10 else 30 end, 'day');
  select * into p from public.profiles where id = v_uid;
  insert into public.mini_idea_replies (mini_id, author_id, author_name, body)
  values (p_mini, v_uid, coalesce(p.display_name, p.username, 'Member'), v_body) returning * into r;
  if public.woi_civic_spam_hold('mini_reply', r.id, v_uid, v_body) and r.held_at is null then
    update public.mini_idea_replies set held_at = now(), held_reason = 'Automatic check: spam' where id = r.id returning * into r;
  end if;
  if r.held_at is null then
    update public.mini_ideas set replies = replies + 1, updated_at = now() where id = p_mini;
    if m.author_id is not null and m.author_id <> v_uid then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (m.author_id, v_uid, 'mini_idea', format('%s built on your mini idea: "%s"', coalesce(p.display_name, 'Someone'), left(v_body, 80)),
              '/?page=mini&mini=' || p_mini);
    end if;
  end if;
  return r;
end $$;

-- Spark (like) or Grow (I'd help build this). p_on false takes it back.
create function public.mini_idea_react(p_mini uuid, p_kind text, p_on boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); m public.mini_ideas; v_why text; v_goal integer := public.woi_bar_setting('mini_grow_goal'); v_n integer;
begin
  perform public.woi_require_feature('mini_ideas');
  if p_kind not in ('spark', 'grow') then raise exception 'Pick spark or grow.'; end if;
  v_why := public.woi_civic_why_not(v_uid);
  if v_why is not null then raise exception '%', replace(v_why, 'to vote', 'first'); end if;
  select * into m from public.mini_ideas where id = p_mini for update;
  if not found or m.held_at is not null then raise exception 'That mini idea was not found.'; end if;
  if m.author_id = v_uid then raise exception 'That''s your own mini idea.'; end if;
  if p_kind = 'grow' and public.woi_account_age_hours(v_uid) < 24 then
    raise exception 'Accounts can press Grow it once they are a day old.';
  end if;
  if p_on then
    insert into public.mini_idea_reactions (mini_id, user_id, kind) values (p_mini, v_uid, p_kind) on conflict do nothing;
  else
    delete from public.mini_idea_reactions where mini_id = p_mini and user_id = v_uid and kind = p_kind;
  end if;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    if p_kind = 'spark' then
      update public.mini_ideas set sparks = greatest(sparks + case when p_on then 1 else -1 end, 0) where id = p_mini returning * into m;
    else
      update public.mini_ideas set grows = greatest(grows + case when p_on then 1 else -1 end, 0) where id = p_mini returning * into m;
      if p_on and m.ready_at is null and m.grows >= v_goal then
        update public.mini_ideas set ready_at = now() where id = p_mini returning * into m;
        if m.author_id is not null then
          insert into public.notifications (user_id, actor_id, type, message, link)
          values (m.author_id, null, 'mini_idea',
                  format('%s people want to help grow your mini idea "%s". Turn it into a full idea so they can join.', m.grows, left(m.body, 60)),
                  '/?page=mini&mini=' || p_mini);
        end if;
      end if;
    end if;
  end if;
  return jsonb_build_object('id', m.id, 'sparks', m.sparks, 'grows', m.grows, 'ready', m.ready_at is not null,
    'my_spark', exists (select 1 from public.mini_idea_reactions where mini_id = p_mini and user_id = v_uid and kind = 'spark'),
    'my_grow', exists (select 1 from public.mini_idea_reactions where mini_id = p_mini and user_id = v_uid and kind = 'grow'));
end $$;

-- Link the full idea a mini idea grew into. The author can always do it; once
-- a mini idea has been ready for mini_adopt_days, anyone who grew it can adopt it.
create function public.mini_idea_promote(p_mini uuid, p_idea uuid)
returns public.mini_ideas language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); m public.mini_ideas; i public.ideas; v_adopt boolean := false;
begin
  perform public.woi_require_feature('mini_ideas');
  select * into m from public.mini_ideas where id = p_mini for update;
  if not found or m.held_at is not null then raise exception 'That mini idea was not found.'; end if;
  if m.promoted_idea_id is not null then raise exception 'This mini idea already grew into a full idea.'; end if;
  select * into i from public.ideas where id = p_idea;
  if not found or i.author_id is distinct from v_uid then raise exception 'Link an idea you posted.'; end if;
  if m.author_id is distinct from v_uid then
    v_adopt := m.ready_at is not null and m.ready_at < now() - make_interval(days => public.woi_bar_setting('mini_adopt_days'))
               and exists (select 1 from public.mini_idea_reactions where mini_id = p_mini and user_id = v_uid and kind = 'grow');
    if not v_adopt then
      raise exception 'Only the author can do this for now. People who pressed Grow it can adopt a ready mini idea after % days.', public.woi_bar_setting('mini_adopt_days');
    end if;
  end if;
  update public.mini_ideas set promoted_idea_id = p_idea, promoted_by = v_uid, updated_at = now() where id = p_mini returning * into m;
  update public.ideas set idea_data = coalesce(idea_data, '{}'::jsonb)
         || jsonb_build_object('from_mini', p_mini, 'mini_author', m.author_name, 'mini_adopted', v_adopt)
   where id = p_idea;
  insert into public.notifications (user_id, actor_id, type, message, link)
  select r.user_id, v_uid, 'mini_idea', format('A mini idea you backed grew into a full idea: "%s"', left(i.title, 80)), '/?idea=' || p_idea
  from (select distinct user_id from public.mini_idea_reactions where mini_id = p_mini) r
  where r.user_id <> v_uid limit 500;
  if v_adopt and m.author_id is not null then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (m.author_id, v_uid, 'mini_idea', format('Your mini idea was adopted and grew into "%s". You are credited on it.', left(i.title, 80)), '/?idea=' || p_idea);
  end if;
  return m;
end $$;

create function public.mini_idea_delete(p_mini uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.mini_ideas where id = p_mini and (author_id = auth.uid() or public.woi_is_staff(auth.uid()));
  if not found then raise exception 'You can only delete your own mini ideas.'; end if;
end $$;

-- The list. Runs as the caller, so held posts stay hidden by the read rules.
create function public.mini_ideas_feed(p_sort text default 'hot', p_topic text default null, p_limit integer default 40, p_offset integer default 0)
returns table (
  id uuid, author_id uuid, author_name text, author_avatar text, body text, topic text, sparks integer, grows integer,
  replies integer, ready_at timestamptz, promoted_idea_id uuid, held_at timestamptz, is_seed boolean, created_at timestamptz,
  my_spark boolean, my_grow boolean, grow_goal integer
) language sql stable set search_path = public as $$
  select m.id, m.author_id, m.author_name, m.author_avatar, m.body, m.topic, m.sparks, m.grows, m.replies, m.ready_at,
         m.promoted_idea_id, m.held_at, m.is_seed, m.created_at,
         exists (select 1 from public.mini_idea_reactions r where r.mini_id = m.id and r.user_id = auth.uid() and r.kind = 'spark'),
         exists (select 1 from public.mini_idea_reactions r where r.mini_id = m.id and r.user_id = auth.uid() and r.kind = 'grow'),
         (select mini_grow_goal from public.idea_bar_settings where id = 1)
  from public.mini_ideas m
  where (p_topic is null or m.topic = p_topic)
    and (coalesce(p_sort, 'hot') <> 'ready' or (m.ready_at is not null and m.promoted_idea_id is null))
    and (coalesce(p_sort, 'hot') <> 'grown' or m.promoted_idea_id is not null)
    and (coalesce(p_sort, 'hot') <> 'mine' or m.author_id = auth.uid())
  order by case when coalesce(p_sort, 'hot') = 'hot'
                then (m.sparks + 3 * m.grows + 2 * m.replies + 1) / power(extract(epoch from (now() - m.created_at)) / 3600 + 2, 1.3)
                else 0 end desc,
           case when p_sort = 'ready' then m.grows else 0 end desc,
           m.created_at desc
  limit least(greatest(coalesce(p_limit, 40), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- -----------------------------------------------------------------------------
-- 4. Laws and bills (polls refer to bills, so bills come first)
-- -----------------------------------------------------------------------------
create table public.bills (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (length(title) between 5 and 160),
  official_title   text not null default '' check (length(official_title) <= 400),
  bill_number      text not null default '' check (length(bill_number) <= 60),
  jurisdiction     text not null check (length(jurisdiction) between 2 and 120),
  level            text not null default 'national' check (level in ('local', 'state', 'national', 'international')),
  country          text check (country ~ '^[A-Z]{2}$'),
  topic            text not null default 'general' check (topic ~ '^[a-z0-9_-]{1,40}$'),
  summary          text not null default '' check (length(summary) <= 4000),
  key_points       jsonb not null default '[]'::jsonb check (jsonb_typeof(key_points) = 'array' and jsonb_array_length(key_points) <= 12),
  case_for         jsonb not null default '[]'::jsonb check (jsonb_typeof(case_for) = 'array' and jsonb_array_length(case_for) <= 8),
  case_against     jsonb not null default '[]'::jsonb check (jsonb_typeof(case_against) = 'array' and jsonb_array_length(case_against) <= 8),
  sources          jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) <= 20),
  official_url     text check (official_url ~ '^https://'),
  contact_url      text check (contact_url ~ '^https://'),
  stage            text not null default 'introduced' check (stage in
                     ('introduced', 'committee', 'floor', 'passed_one', 'passed_both', 'signed', 'enacted', 'vetoed', 'failed', 'withdrawn', 'ballot')),
  status_note      text not null default '' check (length(status_note) <= 400),
  next_step_at     date,
  status           text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  voting_open      boolean not null default true,
  supports         integer not null default 0,
  opposes          integer not null default 0,
  unsures          integer not null default 0,
  voters_established integer not null default 0,
  voters_local     integer not null default 0,
  followers        integer not null default 0,
  idea_id          uuid references public.ideas(id) on delete set null,
  agenda_item_id   uuid references public.agenda_items(id) on delete set null,
  policy_draft_id  uuid references public.policy_drafts(id) on delete set null,
  curated_by       uuid references public.profiles(id) on delete set null,
  published_at     timestamptz,
  is_seed          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index idx_bills_status on public.bills (status, updated_at desc);

-- One row per person per bill. held_at hides only the reason.
create table public.bill_votes (
  id          uuid not null default gen_random_uuid() unique,
  bill_id     uuid not null references public.bills(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  stance      text not null check (stance in ('support', 'oppose', 'unsure')),
  is_local    boolean not null default false,
  established boolean not null default false,
  country     text check (country ~ '^[A-Z]{2}$'),
  reason      text check (length(reason) between 3 and 280),
  held_at     timestamptz,
  held_reason text,
  is_seed     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (bill_id, user_id)
);
create index idx_bill_votes_bill on public.bill_votes (bill_id, stance);

create table public.bill_follows (
  bill_id    uuid not null references public.bills(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (bill_id, user_id)
);

create table public.bill_updates (
  id         uuid primary key default gen_random_uuid(),
  bill_id    uuid not null references public.bills(id) on delete cascade,
  stage      text not null,
  note       text not null default '' check (length(note) <= 600),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index idx_bill_updates_bill on public.bill_updates (bill_id, created_at desc);

alter table public.bills enable row level security;
create policy bills_read on public.bills for select using (status <> 'draft' or public.woi_is_staff(auth.uid()));
revoke insert, update, delete on public.bills from anon, authenticated;
alter table public.bill_votes enable row level security;
create policy bill_votes_own on public.bill_votes for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.bill_votes from anon, authenticated;
alter table public.bill_follows enable row level security;
create policy bill_follows_own on public.bill_follows for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.bill_follows from anon, authenticated;
alter table public.bill_updates enable row level security;
create policy bill_updates_read on public.bill_updates for select using (
  exists (select 1 from public.bills b where b.id = bill_id));
revoke insert, update, delete on public.bill_updates from anon, authenticated;

create trigger trg_bill_votes_safety_scan before insert or update of reason on public.bill_votes
  for each row execute function public.woi_safety_scan('bill_reason', 'user_id', 'true', 'reason');

create function public.woi_bill_stage_label(p_stage text)
returns text language sql immutable as $$
  select case p_stage
    when 'introduced' then 'Introduced' when 'committee' then 'In committee' when 'floor' then 'Up for a vote'
    when 'passed_one' then 'Passed one chamber' when 'passed_both' then 'Passed both chambers'
    when 'signed' then 'Signed into law' when 'enacted' then 'In force' when 'vetoed' then 'Vetoed'
    when 'failed' then 'Failed' when 'withdrawn' then 'Withdrawn' when 'ballot' then 'On the ballot'
    else p_stage end;
$$;

-- Cleans a list of {text, source} points (or plain strings) from the editor.
create function public.woi_clean_points(p jsonb, p_max integer)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from (
    select n, case
      when jsonb_typeof(e) = 'string' then to_jsonb(left(trim(e #>> '{}'), 400))
      else jsonb_strip_nulls(jsonb_build_object('text', left(trim(e->>'text'), 400),
             'source', case when e->>'source' ~ '^https://' then left(e->>'source', 500) end,
             'title', nullif(left(trim(coalesce(e->>'title', '')), 200), ''),
             'url', case when e->>'url' ~ '^https://' then left(e->>'url', 500) end))
      end x
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality t(e, n)
    where n <= p_max and length(trim(coalesce(e->>'text', e->>'title', e #>> '{}', ''))) > 0
  ) y;
$$;

-- Staff create or edit a bill. Returns its id.
create function public.bill_save(p_bill uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_bill; b public.bills;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can curate bills.'; end if;
  if v_id is null then
    if length(trim(coalesce(p->>'title', ''))) < 5 or length(trim(coalesce(p->>'jurisdiction', ''))) < 2 then
      raise exception 'A bill needs a plain-language title and where it applies.';
    end if;
    insert into public.bills (title, jurisdiction, curated_by)
    values (left(trim(coalesce(p->>'title', '')), 160), left(trim(coalesce(p->>'jurisdiction', '')), 120), auth.uid())
    returning id into v_id;
  end if;
  update public.bills set
    title          = coalesce(left(trim(p->>'title'), 160), title),
    official_title = coalesce(left(trim(p->>'official_title'), 400), official_title),
    bill_number    = coalesce(left(trim(p->>'bill_number'), 60), bill_number),
    jurisdiction   = coalesce(left(trim(p->>'jurisdiction'), 120), jurisdiction),
    level          = coalesce(p->>'level', level),
    country        = case when p ? 'country' then nullif(upper(trim(p->>'country')), '') else country end,
    topic          = coalesce(nullif(lower(p->>'topic'), ''), topic),
    summary        = coalesce(left(p->>'summary', 4000), summary),
    key_points     = case when p ? 'key_points' then public.woi_clean_points(p->'key_points', 12) else key_points end,
    case_for       = case when p ? 'case_for' then public.woi_clean_points(p->'case_for', 8) else case_for end,
    case_against   = case when p ? 'case_against' then public.woi_clean_points(p->'case_against', 8) else case_against end,
    sources        = case when p ? 'sources' then public.woi_clean_points(p->'sources', 20) else sources end,
    official_url   = case when p ? 'official_url' then nullif(trim(p->>'official_url'), '') else official_url end,
    contact_url    = case when p ? 'contact_url' then nullif(trim(p->>'contact_url'), '') else contact_url end,
    next_step_at   = case when p ? 'next_step_at' then nullif(p->>'next_step_at', '')::date else next_step_at end,
    voting_open    = coalesce((p->>'voting_open')::boolean, voting_open),
    idea_id        = case when p ? 'idea_id' then nullif(p->>'idea_id', '')::uuid else idea_id end,
    agenda_item_id = case when p ? 'agenda_item_id' then nullif(p->>'agenda_item_id', '')::uuid else agenda_item_id end,
    policy_draft_id = case when p ? 'policy_draft_id' then nullif(p->>'policy_draft_id', '')::uuid else policy_draft_id end,
    updated_at = now()
  where id = v_id returning * into b;
  if not found then raise exception 'That bill was not found.'; end if;
  if p ? 'stage' and p->>'stage' is distinct from b.stage then
    perform public.bill_set_stage(v_id, p->>'stage', coalesce(p->>'status_note', ''));
  elsif p ? 'status_note' then
    update public.bills set status_note = left(p->>'status_note', 400) where id = v_id;
  end if;
  return v_id;
end $$;

create function public.bill_set_status(p_bill uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.bills;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can do that.'; end if;
  if p_status not in ('draft', 'published', 'archived') then raise exception 'unknown status %', p_status; end if;
  select * into b from public.bills where id = p_bill for update;
  if not found then raise exception 'That bill was not found.'; end if;
  if p_status = 'published' and (length(b.summary) < 40 or jsonb_array_length(b.case_for) = 0 or jsonb_array_length(b.case_against) = 0 or b.official_url is null) then
    raise exception 'Before publishing: a summary (40+ characters), at least one point for and one against, and the official link.';
  end if;
  update public.bills set status = p_status, updated_at = now(),
         published_at = case when p_status = 'published' then coalesce(published_at, now()) else published_at end
   where id = p_bill;
end $$;

-- A new stage: timeline entry and a note to everyone following the bill.
create function public.bill_set_stage(p_bill uuid, p_stage text, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare b public.bills;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can do that.'; end if;
  update public.bills set stage = p_stage, status_note = left(coalesce(p_note, ''), 400), updated_at = now()
   where id = p_bill returning * into b;
  if not found then raise exception 'That bill was not found.'; end if;
  insert into public.bill_updates (bill_id, stage, note, created_by) values (p_bill, p_stage, left(coalesce(p_note, ''), 600), auth.uid());
  if b.status = 'published' then
    insert into public.notifications (user_id, actor_id, type, message, link)
    select f.user_id, auth.uid(), 'bills', format('Update on "%s": %s.%s', left(b.title, 80), public.woi_bill_stage_label(p_stage),
                                                  case when length(trim(coalesce(p_note, ''))) > 0 then ' ' || left(p_note, 140) else '' end),
           '/?page=bills&bill=' || p_bill
    from public.bill_follows f where f.bill_id = p_bill limit 20000;
  end if;
end $$;

create function public.bill_follow(p_bill uuid, p_on boolean default true)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  perform public.woi_require_feature('bills');
  if auth.uid() is null then raise exception 'Sign in to follow a bill.'; end if;
  if not exists (select 1 from public.bills where id = p_bill and status = 'published') then raise exception 'That bill was not found.'; end if;
  if p_on then
    insert into public.bill_follows (bill_id, user_id) values (p_bill, auth.uid()) on conflict do nothing;
  else
    delete from public.bill_follows where bill_id = p_bill and user_id = auth.uid();
  end if;
  get diagnostics v_n = row_count;
  if v_n > 0 then update public.bills set followers = greatest(followers + case when p_on then 1 else -1 end, 0) where id = p_bill; end if;
  return p_on;
end $$;

-- Support, oppose or not sure. p_stance null takes the vote back.
create function public.bill_vote(p_bill uuid, p_stance text, p_reason text default null, p_is_local boolean default false, p_country text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); b public.bills; v_old public.bill_votes; v public.bill_votes; v_why text;
  v_reason text := nullif(trim(coalesce(p_reason, '')), ''); v_country text := nullif(upper(trim(coalesce(p_country, ''))), '');
begin
  perform public.woi_require_feature('bills');
  v_why := public.woi_civic_why_not(v_uid);
  if v_why is not null then raise exception '%', v_why; end if;
  select * into b from public.bills where id = p_bill for update;
  if not found or b.status <> 'published' then raise exception 'That bill was not found.'; end if;
  if not b.voting_open then raise exception 'Voting on this bill has closed.'; end if;
  if p_stance is not null and p_stance not in ('support', 'oppose', 'unsure') then raise exception 'Pick support, oppose or not sure.'; end if;
  if v_reason is not null and length(v_reason) > 280 then raise exception 'Keep your reason to 280 characters.'; end if;
  if v_country is not null and v_country !~ '^[A-Z]{2}$' then v_country := null; end if;
  select * into v_old from public.bill_votes where bill_id = p_bill and user_id = v_uid;
  if found then
    update public.bills set
      supports = supports - (v_old.stance = 'support')::int, opposes = opposes - (v_old.stance = 'oppose')::int,
      unsures = unsures - (v_old.stance = 'unsure')::int, voters_established = voters_established - v_old.established::int,
      voters_local = voters_local - v_old.is_local::int
    where id = p_bill;
    delete from public.bill_votes where bill_id = p_bill and user_id = v_uid;
  end if;
  if p_stance is not null then
    insert into public.bill_votes (bill_id, user_id, stance, is_local, established, country, reason)
    values (p_bill, v_uid, p_stance, coalesce(p_is_local, false), public.woi_is_established(v_uid), v_country, v_reason)
    returning * into v;
    update public.bills set
      supports = supports + (p_stance = 'support')::int, opposes = opposes + (p_stance = 'oppose')::int,
      unsures = unsures + (p_stance = 'unsure')::int, voters_established = voters_established + v.established::int,
      voters_local = voters_local + v.is_local::int
    where id = p_bill;
    if v_reason is not null and v.held_at is null and public.woi_civic_spam_hold('bill_reason', v.id, v_uid, v_reason) then
      update public.bill_votes set held_at = now(), held_reason = 'Automatic check: spam' where id = v.id;
    end if;
  end if;
  return public.bill_results(p_bill);
end $$;

-- Results: everyone, accounts 7+ days old, people who live where it applies,
-- and countries with enough voters. Shown once you've voted (staff always).
create function public.bill_results(p_bill uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare b public.bills; v_uid uuid := auth.uid(); mine public.bill_votes; v_see boolean; v_min integer := public.woi_bar_setting('country_min');
begin
  select * into b from public.bills where id = p_bill;
  if not found or (b.status = 'draft' and not public.woi_is_staff(v_uid)) then raise exception 'That bill was not found.'; end if;
  select * into mine from public.bill_votes where bill_id = p_bill and user_id = v_uid;
  v_see := mine.stance is not null or public.woi_is_staff(v_uid) or b.status = 'archived' or not b.voting_open;
  return jsonb_build_object(
    'bill_id', b.id, 'voters', b.supports + b.opposes + b.unsures, 'can_see', v_see,
    'my_stance', mine.stance, 'my_reason', mine.reason, 'my_local', mine.is_local,
    'following', exists (select 1 from public.bill_follows where bill_id = p_bill and user_id = v_uid),
    'can_vote', b.voting_open and b.status = 'published' and public.woi_civic_why_not(v_uid) is null,
    'why_not', public.woi_civic_why_not(v_uid),
    'all', case when v_see then jsonb_build_object('support', b.supports, 'oppose', b.opposes, 'unsure', b.unsures) end,
    'established', case when v_see then (select jsonb_build_object(
        'support', count(*) filter (where stance = 'support'), 'oppose', count(*) filter (where stance = 'oppose'),
        'unsure', count(*) filter (where stance = 'unsure'), 'voters', count(*))
      from public.bill_votes where bill_id = p_bill and established) end,
    'local', case when v_see and b.voters_local >= v_min then (select jsonb_build_object(
        'support', count(*) filter (where stance = 'support'), 'oppose', count(*) filter (where stance = 'oppose'),
        'unsure', count(*) filter (where stance = 'unsure'), 'voters', count(*))
      from public.bill_votes where bill_id = p_bill and is_local) end,
    'local_voters', b.voters_local,
    'countries', case when v_see then (select coalesce(jsonb_agg(c order by (c->>'voters')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('country', country, 'voters', count(*),
                 'support', count(*) filter (where stance = 'support'), 'oppose', count(*) filter (where stance = 'oppose'),
                 'unsure', count(*) filter (where stance = 'unsure')) c
        from public.bill_votes where bill_id = p_bill and country is not null
        group by country having count(*) >= v_min order by count(*) desc limit 12) x) end
  );
end $$;

-- Reasons people gave, without names. Held ones are left out.
create function public.bill_reasons(p_bill uuid, p_stance text default null, p_limit integer default 30)
returns table (stance text, reason text, is_local boolean, country text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select v.stance, v.reason, v.is_local, v.country, v.created_at
  from public.bill_votes v join public.bills b on b.id = v.bill_id
  where v.bill_id = p_bill and b.status <> 'draft' and v.reason is not null and v.held_at is null
    and (p_stance is null or v.stance = p_stance)
  order by v.is_local desc, v.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

-- -----------------------------------------------------------------------------
-- 5. Polls
-- -----------------------------------------------------------------------------
create table public.polls (
  id                 uuid primary key default gen_random_uuid(),
  question           text not null check (length(question) between 8 and 200),
  details            text not null default '' check (length(details) <= 2000),
  kind               text not null default 'choice' check (kind in ('choice', 'multi', 'yes_no', 'scale')),
  max_choices        integer not null default 1 check (max_choices between 1 and 10),
  scope              text not null default 'community' check (scope in ('community', 'world')),
  topic              text not null default 'general' check (topic ~ '^[a-z0-9_-]{1,40}$'),
  results_mode       text not null default 'after_vote' check (results_mode in ('after_vote', 'live')),
  status             text not null default 'open' check (status in ('open', 'closed', 'removed')),
  closes_at          timestamptz,
  voters             integer not null default 0,
  voters_established integer not null default 0,
  shares             integer not null default 0,
  is_featured        boolean not null default false,
  featured_at        timestamptz,
  curated            boolean not null default false,
  bill_id            uuid references public.bills(id) on delete set null,
  idea_id            uuid references public.ideas(id) on delete set null,
  created_by         uuid default auth.uid() references public.profiles(id) on delete set null,
  author_name        text,
  removed_reason     text,
  held_at            timestamptz,
  held_reason        text,
  is_seed            boolean not null default false,
  created_at         timestamptz not null default now()
);
create index idx_polls_new on public.polls (created_at desc) where status <> 'removed';
create index idx_polls_bill on public.polls (bill_id) where bill_id is not null;

create table public.poll_options (
  id                uuid primary key default gen_random_uuid(),
  poll_id           uuid not null references public.polls(id) on delete cascade,
  label             text not null check (length(label) between 1 and 100),
  sort              integer not null default 0,
  votes             integer not null default 0,
  votes_established integer not null default 0
);
create index idx_poll_options_poll on public.poll_options (poll_id, sort);

create table public.poll_votes (
  poll_id     uuid not null references public.polls(id) on delete cascade,
  option_id   uuid not null references public.poll_options(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  established boolean not null default false,
  country     text check (country ~ '^[A-Z]{2}$'),
  is_seed     boolean not null default false,
  created_at  timestamptz not null default now(),
  primary key (poll_id, option_id, user_id)
);
create index idx_poll_votes_user on public.poll_votes (user_id, poll_id);
create index idx_poll_votes_recent on public.poll_votes (poll_id, created_at desc);

create table public.poll_shares (
  poll_id    uuid not null references public.polls(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

alter table public.polls enable row level security;
create policy polls_read on public.polls for select using (
  (status <> 'removed' and held_at is null) or created_by = auth.uid() or public.woi_is_staff(auth.uid()));
revoke insert, update, delete on public.polls from anon, authenticated;
alter table public.poll_options enable row level security;
create policy poll_options_read on public.poll_options for select using (exists (select 1 from public.polls p where p.id = poll_id));
revoke insert, update, delete on public.poll_options from anon, authenticated;
-- Secret ballot: you see only your own votes. Totals come from poll_results.
alter table public.poll_votes enable row level security;
create policy poll_votes_own on public.poll_votes for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.poll_votes from anon, authenticated;
alter table public.poll_shares enable row level security;
revoke select, insert, update, delete on public.poll_shares from anon, authenticated;

create trigger trg_polls_safety_scan before insert or update of question, details on public.polls
  for each row execute function public.woi_safety_scan('poll', 'created_by', 'true', 'question', 'details');

create function public.woi_polls_close_due()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.polls set status = 'closed' where status = 'open' and closes_at is not null and closes_at <= now();
  get diagnostics n = row_count;
  return n;
end $$;

-- Ask a question. Choices depend on the kind: yes/no and agree/disagree fill
-- their own. Staff polls are marked curated and can be tied to a bill.
create function public.poll_create(
  p_question text, p_options text[] default '{}', p_kind text default 'choice', p_details text default '',
  p_scope text default 'community', p_topic text default 'general', p_days integer default 7,
  p_results text default 'after_vote', p_max_choices integer default 2, p_bill uuid default null, p_idea uuid default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_staff boolean := public.woi_is_staff(auth.uid()); v_why text; p public.profiles;
  v_opts text[]; v_id uuid; n integer; v_max integer; v_q text := trim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g'));
  v_held boolean;
begin
  perform public.woi_require_feature('polls');
  v_why := public.woi_civic_why_not(v_uid);
  if v_why is not null then raise exception '%', replace(v_why, 'to vote', 'to ask a question'); end if;
  if not public.woi_can_post() then raise exception 'Your account can''t post right now.'; end if;
  if not v_staff and public.woi_account_age_hours(v_uid) < 24 then raise exception 'You can ask questions once your account is a day old. You can vote right away.'; end if;
  if length(v_q) < 8 or public.woi_word_count(v_q) < 3 then raise exception 'Write the question in a few words.'; end if;
  if p_kind not in ('choice', 'multi', 'yes_no', 'scale') then raise exception 'Pick a kind of poll.'; end if;
  if p_scope not in ('community', 'world') then raise exception 'Pick community or world.'; end if;
  if p_results not in ('after_vote', 'live') then raise exception 'Pick when results show.'; end if;
  if p_bill is not null and not v_staff then raise exception 'Polls on a bill are curated by staff.'; end if;
  v_max := case when public.woi_account_age_hours(v_uid) < 24 * 7 then 1 else public.woi_bar_setting('poll_daily') end;
  select count(*) into n from public.polls where created_by = v_uid and created_at > now() - interval '24 hours';
  perform public.woi_commons_rate('polls', n, v_max, 'day');
  if exists (select 1 from public.polls where created_by = v_uid and lower(question) = lower(v_q) and created_at > now() - interval '30 days') then
    raise exception 'You asked this already.';
  end if;
  if p_kind = 'yes_no' then
    v_opts := array['Yes', 'No', 'Not sure'];
  elsif p_kind = 'scale' then
    v_opts := array['Strongly disagree', 'Disagree', 'Not sure', 'Agree', 'Strongly agree'];
  else
    select array_agg(label order by first_n) into v_opts from (
      select (array_agg(left(trim(t.o), 100) order by t.idx))[1] label, min(t.idx) first_n
      from unnest(coalesce(p_options, '{}')) with ordinality t(o, idx)
      where length(trim(t.o)) > 0 group by lower(left(trim(t.o), 100))
    ) x;
    if coalesce(array_length(v_opts, 1), 0) < 2 then raise exception 'Give at least two different choices.'; end if;
    if array_length(v_opts, 1) > 10 then raise exception 'Ten choices at most.'; end if;
  end if;
  select * into p from public.profiles where id = v_uid;
  insert into public.polls (question, details, kind, max_choices, scope, topic, results_mode, closes_at, curated, bill_id, idea_id, created_by, author_name)
  values (v_q, left(coalesce(p_details, ''), 2000), p_kind,
          case when p_kind = 'multi' then least(greatest(coalesce(p_max_choices, 2), 2), array_length(v_opts, 1)) else 1 end,
          p_scope, coalesce(nullif(lower(regexp_replace(coalesce(p_topic, ''), '[^a-zA-Z0-9_-]', '', 'g')), ''), 'general'), p_results,
          case when coalesce(p_days, 0) <= 0 then null else now() + make_interval(days => least(p_days, 365)) end,
          v_staff, p_bill, p_idea, v_uid, coalesce(p.display_name, p.username, 'Member'))
  returning id into v_id;
  insert into public.poll_options (poll_id, label, sort) select v_id, o.label, (o.idx - 1)::int from unnest(v_opts) with ordinality o(label, idx);
  v_held := public.woi_civic_spam_hold('poll', v_id, v_uid, v_q || ' ' || coalesce(p_details, '') || ' ' || array_to_string(v_opts, ' '));
  if v_held then update public.polls set held_at = coalesce(held_at, now()), held_reason = coalesce(held_reason, 'Automatic check: spam') where id = v_id; end if;
  return v_id;
end $$;

create function public.woi_poll_tally(p_poll uuid, p_established boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label,
           'votes', case when p_established then o.votes_established else o.votes end) order by o.sort), '[]'::jsonb)
  from public.poll_options o where o.poll_id = p_poll;
$$;

create function public.poll_results(p_poll uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.polls; v_uid uuid := auth.uid(); v_mine uuid[]; v_see boolean; v_staff boolean := public.woi_is_staff(auth.uid());
  v_min integer := public.woi_bar_setting('country_min'); v_gap numeric;
begin
  perform public.woi_polls_close_due();
  select * into p from public.polls where id = p_poll;
  if not found or ((p.status = 'removed' or p.held_at is not null) and p.created_by is distinct from v_uid and not v_staff) then
    raise exception 'That poll was not found.';
  end if;
  select coalesce(array_agg(option_id), '{}') into v_mine from public.poll_votes where poll_id = p_poll and user_id = v_uid;
  v_see := p.status <> 'open' or p.results_mode = 'live' or cardinality(v_mine) > 0 or v_staff or p.created_by = v_uid;
  -- Largest gap, in points, between everyone and established accounts.
  if v_see and p.voters_established >= 10 and p.voters > p.voters_established then
    select max(abs(o.votes::numeric / greatest(p.voters, 1) - o.votes_established::numeric / greatest(p.voters_established, 1))) * 100
      into v_gap from public.poll_options o where o.poll_id = p_poll;
  end if;
  return jsonb_build_object(
    'poll_id', p.id, 'status', p.status, 'kind', p.kind, 'voters', p.voters, 'voters_established', p.voters_established,
    'closes_at', p.closes_at, 'my_votes', to_jsonb(v_mine), 'can_see', v_see,
    'can_vote', p.status = 'open' and p.held_at is null and public.woi_civic_why_not(v_uid) is null,
    'why_not', case when p.status = 'open' then public.woi_civic_why_not(v_uid) end,
    'options', case when v_see then public.woi_poll_tally(p.id)
                    else (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.sort), '[]'::jsonb)
                          from public.poll_options o where o.poll_id = p.id) end,
    'established', case when v_see then public.woi_poll_tally(p.id, true) end,
    'gap', round(coalesce(v_gap, 0)),
    'countries', case when v_see then (select coalesce(jsonb_agg(c order by (c->>'voters')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('country', v.country, 'voters', count(distinct v.user_id),
                 'options', (select jsonb_object_agg(x.option_id, x.n) from (
                      select option_id, count(*) n from public.poll_votes w where w.poll_id = p_poll and w.country = v.country group by option_id) x)) c
        from public.poll_votes v where v.poll_id = p_poll and v.country is not null
        group by v.country having count(distinct v.user_id) >= v_min order by count(distinct v.user_id) desc limit 16) y) end,
    'countries_hidden', (select count(*) from (select 1 from public.poll_votes v where v.poll_id = p_poll and v.country is not null
                           group by v.country having count(distinct v.user_id) < v_min) z)
  );
end $$;

-- Vote, change or take back (an empty list). p_country is optional, ISO code.
create function public.poll_vote(p_poll uuid, p_options uuid[], p_country text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); p public.polls; v_n integer; v_had integer; v_why text; v_est boolean; v_old_est boolean;
  v_country text := nullif(upper(trim(coalesce(p_country, ''))), '');
begin
  perform public.woi_require_feature('polls');
  perform public.woi_polls_close_due();
  v_why := public.woi_civic_why_not(v_uid);
  if v_why is not null then raise exception '%', v_why; end if;
  select * into p from public.polls where id = p_poll for update;
  if not found or p.held_at is not null or p.status = 'removed' then raise exception 'That poll was not found.'; end if;
  if p.status <> 'open' then raise exception 'This poll has closed.'; end if;
  v_n := coalesce(cardinality(p_options), 0);
  if v_n > p.max_choices then raise exception 'Pick up to % choice(s).', p.max_choices; end if;
  if v_n > 0 and (select count(*) from public.poll_options where poll_id = p_poll and id = any(p_options)) <> v_n then
    raise exception 'Those choices are not on this poll.';
  end if;
  if v_country is not null and v_country !~ '^[A-Z]{2}$' then v_country := null; end if;
  select count(*), coalesce(bool_or(established), false) into v_had, v_old_est from public.poll_votes where poll_id = p_poll and user_id = v_uid;
  if v_had > 0 then
    update public.poll_options o set votes = o.votes - 1, votes_established = o.votes_established - v.established::int
      from public.poll_votes v where v.poll_id = p_poll and v.user_id = v_uid and v.option_id = o.id;
    delete from public.poll_votes where poll_id = p_poll and user_id = v_uid;
  end if;
  v_est := public.woi_is_established(v_uid);
  if v_n > 0 then
    insert into public.poll_votes (poll_id, option_id, user_id, established, country)
    select p_poll, o, v_uid, v_est, v_country from unnest(p_options) o;
    update public.poll_options set votes = votes + 1, votes_established = votes_established + v_est::int
     where poll_id = p_poll and id = any(p_options);
  end if;
  update public.polls set
    voters = voters + (v_n > 0)::int - (v_had > 0)::int,
    voters_established = voters_established + ((v_n > 0) and v_est)::int - ((v_had > 0) and v_old_est)::int
  where id = p_poll;
  return public.poll_results(p_poll);
end $$;

create function public.poll_close(p_poll uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.polls set status = 'closed', closes_at = least(coalesce(closes_at, now()), now())
   where id = p_poll and status = 'open' and (created_by = auth.uid() or public.woi_is_staff(auth.uid()));
  if not found then raise exception 'Only the person who asked (or staff) can close this poll.'; end if;
end $$;

-- Delete your own poll while no one has voted. Staff remove with a reason.
create function public.poll_delete(p_poll uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.polls where id = p_poll and created_by = auth.uid() and voters = 0;
  if not found then raise exception 'You can delete your own poll until someone votes. After that you can close it.'; end if;
end $$;

create function public.poll_moderate(p_poll uuid, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p public.polls;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only moderators can do that.'; end if;
  select * into p from public.polls where id = p_poll for update;
  if not found then raise exception 'That poll was not found.'; end if;
  if p_action = 'feature' then
    update public.polls set is_featured = true, featured_at = now() where id = p_poll;
  elsif p_action = 'unfeature' then
    update public.polls set is_featured = false where id = p_poll;
  elsif p_action = 'remove' then
    if length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Say why, so the person who asked knows.'; end if;
    update public.polls set status = 'removed', removed_reason = left(p_note, 400), is_featured = false where id = p_poll;
    if p.created_by is not null then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (p.created_by, auth.uid(), 'polls', format('Your poll "%s" was taken down: %s', left(p.question, 80), left(p_note, 200)), '/?page=polls');
    end if;
  elsif p_action = 'reopen' then
    update public.polls set status = 'open', removed_reason = null, closes_at = case when closes_at <= now() then now() + interval '7 days' else closes_at end where id = p_poll;
  else
    raise exception 'unknown action %', p_action;
  end if;
end $$;

create function public.poll_shared(p_poll uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if auth.uid() is null then return null; end if;
  insert into public.poll_shares (poll_id, user_id) values (p_poll, auth.uid()) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n > 0 then update public.polls set shares = shares + 1 where id = p_poll; end if;
  return (select shares from public.polls where id = p_poll);
end $$;

-- The lists. tab: trending, new, world, featured, closing, results, mine, bill.
create function public.polls_feed(p_tab text default 'trending', p_topic text default null, p_bill uuid default null,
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
        'voted', exists (select 1 from public.poll_votes v where v.poll_id = p.id and v.user_id = v_uid),
        'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) order by o.sort), '[]'::jsonb)
                    from public.poll_options o where o.poll_id = p.id)) item,
      row_number() over (order by
        case when p_tab = 'trending' then (coalesce(r.recent, 0) * 2 + p.voters * 0.2 + p.shares * 3 + 1)
                                           / power(extract(epoch from (now() - p.created_at)) / 3600 + 4, 0.8) end desc nulls last,
        case when p_tab = 'closing' then p.closes_at end asc nulls last,
        case when p_tab = 'featured' then p.featured_at end desc nulls last,
        p.created_at desc) ord
    from public.polls p
    left join lateral (select count(distinct v.user_id)::int recent from public.poll_votes v
                       where v.poll_id = p.id and v.created_at > now() - interval '48 hours') r on true
    where (p.status <> 'removed' or (p_tab = 'mine' and p.created_by = v_uid))
      and (p.held_at is null or p.created_by = v_uid or v_staff)
      and (p_topic is null or p.topic = p_topic)
      and case coalesce(p_tab, 'trending')
            when 'trending' then p.status = 'open'
            when 'new' then p.status = 'open'
            when 'world' then p.scope = 'world'
            when 'featured' then p.is_featured
            when 'closing' then p.status = 'open' and p.closes_at is not null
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

-- What a link preview may show. Hidden results stay hidden on the card too.
create function public.get_poll_card(p_poll uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'question', p.question, 'kind', p.kind, 'scope', p.scope, 'topic', p.topic,
      'status', case when p.status = 'open' and p.closes_at <= now() then 'closed' else p.status end,
      'voters', p.voters, 'author_name', p.author_name, 'curated', p.curated, 'closes_at', p.closes_at,
      'show_results', p.status <> 'open' or p.results_mode = 'live' or p.closes_at <= now(),
      'countries', (select count(distinct v.country) from public.poll_votes v where v.poll_id = p.id and v.country is not null),
      'options', (select coalesce(jsonb_agg(jsonb_build_object('label', o.label,
                    'pct', case when p.status <> 'open' or p.results_mode = 'live' or p.closes_at <= now()
                                then round(o.votes * 100.0 / greatest(p.voters, 1)) end) order by o.sort), '[]'::jsonb)
                  from public.poll_options o where o.poll_id = p.id))
  from public.polls p where p.id = p_poll and p.status <> 'removed' and p.held_at is null;
$$;

create function public.get_bill_card(p_bill uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', b.id, 'title', b.title, 'bill_number', b.bill_number, 'jurisdiction', b.jurisdiction,
      'level', b.level, 'topic', b.topic, 'stage', b.stage, 'stage_label', public.woi_bill_stage_label(b.stage),
      'summary', left(b.summary, 300), 'voters', b.supports + b.opposes + b.unsures, 'followers', b.followers,
      'next_step_at', b.next_step_at)
  from public.bills b where b.id = p_bill and b.status <> 'draft';
$$;

create function public.bills_list(p_tab text default 'active', p_level text default null, p_topic text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(b) - 'curated_by'
      || jsonb_build_object('voters', b.supports + b.opposes + b.unsures,
           'stage_label', public.woi_bill_stage_label(b.stage),
           'my_stance', (select v.stance from public.bill_votes v where v.bill_id = b.id and v.user_id = auth.uid()),
           'following', exists (select 1 from public.bill_follows f where f.bill_id = b.id and f.user_id = auth.uid()),
           'polls', (select count(*) from public.polls p where p.bill_id = b.id and p.status <> 'removed' and p.held_at is null))
      || case when exists (select 1 from public.bill_votes v where v.bill_id = b.id and v.user_id = auth.uid())
                   or public.woi_is_staff(auth.uid()) or b.status = 'archived'
              then '{}'::jsonb else jsonb_build_object('supports', null, 'opposes', null, 'unsures', null) end
      order by b.next_step_at nulls last, b.updated_at desc), '[]'::jsonb)
  from public.bills b
  where (b.status = 'published' or (b.status = 'archived' and p_tab = 'decided') or (b.status = 'draft' and p_tab = 'drafts' and public.woi_is_staff(auth.uid())))
    and case coalesce(p_tab, 'active')
          when 'active' then b.status = 'published' and b.stage not in ('signed', 'enacted', 'vetoed', 'failed', 'withdrawn')
          when 'decided' then b.status = 'archived' or b.stage in ('signed', 'enacted', 'vetoed', 'failed', 'withdrawn')
          when 'following' then exists (select 1 from public.bill_follows f where f.bill_id = b.id and f.user_id = auth.uid())
          when 'drafts' then b.status = 'draft'
          else true end
    and (p_level is null or b.level = p_level)
    and (p_topic is null or b.topic = p_topic);
$$;

-- -----------------------------------------------------------------------------
-- 6. Reports and the staff queue for these places
-- -----------------------------------------------------------------------------
create table public.civic_reports (
  target_type text not null check (target_type in ('mini_idea', 'mini_reply', 'poll', 'bill_reason')),
  target_id   uuid not null,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason      text not null check (length(reason) between 2 and 300),
  status      text not null default 'open' check (status in ('open', 'cleared', 'actioned')),
  created_at  timestamptz not null default now(),
  primary key (target_type, target_id, reporter_id)
);
alter table public.civic_reports enable row level security;
create policy civic_reports_staff_read on public.civic_reports for select to authenticated using (public.woi_is_staff(auth.uid()));
revoke insert, update, delete on public.civic_reports from anon, authenticated;

create function public.woi_civic_hold(p_type text, p_id uuid, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if p_type = 'mini_idea' then
    update public.mini_ideas set held_at = now(), held_reason = p_reason where id = p_id and held_at is null;
  elsif p_type = 'mini_reply' then
    update public.mini_idea_replies set held_at = now(), held_reason = p_reason where id = p_id and held_at is null;
  elsif p_type = 'poll' then
    update public.polls set held_at = now(), held_reason = p_reason where id = p_id and held_at is null;
  elsif p_type = 'bill_reason' then
    update public.bill_votes set held_at = now(), held_reason = p_reason where id = p_id and held_at is null;
  end if;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function public.woi_civic_hold(text, uuid, text) from public, anon, authenticated;

-- Members report. Enough reports from accounts older than 3 days hold it.
create function public.civic_report(p_type text, p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'Sign in to report.'; end if;
  if p_type not in ('mini_idea', 'mini_reply', 'poll', 'bill_reason') then raise exception 'That can''t be reported here.'; end if;
  if (select count(*) from public.civic_reports where reporter_id = auth.uid() and created_at > now() - interval '24 hours') >= 30 then
    raise exception 'rate limit: you can send up to 30 reports per day.' using errcode = 'P0429';
  end if;
  insert into public.civic_reports (target_type, target_id, reporter_id, reason)
  values (p_type, p_id, auth.uid(), left(trim(coalesce(nullif(trim(p_reason), ''), 'other')), 300))
  on conflict do nothing;
  select count(*) into n from public.civic_reports r join public.profiles pr on pr.id = r.reporter_id
   where r.target_type = p_type and r.target_id = p_id and r.status = 'open' and pr.created_at < now() - interval '3 days';
  if n >= public.woi_bar_setting('report_hold_at') then
    perform public.woi_civic_hold(p_type, p_id, format('Held after %s reports', n));
  end if;
end $$;

-- Release (put back) or remove one held or reported item.
create function public.civic_moderate(p_type text, p_id uuid, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_what text;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only moderators can do that.'; end if;
  if p_action not in ('release', 'remove', 'hold') then raise exception 'unknown action %', p_action; end if;
  if p_action = 'hold' then
    perform public.woi_civic_hold(p_type, p_id, coalesce(nullif(trim(p_note), ''), 'Held by a moderator'));
  elsif p_type = 'mini_idea' then
    select author_id into v_author from public.mini_ideas where id = p_id; v_what := 'mini idea';
    if p_action = 'release' then update public.mini_ideas set held_at = null, held_reason = null where id = p_id;
    else delete from public.mini_ideas where id = p_id; end if;
  elsif p_type = 'mini_reply' then
    select author_id into v_author from public.mini_idea_replies where id = p_id; v_what := 'reply';
    if p_action = 'release' then
      update public.mini_idea_replies set held_at = null, held_reason = null where id = p_id and held_at is not null;
      if found then update public.mini_ideas m set replies = replies + 1 from public.mini_idea_replies r where r.id = p_id and m.id = r.mini_id; end if;
    else
      delete from public.mini_idea_replies where id = p_id;
    end if;
  elsif p_type = 'poll' then
    select created_by into v_author from public.polls where id = p_id; v_what := 'poll';
    if p_action = 'release' then update public.polls set held_at = null, held_reason = null where id = p_id;
    else update public.polls set status = 'removed', removed_reason = coalesce(nullif(trim(p_note), ''), 'Removed by a moderator'), held_at = null where id = p_id; end if;
  elsif p_type = 'bill_reason' then
    select user_id into v_author from public.bill_votes where id = p_id; v_what := 'reason';
    if p_action = 'release' then update public.bill_votes set held_at = null, held_reason = null where id = p_id;
    else update public.bill_votes set reason = null, held_at = null, held_reason = null where id = p_id; end if;
  else
    raise exception 'unknown type %', p_type;
  end if;
  update public.civic_reports set status = case when p_action = 'release' then 'cleared' else 'actioned' end
   where target_type = p_type and target_id = p_id and status = 'open';
  update public.content_flags set status = case when p_action = 'release' then 'cleared' else 'actioned' end,
         reviewed_by = auth.uid(), reviewed_at = now()
   where target_type = p_type and target_id = p_id::text and status = 'open';
  if v_author is not null and p_action <> 'hold' then
    insert into public.notifications (user_id, actor_id, type, message)
    values (v_author, auth.uid(), 'safety', case when p_action = 'release'
      then format('Your %s was checked and is visible again.', v_what)
      else format('A moderator removed your %s%s. You can appeal from your safety page.', v_what,
                  case when length(trim(coalesce(p_note, ''))) > 0 then ': ' || left(p_note, 200) else '' end) end);
  end if;
end $$;

-- Everything waiting for staff in these places.
create function public.civic_queue()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  return jsonb_build_object(
    'ideas', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'author_name', i.author_name,
                'score', i.quality_score, 'signals', i.quality_report->'signals', 'excerpt', left(i.markdown_body, 300), 'created_at', i.created_at)
                order by i.created_at desc), '[]'::jsonb)
              from public.ideas i where i.quality_state = 'held'
                and not exists (select 1 from public.idea_rank_overrides o where o.idea_id = i.id and o.note = 'Idea bar: kept out by a moderator')),
    'items', (select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb) from (
        select jsonb_build_object('type', 'mini_idea', 'id', m.id, 'text', m.body, 'author_name', m.author_name, 'held_reason', m.held_reason,
                 'created_at', m.created_at, 'reports', (select count(*) from public.civic_reports r where r.target_type = 'mini_idea' and r.target_id = m.id and r.status = 'open')) x
        from public.mini_ideas m where m.held_at is not null
           or exists (select 1 from public.civic_reports r where r.target_type = 'mini_idea' and r.target_id = m.id and r.status = 'open')
        union all
        select jsonb_build_object('type', 'mini_reply', 'id', m.id, 'text', m.body, 'author_name', m.author_name, 'held_reason', m.held_reason,
                 'created_at', m.created_at, 'reports', (select count(*) from public.civic_reports r where r.target_type = 'mini_reply' and r.target_id = m.id and r.status = 'open'))
        from public.mini_idea_replies m where m.held_at is not null
           or exists (select 1 from public.civic_reports r where r.target_type = 'mini_reply' and r.target_id = m.id and r.status = 'open')
        union all
        select jsonb_build_object('type', 'poll', 'id', p.id, 'text', p.question || case when p.details <> '' then ' — ' || left(p.details, 200) else '' end,
                 'author_name', p.author_name, 'held_reason', p.held_reason, 'created_at', p.created_at,
                 'reports', (select count(*) from public.civic_reports r where r.target_type = 'poll' and r.target_id = p.id and r.status = 'open'))
        from public.polls p where p.status <> 'removed' and (p.held_at is not null
           or exists (select 1 from public.civic_reports r where r.target_type = 'poll' and r.target_id = p.id and r.status = 'open'))
        union all
        select jsonb_build_object('type', 'bill_reason', 'id', v.id, 'text', v.reason, 'author_name', pr.display_name, 'held_reason', v.held_reason,
                 'created_at', v.updated_at, 'bill', b.title,
                 'reports', (select count(*) from public.civic_reports r where r.target_type = 'bill_reason' and r.target_id = v.id and r.status = 'open'))
        from public.bill_votes v join public.bills b on b.id = v.bill_id left join public.profiles pr on pr.id = v.user_id
        where v.reason is not null and (v.held_at is not null
           or exists (select 1 from public.civic_reports r where r.target_type = 'bill_reason' and r.target_id = v.id and r.status = 'open'))
      ) q)
  );
end $$;

-- Internal helpers stay internal.
revoke execute on function public.woi_polls_close_due() from anon;

-- -----------------------------------------------------------------------------
-- 7. Counts stay behind the results functions
-- -----------------------------------------------------------------------------
-- "Results show after you vote" has to hold for anyone reading the tables
-- directly, so the per-choice and per-stance counts are not readable there.
-- poll_results, bill_results, bills_list and bill_get decide who sees them.
revoke select on public.poll_options from anon, authenticated;
grant select (id, poll_id, label, sort) on public.poll_options to anon, authenticated;
revoke select on public.bills from anon, authenticated;
grant select (id, title, official_title, bill_number, jurisdiction, level, country, topic, summary, key_points, case_for, case_against,
              sources, official_url, contact_url, stage, status_note, next_step_at, status, voting_open, followers,
              idea_id, agenda_item_id, policy_draft_id, published_at, is_seed, created_at, updated_at)
  on public.bills to anon, authenticated;

-- One bill with its timeline. Split counts only once you've voted (staff always).
create function public.bill_get(p_bill uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(b) - 'curated_by'
      || jsonb_build_object('voters', b.supports + b.opposes + b.unsures,
           'stage_label', public.woi_bill_stage_label(b.stage),
           'polls', (select count(*) from public.polls p where p.bill_id = b.id and p.status <> 'removed' and p.held_at is null),
           'updates', (select coalesce(jsonb_agg(jsonb_build_object('stage', u.stage, 'note', u.note, 'created_at', u.created_at)
                                                 order by u.created_at), '[]'::jsonb)
                       from public.bill_updates u where u.bill_id = b.id))
      || case when exists (select 1 from public.bill_votes v where v.bill_id = b.id and v.user_id = auth.uid())
                   or public.woi_is_staff(auth.uid()) or b.status = 'archived' or not b.voting_open
              then '{}'::jsonb else jsonb_build_object('supports', null, 'opposes', null, 'unsures', null, 'voters_established', null) end
  from public.bills b
  where b.id = p_bill and (b.status <> 'draft' or public.woi_is_staff(auth.uid()));
$$;
