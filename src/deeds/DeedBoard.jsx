// The good deeds leaderboard: people or towns, for this town or everywhere.
import React, { useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { Avatar, Segmented } from '../components/impact/Scoreboard';
import { deedBoard } from './api';

const PERIODS = [{ id: 'week', label: 'This week' }, { id: 'month', label: 'This month' }, { id: 'all', label: 'All time' }];

export default function DeedBoard({ town, stamp }) {
    const { viewProfile } = useAppContext();
    const [period, setPeriod] = useState('week');
    const [who, setWho] = useState(town ? 'town' : 'people');
    const [rows, setRows] = useState(null);
    const city = town?.city || null;
    const scopes = [...(town ? [{ id: 'town', label: city.split(',')[0] }] : []), { id: 'people', label: 'Everyone' }, { id: 'towns', label: 'Towns' }];
    const scope = scopes.some((s) => s.id === who) ? who : 'people';

    useEffect(() => {
        let live = true;
        setRows(null);
        deedBoard({ period, scope: scope === 'towns' ? 'towns' : 'people', city: scope === 'town' ? city : null })
            .then((r) => { if (live) setRows(r); }).catch(() => { if (live) setRows(false); });
        return () => { live = false; };
    }, [period, scope, city, stamp]);

    return (
        <section className="sp-list" aria-labelledby="gd-board">
            <h2 className="ds-h2" id="gd-board">Leaderboard</h2>
            <div className="gd-tabs"><Segmented label="Who" options={scopes} value={scope} onChange={setWho} /><Segmented label="When" options={PERIODS} value={period} onChange={setPeriod} /></div>
            {rows === null && <p className="jf-note">Loading…</p>}
            {rows === false && <p className="jf-note is-error">The leaderboard didn’t load. Try again in a minute.</p>}
            {rows && !rows.length && <p className="jf-note">{scope === 'towns' ? 'No town has three people with a checked deed yet. Yours could be first.' : 'Nobody yet. The first checked deed takes first place.'}</p>}
            {rows && rows.length > 0 && (
                <ol className="gd-board">
                    {rows.map((r) => (
                        <li key={r.id} className={r.me ? 'is-me' : undefined}>
                            <b>{r.rank}</b>
                            {scope === 'towns' ? <span className="gd-town-dot" aria-hidden="true">🏘️</span> : <Avatar src={r.avatar} name={r.name} />}
                            <span className="gd-who">
                                {scope === 'towns' ? <strong>{r.name}</strong> : <button type="button" className="ds-link" onClick={() => viewProfile?.(r.id)}>{r.name || 'Someone'}{r.me ? ' (you)' : ''}</button>}
                                <small>{r.deeds} good {r.deeds === 1 ? 'deed' : 'deeds'}{scope === 'towns' ? ` by ${r.people} people` : ''}</small>
                            </span>
                            <span className="gd-points"><strong>{r.points}</strong> points</span>
                        </li>
                    ))}
                </ol>
            )}
        </section>
    );
}
