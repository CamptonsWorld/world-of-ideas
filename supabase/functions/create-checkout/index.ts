// POST { item: 'coins_300' | 'plan_pro' | ... } with the user's session token.
// Returns { url } for Stripe Checkout. Stripe hosts the card form, so card
// numbers never touch this site.
import { CATALOG, CURRENCY } from '../_shared/catalog.ts';
import { admin, corsHeaders, siteUrl, stripe } from '../_shared/clients.ts';

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

async function customerFor(userId: string, email: string | undefined): Promise<string> {
  const { data: existing } = await admin.from('billing_customers').select('stripe_customer_id').eq('user_id', userId).maybeSingle();
  if (existing?.stripe_customer_id) return existing.stripe_customer_id;
  const customer = await stripe.customers.create(
    { email, metadata: { user_id: userId } },
    { idempotencyKey: `woi-customer-${userId}` },
  );
  // If two tabs raced, keep whichever row landed first.
  await admin.from('billing_customers').upsert({ user_id: userId, stripe_customer_id: customer.id }, { onConflict: 'user_id', ignoreDuplicates: true });
  const { data: row } = await admin.from('billing_customers').select('stripe_customer_id').eq('user_id', userId).single();
  return row!.stripe_customer_id;
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405, cors);

  try {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: auth, error: authError } = await admin.auth.getUser(jwt);
    if (authError || !auth?.user) return json({ error: 'Please log in first.' }, 401, cors);
    const user = auth.user;

    const { data: profile } = await admin.from('profiles').select('is_banned').eq('id', user.id).maybeSingle();
    if (!profile) return json({ error: 'Profile not found.' }, 404, cors);
    if (profile.is_banned) return json({ error: 'This account is suspended.' }, 403, cors);

    const { item: itemId } = await req.json().catch(() => ({}));
    const item = CATALOG[String(itemId)];
    if (!item) return json({ error: 'Unknown item.' }, 400, cors);

    // Coin store switch, 18+ and the daily and monthly limits (docs/MONEY_MODEL.md).
    const { data: refusal, error: checkError } = await admin.rpc('woi_coin_purchase_check', { p_user: user.id, p_cents: item.cents });
    if (checkError) throw checkError;
    if (refusal) return json({ error: refusal }, 403, cors);

    const customer = await customerFor(user.id, user.email);
    const metadata = { user_id: user.id, item: String(itemId) };
    const base = siteUrl();

    if (item.kind === 'plan') {
      const { data: current } = await admin.from('billing_subscriptions').select('id')
        .eq('user_id', user.id).in('status', ['active', 'trialing', 'past_due']).limit(1);
      if (current?.length) return json({ error: 'You already have a plan. Manage it from your profile.' }, 409, cors);
    }

    const session = await stripe.checkout.sessions.create({
      customer,
      client_reference_id: user.id,
      mode: item.kind === 'plan' ? 'subscription' : 'payment',
      line_items: [{
        quantity: 1,
        price_data: {
          currency: CURRENCY,
          unit_amount: item.cents,
          product_data: { name: item.name },
          ...(item.kind === 'plan' ? { recurring: { interval: 'month' } } : {}),
        },
      }],
      metadata,
      ...(item.kind === 'plan'
        ? { subscription_data: { metadata } }
        : { payment_intent_data: { metadata } }),
      allow_promotion_codes: true,
      // Sales tax on coins and plans, once Stripe Tax is set up (supabase secrets set STRIPE_AUTOMATIC_TAX=on).
      ...(Deno.env.get('STRIPE_AUTOMATIC_TAX') === 'on' ? { automatic_tax: { enabled: true } } : {}),
      success_url: `${base}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/?checkout=cancelled`,
    });

    return json({ url: session.url }, 200, cors);
  } catch (err) {
    console.error('create-checkout failed', err);
    return json({ error: 'Could not start checkout. Please try again.' }, 500, cors);
  }
});
