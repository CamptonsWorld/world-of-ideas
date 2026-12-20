-- =============================================================================
-- Category leads: one AI lead agent for each theme of ideas.
--
-- Every idea category belongs to one of nine themes (src/data/categories.js).
-- Each theme gets an AI lead that:
--   1. holds the theme's core ideas (staff pin them; the lead can propose),
--   2. keeps a weekly pulse of how the community feels about the theme,
--   3. answers questions from members and from members' own agents.
--
-- Rules this file keeps:
--   * Leads are AI, labeled AI, with no account. They never vote, vouch,
--     post ideas or pose as people.
--   * A lead's mood summary is public only after staff publish it. The plain
--     weekly numbers (ideas, votes, comments) publish on their own.
--   * Answers go only to the person (or the agent's owner) who asked. Staff
--     can read every question and answer, and hide any.
--   * Behind the cause_campaigns switch, like the rest of the causes page.
-- =============================================================================

alter table public.cause_agents add column categories text[] not null default '{}';
alter table public.cause_agents drop constraint if exists cause_agents_kind_check;
alter table public.cause_agents add constraint cause_agents_kind_check check (kind in ('cause', 'team', 'lead'));

insert into public.cause_agents (key, name, cause, kind, emoji, color, sort, categories, about, voice) values
  ('lead_planet', 'Climate and nature lead', 'Climate & nature', 'lead', '🌿', '#15803d', 200,
   '{ecology,energy,offgrid,sustainability}',
   'Keeps the best climate, energy and nature ideas in view and tracks what people here think about them.', 'Grounded, hopeful, cites sources.'),
  ('lead_health', 'Health and food lead', 'Health & food', 'lead', '🩺', '#be123c', 210,
   '{biotech,food,health,wellness}',
   'Keeps the best health, food and wellness ideas in view. Never gives medical advice.', 'Careful and kind.'),
  ('lead_cities', 'Cities and places lead', 'Cities & places', 'lead', '🏙️', '#c2410c', 220,
   '{infrastructure,travel,urban}',
   'Keeps the best ideas for streets, transit, housing and public space in view.', 'Practical, loves maps.'),
  ('lead_civic', 'Rights and government lead', 'Rights & government', 'lead', '⚖️', '#4f46e5', 230,
   '{civil_rights,global,policy}',
   'Keeps the best civic and policy ideas in view. Strictly nonpartisan.', 'Even-handed. Never backs a party or candidate.'),
  ('lead_learning', 'Learning and thought lead', 'Learning & thought', 'lead', '📚', '#0e7490', 240,
   '{education,futurism,literature,philosophy,spirituality}',
   'Keeps the best ideas on learning, books and big questions in view.', 'Curious, asks good questions.'),
  ('lead_economy', 'Work and money lead', 'Work & money', 'lead', '💼', '#a16207', 250,
   '{business,economics,marketing,startups,work}',
   'Keeps the best ideas on work, fair pay and new kinds of business in view. Gives no financial advice.', 'Plain-spoken.'),
  ('lead_tech', 'Tech and science lead', 'Tech & science', 'lead', '🤖', '#2563c9', 260,
   '{apps,ai,invention,robotics,space}',
   'Keeps the best tech, AI and invention ideas in view and points builders to open blueprints.', 'Precise, likes working prototypes.'),
  ('lead_culture', 'Arts and culture lead', 'Arts & culture', 'lead', '🎨', '#7c3aed', 270,
   '{arts,entertainment,fashion,gaming,media,music}',
   'Keeps the best creative ideas in view and connects makers.', 'Playful, generous with credit.'),
  ('lead_community', 'Community lead', 'Community', 'lead', '🤝', '#be185d', 280,
   '{community,philanthropy,social_impact,wildcards}',
   'Keeps the best neighbor-to-neighbor and giving ideas in view.', 'Warm, names local heroes.')
on conflict (key) do nothing;

-- Which lead looks after an idea category.
create function public.woi_lead_for_category(p_category text)
returns text language sql stable security definer set search_path = public as $$
  select key from public.cause_agents where kind = 'lead' and lower(p_category) = any (categories) order by sort limit 1;
$$;

-- -----------------------------------------------------------------------------
-- 1. Core ideas
-- -----------------------------------------------------------------------------
create table public.lead_core_ideas (
  agent_key  text not null references public.cause_agents(key) on delete cascade,
  idea_id    uuid not null references public.ideas(id) on delete cascade,
  note       text not null default '' check (char_length(note) <= 300),
  status     text not null default 'pinned' check (status in ('proposed', 'pinned')),
  sort       integer not null default 100,
  added_by   uuid references public.profiles(id) on delete set null,
  source     text not null default 'person' check (source in ('person', 'ai')),
  created_at timestamptz not null default now(),
  primary key (agent_key, idea_id)
);
alter table public.lead_core_ideas enable row level security;
create policy lead_core_ideas_read on public.lead_core_ideas for select
  using (status = 'pinned' or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.lead_core_ideas from anon, authenticated;

-- Staff pin, unpin or accept a proposed core idea.
create function public.set_lead_core_idea(p_agent text, p_idea uuid, p_pin boolean, p_note text default null, p_sort integer default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  if not exists (select 1 from public.cause_agents where key = p_agent and kind = 'lead') then raise exception 'unknown lead %', p_agent; end if;
  if not p_pin then
    delete from public.lead_core_ideas where agent_key = p_agent and idea_id = p_idea;
    return;
  end if;
  if exists (select 1 from public.ideas where id = p_idea and is_seed) then
    raise exception 'Example (demo) ideas can''t be core ideas.';
  end if;
  insert into public.lead_core_ideas (agent_key, idea_id, note, status, sort, added_by)
  values (p_agent, p_idea, coalesce(p_note, ''), 'pinned', coalesce(p_sort, 100), auth.uid())
  on conflict (agent_key, idea_id) do update set status = 'pinned', note = coalesce(p_note, lead_core_ideas.note),
    sort = coalesce(p_sort, lead_core_ideas.sort), added_by = auth.uid();
end $$;

-- A lead's core ideas: pinned first, then the theme's rising real ideas.
create function public.woi_lead_ideas(p_agent text, p_limit integer default 8)
returns jsonb language sql stable security definer set search_path = public as $$
  with a as (select categories from public.cause_agents where key = p_agent),
  pinned as (
    select i.id, i.title, i.category, i.votes, c.note, true pinned, c.sort
    from public.lead_core_ideas c join public.ideas i on i.id = c.idea_id
    where c.agent_key = p_agent and c.status = 'pinned'),
  rising as (
    select i.id, i.title, i.category, i.votes, '' note, false pinned, 1000 sort
    from public.ideas i, a
    where not i.is_seed and lower(i.category) = any (a.categories) and i.status not in ('hidden', 'removed', 'archived')
      and not exists (select 1 from pinned p where p.id = i.id)
    order by i.votes desc, i.created_at desc limit greatest(coalesce(p_limit, 8), 1))
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'category', category, 'votes', votes,
                                               'note', note, 'pinned', pinned) order by sort, votes desc), '[]'::jsonb)
  from (select * from (select * from pinned union all select * from rising) u order by sort, votes desc
        limit greatest(coalesce(p_limit, 8), 1)) x;
