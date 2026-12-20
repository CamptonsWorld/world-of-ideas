// Stripe calls this after a payment. It is the only thing that turns money into
// coins: it checks Stripe's signature, then records the payment through
// record_coin_sale(), which credits the coins, writes the sale and the card fee
// into the site's books, and refuses to record the same payment twice.
// Refunds and card disputes take the coins back (refund_coin_purchase), and a
// dispute the site wins gives them back (restore_disputed_purchase).
// See docs/PAYMENTS.md and docs/MONEY_MODEL.md.
//
// Deploy with JWT checks off (Stripe has no Supabase session):
//   supabase functions deploy stripe-webhook --no-verify-jwt
import Stripe from 'npm:stripe@23.4.0';
import { CATALOG, planForTier } from '../_shared/catalog.ts';
import { admin, stripe } from '../_shared/clients.ts';

const cryptoProvider = Stripe.createSubtleCryptoProvider();
const ok = () => new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });
const idOf = (v: unknown): string | null => (typeof v === 'string' ? v : (v as { id?: string } | null)?.id ?? null);

type Sale = {
  userId: string; externalId: string; paymentIntent: string | null; kind: 'pack' | 'plan';
  item: string; coins: number; cents: number; fee: number; memo: string;
};

async function recordSale(s: Sale) {
  const { error } = await admin.rpc('record_coin_sale', {
    p_user_id: s.userId, p_external_id: s.externalId, p_payment_ref: s.paymentIntent, p_kind: s.kind,
    p_item: s.item, p_coins: s.coins, p_amount_cents: s.cents, p_fee_cents: s.fee, p_memo: s.memo,
  });
  // A unique-index clash means a parallel delivery already recorded it.
  if (error && error.code !== '23505') throw error;
}

// Stripe's own fee for a payment. Some payment methods settle later and have no
// fee yet: those are added at month end from Stripe's fee report.
async function cardFee(paymentIntentId: string | null): Promise<number> {
  if (!paymentIntentId) return 0;
  try {
    const pi = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge.balance_transaction'] });
    const charge = pi.latest_charge as Stripe.Charge | string | null;
    const bt = charge && typeof charge !== 'string' ? charge.balance_transaction : null;
    return bt && typeof bt !== 'string' ? bt.fee : 0;
  } catch (err) {
    console.warn('could not read the card fee', paymentIntentId, (err as Error).message);
    return 0;
  }
}

async function paymentIntentForInvoice(invoice: Stripe.Invoice): Promise<string | null> {
  const direct = idOf((invoice as unknown as { payment_intent?: unknown }).payment_intent);
  if (direct) return direct;
  try {   // newer API versions list payments on the invoice instead
    const full = await stripe.invoices.retrieve(String(invoice.id), { expand: ['payments'] }) as unknown as {
      payments?: { data?: Array<{ payment?: { payment_intent?: unknown } }> };
    };
    const hit = full.payments?.data?.find((p) => p.payment?.payment_intent);
    return idOf(hit?.payment?.payment_intent);
  } catch {
    return null;
  }
}

const invoiceTax = (invoice: Stripe.Invoice): number => {
  const inv = invoice as unknown as { tax?: number | null; total_taxes?: Array<{ amount?: number }> };
  if (typeof inv.tax === 'number') return inv.tax;
  return (inv.total_taxes ?? []).reduce((sum, t) => sum + (t.amount ?? 0), 0);
};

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

// Refunds and disputes for payments that aren't coin purchases (or were made
// before the books existed) are logged and left for a person to look at.
async function moneyBack(rpc: string, args: Record<string, unknown>) {
  const { error } = await admin.rpc(rpc, args);
  if (!error) return;
  if (/no coin purchase/.test(error.message || '')) { console.warn(rpc, 'no matching coin purchase', JSON.stringify(args)); return; }
  throw error;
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
        const itemId = session.metadata?.item || '';
        const item = CATALOG[itemId];
        const userId = session.metadata?.user_id || session.client_reference_id;
        if (!item || item.kind !== 'coins' || !userId) { console.warn('unrecognised session', session.id); break; }
        if (session.amount_subtotal !== item.cents) console.warn('amount differs from catalog (coupon?)', session.id, session.amount_subtotal);
        const paymentIntent = idOf(session.payment_intent);
        const tax = session.total_details?.amount_tax ?? 0;
        await recordSale({
          userId, externalId: `stripe:${session.id}`, paymentIntent, kind: 'pack', item: itemId, coins: item.coins,
          cents: Math.max((session.amount_total ?? 0) - tax, 0), fee: await cardFee(paymentIntent), memo: `Bought ${item.name}`,
        });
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
        const itemId = sub.metadata?.item || '';
        const item = CATALOG[itemId];
        const plan = item && item.kind === 'plan' ? item : planForTier('pro');
        if (userId && plan && (invoice.amount_paid ?? 0) > 0) {
          const paymentIntent = await paymentIntentForInvoice(invoice);
          await recordSale({
            userId, externalId: `stripe:${invoice.id}`, paymentIntent, kind: 'plan', item: itemId || 'plan_pro',
            coins: plan.monthlyCoins, cents: Math.max((invoice.amount_paid ?? 0) - invoiceTax(invoice), 0),
            fee: await cardFee(paymentIntent), memo: `${plan.name} monthly coins`,
          });
        }
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await syncSubscription(event.data.object as Stripe.Subscription);
        break;

      // A refund (full or partial). amount_refunded is the running total, so the
      // reference changes with each new refund and a repeat delivery is ignored.
      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        const paymentIntent = idOf(charge.payment_intent);
        if (!paymentIntent) break;
        await moneyBack('refund_coin_purchase', {
          p_payment_ref: paymentIntent, p_refund_cents: charge.amount_refunded, p_kind: 'refund',
          p_external_ref: `stripe:refund:${charge.id}:${charge.amount_refunded}`, p_fee_cents: 0,
        });
        break;
      }

      // A card dispute: the money is pulled back now, with Stripe's dispute fee.
      case 'charge.dispute.created': {
        const dispute = event.data.object as Stripe.Dispute;
        const paymentIntent = idOf(dispute.payment_intent);
        if (!paymentIntent) break;
        const fee = (dispute.balance_transactions ?? []).reduce((sum, bt) => sum + (bt.fee ?? 0), 0);
        await moneyBack('refund_coin_purchase', {
          p_payment_ref: paymentIntent, p_refund_cents: dispute.amount, p_kind: 'chargeback',
          p_external_ref: `stripe:dispute:${dispute.id}`, p_fee_cents: Math.max(fee, 0),
        });
        break;
      }

      case 'charge.dispute.closed': {
        const dispute = event.data.object as Stripe.Dispute;
        const paymentIntent = idOf(dispute.payment_intent);
        if (!paymentIntent || dispute.status !== 'won') break;
        await moneyBack('restore_disputed_purchase', {
          p_payment_ref: paymentIntent, p_external_ref: `stripe:dispute-won:${dispute.id}`,
        });
        break;
      }

      default:
        break;  // not ours to handle; still answer 200 so Stripe stops retrying
    }
  } catch (err) {
    // 500 makes Stripe retry later, which is safe: recording is idempotent.
    console.error('webhook handling failed', event.type, event.id, err);
    return new Response('retry later', { status: 500 });
  }
  return ok();
});
