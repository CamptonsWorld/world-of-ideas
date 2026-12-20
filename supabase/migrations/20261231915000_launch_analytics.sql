-- Launch-gate analytics: count what the launch gates ask for, without cookies,
-- trackers or third parties.
--
--   site_visits             one row per browser tab session per day: first page,
--                           where it came from (site name or share code), device,
--                           language, and the member once they sign in. No IP
--                           address, no user agent, no cross-site id. Raw rows are
--                           kept 400 days.
--   log_visit(..)           the only way in (anyone; checked and capped)
--   launch_gate_targets     each gate's checks as numbers (from launch/milestones-and-unlocks.md)
--   launch_manual_metrics   numbers the site can't see (X followers, waitlist sign-ups)
--   launch_funnel(days)     admins: visits -> sign-ups -> first post -> back in week 2,
--                           channels, devices, weekly trend
--   launch_gate_scorecard() admins: every gate check with its live number, met or not
--
-- woi_weekly_actives() now also counts members who came back and looked around,
-- not only those who posted, commented or voted.

create table public.site_visits (
  id          bigint generated always as identity primary key,
  visit_day   date not null default ((now() at time zone 'utc')::date),
  session_id  text not null check (session_id ~ '^[A-Za-z0-9_-]{16,64}$'),
  user_id     uuid references public.profiles(id) on delete set null,
  first_page  text not null default '' check (length(first_page) <= 40),
  source      text not null default '' check (length(source) <= 60),
  ref_code    text check (ref_code is null or ref_code ~ '^[a-z0-9]{4,16}$'),
  campaign    text not null default '' check (length(campaign) <= 60),
  device      text not null default '' check (device in ('', 'phone', 'tablet', 'desktop')),
  lang        text not null default '' check (length(lang) <= 12),
  created_at  timestamptz not null default now(),
  unique (session_id, visit_day)
);
create index idx_site_visits_day on public.site_visits (visit_day);
create index idx_site_visits_user on public.site_visits (user_id, visit_day) where user_id is not null;

create table public.site_visit_daily_cap (
  visit_day date primary key,
  n         integer not null default 0
);

alter table public.site_visits enable row level security;
alter table public.site_visit_daily_cap enable row level security;
revoke all on public.site_visits, public.site_visit_daily_cap from anon, authenticated;

