// The sponsor part of a mission card: who backs it, open asks, and the buttons
// to offer support or (for the people running it) ask for sponsors.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import { listPledges, listAsks } from './api';
import { PledgeForm, AskForm } from './SponsorForms';
import PledgeRow from './PledgeRow';
import AskCard from './AskCard';

export default function MissionSponsors({ mission: m, manage }) {
    const { user, setCurrentPage } = useAppContext();
    const [pledges, setPledges] = useState(null);
    const [asks, setAsks] = useState([]);
    const [form, setForm] = useState(null); // 'pledge' | 'ask'
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        try {
            const [p, a] = await Promise.all([
                listPledges({ scope: manage ? 'incoming' : 'wall', missionId: m.id, limit: 20 }),
                listAsks({ scope: manage ? 'mine' : 'open', missionId: m.id, limit: 5 }),
            ]);
            // The team sees offers waiting on them as well as the public wall.
            const wall = manage ? await listPledges({ scope: 'wall', missionId: m.id, limit: 20 }) : [];
            const seen = new Set();
            setPledges([...p, ...wall].filter((x) => (seen.has(x.id) ? false : seen.add(x.id))));
            setAsks(a);
            setError('');
        } catch (e) { setError(e.message); setPledges([]); }
    }, [m.id, manage]);
    useEffect(() => { void load(); }, [load]);

    const sponsorable = ['open', 'full', 'done'].includes(m.status);
    const live = (pledges || []).filter((p) => ['accepted', 'delivered', 'fulfilled'].includes(p.status));
    const waiting = (pledges || []).filter((p) => !['accepted', 'delivered', 'fulfilled'].includes(p.status));
    const toConfirm = manage ? live.filter((p) => p.status !== 'fulfilled') : [];
    // The team sees pledges still to confirm in full below, so the short list keeps only the rest.
    const shortList = live.filter((p) => !toConfirm.includes(p));
    if (!sponsorable && live.length === 0) return null;

    return (
        <section aria-label="Sponsors for this mission" style={{ padding: '0.8rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px solid var(--color-border)', display: 'grid', gap: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ fontWeight: 800 }}>Sponsors</div>
                <button type="button" onClick={() => { setCurrentPage('sponsors'); window.scrollTo(0, 0); }} style={{ ...ui.btnLink, marginLeft: 'auto' }}>How sponsoring works</button>
            </div>
            {pledges === null && <div style={ui.muted}>Loading…</div>}
            {pledges && live.length === 0 && asks.length === 0 && (
                <div style={ui.muted}>
                    {manage ? 'Nobody is backing this yet. Ask local businesses for gloves, bags, snacks or a little cash.'
                        : 'Nobody is backing this yet. Gear, snacks or a small grant can make it happen.'}
                </div>
            )}
            {shortList.length > 0 && (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.35rem' }}>
                    {shortList.map((p) => <PledgeRow key={p.id} pledge={p} compact onChanged={load} />)}
                </ul>
            )}
            {manage && waiting.length > 0 && (
                <div style={{ display: 'grid', gap: '0.5rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>Offers waiting on you</div>
                    {waiting.map((p) => <PledgeRow key={p.id} pledge={p} onChanged={load} showTarget={false} />)}
                </div>
            )}
            {toConfirm.length > 0 && (
                <div style={{ display: 'grid', gap: '0.5rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>Confirm when it arrives</div>
                    {toConfirm.map((p) => <PledgeRow key={p.id} pledge={p} onChanged={load} showTarget={false} />)}
                </div>
            )}
            {asks.map((a) => <AskCard key={a.id} ask={a} showTarget={false} onChanged={load} onPledged={() => setNotice('Offer sent. The team will accept it and tell you how to hand it over.')} />)}

            {notice && <div role="status" style={{ color: 'var(--color-secondary)', fontWeight: 700, fontSize: '0.86rem' }}>{notice}</div>}
            {error && <div role="alert" style={ui.error}>{error}</div>}

            {form === 'pledge' && (
                <PledgeForm target={{ missionId: m.id }} title={m.title} onCancel={() => setForm(null)} onDone={(p) => {
                    setForm(null);
                    setNotice(p?.status === 'review' ? 'Thanks. A moderator checks it first, then the team can accept it.'
                        : 'Offer sent. The team will accept it and tell you how to hand it over.');
                    void load();
                }} />
            )}
            {form === 'ask' && (
                <AskForm target={{ missionId: m.id }} onCancel={() => setForm(null)} onDone={(a) => {
                    setForm(null);
                    setNotice(a?.status === 'review' ? 'Posted. A moderator checks it before sponsors see it.' : 'Your ask is live on the Sponsors page.');
                    void load();
                }} />
            )}
            {!form && sponsorable && (
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {manage && <button type="button" onClick={() => { setForm('ask'); setNotice(''); }} style={ui.btnGhost}>Ask for sponsors</button>}
                    {user && !manage && !asks.some((a) => a.status === 'open') && (
                        <button type="button" onClick={() => { setForm('pledge'); setNotice(''); }} style={ui.btnGhost}>Sponsor this mission</button>
                    )}
                </div>
            )}
        </section>
    );
}
