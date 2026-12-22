-- =============================================================================
-- Core campaigns and the campaign builder
--
--   1. Starters: the kinds of campaign anyone can start, with safe words for
--      how to help and how to stay safe (the member writes the rest)
--   2. Campaigns a member starts from five questions (src/causes/Builder.jsx),
--      with a private 14-day guide, and "I'm in" for people who want to help
--   3. Projects in a group: a club takes on one of the three projects, ticks
--      off its guide together, and can run the town's campaign (ProjectTab.jsx)
--   4. Two badges for confirmed work on these campaigns
--   5. The goal, End Hunger and Houselessness: three core campaigns with a page
--      each (micro homes, food gardens, free groceries). They start as drafts.
--   6. The switch (campaign_builder), staff only until Campton opens it
--
-- Rules this file keeps:
--   * A member's campaign waits for staff, like a fork, before anyone sees it.
--   * No money moves here. Micro homes are started by adults only.
--   * Who said "I'm in" is private: the person running the campaign sees the
--     names, everyone else sees a number.
--   * Friends' names typed into the builder stay on the member's device.
--
-- Needs 20270104100000_cause_campaigns.sql. Nothing goes live by running this.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Starters. src/causes/starters.js holds the longer words (scripts, flyers,
-- posts); supabase/tests/campaign_builder.test.mjs checks the two lists agree.
-- -----------------------------------------------------------------------------
create table public.cause_starters (
  key          text primary key check (key ~ '^[a-z]{3,20}$'),
  agent_key    text,          -- its numbers add to this agent's live campaign, when there is one
  cause        text not null,
  action_label text not null,
  unit         text not null,
  target       integer not null check (target > 0),
  adults_only  boolean not null default false,
  how_to       text not null,
  safety_note  text not null
);
alter table public.cause_starters enable row level security;
create policy cause_starters_read on public.cause_starters for select using (true);
revoke insert, update, delete on public.cause_starters from anon, authenticated;

insert into public.cause_starters (key, agent_key, cause, action_label, unit, target, adults_only, how_to, safety_note) values
  ('homes', 'shelter', 'Homes for everyone', 'hours given to micro homes', 'hours', 300, true,
   'Come to a build day, or give an hour of what you are good at: finding land, design, wiring, permits, cooking for the crew. Log the hours you gave.',
   'Nobody builds before the owner and the city say yes in writing, and nobody moves in before an inspector signs off. A licensed person does the wiring. Wear eye protection, gloves and closed shoes. Never share where residents sleep or show their faces.'),
  ('garden', 'hunger', 'Food for everyone', 'pounds of food grown and shared', 'pounds', 300, false,
   'Build a bed, take a week of watering, or help pick and share. Weigh what you give away and log the pounds.',
   'Get the owner''s written permission, test the soil for lead before you plant, and call 811 before you dig. Give whole fruit and vegetables, and wash your hands first.'),
  ('store', 'hunger', 'Food for everyone', 'meals shared', 'meals', 1000, false,
   'Host a table, stock shelves, drive a pickup or ask a shop for food. About 1.2 pounds of food is one meal. Log the meals.',
   'Work with a food bank or a charity, and ask the health department what you can give out. Keep cold food at 41 degrees F or below. No ID, no questions about why, and no photos of shoppers.'),
  ('fridge', 'hunger', 'Food for everyone', 'meals shared', 'meals', 300, false,
   'Take one day a week to stock or check the shelf. About 1.2 pounds of food is one meal. Log the meals you put in.',
   'Get the owner''s written permission and ask the health department first. Check and clean it every day. Sealed food and whole vegetables only, nothing home-cooked or home-canned.'),
  ('rescue', 'hunger', 'Food for everyone', 'meals shared', 'meals', 1000, false,
   'Do one pickup a week, or ask shops what they throw away. About 1.2 pounds of food is one meal. Log the meals.',
   'Take the food to a charity the same day. Keep it covered, keep cold food cold, and leave anything that looks or smells wrong. Drivers need a license and their own insurance.'),
  ('cityhall', 'civic', 'Homes for everyone', 'public comments made', 'comments', 20, false,
   'Speak for two minutes at a public meeting, or send a comment in writing. Log each comment.',
   'Speak about homes and land, never against a person. This stays nonpartisan: no candidates and no parties.');

