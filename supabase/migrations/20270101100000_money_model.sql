-- =============================================================================
-- World of Ideas: the money model (sponsors, donations, coins)
--
-- Plain-words guide: docs/MONEY_MODEL.md.
--
-- Two rails that never mix:
--   * Site revenue (coin packs, plans, sponsor spots) belongs to the operating
--     LLC and comes in through Stripe. It is recorded here, in US cents, in
--     money_entries.
--   * Gifts (donations, sponsor grants) belong to the Idea Fund. They go to the
--     fiscal sponsor and are recorded in fund_entries
--     (20261226000000_idea_fund.sql). Nothing in this file writes there.
--
-- Coins stay store credit. They are never cashed out, bought back, sent to the
-- fund or turned into dollars. Coin dollars reach the fund only through the
-- monthly Coin Match: when a month closes, a share of the LLC's net revenue is
-- owed to the Idea Fund as the LLC's own gift. The LLC records the payment
-- here and the fund's treasurer records the same payment (same external_ref)
-- in the fund ledger, so anyone can check both sides.
--
--   money_policy       one row of settings: the monthly split and coin limits
--   money_entries      the LLC's dollar ledger; append-only, fixed by reversals
--   money_months       each closed month and how its net revenue was split
--   coin_purchases     one row per Stripe payment that credited coins
--   coin_debts         coins owed after a refund or chargeback of spent coins
--   idea_pot_bounties  reward missions paid for out of an idea's pot
--   money_audit        settings changes and month closes
--
-- Each month's net revenue (sales minus card fees, refunds, chargebacks and
-- sales tax) is split in this order:
--   1. Coin Match to the Idea Fund (coin_match_bps of net)
--   2. running costs (hosting, AI, tools, people, legal and accounting, other)
--   3. founder share (founder_share_bps of net), only from what is left
--   4. reserve, until it holds reserve_months of average running costs
--   5. surplus above that: surplus_founder_bps to the founder, the rest to the fund
--
-- Nothing here takes or moves real money; people record what already happened.
-- The coin limits apply once the coin_store switch is on, and the public money
-- report opens with the money_page switch. Both stay off until the money wave.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
create table public.money_policy (
  id                     boolean primary key default true check (id),
  coin_match_bps         integer not null default 2000 check (coin_match_bps between 0 and 10000),    -- 20% of net to the Idea Fund
  founder_share_bps      integer not null default 1000 check (founder_share_bps between 0 and 5000),  -- 10% of net to the founder
  reserve_months         numeric(4,1) not null default 3 check (reserve_months between 0 and 24),
  surplus_founder_bps    integer not null default 5000 check (surplus_founder_bps between 0 and 10000), -- the rest of the surplus goes to the fund
  min_buy_age            text not null default '18+' check (min_buy_age in ('13+', '18+')),
  daily_buy_cap_cents    bigint not null default 10000 check (daily_buy_cap_cents > 0),    -- $100
  monthly_buy_cap_cents  bigint not null default 25000 check (monthly_buy_cap_cents > 0),  -- $250 in 30 days
  tip_daily_cap_coins    bigint not null default 1000 check (tip_daily_cap_coins > 0),
  tip_min_account_days   integer not null default 7 check (tip_min_account_days between 0 and 365),
  pot_thanks_max_coins   bigint not null default 500 check (pot_thanks_max_coins > 0),
  backed_min_backers     integer not null default 25 check (backed_min_backers between 1 and 100000),
  backed_window_days     integer not null default 90 check (backed_window_days between 1 and 3650),
  backer_min_coins       bigint not null default 10 check (backer_min_coins > 0),
  updated_by             uuid references public.profiles(id) on delete set null,
  updated_at             timestamptz not null default now()
);
insert into public.money_policy (id) values (true);

