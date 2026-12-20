// Profile as a full page (not a floating modal): compact header with pinned
// badges, one action row, a stat strip, then tabs. Work, proof links and badges
// come from the profile showcase (src/profile/). Editing the basics still uses
// the existing profile editor.
import React, { useEffect, useMemo, useState, lazy, Suspense } from 'react';
import { ArrowLeft, Share2, MapPin, BadgeCheck } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import ShareSheet from '../../share/ShareSheet';
import IdentityPanel, { IdentityHeaderLine } from '../../components/identity/IdentityPanel';
import TrustPanel from '../../components/impact/TrustPanel';
import { useFeatures } from '../../features';
const WorkRecordPanel = lazy(() => import('../../openwork/WorkRecordPanel'));
import { Page, Tabs, List, Empty, Avatar, Button, Chip, Card, Lead, toneFor, pairFor, compact } from '../ui';
import { IdeaRow } from './YouScreen';
import useOpenIdea from '../useOpenIdea';
import { ConnectButton, OpenToCard } from '../club/PeopleConnect';
import * as showcaseApi from '../../profile/api';
import { useShowcase, topBadges, HeadBadges, HeadLinks, LinksCard, OverviewTab, WorkTab, BadgesTab } from '../../profile/Showcase';
import { useToast, useAction } from '../../profile/parts';
import { LinksSheet, ProveSheet, WorkSheet, AskSheet, GiveBadgeSheet } from '../../profile/sheets';

// The full profile editor is big and only needed when you press Edit profile.
const ProfileView = lazy(() => import('../../components/ProfileView'));

const countOf = (u, key) => Number(u?.[`${key}Count`] ?? u?.[`${key}_count`] ?? (Array.isArray(u?.[key]) ? u[key].length : 0)) || 0;
const TRUST_NAMES = { newcomer: 'New', helper: 'Helper', builder: 'Builder', pillar: 'Pillar', mentor: 'Mentor' };
const TAB_IDS = ['overview', 'work', 'trust', 'record', 'ideas', 'clubs', 'badges', 'saved'];

// ?tab=work and ?badge=finisher in a shared link open the right tab.
const startFromUrl = () => {
    try {
        const q = new URLSearchParams(window.location.search);
        const tab = q.get('tab');
        return { tab: TAB_IDS.includes(tab) ? tab : (q.get('badge') ? 'badges' : 'overview') };
    } catch {
        return { tab: 'overview' };
    }
};

