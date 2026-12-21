// Clubs list: your clubs first, then real clubs to join, then demo clubs as
// models to copy (nobody is in those, so they have no Join). One clear action per card.
// Opening a club shows its team space; starting one shows the create form.
// An open club is in the address bar (?club=<id>), so Back closes it.
import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { inferClubCategories, cleanClubDescription, CLUB_CATEGORY_FILTERS, CLUB_CATEGORY_COLORS } from '../../components/GroupsPage';
import { Page, PageHeader, Section, SearchField, Filters, Button, Chip, Empty, Avatar, Notice } from '../ui';
import ClubSpace from '../club/ClubSpace';
import CreateClub from '../club/CreateClub';
import ReadyMade from '../club/ReadyMade';
import { CLUB_KINDS } from '../../team/teamApi';
import { useFeatures } from '../../features';
import { askToJoin } from '../../auth/joinPrompt';
import { showAfterJoin } from '../../join/api';

const TYPE_FILTERS = ['All types', ...Object.values(CLUB_KINDS).map((k) => k.label)];
const kindOfLabel = (label) => Object.entries(CLUB_KINDS).find(([, k]) => k.label === label)?.[0];
const LINK_PARAMS = ['club', 'tab', 'proposal'];
const urlWithout = (params) => {
    const url = new URL(window.location.href);
    params.forEach((p) => url.searchParams.delete(p));
    return `${url.pathname}${url.search}${url.hash}`;
};

const OPEN_KEY = 'woi_open_club_id';
const CREATE_KEY = 'woi_open_club_create';
const START_KEY = 'woi_open_start'; // links like /?start=church

const ClubCard = ({ club, members, joined, onOpen, onJoin, onCopy, busy }) => {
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
                <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                    {club.kind && club.kind !== 'cause' && CLUB_KINDS[club.kind] && <Chip>{CLUB_KINDS[club.kind].icon} {CLUB_KINDS[club.kind].label}{club.place ? ` · ${club.place}` : ''}</Chip>}
                    {club.posting === 'closed' && <Chip>Read-only</Chip>}
                    {cats.map((c) => <Chip key={c} color={CLUB_CATEGORY_COLORS[c]}>{c}</Chip>)}
                </div>
                <div className="ds-club-foot">
                    <div className="ds-facepile">{members.slice(0, 3).map((m) => <Avatar key={m.id} src={m.avatar} name={m.username} size={22} />)}</div>
                    <span className="ds-small" style={{ flex: 1 }}>{count} {count === 1 ? 'member' : 'members'}</span>
                    {joined
                        ? <Chip tone="go">Joined</Chip>
                        : club.is_seed ? <Button size="sm" onClick={(e) => { e.stopPropagation(); onCopy(); }}>Start one like this</Button>
                        : club.posting === 'closed' ? null
                            : <Button kind="go" size="sm" disabled={busy} onClick={(e) => { e.stopPropagation(); onJoin(); }}>Join</Button>}
                </div>
            </div>
        </article>
    );
};

