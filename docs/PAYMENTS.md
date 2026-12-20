# Payments (Stripe)

Coin packs and the Pro / Visionary plans are paid through **Stripe Checkout**: Stripe hosts the card form, so card details never touch this site. Coins only ever arrive through Stripe's signed webhook, never from the browser.

```
Buy button ──> create-checkout (Edge Function) ──> Stripe Checkout page
                                                        │ pays
Stripe ──signed webhook──> stripe-webhook (Edge Function) ──> record_coin_sale() ──> coin ledger + site books
```

Where the money then goes (the monthly split, the Coin Match to the Idea Fund, refunds and coin holds) is in [MONEY_MODEL.md](MONEY_MODEL.md).

| Piece | File |
|---|---|
| Prices and coin amounts (the only place they are set) | `supabase/functions/_shared/catalog.ts` |
| Starts a checkout for the signed-in person | `supabase/functions/create-checkout/index.ts` |
| Receives Stripe's events and credits coins / sets the plan | `supabase/functions/stripe-webhook/index.ts` |
| Billing tables, `woi_refresh_tier` | `supabase/migrations/20261219130000_billing.sql` |
| Purchase check, sales, refunds, disputes, site books | `supabase/migrations/20270101100000_money_model.sql` |
| Buy buttons, return-from-Stripe notice | `src/payments/`, `BuyCoinsModal.jsx`, `ProModal.jsx` |

What it does:
- **Before checkout**: `woi_coin_purchase_check` refuses if the coin store switch is off, the buyer isn't 18+, or they'd pass $100 a day or $250 in 30 days.
- **Coin packs**: one payment, credited once (`stripe:<checkout session id>` is the ledger's external id, and the ledger refuses a repeat). The sale and Stripe's card fee go into the site's books (`money_entries`).
- **Plans**: a monthly subscription. Every paid invoice (first month and each renewal) adds the plan's monthly coins, credited once per invoice. `profiles.tier` follows the subscription: `pro` / `visionary` while it is active, back to `free` when it ends.
- Promo codes made in the Stripe dashboard work on the checkout page.

## Turn it on (test mode first)

1. Create a Stripe account. Stay in **Test mode** (toggle top right).
2. Install the Supabase CLI and link the project: `npx supabase login`, then `npx supabase link --project-ref <your project ref>`.
3. Run `supabase/migrations/20261219130000_billing.sql` in the Supabase SQL editor.
4. Secrets (Stripe > Developers > API keys):
   ```
   npx supabase secrets set STRIPE_SECRET_KEY=sk_test_... SITE_URL=https://worldofideas.earth
   ```
5. Deploy the functions:
   ```
   npx supabase functions deploy create-checkout
   npx supabase functions deploy stripe-webhook --no-verify-jwt
   ```
   (`--no-verify-jwt` because Stripe has no Supabase login; the function checks Stripe's signature instead.)
6. Stripe > Developers > Webhooks > **Add endpoint**:
   - URL: `https://<your project ref>.supabase.co/functions/v1/stripe-webhook`
   - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`
   - Copy its **signing secret**, then `npx supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...`
7. In Vercel, set `VITE_PAYMENTS_ENABLED=true` and redeploy.
8. Buy something with card `4242 4242 4242 4242`, any future date, any CVC. Coins should appear within a few seconds. `select * from ledger_entries order by id desc limit 4;` shows the movement.

**Going live:** repeat steps 4 and 6 with the live-mode key and a live-mode webhook. Vercel's Hobby plan is for non-commercial sites, so move the Vercel project to Pro before taking real money.

## Changing prices
Edit `catalog.ts`, redeploy both functions, and update the labels in `BuyCoinsModal.jsx` / `ProModal.jsx` to match. Existing subscribers keep their old price until they resubscribe.

## Refunds and disputes
Refund in the Stripe dashboard; the `charge.refunded` event takes the coins back in proportion and records the refund. A card dispute does the same when it opens (with Stripe's dispute fee), and gives the coins back if the dispute is won. Coins already spent leave the wallet on hold until a later purchase pays them back or an admin runs `forgive_coin_debt(<id>)`. Payments made before the money model existed have no purchase row: the webhook logs them and a person handles them in SQL.

## Not handled yet
- **Plan management** (cancel, change card): use Stripe's customer portal. Turn it on in Stripe > Settings > Billing > Customer portal; a "Manage plan" button that opens it is a small follow-up.
- **Boost packs** in the coin shop still show a demo message; spending coins on boosts goes through `boost_idea` and is separate from Stripe.
