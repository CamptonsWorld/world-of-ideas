# Money model: sponsors, donations and coins

World of Ideas takes money on two rails that never mix:

| Money | Who pays | How it moves | Belongs to | Recorded in |
|---|---|---|---|---|
| Coin packs, Pro and Visionary plans | Members, 18+ | Stripe Checkout | The operating company (LLC) | `money_entries` (this doc) |
| Sponsor spots (labelled "Sponsored" cards) | Companies | Stripe invoice or bank transfer | The LLC | `money_entries` |
| Donations | Anyone | The fiscal sponsor's donation page | The Idea Fund | `fund_entries` ([IDEA_FUND.md](IDEA_FUND.md)) |
| Sponsor grants (no ad, a thank-you line only) | Companies, foundations | The fiscal sponsor | The Idea Fund | `fund_entries` |
| Paid missions and sponsor pledges | Sponsors, idea teams | Off-site, payer to team | The team doing the work | Shown on the site only |

Anything that buys something is LLC revenue. Anything given with nothing back is a gift to the Idea Fund. A company that wants a logo or product card buys a sponsor spot; a company that wants to fund grants gives a sponsor grant. One payment is never both.

## Coins

Coins are store credit for doing things on the site. They are never cashed out, bought back, sent to the Idea Fund or turned into dollars, and they never buy votes, Trust or grant decisions.

- **Buying:** packs from $4.99 (the $1.79 pack was dropped: the card fee took about 20% of it). Buyers must be 18+. Default limits: $100 a day and $250 in 30 days per person. Checked by `woi_coin_purchase_check` before Stripe opens.
- **Backing an idea** (`stake_on_idea`) moves coins into the idea's pot. Only the idea's author or stewards can spend a pot, and only on that idea:
  - `idea_pot_thank(idea, person, coins, note)`: a thank-you of up to 500 coins to someone whose work on the idea was confirmed (a confirmed proof, a done task, or an approved mission claim).
  - `idea_pot_fund_mission(mission)`: pays a reward mission's bounty from the pot. Whatever the mission doesn't use goes back to the pot, not to the poster.
  - Nobody withdraws a pot. Staff can hand one back to its backers in proportion with `idea_pot_return(idea, reason)`, for an idea removed for breaking the rules.
- **Community-backed:** `idea_backing(idea)` counts real members (confirmed email, not an Example account, not a steward of the idea) who put at least 10 coins behind it in the last 90 days. 25 or more makes the idea community-backed, and `fund_queue_backing()` puts those grant requests first in the council's queue. People are counted, not coins.
- **Tips** (once the coin store is on): the sender's account must be 7+ days old, and a person can tip up to 1,000 coins a day.
- **Refunds and disputes** take the coins back. If they were already spent, the wallet is put on hold (`coin_debts`) and can't spend until a later purchase pays it back or staff lift it (`forgive_coin_debt`). A dispute the site wins returns the coins and lifts the hold.

## How coin money reaches the Idea Fund: the Coin Match

Coin dollars cross over, never coins. Each month the LLC's net revenue (sales minus card fees, refunds, chargebacks and sales tax) is split in this order:

1. **Coin Match:** 20% to the Idea Fund, as the LLC's own gift.
2. **Running costs:** hosting, AI, tools, people, legal and accounting.
3. **Founder share:** 10% of net, only from what is left after 1 and 2.
4. **Reserve:** the rest, until the reserve holds 3 months of average running costs. A loss comes out of the reserve.
5. **Surplus** above the reserve: half to the founder, half to the Idea Fund.

All percentages live in `money_policy` and change with `money_set_policy('{"coin_match_bps": 2500}')` (admins; every change is logged in `money_audit`). Founder share is capped at 50% by the table.

Donations and sponsor grants never pass through the LLC, and the founder is paid only from LLC revenue.

## Running the books (admins, SQL editor)

```sql
-- costs and sponsor spots (coin and plan sales arrive from Stripe by themselves)
select money_record_entry('out', 'hosting', 4500, '2027-04-30', 'Vercel', 'Pro plan', 'https://receipt...');
select money_record_entry('in', 'sponsor_spot', 30000, '2027-04-12', 'Sponsor name', 'Feed card, April');
select money_reverse_entry(123, 'Charged twice');            -- fix a mistake

-- close a finished month (oldest first); the split is worked out and kept
select * from money_close_month('2027-04-01', 'Notes for the report');
select money_reopen_month('2027-04-01', 'Missed a receipt');  -- only the latest month, before payouts

-- record the payouts that month says are owed (can't go over)
select money_record_entry('out', 'coin_match', 13328, current_date, 'Idea Fund at HCB', 'Coin Match, April', null, 'hcb-tx-123', '2027-04-01', 'bank');
select money_record_entry('out', 'founder_share', 6664, current_date, 'Founder', 'Owner draw, April', null, null, '2027-04-01', 'bank');
```

Then the fund's treasurer records the same Coin Match payment in the Idea Fund with the same reference:

```sql
select fund_record_entry('in', 13328, 'platform_contribution', 'World of Ideas (Coin Match)', current_date, null, 'bank', 'hcb-tx-123');
```

The public report shows "Fund ledger confirms the gift" once both sides carry the same reference.

## The public report

`money_public_summary()` feeds the "Where the money goes" page (`/?page=money`, `src/money/`): the split settings, and for each closed month the sales, fees and refunds, net revenue, costs by kind, what went to the Idea Fund, the founder share, and the reserve. Individual lines and buyers stay private to admins. The page and the report open with the `money_page` switch (planned for m3, after the fiscal sponsor and a legal review).

## Files

| Piece | File |
|---|---|
| Tables, split, coin rules | `supabase/migrations/20270101100000_money_model.sql` |
| Tests (`npm run test:money`) | `supabase/tests/money.test.mjs` |
| Stripe: purchase check, sale, refunds, disputes | `supabase/functions/create-checkout/`, `supabase/functions/stripe-webhook/` |
| Public page | `src/money/MoneyPage.jsx`, `src/money/moneyApi.js` |

## Before any of it is switched on

These need a lawyer, an accountant, Stripe or the fiscal sponsor:

- The fiscal sponsor accepts the Idea Fund as a charitable project, may take the LLC's monthly Coin Match, and explains how grants to individuals work.
- Saying "20% of coin sales goes to the Idea Fund" may make the LLC a commercial co-venturer, which some states regulate.
- Coins need no money transmitter license (closed loop, no cash-out, tips between members), and what unused coins mean for unclaimed property rules.
- Terms for coins, sponsor spots (ad labels, no product cards for under-18s) and the 18+ buying rule; whether to sell outside the US.
- Sales tax on coins and plans (Stripe Tax: `supabase secrets set STRIPE_AUTOMATIC_TAX=on`), and how the Coin Match and founder share are booked for tax.
- Stripe's written OK: it lists in-game currency as restricted "unless the business is the operator of the virtual world".
