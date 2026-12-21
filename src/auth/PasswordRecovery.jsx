import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import './auth.css';

// "Set a new password": the link from a "Forgot password?" email signs the
// person in and lands here (Supabase sends #...type=recovery and fires
// PASSWORD_RECOVERY). They choose a new password and carry on, signed in.
//
// The address is read as this file loads, before the Supabase client clears
// it, so the sheet still opens if the event fired before React was listening.
const RECOVERY_LINK = typeof window !== 'undefined' && /(^|[#&])type=recovery(&|$)/.test(window.location.hash || '');

const PasswordRecovery = () => {
    const [open, setOpen] = useState(RECOVERY_LINK);
    const [password, setPassword] = useState('');
    const [again, setAgain] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);

    useEffect(() => {
        const { data } = supabase.auth.onAuthStateChange((event) => {
            if (event === 'PASSWORD_RECOVERY') { setOpen(true); setDone(false); }
        });
        return () => data?.subscription?.unsubscribe();
    }, []);

    if (!open) return null;

    const save = async (e) => {
        e.preventDefault();
        if (saving) return;
        setError('');
        if (password.length < 6) { setError('Passwords need at least 6 characters.'); return; }
        if (password !== again) { setError('The two passwords don’t match.'); return; }
        setSaving(true);
        try {
            const { error: err } = await supabase.auth.updateUser({ password });
            if (err) {
                const msg = String(err.message || '');
                if (/session|jwt|expired|missing/i.test(msg)) setError('This reset link has expired. Ask for a new one from the log in sheet.');
                else if (/different from the old|same/i.test(msg)) setError('Pick a password you haven’t used here before.');
                else setError(msg || 'Could not save the new password.');
                return;
            }
            setDone(true);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="woi-auth-scrim">
            <form className="woi-auth" role="dialog" aria-modal="true" aria-labelledby="woi-reset-title" onSubmit={save}>
                {done ? (
                    <>
                        <h2 id="woi-reset-title" className="woi-auth-title">Password changed</h2>
                        <p className="woi-auth-sub">You’re logged in. Use the new password next time.</p>
                        <button type="button" className="woi-auth-submit" onClick={() => setOpen(false)}>Continue</button>
                    </>
                ) : (
                    <>
                        <h2 id="woi-reset-title" className="woi-auth-title">Set a new password</h2>
                        <p className="woi-auth-sub">Choose a password with at least 6 characters.</p>
                        <input aria-label="New password" className="woi-auth-input" type="password" autoComplete="new-password"
                            value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password" minLength={6} required />
                        <input aria-label="New password again" className="woi-auth-input" type="password" autoComplete="new-password"
                            value={again} onChange={(e) => setAgain(e.target.value)} placeholder="Type it again" minLength={6} required />
                        {error && <div className="woi-auth-error" role="alert">{error}</div>}
                        <button type="submit" className="woi-auth-submit" disabled={saving}>{saving ? 'Saving…' : 'Save new password'}</button>
                        <button type="button" className="woi-auth-link" onClick={() => setOpen(false)} disabled={saving}>Not now</button>
                    </>
                )}
            </form>
        </div>
    );
};

export default PasswordRecovery;
