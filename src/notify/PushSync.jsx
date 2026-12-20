// Runs quietly inside the app shell while the phone_app switch is on:
//  * starts the service worker (alerts, install, offline page),
//  * after sign-in, re-links this device's alerts to the account,
//  * opens the link of an alert tapped while the app was already open.
import { useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { useFeature } from '../features';
import { registerServiceWorker, syncPushSubscription } from './push';

const PushSync = () => {
    const { user } = useAppContext();
    const on = useFeature('phone_app');

    useEffect(() => {
        if (!on) return;
        void registerServiceWorker();
    }, [on]);

    useEffect(() => {
        if (!on || !user?.id) return;
        void syncPushSubscription();
    }, [on, user?.id]);

    useEffect(() => {
        if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
        const onMessage = (e) => {
            if (e.data?.type !== 'woi-open-link' || typeof e.data.link !== 'string') return;
            let url;
            try { url = new URL(e.data.link, window.location.origin); } catch { return; }
            if (url.origin !== window.location.origin) return;
            window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
            window.dispatchEvent(new PopStateEvent('popstate'));
        };
        navigator.serviceWorker.addEventListener('message', onMessage);
        return () => navigator.serviceWorker.removeEventListener('message', onMessage);
    }, []);

    return null;
};

export default PushSync;
