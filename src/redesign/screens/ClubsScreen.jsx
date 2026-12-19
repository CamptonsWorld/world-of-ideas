// Clubs list: your clubs first, then discover. One clear action per card.
// Opening or creating a club hands over to the existing club page.
import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import GroupsPage, { inferClubCategories, cleanClubDescription, CLUB_CATEGORY_FILTERS, CLUB_CATEGORY_COLORS } from '../../components/GroupsPage';
import { Page, PageHeader, Section, SearchField, Filters, Button, Chip, Empty, Avatar, Notice } from '../ui';
import { openShell } from '../AppShell';
import ClubSpace from '../club/ClubSpace';
import { useFeatures } from '../../features';

const OPEN_KEY = 'woi_open_club_id';
const CREATE_KEY = 'woi_open_club_create';

const ClubCard = ({ club, members, joined, onOpen, onJoin, busy }) => {
    const color = club.color || CLUB_CATEGORY_COLORS[inferClubCategories(club)[0]] || '#d4553f';
    const cover = club.banner || club.banner_url;
    const cats = inferClubCategories(club).slice(0, 2);
    const count = club.memberCount || (club.members || []).length;
    return (
        <article className="ds-card ds-club" onClick={onOpen} style={{ cursor: 'pointer' }}>
            <div className="ds-club-cover" style={{ background: cover ? `center/cover url("${cover}")` : `linear-gradient(135deg, ${color}, ${color}88)` }}>
                <span className="ds-club-emoji">{club.badge || '🏠'}</span>
            </div>
            <div className="ds-club-body">
                <h3 className="ds-h3">{club.name}</h3>
                <p className="ds-club-desc">{cleanClubDescription(club) || 'No description yet.'}</p>
                <div className="ds-row" style={{ '--gap': '6px' }}>{cats.map((c) => <Chip key={c} color={CLUB_CATEGORY_COLORS[c]}>{c}</Chip>)}</div>
                <div className="ds-club-foot">
                    <div className="ds-facepile">{members.slice(0, 3).map((m) => <Avatar key={m.id} src={m.avatar} name={m.username} size={22} />)}</div>
                    <span className="ds-small" style={{ flex: 1 }}>{count} {count === 1 ? 'member' : 'members'}</span>
                    {joined
                        ? <Chip tone="go">Joined</Chip>
                        : <Button kind="go" size="sm" disabled={busy} onClick={(e) => { e.stopPropagation(); onJoin(); }}>Join</Button>}
                </div>
            </div>
        </article>
    );
};

