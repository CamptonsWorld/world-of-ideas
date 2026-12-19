-- World of Ideas: demo roles for the Opportunities page.
--
-- Run after seed_events.sql. Turns the first two "people needed" entries on
-- each demo idea into open volunteer roles, adds three paid roles from the
-- demo founder with the most Trust, and has demo people apply, get accepted,
-- and finish a few roles, so the marketplace, the team's applicant view and
-- the "role completed" points have something to show.
--
-- Safe to run more than once. Roles hang off demo ideas, so remove_seed.sql
-- removes them with the ideas.

-- 1. Volunteer roles from each demo idea's "people needed".
insert into public.roles (id, idea_id, poster_id, title, description, kind, skills, hours_per_week, duration,
  is_remote, city, openings, status, is_seed, created_at, expires_at)
select md5('seed-role-' || i.id::text || '-' || r.ord)::uuid, i.id, i.author_id,
       left(r.item ->> 'title', 120),
       coalesce(nullif(r.item ->> 'desc', ''), 'Help the team.') || ' You''ll work with the founder and crew on the plan for '
         || split_part(i.title, ':', 1) || '.',
       'volunteer',
       public.woi_clean_skills(array[r.item ->> 'title']),
       2 + (r.ord % 3) * 2,
       case r.ord % 3 when 0 then 'weeks' when 1 then 'months' else 'ongoing' end,
       not (i.city is not null and (r.item ->> 'title') ~* '(garden|repair|build|farm|organi[sz]er|librarian|install|community|volunteer)'),
       case when i.city is not null and (r.item ->> 'title') ~* '(garden|repair|build|farm|organi[sz]er|librarian|install|community|volunteer)'
            then i.city end,
       1 + (r.ord % 2),
       'open', true,
       now() - ((abs(hashtext(i.id::text || r.ord)) % 20) || ' days')::interval,
       now() + interval '60 days'
from public.ideas i
cross join lateral jsonb_array_elements(case when jsonb_typeof(i.roles_needed) = 'array' then i.roles_needed else '[]'::jsonb end)
  with ordinality as r(item, ord)
where i.is_seed and i.author_id is not null and r.ord <= 2
  and length(coalesce(r.item ->> 'title', '')) >= 3
on conflict (id) do nothing;

-- 2. Paid roles from the demo founder with the most Trust (who would qualify to post them).
with founder as (
  select p.id from public.profiles p
  where p.is_seed and exists (select 1 from public.ideas i where i.author_id = p.id and i.is_seed)
  order by public.woi_trust_score(p.id) desc, p.id limit 1
), f_ideas as (
  select i.id, i.title, i.city, row_number() over (order by i.created_at, i.id) n
  from public.ideas i join founder f on f.id = i.author_id where i.is_seed
), paid(n, title, description, skills, hours, duration, remote, pay_min, pay_max, period) as (values
  (1, 'Part-time grant writer', 'Find and write grant applications to fund the next phase of the plan. You''ll own a shortlist of 5 funders and a shared calendar of deadlines.',
      array['grant writing', 'writing', 'fundraising'], 10.0, 'months', true, 35.00, 45.00, 'hour'),
  (2, 'Contract web developer', 'Build the public sign-up and progress pages the team keeps putting off. Fixed scope, about three weeks, paid on delivery of each milestone.',
      array['react', 'web development', 'design'], 20.0, 'weeks', true, 4000.00, 6000.00, 'project'),
  (3, 'Community organizer', 'Run the monthly volunteer days, keep the sign-in sheets, and be the friendly face new people meet first.',
      array['organizing', 'community', 'events'], 15.0, 'months', false, 22.00, 26.00, 'hour')
)
insert into public.roles (id, idea_id, poster_id, title, description, kind, skills, hours_per_week, duration,
  is_remote, city, openings, pay_min, pay_max, pay_currency, pay_period, status, reviewed_at, is_seed, created_at, expires_at)
select md5('seed-paid-role-' || x.n)::uuid, i.id, (select id from founder), x.title,
       x.description || ' Paid directly by the project team; World of Ideas never handles the money.',
       'paid', public.woi_clean_skills(x.skills), x.hours, x.duration,
       x.remote or i.city is null, case when x.remote or i.city is null then null else i.city end,
       1, x.pay_min, x.pay_max, 'USD', x.period, 'open', now(), true,
       now() - (x.n || ' days')::interval, now() + interval '60 days'
from paid x
join f_ideas i on i.n = ((x.n - 1) % (select greatest(count(*), 1) from f_ideas)) + 1
on conflict (id) do nothing;

-- 3. Demo people apply; some are accepted and a few finished their roles.
do $$
declare
  r record;
  v_app public.role_applications;
begin
  for r in
    select ro.id as role_id, ro.title, ro.poster_id, ro.idea_id, ro.kind,
           p.id as applicant_id, row_number() over (order by ro.id, p.id) as k
    from public.roles ro
    join lateral (
      select p.id from public.profiles p
      where p.is_seed and p.id <> ro.poster_id and not p.is_banned
      order by md5(ro.id::text || p.id::text) limit 2
    ) p on true
    where ro.is_seed and (abs(hashtext(ro.id::text)) % 3 = 0 or ro.kind = 'paid')
  loop
    insert into public.role_applications (role_id, applicant_id, message, status, created_at)
    values (r.role_id, r.applicant_id,
            case r.k % 3
              when 0 then 'I''d love to help with this. I have done similar work before and can give it a few hours a week.'
              when 1 then 'This is close to what I do for my day job, and I want to put it to use on something that matters.'
              else 'New to this, but I learn fast and I am reliable. Happy to start with something small.' end,
            'applied', now() - ((r.k % 10) || ' days')::interval)
    on conflict (role_id, applicant_id) do nothing
    returning * into v_app;
    continue when v_app.id is null; -- already seeded

    if r.kind = 'volunteer' and r.k % 4 = 1 then
      update public.role_applications set status = 'accepted', decided_by = r.poster_id, decided_at = now() - interval '5 days'
      where id = v_app.id;
      perform public.woi_upsert_commitment(r.applicant_id, 'idea', r.idea_id, 'crew', r.title);
      if r.k % 8 = 1 then
        update public.role_applications set status = 'completed', completed_at = now() - interval '1 day' where id = v_app.id;
        perform public.woi_award_impact(r.applicant_id, 'role_completed', 50, 'role_application', v_app.id,
          r.poster_id, r.idea_id, null, null, r.title);
      end if;
    elsif r.k % 4 = 2 then
      update public.role_applications set status = 'shortlisted', decided_by = r.poster_id, decided_at = now() - interval '2 days'
      where id = v_app.id;
    end if;
  end loop;
end $$;