-- -----------------------------------------------------------------------------
-- 2. Campaigns members start, their guide, and who is in
-- -----------------------------------------------------------------------------
alter table public.cause_campaigns
  add column starter   text references public.cause_starters(key) on delete set null,
  add column core_slug text unique check (core_slug is null or core_slug ~ '^[a-z0-9-]{3,40}$'),
  add column event_on  date;   -- the next day people meet. Where and when lives on the event itself.

-- What the member answered and which steps they ticked. Only they can read it.
create table public.cause_guides (
  campaign_id uuid primary key references public.cause_campaigns(id) on delete cascade,
  thing       text not null check (char_length(thing) between 3 and 90),
  fixed       text not null check (char_length(fixed) between 3 and 120),
  hours       integer not null default 2 check (hours between 1 and 20),
  done        text[] not null default '{}',
  created_at  timestamptz not null default now()
);
alter table public.cause_guides enable row level security;
create policy cause_guides_own on public.cause_guides for select
  using (exists (select 1 from public.cause_campaigns c where c.id = campaign_id and c.owner_id = auth.uid()));
revoke insert, update, delete on public.cause_guides from anon, authenticated;

create table public.cause_joins (
  campaign_id uuid not null references public.cause_campaigns(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  job         smallint check (job between 1 and 3),   -- one of the campaign's three jobs
  created_at  timestamptz not null default now(),
  primary key (campaign_id, user_id)
);
create index idx_cause_joins_user on public.cause_joins (user_id);
alter table public.cause_joins enable row level security;
create policy cause_joins_own on public.cause_joins for select using (user_id = auth.uid());
revoke insert, update, delete on public.cause_joins from anon, authenticated;

-- A group's project: which guide it follows, the stages it has ticked, and the
-- campaign it runs. Everyone can read it, like the rest of a club; only the
-- functions in part 3 write it.
create table public.group_projects (
  group_id    uuid primary key references public.groups(id) on delete cascade,
  project     text not null check (project in ('homes', 'garden', 'store')),
  done        text[] not null default '{}',
  campaign_id uuid unique references public.cause_campaigns(id) on delete set null,
  started_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index idx_group_projects_project on public.group_projects (project, created_at desc);
alter table public.group_projects enable row level security;
create policy group_projects_read on public.group_projects for select using (public.woi_feature_on('campaign_builder', auth.uid()));
revoke insert, update, delete on public.group_projects from anon, authenticated;

create function public.woi_builder_member()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := public.woi_cause_member_ok(0); v_until timestamptz;
begin
  if not public.woi_feature_on('campaign_builder', v_me) then raise exception 'Starting a campaign isn''t open yet.'; end if;
  if public.woi_age_band(v_me) is null then raise exception 'Set your age group first. It takes one tap.'; end if;
  select posting_suspended_until into v_until from public.profiles where id = v_me;
  if v_until > now() then raise exception 'Your account can''t post right now. You can appeal from your safety page.'; end if;
  return v_me;
end $$;
revoke execute on function public.woi_builder_member() from public, anon, authenticated;

-- The card everyone sees gains the starter, the core page and the next day.
create or replace function public.woi_cause_card(c public.cause_campaigns, p_sim boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'goal', c.goal, 'cause', c.cause, 'action_label', c.action_label, 'unit', c.unit,
    'target', c.target, 'place', c.place, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'status', c.status,
    'flagship_slug', c.flagship_slug, 'idea_id', c.idea_id, 'parent_id', c.parent_id, 'how_to', c.how_to,
    'safety_note', c.safety_note, 'is_seed', c.is_seed, 'paused_reason', c.paused_reason,
    'starter', c.starter, 'core_slug', c.core_slug,
    'event_on', case when c.event_on >= public.woi_phoenix_today() then c.event_on end,
    'group', (select jsonb_build_object('id', g.id, 'name', g.name, 'badge', g.badge) from public.group_projects gp
              join public.groups g on g.id = gp.group_id where gp.campaign_id = c.id),
    'agent', (select jsonb_build_object('key', a.key, 'name', a.name, 'emoji', a.emoji, 'color', a.color, 'cause', a.cause,
                                        'kind', a.kind, 'is_ai', true)
              from public.cause_agents a where a.key = c.agent_key),
    'owner', (select jsonb_build_object('id', p.id, 'name', p.display_name, 'avatar', p.avatar_url)
              from public.profiles p where p.id = c.owner_id),
    'forks', (select count(*) from public.cause_campaigns f where f.parent_id = c.id and f.status in ('live', 'paused', 'done')),
    'totals', case when p_sim then public.woi_cause_totals(c.id)
                   else public.woi_cause_totals(c.id) - 'example' end);
$$;

-- The live campaign a starter's numbers add to: the core campaign, or the agent's.
create function public.woi_starter_parent(p_starter text)
returns uuid language sql stable security definer set search_path = public as $$
  select c.id from public.cause_starters s join public.cause_campaigns c on c.agent_key = s.agent_key and c.unit = s.unit
   where s.key = p_starter and c.status = 'live' and c.parent_id is null
   order by c.core_slug nulls last, c.created_at limit 1;
$$;
revoke execute on function public.woi_starter_parent(text) from public, anon, authenticated;

-- Towns that started before it went live join it when it does.
create function public.woi_adopt_towns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.cause_campaigns c set parent_id = new.id
    from public.cause_starters s
   where s.key = c.starter and c.owner_id is not null and c.parent_id is null and c.id <> new.id
     and public.woi_starter_parent(s.key) = new.id;
  return null;
end $$;
create trigger cause_campaigns_adopt after update of status on public.cause_campaigns
for each row when (new.status = 'live' and old.status is distinct from 'live' and new.agent_key is not null and new.parent_id is null)
execute function public.woi_adopt_towns();

-- Start a campaign, or (with p_id) fix one that is waiting or was sent back.
create function public.start_cause_campaign(p_starter text, p_place text, p_title text, p_goal text, p_target integer,
                                            p_thing text, p_fixed text, p_hours integer default 2, p_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := public.woi_builder_member();
  s public.cause_starters;
  c public.cause_campaigns;
  v_place text := trim(coalesce(p_place, ''));
  v_title text := trim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_parent uuid;
begin
  select * into s from public.cause_starters where key = p_starter;
  if not found then raise exception 'Pick what you want to start.'; end if;
  if s.adults_only and public.woi_age_band(v_me) <> '18+' then raise exception 'This one is for people 18 and over. Pick another way to help.'; end if;
  if char_length(v_place) not between 2 and 60 or v_place !~ '^[[:alpha:][:space:].,''-]+$' then
    raise exception 'Name your town or city, letters only. No street addresses.';
  end if;
  if char_length(v_title) not between 5 and 120 then raise exception 'Give it a name, 5 to 120 letters.'; end if;
  if char_length(trim(coalesce(p_thing, ''))) not between 3 and 90 then raise exception 'Name the place in a few words.'; end if;
  if char_length(trim(coalesce(p_fixed, ''))) not between 3 and 120 then raise exception 'Say what done looks like in a few words.'; end if;
  if char_length(trim(coalesce(p_goal, ''))) not between 10 and 1500 then raise exception 'Say the goal in a sentence or two.'; end if;
  if p_target is null or p_target not between 1 and 100000 then raise exception 'Pick a goal between 1 and 100,000 %.', s.unit; end if;

  if p_id is not null then
    select * into c from public.cause_campaigns where id = p_id and owner_id = v_me and starter is not null for update;
    if not found then raise exception 'You can only change your own campaign.'; end if;
    if c.status not in ('review', 'declined') then raise exception 'It''s already live. Post an update instead.'; end if;
  end if;
  -- One at a time per member, so two taps don't make two campaigns or get past the limit.
  perform pg_advisory_xact_lock(hashtext('cause-start:' || v_me));
  if (select count(*) from public.cause_campaigns where owner_id = v_me and status in ('review', 'live') and id is distinct from p_id) >= 3 then
    raise exception 'You can run 3 campaigns at a time. Finish one first.';
  end if;
  if exists (select 1 from public.cause_campaigns where owner_id = v_me and starter = s.key and lower(place) = lower(v_place)
             and status in ('review', 'live') and id is distinct from p_id) then
    raise exception 'You already have this campaign in %.', v_place;
  end if;
  v_parent := public.woi_starter_parent(s.key);

  if p_id is null then
    insert into public.cause_campaigns (owner_id, parent_id, starter, cause, title, goal, action_label, unit, target, place,
                                        starts_on, status, how_to, safety_note)
    values (v_me, v_parent, s.key, s.cause, v_title, trim(p_goal), s.action_label, s.unit, p_target, v_place,
            public.woi_phoenix_today(), 'review', s.how_to, s.safety_note)
    returning * into c;
  else
    update public.cause_campaigns set parent_id = v_parent, starter = s.key, cause = s.cause, title = v_title, goal = trim(p_goal),
           action_label = s.action_label, unit = s.unit, target = p_target, place = v_place, how_to = s.how_to,
           safety_note = s.safety_note, status = 'review'
     where id = p_id returning * into c;
  end if;
  insert into public.cause_guides (campaign_id, thing, fixed, hours)
  values (c.id, trim(p_thing), trim(p_fixed), greatest(1, least(20, coalesce(p_hours, 2))))
  on conflict (campaign_id) do update set thing = excluded.thing, fixed = excluded.fixed, hours = excluded.hours;
  perform public.woi_notify_admins('causes', format('New campaign to check: %s', c.title), '/?founder=causes');
  return jsonb_build_object('id', c.id, 'status', c.status);
end $$;

-- The owner's own view: the campaign, their answers, ticked steps, who is in.
create function public.my_cause_guide(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid(); c public.cause_campaigns; g public.cause_guides;
begin
  select * into c from public.cause_campaigns where id = p_id and owner_id = v_me;
  if not found or not public.woi_feature_on('campaign_builder', v_me) then raise exception 'Only the person running this campaign can open its guide.'; end if;
  select * into g from public.cause_guides where campaign_id = c.id;
  if not found then raise exception 'This campaign has no guide.'; end if;
  return public.woi_cause_card(c, false) || jsonb_build_object(
    'thing', g.thing, 'fixed', g.fixed, 'hours', g.hours, 'done', g.done, 'started_at', g.created_at, 'review_note', c.review_note,
    'helpers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'avatar', p.avatar_url, 'job', j.job)
                 order by j.created_at) from public.cause_joins j join public.profiles p on p.id = j.user_id
                 where j.campaign_id = c.id and not p.is_banned), '[]'::jsonb));
end $$;

create function public.mark_cause_step(p_id uuid, p_step text, p_on boolean default true)
returns text[] language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_builder_member(); v_done text[];
begin
  if p_step is null or p_step !~ '^[a-z]{2,20}$' then raise exception 'unknown step'; end if;
  update public.cause_guides g set done = case when p_on then (array_remove(g.done, p_step) || p_step)[1:30] else array_remove(g.done, p_step) end
   where g.campaign_id = p_id and exists (select 1 from public.cause_campaigns c where c.id = p_id and c.owner_id = v_me)
  returning done into v_done;
  if not found then raise exception 'Only the person running this campaign can tick its steps.'; end if;
  return v_done;
end $$;

-- The next day people meet, shown on the campaign (the day only). Null clears it.
create function public.set_cause_day(p_id uuid, p_day date)
returns void language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_builder_member();
begin
  if p_day is not null and p_day not between public.woi_phoenix_today() and public.woi_phoenix_today() + 120 then
    raise exception 'Pick a day in the next four months.';
  end if;
  update public.cause_campaigns set event_on = p_day where id = p_id and owner_id = v_me and starter is not null and status in ('review', 'live');
  if not found then raise exception 'Only the person running this campaign can set its day.'; end if;
end $$;

-- "I'm in", with one of the three jobs or none. Again changes the job.
create function public.join_cause_campaign(p_id uuid, p_job integer default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_builder_member(); c public.cause_campaigns; v_new boolean;
begin
  select * into c from public.cause_campaigns where id = p_id and status = 'live';
  if not found then raise exception 'This campaign isn''t open right now.'; end if;
  if c.owner_id = v_me then raise exception 'This one is yours. You''re already in.'; end if;
  if p_job is not null and p_job not between 1 and 3 then raise exception 'Pick one of the three jobs.'; end if;
  if c.owner_id is not null and public.woi_is_blocked(c.owner_id, v_me) then raise exception 'You can''t join this campaign.'; end if;
  insert into public.cause_joins (campaign_id, user_id, job) values (c.id, v_me, p_job)
  on conflict (campaign_id, user_id) do update set job = excluded.job
  returning xmax = 0 into v_new;
  if v_new and c.owner_id is not null then
    -- One alert per person per campaign, even if they leave and come back.
    insert into public.notifications (user_id, actor_id, type, message, link)
    select c.owner_id, v_me, 'causes', format('%s is in for "%s". Say hello and give them a job.', coalesce(p.display_name, 'Someone'), c.title),
           '/?page=causes&run=' || c.id
      from public.profiles p where p.id = v_me
       and not exists (select 1 from public.notifications n where n.user_id = c.owner_id and n.actor_id = v_me and n.type = 'causes'
                       and n.link = '/?page=causes&run=' || c.id);
  end if;
  return public.cause_campaign_joined(c.id);
end $$;

create function public.leave_cause_campaign(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please log in first.'; end if;
  delete from public.cause_joins where campaign_id = p_id and user_id = auth.uid();
  return public.cause_campaign_joined(p_id);
end $$;

-- How many people are in (its towns included), and whether I am.
create function public.cause_campaign_joined(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'joined', (select count(distinct user_id) from public.cause_joins where campaign_id in (select public.woi_cause_tree(p_id))),
    'mine', (select jsonb_build_object('job', job) from public.cause_joins where campaign_id = p_id and user_id = auth.uid()));
$$;

-- The core campaigns with their towns. Staff see the drafts too, to look first.
create function public.core_campaigns()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if not public.woi_feature_on('cause_campaigns', v_me) or not public.woi_feature_on('campaign_builder', v_me) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(public.woi_cause_card(c, false) || public.cause_campaign_joined(c.id) || jsonb_build_object(
      'towns', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'place', f.place, 'target', f.target,
                 'event_on', case when f.event_on >= public.woi_phoenix_today() then f.event_on end,
                 'totals', public.woi_cause_totals(f.id) - 'example' - 'flagged') order by f.created_at desc)
                 from (select * from public.cause_campaigns x where x.parent_id = c.id and x.status = 'live'
                       order by x.created_at desc limit 24) f), '[]'::jsonb),
      'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'badge', g.badge, 'place', g.place, 'done', cardinality(gp.done)) order by gp.created_at desc)
                 from (select * from public.group_projects y where y.project = c.starter order by y.created_at desc limit 24) gp
                 join public.groups g on g.id = gp.group_id where not coalesce(g.is_seed, false)), '[]'::jsonb)) order by c.created_at, c.core_slug)
    from public.cause_campaigns c
    where c.core_slug is not null and (c.status in ('live', 'paused', 'done') or public.woi_is_admin_or_moderator(v_me))), '[]'::jsonb);
