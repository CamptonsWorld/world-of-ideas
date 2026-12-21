-- Turning on phone alerts and the weekly email with one key to paste.
--
-- 20261231830000_digest_and_push.sql built both, but switching them on meant
-- copying five secrets between screens. Now the server makes its own and keeps
-- them in Supabase Vault, so nobody sees or pastes them:
--   notify_cron_secret  made here; the timers send it, the notify function
--                       checks it with notify_cron_ok()
--   notify_vapid        the push key pair; the notify function makes it on
--                       first use and saves it with notify_push_keys()
-- Still set by hand: the Vault secret notify_url (it differs per project) and
-- the Edge Function secret RESEND_API_KEY. See docs/NOTIFICATIONS.md.
--
-- Also:
--   * pg_net, which the timers need to call the function, is turned on.
--   * digest_done takes "later": true. An email Resend had no room for goes
--     out another day instead of being lost for the week.
--   * digest_test_batch: a test copy of the weekly email, to admins only.
--   * The team account has no inbox, so it never gets the weekly email.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_net;
    exception when others then
      raise notice 'pg_net not enabled: %', sqlerrm;
    end;
  end if;
end $$;

-- One Vault secret by name, or null where there is no Vault (local Postgres).
create function public.woi_vault_secret(p_name text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v using p_name;
  return v;
end $$;

do $$
begin
  if to_regclass('vault.decrypted_secrets') is not null and public.woi_vault_secret('notify_cron_secret') is null then
    execute 'select vault.create_secret($1, $2, $3)'
      using replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'notify_cron_secret',
            'Timers send this to the notify function';
  end if;
end $$;

-- Does this header value match the timers' secret?
create function public.notify_cron_ok(p_secret text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(length(p_secret) >= 32 and p_secret = public.woi_vault_secret('notify_cron_secret'), false);
$$;

-- The push key pair, { "publicKey", "privateKey" }, or null. Given a pair, saves
-- it only if there is none yet and returns the one that is kept: new keys
-- would make every device turn alerts on again.
create function public.notify_push_keys(p_public text default null, p_private text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  perform pg_advisory_xact_lock(hashtext('notify_vapid'));
  v := public.woi_vault_secret('notify_vapid');
  if v is null and p_public ~ '^[A-Za-z0-9_-]{87}$' and p_private ~ '^[A-Za-z0-9_-]{43}$' then
    v := jsonb_build_object('publicKey', p_public, 'privateKey', p_private)::text;
    execute 'select vault.create_secret($1, $2, $3)' using v, 'notify_vapid', 'Push key pair for phone alerts';
  end if;
  return v::jsonb;
end $$;

-- p_results: [{ "user_id": uuid, "ok": true, "provider_id": "re_...", "error": null, "later": false }]
create or replace function public.digest_done(p_results jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; n integer := 0; v_week text := public.woi_iso_week();
begin
  for r in select * from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) loop
    if coalesce((r->>'later')::boolean, false) then
      -- Not sent, not their fault: free the week so tomorrow's run picks them up.
      delete from public.email_log
      where user_id = (r->>'user_id')::uuid and kind = 'digest' and status = 'sending'
        and period in (v_week, public.woi_iso_week(now() - interval '1 hour'));
      n := n + 1;
      continue;
    end if;
    update public.email_log set
      status = case when (r->>'ok')::boolean then 'sent' else 'failed' end,
      provider_id = left(r->>'provider_id', 100), error = left(r->>'error', 300),
      sent_at = case when (r->>'ok')::boolean then now() else null end
    where user_id = (r->>'user_id')::uuid and kind = 'digest' and status = 'sending'
      and period in (v_week, public.woi_iso_week(now() - interval '1 hour'));
    if (r->>'ok')::boolean then
      update public.notification_prefs set last_digest_at = now() where user_id = (r->>'user_id')::uuid;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- A copy of this week's email for each admin (up to 3), whatever the switch
-- says and without using up their weekly one. Run by hand:
--   select woi_notify_kick('digest_test');
create function public.digest_test_batch()
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare v jsonb;
begin
  insert into public.notification_prefs (user_id)
    select id from public.profiles where role = 'admin' and not is_seed and not is_banned
    on conflict (user_id) do nothing;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', x.id, 'email', x.email, 'token', x.unsub_token,
           'week', public.woi_iso_week(), 'digest', public.woi_digest_for(x.id))), '[]'::jsonb) into v
  from (select p.id, u.email, np.unsub_token
        from public.profiles p
        join auth.users u on u.id = p.id
        join public.notification_prefs np on np.user_id = p.id
        where p.role = 'admin' and not p.is_seed and not p.is_banned
          and u.email is not null and u.email_confirmed_at is not null
          and u.email <> 'team-account@worldofideas.earth'
        order by p.created_at limit 3) x;
  return jsonb_build_object('from', (select digest_from from public.notify_settings where id), 'emails', v);
end $$;

create or replace function public.woi_notify_kick(p_job text)
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if p_job not in ('push', 'digest', 'digest_test') then return; end if;
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return;
  end if;
  if p_job = 'push' and not exists (select 1 from public.push_queue where sent_at is null and not_before <= now() and attempts < 3) then
    return;
  end if;
  if p_job = 'digest' and not exists (select 1 from public.feature_flags where key = 'email_digest' and state in ('on', 'staff')) then
    return;
  end if;
  v_url := public.woi_vault_secret('notify_url');
  v_secret := public.woi_vault_secret('notify_cron_secret');
  if v_url is null or v_secret is null then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 60000)'
    using v_url, jsonb_build_object('job', p_job),
          jsonb_build_object('Content-Type', 'application/json', 'x-notify-cron', v_secret);
end $$;

insert into public.notification_prefs (user_id, digest_weekly)
  select p.id, false from public.profiles p join auth.users u on u.id = p.id
  where u.email = 'team-account@worldofideas.earth'
on conflict (user_id) do update set digest_weekly = false, updated_at = now();

revoke execute on function public.woi_vault_secret(text), public.notify_cron_ok(text), public.notify_push_keys(text, text),
  public.digest_done(jsonb), public.digest_test_batch(), public.woi_notify_kick(text)
  from public, anon, authenticated;
-- woi_vault_secret can read any Vault secret, so only the functions above call it.
revoke execute on function public.woi_vault_secret(text) from service_role;
grant execute on function public.notify_cron_ok(text), public.notify_push_keys(text, text),
  public.digest_done(jsonb), public.digest_test_batch() to service_role;
