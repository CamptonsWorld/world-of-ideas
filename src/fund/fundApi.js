// Reads and writes for the public Idea Fund (supabase/migrations/20261226000000_idea_fund.sql).
// Everything here is public to read. Writes go through RPCs that check who is asking.
import { supabase } from '../supabaseClient';

export const IN_CATEGORIES = {
    donation: 'Donation',
    grant_received: 'Grant to the fund',
    sponsorship: 'Sponsorship',
    platform_contribution: 'From World of Ideas',
    interest: 'Interest',
    refund_received: 'Refund received',
};
export const OUT_CATEGORIES = {
    grant_paid: 'Grant paid',
    processing_fee: 'Payment fee',
    sponsor_fee: 'Fiscal sponsor fee',
    refund_paid: 'Refund to donor',
    expense: 'Expense',
};
export const CATEGORY_LABEL = { ...IN_CATEGORIES, ...OUT_CATEGORIES, reversal: 'Reversal' };

export const GRANT_STATUS = {
    requested: 'Waiting for council',
    community_vote: 'Community vote',
    approved: 'Approved, not paid yet',
    paid: 'Paid',
    declined: 'Declined',
    withdrawn: 'Withdrawn',
};

export const SOURCE_LABEL = { stripe: 'Stripe', bank: 'Bank', fiscal_sponsor: 'Fiscal sponsor', manual: 'Recorded by hand' };

export const dollars = (cents, { exact = false } = {}) => {
    const n = Number(cents || 0) / 100;
    return n.toLocaleString('en-US', {
        style: 'currency', currency: 'USD',
        minimumFractionDigits: exact || n % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2,
    });
};

export const toCents = (text) => {
    const n = Number(String(text || '').replace(/[$,\s]/g, ''));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};

const must = ({ data, error }) => {
    if (error) throw new Error(error.message || 'Something went wrong');
    return data;
};

export async function loadFund() {
    const [settings, real, demo, entries, grants, decisions, council, audit] = await Promise.all([
        supabase.from('fund_settings').select('*').maybeSingle(),
        supabase.rpc('fund_summary', { p_demo: false }),
        supabase.rpc('fund_summary', { p_demo: true }),
        supabase.from('fund_entries').select('*').order('occurred_on', { ascending: false }).order('id', { ascending: false }).limit(1000),
        supabase.from('fund_grants').select('*').order('created_at', { ascending: false }).limit(300),
        supabase.from('fund_grant_decisions').select('*'),
        supabase.from('fund_council').select('user_id, role, added_at, profile:profiles!fund_council_user_id_fkey(id, username, display_name, avatar_url)'),
        supabase.from('fund_audit').select('*').order('created_at', { ascending: false }).limit(50),
    ]);
    const s = must(settings) || {};
    const realSummary = must(real);
    const demoSummary = must(demo);
    const showDemo = !realSummary?.real_entries_exist && s.show_demo !== false && (demoSummary?.entry_count || 0) > 0;
    const allEntries = must(entries) || [];
    const allGrants = must(grants) || [];
    const byGrant = {};
    for (const d of must(decisions) || []) (byGrant[d.grant_id] ||= []).push(d);
    return {
        settings: s,
        demo: showDemo,
        summary: showDemo ? demoSummary : realSummary,
        entries: allEntries.filter((e) => !!e.is_seed === showDemo),
        grants: allGrants.filter((g) => !!g.is_seed === showDemo).map((g) => ({ ...g, decisions: byGrant[g.id] || [] })),
        council: must(council) || [],
        audit: must(audit) || [],
    };
}

export const recordEntry = (f) => supabase.rpc('fund_record_entry', {
    p_direction: f.direction, p_amount_cents: f.amountCents, p_category: f.category,
    p_counterparty: f.counterparty || 'Anonymous', p_occurred_on: f.occurredOn, p_idea_id: f.ideaId || null,
    p_source: f.source, p_external_ref: f.externalRef || null, p_receipt_url: f.receiptUrl || null, p_memo: f.memo || '',
}).then(must);

export const reverseEntry = (id, reason) => supabase.rpc('fund_reverse_entry', { p_entry_id: id, p_reason: reason }).then(must);

export const requestGrant = (f) => supabase.rpc('fund_request_grant', {
    p_idea_id: f.ideaId, p_title: f.title, p_purpose: f.purpose, p_amount_cents: f.amountCents, p_budget: f.budget || [],
}).then(must);

export const withdrawGrant = (id) => supabase.rpc('fund_withdraw_grant', { p_grant_id: id }).then(must);
export const decideGrant = (id, decision, note) => supabase.rpc('fund_decide_grant', { p_grant_id: id, p_decision: decision, p_note: note || '' }).then(must);
export const linkVote = (id, ref) => supabase.rpc('fund_link_vote', { p_grant_id: id, p_vote_ref: ref }).then(must);
export const syncVote = (id) => supabase.rpc('fund_sync_vote', { p_grant_id: id }).then(must);
export const payGrant = (id, f) => supabase.rpc('fund_pay_grant', {
    p_grant_id: id, p_occurred_on: f.occurredOn, p_source: f.source, p_external_ref: f.externalRef || null,
    p_receipt_url: f.receiptUrl || null, p_payee: f.payee || null,
}).then(must);

// CSV of exactly what the page shows.
export function entriesToCsv(entries) {
    const cols = ['id', 'occurred_on', 'direction', 'amount_usd', 'category', 'counterparty', 'idea_title', 'grant_id', 'source', 'external_ref', 'receipt_url', 'memo', 'reverses_id', 'demo'];
    const esc = (v) => {
        const s = v == null ? '' : String(v);
        // Leading = + - @ would run as a formula in a spreadsheet.
        const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
        return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const rows = entries.map((e) => [e.id, e.occurred_on, e.direction, (Number(e.amount_cents) / 100).toFixed(2), e.category, e.counterparty,
        e.idea_title, e.grant_id, e.source, e.external_ref, e.receipt_url, e.memo, e.reverses_id, e.is_seed ? 'yes' : 'no'].map(esc).join(','));
    return [cols.join(','), ...rows].join('\n');
}
