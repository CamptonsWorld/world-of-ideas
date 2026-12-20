// Live updates for clubs and direct messages.
//
// The database sends a tiny "changed" hint on a private Realtime Broadcast
// topic: club:<id> when a club's chat, forum, files, votes or members change,
// and user:<id> when someone messages you
// (supabase/migrations/20261231600000_club_types_and_protections.sql). Hints
// carry no content: we re-read through the normal API, so a hint can never
// show anything the reader isn't allowed to see. Private topics also mean no
// browser can send fake hints (there is no insert policy).
//
// Clubs are public, so anyone may listen on club:<id>; only you may listen on
// user:<your id>. We listen only while the page is open and visible, and keep
// a slow fallback poll in the screens in case Realtime is unavailable.
import { useEffect, useRef } from 'react';
import { supabase } from '../supabaseClient';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enabled = import.meta.env.VITE_LIVE_UPDATES !== 'off';
const CLOSE_GRACE_MS = 1500;

// One shared channel per topic (Supabase hands back the same channel object
// for a topic, so quick close-and-reopen must reuse it or wait for it).
const subscriptions = new Map(); // topic -> { channel, listeners, closeTimer }
const closing = new Map();       // topic -> promise of a channel still shutting down

function openChannel(topic, sub) {
    const pending = closing.get(topic);
    if (pending) {
        pending.then(() => {
            if (subscriptions.get(topic) === sub && sub.listeners.size > 0 && !sub.channel) openChannel(topic, sub);
        });
        return;
    }
    sub.channel = supabase
        .channel(topic, { config: { private: true } })
        .on('broadcast', { event: 'changed' }, (msg) => {
            sub.listeners.forEach((fn) => fn(msg?.payload || {}));
        })
        .subscribe();
}

function listen(topic, listener) {
    let sub = subscriptions.get(topic);
    if (!sub) {
        sub = { channel: null, listeners: new Set(), closeTimer: null };
        subscriptions.set(topic, sub);
    }
    if (sub.closeTimer) { clearTimeout(sub.closeTimer); sub.closeTimer = null; }
    sub.listeners.add(listener);
    if (!sub.channel) openChannel(topic, sub);

    return () => {
        sub.listeners.delete(listener);
        if (sub.listeners.size > 0 || sub.closeTimer) return;
        sub.closeTimer = setTimeout(() => {
            sub.closeTimer = null;
            if (sub.listeners.size > 0) return;
            subscriptions.delete(topic);
            const channel = sub.channel;
            sub.channel = null;
            if (!channel) return;
            const done = supabase.removeChannel(channel).catch(() => null).then(() => {
                if (closing.get(topic) === done) closing.delete(topic);
            });
            closing.set(topic, done);
        }, CLOSE_GRACE_MS);
    };
}

// Calls onChange(kinds) a moment after hints arrive, batched: kinds is a Set
// of what changed ('chat', 'forum', 'files', 'votes', 'members', 'club', 'dm').
// When the tab comes back into view it calls onChange with 'all' in the set,
// to catch up on anything missed.
export function useLiveTopic(kind, id, onChange) {
    const callbackRef = useRef(onChange);
    callbackRef.current = onChange;

    useEffect(() => {
        if (!enabled || !id || !UUID_RE.test(String(id)) || typeof supabase?.channel !== 'function') return undefined;
        if (typeof document === 'undefined') return undefined;

        const topic = `${kind}:${id}`;
        let release = null;
        let timer = null;
        const pending = new Set();

        const schedule = (what) => {
            pending.add(what || 'all');
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                const kinds = new Set(pending);
                pending.clear();
                Promise.resolve()
                    .then(() => callbackRef.current?.(kinds))
                    .catch(() => { /* a failed refresh just waits for the next change */ });
            }, 150 + Math.random() * 350);
        };
        const onMessage = (payload) => schedule(payload?.kind);

        const start = () => { if (!release) release = listen(topic, onMessage); };
        const stop = () => {
            if (timer) { clearTimeout(timer); timer = null; }
            pending.clear();
            if (release) { release(); release = null; }
        };
        const onVisibility = () => {
            if (document.hidden) { stop(); return; }
            start();
            schedule('all');
        };

        if (!document.hidden) start();
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            stop();
        };
    }, [kind, id]);
}

export const useClubLive = (clubId, onChange) => useLiveTopic('club', clubId, onChange);
export const useInboxLive = (userId, onChange) => useLiveTopic('user', userId, onChange);
