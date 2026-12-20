-- =============================================================================
-- Security hardening (December 2026 scan)
-- =============================================================================
-- Closes tampering and impersonation gaps found by trying, as an ordinary
-- signed-in member, to write things the app never meant them to write:
--
--   1. Names and avatars shown on posts came from the browser, so anyone could
--      post a comment, idea, chat line, guide, discussion, pledge, AMA question
--      or red-team note that showed someone else's name (the founder's, say).
--      The server now fills those fields in from the author's profile.
--   2. The recipient of a direct message could rewrite its text, its sender
--      and its date (and then report it). Recipients may now only mark it read.
--   3. Commenters could set their own comment's vote count, move it to another
--      idea and backdate it. Those columns are now kept by the server.
--   4. An applicant could file an application already "accepted" and join an
--      idea's crew without the author's yes. New applications start pending,
--      and the idea author can change only the status.
--   5. Anyone could send an AMA question with an "answer" already filled in, and
--      the idea author could rewrite people's questions.
--   6. Any member could rewrite or re-score anyone's red-team analysis (the app
--      counted those votes in the browser). Votes now go through
--      vote_red_team_analysis(), one per person, and only authors edit.
--   7. Members could give themselves profile badges such as "Founder".
--   8. IP claims accepted any link text, including javascript: links that run
--      when a moderator or idea author clicks them. Links must be https:// now.
--   9. Signed-out visitors could ask whether one member had blocked another,
--      and read private club vote results.
--  10. The public avatars and idea-images buckets took any file type and size,
--      and let anyone list every file in them.
--
-- Staff tools, seeds and server jobs are untouched: every guard below only acts
-- when the request comes from the browser roles (anon / authenticated), the same
-- way the existing woi_protect_* triggers work.

-- -----------------------------------------------------------------------------
-- 1. Author names and avatars come from the profile, not the browser
-- -----------------------------------------------------------------------------
-- TG_ARGV: [0] the column holding the author's id, [1] the name column,
-- [2] the avatar column or '' when the table has none.
create function public.woi_stamp_author_fields()
returns trigger language plpgsql set search_path = public as $$
declare
  j      jsonb;
  v_uid  uuid;
  v_name text;
  v_pic  text;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  j := to_jsonb(new);
  v_uid := nullif(j ->> tg_argv[0], '')::uuid;
  select coalesce(nullif(trim(p.display_name), ''), nullif(trim(p.username), ''), 'Member'), p.avatar_url
    into v_name, v_pic
  from public.profiles p where p.id = v_uid;
  j := j || jsonb_build_object(tg_argv[1], coalesce(v_name, 'Member'));
  if coalesce(tg_argv[2], '') <> '' then
    j := j || jsonb_build_object(tg_argv[2], v_pic);
  end if;
  new := jsonb_populate_record(new, j);
  return new;
end $$;

create trigger trg_ideas_stamp_author before insert or update on public.ideas
  for each row execute function public.woi_stamp_author_fields('author_id', 'author_name', 'author_avatar');
create trigger trg_idea_comments_stamp_author before insert or update on public.idea_comments
  for each row execute function public.woi_stamp_author_fields('user_id', 'author', 'author_avatar');
create trigger trg_guide_comments_stamp_author before insert or update on public.guide_comments
  for each row execute function public.woi_stamp_author_fields('user_id', 'author', 'author_avatar');
create trigger trg_chat_messages_stamp_author before insert or update on public.chat_messages
  for each row execute function public.woi_stamp_author_fields('user_id', 'author', 'authorAvatar');
create trigger trg_discussions_stamp_author before insert or update on public.discussions
  for each row execute function public.woi_stamp_author_fields('author_id', 'author', 'authorAvatar');
create trigger trg_guides_stamp_author before insert or update on public.guides
  for each row execute function public.woi_stamp_author_fields('author_id', 'author_name', '');
create trigger trg_resources_stamp_author before insert or update on public.resources
  for each row execute function public.woi_stamp_author_fields('pledged_by', 'pledger_name', '');

-- -----------------------------------------------------------------------------
-- 2. Direct messages: the recipient can only mark them read
-- -----------------------------------------------------------------------------
create function public.woi_protect_message_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.read := false;
      new.created_at := now();
    else
      new.id := old.id; new.from_id := old.from_id; new.to_id := old.to_id;
      new.text := old.text; new.created_at := old.created_at;
    end if;
  end if;
  return new;
end $$;

create trigger trg_messages_protect before insert or update on public.messages
  for each row execute function public.woi_protect_message_columns();

