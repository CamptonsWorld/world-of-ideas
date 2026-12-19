-- =============================================================================
-- World of Ideas: the public Idea Fund
--
-- Real money (US dollars, stored in cents) that comes in for ideas and goes out
-- as grants. Everything here is readable by anyone, signed in or not: the
-- point of the fund is that every dollar in and out can be checked.
--
-- Kept completely separate from coins. Coins are site credit: they are never
-- paid out, never turned into dollars, and cannot be given to the fund. Nothing
-- in this file reads or writes the coin ledger.
--
--   fund_settings          one row: limits, approvals needed, donate link, legal status
--   fund_council           who can approve grants (council) and record money (treasurer)
--   fund_entries           the public cash ledger: one row per dollar movement,
--                          append-only; mistakes are fixed with a reversing entry
--   fund_grants            grant requests from idea stewards, with their status
--   fund_grant_decisions   each council member's approve / decline, public
--   fund_audit             public log of council, settings and grant changes
--
-- Money only moves when a treasurer records it. A grant can only be paid once
-- enough different council members have approved it (2, or 3 for large grants),
-- and nobody can approve or pay a grant they asked for or whose idea they run.
-- Community votes (group_proposals, kind 'fund_request') are advice that the
-- council sees next to the request; they never move money on their own.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
create table public.fund_settings (
  id                    boolean primary key default true check (id),
  max_grant_cents       bigint  not null default 250000 check (max_grant_cents > 0),      -- $2,500
  large_grant_cents     bigint  not null default 100000 check (large_grant_cents > 0),    -- $1,000 and up needs more approvals
  approvals_needed      integer not null default 2 check (approvals_needed between 2 and 9),
  large_approvals_needed integer not null default 3 check (large_approvals_needed between 2 and 9),
  requests_per_30_days  integer not null default 2 check (requests_per_30_days between 1 and 20),
  accepting_requests    boolean not null default false,  -- off until the legal setup is done
  donate_url            text check (donate_url is null or donate_url ~ '^https://'),
  legal_status          text not null default 'The Idea Fund is being set up. It is not taking donations or paying grants yet.',
  fiscal_sponsor        text,                            -- e.g. 'The Hack Foundation (HCB), EIN 81-2908499'
  show_demo             boolean not null default true,   -- show the clearly labelled demo entries until real ones exist
  updated_at            timestamptz not null default now()
);
insert into public.fund_settings (id) values (true);

-- ---------------------------------------------------------------------------
-- Council
-- ---------------------------------------------------------------------------
create table public.fund_council (
  user_id   uuid primary key references public.profiles(id) on delete cascade,
  role      text not null check (role in ('council', 'treasurer')),  -- a treasurer is also on the council
  added_by  uuid references public.profiles(id) on delete set null,
  added_at  timestamptz not null default now()
);

create function public.woi_fund_is_council(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fund_council c join public.profiles p on p.id = c.user_id
                 where c.user_id = p_user and not p.is_banned);
$$;

create function public.woi_fund_is_treasurer(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fund_council c join public.profiles p on p.id = c.user_id
                 where c.user_id = p_user and c.role = 'treasurer' and not p.is_banned);
