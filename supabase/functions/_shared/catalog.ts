// What can be bought, and for how much. The browser only ever sends an item id
// from this list; the price and the number of coins always come from here, so
// nobody can edit a request to buy 2,000 coins for a cent.
// Keep in step with src/payments/catalog.js (labels shown in the app).

export type CoinPack = { kind: 'coins'; name: string; coins: number; cents: number };
export type Plan = { kind: 'plan'; name: string; tier: 'pro' | 'visionary'; cents: number; monthlyCoins: number };

export const CURRENCY = 'usd';

// The smallest pack is $4.99: below that the card fee ($0.30 + 2.9%) eats too
// much of the sale (about 20% of a $1.79 pack). See docs/MONEY_MODEL.md.

export const CATALOG: Record<string, CoinPack | Plan> = {
  coins_300:  { kind: 'coins', name: '350 coins (300 + 50 bonus)',    coins: 350,  cents: 499 },
  coins_700:  { kind: 'coins', name: '850 coins (700 + 150 bonus)',   coins: 850,  cents: 999 },
  coins_2000: { kind: 'coins', name: '2,500 coins (2,000 + 500 bonus)', coins: 2500, cents: 2499 },
  plan_pro:       { kind: 'plan', name: 'World of Ideas Pro',       tier: 'pro',       cents: 699,  monthlyCoins: 600 },
  plan_visionary: { kind: 'plan', name: 'World of Ideas Visionary', tier: 'visionary', cents: 2199, monthlyCoins: 2500 },
};

export const planForTier = (tier: string | undefined | null): Plan | null => {
  const hit = Object.values(CATALOG).find((i) => i.kind === 'plan' && i.tier === tier);
  return (hit as Plan) ?? null;
};
