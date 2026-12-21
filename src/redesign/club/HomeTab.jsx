// Club home: what needs you (open votes), what's new, the rules, and who to team up with.
import React, { useEffect, useMemo, useState } from 'react';
import { Vote, MessageSquare, FileText, Users } from 'lucide-react';
import { Section, Card, Item, List, Chip, Button, Empty, Lead, timeAgo } from '../ui';
import * as api from '../../team/teamApi';
import { useSafeOpen, linkHost } from './shared';
import { nameOf, Person, RoleChip } from './shared';
import { useAppContext } from '../../context/AppContext';
import { IdeaRow } from '../screens/YouScreen';
import useOpenIdea from '../useOpenIdea';
import { BuildCard } from '../../build/BuildSpace';
import { buildShareLink } from '../../utils/deepLinks';
import { useFeature } from '../../features';
import { formatWhen, hostForClub, kindInfo, listEventChecks, listEvents, openEventById, whereLabel } from '../../components/volunteer/api';

// Ideas tagged club:<id> (or filed under the club's name) belong to the club.
const useClubIdeas = (club) => {
    const { ideas } = useAppContext();
    return useMemo(() => {
        const tag = `club:${String(club.id)}`.toLowerCase();
        const name = String(club.name || '').trim().toLowerCase();
        return (ideas || []).filter((i) => {
            const tags = Array.isArray(i?.tags) ? i.tags.map((t) => String(t || '').toLowerCase()) : [];
            const filed = String(i?.group || i?.clan || '').trim().toLowerCase();
            return tags.includes(tag) || (!!name && filed === name);
        });
    }, [ideas, club.id, club.name]);
};

// The next things to show up for. Leads also see their own that are waiting for a check.
const NextEvents = ({ club, canLead }) => {
    const { setCurrentPage } = useAppContext();
    const [events, setEvents] = useState([]);
    const [waiting, setWaiting] = useState([]);
    useEffect(() => {
        let live = true;
        listEvents({ groupId: club.id, limit: 3 }).then((r) => { if (live) setEvents(r); }).catch(() => {});
        if (canLead) listEventChecks('mine', club.id).then((r) => { if (live) setWaiting(r); }).catch(() => {});
        return () => { live = false; };
    }, [club.id, canLead]);
    if (!canLead && !events.length) return null;
    const toVolunteer = () => { setCurrentPage?.('volunteer'); window.scrollTo(0, 0); };
    return (
        <Section title="Next events" action={canLead ? 'Host an event' : null} onAction={() => { hostForClub(club); toVolunteer(); }} style={{ marginTop: 0 }}>
            {!events.length && !waiting.length ? <Card quiet><span className="ds-muted">Nothing planned. Two hours, one small job, and a date is enough.</span></Card> : (
                <List>
                    {events.map((e) => <Item key={e.id} lead={<span aria-hidden="true">{kindInfo(e.kind).emoji}</span>} title={e.title} meta={`${formatWhen(e.starts_at, e.ends_at)} · ${whereLabel(e)}`} onClick={() => openEventById(e.id)} />)}
                    {waiting.map((e) => <Item key={e.id} lead={<span aria-hidden="true">{kindInfo(e.kind).emoji}</span>} title={e.title} meta={formatWhen(e.starts_at, e.ends_at)} trailing={<Chip>{e.status === 'declined' ? 'Needs a change' : 'Waiting for a check'}</Chip>} onClick={toVolunteer} />)}
                </List>
            )}
        </Section>
    );
};

