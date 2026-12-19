-- =============================================================================
-- World of Ideas: feed ranking
--
-- The "For You" feed is ordered by one score per idea:
--
--   points  = base + engagement + AI quality + plan completeness
--             + author reputation + new-voice boost
--   score   = points / (age_hours + age_offset) ^ gravity
--             x staff boost x (1 - spam_risk x spam_penalty) x diversity
--
-- Every number in that formula is a row in feed_ranking_weights, so staff can
-- tune the feed from the admin panel without a deploy. Pinned ideas come
-- first; hidden ideas are left out of the ranked feed (they are not deleted).
--
--   1. feed_ranking_weights   the knobs
--   2. idea_rank_overrides    staff pin / boost / demote / hide per idea
--   3. idea_ai_signals        what the periodic AI pass wrote about an idea
--   4. ranking_review_queue   suggestions (from the AI pass) waiting for staff
--   5. Scoring and feed functions
--   6. Staff functions
--
-- The AI pass itself (a scheduled Edge Function) is not in this file. Until it
-- runs, idea_ai_signals is empty and AI quality / spam simply count as zero.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Weights
-- -----------------------------------------------------------------------------
create table public.feed_ranking_weights (
  key           text primary key,
  value         numeric not null,
  default_value numeric not null,
  min_value     numeric not null default 0,
  max_value     numeric not null,
  label         text not null,
  description   text not null default '',
  group_name    text not null default 'Signals',
  sort_order    integer not null default 0,
  updated_by    uuid references public.profiles(id) on delete set null,
  updated_at    timestamptz not null default now(),
  check (value >= min_value and value <= max_value)
);
alter table public.feed_ranking_weights enable row level security;
-- Readable by everyone: the formula is not a secret, and the app's offline
-- fallback uses the same numbers.
create policy feed_ranking_weights_read on public.feed_ranking_weights for select using (true);
revoke insert, update, delete on public.feed_ranking_weights from anon, authenticated;

insert into public.feed_ranking_weights
  (key, value, default_value, min_value, max_value, label, description, group_name, sort_order) values
  ('base',              1,    1,    0, 20,  'Base points',        'Every idea starts with these, so a brand-new idea can still appear.', 'Signals', 10),
  ('votes',             1,    1,    0, 10,  'Votes',              'Points per vote.', 'Signals', 20),
  ('comments',          2,    2,    0, 10,  'Comments',           'Points per comment. Discussion counts for more than a tap.', 'Signals', 30),
  ('shares',            3,    3,    0, 10,  'Shares',             'Points per share.', 'Signals', 40),
  ('saves',             2,    2,    0, 10,  'Saves',              'Points per save.', 'Signals', 50),
  ('views',             0.02, 0.02, 0, 1,   'Views',              'Points per view. Kept small because views are cheap to inflate.', 'Signals', 60),
  ('quality',           20,   20,   0, 100, 'AI quality',         'Points for an idea the AI pass rates 1.0 on quality (scaled down for lower ratings). Zero until the AI pass runs.', 'Quality', 70),
  ('completeness',      10,   10,   0, 50,  'Plan completeness',  'Points for a fully filled-in idea: summary, detailed body, image, roles, resources, tags and a location.', 'Quality', 80),
  ('reputation',        5,    5,    0, 50,  'Author reputation',  'Points for an author at the top of the influence scale (log-scaled, so it helps but does not dominate).', 'Quality', 90),
  ('new_author',        3,    3,    0, 30,  'New voice boost',    'Extra points on an author''s first 3 ideas, so newcomers get seen.', 'Quality', 100),
  ('gravity',           1.5,  1.5,  0, 3,   'Gravity',            'How fast ideas fade with age. 0 = never fade (all-time top), 1.5 = classic hot feed, 2+ = very fast.', 'Time', 110),
  ('age_offset_hours',  2,    2,    0, 48,  'Age offset (hours)', 'Hours added to every idea''s age. Higher values soften the head start of a brand-new idea.', 'Time', 120),
  ('spam_penalty',      0.9,  0.9,  0, 1,   'Spam penalty',       'Share of the score removed when the AI pass rates spam risk at 1.0.', 'Safety', 130),
  ('author_repeat',     0.3,  0.3,  0, 1,   'Same-author spacing','Score cut for each higher-ranked idea by the same author, so one person cannot fill the feed.', 'Diversity', 140),
  ('category_repeat',   0.08, 0.08, 0, 1,   'Same-category spacing', 'Score cut for each higher-ranked idea in the same category, so the feed stays varied.', 'Diversity', 150);

