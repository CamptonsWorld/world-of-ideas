-- Onboarding and site-wide search.
--
-- 1. member_onboarding: what a new member picked in the 60-second welcome
--    (themes they care about, how they like to help) and the first club, idea
--    and task it suggested. Only the member can read or change their own row.
-- 2. search_site(): one search across ideas, people, clubs, open work (plan
--    tasks, roles, missions, volunteer events) and approved Library
--    suggestions. It runs as the caller (security invoker), so every table's
--    row-level security still applies: held posts, private clubs and roles
--    under review stay hidden exactly as they do everywhere else.
--
-- Safe to run more than once.

-- =============================================================================
-- 1. Onboarding
-- =============================================================================
create table if not exists public.member_onboarding (
  user_id        uuid primary key references public.profiles(id) on delete cascade,
  interests      text[] not null default '{}',
  ways           text[] not null default '{}',
  first_club_id  uuid references public.groups(id) on delete set null,
  first_idea_id  uuid references public.ideas(id) on delete set null,
  first_task_id  uuid references public.plan_tasks(id) on delete set null,
  -- What the member did with each suggestion: joined, saved, opened, skipped.
  took           jsonb not null default '{}'::jsonb,
  started_at     timestamptz not null default now(),
  completed_at   timestamptz,
  skipped_at     timestamptz,
  seconds_taken  integer check (seconds_taken is null or seconds_taken between 0 and 86400),
  updated_at     timestamptz not null default now(),
  -- Theme ids from src/data/categories.js and lens ids from src/utils/libraryForYou.js.
  constraint member_onboarding_interests_ok check (
    interests <@ array['planet','health','cities','civic','learning','economy','tech','culture','community']::text[]
    and cardinality(interests) <= 9),
  constraint member_onboarding_ways_ok check (
    ways <@ array['maker','builder','organizer','learner','educator','developer','grower','city','funder','researcher']::text[]
    and cardinality(ways) <= 4),
  constraint member_onboarding_took_size check (pg_column_size(took) <= 2000)
);

alter table public.member_onboarding enable row level security;

drop policy if exists member_onboarding_select on public.member_onboarding;
drop policy if exists member_onboarding_insert on public.member_onboarding;
drop policy if exists member_onboarding_update on public.member_onboarding;
drop policy if exists member_onboarding_delete on public.member_onboarding;
create policy member_onboarding_select on public.member_onboarding for select to authenticated
  using (user_id = auth.uid());
create policy member_onboarding_insert on public.member_onboarding for insert to authenticated
  with check (user_id = auth.uid());
create policy member_onboarding_update on public.member_onboarding for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy member_onboarding_delete on public.member_onboarding for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.member_onboarding from anon;
grant select, insert, update, delete on public.member_onboarding to authenticated;

create or replace function public.woi_onboarding_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_member_onboarding_touch on public.member_onboarding;
create trigger trg_member_onboarding_touch before update on public.member_onboarding
  for each row execute function public.woi_onboarding_touch();

-- How many members finish, skip or are still in the welcome (staff only), for
-- the founder dashboards. No individual rows leave the table this way.
create or replace function public.onboarding_stats(p_days integer default 30)
returns table (started bigint, completed bigint, skipped bigint, median_seconds integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'Only staff can see onboarding totals';
  end if;
  return query
    select count(*),
           count(*) filter (where o.completed_at is not null),
           count(*) filter (where o.skipped_at is not null and o.completed_at is null),
           (percentile_cont(0.5) within group (order by o.seconds_taken))::integer
      from public.member_onboarding o
     where o.started_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365));
end $$;

revoke all on function public.onboarding_stats(integer) from public, anon;
grant execute on function public.onboarding_stats(integer) to authenticated;

-- =============================================================================
-- 2. Search
-- =============================================================================

