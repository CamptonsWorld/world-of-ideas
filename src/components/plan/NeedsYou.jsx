// "Needs you" feed tab: the tasks this person is doing, then open tasks ranked for them.
// Lives in its own tab on Home so the top of the page stays clean.
import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { useAppContext } from '../../context/AppContext';
import { usePlans } from '../../context/PlansContext';
import { STAGES } from './StageBadge';
import { SIZE_LABELS, ui } from './ui';

const matches = (q, ...fields) => fields.some((f) => String(f || '').toLowerCase().includes(q));

const NeedsYou = ({ onOpen, query = '' }) => {
    const { user, ideas } = useAppContext();
    const { getNeedsYou, getMyTasks } = usePlans();
    const [rows, setRows] = useState([]);
    const [myTasks, setMyTasks] = useState([]);
    const [loaded, setLoaded] = useState(false);
    const [openError, setOpenError] = useState('');

    useEffect(() => {
        let active = true;
        Promise.all([getNeedsYou(24), getMyTasks()])
            .then(([needs, mine]) => { if (active) { setRows(needs || []); setMyTasks(mine || []); } })
            .catch(() => { if (active) { setRows([]); setMyTasks([]); } })
            .finally(() => { if (active) setLoaded(true); });
        return () => { active = false; };
    }, [getNeedsYou, getMyTasks, user?.id]);

    const q = query.trim().toLowerCase();
    const shownRows = useMemo(() => (q ? rows.filter((r) => matches(q, r.title, r.idea_title, r.city, r.reason)) : rows), [rows, q]);
    const shownMine = useMemo(() => (q ? myTasks.filter((t) => matches(q, t.title, t.idea?.title)) : myTasks), [myTasks, q]);

    const openIdea = async (ideaId) => {
        setOpenError('');
        let idea = (ideas || []).find((i) => i.id === ideaId);
        if (!idea) {
            const { data } = await supabase.from('ideas').select('*').eq('id', ideaId).maybeSingle();
            if (data) idea = { ...data, type: data.category, body: data.markdown_body, author: data.author_name };
        }
        if (idea) onOpen?.(idea, 'plan');
        else setOpenError('That idea could not be opened. It may have been removed.');
    };

    const box = { maxWidth: '1200px', margin: '0 auto', width: '100%' };

    if (!loaded) {
        return <div role="status" style={{ ...box, ...ui.muted, padding: '2rem 0', textAlign: 'center' }}>Finding tasks for you…</div>;
    }

    if (shownRows.length === 0 && shownMine.length === 0) {
        return (
            <div style={{ ...box, ...ui.card, textAlign: 'center', padding: '2.5rem 1.5rem' }}>
                <h3 style={{ margin: '0 0 0.4rem', color: 'var(--color-text-main)' }}>
                    {q ? 'No tasks match that search' : 'No open tasks right now'}
                </h3>
                <p style={{ ...ui.muted, margin: 0 }}>
                    {q ? 'Try another word, or clear the search.' : 'When an idea has a plan with tasks, the ones that fit you show up here.'}
                </p>
            </div>
        );
    }

    return (
        <section aria-label="Needs you" style={box}>
            <p style={{ ...ui.muted, margin: '0 0 0.8rem' }}>
                {user ? 'Tasks picked for your skills, your town and the ideas you follow.' : 'Small tasks anyone can pick up. Log in for picks that fit you.'}
            </p>
            {openError && <div role="alert" style={ui.error}>{openError}</div>}

            {shownMine.length > 0 && (
                <div style={{ margin: '0 0 1.2rem' }}>
                    <h3 style={{ ...ui.sectionTitle, fontSize: '0.95rem' }}>You're doing</h3>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {shownMine.map((t) => (
                            <button key={t.id} type="button" onClick={() => openIdea(t.idea_id)}
                                style={{ ...ui.btnGhost, fontWeight: 600, textAlign: 'left' }}>
                                {t.status === 'review' ? '\u23f3 ' : ''}{t.title}
                                <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}> · {t.idea?.title}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {shownRows.length > 0 && shownMine.length > 0 && <h3 style={{ ...ui.sectionTitle, fontSize: '0.95rem' }}>Open tasks</h3>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '0.8rem' }}>
                {shownRows.map((r) => {
                    const stage = STAGES[r.idea_stage] || STAGES.spark;
                    return (
                        <button key={r.task_id} type="button" onClick={() => openIdea(r.idea_id)}
                            style={{ ...ui.card, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--color-text-main)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <span style={{ ...ui.chip, alignSelf: 'flex-start', color: 'var(--color-secondary)', background: 'rgba(0,184,148,0.1)' }}>{r.reason}</span>
                            <span style={{ fontWeight: 800, fontSize: '1rem', lineHeight: 1.3 }}>{r.title}</span>
                            <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
                                for <strong style={{ color: 'var(--color-text-main)' }}>{r.idea_title}</strong>
                                <span style={{ color: stage.color }}> · {stage.label}</span>
                            </span>
                            <span style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginTop: 'auto' }}>
                                <span style={ui.chip}>{SIZE_LABELS[r.size] || r.size}</span>
                                <span style={ui.chip}>{r.is_remote ? 'Remote' : `In person${r.city ? ` · ${r.city}` : ''}`}</span>
                            </span>
                        </button>
                    );
                })}
            </div>
        </section>
    );
};

export default NeedsYou;