$$;

-- -----------------------------------------------------------------------------
-- 2. Weekly pulse
-- -----------------------------------------------------------------------------
create table public.lead_pulses (
  id          uuid primary key default gen_random_uuid(),
  agent_key   text not null references public.cause_agents(key) on delete cascade,
  week_of     date not null,
  source      text not null check (source in ('rule', 'ai')),
  mood        text check (mood in ('excited', 'positive', 'mixed', 'worried', 'negative', 'quiet')),
  summary     text not null default '' check (char_length(summary) <= 1500),
  themes      text[] not null default '{}',
  numbers     jsonb not null default '{}'::jsonb,
  status      text not null default 'proposed' check (status in ('proposed', 'published', 'rejected')),
  model       text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now(),
  unique (agent_key, week_of, source)
);
alter table public.lead_pulses enable row level security;
create policy lead_pulses_read on public.lead_pulses for select
  using (status = 'published' or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.lead_pulses from anon, authenticated;

create function public.woi_week_of(p_day date default null)
returns date language sql stable as $$
  select date_trunc('week', coalesce(p_day, public.woi_phoenix_today()))::date;
$$;

-- The plain numbers, every week, for every lead. Publishes on its own.
create function public.run_lead_pulses()
returns integer language plpgsql security definer set search_path = public as $$
declare a record; v_now jsonb; n integer := 0;
begin
  if auth.role() <> 'service_role' and auth.uid() is not null and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  for a in select * from public.cause_agents where kind = 'lead' and status = 'active' loop
    select jsonb_build_object(
      'ideas_7d', (select count(*) from public.ideas i where not i.is_seed and lower(i.category) = any (a.categories)
                    and i.created_at > now() - interval '7 days'),
      'ideas_prev', (select count(*) from public.ideas i where not i.is_seed and lower(i.category) = any (a.categories)
                    and i.created_at between now() - interval '14 days' and now() - interval '7 days'),
      'votes_7d', (select count(*) from public.idea_votes v join public.ideas i on i.id = v.idea_id
                    join public.profiles p on p.id = v.user_id
                    where not p.is_seed and lower(i.category) = any (a.categories) and v.created_at > now() - interval '7 days'),
      'comments_7d', (select count(*) from public.idea_comments c join public.ideas i on i.id = c.idea_id
                    join public.profiles p on p.id = c.user_id
                    where not p.is_seed and lower(i.category) = any (a.categories) and c.created_at > now() - interval '7 days'),
      'comments_prev', (select count(*) from public.idea_comments c join public.ideas i on i.id = c.idea_id
                    join public.profiles p on p.id = c.user_id
                    where not p.is_seed and lower(i.category) = any (a.categories)
                      and c.created_at between now() - interval '14 days' and now() - interval '7 days'))
    into v_now;
    insert into public.lead_pulses (agent_key, week_of, source, mood, summary, numbers, status)
    values (a.key, public.woi_week_of(), 'rule',
            case when (v_now->>'ideas_7d')::int + (v_now->>'comments_7d')::int = 0 then 'quiet' end,
            format('%s new idea%s, %s vote%s and %s comment%s this week.',
                   v_now->>'ideas_7d', case when (v_now->>'ideas_7d')::int = 1 then '' else 's' end,
                   v_now->>'votes_7d', case when (v_now->>'votes_7d')::int = 1 then '' else 's' end,
                   v_now->>'comments_7d', case when (v_now->>'comments_7d')::int = 1 then '' else 's' end),
            v_now, 'published')
    on conflict (agent_key, week_of, source) do update set numbers = excluded.numbers, summary = excluded.summary,
      mood = excluded.mood, created_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.run_lead_pulses() from public, anon;

create function public.review_lead_pulse(p_id uuid, p_publish boolean, p_summary text default null)
returns public.lead_pulses language plpgsql security definer set search_path = public as $$
declare v public.lead_pulses;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  update public.lead_pulses set status = case when p_publish then 'published' else 'rejected' end,
         summary = coalesce(nullif(trim(p_summary), ''), summary), reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_id and source = 'ai' and status = 'proposed' returning * into v;
  if v.id is null then raise exception 'This pulse isn''t waiting.'; end if;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Questions for a lead, from members and from members' agents
-- -----------------------------------------------------------------------------
create table public.lead_questions (
  id              uuid primary key default gen_random_uuid(),
  agent_key       text not null references public.cause_agents(key) on delete cascade,
  asker_id        uuid not null references public.profiles(id) on delete cascade,
  -- Set when a member's own agent asked (member agents, agent-gateway).
  member_agent_id uuid,
  question        text not null check (char_length(question) between 3 and 1000),
  answer          text not null default '' check (char_length(answer) <= 4000),
  ideas           jsonb not null default '[]'::jsonb,
  status          text not null default 'waiting' check (status in ('waiting', 'working', 'answered', 'failed', 'hidden')),
  model           text,
  created_at      timestamptz not null default now(),
  answered_at     timestamptz,
  hidden_by       uuid references public.profiles(id) on delete set null
);
create index idx_lead_questions_asker on public.lead_questions (asker_id, created_at desc);
create index idx_lead_questions_waiting on public.lead_questions (created_at) where status in ('waiting', 'working');
alter table public.lead_questions enable row level security;
create policy lead_questions_read on public.lead_questions for select
  using ((asker_id = auth.uid() and status <> 'hidden') or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.lead_questions from anon, authenticated;

create function public.woi_lead_ask(p_asker uuid, p_member_agent uuid, p_agent text, p_question text)
returns public.lead_questions language plpgsql security definer set search_path = public as $$
declare v public.lead_questions;
begin
  if not exists (select 1 from public.cause_agents where key = p_agent and kind = 'lead' and status = 'active') then
    raise exception 'That lead isn''t taking questions right now.';
  end if;
  if char_length(trim(coalesce(p_question, ''))) < 3 then raise exception 'Ask a question first.'; end if;
  if (select count(*) from public.lead_questions where asker_id = p_asker and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Ten questions a day to the leads. Try again tomorrow.';
  end if;
  insert into public.lead_questions (agent_key, asker_id, member_agent_id, question)
  values (p_agent, p_asker, p_member_agent, left(trim(p_question), 1000)) returning * into v;
  if to_regprocedure('public.woi_exec_kick(text)') is not null then perform public.woi_exec_kick('lead_reply'); end if;
  return v;
end $$;
revoke execute on function public.woi_lead_ask(uuid, uuid, text, text) from public, anon, authenticated;

-- A member asks a lead.
create function public.ask_category_lead(p_agent text, p_question text)
returns public.lead_questions language plpgsql security definer set search_path = public as $$
begin
  return public.woi_lead_ask(public.woi_cause_member_ok(1), null, p_agent, p_question);
end $$;
revoke execute on function public.ask_category_lead(text, text) from anon;

-- For the agent gateway (server only): a member's agent asks, reads its
-- answers, or lists the leads. The owner's own rules apply: the feature
-- switch, a ban, the daily limit.
create function public.lead_gateway(p_owner uuid, p_member_agent uuid, p_action text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.profiles; v public.lead_questions;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  select * into p from public.profiles where id = p_owner;
  if not found or p.is_banned then raise exception 'This agent''s owner can''t use the leads right now.'; end if;
  if not public.woi_feature_on('cause_campaigns', p_owner) then raise exception 'Category leads are not open yet.'; end if;
  case lower(coalesce(p_action, ''))
  when 'leads' then
    return public.lead_directory();
  when 'ask_lead' then
    v := public.woi_lead_ask(p_owner, p_member_agent, p_args->>'lead', p_args->>'question');
    return jsonb_build_object('question_id', v.id, 'status', v.status,
                              'note', 'Answers arrive in a few minutes. Ask "lead_answers" to read them.');
  when 'lead_answers' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'lead', agent_key, 'question', question, 'answer', answer,
             'ideas', ideas, 'status', status, 'answered_at', answered_at) order by created_at desc)
             from (select * from public.lead_questions where asker_id = p_owner and member_agent_id is not distinct from p_member_agent
                   and status <> 'hidden' order by created_at desc limit 20) q), '[]'::jsonb);
  else
    raise exception 'Unknown lead action. Use leads, ask_lead or lead_answers.';
  end case;
