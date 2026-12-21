-- Feedback, bug reports and suggestions: one place members tell the team what
-- is broken, what they wish for and what they like, and one inbox where staff
-- sort it, answer it and hand the good ones to Claude to fix.
-- Runbook: docs/FEEDBACK.md. Tests: npm run test:feedback.
--
--   feedback            every report. Members read their own; staff read all.
--                       Every write goes through the functions below.
--   feedback_votes      "Me too" on items staff made public (known issues,
--                       planned work), one per member.
--
-- How fluff is kept out without hiding anything:
--   1. The form coaches as people type (the same rules run here again).
--   2. woi_feedback_signal() rates every report 0 to 1 on plain rules: too
--      short, random typing, repeats itself, only links or emoji. Under 0.2 it
--      goes straight to Filtered (status 'fluff'), and the sender sees
--      "Closed: not enough to act on" with a tip, never silence.
--   3. Claude (founder-ai job feedback_triage, off until an admin turns it on)
--      reads new reports, writes a one-line summary, guesses the area and how
--      bad it is, spots repeats, and may file obvious fluff. It never deletes;
--      Filtered is one tap from the inbox and staff can put anything back.
--   4. Near-repeats are matched to open reports (maybe_dup_of) so staff merge
--      with one tap and the "me too" count grows instead of the pile.
--
-- Bad bugs (sign-in, lost work, payments, privacy, site down) tell admins at
-- once. Members are told when their report is planned, fixed, not planned or
-- answered.

