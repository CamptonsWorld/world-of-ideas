-- World of Ideas: complete database schema.
--
-- One file that builds everything the app needs on an empty Supabase project:
-- tables, counters, the coin ledger, server-side functions (RPCs), row-level
-- security and storage buckets. It replaces the loose patch files that used to
-- live in the repo root (now in sql/legacy/).
--
-- Conventions
--   * Owner columns default to auth.uid(), so the browser never has to be
--     trusted to say who it is.
--   * Anything that looks like money or reputation (coins, influence, votes,
--     counters, roles, bans) can only change inside a SECURITY DEFINER
--     function. Direct writes from the browser are silently reverted by the
--     woi_protect_* triggers, which key off current_user: PostgREST runs as
--     "authenticated"/"anon", definer functions run as the owner.

-- =============================================================================
-- 1. Profiles
-- =============================================================================
create table public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  username         text,
  display_name     text,
  avatar_url       text,
  bio              text default '',
  job              text default '',
  location         text default '',
  skills           text[] not null default '{}',
  expertise        text[] not null default '{}',
  links            jsonb not null default '[]'::jsonb,
  badges           jsonb not null default '[]'::jsonb,
  mentorship       jsonb not null default '{}'::jsonb,
  mentorship_data  jsonb not null default '{}'::jsonb,
  followers        jsonb not null default '[]'::jsonb,
  following        jsonb not null default '[]'::jsonb,
  border_color     text default '#7d5fff',
  theme_preference text,
  tier             text not null default 'free',
  role             text not null default 'user' check (role in ('user', 'moderator', 'admin')),
  status           text not null default 'active',
  is_banned        boolean not null default false,
  ban_reason       text,
  banned_at        timestamptz,
  coins            bigint not null default 0,      -- cached balance; the ledger is the truth
  influence        integer not null default 0,
  submissions      integer not null default 0,
  followers_count  integer not null default 0,
  following_count  integer not null default 0,
  is_seed          boolean not null default false, -- demo account from supabase/seed.sql
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index idx_profiles_updated_at on public.profiles (updated_at desc);
create index idx_profiles_influence on public.profiles (influence desc);

-- display_name is canonical; username mirrors it for older code paths.
create function public.profiles_sync_identity_fields()
returns trigger language plpgsql as $$
begin
  new.display_name := nullif(trim(coalesce(new.display_name, new.username, '')), '');
  if new.display_name is null or position('@' in new.display_name) > 0 then
    new.display_name := 'user_' || left(new.id::text, 8);
  end if;
  new.username := new.display_name;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger trg_profiles_sync_identity_fields
before insert or update on public.profiles
for each row execute function public.profiles_sync_identity_fields();

-- The browser may edit its own profile, but never these columns.
create function public.woi_protect_profile_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.id              := old.id;
    new.coins           := old.coins;
    new.influence       := old.influence;
    new.role            := old.role;
    new.status          := old.status;
    new.is_banned       := old.is_banned;
    new.ban_reason      := old.ban_reason;
    new.banned_at       := old.banned_at;
    new.tier            := old.tier;
    new.submissions     := old.submissions;
    new.followers_count := old.followers_count;
    new.following_count := old.following_count;
    new.is_seed         := old.is_seed;
    new.created_at      := old.created_at;
  end if;
  return new;
end $$;

create trigger trg_profiles_protect
before update on public.profiles
for each row execute function public.woi_protect_profile_columns();

-- A browser-inserted profile always starts from zero.
create function public.woi_protect_profile_insert()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.coins := 0; new.influence := 0; new.role := 'user'; new.status := 'active';
    new.is_banned := false; new.ban_reason := null; new.banned_at := null;
    new.tier := 'free'; new.submissions := 0;
    new.followers_count := 0; new.following_count := 0; new.is_seed := false;
  end if;
  return new;
end $$;

create trigger trg_profiles_protect_insert
before insert on public.profiles
for each row execute function public.woi_protect_profile_insert();

-- =============================================================================
-- 2. Shared helpers
-- =============================================================================
create function public.woi_is_admin_or_moderator(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.role in ('admin', 'moderator') and not p.is_banned
  );
$$;

create function public.woi_is_admin(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.role = 'admin' and not p.is_banned
  );
$$;

-- True when the caller is signed in and not banned. Used by insert policies.
create function public.woi_can_post()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and not exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.is_banned
  );
$$;