-- -----------------------------------------------------------------------------
-- 3. Comments keep their place, their score and their date
-- -----------------------------------------------------------------------------
create function public.woi_protect_comment_columns()
returns trigger language plpgsql as $$
declare
  target text := tg_argv[0];   -- the column that says what the comment is on
  j      jsonb;
  o      jsonb;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  j := to_jsonb(new);
  if tg_op = 'INSERT' then
    j := j || jsonb_build_object('created_at', now());
    if j ? 'votes' then j := j || jsonb_build_object('votes', 0); end if;
  else
    o := to_jsonb(old);
    j := j || jsonb_build_object('id', o -> 'id', 'user_id', o -> 'user_id', target, o -> target,
                                 'created_at', o -> 'created_at');
    if j ? 'parent_id' then j := j || jsonb_build_object('parent_id', o -> 'parent_id'); end if;
    if j ? 'votes' then j := j || jsonb_build_object('votes', o -> 'votes'); end if;
  end if;
  new := jsonb_populate_record(new, j);
  return new;
end $$;

create trigger trg_idea_comments_protect before insert or update on public.idea_comments
  for each row execute function public.woi_protect_comment_columns('idea_id');
create trigger trg_discussion_comments_protect before insert or update on public.discussion_comments
  for each row execute function public.woi_protect_comment_columns('discussion_id');
create trigger trg_guide_comments_protect before insert or update on public.guide_comments
  for each row execute function public.woi_protect_comment_columns('guide_id');

-- -----------------------------------------------------------------------------
-- 4. Applications start pending; the idea author changes only the status
-- -----------------------------------------------------------------------------
create function public.woi_protect_application_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.status := 'pending';
      new.created_at := now();
    else
      new.id := old.id; new.idea_id := old.idea_id; new.applicant_id := old.applicant_id;
      new.role_name := old.role_name; new.message := old.message; new.created_at := old.created_at;
    end if;
  end if;
  return new;
end $$;

-- Runs before the row is written, so the after-trigger that turns an accepted
-- application into a crew place only ever sees a status the author set.
create trigger trg_applications_protect before insert or update on public.applications
  for each row execute function public.woi_protect_application_columns();

-- Pledged resources: the idea author may only move the status along.
create function public.woi_protect_resource_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.created_at := now();
    else
      new.id := old.id; new.idea_id := old.idea_id; new.pledged_by := old.pledged_by;
      new.created_at := old.created_at;
      if auth.uid() is distinct from old.pledged_by then
        new.name := old.name; new.type := old.type; new.quantity := old.quantity;
        new.estimated_value := old.estimated_value;
      end if;
    end if;
  end if;
  return new;
end $$;

create trigger trg_resources_protect before insert or update on public.resources
  for each row execute function public.woi_protect_resource_columns();

-- -----------------------------------------------------------------------------
-- 5. AMA: askers can't pre-fill answers, authors can't rewrite questions
-- -----------------------------------------------------------------------------
create function public.woi_protect_ama_columns()
returns trigger language plpgsql set search_path = public as $$
declare
  q jsonb;
  p record;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.answer := null;
    new.commitment := null;
    new.created_at := now();
    -- The app stores the question as JSON with the asker's name and picture;
    -- fill those in from the asker's real profile.
    begin
      q := new.question::jsonb;
    exception when others then
      q := null;
    end;
    if jsonb_typeof(q) = 'object' then
      select coalesce(nullif(trim(display_name), ''), nullif(trim(username), ''), 'Member') as name, avatar_url, influence
        into p from public.profiles where id = new.asker_id;
      new.question := (q || jsonb_build_object(
        'askerId', new.asker_id, 'askerName', coalesce(p.name, 'Member'),
        'askerAvatar', p.avatar_url, 'askerInfluence', coalesce(p.influence, 0)))::text;
    end if;
  else
    new.id := old.id; new.idea_id := old.idea_id; new.asker_id := old.asker_id;
    new.question := old.question; new.created_at := old.created_at;
  end if;
  return new;
end $$;

create trigger trg_ama_questions_protect before insert or update on public.ama_questions
  for each row execute function public.woi_protect_ama_columns();

-- -----------------------------------------------------------------------------
-- 6. Red-team analyses: real author names, one vote per person
-- -----------------------------------------------------------------------------
create table public.red_team_votes (
  analysis_id uuid not null references public.red_team_analyses(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  direction   smallint not null check (direction in (-1, 1)),
  created_at  timestamptz not null default now(),
  primary key (analysis_id, user_id)
);
alter table public.red_team_votes enable row level security;
create policy red_team_votes_own on public.red_team_votes for select to authenticated
  using (user_id = auth.uid());
revoke insert, update, delete on public.red_team_votes from anon, authenticated;

create function public.woi_protect_red_team_columns()
returns trigger language plpgsql set search_path = public as $$
declare p record;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.votes := 0;
    new.created_at := now();
  else
    new.id := old.id; new.idea_id := old.idea_id; new.user_id := old.user_id;
    new.votes := old.votes; new.created_at := old.created_at;
  end if;
  if jsonb_typeof(new.analysis) = 'object' then
    select coalesce(nullif(trim(display_name), ''), nullif(trim(username), ''), 'Member') as name, avatar_url
      into p from public.profiles where id = new.user_id;
    new.analysis := new.analysis || jsonb_build_object(
      'authorId', new.user_id, 'author', coalesce(p.name, 'Member'), 'authorAvatar', p.avatar_url);
  end if;
  return new;
end $$;

create trigger trg_red_team_protect before insert or update on public.red_team_analyses
  for each row execute function public.woi_protect_red_team_columns();

drop policy red_team_update on public.red_team_analyses;
create policy red_team_update on public.red_team_analyses for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.woi_can_post());