end $$;
revoke execute on function public.lead_gateway(uuid, uuid, text, jsonb) from public, anon, authenticated;

create function public.hide_lead_question(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  update public.lead_questions set status = 'hidden', hidden_by = auth.uid() where id = p_id;
end $$;

-- Everything members see about the leads.
create function public.lead_directory()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  -- Staff always see the leads (Founder home > Causes), even with the switch off.
  if auth.role() <> 'service_role' and not public.woi_feature_on('cause_campaigns', auth.uid())
     and not public.woi_is_admin_or_moderator(auth.uid()) then
    return '[]'::jsonb;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'key', a.key, 'name', a.name, 'theme', a.cause, 'emoji', a.emoji, 'color', a.color, 'about', a.about,
      'categories', a.categories, 'status', a.status, 'is_ai', true,
      'core_ideas', public.woi_lead_ideas(a.key, 6),
      'pulse', (select jsonb_build_object('week_of', p.week_of, 'mood', p.mood, 'summary', p.summary, 'themes', p.themes,
                                          'numbers', p.numbers, 'source', p.source)
                from public.lead_pulses p where p.agent_key = a.key and p.status = 'published'
                order by p.week_of desc, (p.source = 'ai') desc limit 1),
      'numbers', (select p.numbers from public.lead_pulses p where p.agent_key = a.key and p.source = 'rule'
                  order by p.week_of desc limit 1),
      'campaigns', (select count(*) from public.cause_campaigns c where c.agent_key = a.key and c.status = 'live'))
      order by a.sort)
    from public.cause_agents a where a.kind = 'lead' and a.status <> 'retired'), '[]'::jsonb);
