// Runs the welcome (WelcomeFlow.jsx) and remembers who has been through it.
//
// It opens by itself once, for a member on a calm Home with nothing else open:
// a share link they arrived on, "Finish setting up" and anything they joined
// this visit come first. A visitor opens it from "Show me around" on Home. Later
// it opens from Your interests, the event "woi-open-welcome" or /?welcome=1.
//
// When a visitor who went through it joins, what they picked is made real here.
import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { Notice } from '../redesign/ui';
import { useI18n } from '../i18n/index.jsx';
import { countOf, listOf } from '../i18n/words';
import { applyGuestPicks, loadOnboarding, saveOnboarding } from './api';
import { pendingGuest, setMember, setVisitor, updateGuest } from './welcomeState';
import { hasWanted } from '../join/api';
import { noteJoined } from '../join/joined';

const WelcomeFlow = lazy(() => import('./WelcomeFlow'));

export default function Onboarding() {
    const app = useAppContext();
    const { user, loading, currentPage, selectedIdea, selectedProfileUserId, isFormOpen, showMessaging } = app;
    const { ageBand } = usePlans();
    const { t, lang } = useI18n();
    const userId = user?.id || null;
    const [status, setStatus] = useState(null); // { userId, finished, interests, ways }
    const [open, setOpen] = useState(false);
    const [notice, setNotice] = useState('');
    const [joinedNow, setJoinedNow] = useState(hasWanted);
    const appRef = useRef(app);
    appRef.current = app;

    useEffect(() => {
        let live = true;
        setStatus(null);
        if (!userId) { setVisitor(); return undefined; }
        loadOnboarding(userId).then((s) => { if (live) { setStatus({ ...s, userId }); if (!pendingGuest()) setMember(s); } });
        return () => { live = false; };
    }, [userId]);

    // Opened on purpose: "Show me around", Your interests, or a /?welcome=1 link.
    useEffect(() => {
        const onOpen = () => setOpen(true);
        const onJoined = () => setJoinedNow(true);
        window.addEventListener('woi-open-welcome', onOpen);
        window.addEventListener('woi-joined', onJoined);
        const url = new URL(window.location.href);
        if (url.searchParams.get('welcome') === '1') {
            url.searchParams.delete('welcome');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
            setOpen(true);
        }
        return () => { window.removeEventListener('woi-open-welcome', onOpen); window.removeEventListener('woi-joined', onJoined); };
    }, []);

    const ready = !!status && status.userId === userId && !!ageBand;

    // They picked things as a visitor and have just joined: follow and join them now.
    useEffect(() => {
        if (!ready) return;
        const guest = pendingGuest();
        if (!guest) return;
        const topics = guest.interests.length ? guest.interests : status.interests;
        setMember({ interests: topics, finished: true });
        setStatus((s) => ({ ...s, interests: topics, finished: true }));
        (async () => {
            const done = await applyGuestPicks(userId, guest, appRef.current);
            if (!status.finished) await saveOnboarding(userId, { interests: topics, ways: status.ways, took: { ...done, before_joining: true }, done: 'completed' });
            const said = [['idea', done.ideas], ['club', done.clubs], ['person', done.people]].filter(([, n]) => n).map(([kind, n]) => countOf(t, `count.${kind}`, n, lang));
            if (said.length) setNotice(t('welcome.kept', { list: listOf(said, lang) }));
            if (done.clubs) noteJoined();
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready]);

    // First time: wait for a calm moment on Home.
    const calm = !joinedNow && currentPage === 'home' && !selectedIdea && !selectedProfileUserId && !isFormOpen && !showMessaging;
    useEffect(() => {
        if (!ready || status.finished || open || !calm || pendingGuest()) return undefined;
        const timer = setTimeout(() => setOpen(true), 900);
        return () => clearTimeout(timer);
    }, [ready, status?.finished, open, calm]);

    const done = ({ how, interests, took, seconds }) => {
        setOpen(false);
        if (!userId) { updateGuest({ interests, finished: true }); return; }
        setStatus((s) => ({ ...(s || {}), userId, interests, finished: true }));
        setMember({ interests, finished: true });
        void saveOnboarding(userId, { interests, ways: status?.ways, took, done: how, seconds });
    };

    return (
        <>
            {open && (userId ? ready : !loading) && (
                <Suspense fallback={null}><WelcomeFlow onDone={done} /></Suspense>
            )}
            <Notice text={notice} onClose={() => setNotice('')} />
        </>
    );
}
