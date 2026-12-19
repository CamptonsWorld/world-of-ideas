// Sponsors and grants: the public sponsor wall, open asks from teams, your
// pledges, pledges to things you run, and (for moderators) held pledges and asks.
// Money and goods move directly between sponsor and team, off the site. This
// page is the public record, and a pledge counts as received only when the
// team confirms it arrived.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import { FieldGuideLink } from '../FieldGuide';
import PledgeRow from './PledgeRow';
import AskCard from './AskCard';
import { OPEN_PLEDGE_KEY, OPEN_SPONSOR_ASK_KEY, money, listPledges, getPledge, listAsks, wallTotals } from './api';

const Segmented = ({ options, value, onChange, label }) => (
    <div role="tablist" aria-label={label} style={{ display: 'inline-flex', flexWrap: 'wrap', background: 'var(--bg-pill)', borderRadius: '999px', padding: 3, gap: 2 }}>
        {options.map((o) => (
            <button key={o.id} type="button" role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)}
                style={{
                    border: 'none', borderRadius: '999px', padding: '0.35rem 0.85rem', fontFamily: 'inherit',
                    fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer',
                    background: value === o.id ? 'var(--bg-panel)' : 'transparent',
                    color: value === o.id ? 'var(--color-text-main)' : 'var(--color-text-muted)',
                    boxShadow: value === o.id ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}>{o.label}{o.count ? ` ${o.count}` : ''}</button>
        ))}
    </div>
);

const peek = (key) => { try { return localStorage.getItem(key) || null; } catch { return null; } };
const take = (key) => { const v = peek(key); try { localStorage.removeItem(key); } catch { /* private mode */ } return v; };

const STEPS = [
    ['1', 'A team asks', 'Whoever runs a mission or idea posts what they need: gear, a venue, money, a grant.'],
    ['2', 'A sponsor offers', 'Verified organizations, and people with Builder Trust, pledge cash, goods or a grant.'],
    ['3', 'They hand it over', 'Directly, off the site. World of Ideas never holds the money.'],
    ['4', 'The team confirms', 'Only then does it count as received on the public wall.'],
];

const Stat = ({ value, label }) => (
    <div style={{ minWidth: 110 }}>
        <div style={{ fontSize: '1.35rem', fontWeight: 800, lineHeight: 1.1 }}>{value}</div>
        <div style={{ ...ui.muted, fontSize: '0.78rem' }}>{label}</div>
    </div>
);