-- =============================================================================
-- 1. Tables
-- =============================================================================
create table public.feedback (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid references public.profiles(id) on delete set null,
  kind           text not null check (kind in ('bug', 'idea', 'question', 'praise', 'other')),
  title          text not null default '' check (char_length(title) <= 140),
  body           text not null default '' check (char_length(body) <= 4000),
  expected       text not null default '' check (char_length(expected) <= 1000),
  steps          text not null default '' check (char_length(steps) <= 2000),
  page           text not null default '' check (char_length(page) <= 300),
  context        jsonb not null default '{}'::jsonb,
  screenshot     text check (screenshot is null or char_length(screenshot) <= 300),
  contact        text not null default '' check (char_length(contact) <= 200),
  status         text not null default 'new'
                 check (status in ('new', 'triaged', 'planned', 'in_progress', 'done', 'wont_do', 'duplicate', 'fluff')),
  severity       text check (severity in ('blocker', 'high', 'normal', 'low')),
  area           text check (char_length(area) <= 40),
  signal         numeric(4,3) not null default 0.5,
  signal_notes   text[] not null default '{}',
  content_hash   text not null default '',
  maybe_dup_of   uuid references public.feedback(id) on delete set null,
  duplicate_of   uuid references public.feedback(id) on delete set null,
  -- Claude's read (feedback_triage)
  ai_summary     text,
  ai_kind        text,
  ai_severity    text,
  ai_area        text,
  ai_actionable  boolean,
  ai_reason      text,
  ai_repro       text,
  ai_model       text,
  ai_at          timestamptz,
  -- Staff
  reply          text not null default '' check (char_length(reply) <= 1500),
  staff_note     text not null default '' check (char_length(staff_note) <= 2000),
  is_public      boolean not null default false,
  public_title   text not null default '' check (char_length(public_title) <= 140),
  handled_by     uuid references public.profiles(id) on delete set null,
  handled_at     timestamptz,
  alerted_at     timestamptz,
  sent_to_claude_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index idx_feedback_status on public.feedback (status, created_at desc);
create index idx_feedback_user on public.feedback (user_id, created_at desc);
create index idx_feedback_untriaged on public.feedback (created_at) where ai_at is null and status = 'new';

create table public.feedback_votes (
  feedback_id uuid not null references public.feedback(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (feedback_id, user_id)
);

alter table public.feedback enable row level security;
alter table public.feedback_votes enable row level security;
create policy feedback_read on public.feedback for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
create policy feedback_votes_read on public.feedback_votes for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke insert, update, delete on public.feedback, public.feedback_votes from anon, authenticated;
revoke select on public.feedback, public.feedback_votes from anon;

-- =============================================================================
-- 2. Plain-rule helpers (the form runs the same rules: src/feedback/signal.js)
-- =============================================================================
-- Words of three letters or more, lower case, no repeats.
create function public.woi_feedback_words(p_text text)
returns text[] language sql immutable as $$
  select coalesce(array_agg(distinct w), '{}')
  from regexp_split_to_table(lower(coalesce(p_text, '')), '[^[:alnum:]]+') w
  where char_length(w) >= 3;
$$;

-- 0 to 1: how much a person can act on this. Notes say why it lost points.
create function public.woi_feedback_signal(p_kind text, p_title text, p_body text,
  p_expected text default '', p_steps text default '', out signal numeric, out notes text[])
language plpgsql immutable as $$
declare
  v_text   text := trim(coalesce(p_title, '') || ' ' || coalesce(p_body, '') || ' ' || coalesce(p_expected, '') || ' ' || coalesce(p_steps, ''));
  v_words  text[];
  v_all    integer;
  v_unique integer;
  v_letters integer;
  v_links  integer;
  s numeric := 0.5;
begin
  notes := '{}';
  select count(*) into v_all from regexp_split_to_table(lower(v_text), '[^[:alnum:]]+') w where char_length(w) >= 2;
  v_words := public.woi_feedback_words(v_text);
  v_unique := coalesce(array_length(v_words, 1), 0);
  v_letters := char_length(regexp_replace(v_text, '[^[:alpha:]]', '', 'g'));
  v_links := (select count(*) from regexp_matches(v_text, 'https?://', 'gi'));

  -- Praise is welcome short ("love the globe!"), so it only loses points for noise.
  if p_kind <> 'praise' then
    if char_length(v_text) < 15 then s := s - 0.4; notes := notes || 'very short'::text; end if;
    if v_all < 4 then s := s - 0.3; notes := notes || 'only a few words'::text;
    elsif v_all >= 12 then s := s + 0.2;
    end if;
    if v_all >= 30 then s := s + 0.1; end if;
  elsif v_all = 0 then
    s := s - 0.5; notes := notes || 'no words'::text;
  end if;
  if v_all >= 6 and v_unique::numeric / greatest(v_all, 1) < 0.35 then
    s := s - 0.3; notes := notes || 'repeats itself'::text;
  end if;
  if v_text ~* '([^aeiouy0-9[:space:][:punct:]])\1{4,}|[bcdfghjklmnpqrstvwxz]{7,}|(.)\2{5,}' then
    s := s - 0.3; notes := notes || 'looks like random typing'::text;
  end if;
  if char_length(v_text) > 0 and v_letters::numeric / char_length(v_text) < 0.4 then
    s := s - 0.3; notes := notes || 'mostly symbols or emoji'::text;
  end if;
  if v_links >= 3 or (v_links >= 1 and v_all < 6) then
    s := s - 0.3; notes := notes || 'mostly links'::text;
  end if;
  if p_kind = 'bug' then
    if coalesce(trim(p_steps), '') <> '' or coalesce(trim(p_expected), '') <> '' then s := s + 0.1; end if;
    if v_text ~* '\m(when|after|clicked|click|tap|tapped|tried|page|button|error|screen|loading|says)\M' then s := s + 0.1; end if;
  end if;
  signal := round(least(greatest(s, 0), 1), 3);
end;
$$;

-- A first guess at how bad a bug is, from its words. Staff and Claude refine it.
create function public.woi_feedback_severity(p_kind text, p_text text)
returns text language sql immutable as $$
  select case
    when p_kind <> 'bug' then null
    when p_text ~* '(whole site|site is down|nothing loads|can''?t open the site|everything is broken|site won''?t load)' then 'blocker'
    when p_text ~* '(can''?t|cannot|unable to|won''?t let me|doesn''?t let me|not able to)\s+(log ?in|sign ?in|sign ?up|log on|post|save|pay|reset|delete)'
      or p_text ~* '\m(lost|deleted|disappeared|vanished|charged|double charged|refund|hacked|leak|leaked|private|someone else''?s|security|crash|crashes|crashed|white screen|blank screen|blank page)\M' then 'high'
    when p_text ~* '\m(typo|spelling|misspelled|grammar|alignment|misaligned|color|colour|font)\M' then 'low'
    else 'normal'
  end;
$$;

-- Keeps only the context keys the form sends, and keeps it small.
create function public.woi_feedback_context(p jsonb)
returns jsonb language plpgsql immutable as $$
declare v jsonb := '{}'::jsonb; k text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return v; end if;
  foreach k in array array['path', 'page', 'browser', 'os', 'device', 'viewport', 'lang', 'theme', 'layout', 'version', 'online', 'app', 'signed_in', 'tz'] loop
    if p ? k and jsonb_typeof(p->k) in ('string', 'number', 'boolean') then
      v := v || jsonb_build_object(k, left(p->>k, 200));
    end if;
  end loop;
  if jsonb_typeof(p->'errors') = 'array' then
    v := v || jsonb_build_object('errors', (select coalesce(jsonb_agg(left(e, 400)), '[]'::jsonb)
      from (select jsonb_array_elements_text(p->'errors') e limit 5) x));
  end if;
  return v;
end;
$$;

-- The closest open report (same family: bugs with bugs, wishes with wishes),
-- if it shares most of its words. Null when nothing is close.
create function public.woi_feedback_similar(p_id uuid, p_kind text, p_text text)
returns uuid language sql stable security definer set search_path = public as $$
  with mine as (select public.woi_feedback_words(p_text) w),
  cand as (
    select f.id, public.woi_feedback_words(f.title || ' ' || f.body) w, f.created_at
    from public.feedback f
    where f.id <> coalesce(p_id, '00000000-0000-0000-0000-000000000000'::uuid)
      and f.status in ('new', 'triaged', 'planned', 'in_progress')
      and f.duplicate_of is null
      and (f.kind = 'bug') = (p_kind = 'bug')
      and f.created_at > now() - interval '120 days'
    order by f.created_at desc limit 400
  ), scored as (
    select c.id, c.created_at,
      (select count(*) from unnest(c.w) x where x = any(m.w))::numeric
        / nullif((select count(*) from (select unnest(c.w) union select unnest(m.w)) u), 0) sim
    from cand c, mine m
    where coalesce(array_length(m.w, 1), 0) >= 3 and coalesce(array_length(c.w, 1), 0) >= 3
  )
  select id from scored where sim >= 0.5 order by sim desc, created_at limit 1;
$$;
revoke execute on function public.woi_feedback_similar(uuid, text, text) from public, anon, authenticated;

-- What the sender sees for each status.
create function public.woi_feedback_status_label(p_status text)
returns text language sql immutable as $$
  select case p_status
    when 'new' then 'Sent' when 'triaged' then 'Read by the team' when 'planned' then 'Planned'
    when 'in_progress' then 'Being worked on' when 'done' then 'Done' when 'wont_do' then 'Not planned'
    when 'duplicate' then 'Already reported' when 'fluff' then 'Closed: not enough to act on'
    else p_status end;
$$;

-- =============================================================================
-- 3. Members
-- =============================================================================
-- Send a report. Visitors may send too (no screenshot, a small shared limit);
-- members get their own limit. Returns {id, status, signal, notes, similar}.
create function public.feedback_send(
  p_kind text, p_title text, p_body text,
  p_expected text default '', p_steps text default '', p_page text default '',
  p_context jsonb default '{}'::jsonb, p_screenshot text default null, p_contact text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_staff boolean := public.woi_is_admin_or_moderator(v_uid);
  v_title text := left(trim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), 140);
  v_body  text := left(trim(coalesce(p_body, '')), 4000);
  v_exp   text := left(trim(coalesce(p_expected, '')), 1000);
  v_steps text := left(trim(coalesce(p_steps, '')), 2000);
  v_hash  text;
  v_sig   record;
  v_sev   text;
  v_status text := 'new';
  v_id    uuid;
  v_dup   uuid;
  v_shot  text := nullif(trim(coalesce(p_screenshot, '')), '');
begin
  if p_kind not in ('bug', 'idea', 'question', 'praise', 'other') then raise exception 'pick what kind of feedback this is'; end if;
  if char_length(v_title) = 0 and char_length(v_body) = 0 then raise exception 'write a few words first'; end if;
  if v_uid is not null and exists (select 1 from public.profiles where id = v_uid and is_banned) then
    raise exception 'banned accounts can''t send feedback. Use the appeal form instead';
  end if;

  -- Limits: members 8 an hour and 25 a day; visitors share 30 an hour.
  if v_uid is null then
    if (select count(*) from public.feedback where user_id is null and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'lots of visitors are sending feedback right now. Please sign in, or try again in an hour';
    end if;
    v_shot := null;
  elsif not v_staff then
    if (select count(*) from public.feedback where user_id = v_uid and created_at > now() - interval '1 hour') >= 8
       or (select count(*) from public.feedback where user_id = v_uid and created_at > now() - interval '1 day') >= 25 then
      raise exception 'that''s a lot of feedback in a short time. Thank you! Please wait a little before sending more';
    end if;
  end if;
  -- A screenshot must sit in the sender's own folder.
  if v_shot is not null and v_shot !~ ('^' || v_uid::text || '/[A-Za-z0-9._-]+$') then v_shot := null; end if;

  -- The same words from the same person in the last week: keep the first one.
  v_hash := md5(lower(regexp_replace(v_title || '|' || v_body, '\s+', ' ', 'g')));
  select id into v_id from public.feedback
  where content_hash = v_hash and user_id is not distinct from v_uid and created_at > now() - interval '7 days'
    and (v_uid is not null or created_at > now() - interval '10 minutes')
  order by created_at limit 1;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'status', (select status from public.feedback where id = v_id), 'repeat', true);
  end if;

  select * into v_sig from public.woi_feedback_signal(p_kind, v_title, v_body, v_exp, v_steps);
  v_sev := public.woi_feedback_severity(p_kind, v_title || ' ' || v_body || ' ' || v_steps);
  if v_sig.signal < 0.2 then v_status := 'fluff'; end if;
  v_dup := public.woi_feedback_similar(null, p_kind, v_title || ' ' || v_body);

  insert into public.feedback (user_id, kind, title, body, expected, steps, page, context, screenshot, contact,
    status, severity, signal, signal_notes, content_hash, maybe_dup_of)
  values (v_uid, p_kind, v_title, v_body, v_exp, v_steps, left(coalesce(p_page, ''), 300),
    public.woi_feedback_context(p_context), v_shot, case when v_uid is null then left(trim(coalesce(p_contact, '')), 200) else '' end,
    v_status, v_sev, v_sig.signal, v_sig.notes, v_hash, v_dup)
  returning id into v_id;

  -- Bad bugs reach admins at once (fluff never does).
  if v_status = 'new' and v_sev in ('blocker', 'high') then
    perform public.woi_notify_admins('feedback',
      case when v_sev = 'blocker' then 'Site-wide problem reported: ' else 'Serious bug reported: ' end || left(coalesce(nullif(v_title, ''), v_body), 90),
      '/?founder=feedback');
    update public.feedback set alerted_at = now() where id = v_id;
  end if;

  return jsonb_build_object('id', v_id, 'status', v_status, 'label', public.woi_feedback_status_label(v_status),
    'signal', v_sig.signal, 'notes', to_jsonb(v_sig.notes), 'similar', v_dup is not null);
end;
$$;
grant execute on function public.feedback_send(text, text, text, text, text, text, jsonb, text, text) to anon, authenticated;

-- Your own reports with where they stand and the team's answer.
create function public.feedback_mine(p_limit integer default 50)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', f.id, 'kind', f.kind, 'title', f.title, 'body', left(f.body, 400), 'status', f.status,
      'label', public.woi_feedback_status_label(f.status), 'reply', f.reply, 'created_at', f.created_at,
      'updated_at', f.updated_at, 'is_public', f.is_public,
      'me_too', (select count(*) from public.feedback_votes v where v.feedback_id = coalesce(f.duplicate_of, f.id)))
    order by f.created_at desc), '[]'::jsonb)
  from (select * from public.feedback where user_id = auth.uid() and auth.uid() is not null
        order by created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) f;
