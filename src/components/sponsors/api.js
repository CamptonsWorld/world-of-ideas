// Sponsors and grants for missions and ideas. Talks to the functions in
// supabase/migrations/20261227200000_sponsors_and_grants.sql.
// Money and goods change hands off the site; this is the public record.
import { supabase } from '../../supabaseClient';

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
        throw new Error(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    return data;
};

export const PLEDGE_KINDS = {
    cash: { label: 'Cash', emoji: '💵', blurb: 'Money, sent directly to the team.' },
    in_kind: { label: 'Goods or services', emoji: '📦', blurb: 'Gear, food, printing, a venue, expert time.' },
    grant: { label: 'Grant', emoji: '🏛️', blurb: 'Funding with terms. Verified organizations only.' },
};

export const PLEDGE_STATUS = {
    review: { label: 'Waiting for a moderator', color: '#e17055' },
    offered: { label: 'Offered', color: '#0984e3' },
    accepted: { label: 'Accepted', color: '#00b894' },
    declined: { label: 'Declined', color: 'var(--color-text-muted)' },
    delivered: { label: 'Delivered, waiting for the team', color: '#fdcb6e' },
    fulfilled: { label: 'Received ✓', color: '#27ae60' },
    withdrawn: { label: 'Withdrawn', color: 'var(--color-text-muted)' },
    not_received: { label: 'Not received yet', color: '#e17055' },
    removed: { label: 'Removed', color: 'var(--color-primary)' },
};

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'MXN', 'BRL', 'JPY', 'ZAR', 'NGN', 'KES'];

export const money = (amount, currency = 'USD') => {
    if (amount == null) return '';
    try {
        return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: Number(amount) % 1 ? 2 : 0 }).format(Number(amount));
    } catch { return `${currency} ${Number(amount).toLocaleString()}`; }
};

export const describePledge = (p) => (p.kind === 'in_kind'
    ? `${p.in_kind}${p.amount ? ` (worth ${money(p.amount, p.currency)})` : ''}`
    : `${money(p.amount, p.currency)}${p.kind === 'grant' ? ' grant' : ''}`);

export const listPledges = async ({ scope = 'wall', missionId = null, ideaId = null, limit = 60, pledgeId = null } = {}) =>
    unwrap(await supabase.rpc('list_pledges', { p_scope: scope, p_mission_id: missionId, p_idea_id: ideaId, p_limit: limit, p_pledge_id: pledgeId })) || [];
export const getPledge = async (id) => (await listPledges({ pledgeId: id, limit: 1 }))[0] || null;
export const listAsks = async ({ scope = 'open', missionId = null, ideaId = null, limit = 60 } = {}) =>
    unwrap(await supabase.rpc('list_sponsor_asks', { p_scope: scope, p_mission_id: missionId, p_idea_id: ideaId, p_limit: limit })) || [];
export const wallTotals = async () => unwrap(await supabase.rpc('sponsor_wall_totals')) || [];

export const createAsk = async (f) => unwrap(await supabase.rpc('create_sponsor_ask', {
    p_mission_id: f.missionId || null, p_idea_id: f.ideaId || null, p_title: f.title, p_what_for: f.whatFor,
    p_amount_goal: f.amountGoal === '' || f.amountGoal == null ? null : Number(f.amountGoal),
    p_currency: f.currency || null, p_accepts: f.accepts,
}));
export const closeAsk = async (id, status = 'closed') => unwrap(await supabase.rpc('close_sponsor_ask', { p_ask_id: id, p_status: status }));
export const pledgeSupport = async (f) => unwrap(await supabase.rpc('pledge_support', {
    p_mission_id: f.askId ? null : f.missionId || null, p_idea_id: f.askId ? null : f.ideaId || null,
    p_kind: f.kind, p_amount: f.amount === '' || f.amount == null ? null : Number(f.amount), p_currency: f.currency,
    p_in_kind: f.kind === 'in_kind' ? f.inKind : null, p_message: f.message, p_conditions: f.kind === 'grant' ? f.conditions : '',
    p_show_name: !!f.showName, p_ask_id: f.askId || null,
}));
export const decidePledge = async (id, decision, note) => unwrap(await supabase.rpc('decide_pledge', { p_pledge_id: id, p_decision: decision, p_note: note || null }));
export const updateMyPledge = async (id, action) => unwrap(await supabase.rpc('update_my_pledge', { p_pledge_id: id, p_action: action }));
export const moderateSponsorship = async (kind, id, approve, note) => unwrap(await supabase.rpc('moderate_sponsorship', { p_kind: kind, p_id: id, p_approve: approve, p_note: note || null }));

export const OPEN_PLEDGE_KEY = 'woi_open_pledge_id';
export const OPEN_SPONSOR_ASK_KEY = 'woi_open_sponsor_ask_id';
