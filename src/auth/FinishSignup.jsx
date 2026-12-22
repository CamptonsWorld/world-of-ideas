import React, { useEffect, useRef, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { supabase } from '../supabaseClient';
import { changeHandle, checkHandle, handleFormatProblem } from '../context/identityApi';
import {
    clearPendingSignup, declineUnderage, getMyAgeBand, readPendingSignup, setMyAgeBand, takeAuthErrorFromUrl,
} from './providers';
import './auth.css';

// "Finish setting up": shown to a signed-in member whose account has no age
// band yet, which is every Google / Apple / GitHub / Discord / X sign-up (the
// provider can't tell us). It asks the same things the sign-up form does:
// age range, display name, and @handle (checked live against the same
// database rules). Under 13 removes the brand-new account.
// It also shows a provider's error when sign-in comes back with one.
const FinishSignup = () => {
    const { user, logout, getProfileFresh } = useAppContext();
    const [open, setOpen] = useState(false);
    const [notice, setNotice] = useState(() => takeAuthErrorFromUrl());
    const [ageBand, setAgeBand] = useState('');
    const [name, setName] = useState('');
    const [handle, setHandle] = useState('');
    const [handleStatus, setHandleStatus] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const checkedFor = useRef(null);
    const seq = useRef(0);

    const userId = user?.id || null;
    const currentName = user?.display_name || user?.displayName || user?.username || '';
    const currentHandle = user?.handle || '';

    useEffect(() => {
        if (!userId || checkedFor.current === userId) return undefined;
        let alive = true;
        checkedFor.current = userId;
        getMyAgeBand(userId).then(({ band, ok }) => {
            if (!alive || !ok) return;
            if (band) { clearPendingSignup(); return; }
            const pending = readPendingSignup();
            setAgeBand(pending?.ageBand && pending.ageBand !== 'under13' ? pending.ageBand : '');
            setOpen(true);
        });
        return () => { alive = false; };
    }, [userId]);

    useEffect(() => { if (!userId) { checkedFor.current = null; setOpen(false); } }, [userId]);

    // Fill the boxes once the profile has loaded (the handle comes from the database).
    useEffect(() => {
        if (!open) return;
        setName((v) => v || (/^user_[0-9a-f]{8}$/i.test(currentName) ? '' : currentName));
        setHandle((v) => v || currentHandle);
    }, [open, currentName, currentHandle]);

    const normalized = handle.trim().toLowerCase().replace(/^@/, '');
    const handleChanged = normalized !== currentHandle;

    useEffect(() => {
        if (!open || !handleChanged) { setHandleStatus(null); return undefined; }
        const local = handleFormatProblem(normalized);
        if (local) { setHandleStatus({ ok: false, message: local, suggestions: [] }); return undefined; }
        const mine = ++seq.current;
        setHandleStatus({ checking: true });
        const t = setTimeout(async () => {
            const result = await checkHandle(normalized);
            if (mine === seq.current) setHandleStatus(result);
        }, 350);
        return () => clearTimeout(t);
    }, [open, normalized, handleChanged]);

    const signOut = async () => {
        setOpen(false);
        clearPendingSignup();
        await logout?.();
    };

    const save = async (e) => {
        e.preventDefault();
        if (saving) return;
        setError('');
        if (!ageBand) { setError('Tell us your age range.'); return; }
        if (ageBand === 'under13') {
            setSaving(true);
            await declineUnderage();
            clearPendingSignup();
            setOpen(false);
            setSaving(false);
            await logout?.();
            setNotice('World of Ideas is for people 13 and older, so we didn\'t keep your account. Come back when you can!');
            return;
        }
        const cleanName = name.trim();
        if (!cleanName) { setError('Pick a display name.'); return; }
        if (cleanName.includes('@')) { setError('Display names can\'t contain "@".'); return; }
        if (handleChanged && !handleStatus?.ok) { setError(handleStatus?.message || 'Pick an available handle.'); return; }

        setSaving(true);
        try {
            const band = await setMyAgeBand(ageBand);
            if (!band.success) { setError(band.reason); return; }
            if (cleanName !== currentName) {
                const { error: nameError } = await supabase.from('profiles')
                    .update({ display_name: cleanName, username: cleanName }).eq('id', userId);
                if (nameError) { setError(nameError.message); return; }
            }
            if (handleChanged) {
                const result = await changeHandle(normalized);
                if (!result.success) { setError(result.reason); return; }
            }
            await getProfileFresh?.(userId);
            clearPendingSignup();
            setOpen(false);
            // Pages waiting on the age range can go on (PlansContext, src/join/JoinFollowUp.jsx).
            window.dispatchEvent(new CustomEvent('woi-age-band', { detail: band.band }));
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {notice && (
                <div className="woi-auth-notice" role="alert">
                    <span>{notice}</span>
                    <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">✕</button>
                </div>
            )}
            {open && user && (
                <div className="woi-auth-scrim">
                    <form className="woi-auth" role="dialog" aria-modal="true" aria-labelledby="woi-finish-title" onSubmit={save}>
                        <h2 id="woi-finish-title" className="woi-auth-title">Finish setting up</h2>
                        <p className="woi-auth-sub">Two quick things and you're in.</p>

                        <div className="woi-auth-field">
                            <label htmlFor="finish-age">How old are you?</label>
                            <select id="finish-age" value={ageBand} onChange={(e) => setAgeBand(e.target.value)}>
                                <option value="">Choose one</option>
                                <option value="18+">18 or older</option>
                                <option value="13-17">13 to 17</option>
                                <option value="under13">Under 13</option>
                            </select>
                            <span className="woi-auth-hint">We only keep the range, never your birthday. You can't change it later yourself.</span>
                        </div>

                        <div className="woi-auth-field">
                            <label htmlFor="finish-name">Display name</label>
                            <input id="finish-name" value={name} maxLength={50} autoComplete="nickname"
                                onChange={(e) => setName(e.target.value)} placeholder="How others will see you" />
                        </div>

                        <div className="woi-auth-field">
                            <label htmlFor="finish-handle">Handle</label>
                            <div className="woi-auth-handle">
                                <span aria-hidden="true">@</span>
                                <input id="finish-handle" value={handle} maxLength={31} autoComplete="username"
                                    onChange={(e) => setHandle(e.target.value.replace(/\s/g, '_'))} placeholder="your_handle"
                                    aria-describedby="finish-handle-status" />
                            </div>
                            <div id="finish-handle-status" aria-live="polite">
                                {handleStatus?.checking && <span className="woi-auth-hint">Checking…</span>}
                                {handleStatus?.ok && <span className="woi-auth-ok">@{normalized} is available.</span>}
                                {handleStatus && !handleStatus.checking && !handleStatus.ok && (
                                    <span className="woi-auth-hint is-bad">
                                        {handleStatus.message}
                                        {handleStatus.suggestions?.length > 0 && (
                                            <span className="woi-auth-suggest">
                                                {handleStatus.suggestions.map((s) => (
                                                    <button key={s} type="button" onClick={() => setHandle(s)}>@{s}</button>
                                                ))}
                                            </span>
                                        )}
                                    </span>
                                )}
                                {!handleStatus && <span className="woi-auth-hint">Your unique name here. You can change it once every 14 days.</span>}
                            </div>
                        </div>

                        {error && <div className="woi-auth-error" role="alert">{error}</div>}

                        <button type="submit" className="woi-auth-submit" disabled={saving}>{saving ? 'Saving…' : 'Save and continue'}</button>
                        <button type="button" className="woi-auth-link" onClick={signOut} disabled={saving}>Sign out instead</button>
                    </form>
                </div>
            )}
        </>
    );
};

export default FinishSignup;
