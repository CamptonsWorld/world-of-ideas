// Groups to join and people to follow, as two short lists. The welcome and Home
// show the same rows, so what you see in one place is what you get in the other.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useFeature } from '../features';
import { Avatar, Button, Lead, go } from '../redesign/ui';
import { STARTERS } from '../redesign/club/starters';
import { rankClubs, rankPeople } from './picks';
import './onboarding.css';

const oneLine = (s) => String(s || '').replace(/[#*_>`]/g, '').replace(/\s+/g, ' ').trim();
const membersOf = (club) => { const n = (club.members || []).length; return n > 1 ? `${n} members` : 'New club'; };

/** Real groups and people for these topics. Rows stay put when someone follows them. */
export function useSuggestions(interests, { clubs: clubCount = 3, people: peopleCount = 3 } = {}) {
    const { user, allUsers, refreshUsers, getGroups } = useAppContext();
    const [clubs, setClubs] = useState(null);
    useEffect(() => {
        let live = true;
        void refreshUsers?.({ force: false, minIntervalMs: 30_000 });
        Promise.resolve(getGroups?.()).then((rows) => live && setClubs(Array.isArray(rows) ? rows : [])).catch(() => live && setClubs([]));
        return () => { live = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id]);
    // Whom they followed before this list was drawn; anyone followed from it stays on it.
    const before = useRef({ id: null, following: [] });
    if (user?.id && before.current.id !== user.id && Array.isArray(user.following)) before.current = { id: user.id, following: user.following };
    return useMemo(() => ({
        loading: clubs === null,
        clubs: rankClubs(clubs || [], { interests, userId: user?.id }).slice(0, clubCount),
        people: rankPeople(allUsers || [], { interests, userId: user?.id, following: user?.id ? before.current.following : [] }).slice(0, peopleCount),
    }), [clubs, allUsers, interests, user?.id, clubCount, peopleCount]);
}

function Row({ lead, name, meta, onOpen, children }) {
    return (
        <li className="sg-row">
            {lead}
            <div className="sg-text">
                {onOpen ? <button type="button" className="sg-name" onClick={onOpen}>{name}</button> : <p className="sg-name">{name}</p>}
                {meta && <p className="sg-meta" dir="auto">{meta}</p>}
            </div>
            {children}
        </li>
    );
}

export function GroupList({ clubs, follow, onStart }) {
    const ready = useFeature('ready_made_clubs');
    return (
        <>
            {clubs.length > 0 && (
                <ul className="sg-list">
                    {clubs.map(({ item, reason }) => {
                        const state = follow.stateOf('club', item);
                        return (
                            <Row key={item.id} name={item.name} meta={reason || [membersOf(item), oneLine(item.description)].filter(Boolean).join(' · ')}
                                lead={<Lead tone="clubs" icon={item.badge || '🏠'} />}>
                                <Button kind={state ? 'secondary' : 'primary'} size="sm" aria-pressed={!!state} aria-label={`Join ${item.name}`} disabled={follow.isBusy('club', item)} onClick={() => follow.toggle('club', item)}>
                                    {state === 'requested' ? 'Request sent' : state ? <><Check size={14} aria-hidden="true" /> {state === 'joined' ? 'Joined' : 'Added'}</> : item.join_policy === 'request' ? 'Ask to join' : 'Join'}
                                </Button>
                            </Row>
                        );
                    })}
                </ul>
            )}
            {/* Few groups yet: an existing crew, church or run club can have a page in two minutes. */}
            {clubs.length < 3 && (
                <div className="sg-start">
                    <p>{clubs.length ? 'Already part of a group somewhere else?' : 'No clubs here yet. Part of a group already, or want to start one?'}</p>
                    <div className="sg-chips">
                        {ready
                            ? STARTERS.map((s) => <button key={s.id} type="button" className="sg-chip" onClick={() => onStart(s.id)}><span aria-hidden="true">{s.emoji}</span> {s.short || s.label}</button>)
                            : <button type="button" className="sg-chip" onClick={() => onStart(null)}><Plus size={14} aria-hidden="true" /> Start a club</button>}
                    </div>
                </div>
            )}
        </>
    );
}

export function PeopleList({ people, follow, onOpen }) {
    if (!people.length) return <p className="sg-none">Nobody to suggest yet. Invite a friend and be the first two.</p>;
    return (
        <ul className="sg-list">
            {people.map(({ item, reason }) => {
                const on = !!follow.stateOf('person', item);
                return (
                    <Row key={item.id} name={item.username} meta={oneLine(item.bio) || reason || item.location || 'Member'} onOpen={onOpen && (() => onOpen(item.id))}
                        lead={<Avatar src={item.avatar} name={item.username} size={40} />}>
                        <Button kind={on ? 'secondary' : 'primary'} size="sm" aria-pressed={on} aria-label={`Follow ${item.username}`} disabled={follow.isBusy('person', item)} onClick={() => follow.toggle('person', item)}>
                            {on ? <><Check size={14} aria-hidden="true" /> Following</> : 'Follow'}
                        </Button>
                    </Row>
                );
            })}
        </ul>
    );
}

/** Opens the Clubs page on a ready-made page for this kind of group, or on the plain form. */
export function startGroup(kind, setCurrentPage) {
    try { localStorage.setItem(kind ? 'woi_open_start' : 'woi_open_club_create', kind || '1'); } catch { /* private mode */ }
    go(setCurrentPage, 'groups');
}
