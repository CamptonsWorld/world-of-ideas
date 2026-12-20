// Trust and safety calls. The rules themselves (what gets flagged or held,
// the strike ladder, who may decide appeals) live in the database:
// supabase/migrations/20261221000000_trust_and_safety.sql.
import { supabase } from '../supabaseClient';

export const CATEGORY_LABELS = {
    child_safety: 'Child safety',
    violence: 'Threats and violence',
    doxxing: 'Private information',
    self_harm: 'Self-harm',
    harassment: 'Harassment',
    hate: 'Hate',
    scam: 'Scams and fraud',
    dangerous: 'Dangerous instructions',
    sexual: 'Sexual content',
    impersonation: 'Impersonation',
    spam: 'Spam',
    graphic: 'Graphic content',
    civic: 'Voting information',
    misinformation: 'Misinformation',
    copyright: 'Copyright',
    ban_evasion: 'Back after a ban',
    other: 'Other',
};

export const categoryLabel = (c) => CATEGORY_LABELS[c] || CATEGORY_LABELS.other;

export const OUTCOME_LABELS = {
    warning: 'Warning',
    suspended_24h: '24 hours without posting',
    suspended_7d: '7 days without posting',
    banned: 'Account banned',
};

export const SEVERITY_LABELS = { 5: 'Urgent', 4: 'Severe', 3: 'Serious', 2: 'Moderate', 1: 'Minor' };

export const SUPPORT_LINKS = [
    { label: 'Call or text 988 (US Suicide & Crisis Lifeline)', href: 'https://988lifeline.org' },
    { label: 'Find a free helpline in your country', href: 'https://findahelpline.com' },
    { label: 'Report child sexual exploitation to NCMEC', href: 'https://report.cybertip.org' },
];

// Server messages read "forbidden: staff only" and so on; show the human part.
const clean = (error) => String(error?.message || 'Something went wrong. Please try again.')
    .replace(/^forbidden:\s*/i, '')
    .replace(/^./, (c) => c.toUpperCase());

const rpc = async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { success: false, reason: clean(error) };
    return { success: true, data };
};

// --- your own standing --------------------------------------------------------
export async function fetchMyStanding(userId) {
    if (!userId) return { success: false, reason: 'Log in to see your account standing.' };
    const [profileRes, strikesRes, appealsRes] = await Promise.all([
        supabase.from('profiles').select('is_banned, posting_suspended_until').eq('id', userId).maybeSingle(),
        supabase.from('user_strikes').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
        supabase.from('appeals').select('*').eq('user_id', userId),
    ]);
    const error = profileRes.error || strikesRes.error || appealsRes.error;
    if (error) return { success: false, reason: clean(error) };
    const appealsByStrike = new Map((appealsRes.data || []).map((a) => [a.strike_id, a]));
    const now = Date.now();
    const strikes = (strikesRes.data || []).map((s) => ({
        ...s,
        appeal: appealsByStrike.get(s.id) || null,
        active: !s.revoked_at && new Date(s.expires_at).getTime() > now,
        canAppeal: !s.revoked_at && !appealsByStrike.has(s.id) && now - new Date(s.created_at).getTime() < 30 * 864e5,
    }));
    const until = profileRes.data?.posting_suspended_until;
    return {
        success: true,
        banned: Boolean(profileRes.data?.is_banned),
        suspendedUntil: until && new Date(until).getTime() > now ? until : null,
        strikes,
        activeCount: strikes.filter((s) => s.active).length,
    };
}

export const fileAppeal = (strikeId, message) => rpc('file_appeal', { p_strike_id: strikeId, p_message: message });

// --- public ----------------------------------------------------------------------
export async function fetchTransparencyReport(months = 6) {
    const res = await rpc('transparency_report', { p_months: months });
    return res.success ? { success: true, rows: res.data || [] } : { ...res, rows: [] };
}