$$;

-- Known issues and planned work staff chose to show, so people can add
-- "me too" instead of writing the same report again. Anyone can read it.
create function public.feedback_public()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.j order by x.rank, x.votes desc, x.updated_at desc), '[]'::jsonb) from (
    select jsonb_build_object('id', f.id, 'kind', f.kind,
        'title', coalesce(nullif(f.public_title, ''), f.title), 'status', f.status,
        'label', public.woi_feedback_status_label(f.status), 'note', f.reply,
        'votes', (select count(*) from public.feedback_votes v where v.feedback_id = f.id),
        'mine', exists (select 1 from public.feedback_votes v where v.feedback_id = f.id and v.user_id = auth.uid()),
        'updated_at', f.updated_at) j,
      case f.status when 'in_progress' then 0 when 'planned' then 1 when 'triaged' then 2 when 'new' then 2 else 3 end rank,
      (select count(*) from public.feedback_votes v where v.feedback_id = f.id) votes, f.updated_at
    from public.feedback f
    where f.is_public and f.duplicate_of is null
      and (f.status in ('new', 'triaged', 'planned', 'in_progress') or (f.status = 'done' and f.updated_at > now() - interval '30 days'))
    order by f.updated_at desc limit 60
  ) x;
$$;
grant execute on function public.feedback_public() to anon, authenticated;

