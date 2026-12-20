// Phone alerts in the browser: the service worker, the push subscription and
// the database calls that save it. Used by NotifySettings and PushSync.
import { supabase } from '../supabaseClient';

const unwrap = ({ data, error }) => {
    if (error) throw new Error(error.message || 'Something went wrong');
    return data;
};

export const isStandaloneBuild = () => import.meta.env.MODE === 'standalone';

// What this browser can do.
export const pushSupport = () => {
    if (typeof window === 'undefined') return { supported: false };
    const ua = navigator.userAgent || '';
    const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    const standalone = window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true;
    const secure = window.isSecureContext && !isStandaloneBuild();
    const supported = secure && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    return {
        supported,
        ios,
        android,
        standalone,
        // iPhone and iPad only allow alerts from an app added to the home screen.
        needsInstall: ios && !standalone,
        permission: 'Notification' in window ? Notification.permission : 'unsupported',
    };
};

// A short name for this device, like "Chrome on Android".
export const deviceLabel = () => {
    const ua = navigator.userAgent || '';
    const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\//.test(ua) ? 'Firefox'
        : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows'
        : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'this device';
    return `${browser} on ${os}`;
};

export const registerServiceWorker = async () => {
    if (!pushSupport().supported && !('serviceWorker' in navigator)) return null;
    if (!window.isSecureContext || isStandaloneBuild()) return null;
    try {
        return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    } catch (e) {
        console.warn('[push] service worker not registered:', e?.message || e);
        return null;
    }
};

const toBytes = (b64) => {
    const s = String(b64).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const toB64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// The server's public push key: from the build, or from the notify function
// (so it only has to be set in one place, Supabase).
let vapidKey = null;
export const getVapidKey = async () => {
    if (vapidKey) return vapidKey;
    const fromBuild = import.meta.env.VITE_VAPID_PUBLIC_KEY;
    if (fromBuild) { vapidKey = fromBuild; return vapidKey; }
    const base = String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
    if (!base) return null;
    try {
        const res = await fetch(`${base}/functions/v1/notify?vapid=1`, {
            headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY || '' },
        });
        const body = await res.json();
        vapidKey = body?.publicKey || null;
    } catch {
        vapidKey = null;
    }
    return vapidKey;
};

const sameKey = (sub, key) => {
    try {
        const current = sub?.options?.applicationServerKey;
        if (!current) return true; // not exposed by every browser
        return toB64url(current) === key;
    } catch {
        return true;
    }
};

const saveSubscription = async (sub) => {
    const json = sub.toJSON();
    return unwrap(await supabase.rpc('save_push_subscription', {
        p_endpoint: json.endpoint, p_p256dh: json.keys?.p256dh, p_auth: json.keys?.auth, p_label: deviceLabel(),
    }));
};

export const currentSubscription = async () => {
    if (!pushSupport().supported) return null;
    const reg = await navigator.serviceWorker.getRegistration('/');
    return reg ? reg.pushManager.getSubscription() : null;
};

// Asks the browser for permission (it must follow a tap) and saves the device.
export const turnOnPush = async () => {
    const support = pushSupport();
    if (!support.supported) throw new Error('This browser can’t show alerts.');
    if (support.needsInstall) throw new Error('Add World of Ideas to your home screen first, then turn alerts on from the app.');
    const key = await getVapidKey();
    if (!key) throw new Error('Alerts aren’t set up on the server yet.');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
        throw new Error(permission === 'denied'
            ? 'Alerts are blocked for this site. Allow notifications in your browser’s site settings, then try again.'
            : 'Alerts stay off until you allow them.');
    }
    const reg = (await navigator.serviceWorker.getRegistration('/')) || (await registerServiceWorker());
    if (!reg) throw new Error('Could not start alerts in this browser.');
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
    return saveSubscription(sub);
};

export const turnOffPush = async () => {
    const sub = await currentSubscription();
    let prefs = null;
    if (sub) {
        prefs = unwrap(await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint }));
        await sub.unsubscribe().catch(() => {});
    }
    return prefs;
};

// After sign-in: if this device already has alerts on, make sure the server
// knows it belongs to this account (and moves with a new server key).
export const syncPushSubscription = async () => {
    if (!pushSupport().supported || Notification.permission !== 'granted') return;
    const sub = await currentSubscription();
    if (!sub) return;
    const key = await getVapidKey();
    if (key && !sameKey(sub, key)) {
        await sub.unsubscribe().catch(() => {});
        await turnOnPush().catch(() => {});
        return;
    }
    await saveSubscription(sub).catch(() => {});
};

// Choices and devices.
export const getPrefs = async () => unwrap(await supabase.rpc('get_my_notify_prefs'));
export const setPrefs = async (changes) => unwrap(await supabase.rpc('set_my_notify_prefs', { p: changes }));
export const getDevices = async () => unwrap(await supabase.rpc('my_push_devices')) || [];
export const removeDevice = async (id) => unwrap(await supabase.rpc('remove_push_device', { p_id: id }));
export const unsubscribeDigest = async (token) => unwrap(await supabase.rpc('digest_unsubscribe', { p_token: token }));

export const browserTimeZone = () => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
};
