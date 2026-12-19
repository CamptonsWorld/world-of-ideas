import React, { useEffect, useRef, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { changeHandle, checkHandle, handleFormatProblem } from '../../context/identityApi';
import IdentityModal, { errorBox, fieldStyle, hintStyle, okBox, primaryButton, secondaryButton } from './IdentityModal';

// Pick or change your @handle, with a live check against the database rules
// (taken, lookalike, protected name, profanity).
const HandleEditor = ({ onClose }) => {
    const { user, getProfileFresh } = useAppContext();
    const [value, setValue] = useState(user?.handle || '');
    const [status, setStatus] = useState(null); // { ok, message, suggestions }
    const [checking, setChecking] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const seq = useRef(0);

    const normalized = value.trim().toLowerCase().replace(/^@/, '');
    const unchanged = normalized === (user?.handle || '');

    useEffect(() => {
        setError('');
        if (unchanged) { setStatus(null); return undefined; }
        const local = handleFormatProblem(normalized);
        if (local) { setStatus({ ok: false, message: local, suggestions: [] }); return undefined; }
        const mine = ++seq.current;
        setChecking(true);
        const t = setTimeout(async () => {
            const result = await checkHandle(normalized);
            if (mine === seq.current) { setStatus(result); setChecking(false); }
        }, 350);
        return () => clearTimeout(t);
    }, [normalized, unchanged]);

    const save = async () => {
        if (!status?.ok || saving) return;
        setSaving(true);
        const result = await changeHandle(normalized);
        setSaving(false);
        if (!result.success) { setError(result.reason); return; }
        await getProfileFresh?.(user.id);
        onClose?.();
    };

    return (
        <IdentityModal title="Your @handle" onClose={onClose}>
            <p style={{ ...hintStyle, marginTop: 0 }}>
                Your handle is your unique name on World of Ideas. Your display name can be anything, but no two handles can look alike.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ fontWeight: 800, fontSize: '1.2rem', color: 'var(--color-text-muted)' }}>@</span>
                <input
                    autoFocus
                    name="handle"
                    value={value}
                    maxLength={31}
                    onChange={(e) => setValue(e.target.value.replace(/\s/g, '_'))}
                    onKeyDown={(e) => { if (e.key === 'Enter') save(); }}
                    style={{ ...fieldStyle, fontSize: '1.1rem', fontWeight: 700 }}
                    placeholder="your_handle"
                    aria-describedby="handle-status"
                />
            </div>
            <div id="handle-status" aria-live="polite">
                {checking && <div style={{ ...hintStyle, marginTop: '0.6rem' }}>Checking…</div>}
                {!checking && status?.ok && <div style={okBox}>@{normalized} is available.</div>}
                {!checking && status && !status.ok && (
                    <div style={errorBox}>
                        {status.message}
                        {status.suggestions?.length > 0 && (
                            <div style={{ marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                                {status.suggestions.map((s) => (
                                    <button key={s} type="button" onClick={() => setValue(s)} style={{ ...secondaryButton, padding: '0.3rem 0.6rem', fontSize: '0.8rem' }}>@{s}</button>
                                ))}
                            </div>
                        )}
                    </div>
                )}
                {error && <div style={errorBox}>{error}</div>}
            </div>
            <p style={{ ...hintStyle, marginTop: '0.9rem' }}>
                You can change your handle once every 14 days. Your old one is held for you for 30 days so nobody can grab it.
                Single first names, well-known people, brands and official names are protected. If one of them is you, ask to get verified instead.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '1rem' }}>
                <button type="button" onClick={onClose} style={secondaryButton}>Cancel</button>
                <button type="button" onClick={save} disabled={!status?.ok || saving} style={{ ...primaryButton, opacity: status?.ok && !saving ? 1 : 0.5 }}>
                    {saving ? 'Saving…' : 'Save handle'}
                </button>
            </div>
        </IdentityModal>
    );
};

export default HandleEditor;