// --- staff ----------------------------------------------------------------------
export async function fetchSafetyQueue(limit = 200) {
    const res = await rpc('safety_queue', { p_limit: limit });
    return res.success ? { success: true, items: res.data || [] } : { ...res, items: [] };
}

// action: 'remove' | 'release'; strike: 'none' | 'strike' | 'severe'
export async function moderateContent({ targetType, targetId, action, category = null, strike = 'none', notes = null }) {
    const res = await rpc('moderate_content', {
        p_target_type: targetType,
        p_target_id: String(targetId),
        p_action: action,
        p_category: category || null,
        p_strike: strike || 'none',
        p_notes: notes || null,
    });
    return res.success ? { success: true, result: res.data } : res;
}

export const issueStrike = ({ userId, category, reason = null, severe = false }) =>
    rpc('issue_strike', { p_user_id: userId, p_category: category, p_reason: reason, p_severe: severe });

export async function fetchPendingAppeals() {
    const { data: appeals, error } = await supabase.from('appeals').select('*').eq('status', 'pending').order('created_at', { ascending: true });
    if (error) return { success: false, reason: clean(error), items: [] };
    if (!appeals?.length) return { success: true, items: [] };
    const strikeIds = appeals.map((a) => a.strike_id);
    const userIds = [...new Set(appeals.map((a) => a.user_id))];
    const [strikesRes, profilesRes] = await Promise.all([
        supabase.from('user_strikes').select('*').in('id', strikeIds),
        supabase.from('profiles').select('id, display_name, handle, is_banned').in('id', userIds),
    ]);
    const strikes = new Map((strikesRes.data || []).map((s) => [s.id, s]));
    const people = new Map((profilesRes.data || []).map((p) => [p.id, p]));
    return {
        success: true,
        items: appeals.map((a) => ({ ...a, strike: strikes.get(a.strike_id) || null, person: people.get(a.user_id) || null })),
    };
}

export const decideAppeal = (appealId, overturn, notes = null) =>
    rpc('decide_appeal', { p_appeal_id: appealId, p_overturn: overturn, p_notes: notes || null });

export async function fetchSafetyRules() {
    const { data, error } = await supabase.from('safety_rules').select('*').order('category').order('label');
    if (error) return { success: false, reason: clean(error), rules: [] };
    return { success: true, rules: data || [] };
}

export const saveSafetyRule = (rule) => rpc('save_safety_rule', {
    p_id: rule.id || null,
    p_category: rule.category,
    p_label: rule.label,
    p_pattern: rule.pattern,
    p_action: rule.action,
    p_applies_to: rule.applies_to?.length ? rule.applies_to : null,
    p_new_accounts_only: Boolean(rule.new_accounts_only),
    p_enabled: rule.enabled !== false,
});

export async function testSafetyText(text) {
    const res = await rpc('test_safety_text', { p_text: text });
    return res.success ? { success: true, hits: res.data || [] } : { ...res, hits: [] };
}

// A post the author can see but others can't yet.
export const isHeld = (row) => Boolean(row?.held_at || row?.heldAt);

// The database says "Your account can't post until ..." when a suspended
// account tries to post. Pull that out of any Supabase error.
export const postingBlockedMessage = (error) => {
    const msg = String(error?.message || error || '');
    return /can't post until|account has been banned/i.test(msg) ? msg : null;
};

// --- ban evasion (supabase/migrations/20261231950000_ban_evasion.sql) ----------
export const fetchMyAccountReview = () => rpc('my_account_review', {});
export const explainAccountReview = (note) => rpc('explain_account_review', { p_note: note });
export async function fetchReturningAccounts(status = 'open') {
    const res = await rpc('returning_accounts', { p_status: status, p_limit: 200 });
    return res.success ? { success: true, items: res.data || [] } : { success: false, reason: res.reason, items: [] };
}
export const decideReturningAccount = (caseId, decision, notes = null) =>
    rpc('decide_returning_account', { p_case: caseId, p_decision: decision, p_notes: notes || null });
