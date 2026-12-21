-- =====================================================================
-- World of Ideas: Who stands for this (staff-only pilot)
--
-- A member picks bills and ideas they support or oppose, and sees what the
-- officials now in office did and said about each one, with a source for every
-- claim. Runbook: docs/WHO_STANDS.md.
--
-- The rules that live here, not only on the page:
--   * Policies, never candidates or parties. There is no party column, no
--     score, no ranking and no "running for" field, on purpose.
--   * No source, no claim: every record needs an https link.
--   * Two sets of eyes: a record stays hidden until staff check it, and never
--     by the person who typed it in. Rows loaded by the import have no typist,
--     so one staff check is their second look.
--   * Fixes leave a trail: pulling or correcting a checked record writes a
--     line in stand_log, which the page shows.
--   * A member's picks never reach the database. They stay on the device.
--   * Near an election (stand_pauses) the page stops comparing records with
--     picks and only shows the records.
--
-- The switch who_stands starts at 'staff': members cannot open the page or
-- read any of it. Leave it there until a lawyer has looked at the matching.
-- =====================================================================

insert into public.feature_flags (key, label, description, state, sort) values
  ('who_stands', 'Who stands for this',
   'Officials'' public votes and statements next to a member''s own picks. Staff-only pilot: needs a lawyer''s review before members see it.',
   'staff', 195)
on conflict (key) do nothing;

create table public.stand_officials (
  id           text primary key check (id ~ '^[a-z0-9-]{3,80}$'),
  name         text not null check (length(btrim(name)) between 2 and 120),
  office       text not null check (length(office) between 2 and 80),
  -- body: which votes are theirs to cast
  body         text not null check (body in ('local', 'state_house', 'state_senate', 'governor', 'us_house', 'us_senate')),
  jurisdiction text not null check (length(jurisdiction) between 2 and 80),
  district     text check (district is null or length(district) <= 40),
  since        date,
  until        date,           -- last day in office, once known
  contact_url  text check (contact_url is null or contact_url ~ '^https?://'),
  source_url   text not null check (source_url ~ '^https?://'),
  updated_at   timestamptz not null default now()
);
comment on table public.stand_officials is 'People in public office now. Never add party, candidacy, home details or private people.';

create table public.stand_items (
  id          text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  kind        text not null default 'bill' check (kind in ('bill', 'idea')),
  bill_id     uuid references public.bills(id) on delete set null,
  tag         text not null check (length(tag) between 2 and 80),
  title       text not null check (length(title) between 5 and 140),
  summary     text not null check (length(summary) between 10 and 400),
  topic       text not null default 'policy',
  stage       text not null default '' check (length(stage) <= 200),
  -- basis: what is counted as a position on this item, shown beside every result
  basis       text not null check (length(basis) between 10 and 300),
  bodies      text[] not null check (cardinality(bodies) > 0
                and bodies <@ array['local', 'state_house', 'state_senate', 'governor', 'us_house', 'us_senate']),
  source_url  text not null check (source_url ~ '^https://'),
  status      text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  sort        integer not null default 100,
  updated_at  timestamptz not null default now()
);

create table public.stand_records (
  id           uuid primary key default gen_random_uuid(),
  item_id      text not null references public.stand_items(id) on delete cascade,
  official_id  text not null references public.stand_officials(id) on delete cascade,
  kind         text not null check (kind in ('vote', 'said', 'bill', 'signed', 'vetoed')),
  side         text not null check (side in ('for', 'against', 'absent')),
  happened_on  date not null,
  what         text not null check (length(btrim(what)) between 5 and 240),
  context      text check (context is null or length(context) <= 300),
  source_title text not null check (length(btrim(source_title)) between 3 and 160),
  source_url   text not null check (source_url ~ '^https://'),
  status       text not null default 'waiting' check (status in ('waiting', 'checked', 'pulled')),
  entered_by   uuid references public.profiles(id) on delete set null,
  checked_by   uuid references public.profiles(id) on delete set null,
  checked_at   timestamptz,
  created_at   timestamptz not null default now(),
  check (entered_by is null or checked_by is null or entered_by <> checked_by),
  check (kind = 'vote' or side <> 'absent'),
  unique (item_id, official_id, kind, happened_on, source_url)
);
create index idx_stand_records_status on public.stand_records (status, created_at);
create index idx_stand_records_official on public.stand_records (official_id);