-- Faster "contains" matching on Supabase. PGlite (the test database) has no
-- pg_trgm, so the indexes are only made where the extension is available.
do $$
begin
  begin
    create extension if not exists pg_trgm with schema extensions;
  exception when others then
    begin
      create extension if not exists pg_trgm;
    exception when others then
      null;
    end;
  end;
  if exists (select 1 from pg_extension where extname = 'pg_trgm') then
    execute (select format('set local search_path = public, %I', n.nspname)
               from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm');
    execute 'create index if not exists idx_ideas_title_trgm on public.ideas using gin (lower(title) gin_trgm_ops)';
    execute 'create index if not exists idx_profiles_name_trgm on public.profiles using gin (lower(coalesce(display_name, '''') || '' '' || coalesce(username, '''')) gin_trgm_ops)';
    execute 'create index if not exists idx_groups_name_trgm on public.groups using gin (lower(name) gin_trgm_ops)';
  end if;
end $$;

-- True when every word appears somewhere in the text. Words come in already
-- escaped for LIKE (see search_site).
create or replace function public.woi_search_hit(p_text text, p_words text[])
returns boolean language sql immutable set search_path = public as $$
  select coalesce(array_length(p_words, 1), 0) > 0
     and not exists (select 1 from unnest(p_words) w where coalesce(p_text, '') not ilike '%' || w || '%');
$$;

-- Title closeness: exact 100, starts with the search 70, has every word 45,
-- otherwise the match was elsewhere in the text (15).
create or replace function public.woi_search_title_score(p_title text, p_phrase text, p_words text[])
returns integer language sql immutable set search_path = public as $$
  select case
    when lower(coalesce(p_title, '')) = lower(replace(replace(replace(p_phrase, '\_', '_'), '\%', '%'), '\\', '\')) then 100
    when coalesce(p_title, '') ilike p_phrase || '%' then 70
    when public.woi_search_hit(p_title, p_words) then 45
    else 15 end;
$$;

drop function if exists public.search_site(text, text[], integer);
create function public.search_site(p_query text, p_kinds text[] default null, p_limit integer default 6)
returns table (kind text, id text, title text, subtitle text, image text, meta jsonb, score real)
language plpgsql stable security invoker set search_path = public as $$
declare
  q      text := lower(btrim(regexp_replace(left(coalesce(p_query, ''), 100), '\s+', ' ', 'g')));
  words  text[];
  phrase text;
  lim    integer := least(greatest(coalesce(p_limit, 6), 1), 20);
  kinds  text[] := coalesce(p_kinds, array['idea', 'person', 'club', 'work', 'library']);
begin
  if char_length(q) < 2 then
    return;
  end if;
  -- Up to 6 words, escaped so % and _ are matched as plain characters.
  select array_agg(replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_'))
    into words
    from (select w from unnest(string_to_array(q, ' ')) w where w <> '' limit 6) s;
  phrase := array_to_string(words, ' ');

  if 'idea' = any(kinds) then
    return query
      select 'idea'::text, i.id::text, i.title, left(coalesce(nullif(i.description, ''), i.markdown_body, ''), 160),
             coalesce(i.thumbnail_url, i.title_image),
             jsonb_build_object('category', i.category, 'stage', i.stage, 'votes', i.base_votes + i.votes, 'city', i.city),
             (public.woi_search_title_score(i.title, phrase, words) + least(20, ln(1 + greatest(i.base_votes + i.votes, 0)) * 3))::real
        from public.ideas i
       where public.woi_search_hit(
               i.title || ' ' || coalesce(i.description, '') || ' ' || array_to_string(i.tags, ' ') || ' ' ||
               i.category || ' ' || coalesce(i.city, '') || ' ' || coalesce(i.author_name, ''), words)
       order by 7 desc, i.created_at desc
       limit lim;
  end if;

  if 'person' = any(kinds) then
    return query
      select 'person'::text, p.id::text, coalesce(nullif(p.display_name, ''), p.username, p.handle, 'Member'),
             coalesce(nullif(p.job, ''), nullif(p.location, ''), left(coalesce(p.bio, ''), 120)),
             p.avatar_url,
             jsonb_build_object('handle', p.handle, 'verified', p.is_verified, 'location', p.location,
                                'followers', p.followers_count),
             (public.woi_search_title_score(coalesce(p.display_name, '') || ' ' || coalesce(p.username, ''), phrase, words)
               + case when p.handle ilike phrase || '%' then 30 else 0 end
               + least(15, ln(1 + greatest(p.followers_count, 0)) * 3))::real
        from public.profiles p
       where not p.is_banned
         and public.woi_search_hit(
               coalesce(p.display_name, '') || ' ' || coalesce(p.username, '') || ' ' || coalesce(p.handle, '') || ' ' ||
               coalesce(p.job, '') || ' ' || coalesce(p.location, '') || ' ' ||
               array_to_string(p.skills, ' ') || ' ' || array_to_string(p.expertise, ' '), words)
       order by 7 desc, p.created_at
       limit lim;
  end if;

  if 'club' = any(kinds) then
    return query
      select 'club'::text, g.id::text, g.name, left(coalesce(g.description, ''), 160), g.banner_url,
             jsonb_build_object('badge', g.badge, 'color', g.color, 'category', g.category,
                                'members', (select count(*) from public.group_members m where m.group_id = g.id),
                                'join_policy', g.join_policy),
             (public.woi_search_title_score(g.name, phrase, words)
               + least(15, ln(1 + (select count(*) from public.group_members m where m.group_id = g.id)) * 4))::real
        from public.groups g
       where public.woi_search_hit(g.name || ' ' || coalesce(g.description, '') || ' ' || coalesce(g.category, ''), words)
       order by 7 desc, g.created_at
       limit lim;
  end if;

  if 'work' = any(kinds) then
    return query
      select w.kind, w.id, w.title, w.subtitle, w.image, w.meta, w.score from (
        -- Open tasks in idea plans (the Needs you list).
        select 'work'::text as kind, t.id::text as id, t.title, coalesce(nullif(t.details, ''), 'For ' || i.title) as subtitle,
               null::text as image,
               jsonb_build_object('type', 'task', 'idea_id', i.id, 'idea_title', i.title, 'size', t.size,
                                  'remote', t.is_remote, 'city', t.city) as meta,
               (public.woi_search_title_score(t.title, phrase, words) + 5)::real as score
          from public.plan_tasks t
          join public.ideas i on i.id = t.idea_id
         where t.status = 'open' and i.stage <> 'paused'
           and public.woi_search_hit(t.title || ' ' || coalesce(t.details, '') || ' ' || array_to_string(t.skills, ' ') || ' ' ||
                                     i.title || ' ' || coalesce(t.city, ''), words)
        union all
        -- Volunteer and paid roles (Opportunities).
        select 'work', r.id::text, r.title, left(coalesce(r.description, ''), 160), null,
               jsonb_build_object('type', 'role', 'role_kind', r.kind, 'remote', r.is_remote, 'city', r.city),
               public.woi_search_title_score(r.title, phrase, words)::real
          from public.roles r
         where r.status = 'open' and r.expires_at > now()
           and public.woi_search_hit(r.title || ' ' || coalesce(r.description, '') || ' ' || array_to_string(r.skills, ' ') || ' ' ||
                                     coalesce(r.city, ''), words)
        union all
        -- Missions on the globe.
        select 'work', mi.id::text, mi.title, left(coalesce(mi.description, ''), 160), null,
               jsonb_build_object('type', 'mission', 'mission_kind', mi.kind, 'effort', mi.effort,
                                  'remote', mi.is_remote, 'city', mi.city),
               public.woi_search_title_score(mi.title, phrase, words)::real
          from public.missions mi
         where mi.status = 'open' and mi.deadline > now()
           and public.woi_search_hit(mi.title || ' ' || coalesce(mi.description, '') || ' ' || mi.category || ' ' ||
                                     coalesce(mi.city, '') || ' ' || coalesce(mi.place_name, ''), words)
        union all
        -- Volunteer days that haven't ended.
        select 'work', e.id::text, e.title, left(coalesce(e.description, ''), 160), null,
               jsonb_build_object('type', 'event', 'starts_at', e.starts_at, 'online', e.is_online, 'city', e.city),
               public.woi_search_title_score(e.title, phrase, words)::real
          from public.volunteer_events e
         where e.status = 'scheduled' and e.ends_at > now()
           and public.woi_search_hit(e.title || ' ' || coalesce(e.description, '') || ' ' || e.kind || ' ' ||
                                     coalesce(e.city, ''), words)
      ) w
      order by w.score desc
      limit lim;
  end if;

  if 'library' = any(kinds) then
    -- The curated Library ships with the app and is searched in the browser;
    -- this adds members' approved suggestions.
    return query
      select 'library'::text, 's:' || s.id::text, s.title, left(coalesce(s.summary, ''), 160), null::text,
             jsonb_build_object('library_kind', s.kind, 'themes', s.themes),
             public.woi_search_title_score(s.title, phrase, words)::real
        from public.library_suggestions s
       where s.status = 'approved'
         and public.woi_search_hit(s.title || ' ' || coalesce(s.summary, ''), words)
       order by 7 desc
       limit lim;
  end if;
end $$;

revoke all on function public.search_site(text, text[], integer) from public;
grant execute on function public.search_site(text, text[], integer) to anon, authenticated;
grant execute on function public.woi_search_hit(text, text[]), public.woi_search_title_score(text, text, text[])
  to anon, authenticated;