end $$;

-- The same review as before, with words that fit a campaign someone started
-- and a link straight to their guide.
create or replace function public.review_cause_campaign(p_id uuid, p_approve boolean, p_note text default null)
returns public.cause_campaigns language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_cause_staff(); c public.cause_campaigns;
begin
  select * into c from public.cause_campaigns where id = p_id for update;
  if not found or c.status <> 'review' then raise exception 'This campaign isn''t waiting for review.'; end if;
  if not p_approve and char_length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Tell them why, so they can fix it.';
  end if;
  update public.cause_campaigns set status = case when p_approve then 'live' else 'declined' end,
         review_note = left(p_note, 500), approved_by = case when p_approve then v_me end,
         approved_at = case when p_approve then now() end
   where id = p_id returning * into c;
  if c.owner_id is not null then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (c.owner_id, null, 'causes',
            case when p_approve then format('Your campaign "%s" is live. Go get people moving.', c.title)
                 else format('Your campaign "%s" needs a change: %s', c.title, left(p_note, 200)) end,
            '/?page=causes&' || case when c.starter is null then 'campaign=' else 'run=' end || c.id);
  end if;
  return c;
end $$;

-- A town joins a core campaign through the builder, which checks age and saves
-- the right safety words, never through a plain fork.
create function public.woi_core_no_plain_fork()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.cause_campaigns where id = new.parent_id and core_slug is not null) then
    raise exception 'Start this one from its own page, with "Start one in my town".';
  end if;
  return new;
