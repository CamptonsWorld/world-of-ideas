// "Needs you": open tasks ranked for this person, plus the tasks they're doing.
import React, { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { useAppContext } from '../../context/AppContext';
import { usePlans } from '../../context/PlansContext';
import { STAGES } from './StageBadge';
import { SIZE_LABELS, ui } from './ui';

const NeedsYou = ({ onOpen }) => {
    const { user, ideas } = useAppContext();
    const { getNeedsYou, getMyTasks } = usePlans();
    const [rows, setRows] = useState([]);
    const [myTasks, setMyTasks] = useState([]);
    const [loaded, setLoaded] = useState(false);
    const [openError, setOpenError] = useState('');

    useEffect(() => {
        let active = true;
        Promise.all([getNeedsYou(8), getMyTasks()])
            .then(([needs, mine]) => { if (active) { setRows(needs); setMyTasks(mine); } })
            .catch(() => { if (active) { setRows([]); setMyTasks([]); } })
            .finally(() => { if (active) setLoaded(true); });
        return () => { active = false; };
    }, [getNeedsYou, getMyTasks, user?.id]);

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

    if (!loaded || (rows.length === 0 && myTasks.length === 0)) return null;

    return (
        <section aria-labelledby="needs-you-title" style={{ maxWidth: '1200px', margin: '0 auto 2rem', padding: '0 1rem' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                <h2 id="needs-you-title" style={{ margin: '0 0 0.25rem 0', fontSize: '1.8rem', fontWeight: 800, color: 'var(--color-text-main)' }}>Needs you</h2>
                <span style={ui.muted}>{user ? 'Tasks picked for your skills, your town and the ideas you follow' : 'Small tasks anyone can pick up. Log in for picks that fit you.'}</span>
            </div>
            {openError && <div role="alert" style={ui.error}>{openError}</div>}

            {myTasks.length > 0 && (
                <div style={{ margin: '0.6rem 0 1rem' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', marginBottom: '0.4rem', color: 'var(--color-text-main)' }}>You're doing</div>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {myTasks.map((t) => (
                            <button key={t.id} type="button" onClick={() => openIdea(t.idea_id)}
                                style={{ ...ui.btnGhost, fontWeight: 600, textAlign: 'left' }}>
                                {t.status === 'review' ? '\u23f3 ' : ''}{t.title}
                                <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}> · {t.idea?.title}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '0.8rem', marginTop: '0.6rem' }}>
                {rows.map((r) => {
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
