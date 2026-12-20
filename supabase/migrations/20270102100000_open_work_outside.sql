-- =============================================================================
-- Open Work: work from other sites, and better ways to find work.
--
-- Builds on 20270102000000_open_work.sql.
--
--   1. The open_work_outside switch (off). Nothing from other sites shows
--      until it is on AND an admin has turned on a source after checking that
--      source's terms.
--   2. outside_sources: where listings come from (Zooniverse, ReliefWeb,
--      HOT Tasking Manager, GitHub issues, partner feeds, RSS, or added by
--      hand). Every source starts off. Turning one on records who checked its
--      terms and what they found.
--   3. outside_listings: what the importer (Edge Function open-work-import)
--      brought in. Each one keeps its credit and a link back to the original;
--      we show a short summary, never the whole post. The same scam scan as
--      our own listings runs on them: a flag holds the listing until staff
--      look. Three reports from established members hold it too.
--   4. Work alerts: a member saves a search (kinds, theme, place, words, near a
--      spot) and gets one notification a day at most when new work matches.
--   5. Timers: the importer every 6 hours, alerts every hour (pg_cron + pg_net,
--      only when their Vault secrets exist).
--
-- Nothing here moves money. Paid work from other sites is applied for there.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Switch
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('open_work_outside', 'Work from other sites',
   'Open Work also shows volunteer work and missions from other sites (each source turned on by an admin after checking its terms), with credit and a link back.',
   'off', 33)
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- 2. Sources
-- -----------------------------------------------------------------------------
create table public.outside_sources (
  key              text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  name             text not null check (length(name) between 2 and 80),
  home_url         text not null check (home_url ~* '^https://'),
  adapter          text not null check (adapter in ('zooniverse', 'reliefweb', 'hot_tasks', 'github_issues', 'open_work_feed', 'rss', 'manual')),
  config           jsonb not null default '{}',
  credit           text not null check (length(credit) between 2 and 80),
  default_kind     text not null default 'task' check (default_kind in ('task', 'mission', 'shift', 'role', 'gig')),
  default_theme    text check (default_theme is null or default_theme = any (public.woi_good_themes())),
  terms_url        text check (terms_url is null or terms_url ~* '^https://'),
  terms_note       text not null default '' check (length(terms_note) <= 1000),
  setup_note       text not null default '' check (length(setup_note) <= 1000),
  enabled          boolean not null default false,
  terms_checked_by uuid references public.profiles(id) on delete set null,
  terms_checked_at timestamptz,
  max_items        integer not null default 200 check (max_items between 1 and 1000),
  last_run_at      timestamptz,
  last_status      text,
  last_count       integer,
  last_error       text,
  created_at       timestamptz not null default now()
);
alter table public.outside_sources enable row level security;
create policy outside_sources_staff_read on public.outside_sources for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.outside_sources from anon, authenticated;
revoke all on public.outside_sources from anon;

-- Every source starts off. Admins check each one's terms before turning it on.
insert into public.outside_sources (key, name, home_url, adapter, config, credit, default_kind, default_theme, terms_url, setup_note) values
  ('zooniverse', 'Zooniverse', 'https://www.zooniverse.org', 'zooniverse', '{}', 'Zooniverse', 'task', 'tech', null,
   'Public projects API, no key. People-powered research you can do from home: classify photos, transcribe records.'),
  ('reliefweb_jobs', 'ReliefWeb jobs', 'https://reliefweb.int/jobs', 'reliefweb', '{"endpoint": "jobs"}', 'ReliefWeb (UN OCHA)', 'role', 'civic',
   'https://reliefweb.int/job-terms',
   'Needs a pre-approved appname from ReliefWeb (request form in their API docs). Set it as the RELIEFWEB_APPNAME secret. Their terms limit reuse: we show title, organization, place and closing date, and link back.'),
  ('hot_tasks', 'HOT Tasking Manager', 'https://tasks.hotosm.org', 'hot_tasks', '{"api_base": ""}', 'Humanitarian OpenStreetMap Team', 'mission', 'community', null,
   'Remote mapping for disaster response. Set config.api_base to the current Tasking Manager API address before turning it on.'),
  ('github_good_first', 'Open-source good first issues', 'https://github.com', 'github_issues', '{"repos": []}', 'GitHub', 'task', 'tech', null,
   'Good first issues from a list of civic, climate and humanitarian repositories you choose (config.repos). Uses the GITHUB_TOKEN secret if set.'),
  ('partner_feeds', 'Partner feeds', 'https://worldofideas.earth', 'open_work_feed', '{"urls": []}', 'Partner', 'task', null, null,
   'Organizations that publish an Open Work feed (docs/OPEN_WORK.md) and agreed to be listed. Add their feed URLs to config.urls.'),
  ('rss_feeds', 'RSS feeds', 'https://worldofideas.earth', 'rss', '{"urls": []}', 'Partner', 'task', null, null,
   'RSS or Atom feeds of opportunities from organizations that agreed to be listed.'),
  ('manual', 'Added by staff', 'https://worldofideas.earth', 'manual', '{}', 'Added by staff', 'task', null, null,
   'Single listings staff add by hand from another site, with credit and a link.')