const ClubsScreen = () => {
    const { user, allUsers, getGroups, joinGroup } = useAppContext();
    const { isOn } = useFeatures();
    const spaces = isOn('club_spaces');
    const readyMade = isOn('ready_made_clubs');
    const [clubs, setClubs] = useState([]);
    const [loaded, setLoaded] = useState(false);
    const [q, setQ] = useState('');
    const [cat, setCat] = useState('All');
    const [type, setType] = useState('All types');
    const [busy, setBusy] = useState(null);
    // An open club shows its team space; "New club" shows the create form.
    const [openId, setOpenId] = useState(() => {
        try { return localStorage.getItem(OPEN_KEY) || null; } catch { return null; }
    });
    const [notice, setNotice] = useState('');
    const [proposalId] = useState(() => new URLSearchParams(window.location.search).get('proposal'));
    // Links from notifications can name a tab: /?club=<id>&tab=chat.
    const [linkTab] = useState(() => new URLSearchParams(window.location.search).get('tab'));
    const [hosting, setHosting] = useState(() => {
        try { return Boolean(localStorage.getItem(CREATE_KEY)); } catch { return false; }
    });
    // The form for a group that already exists: null, or the kind of group ('' when they pick).
    const [starting, setStarting] = useState(() => {
        try { return localStorage.getItem(START_KEY); } catch { return null; }
    });
    // A deep link (/?club=) can arrive while this screen is already showing.
    useEffect(() => {
        try { localStorage.removeItem(OPEN_KEY); localStorage.removeItem(CREATE_KEY); localStorage.removeItem(START_KEY); } catch { /* private mode */ }
        const t = setInterval(() => {
            try {
                const id = localStorage.getItem(OPEN_KEY);
                if (id) { localStorage.removeItem(OPEN_KEY); setHosting(false); setOpenId(id); }
                const start = localStorage.getItem(START_KEY);
                if (start !== null) { localStorage.removeItem(START_KEY); setOpenId(null); setHosting(false); setStarting(start); }
                if (localStorage.getItem(CREATE_KEY)) { localStorage.removeItem(CREATE_KEY); setOpenId(null); setHosting(true); }
            } catch { /* private mode */ }
        }, 500);
        return () => clearInterval(t);
    }, []);

    // Keep the open club in the address bar, so Back closes it and the link can be shared.
    useEffect(() => {
        if (!openId) return;
        if (new URLSearchParams(window.location.search).get('club') === openId) return;
        const url = new URL(window.location.href);
        url.searchParams.set('club', openId);
        url.searchParams.delete('tab');
        url.searchParams.delete('proposal');
        window.history.pushState({ woiClub: openId }, '', `${url.pathname}${url.search}${url.hash}`);
    }, [openId]);
    useEffect(() => {
        const onPop = () => {
            const id = new URLSearchParams(window.location.search).get('club');
            setOpenId((cur) => (id ? cur : null));
        };
        window.addEventListener('popstate', onPop);
        // Leaving the clubs page drops the club from the address bar.
        return () => {
            window.removeEventListener('popstate', onPop);
            if (new URLSearchParams(window.location.search).get('club')) window.history.replaceState(window.history.state, '', urlWithout(LINK_PARAMS));
        };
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
        const kind = kindOfLabel(type);
        return clubs.filter((c) => (cat === 'All' || inferClubCategories(c).includes(cat))
            && (!kind || (c.kind || 'cause') === kind)
            && (!needle || `${c.name} ${c.description} ${c.place || ''}`.toLowerCase().includes(needle)));
    }, [clubs, q, cat, type]);
    const isMember = (c) => !!user && (c.members || []).includes(user.id);
    const mine = filtered.filter(isMember);
    const others = filtered.filter((c) => !isMember(c) && !c.is_seed);
    const models = filtered.filter((c) => !isMember(c) && c.is_seed);

    const closeClub = () => {
        if (window.history.state?.woiClub) window.history.back();
        else window.history.replaceState(window.history.state, '', urlWithout(LINK_PARAMS));
        setOpenId(null); void load(true); window.scrollTo(0, 0);
    };
    if (openId) {
        return <ClubSpace key={openId} clubId={openId} initialTab={proposalId ? 'votes' : (linkTab || undefined)} initialProposal={proposalId}
            onBack={closeClub} />;
    }
    if (starting !== null && readyMade) {
        const done = () => { setStarting(null); window.scrollTo(0, 0); };
        return <ReadyMade kind={starting} onBack={() => { done(); void load(true); }} onOpenClub={(id) => { done(); setOpenId(String(id)); }} />;
    }
    if (hosting) {
        const done = () => setHosting(false);
        return <CreateClub onBack={() => { done(); void load(true); window.scrollTo(0, 0); }}
            onOpenClub={(id) => { done(); setOpenId(String(id)); window.scrollTo(0, 0); }}
            onCreated={(club) => { done(); setOpenId(club.id); window.scrollTo(0, 0); }} />;
    }

    const open = (club) => { setOpenId(String(club.id)); window.scrollTo(0, 0); };
    const create = () => {
        if (!user) { askToJoin('Join to start a club. It’s free.', { page: 'groups' }); return; }
        setHosting(true);
    };
    const join = async (club) => {
        if (!user) { askToJoin(`Join to be part of ${club.name}. It’s free.`, { club: club.id }); return; }
        setBusy(club.id);
        try {
            const res = await joinGroup(club.id, user.id);
            if (res && res.success === false) setNotice(res.reason || 'Could not join this club. Please try again.');
            else if (res?.requested) setNotice(res.reason);
            else showAfterJoin({ kind: 'club', id: club.id, title: club.name });
            await load(true);
        } finally { setBusy(null); }
    };
    const card = (c) => (
        <ClubCard key={c.id} club={c} joined={isMember(c)} busy={busy === c.id}
            members={(c.members || []).map((id) => usersById.get(id)).filter(Boolean)}
            onOpen={() => open(c)} onJoin={() => join(c)} onCopy={create} />
    );

    return (
        <Page>
            <PageHeader icon={Users} title="Clubs" subtitle={spaces ? 'Small teams working on the same cause. Each club has chat, a forum, shared files, rules and votes.' : 'Small teams working on the same cause, with their own ideas, members and rules.'}
                actions={<Button kind="primary" onClick={create}><Plus size={16} /> New club</Button>} />
            {readyMade && (
                <div className="ds-card rm-strip">
                    <div>
                        <h2 className="ds-h3">Already part of a church, co-op, run club or cleanup crew?</h2>
                        <p className="ds-muted">Get a page and a first event that are ready to go. It takes about two minutes.</p>
                    </div>
                    <Button onClick={() => { setStarting(''); window.scrollTo(0, 0); }}>Set up our page</Button>
                </div>
            )}
            <div className="ds-toolbar">
                <SearchField value={q} onChange={setQ} placeholder="Search clubs" />
            </div>
            <div style={{ marginBottom: 'var(--s3)' }}><Filters options={CLUB_CATEGORY_FILTERS} value={cat} onChange={setCat} /></div>
            <div style={{ marginBottom: 'var(--s5)' }}><Filters options={TYPE_FILTERS} value={type} onChange={setType} /></div>

            {!loaded ? <div className="ds-muted">Loading clubs…</div> : filtered.length === 0 ? (
                <Empty icon="🏠" title={q || cat !== 'All' || type !== 'All types' ? 'No clubs match' : 'No clubs yet'} action={<Button kind="primary" onClick={create}>Start the first one</Button>}>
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
                    {models.length > 0 && (
                        <Section title="Start one like these" style={mine.length || others.length ? undefined : { marginTop: 0 }}>
                            <p className="ds-muted" style={{ margin: '0 0 var(--s4)' }}>Look around inside, then start your own with people you know.</p>
                            <div className="ds-grid" style={{ '--min': '260px' }}>{models.map(card)}</div>
                        </Section>
                    )}
                </>
            )}
            <Notice text={notice} onClose={() => setNotice('')} />
        </Page>
    );
};

export default ClubsScreen;
