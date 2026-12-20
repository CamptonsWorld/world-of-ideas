-- Moderation covers every kind of post.
--
-- Until now the list of things moderators can act on was written out by hand in
-- woi_safety_target_table() and woi_report_target(): 12 kinds of post. Newer
-- features (wiki edits, polls, Agenda nominations, policy drafts) run the safety
-- check, but their flags showed up blank in the Safety Queue and "Remove" failed
-- with "unknown content type". And each new feature would have had to rewrite
-- those functions, wiping out the last feature's additions.
--
-- Now there is one registry table, moderation_targets. A feature adds a row (and,
-- if deleting the row is wrong for it, a small remover function), and the queue,
-- the previews, Remove and the report notices all work. supabase/tests/
-- moderation_targets.test.mjs fails if a kind of post runs the safety check but
-- isn't registered.

-- =============================================================================
-- 1. The registry
-- =============================================================================
create table public.moderation_targets (
  target_type     text primary key check (target_type ~ '^[a-z][a-z0-9_]{1,40}$'),
  tbl             text not null check (tbl ~ '^[a-z][a-z0-9_]{1,62}$'),
  author_col      text not null check (author_col ~ '^[a-z][a-z0-9_]{1,62}$'),
  holdable        boolean not null default false,  -- the table has held_at / held_reason
  noun            text not null check (length(noun) between 2 and 40),
  title_col       text check (title_col ~ '^[a-z][a-z0-9_]{1,62}$'),
  body_col        text check (body_col ~ '^[a-z][a-z0-9_]{1,62}$'),
  -- null: Remove deletes the row. Otherwise a function (p_id uuid, p_note text)
  -- that takes it down the right way (archive, revert, refund...).
  remove_fn       text check (remove_fn ~ '^public\.woi_mod_remove_[a-z0-9_]{2,40}$'),
  -- Member reports show in the Safety Queue. Missions and roles keep their own
  -- review screens (they pause after reports), so they say false.
  in_safety_queue boolean not null default true,
  created_at      timestamptz not null default now()
);
alter table public.moderation_targets enable row level security;
create policy moderation_targets_read on public.moderation_targets for select using (true);
revoke insert, update, delete on public.moderation_targets from anon, authenticated;
grant select on public.moderation_targets to anon, authenticated;
grant all on public.moderation_targets to service_role;

insert into public.moderation_targets (target_type, tbl, author_col, holdable, noun, title_col, body_col, remove_fn, in_safety_queue) values
  -- The original 12 (their previews keep the hand-written queries in woi_report_target).
  ('idea',               'ideas',               'author_id', false, 'idea',         'title', 'description', null, true),
  ('idea_comment',       'idea_comments',       'user_id',   true,  'comment',      null,    'text',        null, true),
  ('discussion',         'discussions',         'author_id', true,  'discussion',   'title', 'body',        null, true),
  ('discussion_comment', 'discussion_comments', 'user_id',   true,  'comment',      null,    'content',     null, true),
  ('guide',              'guides',              'author_id', false, 'guide',        'title', 'snippet',     null, true),
  ('guide_comment',      'guide_comments',      'user_id',   true,  'comment',      null,    'text',        null, true),
  ('group',              'groups',              'leader_id', false, 'club',         'name',  'description', null, true),
  ('group_post',         'group_posts',         'author_id', true,  'club post',    'title', 'body',        null, true),
  ('group_chat_message', 'group_chat_messages', 'user_id',   true,  'chat message', null,    'text',        null, true),
  ('chat_message',       'chat_messages',       'user_id',   true,  'chat message', null,    'text',        null, true),
  ('message',            'messages',            'from_id',   true,  'message',      null,    'text',        null, true),
  ('profile',            'profiles',            'id',        false, 'profile',      'display_name', 'bio',  null, true),
  -- The Commons (20261231500000_commons.sql)
  ('wiki_page',          'wiki_pages',          'created_by',   false, 'wiki page',         'title', 'summary', 'public.woi_mod_remove_wiki_page',     true),
  ('wiki_revision',      'wiki_revisions',      'author_id',    false, 'wiki edit',         'title', 'body',    'public.woi_mod_remove_wiki_revision', true),
  ('poll',               'board_polls',         'created_by',   false, 'poll',              'title', 'body',    'public.woi_mod_remove_poll',          true),
  ('agenda_item',        'agenda_items',        'nominated_by', false, 'Agenda nomination', null,    'why',     'public.woi_mod_remove_agenda_item',   true),
  ('policy_draft',       'policy_drafts',       'author_id',    false, 'policy draft',      'title', 'summary', 'public.woi_mod_remove_policy_draft',  true),
  -- Missions and roles: previews for the Founder inbox; Remove goes through their own review.
  ('mission',            'missions',            'creator_id',   false, 'mission',           'title', 'description', 'public.woi_mod_remove_mission', false),
  ('role',               'roles',               'poster_id',    false, 'role',              'title', 'description', 'public.woi_mod_remove_role',    false);

