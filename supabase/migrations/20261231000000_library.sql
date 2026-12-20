-- Library: For You preferences, saved items and member suggestions.
--
-- The curated catalogue (flagship plans, guides, open blueprints, inventions,
-- planning tools, app build briefs) lives in the repo at src/data/library/ so it
-- is reviewed like code and works with no database. These tables hold what
-- members add on top: what they are here to do, what they saved, and resources
-- they suggest for the Library, which staff approve before anyone else sees them.

-- 1. What a member is here to do, and the themes they care about. Owner only.
create table public.library_prefs (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  lenses     text[] not null default '{}',
  themes     text[] not null default '{}',
  updated_at timestamptz not null default now(),
  constraint library_prefs_lenses_ok check (
    lenses <@ array['maker','builder','organizer','learner','educator','developer','grower','city','funder','researcher']::text[]
    and cardinality(lenses) <= 4),
  constraint library_prefs_themes_ok check (
    themes <@ array['planet','health','cities','civic','learning','economy','tech','culture','community']::text[]
    and cardinality(themes) <= 9)
);
alter table public.library_prefs enable row level security;
create policy library_prefs_own_select on public.library_prefs for select using (user_id = auth.uid());
create policy library_prefs_own_insert on public.library_prefs for insert with check (user_id = auth.uid());
create policy library_prefs_own_update on public.library_prefs for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy library_prefs_own_delete on public.library_prefs for delete using (user_id = auth.uid());

-- 2. Saved Library items (curated ids like 'wikihouse' or 'plan:solar-commons',
--    or 's:<uuid>' for an approved suggestion). Owner only.
create table public.library_saves (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  item_id    text not null check (item_id ~ '^[a-z0-9:_-]{2,80}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table public.library_saves enable row level security;
create policy library_saves_own_select on public.library_saves for select using (user_id = auth.uid());
create policy library_saves_own_insert on public.library_saves for insert with check (user_id = auth.uid());
create policy library_saves_own_delete on public.library_saves for delete using (user_id = auth.uid());

-- A member can save up to 500 items.
create function public.woi_library_saves_cap()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.library_saves where user_id = new.user_id) >= 500 then
    raise exception using errcode = 'P0429', message = 'You can save up to 500 Library items. Remove some first.';
  end if;
  return new;
end $$;
create trigger trg_library_saves_cap before insert on public.library_saves
  for each row execute function public.woi_library_saves_cap();

-- 3. Member suggestions. Visible to everyone once approved; until then only to
--    the person who suggested it and to staff.
create table public.library_suggestions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind        text not null check (kind in ('guide','invention','blueprint','planning','tool','data','course','build')),
  title       text not null check (char_length(btrim(title)) between 3 and 120),
  url         text not null check (url ~* '^https://[^\s/$.?#][^\s]*$' and char_length(url) <= 500),
  summary     text not null check (char_length(btrim(summary)) between 10 and 400),
  themes      text[] not null default '{}' check (
                themes <@ array['planet','health','cities','civic','learning','economy','tech','culture','community']::text[]
                and cardinality(themes) between 1 and 3),
  license     text check (license is null or char_length(license) <= 60),
  status      text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text check (review_note is null or char_length(review_note) <= 300),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now()
);
create index idx_library_suggestions_status on public.library_suggestions (status, created_at desc);
create index idx_library_suggestions_user on public.library_suggestions (user_id, created_at desc);
alter table public.library_suggestions enable row level security;

create policy library_suggestions_read on public.library_suggestions for select using (
  status = 'approved' or user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid())
);
-- Members add their own, always as pending, and only when not banned.
create policy library_suggestions_insert on public.library_suggestions for insert with check (
  user_id = auth.uid() and status = 'pending' and reviewed_by is null and reviewed_at is null and review_note is null
  and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_banned)
);
-- Members may withdraw their own pending suggestion. No direct updates: staff
-- decide through library_review_suggestion().
create policy library_suggestions_delete on public.library_suggestions for delete using (
  (user_id = auth.uid() and status = 'pending') or public.woi_is_admin_or_moderator(auth.uid())
);

-- Up to 5 suggestions a day and 20 waiting at once (staff exempt).
create function public.woi_library_suggestion_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.woi_is_admin_or_moderator(new.user_id) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('woi_library_suggest'), hashtext(new.user_id::text));
  if (select count(*) from public.library_suggestions where user_id = new.user_id and created_at > now() - interval '1 day') >= 5 then
    raise exception using errcode = 'P0429', message = 'rate limit: you can suggest up to 5 Library resources per day. Please try again later.';
  end if;
  if (select count(*) from public.library_suggestions where user_id = new.user_id and status = 'pending') >= 20 then
    raise exception using errcode = 'P0429', message = 'You have 20 suggestions waiting for review. Please wait for those first.';
  end if;
  return new;
end $$;
create trigger trg_library_suggestions_limit before insert on public.library_suggestions
  for each row execute function public.woi_library_suggestion_limit();

-- Staff approve or reject. Returns the updated row.
create function public.library_review_suggestion(p_id uuid, p_decision text, p_note text default null)
returns public.library_suggestions
language plpgsql security definer set search_path = public as $$
declare r public.library_suggestions;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception using errcode = '42501', message = 'Only staff can review Library suggestions.';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;
  update public.library_suggestions
     set status = p_decision, review_note = nullif(left(btrim(coalesce(p_note, '')), 300), ''),
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_id
  returning * into r;
  if r.id is null then
    raise exception 'Suggestion not found';
  end if;
  return r;
end $$;

-- Which moderator reviewed a suggestion is not public.
revoke select on public.library_suggestions from anon, authenticated;
grant select (id, user_id, kind, title, url, summary, themes, license, status, review_note, reviewed_at, created_at)
  on public.library_suggestions to anon, authenticated;

revoke execute on function public.woi_library_saves_cap() from public, anon, authenticated;
revoke execute on function public.woi_library_suggestion_limit() from public, anon, authenticated;
revoke execute on function public.library_review_suggestion(uuid, text, text) from public, anon;
grant execute on function public.library_review_suggestion(uuid, text, text) to authenticated;