export default function SponsorsPage() {
    const { user, isModerator, setCurrentPage } = useAppContext();
    const [tab, setTab] = useState('wall');
    const [totals, setTotals] = useState([]);
    const [pledges, setPledges] = useState(null);
    const [asks, setAsks] = useState(null);
    const [focused, setFocused] = useState(null);
    const [focusId, setFocusId] = useState(() => peek(OPEN_PLEDGE_KEY));
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [reloadKey, setReloadKey] = useState(0);
    const reload = useCallback(() => setReloadKey((k) => k + 1), []);

    const tabs = useMemo(() => [
        { id: 'wall', label: 'Sponsor wall' },
        { id: 'asks', label: 'Needs support' },
        ...(user ? [{ id: 'mine', label: 'My pledges' }, { id: 'incoming', label: 'For things I run' }] : []),
        ...(isModerator ? [{ id: 'review', label: 'Review' }] : []),
    ], [user, isModerator]);

    // Links from notifications: /?pledge=<id> opens that pledge, /?sponsor_ask=<id> your asks.
    useEffect(() => {
        take(OPEN_PLEDGE_KEY);
        if (take(OPEN_SPONSOR_ASK_KEY)) setTab('incoming');
        const onPledge = () => { const id = take(OPEN_PLEDGE_KEY); if (id) setFocusId(id); };
        const onAsk = () => { take(OPEN_SPONSOR_ASK_KEY); setTab('incoming'); setFocusId(null); };
        window.addEventListener('woi-open-pledge', onPledge);
        window.addEventListener('woi-open-sponsor-ask', onAsk);
        return () => { window.removeEventListener('woi-open-pledge', onPledge); window.removeEventListener('woi-open-sponsor-ask', onAsk); };
    }, []);

    useEffect(() => {
        let active = true;
        if (!focusId) { setFocused(null); return undefined; }
        getPledge(focusId).then((p) => { if (active) setFocused(p); }).catch(() => { if (active) setFocused(null); });
        return () => { active = false; };
    }, [focusId, reloadKey]);

    useEffect(() => {
        let active = true;
        wallTotals().then((rows) => { if (active) setTotals(rows); }).catch(() => {});
        return () => { active = false; };
    }, [reloadKey]);

    useEffect(() => {
        let active = true;
        setError(''); setPledges(null); setAsks(null);
        const wantPledges = tab !== 'asks';
        const wantAsks = ['asks', 'incoming', 'review'].includes(tab);
        const askScope = tab === 'asks' ? 'open' : tab === 'incoming' ? 'mine' : 'review';
        Promise.all([
            wantPledges ? listPledges({ scope: tab }) : Promise.resolve([]),
            wantAsks ? listAsks({ scope: askScope }) : Promise.resolve([]),
        ]).then(([p, a]) => { if (active) { setPledges(p); setAsks(a); } })
            .catch((e) => { if (active) { setPledges([]); setAsks([]); setError(e.message); } });
        return () => { active = false; };
    }, [tab, reloadKey]);

    const main = totals[0];
    const others = totals.slice(1).filter((t) => Number(t.pledged) > 0);
    const shownPledges = (pledges || []).filter((p) => p.id !== focused?.id);
    const loading = pledges === null || asks === null;
    const empty = !loading && shownPledges.length === 0 && asks.length === 0 && !focused;

    const emptyText = {
        wall: ['No sponsors yet', 'When a team confirms support arrived, it shows here.'],
        asks: ['No open asks right now', 'Teams running a mission or idea can ask for sponsors from its page.'],
        mine: ['You haven\u2019t sponsored anything yet', 'Look under Needs support for something to back.'],
        incoming: ['Nothing yet', 'Ask for sponsors from a mission you posted, and offers show up here.'],
        review: ['Nothing waiting for a moderator', 'Pledges and asks that look like scams wait here.'],
    }[tab];

    return (
        <div style={{ maxWidth: 900, margin: '0 auto', padding: '1rem', color: 'var(--color-text-main)' }}>
            <header style={{ marginBottom: '1rem' }}>
                <h1 style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800 }}>Sponsors and grants</h1>
                <p style={{ ...ui.muted, margin: '0.3rem 0 0', fontSize: '0.92rem', maxWidth: 640 }}>
                    Brands, local businesses and funds back missions and ideas with money, gear or grants. Everything is on the record here, and nothing counts until the team says it arrived.
                </p>
            </header>

            <section aria-label="Totals" style={{ ...ui.card, display: 'flex', gap: '1.2rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1rem' }}>
                <Stat value={money(main?.received || 0, main?.currency || 'USD')} label="received, confirmed by teams" />
                <Stat value={money(main?.pledged || 0, main?.currency || 'USD')} label="pledged and accepted" />
                <Stat value={main?.sponsors || 0} label="sponsors" />
                <Stat value={main?.backed || 0} label="missions and ideas backed" />
                <Stat value={main?.in_kind_gifts || 0} label="gifts of gear or services" />
                {others.length > 0 && (
                    <div style={{ ...ui.muted, fontSize: '0.78rem', flexBasis: '100%' }}>
                        Also {others.map((t) => `${money(t.received, t.currency)} received of ${money(t.pledged, t.currency)} pledged`).join(', ')}.
                    </div>
                )}
            </section>

            <section aria-label="How it works" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem', marginBottom: '1rem' }}>
                {STEPS.map(([n, title, text]) => (
                    <div key={n} style={{ padding: '0.7rem 0.8rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px solid var(--color-border)' }}>
                        <div style={{ fontWeight: 800, fontSize: '0.9rem' }}><span style={{ color: 'var(--color-secondary)' }}>{n}.</span> {title}</div>
                        <div style={{ ...ui.muted, fontSize: '0.8rem', marginTop: '0.2rem', lineHeight: 1.45 }}>{text}</div>
                    </div>
                ))}
            </section>
            <div style={{ ...ui.muted, fontSize: '0.8rem', marginBottom: '1rem', lineHeight: 1.5 }}>
                Money for the pooled Idea Fund is recorded on its own public ledger. Nobody should ask you for a password, a bank login, a fee to receive a grant, or to move the talk to a private app. If they do, report it. <FieldGuideLink articleId="spot-scams" />
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.8rem' }}>
                <Segmented options={tabs} value={tab} onChange={(id) => { setTab(id); setFocusId(null); setNotice(''); }} label="Sponsors" />
                {tab === 'incoming' && (
                    <button type="button" onClick={() => setCurrentPage('missions')} style={{ ...ui.btnLink, marginLeft: 'auto' }}>
                        Ask for sponsors from one of your missions →
                    </button>
                )}
            </div>
            {notice && <div role="status" style={{ color: 'var(--color-secondary)', fontWeight: 700, marginBottom: '0.8rem' }}>{notice}</div>}
            {error && <div role="alert" style={{ ...ui.error, marginBottom: '0.8rem' }}>{error}</div>}

            <div style={{ display: 'grid', gap: '0.7rem' }}>
                {focused && <PledgeRow key={`focus-${focused.id}`} pledge={focused} onChanged={reload} />}
                {loading && <div style={{ ...ui.muted, textAlign: 'center', padding: '2rem' }}>Loading…</div>}
                {empty && (
                    <div style={{ ...ui.card, textAlign: 'center', padding: '2rem 1rem' }}>
                        <div style={{ fontWeight: 800, marginBottom: '0.3rem' }}>{emptyText[0]}</div>
                        <div style={ui.muted}>{emptyText[1]}</div>
                    </div>
                )}
                {!loading && asks.length > 0 && tab !== 'asks' && <h2 style={{ ...ui.sectionTitle, marginTop: '0.4rem' }}>{tab === 'review' ? 'Held asks' : 'Your asks'}</h2>}
                {!loading && asks.map((a) => (
                    <AskCard key={a.id} ask={a} onChanged={reload}
                        onPledged={(p) => setNotice(p?.status === 'review'
                            ? 'Thanks. A moderator checks it first, then the team can accept it.'
                            : 'Offer sent. The team will accept it and tell you how to hand it over.')} />
                ))}
                {!loading && shownPledges.length > 0 && asks.length > 0 && tab !== 'asks' && (
                    <h2 style={{ ...ui.sectionTitle, marginTop: '0.4rem' }}>{tab === 'review' ? 'Held pledges' : 'Offers'}</h2>
                )}
                {!loading && shownPledges.map((p) => <PledgeRow key={p.id} pledge={p} onChanged={reload} />)}
            </div>
        </div>
    );
}