-- Clicking the same arrow twice takes the vote back, like the other vote buttons.
create function public.vote_red_team_analysis(p_analysis_id uuid, p_direction int)
returns table (net_votes integer, my_vote integer)
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_current int; v_next int; v_net int;
begin
  if v_uid is null or not public.woi_can_post() then raise exception 'sign in to vote'; end if;
  if p_direction not in (-1, 1) then raise exception 'p_direction must be -1 or 1'; end if;
  if not exists (select 1 from public.red_team_analyses where id = p_analysis_id) then
    raise exception 'analysis not found';
  end if;
  select direction into v_current from public.red_team_votes where analysis_id = p_analysis_id and user_id = v_uid;
  if v_current = p_direction then
    delete from public.red_team_votes where analysis_id = p_analysis_id and user_id = v_uid;
    v_next := 0;
  else
    insert into public.red_team_votes (analysis_id, user_id, direction) values (p_analysis_id, v_uid, p_direction)
    on conflict (analysis_id, user_id) do update set direction = excluded.direction, created_at = now();
    v_next := p_direction;
  end if;
  update public.red_team_analyses a
     set votes = coalesce((select sum(direction) from public.red_team_votes where analysis_id = p_analysis_id), 0)
   where a.id = p_analysis_id
  returning a.votes into v_net;
  return query select v_net, v_next;
end $$;
revoke execute on function public.vote_red_team_analysis(uuid, int) from public, anon;
grant execute on function public.vote_red_team_analysis(uuid, int) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Badges are given by staff, not chosen by members
-- -----------------------------------------------------------------------------
create function public.woi_protect_profile_badges()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.badges := old.badges;
  end if;
  return new;
end $$;

create trigger trg_profiles_protect_badges before update on public.profiles
  for each row execute function public.woi_protect_profile_badges();

-- -----------------------------------------------------------------------------
-- 8. IP claim links must be web links
-- -----------------------------------------------------------------------------
alter table public.ip_claims
  add constraint ip_claims_original_url_https check (original_url is null or original_url ~* '^https?://[^\s]+$') not valid;
alter table public.ip_claims
  add constraint ip_claims_content_url_https check (content_url is null or content_url ~* '^https?://[^\s]+$') not valid;

-- -----------------------------------------------------------------------------
-- 9. Lookups that should not answer signed-out visitors
-- -----------------------------------------------------------------------------
-- These are used inside row rules for signed-in members and by other server
-- functions; nothing in the browser calls them while signed out.
revoke execute on function public.woi_is_blocked(uuid, uuid) from public, anon;
revoke execute on function public.woi_dm_declined(uuid, uuid) from public, anon;
revoke execute on function public.woi_are_connected(uuid, uuid) from public, anon;
revoke execute on function public.woi_can_message_freely(uuid, uuid) from public, anon;
-- "or auth.uid() is null" let signed-out visitors read private club votes.
revoke execute on function public.woi_group_proposal_result(uuid) from public, anon;
grant execute on function public.woi_is_blocked(uuid, uuid) to authenticated;
grant execute on function public.woi_dm_declined(uuid, uuid) to authenticated;
grant execute on function public.woi_are_connected(uuid, uuid) to authenticated;
grant execute on function public.woi_can_message_freely(uuid, uuid) to authenticated;
grant execute on function public.woi_group_proposal_result(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 10. Public image buckets: images only, 5 MB, no listing other people's files
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    raise notice 'storage schema not found; skipping bucket limits';
    return;
  end if;
  update storage.buckets
     set file_size_limit = 5242880,
         allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']
   where id in ('avatars', 'idea-images');

  -- Public buckets serve files by URL without these rules; the rules only
  -- decide who may list (and upsert) objects through the API.
  execute 'drop policy if exists woi_avatars_read on storage.objects';
  execute $p$create policy woi_avatars_read on storage.objects for select to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute 'drop policy if exists woi_idea_images_read on storage.objects';
  execute $p$create policy woi_idea_images_read on storage.objects for select to authenticated
    using (bucket_id = 'idea-images' and owner = auth.uid())$p$;
end $$;

notify pgrst, 'reload schema';