create table public.stand_replies (
  id          uuid primary key default gen_random_uuid(),
  official_id text not null references public.stand_officials(id) on delete cascade,
  item_id     text not null references public.stand_items(id) on delete cascade,
  body        text not null check (length(btrim(body)) between 2 and 1200),
  replied_on  date not null default current_date,
  entered_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.stand_log (
  id          bigint generated always as identity primary key,
  official_id text references public.stand_officials(id) on delete set null,
  item_id     text references public.stand_items(id) on delete set null,
  note        text not null check (length(btrim(note)) between 5 and 400),
  staff_id    uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- One row per election; comparing pauses from 60 days before until the day after.
create table public.stand_pauses (
  election_on date primary key,
  label       text not null check (length(label) between 3 and 120)
);

-- Nothing is read or written directly: the functions below decide.
alter table public.stand_officials enable row level security;
alter table public.stand_items     enable row level security;
alter table public.stand_records   enable row level security;
alter table public.stand_replies   enable row level security;
alter table public.stand_log       enable row level security;
alter table public.stand_pauses    enable row level security;
revoke all on public.stand_officials, public.stand_items, public.stand_records, public.stand_replies,
  public.stand_log, public.stand_pauses from anon, authenticated;

-- ---------------------------------------------------------------------
-- The page
-- ---------------------------------------------------------------------
-- Everything the page needs in one read. It takes no picks and no address, so
-- neither can be logged. Only checked records, and only people in office today.
create function public.stand_board()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_pause public.stand_pauses;
begin
  perform public.woi_require_feature('who_stands');
  select * into v_pause from public.stand_pauses
   where current_date between election_on - 60 and election_on + 1 order by election_on limit 1;
  return jsonb_build_object(
    'pause', case when v_pause.election_on is null then null
                  else jsonb_build_object('label', v_pause.label, 'election_on', v_pause.election_on) end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'bill_id', i.bill_id, 'tag', i.tag, 'title', i.title,
        'summary', i.summary, 'topic', i.topic, 'stage', i.stage, 'basis', i.basis, 'bodies', i.bodies, 'source_url', i.source_url) order by i.sort, i.title)
      from public.stand_items i where i.status = 'open'), '[]'::jsonb),
    'officials', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'office', o.office, 'body', o.body,
        'jurisdiction', o.jurisdiction, 'district', o.district, 'since', o.since, 'contact_url', o.contact_url)
        order by array_position(array['local', 'state_house', 'state_senate', 'governor', 'us_house', 'us_senate'], o.body), o.name)
      from public.stand_officials o where (o.since is null or o.since <= current_date) and (o.until is null or o.until >= current_date)), '[]'::jsonb),
    'records', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'item_id', r.item_id, 'official_id', r.official_id, 'kind', r.kind,
        'side', r.side, 'happened_on', r.happened_on, 'what', r.what, 'context', r.context, 'source_title', r.source_title,
        'source_url', r.source_url, 'checked_at', r.checked_at) order by r.happened_on)
      from public.stand_records r join public.stand_items i on i.id = r.item_id and i.status = 'open'
      where r.status = 'checked'), '[]'::jsonb),
    'replies', coalesce((select jsonb_agg(jsonb_build_object('official_id', p.official_id, 'item_id', p.item_id, 'body', p.body, 'replied_on', p.replied_on) order by p.replied_on)
      from public.stand_replies p), '[]'::jsonb),
    'fixes', coalesce((select jsonb_agg(jsonb_build_object('note', l.note, 'on', l.created_at::date) order by l.id desc)
      from (select * from public.stand_log order by id desc limit 50) l), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------
create function public.stand_staff_queue()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can check records.'; end if;
  return jsonb_build_object(
    'waiting', (select count(*) from public.stand_records where status = 'waiting'),
    'checked', (select count(*) from public.stand_records where status = 'checked'),
    -- One vote on one bill is one source: staff open it once and check every name on it.
    'groups', coalesce((select jsonb_agg(g order by g->>'title', g->>'happened_on') from (
      select jsonb_build_object('item_id', i.id, 'tag', i.tag, 'title', i.title, 'basis', i.basis, 'item_status', i.status,
        'source_url', r.source_url, 'source_title', r.source_title, 'happened_on', r.happened_on,
        'records', jsonb_agg(jsonb_build_object('id', r.id, 'official', o.name, 'office', o.office, 'district', o.district, 'kind', r.kind,
          'side', r.side, 'what', r.what, 'context', r.context, 'mine', r.entered_by is not distinct from auth.uid()) order by o.name)) g
      from public.stand_records r join public.stand_items i on i.id = r.item_id join public.stand_officials o on o.id = r.official_id
      where r.status = 'waiting' group by i.id, r.source_url, r.source_title, r.happened_on) x), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'tag', i.tag, 'title', i.title, 'status', i.status,
        'checked', (select count(*) from public.stand_records r where r.item_id = i.id and r.status = 'checked')) order by i.sort, i.title)
      from public.stand_items i), '[]'::jsonb));
