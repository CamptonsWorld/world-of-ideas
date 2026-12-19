// Idea licenses and copyright claims. Talks to
// supabase/migrations/20261224000000_licenses_and_ip.sql.
import { supabase } from '../../supabaseClient';

const unwrap = ({ data, error }) => {
    if (error) {
        const raw = String(error.message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
        throw new Error(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    return data;
};

// Where a /?legal=<doc> link leaves the doc to open, and the IP form's idea.
export const OPEN_LEGAL_KEY = 'woi_open_legal_doc';
export const CLAIM_IDEA_KEY = 'woi_ip_claim_idea';

export const DEFAULT_LICENSE = 'cc-by-4.0';
export const LICENSES = {
    'cc-by-4.0': {
        short: 'CC BY 4.0', name: 'Share with credit', open: true,
        url: 'https://creativecommons.org/licenses/by/4.0/',
        blurb: 'Anyone may share and adapt it, even commercially, if they credit you.',
    },
    'cc-by-sa-4.0': {
        short: 'CC BY-SA 4.0', name: 'Share alike', open: true,
        url: 'https://creativecommons.org/licenses/by-sa/4.0/',
        blurb: 'Like CC BY, and adaptations must use the same license. Forks stay CC BY-SA.',
    },
    'cc0-1.0': {
        short: 'CC0', name: 'No rights reserved', open: true,
        url: 'https://creativecommons.org/publicdomain/zero/1.0/',
        blurb: 'Anyone may use it for anything, without credit.',
    },
    'all-rights-reserved': {
        short: 'All rights reserved', name: 'Ask me first', open: false, url: null,
        blurb: 'People can fork it here, but need your permission to reuse it anywhere else.',
    },
};
export const licenseInfo = (id) => LICENSES[id] || {
    short: 'No license', name: 'No license chosen', open: false, url: null,
    blurb: 'Works like all rights reserved until the author picks a license.',
};

export const getIdeaLicense = async (ideaId) => {
    const row = unwrap(await supabase.from('ideas').select('license, author_id').eq('id', ideaId).maybeSingle());
    return row || null;
};
export const setIdeaLicense = async (ideaId, license) => {
    const rows = unwrap(await supabase.from('ideas').update({ license }).eq('id', ideaId).select('license'));
    if (!rows?.length) throw new Error('Only the idea\u2019s author can change its license');
    return rows[0].license;
};

export const CLAIM_KINDS = { copyright: 'Copyright', trademark: 'Trademark (a name or logo)', other: 'Something else' };
export const CLAIM_STATUS = {
    open: 'Waiting for review', countered: 'Author responded', upheld: 'Upheld', rejected: 'Not upheld', withdrawn: 'Withdrawn',
};

// Pull an idea id out of a pasted link (/?idea=<id>, /i/<id>, /idea/<id>) or a bare id.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
export const ideaIdFromLink = (text) => {
    const s = String(text || '').trim();
    if (!s) return null;
    try {
        const u = new URL(s, window.location.origin);
        const q = u.searchParams.get('idea');
        if (q && UUID.test(q)) return q.match(UUID)[0];
        const m = u.pathname.match(/^\/(?:i|idea)\/([^/]+)/);
        if (m && UUID.test(m[1])) return m[1].match(UUID)[0];
    } catch { /* not a URL */ }
    return /^[0-9a-f-]{36}$/i.test(s) ? s : null;
};

export const submitClaim = async (f) => unwrap(await supabase.rpc('submit_ip_claim', {
    p_idea_id: f.ideaId || null, p_content_url: f.ideaId ? null : (f.contentUrl || null),
    p_claimant_name: f.name, p_claimant_contact: f.contact, p_kind: f.kind,
    p_original_work: f.originalWork, p_original_url: f.originalUrl || null, p_details: f.details,
    p_good_faith: !!f.goodFaith, p_accurate: !!f.accurate, p_signature: f.signature,
}));
export const listClaims = async (scope = 'mine') => unwrap(await supabase.rpc('list_ip_claims', { p_scope: scope })) || [];
export const decideClaim = async (id, status, note) => unwrap(await supabase.rpc('decide_ip_claim', { p_claim_id: id, p_status: status, p_note: note }));
export const counterClaim = async (id, statement, signature) => unwrap(await supabase.rpc('counter_ip_claim', { p_claim_id: id, p_statement: statement, p_signature: signature }));
export const withdrawClaim = async (id) => unwrap(await supabase.rpc('withdraw_ip_claim', { p_claim_id: id }));
