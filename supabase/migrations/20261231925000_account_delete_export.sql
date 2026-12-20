-- Download my data and delete my account.
--
--   export_my_data()                 a member's own rows from every table, as JSON
--   account_deletion_preview()       what deleting would remove or leave, and anything
--                                    that has to happen first (an admin hands over first)
--   woi_prepare_account_deletion(..) service role only, called by the delete-account
--                                    Edge Function just before it deletes the sign-in:
--                                    removes posts, or keeps them as "Former member"
--   woi_account_storage_paths(..)    service role only: uploaded files to remove
--   account_deletions                a count of deletions with no personal details,
--                                    for the transparency report
--
-- Deleting the sign-in (auth.users) then removes or unlinks everything else
-- through the existing on delete cascade / set null rules.

create table public.account_requests (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('export')),
  created_at timestamptz not null default now()
);
create index idx_account_requests_user on public.account_requests (user_id, kind, created_at desc);

create table public.account_deletions (
  id          bigint generated always as identity primary key,
  deleted_at  timestamptz not null default now(),
  kept_posts  boolean not null,
  had_days    integer not null check (had_days >= 0)  -- account age in days, nothing else
);

alter table public.account_requests enable row level security;
alter table public.account_deletions enable row level security;
revoke all on public.account_requests, public.account_deletions from anon, authenticated;

-- Columns that mean "this row is mine". Columns that record someone else acting
-- on a row (reviewed_by, decided_by, set_by, ...) are not listed, so staff notes
-- and other people's details never leave in an export.
create function public.woi_owner_columns()
returns text[] language sql immutable as $$
  select array['user_id', 'author_id', 'created_by', 'actor_id', 'requester_id', 'owner_id', 'creator_id',
               'claimed_by', 'asker_id', 'applicant_id', 'voucher_id', 'uploaded_by', 'sponsor_id', 'sharer_id',
               'reporter_id', 'submitted_by', 'profile_id', 'poster_id', 'pledged_by', 'from_id', 'follower_id',
               'organizer_id', 'leader_id', 'host_id', 'claimant_id', 'blocker_id', 'confirmer_id', 'invited_user_id'];
$$;

-- Tables left out of exports: moderation and staff records.
create function public.woi_export_skip_tables()
returns text[] language sql immutable as $$
  select array['content_flags', 'moderation_actions', 'report_protections', 'protected_names', 'site_control_log',
               'fund_audit', 'account_requests', 'account_deletions', 'push_queue'];
$$;

-- Every (table, column) pair that points at a member and means "mine".
create function public.woi_owner_links()
returns table (tbl text, col text, on_delete text)
language sql stable security definer set search_path = public, pg_catalog as $$
  select cl.relname::text, a.attname::text,
         case c.confdeltype when 'c' then 'delete' when 'n' then 'unlink' else 'block' end
  from pg_constraint c
  join pg_class cl on cl.oid = c.conrelid
  join pg_namespace ns on ns.oid = cl.relnamespace and ns.nspname = 'public'
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
  where c.contype = 'f'
    and c.confrelid in ('public.profiles'::regclass, to_regclass('auth.users'))
    and (a.attname = any (public.woi_owner_columns()) or (cl.relname = 'profiles' and a.attname = 'id'))
    and not (cl.relname = any (public.woi_export_skip_tables()))
    and not (cl.relname = 'notifications' and a.attname = 'actor_id')
  order by 1, 2;
$$;

create function public.export_my_data()
returns jsonb language plpgsql volatile security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_out jsonb := '{}'::jsonb;
  v_rows jsonb;
  r record;
begin
  if v_uid is null then raise exception 'sign in to download your data'; end if;
  if (select count(*) from public.account_requests where user_id = v_uid and kind = 'export'
        and created_at > now() - interval '10 minutes') >= 3 then
    raise exception 'you can download your data 3 times in 10 minutes; try again soon';
  end if;
  insert into public.account_requests (user_id, kind) values (v_uid, 'export');

  for r in select * from public.woi_owner_links() loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from (select * from public.%I where %I = $1 limit 5000) t',
                   r.tbl, r.col)
      into v_rows using v_uid;
    if jsonb_array_length(v_rows) > 0 then
      v_out := v_out || jsonb_build_object(
        case when r.tbl = 'profiles' then 'profile' else r.tbl || case when r.col in ('user_id', 'author_id', 'creator_id') then '' else ' (' || r.col || ')' end end,
        v_rows);
    end if;
  end loop;

  return jsonb_build_object(
    'about', 'Everything World of Ideas stores that belongs to your account, as of exported_at. Up to 5,000 rows per table. '
             'Messages other people sent you and moderators'' notes are not included.',
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at,
                                          'email_confirmed_at', u.email_confirmed_at)
                from auth.users u where u.id = v_uid),
    'data', v_out);
