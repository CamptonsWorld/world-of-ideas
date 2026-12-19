-- =============================================================================
-- World of Ideas: billing (Stripe)
--
-- Money comes in through Stripe Checkout; the stripe-webhook Edge Function
-- (service role) records it here and credits coins with credit_purchase().
-- The browser can read its own billing rows and nothing else; it can never
-- write them.
-- =============================================================================

create table public.billing_customers (
  user_id            uuid primary key references public.profiles(id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at         timestamptz not null default now()
);

create table public.billing_subscriptions (
  id                   text primary key,               -- Stripe subscription id
  user_id              uuid not null references public.profiles(id) on delete cascade,
  tier                 text not null check (tier in ('pro', 'visionary')),
  status               text not null,                  -- Stripe status: active, trialing, past_due, canceled, ...
  cancel_at_period_end boolean not null default false,
  current_period_end   timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index idx_billing_subscriptions_user on public.billing_subscriptions (user_id, status);

alter table public.billing_customers enable row level security;
alter table public.billing_subscriptions enable row level security;
create policy billing_customers_own on public.billing_customers for select to authenticated using (user_id = auth.uid());
create policy billing_subscriptions_own on public.billing_subscriptions for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.billing_customers, public.billing_subscriptions from anon, authenticated;

-- profiles.tier follows the best live subscription. Called by the webhook.
create function public.woi_refresh_tier(p_user_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_tier text;
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: service role only';
  end if;
  select case when count(*) = 0 then 'free' when bool_or(tier = 'visionary') then 'visionary' else 'pro' end into v_tier
  from public.billing_subscriptions
  where user_id = p_user_id and status in ('active', 'trialing', 'past_due');
  v_tier := coalesce(v_tier, 'free');
  update public.profiles set tier = v_tier where id = p_user_id and tier is distinct from v_tier;
  return v_tier;
end $$;
revoke execute on function public.woi_refresh_tier(uuid) from public, anon, authenticated;
grant execute on function public.woi_refresh_tier(uuid) to service_role;

-- credit_purchase is reachable only with the service key; make that explicit.
revoke execute on function public.credit_purchase(uuid, bigint, text, text) from public, anon, authenticated;
grant execute on function public.credit_purchase(uuid, bigint, text, text) to service_role;

notify pgrst, 'reload schema';
