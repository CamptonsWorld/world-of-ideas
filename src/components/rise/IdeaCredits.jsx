// Credits on the idea page: the people whose work on it was confirmed, and the
// ideas it builds on (its fork trail), each with its author and license.
import React, { useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import { Avatar } from '../impact/Scoreboard';
import { LicenseBadge } from '../legal/License';
import { WORK_KIND_LABELS, getIdeaCredits, getIdeaLineage, isRealIdeaId } from './api';

const SHOW = 8;

const workSummary = (row) => {
    const kinds = (row.kinds || []).map((k) => WORK_KIND_LABELS[k]).filter(Boolean);
    const pieces = `${row.pieces} confirmed ${row.pieces === 1 ? 'piece' : 'pieces'} of work`;
    return kinds.length ? `${pieces}: ${kinds.join(', ')}` : pieces;
};

export const IdeaCredits = ({ idea }) => {
    const { ideas, viewProfile, setSelectedIdea } = useAppContext();
    const [credits, setCredits] = useState(null);
    const [trail, setTrail] = useState([]);
    const [showAll, setShowAll] = useState(false);
    const ideaId = idea?.id;
    const realId = isRealIdeaId(ideaId);

    useEffect(() => {
        let active = true;
        setCredits(null); setTrail([]); setShowAll(false);
        if (!realId) return undefined;
        getIdeaCredits(ideaId).then((rows) => { if (active) setCredits(rows); }).catch(() => { if (active) setCredits([]); });
        getIdeaLineage(ideaId).then((rows) => { if (active) setTrail(rows); }).catch(() => { if (active) setTrail([]); });
        return () => { active = false; };
    }, [ideaId, realId]);

    if (!realId || credits === null) return null;
    const loaded = new Map((ideas || []).map((i) => [String(i.id), i]));
    const shown = showAll ? credits : credits.slice(0, SHOW);

    return (
        <section aria-label="Credits" style={{ ...ui.card, marginTop: '1.25rem' }}>
            <h3 style={{ ...ui.sectionTitle, fontSize: '0.95rem' }}>Built by</h3>
            {credits.length === 0 ? (
                <p style={{ ...ui.muted, margin: 0 }}>
                    No confirmed work yet. Pick up a task in the plan and your name goes here once someone confirms it.
                </p>
            ) : (
                <>
                    <p style={{ ...ui.muted, margin: '0 0 0.6rem' }}>
                        Everyone whose work on this idea someone else confirmed. Ideas with real, confirmed work rise in the feed.
                    </p>
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.45rem' }}>
                        {shown.map((c) => (
                            <li key={c.user_id}>
                                <button
                                    type="button"
                                    onClick={() => viewProfile?.(c.user_id)}
                                    style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', width: '100%', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: 'inherit', fontFamily: 'inherit' }}
                                >
                                    <Avatar src={c.avatar_url} name={c.display_name} />
                                    <span style={{ flex: 1, minWidth: 0 }}>
                                        <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-text-main)' }}>{c.display_name}</span>
                                        <span style={{ ...ui.muted, display: 'block', fontSize: '0.8rem' }}>{workSummary(c)}</span>
                                    </span>
                                    <span style={ui.chip}>{c.points} pts</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    {credits.length > SHOW && (
                        <button type="button" style={{ ...ui.btnLink, marginTop: '0.5rem' }} onClick={() => setShowAll((v) => !v)}>
                            {showAll ? 'Show fewer' : `Show all ${credits.length}`}
                        </button>
                    )}
                </>
            )}

            {trail.length > 0 && (
                <>
                    <h3 style={{ ...ui.sectionTitle, fontSize: '0.95rem', marginTop: '1rem' }}>Builds on</h3>
                    <p style={{ ...ui.muted, margin: '0 0 0.6rem' }}>
                        This idea is a fork. Credit goes back along the trail to every idea it came from.
                    </p>
                    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.4rem' }}>
                        {trail.map((t) => {
                            const target = loaded.get(String(t.idea_id));
                            return (
                                <li key={t.idea_id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', paddingLeft: `${Math.min(t.depth - 1, 4) * 0.9}rem` }}>
                                    <span aria-hidden="true" style={ui.muted}>↳</span>
                                    {target ? (
                                        <button type="button" style={{ ...ui.btnLink, fontSize: '0.88rem', color: 'var(--color-text-main)' }} onClick={() => setSelectedIdea?.(target)}>
                                            {t.title || 'Untitled idea'}
                                        </button>
                                    ) : (
                                        <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>{t.title || 'Untitled idea'}</span>
                                    )}
                                    <span style={ui.muted}>
                                        by{' '}
                                        {t.author_id ? (
                                            <button type="button" style={{ ...ui.btnLink, fontSize: '0.85rem' }} onClick={() => viewProfile?.(t.author_id)}>{t.author_name}</button>
                                        ) : t.author_name}
                                    </span>
                                    <LicenseBadge license={t.license} />
                                </li>
                            );
                        })}
                    </ol>
                </>
            )}
        </section>
    );
};

export default IdeaCredits;
