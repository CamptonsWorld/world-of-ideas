-- Outreach: one admin's private address book, message queue, introductions,
-- group chats and email lists, shown in the staff console and on their own
-- computer (private admin repo, outreach/).
--
-- It holds other people's contact details, so:
--   * every row belongs to one admin and only that admin can read it (not other
--     admins, not moderators);
--   * the browser never writes the table directly, only through outreach_sync();
--   * deleting something empties it and keeps just a marker, so the other
--     device knows to delete it too;
--   * a computer connects with its own key, which opens these rows and nothing
--     else. Only a hash of the key is kept, and it can be removed at any time.
-- Nothing here sends a message.

create sequence if not exists public.outreach_rev;
revoke all on sequence public.outreach_rev from public, anon, authenticated;

create table if not exists public.outreach_docs (
  owner_id uuid not null references auth.users(id) on delete cascade,
  col text not null check (col in ('people','messages','links','groups','lists','campaigns','templates','settings')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,60}$'),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 65536),
  deleted boolean not null default false,
  changed_ms bigint not null,           -- when the person changed it; the later change wins
  rev bigint not null,                  -- the order the server saw it; devices ask for "after rev N"
  primary key (owner_id, col, id)
);
create index if not exists outreach_docs_rev on public.outreach_docs (owner_id, rev);

create table if not exists public.outreach_devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
create index if not exists outreach_devices_owner on public.outreach_devices (owner_id);

alter table public.outreach_docs enable row level security;
alter table public.outreach_devices enable row level security;
revoke all on public.outreach_docs, public.outreach_devices from public, anon, authenticated;
grant select on public.outreach_docs to authenticated;
grant select (id, owner_id, name, created_at, last_seen_at) on public.outreach_devices to authenticated;

drop policy if exists outreach_docs_own on public.outreach_docs;
create policy outreach_docs_own on public.outreach_docs for select to authenticated
  using (owner_id = auth.uid() and public.woi_is_admin(auth.uid()));
drop policy if exists outreach_devices_own on public.outreach_devices;
create policy outreach_devices_own on public.outreach_devices for select to authenticated
  using (owner_id = auth.uid() and public.woi_is_admin(auth.uid()));

-- Takes one owner's changes, answers with everything newer than p_since.
create or replace function public.woi_outreach_sync(p_owner uuid, p_since bigint, p_changes jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c jsonb;
  v_ms bigint;
  v_now bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_rows jsonb;
  v_rev bigint;
begin
  if p_changes is null then p_changes := '[]'::jsonb; end if;
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) > 500 then
    raise exception 'send at most 500 changes at a time';
  end if;
  -- One at a time per owner, so no device can skip a change saved a moment earlier.
  perform pg_advisory_xact_lock(hashtextextended('outreach:' || p_owner::text, 0));

  for c in select * from jsonb_array_elements(p_changes) loop
    -- A clock that runs ahead must not win every future edit.
    v_ms := least(coalesce((c->>'t')::bigint, v_now), v_now);
    insert into public.outreach_docs as d (owner_id, col, id, data, deleted, changed_ms, rev)
    values (p_owner, c->>'col', c->>'id',
      case when coalesce((c->>'deleted')::boolean, false) then '{}'::jsonb else coalesce(c->'data', '{}'::jsonb) end,
      coalesce((c->>'deleted')::boolean, false), v_ms, nextval('public.outreach_rev'))
    on conflict (owner_id, col, id) do update
      set data = excluded.data, deleted = excluded.deleted, changed_ms = excluded.changed_ms, rev = excluded.rev
      where excluded.changed_ms >= d.changed_ms
        and (excluded.data, excluded.deleted) is distinct from (d.data, d.deleted);
  end loop;

  if (select count(*) from public.outreach_docs where owner_id = p_owner) > 50000 then
    raise exception 'outreach is full';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('col', col, 'id', id, 'data', data, 'deleted', deleted, 't', changed_ms) order by rev), '[]'::jsonb),
         max(rev)
    into v_rows, v_rev
    from (select * from public.outreach_docs where owner_id = p_owner and rev > coalesce(p_since, 0) order by rev limit 1000) x;
  return jsonb_build_object('rows', v_rows, 'rev', coalesce(v_rev, p_since, 0), 'more', jsonb_array_length(v_rows) = 1000);
end $$;
revoke all on function public.woi_outreach_sync(uuid, bigint, jsonb) from public, anon, authenticated;

create or replace function public.outreach_sync(p_since bigint default 0, p_changes jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  return public.woi_outreach_sync(auth.uid(), p_since, p_changes);
end $$;
revoke all on function public.outreach_sync(bigint, jsonb) from public, anon;
grant execute on function public.outreach_sync(bigint, jsonb) to authenticated;

-- A key for one computer. It is shown once.
create or replace function public.outreach_add_device(p_name text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null or not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if (select count(*) from public.outreach_devices where owner_id = auth.uid()) >= 5 then
    raise exception 'five computers is the limit; remove one first';
  end if;
  insert into public.outreach_devices (owner_id, name, token_hash)
  values (auth.uid(), left(coalesce(nullif(btrim(p_name), ''), 'My computer'), 60), encode(sha256(convert_to(v_token, 'UTF8')), 'hex'));
  return v_token;
end $$;
revoke all on function public.outreach_add_device(text) from public, anon;
grant execute on function public.outreach_add_device(text) to authenticated;

create or replace function public.outreach_remove_device(p_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  delete from public.outreach_devices where id = p_id and owner_id = auth.uid();
end $$;
revoke all on function public.outreach_remove_device(uuid) from public, anon;
grant execute on function public.outreach_remove_device(uuid) to authenticated;

-- The computer has no sign-in, only its key, so this one is open to call. A key
-- stops working when it is removed or when its owner is no longer an admin.
create or replace function public.outreach_device_sync(p_token text, p_since bigint default 0, p_changes jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_owner uuid;
begin
  update public.outreach_devices set last_seen_at = now()
   where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
   returning owner_id into v_owner;
  if v_owner is null or not public.woi_is_admin(v_owner) then raise exception 'forbidden: this computer is not connected'; end if;
  return public.woi_outreach_sync(v_owner, p_since, p_changes);
end $$;
revoke all on function public.outreach_device_sync(text, bigint, jsonb) from public;
grant execute on function public.outreach_device_sync(text, bigint, jsonb) to anon, authenticated;