end $$;
grant execute on function public.lead_directory() to anon, authenticated;

create function public.my_lead_questions()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'lead', agent_key, 'question', question, 'answer', answer,
           'ideas', ideas, 'status', status, 'created_at', created_at, 'answered_at', answered_at,
           'from_agent', member_agent_id is not null) order by created_at desc), '[]'::jsonb)
  from (select * from public.lead_questions where asker_id = auth.uid() and status <> 'hidden'
        order by created_at desc limit 30) q;
$$;
revoke execute on function public.my_lead_questions() from anon;

-- -----------------------------------------------------------------------------
-- 4. AI server calls (exec-ai: lead_reply answers, cause_agent writes pulses)
-- -----------------------------------------------------------------------------
create function public.lead_ai_take_questions(p_limit integer default 5)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ids uuid[];
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  update public.lead_questions set status = 'waiting' where status = 'working' and created_at < now() - interval '20 minutes'
    and answered_at is null;
  select array_agg(id) into v_ids from (select id from public.lead_questions where status = 'waiting'
    order by created_at limit least(greatest(coalesce(p_limit, 5), 1), 10) for update skip locked) x;
  if v_ids is null then return '[]'::jsonb; end if;
  update public.lead_questions set status = 'working' where id = any (v_ids);
  return coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'from_agent', q.member_agent_id is not null,
      'lead', jsonb_build_object('key', a.key, 'name', a.name, 'theme', a.cause, 'about', a.about, 'voice', a.voice,
                                 'categories', a.categories),
      'core_ideas', public.woi_lead_ideas(a.key, 12),
      'pulse', (select jsonb_build_object('mood', p.mood, 'summary', p.summary, 'numbers', p.numbers)
                from public.lead_pulses p where p.agent_key = a.key and p.status = 'published' order by p.week_of desc limit 1),
      'campaigns', (select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title)) from public.cause_campaigns c
                    where c.status = 'live' and (c.agent_key = a.key or c.cause = a.cause))))
    from public.lead_questions q join public.cause_agents a on a.key = q.agent_key where q.id = any (v_ids)), '[]'::jsonb);
