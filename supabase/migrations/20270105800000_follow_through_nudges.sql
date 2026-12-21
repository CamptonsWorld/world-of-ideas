-- Follow-through for missions and proof (member journey audit, 2026-12-21).
--
-- Before this, a mission someone took went quiet until it expired, and proof
-- could wait on a poster forever. Now:
--   * Someone doing a mission gets one reminder: two days before it ends, or
--     after a week with no proof, whichever comes first.
--   * Proof waiting 2 days nudges the mission's poster, or the idea's stewards
--     for a plan task. After 4 days, staff get one note listing how many wait
--     (moderators can confirm mission proof too).
--   * my_todos(): everything a member has on in one list, for "Your to-dos" on
--     the You screen: tasks and missions they are doing, proof waiting on them,
--     events and big days they joined, and roles they applied for.
-- Example (seed) missions, ideas and accounts are left out of every nudge.
-- Plan tasks already have their own halfway and due-date nudges
-- (20261230100000_raid_shield_and_follow_through.sql).

alter table public.mission_claims
  add column if not exists reminded_at     timestamptz,
  add column if not exists proof_nudged_at timestamptz,
  add column if not exists proof_staff_at  timestamptz;
alter table public.proofs
  add column if not exists nudged_at timestamptz,
  add column if not exists staff_at  timestamptz;

create index if not exists idx_mission_claims_open on public.mission_claims (created_at) where status = 'claimed';
create index if not exists idx_proofs_pending on public.proofs (created_at) where status = 'pending';

create or replace function public.woi_follow_through_nudges()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_remind integer := 0; v_poster integer := 0; v_stewards integer := 0;
  v_staff_missions integer := 0; v_staff_tasks integer := 0;
  v_first uuid;
begin
  -- 1. One reminder for a mission someone is doing.
  for r in
    select c.id, c.user_id, m.id as mission_id, m.title, m.deadline
    from public.mission_claims c
    join public.missions m on m.id = c.mission_id
    join public.profiles p on p.id = c.user_id
    where c.status = 'claimed' and c.reminded_at is null
      and m.status in ('open', 'full') and not m.is_seed and not p.is_seed
      and c.created_at < now() - interval '12 hours'
      and ((m.deadline > now() and m.deadline < now() + interval '48 hours')
           or c.created_at < now() - interval '7 days')
  loop
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (r.user_id, null, 'mission_reminder',
            case when r.deadline < now() + interval '48 hours'
                 then format('"%s" ends in 2 days. Send your proof (a link, photo or note) before then, or let it go so someone else can take it.', left(r.title, 100))
                 else format('Still on "%s"? Send your proof when it''s done, or let it go so someone else can take it. No penalty.', left(r.title, 100)) end,
            '/?mission=' || r.mission_id::text);
    update public.mission_claims set reminded_at = now() where id = r.id;
    v_remind := v_remind + 1;
  end loop;

  -- 2. Mission proof waiting 2 days: tell the poster once.
  for r in
    select c.id, m.id as mission_id, m.creator_id, m.title
    from public.mission_claims c
    join public.missions m on m.id = c.mission_id
    join public.profiles p on p.id = c.user_id
    where c.status = 'submitted' and c.proof_nudged_at is null
      and c.submitted_at < now() - interval '48 hours'
      and not m.is_seed and not p.is_seed
  loop
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (r.creator_id, null, 'mission_proof_waiting',
            format('Proof for "%s" has waited 2 days. Confirm it or ask for a change, so they get credit for the work.', left(r.title, 100)),
            '/?mission=' || r.mission_id::text);
    update public.mission_claims set proof_nudged_at = now() where id = r.id;
    v_poster := v_poster + 1;
  end loop;

  -- 3. Plan-task proof waiting 2 days: tell the idea's stewards once.
  for r in
    select pr.id, pr.idea_id, pr.submitted_by, i.title
    from public.proofs pr
    join public.ideas i on i.id = pr.idea_id
    join public.profiles p on p.id = pr.submitted_by
    where pr.status = 'pending' and pr.nudged_at is null
      and pr.created_at < now() - interval '48 hours'
      and not i.is_seed and not p.is_seed
  loop
    perform public.woi_notify_stewards(r.idea_id, 'proof_waiting',
      format('Proof on "%s" has waited 2 days. Check it so the work counts.', left(r.title, 100)), r.submitted_by);
    update public.proofs set nudged_at = now() where id = r.id;
    v_stewards := v_stewards + 1;
  end loop;

  -- 4. Still waiting after 4 days: one note to staff with the count.
  with x as (
    update public.mission_claims c set proof_staff_at = now()
    from public.missions m, public.profiles p
    where m.id = c.mission_id and p.id = c.user_id
      and c.status = 'submitted' and c.proof_staff_at is null
      and c.submitted_at < now() - interval '96 hours'
      and not m.is_seed and not p.is_seed
    returning c.mission_id, c.submitted_at)
  select count(*), (array_agg(mission_id order by submitted_at))[1] into v_staff_missions, v_first from x;
  if v_staff_missions > 0 then
    insert into public.notifications (user_id, actor_id, type, message, link)
    select p.id, null, 'proof_waiting_staff',
           format('%s mission proof%s waited 4 days or more for the poster. Moderators can confirm mission proof too.',
                  v_staff_missions, case when v_staff_missions = 1 then ' has' else 's have' end),
           '/?mission=' || v_first::text
    from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned limit 25;
  end if;

  with x as (
    update public.proofs pr set staff_at = now()
    from public.ideas i, public.profiles p
    where i.id = pr.idea_id and p.id = pr.submitted_by
      and pr.status = 'pending' and pr.staff_at is null
      and pr.created_at < now() - interval '96 hours'
      and not i.is_seed and not p.is_seed
    returning pr.idea_id, pr.created_at)
  select count(*), (array_agg(idea_id order by created_at))[1] into v_staff_tasks, v_first from x;
  if v_staff_tasks > 0 then
    insert into public.notifications (user_id, actor_id, type, message, link)
    select p.id, null, 'proof_waiting_staff',
           format('%s task proof%s waited 4 days or more for the idea''s stewards.',
                  v_staff_tasks, case when v_staff_tasks = 1 then ' has' else 's have' end),
           '/?idea=' || v_first::text
    from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned limit 25;
  end if;

  return jsonb_build_object('mission_reminders', v_remind, 'poster_nudges', v_poster, 'steward_nudges', v_stewards,
                            'staff_mission_proofs', v_staff_missions, 'staff_task_proofs', v_staff_tasks);
