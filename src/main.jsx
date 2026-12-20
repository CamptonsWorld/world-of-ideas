import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import { debugError, debugInfo, getDebugSnapshot, installGlobalDebugHooks } from './debug/runtimeDebug'
import { ErrorBoundary, initMonitoring } from './monitoring/sentry'
import CrashScreen from './monitoring/CrashScreen'
import { startVisitTracking } from './monitoring/visits'
// Keeps the browser's "install app" offer for the Alerts and email sheet.
import './notify/install'

// Before anything else, so errors during start-up are reported too.
initMonitoring()

// Cookie-free visit counts for the launch gates (see src/monitoring/visits.js).
startVisitTracking()

if (typeof window !== 'undefined') {
    // The full-screen debug overlay is for development, or for when the app
    // never managed to start. Once it is running, one stray error (a browser
    // extension, a dropped request) must not wipe the page for a visitor:
    // monitoring records it and the page carries on.
    let appMounted = false;
    const overlayAllowed = () => import.meta.env.DEV || !appMounted;

    const showFatalOverlay = (title, detail) => {
        const root = document.getElementById('root');
        const box = document.createElement('div');
        box.style.position = 'fixed';
        box.style.inset = '0';
        box.style.background = '#111';
        box.style.color = '#fff';
        box.style.padding = '24px';
        box.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
        box.style.whiteSpace = 'pre-wrap';
        box.style.zIndex = '999999';
        const snapshot = getDebugSnapshot();
        const recent = (snapshot.events || []).slice(-8);
        const recentText = recent.map((e) => `${e.ts} [${e.level}] ${e.scope}: ${e.message}`).join('\n');
        box.textContent = `${title}\n\n${detail || 'No details'}\n\nRecent Debug Events:\n${recentText || '(none)'}`;
        if (root) {
            root.innerHTML = '';
            root.appendChild(box);
        } else {
            document.body.appendChild(box);
        }
    };

    installGlobalDebugHooks();
    debugInfo('bootstrap', 'main.jsx loaded');

    window.addEventListener('error', (event) => {
        const msg = String(event?.error?.message || event?.message || 'Unknown runtime error');
        if (overlayAllowed()) showFatalOverlay('Runtime Error', msg);
        else console.error('[runtime error]', event?.error || msg);
    });

    window.addEventListener('unhandledrejection', (event) => {
        const reason = event?.reason;
        const msg = String(reason?.message || '');
        const isAbortError = reason?.name === 'AbortError' || msg.includes('signal is aborted');
        if (isAbortError) {
            event.preventDefault();
            return;
        }
        if (overlayAllowed()) showFatalOverlay('Unhandled Promise Rejection', msg || String(reason || 'Unknown rejection'));
        else console.error('[unhandled rejection]', reason);
    });

    const bootstrap = async () => {
        try {
            debugInfo('bootstrap', 'App import starting');
            const { default: App } = await import('./App.jsx');
            debugInfo('bootstrap', 'App import complete');

            const root = document.getElementById('root');
            if (!root) {
                throw new Error('Missing #root element. React cannot mount.');
            }

            ReactDOM.createRoot(root).render(
                <React.StrictMode>
                    <ErrorBoundary fallback={({ resetError }) => <CrashScreen resetError={resetError} />}>
                        <App />
                    </ErrorBoundary>
                </React.StrictMode>,
            );
            appMounted = true;
            debugInfo('bootstrap', 'React root render invoked');
        } catch (err) {
            debugError('bootstrap', 'Fatal bootstrap failure', err);
            const message = `${err?.message || String(err)}\n\n${err?.stack || ''}`;
            showFatalOverlay('App Bootstrap Failed', message);
        }
    };

    bootstrap();
}
