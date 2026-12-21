// "Spot something": a small first step. A photo, a place and one line. City
// repairs go to that city's own report page; what neighbors can fix becomes a
// small mission.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { useT } from '../i18n/index.jsx';
import { getMyTown } from '../join/api';
import { Empty, Page, PageHeader } from '../redesign/ui';
import SpotCard from './SpotCard';
import SpotDone from './SpotDone';
import SpotForm from './SpotForm';
import { listSpots, OPEN_SPOT_KEY } from './api';
import '../join/join.css';
import './spots.css';

const takeOpenId = () => { try { const id = localStorage.getItem(OPEN_SPOT_KEY); localStorage.removeItem(OPEN_SPOT_KEY); return id; } catch { return null; } };

export default function SpotsPage() {
    const { user } = useAppContext();
    const t = useT();
    const [linked, setLinked] = useState(null); // the id from a shared link
    const [lists, setLists] = useState(null); // { opened, mine, near, failed }
    const [posted, setPosted] = useState(null);
    const town = getMyTown();

    useEffect(() => {
        const open = () => { const id = takeOpenId(); if (id) { setLinked(id); window.scrollTo(0, 0); } };
        open();
        window.addEventListener('woi-open-spot', open);
        return () => window.removeEventListener('woi-open-spot', open);
    }, []);

    const load = useCallback(async () => {
        const here = getMyTown();
        const [opened, mine, near] = await Promise.allSettled([linked ? listSpots({ id: linked }) : [], user ? listSpots({ mine: true }) : [], listSpots({ near: here })]);
        const rows = (r) => (r.status === 'fulfilled' ? r.value : []);
        const own = rows(mine).filter((s) => s.id !== linked);
        setLists({ opened: rows(opened), mine: own, near: rows(near).filter((s) => s.id !== linked && !s.mine), failed: near.status === 'rejected' });
    }, [user, linked]);
    useEffect(() => { void load(); }, [load]);

    const part = (title, rows, empty) => (rows.length > 0 || empty) && (
        <div className="sp-list" role="region" aria-label={title}>
            <h2 className="ds-h2">{title}</h2>
            {rows.length > 0 ? <div className="sp-cards">{rows.map((s) => <SpotCard key={s.id} spot={s} onChanged={load} />)}</div> : empty}
        </div>
    );

    return (
        <Page className="sp">
            <PageHeader icon="👀" title={t('spot.title')} subtitle={t('spot.sub')} />
            {linked && lists && part(t('spot.opened'), lists.opened, <p className="jf-note">{t('spot.gone')}</p>)}
            <SpotForm onPosted={(spot) => { setPosted(spot); void load(); }} />
            {lists && part(t('spot.yours'), lists.mine)}
            {lists && part(town && !town.here ? t('spot.near', { place: town.city }) : town ? t('spot.nearYou') : t('spot.latest'), lists.near,
                <Empty icon="👀" title={t(lists.failed ? 'spot.failed' : 'spot.none')}>{!lists.failed && t('spot.noneHint')}</Empty>)}
            {posted && <SpotDone spot={posted} onClose={() => setPosted(null)} />}
        </Page>
    );
}