const ProfileScreen = ({ userId, onClose, onNavigate }) => {
    const { user, allUsers, ideas, getProfileFresh, getSavedIdeas, getGroups, followUser, openMessenger, canModerate, isAdmin, viewProfile } = useAppContext();
    const openIdea = useOpenIdea();
    const isSelf = !userId || String(userId) === String(user?.id);
    const { isOn } = useFeatures();
    const fromContext = isSelf ? user : (allUsers || []).find((u) => String(u.id) === String(userId));
    const [fresh, setFresh] = useState(null);
    const profile = (isSelf ? user : fresh) || fromContext;
    const [tab, setTab] = useState(() => startFromUrl().tab);
    const [saved, setSaved] = useState([]);
    const [clubs, setClubs] = useState([]);
    const [editing, setEditing] = useState(false);
    const [sharing, setSharing] = useState(null); // true for the profile, or a badge
    const [sheet, setSheet] = useState(null);
    const [followBusy, setFollowBusy] = useState(false);
    const [showcase, reload] = useShowcase(profile?.id, isSelf);
    const [toast, toastNode] = useToast();
    const [run, busy] = useAction(toast);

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
        const onKey = (e) => { if (e.key === 'Escape' && !sheet && !sharing && !editing) onClose(); };
        window.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
    }, [onClose, sheet, sharing, editing]);

    // A shared badge link (/u/<id>?badge=key) opens the Badges tab and scrolls to
    // that badge. The tab and badge are then dropped from the address, so they
    // don't follow you to the next profile.
    const [linkedBadge] = useState(() => {
        try { return new URLSearchParams(window.location.search).get('badge'); } catch { return null; }
    });
    useEffect(() => {
        try {
            const url = new URL(window.location.href);
            if (!url.searchParams.has('tab') && !url.searchParams.has('badge')) return;
            url.searchParams.delete('tab');
            url.searchParams.delete('badge');
            window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
        } catch { /* nothing to do */ }
    }, []);
    useEffect(() => {
        if (!showcase || !linkedBadge) return;
        if ((showcase.badges || []).some((x) => x.key === linkedBadge)) {
            setTimeout(() => document.getElementById(`pf-badge-${linkedBadge}`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 50);
        }
    }, [showcase, linkedBadge]);

    const theirIdeas = useMemo(() => (ideas || []).filter((i) => profile && String(i.author_id) === String(profile.id)), [ideas, profile]);

    if (!profile) {
        return (
            <div className="ds-overlay"><div className="ds-overlay-bar"><button type="button" className="ds-iconbtn" onClick={onClose} aria-label="Back"><ArrowLeft size={20} /></button></div>
                <Page><Empty icon="🔎" title="Profile not found">This person may have left or changed their name.</Empty></Page></div>
        );
    }

    const skills = (Array.isArray(profile.expertise) && profile.expertise.length ? profile.expertise : profile.skills) || [];
    const oldBadges = Array.isArray(profile.badges) ? profile.badges.filter((b) => typeof b === 'string') : [];
    const following = !!user?.following?.includes?.(profile.id);
    const ring = profile.borderColor || profile.border_color;
    const [coverA, coverB] = pairFor(profile.username);
    const hasShowcase = !!showcase;
    const links = showcase?.links || [];
    const work = showcase?.work || [];
    const stats = showcase?.stats || {};
    const badgeCount = hasShowcase ? (showcase.badges || []).length : oldBadges.length;
    const name = profile.display_name || profile.username;

    const openPerson = (id) => { if (id && String(id) !== String(profile.id)) viewProfile?.(id); };
    const openIdeaById = (id) => { onClose(); openIdea(id); };
    const after = async () => { await reload(); };

    const act = (what) => {
        if (what === 'edit') setEditing(true);
        else if (what === 'links') setSheet({ type: 'links' });
        else if (what === 'work') setSheet({ type: 'work', item: null });
    };

    const cardProps = {
        busy,
        canStaff: canModerate,
        onOpenIdea: openIdeaById,
        onOpenPerson: openPerson,
        onEdit: (item) => setSheet({ type: 'work', item }),
        onProve: (item) => setSheet({ type: 'prove', target: 'work', item }),
        onAsk: (item) => setSheet({ type: 'ask', item }),
        onFeature: async (item) => { if (await run(() => showcaseApi.setFeatured(item.id, !item.featured))) await after(); },
        onDelete: async (item) => {
            if (!window.confirm(`Remove "${item.title}" from your work?`)) return;
            if (await run(() => showcaseApi.deleteWork(item.id), 'Removed.')) await after();
        },
        onAnswer: async (item, yes) => { if (await run(() => showcaseApi.answerConfirmation(item.id, yes), yes ? 'Thanks. You confirmed it.' : 'Got it. Thanks for being honest.')) await after(); },
        onStaff: async (item) => {
            const proven = item.proof_status !== 'proven';
            const note = proven ? window.prompt('What did you check? (shown with the proof)', '') : '';
            if (note === null) return;
            if (await run(() => showcaseApi.staffSetProof('work', item.id, proven, note), 'Saved.')) await after();
        },
    };

    const pinBadge = async (b) => {
        const pinned = (showcase.badges || []).filter((x) => x.pinned).map((x) => x.key);
        const next = b.pinned ? pinned.filter((k) => k !== b.key) : [...pinned, b.key].slice(0, 3);
        if (await run(() => showcaseApi.setPinnedBadges(next))) await after();
    };

    // Data for the share card preview: the same fields the server's get_profile_card returns.
    const cardData = (badge) => ({
        ...profile,
        display_name: name,
        avatar_url: profile.avatar_url || profile.avatar,
        is_verified: !!(profile.isVerified || profile.is_verified),
        followers_count: countOf(profile, 'followers'),
        ideas: stats.ideas ?? theirIdeas.length,
        impact_points: stats.impact_points ?? profile.impact_points ?? 0,
        trust_level: stats.trust_level,
        member_number: showcase?.member_number,
        featured_work: (work.find((w) => w.featured) || {}).title || null,
        badges: topBadges(showcase, 3),
        badge: badge || null,
    });

    const tabs = [
        { id: 'overview', label: 'Overview' },
        ...(hasShowcase ? [{ id: 'work', label: 'Work', count: work.length }] : []),
        { id: 'trust', label: 'Trust' },
        ...(isOn('open_work') ? [{ id: 'record', label: 'Work Record' }] : []),
        { id: 'ideas', label: 'Ideas', count: theirIdeas.length },
        { id: 'clubs', label: 'Clubs', count: clubs.length },
        { id: 'badges', label: 'Badges', count: badgeCount },
        ...(isSelf ? [{ id: 'saved', label: 'Saved', count: saved.length }] : []),
    ];
    const current = tabs.some((t) => t.id === tab) ? tab : 'overview';
    const ideaList = (rows) => <List>{rows.map((i) => <IdeaRow key={i.id} idea={i} onOpen={(x) => { onClose(); openIdea(x); }} />)}</List>;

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
                        {(profile.job || profile.location) && (
                            <div className="ds-muted" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                                {profile.job && <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{profile.job}</span>}
                                {profile.location && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}><MapPin size={13} />{profile.location}</span>}
                            </div>
                        )}
                        {profile.bio && <p style={{ margin: '10px 0 0', fontSize: 'var(--t-sm)', lineHeight: 1.5, maxWidth: '60ch' }}>{profile.bio}</p>}
                        <HeadBadges showcase={showcase} onOpen={() => setTab('badges')} />
                        <HeadLinks links={links} />
                    </div>
                    <div className="ds-profile-actions">
                        {isSelf ? (
                            <>
                                <Button kind="primary" onClick={() => setEditing(true)}>Edit profile</Button>
                                {hasShowcase && <Button kind="secondary" onClick={() => act('work')}>Add work</Button>}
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
                    <div data-tone="ideas"><button type="button" onClick={() => setTab('ideas')}><span className="ds-stat-label">Ideas</span><span className="ds-stat-value">{theirIdeas.length}</span></button></div>
                    <div data-tone="clubs"><span className="ds-stat-label">Followers</span><span className="ds-stat-value">{compact(countOf(profile, 'followers'))}</span></div>
                    {hasShowcase ? (
                        <>
                            <div data-tone="ranks"><button type="button" onClick={() => setTab('trust')}><span className="ds-stat-label">Trust</span><span className="ds-stat-value">{TRUST_NAMES[stats.trust_level] || compact(stats.trust_score)}</span></button></div>
                            <div data-tone="you"><button type="button" onClick={() => setTab('badges')}><span className="ds-stat-label">Badges</span><span className="ds-stat-value">{badgeCount}</span></button></div>
                        </>
                    ) : (
                        <>
                            <div data-tone="people"><span className="ds-stat-label">Following</span><span className="ds-stat-value">{compact(countOf(profile, 'following'))}</span></div>
                            <div data-tone="ranks"><span className="ds-stat-label">Influence</span><span className="ds-stat-value">{compact(profile.influence)}</span></div>
                        </>
                    )}
                </div>

                <div className="ds-two-col pf-cols" style={{ marginTop: 'var(--s5)', '--cols': 'minmax(0,1fr) 280px' }}>
                    <div>
                        <Tabs tabs={tabs} value={current} onChange={setTab} style={{ marginBottom: 'var(--s3)' }} />
                        {current === 'overview' && (hasShowcase ? (
                            <OverviewTab profile={profile} showcase={showcase} isSelf={isSelf} work={work} busy={busy}
                                onTab={setTab} onAct={act} cardProps={cardProps}
                                onAnswerAsk={async (itemId, yes) => { if (await run(() => showcaseApi.answerConfirmation(itemId, yes), yes ? 'Thanks. You confirmed it.' : 'Got it.')) await after(); }}
                                ideasNode={theirIdeas.length ? ideaList(theirIdeas.slice(0, 3)) : null} />
                        ) : showcase === undefined
                            ? <div className="ds-muted">Loading…</div>
                            : <TrustPanel userId={profile.id} suggestedSkills={skills} />)}
                        {current === 'work' && <WorkTab work={work} isSelf={isSelf} onAdd={() => act('work')} cardProps={cardProps} />}
                        {current === 'trust' && <TrustPanel userId={profile.id} suggestedSkills={skills} />}
                        {current === 'record' && <Suspense fallback={<div className="ds-muted">Loading…</div>}><WorkRecordPanel userId={profile.id} isSelf={isSelf} signedIn={!!user} /></Suspense>}
                        {current === 'ideas' && (theirIdeas.length
                            ? ideaList(theirIdeas)
                            : <Card quiet><Empty icon="💡" title={isSelf ? 'No ideas yet' : 'No ideas posted yet'}>{isSelf ? 'Ideas you post show up here.' : 'When they post, you will see it here.'}</Empty></Card>)}
                        {current === 'saved' && (saved.length
                            ? ideaList(saved)
                            : <Card quiet><Empty icon="🔖" title="Nothing saved">Tap save on any idea to keep it here. Only you can see this tab.</Empty></Card>)}
                        {current === 'clubs' && (clubs.length
                            ? <List>{clubs.map((c) => (
                                <div key={c.id} className="ds-item is-button" role="button" tabIndex={0}
                                    onClick={() => { try { localStorage.setItem('woi_open_club_id', String(c.id)); } catch { /* */ } onClose(); onNavigate?.('groups'); }}>
                                    <Lead tone="clubs" icon={c.badge || '🏠'} />
                                    <div className="ds-item-main"><div className="ds-item-title">{c.name}</div><div className="ds-item-meta">{c.memberCount || (c.members || []).length} members</div></div>
                                </div>))}</List>
                            : <Card quiet><Empty icon="🏠" title="Not in a club yet" /></Card>)}
                        {current === 'badges' && (hasShowcase ? (
                            <BadgesTab showcase={showcase} isSelf={isSelf} isAdmin={isAdmin} busy={busy}
                                onPin={pinBadge} onShare={(b) => setSharing(b)} onGive={() => setSheet({ type: 'give' })}
                                onRemove={async (b) => {
                                    if (!window.confirm(`Take back the ${b.name} badge?`)) return;
                                    if (await run(() => showcaseApi.removeBadge(profile.id, b.key), 'Badge taken back.')) await after();
                                }} />
                        ) : (oldBadges.length
                            ? <div className="ds-row ds-wrap">{oldBadges.map((b) => <Chip key={b} tone="gold">🏅 {b}</Chip>)}</div>
                            : <Card quiet><Empty icon="🏅" title="No badges yet">Badges come from finishing work, mentoring and leading projects.</Empty></Card>))}
                    </div>
                    <aside className="ds-stack">
                        {hasShowcase && <LinksCard links={links} isSelf={isSelf} onManage={() => setSheet({ type: 'links' })} />}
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

            {sheet?.type === 'links' && (
                <LinksSheet links={links} toast={toast} onClose={() => setSheet(null)} onChanged={after}
                    onProve={(item) => setSheet({ type: 'prove', target: 'link', item, back: 'links' })} />
            )}
            {sheet?.type === 'prove' && (
                <ProveSheet target={sheet.target} item={sheet.item} showcase={showcase} userId={profile.id} toast={toast}
                    onClose={() => setSheet(sheet.back ? { type: sheet.back } : null)} onChanged={after}
                    onAsk={(item) => setSheet({ type: 'ask', item })} onEditWork={(item) => setSheet({ type: 'work', item })} />
            )}
            {sheet?.type === 'work' && (
                <WorkSheet item={sheet.item} ideas={ideas} userId={profile.id} toast={toast} onClose={() => setSheet(null)}
                    onSaved={async (row) => {
                        const next = await reload();
                        const item = (next?.work || []).find((w) => w.id === row.id) || row;
                        // New, unproven work: show how to prove it.
                        setSheet(!sheet.item && item.proof_status !== 'proven' ? { type: 'prove', target: 'work', item } : null);
                    }} />
            )}
            {sheet?.type === 'ask' && (
                <AskSheet item={(work.find((w) => w.id === sheet.item.id)) || sheet.item} people={allUsers} selfId={profile.id} toast={toast}
                    onClose={() => setSheet(null)} onChanged={after} />
            )}
            {sheet?.type === 'give' && (
                <GiveBadgeSheet person={profile} has={(showcase?.badges || []).map((b) => b.key)} toast={toast}
                    onClose={() => setSheet(null)} onChanged={after} />
            )}

            {editing && <Suspense fallback={null}><ProfileView targetUserId={profile.id} startEditing onClose={() => { setEditing(false); void after(); }} /></Suspense>}
            {sharing && (
                <ShareSheet kind="profile" id={profile.id} isOwner={isSelf}
                    data={cardData(sharing === true ? null : sharing)}
                    query={sharing === true ? undefined : { badge: sharing.key }}
                    title={sharing === true ? (isSelf ? 'Share your profile' : 'Share this profile') : `Share your ${sharing.name} badge`}
                    onClose={() => setSharing(null)} />
            )}
            {toastNode}
        </div>
    );
};

export default ProfileScreen;
