-- Earth homes: a fourth core campaign and club project (/go/earth-homes).
-- One approved plan for a small home with clay and straw walls, built with
-- neighbors, then shared. Words are in src/data/coreCampaigns.js and
-- src/data/projectGuides.js.
--
-- What it adds:
--   * the 'earth' starter (18 and over, like micro homes)
--   * the 'earth' project for clubs
--   * the core campaign, as a draft: an admin sets it live in Founder home > Causes
-- What it changes: micro homes and earth homes both count hours for the same
-- agent, so a town now joins the core campaign made for its own starter first.
-- Nothing opens to members: it all sits behind the campaign_builder switch.

insert into public.cause_starters (key, agent_key, cause, action_label, unit, target, adults_only, how_to, safety_note) values
  ('earth', 'shelter', 'Homes for everyone', 'hours given to earth homes', 'hours', 300, true,
   'Come to a wall day, or give an hour of what you are good at: finding an engineer, land, design, wiring, cooking for the crew. Log the hours you gave.',
   'Practice walls need the owner''s written yes, and call 811 before you dig. Nobody builds a home before an engineer designs it and the city approves it, and nobody moves in before an inspector signs off. Wear a dust mask near dry clay, gloves and closed shoes. Never share where residents sleep or show their faces.')
on conflict (key) do nothing;

-- The live campaign a starter's numbers add to: its own core campaign, or, when it
-- has none, another core campaign or the agent's that counts the same thing.
create or replace function public.woi_starter_parent(p_starter text)
returns uuid language sql stable security definer set search_path = public as $$
  select c.id from public.cause_starters s join public.cause_campaigns c on c.agent_key = s.agent_key and c.unit = s.unit
   where s.key = p_starter and c.status = 'live' and c.parent_id is null
     and (c.core_slug is null or c.starter = s.key
          or not exists (select 1 from public.cause_campaigns o where o.core_slug is not null and o.starter = s.key))
   order by c.core_slug nulls last, c.created_at limit 1;
$$;
revoke execute on function public.woi_starter_parent(text) from public, anon, authenticated;

alter table public.group_projects drop constraint group_projects_project_check;
alter table public.group_projects add constraint group_projects_project_check check (project in ('homes', 'earth', 'garden', 'store'));

create or replace function public.set_group_project(p_group uuid, p_project text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_project_lead(p_group);
begin
  if p_project is null then
    delete from public.group_projects where group_id = p_group;
    return null;
  end if;
  if p_project not in ('homes', 'earth', 'garden', 'store') then raise exception 'Pick one of the projects on the list.'; end if;
  if p_project in ('homes', 'earth') and public.woi_age_band(v_me) is distinct from '18+' then raise exception 'Building homes is led by people 18 and over. Pick another project.'; end if;
  insert into public.group_projects (group_id, project, started_by) values (p_group, p_project, v_me)
  on conflict (group_id) do update set
    done = case when group_projects.project = excluded.project then group_projects.done else '{}' end,
    campaign_id = case when group_projects.project = excluded.project then group_projects.campaign_id end,
    project = excluded.project, updated_at = now();
  return public.group_project(p_group);
end $$;
revoke execute on function public.set_group_project(uuid, text) from public, anon;
grant execute on function public.set_group_project(uuid, text) to authenticated;

insert into public.cause_campaigns (id, agent_key, core_slug, starter, cause, title, goal, action_label, unit, target, how_to, safety_note)
select md5('core-campaign-earth-homes')::uuid, s.agent_key, 'earth-homes', s.key, s.cause, 'Build Earth Homes',
       'Homes with thick walls of clay and straw. Get one good plan approved, build the first home with neighbors, then give the plan away so any town can use it. 10,000 hours of neighbors'' work gets us started.',
       s.action_label, s.unit, 10000, s.how_to, s.safety_note
  from public.cause_starters s where s.key = 'earth'
on conflict (id) do nothing;

update public.feature_flags
   set description = 'Core campaigns with full guides (micro homes, earth homes, food gardens, free groceries), "Start a campaign" in five questions, a 14-day guide, "I''m in", and the Project tab in clubs. Staff check each campaign first.'
 where key = 'campaign_builder';

notify pgrst, 'reload schema';