create function public.woi_assert_actor(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() = 'service_role' then
    return;
  end if;
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'forbidden: actor mismatch';
  end if;
end $$;

-- =============================================================================
-- 3. Ideas
-- =============================================================================
create table public.ideas (
  id               uuid primary key default gen_random_uuid(),
  title            text not null default 'Untitled Idea',
  description      text default '',
  markdown_body    text default '',
  category         text not null default 'invention',
  tags             text[] not null default '{}',
  author_id        uuid default auth.uid() references public.profiles(id) on delete set null,
  author_name      text,
  author_avatar    text,
  status           text not null default 'open',
  forked_from      uuid references public.ideas(id) on delete set null,
  -- Everything the long submission form collects that has no column of its own
  -- (categories, evolution notes, team description, ...).
  idea_data        jsonb not null default '{}'::jsonb,
  roles_needed     jsonb not null default '[]'::jsonb,
  resources_needed jsonb not null default '[]'::jsonb,
  title_image      text,
  thumbnail_url    text,
  city             text,
  lat              double precision,
  lng              double precision,
  -- Counters. base_votes holds a starting count for demo ideas; real votes
  -- from idea_votes are added on top of it.
  base_votes       integer not null default 0,
  votes            integer not null default 0,
  comment_count    integer not null default 0,
  view_count       integer not null default 0,
  shares           integer not null default 0,
  forks            integer not null default 0,
  feasibility      integer,
  boosters         jsonb not null default '[]'::jsonb,
  is_seed          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index idx_ideas_created_at_desc on public.ideas (created_at desc);
create index idx_ideas_author_id on public.ideas (author_id);
create index idx_ideas_category on public.ideas (category);
create index idx_ideas_forked_from on public.ideas (forked_from);
create index idx_ideas_tags on public.ideas using gin (tags);
-- Full-text search. Kept as a function + expression index (not a column) so
-- "select *" from the browser does not drag the search vector along.
create function public.woi_idea_search_vector(p_title text, p_description text, p_body text)
returns tsvector language sql immutable as $$
  select setweight(to_tsvector('english', coalesce(p_title, '')), 'A')
      || setweight(to_tsvector('english', coalesce(p_description, '')), 'B')
      || setweight(to_tsvector('english', coalesce(p_body, '')), 'C');
$$;
create index idx_ideas_search on public.ideas
  using gin (public.woi_idea_search_vector(title, description, markdown_body));

create function public.woi_protect_idea_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.base_votes := 0; new.votes := 0; new.comment_count := 0; new.view_count := 0;
      new.shares := 0; new.forks := 0; new.feasibility := null;
      new.boosters := '[]'::jsonb; new.is_seed := false;
    else
      new.id := old.id; new.author_id := old.author_id; new.created_at := old.created_at;
      new.base_votes := old.base_votes; new.votes := old.votes;
      new.comment_count := old.comment_count; new.view_count := old.view_count;
      new.shares := old.shares; new.forks := old.forks; new.feasibility := old.feasibility;
      new.boosters := old.boosters; new.is_seed := old.is_seed;
    end if;
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger trg_ideas_protect
before insert or update on public.ideas
for each row execute function public.woi_protect_idea_columns();

-- Keep the parent's fork count and the author's submission count in step.
create function public.woi_ideas_after_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.forked_from is not null then
      update public.ideas set forks = forks + 1 where id = new.forked_from;
    end if;
    if new.author_id is not null then
      update public.profiles set submissions = submissions + 1 where id = new.author_id;
    end if;
  elsif tg_op = 'DELETE' then
    if old.forked_from is not null then
      update public.ideas set forks = greatest(forks - 1, 0) where id = old.forked_from;
    end if;
    if old.author_id is not null then
      update public.profiles set submissions = greatest(submissions - 1, 0) where id = old.author_id;
    end if;
  end if;
  return null;
end $$;

create trigger trg_ideas_after_change
after insert or delete on public.ideas
for each row execute function public.woi_ideas_after_change();

create table public.idea_votes (
  id         uuid primary key default gen_random_uuid(),
  idea_id    uuid not null references public.ideas(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  direction  integer not null default 1 check (direction in (-1, 1)),
  created_at timestamptz not null default now(),
  unique (user_id, idea_id)
);
create index idx_idea_votes_idea_id on public.idea_votes (idea_id);

create table public.idea_comments (
  id            uuid primary key default gen_random_uuid(),
  idea_id       uuid not null references public.ideas(id) on delete cascade,
  user_id       uuid default auth.uid(),
  parent_id     uuid references public.idea_comments(id) on delete cascade,
  text          text not null,
  author        text,
  author_avatar text,
  votes         integer not null default 0,
  created_at    timestamptz not null default now(),
  -- Named explicitly: the app embeds profiles through this constraint name.
  constraint idea_comments_user_id_fkey foreign key (user_id) references public.profiles(id) on delete set null
);
create index idx_idea_comments_idea_created on public.idea_comments (idea_id, created_at);
create index idx_idea_comments_user on public.idea_comments (user_id);
create index idx_idea_comments_parent on public.idea_comments (parent_id);

create table public.idea_comment_votes (
  id         uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.idea_comments(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  direction  integer not null default 1 check (direction in (-1, 1)),
  created_at timestamptz not null default now(),
  unique (user_id, comment_id)
);
create index idx_idea_comment_votes_comment on public.idea_comment_votes (comment_id);

-- Older code reads a plain "comments" table.
create view public.comments with (security_invoker = true) as
  select id, idea_id, user_id, parent_id, text, author, author_avatar, votes, created_at
  from public.idea_comments;

create function public.woi_idea_comments_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.ideas set comment_count = comment_count + 1 where id = new.idea_id;
  else
    update public.ideas set comment_count = greatest(comment_count - 1, 0) where id = old.idea_id;
  end if;
  return null;
end $$;

create trigger trg_idea_comments_count
after insert or delete on public.idea_comments
for each row execute function public.woi_idea_comments_count();

create table public.saved_ideas (
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  idea_id    uuid not null references public.ideas(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, idea_id)
);

create table public.feasibility_votes (
  idea_id    uuid not null references public.ideas(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  score      integer not null check (score between 0 and 100),
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);

create function public.woi_feasibility_recalc()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_idea uuid := coalesce(new.idea_id, old.idea_id);
begin
  update public.ideas
  set feasibility = (select round(avg(score))::int from public.feasibility_votes where idea_id = v_idea)
  where id = v_idea;
  return null;
end $$;

create trigger trg_feasibility_recalc
after insert or update or delete on public.feasibility_votes
for each row execute function public.woi_feasibility_recalc();

create table public.idea_wiki_entries (
  id         uuid primary key default gen_random_uuid(),
  idea_id    uuid not null references public.ideas(id) on delete cascade,
  user_id    uuid default auth.uid() references public.profiles(id) on delete set null,
  title      text not null,
  entry_type text not null default 'resource',
  url        text,
  content    text default '',
  created_at timestamptz not null default now()
);
create index idx_idea_wiki_entries_idea on public.idea_wiki_entries (idea_id, created_at desc);

create table public.resources (
  id              uuid primary key default gen_random_uuid(),
  idea_id         uuid not null references public.ideas(id) on delete cascade,
  name            text not null default 'Resource',
  type            text not null default 'other',
  quantity        numeric not null default 1,
  estimated_value numeric not null default 0,
  status          text not null default 'pending',
  pledged_by      uuid default auth.uid(),
  pledger_name    text,
  created_at      timestamptz not null default now(),
  constraint resources_pledged_by_fkey foreign key (pledged_by) references public.profiles(id) on delete set null
);
create index idx_resources_idea on public.resources (idea_id, created_at desc);

create table public.applications (
  id           uuid primary key default gen_random_uuid(),
  idea_id      uuid not null references public.ideas(id) on delete cascade,
  applicant_id uuid default auth.uid(),
  role_name    text not null default 'Contributor',
  message      text default '',
  status       text not null default 'pending',
  created_at   timestamptz not null default now(),
  constraint applications_applicant_id_fkey foreign key (applicant_id) references public.profiles(id) on delete cascade
);
create index idx_applications_idea on public.applications (idea_id, created_at desc);

create table public.red_team_analyses (
  id         uuid primary key default gen_random_uuid(),
  idea_id    uuid not null references public.ideas(id) on delete cascade,
  user_id    uuid default auth.uid() references public.profiles(id) on delete set null,
  analysis   jsonb not null default '{}'::jsonb,
  votes      integer not null default 0,
  created_at timestamptz not null default now()
);
create index idx_red_team_idea on public.red_team_analyses (idea_id, created_at desc);

create table public.ama_questions (
  id         uuid primary key default gen_random_uuid(),
  idea_id    uuid not null references public.ideas(id) on delete cascade,
  asker_id   uuid default auth.uid() references public.profiles(id) on delete set null,
  question   text not null,
  answer     text,
  commitment text,
  created_at timestamptz not null default now()
);
create index idx_ama_idea on public.ama_questions (idea_id, created_at desc);

create table public.chat_messages (
  id             uuid primary key default gen_random_uuid(),
  idea_id        uuid not null references public.ideas(id) on delete cascade,
  user_id        uuid default auth.uid() references public.profiles(id) on delete set null,
  text           text not null,
  author         text,
  "authorAvatar" text,
  created_at     timestamptz not null default now()
);
create index idx_chat_messages_idea on public.chat_messages (idea_id, created_at);

create table public.stakes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  idea_id    uuid not null references public.ideas(id) on delete cascade,
  amount     bigint not null check (amount > 0),
  created_at timestamptz not null default now()
);
create index idx_stakes_user on public.stakes (user_id);
create index idx_stakes_idea on public.stakes (idea_id);

-- =============================================================================
-- 4. Discussions
-- =============================================================================
create table public.discussions (
  id             uuid primary key default gen_random_uuid(),
  title          text not null,
  body           text default '',
  category       text not null default 'general',
  author_id      uuid default auth.uid(),
  author         text,
  "authorAvatar" text,
  base_votes     integer not null default 0,
  votes          integer not null default 0,
  comments       integer not null default 0,
  is_seed        boolean not null default false,
  created_at     timestamptz not null default now(),
  constraint discussions_author_id_fkey foreign key (author_id) references public.profiles(id) on delete set null
);
create index idx_discussions_created on public.discussions (created_at desc);
create index idx_discussions_category on public.discussions (category);

create function public.woi_protect_discussion_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.base_votes := 0; new.votes := 0; new.comments := 0; new.is_seed := false;
    else
      new.id := old.id; new.author_id := old.author_id; new.created_at := old.created_at;
      new.base_votes := old.base_votes; new.votes := old.votes;
      new.comments := old.comments; new.is_seed := old.is_seed;
    end if;
  end if;
  return new;
end $$;

create trigger trg_discussions_protect
before insert or update on public.discussions
for each row execute function public.woi_protect_discussion_columns();

create table public.discussion_votes (
  id            uuid primary key default gen_random_uuid(),
  discussion_id uuid not null references public.discussions(id) on delete cascade,
  user_id       uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  direction     integer not null default 1 check (direction in (-1, 1)),
  created_at    timestamptz not null default now(),
  unique (user_id, discussion_id)
);
create index idx_discussion_votes_discussion on public.discussion_votes (discussion_id);

create table public.discussion_comments (
  id            uuid primary key default gen_random_uuid(),
  discussion_id uuid not null references public.discussions(id) on delete cascade,
  user_id       uuid default auth.uid(),
  parent_id     uuid references public.discussion_comments(id) on delete cascade,
  content       text not null,
  votes         integer not null default 0,
  created_at    timestamptz not null default now(),
  constraint discussion_comments_user_id_fkey foreign key (user_id) references public.profiles(id) on delete set null
);
create index idx_discussion_comments_discussion_created on public.discussion_comments (discussion_id, created_at);
create index idx_discussion_comments_parent on public.discussion_comments (parent_id);
create index idx_discussion_comments_user on public.discussion_comments (user_id);

create table public.discussion_comment_votes (
  id         uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.discussion_comments(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  vote_type  integer not null default 1 check (vote_type in (-1, 1)),
  created_at timestamptz not null default now(),
  unique (user_id, comment_id)
);
create index idx_discussion_comment_votes_comment on public.discussion_comment_votes (comment_id);

create function public.woi_discussion_comments_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.discussions set comments = comments + 1 where id = new.discussion_id;
  else
    update public.discussions set comments = greatest(comments - 1, 0) where id = old.discussion_id;
  end if;
  return null;
end $$;

create trigger trg_discussion_comments_count
after insert or delete on public.discussion_comments
for each row execute function public.woi_discussion_comments_count();

-- =============================================================================
-- 5. Guides
-- =============================================================================
create table public.guides (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  category    text not null default 'Invention',
  snippet     text default '',
  content     text default '',
  author_id   uuid default auth.uid() references public.profiles(id) on delete set null,
  author_name text,
  base_votes  integer not null default 0,
  votes       integer not null default 0,
  views       integer not null default 0,
  is_seed     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index idx_guides_created on public.guides (created_at desc);

create function public.woi_protect_guide_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.base_votes := 0; new.votes := 0; new.views := 0; new.is_seed := false;
    else
      new.id := old.id; new.author_id := old.author_id; new.created_at := old.created_at;
      new.base_votes := old.base_votes; new.votes := old.votes;
      new.views := old.views; new.is_seed := old.is_seed;
    end if;
  end if;
  return new;
end $$;

create trigger trg_guides_protect
before insert or update on public.guides
for each row execute function public.woi_protect_guide_columns();

create table public.guide_votes (
  guide_id   uuid not null references public.guides(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  direction  integer not null default 1 check (direction in (-1, 0, 1)),
  created_at timestamptz not null default now(),
  primary key (guide_id, user_id)
);

create function public.woi_guide_votes_recalc()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_guide uuid := coalesce(new.guide_id, old.guide_id);
begin
  update public.guides g
  set votes = g.base_votes + coalesce((select sum(direction) from public.guide_votes where guide_id = v_guide), 0)
  where g.id = v_guide;
  return null;
end $$;

create trigger trg_guide_votes_recalc
after insert or update or delete on public.guide_votes
for each row execute function public.woi_guide_votes_recalc();

create table public.guide_comments (
  id            uuid primary key default gen_random_uuid(),
  guide_id      uuid not null references public.guides(id) on delete cascade,
  user_id       uuid default auth.uid() references public.profiles(id) on delete set null,
  text          text not null,
  author        text,
  author_avatar text,
  created_at    timestamptz not null default now()
);
create index idx_guide_comments_guide on public.guide_comments (guide_id, created_at);

-- =============================================================================
-- 6. Social: follows, blocks, messages, notifications, activity
-- =============================================================================
create table public.follows (
  follower_id  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
create index idx_follows_following on public.follows (following_id);

create function public.woi_follows_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set following_count = following_count + 1 where id = new.follower_id;
    update public.profiles set followers_count = followers_count + 1 where id = new.following_id;
  else
    update public.profiles set following_count = greatest(following_count - 1, 0) where id = old.follower_id;
    update public.profiles set followers_count = greatest(followers_count - 1, 0) where id = old.following_id;
  end if;
  return null;
end $$;

create trigger trg_follows_count
after insert or delete on public.follows
for each row execute function public.woi_follows_count();

-- A user hiding another user. Blocking also stops direct messages (see RLS).
create table public.user_blocks (
  blocker_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create function public.woi_is_blocked(p_by uuid, p_who uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_blocks where blocker_id = p_by and blocked_id = p_who);
$$;

create table public.messages (
  id         uuid primary key default gen_random_uuid(),
  from_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  to_id      uuid not null references public.profiles(id) on delete cascade,
  text       text not null,
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index idx_messages_to on public.messages (to_id, created_at desc);
create index idx_messages_from on public.messages (from_id, created_at desc);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  actor_id   uuid default auth.uid() references public.profiles(id) on delete set null,
  type       text not null default 'info',
  message    text not null default '',
  link       text,
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index idx_notifications_user on public.notifications (user_id, created_at desc);

create table public.activity_log (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  action     text not null,
  idea_id    uuid references public.ideas(id) on delete cascade,
  title      text,
  metadata   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index idx_activity_log_user on public.activity_log (user_id, created_at desc);

-- "Sparks given" on the dashboard: one row per upvote.
create function public.woi_log_idea_vote()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.direction = 1 then
    insert into public.activity_log (user_id, action, idea_id, title)
    select new.user_id, 'spark', i.id, i.title from public.ideas i where i.id = new.idea_id;
  end if;
  return null;
end $$;

create trigger trg_log_idea_vote
after insert on public.idea_votes
for each row execute function public.woi_log_idea_vote();

-- =============================================================================
-- 7. Moderation
-- =============================================================================
create table public.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid default auth.uid(),
  target_type  text not null,
  target_id    text not null,
  reason       text not null,
  details      text,
  status       text not null default 'open',
  reviewed_by  uuid,
  reviewed_at  timestamptz,
  review_notes text,
  created_at   timestamptz not null default now(),
  constraint reports_reporter_id_fkey foreign key (reporter_id) references public.profiles(id) on delete set null,
  constraint reports_reviewed_by_fkey foreign key (reviewed_by) references public.profiles(id) on delete set null
);
create index idx_reports_status on public.reports (status, created_at desc);

create table public.category_requests (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  requested_by text,
  requester_id uuid default auth.uid() references public.profiles(id) on delete set null,
  status       text not null default 'pending',
  created_at   timestamptz not null default now()
);

-- Rate limiting and share throttling.
create table public.user_action_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  action_type text not null,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index idx_user_action_events_user_action_created
  on public.user_action_events (user_id, action_type, created_at desc);

create table public.idea_share_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  idea_id     uuid not null references public.ideas(id) on delete cascade,
  hour_bucket timestamptz not null,
  created_at  timestamptz not null default now(),
  unique (user_id, idea_id, hour_bucket)
);

create table public.influence_weights (
  vote_source text primary key,
  weight      numeric not null default 1,
  updated_at  timestamptz not null default now()
);
insert into public.influence_weights (vote_source, weight) values
  ('ideas', 1), ('discussions', 1), ('idea_comments', 1), ('discussion_comments', 1), ('guides', 1);

-- =============================================================================
-- 8. Clubs (groups)
-- =============================================================================
create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text default '',
  badge       text default '🏠',
  category    text default 'Community',
  color       text default '#7d5fff',
  banner_url  text,
  leader_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  is_public   boolean not null default true,
  is_seed     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index idx_groups_created_at_desc on public.groups (created_at desc);
create index idx_groups_leader_id on public.groups (leader_id);

create table public.group_members (
  group_id  uuid not null references public.groups(id) on delete cascade,
  user_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  role      text not null default 'member' check (role in ('leader', 'moderator', 'member')),
  joined_at timestamptz not null default now(),
  added_by  uuid default auth.uid(), -- no FK on purpose: a second FK to profiles makes PostgREST embeds ambiguous
  primary key (group_id, user_id)
);
create index idx_group_members_user on public.group_members (user_id);

create table public.group_invites (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups(id) on delete cascade,
  invited_user_id uuid not null references public.profiles(id) on delete cascade,
  invited_by      uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  status          text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked')),
  created_at      timestamptz not null default now(),
  responded_at    timestamptz
);

create table public.group_posts (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  author_id  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title      text not null default '',
  body       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_group_posts_group on public.group_posts (group_id, created_at desc);

create table public.group_idea_links (
  group_id  uuid not null references public.groups(id) on delete cascade,
  idea_id   uuid not null references public.ideas(id) on delete cascade,
  linked_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  linked_at timestamptz not null default now(),
  primary key (group_id, idea_id)
);

create table public.group_wikis (
  group_id   uuid primary key references public.groups(id) on delete cascade,
  content    text not null default '',
  updated_by uuid default auth.uid() references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.group_chat_messages (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  text       text not null,
  created_at timestamptz not null default now()
);
create index idx_group_chat_group_created on public.group_chat_messages (group_id, created_at desc);

create table public.group_media (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title      text default '',
  caption    text default '',
  media_type text not null default 'image',
  media_url  text not null,
  created_at timestamptz not null default now()
);
create index idx_group_media_group on public.group_media (group_id, created_at desc);

-- SECURITY DEFINER so policies on group_members can call these without recursing.
create function public.is_group_member(p_group_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members gm where gm.group_id = p_group_id and gm.user_id = p_user_id
  );
$$;

create function public.can_moderate_group(p_group_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = p_group_id and gm.user_id = p_user_id and gm.role in ('leader', 'moderator')
  ) or exists (
    select 1 from public.groups g where g.id = p_group_id and g.leader_id = p_user_id
  );
$$;

-- The creator of a club is always its leader.
create function public.woi_groups_add_leader()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.group_members (group_id, user_id, role, added_by)
  values (new.id, new.leader_id, 'leader', new.leader_id)
  on conflict (group_id, user_id) do update set role = 'leader';
  return null;
end $$;

create trigger trg_groups_add_leader
after insert on public.groups
for each row execute function public.woi_groups_add_leader();

-- =============================================================================
-- 9. Coin ledger (double entry, append only)
-- =============================================================================
-- Every coin movement is one transaction (txn_id) made of entries that add up
-- to zero: what leaves one account arrives in another. Balances are the sum of
-- an account's entries. profiles.coins is only a cached copy for fast reads.
--
-- Accounts
--   user:<profile id>   a person's wallet (may never go below zero)
--   idea:<idea id>      coins staked on an idea
--   system:mint         where new coins come from (welcome bonus, admin grants)
--   system:purchases    coins bought with real money (credited by a payment webhook)
--   system:boosts       where boost fees go
create table public.ledger_accounts (
  id             text primary key,
  kind           text not null check (kind in ('user', 'idea', 'system')),
  profile_id     uuid references public.profiles(id) on delete set null,
  idea_id        uuid references public.ideas(id) on delete set null,
  allow_negative boolean not null default false,
  created_at     timestamptz not null default now()
);
create unique index idx_ledger_accounts_profile on public.ledger_accounts (profile_id) where kind = 'user';

insert into public.ledger_accounts (id, kind, allow_negative) values
  ('system:mint', 'system', true),
  ('system:purchases', 'system', true),
  ('system:boosts', 'system', false);

create table public.ledger_entries (
  id         bigint generated always as identity primary key,
  txn_id     uuid not null,
  account_id text not null references public.ledger_accounts(id),
  amount     bigint not null check (amount <> 0), -- positive = coins in, negative = coins out
  kind       text not null,                       -- welcome_bonus | tip | stake | boost | grant | purchase | refund
  memo       text,
  ref        jsonb not null default '{}'::jsonb,   -- what it was for: {"idea_id": ...}, {"to": ...}, {"stripe_event": ...}
  created_by uuid,
  created_at timestamptz not null default now()
);
create index idx_ledger_entries_account on public.ledger_entries (account_id, created_at desc);
create index idx_ledger_entries_txn on public.ledger_entries (txn_id);
-- One external payment can only ever be credited once.
create unique index idx_ledger_entries_external_ref
  on public.ledger_entries ((ref->>'external_id'), account_id) where ref ? 'external_id';

create function public.woi_ledger_append_only()
returns trigger language plpgsql as $$
begin
  raise exception 'ledger entries are append-only; post a reversing transaction instead';
end $$;

create trigger trg_ledger_entries_append_only
before update or delete on public.ledger_entries
for each row execute function public.woi_ledger_append_only();

create trigger trg_ledger_entries_no_truncate
before truncate on public.ledger_entries
for each statement execute function public.woi_ledger_append_only();

-- Checked at commit: every transaction must balance to zero.
create function public.woi_ledger_check_balanced()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_sum bigint;
begin
  select coalesce(sum(amount), 0) into v_sum from public.ledger_entries where txn_id = new.txn_id;
  if v_sum <> 0 then
    raise exception 'ledger transaction % does not balance (sum = %)', new.txn_id, v_sum;
  end if;
  return null;
end $$;

create constraint trigger trg_ledger_entries_balanced
after insert on public.ledger_entries
deferrable initially deferred
for each row execute function public.woi_ledger_check_balanced();

-- Keep the cached wallet balance on the profile in step.
create function public.woi_ledger_sync_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.profiles p
  set coins = p.coins + new.amount
  from public.ledger_accounts a
  where a.id = new.account_id and a.kind = 'user' and p.id = a.profile_id;
  return null;
end $$;

create trigger trg_ledger_entries_sync_profile
after insert on public.ledger_entries
for each row execute function public.woi_ledger_sync_profile();

create view public.ledger_balances with (security_invoker = true) as
  select a.id as account_id, a.kind, a.profile_id, a.idea_id,
         coalesce(sum(e.amount), 0)::bigint as balance
  from public.ledger_accounts a
  left join public.ledger_entries e on e.account_id = a.id
  group by a.id;

create function public.woi_user_account(p_user_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_id text := 'user:' || p_user_id::text;
begin
  insert into public.ledger_accounts (id, kind, profile_id)
  values (v_id, 'user', p_user_id) on conflict (id) do nothing;
  return v_id;
end $$;

create function public.woi_idea_account(p_idea_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_id text := 'idea:' || p_idea_id::text;
begin
  insert into public.ledger_accounts (id, kind, idea_id)
  values (v_id, 'idea', p_idea_id) on conflict (id) do nothing;
  return v_id;
end $$;

-- The only way coins move. Not callable from the browser.
create function public.woi_transfer(
  p_from text, p_to text, p_amount bigint, p_kind text,
  p_memo text default null, p_ref jsonb default '{}'::jsonb
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_txn uuid := gen_random_uuid();
  v_allow_negative boolean;
  v_balance bigint;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be a positive whole number';
  end if;
  if p_from = p_to then
    raise exception 'cannot transfer to the same account';
  end if;

  -- Lock the paying account so two spends cannot both pass the balance check.
  select allow_negative into v_allow_negative
  from public.ledger_accounts where id = p_from for update;
  if not found then
    raise exception 'unknown account %', p_from;
  end if;
  perform 1 from public.ledger_accounts where id = p_to;
  if not found then
    raise exception 'unknown account %', p_to;
  end if;

  if not v_allow_negative then
    select coalesce(sum(amount), 0) into v_balance from public.ledger_entries where account_id = p_from;
    if v_balance < p_amount then
      raise exception 'insufficient coins' using errcode = 'P0001', hint = 'balance=' || v_balance;
    end if;
  end if;

  insert into public.ledger_entries (txn_id, account_id, amount, kind, memo, ref, created_by) values
    (v_txn, p_from, -p_amount, p_kind, p_memo, coalesce(p_ref, '{}'::jsonb), auth.uid()),
    (v_txn, p_to,    p_amount, p_kind, p_memo, coalesce(p_ref, '{}'::jsonb), auth.uid());
  return v_txn;
end $$;

-- Every new profile gets a wallet and a welcome bonus.
create function public.woi_profile_wallet()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_transfer('system:mint', public.woi_user_account(new.id), 100, 'welcome_bonus', 'Welcome to World of Ideas');
  return null;
end $$;

create trigger trg_profiles_wallet
after insert on public.profiles
for each row execute function public.woi_profile_wallet();

-- =============================================================================
-- 10. Auth hooks
-- =============================================================================
create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'username'),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- =============================================================================
-- 11. RPCs the app calls
-- =============================================================================
create function public.setup_profile(
  p_username text default null, p_display_name text default null, p_avatar_url text default null
)
returns public.profiles language plpgsql security definer set search_path = public as $$
declare v_row public.profiles;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  insert into public.profiles (id, display_name, avatar_url)
  values (auth.uid(), coalesce(p_display_name, p_username), p_avatar_url)
  on conflict (id) do update
    set display_name = coalesce(nullif(trim(coalesce(excluded.display_name, '')), ''), public.profiles.display_name),
        avatar_url   = coalesce(excluded.avatar_url, public.profiles.avatar_url)
  returning * into v_row;
  return v_row;
end $$;

create function public.fetch_ideas_feed(p_limit integer default 120)
returns setof public.ideas language sql stable set search_path = public as $$
  select * from public.ideas
  order by created_at desc
  limit least(greatest(coalesce(p_limit, 120), 1), 500);
$$;

-- Trending: recent votes, comments and shares, fading with age.
create function public.fetch_trending_ideas(p_limit integer default 20)
returns setof public.ideas language sql stable set search_path = public as $$
  select * from public.ideas
  order by (votes + comment_count * 2 + shares * 3 + 1)
           / power(extract(epoch from (now() - created_at)) / 3600 + 2, 1.5) desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

create function public.search_ideas(p_query text, p_limit integer default 30)
returns setof public.ideas language sql stable set search_path = public as $$
  select i.* from public.ideas i, websearch_to_tsquery('english', coalesce(p_query, '')) q
  where public.woi_idea_search_vector(i.title, i.description, i.markdown_body) @@ q
     or i.tags @> array[lower(trim(p_query))]
  order by ts_rank(public.woi_idea_search_vector(i.title, i.description, i.markdown_body), q) desc, i.votes desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

create function public.increment_idea_views(p_idea_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_views integer;
begin
  update public.ideas set view_count = view_count + 1 where id = p_idea_id
  returning view_count into v_views;
  return v_views;
end $$;

-- Votes. Clicking the same arrow twice removes the vote.
create function public.set_idea_vote(p_idea_id uuid, p_user_id uuid, p_direction int)
returns table (net_votes integer, my_vote integer)
language plpgsql security definer set search_path = public as $$
declare v_current int; v_next int; v_net int;
begin
  perform public.woi_assert_actor(p_user_id);
  if p_direction not in (-1, 1) then raise exception 'p_direction must be -1 or 1'; end if;

  select direction into v_current from public.idea_votes where user_id = p_user_id and idea_id = p_idea_id;
  if v_current = p_direction then
    delete from public.idea_votes where user_id = p_user_id and idea_id = p_idea_id;
    v_next := 0;
  else
    insert into public.idea_votes (idea_id, user_id, direction) values (p_idea_id, p_user_id, p_direction)
    on conflict (user_id, idea_id) do update set direction = excluded.direction;
    v_next := p_direction;
  end if;

  update public.ideas i
  set votes = i.base_votes + coalesce((select sum(direction) from public.idea_votes where idea_id = p_idea_id), 0)
  where i.id = p_idea_id
  returning i.votes into v_net;
  return query select v_net, v_next;
end $$;

create function public.set_discussion_vote(p_discussion_id uuid, p_user_id uuid, p_direction int)
returns table (net_votes integer, my_vote integer)
language plpgsql security definer set search_path = public as $$
declare v_current int; v_next int; v_net int;
begin
  perform public.woi_assert_actor(p_user_id);
  if p_direction not in (-1, 1) then raise exception 'p_direction must be -1 or 1'; end if;

  select direction into v_current from public.discussion_votes where user_id = p_user_id and discussion_id = p_discussion_id;
  if v_current = p_direction then
    delete from public.discussion_votes where user_id = p_user_id and discussion_id = p_discussion_id;
    v_next := 0;
  else
    insert into public.discussion_votes (discussion_id, user_id, direction) values (p_discussion_id, p_user_id, p_direction)
    on conflict (user_id, discussion_id) do update set direction = excluded.direction;
    v_next := p_direction;
  end if;

  update public.discussions d
  set votes = d.base_votes + coalesce((select sum(direction) from public.discussion_votes where discussion_id = p_discussion_id), 0)
  where d.id = p_discussion_id
  returning d.votes into v_net;
  return query select v_net, v_next;
end $$;

create function public.set_idea_comment_vote(p_comment_id uuid, p_user_id uuid, p_direction int)
returns table (net_votes integer, my_vote integer)
language plpgsql security definer set search_path = public as $$
declare v_current int; v_next int; v_net int;
begin
  perform public.woi_assert_actor(p_user_id);
  if p_direction not in (-1, 1) then raise exception 'p_direction must be -1 or 1'; end if;

  select direction into v_current from public.idea_comment_votes where user_id = p_user_id and comment_id = p_comment_id;
  if v_current = p_direction then
    delete from public.idea_comment_votes where user_id = p_user_id and comment_id = p_comment_id;
    v_next := 0;
  else
    insert into public.idea_comment_votes (comment_id, user_id, direction) values (p_comment_id, p_user_id, p_direction)
    on conflict (user_id, comment_id) do update set direction = excluded.direction;
    v_next := p_direction;
  end if;

  update public.idea_comments c
  set votes = coalesce((select sum(direction) from public.idea_comment_votes where comment_id = p_comment_id), 0)
  where c.id = p_comment_id
  returning c.votes into v_net;
  return query select v_net, v_next;
end $$;

create function public.set_discussion_comment_vote(p_comment_id uuid, p_user_id uuid, p_direction int)
returns table (net_votes integer, my_vote integer)
language plpgsql security definer set search_path = public as $$
declare v_current int; v_next int; v_net int;
begin
  perform public.woi_assert_actor(p_user_id);
  if p_direction not in (-1, 1) then raise exception 'p_direction must be -1 or 1'; end if;

  select vote_type into v_current from public.discussion_comment_votes where user_id = p_user_id and comment_id = p_comment_id;
  if v_current = p_direction then
    delete from public.discussion_comment_votes where user_id = p_user_id and comment_id = p_comment_id;
    v_next := 0;
  else
    insert into public.discussion_comment_votes (comment_id, user_id, vote_type) values (p_comment_id, p_user_id, p_direction)
    on conflict (user_id, comment_id) do update set vote_type = excluded.vote_type;
    v_next := p_direction;
  end if;

  update public.discussion_comments c
  set votes = coalesce((select sum(vote_type) from public.discussion_comment_votes where comment_id = p_comment_id), 0)
  where c.id = p_comment_id
  returning c.votes into v_net;
  return query select v_net, v_next;
end $$;

-- Rate limits: 5 ideas and 30 comments per 24 hours (staff are exempt).
create function public.can_create_idea(p_user_id uuid)
returns table (allowed boolean, remaining integer, limit_count integer, used_count integer)
language plpgsql security definer set search_path = public as $$
declare v_limit integer := 5; v_used integer := 0;
begin
  perform public.woi_assert_actor(p_user_id);
  if public.woi_is_admin_or_moderator(p_user_id) then
    return query select true, 9999, v_limit, 0; return;
  end if;
  select count(*)::int into v_used from public.ideas
  where author_id = p_user_id and created_at > now() - interval '24 hours';
  return query select (v_used < v_limit), greatest(v_limit - v_used, 0), v_limit, v_used;
end $$;

create function public.can_create_comment(p_user_id uuid)
returns table (allowed boolean, remaining integer, limit_count integer, used_count integer)
language plpgsql security definer set search_path = public as $$
declare v_limit integer := 30; v_used integer := 0;
begin
  perform public.woi_assert_actor(p_user_id);
  if public.woi_is_admin_or_moderator(p_user_id) then
    return query select true, 9999, v_limit, 0; return;
  end if;
  select (select count(*) from public.idea_comments where user_id = p_user_id and created_at > now() - interval '24 hours')
       + (select count(*) from public.discussion_comments where user_id = p_user_id and created_at > now() - interval '24 hours')
  into v_used;
  return query select (v_used < v_limit), greatest(v_limit - v_used, 0), v_limit, v_used;
end $$;

create function public.add_idea_comment(p_idea_id uuid, p_text text, p_parent_id uuid default null)
returns public.idea_comments language plpgsql security definer set search_path = public as $$
declare
  v_me public.profiles;
  v_row public.idea_comments;
  v_allowed boolean;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if not found then raise exception 'not signed in'; end if;
  if v_me.is_banned then raise exception 'this account is banned'; end if;
  if length(trim(coalesce(p_text, ''))) = 0 then raise exception 'comment is empty'; end if;

  select allowed into v_allowed from public.can_create_comment(v_me.id);
  if not v_allowed then raise exception 'daily comment limit reached'; end if;

  insert into public.idea_comments (idea_id, user_id, parent_id, text, author, author_avatar)
  values (p_idea_id, v_me.id, p_parent_id, trim(p_text), v_me.display_name, v_me.avatar_url)
  returning * into v_row;
  return v_row;
end $$;

create function public.increment_idea_shares_limited(p_idea_id uuid, p_user_id uuid)
returns table (incremented boolean, remaining_cooldown_seconds integer, shares integer)
language plpgsql security definer set search_path = public as $$
declare v_bucket timestamptz := date_trunc('hour', now()); v_shares integer;
begin
  perform public.woi_assert_actor(p_user_id);
  begin
    insert into public.idea_share_events (user_id, idea_id, hour_bucket) values (p_user_id, p_idea_id, v_bucket);
    update public.ideas i set shares = i.shares + 1 where i.id = p_idea_id returning i.shares into v_shares;
    return query select true, 0, coalesce(v_shares, 0);
  exception when unique_violation then
    select i.shares into v_shares from public.ideas i where i.id = p_idea_id;
    return query select false,
      greatest(0, extract(epoch from ((v_bucket + interval '1 hour') - now()))::int),
      coalesce(v_shares, 0);
  end;
end $$;

-- Influence = how much someone has contributed.
create function public.recalc_profile_influence_v2(p_user_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_score integer;
begin
  select (select count(*) from public.ideas where author_id = p_user_id)
       + (select count(*) from public.idea_comments where user_id = p_user_id)
       + (select count(*) from public.discussion_comments where user_id = p_user_id)
       + (select count(*) from public.guides where author_id = p_user_id)
       + (select count(*) from public.guide_comments where user_id = p_user_id)
  into v_score;
  update public.profiles set influence = v_score where id = p_user_id and influence is distinct from v_score;
  return v_score;
end $$;

create function public.recalc_profile_influence_from_votes(p_user_id uuid)
returns integer language sql security definer set search_path = public as $$
  select public.recalc_profile_influence_v2(p_user_id);
$$;

create function public.recalc_all_profiles_influence_v2()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; v_count integer := 0;
begin
  for r in select id from public.profiles loop
    perform public.recalc_profile_influence_v2(r.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Staff actions.
create function public.set_user_role(p_target_user_id uuid, p_new_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  if p_new_role not in ('user', 'moderator', 'admin') then
    raise exception 'unknown role %', p_new_role;
  end if;
  update public.profiles set role = p_new_role where id = p_target_user_id;
end $$;

create function public.set_user_banned_status(p_target_user_id uuid, p_banned boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'forbidden: staff only';
  end if;
  if public.woi_is_admin(p_target_user_id) and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: only an admin can ban an admin';
  end if;
  update public.profiles
  set is_banned  = coalesce(p_banned, false),
      status     = case when coalesce(p_banned, false) then 'banned' else 'active' end,
      ban_reason = case when coalesce(p_banned, false) then p_reason else null end,
      banned_at  = case when coalesce(p_banned, false) then now() else null end
  where id = p_target_user_id;
end $$;

-- Coins.
create function public.tip_user(p_to_id uuid, p_amount bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_me public.profiles; v_balance bigint;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if not found then raise exception 'not signed in'; end if;
  if v_me.is_banned then raise exception 'this account is banned'; end if;
  if p_to_id = v_me.id then raise exception 'you cannot tip yourself'; end if;
  perform 1 from public.profiles where id = p_to_id;
  if not found then raise exception 'unknown recipient'; end if;

  perform public.woi_transfer(public.woi_user_account(v_me.id), public.woi_user_account(p_to_id),
                              p_amount, 'tip', null, jsonb_build_object('from', v_me.id, 'to', p_to_id));
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (p_to_id, v_me.id, 'tip', v_me.display_name || ' tipped you ' || p_amount || ' coins!', '/profile/' || v_me.id);

  select coins into v_balance from public.profiles where id = v_me.id;
  return v_balance;
end $$;

create function public.stake_on_idea(p_idea_id uuid, p_amount bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_me public.profiles; v_idea public.ideas; v_balance bigint;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if not found then raise exception 'not signed in'; end if;
  if v_me.is_banned then raise exception 'this account is banned'; end if;
  select * into v_idea from public.ideas where id = p_idea_id;
  if not found then raise exception 'unknown idea'; end if;

  perform public.woi_transfer(public.woi_user_account(v_me.id), public.woi_idea_account(p_idea_id),
                              p_amount, 'stake', null, jsonb_build_object('idea_id', p_idea_id));
  insert into public.stakes (user_id, idea_id, amount) values (v_me.id, p_idea_id, p_amount);
  if v_idea.author_id is not null and v_idea.author_id <> v_me.id then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_idea.author_id, v_me.id, 'stake',
            v_me.display_name || ' staked ' || p_amount || ' coins on your idea "' || v_idea.title || '"!',
            '/?idea=' || p_idea_id);
  end if;

  select coins into v_balance from public.profiles where id = v_me.id;
  return v_balance;
end $$;

create function public.boost_idea(p_idea_id uuid)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_me public.profiles; v_balance bigint; v_cost constant bigint := 5;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if not found then raise exception 'not signed in'; end if;
  if v_me.is_banned then raise exception 'this account is banned'; end if;
  perform 1 from public.ideas where id = p_idea_id;
  if not found then raise exception 'unknown idea'; end if;

  perform public.woi_transfer(public.woi_user_account(v_me.id), 'system:boosts',
                              v_cost, 'boost', null, jsonb_build_object('idea_id', p_idea_id));
  update public.ideas
  set boosters = case when boosters @> to_jsonb(v_me.id::text) then boosters
                      else boosters || to_jsonb(v_me.id::text) end
  where id = p_idea_id;

  select coins into v_balance from public.profiles where id = v_me.id;
  return v_balance;
end $$;

create function public.admin_grant_coins(p_user_id uuid, p_amount bigint, p_memo text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_balance bigint;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
  perform public.woi_transfer('system:mint', public.woi_user_account(p_user_id), p_amount, 'grant', p_memo);
  select coins into v_balance from public.profiles where id = p_user_id;
  return v_balance;
end $$;

-- For a payment webhook (service role only): credit coins bought with real
-- money. p_external_id is the payment provider's event id; replaying the same
-- event is a no-op.
create function public.credit_purchase(p_user_id uuid, p_amount bigint, p_external_id text, p_memo text default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'forbidden: service role only';
  end if;
  if exists (select 1 from public.ledger_entries where ref->>'external_id' = p_external_id) then
    return false;
  end if;
  perform public.woi_transfer('system:purchases', public.woi_user_account(p_user_id), p_amount, 'purchase',
                              p_memo, jsonb_build_object('external_id', p_external_id));
  return true;
end $$;

-- =============================================================================
-- 12. Row-level security
-- =============================================================================
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- profiles
create policy profiles_select_public on public.profiles for select using (true);
create policy profiles_insert_self on public.profiles for insert to authenticated with check (id = auth.uid());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ideas
create policy ideas_select_public on public.ideas for select using (true);
create policy ideas_insert_owner on public.ideas for insert to authenticated
  with check (author_id = auth.uid() and public.woi_can_post());
create policy ideas_update_owner on public.ideas for update to authenticated
  using (author_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()))
  with check (author_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
create policy ideas_delete_owner on public.ideas for delete to authenticated
  using (author_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

-- votes: readable by everyone, written only as yourself
create policy idea_votes_select on public.idea_votes for select using (true);
create policy idea_votes_write on public.idea_votes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy idea_comment_votes_select on public.idea_comment_votes for select using (true);
create policy idea_comment_votes_write on public.idea_comment_votes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy discussion_votes_select on public.discussion_votes for select using (true);
create policy discussion_votes_write on public.discussion_votes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy discussion_comment_votes_select on public.discussion_comment_votes for select using (true);
create policy discussion_comment_votes_write on public.discussion_comment_votes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy guide_votes_select on public.guide_votes for select using (true);
create policy guide_votes_write on public.guide_votes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy feasibility_votes_select on public.feasibility_votes for select using (true);
create policy feasibility_votes_write on public.feasibility_votes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- comments
create policy idea_comments_select on public.idea_comments for select using (true);
create policy idea_comments_insert on public.idea_comments for insert to authenticated
  with check (user_id = auth.uid() and public.woi_can_post());
create policy idea_comments_update on public.idea_comments for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy idea_comments_delete on public.idea_comments for delete to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

create policy discussion_comments_select on public.discussion_comments for select using (true);
create policy discussion_comments_insert on public.discussion_comments for insert to authenticated
  with check (user_id = auth.uid() and public.woi_can_post());
create policy discussion_comments_update on public.discussion_comments for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy discussion_comments_delete on public.discussion_comments for delete to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

create policy guide_comments_select on public.guide_comments for select using (true);
create policy guide_comments_insert on public.guide_comments for insert to authenticated
  with check (user_id = auth.uid() and public.woi_can_post());
create policy guide_comments_delete on public.guide_comments for delete to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

-- discussions and guides
create policy discussions_select on public.discussions for select using (true);
create policy discussions_insert on public.discussions for insert to authenticated
  with check (author_id = auth.uid() and public.woi_can_post());
create policy discussions_update on public.discussions for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy discussions_delete on public.discussions for delete to authenticated
  using (author_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

create policy guides_select on public.guides for select using (true);
create policy guides_insert on public.guides for insert to authenticated
  with check (author_id = auth.uid() and public.woi_can_post());
create policy guides_update on public.guides for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy guides_delete on public.guides for delete to authenticated
  using (author_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

-- things attached to an idea
create policy idea_wiki_entries_select on public.idea_wiki_entries for select using (true);
create policy idea_wiki_entries_insert on public.idea_wiki_entries for insert to authenticated
  with check (user_id = auth.uid() and public.woi_can_post());
create policy idea_wiki_entries_delete on public.idea_wiki_entries for delete to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

create policy resources_select on public.resources for select using (true);
create policy resources_insert on public.resources for insert to authenticated
  with check (pledged_by = auth.uid() and public.woi_can_post());
create policy resources_update on public.resources for update to authenticated
  using (pledged_by = auth.uid() or exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = auth.uid()))
  with check (pledged_by = auth.uid() or exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = auth.uid()));

create policy applications_select on public.applications for select using (true);
create policy applications_insert on public.applications for insert to authenticated
  with check (applicant_id = auth.uid() and public.woi_can_post());
create policy applications_update on public.applications for update to authenticated
  using (exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = auth.uid()))
  with check (exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = auth.uid()));

create policy red_team_select on public.red_team_analyses for select using (true);
create policy red_team_insert on public.red_team_analyses for insert to authenticated
  with check (user_id = auth.uid() and public.woi_can_post());
-- The app still counts red-team votes in the browser, so any signed-in user may update.
create policy red_team_update on public.red_team_analyses for update to authenticated
  using (public.woi_can_post()) with check (public.woi_can_post());

create policy ama_select on public.ama_questions for select using (true);
create policy ama_insert on public.ama_questions for insert to authenticated
  with check (asker_id = auth.uid() and public.woi_can_post());
create policy ama_answer on public.ama_questions for update to authenticated
  using (exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = auth.uid()))
  with check (exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = auth.uid()));

create policy chat_messages_select on public.chat_messages for select using (true);
create policy chat_messages_insert on public.chat_messages for insert to authenticated
  with check (user_id = auth.uid() and public.woi_can_post());

create policy saved_ideas_select on public.saved_ideas for select using (true);
create policy saved_ideas_write on public.saved_ideas for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- stakes are written only by stake_on_idea()
create policy stakes_select on public.stakes for select using (true);

-- social
create policy follows_select on public.follows for select using (true);
create policy follows_write on public.follows for all to authenticated
  using (follower_id = auth.uid()) with check (follower_id = auth.uid());

create policy user_blocks_own on public.user_blocks for all to authenticated
  using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

create policy messages_select on public.messages for select to authenticated
  using (from_id = auth.uid() or to_id = auth.uid());
create policy messages_insert on public.messages for insert to authenticated
  with check (from_id = auth.uid() and public.woi_can_post() and not public.woi_is_blocked(to_id, auth.uid()));
create policy messages_mark_read on public.messages for update to authenticated
  using (to_id = auth.uid()) with check (to_id = auth.uid());

create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_insert on public.notifications for insert to authenticated
  with check (public.woi_can_post() and (actor_id is null or actor_id = auth.uid())
              and not public.woi_is_blocked(user_id, auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy activity_log_select on public.activity_log for select using (true);

-- moderation
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());
create policy reports_select on public.reports for select to authenticated
  using (reporter_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
create policy reports_review on public.reports for update to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid())) with check (public.woi_is_admin_or_moderator(auth.uid()));

create policy category_requests_select on public.category_requests for select using (true);
create policy category_requests_insert on public.category_requests for insert to authenticated
  with check (requester_id = auth.uid() and public.woi_can_post());
create policy category_requests_review on public.category_requests for update to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid())) with check (public.woi_is_admin_or_moderator(auth.uid()));

create policy user_action_events_select_own on public.user_action_events for select to authenticated using (user_id = auth.uid());
create policy user_action_events_insert_own on public.user_action_events for insert to authenticated with check (user_id = auth.uid());
create policy idea_share_events_select_own on public.idea_share_events for select to authenticated using (user_id = auth.uid());
create policy influence_weights_select on public.influence_weights for select using (true);

-- clubs
create policy groups_select on public.groups for select
  using (is_public or public.is_group_member(id, auth.uid()));
create policy groups_insert on public.groups for insert to authenticated
  with check (leader_id = auth.uid() and public.woi_can_post());
create policy groups_update on public.groups for update to authenticated
  using (leader_id = auth.uid()) with check (leader_id = auth.uid());
create policy groups_delete on public.groups for delete to authenticated
  using (leader_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));

create policy group_members_select on public.group_members for select using (true);
-- Join as a plain member yourself, or be added by the club leader.
create policy group_members_insert on public.group_members for insert to authenticated
  with check (
    (user_id = auth.uid() and role = 'member')
    or exists (select 1 from public.groups g where g.id = group_id and g.leader_id = auth.uid())
  );
create policy group_members_update on public.group_members for update to authenticated
  using (exists (select 1 from public.groups g where g.id = group_id and g.leader_id = auth.uid()))
  with check (exists (select 1 from public.groups g where g.id = group_id and g.leader_id = auth.uid()));
create policy group_members_delete on public.group_members for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.groups g where g.id = group_id and g.leader_id = auth.uid()));

create policy group_invites_select on public.group_invites for select to authenticated
  using (invited_user_id = auth.uid() or invited_by = auth.uid() or public.can_moderate_group(group_id, auth.uid()));
create policy group_invites_insert on public.group_invites for insert to authenticated
  with check (public.can_moderate_group(group_id, auth.uid()));
create policy group_invites_update on public.group_invites for update to authenticated
  using (invited_user_id = auth.uid() or public.can_moderate_group(group_id, auth.uid()))
  with check (invited_user_id = auth.uid() or public.can_moderate_group(group_id, auth.uid()));

create policy group_posts_select on public.group_posts for select
  using (exists (select 1 from public.groups g where g.id = group_id and g.is_public)
         or public.is_group_member(group_id, auth.uid()));
create policy group_posts_insert on public.group_posts for insert to authenticated
  with check (author_id = auth.uid() and public.is_group_member(group_id, auth.uid()) and public.woi_can_post());
create policy group_posts_delete on public.group_posts for delete to authenticated
  using (author_id = auth.uid() or public.can_moderate_group(group_id, auth.uid()));

create policy group_idea_links_select on public.group_idea_links for select using (true);
create policy group_idea_links_insert on public.group_idea_links for insert to authenticated
  with check (public.can_moderate_group(group_id, auth.uid()));

create policy group_wikis_select on public.group_wikis for select
  using (exists (select 1 from public.groups g where g.id = group_id and g.is_public)
         or public.is_group_member(group_id, auth.uid()));
create policy group_wikis_write on public.group_wikis for all to authenticated
  using (public.can_moderate_group(group_id, auth.uid()))
  with check (public.can_moderate_group(group_id, auth.uid()));

create policy group_chat_messages_select on public.group_chat_messages for select to authenticated
  using (public.is_group_member(group_id, auth.uid()));
create policy group_chat_messages_insert on public.group_chat_messages for insert to authenticated
  with check (user_id = auth.uid() and public.is_group_member(group_id, auth.uid()) and public.woi_can_post());

create policy group_media_select on public.group_media for select
  using (exists (select 1 from public.groups g where g.id = group_id and g.is_public)
         or public.is_group_member(group_id, auth.uid()));
create policy group_media_insert on public.group_media for insert to authenticated
  with check (user_id = auth.uid() and public.is_group_member(group_id, auth.uid()) and public.woi_can_post());

-- ledger: you can read your own wallet; staff can read everything; nobody writes directly
create policy ledger_accounts_select on public.ledger_accounts for select to authenticated
  using (profile_id = auth.uid() or kind <> 'user' or public.woi_is_admin(auth.uid()));
create policy ledger_entries_select on public.ledger_entries for select to authenticated
  using (account_id = 'user:' || auth.uid()::text or public.woi_is_admin(auth.uid()));

-- =============================================================================
-- 13. Grants
-- =============================================================================
-- Supabase grants everything to anon/authenticated by default; start from nothing.
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- The ledger and the tables behind counters are written only by functions.
revoke insert, update, delete on public.ledger_accounts, public.ledger_entries, public.stakes,
  public.activity_log, public.idea_share_events, public.influence_weights from authenticated;
revoke select on public.ledger_accounts, public.ledger_entries, public.ledger_balances,
  public.messages, public.notifications, public.reports, public.user_action_events,
  public.idea_share_events, public.user_blocks, public.group_invites, public.group_chat_messages from anon;

-- Functions are callable by everyone by default; lock the internal ones down.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function
  public.woi_is_admin_or_moderator(uuid), public.woi_is_admin(uuid), public.woi_can_post(),
  public.woi_is_blocked(uuid, uuid), public.is_group_member(uuid, uuid), public.can_moderate_group(uuid, uuid),
  public.woi_idea_search_vector(text, text, text),
  public.fetch_ideas_feed(integer), public.fetch_trending_ideas(integer), public.search_ideas(text, integer),
  public.increment_idea_views(uuid), public.recalc_profile_influence_v2(uuid),
  public.recalc_profile_influence_from_votes(uuid)
  to anon, authenticated;
grant execute on function
  public.setup_profile(text, text, text),
  public.set_idea_vote(uuid, uuid, int), public.set_discussion_vote(uuid, uuid, int),
  public.set_idea_comment_vote(uuid, uuid, int), public.set_discussion_comment_vote(uuid, uuid, int),
  public.can_create_idea(uuid), public.can_create_comment(uuid),
  public.add_idea_comment(uuid, text, uuid), public.increment_idea_shares_limited(uuid, uuid),
  public.set_user_role(uuid, text), public.set_user_banned_status(uuid, boolean, text),
  public.tip_user(uuid, bigint), public.stake_on_idea(uuid, bigint), public.boost_idea(uuid),
  public.admin_grant_coins(uuid, bigint, text)
  to authenticated;

-- =============================================================================
-- 14. Storage (skipped when run outside Supabase)
-- =============================================================================
do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    raise notice 'storage schema not found; skipping buckets';
    return;
  end if;

  insert into storage.buckets (id, name, public) values
    ('avatars', 'avatars', true),
    ('idea-images', 'idea-images', true)
  on conflict (id) do nothing;

  -- Avatars live under a folder named after the user's id.
  execute $p$create policy woi_avatars_read on storage.objects for select using (bucket_id = 'avatars')$p$;
  execute $p$create policy woi_avatars_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute $p$create policy woi_avatars_update on storage.objects for update to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute $p$create policy woi_avatars_delete on storage.objects for delete to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;

  -- Idea images are filed under the idea id; only the uploader may change them.
  execute $p$create policy woi_idea_images_read on storage.objects for select using (bucket_id = 'idea-images')$p$;
  execute $p$create policy woi_idea_images_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'idea-images')$p$;
  execute $p$create policy woi_idea_images_update on storage.objects for update to authenticated
    using (bucket_id = 'idea-images' and owner = auth.uid())$p$;
  execute $p$create policy woi_idea_images_delete on storage.objects for delete to authenticated
    using (bucket_id = 'idea-images' and owner = auth.uid())$p$;
end $$;

notify pgrst, 'reload schema';
