// Reads for the public money report (supabase/migrations/20270101100000_money_model.sql).
// The split settings are public; the monthly report opens with the money_page switch.
import { supabase } from '../supabaseClient';

export const loadMoney = async () => {
    const { data, error } = await supabase.rpc('money_public_summary');
    if (error) throw new Error(error.message);
    return data || { open: false, policy: null, months: [], totals: {} };
};

export const pct = (bps) => `${Math.round(Number(bps || 0)) / 100}%`;

export const monthName = (ym) => new Date(`${ym}-15T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

// Where the money from one coin pack goes, using the live settings.
// Stripe's standard US card fee is 2.9% + 30 cents (docs/MONEY_MODEL.md).
export const packExample = (cents, policy) => {
    const fee = Math.round(cents * 0.029 + 30);
    const net = cents - fee;
    const toFund = Math.floor((net * Number(policy?.coin_match_bps || 0)) / 10000);
    return { cents, fee, net, toFund, toSite: net - toFund };
};
