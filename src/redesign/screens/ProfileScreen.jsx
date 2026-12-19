// Profile as a full page (not a floating modal): compact header, one action row,
// a stat strip, then tabs. Editing still uses the existing profile editor.
import React, { useEffect, useMemo, useState, lazy, Suspense } from 'react';
import { ArrowLeft, Share2, MapPin, BadgeCheck } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import ShareSheet from '../../share/ShareSheet';
import IdentityPanel, { IdentityHeaderLine } from '../../components/identity/IdentityPanel';
import TrustPanel from '../../components/impact/TrustPanel';
import { Page, Tabs, List, Empty, Avatar, Button, Chip, Card, Lead, toneFor, pairFor, compact } from '../ui';
import { IdeaRow } from './YouScreen';
import useOpenIdea from '../useOpenIdea';
import { ConnectButton, OpenToCard } from '../club/PeopleConnect';

// The full profile editor is big and only needed when you press Edit profile.
const ProfileView = lazy(() => import('../../components/ProfileView'));

const countOf = (u, key) => Number(u?.[`${key}Count`] ?? u?.[`${key}_count`] ?? (Array.isArray(u?.[key]) ? u[key].length : 0)) || 0;

const ProfileScreen = ({ userId, onClose, onNavigate }) => {
    const { user, allUsers, ideas, getProfileFresh, getSavedIdeas, getGroups, followUser, openMessenger, canModerate } = useAppContext();
    const openIdea = useOpenIdea();
    const isSelf = !userId || String(userId) === String(user?.id);
    const fromContext = isSelf ? user : (allUsers || []).find((u) => String(u.id) === String(userId));
    const [fresh, setFresh] = useState(null);
    const profile = (isSelf ? user : fresh) || fromContext;
    const [tab, setTab] = useState('trust');
    const [saved, setSaved] = useState([]);
    const [clubs, setClubs] = useState([]);
    const [editing, setEditing] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [followBusy, setFollowBusy] = useState(false);

    useEffect(() => {
        let active = true;
        setFresh(null);
        if (!isSelf && userId && getProfileFresh) Promise.resolve(getProfileFresh(userId)).then((p) => { if (active && p) setFresh(p); });
        if (isSelf && getSavedIdeas) Promise.resolve(getSavedIdeas()).then((rows) => { if (active) setSaved(Array.isArray(rows) ? rows : []); });
        Promise.resolve(getGroups?.()).then((g) => { if (active) setClubs((g || []).filter((c) => (c.members || []).includes(userId || user?.id))); }).catch(() => {});
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId, isSelf]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
    }, [onClose]);

    const theirIdeas = useMemo(() => (ideas || []).filter((i) => profile && String(i.author_id) === String(profile.id)), [ideas, profile]);

    if (!profile) {
        return (
            <div className="ds-overlay"><div className="ds-overlay-bar"><button type="button" className="ds-iconbtn" onClick={onClose} aria-label="Back"><ArrowLeft size={20} /></button></div>
                <Page><Empty icon="🔎" title="Profile not found">This person may have left or changed their name.</Empty></Page></div>
        );
    }

    const skills = (Array.isArray(profile.expertise) && profile.expertise.length ? profile.expertise : profile.skills) || [];
    const badges = Array.isArray(profile.badges) ? profile.badges : [];
    const following = !!user?.following?.includes?.(profile.id);
    const ring = profile.borderColor || profile.border_color;
    const [coverA, coverB] = pairFor(profile.username);

    const tabs = [
        { id: 'trust', label: 'Trust' },
        { id: 'ideas', label: 'Ideas', count: theirIdeas.length },
        { id: 'clubs', label: 'Clubs', count: clubs.length },
        ...(isSelf ? [{ id: 'saved', label: 'Saved', count: saved.length }] : []),
        { id: 'badges', label: 'Badges', count: badges.length },
    ];

    return (
        <div className="ds-overlay" role="dialog" aria-label={`${profile.username}'s profile`}>
            <div className="ds-overlay-bar">
                <button type="button" className="ds-iconbtn" onClick={onClose} aria-label="Back"><ArrowLeft size={20} /></button>
                <strong style={{ flex: 1, fontSize: 'var(--t-md)' }}>{isSelf ? 'Your profile' : profile.username}</strong>
                <button type="button" className="ds-iconbtn" onClick={() => setSharing(true)} aria-label="Share profile"><Share2 size={18} /></button>
            </div>

            <Page style={{ maxWidth: 1080 }}>
                <div className="ds-profile-cover" aria-hidden="true" style={{ '--p1': `var(--c-${coverA})`, '--p2': `var(--c-${coverB})` }} />
                <div className="ds-profile-head">
                    <span className="ds-only-desktop"><Avatar src={profile.avatar} name={profile.username} size={96} ring={ring} /></span>
                    <span className="ds-only-mobile"><Avatar src={profile.avatar} name={profile.username} size={64} ring={ring} /></span>
                    <div className="ds-profile-text" style={{ minWidth: 0 }}>
                        <h1 className="ds-profile-name">{profile.username}{profile.isVerified && <BadgeCheck size={20} color="var(--info)" aria-label="Verified" />}</h1>
                        <IdentityHeaderLine profileUser={profile} />
                        {profile.location && <div className="ds-muted" style={{ display: 'flex', alignItems: 'center', gap: 3, marginTop: 4 }}><MapPin size={13} />{profile.location}</div>}
                        {profile.bio && <p style={{ margin: '10px 0 0', fontSize: 'var(--t-sm)', lineHeight: 1.5, maxWidth: '60ch' }}>{profile.bio}</p>}
                    </div>
                    <div className="ds-profile-actions">
                        {isSelf ? (
                            <>
                                <Button kind="primary" onClick={() => setEditing(true)}>Edit profile</Button>
                                <Button kind="secondary" onClick={() => setSharing(true)}>Share</Button>
                                {canModerate && <Button kind="ghost" onClick={() => { onClose(); onNavigate?.('admin'); }}>Moderation</Button>}
                            </>
                        ) : (
                            <>
                                <Button kind={following ? 'secondary' : 'primary'} disabled={followBusy || !user}
                                    onClick={async () => { setFollowBusy(true); try { await followUser(profile.id); } finally { setFollowBusy(false); } }}>
                                    {following ? 'Following' : 'Follow'}
                                </Button>
                                <ConnectButton personId={profile.id} person={profile} />
                                <Button kind="secondary" disabled={!user} onClick={() => { onClose(); openMessenger?.(profile.id); }}>Message</Button>
                            </>
                        )}
                    </div>
                </div>

                <div className="ds-statstrip" style={{ marginTop: 'var(--s5)' }}>
                    <div data-tone="ideas"><span className="ds-stat-label">Ideas</span><span className="ds-stat-value">{theirIdeas.length}</span></div>
                    <div data-tone="clubs"><span className="ds-stat-label">Followers</span><span className="ds-stat-value">{compact(countOf(profile, 'followers'))}</span></div>
                    <div data-tone="people"><span className="ds-stat-label">Following</span><span className="ds-stat-value">{compact(countOf(profile, 'following'))}</span></div>
                    <div data-tone="ranks"><span className="ds-stat-label">Influence</span><span className="ds-stat-value">{compact(profile.influence)}</span></div>
                </div>

                <div className="ds-two-col" style={{ marginTop: 'var(--s5)', '--cols': 'minmax(0,1fr) 280px' }}>
                    <div>
                        <Tabs tabs={tabs} value={tab} onChange={setTab} style={{ marginBottom: 'var(--s3)' }} />
                        {tab === 'trust' && <TrustPanel userId={profile.id} suggestedSkills={skills} />}
                        {tab === 'ideas' && (theirIdeas.length
                            ? <List>{theirIdeas.map((i) => <IdeaRow key={i.id} idea={i} onOpen={(x) => { onClose(); openIdea(x); }} />)}</List>
                            : <Card quiet><Empty icon="💡" title={isSelf ? 'No ideas yet' : 'No ideas posted yet'}>{isSelf ? 'Ideas you post show up here.' : 'When they post, you will see it here.'}</Empty></Card>)}
                        {tab === 'saved' && (saved.length
                            ? <List>{saved.map((i) => <IdeaRow key={i.id} idea={i} onOpen={(x) => { onClose(); openIdea(x); }} />)}</List>
                            : <Card quiet><Empty icon="🔖" title="Nothing saved">Tap save on any idea to keep it here. Only you can see this tab.</Empty></Card>)}
                        {tab === 'clubs' && (clubs.length
                            ? <List>{clubs.map((c) => (
                                <div key={c.id} className="ds-item is-button" role="button" tabIndex={0}
                                    onClick={() => { try { localStorage.setItem('woi_open_club_id', String(c.id)); } catch { /* */ } onClose(); onNavigate?.('groups'); }}>
                                    <Lead tone="clubs" icon={c.badge || '🏠'} />
                                    <div className="ds-item-main"><div className="ds-item-title">{c.name}</div><div className="ds-item-meta">{c.memberCount || (c.members || []).length} members</div></div>
                                </div>))}</List>
                            : <Card quiet><Empty icon="🏠" title="Not in a club yet" /></Card>)}
                        {tab === 'badges' && (badges.length
                            ? <div className="ds-row ds-wrap">{badges.map((b) => <Chip key={b} tone="gold">🏅 {b}</Chip>)}</div>
                            : <Card quiet><Empty icon="🏅" title="No badges yet">Badges come from finishing work, mentoring and leading projects.</Empty></Card>)}
                    </div>
                    <aside className="ds-stack">
                        <OpenToCard profile={profile} isSelf={isSelf} />
                        <Card>
                            <h3 className="ds-h3" style={{ marginBottom: 10 }}>Skills</h3>
                            {skills.length ? <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>{skills.map((s) => <Chip key={s} hue={toneFor(s)}>{s}</Chip>)}</div>
                                : <div className="ds-small">{isSelf ? 'Add skills so people can find you for tasks.' : 'No skills listed.'}</div>}
                        </Card>
                        {user && (
                            <Card>
                                <h3 className="ds-h3" style={{ marginBottom: 10 }}>{isSelf ? 'Identity' : 'Safety'}</h3>
                                <div className="ds-stack" style={{ '--gap': '8px' }}><IdentityPanel profileUser={profile} isSelf={isSelf} /></div>
                            </Card>
                        )}
                    </aside>
                </div>
            </Page>

            {editing && <Suspense fallback={null}><ProfileView targetUserId={profile.id} startEditing onClose={() => setEditing(false)} /></Suspense>}
            {sharing && (
                <ShareSheet kind="profile" id={profile.id} data={profile} isOwner={isSelf}
                    title={isSelf ? 'Share your profile' : 'Share this profile'} onClose={() => setSharing(false)} />
            )}
        </div>
    );
};

export default ProfileScreen;
