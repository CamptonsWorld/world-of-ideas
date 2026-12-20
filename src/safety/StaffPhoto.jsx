// A photo in the Safety Queue. Hidden until the moderator chooses to look,
// then blurred until they tap it, so nobody sees a bad photo by accident.
import React, { useState } from 'react';
import { supabase } from '../supabaseClient';

const StaffPhoto = ({ type, id }) => {
    const [state, setState] = useState({ step: 'idle' });
    const load = async () => {
        setState({ step: 'loading' });
        const { data, error } = await supabase.rpc('staff_photo_location', { p_type: type, p_id: String(id) });
        if (error || !data) { setState({ step: 'error', text: error?.message || 'This photo is no longer stored.' }); return; }
        if (data.purged) { setState({ step: 'error', text: 'This photo was deleted after its wait.' }); return; }
        let url = null;
        if (data.public) url = supabase.storage.from(data.bucket).getPublicUrl(data.path).data?.publicUrl;
        else {
            const signed = await supabase.storage.from(data.bucket).createSignedUrl(data.path, 600);
            url = signed.data?.signedUrl || null;
        }
        if (!url) { setState({ step: 'error', text: 'This photo could not be loaded. It may have been deleted.' }); return; }
        setState({ step: 'shown', url, blurred: true, info: data });
    };
    const box = { marginTop: '0.6rem', fontSize: '0.85rem' };
    if (state.step === 'idle' || state.step === 'loading') {
        return (
            <div style={box}>
                <button type="button" onClick={load} disabled={state.step === 'loading'}
                    style={{ padding: '0.35rem 0.8rem', borderRadius: '999px', border: '1px solid var(--color-border)', background: 'transparent', cursor: 'pointer', font: 'inherit' }}>
                    {state.step === 'loading' ? 'Loading…' : 'Look at the photo'}
                </button>
            </div>
        );
    }
    if (state.step === 'error') return <div style={{ ...box, color: 'var(--color-text-muted)' }}>{state.text}</div>;
    return (
        <div style={box}>
            <button type="button" onClick={() => setState((s) => ({ ...s, blurred: !s.blurred }))}
                aria-label={state.blurred ? 'Show the photo' : 'Blur the photo'}
                style={{ position: 'relative', padding: 0, border: 0, background: 'none', cursor: 'pointer', display: 'block', borderRadius: '10px', overflow: 'hidden' }}>
                <img src={state.url} alt="Photo under review" style={{ display: 'block', maxWidth: '280px', maxHeight: '280px', filter: state.blurred ? 'blur(24px)' : 'none' }} />
                {state.blurred && <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', background: 'rgba(0,0,0,0.35)', fontWeight: 600 }}>Tap to show</span>}
            </button>
            {state.info?.checked_by && (
                <div style={{ marginTop: '0.3rem', color: 'var(--color-text-muted)' }}>
                    {state.info.checked_by === 'fingerprint' ? 'Matched a photo moderators removed before.' : `Checked by ${state.info.checked_by}${state.info.reason ? `: ${state.info.reason}` : ''}`}
                </div>
            )}
        </div>
    );
};

export default StaffPhoto;