-- Member agents (20261231955000_agent_network.sql) can land before or after this
-- file: registered here when their table is already there; otherwise the agents
-- migration adds the same row when it runs.
insert into public.moderation_targets (target_type, tbl, author_col, holdable, noun, title_col, body_col, remove_fn, in_safety_queue)
select 'agent', 'agents', 'owner_id', false, 'agent', 'name', 'purpose', 'public.woi_mod_remove_agent', true
where to_regclass('public.agents') is not null
on conflict (target_type) do nothing;

-- =============================================================================
-- 2. Removers for things a plain delete would break
-- =============================================================================
create function public.woi_mod_note(p_note text)
returns text language sql immutable as $$
  select coalesce(nullif(left(btrim(coalesce(p_note, '')), 500), ''), 'Removed by a moderator for breaking the community rules.')
$$;

-- A wiki page is archived, not deleted: its history stays for the record.
create function public.woi_mod_remove_wiki_page(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.wiki_pages set status = 'archived', updated_at = now() where id = p_id;
end $$;

-- A wiki edit is rejected. If it is what the page shows now, the page goes back
-- to the last approved edit before it (or is archived if there is none).
create function public.woi_mod_remove_wiki_revision(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.wiki_revisions; prev public.wiki_revisions;
begin
  select * into r from public.wiki_revisions where id = p_id for update;
  if r.id is null then return; end if;
  update public.wiki_revisions
  set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = public.woi_mod_note(p_note)
  where id = p_id;
  if exists (select 1 from public.wiki_pages where id = r.page_id and current_revision_id = p_id) then
    select * into prev from public.wiki_revisions
    where page_id = r.page_id and status = 'approved' and id <> p_id
    order by created_at desc limit 1;
    if prev.id is null then
      update public.wiki_pages set status = 'archived', updated_at = now() where id = r.page_id;
    else
      update public.wiki_pages set
        title = prev.title, summary = prev.summary, body = prev.body,
        current_revision_id = prev.id, last_editor = prev.author_id, ai_assisted = prev.ai_assisted, updated_at = now()
      where id = r.page_id;
    end if;
  end if;
end $$;

-- A poll is declined, so its votes and the record of it stay.
create function public.woi_mod_remove_poll(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.board_polls
  set status = 'declined', decline_reason = public.woi_mod_note(p_note), decided_by = auth.uid()
  where id = p_id;
end $$;

-- An Agenda nomination is closed with a note; endorsements stay counted.
create function public.woi_mod_remove_agenda_item(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.agenda_items
  set stage = 'closed', stage_note = public.woi_mod_note(p_note), stage_changed_at = now()
  where id = p_id;
end $$;

-- A policy draft is archived; signatures stay on record.
create function public.woi_mod_remove_policy_draft(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.policy_drafts
  set status = 'archived', staff_note = public.woi_mod_note(p_note), updated_at = now()
  where id = p_id;
end $$;

-- Missions and roles: their own review takes them down, refunds any escrowed
-- coin bounty and tells the poster why.
create function public.woi_mod_remove_mission(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.missions where id = p_id and status <> 'removed') then
    perform public.review_mission(p_id, false, public.woi_mod_note(p_note));
  end if;
end $$;

create function public.woi_mod_remove_role(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.roles where id = p_id and status <> 'removed') then
    perform public.review_role(p_id, false, public.woi_mod_note(p_note));
  end if;
end $$;

-- An agent is suspended, not deleted: its owner sees why on the Agents page and
-- can appeal. Dynamic so this file doesn't need the agents table to exist yet.
create function public.woi_mod_remove_agent(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if to_regclass('public.agents') is null then return; end if;
  execute 'update public.agents set status = ''suspended'', suspended_reason = left($2, 300), suspended_by = auth.uid(), updated_at = now() where id = $1'
    using p_id, public.woi_mod_note(p_note);
end $$;

-- One way to take anything down. Only moderate_content (moderators) calls it.
create function public.woi_moderation_remove(p_type text, p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare t public.moderation_targets;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: moderators only'; end if;
  select * into t from public.moderation_targets where target_type = p_type;
  if t.target_type is null then raise exception 'unknown content type %', p_type; end if;
  if t.remove_fn is null then
    execute format('delete from public.%I where id = $1', t.tbl) using p_id;
  else
    execute format('select %s($1, $2)', t.remove_fn) using p_id, p_note;
  end if;
end $$;

-- =============================================================================
-- 3. The shared lookups read the registry
-- =============================================================================
create or replace function public.woi_safety_target_table(p_type text)
returns table (tbl text, author_col text, holdable boolean, noun text)
language sql stable security definer set search_path = public as $$
  select t.tbl, t.author_col, t.holdable, t.noun from public.moderation_targets t where t.target_type = p_type;
$$;

-- The moderation queue's view of a reported or flagged thing. The original 12
-- keep their hand-written queries; anything else registered is read generically.
create or replace function public.woi_report_target(p_type text, p_id text)
returns table (author_id uuid, author_name text, preview text, snapshot jsonb)
language plpgsql stable security definer set search_path = public as $$
declare v_uuid uuid; t public.moderation_targets; v_title text; v_body text;
begin
  begin v_uuid := p_id::uuid; exception when others then return; end;
  case p_type
    when 'idea' then return query
      select i.author_id, i.author_name, coalesce(i.title, '') || coalesce(': ' || left(i.description, 200), ''), to_jsonb(i) - 'idea_data'
      from ideas i where i.id = v_uuid;
    when 'idea_comment' then return query
      select c.user_id, c.author, left(c.text, 300), to_jsonb(c) from idea_comments c where c.id = v_uuid;
    when 'discussion' then return query
      select d.author_id, d.author, coalesce(d.title, '') || coalesce(': ' || left(d.body, 200), ''), to_jsonb(d) from discussions d where d.id = v_uuid;
    when 'discussion_comment' then return query
      select c.user_id, p.display_name, left(c.content, 300), to_jsonb(c)
      from discussion_comments c left join profiles p on p.id = c.user_id where c.id = v_uuid;
    when 'guide' then return query
      select g.author_id, g.author_name, coalesce(g.title, '') || coalesce(': ' || left(g.snippet, 200), ''), to_jsonb(g) from guides g where g.id = v_uuid;
    when 'guide_comment' then return query
      select c.user_id, c.author, left(c.text, 300), to_jsonb(c) from guide_comments c where c.id = v_uuid;
    when 'group' then return query
      select g.leader_id, p.display_name, coalesce(g.name, '') || coalesce(': ' || left(g.description, 200), ''), to_jsonb(g)
      from groups g left join profiles p on p.id = g.leader_id where g.id = v_uuid;
    when 'group_post' then return query
      select g.author_id, p.display_name, coalesce(nullif(g.title, ''), 'Club post') || ': ' || left(g.body, 200), to_jsonb(g)
      from group_posts g left join profiles p on p.id = g.author_id where g.id = v_uuid;
    when 'group_chat_message' then return query
      select m.user_id, p.display_name, left(m.text, 300), to_jsonb(m)
      from group_chat_messages m left join profiles p on p.id = m.user_id where m.id = v_uuid;
    when 'chat_message' then return query
      select m.user_id, coalesce(m.author, p.display_name), left(m.text, 300), to_jsonb(m)
      from chat_messages m left join profiles p on p.id = m.user_id where m.id = v_uuid;
    when 'message' then return query
      select m.from_id, p.display_name, left(m.text, 300), to_jsonb(m)
      from messages m left join profiles p on p.id = m.from_id where m.id = v_uuid;
    when 'profile' then return query
      select p.id, p.display_name, coalesce(p.display_name, '') || coalesce(': ' || left(p.bio, 200), ''),
             jsonb_build_object('id', p.id, 'display_name', p.display_name, 'bio', p.bio, 'avatar_url', p.avatar_url)
      from profiles p where p.id = v_uuid;
    else
      select * into t from public.moderation_targets mt where mt.target_type = p_type;
      if t.target_type is null or to_regclass('public.' || t.tbl) is null then return; end if;
      v_title := case when t.title_col is null then 'null::text' else format('nullif(x.%I::text, %L)', t.title_col, '') end;
      v_body  := case when t.body_col  is null then 'null::text' else format('left(x.%I::text, 300)', t.body_col) end;
      return query execute format(
        'select x.%1$I::uuid, p.display_name, coalesce(%3$s || %4$L, %5$L) || coalesce(%6$s, %5$L), to_jsonb(x)
           from public.%2$I x left join public.profiles p on p.id = x.%1$I::uuid where x.id = $1',
        t.author_col, t.tbl, v_title, ': ', '', v_body)
      using v_uuid;
  end case;
end $$;
revoke execute on function public.woi_report_target(text, text) from public, anon, authenticated;

revoke execute on function
  public.woi_mod_note(text), public.woi_moderation_remove(text, uuid, text),
  public.woi_mod_remove_wiki_page(uuid, text), public.woi_mod_remove_wiki_revision(uuid, text),
  public.woi_mod_remove_poll(uuid, text), public.woi_mod_remove_agenda_item(uuid, text),
  public.woi_mod_remove_policy_draft(uuid, text), public.woi_mod_remove_mission(uuid, text),
  public.woi_mod_remove_role(uuid, text), public.woi_mod_remove_agent(uuid, text)
from public, anon, authenticated;

-- =============================================================================
-- 4. Remove and the Safety Queue use the registry
-- =============================================================================
create or replace function public.moderate_content(
  p_target_type text, p_target_id text, p_action text,
  p_category text default null, p_strike text default 'none', p_notes text default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me        uuid := auth.uid();
  t           record;
  v_target    record;
  v_uuid      uuid;
  v_cat       text;
  v_reporters uuid[];
  v_pr10      boolean := p_target_type in ('idea', 'idea_comment', 'discussion', 'discussion_comment', 'guide', 'guide_comment', 'group', 'profile');
  v_strike    public.user_strikes;
begin
  if not public.woi_is_admin_or_moderator(v_me) then
    raise exception 'forbidden: moderators only';
  end if;
  if p_action not in ('remove', 'release') then raise exception 'unknown action %', p_action; end if;
  if coalesce(p_strike, 'none') not in ('none', 'strike', 'severe') then raise exception 'unknown strike level %', p_strike; end if;
  select * into t from public.woi_safety_target_table(p_target_type);
  if not found then raise exception 'unknown content type %', p_target_type; end if;
  select * into v_target from public.woi_report_target(p_target_type, p_target_id);
  if v_target.author_id is not null and v_target.author_id = v_me then
    raise exception 'staff can''t moderate their own posts';
  end if;

  -- The most serious category anyone raised, unless staff picked one.
  select coalesce(p_category, (
    select c from (
      select public.woi_report_category(reason) c from public.reports
      where target_type = p_target_type and target_id = p_target_id and status = 'open' and reason is distinct from 'impersonation'
      union all
      select category from public.content_flags where target_type = p_target_type and target_id = p_target_id and status = 'open'
    ) x order by public.woi_safety_severity(c) desc limit 1), 'other') into v_cat;

  select array_agg(distinct reporter_id) into v_reporters from public.reports
  where target_type = p_target_type and target_id = p_target_id and status = 'open'
    and reason is distinct from 'impersonation' and reporter_id is not null;

  if p_action = 'remove' then
    if p_target_type = 'profile' then
      raise exception 'profiles are not removed here: give a strike or ban the account instead';
    end if;
    if v_pr10 then
      perform public.moderate_target(p_target_type, p_target_id, 'remove', p_notes);
    else
      v_uuid := p_target_id::uuid;
      perform public.woi_moderation_remove(p_target_type, v_uuid, p_notes);
      update public.reports set status = 'resolved', reviewed_by = v_me, reviewed_at = now(), review_notes = coalesce(p_notes, 'Content removed')
      where target_type = p_target_type and target_id = p_target_id and status = 'open';
      insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, snapshot, notes)
      values (v_me, 'remove', p_target_type, p_target_id, v_target.author_id, coalesce(v_target.snapshot, '{}'::jsonb), p_notes);
    end if;
    update public.moderation_actions set category = v_cat
    where id = (select id from public.moderation_actions where actor_id = v_me and action = 'remove'
                and target_type = p_target_type and target_id = p_target_id order by created_at desc limit 1);
  else
    if t.holdable then
      execute format('update public.%I set held_at = null, held_reason = null where id = $1 and held_at is not null', t.tbl)
        using p_target_id::uuid;
    end if;
    if v_pr10 then
      perform public.moderate_target(p_target_type, p_target_id, 'dismiss', p_notes);
    else
      update public.reports set status = 'dismissed', reviewed_by = v_me, reviewed_at = now(), review_notes = coalesce(p_notes, 'Dismissed')
      where target_type = p_target_type and target_id = p_target_id and status = 'open';
    end if;
    insert into public.moderation_actions (actor_id, action, target_type, target_id, author_id, notes, category)
    values (v_me, 'release', p_target_type, p_target_id, v_target.author_id, p_notes, v_cat);
  end if;

  update public.content_flags
  set status = case when p_action = 'remove' then 'actioned' else 'cleared' end, reviewed_by = v_me, reviewed_at = now()
  where target_type = p_target_type and target_id = p_target_id and status = 'open';

  -- Tell the people who reported it what happened.
  insert into public.notifications (user_id, actor_id, type, message)
  select r, null, 'report_update',
         case when p_action = 'remove'
              then format('Thanks for your report. We removed the %s you reported for breaking the rule on %s.', t.noun, public.woi_safety_label(v_cat))
              else format('Thanks for your report. A moderator reviewed the %s and decided it doesn''t break our rules.', t.noun) end
  from unnest(coalesce(v_reporters, '{}')) r
  limit 50;

  if coalesce(p_strike, 'none') <> 'none' and v_target.author_id is not null then
    v_strike := public.issue_strike(v_target.author_id, v_cat, p_notes, p_strike = 'severe', p_target_type, p_target_id);
  elsif v_target.author_id is not null and p_action = 'remove' then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_target.author_id, null, 'safety',
            format('Your %s was removed because it broke the rule on %s%s.', t.noun, public.woi_safety_label(v_cat),
                   coalesce(' (' || nullif(trim(p_notes), '') || ')', '')), '/rules');
  elsif v_target.author_id is not null and p_action = 'release' and t.holdable then
    insert into public.notifications (user_id, actor_id, type, message)
    select v_target.author_id, null, 'safety', format('A moderator checked your %s. It''s visible again.', t.noun)
    where exists (select 1 from public.moderation_actions where action = 'hold' and target_type = p_target_type and target_id = p_target_id);
  end if;

  return jsonb_build_object('category', v_cat, 'reporters_told', coalesce(array_length(v_reporters, 1), 0),
                            'strike', case when v_strike.id is null then null else v_strike.outcome end);
end $$;

create or replace function public.safety_queue(p_limit integer default 100)
returns table (
  target_type text, target_id text, severity integer, categories text[],
  report_count integer, reasons text[], details text[], flag_rules text[],
  held boolean, held_reason text, first_at timestamptz, last_at timestamptz,
  author_id uuid, author_name text, author_handle text, author_banned boolean, author_active_strikes integer,
  preview text, still_exists boolean, idea_id text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: moderators only';
  end if;
  return query
  with items as (
    select r.target_type tt, r.target_id ti, public.woi_report_category(r.reason) cat, r.reason, r.details, null::text rule_label,
           r.created_at ts, 1 is_report
    from public.reports r
    where r.status = 'open' and r.reason is distinct from 'impersonation'
      and r.target_type in (select mt.target_type from public.moderation_targets mt where mt.in_safety_queue)
    union all
    select f.target_type, f.target_id, f.category, null, f.excerpt, coalesce(s.label, f.category), f.created_at, 0
    from public.content_flags f left join public.safety_rules s on s.id = f.rule_id
    where f.status = 'open'
  ), grouped as (
    select tt, ti, max(public.woi_safety_severity(cat)) sev, array_agg(distinct cat) cats,
           sum(is_report)::int n_reports,
           array_agg(distinct reason) filter (where reason is not null) reasons,
           (array_agg(details order by ts desc) filter (where coalesce(details, '') <> '' and is_report = 1))[1:5] dets,
           array_agg(distinct rule_label) filter (where rule_label is not null) rules,
           min(ts) first_at, max(ts) last_at
    from items group by tt, ti
  )
  select g.tt, g.ti, g.sev, g.cats, g.n_reports, coalesce(g.reasons, '{}'), coalesce(g.dets, '{}'), coalesce(g.rules, '{}'),
         coalesce((tg.snapshot->>'held_at') is not null, false), tg.snapshot->>'held_reason',
         g.first_at, g.last_at,
         tg.author_id, tg.author_name, p.handle, coalesce(p.is_banned, false),
         (select count(*)::int from public.user_strikes s where s.user_id = tg.author_id and s.revoked_at is null and s.expires_at > now()),
         tg.preview, tg.snapshot is not null,
         case g.tt when 'idea' then g.ti when 'idea_comment' then tg.snapshot->>'idea_id' end
  from grouped g
  left join lateral public.woi_report_target(g.tt, g.ti) tg on true
  left join public.profiles p on p.id = tg.author_id
  order by g.sev desc, (tg.snapshot->>'held_at') is not null desc, g.n_reports desc, g.last_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

notify pgrst, 'reload schema';
