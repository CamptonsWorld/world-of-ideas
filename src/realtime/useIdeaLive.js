// Live votes and comments on the idea page.
//
// The database sends a tiny "changed" message on the public Realtime topic
// idea:<id> when votes, comments, shares or forks change
// (supabase/migrations/20261219160000_live_updates.sql). We treat it only as a
// hint and re-read the numbers through the normal API, so a forged message
// can't show fake counts.
//
// To keep Realtime connections low (Supabase Free allows 200 at once, Pro 500),
// we only listen while an idea is open and the tab is visible.
import { useEffect, useRef } from 'react';
import { supabase } from '../supabaseClient';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enabled = import.meta.env.VITE_LIVE_UPDATES !== 'off';
const CLOSE_GRACE_MS = 1500;

export function fetchIdeaCounts(ideaId) {
    return supabase
        .from('ideas')
        .select('votes, comment_count, shares, forks, view_count')
        .eq('id', ideaId)
        .maybeSingle();
}

// One shared channel per topic. Supabase hands back the same channel object
// for a topic, so opening, closing and reopening quickly (React StrictMode, a
// tab hidden for a moment) must reuse it or wait until it has fully closed.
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
        .channel(topic, { config: { private: false } })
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

// onChange({ comments }) runs after a short random delay, so a popular idea
// doesn't get every viewer re-reading at the same instant.
export function useIdeaLive(ideaId, onChange) {
    const callbackRef = useRef(onChange);
    callbackRef.current = onChange;

    useEffect(() => {
        if (!enabled || !ideaId || !UUID_RE.test(String(ideaId)) || typeof supabase?.channel !== 'function') return undefined;
        if (typeof document === 'undefined') return undefined;

        const topic = `idea:${ideaId}`;
        let release = null;
        let timer = null;
        let pendingComments = false;

        const schedule = (comments) => {
            pendingComments = pendingComments || !!comments;
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                const hint = { comments: pendingComments };
                pendingComments = false;
                Promise.resolve()
                    .then(() => callbackRef.current?.(hint))
                    .catch(() => { /* a failed refresh just waits for the next change */ });
            }, 300 + Math.random() * 1200);
        };
        const onMessage = (payload) => schedule(payload?.comments);

        const start = () => { if (!release) release = listen(topic, onMessage); };
        const stop = () => {
            if (timer) { clearTimeout(timer); timer = null; }
            if (release) { release(); release = null; }
        };
        const onVisibility = () => {
            if (document.hidden) { stop(); return; }
            start();
            schedule(true); // catch up on anything missed while hidden
        };

        if (!document.hidden) start();
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            stop();
        };
    }, [ideaId]);
}