on conflict (key) do nothing;

-- Admins turn a source on only after checking its terms, and say what they found.
create function public.set_outside_source(p_key text, p_enabled boolean, p_terms_note text default null, p_config jsonb default null)
returns public.outside_sources language plpgsql security definer set search_path = public as $$
declare v_s public.outside_sources; v_note text := nullif(trim(coalesce(p_terms_note, '')), '');
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'admins only'; end if;
  select * into v_s from public.outside_sources where key = p_key for update;
  if v_s.key is null then raise exception 'source not found'; end if;
  if p_enabled and v_s.adapter <> 'manual' and v_note is null and v_s.terms_checked_at is null then
    raise exception 'say what their terms allow before turning a source on';
  end if;
  if p_config is not null and jsonb_typeof(p_config) <> 'object' then raise exception 'config must be an object'; end if;
  update public.outside_sources set
    enabled = coalesce(p_enabled, enabled),
    config = coalesce(p_config, config),
    terms_note = coalesce(left(v_note, 1000), terms_note),
    terms_checked_by = case when v_note is not null then auth.uid() else terms_checked_by end,
    terms_checked_at = case when v_note is not null then now() else terms_checked_at end
  where key = p_key returning * into v_s;
  -- Turning a source off takes its listings down at once.
  if not v_s.enabled then
    update public.outside_listings set status = 'gone' where source_key = p_key and status in ('live', 'held');
  end if;
  return v_s;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Listings
-- -----------------------------------------------------------------------------
create table public.outside_listings (
  id             uuid primary key default gen_random_uuid(),
  source_key     text not null references public.outside_sources(key) on delete cascade,
  external_id    text not null check (length(external_id) between 1 and 200),
  kind           text not null default 'task' check (kind in ('task', 'mission', 'shift', 'role', 'gig')),
  title          text not null check (length(title) between 3 and 200),
  summary        text not null default '' check (length(summary) <= 600),
  url            text not null check (url ~* '^https://' and length(url) <= 600),
  org_name       text check (org_name is null or length(org_name) <= 120),
  theme          text check (theme is null or theme = any (public.woi_good_themes())),
  skills         text[] not null default '{}' check (cardinality(skills) <= 8),
  is_remote      boolean not null default true,
  city           text check (city is null or length(city) <= 80),
  country        text check (country is null or length(country) <= 80),
  lat            double precision check (lat is null or lat between -90 and 90),
  lng            double precision check (lng is null or lng between -180 and 180),
  starts_at      timestamptz,
  ends_at        timestamptz,
  paid           boolean not null default false,
  status         text not null default 'live' check (status in ('live', 'held', 'hidden', 'gone')),
  scan_flags     text[] not null default '{}',
  hidden_by      uuid references public.profiles(id) on delete set null,
  hidden_reason  text check (hidden_reason is null or length(hidden_reason) <= 300),
  added_by       uuid references public.profiles(id) on delete set null,
  first_seen_at  timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  unique (source_key, external_id),
  check ((lat is null) = (lng is null))
);
create index idx_outside_listings_live on public.outside_listings (first_seen_at desc) where status = 'live';
alter table public.outside_listings enable row level security;
create policy outside_listings_staff_read on public.outside_listings for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.outside_listings from anon, authenticated;
revoke all on public.outside_listings from anon;