end $$;

-- Add one record by hand. It waits for someone else to check it.
create function public.stand_record_add(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can add records.'; end if;
  if (p->>'happened_on')::date > current_date then raise exception 'That date is in the future.'; end if;
  insert into public.stand_records (item_id, official_id, kind, side, happened_on, what, context, source_title, source_url, entered_by)
  values (p->>'item_id', p->>'official_id', p->>'kind', p->>'side', (p->>'happened_on')::date, btrim(p->>'what'),
    nullif(btrim(p->>'context'), ''), btrim(p->>'source_title'), btrim(p->>'source_url'), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Approve or drop records after opening their source.
create function public.stand_records_check(p_ids uuid[], p_ok boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can check records.'; end if;
  if p_ok and exists (select 1 from public.stand_records where id = any(p_ids) and entered_by = auth.uid()) then
    raise exception 'Someone else has to check the records you added.';
  end if;
  if p_ok then
    update public.stand_records set status = 'checked', checked_by = auth.uid(), checked_at = now()
     where id = any(p_ids) and status = 'waiting';
  else
    delete from public.stand_records where id = any(p_ids) and status = 'waiting';
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Take a wrong record off the page and say so in the public list of fixes.
create function public.stand_record_pull(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.stand_records;
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can pull a record.'; end if;
  if length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Say what was wrong. People will see this note.'; end if;
  update public.stand_records set status = 'pulled' where id = p_id and status = 'checked' returning * into r;
  if r.id is null then raise exception 'That record is not on the page.'; end if;
  insert into public.stand_log (official_id, item_id, note, staff_id) values (r.official_id, r.item_id, left(btrim(p_note), 400), auth.uid());
end $$;

-- Show or hide an item. It opens only once it has a checked record.
create function public.stand_item_status(p_item text, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can open an item.'; end if;
  if p_status = 'open' and not exists (select 1 from public.stand_records where item_id = p_item and status = 'checked') then
    raise exception 'Check at least one record first.';
  end if;
  update public.stand_items set status = p_status, updated_at = now() where id = p_item;
  if not found then raise exception 'That item was not found.'; end if;
end $$;

-- Print an office's own reply, word for word.
create function public.stand_reply_add(p_official text, p_item text, p_body text, p_on date default current_date)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_staff(auth.uid()) then raise exception 'Only staff can add a reply.'; end if;
  insert into public.stand_replies (official_id, item_id, body, replied_on, entered_by) values (p_official, p_item, p_body, p_on, auth.uid());
end $$;

-- Load a file of officials, items and votes made by scripts/who-stands. SQL
-- editor or service key only. New records always wait for a staff check, and a
-- record staff already checked or pulled is never changed.
create function public.stand_import(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_o integer; v_i integer; v_r integer;
begin
  insert into public.stand_officials (id, name, office, body, jurisdiction, district, since, until, contact_url, source_url)
  select x.id, x.name, x.office, x.body, x.jurisdiction, x.district, x.since, x.until, x.contact_url, x.source_url
  from jsonb_to_recordset(coalesce(p->'officials', '[]')) as x(id text, name text, office text, body text, jurisdiction text, district text, since date, until date, contact_url text, source_url text)
  on conflict (id) do update set name = excluded.name, office = excluded.office, body = excluded.body, jurisdiction = excluded.jurisdiction,
    district = excluded.district, since = excluded.since, until = excluded.until, contact_url = excluded.contact_url,
    source_url = excluded.source_url, updated_at = now();
  get diagnostics v_o = row_count;
  -- A full list of officials closes the seat of anyone no longer on it, as of
  -- the list's date. Their records stay, but the page stops showing them.
  if p ? 'officials_as_of' then
    if v_o = 0 then raise exception 'officials_as_of needs a full list of officials.'; end if;
    update public.stand_officials set until = (p->>'officials_as_of')::date - 1, updated_at = now()
     where (until is null or until >= (p->>'officials_as_of')::date)
       and id not in (select x->>'id' from jsonb_array_elements(p->'officials') x);
  end if;
  insert into public.stand_items (id, kind, tag, title, summary, topic, stage, basis, bodies, source_url, sort)
  select x.id, coalesce(x.kind, 'bill'), x.tag, x.title, x.summary, coalesce(x.topic, 'policy'), coalesce(x.stage, ''), x.basis,
    array(select jsonb_array_elements_text(x.bodies)), x.source_url, coalesce(x.sort, 100)
  from jsonb_to_recordset(coalesce(p->'items', '[]')) as x(id text, kind text, tag text, title text, summary text, topic text, stage text, basis text, bodies jsonb, source_url text, sort integer)
  on conflict (id) do update set tag = excluded.tag, title = excluded.title, summary = excluded.summary, topic = excluded.topic,
    stage = excluded.stage, basis = excluded.basis, bodies = excluded.bodies, source_url = excluded.source_url, sort = excluded.sort, updated_at = now();
  get diagnostics v_i = row_count;
  insert into public.stand_records (item_id, official_id, kind, side, happened_on, what, context, source_title, source_url)
  select x.item_id, x.official_id, x.kind, x.side, x.happened_on, x.what, x.context, x.source_title, x.source_url
  from jsonb_to_recordset(coalesce(p->'records', '[]')) as x(item_id text, official_id text, kind text, side text, happened_on date, what text, context text, source_title text, source_url text)
  on conflict (item_id, official_id, kind, happened_on, source_url) do nothing;
  get diagnostics v_r = row_count;
  insert into public.stand_pauses (election_on, label)
  select x.election_on, x.label from jsonb_to_recordset(coalesce(p->'pauses', '[]')) as x(election_on date, label text)
  on conflict (election_on) do update set label = excluded.label;
  return jsonb_build_object('officials', v_o, 'items', v_i, 'new_records', v_r);
end $$;

revoke execute on function public.stand_board(), public.stand_staff_queue(), public.stand_record_add(jsonb), public.stand_records_check(uuid[], boolean),
  public.stand_record_pull(uuid, text), public.stand_item_status(text, text), public.stand_reply_add(text, text, text, date), public.stand_import(jsonb)
  from public, anon, authenticated;
grant execute on function public.stand_board() to anon, authenticated;
grant execute on function public.stand_staff_queue(), public.stand_record_add(jsonb), public.stand_records_check(uuid[], boolean),
  public.stand_record_pull(uuid, text), public.stand_item_status(text, text), public.stand_reply_add(text, text, text, date) to authenticated;
grant execute on function public.stand_import(jsonb) to service_role;