-- Record a visit. Bad input is dropped quietly (never an error page for a
-- visitor). After 100,000 visit calls in a day, further calls are ignored.
create function public.log_visit(
  p_session text, p_page text default '', p_source text default '', p_ref text default null,
  p_campaign text default '', p_device text default '', p_lang text default ''
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_n integer;
  v_clean text := '[^a-z0-9._-]';
begin
  if p_session is null or p_session !~ '^[A-Za-z0-9_-]{16,64}$' then return; end if;
  insert into public.site_visit_daily_cap (visit_day, n) values (v_day, 1)
    on conflict (visit_day) do update set n = public.site_visit_daily_cap.n + 1
    returning n into v_n;
  if v_n > 100000 then return; end if;

  insert into public.site_visits (visit_day, session_id, user_id, first_page, source, ref_code, campaign, device, lang)
  values (
    v_day, p_session, auth.uid(),
    left(regexp_replace(lower(coalesce(p_page, '')), '[^a-z0-9_-]', '', 'g'), 40),
    left(regexp_replace(lower(coalesce(p_source, '')), v_clean, '', 'g'), 60),
    case when lower(coalesce(p_ref, '')) ~ '^[a-z0-9]{4,16}$' then lower(p_ref) end,
    left(regexp_replace(lower(coalesce(p_campaign, '')), v_clean, '', 'g'), 60),
    case when p_device in ('phone', 'tablet', 'desktop') then p_device else '' end,
    case when lower(coalesce(p_lang, '')) ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' then lower(p_lang) else '' end
  )
  on conflict (session_id, visit_day) do update
    set user_id = coalesce(public.site_visits.user_id, excluded.user_id);
end $$;

-- Delete raw visits older than 400 days (daily where pg_cron is installed).
create function public.analytics_prune()
returns integer language plpgsql security definer set search_path = public as $$
declare v integer;
begin
  delete from public.site_visits where visit_day < (now() at time zone 'utc')::date - 400;
  get diagnostics v = row_count;
  delete from public.site_visit_daily_cap where visit_day < (now() at time zone 'utc')::date - 30;
  return v;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('woi-analytics-prune', '17 4 * * *', 'select public.analytics_prune()');
  end if;
end $$;

-- Weekly actives: real members who did anything in 7 days, now including visits.
create or replace function public.woi_weekly_actives()
returns integer language sql stable security definer set search_path = public as $$
  select count(distinct uid)::integer from (
    select author_id uid from public.ideas where created_at > now() - interval '7 days'
    union all select user_id from public.idea_comments where created_at > now() - interval '7 days'
    union all select user_id from public.idea_votes where created_at > now() - interval '7 days'
    union all select user_id from public.user_action_events where created_at > now() - interval '7 days'
    union all select user_id from public.site_visits where visit_day > (now() at time zone 'utc')::date - 7 and user_id is not null
  ) a join public.profiles p on p.id = a.uid where not p.is_seed;
$$;

-- Was this member active between two times? (any visit, post, comment, vote or action)
create function public.woi_active_between(p_user uuid, p_from timestamptz, p_to timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.site_visits v where v.user_id = p_user
                   and v.visit_day >= (p_from at time zone 'utc')::date and v.visit_day < (p_to at time zone 'utc')::date)
      or exists (select 1 from public.ideas where author_id = p_user and created_at >= p_from and created_at < p_to)
      or exists (select 1 from public.idea_comments where user_id = p_user and created_at >= p_from and created_at < p_to)
      or exists (select 1 from public.idea_votes where user_id = p_user and created_at >= p_from and created_at < p_to)
      or exists (select 1 from public.user_action_events where user_id = p_user and created_at >= p_from and created_at < p_to);
$$;

-- Share of real members who joined 14 to p_days days ago and came back in their
-- second week (days 7 to 13 after joining). Null when nobody is old enough yet.
create function public.woi_week2_return(p_days integer default 60)
returns jsonb language sql stable security definer set search_path = public as $$
  with cohort as (
    select p.id, p.created_at from public.profiles p
    where not p.is_seed and not p.is_banned
      and p.created_at <= now() - interval '14 days'
      and p.created_at > now() - make_interval(days => greatest(p_days, 15))
  )
  select jsonb_build_object(
    'cohort', count(*),
    'returned', count(*) filter (where public.woi_active_between(c.id, c.created_at + interval '7 days', c.created_at + interval '14 days')),
    'pct', case when count(*) = 0 then null else round(100.0 * count(*) filter (
             where public.woi_active_between(c.id, c.created_at + interval '7 days', c.created_at + interval '14 days')) / count(*)) end)
  from cohort c;
$$;

-- --- Gate targets and the numbers the site can't see ---------------------------------
create table public.launch_gate_targets (
  milestone_key text not null references public.launch_milestones(key) on delete cascade,
  metric        text not null check (metric in ('members', 'weekly_actives', 'real_ideas', 'volunteers',
                                                'missions_done', 'eyes', 'week2_return_pct', 'oldest_open_report_hours')),
  target        numeric not null,
  primary key (milestone_key, metric)
);

create table public.launch_manual_metrics (
  metric     text primary key check (metric in ('x_followers', 'waitlist')),
  value      integer not null default 0 check (value >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
insert into public.launch_manual_metrics (metric) values ('x_followers'), ('waitlist') on conflict do nothing;

alter table public.launch_gate_targets enable row level security;
alter table public.launch_manual_metrics enable row level security;
revoke all on public.launch_gate_targets, public.launch_manual_metrics from anon, authenticated;

insert into public.launch_gate_targets (milestone_key, metric, target)
select m, k, t from (values
  ('m0', 'members', 50), ('m0', 'weekly_actives', 20), ('m0', 'real_ideas', 50), ('m0', 'volunteers', 10),
  ('m0', 'eyes', 500), ('m0', 'oldest_open_report_hours', 24),
  ('m2', 'members', 500), ('m2', 'weekly_actives', 100), ('m2', 'real_ideas', 200), ('m2', 'volunteers', 50),
  ('m2', 'missions_done', 5), ('m2', 'eyes', 2000), ('m2', 'week2_return_pct', 30),
  ('m3', 'members', 2000), ('m3', 'weekly_actives', 400), ('m3', 'real_ideas', 800), ('m3', 'volunteers', 150),
  ('m3', 'missions_done', 15), ('m3', 'eyes', 6000), ('m3', 'week2_return_pct', 30),
  ('m4', 'members', 5000), ('m4', 'weekly_actives', 1000), ('m4', 'real_ideas', 2500), ('m4', 'volunteers', 400),
  ('m4', 'missions_done', 40), ('m4', 'eyes', 15000), ('m4', 'week2_return_pct', 30), ('m4', 'oldest_open_report_hours', 24)
) v(m, k, t)
where exists (select 1 from public.launch_milestones where key = v.m)
on conflict do nothing;

create function public.set_launch_metric(p_metric text, p_value integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  if p_value is null or p_value < 0 or p_value > 100000000 then raise exception 'enter a number from 0 up'; end if;
  update public.launch_manual_metrics set value = p_value, updated_at = now(), updated_by = auth.uid()
   where metric = p_metric;
  if not found then raise exception 'unknown number: %', p_metric; end if;
end $$;

-- One live number per gate check.
create function public.woi_launch_metric(p_metric text)
returns numeric language plpgsql stable security definer set search_path = public as $$
begin
  return case p_metric
    when 'members' then public.woi_real_member_count()
    when 'weekly_actives' then public.woi_weekly_actives()
    when 'real_ideas' then (select count(*) from public.ideas where not is_seed)
    when 'volunteers' then (select count(distinct uid) from (
        select s.user_id uid from public.event_signups s where s.status = 'attended'
        union all select c.user_id from public.mission_claims c where c.status = 'approved'
      ) v join public.profiles p on p.id = v.uid where not p.is_seed)
    when 'missions_done' then (select count(*) from public.missions m where m.status = 'done' and not m.is_seed
        and exists (select 1 from public.mission_claims c where c.mission_id = m.id and c.status = 'approved'
                      and (c.proof_url is not null or coalesce(c.proof_note, '') <> '')))
    when 'eyes' then (select coalesce(sum(value), 0) from public.launch_manual_metrics)
    when 'week2_return_pct' then (public.woi_week2_return(60) ->> 'pct')::numeric
    when 'oldest_open_report_hours' then coalesce((select round(extract(epoch from now() - min(created_at)) / 3600)
        from public.reports where status = 'open'), 0)
  end;
end $$;

create function public.launch_gate_scorecard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_actual jsonb;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  select jsonb_object_agg(metric, public.woi_launch_metric(metric))
    into v_actual from (select distinct metric from public.launch_gate_targets) t;
  return jsonb_build_object(
    'actual', coalesce(v_actual, '{}'::jsonb),
    'manual', coalesce((select jsonb_object_agg(metric, value) from public.launch_manual_metrics), '{}'::jsonb),
    'gates', coalesce((select jsonb_agg(x.g order by x.sort) from (
      select m.sort, jsonb_build_object(
        'key', m.key, 'name', m.name, 'gate_met', m.gate_met,
        'checks', (select jsonb_agg(jsonb_build_object(
            'metric', t.metric, 'target', t.target,
            'actual', v_actual -> t.metric,
            'lower_is_better', t.metric = 'oldest_open_report_hours',
            'met', case when v_actual -> t.metric is null or jsonb_typeof(v_actual -> t.metric) = 'null' then false
                        when t.metric = 'oldest_open_report_hours' then (v_actual ->> t.metric)::numeric <= t.target
                        else (v_actual ->> t.metric)::numeric >= t.target end) order by t.metric)
          from public.launch_gate_targets t where t.milestone_key = m.key)) as g
      from public.launch_milestones m
      where exists (select 1 from public.launch_gate_targets t where t.milestone_key = m.key)
    ) x), '[]'::jsonb)
  );
end $$;

-- The funnel for the last p_days days (7 to 180).
create function public.launch_funnel(p_days integer default 28)
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare
  v_days integer := greatest(7, least(coalesce(p_days, 28), 180));
  v_from timestamptz := now() - make_interval(days => v_days);
  v_day date := ((now() - make_interval(days => v_days)) at time zone 'utc')::date;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  return (
    with joined as (
      select p.id, p.created_at, u.email_confirmed_at is not null as confirmed
      from public.profiles p join auth.users u on u.id = p.id
      where not p.is_seed and p.created_at >= v_from
    ), posted as (
      select j.id from joined j
      where exists (select 1 from public.ideas where author_id = j.id)
         or exists (select 1 from public.discussions where author_id = j.id)
         or exists (select 1 from public.idea_comments where user_id = j.id)
    ), visits as (
      select * from public.site_visits where visit_day >= v_day
    )
    select jsonb_build_object(
      'days', v_days,
      'visits', (select count(*) from visits),
      'signed_in_visitors', (select count(distinct user_id) from visits where user_id is not null),
      'signups', (select count(*) from joined),
      'confirmed', (select count(*) from joined where confirmed),
      'first_post', (select count(*) from posted),
      'week2', public.woi_week2_return(greatest(v_days, 60)),
      'weekly_actives', public.woi_weekly_actives(),
      'by_week', coalesce((select jsonb_agg(w order by w.week) from (
          select date_trunc('week', d)::date as week,
                 (select count(*) from visits v where date_trunc('week', v.visit_day) = date_trunc('week', d)) as visits,
                 (select count(*) from joined j where date_trunc('week', j.created_at) = date_trunc('week', d)) as signups
          from generate_series(date_trunc('week', v_day::timestamp), now()::timestamp, interval '7 days') d
        ) w), '[]'::jsonb),
      'channels', coalesce((select jsonb_agg(c order by c.visits desc) from (
          select case when ref_code is not null then 'share link'
                      when source = '' then 'direct' else source end as channel,
                 count(*) as visits,
                 count(*) filter (where exists (select 1 from joined j where j.id = v.user_id
                                                and (j.created_at at time zone 'utc')::date = v.visit_day)) as signups
          from visits v group by 1 order by 2 desc limit 12
        ) c), '[]'::jsonb),
      'devices', coalesce((select jsonb_object_agg(coalesce(nullif(device, ''), 'unknown'), n) from (
          select device, count(*) n from visits group by device) d), '{}'::jsonb),
      'pages', coalesce((select jsonb_agg(pg order by pg.visits desc) from (
          select coalesce(nullif(first_page, ''), 'home') as page, count(*) as visits
          from visits group by 1 order by 2 desc limit 8) pg), '[]'::jsonb)
    )
  );
end $$;

revoke all on function public.log_visit(text, text, text, text, text, text, text) from public;
grant execute on function public.log_visit(text, text, text, text, text, text, text) to anon, authenticated;
revoke all on function public.analytics_prune(), public.woi_active_between(uuid, timestamptz, timestamptz),
  public.woi_week2_return(integer), public.woi_launch_metric(text) from public, anon, authenticated;
revoke all on function public.set_launch_metric(text, integer), public.launch_gate_scorecard(),
  public.launch_funnel(integer) from public, anon;
grant execute on function public.set_launch_metric(text, integer), public.launch_gate_scorecard(),
  public.launch_funnel(integer) to authenticated;
