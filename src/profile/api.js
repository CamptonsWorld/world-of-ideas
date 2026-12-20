// Profile showcase: links with proof, work, teammate confirmations and badges.
// Talks to supabase/migrations/20261231200000_profile_showcase.sql and the
// verify-link Edge Function.
import { supabase } from '../supabaseClient';

const clean = (message) => String(message || 'Something went wrong').replace(/^ERROR:\s*/i, '');
const unwrap = ({ data, error }) => {
    if (error) throw new Error(clean(error.message));
    return data;
};
const missingFunction = (error) => {
    const m = String(error?.message || '');
    return error?.code === 'PGRST202' || error?.code === '42883' || /could not find the function/i.test(m);
};

// Everything the profile page shows beyond the profile row. null when the
// showcase migration hasn't run yet, so the page can fall back quietly.
export const getShowcase = async (userId) => {
    if (!userId) return null;
    const { data, error } = await supabase.rpc('get_profile_showcase', { p_user_id: userId });
    if (error) {
        if (missingFunction(error)) return null;
        throw new Error(clean(error.message));
    }
    return data;
};

// "github.com/me" -> "https://github.com/me". Plain http is upgraded.
export const normalizeUrl = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (/^https:\/\//i.test(raw)) return raw;
    if (/^http:\/\//i.test(raw)) return raw.replace(/^http:/i, 'https:');
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw; // javascript:, mailto: ... the database refuses these
    return `https://${raw.replace(/^\/+/, '')}`;
};

export const addLink = async ({ url, label, position = 0 }) => unwrap(await supabase.from('profile_links')
    .insert({ url: normalizeUrl(url), label: label || null, position }).select().single());
export const updateLink = async (id, patch) => unwrap(await supabase.from('profile_links')
    .update({ ...patch, ...(patch.url !== undefined ? { url: normalizeUrl(patch.url) } : {}) }).eq('id', id).select().single());
export const deleteLink = async (id) => unwrap(await supabase.from('profile_links').delete().eq('id', id));
export const reorderLinks = async (ids) => {
    await Promise.all(ids.map((id, i) => supabase.from('profile_links').update({ position: i + 1 }).eq('id', id)));
};

const WORK_FIELDS = ['kind', 'title', 'summary', 'url', 'image_url', 'role', 'started_on', 'ended_on', 'skills', 'idea_id', 'group_id', 'featured', 'position'];
const workRow = (item) => {
    const row = {};
    WORK_FIELDS.forEach((k) => { if (item[k] !== undefined) row[k] = item[k] === '' ? null : item[k]; });
    if (row.url) row.url = normalizeUrl(row.url);
    if (row.image_url) row.image_url = normalizeUrl(row.image_url);
    if (row.summary === null) row.summary = '';
    return row;
};
export const saveWork = async (item) => (item.id
    ? unwrap(await supabase.from('portfolio_items').update(workRow(item)).eq('id', item.id).select().single())
    : unwrap(await supabase.from('portfolio_items').insert(workRow(item)).select().single()));
export const deleteWork = async (id) => unwrap(await supabase.from('portfolio_items').delete().eq('id', id));
export const setFeatured = async (id, featured) => unwrap(await supabase.from('portfolio_items').update({ featured }).eq('id', id).select().single());

// A picture for a piece of work, in the public idea-images bucket.
export const uploadWorkImage = async (file, userId) => {
    if (!file) return null;
    if (!/^image\//.test(file.type)) throw new Error('Pick a picture file.');
    if (file.size > 5 * 1024 * 1024) throw new Error('Pictures can be up to 5 MB.');
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `work/${userId}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('idea-images').upload(path, file, { upsert: false, contentType: file.type });
    if (error) throw new Error(clean(error.message));
    return supabase.storage.from('idea-images').getPublicUrl(path).data?.publicUrl || null;
};

// Proof: quick checks in the database first (GitHub sign-in, linked idea),
// then a page check by the verify-link function when that can help.
export const checkProof = async (target, id, { pageCheck = true } = {}) => {
    const quick = unwrap(await supabase.rpc('check_my_proof', { p_target: target, p_id: id }));
    if (quick?.status === 'proven' || !pageCheck || !quick?.needs_page_check) return { ...quick, ok: quick?.status === 'proven' };
    try {
        const { data, error } = await supabase.functions.invoke('verify-link', { body: { target, id } });
        if (error) {
            const status = error?.context?.status;
            if (status === 429) return { ...quick, ok: false, reason: 'rate_limited', detail: 'That\u2019s a lot of checks this hour. Try again a little later.' };
            if (status === 404 || /failed to send|not found|fetch/i.test(String(error.message))) {
                return { ...quick, ok: false, reason: 'checker_off', detail: 'Automatic page checks aren\u2019t switched on yet. Your link is saved and listed.' };
            }
            return { ...quick, ok: false, reason: 'error', detail: 'The check didn\u2019t finish. Try again in a minute.' };
        }
        return { ...quick, ...data };
    } catch {
        return { ...quick, ok: false, reason: 'checker_off', detail: 'Automatic page checks aren\u2019t switched on yet. Your link is saved and listed.' };
    }
};

// Connect a GitHub account to this World of Ideas account (proves GitHub links at once).
export const connectGithub = async (userId) => {
    if (typeof supabase.auth.linkIdentity !== 'function') throw new Error('GitHub linking isn\u2019t available here yet.');
    const { error } = await supabase.auth.linkIdentity({
        provider: 'github',
        options: { redirectTo: `${window.location.origin}/?profile=${encodeURIComponent(userId || '')}` },
    });
    if (error) {
        if (/manual linking|disabled/i.test(String(error.message))) {
            throw new Error('Connecting GitHub to an existing account isn\u2019t switched on yet. Signing in with GitHub works.');
        }
        throw new Error(clean(error.message));
    }
};

export const askConfirmation = async (itemId, memberId) => unwrap(await supabase.rpc('ask_work_confirmation', { p_item_id: itemId, p_member_id: memberId }));
export const answerConfirmation = async (itemId, confirm, note = null) => unwrap(await supabase.rpc('respond_work_confirmation', { p_item_id: itemId, p_confirm: confirm, p_note: note }));

export const setPinnedBadges = async (keys) => unwrap(await supabase.rpc('set_showcase_badges', { p_keys: keys }));
export const refreshMyBadges = async () => {
    const { data, error } = await supabase.rpc('refresh_my_badges');
    return error ? 0 : data;
};
export const giveBadge = async (userId, key, note) => unwrap(await supabase.rpc('admin_award_badge', { p_user_id: userId, p_key: key, p_note: note || null }));
export const removeBadge = async (userId, key) => unwrap(await supabase.rpc('admin_remove_badge', { p_user_id: userId, p_key: key }));
export const staffSetProof = async (target, id, proven, note) => unwrap(await supabase.rpc('staff_set_proof', { p_target: target, p_id: id, p_proven: proven, p_note: note || null }));
