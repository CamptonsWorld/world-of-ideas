-- =============================================================================
-- World of Ideas: founder inbox, report-brigade protection, daily briefing
--
-- 1. Reporter track record: a report from someone whose reports are usually
--    upheld counts for more than one from someone whose reports are usually
--    dismissed. New accounts count for little or nothing.
-- 2. Brigade check: a burst of reports on one post from new, low-accuracy or
--    connected accounts is marked as a suspected brigade. The post is NOT
--    hidden automatically; staff decide. Child-safety reports still hide at once.
-- 3. Protection: staff can shield a post for 30 days after a false-report wave.
-- 4. founder_inbox(): one list of everything waiting for staff, most urgent first.
-- 5. Daily briefing: run_daily_briefing() saves a red/amber/green summary each
--    day (scheduled with pg_cron when the database has it) and tells admins.
--
-- Builds on 20261219150000_moderation_queue.sql and 20261221000000_trust_and_safety.sql.
-- =============================================================================

-- "1 report" / "3 reports"
create function public.woi_count_of(p_n bigint, p_one text, p_many text default null)
returns text language sql immutable as $$
  select p_n || ' ' || case when p_n = 1 then p_one else coalesce(p_many, p_one || 's') end;
$$;

-- =============================================================================
-- 1. Reporter track record
-- =============================================================================
create index if not exists idx_reports_reporter on public.reports (reporter_id, created_at desc);

