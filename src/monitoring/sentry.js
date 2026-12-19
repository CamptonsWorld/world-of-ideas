import * as Sentry from '@sentry/react';

// Error monitoring. Off unless VITE_SENTRY_DSN is set (Sentry > Project
// Settings > Client Keys). Free tier: 5,000 errors a month.
const DSN = import.meta.env.VITE_SENTRY_DSN;
let enabled = false;

// Noise that is not ours to fix: browser extensions, aborted requests, flaky networks.
const IGNORE = [
    'ResizeObserver loop',
    'AbortError',
    'signal is aborted',
    'Failed to fetch',
    'NetworkError when attempting to fetch resource',
    'Load failed',
    'Non-Error promise rejection captured',
];

export function initMonitoring() {
    if (!DSN || enabled) return enabled;
    Sentry.init({
        dsn: DSN,
        environment: import.meta.env.VITE_VERCEL_ENV || import.meta.env.MODE,
        release: import.meta.env.VITE_VERCEL_GIT_COMMIT_SHA || undefined,
        // Performance: sample 5% of page loads so the free quota lasts.
        integrations: [Sentry.browserTracingIntegration()],
        tracesSampleRate: 0.05,
        // Only follow requests to our own backend with tracing headers.
        tracePropagationTargets: [/^\//, import.meta.env.VITE_SUPABASE_URL].filter(Boolean),
        sendDefaultPii: false,
        ignoreErrors: IGNORE,
        denyUrls: [/extensions\//i, /^chrome:\/\//i, /^moz-extension:\/\//i, /^safari-extension:\/\//i],
        beforeSend(event) {
            // Never ship emails or tokens that ended up in a message or URL.
            const scrub = (s) => typeof s === 'string'
                ? s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]').replace(/(access_token|refresh_token|apikey)=[^&\s]+/gi, '$1=[redacted]')
                : s;
            if (event.message) event.message = scrub(event.message);
            if (event.request?.url) event.request.url = scrub(event.request.url);
            for (const ex of event.exception?.values || []) ex.value = scrub(ex.value);
            return event;
        },
    });
    enabled = true;
    return enabled;
}

export const monitoringEnabled = () => enabled;

export function reportError(error, context) {
    if (!enabled) return;
    Sentry.captureException(error, context ? { extra: context } : undefined);
}

// Tie errors to an account id (never the email) so one person's bug can be followed.
export function setMonitoringUser(user) {
    if (!enabled) return;
    Sentry.setUser(user?.id ? { id: String(user.id) } : null);
}

export const ErrorBoundary = Sentry.ErrorBoundary;