const HomeTab = ({ ctx }) => {
    const { club, members, rules, isMember, canLead, goTab, openProfile, message, user, spaces = true } = ctx;
    const { setDraftTitle, setDraftData, setIsFormOpen, setCurrentPage } = useAppContext();
    const openIdea = useOpenIdea();
    const eventsOn = useFeature('volunteer_days');
    const clubIdeas = useClubIdeas(club);
    const postIdea = () => {
        setDraftTitle?.('');
        setDraftData?.({ tags: [`club:${String(club.id)}`], body: '', subtitle: '', title: '', categories: ['invention'] });
        setCurrentPage?.('home');
        setIsFormOpen?.(true);
    };
    const [votes, setVotes] = useState([]);
    const [threads, setThreads] = useState([]);
    const [files, setFiles] = useState([]);
    const [plan, setPlan] = useState(null);
    const [openLink, leaveNode] = useSafeOpen();
    useEffect(() => {
        let live = true;
        if (club.kind !== 'idea_team' || !club.idea_id) { setPlan(null); return undefined; }
        api.getIdeaPlan(club.idea_id).then((p) => { if (live) setPlan(p); }).catch(() => {});
        return () => { live = false; };
    }, [club.kind, club.idea_id]);

    useEffect(() => {
        let live = true;
        // Chat, forum, files and votes open in a later wave (src/features.jsx).
        if (!spaces) return undefined;
        Promise.all([
            api.getProposals(club.id).catch(() => []),
            api.getThreads(club.id).catch(() => []),
            api.getFiles(club.id).catch(() => []),
        ]).then(([p, t, f]) => { if (live) { setVotes(p); setThreads(t); setFiles(f); } });
        return () => { live = false; };
    }, [club.id, spaces]);

    const open = votes.filter((p) => p.status === 'open' || p.status === 'sponsoring');
    const teammates = members.filter((m) => m.user_id !== user?.id && (m.profile?.open_to || []).length > 0).slice(0, 6);
    const leads = members.filter((m) => m.role !== 'member');

    return (
        <div className="ts-layout">
            <div>
                {eventsOn && <NextEvents club={club} canLead={canLead} />}
                {spaces && <Section title="Open votes" action={open.length ? 'All votes' : null} onAction={() => goTab('votes')} style={eventsOn ? undefined : { marginTop: 0 }}>
                    {open.length === 0 ? (
                        <Card quiet><span className="ds-muted">No open votes. {isMember ? 'Members can propose changes on the Votes tab.' : ''}</span></Card>
                    ) : (
                        <List>
                            {open.slice(0, 3).map((p) => (
                                <Item key={p.id} lead={<Lead tone="clubs" icon={Vote} />}
                                    title={p.title}
                                    meta={p.status === 'sponsoring' ? 'Needs a second to open voting'
                                        : `${p.yes_count + p.no_count + p.abstain_count} of ${p.eligible_count} voted · closes ${new Date(p.closes_at).toLocaleDateString()}`}
                                    trailing={<Chip tone={p.binding ? 'brand' : undefined}>{p.binding ? 'Binding' : 'Poll'}</Chip>}
                                    onClick={() => goTab('votes')} />
                            ))}
                        </List>
                    )}
                </Section>}

                {spaces && <Section title="Forum" action="Open forum" onAction={() => goTab('forum')}>
                    {threads.length === 0 ? (
                        <Empty icon="💬" title="No threads yet" action={isMember ? <Button kind="primary" onClick={() => goTab('forum')}>Start one</Button> : null}>
                            Ask a question, share a plan, or post an event.
                        </Empty>
                    ) : (
                        <List>
                            {threads.slice(0, 4).map((t) => (
                                <Item key={t.id} lead={<Lead tone="inbox" icon={MessageSquare} />}
                                    title={<>{t.pinned && <Chip tone="gold">Pinned</Chip>} {t.title}</>}
                                    meta={`${nameOf(t.author)} · ${t.reply_count} ${t.reply_count === 1 ? 'reply' : 'replies'} · ${timeAgo(t.last_activity_at)}`}
                                    onClick={() => goTab('forum')} />
                            ))}
                        </List>
                    )}
                </Section>}

                <Section title="Club ideas" action={isMember ? 'Post an idea' : null} onAction={postIdea} style={spaces ? undefined : { marginTop: 0 }}>
                    {clubIdeas.length === 0 ? (
                        <Card quiet><span className="ds-muted">No ideas filed under this club yet.{isMember ? ' Ideas you post from here are tagged to the club.' : ''}</span></Card>
                    ) : (
                        <List>{clubIdeas.slice(0, 5).map((i) => <IdeaRow key={i.id} idea={i} onOpen={openIdea} />)}</List>
                    )}
                </Section>

                {spaces && files.length > 0 && (
                    <Section title="Latest files" action="All files" onAction={() => goTab('files')}>
                        <List>
                            {files.slice(0, 3).map((f) => (
                                <Item key={f.id} lead={<Lead tone="guide" icon={FileText} />}
                                    title={f.name} meta={`${f.folder ? `${f.folder} · ` : ''}${nameOf(f.uploader)} · ${timeAgo(f.created_at)}`}
                                    onClick={() => goTab('files')} />
                            ))}
                        </List>
                    </Section>
                )}
            </div>

            <aside>
                {plan?.idea && (
                    <Card style={{ marginBottom: 'var(--s4)' }}>
                        <h3 className="ds-h3" style={{ marginTop: 0 }}>💡 Our idea</h3>
                        <button type="button" className="ds-link" style={{ fontWeight: 600, textAlign: 'left' }} onClick={() => openIdea?.(plan.idea.id)}>{plan.idea.title}</button>
                        {plan.plan?.goal && <p className="ds-small" style={{ marginBottom: 6 }}><b>Goal:</b> {plan.plan.goal}</p>}
                        {plan.total > 0 ? (
                            <>
                                <div className="ts-tally" style={{ marginTop: 8 }} aria-label={`${plan.done} of ${plan.total} tasks done`}>
                                    <span className="yes" style={{ width: `${(plan.done / plan.total) * 100}%` }} />
                                </div>
                                <p className="ds-small" style={{ marginBottom: 0 }}>{plan.done} of {plan.total} tasks done · {plan.open} open to pick up</p>
                            </>
                        ) : <p className="ds-small" style={{ marginBottom: 0 }}>No plan yet. Open the idea to add steps and tasks.</p>}
                    </Card>
                )}
                {spaces && files.some((f) => f.pinned) && (
                    <Card style={{ marginBottom: 'var(--s4)' }}>
                        <div className="ds-section-head" style={{ marginBottom: 'var(--s2)' }}>
                            <h3 className="ds-h3" style={{ margin: 0 }}>Links</h3>
                            <button type="button" className="ds-link" onClick={() => goTab('files')}>All</button>
                        </div>
                        <div className="ds-stack" style={{ '--gap': '6px' }}>
                            {files.filter((f) => f.pinned).map((f) => (
                                <button key={f.id} type="button" className="ts-pinned-link" onClick={() => openLink(f.url)}>
                                    <span aria-hidden="true">{api.LINK_KINDS[f.link_kind]?.icon || '🔗'}</span>
                                    <span className="ts-pinned-name">{f.name}</span>
                                    <span className="ds-small">{linkHost(f.url)}</span>
                                </button>
                            ))}
                        </div>
                    </Card>
                )}
                {leaveNode}
                <Card>
                    <h3 className="ds-h3" style={{ marginTop: 0 }}>About</h3>
                    <p className="ds-small" style={{ whiteSpace: 'pre-wrap' }}>{club.charter || 'No charter yet.'}</p>
                    <p className="ds-small" style={{ marginBottom: 0 }}><b>{api.GOVERNANCE[club.governance]?.label}:</b> {api.GOVERNANCE[club.governance]?.says}</p>
                </Card>
                <BuildCard spaceId={club.id} title={club.name} isMember={isMember}
                    about={String(club.charter || club.description || '').replace(/\[(category|emoji):[^\]]+\]/gi, '').replace(/\s+/g, ' ').trim().slice(0, 600)}
                    source={buildShareLink('club', club.id)} />
                <Card style={{ marginTop: 'var(--s4)' }}>
                    <div className="ds-section-head" style={{ marginBottom: 'var(--s2)' }}>
                        <h3 className="ds-h3" style={{ margin: 0 }}>Rules</h3>
                        <button type="button" className="ds-link" onClick={() => goTab('rules')}>See all</button>
                    </div>
                    {rules.length === 0 ? <span className="ds-muted ds-small">No club rules yet. The site rules apply.</span> : (
                        <ol className="ds-small" style={{ paddingLeft: '1.2em', margin: 0 }}>
                            {rules.slice(0, 4).map((r) => <li key={r.id}>{r.title}</li>)}
                        </ol>
                    )}
                </Card>
                <Card style={{ marginTop: 'var(--s4)' }}>
                    <div className="ds-section-head" style={{ marginBottom: 'var(--s2)' }}>
                        <h3 className="ds-h3" style={{ margin: 0 }}>Leads</h3>
                        <button type="button" className="ds-link" onClick={() => goTab('members')}>Everyone</button>
                    </div>
                    <div className="ds-stack" style={{ '--gap': '8px' }}>
                        {leads.map((m) => (
                            <div key={m.user_id} className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                                <Person profile={m.profile} onClick={() => openProfile(m.user_id)} />
                                <RoleChip role={m.role} title={m.title} />
                            </div>
                        ))}
                    </div>
                </Card>
                {teammates.length > 0 && (
                    <Card style={{ marginTop: 'var(--s4)' }}>
                        <h3 className="ds-h3" style={{ marginTop: 0 }}><Users size={16} style={{ verticalAlign: '-2px' }} /> Find a teammate</h3>
                        <div className="ds-stack" style={{ '--gap': '10px' }}>
                            {teammates.map((m) => (
                                <div key={m.user_id}>
                                    <div className="ds-row" style={{ '--gap': '8px', justifyContent: 'space-between' }}>
                                        <Person profile={m.profile} onClick={() => openProfile(m.user_id)} />
                                        {user && <Button size="sm" onClick={() => message(m.user_id)}>Message</Button>}
                                    </div>
                                    <div className="ts-person-reasons">
                                        {(m.profile.open_to || []).map((t) => api.OPEN_TO.find((o) => o.id === t)?.label).filter(Boolean).join(' · ')}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}
            </aside>
        </div>
    );
};

export default HomeTab;