-- -----------------------------------------------------------------------------
-- 2. Staff overrides
-- -----------------------------------------------------------------------------
create table public.idea_rank_overrides (
  idea_id    uuid primary key references public.ideas(id) on delete cascade,
  pinned     boolean not null default false,
  pin_until  timestamptz,
  -- Multiplier on the score: 1 = neutral, above 1 = boost, below 1 = demote.
  boost      numeric not null default 1 check (boost >= 0 and boost <= 10),
  hidden     boolean not null default false,
  note       text,
  set_by     uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.idea_rank_overrides enable row level security;
create policy idea_rank_overrides_staff_read on public.idea_rank_overrides for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.idea_rank_overrides from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. AI signals (written by the AI pass with the service role)
-- -----------------------------------------------------------------------------
create table public.idea_ai_signals (
  idea_id        uuid primary key references public.ideas(id) on delete cascade,
  quality        numeric check (quality between 0 and 1),
  spam_risk      numeric check (spam_risk between 0 and 1),
  abuse_flags    text[] not null default '{}',
  suggested_tags text[] not null default '{}',
  summary        text,
  reason         text,
  model          text,
  -- Hash of the text that was scanned, so an unchanged idea is not re-scanned.
  content_hash   text,
  scanned_at     timestamptz not null default now()
);
alter table public.idea_ai_signals enable row level security;
create policy idea_ai_signals_staff_read on public.idea_ai_signals for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.idea_ai_signals from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Review queue: suggestions wait here until a staff member decides
-- -----------------------------------------------------------------------------
create table public.ranking_review_queue (
  id          uuid primary key default gen_random_uuid(),
  idea_id     uuid not null references public.ideas(id) on delete cascade,
  action      text not null check (action in ('pin', 'boost', 'demote', 'hide', 'add_tags')),
  -- pin: {"days": 3}; boost/demote: {"boost": 1.5}; add_tags: {"tags": ["solar"]}
  payload     jsonb not null default '{}'::jsonb,
  reason      text,
  source      text not null default 'ai' check (source in ('ai', 'staff', 'system')),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at  timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text
);
create index idx_ranking_review_queue_status on public.ranking_review_queue (status, created_at desc);
-- One open suggestion per idea and action; the AI pass upserts against this.
create unique index uq_ranking_review_queue_pending
  on public.ranking_review_queue (idea_id, action) where status = 'pending';
alter table public.ranking_review_queue enable row level security;
create policy ranking_review_queue_staff_read on public.ranking_review_queue for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.ranking_review_queue from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Scoring
-- -----------------------------------------------------------------------------

-- Share (0..1) of the "complete idea" checklist an idea fills in.
create function public.woi_idea_completeness(i public.ideas)
returns numeric language sql immutable as $$
  select (
      (case when length(coalesce(i.description, '')) >= 80 then 1 else 0 end)
    + (case when length(coalesce(i.markdown_body, '')) >= 400 then 1 else 0 end)
    + (case when coalesce(i.title_image, i.thumbnail_url, '') <> '' then 1 else 0 end)
    + (case when jsonb_typeof(i.roles_needed) = 'array' and jsonb_array_length(i.roles_needed) > 0 then 1 else 0 end)
    + (case when jsonb_typeof(i.resources_needed) = 'array' and jsonb_array_length(i.resources_needed) > 0 then 1 else 0 end)
    + (case when cardinality(i.tags) > 0 then 1 else 0 end)
    + (case when coalesce(i.city, '') <> '' or i.lat is not null then 1 else 0 end)
  )::numeric / 7;
$$;

-- Every idea's score with its parts, for the feed and the admin preview.
-- Internal: reads staff-only tables, so only the functions below call it.
create function public.woi_idea_rank_scores(p_category text default null)
returns table (
  idea_id          uuid,
  score            numeric,
  pinned           boolean,
  hidden           boolean,
  engagement       numeric,
  quality_pts      numeric,
  completeness_pts numeric,
  reputation_pts   numeric,
  new_author_pts   numeric,
  age_hours        numeric,
  time_decay       numeric,
  boost            numeric,
  spam_mult        numeric,
  diversity_mult   numeric
)
language sql stable security definer set search_path = public as $$
  with w as (
    select
      coalesce(max(value) filter (where key = 'base'), 1)              as base,
      coalesce(max(value) filter (where key = 'votes'), 1)             as votes,
      coalesce(max(value) filter (where key = 'comments'), 2)          as comments,
      coalesce(max(value) filter (where key = 'shares'), 3)            as shares,
      coalesce(max(value) filter (where key = 'saves'), 2)             as saves,
      coalesce(max(value) filter (where key = 'views'), 0.02)          as views,
      coalesce(max(value) filter (where key = 'quality'), 20)          as quality,
      coalesce(max(value) filter (where key = 'completeness'), 10)     as completeness,
      coalesce(max(value) filter (where key = 'reputation'), 5)        as reputation,
      coalesce(max(value) filter (where key = 'new_author'), 3)        as new_author,
      coalesce(max(value) filter (where key = 'gravity'), 1.5)         as gravity,
      coalesce(max(value) filter (where key = 'age_offset_hours'), 2)  as age_offset,
      coalesce(max(value) filter (where key = 'spam_penalty'), 0.9)    as spam_penalty,
      coalesce(max(value) filter (where key = 'author_repeat'), 0.3)   as author_repeat,
      coalesce(max(value) filter (where key = 'category_repeat'), 0.08) as category_repeat
    from public.feed_ranking_weights
  ),
  top_influence as (
    select greatest(coalesce(max(influence), 0), 1)::numeric as m from public.profiles
  ),
  saves as (
    select s.idea_id, count(*)::numeric as n from public.saved_ideas s group by s.idea_id
  ),
  parts as (
    select
      i.id,
      coalesce(i.author_id, i.id) as author_key,
      i.category,
      coalesce(o.pinned and (o.pin_until is null or o.pin_until > now()), false) as pinned,
      coalesce(o.hidden, false) as hidden,
      greatest(
        i.votes * w.votes + i.comment_count * w.comments + i.shares * w.shares
        + coalesce(sv.n, 0) * w.saves + i.view_count * w.views, 0)::numeric as engagement,
      (coalesce(a.quality, 0) * w.quality)::numeric as quality_pts,
      (public.woi_idea_completeness(i) * w.completeness)::numeric as completeness_pts,
      (ln(1 + greatest(coalesce(p.influence, 0), 0)) / ln(1 + t.m) * w.reputation)::numeric as reputation_pts,
      (case when p.id is not null and p.submissions <= 3 then w.new_author else 0 end)::numeric as new_author_pts,
      greatest(extract(epoch from (now() - i.created_at)) / 3600.0, 0)::numeric as age_hours,
      coalesce(o.boost, 1)::numeric as boost,
      (1 - coalesce(a.spam_risk, 0) * w.spam_penalty)::numeric as spam_mult,
      w.base, w.gravity, w.age_offset, w.author_repeat, w.category_repeat
    from public.ideas i
    cross join w
    cross join top_influence t
    left join saves sv on sv.idea_id = i.id
    left join public.profiles p on p.id = i.author_id
    left join public.idea_rank_overrides o on o.idea_id = i.id
    left join public.idea_ai_signals a on a.idea_id = i.id
    where p_category is null or i.category = p_category
  ),
  scored as (
    select x.*,
      (1 / power(greatest(x.age_hours + x.age_offset, 0.1), x.gravity))::numeric as time_decay
    from parts x
  ),
  pre as (
    select s.*,
      (s.base + s.engagement + s.quality_pts + s.completeness_pts + s.reputation_pts + s.new_author_pts)
        * s.time_decay * s.boost * s.spam_mult as pre_score
    from scored s
  ),
  -- Diversity: the 2nd idea by an author keeps (1 - author_repeat) of its
  -- score, the 3rd (1 - author_repeat)^2, and so on; likewise per category.
  -- Hidden ideas are left out first so they do not push others down.
  diversified as (
    select d.*,
      (power(1 - d.author_repeat, (row_number() over (partition by d.author_key order by d.pre_score desc) - 1)::numeric)
       * power(1 - d.category_repeat, (row_number() over (partition by d.category order by d.pre_score desc) - 1)::numeric))::numeric
        as diversity_mult
    from pre d
    where not d.hidden
    union all
    select d.*, 1::numeric from pre d where d.hidden
  )
  select id, pre_score * diversity_mult, pinned, hidden, engagement, quality_pts, completeness_pts,
         reputation_pts, new_author_pts, age_hours, time_decay, boost, spam_mult, diversity_mult
  from diversified;
$$;
revoke execute on function public.woi_idea_rank_scores(text) from public, anon, authenticated;

-- The "For You" feed: pinned first, then by score. Hidden ideas left out.
create function public.fetch_ranked_ideas(p_limit integer default 120, p_category text default null)
returns setof public.ideas language sql stable security definer set search_path = public as $$
  select i.*
  from public.woi_idea_rank_scores(p_category) r
  join public.ideas i on i.id = r.idea_id
  where not r.hidden
  order by r.pinned desc, r.score desc, i.created_at desc
  limit least(greatest(coalesce(p_limit, 120), 1), 500);
$$;

-- Same order, ids and scores only: the app already holds the idea rows.
create function public.fetch_feed_rank(p_limit integer default 500)
returns table (idea_id uuid, rank integer, pinned boolean)
language sql stable security definer set search_path = public as $$
  select r.idea_id,
         (row_number() over (order by r.pinned desc, r.score desc, i.created_at desc))::integer,
         r.pinned
  from public.woi_idea_rank_scores(null) r
  join public.ideas i on i.id = r.idea_id
  where not r.hidden
  order by 2
  limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;

-- -----------------------------------------------------------------------------
-- 6. Staff functions
-- -----------------------------------------------------------------------------

-- Feed preview with every part of the score, plus overrides and AI signals.
create function public.admin_feed_ranking_preview(p_limit integer default 50, p_include_hidden boolean default true)
returns table (
  idea_id uuid, title text, author_name text, category text, created_at timestamptz,
  rank integer, score numeric, pinned boolean, pin_until timestamptz, hidden boolean, boost numeric,
  engagement numeric, quality_pts numeric, completeness_pts numeric, reputation_pts numeric,
  new_author_pts numeric, age_hours numeric, time_decay numeric, spam_mult numeric, diversity_mult numeric,
  ai_quality numeric, ai_spam_risk numeric, ai_flags text[], ai_tags text[], ai_reason text, ai_scanned_at timestamptz,
  override_note text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: staff only';
  end if;
  return query
  select r.idea_id, i.title, i.author_name, i.category, i.created_at,
         (row_number() over (order by r.hidden, r.pinned desc, r.score desc, i.created_at desc))::integer,
         round(r.score, 4), r.pinned, o.pin_until, r.hidden, r.boost,
         round(r.engagement, 2), round(r.quality_pts, 2), round(r.completeness_pts, 2), round(r.reputation_pts, 2),
         round(r.new_author_pts, 2), round(r.age_hours, 1), round(r.time_decay, 5), round(r.spam_mult, 3), round(r.diversity_mult, 3),
         a.quality, a.spam_risk, a.abuse_flags, a.suggested_tags, a.reason, a.scanned_at,
         o.note
  from public.woi_idea_rank_scores(null) r
  join public.ideas i on i.id = r.idea_id
  left join public.idea_rank_overrides o on o.idea_id = r.idea_id
  left join public.idea_ai_signals a on a.idea_id = r.idea_id
  where p_include_hidden or not r.hidden
  order by 6
  limit least(greatest(coalesce(p_limit, 50), 1), 500);
end $$;

-- Change one weight (admins). The value is clamped to the row's range.
create function public.set_feed_ranking_weight(p_key text, p_value numeric)
returns public.feed_ranking_weights language plpgsql security definer set search_path = public as $$
declare v_row public.feed_ranking_weights;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  update public.feed_ranking_weights
     set value = least(greatest(coalesce(p_value, default_value), min_value), max_value),
         updated_by = auth.uid(), updated_at = now()
   where key = p_key
  returning * into v_row;
  if v_row.key is null then raise exception 'unknown weight %', p_key; end if;
  return v_row;
end $$;

-- Put every weight back to its default (admins).
create function public.reset_feed_ranking_weights()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  update public.feed_ranking_weights
     set value = default_value, updated_by = auth.uid(), updated_at = now();
end $$;

-- Pin, boost, demote or hide one idea (admins and moderators). Pass null to
-- keep a field as it is.
create function public.set_idea_rank_override(
  p_idea_id   uuid,
  p_pinned    boolean default null,
  p_pin_until timestamptz default null,
  p_boost     numeric default null,
  p_hidden    boolean default null,
  p_note      text default null
)
returns public.idea_rank_overrides language plpgsql security definer set search_path = public as $$
declare v_row public.idea_rank_overrides;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: staff only';
  end if;
  insert into public.idea_rank_overrides as o (idea_id, pinned, pin_until, boost, hidden, note, set_by)
  values (p_idea_id, coalesce(p_pinned, false), p_pin_until,
          least(greatest(coalesce(p_boost, 1), 0), 10), coalesce(p_hidden, false), p_note, auth.uid())
  on conflict (idea_id) do update set
    pinned     = coalesce(p_pinned, o.pinned),
    pin_until  = case when p_pinned is false then null
                      when p_pinned is true then p_pin_until
                      else coalesce(p_pin_until, o.pin_until) end,
    boost      = coalesce(least(greatest(p_boost, 0), 10), o.boost),
    hidden     = coalesce(p_hidden, o.hidden),
    note       = coalesce(p_note, o.note),
    set_by     = auth.uid(),
    updated_at = now()
  returning * into v_row;
  return v_row;
end $$;

-- Drop every override on one idea, back to its plain score (staff).
create function public.clear_idea_rank_override(p_idea_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: staff only';
  end if;
  delete from public.idea_rank_overrides where idea_id = p_idea_id;
end $$;

-- Staff can queue a suggestion by hand too (the AI pass uses the service role).
create function public.suggest_ranking_action(p_idea_id uuid, p_action text, p_payload jsonb default '{}'::jsonb, p_reason text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: staff only';
  end if;
  insert into public.ranking_review_queue (idea_id, action, payload, reason, source)
  values (p_idea_id, p_action, coalesce(p_payload, '{}'::jsonb), p_reason,
          case when auth.role() = 'service_role' then 'ai' else 'staff' end)
  on conflict (idea_id, action) where status = 'pending'
  do update set payload = excluded.payload, reason = excluded.reason, created_at = now()
  returning id into v_id;
  return v_id;
end $$;

-- Approve (apply) or reject one queued suggestion (staff).
create function public.decide_ranking_review(p_id uuid, p_approve boolean, p_note text default null)
returns public.ranking_review_queue language plpgsql security definer set search_path = public as $$
declare
  v_item public.ranking_review_queue;
  v_days numeric;
  v_tags text[];
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: staff only';
  end if;
  select * into v_item from public.ranking_review_queue where id = p_id for update;
  if v_item.id is null then raise exception 'no such review item'; end if;
  if v_item.status <> 'pending' then raise exception 'already decided'; end if;

  if p_approve then
    if v_item.action = 'pin' then
      v_days := least(greatest(coalesce((v_item.payload ->> 'days')::numeric, 3), 0.1), 30);
      perform public.set_idea_rank_override(v_item.idea_id, true, now() + v_days * interval '1 day', null, null, p_note);
    elsif v_item.action = 'boost' then
      perform public.set_idea_rank_override(v_item.idea_id, null, null,
        greatest(coalesce((v_item.payload ->> 'boost')::numeric, 1.5), 1), null, p_note);
    elsif v_item.action = 'demote' then
      perform public.set_idea_rank_override(v_item.idea_id, null, null,
        least(coalesce((v_item.payload ->> 'boost')::numeric, 0.5), 1), null, p_note);
    elsif v_item.action = 'hide' then
      perform public.set_idea_rank_override(v_item.idea_id, null, null, null, true, p_note);
    elsif v_item.action = 'add_tags' then
      select coalesce(array_agg(distinct lower(trim(t))), '{}') into v_tags
      from jsonb_array_elements_text(coalesce(v_item.payload -> 'tags', '[]'::jsonb)) t
      where trim(t) <> '';
      update public.ideas
         set tags = (select coalesce(array_agg(distinct x), '{}') from unnest(tags || v_tags) x)
       where id = v_item.idea_id;
    end if;
  end if;

  update public.ranking_review_queue
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
   where id = p_id
  returning * into v_item;
  return v_item;
end $$;
