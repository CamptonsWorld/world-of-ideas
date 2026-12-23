// "Good deeds": a town map that wakes up. Someone logs a deed with a photo,
// another member checks it, and that part of the town gets its color back.
// Free, no money, and it runs without staff (rules in the migration).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { useFeature } from '../features';
import { askToJoin } from '../auth/joinPrompt';
import { getMyTown, setMyTown } from '../join/api';
import TownRow from '../join/TownRow';
import { Button, Page, PageHeader, go } from '../redesign/ui';
import DeedBoard from './DeedBoard';
import DeedCard from './DeedCard';
import LogDeed from './LogDeed';
import TownMap from './TownMap';
import { DEED_KINDS, PLACES, PLACE_BY_ID, TO_WAKE, awake, awakeWords } from './kinds';
import { OPEN_DEED_KEY, deedTown, listDeeds } from './api';
import '../join/join.css';
import '../spots/spots.css';
import './deeds.css';

// Deeds belong to a named town; "use my location" on Home only knows a point.
const namedTown = () => { const t = getMyTown(); return t && !t.here ? t : null; };
const takeOpenId = () => { try { const id = localStorage.getItem(OPEN_DEED_KEY); localStorage.removeItem(OPEN_DEED_KEY); return id; } catch { return null; } };
const FULL = Object.fromEntries(PLACES.map((p) => [p.id, TO_WAKE]));