end $$;

-- What deleting would do, for the confirm screen.
create function public.account_deletion_preview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_blockers jsonb := '[]'::jsonb;
  v_warnings jsonb := '[]'::jsonb;
  v_n bigint;
begin
  if v_uid is null then raise exception 'sign in first'; end if;
  if public.woi_is_admin(v_uid) then
    v_blockers := v_blockers || jsonb_build_array('You are an admin. Make someone else an admin, then remove your admin role, before deleting.');
  end if;
  select count(*) into v_n from public.groups g where g.leader_id = v_uid;
  if v_n > 0 then
    v_warnings := v_warnings || jsonb_build_array(format('You lead %s club(s). Hand them to another member first, or they are deleted with your account.', v_n));
  end if;
  if (select coins from public.profiles where id = v_uid) > 0 then
    v_warnings := v_warnings || jsonb_build_array('Your coins are lost. They cannot be refunded or moved.');
  end if;
  return jsonb_build_object(
    'blockers', v_blockers,
    'warnings', v_warnings,
    'posts', jsonb_build_object(
      'ideas', (select count(*) from public.ideas where author_id = v_uid),
      'discussions', (select count(*) from public.discussions where author_id = v_uid),
      'comments', (select count(*) from public.idea_comments where user_id = v_uid)
                + (select count(*) from public.guide_comments where user_id = v_uid),
      'guides', (select count(*) from public.guides where author_id = v_uid)));
end $$;

-- Called by the delete-account Edge Function (service role) right before it
-- deletes the sign-in. p_keep_posts: leave ideas, discussions, guides and
-- comments up under "Former member"; otherwise delete them.
create function public.woi_prepare_account_deletion(p_user uuid, p_keep_posts boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_days integer;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: service role only'; end if;
  if p_user is null or not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'no such account';
  end if;
  if public.woi_is_admin(p_user) then raise exception 'admins hand over their role before deleting'; end if;
  select greatest(0, extract(day from now() - created_at))::integer into v_days from public.profiles where id = p_user;

  if p_keep_posts then
    update public.ideas set author_name = 'Former member', author_avatar = null where author_id = p_user;
    update public.discussions set author = 'Former member', "authorAvatar" = null where author_id = p_user;
    update public.idea_comments set author = 'Former member', author_avatar = null where user_id = p_user;
    update public.guide_comments set author = 'Former member', author_avatar = null where user_id = p_user;
    update public.guides set author_name = 'Former member' where author_id = p_user;
    update public.chat_messages set author = 'Former member', "authorAvatar" = null where user_id = p_user;
  else
    delete from public.idea_comments where user_id = p_user;
    delete from public.guide_comments where user_id = p_user;
    delete from public.chat_messages where user_id = p_user;
    delete from public.discussions where author_id = p_user;
    delete from public.guides where author_id = p_user;
    delete from public.ideas where author_id = p_user;
  end if;

  insert into public.account_deletions (kept_posts, had_days) values (coalesce(p_keep_posts, false), coalesce(v_days, 0));
  return jsonb_build_object('ok', true);
end $$;

-- Uploaded files to remove (service role). Empty where Storage isn't installed.
create function public.woi_account_storage_paths(p_user uuid)
returns table (bucket text, path text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: service role only'; end if;
  if to_regclass('storage.objects') is null then return; end if;
  return query execute
    'select bucket_id::text, name::text from storage.objects
      where bucket_id in (''avatars'', ''idea-images'')
        and (owner = $1 or (bucket_id = ''avatars'' and name like $1::text || ''/%''))'
    using p_user;
end $$;

revoke all on function public.woi_owner_columns(), public.woi_export_skip_tables(), public.woi_owner_links(),
  public.woi_prepare_account_deletion(uuid, boolean), public.woi_account_storage_paths(uuid) from public, anon, authenticated;
grant execute on function public.woi_prepare_account_deletion(uuid, boolean), public.woi_account_storage_paths(uuid) to service_role;
revoke all on function public.export_my_data(), public.account_deletion_preview() from public, anon;
grant execute on function public.export_my_data(), public.account_deletion_preview() to authenticated;
