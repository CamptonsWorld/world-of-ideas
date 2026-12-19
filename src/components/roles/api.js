// The roles marketplace. Talks to the functions in
// supabase/migrations/20261223000000_roles_marketplace.sql.
import { supabase } from '../../supabaseClient';

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
        throw new Error(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    return data;
};

export const DURATIONS = {
    one_off: 'One-off',
    weeks: 'A few weeks',
    months: 'A few months',
    ongoing: 'Ongoing',
};
export const PAY_PERIODS = { hour: 'an hour', day: 'a day', week: 'a week', month: 'a month', year: 'a year', project: 'for the project' };

// What each scan flag means, for the poster and for moderators.
export const SCAN_FLAGS = {
    asks_for_money: 'Asks applicants to pay something (a fee, deposit or kit)',
    money_handling: 'Mentions gift cards, crypto, wire transfers or handling payments for someone',
    off_site_contact: 'Moves the conversation off World of Ideas (WhatsApp, Telegram, a phone number or a personal email)',
    asks_for_personal_data: 'Asks for ID, bank or card details',
    too_good_to_be_true: 'Pay or promises that look too good to be true',
};

export const REPORT_REASONS = [
    'Asks me to pay something',
    'Wants to move to WhatsApp, Telegram or text',
    'Asks for ID or bank details',
    'Not a real role',
    'Offensive or unsafe',
];

export const listRoles = async ({
    scope = 'open', kind = null, skill = null, category = null, remote = null, city = null, query = null,
    ideaId = null, groupId = null, limit = 60, roleId = null,
} = {}) => unwrap(await supabase.rpc('list_roles', {
    p_scope: scope, p_kind: kind, p_skill: skill || null, p_category: category || null, p_remote: remote,
    p_city: city || null, p_query: query || null, p_idea_id: ideaId, p_group_id: groupId, p_limit: limit, p_role_id: roleId,
})) || [];
export const getRole = async (roleId) => (await listRoles({ roleId, limit: 1 }))[0] || null;
export const listApplications = async (roleId) => unwrap(await supabase.rpc('list_role_applications', { p_role_id: roleId })) || [];

const rolePayload = (f) => ({
    p_title: f.title, p_description: f.description, p_skills: f.skills,
    p_hours_per_week: f.hoursPerWeek === '' || f.hoursPerWeek == null ? null : Number(f.hoursPerWeek),
    p_duration: f.duration, p_is_remote: !!f.isRemote, p_city: f.isRemote ? null : f.city, p_openings: Number(f.openings) || 1,
    p_pay_min: f.kind === 'paid' ? Number(f.payMin) || null : null,
    p_pay_max: f.kind === 'paid' && f.payMax !== '' ? Number(f.payMax) || null : null,
    p_pay_currency: f.kind === 'paid' ? f.payCurrency : null,
    p_pay_period: f.kind === 'paid' ? f.payPeriod : null,
});
export const createRole = async (f) => unwrap(await supabase.rpc('create_role', {
    p_idea_id: f.ideaId || null, p_group_id: f.groupId || null, p_kind: f.kind, ...rolePayload(f),
}));
export const updateRole = async (roleId, f) => unwrap(await supabase.rpc('update_role', { p_role_id: roleId, ...rolePayload(f) }));
export const closeRole = async (roleId, status = 'closed') => unwrap(await supabase.rpc('close_role', { p_role_id: roleId, p_status: status }));
export const reviewRole = async (roleId, approve, note) => unwrap(await supabase.rpc('review_role', { p_role_id: roleId, p_approve: approve, p_note: note || null }));
export const reportRole = async (roleId, reason, details) => unwrap(await supabase.rpc('report_role', { p_role_id: roleId, p_reason: reason, p_details: details || null }));
export const applyToRole = async (roleId, message) => unwrap(await supabase.rpc('apply_to_role', { p_role_id: roleId, p_message: message }));
export const withdrawApplication = async (roleId) => unwrap(await supabase.rpc('withdraw_application', { p_role_id: roleId }));
export const decideApplication = async (applicationId, decision) => unwrap(await supabase.rpc('decide_application', { p_application_id: applicationId, p_decision: decision }));
export const completeRoleWork = async (applicationId) => unwrap(await supabase.rpc('complete_role_work', { p_application_id: applicationId }));

// "$22 to $26 an hour", "$4,000 to $6,000 for the project".
export const formatPay = (r) => {
    if (r.kind !== 'paid' || r.pay_min == null) return '';
    const money = (n) => {
        try {
            return new Intl.NumberFormat(undefined, { style: 'currency', currency: r.pay_currency || 'USD', maximumFractionDigits: Number(n) % 1 ? 2 : 0 }).format(Number(n));
        } catch { return `${r.pay_currency || ''} ${Number(n).toLocaleString()}`; }
    };
    const range = r.pay_max && Number(r.pay_max) !== Number(r.pay_min) ? `${money(r.pay_min)} to ${money(r.pay_max)}` : money(r.pay_min);
    return `${range} ${PAY_PERIODS[r.pay_period] || ''}`.trim();
};

export const OPEN_ROLE_KEY = 'woi_open_role_id';
