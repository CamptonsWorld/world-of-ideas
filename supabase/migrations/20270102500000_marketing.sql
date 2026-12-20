-- World of Ideas: the Marketing tab in Founder home.
--
-- Builds on the campaign board (launch_campaign_items, 20261228000000_founder_home.sql):
--   1. launch_campaign_items gains the post itself: its text, the community it
--      goes to, when it is scheduled, when it went live and the idea it links.
--   2. marketing_post_checks: the numbers for a live post, entered by hand
--      after 2 hours, a day and a week, so the tab can show what changed.
--   3. marketing_communities: each subreddit or group, its self-promotion
--      rule, warm-up comments so far and how long to wait between posts.
--   4. marketing_overview(): everything the tab shows, in one call.
--
-- Posting stays manual: nothing here posts anywhere. Admins only.

-- -----------------------------------------------------------------------------
-- 1. The post on each campaign item
-- -----------------------------------------------------------------------------
alter table public.launch_campaign_items
  add column body         text not null default '' check (char_length(body) <= 10000),
  add column community    text not null default '' check (char_length(community) <= 80),
  add column scheduled_at timestamptz,
  add column posted_at    timestamptz,
  add column idea_link    text check (idea_link is null or idea_link ~ '^https://');

create index launch_campaign_items_community on public.launch_campaign_items (lower(community), posted_at desc)
  where community <> '';

-- Moving an item to "live" stamps when it went live, once.
create function public.woi_campaign_posted_at()
returns trigger language plpgsql as $$
begin
  if new.status in ('live', 'done') and new.posted_at is null then
    new.posted_at := now();
  end if;
  return new;
end $$;
create trigger launch_campaign_items_posted_at before insert or update on public.launch_campaign_items
for each row execute function public.woi_campaign_posted_at();

-- -----------------------------------------------------------------------------
-- 2. Numbers for a live post
-- -----------------------------------------------------------------------------
create table public.marketing_post_checks (
  id          bigserial primary key,
  item_id     uuid not null references public.launch_campaign_items(id) on delete cascade,
  checked_at  timestamptz not null default now(),
  likes       integer not null default 0 check (likes >= 0),     -- likes or upvotes
  comments    integer not null default 0 check (comments >= 0),
  shares      integer not null default 0 check (shares >= 0),    -- reposts, quotes, crossposts
  views       integer check (views is null or views >= 0),
  note        text not null default '' check (char_length(note) <= 500),
  created_by  uuid references public.profiles(id) on delete set null default auth.uid()
);
create index marketing_post_checks_item on public.marketing_post_checks (item_id, checked_at desc);
alter table public.marketing_post_checks enable row level security;
create policy marketing_checks_admin_read on public.marketing_post_checks for select to authenticated using (public.woi_is_admin(auth.uid()));
create policy marketing_checks_admin_insert on public.marketing_post_checks for insert to authenticated with check (public.woi_is_admin(auth.uid()));
create policy marketing_checks_admin_delete on public.marketing_post_checks for delete to authenticated using (public.woi_is_admin(auth.uid()));
revoke all on public.marketing_post_checks from anon;

-- -----------------------------------------------------------------------------
-- 3. Communities: subreddits, groups and other places we post
-- -----------------------------------------------------------------------------
create table public.marketing_communities (
  id              uuid primary key default gen_random_uuid(),
  platform        text not null default 'reddit' check (platform in ('reddit', 'x', 'facebook', 'discord', 'linkedin', 'other')),
  name            text not null check (char_length(name) between 2 and 80),
  promo_rule      text not null default 'unknown' check (promo_rule in ('allowed', 'thread_only', 'not_allowed', 'unknown')),
  rules           text not null default '' check (char_length(rules) <= 2000),
  fits            text not null default '' check (char_length(fits) <= 300),
  cooldown_days   integer not null default 30 check (cooldown_days between 1 and 365),
  warmup_target   integer not null default 10 check (warmup_target between 0 and 200),
  warmup_comments integer not null default 0 check (warmup_comments >= 0),
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index marketing_communities_name on public.marketing_communities (platform, lower(name));
alter table public.marketing_communities enable row level security;
create policy marketing_communities_admin_read on public.marketing_communities for select to authenticated using (public.woi_is_admin(auth.uid()));
create policy marketing_communities_admin_insert on public.marketing_communities for insert to authenticated with check (public.woi_is_admin(auth.uid()));
create policy marketing_communities_admin_update on public.marketing_communities for update to authenticated
  using (public.woi_is_admin(auth.uid())) with check (public.woi_is_admin(auth.uid()));
create policy marketing_communities_admin_delete on public.marketing_communities for delete to authenticated using (public.woi_is_admin(auth.uid()));
revoke all on public.marketing_communities from anon;
create trigger marketing_communities_touch before update on public.marketing_communities
for each row execute function public.woi_touch_updated_at();

-- The starting set from the launch and growth campaign plan. Rules change:
-- check each sidebar before the first post and note it here.
insert into public.marketing_communities (platform, name, promo_rule, fits, rules) values
  ('reddit', 'r/SideProject',       'allowed',     'Building World of Ideas itself', ''),
  ('reddit', 'r/startups',          'thread_only', 'The founder story', 'Only inside the recurring "Share Your Startup" thread.'),
  ('reddit', 'r/AlphaAndBetaUsers', 'allowed',     'Early testers before the public launch', ''),
  ('reddit', 'r/solarpunk',         'unknown',     'Solar, community energy and green-city ideas', ''),
  ('reddit', 'r/urbanplanning',     'unknown',     'City fixes', ''),
  ('reddit', 'r/ZeroWaste',         'unknown',     'Repair, reuse and cleanup ideas', ''),
  ('reddit', 'r/sustainability',    'unknown',     'Repair, reuse and cleanup ideas', ''),
  ('reddit', 'r/volunteer',         'unknown',     'Volunteer days with a date and place', ''),
  ('reddit', 'r/InternetIsBeautiful', 'unknown',   'The globe of ideas, after the public launch', '')
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- 4. Everything the Marketing tab shows
-- -----------------------------------------------------------------------------
create function public.marketing_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(to_jsonb(c)
               || jsonb_build_object(
                    'signups', public.woi_signups_by_code(c.share_code),
                    'checks', coalesce((
                      select jsonb_agg(to_jsonb(k) - 'created_by' order by k.checked_at desc)
                      from (select * from public.marketing_post_checks k2 where k2.item_id = c.id
                            order by k2.checked_at desc limit 10) k), '[]'::jsonb))
               order by coalesce(c.scheduled_at, c.posted_at, c.due_date::timestamptz, c.created_at) desc)
      from public.launch_campaign_items c), '[]'::jsonb),
    'communities', coalesce((
      select jsonb_agg(to_jsonb(m)
               || jsonb_build_object(
                    'last_posted_at', l.last_posted_at,
                    'next_ok_at', case when l.last_posted_at is null then null
                                       else l.last_posted_at + make_interval(days => m.cooldown_days) end)
               order by m.active desc, m.platform, lower(m.name))
      from public.marketing_communities m
      left join lateral (
        select max(c.posted_at) as last_posted_at from public.launch_campaign_items c
        where lower(c.community) = lower(m.name) and c.posted_at is not null
      ) l on true), '[]'::jsonb),
    'now', now()
  );
end $$;
revoke execute on function public.marketing_overview() from anon;