-- "Me too" on a public item (tap again to take it back). Returns the new count.
create function public.feedback_me_too(p_id uuid, p_on boolean default true)
returns integer language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in to add your vote'; end if;
  if not exists (select 1 from public.feedback where id = p_id and is_public and duplicate_of is null) then
    raise exception 'that item isn''t open for votes';
  end if;
  if coalesce(p_on, true) then
    insert into public.feedback_votes (feedback_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
  else
    delete from public.feedback_votes where feedback_id = p_id and user_id = auth.uid();
  end if;
  return (select count(*) from public.feedback_votes where feedback_id = p_id);
end;
$$;

-- =============================================================================
-- 4. Staff
-- =============================================================================
-- Views: inbox (new and read, not praise), urgent (blocker/high in the inbox),
-- planned (planned and being worked on), closed (done, not planned, repeats),
-- filtered (fluff), praise, all.
create function public.feedback_staff_list(p_view text default 'inbox', p_kind text default null,
  p_search text default null, p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_q text := nullif(trim(coalesce(p_search, '')), '');
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return coalesce((select jsonb_agg(row_j order by sort_key, created_at desc) from (
    select jsonb_build_object(
        'id', f.id, 'kind', f.kind, 'title', f.title, 'body', f.body, 'expected', f.expected, 'steps', f.steps,
        'page', f.page, 'context', f.context, 'screenshot', f.screenshot, 'contact', f.contact,
        'status', f.status, 'severity', f.severity, 'area', f.area, 'signal', f.signal, 'signal_notes', to_jsonb(f.signal_notes),
        'maybe_dup_of', f.maybe_dup_of, 'duplicate_of', f.duplicate_of,
        'dup_title', (select coalesce(nullif(d.title, ''), left(d.body, 80)) from public.feedback d where d.id = coalesce(f.duplicate_of, f.maybe_dup_of)),
        'repeats', (select count(*) from public.feedback d where d.duplicate_of = f.id),
        'me_too', (select count(*) from public.feedback_votes v where v.feedback_id = f.id),
        'ai_summary', f.ai_summary, 'ai_kind', f.ai_kind, 'ai_severity', f.ai_severity, 'ai_area', f.ai_area,
        'ai_actionable', f.ai_actionable, 'ai_reason', f.ai_reason, 'ai_repro', f.ai_repro, 'ai_at', f.ai_at,
        'reply', f.reply, 'staff_note', f.staff_note, 'is_public', f.is_public, 'public_title', f.public_title,
        'sent_to_claude_at', f.sent_to_claude_at, 'handled_at', f.handled_at,
        'handled_by', (select coalesce(p.handle, p.username) from public.profiles p where p.id = f.handled_by),
        'author', case when f.user_id is null then null else (select jsonb_build_object('id', p.id,
            'name', coalesce(p.display_name, p.username), 'handle', p.handle, 'joined', p.created_at, 'role', p.role)
          from public.profiles p where p.id = f.user_id) end,
        'created_at', f.created_at, 'updated_at', f.updated_at) row_j,
      case coalesce(f.severity, 'normal') when 'blocker' then 0 when 'high' then 1 when 'normal' then 2 else 3 end
        - least((select count(*) from public.feedback_votes v where v.feedback_id = f.id) + (select count(*) from public.feedback d where d.duplicate_of = f.id), 3) * 0.3 sort_key,
      f.created_at
    from public.feedback f
    where case coalesce(p_view, 'inbox')
        when 'inbox' then f.status in ('new', 'triaged') and f.kind <> 'praise'
        when 'urgent' then f.status in ('new', 'triaged') and f.severity in ('blocker', 'high')
        when 'planned' then f.status in ('planned', 'in_progress')
        when 'closed' then f.status in ('done', 'wont_do', 'duplicate')
        when 'filtered' then f.status = 'fluff'
        when 'praise' then f.kind = 'praise' and f.status <> 'fluff'
        else true end
      and (p_kind is null or f.kind = p_kind)
      and (v_q is null or f.title ilike '%' || v_q || '%' or f.body ilike '%' || v_q || '%' or f.page ilike '%' || v_q || '%'
           or coalesce(f.ai_summary, '') ilike '%' || v_q || '%')
    order by f.created_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 300)
  ) x), '[]'::jsonb);
end;
$$;

create function public.feedback_staff_counts()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return (select jsonb_build_object(
    'inbox', count(*) filter (where status in ('new', 'triaged') and kind <> 'praise'),
    'new', count(*) filter (where status = 'new' and kind <> 'praise'),
    'urgent', count(*) filter (where status in ('new', 'triaged') and severity in ('blocker', 'high')),
    'planned', count(*) filter (where status in ('planned', 'in_progress')),
    'filtered', count(*) filter (where status = 'fluff' and created_at > now() - interval '30 days'),
    'praise', count(*) filter (where kind = 'praise' and status <> 'fluff' and created_at > now() - interval '30 days'),
    'week', count(*) filter (where created_at > now() - interval '7 days'),
    'fixed_week', count(*) filter (where status = 'done' and handled_at > now() - interval '7 days'),
    'triage_on', coalesce((select s.enabled and coalesce((s.jobs->>'feedback_triage')::boolean, false) from public.ai_settings s where s.id = 1), false))
  from public.feedback);
end;
$$;

-- Tells the sender about a decision, once per change.
create function public.woi_feedback_tell(f public.feedback, p_old_status text, p_old_reply text)
returns void language plpgsql security definer set search_path = public as $$
declare v_what text := coalesce(nullif(f.title, ''), left(f.body, 60));
begin
  if f.user_id is null then return; end if;
  if f.status is distinct from p_old_status and f.status in ('planned', 'in_progress', 'done', 'wont_do', 'duplicate') then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (f.user_id, null, 'feedback',
      case f.status
        when 'planned' then 'Your feedback is planned: '
        when 'in_progress' then 'We''re working on your feedback: '
        when 'done' then 'Fixed, thanks to you: '
        when 'wont_do' then 'An answer on your feedback: '
        else 'Someone reported this first, and your report was added to theirs: ' end || left(v_what, 80),
      '/?feedback=mine');
  elsif coalesce(f.reply, '') <> '' and f.reply is distinct from p_old_reply then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (f.user_id, null, 'feedback', 'The team answered your feedback: ' || left(v_what, 80), '/?feedback=mine');
  end if;
end;
$$;
revoke execute on function public.woi_feedback_tell(public.feedback, text, text) from public, anon, authenticated;

-- Change one report. p_patch keys: status, severity, area, reply, staff_note,
-- is_public, public_title, duplicate_of (null to undo), maybe_dup_of (null to dismiss).
create function public.feedback_update(p_id uuid, p_patch jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare f public.feedback; v_old_status text; v_old_reply text; v_into uuid;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  select * into f from public.feedback where id = p_id for update;
  if f.id is null then raise exception 'that report was not found'; end if;
  v_old_status := f.status; v_old_reply := f.reply;

  if p_patch ? 'status' then
    if p_patch->>'status' not in ('new', 'triaged', 'planned', 'in_progress', 'done', 'wont_do', 'duplicate', 'fluff') then
      raise exception 'unknown status';
    end if;
    f.status := p_patch->>'status';
    if f.status <> 'duplicate' then f.duplicate_of := null; end if;
  end if;
  if p_patch ? 'severity' then
    if p_patch->>'severity' is not null and p_patch->>'severity' not in ('blocker', 'high', 'normal', 'low') then raise exception 'unknown severity'; end if;
    f.severity := p_patch->>'severity';
  end if;
  if p_patch ? 'area' then f.area := left(nullif(trim(p_patch->>'area'), ''), 40); end if;
  if p_patch ? 'reply' then f.reply := left(trim(coalesce(p_patch->>'reply', '')), 1500); end if;
  if p_patch ? 'staff_note' then f.staff_note := left(trim(coalesce(p_patch->>'staff_note', '')), 2000); end if;
  if p_patch ? 'is_public' then f.is_public := coalesce((p_patch->>'is_public')::boolean, false); end if;
  if p_patch ? 'public_title' then f.public_title := left(trim(coalesce(p_patch->>'public_title', '')), 140); end if;
  if p_patch ? 'maybe_dup_of' then f.maybe_dup_of := (p_patch->>'maybe_dup_of')::uuid; end if;
  if p_patch ? 'duplicate_of' then
    v_into := (p_patch->>'duplicate_of')::uuid;
    if v_into is null then
      f.duplicate_of := null;
      if f.status = 'duplicate' then f.status := 'triaged'; end if;
    else
      if v_into = f.id then raise exception 'a report can''t repeat itself'; end if;
      -- Always point at the first report, never at another repeat.
      select coalesce(duplicate_of, id) into v_into from public.feedback where id = v_into;
      if v_into is null then raise exception 'the report to merge into was not found'; end if;
      if v_into = f.id then raise exception 'a report can''t repeat itself'; end if;
      f.duplicate_of := v_into; f.status := 'duplicate'; f.maybe_dup_of := null; f.is_public := false;
      -- Repeats of this one move along, and its voters count on the first.
      update public.feedback set duplicate_of = v_into where duplicate_of = f.id;
      insert into public.feedback_votes (feedback_id, user_id)
        select v_into, user_id from public.feedback_votes where feedback_id = f.id on conflict do nothing;
      if f.user_id is not null then
        insert into public.feedback_votes (feedback_id, user_id) values (v_into, f.user_id) on conflict do nothing;
      end if;
    end if;
  end if;

  update public.feedback set status = f.status, severity = f.severity, area = f.area, reply = f.reply,
    staff_note = f.staff_note, is_public = f.is_public, public_title = f.public_title,
    maybe_dup_of = f.maybe_dup_of, duplicate_of = f.duplicate_of,
    handled_by = auth.uid(), handled_at = now(), updated_at = now()
  where id = f.id returning * into f;

  perform public.woi_feedback_tell(f, v_old_status, v_old_reply);
  -- People who said "me too" hear when it is fixed.
  if f.status = 'done' and v_old_status <> 'done' then
    insert into public.notifications (user_id, actor_id, type, message, link)
    select v.user_id, null, 'feedback', 'Fixed: ' || left(coalesce(nullif(f.public_title, ''), f.title, ''), 80), '/?feedback=known'
    from public.feedback_votes v where v.feedback_id = f.id and v.user_id is distinct from f.user_id;
  end if;
  return jsonb_build_object('id', f.id, 'status', f.status);
end;
$$;

-- Several at once (after handing them to Claude, say). p_status may be null
-- to only stamp sent_to_claude_at.
create function public.feedback_bulk(p_ids uuid[], p_status text default null, p_sent_to_claude boolean default false)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; n integer := 0;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  if coalesce(array_length(p_ids, 1), 0) > 200 then raise exception 'at most 200 at a time'; end if;
  foreach v_id in array coalesce(p_ids, '{}') loop
    if p_status is not null then perform public.feedback_update(v_id, jsonb_build_object('status', p_status)); end if;
    if p_sent_to_claude then update public.feedback set sent_to_claude_at = now() where id = v_id; end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function public.feedback_staff_list(text, text, text, integer), public.feedback_staff_counts(),
  public.feedback_update(uuid, jsonb), public.feedback_bulk(uuid[], text, boolean) from anon;

-- =============================================================================
-- 5. Claude's read (founder-ai job feedback_triage), off until an admin turns it on
-- =============================================================================
do $$
declare v_jobs text[];
begin
  select array_agg(distinct j order by j) into v_jobs from (
    select unnest(array['post_review', 'ask', 'summary', 'feed_review', 'fund_check', 'feed_scan', 'feedback_triage']) j
    union select jsonb_object_keys(models) from public.ai_settings
    union select jsonb_object_keys(jobs) from public.ai_settings
    union select job from public.ai_usage
  ) x;
  alter table public.ai_usage drop constraint if exists ai_usage_job_check;
  execute format('alter table public.ai_usage add constraint ai_usage_job_check check (job = any (%L::text[]))', v_jobs);
end $$;

update public.ai_settings set
  models = models || jsonb_build_object('feedback_triage', 'claude-opus-5-5'),
  jobs   = jobs || jsonb_build_object('feedback_triage', false)
where id = 1 and not (jobs ? 'feedback_triage');

insert into public.ai_job_caps (job, cap_cents) values ('feedback_triage', 300) on conflict (job) do nothing;

-- New reports Claude hasn't read yet (oldest first), plus the open reports it
-- can match repeats against. {skip} when the job's own limit is used up.
create function public.founder_ai_feedback_queue(p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cap numeric; v_spent numeric;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  select cap_cents into v_cap from public.ai_job_caps where job = 'feedback_triage';
  v_spent := public.woi_ai_job_spent_cents('feedback_triage');
  if v_cap is not null and v_spent >= v_cap then
    return jsonb_build_object('skip', 'the feedback triage''s own monthly limit is used up', 'items', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title,
        'body', left(f.body, 2500), 'expected', left(f.expected, 600), 'steps', left(f.steps, 1200), 'page', f.page,
        'context', f.context - 'errors', 'errors', f.context->'errors', 'signal', f.signal) order by f.created_at)
      from (select * from public.feedback where ai_at is null and status = 'new' and created_at > now() - interval '14 days'
            order by created_at limit least(greatest(coalesce(p_limit, 20), 1), 50)) f), '[]'::jsonb),
    'open', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind,
        'title', coalesce(nullif(o.ai_summary, ''), nullif(o.title, ''), left(o.body, 120))))
      from (select * from public.feedback where status in ('triaged', 'planned', 'in_progress')
              or (status = 'new' and ai_at is not null)
            order by updated_at desc limit 80) o), '[]'::jsonb),
    'spent_cents', round(v_spent, 2), 'cap_cents', v_cap);
