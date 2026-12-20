-- =============================================================================
-- World of Ideas: sign in with Google, Apple, GitHub, Discord, X and email links
-- =============================================================================
-- Social and magic-link sign-ups don't go through the sign-up form, so they
-- arrive without an age band and with whatever name the provider sends. This:
--   1. names new profiles from the provider's fields (full_name, name,
--      user_name, preferred_username) and uses its picture, still through the
--      protected-name check in woi_identity_problem();
--   2. lets a signed-in member set their own age band once, from the
--      "Finish setting up" step (woi_set_age_band never overwrites a band);
--   3. lets a brand-new account with no age band delete itself when the person
--      says they are under 13, so we keep nothing about them.
-- Paused sign-ups still stop social accounts too: woi_signup_guard runs on
-- every insert into auth.users, whichever way the account was made.
-- =============================================================================

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_meta   jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name   text;
  v_avatar text;
begin
  v_name := nullif(trim(coalesce(
    v_meta->>'display_name',
    v_meta->>'username',
    v_meta->>'full_name',
    v_meta->>'name',
    v_meta->>'user_name',
    v_meta->>'preferred_username',
    v_meta->>'nickname'
  )), '');
  if v_name is not null then
    v_name := left(v_name, 50);
    if public.woi_identity_problem(v_name, new.id, 'display_name') is not null then
      v_name := null;
    end if;
  end if;
  v_avatar := nullif(trim(coalesce(v_meta->>'avatar_url', v_meta->>'picture')), '');
  if v_avatar is not null and v_avatar !~ '^https://' then
    v_avatar := null;
  end if;
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, v_name, v_avatar)
  on conflict (id) do nothing;
  return new;
end $$;

-- "Finish setting up": the member picks 13-17 or 18+. Only the first answer
-- counts; changing it afterwards goes through the team.
create or replace function public.set_my_age_band(p_band text)
returns text language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if p_band is null or p_band not in ('13-17', '18+') then
    raise exception 'Pick 13 to 17, or 18 or older.';
  end if;
  perform public.woi_set_age_band(auth.uid(), p_band);
  return public.woi_age_band(auth.uid());
end $$;

-- Under 13: remove the account that was just made. Only for accounts made in
-- the last day that never got an age band, so it can't wipe an established one.
create or replace function public.decline_underage_signup()
returns boolean language plpgsql security definer set search_path = public, auth as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'sign in first'; end if;
  if public.woi_age_band(v_uid) is not null then return false; end if;
  if not exists (select 1 from auth.users where id = v_uid and created_at > now() - interval '1 day') then
    return false;
  end if;
  delete from auth.users where id = v_uid;
  return true;
end $$;

revoke execute on function public.set_my_age_band(text), public.decline_underage_signup() from public, anon;
grant execute on function public.set_my_age_band(text), public.decline_underage_signup() to authenticated;
