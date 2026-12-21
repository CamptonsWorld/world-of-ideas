import React, { useEffect, useRef, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import TurnstileWidget, { isCaptchaEnabled } from './TurnstileWidget';
import { signupsPaused } from '../SiteNotice';
import ProviderIcon from '../auth/ProviderIcon';
import {
    PROVIDERS, loadAuthOptions, rememberPendingSignup, sendEmailLink, sendPasswordReset, startProviderSignIn,
} from '../auth/providers';
import { clearJoinPrompt, peekJoinPrompt, returnUrl } from '../auth/joinPrompt';
import { useFeature } from '../features';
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

const AGE_CHOICES = [
    { value: '18+', label: '18 or older' },
    { value: '13-17', label: '13 to 17' },
    { value: 'under13', label: 'Under 13' },
];

// Supabase reports a failed bot check as "captcha protection: request disallowed (...)".
const friendly = (msg) => (/captcha/i.test(String(msg || ''))
    ? 'The bot check didn’t go through. Please try again in a moment.'
    : msg);

const UNDER_13 = 'World of Ideas is for people 13 and older. Thanks for your interest, and come back when you can!';

// Sign in or sign up: Google, Apple, GitHub, Discord, X, an email link, or a password.
// Every way in goes through the same checks: the bot check (Turnstile), the
// age question on sign-up, and the paused-sign-ups switch. Social sign-ups
// finish with the "Finish setting up" step (src/auth/FinishSignup.jsx).
//
// Email links and "Forgot password?" need Supabase to send email to anyone,
// which takes custom SMTP (Resend). Until the email_links switch is on, the
// sheet uses a password and hides both.
//
// When a visitor tapped something that needs an account, askToJoin() in
// src/auth/joinPrompt.js says why, and every way in brings them back to the
// same page and item.
const AuthModal = ({ onClose, initialMode = 'login' }) => {
    const { login, register, user } = useAppContext();
    const emailLinks = useFeature('email_links');
    const [why] = useState(peekJoinPrompt); // { reason, extra } or null
    const [mode, setMode] = useState(initialMode === 'signup' ? 'signup' : 'login'); // 'signup' | 'login' | 'reset'
    const [methodChoice, setMethodChoice] = useState(null); // 'link' | 'password', null = the default
    const method = emailLinks ? (methodChoice || 'link') : 'password';
    const [needsTick, setNeedsTick] = useState(false);
    const [form, setForm] = useState({ displayName: '', email: '', password: '', ageBand: '', rememberMe: true });
    const [error, setError] = useState('');
    const [sentTo, setSentTo] = useState('');
    const [busy, setBusy] = useState(null); // null | 'email' | provider id
    const [options, setOptions] = useState({ providers: null, email: true });
    const [captchaToken, setCaptchaToken] = useState(null);
    const captchaRef = useRef(null);
    const captchaRequired = isCaptchaEnabled();
    const signup = mode === 'signup';
    const reset = mode === 'reset';
    const backTo = () => returnUrl((why && why.extra) || {});

    // The reason belongs to this sheet only.
    useEffect(() => () => clearJoinPrompt(), []);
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
    // Google/GitHub/Discord sign-in is not captcha-checked by Supabase, so only
    // the email form waits for the bot check.
    const preflight = async ({ needsCaptcha = false } = {}) => {
        if (needsCaptcha && captchaRequired && !captchaToken) {
            return needsTick ? 'Tick the box above to show you’re human, then try again.' : 'Checking you’re human… give it a second, then try again.';
        }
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
        const result = await startProviderSignIn(provider, { returnTo: backTo() });
        // On success the browser is already on its way to the provider.
        if (!result.success) {
            setBusy(null);
            setError(result.reason || 'Could not start sign-in.');
        }
    };

    const submitEmail = async (e) => {
        e.preventDefault();
        if (busy) return;
        setError('');
        if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) { setError('Enter a valid email address.'); return; }
        if (reset) { await submitReset(); return; }
        if (method === 'password' && form.password.length < 6) { setError('Passwords need at least 6 characters.'); return; }
        const problem = await preflight({ needsCaptcha: true });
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
                    returnTo: backTo(),
                }));
                if (result.success) setSentTo(form.email.trim());
                else setError(friendly(result.reason));
            } else if (!signup) {
                const result = await withTimeout(login(form.email, form.password, { rememberMe: form.rememberMe, captchaToken }));
                if (result.success) onClose();
                else setError(friendly(result.reason) || 'Login failed');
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
                    } else setError(friendly(reason));
                }
            }
        } catch (err) {
            setError(friendly(err.message) || 'Something went wrong. Please try again.');
        } finally {
            // A Turnstile token is single-use, so fetch a fresh one for the next try.
            resetCaptcha();
            setBusy(null);
        }
    };

    // "Forgot password?" emails a link that opens "Set a new password".
    const submitReset = async () => {
        const problem = await preflight({ needsCaptcha: true });
        if (problem) { setError(problem); return; }
        setBusy('email');
        try {
            const result = await withTimeout(sendPasswordReset({ email: form.email.trim(), captchaToken }));
            if (result.success) setSentTo(form.email.trim());
            else setError(friendly(result.reason));
        } catch (err) {
            setError(friendly(err.message) || 'Something went wrong. Please try again.');
        } finally {
            resetCaptcha();
            setBusy(null);
        }
    };

    const providers = options.providers === null ? null : PROVIDERS.filter((p) => options.providers.includes(p.id));
    const showEmail = options.email !== false;
    const waitingForCheck = captchaRequired && !captchaToken;
    const submitLabel = busy === 'email' ? 'Please wait…'
        : waitingForCheck ? (needsTick ? 'Tick the box above to continue' : 'Checking you’re human…')
            : reset ? 'Email me a reset link'
                : method === 'link' ? (signup ? 'Email me a sign-up link' : 'Email me a login link')
                    : (signup ? 'Create account' : 'Log in');
    const title = reset ? 'Reset your password' : signup ? 'Join World of Ideas' : 'Welcome back';
    const sub = reset ? 'We’ll email you a link to set a new one.'
        : (why && why.reason) || (signup ? 'Share ideas and find people to build them with.' : 'Log in to vote, comment and build with others.');

    return (
        <div className="woi-auth-scrim" onClick={onClose}>
            <div className="woi-auth" role="dialog" aria-modal="true" aria-labelledby="woi-auth-title" onClick={(e) => e.stopPropagation()}>
                <button type="button" className="woi-auth-close" onClick={onClose} aria-label="Close">✕</button>
                <h2 id="woi-auth-title" className="woi-auth-title">{title}</h2>
                <p className="woi-auth-sub">{sub}</p>

                {sentTo ? (
                    <div className="woi-auth-sent" role="status">
                        <div className="woi-auth-sent-icon" aria-hidden="true">✉️</div>
                        <h3>Check your email</h3>
                        <p>We sent a link to <strong>{sentTo}</strong>. Open it on this device to {reset ? 'set a new password' : signup ? 'finish signing up' : 'log in'}.</p>
                        <p className="woi-auth-hint">No email after a minute? Check spam, or try again.</p>
                        <button type="button" className="woi-auth-link" onClick={() => setSentTo('')}>Use a different email</button>
                    </div>
                ) : (
                    <>
                        {signup && (
                            <fieldset className="woi-auth-age">
                                <legend>How old are you?</legend>
                                <div className="woi-auth-chips">
                                    {AGE_CHOICES.map((c) => (
                                        <label key={c.value} className={form.ageBand === c.value ? 'is-on' : ''}>
                                            <input type="radio" name="auth-age" value={c.value} checked={form.ageBand === c.value}
                                                onChange={() => { set({ ageBand: c.value }); setError(''); }} />
                                            {c.label}
                                        </label>
                                    ))}
                                </div>
                            </fieldset>
                        )}

                        {!reset && providers === null && <div className="woi-auth-providers is-loading" aria-hidden="true"><span /><span /><span /></div>}
                        {!reset && providers && providers.length > 0 && (
                            <div className={`woi-auth-providers${providers.length > 1 && providers.length <= 3 ? ' is-row' : ''}`}>
                                {providers.map((p) => (
                                    <button
                                        key={p.id}
                                        type="button"
                                        className={`woi-auth-provider is-${p.id}`}
                                        onClick={() => continueWith(p.id)}
                                        disabled={!!busy}
                                        aria-label={`Continue with ${p.label}`}
                                    >
                                        <ProviderIcon id={p.id} />
                                        <span>{busy === p.id ? 'Opening…' : p.label}</span>
                                    </button>
                                ))}
                            </div>
                        )}

                        {showEmail && (
                            <>
                                {!reset && providers && providers.length > 0 && <div className="woi-auth-or"><span>or with email</span></div>}
                                <form onSubmit={submitEmail} className="woi-auth-form" noValidate>
                                    {signup && (
                                        <input aria-label="Display name" className="woi-auth-input" type="text" autoComplete="nickname" value={form.displayName}
                                            onChange={(e) => set({ displayName: e.target.value })} placeholder="Display name" maxLength={50} />
                                    )}
                                    <input aria-label="Email" className="woi-auth-input" type="email" required autoComplete="email" value={form.email}
                                        onChange={(e) => set({ email: e.target.value })} placeholder="Email address" />
                                    {!reset && method === 'password' && (
                                        <input aria-label="Password" className="woi-auth-input" type="password" required minLength={6}
                                            autoComplete={signup ? 'new-password' : 'current-password'} value={form.password}
                                            onChange={(e) => set({ password: e.target.value })} placeholder={signup ? 'Password (6+ characters)' : 'Password'} />
                                    )}

                                    <TurnstileWidget key={mode} ref={captchaRef} action={mode} onToken={setCaptchaToken} onError={setError} onInteractive={setNeedsTick} />

                                    {error && <div className="woi-auth-error" role="alert">{error}</div>}

                                    <button type="submit" className="woi-auth-submit" disabled={!!busy || waitingForCheck}>{submitLabel}</button>

                                    {reset ? (
                                        <div className="woi-auth-row">
                                            <span />
                                            <button type="button" className="woi-auth-link is-quiet" onClick={() => switchMode('login')}>Back to log in</button>
                                        </div>
                                    ) : (
                                        <div className="woi-auth-row">
                                            {!signup ? (
                                                <label className="woi-auth-check">
                                                    <input type="checkbox" checked={!!form.rememberMe} onChange={(e) => set({ rememberMe: e.target.checked })} />
                                                    Stay logged in
                                                </label>
                                            ) : <span />}
                                            {emailLinks && !signup && method === 'password' && (
                                                <button type="button" className="woi-auth-link is-quiet" onClick={() => switchMode('reset')}>Forgot password?</button>
                                            )}
                                            {emailLinks && (
                                                <button type="button" className="woi-auth-link is-quiet" onClick={() => { setMethodChoice(method === 'link' ? 'password' : 'link'); setError(''); }}>
                                                    {method === 'link' ? 'Use a password' : 'Email me a link'}
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </form>
                            </>
                        )}
                        {!showEmail && error && <div className="woi-auth-error" role="alert">{error}</div>}
                    </>
                )}

                <p className="woi-auth-foot">
                    {signup || reset ? 'Already have an account? ' : 'New here? '}
                    <button type="button" className="woi-auth-link" onClick={() => switchMode(signup || reset ? 'login' : 'signup')}>
                        {signup || reset ? 'Log in' : 'Create an account'}
                    </button>
                </p>
            </div>
        </div>
    );
};

export default AuthModal;
