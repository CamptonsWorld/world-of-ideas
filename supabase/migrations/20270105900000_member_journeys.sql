-- Member journeys tracker (member journey audit, 2026-12-21).
--
-- One staff call that shows, for the last N days, how far real members get
-- along each journey and who is stuck right now:
--   join      visits -> sign-ups -> age range set -> 60-second welcome done -> did one thing
--   ideas     posted -> got a reply from someone else (and how long it took)
--   missions  posted -> taken -> proof sent -> confirmed
--   tasks     taken -> proof sent -> confirmed, and how many went quiet
--   events    sign-ups -> attended
--   profiles  new members with a photo, a bio, skills
-- Stuck lists (oldest first, up to 15 each):
--   first_reply      real ideas over 12 hours old that nobody else has answered
--   proof_waiting    mission and task proof waiting over 2 days
--   quiet_newcomers  members who joined 2 to 14 days ago and haven't done anything yet
-- Example (seed) accounts and content are left out everywhere.
-- Read by the staff console's Members > Journeys tool (admin repo).

create or replace function public.member_journeys(p_days integer default 14)
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 14), 180));
  v_from timestamptz := now() - make_interval(days => v_days);
  v_day  date := ((now() - make_interval(days => v_days)) at time zone 'utc')::date;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: staff only';
  end if;

  return (
    with real_people as (
      select p.id, p.created_at, p.username, p.handle, p.avatar_url, p.bio, p.skills
      from public.profiles p where not p.is_seed
    ),
    joined as (
      select * from real_people where created_at >= v_from
    ),
    -- Everyone new enough to matter here (the window, or the last 14 days for the quiet list)
    -- who has done at least one thing.
    acted as (
      select j.id, j.created_at from real_people j
      where j.created_at >= least(v_from, now() - interval '14 days')
        and (exists (select 1 from public.ideas i where i.author_id = j.id)
         or exists (select 1 from public.idea_comments c where c.user_id = j.id)
         or exists (select 1 from public.idea_votes v where v.user_id = j.id)
         or exists (select 1 from public.discussions d where d.author_id = j.id)
         or exists (select 1 from public.mission_claims mc where mc.user_id = j.id)
         or exists (select 1 from public.plan_tasks t where t.claimed_by = j.id)
         or exists (select 1 from public.event_signups s where s.user_id = j.id)
         or exists (select 1 from public.group_members g where g.user_id = j.id))
    ),
    real_ideas as (
      select i.id, i.title, i.author_id, i.created_at,
             (select min(c.created_at) from public.idea_comments c
               where c.idea_id = i.id and c.user_id is distinct from i.author_id and c.held_at is null) as first_reply_at
      from public.ideas i
      left join public.profiles a on a.id = i.author_id
      where not i.is_seed and not coalesce(a.is_seed, false)
    ),
    new_ideas as (select * from real_ideas where created_at >= v_from),
    real_missions as (
      select m.* from public.missions m join public.profiles a on a.id = m.creator_id
      where not m.is_seed and not a.is_seed
    ),
    real_claims as (
      select c.*, m.title as mission_title from public.mission_claims c
      join real_missions m on m.id = c.mission_id
      join public.profiles p on p.id = c.user_id
      where not p.is_seed
    ),
    real_proofs as (
      select pr.*, i.title as idea_title from public.proofs pr
      join public.ideas i on i.id = pr.idea_id
      join public.profiles p on p.id = pr.submitted_by
      where not i.is_seed and not p.is_seed
    )
    select jsonb_build_object(
      'days', v_days,
      'join', jsonb_build_object(
        'visits', (select count(*) from public.site_visits where visit_day >= v_day),
        'signups', (select count(*) from joined),
        'set_up', (select count(*) from joined j join public.profile_private pp on pp.user_id = j.id where pp.age_band is not null),
        'welcome_done', (select count(*) from joined j join public.member_onboarding o on o.user_id = j.id where o.completed_at is not null),
        'acted', (select count(*) from acted where created_at >= v_from)),
      'ideas', jsonb_build_object(
        'posted', (select count(*) from new_ideas),
        'replied', (select count(*) from new_ideas where first_reply_at is not null),
        'median_hours_to_reply', (select round((percentile_cont(0.5) within group (
             order by extract(epoch from first_reply_at - created_at) / 3600.0))::numeric, 1)
           from new_ideas where first_reply_at is not null)),
      'missions', jsonb_build_object(
        'posted', (select count(*) from real_missions where created_at >= v_from),
        'taken', (select count(*) from real_claims where created_at >= v_from),
        'proof_sent', (select count(*) from real_claims where submitted_at >= v_from),
        'confirmed', (select count(*) from real_claims where status = 'approved' and decided_at >= v_from)),
      'tasks', jsonb_build_object(
        'taken', (select count(*) from public.plan_tasks t join public.profiles p on p.id = t.claimed_by
                  where not t.is_seed and not p.is_seed and t.claimed_at >= v_from),
        'proof_sent', (select count(*) from real_proofs where created_at >= v_from),
        'confirmed', (select count(*) from real_proofs where status = 'confirmed' and reviewed_at >= v_from),
        'went_quiet', (select count(*) from public.task_releases r join public.profiles p on p.id = r.user_id
                       where not p.is_seed and r.reason = 'quiet' and r.created_at >= v_from)),
      'events', jsonb_build_object(
        'signups', (select count(*) from public.event_signups s join public.volunteer_events e on e.id = s.event_id
                    join public.profiles p on p.id = s.user_id
                    where not e.is_seed and not p.is_seed and s.created_at >= v_from),
        'attended', (select count(*) from public.event_signups s join public.volunteer_events e on e.id = s.event_id
                     join public.profiles p on p.id = s.user_id
                     where not e.is_seed and not p.is_seed and s.status = 'attended' and e.starts_at >= v_from)),
      'profiles', jsonb_build_object(
        'new', (select count(*) from joined),
        'photo', (select count(*) from joined where coalesce(avatar_url, '') <> ''),
        'bio', (select count(*) from joined where length(btrim(coalesce(bio, ''))) >= 10),
        'skills', (select count(*) from joined where cardinality(skills) > 0)),
      'first_reply', coalesce((select jsonb_agg(x order by x.created_at) from (
          select i.id, i.title, i.created_at, coalesce(a.username, 'Member') as author,
                 round((extract(epoch from now() - i.created_at) / 3600.0)::numeric) as hours
          from real_ideas i left join public.profiles a on a.id = i.author_id
          where i.first_reply_at is null and i.created_at < now() - interval '12 hours'
          order by i.created_at limit 15) x), '[]'::jsonb),
      'proof_waiting', coalesce((select jsonb_agg(x order by x.since) from (
          select 'mission' as kind, c.mission_id as id, c.mission_title as title, c.submitted_at as since,
                 '/?mission=' || c.mission_id::text as link
          from real_claims c where c.status = 'submitted' and c.submitted_at < now() - interval '48 hours'
          union all
          select 'task', pr.idea_id, pr.idea_title, pr.created_at, '/?idea=' || pr.idea_id::text
          from real_proofs pr where pr.status = 'pending' and pr.created_at < now() - interval '48 hours'
          order by since limit 15) x), '[]'::jsonb),
      'quiet_newcomers', coalesce((select jsonb_agg(x order by x.created_at) from (
          select j.id, coalesce(j.username, 'Member') as name, j.handle, j.created_at
          from real_people j
          where j.created_at < now() - interval '2 days' and j.created_at >= now() - interval '14 days'
            and not exists (select 1 from acted a where a.id = j.id)
          order by j.created_at limit 15) x), '[]'::jsonb)
    )
  );
end $$;

revoke all on function public.member_journeys(integer) from public, anon;
grant execute on function public.member_journeys(integer) to authenticated;