-- Share of a reporter's decided reports (last 180 days) that staff upheld,
-- smoothed so someone with no history sits at 0.5.
create function public.woi_reporter_accuracy(p_user uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select round((count(*) filter (where status = 'resolved') + 1)::numeric
               / (count(*) filter (where status in ('resolved', 'dismissed')) + 2), 3)
  from public.reports
  where reporter_id = p_user and created_at > now() - interval '180 days'
    and reason is distinct from 'impersonation';
$$;

-- How much one person's report counts toward hiding a post automatically.
-- 1.0 = an established account with no history; up to 1.5 for a reliable
-- reporter; less for one whose reports keep being dismissed. Under 3 days
-- old or banned: 0. Under 30 days old: half.
create function public.woi_report_weight(p_user uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select case
    when p.id is null or p.is_banned or p.created_at > now() - interval '3 days' then 0
    else least(1.5, public.woi_reporter_accuracy(p.id) / 0.5)
         * case when p.created_at > now() - interval '30 days' then 0.5 else 1 end
  end
  from (select 1) one left join public.profiles p on p.id = p_user;
$$;
revoke execute on function public.woi_reporter_accuracy(uuid), public.woi_report_weight(uuid) from public, anon, authenticated;

-- =============================================================================
-- 2. Brigades and protected posts
-- =============================================================================
create table public.report_brigades (
  id           uuid primary key default gen_random_uuid(),
  target_type  text not null,
  target_id    text not null,
  signals      text[] not null default '{}',
  reporter_ids uuid[] not null default '{}',
  report_count integer not null default 0,
  status       text not null default 'open' check (status in ('open', 'protected', 'not_brigade')),
  detected_at  timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  decided_by   uuid references public.profiles(id) on delete set null,
  decided_at   timestamptz,
  notes        text check (notes is null or length(notes) <= 500)
);
create unique index report_brigades_one_open on public.report_brigades (target_type, target_id) where status = 'open';
create index idx_report_brigades_status on public.report_brigades (status, detected_at desc);

create table public.report_protections (
  target_type     text not null,
  target_id       text not null,
  protected_until timestamptz not null,
  reason          text check (reason is null or length(reason) <= 500),
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  primary key (target_type, target_id)
);

alter table public.report_brigades enable row level security;
alter table public.report_protections enable row level security;
create policy report_brigades_staff on public.report_brigades for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
create policy report_protections_staff on public.report_protections for select to authenticated
  using (public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.report_brigades, public.report_protections from anon, authenticated;

-- Signals that the open reports on one thing look coordinated. Empty = no brigade.
-- A brigade needs a burst (4+ reporters in 60 minutes, or 8+ in 24 hours)
-- plus at least one of: mostly new accounts, low accuracy, the same people
-- reporting this author's other posts, or reporters who follow each other or
-- share a club.
create function public.woi_brigade_signals(p_type text, p_id text)
returns text[] language plpgsql stable security definer set search_path = public as $$
declare
  v_reporters uuid[];
  v_n         integer;
  v_author    uuid;
  v_signals   text[] := '{}';
  v_young     integer;
  v_acc       numeric;
  v_targeting integer;
  v_connected integer;
begin
  select array_agg(distinct r.reporter_id) into v_reporters
  from public.reports r
  where r.target_type = p_type and r.target_id = p_id and r.status = 'open'
    and r.reason is distinct from 'impersonation' and r.reporter_id is not null
    and r.created_at > now() - interval '24 hours';
  v_n := coalesce(cardinality(v_reporters), 0);
  if v_n < 4 then return '{}'; end if;

  if v_n < 8 and (
    select count(distinct r.reporter_id) from public.reports r
    where r.target_type = p_type and r.target_id = p_id and r.status = 'open'
      and r.reason is distinct from 'impersonation' and r.created_at > now() - interval '60 minutes'
  ) < 4 then
    return '{}';
  end if;

  select count(*) filter (where p.created_at > now() - interval '30 days'),
         avg(public.woi_reporter_accuracy(p.id))
    into v_young, v_acc
  from public.profiles p where p.id = any(v_reporters);
  if v_young * 2 > v_n then v_signals := array_append(v_signals, 'new_accounts'); end if;
  if v_acc < 0.35 then v_signals := array_append(v_signals, 'low_accuracy'); end if;

  select author_id into v_author from public.woi_report_target(p_type, p_id);
  if v_author is not null then
    select count(distinct r.reporter_id) into v_targeting
    from public.reports r
    where r.reporter_id = any(v_reporters)
      and r.created_at > now() - interval '7 days'
      and not (r.target_type = p_type and r.target_id = p_id)
      and exists (select 1 from public.woi_report_target(r.target_type, r.target_id) t where t.author_id = v_author);
    if v_targeting * 2 > v_n then v_signals := array_append(v_signals, 'targets_author'); end if;
  end if;

  select count(*) into v_connected
  from unnest(v_reporters) me
  where exists (select 1 from public.follows f
                where (f.follower_id = me and f.following_id = any(v_reporters))
                   or (f.following_id = me and f.follower_id = any(v_reporters)))
     or exists (select 1 from public.group_members a join public.group_members b on a.group_id = b.group_id
                where a.user_id = me and b.user_id = any(v_reporters) and b.user_id <> me);
  if v_connected * 2 > v_n then v_signals := array_append(v_signals, 'connected'); end if;

  if cardinality(v_signals) = 0 then return '{}'; end if;
  return array_prepend('burst'::text, v_signals);
end $$;
revoke execute on function public.woi_brigade_signals(text, text) from public, anon, authenticated;

create function public.woi_is_protected(p_type text, p_id text)
returns timestamptz language sql stable security definer set search_path = public as $$
  select created_at from public.report_protections
  where target_type = p_type and target_id = p_id and protected_until > now();
$$;
revoke execute on function public.woi_is_protected(text, text) from public, anon, authenticated;

-- Report escalation, now brigade-aware. Replaces the version in
-- 20261221000000_trust_and_safety.sql (same trigger, same rules for
-- impersonation, self-harm and child safety).
create or replace function public.woi_reports_safety()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_cat        text := public.woi_report_category(new.reason);
  t            record;
  v_author     uuid;
  v_signals    text[];
  v_protected  timestamptz;
  v_brigade    uuid;
  v_new        boolean := false;
  v_threat     integer;
  v_trusted    integer;
  v_weight     numeric;
  v_held       boolean := false;
begin
  if new.reason = 'impersonation' then
    return null;
  end if;
  select * into t from public.woi_safety_target_table(new.target_type);
  if not found or new.target_type = 'profile' then
    return null;
  end if;
  select author_id into v_author from public.woi_report_target(new.target_type, new.target_id);

  if v_cat = 'self_harm' then
    perform public.woi_send_support(v_author);
    return null;
  end if;

  -- Brigade check runs for every other report, so staff see it even when the
  -- post ends up hidden for child safety.
  v_signals := public.woi_brigade_signals(new.target_type, new.target_id);
  if cardinality(v_signals) > 0 then
    update public.report_brigades b
       set signals = v_signals, updated_at = now(),
           reporter_ids = (select array_agg(distinct r.reporter_id) from public.reports r
                           where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
                             and r.reason is distinct from 'impersonation' and r.reporter_id is not null),
           report_count = (select count(*) from public.reports r
                           where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
                             and r.reason is distinct from 'impersonation')
     where b.target_type = new.target_type and b.target_id = new.target_id and b.status = 'open'
     returning b.id into v_brigade;
    if v_brigade is null then
      insert into public.report_brigades (target_type, target_id, signals, reporter_ids, report_count)
      select new.target_type, new.target_id, v_signals,
             array_agg(distinct r.reporter_id) filter (where r.reporter_id is not null), count(*)
      from public.reports r
      where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
        and r.reason is distinct from 'impersonation'
      returning id into v_brigade;
      v_new := true;
    end if;
    if v_new then
      insert into public.notifications (user_id, actor_id, type, message, link)
      select p.id, null, 'brigade',
             format('A %s is being mass-reported and may be a report brigade. It stays up until staff decide.', t.noun),
             '/admin'
      from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned limit 25;
    end if;
  end if;

  if v_cat = 'child_safety' then
    v_held := public.woi_hold_target(new.target_type, new.target_id, 'Reported for child safety', 'child_safety');
    insert into public.notifications (user_id, actor_id, type, message, link)
    select p.id, null, 'safety_urgent',
           format('Urgent: a %s was reported for child safety%s. Please review it now.', t.noun, case when v_held then ' and has been hidden' else '' end),
           '/admin'
    from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned limit 25;
    return null;
  end if;

  v_protected := public.woi_is_protected(new.target_type, new.target_id);

  -- Established, unbanned reporters of a threat or doxxing, and how many of
  -- them have a good record (accuracy 0.5 or better).
  select count(distinct r.reporter_id),
         count(distinct r.reporter_id) filter (where public.woi_reporter_accuracy(r.reporter_id) >= 0.5)
    into v_threat, v_trusted
  from public.reports r join public.profiles p on p.id = r.reporter_id
  where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
    and public.woi_report_category(r.reason) in ('violence', 'doxxing')
    and p.created_at < now() - interval '3 days' and not p.is_banned
    and (v_protected is null or r.created_at >= v_protected);

  -- Everyone's reports, weighted by track record and account age.
  select coalesce(sum(public.woi_report_weight(x.reporter_id)), 0) into v_weight
  from (select distinct r.reporter_id from public.reports r
        where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
          and r.reason is distinct from 'impersonation' and r.reporter_id is not null
          and (v_protected is null or r.created_at >= v_protected)) x;

  if v_brigade is not null or v_protected is not null then
    -- Suspected brigade or a protected post: only 3 trusted reporters of a
    -- threat or doxxing can hide it before staff look.
    if v_trusted >= 3 then
      perform public.woi_hold_target(new.target_type, new.target_id, 'Reported as a threat or doxxing', v_cat);
    end if;
  elsif v_threat >= 2 then
    perform public.woi_hold_target(new.target_type, new.target_id, 'Reported as a threat or doxxing', v_cat);
  elsif v_weight >= 5 then
    perform public.woi_hold_target(new.target_type, new.target_id, 'Reported by several people', v_cat);
  end if;
  return null;
end $$;

-- Staff decision on a suspected brigade.
--   protect:     keep the post up, close its open reports as dismissed (which
--                lowers each reporter's accuracy), tell the reporters, and shield
--                it for p_days (default 30)
--   not_brigade: the reports look genuine; close the brigade row and decide the
--                post in the safety queue as usual
create function public.decide_brigade(p_brigade_id uuid, p_decision text, p_notes text default null, p_days integer default 30)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  b    public.report_brigades;
  v    jsonb := '{}'::jsonb;
begin
  if not public.woi_is_admin_or_moderator(v_me) then raise exception 'forbidden: moderators only'; end if;
  if p_decision not in ('protect', 'not_brigade') then raise exception 'unknown decision %', p_decision; end if;
  select * into b from public.report_brigades where id = p_brigade_id for update;
  if not found then raise exception 'no such brigade'; end if;
  if b.status <> 'open' then raise exception 'this brigade was already decided'; end if;

  if p_decision = 'protect' and exists (
    select 1 from public.reports where target_type = b.target_type and target_id = b.target_id and status = 'open'
      and public.woi_report_category(reason) = 'child_safety'
    union all
    select 1 from public.content_flags where target_type = b.target_type and target_id = b.target_id and status = 'open'
      and category = 'child_safety'
  ) then
    raise exception 'This post has a child-safety report. Decide it in the Safety Queue instead.';
  end if;

  if p_decision = 'protect' then
    v := public.moderate_content(b.target_type, b.target_id, 'release', null, 'none',
                                 coalesce(nullif(trim(p_notes), ''), 'Report brigade: no rule broken'));
    perform public.protect_target(b.target_type, b.target_id, p_days, coalesce(p_notes, 'Report brigade'));
  end if;

  update public.report_brigades
     set status = case when p_decision = 'protect' then 'protected' else 'not_brigade' end,
         decided_by = v_me, decided_at = now(), notes = left(p_notes, 500)
   where id = p_brigade_id;
  return v || jsonb_build_object('decision', p_decision);
end $$;

-- Shield a post from automatic hiding for p_days (1 to 90). Reports are still
-- recorded and still show in the queue.
create function public.protect_target(p_target_type text, p_target_id text, p_days integer default 30, p_reason text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_until timestamptz := now() + make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90));
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: moderators only'; end if;
  if not exists (select 1 from public.woi_safety_target_table(p_target_type)) then
    raise exception 'unknown content type %', p_target_type;
  end if;
  insert into public.report_protections (target_type, target_id, protected_until, reason, created_by)
  values (p_target_type, p_target_id, v_until, left(p_reason, 500), auth.uid())
  on conflict (target_type, target_id) do update
    set protected_until = excluded.protected_until, reason = excluded.reason,
        created_by = excluded.created_by, created_at = now();
  return v_until;
end $$;

-- =============================================================================
-- 3. Daily briefing
-- =============================================================================
create table public.daily_briefings (
  id         uuid primary key default gen_random_uuid(),
  for_date   date not null unique,
  status     text not null check (status in ('red', 'amber', 'green')),
  items      jsonb not null default '[]'::jsonb,   -- [{area, level, title, detail}]
  numbers    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.daily_briefings enable row level security;
create policy daily_briefings_admin on public.daily_briefings for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.daily_briefings from anon, authenticated;

-- Builds today's briefing, saves it (one per day; a re-run replaces it) and,
-- on the first run of the day, sends admins a bell notification. Run by the
-- scheduler as the database owner, or by an admin through refresh_daily_briefing().
create function public.run_daily_briefing()
returns public.daily_briefings language plpgsql security definer set search_path = public as $$
declare
  n          jsonb := '{}'::jsonb;
  items      jsonb := '[]'::jsonb;
  v_status   text;
  v_row      public.daily_briefings;
  v_first    boolean;
  v_prev     jsonb;
  v_int      integer;
  v_int2     integer;
  v_num      numeric;
  v_ts       timestamptz;
  v_txt      text[];
  v_staff    text[];
  v_new_staff text[];
begin
  -- People ------------------------------------------------------------------
  select count(*) filter (where not is_seed) into v_int from profiles where created_at > now() - interval '24 hours';
  select coalesce(max(c), 0) into v_int2 from (
    select count(*) c from profiles where created_at > now() - interval '24 hours' and not is_seed
    group by date_trunc('hour', created_at)) h;
  n := n || jsonb_build_object('signups_24h', v_int, 'signups_peak_hour', v_int2,
                               'people_total', (select count(*) from profiles where not is_seed));
  if v_int2 > 50 then
    items := items || jsonb_build_object('area', 'People', 'level', 'red', 'title', format('Sign-up burst: %s in one hour', v_int2),
      'detail', 'Could be bots or a viral moment. Check the newest accounts in Users.');
  elsif v_int2 > 20 then
    items := items || jsonb_build_object('area', 'People', 'level', 'amber', 'title', format('Busy hour: %s sign-ups', v_int2),
      'detail', 'Worth a look at the newest accounts.');
  end if;

  -- Safety ------------------------------------------------------------------
  select count(*) into v_int from reports where created_at > now() - interval '24 hours';
  n := n || jsonb_build_object('reports_24h', v_int,
    'holds_24h', (select count(*) from moderation_actions where action = 'hold' and created_at > now() - interval '24 hours'),
    'removed_24h', (select count(*) from moderation_actions where action = 'remove' and created_at > now() - interval '24 hours'),
    'open_brigades', (select count(*) from report_brigades where status = 'open'),
    'pending_appeals', (select count(*) from appeals where status = 'pending'));
  select min(ts) into v_ts from (
    select min(created_at) ts from reports where status = 'open' and reason is distinct from 'impersonation'
    union all select min(created_at) from content_flags where status = 'open'
    union all select min(created_at) from appeals where status = 'pending') x;
  n := n || jsonb_build_object('oldest_waiting', v_ts);
  select count(*) into v_int from (
    select 1 from reports where status = 'open' and public.woi_report_category(reason) = 'child_safety'
    union all select 1 from content_flags where status = 'open' and category = 'child_safety') x;
  if v_int > 0 then
    items := items || jsonb_build_object('area', 'Safety', 'level', 'red', 'title', public.woi_count_of(v_int, 'child-safety item') || ' open',
      'detail', 'Review now. Confirmed child sexual abuse material must also be reported to NCMEC.');
  end if;
  if (n->>'open_brigades')::int > 0 then
    items := items || jsonb_build_object('area', 'Safety', 'level', 'amber', 'title', public.woi_count_of((n->>'open_brigades')::int, 'suspected report brigade'),
      'detail', 'The posts stay up until you decide. Open the Founder inbox.');
  end if;
  if v_ts is not null and v_ts < now() - interval '48 hours' then
    items := items || jsonb_build_object('area', 'Safety', 'level', 'red', 'title', 'Something has waited over 48 hours',
      'detail', format('Oldest open item is from %s.', to_char(v_ts, 'Mon DD HH24:MI "UTC"')));
  elsif v_ts is not null and v_ts < now() - interval '24 hours' then
    items := items || jsonb_build_object('area', 'Safety', 'level', 'amber', 'title', 'Items waiting over a day',
      'detail', format('Oldest open item is from %s.', to_char(v_ts, 'Mon DD HH24:MI "UTC"')));
  end if;

  -- Content -----------------------------------------------------------------
  select count(*) filter (where not is_seed and created_at > now() - interval '24 hours'),
         count(*) filter (where is_seed), count(*)
    into v_int, v_int2, v_num
  from ideas;
  n := n || jsonb_build_object('ideas_24h', v_int,
    'comments_24h', (select count(*) from idea_comments where created_at > now() - interval '24 hours'),
    'clubs_24h', (select count(*) from groups where created_at > now() - interval '24 hours' and not is_seed),
    'demo_share', case when v_num > 0 then round(v_int2 / v_num, 2) else 0 end);
  if v_num > 0 and v_int2 / v_num < 0.2 and v_int2 > 0 then
    items := items || jsonb_build_object('area', 'Content', 'level', 'amber', 'title', 'Demo ideas are under 20% of all ideas',
      'detail', 'Real posts are taking over. Consider retiring the demo set (supabase/remove_seed.sql).');
  end if;

  -- Money -------------------------------------------------------------------
  select count(*), coalesce(sum(amount), 0) into v_int, v_num
  from ledger_entries where kind = 'purchase' and amount > 0 and created_at > now() - interval '24 hours'
    and account_id like 'user:%';
  n := n || jsonb_build_object('purchases_24h', v_int, 'coins_bought_24h', v_num);
  select count(*) into v_int from (select txn_id from ledger_entries group by txn_id having sum(amount) <> 0) x;
  if v_int > 0 then
    items := items || jsonb_build_object('area', 'Money', 'level', 'red', 'title', public.woi_count_of(v_int, 'coin transaction') || case when v_int = 1 then ' does' else ' do' end || ' not balance',
      'detail', 'Every transaction should add up to zero. Stop payouts and check ledger_entries.');
  end if;
  select count(*) into v_int from profiles p
  where not p.is_seed and p.coins <> coalesce((select sum(e.amount) from ledger_accounts a join ledger_entries e on e.account_id = a.id
                                               where a.kind = 'user' and a.profile_id = p.id), 0);
  n := n || jsonb_build_object('unbalanced_txns', (select count(*) from (select 1 from ledger_entries group by txn_id having sum(amount) <> 0) x),
                               'balance_mismatches', v_int);
  if v_int > 0 then
    items := items || jsonb_build_object('area', 'Money', 'level', 'red', 'title', public.woi_count_of(v_int, 'coin balance') || case when v_int = 1 then ' differs' else ' differ' end || ' from the ledger',
      'detail', 'A cached balance was changed outside the ledger.');
  end if;

  -- Security ----------------------------------------------------------------
  select array_agg(c.relname order by c.relname) into v_txt
  from pg_class c join pg_namespace s on s.oid = c.relnamespace
  where s.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  n := n || jsonb_build_object('tables_without_rls', coalesce(to_jsonb(v_txt), '[]'::jsonb));
  if coalesce(cardinality(v_txt), 0) > 0 then
    items := items || jsonb_build_object('area', 'Security', 'level', 'red',
      'title', public.woi_count_of(cardinality(v_txt), 'table') || ' without row-level security',
      'detail', 'Anyone with the public key may read or change them: ' || array_to_string(v_txt[1:8], ', '));
  end if;
  select array_agg(c.proname::text order by c.proname) into v_txt
  from pg_proc c join pg_namespace s on s.oid = c.pronamespace
  where s.nspname = 'public' and c.prosecdef
    and not exists (select 1 from unnest(coalesce(c.proconfig, '{}')) cfg where cfg like 'search_path=%');
  if coalesce(cardinality(v_txt), 0) > 0 then
    items := items || jsonb_build_object('area', 'Security', 'level', 'amber',
      'title', public.woi_count_of(cardinality(v_txt), 'privileged function') || ' without a fixed search path',
      'detail', array_to_string(v_txt[1:8], ', '));
  end if;
  select array_agg(id::text || ':' || role order by id) into v_staff from profiles where role in ('admin', 'moderator') and not is_banned;
  select numbers->'staff' into v_prev from daily_briefings where for_date < current_date order by for_date desc limit 1;
  n := n || jsonb_build_object('staff', coalesce(to_jsonb(v_staff), '[]'::jsonb),
    'admins', (select count(*) from profiles where role = 'admin' and not is_banned),
    'moderators', (select count(*) from profiles where role = 'moderator' and not is_banned),
    'bans_24h', (select count(*) from user_strikes where outcome = 'banned' and created_at > now() - interval '24 hours'));
  if v_prev is not null then
    select array_agg(s) into v_new_staff from unnest(coalesce(v_staff, '{}')) s
    where not (v_prev ? s);
    if coalesce(cardinality(v_new_staff), 0) > 0 then
      items := items || jsonb_build_object('area', 'Security', 'level', 'red',
        'title', public.woi_count_of(cardinality(v_new_staff), 'new admin or moderator', 'new admins or moderators') || ' since yesterday',
        'detail', (select string_agg(coalesce(p.display_name, '?') || ' (' || split_part(s, ':', 2) || ')', ', ')
                   from unnest(v_new_staff) s left join profiles p on p.id::text = split_part(s, ':', 1)));
    end if;
  end if;

  v_status := case when exists (select 1 from jsonb_array_elements(items) i where i->>'level' = 'red') then 'red'
                   when jsonb_array_length(items) > 0 then 'amber' else 'green' end;

  select not exists (select 1 from daily_briefings where for_date = current_date) into v_first;
  insert into daily_briefings (for_date, status, items, numbers)
  values (current_date, v_status, items, n)
  on conflict (for_date) do update set status = excluded.status, items = excluded.items, numbers = excluded.numbers, updated_at = now()
  returning * into v_row;

  if v_first then
    insert into notifications (user_id, actor_id, type, message, link)
    select p.id, null, 'briefing',
           case v_status when 'green' then 'Daily briefing: all clear.'
                         else format('Daily briefing: %s need%s you%s.', public.woi_count_of(jsonb_array_length(items), 'thing'), case when jsonb_array_length(items) = 1 then 's' else '' end,
                                     case when v_status = 'red' then ', some urgent' else '' end) end,
           '/admin'
    from profiles p where p.role = 'admin' and not p.is_banned;
  end if;
  return v_row;
end $$;
revoke execute on function public.run_daily_briefing() from public, anon, authenticated;

create function public.refresh_daily_briefing()
returns public.daily_briefings language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  return public.run_daily_briefing();
end $$;

-- Every day at 14:00 UTC (7:00 AM in Phoenix) where pg_cron is available (Supabase has it). Change
-- the time with: select cron.alter_job((select jobid from cron.job where jobname = 'woi-daily-briefing'), schedule => '30 13 * * *');
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'woi-daily-briefing';
    perform cron.schedule('woi-daily-briefing', '0 14 * * *', 'select public.run_daily_briefing()');
  end if;
exception when others then
  raise notice 'daily briefing not scheduled (%). Enable pg_cron in Supabase and run this block again.', sqlerrm;
end $$;

-- =============================================================================
-- 4. The founder inbox
-- =============================================================================
-- urgency: 3 = today, 2 = this week, 1 = when you have time
create function public.founder_inbox(p_limit integer default 200)
returns table (
  lane text, urgency integer, item_type text, item_id text, title text, preview text,
  about_id uuid, about_name text, waiting_since timestamptz, meta jsonb, open_tab text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_me    uuid := auth.uid();
  v_admin boolean := public.woi_is_admin(auth.uid());
begin
  if not public.woi_is_admin_or_moderator(v_me) then
    raise exception 'forbidden: moderators only';
  end if;

  return query
  with brig as (
    select b.*, t.author_id, t.author_name, t.preview
    from public.report_brigades b
    left join lateral public.woi_report_target(b.target_type, b.target_id) t on true
    where b.status = 'open'
  ), safety as (
    select * from public.safety_queue(300)
  ), allrows as (
    -- suspected report brigades
    select 'brigade'::text ln, 3 urg, b.target_type it, b.id::text iid,
           format('Possible report brigade: %s reports', b.report_count) ttl, b.preview pv,
           b.author_id aid, b.author_name aname, b.detected_at ts,
           jsonb_build_object('brigade_id', b.id, 'target_type', b.target_type, 'target_id', b.target_id,
             'signals', b.signals,
             'child_safety', exists (select 1 from safety s where s.target_type = b.target_type and s.target_id = b.target_id
                                     and 'child_safety' = any(s.categories)),
             'held', exists (select 1 from safety s where s.target_type = b.target_type and s.target_id = b.target_id and s.held),
             'reporters', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'handle', p.handle,
                                                     'accuracy', public.woi_reporter_accuracy(p.id),
                                                     'days_old', extract(day from now() - p.created_at)::int)
                                                     order by p.created_at desc), '[]'::jsonb)
                           from public.profiles p where p.id = any(b.reporter_ids))) meta,
           'reports'::text tab
    from brig b
    union all
    -- safety queue (reports and automatic flags), minus the brigade ones
    select 'safety', case when s.severity >= 4 or s.held or s.first_at < now() - interval '48 hours' then 3 else 2 end,
           s.target_type, s.target_type || ':' || s.target_id,
           case when s.report_count > 0 then public.woi_count_of(s.report_count, 'report') || ': ' || array_to_string(s.categories, ', ')
                else 'Flagged: ' || array_to_string(s.flag_rules, ', ') end,
           s.preview, s.author_id, s.author_name, s.first_at,
           jsonb_build_object('target_type', s.target_type, 'target_id', s.target_id, 'severity', s.severity,
             'categories', s.categories, 'held', s.held, 'still_exists', s.still_exists, 'idea_id', s.idea_id,
             'report_count', s.report_count, 'author_strikes', s.author_active_strikes,
             'protected_until', (select protected_until from public.report_protections pr
                                 where pr.target_type = s.target_type and pr.target_id = s.target_id and pr.protected_until > now())),
           'reports'
    from safety s
    where not exists (select 1 from brig b where b.target_type = s.target_type and b.target_id = s.target_id)
    union all
    -- strike appeals
    select 'appeals', case when a.created_at < now() - interval '48 hours' then 3 else 2 end, 'appeal', a.id::text,
           'Appeal of a ' || coalesce(st.category, 'strike') || ' strike', left(a.message, 200),
           a.user_id, p.display_name, a.created_at,
           jsonb_build_object('strike_id', a.strike_id, 'outcome', st.outcome), 'appeals'
    from public.appeals a left join public.user_strikes st on st.id = a.strike_id
    left join public.profiles p on p.id = a.user_id
    where a.status = 'pending'
    union all
    -- identity verification requests
    select 'identity', case when v.created_at < now() - interval '72 hours' then 2 else 1 end, 'verification', v.id::text,
           'Verification request: ' || v.claimed_name, coalesce(left(v.message, 200), v.kind),
           v.user_id, p.display_name, v.created_at, jsonb_build_object('kind', v.kind), 'identity'
    from public.identity_verifications v left join public.profiles p on p.id = v.user_id
    where v.status = 'pending'
    union all
    -- impersonation reports
    select 'identity', 2, 'impersonation', r.id::text, 'Impersonation report',
           coalesce(left(r.details, 200), r.target_type || ' ' || r.target_id),
           r.reporter_id, p.display_name, r.created_at, jsonb_build_object('target_type', r.target_type, 'target_id', r.target_id), 'identity'
    from public.reports r left join public.profiles p on p.id = r.reporter_id
    where r.status = 'open' and r.reason = 'impersonation'
    union all
    -- new ideas from new accounts (last 7 days)
    select 'ideas', 1, 'idea', i.id::text, 'New idea from a new account: ' || coalesce(i.title, 'Untitled'),
           left(i.description, 200), i.author_id, coalesce(p.display_name, i.author_name), i.created_at,
           jsonb_build_object('idea_id', i.id, 'account_days', extract(day from now() - p.created_at)::int), 'content'
    from public.ideas i join public.profiles p on p.id = i.author_id
    where not i.is_seed and i.created_at > now() - interval '7 days' and p.created_at > now() - interval '7 days'
    union all
    -- ranking suggestions waiting for staff
    select 'ideas', 1, 'ranking', q.id::text, 'Ranking suggestion: ' || q.action || ' "' || coalesce(i.title, 'idea') || '"',
           q.reason, i.author_id, i.author_name, q.created_at, jsonb_build_object('idea_id', q.idea_id, 'source', q.source), 'ranking'
    from public.ranking_review_queue q join public.ideas i on i.id = q.idea_id
    where q.status = 'pending'
    union all
    -- feedback, ban reviews, role requests
    select 'people', case when r.target_type in ('ban_review', 'ban_reviews') or r.created_at < now() - interval '7 days' then 2 else 1 end,
           r.target_type, r.id::text,
           case when r.target_type in ('ban_review', 'ban_reviews') then 'Ban review request'
                when r.target_type in ('role_request', 'applications', 'application') then 'Role request'
                else 'Feedback' end,
           coalesce(left(r.details, 200), r.reason), r.reporter_id, p.display_name, r.created_at,
           jsonb_build_object('reason', r.reason),
           case when r.target_type in ('ban_review', 'ban_reviews') then 'ban_reviews'
                when r.target_type in ('role_request', 'applications', 'application') then 'role_requests' else 'feedback' end
    from public.reports r left join public.profiles p on p.id = r.reporter_id
    where r.status = 'open' and r.target_type in ('feedback', 'website_feedback', 'ban_review', 'ban_reviews', 'role_request', 'applications', 'application')
    union all
    -- new category suggestions
    select 'people', 1, 'category', c.id::text, 'Category suggestion: ' || c.name, null,
           c.requester_id, coalesce(p.display_name, c.requested_by), c.created_at, '{}'::jsonb, 'category'
    from public.category_requests c left join public.profiles p on p.id = c.requester_id
    where c.status = 'pending'
    union all
    -- today's briefing (admins only)
    select 'briefing', case d.status when 'red' then 3 when 'amber' then 2 else 1 end, 'briefing', d.id::text,
           case d.status when 'green' then 'Daily briefing: all clear'
                else 'Daily briefing: ' || public.woi_count_of(jsonb_array_length(d.items), 'item') end,
           (select string_agg(x->>'title', ' · ') from jsonb_array_elements(d.items) x),
           null::uuid, null::text, d.created_at, jsonb_build_object('status', d.status), 'inbox'
    from public.daily_briefings d
    where v_admin and d.for_date = (select max(for_date) from public.daily_briefings)
  )
  select ln, urg, it, iid, ttl, pv, aid, aname, ts, meta, tab
  from allrows
  order by urg desc, ts asc nulls last
  limit least(greatest(coalesce(p_limit, 200), 1), 500);

  -- Paid roles waiting for review (the roles marketplace, when it is installed).
  if to_regclass('public.roles') is not null then
    begin
      return query execute $q$
        select 'roles'::text, case when r.created_at < now() - interval '48 hours' then 3 else 2 end, 'role'::text, r.id::text,
               'Role waiting for review: ' || r.title, left(r.description, 200), r.poster_id, p.display_name, r.created_at,
               jsonb_build_object('kind', r.kind, 'review_note', r.review_note), 'roles'::text
        from public.roles r left join public.profiles p on p.id = r.poster_id
        where r.status = 'review'
        order by r.created_at limit 100 $q$;
    exception when others then null;  -- a different roles table: skip the lane
    end;
  end if;
end $$;

-- Counters for the top of the inbox.
create function public.founder_inbox_summary()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'forbidden: moderators only'; end if;
  select jsonb_build_object(
    'done_today', (select count(*) from moderation_actions where created_at >= date_trunc('day', now()) and actor_id is not null)
                + (select count(*) from appeals where decided_at >= date_trunc('day', now()))
                + (select count(*) from identity_verifications where reviewed_at >= date_trunc('day', now()))
                + (select count(*) from report_brigades where decided_at >= date_trunc('day', now())),
    'protected_posts', (select count(*) from report_protections where protected_until > now()),
    'is_admin', public.woi_is_admin(auth.uid())
  ) into v;
  return v;
end $$;

revoke execute on function public.founder_inbox(integer), public.founder_inbox_summary(), public.decide_brigade(uuid, text, text, integer),
  public.protect_target(text, text, integer, text), public.refresh_daily_briefing() from public, anon;
grant execute on function public.founder_inbox(integer), public.founder_inbox_summary(), public.decide_brigade(uuid, text, text, integer),
  public.protect_target(text, text, integer, text), public.refresh_daily_briefing() to authenticated;