end $$;
revoke execute on function public.woi_follow_through_nudges() from public, anon, authenticated;

-- Everything the signed-in member has on, most urgent first.
--   kind: confirm_mission | confirm_task | mission | task | event | big_day | role
create or replace function public.my_todos()
returns table (kind text, item_id text, title text, detail text, due_at timestamptz, link text, needs_me boolean)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id)
  select * from (
    -- Proof waiting on me: missions I posted.
    select 'confirm_mission'::text, m.id::text, m.title,
           count(*)::text || case when count(*) = 1 then ' proof to check' else ' proofs to check' end,
           min(c.submitted_at) + interval '48 hours', '/?mission=' || m.id::text, true
    from public.missions m join public.mission_claims c on c.mission_id = m.id, me
    where m.creator_id = me.id and c.status = 'submitted'
    group by m.id, m.title
    union all
    -- Proof waiting on me: ideas I steward.
    select 'confirm_task', i.id::text, i.title,
           count(*)::text || case when count(*) = 1 then ' proof to check' else ' proofs to check' end,
           min(pr.created_at) + interval '48 hours', '/?idea=' || i.id::text, true
    from public.proofs pr join public.ideas i on i.id = pr.idea_id, me
    where pr.status = 'pending' and pr.submitted_by <> me.id and public.woi_is_idea_steward(i.id, me.id)
    group by i.id, i.title
    union all
    -- Missions I'm doing.
    select 'mission', m.id::text, m.title,
           case when c.status = 'submitted' then 'Proof sent, waiting for the poster'
                else 'Send proof when it''s done' end,
           m.deadline, '/?mission=' || m.id::text, c.status = 'claimed'
    from public.mission_claims c join public.missions m on m.id = c.mission_id, me
    where c.user_id = me.id and c.status in ('claimed', 'submitted') and m.status in ('open', 'full', 'done')
    union all
    -- Plan tasks I'm doing.
    select 'task', t.id::text, t.title,
           case when t.status = 'review' then 'Proof sent, waiting for a check'
                else coalesce(i.title, 'Idea') end,
           t.due_at, '/?idea=' || t.idea_id::text, t.status = 'claimed'
    from public.plan_tasks t left join public.ideas i on i.id = t.idea_id, me
    where t.claimed_by = me.id and t.status in ('claimed', 'review')
    union all
    -- Events I'm going to.
    select 'event', e.id::text, e.title,
           case when s.status = 'waitlist' then 'On the waitlist' else 'You''re going' end,
           e.starts_at, '/?event=' || e.id::text, false
    from public.event_signups s join public.volunteer_events e on e.id = s.event_id, me
    where s.user_id = me.id and s.status in ('going', 'waitlist') and e.status = 'scheduled' and e.ends_at > now()
    union all
    -- Big days I said I'm in for.
    select 'big_day', f.slug, f.title,
           case j.way when 'host' then 'You''re hosting' when 'crew' then 'You''re in a crew' else 'You''re doing your own' end,
           f.starts_on::timestamptz, '/?flagship=' || f.slug, false
    from public.flagship_joins j join public.flagship_missions f on f.slug = j.slug, me
    where j.user_id = me.id and f.ends_on >= current_date
    union all
    -- Roles I applied for.
    select 'role', r.id::text, r.title,
           case when a.status = 'shortlisted' then 'Shortlisted' else 'Applied, waiting to hear back' end,
           null::timestamptz, '/?role=' || r.id::text, false
    from public.role_applications a join public.roles r on r.id = a.role_id, me
    where a.applicant_id = me.id and a.status in ('applied', 'shortlisted') and r.status in ('open', 'review', 'filled')
  ) x (kind, item_id, title, detail, due_at, link, needs_me)
  where (select id from me) is not null
  order by x.kind in ('confirm_mission', 'confirm_task') desc, x.due_at asc nulls last, x.title
  limit 40;
$$;
revoke execute on function public.my_todos() from public, anon;
grant execute on function public.my_todos() to authenticated;

-- Hourly, where pg_cron is installed.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('woi-follow-through-nudges', '27 * * * *', 'select public.woi_follow_through_nudges()');
  end if;
exception when others then
  raise notice 'woi-follow-through-nudges not scheduled: %', sqlerrm;
end $$;
