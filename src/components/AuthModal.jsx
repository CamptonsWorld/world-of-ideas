import React, { useEffect, useRef, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import TurnstileWidget, { isCaptchaEnabled } from './TurnstileWidget';
import { signupsPaused } from '../SiteNotice';
import ProviderIcon from '../auth/ProviderIcon';
import {
    PROVIDERS, loadAuthOptions, rememberPendingSignup, sendEmailLink, startProviderSignIn,
} from '../auth/providers';
import '../auth/auth.css';

const REMEMBER_ME_KEY = 'woi_remember_me';
const EPHEMERAL_SESSION_KEY = 'woi_ephemeral_session_v1';

const withTimeout = (promise, timeoutMs = 20000) => {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`Request timed out after ${timeoutMs / 1000}s`)), timeoutMs);
        })
    ]).finally(() => clearTimeout(timer));
};

const UNDER_13 = 'World of Ideas is for people 13 and older. Thanks for your interest, and come back when you can!';

// Sign in or sign up: Google, Apple, GitHub, Discord, X, an email link, or a password.
// Every way in goes through the same checks: the bot check (Turnstile), the
// age question on sign-up, and the paused-sign-ups switch. Social sign-ups
// finish with the "Finish setting up" step (src/auth/FinishSignup.jsx).
const AuthModal = ({ onClose, initialMode = 'login' }) => {
    const { login, register, user } = useAppContext();
    const [mode, setMode] = useState(initialMode === 'signup' ? 'signup' : 'login');
    const [method, setMethod] = useState('link'); // 'link' | 'password'
    const [form, setForm] = useState({ displayName: '', email: '', password: '', ageBand: '', rememberMe: true });
    const [error, setError] = useState('');
    const [sentTo, setSentTo] = useState('');
    const [busy, setBusy] = useState(null); // null | 'email' | provider id
    const [options, setOptions] = useState({ providers: null, email: true });
    const [captchaToken, setCaptchaToken] = useState(null);
    const captchaRef = useRef(null);
    const captchaRequired = isCaptchaEnabled();
    const signup = mode === 'signup';
    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    useEffect(() => {
        let alive = true;
        loadAuthOptions().then((o) => { if (alive) setOptions(o); });
        return () => { alive = false; };
    }, []);

    useEffect(() => {
        // Close once a real signed-in user arrives.
        if (user && user.id) onClose();
    }, [user, onClose]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const switchMode = (next) => { setMode(next); setError(''); setSentTo(''); };

    // Checks every sign-up method shares. Returns an error message or null.
    const preflight = async () => {
        if (captchaRequired && !captchaToken) return 'Checking you are human… give it a second, then try again.';
        if (!signup) return null;
        if (form.ageBand === 'under13') return UNDER_13;
        if (!form.ageBand) return 'First, tell us your age range.';
        if (await signupsPaused()) return 'New sign-ups are paused for a short while. Please try again soon.';
        return null;
    };

    const rememberChoice = (persistent) => {
        try {
            localStorage.setItem(REMEMBER_ME_KEY, persistent ? '1' : '0');
            if (persistent) sessionStorage.removeItem(EPHEMERAL_SESSION_KEY);
            else sessionStorage.setItem(EPHEMERAL_SESSION_KEY, '1');
        } catch { /* private mode */ }
    };

    const resetCaptcha = () => { if (captchaRequired) captchaRef.current?.reset(); };

    const continueWith = async (provider) => {
        if (busy) return;
        setError('');
        const problem = await preflight();
        if (problem) { setError(problem); return; }
        setBusy(provider);
        rememberChoice(signup ? true : form.rememberMe);
        if (signup) rememberPendingSignup(form.ageBand);
        const result = await startProviderSignIn(provider);
        // On success the browser is already on its way to the provider.
        if (!result.success) {
            setBusy(null);
            setError(result.reason || 'Could not start sign-in.');
            resetCaptcha();
        }
    };

    const submitEmail = async (e) => {
        e.preventDefault();
        if (busy) return;
        setError('');
        const problem = await preflight();
        if (problem) { setError(problem); return; }
        if (signup) {
            const name = form.displayName.trim();
            if (!name) { setError('Pick a display name.'); return; }
            if (name.includes('@')) { setError('Display names can\'t contain "@".'); return; }
        }
        setBusy('email');
        try {
            if (method === 'link') {
                rememberChoice(signup ? true : form.rememberMe);
                const result = await withTimeout(sendEmailLink({
                    email: form.email.trim(),
                    createUser: signup,
                    displayName: form.displayName.trim(),
                    ageBand: form.ageBand,
                    captchaToken,
                }));
                if (result.success) setSentTo(form.email.trim());
                else setError(result.reason);
            } else if (!signup) {
                const result = await withTimeout(login(form.email, form.password, { rememberMe: form.rememberMe, captchaToken }));
                if (result.success) onClose();
                else setError(result.reason || 'Login failed');
            } else {
                const result = await withTimeout(register({
                    email: form.email,
                    password: form.password,
                    displayName: form.displayName,
                    captchaToken,
                    ageBand: form.ageBand,
                }));
                if (result.success) onClose();
                else if (result.needsEmailConfirmation) setSentTo(form.email.trim());
                else {
                    const reason = result.reason || 'Registration failed';
                    if (/already_exists|already registered|already exists/i.test(reason)) {
                        setError('That email already has an account. Log in instead.');
                        setMode('login');
                    } else setError(reason);
                }
            }
        } catch (err) {
            setError(err.message || 'Something went wrong. Please try again.');
        } finally {
            // A Turnstile token is single-use, so fetch a fresh one for the next try.
            resetCaptcha();
            setBusy(null);
        }
    };

    const providers = options.providers === null ? null : PROVIDERS.filter((p) => options.providers.includes(p.id));
    const showEmail = options.email !== false;

    return (
        <div className="woi-auth-scrim" onClick={onClose}>
            <div className="woi-auth" role="dialog" aria-modal="true" aria-labelledby="woi-auth-title" onClick={(e) => e.stopPropagation()}>
                <button type="button" className="woi-auth-close" onClick={onClose} aria-label="Close">✕</button>
                <h2 id="woi-auth-title" className="woi-auth-title">{signup ? 'Join World of Ideas' : 'Welcome back'}</h2>
                <p className="woi-auth-sub">
                    {signup ? 'Share ideas, find people to build them with, and make them real.' : 'Log in to vote, comment and build with others.'}
                </p>

                <div className="woi-auth-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={!signup} className={!signup ? 'is-on' : ''} onClick={() => switchMode('login')}>Log in</button>
                    <button type="button" role="tab" aria-selected={signup} className={signup ? 'is-on' : ''} onClick={() => switchMode('signup')}>Sign up</button>
                </div>

                {sentTo ? (
                    <div className="woi-auth-sent" role="status">
                        <div className="woi-auth-sent-icon" aria-hidden="true">✉️</div>
                        <h3>Check your email</h3>
                        <p>We sent a link to <strong>{sentTo}</strong>. Open it on this device to {signup ? 'finish signing up' : 'log in'}.</p>
                        <p className="woi-auth-hint">No email after a minute? Check spam, or try again.</p>
                        <button type="button" className="woi-auth-link" onClick={() => setSentTo('')}>Use a different email</button>
                    </div>
                ) : (
                    <>
                        {signup && (
                            <div className="woi-auth-field">
                                <label htmlFor="auth-age-band">How old are you?</label>
                                <select id="auth-age-band" value={form.ageBand} onChange={(e) => { set({ ageBand: e.target.value }); setError(''); }}>
                                    <option value="">Choose one</option>
                                    <option value="18+">18 or older</option>
                                    <option value="13-17">13 to 17</option>
                                    <option value="under13">Under 13</option>
                                </select>
                                <span className="woi-auth-hint">We only keep the range, never your birthday. In-person tasks are for adults.</span>
                            </div>
                        )}

                        {providers === null && <div className="woi-auth-providers is-loading" aria-hidden="true"><span /><span /></div>}
                        {providers && providers.length > 0 && (
                            <div className="woi-auth-providers">
                                {providers.map((p) => (
                                    <button
                                        key={p.id}
                                        type="button"
                                        className={`woi-auth-provider is-${p.id}`}
                                        onClick={() => continueWith(p.id)}
                                        disabled={!!busy}
                                    >
                                        <ProviderIcon id={p.id} />
                                        <span>{busy === p.id ? 'Opening…' : `Continue with ${p.label}`}</span>
                                    </button>
                                ))}
                            </div>
                        )}

                        {showEmail && (
                            <>
                                {providers && providers.length > 0 && <div className="woi-auth-or"><span>or use your email</span></div>}
                                <form onSubmit={submitEmail} className="woi-auth-form">
                                    {signup && (
                                        <div className="woi-auth-field">
                                            <label htmlFor="auth-name">Display name</label>
                                            <input id="auth-name" type="text" autoComplete="nickname" value={form.displayName}
                                                onChange={(e) => set({ displayName: e.target.value })} placeholder="How others will see you" maxLength={50} />
                                        </div>
                                    )}
                                    <div className="woi-auth-field">
                                        <label htmlFor="auth-email">Email</label>
                                        <input id="auth-email" type="email" required autoComplete="email" value={form.email}
                                            onChange={(e) => set({ email: e.target.value })} placeholder="you@example.com" />
                                    </div>
                                    {method === 'password' && (
                                        <div className="woi-auth-field">
                                            <label htmlFor="auth-password">Password</label>
                                            <input id="auth-password" type="password" required minLength={6}
                                                autoComplete={signup ? 'new-password' : 'current-password'} value={form.password}
                                                onChange={(e) => set({ password: e.target.value })} placeholder="At least 6 characters" />
                                        </div>
                                    )}
                                    {!signup && (
                                        <label className="woi-auth-check">
                                            <input type="checkbox" checked={!!form.rememberMe} onChange={(e) => set({ rememberMe: e.target.checked })} />
                                            Stay logged in
                                        </label>
                                    )}

                                    <TurnstileWidget key={mode} ref={captchaRef} action={mode} onToken={setCaptchaToken} onError={setError} />

                                    {error && <div className="woi-auth-error" role="alert">{error}</div>}

                                    <button type="submit" className="woi-auth-submit" disabled={!!busy}>
                                        {busy === 'email' ? 'Please wait…'
                                            : method === 'link' ? (signup ? 'Email me a sign-up link' : 'Email me a login link')
                                                : (signup ? 'Create account' : 'Log in')}
                                    </button>
                                    <button type="button" className="woi-auth-link" onClick={() => { setMethod(method === 'link' ? 'password' : 'link'); setError(''); }}>
                                        {method === 'link' ? 'Use a password instead' : 'Email me a link instead'}
                                    </button>
                                </form>
                            </>
                        )}
                        {!showEmail && error && <div className="woi-auth-error" role="alert">{error}</div>}
                        {!showEmail && <TurnstileWidget key={mode} ref={captchaRef} action={mode} onToken={setCaptchaToken} onError={setError} />}
                    </>
                )}

                <p className="woi-auth-foot">
                    {signup ? 'Already have an account? ' : 'New here? '}
                    <button type="button" className="woi-auth-link" onClick={() => switchMode(signup ? 'login' : 'signup')}>
                        {signup ? 'Log in' : 'Create an account'}
                    </button>
                </p>
            </div>
        </div>
    );
};

export default AuthModal;
