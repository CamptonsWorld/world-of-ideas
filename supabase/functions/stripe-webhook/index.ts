// Stripe calls this after a payment. It is the only thing that turns money into
// coins: it checks Stripe's signature, then credits the ledger through
// credit_purchase(), which refuses to credit the same payment twice.
//
// Deploy with JWT checks off (Stripe has no Supabase session):
//   supabase functions deploy stripe-webhook --no-verify-jwt
import Stripe from 'npm:stripe@23.4.0';
import { CATALOG, planForTier } from '../_shared/catalog.ts';
import { admin, stripe } from '../_shared/clients.ts';

const cryptoProvider = Stripe.createSubtleCryptoProvider();
const ok = () => new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });

async function credit(userId: string, coins: number, externalId: string, memo: string) {
  const { data, error } = await admin.rpc('credit_purchase', {
    p_user_id: userId, p_amount: coins, p_external_id: externalId, p_memo: memo,
  });
  // A unique-index clash means a parallel delivery already credited it.
  if (error && error.code !== '23505') throw error;
  return data === true;
}

async function userForCustomer(customerId: string | null | undefined): Promise<string | null> {
  if (!customerId) return null;
  const { data } = await admin.from('billing_customers').select('user_id').eq('stripe_customer_id', customerId).maybeSingle();
  return data?.user_id ?? null;
}

async function syncSubscription(sub: Stripe.Subscription) {
  const userId = sub.metadata?.user_id || await userForCustomer(String(sub.customer));
  if (!userId) { console.warn('subscription with no user', sub.id); return; }
  const item = CATALOG[sub.metadata?.item || ''];
  const tier = item && item.kind === 'plan' ? item.tier : 'pro';
  const periodEnd = (sub as unknown as { current_period_end?: number }).current_period_end
    ?? sub.items?.data?.[0]?.current_period_end;
  await admin.from('billing_subscriptions').upsert({
    id: sub.id,
    user_id: userId,
    tier,
    status: sub.status,
    cancel_at_period_end: !!sub.cancel_at_period_end,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
  });
  await admin.rpc('woi_refresh_tier', { p_user_id: userId });
}

Deno.serve(async (req) => {
  const signature = req.headers.get('stripe-signature');
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!signature || !secret) return new Response('missing signature', { status: 400 });

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await req.text(), signature, secret, undefined, cryptoProvider);
  } catch (err) {
    console.warn('bad webhook signature', (err as Error).message);
    return new Response('bad signature', { status: 400 });
  }

  try {
    switch (event.type) {
      // One-time coin packs. async_payment_succeeded covers bank methods that settle later.
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode !== 'payment' || session.payment_status !== 'paid') break;
        const item = CATALOG[session.metadata?.item || ''];
        const userId = session.metadata?.user_id || session.client_reference_id;
        if (!item || item.kind !== 'coins' || !userId) { console.warn('unrecognised session', session.id); break; }
        if (session.amount_total !== item.cents) console.warn('amount differs from catalog (coupon?)', session.id, session.amount_total);
        await credit(userId, item.coins, `stripe:${session.id}`, `Bought ${item.name}`);
        break;
      }

      // Every paid subscription invoice (first month and each renewal) adds the plan's monthly coins.
      case 'invoice.paid': {
        const invoice = event.data.object as Stripe.Invoice & { subscription?: string };
        const subId = invoice.subscription
          ?? (invoice as unknown as { parent?: { subscription_details?: { subscription?: string } } }).parent?.subscription_details?.subscription;
        if (!subId) break;
        const sub = await stripe.subscriptions.retrieve(String(subId));
        await syncSubscription(sub);
        const userId = sub.metadata?.user_id || await userForCustomer(String(sub.customer));
        const item = CATALOG[sub.metadata?.item || ''];
        const plan = item && item.kind === 'plan' ? item : planForTier('pro');
        if (userId && plan && (invoice.amount_paid ?? 0) > 0) {
          await credit(userId, plan.monthlyCoins, `stripe:${invoice.id}`, `${plan.name} monthly coins`);
        }
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await syncSubscription(event.data.object as Stripe.Subscription);
        break;

      default:
        break;  // not ours to handle; still answer 200 so Stripe stops retrying
    }
  } catch (err) {
    // 500 makes Stripe retry later, which is safe: crediting is idempotent.
    console.error('webhook handling failed', event.type, event.id, err);
    return new Response('retry later', { status: 500 });
  }
  return ok();
});
