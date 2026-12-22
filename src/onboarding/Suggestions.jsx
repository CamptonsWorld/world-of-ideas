// Groups to join and people to follow, as two short lists. The welcome and Home
// show the same rows, so what you see in one place is what you get in the other.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useFeature } from '../features';
import { useI18n } from '../i18n/index.jsx';
import { Avatar, Button, Lead, go } from '../redesign/ui';
import { STARTERS } from '../redesign/club/starters';
import { rankClubs, rankPeople } from './picks';
import './onboarding.css';

const oneLine = (s) => String(s || '').replace(/[#*_>`]/g, '').replace(/\s+/g, ' ').trim();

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
    const { t } = useI18n();
    const ready = useFeature('ready_made_clubs');
    const members = (club) => { const count = (club.members || []).length; return count > 1 ? t('suggest.members', { count }) : t('suggest.new'); };
    return (
        <>
            {clubs.length > 0 && (
                <ul className="sg-list">
                    {clubs.map(({ item, topic }) => {
                        const state = follow.stateOf('club', item);
                        return (
                            <Row key={item.id} name={item.name} meta={topic ? t('suggest.because', { topic: t(`topic.${topic}`) }) : [members(item), oneLine(item.description)].filter(Boolean).join(' · ')}
                                lead={<Lead tone="clubs" icon={item.badge || '🏠'} />}>
                                <Button kind={state ? 'secondary' : 'primary'} size="sm" aria-pressed={!!state} aria-label={t('suggest.joinName', { name: item.name })} disabled={follow.isBusy('club', item)} onClick={() => follow.toggle('club', item)}>
                                    {state === 'requested' ? t('suggest.sent') : state ? <><Check size={14} aria-hidden="true" /> {t(state === 'joined' ? 'suggest.joined' : 'suggest.added')}</> : t(item.join_policy === 'request' ? 'suggest.ask' : 'join.join')}
                                </Button>
                            </Row>
                        );
                    })}
                </ul>
            )}
            {/* Few groups yet: an existing crew, church or run club can have a page in two minutes. */}
            {clubs.length < 3 && (
                <div className="sg-start">
                    <p>{t(clubs.length ? 'suggest.elsewhere' : 'suggest.none')}</p>
                    <div className="sg-chips">
                        {ready
                            ? STARTERS.map((s) => <button key={s.id} type="button" className="sg-chip" onClick={() => onStart(s.id)}><span aria-hidden="true">{s.emoji}</span> {t(`suggest.kind.${s.id}`)}</button>)
                            : <button type="button" className="sg-chip" onClick={() => onStart(null)}><Plus size={14} aria-hidden="true" /> {t('create.club')}</button>}
                    </div>
                </div>
            )}
        </>
    );
}

export function PeopleList({ people, follow, onOpen }) {
    const { t } = useI18n();
    if (!people.length) return <p className="sg-none">{t('suggest.nobody')}</p>;
    return (
        <ul className="sg-list">
            {people.map(({ item, topic }) => {
                const on = !!follow.stateOf('person', item);
                return (
                    <Row key={item.id} name={item.username} meta={oneLine(item.bio) || (topic && t('suggest.into', { topic: t(`topic.${topic}`) })) || item.location || t('suggest.member')} onOpen={onOpen && (() => onOpen(item.id))}
                        lead={<Avatar src={item.avatar} name={item.username} size={40} />}>
                        <Button kind={on ? 'secondary' : 'primary'} size="sm" aria-pressed={on} aria-label={t('welcome.followName', { name: item.username })} disabled={follow.isBusy('person', item)} onClick={() => follow.toggle('person', item)}>
                            {on ? <><Check size={14} aria-hidden="true" /> {t('welcome.following')}</> : t('welcome.follow')}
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