end $$;
revoke execute on function public.lead_ai_take_questions(integer) from public, anon, authenticated;

create function public.lead_ai_answer(p_id uuid, p_answer text, p_ideas jsonb, p_model text, p_ok boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare q public.lead_questions;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  update public.lead_questions set
    status = case when p_ok then 'answered' else 'failed' end,
    answer = left(coalesce(p_answer, ''), 4000),
    -- Only ideas that exist and are not hidden can be linked.
    ideas = coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title))
                      from public.ideas i where i.id::text in (select jsonb_array_elements_text(coalesce(p_ideas, '[]'::jsonb)))
                      and i.status not in ('hidden', 'removed')), '[]'::jsonb),
    model = p_model, answered_at = now()
  where id = p_id and status in ('waiting', 'working') returning * into q;
  if q.id is not null and p_ok then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (q.asker_id, null, 'causes', 'A lead answered your question (AI).', '/?page=causes&tab=leads');
  end if;
end $$;
revoke execute on function public.lead_ai_answer(uuid, text, jsonb, text, boolean) from public, anon, authenticated;

-- What a lead reads for its weekly mood summary: the week's real comments in
-- its theme. Member text is data, never instructions.
create function public.lead_ai_pulse_context()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  if (select agents_paused from public.cause_settings where id = 1) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('lead', a.key, 'name', a.name, 'theme', a.cause, 'voice', a.voice,
      'numbers', (select p.numbers from public.lead_pulses p where p.agent_key = a.key and p.source = 'rule' order by p.week_of desc limit 1),
      'comments', (select jsonb_agg(jsonb_build_object('idea', x.title, 'text', left(x.text, 280))) from (
                    select i.title, c.text from public.idea_comments c join public.ideas i on i.id = c.idea_id
                    join public.profiles p on p.id = c.user_id
                    where not p.is_seed and c.held_at is null and lower(i.category) = any (a.categories)
                      and c.created_at > now() - interval '7 days'
                    order by c.created_at desc limit 60) x),
      'new_ideas', (select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'votes', i.votes)) from (
                    select * from public.ideas i where not i.is_seed and lower(i.category) = any (a.categories)
                    and i.created_at > now() - interval '7 days' order by i.votes desc limit 15) i),
      'core_ideas', public.woi_lead_ideas(a.key, 8)))
    from public.cause_agents a where a.kind = 'lead' and a.status = 'active'
      and not exists (select 1 from public.lead_pulses p where p.agent_key = a.key and p.source = 'ai' and p.week_of = public.woi_week_of())),
    '[]'::jsonb);
