// Handles, verification and impersonation reports. Every rule lives in the
// database (supabase/migrations/20261219140000_identity_safety.sql); these are
// thin wrappers that turn its answers into { success, reason, ... }.
import { supabase } from '../supabaseClient';

const fail = (error, fallback) => ({ success: false, reason: error?.message || fallback });

// Quick client-side format check, so the box can answer before the network does.
export function handleFormatProblem(raw) {
    const h = String(raw || '').trim().toLowerCase();
    if (!h) return 'Pick a handle.';
    if (h.length < 3) return 'Handles need at least 3 characters.';
    if (h.length > 30) return 'Handles can be at most 30 characters.';
    if (!/^[a-z0-9_]+$/.test(h)) return 'Handles can only use letters, numbers and underscores.';
    if (/^_|_$/.test(h)) return 'Handles can\'t start or end with an underscore.';
    if (/__/.test(h)) return 'Handles can\'t have two underscores in a row.';
    if (/^[0-9_]+$/.test(h)) return 'Handles need at least one letter.';
    return null;
}

export async function checkHandle(handle) {
    const { data, error } = await supabase.rpc('check_handle', { p_handle: handle });
    if (error) return { ok: false, message: error.message, suggestions: [] };
    return data || { ok: false, message: 'Could not check that handle.', suggestions: [] };
}

export async function changeHandle(handle) {
    const { data, error } = await supabase.rpc('change_handle', { p_handle: handle });
    if (error) return fail(error, 'Could not change your handle.');
    return { success: true, profile: data };
}

export async function requestVerification({ kind, claimedName, evidence, requestedHandle, message, contactEmail }) {
    const { data, error } = await supabase.rpc('request_verification', {
        p_kind: kind,
        p_claimed_name: claimedName,
        p_evidence: (evidence || []).filter((e) => e && String(e.url || '').trim()),
        p_requested_handle: requestedHandle || null,
        p_message: message || null,
        p_contact_email: contactEmail || null
    });
    if (error) return fail(error, 'Could not send your request.');
    return { success: true, request: data };
}

export async function withdrawVerification(requestId) {
    const { error } = await supabase.rpc('withdraw_verification', { p_request_id: requestId });
    return error ? fail(error, 'Could not withdraw the request.') : { success: true };
}

export async function getMyVerificationRequests(userId) {
    if (!userId) return [];
    const { data, error } = await supabase
        .from('identity_verifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(10);
    return error ? [] : (data || []);
}

export async function reportImpersonation({ targetUserId, who, impersonatedName, details, evidenceUrl }) {
    const { data, error } = await supabase.rpc('report_impersonation', {
        p_target_user_id: targetUserId,
        p_who: who,
        p_impersonated_name: impersonatedName,
        p_details: details || null,
        p_evidence_url: evidenceUrl || null
    });
    if (error) return fail(error, 'Could not send the report.');
    return { success: true, reportId: data };
}

// ---- staff ----------------------------------------------------------------

export async function getVerificationQueue(status = 'pending') {
    const { data, error } = await supabase
        .from('identity_verifications')
        .select('*, applicant:profiles!identity_verifications_user_id_fkey(id, display_name, handle, avatar_url, created_at, followers_count, is_verified)')
        .eq('status', status)
        .order('created_at', { ascending: true })
        .limit(100);
    return error ? fail(error, 'Could not load requests.') : { success: true, rows: data || [] };
}

export async function reviewVerification(requestId, approve, notes, verifiedType) {
    const { error } = await supabase.rpc('review_verification', {
        p_request_id: requestId,
        p_approve: approve,
        p_notes: notes || null,
        p_verified_type: verifiedType || null,
        p_assign_handle: true
    });
    return error ? fail(error, 'Could not save the review.') : { success: true };
}

export async function revokeVerification(userId, reason) {
    const { error } = await supabase.rpc('revoke_verification', { p_user_id: userId, p_reason: reason || null });
    return error ? fail(error, 'Could not remove the badge.') : { success: true };
}

export async function getImpersonationReports() {
    const { data, error } = await supabase
        .from('reports')
        .select('*, reporter:profiles!reports_reporter_id_fkey(id, display_name, handle, is_verified)')
        .eq('reason', 'impersonation')
        .eq('status', 'open')
        .order('created_at', { ascending: true })
        .limit(200);
    if (error) return fail(error, 'Could not load reports.');
    const targetIds = [...new Set((data || []).map((r) => r.target_id))];
    let targets = new Map();
    if (targetIds.length) {
        const { data: profs } = await supabase
            .from('profiles')
            .select('id, display_name, handle, avatar_url, identity_status, is_verified, created_at')
            .in('id', targetIds);
        targets = new Map((profs || []).map((p) => [p.id, p]));
    }
    return { success: true, rows: (data || []).map((r) => ({ ...r, target: targets.get(r.target_id) || null })) };
}

export async function resolveImpersonation(reportId, action, notes) {
    const { error } = await supabase.rpc('resolve_impersonation', { p_report_id: reportId, p_action: action, p_notes: notes || null });
    return error ? fail(error, 'Could not resolve the report.') : { success: true };
}

export async function adminSetHandle(userId, handle) {
    const { error } = await supabase.rpc('admin_set_handle', { p_user_id: userId, p_handle: handle });
    return error ? fail(error, 'Could not set the handle.') : { success: true };
}

export async function searchProtectedNames(query) {
    let req = supabase.from('protected_names').select('key, label, category, policy, match, claimed_by').order('label').limit(50);
    const q = String(query || '').trim();
    if (q) req = req.ilike('label', `%${q.replace(/[%_]/g, '')}%`);
    const { data, error } = await req;
    return error ? fail(error, 'Could not search the list.') : { success: true, rows: data || [] };
}

export async function addProtectedName(label, category) {
    const { error } = await supabase.rpc('add_protected_name', { p_label: label, p_category: category });
    return error ? fail(error, 'Could not add the name.') : { success: true };
}

export async function removeProtectedName(label) {
    const { error } = await supabase.rpc('remove_protected_name', { p_label: label });
    return error ? fail(error, 'Could not remove the name.') : { success: true };
}