const ClubsScreen = () => {
    const { user, allUsers, getGroups, joinGroup } = useAppContext();
    const spaces = useFeatures().isOn('club_spaces');
    const [clubs, setClubs] = useState([]);
    const [loaded, setLoaded] = useState(false);
    const [q, setQ] = useState('');
    const [cat, setCat] = useState('All');
    const [busy, setBusy] = useState(null);
    // An open club shows its team space; creating a club still uses the existing form.
    const [openId, setOpenId] = useState(() => {
        try { return localStorage.getItem(OPEN_KEY) || null; } catch { return null; }
    });
    const [notice, setNotice] = useState('');
    const [proposalId] = useState(() => new URLSearchParams(window.location.search).get('proposal'));
    const [hosting, setHosting] = useState(() => {
        try { return Boolean(localStorage.getItem(CREATE_KEY)); } catch { return false; }
    });
    // A deep link (/?club=) can arrive while this screen is already showing.
    useEffect(() => {
        try { localStorage.removeItem(OPEN_KEY); } catch { /* private mode */ }
        const t = setInterval(() => {
            try {
                const id = localStorage.getItem(OPEN_KEY);
                if (id) { localStorage.removeItem(OPEN_KEY); setHosting(false); setOpenId(id); }
            } catch { /* private mode */ }
        }, 500);
        return () => clearInterval(t);
    }, []);

    const load = async (force = false) => {
        const rows = await getGroups?.(force ? { force: true } : undefined);
        setClubs(Array.isArray(rows) ? rows : []);
        setLoaded(true);
    };
    useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

    const usersById = useMemo(() => new Map((allUsers || []).map((u) => [u.id, u])), [allUsers]);
    const filtered = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return clubs.filter((c) => (cat === 'All' || inferClubCategories(c).includes(cat))
            && (!needle || `${c.name} ${c.description}`.toLowerCase().includes(needle)));
    }, [clubs, q, cat]);
    const isMember = (c) => !!user && (c.members || []).includes(user.id);
    const mine = filtered.filter(isMember);
    const others = filtered.filter((c) => !isMember(c));

    if (openId) {
        return <ClubSpace key={openId} clubId={openId} initialTab={proposalId ? 'votes' : undefined} initialProposal={proposalId}
            onBack={() => { setOpenId(null); void load(true); window.scrollTo(0, 0); }} />;
    }
    if (hosting) {
        return <GroupsPage onBack={() => { setHosting(false); void load(true); window.scrollTo(0, 0); }}
            onCreated={(club) => { setHosting(false); setOpenId(club.id); window.scrollTo(0, 0); }} />;
    }

    const open = (club) => { setOpenId(String(club.id)); window.scrollTo(0, 0); };
    const create = () => {
        if (!user) { openShell('signup'); return; }
        try { localStorage.setItem(CREATE_KEY, '1'); } catch { /* */ }
        setHosting(true);
    };
    const join = async (club) => {
        if (!user) { openShell('signup'); return; }
        setBusy(club.id);
        try {
            const res = await joinGroup(club.id, user.id);
            if (res && res.success === false) setNotice(res.reason || 'Could not join this club. Please try again.');
            else if (res?.requested) setNotice(res.reason);
            await load(true);
        } finally { setBusy(null); }
    };
    const card = (c) => (
        <ClubCard key={c.id} club={c} joined={isMember(c)} busy={busy === c.id}
            members={(c.members || []).map((id) => usersById.get(id)).filter(Boolean)}
            onOpen={() => open(c)} onJoin={() => join(c)} />
    );

    return (
        <Page>
            <PageHeader icon={Users} title="Clubs" subtitle={spaces ? 'Small teams working on the same cause. Each club has chat, a forum, shared files, rules and votes.' : 'Small teams working on the same cause, with their own ideas, members and rules.'}
                actions={<Button kind="primary" onClick={create}><Plus size={16} /> New club</Button>} />
            <div className="ds-toolbar">
                <SearchField value={q} onChange={setQ} placeholder="Search clubs" />
            </div>
            <div style={{ marginBottom: 'var(--s5)' }}><Filters options={CLUB_CATEGORY_FILTERS} value={cat} onChange={setCat} /></div>

            {!loaded ? <div className="ds-muted">Loading clubs…</div> : filtered.length === 0 ? (
                <Empty icon="🏠" title={q || cat !== 'All' ? 'No clubs match' : 'No clubs yet'} action={<Button kind="primary" onClick={create}>Start the first one</Button>}>
                    Clubs are a good way to keep a few people working on one cause.
                </Empty>
            ) : (
                <>
                    {mine.length > 0 && (
                        <Section title="Your clubs" tone="clubs" style={{ marginTop: 0 }}>
                            <div className="ds-grid" style={{ '--min': '260px' }}>{mine.map(card)}</div>
                        </Section>
                    )}
                    {others.length > 0 && (
                        <Section title={mine.length ? 'Discover' : null} style={mine.length ? undefined : { marginTop: 0 }}>
                            <div className="ds-grid" style={{ '--min': '260px' }}>{others.map(card)}</div>
                        </Section>
                    )}
                </>
            )}
            <Notice text={notice} onClose={() => setNotice('')} />
        </Page>
    );
};

export default ClubsScreen;
