-- World of Ideas: safety checks for photos in posts.
--
-- Photos people add to discussions, comments and club forum posts are stored
-- in the public idea-images bucket under posts/<user id>/. This adds:
--
--   1. post_photos: one row per uploaded photo with its check status
--      (pending, ok, held, removed). Rows are made by a trigger on
--      storage.objects, so a photo uploaded around the app is still checked.
--   2. Upload rules for posts/: only into your own folder, only JPG, PNG,
--      WebP or GIF, not while banned or suspended, and at most 30 photos an
--      hour and 150 a day per person (each check costs a little).
--   3. A private held-photos bucket. The founder-ai Edge Function asks Claude
--      to look at each new photo; a photo that may break a rule is moved
--      there, so its public link stops working everywhere at once.
--   4. Server functions the Edge Function calls (service role only) and a
--      staff queue. Machines only hold: a moderator puts a photo back or
--      removes it, and the author is told either way.
--   5. Child safety: a photo held for child safety alerts every admin at once,
--      is never shown in the review screen, and is kept (not deleted) when
--      removed, because the law requires preserving it for the NCMEC report
--      staff file at report.cybertip.org.
--
-- AI stays under the existing switch and monthly cap (ai_settings). While AI
-- is off, photos post normally and wait as "pending"; they are checked as
-- soon as it is turned on.

-- =============================================================================
-- 1. The photo list
-- =============================================================================
create table public.post_photos (
  id            uuid primary key default gen_random_uuid(),
  path          text not null unique check (path ~ '^posts/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'),
  owner_id      uuid references public.profiles(id) on delete set null,
  status        text not null default 'pending' check (status in ('pending', 'ok', 'held', 'removed')),
  -- True once a held photo has actually been moved out of the public bucket.
  quarantined   boolean not null default false,
  category      text,
  confidence    numeric(4, 3),
  reason        text,
  model         text,
  attempts      integer not null default 0,
  last_error    text,
  checked_at    timestamptz,
  reviewed_by   uuid references public.profiles(id) on delete set null,
  reviewed_at   timestamptz,
  review_note   text,
  created_at    timestamptz not null default now()
);
create index idx_post_photos_owner on public.post_photos (owner_id, created_at desc);
create index idx_post_photos_open on public.post_photos (status, created_at) where status in ('pending', 'held');