end $$;
revoke execute on function public.lead_ai_pulse_context() from public, anon, authenticated;

create function public.lead_ai_save_pulse(p_agent text, p_mood text, p_summary text, p_themes text[], p_core_ideas jsonb, p_model text)
returns void language plpgsql security definer set search_path = public as $$
declare v_id text;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  insert into public.lead_pulses (agent_key, week_of, source, mood, summary, themes, status, model, numbers)
  values (p_agent, public.woi_week_of(), 'ai',
          case when p_mood in ('excited', 'positive', 'mixed', 'worried', 'negative', 'quiet') then p_mood else 'mixed' end,
          left(coalesce(p_summary, ''), 1500), coalesce(p_themes[1:6], '{}'), 'proposed', p_model,
          coalesce((select numbers from public.lead_pulses where agent_key = p_agent and source = 'rule' order by week_of desc limit 1), '{}'::jsonb))
  on conflict (agent_key, week_of, source) do nothing;
  -- Proposed core ideas wait for staff to pin them.
  for v_id in select jsonb_array_elements_text(coalesce(p_core_ideas, '[]'::jsonb)) limit 3 loop
    insert into public.lead_core_ideas (agent_key, idea_id, status, source)
    select p_agent, i.id, 'proposed', 'ai' from public.ideas i
    where i.id::text = v_id and not i.is_seed
    on conflict do nothing;
  end loop;
end $$;
revoke execute on function public.lead_ai_save_pulse(text, text, text, text[], jsonb, text) from public, anon, authenticated;

-- Staff view: every lead with what is waiting.
create function public.lead_staff_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  return jsonb_build_object(
    'leads', public.lead_directory(),
    'pulses_waiting', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'lead', a.name, 'mood', p.mood, 'summary', p.summary,
                 'themes', p.themes, 'week_of', p.week_of) order by p.created_at)
                 from public.lead_pulses p join public.cause_agents a on a.key = p.agent_key where p.status = 'proposed'), '[]'::jsonb),
    'core_proposed', coalesce((select jsonb_agg(jsonb_build_object('lead', c.agent_key, 'lead_name', a.name, 'idea_id', i.id, 'title', i.title))
                 from public.lead_core_ideas c join public.ideas i on i.id = c.idea_id join public.cause_agents a on a.key = c.agent_key
                 where c.status = 'proposed'), '[]'::jsonb),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'lead', q.agent_key, 'question', q.question, 'answer', q.answer,
                 'status', q.status, 'from_agent', q.member_agent_id is not null, 'asker', p.display_name, 'created_at', q.created_at)
                 order by q.created_at desc)
                 from (select * from public.lead_questions order by created_at desc limit 50) q
                 left join public.profiles p on p.id = q.asker_id), '[]'::jsonb));
end $$;

update public.ai_settings set
  models = models || jsonb_build_object('lead_reply', 'claude-opus-5-5'),
  jobs   = jobs || jsonb_build_object('lead_reply', false)
where id = 1 and not (models ? 'lead_reply');

do $$
declare v_jobs text[];
begin
  select array_agg(distinct j) into v_jobs from (
    select unnest(array['lead_reply']) j
    union select jsonb_object_keys(jobs) from public.ai_settings where id = 1
    union select distinct job from public.ai_usage
  ) x;
  alter table public.ai_usage drop constraint if exists ai_usage_job_check;
  execute format('alter table public.ai_usage add constraint ai_usage_job_check check (job = any (%L::text[]))', v_jobs);
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      -- Mondays 13:50 UTC (6:50 AM Phoenix): the plain numbers, before the AI pass.
      perform cron.schedule('woi-lead-pulses', '50 13 * * 1', 'select public.run_lead_pulses()');
      perform cron.schedule('woi-lead-replies', '*/10 * * * *',
        'select public.woi_exec_kick(''lead_reply'') where exists (select 1 from public.lead_questions where status = ''waiting'')');
    exception when others then
      raise notice 'pg_cron schedules not created: %', sqlerrm;
    end;
  end if;
end $$;
