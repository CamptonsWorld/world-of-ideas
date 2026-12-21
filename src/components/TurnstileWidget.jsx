import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

// Cloudflare Turnstile: a privacy-friendly captcha that is usually invisible to
// real people. Supabase Auth checks the token it produces when "Bot protection"
// is switched on in the Supabase dashboard.
//
// Set VITE_TURNSTILE_SITE_KEY to turn it on. Without it the widget renders
// nothing and auth works as before (handy for local development).

export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
export const isCaptchaEnabled = () => !!TURNSTILE_SITE_KEY;

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise = null;

const loadTurnstile = () => {
    if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile failed to initialise')));
        script.onerror = () => {
            scriptPromise = null;
            reject(new Error('Could not load the bot check. Check your connection or ad blocker.'));
        };
        document.head.appendChild(script);
    });
    return scriptPromise;
};

/**
 * Props:
 *   onToken(token|null) - called with a fresh token, or null when it expires or fails
 *   onError(message)    - called when the check cannot load or run
 *   onInteractive(bool) - true while Cloudflare wants a tick in its box, false after
 *   action              - label shown in Cloudflare analytics ('login', 'signup', ...)
 * Ref:
 *   reset()             - get a new token (each token can be used once)
 */
const TurnstileWidget = forwardRef(({ onToken, onError, onInteractive, action = 'auth', theme = 'auto' }, ref) => {
    const containerRef = useRef(null);
    const widgetIdRef = useRef(null);
    const callbacks = useRef({ onToken, onError, onInteractive });
    callbacks.current = { onToken, onError, onInteractive };

    useImperativeHandle(ref, () => ({
        reset: () => {
            callbacks.current.onToken?.(null);
            if (window.turnstile && widgetIdRef.current != null) window.turnstile.reset(widgetIdRef.current);
        }
    }), []);

    useEffect(() => {
        if (!TURNSTILE_SITE_KEY) return undefined;
        let cancelled = false;
        loadTurnstile()
            .then((turnstile) => {
                if (cancelled || !containerRef.current) return;
                widgetIdRef.current = turnstile.render(containerRef.current, {
                    sitekey: TURNSTILE_SITE_KEY,
                    action,
                    theme,
                    appearance: 'interaction-only',
                    callback: (token) => callbacks.current.onToken?.(token),
                    'expired-callback': () => callbacks.current.onToken?.(null),
                    'timeout-callback': () => callbacks.current.onToken?.(null),
                    // Usually invisible; these fire when Cloudflare shows its box and wants a tick.
                    'before-interactive-callback': () => callbacks.current.onInteractive?.(true),
                    'after-interactive-callback': () => callbacks.current.onInteractive?.(false),
                    'error-callback': () => {
                        callbacks.current.onToken?.(null);
                        callbacks.current.onError?.('The bot check failed. Please refresh and try again.');
                        return true;
                    }
                });
            })
            .catch((err) => { if (!cancelled) callbacks.current.onError?.(err.message); });
        return () => {
            cancelled = true;
            if (window.turnstile && widgetIdRef.current != null) {
                try { window.turnstile.remove(widgetIdRef.current); } catch { /* already gone */ }
            }
            widgetIdRef.current = null;
        };
    }, [action, theme]);

    if (!TURNSTILE_SITE_KEY) return null;
    return <div ref={containerRef} style={{ display: 'flex', justifyContent: 'center', minHeight: 0 }} />;
});

TurnstileWidget.displayName = 'TurnstileWidget';
export default TurnstileWidget;