-- Plain text only: no tags, no entities, single spaces.
create function public.woi_plain_text(p_text text, p_max integer)
returns text language sql immutable as $$
  select nullif(left(trim(regexp_replace(
           replace(replace(replace(replace(replace(regexp_replace(coalesce(p_text, ''), '<[^>]*>', ' ', 'g'),
             '&nbsp;', ' '), '&amp;', '&'), '&quot;', '"'), '&#39;', ''''), '&lt;', '<'),
           '\s+', ' ', 'g')), p_max), '');
$$;

-- The importer sends a batch for one source. New and changed listings are
-- saved; ones staff hid stay hidden; flagged ones wait for staff; with
-- p_complete, listings the source no longer has are marked gone.
create function public.outside_upsert(p_source text, p_items jsonb, p_complete boolean default true, p_error text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_s public.outside_sources;
  v_item jsonb;
  v_title text; v_summary text; v_url text; v_ext text; v_kind text; v_theme text;
  v_flags text[];
  v_lat double precision; v_lng double precision;
  v_seen text[] := '{}';
  v_new integer := 0; v_held integer := 0; v_skipped integer := 0; v_gone integer := 0;
  v_existing public.outside_listings;
begin
  select * into v_s from public.outside_sources where key = p_source for update;
  if v_s.key is null then raise exception 'source not found'; end if;
  if p_error is not null then
    update public.outside_sources set last_run_at = now(), last_status = 'error', last_error = left(p_error, 500) where key = p_source;
    return jsonb_build_object('error', p_error);
  end if;
  if not v_s.enabled then return jsonb_build_object('skipped', 'source is off'); end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then raise exception 'items must be an array'; end if;

  for v_item in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) limit v_s.max_items loop
    v_ext := left(nullif(trim(v_item->>'external_id'), ''), 200);
    v_title := public.woi_plain_text(v_item->>'title', 200);
    v_summary := coalesce(public.woi_plain_text(v_item->>'summary', 600), '');
    v_url := nullif(trim(v_item->>'url'), '');
    if v_ext is null or v_title is null or length(v_title) < 3 or v_url is null or v_url !~* '^https://[^\s/@]+\.[^\s/@]+(/|$)' or length(v_url) > 600 then
      v_skipped := v_skipped + 1; continue;
    end if;
    v_kind := coalesce(nullif(v_item->>'kind', ''), v_s.default_kind);
    if v_kind not in ('task', 'mission', 'shift', 'role', 'gig') then v_kind := v_s.default_kind; end if;
    v_theme := coalesce(nullif(v_item->>'theme', ''), public.woi_category_theme(v_item->>'category'), v_s.default_theme);
    if v_theme is not null and not v_theme = any (public.woi_good_themes()) then v_theme := v_s.default_theme; end if;
    v_lat := case when jsonb_typeof(v_item->'lat') = 'number' then (v_item->>'lat')::double precision end;
    v_lng := case when jsonb_typeof(v_item->'lng') = 'number' then (v_item->>'lng')::double precision end;
    if v_lat is null or v_lng is null or v_lat not between -90 and 90 or v_lng not between -180 and 180 then v_lat := null; v_lng := null; end if;
    v_flags := public.woi_role_scan(concat_ws(' ', v_title, v_summary), case when coalesce((v_item->>'paid')::boolean, false) then 'paid' else 'volunteer' end);
    v_seen := v_seen || v_ext;

    select * into v_existing from public.outside_listings where source_key = p_source and external_id = v_ext;
    insert into public.outside_listings (source_key, external_id, kind, title, summary, url, org_name, theme, skills, is_remote,
      city, country, lat, lng, starts_at, ends_at, paid, status, scan_flags)
    values (p_source, v_ext, v_kind, v_title, v_summary, v_url, public.woi_plain_text(v_item->>'org', 120), v_theme,
      (coalesce((select array_agg(distinct left(lower(trim(x)), 40)) from jsonb_array_elements_text(
                 case when jsonb_typeof(v_item->'skills') = 'array' then v_item->'skills' else '[]'::jsonb end) x
               where length(trim(x)) >= 2), '{}'))[1:8],
      coalesce((v_item->>'remote')::boolean, v_lat is null and nullif(v_item->>'city', '') is null),
      public.woi_plain_text(v_item->>'city', 80), public.woi_plain_text(v_item->>'country', 80),
      public.woi_round_coord(v_lat), public.woi_round_coord(v_lng),
      case when v_item->>'starts_at' ~ '^\d{4}-\d{2}-\d{2}' then (v_item->>'starts_at')::timestamptz end,
      case when v_item->>'ends_at' ~ '^\d{4}-\d{2}-\d{2}' then (v_item->>'ends_at')::timestamptz end,
      coalesce((v_item->>'paid')::boolean, false),
      case when cardinality(v_flags) > 0 then 'held' else 'live' end, v_flags)
    on conflict (source_key, external_id) do update set
      kind = excluded.kind, title = excluded.title, summary = excluded.summary, url = excluded.url, org_name = excluded.org_name,
      theme = excluded.theme, skills = excluded.skills, is_remote = excluded.is_remote, city = excluded.city, country = excluded.country,
      lat = excluded.lat, lng = excluded.lng, starts_at = excluded.starts_at, ends_at = excluded.ends_at, paid = excluded.paid,
      scan_flags = excluded.scan_flags, last_seen_at = now(),
      -- Staff decisions stick; a listing that came back is live again unless it now looks wrong.
      status = case when public.outside_listings.status = 'hidden' then 'hidden'
                    when cardinality(excluded.scan_flags) > 0 then 'held'
                    when public.outside_listings.status = 'held' and public.outside_listings.hidden_by is not null then 'held'
                    else 'live' end;
    if v_existing.id is null then v_new := v_new + 1; end if;
    if cardinality(v_flags) > 0 then v_held := v_held + 1; end if;
  end loop;

  if p_complete then
    update public.outside_listings set status = 'gone'
    where source_key = p_source and status in ('live', 'held') and not (external_id = any (v_seen));
    get diagnostics v_gone = row_count;
  end if;
  update public.outside_sources set last_run_at = now(), last_status = 'ok', last_error = null,
    last_count = (select count(*) from public.outside_listings where source_key = p_source and status = 'live')
  where key = p_source;
  return jsonb_build_object('new', v_new, 'held', v_held, 'skipped', v_skipped, 'gone', v_gone, 'seen', cardinality(v_seen));
end $$;
revoke execute on function public.outside_upsert(text, jsonb, boolean, text) from public, anon, authenticated;
grant execute on function public.outside_upsert(text, jsonb, boolean, text) to service_role;

-- Is the switch on for anyone?
create function public.woi_open_work_outside_live()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select f.state <> 'off' from public.feature_flags f where f.key = 'open_work_outside'), false);
$$;

-- What the importer needs: enabled sources and their settings.
create function public.outside_sources_due()
returns setof public.outside_sources language sql stable security definer set search_path = public as $$
  select * from public.outside_sources
  where enabled and adapter <> 'manual' and public.woi_open_work_outside_live()
  order by last_run_at nulls first;
$$;

revoke execute on function public.outside_sources_due() from public, anon, authenticated;
grant execute on function public.outside_sources_due() to service_role;

-- Staff add one listing by hand, from a page they looked at.
create function public.add_outside_listing(p_title text, p_url text, p_org text, p_summary text default '', p_kind text default 'task',
  p_theme text default null, p_remote boolean default true, p_city text default null, p_lat double precision default null,
  p_lng double precision default null, p_starts_at timestamptz default null)
returns public.outside_listings language plpgsql security definer set search_path = public as $$
declare v_row public.outside_listings; v_flags text[];
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  if coalesce(trim(p_url), '') !~* '^https://[^\s/@]+\.[^\s/@]+(/|$)' then raise exception 'add the https link to the original listing'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'add a title'; end if;
  if nullif(trim(coalesce(p_org, '')), '') is null then raise exception 'say who posted it, for the credit'; end if;
  if p_kind not in ('task', 'mission', 'shift', 'role', 'gig') then raise exception 'unknown kind'; end if;
  if p_theme is not null and not p_theme = any (public.woi_good_themes()) then raise exception 'pick one of the themes'; end if;
  v_flags := public.woi_role_scan(concat_ws(' ', p_title, p_summary));
  insert into public.outside_listings (source_key, external_id, kind, title, summary, url, org_name, theme, is_remote, city, lat, lng,
    starts_at, status, scan_flags, added_by)
  values ('manual', md5(lower(trim(p_url))), p_kind, public.woi_plain_text(p_title, 200), coalesce(public.woi_plain_text(p_summary, 600), ''),
    trim(p_url), public.woi_plain_text(p_org, 120), p_theme, coalesce(p_remote, true), public.woi_plain_text(p_city, 80),
    public.woi_round_coord(p_lat), public.woi_round_coord(p_lng), p_starts_at,
    case when cardinality(v_flags) > 0 then 'held' else 'live' end, v_flags, auth.uid())
  on conflict (source_key, external_id) do update set title = excluded.title, summary = excluded.summary, org_name = excluded.org_name,
    kind = excluded.kind, theme = excluded.theme, last_seen_at = now()
  returning * into v_row;
  return v_row;
end $$;

create function public.decide_outside_listing(p_id uuid, p_show boolean, p_reason text default null)
returns public.outside_listings language plpgsql security definer set search_path = public as $$
declare v_row public.outside_listings;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  if not p_show and nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'say why it is hidden'; end if;
  update public.outside_listings set status = case when p_show then 'live' else 'hidden' end,
    hidden_by = auth.uid(), hidden_reason = case when p_show then null else left(trim(p_reason), 300) end
  where id = p_id and status <> 'gone' returning * into v_row;
  if v_row.id is null then raise exception 'listing not found'; end if;
  update public.reports set status = 'resolved', reviewed_by = auth.uid(), reviewed_at = now(),
    review_notes = case when p_show then 'Outside listing kept' else 'Outside listing hidden' end
  where target_type = 'outside_listing' and target_id = p_id::text and status = 'open';
  return v_row;
end $$;

-- Members report; three established accounts hold the listing for staff.
create function public.report_outside_listing(p_id uuid, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to report'; end if;
  if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'pick a reason'; end if;
  if not exists (select 1 from public.outside_listings where id = p_id) then raise exception 'listing not found'; end if;
  insert into public.reports (reporter_id, target_type, target_id, reason, details, status)
  values (auth.uid(), 'outside_listing', p_id::text, left(trim(p_reason), 200), nullif(left(trim(coalesce(p_details, '')), 2000), ''), 'open')
  on conflict do nothing;
  select count(distinct r.reporter_id) into v_n from public.reports r
  join public.profiles p on p.id = r.reporter_id and p.created_at < now() - interval '3 days'
  where r.target_type = 'outside_listing' and r.target_id = p_id::text and r.status = 'open';
  if v_n >= 3 then
    update public.outside_listings set status = 'held' where id = p_id and status = 'live';
  end if;
end $$;

-- What members see: live listings from sources that are on, when the switch
-- is on for them. Each row carries its credit and the link back.
create function public.list_outside_work(p_kind text default null, p_theme text default null, p_remote boolean default null,
                                         p_limit integer default 300)
returns table (
  kind text, id uuid, title text, summary text, theme text, org_name text, credit text, source_key text, source_name text,
  url text, city text, country text, is_remote boolean, lat double precision, lng double precision,
  starts_at timestamptz, ends_at timestamptz, paid boolean, skills text[], first_seen_at timestamptz
) language sql stable security definer set search_path = public as $$
  select l.kind, l.id, l.title, l.summary, l.theme, l.org_name, s.credit, s.key, s.name, l.url, l.city, l.country, l.is_remote,
         case when l.is_remote then null else l.lat end, case when l.is_remote then null else l.lng end,
         l.starts_at, l.ends_at, l.paid, l.skills, l.first_seen_at
  from public.outside_listings l join public.outside_sources s on s.key = l.source_key and s.enabled
  where l.status = 'live' and public.woi_feature_on('open_work_outside')
    and (l.ends_at is null or l.ends_at > now())
    and (p_kind is null or l.kind = p_kind)
    and (p_theme is null or l.theme = p_theme)
    and (p_remote is null or l.is_remote = p_remote)
  order by l.first_seen_at desc
  limit least(greatest(coalesce(p_limit, 300), 1), 1000);
$$;

-- Staff view of sources, with counts.
create function public.outside_sources_admin()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return (select coalesce(jsonb_agg(x order by x.key), '[]'::jsonb) from (
    select s.key, s.name, s.adapter, s.enabled, s.credit, s.home_url, s.terms_url, s.terms_note, s.setup_note, s.config,
           s.terms_checked_at, cp.display_name as terms_checked_by_name, s.last_run_at, s.last_status, s.last_error,
           (select count(*) from public.outside_listings l where l.source_key = s.key and l.status = 'live') as live,
           (select count(*) from public.outside_listings l where l.source_key = s.key and l.status = 'held') as held,
           (select count(*) from public.outside_listings l where l.source_key = s.key and l.status = 'hidden') as hidden
    from public.outside_sources s left join public.profiles cp on cp.id = s.terms_checked_by) x);
end $$;

create function public.held_outside_listings()
returns setof public.outside_listings language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return query select * from public.outside_listings where status = 'held' order by first_seen_at desc limit 200;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Work alerts (saved searches)
-- -----------------------------------------------------------------------------
create table public.work_alerts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name          text not null check (length(name) between 2 and 60),
  kinds         text[] not null default '{}' check (kinds <@ array['task', 'mission', 'shift', 'role', 'gig']),
  theme         text check (theme is null or theme = any (public.woi_good_themes())),
  place         text not null default 'any' check (place in ('any', 'local', 'remote')),
  words         text check (words is null or length(words) between 2 and 60),
  near_lat      double precision check (near_lat is null or near_lat between -90 and 90),
  near_lng      double precision check (near_lng is null or near_lng between -180 and 180),
  radius_km     integer not null default 50 check (radius_km between 5 and 500),
  checked_at    timestamptz not null default now(),
  last_sent_at  timestamptz,
  created_at    timestamptz not null default now(),
  check ((near_lat is null) = (near_lng is null))
);
create index idx_work_alerts_user on public.work_alerts (user_id);
alter table public.work_alerts enable row level security;
create policy work_alerts_own on public.work_alerts for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.work_alerts from anon, authenticated;
revoke all on public.work_alerts from anon;

create function public.save_work_alert(p_name text, p_kinds text[] default '{}', p_theme text default null, p_place text default 'any',
                                       p_words text default null, p_near_lat double precision default null,
                                       p_near_lng double precision default null, p_radius_km integer default 50)
returns public.work_alerts language plpgsql security definer set search_path = public as $$
declare v_row public.work_alerts;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to save an alert'; end if;
  if (select count(*) from public.work_alerts where user_id = auth.uid()) >= 10 then raise exception 'you can keep up to 10 alerts'; end if;
  if length(trim(coalesce(p_name, ''))) not between 2 and 60 then raise exception 'name the alert in 2 to 60 characters'; end if;
  if not coalesce(p_kinds, '{}') <@ array['task', 'mission', 'shift', 'role', 'gig'] then raise exception 'unknown kind of work'; end if;
  if p_theme is not null and not p_theme = any (public.woi_good_themes()) then raise exception 'pick one of the themes'; end if;
  if coalesce(p_place, 'any') not in ('any', 'local', 'remote') then raise exception 'unknown place'; end if;
  insert into public.work_alerts (user_id, name, kinds, theme, place, words, near_lat, near_lng, radius_km)
  values (auth.uid(), trim(p_name), coalesce(p_kinds, '{}'), p_theme, coalesce(p_place, 'any'),
    nullif(left(trim(coalesce(p_words, '')), 60), ''),
    -- About 10 km: alerts don't need an exact spot.
    round(p_near_lat::numeric, 1)::double precision, round(p_near_lng::numeric, 1)::double precision,
    least(greatest(coalesce(p_radius_km, 50), 5), 500))
  returning * into v_row;
  return v_row;
end $$;

create function public.delete_work_alert(p_id uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.work_alerts where id = p_id and user_id = auth.uid();
$$;

create function public.my_work_alerts()
returns setof public.work_alerts language sql stable security definer set search_path = public as $$
  select * from public.work_alerts where user_id = auth.uid() order by created_at;
$$;

-- Distance on Earth, in km.
create function public.woi_km(p_lat1 double precision, p_lng1 double precision, p_lat2 double precision, p_lng2 double precision)
returns double precision language sql immutable as $$
  select 6371 * 2 * asin(sqrt(power(sin(radians(p_lat2 - p_lat1) / 2), 2)
         + cos(radians(p_lat1)) * cos(radians(p_lat2)) * power(sin(radians(p_lng2 - p_lng1) / 2), 2)));
$$;

-- Work that went up after a moment: ours (the same rules as list_open_work:
-- no banned posters, no private clubs) and, when its switch is on, other sites'.
create function public.woi_work_since(p_since timestamptz)
returns table (kind text, id uuid, title text, summary text, theme text, is_remote boolean, lat double precision, lng double precision, outside boolean)
language sql stable security definer set search_path = public as $$
  with w as (
    select case when m.kind = 'paid' then 'gig' else 'mission' end as kind, m.id, m.title, m.description as summary,
           coalesce(m.good_theme, public.woi_idea_theme(m.idea_id), public.woi_category_theme(m.category)) as theme,
           m.is_remote, m.lat, m.lng, m.creator_id as poster_id, m.group_id
    from public.missions m where m.status in ('open', 'full') and m.created_at > p_since and m.deadline > now()
    union all
    select 'role', r.id, r.title, r.description, coalesce(r.good_theme, public.woi_idea_theme(r.idea_id)), r.is_remote, null, null,
           r.poster_id, r.group_id
    from public.roles r where r.status = 'open' and r.created_at > p_since and r.expires_at > now()
    union all
    select 'shift', e.id, e.title, e.description, coalesce(public.woi_idea_theme(e.idea_id), public.woi_category_theme(e.kind)),
           e.is_online, e.lat, e.lng, e.organizer_id, e.group_id
    from public.volunteer_events e where e.status = 'scheduled' and e.created_at > p_since and e.ends_at > now()
    union all
    select 'task', t.id, t.title, t.details, public.woi_idea_theme(t.idea_id), t.is_remote, null, null, t.created_by, null
    from public.plan_tasks t where t.status = 'open' and t.created_at > p_since
  )
  select w.kind, w.id, w.title, w.summary, w.theme, w.is_remote, w.lat, w.lng, false
  from w join public.profiles p on p.id = w.poster_id and not p.is_banned
  left join public.groups g on g.id = w.group_id
  where g.id is null or g.is_public
  union all
  select l.kind, l.id, l.title, l.summary, l.theme, l.is_remote, l.lat, l.lng, true
  from public.outside_listings l join public.outside_sources s on s.key = l.source_key and s.enabled
  where l.status = 'live' and l.first_seen_at > p_since and (l.ends_at is null or l.ends_at > now())
    and public.woi_open_work_outside_live();
$$;
revoke execute on function public.woi_work_since(timestamptz) from public, anon, authenticated;

-- Hourly: one notification a day at most per alert, only for new matches.
create function public.woi_run_work_alerts()
returns integer language plpgsql security definer set search_path = public as $$
declare a public.work_alerts; v_n integer; v_sent integer := 0;
begin
  if not exists (select 1 from public.feature_flags where key = 'open_work' and state <> 'off') then return 0; end if;
  for a in select * from public.work_alerts
           where last_sent_at is null or last_sent_at < now() - interval '20 hours' loop
    -- Only people who can see Open Work get alerts (staff while it is staff-only).
    if not public.woi_feature_on('open_work', a.user_id) then continue; end if;
    select count(*) into v_n from public.woi_work_since(a.checked_at) w
    where (cardinality(a.kinds) = 0 or w.kind = any (a.kinds))
      and (a.theme is null or w.theme = a.theme)
      and (a.place = 'any' or (a.place = 'remote') = w.is_remote)
      and (a.words is null or (w.title || ' ' || coalesce(w.summary, '')) ilike '%' || replace(replace(a.words, '%', ''), '_', '') || '%')
      and (a.near_lat is null or w.is_remote or (w.lat is not null and public.woi_km(a.near_lat, a.near_lng, w.lat, w.lng) <= a.radius_km))
      and (not w.outside or public.woi_feature_on('open_work_outside', a.user_id));
    update public.work_alerts set checked_at = now(),
      last_sent_at = case when v_n > 0 then now() else last_sent_at end where id = a.id;
    if v_n > 0 then
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (a.user_id, null, 'work_alert',
        public.woi_count_of(v_n, 'new listing matches', 'new listings match') || ' "' || a.name || '".', '/?page=work');
      v_sent := v_sent + 1;
    end if;
  end loop;
  return v_sent;
end $$;
revoke execute on function public.woi_run_work_alerts() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Timers
-- -----------------------------------------------------------------------------
-- Calls the open-work-import Edge Function. Needs pg_net and two Vault
-- secrets: outside_import_url and outside_import_secret (the same value as the
-- function's IMPORT_CRON_SECRET). Without them, or with nothing on, it does nothing.
create function public.woi_outside_kick()
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if not public.woi_open_work_outside_live() then return; end if;
  if not exists (select 1 from public.outside_sources where enabled and adapter <> 'manual') then return; end if;
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_url using 'outside_import_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_secret using 'outside_import_secret';
  if v_url is null or v_secret is null then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 120000)'
    using v_url, '{}'::jsonb, jsonb_build_object('Content-Type', 'application/json', 'x-import-cron', v_secret);
end $$;
revoke execute on function public.woi_outside_kick() from public, anon, authenticated;

create function public.run_outside_import()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'admins only'; end if;
  perform public.woi_outside_kick();
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('woi-outside-import', '23 */6 * * *', 'select public.woi_outside_kick()');
    perform cron.schedule('woi-work-alerts', '41 * * * *', 'select public.woi_run_work_alerts()');
  end if;
end $$;

-- --- Access -----------------------------------------------------------------------------
revoke execute on function public.set_outside_source(text, boolean, text, jsonb),
  public.add_outside_listing(text, text, text, text, text, text, boolean, text, double precision, double precision, timestamptz),
  public.decide_outside_listing(uuid, boolean, text), public.report_outside_listing(uuid, text, text),
  public.outside_sources_admin(), public.held_outside_listings(), public.run_outside_import(),
  public.save_work_alert(text, text[], text, text, text, double precision, double precision, integer),
  public.delete_work_alert(uuid), public.my_work_alerts()
  from public, anon;
grant execute on function public.set_outside_source(text, boolean, text, jsonb),
  public.add_outside_listing(text, text, text, text, text, text, boolean, text, double precision, double precision, timestamptz),
  public.decide_outside_listing(uuid, boolean, text), public.report_outside_listing(uuid, text, text),
  public.outside_sources_admin(), public.held_outside_listings(), public.run_outside_import(),
  public.save_work_alert(text, text[], text, text, text, double precision, double precision, integer),
  public.delete_work_alert(uuid), public.my_work_alerts()
  to authenticated;
revoke execute on function public.list_outside_work(text, text, boolean, integer) from public;
grant execute on function public.list_outside_work(text, text, boolean, integer) to anon, authenticated;