alter table public.post_photos enable row level security;
-- People see the status of their own photos; staff see all of them.
create policy post_photos_read on public.post_photos for select to authenticated
  using (owner_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.post_photos from anon, authenticated;

-- Photo checks are a Claude job like the others: own on/off switch and model,
-- logged in ai_usage, counted against the same monthly cap.
alter table public.ai_usage drop constraint if exists ai_usage_job_check;
alter table public.ai_usage add constraint ai_usage_job_check
  check (job in ('post_review', 'ask', 'summary', 'feed_review', 'fund_check', 'photo_check'));
update public.ai_settings
   set models = models || '{"photo_check":"claude-opus-5-5"}'::jsonb,
       jobs = jobs || '{"photo_check":true}'::jsonb
 where id = 1;
alter table public.ai_settings
  alter column models set default '{"post_review":"claude-opus-5-5","ask":"claude-opus-5-5","summary":"claude-opus-5-5","feed_review":"claude-opus-5-5","fund_check":"claude-opus-5-5","photo_check":"claude-opus-5-5"}'::jsonb,
  alter column jobs set default '{"post_review":true,"ask":true,"summary":true,"feed_review":true,"fund_check":false,"photo_check":true}'::jsonb;

-- Same as before, with photo_check added to the list of jobs.
create or replace function public.set_ai_settings(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_models jsonb;
  v_jobs   jsonb;
  k text; v text;
  c_models constant text[] := array['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
  c_jobs   constant text[] := array['post_review', 'ask', 'summary', 'feed_review', 'fund_check', 'photo_check'];
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  select models, jobs into v_models, v_jobs from public.ai_settings where id = 1 for update;
  if p_patch ? 'models' then
    for k, v in select * from jsonb_each_text(p_patch->'models') loop
      if not k = any(c_jobs) then raise exception 'unknown AI job %', k; end if;
      if not v = any(c_models) then raise exception 'unknown model %', v; end if;
      v_models := jsonb_set(v_models, array[k], to_jsonb(v));
    end loop;
  end if;
  if p_patch ? 'jobs' then
    for k, v in select * from jsonb_each_text(p_patch->'jobs') loop
      if not k = any(c_jobs) then raise exception 'unknown AI job %', k; end if;
      v_jobs := jsonb_set(v_jobs, array[k], to_jsonb(v::boolean));
    end loop;
  end if;
  update public.ai_settings set
    enabled           = coalesce((p_patch->>'enabled')::boolean, enabled),
    monthly_cap_cents = coalesce((p_patch->>'monthly_cap_cents')::integer, monthly_cap_cents),
    post_review_mode  = coalesce(p_patch->>'post_review_mode', post_review_mode),
    models = v_models, jobs = v_jobs,
    updated_by = auth.uid(), updated_at = now()
  where id = 1;
  return public.founder_ai_budget();
end $$;

-- =============================================================================
-- 2. Registering uploads (and the upload rules)
-- =============================================================================
-- Called for every new object in idea-images under posts/. Raising here
-- refuses the upload, and the person sees the message.
create function public.woi_register_post_photo(p_path text, p_owner uuid, p_mime text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id    uuid;
  v_prof  public.profiles;
  v_hour  integer;
  v_day   integer;
begin
  if p_path is null or p_path !~ '^posts/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$' then
    raise exception 'Photos go in posts/<your id>/<file name>.';
  end if;
  if p_owner is null or split_part(p_path, '/', 2) <> p_owner::text then
    raise exception 'You can only add photos to your own folder.';
  end if;
  if lower(coalesce(p_mime, '')) not in ('image/jpeg', 'image/png', 'image/webp', 'image/gif') then
    raise exception 'Photos in posts must be JPG, PNG, WebP or GIF.';
  end if;
  select * into v_prof from public.profiles where id = p_owner;
  if v_prof.id is null then raise exception 'Sign in to add photos.'; end if;
  if v_prof.is_banned then raise exception 'This account can''t add photos.'; end if;
  if v_prof.posting_suspended_until is not null and v_prof.posting_suspended_until > now() then
    raise exception 'Your account can''t post until %.', to_char(v_prof.posting_suspended_until at time zone 'UTC', 'Mon DD, HH24:MI "UTC"');
  end if;
  if not public.woi_is_admin_or_moderator(p_owner) then
    select count(*) filter (where created_at > now() - interval '1 hour'),
           count(*) filter (where created_at > now() - interval '1 day')
      into v_hour, v_day
      from public.post_photos where owner_id = p_owner and created_at > now() - interval '1 day';
    if v_hour >= 30 then raise exception 'That''s a lot of photos for one hour. Try again a little later.'; end if;
    if v_day >= 150 then raise exception 'You''ve reached today''s photo limit. Try again tomorrow.'; end if;
  end if;
  insert into public.post_photos (path, owner_id) values (p_path, p_owner)
  on conflict (path) do update set path = excluded.path
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.woi_register_post_photo(text, uuid, text) from public, anon, authenticated;

create function public.woi_post_photo_upload()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_row jsonb := to_jsonb(new);
begin
  if new.bucket_id = 'idea-images' and new.name like 'posts/%' then
    perform public.woi_register_post_photo(
      new.name,
      coalesce(nullif(v_row->>'owner', ''), nullif(v_row->>'owner_id', ''))::uuid,
      coalesce(v_row->'metadata'->>'mimetype', v_row->'metadata'->>'contentType'));
  end if;
  return new;
end $$;

do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    raise notice 'storage schema not found; skipping photo upload rules';
    return;
  end if;

  insert into storage.buckets (id, name, public) values ('held-photos', 'held-photos', false)
  on conflict (id) do update set public = false;
  begin
    update storage.buckets set file_size_limit = 5 * 1024 * 1024,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
    where id = 'held-photos';
  exception when undefined_column then null;
  end;

  execute 'create trigger trg_post_photo_upload after insert on storage.objects
           for each row execute function public.woi_post_photo_upload()';

  -- Uploads under posts/ only into your own folder. RESTRICTIVE, so it narrows
  -- the existing idea-images insert rule rather than replacing it.
  execute $p$create policy woi_post_photos_own_folder on storage.objects as restrictive for insert to authenticated
    with check (bucket_id <> 'idea-images' or name not like 'posts/%' or (storage.foldername(name))[2] = auth.uid()::text)$p$;

  -- Held photos: only staff can look (through short-lived signed links), and
  -- never at a possible child-safety photo: that one stays sealed for the
  -- NCMEC report. The Edge Function moves files in and out with the service role.
  execute $p$create policy woi_held_photos_staff_read on storage.objects for select to authenticated
    using (bucket_id = 'held-photos' and public.woi_is_admin_or_moderator(auth.uid())
           and not exists (select 1 from public.post_photos pp
                           where pp.path = objects.name and pp.category = 'child_safety'))$p$;
exception when insufficient_privilege then
  raise notice 'could not add storage rules for photos (%); add them from the dashboard', sqlerrm;
end $$;

-- =============================================================================
-- 3. What the Edge Function calls (service role only)
-- =============================================================================
create function public.woi_require_server()
returns void language plpgsql stable as $$
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
end $$;

-- One photo's row, made if the upload trigger couldn't run.
create function public.photo_check_get(p_path text, p_owner uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.post_photos;
begin
  perform public.woi_require_server();
  select * into r from public.post_photos where path = p_path;
  if r.id is null and p_owner is not null and split_part(p_path, '/', 2) = p_owner::text then
    insert into public.post_photos (path, owner_id) values (p_path, p_owner)
    on conflict (path) do nothing;
    select * into r from public.post_photos where path = p_path;
  end if;
  return case when r.id is null then null else to_jsonb(r) end;
end $$;

-- Photos the sweep should look at: unchecked ones more than a minute old (the
-- upload's own check had its chance), and held ones not yet moved out.
create function public.photo_check_queue(p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.woi_require_server();
  return coalesce((
    select jsonb_agg(to_jsonb(p) order by p.created_at) from (
      select * from public.post_photos
      where (status = 'pending' and attempts < 5 and created_at < now() - interval '1 minute')
         or (status = 'held' and not quarantined)
      order by created_at
      limit least(greatest(coalesce(p_limit, 20), 1), 50)
    ) p), '[]'::jsonb);
end $$;

-- Store Claude's read of a photo. p_verdict: ok | hold | escalate.
create function public.photo_check_record(p_path text, p_verdict text, p_category text, p_confidence numeric, p_reason text, p_model text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r      public.post_photos;
  v_cat  text := case when p_verdict = 'escalate' then 'child_safety' else nullif(p_category, 'none') end;
begin
  perform public.woi_require_server();
  select * into r from public.post_photos where path = p_path for update;
  if r.id is null then raise exception 'unknown photo'; end if;
  if r.status <> 'pending' then return to_jsonb(r); end if;

  if p_verdict = 'ok' then
    update public.post_photos set status = 'ok', category = null, confidence = p_confidence, reason = left(p_reason, 600),
      model = p_model, checked_at = now(), attempts = attempts + 1, last_error = null
    where id = r.id returning * into r;
    return to_jsonb(r);
  end if;

  update public.post_photos set status = 'held', category = coalesce(v_cat, 'other'), confidence = p_confidence,
    reason = left(p_reason, 600), model = p_model, checked_at = now(), attempts = attempts + 1, last_error = null
  where id = r.id returning * into r;

  if r.owner_id is not null then
    insert into public.notifications (user_id, actor_id, type, message)
    values (r.owner_id, null, 'safety',
      format('A photo you added is hidden while a moderator looks at it, because it may break the rule on %s. If it doesn''t, it will be back soon.',
             public.woi_safety_label(r.category)));
  end if;
  if r.category = 'child_safety' then
    perform public.woi_notify_admins('safety_urgent', 'Urgent: a photo was held by the child-safety check. Please review it now.', '/admin');
  end if;
  return to_jsonb(r);
end $$;

create function public.photo_check_moved(p_path text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_require_server();
  update public.post_photos set quarantined = true where path = p_path and status in ('held', 'removed');
end $$;

create function public.photo_check_failed(p_path text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_require_server();
  update public.post_photos set attempts = attempts + 1, last_error = left(p_note, 300) where path = p_path and status = 'pending';
end $$;

-- A moderator's decision on a held photo (the Edge Function checks the
-- person is staff, then moves the file). p_decision: release | remove.
-- p_strike: none | strike (next step on the ladder) | severe (ban now); only with remove.
create function public.photo_review_decide(p_id uuid, p_decision text, p_reviewer uuid, p_note text default null, p_strike text default 'none')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r        public.post_photos;
  v_strike public.user_strikes;
begin
  perform public.woi_require_server();
  if not public.woi_is_admin_or_moderator(p_reviewer) then raise exception 'forbidden: staff only'; end if;
  if p_decision not in ('release', 'remove') then raise exception 'unknown decision'; end if;
  select * into r from public.post_photos where id = p_id for update;
  if r.id is null then raise exception 'unknown photo'; end if;
  if r.status <> 'held' then raise exception 'This photo was already decided.'; end if;
  if p_decision = 'release' and r.category = 'child_safety' and not public.woi_is_admin(p_reviewer) then
    raise exception 'Only an admin can put back a photo held for child safety.';
  end if;
  if coalesce(p_strike, 'none') not in ('none', 'strike', 'severe') then raise exception 'unknown strike'; end if;
  if p_strike <> 'none' and p_decision <> 'remove' then raise exception 'A strike goes with removing the photo.'; end if;
  if p_strike <> 'none' and r.owner_id = p_reviewer then raise exception 'you can''t give yourself a strike'; end if;
  if p_strike <> 'none' and public.woi_is_admin_or_moderator(r.owner_id) and not public.woi_is_admin(p_reviewer) then
    raise exception 'forbidden: only an admin can give staff a strike';
  end if;

  update public.post_photos set
    status = case when p_decision = 'release' then 'ok' else 'removed' end,
    reviewed_by = p_reviewer, reviewed_at = now(), review_note = left(p_note, 300)
  where id = r.id returning * into r;

  if p_strike <> 'none' and r.owner_id is not null then
    v_strike := public.issue_strike(r.owner_id, r.category, coalesce(nullif(trim(p_note), ''), 'Photo removed'), p_strike = 'severe', null, null);
    update public.user_strikes set issued_by = p_reviewer where id = v_strike.id;
  end if;

  if r.owner_id is not null then
    insert into public.notifications (user_id, actor_id, type, message)
    values (r.owner_id, null, 'safety',
      case when p_decision = 'release'
        then 'A moderator checked your photo and it''s fine. It''s visible again.'
        else format('A moderator removed a photo you added, because it breaks the rule on %s.%s',
                    public.woi_safety_label(r.category), coalesce(' Note: ' || nullif(trim(p_note), ''), ''))
      end);
  end if;
  return to_jsonb(r);
end $$;

-- After a release the file is back in the public bucket.
create function public.photo_review_restored(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_require_server();
  update public.post_photos set quarantined = false where id = p_id and status = 'ok';
end $$;

revoke execute on function public.woi_require_server() from public, anon, authenticated;
revoke execute on function public.photo_check_get(text, uuid) from public, anon, authenticated;
revoke execute on function public.photo_check_queue(integer) from public, anon, authenticated;
revoke execute on function public.photo_check_record(text, text, text, numeric, text, text) from public, anon, authenticated;
revoke execute on function public.photo_check_moved(text) from public, anon, authenticated;
revoke execute on function public.photo_check_failed(text, text) from public, anon, authenticated;
revoke execute on function public.photo_review_decide(uuid, text, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.photo_review_restored(uuid) from public, anon, authenticated;
grant execute on function public.woi_require_server(), public.photo_check_get(text, uuid), public.photo_check_queue(integer),
  public.photo_check_record(text, text, text, numeric, text, text), public.photo_check_moved(text),
  public.photo_check_failed(text, text), public.photo_review_decide(uuid, text, uuid, text, text),
  public.photo_review_restored(uuid) to service_role;

-- =============================================================================
-- 4. Staff queue
-- =============================================================================
-- Held photos, most serious first, plus counts for the header.
create function public.photo_review_queue(p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: staff only'; end if;
  return jsonb_build_object(
    'held', coalesce((
      select jsonb_agg(x order by x->>'severity' desc, x->>'checked_at') from (
        select jsonb_build_object(
          'id', p.id, 'path', p.path, 'category', p.category, 'confidence', p.confidence, 'reason', p.reason,
          'model', p.model, 'quarantined', p.quarantined, 'created_at', p.created_at, 'checked_at', p.checked_at,
          'severity', public.woi_safety_severity(p.category),
          'owner_id', p.owner_id, 'owner_name', pr.display_name, 'owner_handle', pr.handle,
          'owner_banned', coalesce(pr.is_banned, false),
          'owner_active_strikes', (select count(*) from public.user_strikes k where k.user_id = p.owner_id
                                     and k.revoked_at is null and k.expires_at > now()),
          'owner_held_photos', (select count(*) from public.post_photos o where o.owner_id = p.owner_id and o.status in ('held', 'removed'))
        ) x
        from public.post_photos p left join public.profiles pr on pr.id = p.owner_id
        where p.status = 'held'
        limit least(greatest(coalesce(p_limit, 100), 1), 200)
      ) y), '[]'::jsonb),
    'pending', (select count(*) from public.post_photos where status = 'pending'),
    'stuck', (select count(*) from public.post_photos where status = 'pending' and attempts >= 5),
    'checked_7d', (select count(*) from public.post_photos where checked_at > now() - interval '7 days'),
    'held_7d', (select count(*) from public.post_photos where status in ('held', 'removed') and checked_at > now() - interval '7 days')
  );
end $$;
revoke execute on function public.photo_review_queue(integer) from public, anon;
grant execute on function public.photo_review_queue(integer) to authenticated;

-- =============================================================================
-- 5. Every 5 minutes: check photos that missed their upload check
-- =============================================================================
create function public.woi_photo_sweep_kick()
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.post_photos
             where (status = 'pending' and attempts < 5 and created_at < now() - interval '1 minute')
                or (status = 'held' and not quarantined)) then
    perform public.woi_founder_ai_kick('photo_check');
  end if;
end $$;
revoke execute on function public.woi_photo_sweep_kick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule('woi-ai-photo-sweep', '*/5 * * * *', 'select public.woi_photo_sweep_kick()');
    exception when others then
      raise notice 'photo sweep schedule not created: %', sqlerrm;
    end;
  end if;
end $$;

notify pgrst, 'reload schema';
