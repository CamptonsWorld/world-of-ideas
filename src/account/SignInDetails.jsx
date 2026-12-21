// "Sign-in details" in Your data: see the email you sign in with, set or change
// a password, and change the email. A new email has to be confirmed from both
// inboxes, so that part shows only once sign-in emails work (email_links).
// A password can be set any time, also by people who joined with Google,
// GitHub or Discord, so they can log in with an email and password too.
import React, { useEffect, useState } from 'react';
import { KeyRound, Mail } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useFeature } from '../features';
import { Button } from '../redesign/ui';
import { emailProblem, passwordProblem } from './signInChecks';

const plain = (e) => {
    const m = String(e?.message || '');
    if (/reauthenticat|recent/i.test(m)) return 'For safety, log out and back in, then try again.';
    if (/same.*password|different from the old/i.test(m)) return 'That is your current password. Pick a new one.';
    if (/rate limit|too many/i.test(m)) return 'Too many tries. Please wait a few minutes.';
    if (/already.*registered|already been registered|exists/i.test(m)) return 'Another account already uses that email.';
    return m || 'Something went wrong. Please try again.';
};

const SignInDetails = () => {
    const emailLinks = useFeature('email_links');
    const [email, setEmail] = useState(null); // null while loading
    const [open, setOpen] = useState('');
    const [password, setPassword] = useState('');
    const [again, setAgain] = useState('');
    const [newEmail, setNewEmail] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [note, setNote] = useState('');

    useEffect(() => {
        let live = true;
        void supabase.auth.getUser().then(({ data }) => { if (live) setEmail(data?.user?.email || ''); }, () => { if (live) setEmail(''); });
        return () => { live = false; };
    }, []);

    const show = (which) => { setOpen(open === which ? '' : which); setError(''); setNote(''); };

    const savePassword = async (e) => {
        e.preventDefault();
        const problem = passwordProblem(password, again);
        if (problem) { setError(problem); return; }
        setBusy(true); setError('');
        const { error: err } = await supabase.auth.updateUser({ password });
        setBusy(false);
        if (err) { setError(plain(err)); return; }
        setPassword(''); setAgain(''); setOpen('');
        setNote('Password saved. Use it with your email next time you log in.');
    };

    const saveEmail = async (e) => {
        e.preventDefault();
        const problem = emailProblem(newEmail, email);
        if (problem) { setError(problem); return; }
        setBusy(true); setError('');
        const { error: err } = await supabase.auth.updateUser(
            { email: newEmail.trim() },
            { emailRedirectTo: `${window.location.origin}/` },
        );
        setBusy(false);
        if (err) { setError(plain(err)); return; }
        setOpen('');
        setNote(`Almost done. Open the links we sent to ${email || 'your current email'} and ${newEmail.trim()}. Your email changes once both are confirmed.`);
    };

    return (
        <section style={{ marginBottom: 20 }}>
            <h3 className="ds-h3">Sign-in details</h3>
            {email === null ? <p className="ds-small">Checking…</p> : email ? <p className="ds-small">You sign in as <strong>{email}</strong>.</p> : null}
            {error && <p role="alert" className="ds-chip is-brand">{error}</p>}
            {note && <p className="ds-small" role="status">{note}</p>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button onClick={() => show('password')} aria-expanded={open === 'password'}>
                    <KeyRound size={16} aria-hidden="true" /> Set a new password
                </Button>
                {emailLinks && (
                    <Button onClick={() => show('email')} aria-expanded={open === 'email'}>
                        <Mail size={16} aria-hidden="true" /> Change email
                    </Button>
                )}
            </div>

            {open === 'password' && (
                <form onSubmit={savePassword} style={{ marginTop: 12 }}>
                    <label className="ds-small" style={{ display: 'block', marginBottom: 8 }}>
                        New password
                        <input className="ds-input" type="password" autoComplete="new-password" minLength={6} value={password}
                            onChange={(e) => setPassword(e.target.value)} style={{ display: 'block', marginTop: 4 }} />
                    </label>
                    <label className="ds-small" style={{ display: 'block', marginBottom: 8 }}>
                        Type it again
                        <input className="ds-input" type="password" autoComplete="new-password" minLength={6} value={again}
                            onChange={(e) => setAgain(e.target.value)} style={{ display: 'block', marginTop: 4 }} />
                    </label>
                    <Button kind="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
                </form>
            )}

            {open === 'email' && emailLinks && (
                <form onSubmit={saveEmail} style={{ marginTop: 12 }}>
                    <label className="ds-small" style={{ display: 'block', marginBottom: 8 }}>
                        New email
                        <input className="ds-input" type="email" autoComplete="email" value={newEmail}
                            onChange={(e) => setNewEmail(e.target.value)} style={{ display: 'block', marginTop: 4 }} />
                    </label>
                    <p className="ds-small">We&apos;ll send a link to both addresses. Nothing changes until you open both.</p>
                    <Button kind="primary" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send the links'}</Button>
                </form>
            )}
        </section>
    );
};

export default SignInDetails;
