// Upcoming volunteer days for one idea, shown on its plan. Stewards can host one here.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import EventCard from './EventCard';
import HostEventForm from './HostEventForm';
import { hostedNotice, listEvents } from './api';

export default function IdeaEvents({ idea, canHost = false }) {
    const { setCurrentPage, setSelectedIdea } = useAppContext();
    const ideaId = idea?.id;
    const [events, setEvents] = useState(null);
    const [hosting, setHosting] = useState(false);
    const [notice, setNotice] = useState('');
    const [key, setKey] = useState(0);
    const reload = useCallback(() => setKey((k) => k + 1), []);

    useEffect(() => {
        let active = true;
        if (!ideaId) return undefined;
        listEvents({ scope: 'upcoming', ideaId, limit: 5 })
            .then((rows) => { if (active) setEvents(rows); })
            .catch(() => { if (active) setEvents([]); });
        return () => { active = false; };
    }, [ideaId, key]);

    if (!events || (events.length === 0 && !canHost)) return null;

    return (
        <section style={{ marginTop: '0.5rem', marginBottom: '1rem' }} aria-label="Volunteer days">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={ui.sectionTitle}>Volunteer days</h3>
                <button type="button" onClick={() => { setSelectedIdea?.(null); setCurrentPage('volunteer'); window.scrollTo(0, 0); }} style={ui.btnLink}>
                    All events
                </button>
            </div>
            <div style={{ display: 'grid', gap: '0.6rem' }}>
                {events.map((ev) => <EventCard key={ev.id} event={ev} compact onChanged={reload} />)}
                {events.length === 0 && !hosting && (
                    <div style={ui.muted}>No volunteer days yet. A work day is the fastest way to get people moving on the plan.</div>
                )}
                {notice && <div role="status" style={ui.muted}>{notice}</div>}
                {canHost && (hosting ? (
                    <HostEventForm preset={{ ideaId, city: idea?.city || idea?.location?.city || '' }}
                        onCancel={() => setHosting(false)} onDone={(saved) => { setHosting(false); setNotice(saved?.checkId ? hostedNotice(saved) : ''); reload(); }} />
                ) : (
                    <div><button type="button" onClick={() => setHosting(true)} style={ui.btnGhost}>+ Host a volunteer day</button></div>
                ))}
            </div>
        </section>
    );
}