create table public.money_audit (
  id         bigserial primary key,
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text not null,
  subject    text,
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index idx_money_audit_created on public.money_audit (created_at desc);

-- ---------------------------------------------------------------------------
-- The LLC's dollar ledger
-- ---------------------------------------------------------------------------
create table public.coin_purchases (
  id               bigserial primary key,
  user_id          uuid references public.profiles(id) on delete set null,
  external_id      text not null unique,     -- stripe:<checkout session or invoice id>, as in the coin ledger
  payment_ref      text unique,              -- Stripe payment intent id: matches refunds and disputes
  kind             text not null check (kind in ('pack', 'plan')),
  item             text not null,
  coins            bigint not null check (coins > 0),
  amount_cents     bigint not null check (amount_cents >= 0),   -- what the buyer paid, sales tax left out
  fee_cents        bigint not null default 0 check (fee_cents >= 0),
  refunded_cents   bigint not null default 0 check (refunded_cents >= 0),
  coins_taken_back bigint not null default 0 check (coins_taken_back >= 0),
  status           text not null default 'paid' check (status in ('paid', 'partly_refunded', 'refunded', 'disputed')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index idx_coin_purchases_user on public.coin_purchases (user_id, created_at desc);

create table public.money_entries (
  id            bigserial primary key,
  occurred_on   date not null default current_date,
  direction     text not null check (direction in ('in', 'out')),
  amount_cents  bigint not null check (amount_cents > 0 and amount_cents <= 100000000),
  category      text not null check (category in (
                  -- in: site revenue
                  'coin_sale', 'plan_sale', 'sponsor_spot', 'other_income',
                  -- out: taken off sales to get net revenue
                  'processor_fee', 'refund', 'chargeback', 'sales_tax',
                  -- out: running costs
                  'hosting', 'ai', 'tools', 'people', 'legal_accounting', 'other_cost',
                  -- out: payouts that a closed month says are owed
                  'coin_match', 'founder_share', 'surplus_to_fund', 'surplus_to_founder',
                  -- cancels an earlier line
                  'reversal')),
  counterparty  text not null default '' check (char_length(counterparty) <= 120),
  user_id       uuid references public.profiles(id) on delete set null,   -- the buyer, for coin sales and refunds
  purchase_id   bigint references public.coin_purchases(id) on delete set null,
  for_month     date check (for_month is null or extract(day from for_month) = 1),  -- the closed month a payout belongs to
  source        text not null default 'manual' check (source in ('stripe', 'bank', 'manual')),
  external_ref  text unique,   -- Stripe / bank reference; a payout's ref is the one the fund ledger records too
  receipt_url   text check (receipt_url is null or receipt_url ~ '^https://'),
  memo          text not null default '' check (char_length(memo) <= 1000),
  reverses_id   bigint unique references public.money_entries(id),
  recorded_by   uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  constraint money_entries_category_direction check (
    category = 'reversal'
    or (direction = 'in'  and category in ('coin_sale', 'plan_sale', 'sponsor_spot', 'other_income'))
    or (direction = 'out' and category not in ('coin_sale', 'plan_sale', 'sponsor_spot', 'other_income'))),
  constraint money_entries_reversal_link check ((category = 'reversal') = (reverses_id is not null)),
  constraint money_entries_payout_month check (
    category = 'reversal'
    or (category in ('coin_match', 'founder_share', 'surplus_to_fund', 'surplus_to_founder')) = (for_month is not null))
);
create index idx_money_entries_occurred on public.money_entries (occurred_on desc, id desc);
create index idx_money_entries_purchase on public.money_entries (purchase_id);
create index idx_money_entries_for_month on public.money_entries (for_month, category);

create trigger trg_money_entries_append_only
before update or delete on public.money_entries
for each row execute function public.woi_ledger_append_only();
create trigger trg_money_entries_no_truncate
before truncate on public.money_entries
for each statement execute function public.woi_ledger_append_only();

-- Every line counted in its own category; a reversal counts against the line
-- it cancels, in the month the reversal was recorded.
create view public.money_lines with (security_invoker = true) as
  select e.id, e.occurred_on, date_trunc('month', e.occurred_on)::date as month,
         coalesce(r.category, e.category) as category,
         case when e.category = 'reversal' then -e.amount_cents else e.amount_cents end as cents,
         coalesce(e.for_month, r.for_month) as for_month,
         coalesce(e.purchase_id, r.purchase_id) as purchase_id,
         e.external_ref
  from public.money_entries e
  left join public.money_entries r on r.id = e.reverses_id;

create table public.money_months (
  month                  date primary key check (extract(day from month) = 1),
  sales_cents            bigint not null,
  deductions_cents       bigint not null,   -- card fees, refunds, chargebacks, sales tax
  net_cents              bigint not null,
  costs_cents            bigint not null,
  coin_match_cents       bigint not null,
  founder_share_cents    bigint not null,
  reserve_change_cents   bigint not null,
  surplus_fund_cents     bigint not null,
  surplus_founder_cents  bigint not null,
  reserve_after_cents    bigint not null,
  reserve_target_cents   bigint not null,
  coins_sold             bigint not null default 0,
  purchases              integer not null default 0,
  by_category            jsonb not null default '{}',
  policy                 jsonb not null,    -- the settings the split used
  note                   text not null default '' check (char_length(note) <= 1000),
  closed_by              uuid references public.profiles(id) on delete set null,
  closed_at              timestamptz not null default now()
);

create table public.coin_debts (
  id           bigserial primary key,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  purchase_id  bigint references public.coin_purchases(id) on delete set null,
  coins_owed   bigint not null check (coins_owed > 0),
  coins_repaid bigint not null default 0 check (coins_repaid >= 0 and coins_repaid <= coins_owed),
  reason       text not null,
  forgiven_by  uuid references public.profiles(id) on delete set null,
  closed_at    timestamptz,
  created_at   timestamptz not null default now()
);
create index idx_coin_debts_open on public.coin_debts (user_id) where closed_at is null;

create table public.idea_pot_bounties (
  mission_id  uuid primary key references public.missions(id) on delete cascade,
  idea_id     uuid not null references public.ideas(id) on delete cascade,
  coins       bigint not null check (coins > 0),
  returned    bigint not null default 0 check (returned >= 0),
  funded_by   uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Who can read what
-- ---------------------------------------------------------------------------
alter table public.money_policy enable row level security;
alter table public.money_audit enable row level security;
alter table public.coin_purchases enable row level security;
alter table public.money_entries enable row level security;
alter table public.money_months enable row level security;
alter table public.coin_debts enable row level security;
alter table public.idea_pot_bounties enable row level security;

-- The settings are public: anyone can see the split.
create policy money_policy_read on public.money_policy for select using (true);
-- Staff read the books; the public reads the monthly report (money_public_summary).
create policy money_audit_admin on public.money_audit for select to authenticated using (public.woi_is_admin(auth.uid()));
create policy money_entries_admin on public.money_entries for select to authenticated using (public.woi_is_admin(auth.uid()));
create policy money_months_admin on public.money_months for select to authenticated using (public.woi_is_admin(auth.uid()));
-- People see their own purchases and holds.
create policy coin_purchases_own on public.coin_purchases for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin(auth.uid()));
create policy coin_debts_own on public.coin_debts for select to authenticated
  using (user_id = auth.uid() or public.woi_is_admin(auth.uid()));
create policy idea_pot_bounties_read on public.idea_pot_bounties for select using (true);

revoke insert, update, delete on public.money_policy, public.money_audit, public.coin_purchases, public.money_entries,
  public.money_months, public.coin_debts, public.idea_pot_bounties from anon, authenticated;
revoke select on public.money_lines from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------
create function public.woi_coin_debt(p_user uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(coins_owed - coins_repaid), 0)::bigint from public.coin_debts
  where user_id = p_user and closed_at is null;
$$;

create function public.woi_wallet_balance(p_user uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0)::bigint from public.ledger_entries where account_id = 'user:' || p_user::text;
$$;

create function public.woi_idea_pot(p_idea_id uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0)::bigint from public.ledger_entries where account_id = 'idea:' || p_idea_id::text;
$$;

-- The idea's author or one of its stewards (not staff: staff don't spend other people's pots).
create function public.woi_is_idea_steward(p_idea_id uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and (
    exists (select 1 from public.ideas i where i.id = p_idea_id and i.author_id = p_user)
    or exists (select 1 from public.commitments c
               where c.space_type = 'idea' and c.space_id = p_idea_id and c.user_id = p_user and c.level = 'steward'));
$$;

create function public.woi_money_month(p_day date)
returns date language sql immutable as $$ select date_trunc('month', p_day)::date $$;

-- ---------------------------------------------------------------------------
-- Guard on coin spending (runs on every ledger line)
--   * a wallet with coins owed after a refund or chargeback cannot spend
--   * once coins are on sale: tips need an account at least N days old and
--     stay under a daily cap, so bought coins can't be passed through fake accounts
-- ---------------------------------------------------------------------------
create function public.woi_coin_spend_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_policy public.money_policy;
  v_joined timestamptz;
  v_sent bigint;
begin
  if new.amount >= 0 or new.created_by is null then return new; end if;
  select profile_id into v_owner from public.ledger_accounts where id = new.account_id and kind = 'user';
  -- Only the owner spending their own wallet is checked; refunds and payouts are not spends.
  if v_owner is null or v_owner <> new.created_by then return new; end if;

  if public.woi_coin_debt(v_owner) > 0 then
    raise exception 'your coins are on hold because a coin payment was refunded or disputed. Buying coins again clears it, or ask support'
      using errcode = 'P0001';
  end if;

  if new.kind = 'tip' and public.woi_feature_on('coin_store', null) and not public.woi_is_admin_or_moderator(v_owner) then
    select * into v_policy from public.money_policy;
    select created_at into v_joined from public.profiles where id = v_owner;
    if v_joined > now() - make_interval(days => v_policy.tip_min_account_days) then
      raise exception 'tipping opens % days after you join', v_policy.tip_min_account_days using errcode = 'P0001';
    end if;
    select coalesce(-sum(amount), 0) into v_sent from public.ledger_entries
    where account_id = new.account_id and kind = 'tip' and amount < 0 and created_at > now() - interval '1 day';
    if v_sent + (-new.amount) > v_policy.tip_daily_cap_coins then
      raise exception 'you can tip up to % coins a day', v_policy.tip_daily_cap_coins using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create trigger trg_ledger_entries_spend_guard
before insert on public.ledger_entries
for each row execute function public.woi_coin_spend_guard();

-- ---------------------------------------------------------------------------
-- Buying coins (called by the create-checkout and stripe-webhook Edge Functions)
-- ---------------------------------------------------------------------------
-- Null when this person may pay p_cents for coins now, otherwise the reason.
create function public.woi_coin_purchase_check(p_user uuid, p_cents bigint)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_policy public.money_policy;
  v_banned boolean;
  v_day bigint;
  v_month bigint;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: service role only';
  end if;
  if not public.woi_feature_on('coin_store', p_user) then return 'Coins are not on sale yet.'; end if;
  select is_banned into v_banned from public.profiles where id = p_user;
  if v_banned is null then return 'Profile not found.'; end if;
  if v_banned then return 'This account is suspended.'; end if;
  select * into v_policy from public.money_policy;
  if v_policy.min_buy_age = '18+' and coalesce(public.woi_age_band(p_user), '') <> '18+' then
    return 'Buying coins is for members 18 and over. Confirm your age in your profile settings first.';
  end if;
  select coalesce(sum(amount_cents) filter (where created_at > now() - interval '1 day'), 0),
         coalesce(sum(amount_cents) filter (where created_at > now() - interval '30 days'), 0)
    into v_day, v_month
  from public.coin_purchases where user_id = p_user;
  if v_day + coalesce(p_cents, 0) > v_policy.daily_buy_cap_cents then
    return format('You can spend up to $%s a day on coins. Try again tomorrow.', v_policy.daily_buy_cap_cents / 100);
  end if;
  if v_month + coalesce(p_cents, 0) > v_policy.monthly_buy_cap_cents then
    return format('You can spend up to $%s on coins in 30 days.', v_policy.monthly_buy_cap_cents / 100);
  end if;
  return null;
end $$;

-- Records a paid Stripe payment in one step: the purchase, the coins, the sale
-- and the card fee. Coins owed from an earlier refund are paid back first.
-- Returns false if this payment was already recorded.
create function public.record_coin_sale(
  p_user_id uuid, p_external_id text, p_payment_ref text, p_kind text, p_item text,
  p_coins bigint, p_amount_cents bigint, p_fee_cents bigint default 0, p_memo text default null
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_purchase public.coin_purchases;
  v_debt public.coin_debts;
  v_left bigint;
  v_pay bigint;
begin
  if auth.role() <> 'service_role' then raise exception 'forbidden: service role only'; end if;
  if p_kind not in ('pack', 'plan') then raise exception 'unknown purchase kind %', p_kind; end if;
  if coalesce(p_coins, 0) <= 0 then raise exception 'a coin sale needs a positive number of coins'; end if;
  if coalesce(p_amount_cents, -1) < 0 then raise exception 'a coin sale needs an amount'; end if;
  if exists (select 1 from public.coin_purchases where external_id = p_external_id) then return false; end if;

  insert into public.coin_purchases (user_id, external_id, payment_ref, kind, item, coins, amount_cents, fee_cents)
  values (p_user_id, p_external_id, nullif(btrim(coalesce(p_payment_ref, '')), ''), p_kind, p_item, p_coins,
          p_amount_cents, greatest(coalesce(p_fee_cents, 0), 0))
  returning * into v_purchase;

  -- Coins credited before this file existed are not credited twice.
  perform public.credit_purchase(p_user_id, p_coins, p_external_id, p_memo);

  if p_amount_cents > 0 then
    insert into public.money_entries (direction, category, amount_cents, counterparty, user_id, purchase_id, source, external_ref, memo)
    values ('in', case when p_kind = 'plan' then 'plan_sale' else 'coin_sale' end, p_amount_cents, 'Member',
            p_user_id, v_purchase.id, 'stripe', p_external_id, coalesce(p_memo, ''));
  end if;
  if coalesce(p_fee_cents, 0) > 0 then
    insert into public.money_entries (direction, category, amount_cents, counterparty, user_id, purchase_id, source, external_ref, memo)
    values ('out', 'processor_fee', p_fee_cents, 'Stripe', p_user_id, v_purchase.id, 'stripe', p_external_id || ':fee', 'Card fee');
  end if;

  v_left := least(p_coins, public.woi_wallet_balance(p_user_id));
  for v_debt in select * from public.coin_debts where user_id = p_user_id and closed_at is null order by id for update loop
    exit when v_left <= 0;
    v_pay := least(v_left, v_debt.coins_owed - v_debt.coins_repaid);
    perform public.woi_transfer(public.woi_user_account(p_user_id), 'system:purchases', v_pay, 'debt_repaid',
      'Coins owed after a refund', jsonb_build_object('debt_id', v_debt.id));
    update public.coin_debts set coins_repaid = coins_repaid + v_pay,
           closed_at = case when coins_repaid + v_pay >= coins_owed then now() end
    where id = v_debt.id;
    v_left := v_left - v_pay;
  end loop;
  return true;
end $$;

-- A refund or a chargeback on a coin payment: takes the coins back, records the
-- money going out, and holds the wallet for any coins already spent.
-- p_payment_ref is the Stripe payment intent id (or the purchase's external_id).
-- p_external_ref makes a repeat delivery a no-op.
create function public.refund_coin_purchase(
  p_payment_ref text, p_refund_cents bigint, p_kind text, p_external_ref text, p_fee_cents bigint default 0
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_p public.coin_purchases;
  v_refund bigint;
  v_target bigint;
  v_take bigint;
  v_owed bigint;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: service role or admins only';
  end if;
  if p_kind not in ('refund', 'chargeback') then raise exception 'kind must be refund or chargeback'; end if;
  if nullif(btrim(coalesce(p_external_ref, '')), '') is null then raise exception 'an external reference is required'; end if;
  if exists (select 1 from public.money_entries where external_ref = p_external_ref) then
    return jsonb_build_object('duplicate', true);
  end if;
  select * into v_p from public.coin_purchases
  where payment_ref = p_payment_ref or external_id = p_payment_ref
  order by id limit 1 for update;
  if v_p.id is null then raise exception 'no coin purchase for payment %', p_payment_ref; end if;

  v_refund := least(coalesce(p_refund_cents, 0), v_p.amount_cents - v_p.refunded_cents);
  if v_refund <= 0 then return jsonb_build_object('coins_taken', 0, 'coins_owed', 0, 'nothing_left', true); end if;

  -- Coins to take back, in proportion to the money returned so far.
  if v_p.refunded_cents + v_refund >= v_p.amount_cents then
    v_target := v_p.coins - v_p.coins_taken_back;
  else
    v_target := least(v_p.coins - v_p.coins_taken_back,
                      ceil(v_p.coins::numeric * (v_p.refunded_cents + v_refund) / v_p.amount_cents)::bigint - v_p.coins_taken_back);
  end if;
  v_target := greatest(v_target, 0);
  v_take := 0;
  if v_p.user_id is not null then
    v_take := least(v_target, greatest(public.woi_wallet_balance(v_p.user_id), 0));
    if v_take > 0 then
      perform public.woi_transfer(public.woi_user_account(v_p.user_id), 'system:purchases', v_take, 'refund',
        case when p_kind = 'chargeback' then 'Coins taken back after a disputed payment' else 'Coins taken back after a refund' end,
        jsonb_build_object('purchase_id', v_p.id, 'external_id', p_external_ref));
    end if;
    v_owed := v_target - v_take;
    if v_owed > 0 then
      insert into public.coin_debts (user_id, purchase_id, coins_owed, reason)
      values (v_p.user_id, v_p.id, v_owed, case when p_kind = 'chargeback' then 'Disputed coin payment' else 'Refunded coin payment' end);
    end if;
  end if;

  update public.coin_purchases set
    refunded_cents = refunded_cents + v_refund,
    coins_taken_back = coins_taken_back + v_target,
    status = case when p_kind = 'chargeback' then 'disputed'
                  when refunded_cents + v_refund >= amount_cents then 'refunded' else 'partly_refunded' end,
    updated_at = now()
  where id = v_p.id;

  insert into public.money_entries (direction, category, amount_cents, counterparty, user_id, purchase_id, source, external_ref, memo)
  values ('out', p_kind, v_refund, 'Member', v_p.user_id, v_p.id, 'stripe', p_external_ref,
          case when p_kind = 'chargeback' then 'Card dispute' else 'Refund' end);
  if coalesce(p_fee_cents, 0) > 0 then
    insert into public.money_entries (direction, category, amount_cents, counterparty, user_id, purchase_id, source, external_ref, memo)
    values ('out', 'processor_fee', p_fee_cents, 'Stripe', v_p.user_id, v_p.id, 'stripe', p_external_ref || ':fee',
            case when p_kind = 'chargeback' then 'Dispute fee' else 'Refund fee' end);
  end if;
  return jsonb_build_object('coins_taken', v_take, 'coins_owed', coalesce(v_owed, 0), 'refund_cents', v_refund);
end $$;

-- A dispute the site won: the chargeback is reversed, coins come back, and the
-- hold for that payment is lifted.
create function public.restore_disputed_purchase(p_payment_ref text, p_external_ref text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_p public.coin_purchases;
  v_line public.money_entries;
  v_back bigint := 0;
  v_open bigint;
  v_restored_cents bigint := 0;
  v_i integer := 0;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: service role or admins only';
  end if;
  if exists (select 1 from public.money_entries where external_ref = p_external_ref || ':1') then
    return jsonb_build_object('duplicate', true);
  end if;
  select * into v_p from public.coin_purchases
  where payment_ref = p_payment_ref or external_id = p_payment_ref
  order by id limit 1 for update;
  if v_p.id is null then raise exception 'no coin purchase for payment %', p_payment_ref; end if;
  if v_p.status <> 'disputed' then return jsonb_build_object('not_disputed', true); end if;

  for v_line in
    select e.* from public.money_entries e
    where e.purchase_id = v_p.id and e.category = 'chargeback'
      and not exists (select 1 from public.money_entries r where r.reverses_id = e.id)
    order by e.id
  loop
    v_restored_cents := v_restored_cents + v_line.amount_cents;
    v_i := v_i + 1;
    insert into public.money_entries (occurred_on, direction, amount_cents, category, counterparty, user_id, purchase_id,
                                      source, external_ref, memo, reverses_id)
    values (current_date, 'in', v_line.amount_cents, 'reversal', v_line.counterparty, v_line.user_id, v_p.id,
            'stripe', p_external_ref || ':' || v_i, 'Dispute won', v_line.id);
  end loop;

  select coalesce(sum(coins_owed - coins_repaid), 0) into v_open from public.coin_debts
  where purchase_id = v_p.id and closed_at is null;
  update public.coin_debts set closed_at = now(), reason = reason || ' (dispute won)'
  where purchase_id = v_p.id and closed_at is null;
  v_back := greatest(v_p.coins_taken_back - v_open, 0);
  if v_back > 0 and v_p.user_id is not null then
    perform public.woi_transfer('system:purchases', public.woi_user_account(v_p.user_id), v_back, 'dispute_won',
      'Coins returned: the disputed payment stood', jsonb_build_object('purchase_id', v_p.id));
  end if;
  update public.coin_purchases set status = 'paid', coins_taken_back = 0,
         refunded_cents = greatest(refunded_cents - v_restored_cents, 0), updated_at = now()
  where id = v_p.id;
  return jsonb_build_object('coins_returned', v_back, 'restored_cents', v_restored_cents);
end $$;

-- Staff can lift a hold by hand (for example after the member pays it another way).
create function public.forgive_coin_debt(p_debt_id bigint, p_note text default null)
returns public.coin_debts language plpgsql security definer set search_path = public as $$
declare v_d public.coin_debts;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  update public.coin_debts set closed_at = now(), forgiven_by = auth.uid()
  where id = p_debt_id and closed_at is null returning * into v_d;
  if v_d.id is null then raise exception 'no open hold %', p_debt_id; end if;
  insert into public.money_audit (actor_id, action, subject, detail)
  values (auth.uid(), 'forgive_debt', p_debt_id::text, jsonb_build_object('user_id', v_d.user_id, 'coins', v_d.coins_owed - v_d.coins_repaid, 'note', p_note));
  return v_d;
end $$;

-- ---------------------------------------------------------------------------
-- Idea pots: coins backers put on an idea stay with that idea
--   * stewards spend them on thank-yous to people whose work on the idea was
--     confirmed, and on bounties for the idea's reward missions
--   * nobody withdraws a pot; staff return it to backers if the idea is removed
-- ---------------------------------------------------------------------------
create function public.idea_pot_thank(p_idea_id uuid, p_to uuid, p_amount bigint, p_note text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_me public.profiles;
  v_idea public.ideas;
  v_max bigint;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.id is null then raise exception 'not signed in'; end if;
  if v_me.is_banned then raise exception 'this account is banned'; end if;
  select * into v_idea from public.ideas where id = p_idea_id;
  if v_idea.id is null then raise exception 'unknown idea'; end if;
  if not public.woi_is_idea_steward(p_idea_id, v_me.id) then
    raise exception 'only the stewards of this idea can spend its pot';
  end if;
  if p_to is null or p_to = v_me.id then raise exception 'a pot thank-you goes to someone else'; end if;
  select pot_thanks_max_coins into v_max from public.money_policy;
  if coalesce(p_amount, 0) <= 0 or p_amount > v_max then
    raise exception 'a thank-you from the pot is 1 to % coins', v_max;
  end if;
  if not (
    exists (select 1 from public.proofs pr where pr.idea_id = p_idea_id and pr.submitted_by = p_to and pr.status = 'confirmed')
    or exists (select 1 from public.plan_tasks t where t.idea_id = p_idea_id and t.claimed_by = p_to and t.status = 'done')
    or exists (select 1 from public.mission_claims c join public.missions m on m.id = c.mission_id
               where m.idea_id = p_idea_id and c.user_id = p_to and c.status = 'approved')
  ) then
    raise exception 'pot thank-yous go to people whose work on this idea was confirmed';
  end if;
  begin
    perform public.woi_transfer(public.woi_idea_account(p_idea_id), public.woi_user_account(p_to), p_amount, 'pot_thanks',
      nullif(left(btrim(coalesce(p_note, '')), 200), ''), jsonb_build_object('idea_id', p_idea_id, 'by', v_me.id));
  exception when sqlstate 'P0001' then
    if sqlerrm = 'insufficient coins' then raise exception 'the idea''s pot does not have % coins', p_amount; end if;
    raise;
  end;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (p_to, v_me.id, 'tip', v_me.display_name || ' thanked you with ' || p_amount || ' coins from the pot of "' || v_idea.title || '"',
          '/?idea=' || p_idea_id);
  return public.woi_idea_pot(p_idea_id);
end $$;

-- Pays a reward mission's bounty out of the idea's pot: the poster gets back
-- what they set aside, and whatever the mission doesn't use returns to the pot.
create function public.idea_pot_fund_mission(p_mission_id uuid)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_m public.missions;
  v_amount bigint;
begin
  select * into v_m from public.missions where id = p_mission_id for update;
  if v_m.id is null then raise exception 'mission not found'; end if;
  if v_m.kind <> 'reward' then raise exception 'only reward missions have a coin bounty'; end if;
  if v_m.idea_id is null then raise exception 'this mission is not linked to an idea'; end if;
  if v_m.status not in ('open', 'full', 'review') then raise exception 'this mission is already %', v_m.status; end if;
  if v_m.creator_id is distinct from auth.uid() or not public.woi_is_idea_steward(v_m.idea_id, auth.uid()) then
    raise exception 'the steward who posted this mission can pay its bounty from the idea''s pot';
  end if;
  if exists (select 1 from public.idea_pot_bounties where mission_id = p_mission_id) then
    raise exception 'this bounty is already paid from the pot';
  end if;
  v_amount := public.woi_mission_escrow(p_mission_id);
  if v_amount <= 0 then raise exception 'this mission has no bounty left to cover'; end if;
  begin
    perform public.woi_transfer(public.woi_idea_account(v_m.idea_id), public.woi_user_account(v_m.creator_id), v_amount,
      'pot_bounty', 'Bounty paid from the idea''s pot: ' || v_m.title, jsonb_build_object('mission_id', p_mission_id, 'idea_id', v_m.idea_id));
  exception when sqlstate 'P0001' then
    if sqlerrm = 'insufficient coins' then raise exception 'the idea''s pot does not have % coins', v_amount; end if;
    raise;
  end;
  insert into public.idea_pot_bounties (mission_id, idea_id, coins, funded_by) values (p_mission_id, v_m.idea_id, v_amount, auth.uid());
  return public.woi_idea_pot(v_m.idea_id);
end $$;

-- Same as before (20261227100000_missions_and_globe.sql), except that coins a
-- pot paid for go back to the pot, not to the poster.
create or replace function public.woi_mission_settle(p_mission_id uuid)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_m public.missions;
  v_left bigint;
  v_owed bigint;
  v_refund bigint;
  v_pot public.idea_pot_bounties;
  v_to_pot bigint := 0;
begin
  select * into v_m from public.missions where id = p_mission_id;
  if v_m.id is null or v_m.kind <> 'reward' or v_m.status in ('open', 'full', 'review') then return 0; end if;
  v_left := public.woi_mission_escrow(p_mission_id);
  select count(*) * v_m.reward_coins into v_owed from public.mission_claims
  where mission_id = p_mission_id and status = 'submitted';
  v_refund := v_left - coalesce(v_owed, 0);
  if v_refund > 0 then
    select * into v_pot from public.idea_pot_bounties where mission_id = p_mission_id for update;
    if v_pot.mission_id is not null then
      v_to_pot := least(v_refund, v_pot.coins - v_pot.returned);
      if v_to_pot > 0 then
        perform public.woi_transfer(public.woi_mission_account(p_mission_id), public.woi_idea_account(v_pot.idea_id),
          v_to_pot, 'refund', 'Unused bounty back to the pot: ' || v_m.title, jsonb_build_object('mission_id', p_mission_id));
        update public.idea_pot_bounties set returned = returned + v_to_pot where mission_id = p_mission_id;
      end if;
    end if;
    if v_refund - v_to_pot > 0 then
      perform public.woi_transfer(public.woi_mission_account(p_mission_id), public.woi_user_account(v_m.creator_id),
        v_refund - v_to_pot, 'refund', 'Unused bounty: ' || v_m.title, jsonb_build_object('mission_id', p_mission_id));
    end if;
  end if;
  return greatest(v_refund, 0);
end $$;

-- Staff only: hand an idea's pot back to its backers, in proportion to what each
-- put in (for an idea removed for breaking the rules). Returns how many got coins.
create function public.idea_pot_return(p_idea_id uuid, p_reason text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_pot bigint;
  v_total bigint;
  v_given bigint := 0;
  v_share bigint;
  v_top uuid;
  v_n integer := 0;
  r record;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'say why the pot is returned'; end if;
  v_pot := public.woi_idea_pot(p_idea_id);
  if v_pot <= 0 then return 0; end if;
  select coalesce(sum(amount), 0) into v_total from public.stakes where idea_id = p_idea_id;
  if v_total <= 0 then raise exception 'this pot has no backers to return coins to'; end if;
  for r in select user_id, sum(amount) amt from public.stakes where idea_id = p_idea_id group by user_id order by sum(amount) desc, user_id loop
    if v_top is null then v_top := r.user_id; end if;
    v_share := floor(v_pot::numeric * r.amt / v_total)::bigint;
    if v_share > 0 then
      perform public.woi_transfer(public.woi_idea_account(p_idea_id), public.woi_user_account(r.user_id), v_share, 'pot_return',
        'Returned from an idea''s pot', jsonb_build_object('idea_id', p_idea_id));
      v_given := v_given + v_share;
      v_n := v_n + 1;
    end if;
  end loop;
  if v_pot - v_given > 0 then   -- rounding leftovers go to the biggest backer
    perform public.woi_transfer(public.woi_idea_account(p_idea_id), public.woi_user_account(v_top), v_pot - v_given, 'pot_return',
      'Returned from an idea''s pot', jsonb_build_object('idea_id', p_idea_id));
  end if;
  insert into public.money_audit (actor_id, action, subject, detail)
  values (auth.uid(), 'return_pot', p_idea_id::text, jsonb_build_object('coins', v_pot, 'reason', p_reason));
  return v_n;
end $$;

-- How many real members back an idea. People are counted, not coins, so one big
-- backer can't buy the badge; the idea's own stewards and Example accounts don't count.
create function public.idea_backing(p_idea_id uuid)
returns jsonb language sql stable security definer set search_path = public, auth as $$
  with pol as (select * from public.money_policy),
  b as (
    select s.user_id, sum(s.amount) as coins
    from public.stakes s
    join public.profiles p on p.id = s.user_id
    join auth.users u on u.id = s.user_id
    where s.idea_id = p_idea_id
      and s.created_at > now() - make_interval(days => (select backed_window_days from pol))
      and not p.is_seed and not p.is_banned and u.email_confirmed_at is not null
      and not public.woi_is_idea_steward(p_idea_id, s.user_id)
    group by s.user_id
  ),
  c as (select count(*) filter (where b.coins >= pol.backer_min_coins)::integer as backers,
               coalesce(sum(b.coins), 0)::bigint as coins
        from pol left join b on true)
  select jsonb_build_object(
    'backers', c.backers,
    'coins', c.coins,
    'needed', pol.backed_min_backers,
    'window_days', pol.backed_window_days,
    'community_backed', c.backers >= pol.backed_min_backers,
    'pot', public.woi_idea_pot(p_idea_id))
  from c, pol;
$$;

-- For the Idea Fund council: open grant requests, community-backed ideas first.
create function public.fund_queue_backing()
returns table (grant_id bigint, idea_id uuid, backers integer, community_backed boolean)
language sql stable security definer set search_path = public as $$
  select g.id, g.idea_id,
         coalesce((public.idea_backing(g.idea_id)->>'backers')::integer, 0),
         coalesce((public.idea_backing(g.idea_id)->>'community_backed')::boolean, false)
  from public.fund_grants g
  where g.status in ('requested', 'community_vote') and g.idea_id is not null
  order by 4 desc, 3 desc, g.created_at;
$$;

-- ---------------------------------------------------------------------------
-- Books (admins)
-- ---------------------------------------------------------------------------
create function public.money_set_policy(p_changes jsonb)
returns public.money_policy language plpgsql security definer set search_path = public as $$
declare
  v_old public.money_policy;
  v_new public.money_policy;
  k text;
  c jsonb := coalesce(p_changes, '{}');
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  for k in select jsonb_object_keys(c) loop
    if k not in ('coin_match_bps', 'founder_share_bps', 'reserve_months', 'surplus_founder_bps', 'min_buy_age',
                 'daily_buy_cap_cents', 'monthly_buy_cap_cents', 'tip_daily_cap_coins', 'tip_min_account_days',
                 'pot_thanks_max_coins', 'backed_min_backers', 'backed_window_days', 'backer_min_coins') then
      raise exception 'unknown setting %', k;
    end if;
  end loop;
  select * into v_old from public.money_policy;
  update public.money_policy set
    coin_match_bps        = coalesce((c->>'coin_match_bps')::integer, coin_match_bps),
    founder_share_bps     = coalesce((c->>'founder_share_bps')::integer, founder_share_bps),
    reserve_months        = coalesce((c->>'reserve_months')::numeric, reserve_months),
    surplus_founder_bps   = coalesce((c->>'surplus_founder_bps')::integer, surplus_founder_bps),
    min_buy_age           = coalesce(c->>'min_buy_age', min_buy_age),
    daily_buy_cap_cents   = coalesce((c->>'daily_buy_cap_cents')::bigint, daily_buy_cap_cents),
    monthly_buy_cap_cents = coalesce((c->>'monthly_buy_cap_cents')::bigint, monthly_buy_cap_cents),
    tip_daily_cap_coins   = coalesce((c->>'tip_daily_cap_coins')::bigint, tip_daily_cap_coins),
    tip_min_account_days  = coalesce((c->>'tip_min_account_days')::integer, tip_min_account_days),
    pot_thanks_max_coins  = coalesce((c->>'pot_thanks_max_coins')::bigint, pot_thanks_max_coins),
    backed_min_backers    = coalesce((c->>'backed_min_backers')::integer, backed_min_backers),
    backed_window_days    = coalesce((c->>'backed_window_days')::integer, backed_window_days),
    backer_min_coins      = coalesce((c->>'backer_min_coins')::bigint, backer_min_coins),
    updated_by = auth.uid(), updated_at = now()
  where id
  returning * into v_new;
  insert into public.money_audit (actor_id, action, detail)
  values (auth.uid(), 'set_policy', jsonb_build_object('before', to_jsonb(v_old) - 'updated_at' - 'updated_by',
                                                       'after', to_jsonb(v_new) - 'updated_at' - 'updated_by'));
  return v_new;
end $$;

-- Records one line in the LLC's books. Coin and plan sales come from Stripe
-- (record_coin_sale), and mistakes are fixed with money_reverse_entry.
-- A payout (coin_match, founder_share, surplus_*) needs a closed month and can't
-- go over what that month says is owed.
create function public.money_record_entry(
  p_direction text, p_category text, p_amount_cents bigint,
  p_occurred_on date default current_date, p_counterparty text default '', p_memo text default '',
  p_receipt_url text default null, p_external_ref text default null, p_for_month date default null,
  p_source text default 'manual'
) returns public.money_entries language plpgsql security definer set search_path = public as $$
declare
  v_e public.money_entries;
  v_month public.money_months;
  v_owed bigint;
  v_paid bigint;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if p_category in ('coin_sale', 'plan_sale') then raise exception 'coin and plan sales are recorded from Stripe'; end if;
  if p_category = 'reversal' then raise exception 'use money_reverse_entry to cancel a line'; end if;
  if p_occurred_on > current_date then raise exception 'that date is in the future'; end if;
  if p_category in ('hosting', 'ai', 'tools', 'people', 'legal_accounting', 'other_cost')
     and p_receipt_url is null and nullif(btrim(coalesce(p_memo, '')), '') is null then
    raise exception 'a cost needs a receipt link or a note saying what it was';
  end if;
  if p_category in ('coin_match', 'founder_share', 'surplus_to_fund', 'surplus_to_founder') then
    select * into v_month from public.money_months where month = public.woi_money_month(p_for_month);
    if v_month.month is null then raise exception 'close the month first: payouts follow a closed month'; end if;
    v_owed := case p_category when 'coin_match' then v_month.coin_match_cents
                              when 'founder_share' then v_month.founder_share_cents
                              when 'surplus_to_fund' then v_month.surplus_fund_cents
                              else v_month.surplus_founder_cents end;
    select coalesce(sum(cents), 0) into v_paid from public.money_lines
    where category = p_category and for_month = v_month.month;
    if v_paid + p_amount_cents > v_owed then
      raise exception '% for % is % cents and % is already recorded', p_category, to_char(v_month.month, 'YYYY-MM'), v_owed, v_paid;
    end if;
    if p_category in ('coin_match', 'surplus_to_fund') and nullif(btrim(coalesce(p_external_ref, '')), '') is null then
      raise exception 'a payment to the Idea Fund needs its bank or fiscal sponsor reference, so the fund ledger can record the same one';
    end if;
  end if;

  insert into public.money_entries (occurred_on, direction, amount_cents, category, counterparty, for_month, source,
                                    external_ref, receipt_url, memo, recorded_by)
  values (coalesce(p_occurred_on, current_date), p_direction, p_amount_cents, p_category, coalesce(p_counterparty, ''),
          case when p_category in ('coin_match', 'founder_share', 'surplus_to_fund', 'surplus_to_founder')
               then public.woi_money_month(p_for_month) end,
          coalesce(p_source, 'manual'), nullif(btrim(coalesce(p_external_ref, '')), ''), p_receipt_url,
          coalesce(p_memo, ''), auth.uid())
  returning * into v_e;
  return v_e;
end $$;

create function public.money_reverse_entry(p_entry_id bigint, p_reason text)
returns public.money_entries language plpgsql security definer set search_path = public as $$
declare v_old public.money_entries; v_new public.money_entries;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'say why the line is reversed'; end if;
  select * into v_old from public.money_entries where id = p_entry_id;
  if v_old.id is null then raise exception 'no line %', p_entry_id; end if;
  if v_old.category = 'reversal' then raise exception 'a reversal cannot itself be reversed; record a new line'; end if;
  if exists (select 1 from public.money_entries where reverses_id = p_entry_id) then raise exception 'line % is already reversed', p_entry_id; end if;
  insert into public.money_entries (occurred_on, direction, amount_cents, category, counterparty, user_id, purchase_id, for_month,
                                    source, memo, reverses_id, recorded_by)
  values (current_date, case when v_old.direction = 'in' then 'out' else 'in' end, v_old.amount_cents, 'reversal',
          v_old.counterparty, v_old.user_id, v_old.purchase_id, v_old.for_month, v_old.source,
          'Reverses line ' || p_entry_id || ': ' || p_reason, p_entry_id, auth.uid())
  returning * into v_new;
  return v_new;
end $$;

-- Closes a finished month: works out the split from the settings and keeps it.
-- Months close in order, oldest first.
create function public.money_close_month(p_month date, p_note text default '')
returns public.money_months language plpgsql security definer set search_path = public as $$
declare
  v_month date := public.woi_money_month(p_month);
  v_policy public.money_policy;
  v_cat jsonb;
  v_sales bigint; v_deduct bigint; v_net bigint; v_costs bigint;
  v_match bigint; v_after bigint; v_founder bigint; v_rest bigint;
  v_reserve_before bigint; v_target bigint; v_reserve_in bigint;
  v_surplus bigint; v_s_founder bigint; v_s_fund bigint;
  v_avg_costs numeric;
  v_row public.money_months;
  v_coins bigint; v_purchases integer;
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if v_month is null then raise exception 'which month?'; end if;
  if v_month >= public.woi_money_month(current_date) then raise exception 'a month can be closed once it is over'; end if;
  if exists (select 1 from public.money_months where month = v_month) then raise exception '% is already closed', to_char(v_month, 'YYYY-MM'); end if;
  if exists (select 1 from public.money_months where month > v_month) then raise exception 'a later month is already closed'; end if;
  if exists (select 1 from public.money_lines l where l.month < v_month
             and not exists (select 1 from public.money_months m where m.month = l.month)) then
    raise exception 'close the earlier months first';
  end if;

  select * into v_policy from public.money_policy;
  select coalesce(jsonb_object_agg(category, cents), '{}') into v_cat from (
    select category, sum(cents)::bigint cents from public.money_lines
    where month = v_month and category not in ('coin_match', 'founder_share', 'surplus_to_fund', 'surplus_to_founder')
    group by category) t;

  v_sales  := coalesce((v_cat->>'coin_sale')::bigint, 0) + coalesce((v_cat->>'plan_sale')::bigint, 0)
            + coalesce((v_cat->>'sponsor_spot')::bigint, 0) + coalesce((v_cat->>'other_income')::bigint, 0);
  v_deduct := coalesce((v_cat->>'processor_fee')::bigint, 0) + coalesce((v_cat->>'refund')::bigint, 0)
            + coalesce((v_cat->>'chargeback')::bigint, 0) + coalesce((v_cat->>'sales_tax')::bigint, 0);
  v_costs  := coalesce((v_cat->>'hosting')::bigint, 0) + coalesce((v_cat->>'ai')::bigint, 0)
            + coalesce((v_cat->>'tools')::bigint, 0) + coalesce((v_cat->>'people')::bigint, 0)
            + coalesce((v_cat->>'legal_accounting')::bigint, 0) + coalesce((v_cat->>'other_cost')::bigint, 0);
  v_net := v_sales - v_deduct;

  -- 1. Coin Match, 2. running costs, 3. founder share from what is left.
  v_match := floor(greatest(v_net, 0)::numeric * v_policy.coin_match_bps / 10000)::bigint;
  v_after := v_net - v_match - v_costs;
  v_founder := least(greatest(v_after, 0), floor(greatest(v_net, 0)::numeric * v_policy.founder_share_bps / 10000)::bigint);
  v_rest := v_after - v_founder;

  -- 4. Reserve: up to reserve_months of average running costs (this month and the two before).
  select coalesce((select reserve_after_cents from public.money_months where month < v_month order by month desc limit 1), 0)
    into v_reserve_before;
  select avg(c) into v_avg_costs from (
    select v_costs::numeric as c
    union all
    select costs_cents::numeric from (select costs_cents from public.money_months where month < v_month order by month desc limit 2) prev
  ) t;
  v_target := round(coalesce(v_avg_costs, 0) * v_policy.reserve_months)::bigint;
  if v_rest >= 0 then
    v_reserve_in := least(v_rest, greatest(v_target - v_reserve_before, 0));
  else
    v_reserve_in := v_rest;   -- a loss comes out of the reserve
  end if;

  -- 5. Surplus above the reserve.
  v_surplus := greatest(v_rest - v_reserve_in, 0);
  v_s_founder := floor(v_surplus::numeric * v_policy.surplus_founder_bps / 10000)::bigint;
  v_s_fund := v_surplus - v_s_founder;

  select coalesce(sum(coins), 0), count(*) into v_coins, v_purchases from public.coin_purchases
  where public.woi_money_month(created_at::date) = v_month;

  insert into public.money_months (month, sales_cents, deductions_cents, net_cents, costs_cents, coin_match_cents,
    founder_share_cents, reserve_change_cents, surplus_fund_cents, surplus_founder_cents, reserve_after_cents,
    reserve_target_cents, coins_sold, purchases, by_category, policy, note, closed_by)
  values (v_month, v_sales, v_deduct, v_net, v_costs, v_match, v_founder, v_reserve_in, v_s_fund, v_s_founder,
          v_reserve_before + v_reserve_in, v_target, v_coins, v_purchases, v_cat,
          to_jsonb(v_policy) - 'id' - 'updated_at' - 'updated_by', coalesce(p_note, ''), auth.uid())
  returning * into v_row;
  insert into public.money_audit (actor_id, action, subject, detail)
  values (auth.uid(), 'close_month', to_char(v_month, 'YYYY-MM'), to_jsonb(v_row) - 'policy' - 'by_category');
  return v_row;
end $$;

-- Opens the latest closed month again (to fix a line) if nothing has been paid out for it.
create function public.money_reopen_month(p_month date, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_month date := public.woi_money_month(p_month);
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'say why the month is reopened'; end if;
  if not exists (select 1 from public.money_months where month = v_month) then raise exception 'that month is not closed'; end if;
  if exists (select 1 from public.money_months where month > v_month) then raise exception 'only the latest closed month can be reopened'; end if;
  if exists (select 1 from public.money_lines where for_month = v_month group by category having sum(cents) <> 0) then
    raise exception 'payouts are recorded for this month; reverse them first';
  end if;
  delete from public.money_months where month = v_month;
  insert into public.money_audit (actor_id, action, subject, detail)
  values (auth.uid(), 'reopen_month', to_char(v_month, 'YYYY-MM'), jsonb_build_object('reason', p_reason));
end $$;

-- ---------------------------------------------------------------------------
-- The public money report ("Where the money goes")
-- ---------------------------------------------------------------------------
create function public.money_public_summary()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_open boolean := public.woi_feature_on('money_page', auth.uid()) or public.woi_is_admin(auth.uid());
  v_policy public.money_policy;
begin
  select * into v_policy from public.money_policy;
  return jsonb_build_object(
    'open', v_open,
    'policy', to_jsonb(v_policy) - 'id' - 'updated_by',
    'months', case when not v_open then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', to_char(m.month, 'YYYY-MM'),
        'coin_sales_cents', coalesce((m.by_category->>'coin_sale')::bigint, 0) + coalesce((m.by_category->>'plan_sale')::bigint, 0),
        'sponsor_spots_cents', coalesce((m.by_category->>'sponsor_spot')::bigint, 0),
        'other_income_cents', coalesce((m.by_category->>'other_income')::bigint, 0),
        'fees_and_refunds_cents', m.deductions_cents,
        'net_cents', m.net_cents,
        'costs', jsonb_build_object(
          'hosting', coalesce((m.by_category->>'hosting')::bigint, 0),
          'ai', coalesce((m.by_category->>'ai')::bigint, 0),
          'tools', coalesce((m.by_category->>'tools')::bigint, 0),
          'people', coalesce((m.by_category->>'people')::bigint, 0),
          'legal_accounting', coalesce((m.by_category->>'legal_accounting')::bigint, 0),
          'other', coalesce((m.by_category->>'other_cost')::bigint, 0)),
        'costs_cents', m.costs_cents,
        'to_fund_owed_cents', m.coin_match_cents + m.surplus_fund_cents,
        'to_fund_sent_cents', coalesce((select sum(l.cents) from public.money_lines l
                                         where l.for_month = m.month and l.category in ('coin_match', 'surplus_to_fund')), 0),
        'fund_confirmed', exists (
          select 1 from public.money_entries e join public.fund_entries f on f.external_ref = e.external_ref
          where e.for_month = m.month and e.category in ('coin_match', 'surplus_to_fund') and f.direction = 'in'),
        'founder_owed_cents', m.founder_share_cents + m.surplus_founder_cents,
        'founder_paid_cents', coalesce((select sum(l.cents) from public.money_lines l
                                         where l.for_month = m.month and l.category in ('founder_share', 'surplus_to_founder')), 0),
        'reserve_change_cents', m.reserve_change_cents,
        'reserve_after_cents', m.reserve_after_cents,
        'coins_sold', m.coins_sold,
        'purchases', m.purchases,
        'note', m.note) order by m.month desc)
      from (select * from public.money_months order by month desc limit 24) m), '[]'::jsonb) end,
    'totals', case when not v_open then '{}'::jsonb else jsonb_build_object(
      'to_fund_sent_cents', coalesce((select sum(cents) from public.money_lines where category in ('coin_match', 'surplus_to_fund')), 0),
      'founder_paid_cents', coalesce((select sum(cents) from public.money_lines where category in ('founder_share', 'surplus_to_founder')), 0),
      'months_closed', (select count(*) from public.money_months)) end);
end $$;

-- ---------------------------------------------------------------------------
-- Switch and wave plan
-- ---------------------------------------------------------------------------
insert into public.feature_flags (key, label, description, state, sort) values
  ('money_page', 'Where the money goes', 'Public monthly money report: site revenue, costs, Coin Match to the Idea Fund and the founder share. Needs the fiscal sponsor and a legal review.', 'off', 85)
on conflict (key) do nothing;
insert into public.feature_unlocks (milestone_key, feature_key, state, note) values
  ('m3', 'money_page', 'on', 'Needs the fiscal sponsor in place and a legal review')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Who can call what
-- ---------------------------------------------------------------------------
revoke execute on function public.woi_coin_purchase_check(uuid, bigint) from public, anon, authenticated;
revoke execute on function public.record_coin_sale(uuid, text, text, text, text, bigint, bigint, bigint, text) from public, anon, authenticated;
revoke execute on function public.refund_coin_purchase(text, bigint, text, text, bigint) from public, anon, authenticated;
revoke execute on function public.restore_disputed_purchase(text, text) from public, anon, authenticated;
grant execute on function public.woi_coin_purchase_check(uuid, bigint) to service_role;
grant execute on function public.record_coin_sale(uuid, text, text, text, text, bigint, bigint, bigint, text) to service_role;
grant execute on function public.refund_coin_purchase(text, bigint, text, text, bigint) to service_role;
grant execute on function public.restore_disputed_purchase(text, text) to service_role;
-- Admin tools check the caller themselves; refunds by hand go through refund_coin_purchase as an admin too.
grant execute on function public.refund_coin_purchase(text, bigint, text, text, bigint) to authenticated;
grant execute on function public.restore_disputed_purchase(text, text) to authenticated;
revoke execute on function public.woi_coin_spend_guard() from public, anon, authenticated;
revoke execute on function public.woi_wallet_balance(uuid) from public, anon, authenticated;
revoke execute on function public.woi_coin_debt(uuid) from public, anon, authenticated;
grant execute on function public.woi_coin_debt(uuid) to service_role;
grant execute on function public.idea_backing(uuid), public.woi_idea_pot(uuid), public.money_public_summary() to anon, authenticated, service_role;
grant execute on function public.idea_pot_thank(uuid, uuid, bigint, text), public.idea_pot_fund_mission(uuid),
  public.fund_queue_backing(), public.money_set_policy(jsonb), public.money_close_month(date, text),
  public.money_reopen_month(date, text), public.idea_pot_return(uuid, text), public.forgive_coin_debt(bigint, text),
  public.money_record_entry(text, text, bigint, date, text, text, text, text, date, text),
  public.money_reverse_entry(bigint, text) to authenticated;
revoke execute on function public.idea_pot_thank(uuid, uuid, bigint, text), public.idea_pot_fund_mission(uuid),
  public.money_set_policy(jsonb), public.money_close_month(date, text), public.money_reopen_month(date, text),
  public.idea_pot_return(uuid, text), public.forgive_coin_debt(bigint, text),
  public.money_record_entry(text, text, bigint, date, text, text, text, text, date, text),
  public.money_reverse_entry(bigint, text) from anon;

notify pgrst, 'reload schema';
