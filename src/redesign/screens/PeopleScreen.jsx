// People: compact horizontal cards, three or four per screen on a phone instead of one.
import React, { useEffect, useMemo, useState } from 'react';
import { MapPin, Compass } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { Page, PageHeader, SearchField, Filters, Button, Chip, Empty, Avatar, toneFor } from '../ui';
import { openShell } from '../AppShell';
import { ConnectPanel } from '../club/PeopleConnect';
import { OPEN_TO } from '../../team/teamApi';

const PeopleScreen = () => {
    const { allUsers, user, followUser, viewProfile, refreshUsers } = useAppContext();
    const [q, setQ] = useState('');
    const [vibe, setVibe] = useState('all');
    const [lookingFor, setLookingFor] = useState('any');
    const [busy, setBusy] = useState(null);

    useEffect(() => { void refreshUsers?.({ force: false, minIntervalMs: 30_000 }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

    const vibes = useMemo(() => Array.from(new Set((allUsers || []).map((u) => u?.vibe).filter(Boolean))).slice(0, 8), [allUsers]);
    const people = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return (allUsers || []).filter((u) => {
            if (!u) return false;
            if (vibe !== 'all' && u.vibe !== vibe) return false;
            if (lookingFor !== 'any' && !(u.open_to || []).includes(lookingFor)) return false;
            if (!needle) return true;
            const hay = [u.username, u.display_name, u.handle, u.jobTitle, u.job, u.bio, u.location, ...(u.skills || []), ...(u.expertise || [])].join(' ').toLowerCase();
            return hay.includes(needle);
        }).sort((a, b) => (user && a.id === user.id ? 1 : 0) - (user && b.id === user.id ? 1 : 0) || Number(b.influence || 0) - Number(a.influence || 0));
    }, [allUsers, q, vibe, lookingFor, user]);
    const openToUsed = useMemo(() => OPEN_TO.filter((o) => (allUsers || []).some((u) => (u?.open_to || []).includes(o.id))), [allUsers]);

    const follow = async (id) => {
        if (!user) { openShell('signup'); return; }
        setBusy(id);
        try { await followUser(id); } finally { setBusy(null); }
    };

    return (
        <Page>
            <PageHeader icon={Compass} title="People" subtitle="Builders, organisers and experts. Follow people to see their ideas, or connect to team up." />
            <ConnectPanel onOpenProfile={(id) => id && viewProfile(id)} />
            <div className="ds-toolbar"><SearchField value={q} onChange={setQ} placeholder="Search by name, skill or town" /></div>
            {vibes.length > 0 && (
                <div style={{ marginBottom: 'var(--s5)' }}>
                    <Filters options={[{ id: 'all', label: 'Everyone' }, ...vibes.map((v) => ({ id: v, label: v }))]} value={vibe} onChange={setVibe} />
                </div>
            )}
            {openToUsed.length > 0 && (
                <div style={{ marginBottom: 'var(--s5)' }}>
                    <Filters options={[{ id: 'any', label: 'Anyone' }, ...openToUsed]} value={lookingFor} onChange={setLookingFor} />
                </div>
            )}
            {people.length === 0 ? <Empty icon="🧭" title="Nobody matches that yet">Try a broader skill, or clear the filter.</Empty> : (
                <div className="ds-grid" style={{ '--min': '320px' }}>
                    {people.map((p) => {
                        const pTone = toneFor(p.username);
                        const isMe = user && p.id === user.id;
                        const following = !!user?.following?.includes?.(p.id);
                        const skills = ((p.expertise && p.expertise.length ? p.expertise : p.skills) || []).slice(0, 3);
                        const role = p.jobTitle || p.job || p.vibe;
                        return (
                            <article key={p.id} className="ds-card ds-person is-toned" data-tone={pTone} style={{ cursor: 'pointer' }} onClick={() => viewProfile(p.id)}>
                                <Avatar src={p.avatar} name={p.username} size={48} ring={p.borderColor || 'var(--hue)'} />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div className="ds-row" style={{ '--gap': '8px', alignItems: 'flex-start' }}>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div className="ds-item-title" style={{ fontSize: 'var(--t-md)' }}>{p.username}{isMe ? ' (you)' : ''}</div>
                                            <div className="ds-item-meta">
                                                {[role, p.location].filter(Boolean).join(' · ') || 'Member'}
                                            </div>
                                        </div>
                                        {!isMe && (
                                            <Button kind={following ? 'secondary' : 'primary'} size="sm" disabled={busy === p.id}
                                                onClick={(e) => { e.stopPropagation(); follow(p.id); }}>
                                                {following ? 'Following' : 'Follow'}
                                            </Button>
                                        )}
                                    </div>
                                    {p.bio && <p className="ds-club-desc" style={{ marginTop: 6, WebkitLineClamp: 2 }}>{p.bio}</p>}
                                    {(skills.length > 0 || (p.open_to || []).length > 0) && (
                                        <div className="ds-person-skills">
                                            {(p.open_to || []).slice(0, 2).map((t) => <Chip key={t} tone="go">{OPEN_TO.find((o) => o.id === t)?.label || t}</Chip>)}
                                            {skills.map((s) => <Chip key={s} hue={toneFor(s)}>{s}</Chip>)}
                                        </div>
                                    )}
                                    {!p.bio && !skills.length && p.location && <div className="ds-small" style={{ marginTop: 6 }}><MapPin size={12} /> {p.location}</div>}
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
        </Page>
    );
};

export default PeopleScreen;
