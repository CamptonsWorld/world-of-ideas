// Open roles for one idea, shown on its plan. Stewards can post one here.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { ui } from '../plan/ui';
import RoleCard from './RoleCard';
import RoleForm from './RoleForm';
import { listRoles } from './api';

export default function IdeaRoles({ idea, canPost = false }) {
    const { setCurrentPage, setSelectedIdea } = useAppContext();
    const ideaId = idea?.id;
    const [roles, setRoles] = useState(null);
    const [posting, setPosting] = useState(false);
    const [notice, setNotice] = useState('');
    const [key, setKey] = useState(0);
    const reload = useCallback(() => setKey((k) => k + 1), []);

    useEffect(() => {
        let active = true;
        if (!ideaId) return undefined;
        // Stewards also see their roles waiting for review; everyone else sees open ones.
        listRoles({ scope: canPost ? 'mine' : 'open', ideaId, limit: 20 })
            .then((rows) => { if (active) setRoles(rows.filter((r) => r.status === 'open' || r.status === 'review')); })
            .catch(() => { if (active) setRoles([]); });
        return () => { active = false; };
    }, [ideaId, canPost, key]);

    if (!roles || (roles.length === 0 && !canPost)) return null;

    return (
        <section style={{ marginTop: '0.5rem', marginBottom: '1rem' }} aria-label="Open roles">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={ui.sectionTitle}>Open roles</h3>
                <button type="button" onClick={() => { setSelectedIdea?.(null); setCurrentPage('opportunities'); window.scrollTo(0, 0); }} style={ui.btnLink}>
                    All opportunities
                </button>
            </div>
            {notice && <div role="status" style={{ color: 'var(--color-secondary)', fontWeight: 700, fontSize: '0.86rem', marginBottom: '0.5rem' }}>{notice}</div>}
            <div style={{ display: 'grid', gap: '0.6rem' }}>
                {roles.slice(0, 6).map((r) => <RoleCard key={r.id} role={r} compact onChanged={reload} />)}
                {roles.length === 0 && !posting && (
                    <div style={ui.muted}>No open roles yet. Name the help you need and people with those skills can find it.</div>
                )}
                {canPost && (posting ? (
                    <RoleForm preset={{ ideaId, city: idea?.city || '' }} onCancel={() => setPosting(false)}
                        onDone={(r) => { setPosting(false); setNotice(r?.status === 'review' ? 'Posted. A moderator will check it before it goes live.' : 'Your role is live.'); reload(); }} />
                ) : (
                    <div><button type="button" onClick={() => setPosting(true)} style={ui.btnGhost}>+ Post a role</button></div>
                ))}
            </div>
        </section>
    );
}
