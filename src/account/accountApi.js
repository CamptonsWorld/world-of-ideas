// "Your data": download everything the site holds for you, or delete your account.
// Rules live in supabase/migrations/20261231925000_account_delete_export.sql and
// supabase/functions/delete-account.
import { supabase } from '../supabaseClient';

const clean = (error) => String(error?.message || 'Something went wrong. Please try again.').replace(/^./, (c) => c.toUpperCase());

export const exportMyData = async () => {
    const { data, error } = await supabase.rpc('export_my_data');
    if (error) return { success: false, reason: clean(error) };
    return { success: true, data };
};

export const deletionPreview = async () => {
    const { data, error } = await supabase.rpc('account_deletion_preview');
    if (error) return { success: false, reason: clean(error) };
    return { success: true, data };
};

export const deleteMyAccount = async ({ keepPosts }) => {
    const { data, error } = await supabase.functions.invoke('delete-account', { body: { confirm: 'DELETE', keep_posts: !!keepPosts } });
    if (error) {
        let reason = 'Your account could not be deleted. Nothing was changed. Please try again.';
        let reauth = false;
        try {
            const detail = await error.context?.json?.();
            if (detail?.error) reason = detail.error;
            reauth = !!detail?.reauth;
        } catch { /* keep the plain message */ }
        return { success: false, reason, reauth };
    }
    if (data?.error) return { success: false, reason: data.error };
    await supabase.auth.signOut().catch(() => {});
    return { success: true };
};

// Saves JSON as a file without sending it anywhere.
export const downloadJson = (data, name) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};
