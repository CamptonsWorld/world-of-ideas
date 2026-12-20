// "Install app": Chrome, Edge and Samsung Internet offer the install prompt
// through a beforeinstallprompt event, which fires once, early. This module is
// imported by main.jsx so the event is kept for the Install button later.
// Safari on iPhone has no prompt: the settings sheet shows the Share steps.
let deferred = null;
let installed = false;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (e) => { deferred = e; emit(); });
    window.addEventListener('appinstalled', () => { deferred = null; installed = true; emit(); });
}

export const canPromptInstall = () => !!deferred;
export const justInstalled = () => installed;

export const promptInstall = async () => {
    if (!deferred) return 'unavailable';
    const e = deferred;
    deferred = null;
    emit();
    await e.prompt();
    const choice = await e.userChoice.catch(() => null);
    return choice?.outcome || 'dismissed';
};

export const onInstallChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
