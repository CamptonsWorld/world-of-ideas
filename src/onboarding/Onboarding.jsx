// Shows the 60-second welcome to a signed-in member who hasn't finished or
// skipped it yet. It waits until they are on Home with nothing else open, so a
// share link they arrived on comes first. Someone new joins something first (the
// Home page leads with the globe and three things to join), so it waits for their next visit after that. "Your interests" in Your space, the
// event "woi-open-welcome" and /?welcome=1 open it again later.
import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { Notice } from '../redesign/ui';
import { loadOnboarding } from './api';
import { useNewcomer } from '../join/newcomer';

const WelcomeFlow = lazy(() => import('./WelcomeFlow'));

export default function Onboarding() {
    const { user, currentPage, selectedIdea, selectedProfileUserId, isFormOpen, showMessaging } = useAppContext();
    const userId = user?.id || null;
    const [status, setStatus] = useState(null); // { userId, finished, interests, ways }
    const [open, setOpen] = useState(false);
    const [notice, setNotice] = useState('');

    useEffect(() => {
        let live = true;
        setStatus(null);
        setOpen(false);
        if (!userId) return undefined;
        loadOnboarding(userId).then((s) => { if (live) setStatus({ ...s, userId }); });
        return () => { live = false; };
    }, [userId]);

    // Opened on purpose: from Your space, or a /?welcome=1 link.
    useEffect(() => {
        const onOpen = () => setOpen(true);
        window.addEventListener('woi-open-welcome', onOpen);
        const url = new URL(window.location.href);
        if (url.searchParams.get('welcome') === '1') {
            url.searchParams.delete('welcome');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
            setOpen(true);
        }
        return () => window.removeEventListener('woi-open-welcome', onOpen);
    }, []);

    // First time: wait for a calm moment on Home.
    const newcomer = useNewcomer();
    const [newThisVisit, setNewThisVisit] = useState(newcomer);
    useEffect(() => { if (newcomer && userId) setNewThisVisit(true); }, [newcomer, userId]);
    const calm = !newThisVisit && currentPage === 'home' && !selectedIdea && !selectedProfileUserId && !isFormOpen && !showMessaging;
    useEffect(() => {
        if (!status || status.userId !== userId || status.finished || open || !calm) return undefined;
        const t = setTimeout(() => setOpen(true), 900);
        return () => clearTimeout(t);
    }, [status, userId, open, calm]);

    return (
        <>
            {open && userId && (
                <Suspense fallback={null}>
                    <WelcomeFlow
                        initial={status?.userId === userId ? status : null}
                        onDone={(how) => {
                            setOpen(false);
                            setStatus((s) => ({ ...(s || {}), userId, finished: true }));
                            if (how === 'completed') setNotice('You\u2019re all set. Find anything later with the search at the top.');
                        }}
                    />
                </Suspense>
            )}
            <Notice text={notice} onClose={() => setNotice('')} />
        </>
    );
}
