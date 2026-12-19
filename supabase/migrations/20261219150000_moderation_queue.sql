-- =============================================================================
-- World of Ideas: report button and moderation queue
--
-- People report an idea, comment, discussion, guide or club from the app; staff
-- see one row per reported thing (not one per report), most-reported first,
-- with a preview, and can remove it, or dismiss the reports, in one step.
-- =============================================================================

-- One open report per person per thing: reporting twice does not count twice.
create unique index if not exists reports_one_open_per_reporter
  on public.reports (reporter_id, target_type, target_id) where status = 'open';
create index if not exists idx_reports_target on public.reports (target_type, target_id) where status = 'open';

-- Moderator log, so it is clear later who removed what and why.
create table if not exists public.moderation_actions (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid references public.profiles(id) on delete set null,
  action      text not null check (action in ('remove', 'dismiss')),
  target_type text not null,
  target_id   text not null,
  author_id   uuid,
  snapshot    jsonb not null default '{}'::jsonb,   -- what the content said when it was removed
  notes       text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_moderation_actions_created on public.moderation_actions (created_at desc);
alter table public.moderation_actions enable row level security;
create policy moderation_actions_staff_read on public.moderation_actions for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.moderation_actions from anon, authenticated;

-- What a reported thing is: its author, a one-line preview, and the full row.
create or replace function public.woi_report_target(p_type text, p_id text)
returns table (author_id uuid, author_name text, preview text, snapshot jsonb)
language plpgsql stable security definer set search_path = public as $$
declare v_uuid uuid;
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
    when 'profile' then return query
      select p.id, p.display_name, coalesce(p.display_name, '') || coalesce(': ' || left(p.bio, 200), ''),
             jsonb_build_object('id', p.id, 'display_name', p.display_name, 'bio', p.bio, 'avatar_url', p.avatar_url)
      from profiles p where p.id = v_uuid;
    else return;
  end case;
end $$;
revoke execute on function public.woi_report_target(text, text) from public, anon, authenticated;

-- The queue: one row per reported thing with open reports.
create or replace function public.moderation_queue(p_limit integer default 100)
returns table (
  target_type text, target_id text, report_count integer, reasons text[], details text[],
  first_reported_at timestamptz, last_reported_at timestamptz,
  author_id uuid, author_name text, author_banned boolean, preview text, still_exists boolean,
  idea_id text   -- the idea to open for an idea or idea comment, so staff can see it in context
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: moderators only';
  end if;
  return query
  with grouped as (
    select r.target_type, r.target_id, count(*)::int as n,
           array_agg(distinct r.reason) as reasons,
           (array_agg(r.details order by r.created_at desc) filter (where coalesce(r.details, '') <> ''))[1:5] as details,
           min(r.created_at) as first_at, max(r.created_at) as last_at
    from reports r
    where r.status = 'open'
      -- content only: feedback, ban reviews and role requests have their own tabs,
      -- and impersonation reports have their own review flow
      and r.target_type in ('idea', 'idea_comment', 'discussion', 'discussion_comment', 'guide', 'guide_comment', 'group', 'profile')
      and r.reason is distinct from 'impersonation'
    group by r.target_type, r.target_id
  )
  select g.target_type, g.target_id, g.n, g.reasons, coalesce(g.details, '{}'),
         g.first_at, g.last_at,
         t.author_id, t.author_name, coalesce(p.is_banned, false), t.preview, t.snapshot is not null,
         case g.target_type when 'idea' then g.target_id when 'idea_comment' then t.snapshot->>'idea_id' end
  from grouped g
  left join lateral public.woi_report_target(g.target_type, g.target_id) t on true
  left join profiles p on p.id = t.author_id
  order by g.n desc, g.last_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- Act on everything reported about one thing.
--   remove:  delete the content (kept in moderation_actions.snapshot), close its reports as resolved
--   dismiss: leave it up, close its reports as dismissed
create or replace function public.moderate_target(p_target_type text, p_target_id text, p_action text, p_notes text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_target record;
  v_uuid uuid;
  v_closed integer;
begin
  if not public.woi_is_admin_or_moderator(v_me) then
    raise exception 'forbidden: moderators only';
  end if;
  if p_action not in ('remove', 'dismiss') then
    raise exception 'unknown action %', p_action;
  end if;

  select * into v_target from public.woi_report_target(p_target_type, p_target_id);

  if p_action = 'remove' then
    if p_target_type = 'profile' then
      raise exception 'profiles are not removed here: ban the account instead';
    end if;
    v_uuid := p_target_id::uuid;
    case p_target_type
      when 'idea'               then delete from ideas where id = v_uuid;
      when 'idea_comment'       then delete from idea_comments where id = v_uuid;
      when 'discussion'         then delete from discussions where id = v_uuid;
      when 'discussion_comment' then delete from discussion_comments where id = v_uuid;
      when 'guide'              then delete from guides where id = v_uuid;
      when 'guide_comment'      then delete from guide_comments where id = v_uuid;
      when 'group'              then delete from groups where id = v_uuid;
      else raise exception 'cannot remove a %', p_target_type;
    end case;
  end if;

  update reports
     set status = case when p_action = 'remove' then 'resolved' else 'dismissed' end,
         reviewed_by = v_me, reviewed_at = now(),
         review_notes = coalesce(p_notes, case when p_action = 'remove' then 'Content removed' else 'Dismissed' end)
   where target_type = p_target_type and target_id = p_target_id and status = 'open'
     and reason is distinct from 'impersonation';
  get diagnostics v_closed = row_count;

  insert into moderation_actions (actor_id, action, target_type, target_id, author_id, snapshot, notes)
  values (v_me, p_action, p_target_type, p_target_id, v_target.author_id, coalesce(v_target.snapshot, '{}'::jsonb), p_notes);

  return v_closed;
end $$;

revoke execute on function public.moderation_queue(integer) from public, anon;
revoke execute on function public.moderate_target(text, text, text, text) from public, anon;
grant execute on function public.moderation_queue(integer) to authenticated;
grant execute on function public.moderate_target(text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
