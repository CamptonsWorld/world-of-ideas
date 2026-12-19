-- =============================================================================
-- World of Ideas: keep members' age band private
-- =============================================================================
-- profiles.age_band (13-17 or 18+) was readable by anyone through the public
-- profiles table, which made it possible to list every teenage member. It now
-- lives in profile_private, which only its owner can read. The database
-- functions that check age read it through woi_age_band(), and the columns
-- on profiles are dropped.
-- =============================================================================

create table public.profile_private (
  user_id          uuid primary key references public.profiles(id) on delete cascade,
  age_band         text check (age_band in ('13-17', '18+')),
  age_confirmed_at timestamptz,
  updated_at       timestamptz not null default now()
);

insert into public.profile_private (user_id, age_band, age_confirmed_at)
select id, age_band, age_confirmed_at from public.profiles where age_band is not null
on conflict (user_id) do nothing;

alter table public.profile_private enable row level security;
create policy profile_private_select_own on public.profile_private for select using (user_id = auth.uid());
revoke all on public.profile_private from anon, authenticated;
grant select on public.profile_private to authenticated;
grant all on public.profile_private to service_role;

-- For the database's own age checks. Not callable from the browser.
create function public.woi_age_band(p_user_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select age_band from public.profile_private where user_id = p_user_id;
$$;

-- Sets the band once; it can't be changed from the browser afterwards.
create function public.woi_set_age_band(p_user_id uuid, p_band text)
returns void language sql security definer set search_path = public as $$
  insert into public.profile_private (user_id, age_band, age_confirmed_at)
  values (p_user_id, p_band, now())
  on conflict (user_id) do update set age_band = excluded.age_band, age_confirmed_at = excluded.age_confirmed_at,
                                      updated_at = now()
  where public.profile_private.age_band is null;
$$;

create or replace function public.woi_profile_age_from_signup()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_band text := new.raw_user_meta_data ->> 'age_band';
begin
  if v_band in ('13-17', '18+') and exists (select 1 from public.profiles where id = new.id) then
    perform public.woi_set_age_band(new.id, v_band);
  end if;
  return new;
end $$;

create or replace function public.confirm_age(p_birth_date date)
returns text language plpgsql security definer set search_path = public as $$
declare v_age integer; v_band text;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if p_birth_date is null or p_birth_date > current_date then raise exception 'invalid birth date'; end if;
  v_age := extract(year from age(current_date, p_birth_date))::integer;
  if v_age < 13 then raise exception 'You must be at least 13 to use World of Ideas'; end if;
  v_band := case when v_age < 18 then '13-17' else '18+' end;
  perform public.woi_set_age_band(auth.uid(), v_band);
  return public.woi_age_band(auth.uid());
end $$;

create or replace function public.claim_task(p_task_id uuid)
returns public.plan_tasks language plpgsql security definer set search_path = public as $$
declare v_task public.plan_tasks; v_band text;
begin
  if not public.woi_can_post() then raise exception 'sign in first'; end if;
  select * into v_task from public.plan_tasks where id = p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  if v_task.status <> 'open' then raise exception 'this task is already taken'; end if;
  if not v_task.is_remote then
    v_band := public.woi_age_band(auth.uid());
    if v_band is null then raise exception 'confirm your age before taking an in-person task'; end if;
    if v_band <> '18+' then raise exception 'in-person tasks are for adults; try a remote task'; end if;
  end if;
  if (select count(*) from public.plan_tasks where claimed_by = auth.uid() and status in ('claimed', 'review')) >= 5 then
    raise exception 'you already have 5 tasks in progress; finish or release one first';
  end if;

  update public.plan_tasks set status = 'claimed', claimed_by = auth.uid(), claimed_at = now()
  where id = p_task_id returning * into v_task;
  perform public.woi_upsert_commitment(auth.uid(), 'idea', v_task.idea_id, 'contribute', null);
  return v_task;
end $$;

create or replace function public.fetch_needs_you(p_limit integer default 20)
returns table (
  task_id uuid, idea_id uuid, idea_title text, idea_category text, idea_stage text,
  title text, details text, size text, skills text[], is_remote boolean, city text,
  milestone_title text, score integer, reason text
) language sql stable security definer set search_path = public as $$
  with me as (
    select p.id, public.woi_age_band(p.id) as age_band,
           array(select lower(trim(s)) from unnest(p.skills || p.expertise) s where trim(s) <> '') as skills,
           lower(coalesce(p.location, '')) as location
    from public.profiles p where p.id = auth.uid()
  ),
  mine as (
    select c.space_id from public.commitments c, me where c.user_id = me.id and c.space_type = 'idea'
  ),
  my_categories as (
    select distinct i.category from public.ideas i join mine on mine.space_id = i.id
  ),
  scored as (
    select t.*, i.title as idea_title, i.category as idea_category, i.stage as idea_stage, i.author_id,
           m.title as milestone_title,
           coalesce((select count(*) from unnest(t.skills) ts, me where lower(trim(ts)) = any(me.skills)), 0)::integer as skill_hits,
           (not t.is_remote and coalesce(t.city, '') <> '' and exists (
              select 1 from me where me.location <> '' and (me.location like '%' || lower(split_part(t.city, ',', 1)) || '%'))) as near,
           exists (select 1 from mine where mine.space_id = t.idea_id) as followed,
           exists (select 1 from my_categories mc where mc.category = i.category) as same_cause
    from public.plan_tasks t
    join public.ideas i on i.id = t.idea_id
    left join public.plan_milestones m on m.id = t.milestone_id
    where t.status = 'open'
      and i.stage <> 'paused'
      and (auth.uid() is null or i.author_id is distinct from auth.uid())
      and not exists (select 1 from me where me.age_band is distinct from '18+' and not t.is_remote)
  ),
  ranked as (
    select s.*,
           (least(s.skill_hits, 3) * 3
            + case when s.near then 4 when s.is_remote then 1 else 0 end
            + case when s.followed then 3 else 0 end
            + case when s.same_cause then 1 else 0 end
            + case s.size when 'hour' then 2 when 'day' then 1 else 0 end
            + case when s.idea_stage in ('planned', 'active') then 1 else 0 end)::integer as score,
           case when s.skill_hits > 0 then 'Matches your skills'
                when s.near then 'Near you'
                when s.followed then 'From an idea you follow'
                when s.same_cause then 'A cause you care about'
                when s.size = 'hour' then 'Takes about an hour'
                when s.is_remote then 'Can be done from anywhere'
                else 'Needs a hand' end as reason
    from scored s
  ),
  -- Best task per idea first, so one busy idea doesn't fill the whole list.
  spread as (
    select r.*, row_number() over (partition by r.idea_id order by r.score desc, r.position, r.created_at) as rn
    from ranked r
  )
  select x.id, x.idea_id, x.idea_title, x.idea_category, x.idea_stage,
         x.title, x.details, x.size, x.skills, x.is_remote, x.city, x.milestone_title, x.score, x.reason
  from spread x
  order by (x.rn = 1) desc, x.score desc, x.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

drop trigger trg_profiles_protect_age on public.profiles;
drop function public.woi_protect_profile_age();
alter table public.profiles drop column age_band, drop column age_confirmed_at;

revoke execute on function public.woi_age_band(uuid), public.woi_set_age_band(uuid, text)
  from public, anon, authenticated;