end $$;
create trigger cause_campaigns_core_fork before insert on public.cause_campaigns
for each row when (new.parent_id is not null and new.starter is null) execute function public.woi_core_no_plain_fork();

revoke execute on function
  public.start_cause_campaign(text, text, text, text, integer, text, text, integer, uuid), public.my_cause_guide(uuid),
  public.mark_cause_step(uuid, text, boolean), public.set_cause_day(uuid, date),
  public.join_cause_campaign(uuid, integer), public.leave_cause_campaign(uuid)
from public, anon;
grant execute on function
  public.start_cause_campaign(text, text, text, text, integer, text, text, integer, uuid), public.my_cause_guide(uuid),
  public.mark_cause_step(uuid, text, boolean), public.set_cause_day(uuid, date),
  public.join_cause_campaign(uuid, integer), public.leave_cause_campaign(uuid)
to authenticated;
grant execute on function public.core_campaigns(), public.cause_campaign_joined(uuid) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Projects in a group. Leads choose the project and tick its stages.
-- -----------------------------------------------------------------------------
create function public.woi_project_lead(p_group uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := public.woi_builder_member();
begin
  if not public.woi_can_lead_group(p_group, v_me) then raise exception 'Only the people leading this club can change its project.'; end if;
  return v_me;
end $$;
revoke execute on function public.woi_project_lead(uuid) from public, anon, authenticated;

create function public.group_project(p_group uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_feature_on('campaign_builder', auth.uid()) then return null; end if;
  return (select jsonb_build_object('project', gp.project, 'done', gp.done, 'started_at', gp.created_at,
            'waiting', exists (select 1 from public.cause_campaigns c where c.id = gp.campaign_id and c.status = 'review'),
            'campaign', (select public.woi_cause_card(c, false) from public.cause_campaigns c where c.id = gp.campaign_id and c.status in ('live', 'paused', 'done')))
          from public.group_projects gp where gp.group_id = p_group);
end $$;

-- Take on a project, change it (which starts its guide again), or with null stop.
create function public.set_group_project(p_group uuid, p_project text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_project_lead(p_group);
begin
  if p_project is null then
    delete from public.group_projects where group_id = p_group;
    return null;
  end if;
  if p_project not in ('homes', 'garden', 'store') then raise exception 'Pick one of the three projects.'; end if;
  if p_project = 'homes' and public.woi_age_band(v_me) is distinct from '18+' then raise exception 'Micro homes are led by people 18 and over. Pick another project.'; end if;
  insert into public.group_projects (group_id, project, started_by) values (p_group, p_project, v_me)
  on conflict (group_id) do update set
    done = case when group_projects.project = excluded.project then group_projects.done else '{}' end,
    campaign_id = case when group_projects.project = excluded.project then group_projects.campaign_id end,
    project = excluded.project, updated_at = now();
  return public.group_project(p_group);
end $$;

create function public.mark_group_stage(p_group uuid, p_stage text, p_on boolean default true)
returns text[] language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_project_lead(p_group); v_done text[];
begin
  if p_stage is null or p_stage !~ '^[a-z]{2,20}$' then raise exception 'unknown stage'; end if;
  update public.group_projects g set updated_at = now(),
         done = case when p_on then (array_remove(g.done, p_stage) || p_stage)[1:20] else array_remove(g.done, p_stage) end
   where g.group_id = p_group returning done into v_done;
  if not found then raise exception 'Pick a project for this club first.'; end if;
  return v_done;
end $$;

-- A lead connects a campaign they started, so its page points to the club.
create function public.link_group_campaign(p_group uuid, p_campaign uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.woi_project_lead(p_group);
begin
  if p_campaign is not null and not exists (select 1 from public.cause_campaigns where id = p_campaign and owner_id = v_me and starter is not null and status in ('review', 'live')) then
    raise exception 'You can only connect a campaign you started.';
  end if;
  if exists (select 1 from public.group_projects where campaign_id = p_campaign and group_id <> p_group) then
    raise exception 'That campaign is already connected to another club.';
  end if;
  update public.group_projects set campaign_id = p_campaign, updated_at = now() where group_id = p_group;
  if not found then raise exception 'Pick a project for this club first.'; end if;
  return public.group_project(p_group);
end $$;

revoke execute on function public.set_group_project(uuid, text), public.mark_group_stage(uuid, text, boolean), public.link_group_campaign(uuid, uuid) from public, anon;
grant execute on function public.set_group_project(uuid, text), public.mark_group_stage(uuid, text, boolean), public.link_group_campaign(uuid, uuid) to authenticated;
grant execute on function public.group_project(uuid) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Badges. Only entries other people confirmed count, and a badge goes away
-- if those entries are removed. No coins, no money.
-- -----------------------------------------------------------------------------
insert into public.badge_catalog (key, name, family, description, how, tiers, unit, icon, tone, staff_only, sort) values
  ('food_and_homes', 'Food and homes', 'help', 'Worked to end hunger and houselessness, confirmed by people who saw it.', 'Log what you did on a campaign and have two people confirm it.', '[{"at":1,"label":"Bronze"},{"at":5,"label":"Silver"},{"at":20,"label":"Gold"}]', 'days', 'heart-handshake', 'volunteer', false, 92),
  ('campaign_lead', 'Campaign lead', 'help', 'Started a campaign and got other people moving.', 'Start a campaign where 5 other people do confirmed work.', '[{"at":5,"label":"Bronze"},{"at":25,"label":"Silver"},{"at":100,"label":"Gold"}]', 'people', 'flag', 'volunteer', false, 94)
on conflict (key) do nothing;

create function public.woi_refresh_cause_badges(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_tier smallint; v_old public.badge_awards; v_label text;
begin
  if not exists (select 1 from public.profiles where id = p_user) then return; end if;   -- their account is being deleted
  for r in
    select c.key, c.name, c.tiers, case c.key
        when 'food_and_homes' then (select count(distinct a.did_on)::integer from public.cause_actions a join public.cause_campaigns k on k.id = a.campaign_id
                                    where a.user_id = p_user and a.status = 'confirmed' and not a.is_simulated and k.starter is not null)
        else (select count(distinct a.user_id)::integer from public.cause_actions a join public.cause_campaigns k on k.id = a.campaign_id
              where k.owner_id = p_user and a.user_id <> p_user and a.status = 'confirmed' and not a.is_simulated and k.starter is not null) end as n
      from public.badge_catalog c where c.key in ('food_and_homes', 'campaign_lead') and c.active
  loop
    v_tier := public.woi_badge_tier(r.tiers, r.n);
    select * into v_old from public.badge_awards where user_id = p_user and badge_key = r.key;
    if v_tier = 0 then
      delete from public.badge_awards where user_id = p_user and badge_key = r.key and awarded_by is null;
      update public.profiles set showcase_badges = array_remove(showcase_badges, r.key) where id = p_user and r.key = any(showcase_badges);
      continue;
    end if;
    insert into public.badge_awards (user_id, badge_key, tier, progress) values (p_user, r.key, v_tier, r.n)
    on conflict (user_id, badge_key) do update set tier = excluded.tier, progress = excluded.progress,
      tier_at = case when badge_awards.tier <> excluded.tier then now() else badge_awards.tier_at end;
    if v_tier > coalesce(v_old.tier, 0) then
      v_label := public.woi_tier_label(r.tiers, v_tier);
      insert into public.notifications (user_id, actor_id, type, message, link)
      values (p_user, null, 'badge', 'You earned the ' || r.name || coalesce(' (' || v_label || ')', '') || ' badge.', '/?profile=' || p_user || '&tab=badges&badge=' || r.key);
    end if;
  end loop;
end $$;
revoke execute on function public.woi_refresh_cause_badges(uuid) from public, anon, authenticated;

create function public.woi_cause_badges_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare a public.cause_actions;
begin
  if tg_op = 'DELETE' then a := old; else a := new; end if;
  if a.is_simulated then return null; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return null; end if;
  if 'confirmed' in (a.status, case when tg_op = 'UPDATE' then old.status end) then
    perform public.woi_refresh_cause_badges(a.user_id);
    perform public.woi_refresh_cause_badges((select owner_id from public.cause_campaigns where id = a.campaign_id and starter is not null));
  end if;
  return null;
end $$;
create trigger cause_actions_badges after insert or update of status or delete on public.cause_actions
for each row execute function public.woi_cause_badges_after();

-- -----------------------------------------------------------------------------
-- 5. The three core campaigns. Drafts: an admin sets each one live in
-- Founder home > Causes. Real, not demo, and every count starts at zero.
-- -----------------------------------------------------------------------------
insert into public.cause_campaigns (id, agent_key, core_slug, starter, cause, title, goal, action_label, unit, target, how_to, safety_note)
select md5('core-campaign-' || v.slug)::uuid, s.agent_key, v.slug, s.key, s.cause, v.title, v.goal, s.action_label, s.unit, v.target, s.how_to, s.safety_note
from (values
  ('micro-homes', 'homes', 'Build a Micro-Home Village', 10000,
   'Small, warm rooms with doors that lock, around a shared kitchen and showers. Find the land, get the city''s yes, build one, then build the rest in teams. 10,000 hours of neighbors'' work gets us started.'),
  ('food-gardens', 'garden', 'Grow a Free Food Garden', 10000,
   'Turn empty lots into food anyone can pick up for free. Six beds and a tap are enough to start. Together we grow and share 10,000 pounds.'),
  ('free-groceries', 'store', 'Open a Free Grocery Store', 50000,
   'A store where people choose what they want and the price is zero. Start with one table, once a week. Together we share 50,000 meals.')
) v(slug, starter, title, target, goal) join public.cause_starters s on s.key = v.starter
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 6. The switch
-- -----------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('campaign_builder', 'End hunger and houselessness campaigns',
   'Three core campaigns with full guides (micro homes, food gardens, free groceries), "Start a campaign" in five questions, a 14-day guide, "I''m in", and the Project tab in clubs. Staff check each campaign first.', 'staff', 96)
on conflict (key) do nothing;

notify pgrst, 'reload schema';