$$;

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------
create table public.fund_audit (
  id         bigserial primary key,
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text not null,
  subject    text,
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index idx_fund_audit_created on public.fund_audit (created_at desc);

create function public.woi_fund_log(p_action text, p_subject text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.fund_audit (actor_id, action, subject, detail) values (auth.uid(), p_action, p_subject, coalesce(p_detail, '{}'));
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
create table public.fund_grants (
  id                    bigserial primary key,
  idea_id               uuid references public.ideas(id) on delete set null,
  idea_title            text not null,                      -- kept if the idea is later deleted
  requested_by          uuid references public.profiles(id) on delete set null,
  title                 text not null check (char_length(title) between 4 and 120),
  purpose               text not null check (char_length(purpose) between 20 and 4000),
  budget                jsonb not null default '[]' check (jsonb_typeof(budget) = 'array'),  -- [{item, cents}]
  amount_cents          bigint not null check (amount_cents > 0),
  status                text not null default 'requested'
                        check (status in ('requested', 'community_vote', 'approved', 'paid', 'declined', 'withdrawn')),
  community_vote_ref    text check (community_vote_ref is null or community_vote_ref ~ '^proposal:[0-9a-f-]{36}$'),
  community_vote_result jsonb,
  approvals_needed      integer not null default 2,
  decline_reason        text,
  decided_at            timestamptz,
  paid_at               timestamptz,
  is_seed               boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index idx_fund_grants_status on public.fund_grants (status, created_at desc);
create index idx_fund_grants_idea on public.fund_grants (idea_id);

create table public.fund_grant_decisions (
  grant_id    bigint not null references public.fund_grants(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  decision    text not null check (decision in ('approve', 'decline')),
  note        text not null default '' check (char_length(note) <= 1000),
  created_at  timestamptz not null default now(),
  primary key (grant_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Ledger
-- ---------------------------------------------------------------------------
create table public.fund_entries (
  id            bigserial primary key,
  occurred_on   date not null default current_date,
  direction     text not null check (direction in ('in', 'out')),
  amount_cents  bigint not null check (amount_cents > 0 and amount_cents <= 100000000),  -- up to $1M a line
  currency      text not null default 'USD' check (currency = 'USD'),
  category      text not null check (category in (
                  -- in
                  'donation', 'grant_received', 'sponsorship', 'platform_contribution', 'interest', 'refund_received',
                  -- out
                  'grant_paid', 'processing_fee', 'sponsor_fee', 'refund_paid', 'expense',
                  -- either way, cancels an earlier line
                  'reversal')),
  counterparty  text not null default 'Anonymous' check (char_length(counterparty) between 1 and 120),
  idea_id       uuid,          -- earmark (in) or recipient idea (out); no FK so history survives deletes
  idea_title    text,
  grant_id      bigint references public.fund_grants(id),
  source        text not null default 'manual' check (source in ('stripe', 'bank', 'fiscal_sponsor', 'manual')),
  external_ref  text unique,   -- Stripe / bank / sponsor transaction id; the same id cannot be recorded twice
  receipt_url   text check (receipt_url is null or receipt_url ~ '^https://'),
  memo          text not null default '' check (char_length(memo) <= 1000),
  reverses_id   bigint unique references public.fund_entries(id),
  recorded_by   uuid references public.profiles(id) on delete set null,
  is_seed       boolean not null default false,
  created_at    timestamptz not null default now(),
  constraint fund_entries_category_direction check (
    category = 'reversal'
    or (direction = 'in'  and category in ('donation', 'grant_received', 'sponsorship', 'platform_contribution', 'interest', 'refund_received'))
    or (direction = 'out' and category in ('grant_paid', 'processing_fee', 'sponsor_fee', 'refund_paid', 'expense'))),
  constraint fund_entries_reversal_link check ((category = 'reversal') = (reverses_id is not null)),
  constraint fund_entries_grant_link check ((category = 'grant_paid') = (grant_id is not null) or category = 'reversal')
);
create index idx_fund_entries_date on public.fund_entries (occurred_on desc, id desc);
create index idx_fund_entries_idea on public.fund_entries (idea_id) where idea_id is not null;

-- Append-only. Demo rows (is_seed) may be deleted by remove_seed.sql; nothing else.
create function public.woi_fund_append_only()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and old.is_seed then
    return old;
  end if;
  raise exception 'fund entries are permanent; record a reversal instead';
end $$;
create trigger trg_fund_entries_append_only before update or delete on public.fund_entries
for each row execute function public.woi_fund_append_only();
create trigger trg_fund_entries_no_truncate before truncate on public.fund_entries
for each statement execute function public.woi_fund_append_only();

-- ---------------------------------------------------------------------------
-- Row level security: everyone reads, nobody writes directly
-- ---------------------------------------------------------------------------
alter table public.fund_settings        enable row level security;
alter table public.fund_council         enable row level security;
alter table public.fund_audit           enable row level security;
alter table public.fund_grants          enable row level security;
alter table public.fund_grant_decisions enable row level security;
alter table public.fund_entries         enable row level security;

create policy fund_settings_read        on public.fund_settings        for select using (true);
create policy fund_council_read         on public.fund_council         for select using (true);
create policy fund_audit_read           on public.fund_audit           for select using (true);
create policy fund_grants_read          on public.fund_grants          for select using (true);
create policy fund_grant_decisions_read on public.fund_grant_decisions for select using (true);
create policy fund_entries_read         on public.fund_entries         for select using (true);

revoke insert, update, delete, truncate on
  public.fund_settings, public.fund_council, public.fund_audit,
  public.fund_grants, public.fund_grant_decisions, public.fund_entries
from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Balances
-- ---------------------------------------------------------------------------
-- Signed amount: in = +, out = -, a reversal is the opposite of what it cancels.
create view public.fund_entries_signed with (security_invoker = true) as
  select e.*,
         case when e.direction = 'in' then e.amount_cents else -e.amount_cents end as signed_cents,
         coalesce(r.category, e.category) as effective_category
  from public.fund_entries e
  left join public.fund_entries r on r.id = e.reverses_id;

-- Real money only (demo rows excluded).
create function public.woi_fund_balance()
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(signed_cents), 0)::bigint from public.fund_entries_signed where not is_seed;
$$;

-- Money committed to approved grants that has not gone out yet.
create function public.woi_fund_committed()
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount_cents), 0)::bigint from public.fund_grants where status = 'approved' and not is_seed;
$$;

-- Public summary. p_demo = true returns the demo figures instead of the real ones.
-- earmarks: money given for one idea, less what has gone to it, while above zero.
create function public.fund_summary(p_demo boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  with e as (select * from public.fund_entries_signed where is_seed = p_demo),
  g as (select * from public.fund_grants where is_seed = p_demo)
  select jsonb_build_object(
    'demo', p_demo,
    'total_in_cents',  coalesce((select sum(signed_cents) from e where effective_category not in ('grant_paid', 'processing_fee', 'sponsor_fee', 'refund_paid', 'expense')), 0),
    'total_out_cents', coalesce((select -sum(signed_cents) from e where effective_category in ('grant_paid', 'processing_fee', 'sponsor_fee', 'refund_paid', 'expense')), 0),
    'granted_cents',   coalesce((select -sum(signed_cents) from e where effective_category = 'grant_paid'), 0),
    'fees_cents',      coalesce((select -sum(signed_cents) from e where effective_category in ('processing_fee', 'sponsor_fee')), 0),
    'balance_cents',   coalesce((select sum(signed_cents) from e), 0),
    'committed_cents', coalesce((select sum(amount_cents) from g where status = 'approved'), 0),
    'entry_count',     (select count(*) from e),
    'grants_paid',     (select count(*) from g where status = 'paid'),
    'grants_open',     (select count(*) from g where status in ('requested', 'community_vote', 'approved')),
    'by_category', coalesce((select jsonb_object_agg(effective_category, cents) from (
        select effective_category, sum(signed_cents) cents from e group by 1) c), '{}'),
    'by_month', coalesce((select jsonb_agg(m order by m->>'month') from (
        select jsonb_build_object('month', to_char(date_trunc('month', occurred_on), 'YYYY-MM'),
                                  'in_cents',  sum(signed_cents) filter (where signed_cents > 0),
                                  'out_cents', -sum(signed_cents) filter (where signed_cents < 0)) m
        from e where occurred_on >= (date_trunc('month', current_date) - interval '11 months')
        group by date_trunc('month', occurred_on)) x), '[]'),
    'earmarks', coalesce((select jsonb_agg(x order by (x->>'balance_cents')::bigint desc) from (
        select jsonb_build_object('idea_id', idea_id, 'idea_title', max(idea_title), 'balance_cents', sum(signed_cents)) x
        from e where idea_id is not null group by idea_id having sum(signed_cents) > 0) y), '[]'),
    'real_entries_exist', exists (select 1 from public.fund_entries where not is_seed)
  );
$$;

-- ---------------------------------------------------------------------------
-- Treasurer: record money
-- ---------------------------------------------------------------------------
-- Records one line that is not a grant payment (those go through
-- fund_pay_grant). Callable by a treasurer, or by the server (service role)
-- for imports from Stripe or the fiscal sponsor.
create function public.fund_record_entry(
  p_direction    text,
  p_amount_cents bigint,
  p_category     text,
  p_counterparty text default 'Anonymous',
  p_occurred_on  date default current_date,
  p_idea_id      uuid default null,
  p_source       text default 'manual',
  p_external_ref text default null,
  p_receipt_url  text default null,
  p_memo         text default ''
) returns public.fund_entries
language plpgsql security definer set search_path = public as $$
declare v_row public.fund_entries; v_title text;
begin
  if auth.role() <> 'service_role' and not public.woi_fund_is_treasurer(auth.uid()) then
    raise exception 'forbidden: only the fund treasurer can record money';
  end if;
  if p_category in ('grant_paid', 'reversal') then
    raise exception 'use fund_pay_grant or fund_reverse_entry for %', p_category;
  end if;
  if p_occurred_on > current_date then
    raise exception 'date cannot be in the future';
  end if;
  if p_direction = 'out' then
    if coalesce(btrim(p_memo), '') = '' then
      raise exception 'money going out needs a memo saying what it was for';
    end if;
    if p_receipt_url is null and p_category = 'expense' then
      raise exception 'expenses need a receipt link';
    end if;
  end if;
  if p_idea_id is not null then
    select title into v_title from public.ideas where id = p_idea_id;
    if v_title is null then raise exception 'unknown idea'; end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('woi_fund_ledger'));
  if p_direction = 'out' and public.woi_fund_balance() < p_amount_cents then
    raise exception 'the fund does not hold enough money for this';
  end if;

  insert into public.fund_entries (occurred_on, direction, amount_cents, category, counterparty, idea_id, idea_title,
                                   source, external_ref, receipt_url, memo, recorded_by)
  values (p_occurred_on, p_direction, p_amount_cents, p_category, coalesce(nullif(btrim(p_counterparty), ''), 'Anonymous'),
          p_idea_id, v_title, p_source, nullif(btrim(p_external_ref), ''), p_receipt_url, coalesce(p_memo, ''), auth.uid())
  returning * into v_row;
  return v_row;
end $$;

-- Cancels an earlier line with an equal and opposite one. Both stay visible.
create function public.fund_reverse_entry(p_entry_id bigint, p_reason text)
returns public.fund_entries
language plpgsql security definer set search_path = public as $$
declare v_old public.fund_entries; v_row public.fund_entries;
begin
  if auth.role() <> 'service_role' and not public.woi_fund_is_treasurer(auth.uid()) then
    raise exception 'forbidden: only the fund treasurer can reverse entries';
  end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'say why this is being reversed'; end if;
  perform pg_advisory_xact_lock(hashtext('woi_fund_ledger'));
  select * into v_old from public.fund_entries where id = p_entry_id;
  if v_old.id is null then raise exception 'unknown entry'; end if;
  if v_old.category = 'reversal' then raise exception 'a reversal cannot itself be reversed; record a new entry'; end if;
  if exists (select 1 from public.fund_entries where reverses_id = p_entry_id) then raise exception 'already reversed'; end if;
  if v_old.direction = 'in' and public.woi_fund_balance() < v_old.amount_cents and not v_old.is_seed then
    raise exception 'the fund does not hold enough money to reverse this';
  end if;
  insert into public.fund_entries (occurred_on, direction, amount_cents, category, counterparty, idea_id, idea_title,
                                   grant_id, source, memo, reverses_id, recorded_by, is_seed)
  values (current_date, case v_old.direction when 'in' then 'out' else 'in' end, v_old.amount_cents, 'reversal',
          v_old.counterparty, v_old.idea_id, v_old.idea_title, v_old.grant_id, v_old.source,
          'Reverses #' || v_old.id || ': ' || p_reason, v_old.id, auth.uid(), v_old.is_seed)
  returning * into v_row;
  -- A reversed grant payment puts the grant back to approved so it can be paid again correctly.
  if v_old.category = 'grant_paid' then
    update public.fund_grants set status = 'approved', paid_at = null, updated_at = now() where id = v_old.grant_id;
  end if;
  perform public.woi_fund_log('entry_reversed', 'entry:' || v_old.id, jsonb_build_object('reason', p_reason));
  return v_row;
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
-- True when p_user runs the idea (author or steward).
create function public.woi_fund_runs_idea(p_user uuid, p_idea uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ideas where id = p_idea and author_id = p_user)
      or exists (select 1 from public.commitments where space_type = 'idea' and space_id = p_idea
                 and user_id = p_user and level = 'steward');
$$;

create function public.fund_request_grant(
  p_idea_id      uuid,
  p_title        text,
  p_purpose      text,
  p_amount_cents bigint,
  p_budget       jsonb default '[]'
) returns public.fund_grants
language plpgsql security definer set search_path = public as $$
declare s public.fund_settings; v_title text; v_row public.fund_grants; v_recent integer; v_sum bigint;
begin
  if not public.woi_can_post() then raise exception 'sign in to request a grant'; end if;
  select * into s from public.fund_settings;
  if not s.accepting_requests then raise exception 'the Idea Fund is not taking grant requests yet'; end if;
  select title into v_title from public.ideas where id = p_idea_id;
  if v_title is null then raise exception 'unknown idea'; end if;
  if not public.woi_fund_runs_idea(auth.uid(), p_idea_id) then
    raise exception 'only the people running this idea can ask for a grant for it';
  end if;
  if p_amount_cents is null or p_amount_cents < 1000 then raise exception 'the smallest grant is $10'; end if;
  if p_amount_cents > s.max_grant_cents then
    raise exception 'the largest grant right now is $%', to_char(s.max_grant_cents / 100.0, 'FM999,999,990.00');
  end if;
  if jsonb_typeof(coalesce(p_budget, '[]')) <> 'array' then raise exception 'budget must be a list'; end if;
  if jsonb_array_length(coalesce(p_budget, '[]')) > 0 then
    select coalesce(sum((b->>'cents')::bigint), 0) into v_sum from jsonb_array_elements(p_budget) b;
    if v_sum <> p_amount_cents then raise exception 'budget lines add up to %, not the amount asked', v_sum; end if;
  end if;
  if exists (select 1 from public.fund_grants where idea_id = p_idea_id and not is_seed and status in ('requested', 'community_vote', 'approved')) then
    raise exception 'this idea already has an open grant request';
  end if;
  select count(*) into v_recent from public.fund_grants where requested_by = auth.uid() and created_at > now() - interval '30 days';
  if v_recent >= s.requests_per_30_days then
    raise exception 'you can ask for up to % grants every 30 days', s.requests_per_30_days;
  end if;

  insert into public.fund_grants (idea_id, idea_title, requested_by, title, purpose, budget, amount_cents, approvals_needed)
  values (p_idea_id, v_title, auth.uid(), btrim(p_title), btrim(p_purpose), coalesce(p_budget, '[]'), p_amount_cents,
          case when p_amount_cents >= s.large_grant_cents then s.large_approvals_needed else s.approvals_needed end)
  returning * into v_row;
  perform public.woi_fund_log('grant_requested', 'grant:' || v_row.id, jsonb_build_object('amount_cents', p_amount_cents));
  return v_row;
end $$;

create function public.fund_withdraw_grant(p_grant_id bigint)
returns public.fund_grants
language plpgsql security definer set search_path = public as $$
declare v_row public.fund_grants;
begin
  update public.fund_grants set status = 'withdrawn', updated_at = now()
  where id = p_grant_id and requested_by = auth.uid() and status in ('requested', 'community_vote', 'approved')
  returning * into v_row;
  if v_row.id is null then raise exception 'you can only withdraw your own open request'; end if;
  perform public.woi_fund_log('grant_withdrawn', 'grant:' || v_row.id);
  return v_row;
end $$;

-- Council links a community vote (a group proposal) to the request.
create function public.fund_link_vote(p_grant_id bigint, p_vote_ref text)
returns public.fund_grants
language plpgsql security definer set search_path = public as $$
declare v_row public.fund_grants;
begin
  if not public.woi_fund_is_council(auth.uid()) then raise exception 'forbidden: council only'; end if;
  update public.fund_grants set community_vote_ref = p_vote_ref, status = 'community_vote', updated_at = now()
  where id = p_grant_id and status in ('requested', 'community_vote')
  returning * into v_row;
  if v_row.id is null then raise exception 'only an open request can be put to a community vote'; end if;
  perform public.woi_fund_log('vote_linked', 'grant:' || v_row.id, jsonb_build_object('vote', p_vote_ref));
  return v_row;
end $$;

-- Copies the vote tally onto the grant, read from group proposals when that
-- feature is installed. Anyone may call it: it only copies public data.
create function public.fund_sync_vote(p_grant_id bigint)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ref text; v_result jsonb;
begin
  select community_vote_ref into v_ref from public.fund_grants where id = p_grant_id;
  if v_ref is null then return null; end if;
  if to_regprocedure('public.woi_group_proposal_result(uuid)') is null then return null; end if;
  execute 'select public.woi_group_proposal_result($1)' into v_result using substring(v_ref from 10)::uuid;
  update public.fund_grants set community_vote_result = v_result, updated_at = now() where id = p_grant_id;
  return v_result;
end $$;

-- One council member's decision. Enough approvals approves the grant; enough
-- declines (the same number) declines it. Nobody decides on a grant they asked
-- for or for an idea they run.
create function public.fund_decide_grant(p_grant_id bigint, p_decision text, p_note text default '')
returns public.fund_grants
language plpgsql security definer set search_path = public as $$
declare g public.fund_grants; v_yes integer; v_no integer;
begin
  if not public.woi_fund_is_council(auth.uid()) then raise exception 'forbidden: council only'; end if;
  if p_decision not in ('approve', 'decline') then raise exception 'decision must be approve or decline'; end if;
  select * into g from public.fund_grants where id = p_grant_id for update;
  if g.id is null then raise exception 'unknown grant'; end if;
  if g.status not in ('requested', 'community_vote') then raise exception 'this grant has already been decided'; end if;
  if g.requested_by = auth.uid() or (g.idea_id is not null and public.woi_fund_runs_idea(auth.uid(), g.idea_id)) then
    raise exception 'conflict of interest: you cannot decide on a grant for an idea you run';
  end if;
  if p_decision = 'decline' and coalesce(btrim(p_note), '') = '' then
    raise exception 'say why when declining';
  end if;
  insert into public.fund_grant_decisions (grant_id, user_id, decision, note) values (g.id, auth.uid(), p_decision, coalesce(p_note, ''))
  on conflict (grant_id, user_id) do update set decision = excluded.decision, note = excluded.note, created_at = now();

  select count(*) filter (where decision = 'approve'), count(*) filter (where decision = 'decline')
    into v_yes, v_no from public.fund_grant_decisions where grant_id = g.id;
  if v_yes >= g.approvals_needed then
    update public.fund_grants set status = 'approved', decided_at = now(), updated_at = now() where id = g.id returning * into g;
  elsif v_no >= g.approvals_needed then
    update public.fund_grants set status = 'declined', decided_at = now(), updated_at = now(),
      decline_reason = (select string_agg(note, ' / ') from public.fund_grant_decisions where grant_id = g.id and decision = 'decline')
    where id = g.id returning * into g;
  else
    update public.fund_grants set updated_at = now() where id = g.id returning * into g;
  end if;
  perform public.woi_fund_log('grant_' || p_decision, 'grant:' || g.id, jsonb_build_object('approvals', v_yes, 'declines', v_no));
  return g;
end $$;

-- Treasurer records the payment of an approved grant.
create function public.fund_pay_grant(
  p_grant_id     bigint,
  p_occurred_on  date default current_date,
  p_source       text default 'fiscal_sponsor',
  p_external_ref text default null,
  p_receipt_url  text default null,
  p_payee        text default null
) returns public.fund_entries
language plpgsql security definer set search_path = public as $$
declare g public.fund_grants; v_row public.fund_entries;
begin
  if auth.role() <> 'service_role' and not public.woi_fund_is_treasurer(auth.uid()) then
    raise exception 'forbidden: only the fund treasurer can pay grants';
  end if;
  perform pg_advisory_xact_lock(hashtext('woi_fund_ledger'));
  select * into g from public.fund_grants where id = p_grant_id for update;
  if g.id is null then raise exception 'unknown grant'; end if;
  if g.status <> 'approved' then raise exception 'only an approved grant can be paid'; end if;
  if auth.uid() is not null and (g.requested_by = auth.uid() or (g.idea_id is not null and public.woi_fund_runs_idea(auth.uid(), g.idea_id))) then
    raise exception 'conflict of interest: another treasurer must pay a grant for an idea you run';
  end if;
  if p_occurred_on > current_date then raise exception 'date cannot be in the future'; end if;
  if public.woi_fund_balance() < g.amount_cents then raise exception 'the fund does not hold enough money for this grant'; end if;

  insert into public.fund_entries (occurred_on, direction, amount_cents, category, counterparty, idea_id, idea_title,
                                   grant_id, source, external_ref, receipt_url, memo, recorded_by)
  values (p_occurred_on, 'out', g.amount_cents, 'grant_paid',
          coalesce(nullif(btrim(p_payee), ''), 'Team behind ' || g.idea_title),
          g.idea_id, g.idea_title, g.id, p_source, nullif(btrim(p_external_ref), ''), p_receipt_url,
          'Grant #' || g.id || ': ' || g.title, auth.uid())
  returning * into v_row;
  update public.fund_grants set status = 'paid', paid_at = now(), updated_at = now() where id = g.id;
  perform public.woi_fund_log('grant_paid', 'grant:' || g.id, jsonb_build_object('entry', v_row.id));
  return v_row;
end $$;

-- ---------------------------------------------------------------------------
-- Admin: council and settings
-- ---------------------------------------------------------------------------
create function public.fund_set_council(p_user_id uuid, p_role text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if p_role is null then
    delete from public.fund_council where user_id = p_user_id;
  elsif p_role in ('council', 'treasurer') then
    insert into public.fund_council (user_id, role, added_by) values (p_user_id, p_role, auth.uid())
    on conflict (user_id) do update set role = excluded.role;
  else
    raise exception 'role must be council, treasurer or null';
  end if;
  perform public.woi_fund_log(case when p_role is null then 'council_removed' else 'council_set' end,
                              'profile:' || p_user_id, jsonb_build_object('role', p_role));
end $$;

create function public.fund_update_settings(p_patch jsonb)
returns public.fund_settings
language plpgsql security definer set search_path = public as $$
declare v_row public.fund_settings; k text;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    if k not in ('max_grant_cents', 'large_grant_cents', 'approvals_needed', 'large_approvals_needed', 'requests_per_30_days',
                 'accepting_requests', 'donate_url', 'legal_status', 'fiscal_sponsor', 'show_demo') then
      raise exception 'unknown setting %', k;
    end if;
  end loop;
  update public.fund_settings s set
    max_grant_cents        = coalesce((p_patch->>'max_grant_cents')::bigint, s.max_grant_cents),
    large_grant_cents      = coalesce((p_patch->>'large_grant_cents')::bigint, s.large_grant_cents),
    approvals_needed       = coalesce((p_patch->>'approvals_needed')::integer, s.approvals_needed),
    large_approvals_needed = coalesce((p_patch->>'large_approvals_needed')::integer, s.large_approvals_needed),
    requests_per_30_days   = coalesce((p_patch->>'requests_per_30_days')::integer, s.requests_per_30_days),
    accepting_requests     = coalesce((p_patch->>'accepting_requests')::boolean, s.accepting_requests),
    donate_url             = case when p_patch ? 'donate_url' then nullif(p_patch->>'donate_url', '') else s.donate_url end,
    legal_status           = coalesce(p_patch->>'legal_status', s.legal_status),
    fiscal_sponsor         = case when p_patch ? 'fiscal_sponsor' then nullif(p_patch->>'fiscal_sponsor', '') else s.fiscal_sponsor end,
    show_demo              = coalesce((p_patch->>'show_demo')::boolean, s.show_demo),
    updated_at             = now()
  returning * into v_row;
  if v_row.large_approvals_needed < v_row.approvals_needed then
    raise exception 'large grants cannot need fewer approvals than normal ones';
  end if;
  perform public.woi_fund_log('settings_changed', 'fund_settings', p_patch);
  return v_row;
end $$;

-- ---------------------------------------------------------------------------
-- Function grants
-- ---------------------------------------------------------------------------
revoke execute on function
  public.woi_fund_log(text, text, jsonb),
  public.woi_fund_balance(),
  public.woi_fund_committed()
from public, anon, authenticated;

revoke execute on function
  public.fund_record_entry(text, bigint, text, text, date, uuid, text, text, text, text),
  public.fund_reverse_entry(bigint, text),
  public.fund_request_grant(uuid, text, text, bigint, jsonb),
  public.fund_withdraw_grant(bigint),
  public.fund_link_vote(bigint, text),
  public.fund_decide_grant(bigint, text, text),
  public.fund_pay_grant(bigint, date, text, text, text, text),
  public.fund_set_council(uuid, text),
  public.fund_update_settings(jsonb)
from public, anon;

grant execute on function
  public.fund_record_entry(text, bigint, text, text, date, uuid, text, text, text, text),
  public.fund_reverse_entry(bigint, text),
  public.fund_request_grant(uuid, text, text, bigint, jsonb),
  public.fund_withdraw_grant(bigint),
  public.fund_link_vote(bigint, text),
  public.fund_decide_grant(bigint, text, text),
  public.fund_pay_grant(bigint, date, text, text, text, text),
  public.fund_set_council(uuid, text),
  public.fund_update_settings(jsonb)
to authenticated, service_role;

revoke execute on function public.fund_sync_vote(bigint) from public, anon;
grant execute on function public.fund_sync_vote(bigint) to authenticated, service_role;
grant execute on function public.fund_summary(boolean),
  public.woi_fund_is_council(uuid), public.woi_fund_is_treasurer(uuid)
to anon, authenticated, service_role;

notify pgrst, 'reload schema';