end $$;

-- Save Claude's reads. p_items: [{id, kind, severity, area, summary, actionable,
-- fluff, duplicate_of, reason, repro}]. Claude may file obvious fluff and
-- suggest a repeat (never one it also calls actionable); it never deletes,
-- merges or answers anyone, and staff can put a filed report back.
create function public.founder_ai_record_feedback(p_items jsonb, p_model text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare it jsonb; f public.feedback; v_dup uuid; v_sev text; n integer := 0; filed integer := 0; alerted integer := 0;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: server only'; end if;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    select * into f from public.feedback where id = (it->>'id')::uuid and ai_at is null for update;
    if f.id is null then continue; end if;
    v_dup := null;
    if coalesce(it->>'duplicate_of', '') ~ '^[0-9a-f-]{36}$' then
      select id into v_dup from public.feedback where id = (it->>'duplicate_of')::uuid and id <> f.id
        and status in ('new', 'triaged', 'planned', 'in_progress');
    end if;
    v_sev := case when it->>'severity' in ('blocker', 'high', 'normal', 'low') then it->>'severity' end;
    update public.feedback set
      ai_summary = left(it->>'summary', 200),
      ai_kind = case when it->>'kind' in ('bug', 'idea', 'question', 'praise', 'other') then it->>'kind' end,
      ai_severity = v_sev,
      ai_area = left(it->>'area', 40),
      ai_actionable = (it->>'actionable')::boolean,
      ai_reason = left(it->>'reason', 400),
      ai_repro = left(it->>'repro', 800),
      ai_model = left(p_model, 60), ai_at = now(),
      area = coalesce(area, left(it->>'area', 40)),
      -- Claude's severity counts only for bugs and only when it is not lower
      -- than the word check's (a person can always change it).
      severity = case when f.kind = 'bug' and v_sev is not null and
                   (case v_sev when 'blocker' then 0 when 'high' then 1 when 'normal' then 2 else 3 end)
                   < (case coalesce(f.severity, 'low') when 'blocker' then 0 when 'high' then 1 when 'normal' then 2 else 3 end)
                 then v_sev else f.severity end,
      maybe_dup_of = coalesce(f.maybe_dup_of, v_dup),
      status = case when coalesce((it->>'fluff')::boolean, false) and not coalesce((it->>'actionable')::boolean, false) and f.status = 'new' then 'fluff' else f.status end,
      staff_note = case when coalesce((it->>'fluff')::boolean, false) and not coalesce((it->>'actionable')::boolean, false) and f.status = 'new'
                     then left(trim(f.staff_note || ' Filed by Claude: ' || coalesce(it->>'reason', '')), 2000) else f.staff_note end
    where id = f.id returning * into f;
    n := n + 1;
    if f.status = 'fluff' then filed := filed + 1; end if;
    if f.status = 'new' and f.severity in ('blocker', 'high') and f.alerted_at is null then
      perform public.woi_notify_admins('feedback', 'Serious bug reported: ' || left(coalesce(f.ai_summary, f.title), 90), '/?founder=feedback');
      update public.feedback set alerted_at = now() where id = f.id;
      alerted := alerted + 1;
    end if;
  end loop;
  return jsonb_build_object('saved', n, 'filed', filed, 'alerted', alerted);
end $$;
revoke execute on function public.founder_ai_feedback_queue(integer), public.founder_ai_record_feedback(jsonb, text) from public, anon, authenticated;
grant execute on function public.founder_ai_feedback_queue(integer), public.founder_ai_record_feedback(jsonb, text) to service_role;

create function public.woi_feedback_triage_kick()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.ai_settings s
                 where s.id = 1 and s.enabled and coalesce((s.jobs->>'feedback_triage')::boolean, false)) then
    return;
  end if;
  if not exists (select 1 from public.feedback where ai_at is null and status = 'new' and created_at > now() - interval '14 days') then
    return;
  end if;
  perform public.woi_founder_ai_kick('feedback_triage');
end $$;
revoke execute on function public.woi_feedback_triage_kick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('woi-ai-feedback-triage', '*/15 * * * *', 'select public.woi_feedback_triage_kick()');
    exception when others then
      raise notice 'pg_cron schedule not created: %', sqlerrm;
    end;
  end if;
end $$;

-- =============================================================================
-- 6. Screenshots: a private bucket. Members upload into their own folder;
--    only staff (and the sender) can read them.
-- =============================================================================
do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    raise notice 'storage schema not found; skipping feedback-shots bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('feedback-shots', 'feedback-shots', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];
  execute $p$create policy woi_feedback_shots_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'feedback-shots' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute $p$create policy woi_feedback_shots_read on storage.objects for select to authenticated
    using (bucket_id = 'feedback-shots' and ((storage.foldername(name))[1] = auth.uid()::text
           or public.woi_is_admin_or_moderator(auth.uid())))$p$;
end $$;
