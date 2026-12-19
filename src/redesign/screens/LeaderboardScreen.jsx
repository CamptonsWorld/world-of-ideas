// Leaderboard: a podium for the top three, a plain ranked list for the rest.
import React, { useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { categoryLabel } from '../../data/categories';
import { Trophy, Lightbulb } from 'lucide-react';
import { Page, PageHeader, Tabs, List, Item, Avatar, Empty, Lead, compact } from '../ui';
import useOpenIdea from '../useOpenIdea';
import Scoreboard from '../../components/impact/Scoreboard';
import SpreadBoard from '../../components/impact/SpreadBoard';
import { useFeatures } from '../../features';

// /?board=spread (from Spread notifications) opens a tab here.
const BOARD_KEY = 'woi_open_board';
const BOARD_ALIASES = { users: 'people', groups: 'clubs' };
const BOARD_TABS = ['impact', 'spread', 'people', 'ideas', 'clubs'];
const takeBoard = () => {
    try {
        const raw = localStorage.getItem(BOARD_KEY);
        const tab = BOARD_ALIASES[raw] || raw;
        return BOARD_TABS.includes(tab) ? tab : null;
    } catch { return null; }
};
const clearBoard = () => { try { localStorage.removeItem(BOARD_KEY); } catch { /* private mode */ } };

const MEDALS = ['🥇', '🥈', '🥉'];

const Podium = ({ rows }) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 'var(--s3)', marginBottom: 'var(--s4)', alignItems: 'end' }}>
        {[1, 0, 2].map((i) => rows[i] && (
            <button key={rows[i].key} type="button" className="ds-card ds-podium" data-tone="custom" data-place={i + 1} onClick={rows[i].onClick}
                style={{ textAlign: 'center', cursor: 'pointer', font: 'inherit', color: 'inherit', paddingTop: i === 0 ? 'var(--s5)' : 'var(--s4)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span style={{ fontSize: i === 0 ? 28 : 22 }} aria-label={`Rank ${i + 1}`}>{MEDALS[i]}</span>
                {rows[i].lead}
                <span className="ds-item-title" style={{ maxWidth: '100%' }}>{rows[i].title}</span>
                <span className="ds-stat-value" style={{ fontSize: 'var(--t-lg)' }}>{rows[i].value}</span>
                <span className="ds-small">{rows[i].unit}</span>
            </button>
        ))}
    </div>
);

const LeaderboardScreen = () => {
    const { getLeaderboard, viewProfile, setCurrentPage } = useAppContext();
    const openIdea = useOpenIdea();
    const [data, setData] = useState(null);
    const [pickedTab, setTab] = useState(() => takeBoard() || 'impact');
    // The Spread tab stays hidden until its wave opens (src/features.jsx).
    const spreadOn = useFeatures().isOn('spread_score');
    const tab = pickedTab === 'spread' && !spreadOn ? 'impact' : pickedTab;

    useEffect(() => {
        clearBoard();
        const onOpen = () => { const t = takeBoard(); clearBoard(); if (t) setTab(t); };
        window.addEventListener('woi-open-board', onOpen);
        return () => window.removeEventListener('woi-open-board', onOpen);
    }, []);

    useEffect(() => {
        let active = true;
        Promise.resolve(getLeaderboard?.()).then((d) => { if (active) setData(d || { topUsers: [], topIdeas: [], topGroups: [] }); });
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const rows = !data ? [] : tab === 'people'
        ? data.topUsers.map((u) => ({ key: u.id, lead: <Avatar src={u.avatar} name={u.username} size={40} />, title: u.username, meta: u.vibe || u.location || '', value: compact(u.influence), unit: 'influence', onClick: () => viewProfile(u.id) }))
        : tab === 'ideas'
            ? data.topIdeas.map((i) => ({ key: i.id, lead: <Lead tone="ideas" icon={Lightbulb} />, title: i.title, meta: (i.category || i.type) ? categoryLabel(i.category || i.type) : '', value: compact(i.votes), unit: 'votes', onClick: () => openIdea(i.id) }))
            : data.topGroups.map((g) => ({ key: g.id, lead: <Lead tone="clubs" icon={g.badge || '🏠'} />, title: g.name, meta: `${(g.members || []).length} members`, value: compact((g.members || []).length), unit: 'members', onClick: () => { try { localStorage.setItem('woi_open_club_id', String(g.id)); } catch { /* */ } setCurrentPage('groups'); } }));

    return (
        <Page style={{ maxWidth: 960 }}>
            <PageHeader icon={Trophy} title="Leaderboard" subtitle="The people, ideas and clubs moving things forward." />
            <Tabs value={tab} onChange={setTab} style={{ marginBottom: 'var(--s4)' }} tabs={[
                { id: 'impact', label: 'Doing good' },
                ...(spreadOn ? [{ id: 'spread', label: 'Spreading ideas' }] : []),
                { id: 'people', label: 'People' }, { id: 'ideas', label: 'Ideas' }, { id: 'clubs', label: 'Clubs' },
            ]} />
            {tab === 'impact' ? <Scoreboard /> : tab === 'spread' ? <SpreadBoard /> : !data ? <div className="ds-muted">Loading…</div> : rows.length === 0 ? <Empty icon="🏆" title="Nothing ranked yet" /> : (
                <>
                    {rows.length >= 3 && <Podium rows={rows} />}
                    <List>
                        {rows.slice(rows.length >= 3 ? 3 : 0).map((r, idx) => (
                            <Item key={r.key} onClick={r.onClick}
                                lead={<><span className="ds-rank">{idx + (rows.length >= 3 ? 4 : 1)}</span>{r.lead}</>}
                                title={r.title} meta={r.meta}
                                trailing={<div style={{ textAlign: 'right' }}><div className="ds-h3" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.value}</div><div className="ds-small">{r.unit}</div></div>} />
                        ))}
                    </List>
                </>
            )}
        </Page>
    );
};

export default LeaderboardScreen;
