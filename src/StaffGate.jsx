// The door to the staff screens (Founder home, inbox, safety queue, admin tools).
//
// Those screens are not public code. The build puts them in /admin-assets, and
// middleware.js hands those files only to a signed-in admin or moderator, so
// visitors can't download the dashboard from the live site. This file only
// checks the role, gives the browser a short-lived staff pass (the sign-in
// token, in a cookie sent to /admin-assets alone) and then loads the screens.
// The database still checks every read and write on its own.
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useAppContext } from './context/AppContext';
import PageBoundary, { PageLoading } from './redesign/PageBoundary';
import { ensureStaffPass } from './utils/staffPass';

const AdminScreen = lazy(() => import('virtual:woi-admin/screen'));
const AdminPage = lazy(() => import('virtual:woi-admin/page'));

const StaffOnly = () => (
    <div className="ds-page">
        <div className="ds-empty">
            <div className="ds-empty-icon" aria-hidden="true">🛡️</div>
            <p className="ds-empty-title">Staff only</p>
            <p>You need a moderator or admin role to open this page.</p>
        </div>
    </div>
);

export default function StaffGate({ v2 = true }) {
    const { user, canModerate } = useAppContext();
    const staff = !!user && !!canModerate;
    const [pass, setPass] = useState('waiting');

    useEffect(() => {
        if (!staff) return undefined;
        let live = true;
        ensureStaffPass()
            .then((ok) => { if (live) setPass(ok ? 'ok' : 'failed'); })
            .catch(() => { if (live) setPass('failed'); });
        return () => { live = false; };
    }, [staff]);

    if (!staff) return <StaffOnly />;
    if (pass === 'waiting') return <PageLoading />;
    if (pass === 'failed') {
        return (
            <div className="ds-page">
                <div className="ds-empty">
                    <p className="ds-empty-title">Couldn't open staff tools</p>
                    <p>Sign out and back in, then try again.</p>
                </div>
            </div>
        );
    }
    const Screen = v2 ? AdminScreen : AdminPage;
    return (
        <PageBoundary resetKey="admin">
            <Suspense fallback={<PageLoading />}>
                <Screen />
            </Suspense>
        </PageBoundary>
    );
}