export default function DeedsPage() {
    const { user, setCurrentPage } = useAppContext();
    const { ageBand } = usePlans();
    const missions = useFeature('missions_globe');
    const [town, setTown] = useState(namedTown);
    const [state, setState] = useState(null); // { places, deeds, people }
    const [lists, setLists] = useState({ opened: null, mine: [], check: [], town: [], failed: false });
    const [linked, setLinked] = useState(null); // the id from a shared link
    const [picked, setPicked] = useState(null);
    const [future, setFuture] = useState(false);
    const [logging, setLogging] = useState(null); // { start }
    const [stamp, setStamp] = useState(0);
    const reload = useCallback(() => setStamp((n) => n + 1), []);
    const pickTown = (next) => { setTown(next); setPicked(null); if (next) setMyTown(next); };

    useEffect(() => {
        const open = () => { const id = takeOpenId(); if (id) { setLinked(id); window.scrollTo(0, 0); } };
        open();
        window.addEventListener('woi-open-deed', open);
        return () => window.removeEventListener('woi-open-deed', open);
    }, []);

    useEffect(() => {
        let live = true;
        (async () => {
            const [t, opened, mine, check, recent] = await Promise.allSettled([
                town ? deedTown(town.city) : null, linked ? listDeeds('one', { id: linked }) : null, user ? listDeeds('mine', { limit: 6 }) : [],
                listDeeds('check', { town, limit: 6 }), town ? listDeeds('town', { town }) : [],
            ]);
            if (!live) return;
            const rows = (r) => (r.status === 'fulfilled' ? r.value || [] : []).filter((d) => d.id !== linked);
            setState(t.status === 'fulfilled' ? t.value : null);
            setLists({ opened: opened.status === 'fulfilled' ? opened.value : null, mine: rows(mine), check: rows(check), town: rows(recent), failed: check.status === 'rejected' });
        })();
        return () => { live = false; };
    }, [town, user, linked, stamp]);

    const real = useMemo(() => state?.places || {}, [state]);
    const counts = future ? FULL : real;
    const teen = ageBand === '13-17';
    const log = (start) => {
        if (!user) { askToJoin('Join to log a good deed and wake up your town. It’s free.', { page: 'deeds' }); return; }
        setLogging({ start });
    };
    const place = picked && PLACE_BY_ID[picked];
    const recent = picked ? lists.town.filter((d) => d.place === picked) : lists.town;
    const cards = (rows) => <div className="sp-cards">{rows.map((d) => <DeedCard key={d.id} deed={d} onChanged={(r) => { if (!r || r.status !== 'open') setTimeout(reload, 1800); }} />)}</div>;

    return (
        <Page className="sp gd">
            <PageHeader icon="🌻" title="Good deeds" subtitle="Do something good. Log it. Someone checks it. Your town wakes up." />

            {linked && lists.opened && (
                <section className="sp-list gd-opened" aria-label="The one you opened">
                    {lists.opened.length ? cards(lists.opened) : <p className="jf-note">That one isn’t here any more.</p>}
                </section>
            )}

            <div className="gd-town"><span className="sp-label">Your town</span><TownRow town={town} onTown={pickTown} named /></div>
            <TownMap counts={counts} picked={picked} onPick={setPicked} label={town ? `${town.city}, as a small town that wakes up` : 'A small town that wakes up'} />
            <p className="gd-status" role="status">
                {future ? 'This is what a fully awake town looks like. It is a preview, not your town today.'
                    : !town ? 'Every town starts asleep. Add yours to see how awake it is.'
                        : state?.deeds > 0 ? `${town.city}: ${state.deeds} checked good ${state.deeds === 1 ? 'deed' : 'deeds'} by ${state.people} ${state.people === 1 ? 'person' : 'people'} in the last 90 days.`
                            : `${town.city} is still asleep. The first checked deed wakes it up.`}
            </p>
            <div className="gd-actions">
                {!teen && <Button kind="primary" disabled={Boolean(user) && !town} onClick={() => log(null)}>Log a good deed</Button>}
                <Button aria-pressed={future} onClick={() => setFuture(!future)}>{future ? 'Back to today' : 'See it fully awake'}</Button>
            </div>
            {teen && <p className="sp-hint">Logging is for adults for now. You can check other people’s deeds and share the map.</p>}

            <div className="gd-places">
                {PLACES.map((p) => {
                    const n = real[p.id] || 0;
                    return (
                        <button key={p.id} type="button" className="ds-card gd-place" aria-pressed={picked === p.id} onClick={() => setPicked(picked === p.id ? null : p.id)}>
                            <span className="gd-emoji" aria-hidden="true">{p.emoji}</span>
                            <strong>{p.name}</strong>
                            <span className="gd-bar" aria-hidden="true"><b style={{ width: `${awake(n) * 100}%` }} /></span>
                            <small>{awakeWords(n)}{n < TO_WAKE ? ` · ${n} of ${TO_WAKE}` : ''}</small>
                        </button>
                    );
                })}
            </div>
            {place && (
                <section className="ds-card gd-detail" aria-label={place.name}>
                    <h2 className="ds-h3">{place.name}</h2>
                    <p>{place.line} {TO_WAKE} checked deeds in 90 days wake it fully. These count:</p>
                    <div className="jf-help">
                        {DEED_KINDS.filter((k) => k.place === place.id).map((k) => <button key={k.id} type="button" disabled={teen || (Boolean(user) && !town)} onClick={() => log(k.id)}><span aria-hidden="true">{k.emoji}</span> {k.name}</button>)}
                    </div>
                </section>
            )}

            {lists.check.length > 0 && (
                <section className="sp-list" aria-labelledby="gd-check">
                    <h2 className="ds-h2" id="gd-check">Can you check these?</h2>
                    <p className="jf-note">Look at the photo and the words. If it looks real, say so. If you’re not sure, say that: nobody sees it was you.</p>
                    {cards(lists.check)}
                </section>
            )}
            {lists.mine.length > 0 && <section className="sp-list" aria-labelledby="gd-mine"><h2 className="ds-h2" id="gd-mine">Yours</h2>{cards(lists.mine)}</section>}
            <DeedBoard town={town} stamp={stamp} />
            {recent.length > 0 && <section className="sp-list" aria-labelledby="gd-recent"><h2 className="ds-h2" id="gd-recent">{place ? `Checked at ${place.name.toLowerCase()}` : `Checked in ${town.city}`}</h2>{cards(recent)}</section>}
            {lists.failed && <p className="jf-note is-error" role="alert">Good deeds didn’t load. Try again in a minute.</p>}

            <details className="ds-card gd-rules">
                <summary>How it works</summary>
                <ul>
                    <li>A checked deed gives you 10 points, for up to 3 deeds a day. You can log 5. If the same friend keeps checking yours, their checks give fewer points.</li>
                    <li>One member who has been here 3 days can check a deed. If they’re newer, it takes two. You can’t check your own.</li>
                    <li>If three people aren’t sure, a moderator looks at it. If nobody checks it in 30 days, it closes.</li>
                    <li>Points can’t be bought, sold or traded, and nobody is paid here. They don’t raise your Helper Trust.</li>
                    <li>The map is a small made-up town, not a street map. It never shows where anyone is.</li>
                </ul>
            </details>
            {missions && <p className="gd-more">Rather do it with other people? <button type="button" className="ds-link" onClick={() => go(setCurrentPage, 'missions')}>See open missions on the globe</button></p>}
            {logging && town && <LogDeed town={town} start={logging.start} onClose={() => setLogging(null)} onLogged={reload} />}
        </Page>
    );
}
