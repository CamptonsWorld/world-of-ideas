// "Needs you" as its own page: tasks you're doing, then open tasks picked for you.
import React, { useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { usePlans } from '../../context/PlansContext';
import { STAGES } from '../../components/plan/StageBadge';
import { SIZE_LABELS } from '../../components/plan/ui';
import { HeartHandshake, Wrench, Hourglass, Globe, MapPin } from 'lucide-react';
import { Page, PageHeader, Section, List, Item, Chip, Filters, Empty, Button, Lead, Card } from '../ui';
import useOpenIdea from '../useOpenIdea';

const NeedsScreen = () => {
    const { user, setCurrentPage } = useAppContext();
    const { getNeedsYou, getMyTasks } = usePlans();
    const openIdea = useOpenIdea();
    const [rows, setRows] = useState([]);
    const [mine, setMine] = useState([]);
    const [loaded, setLoaded] = useState(false);
    const [where, setWhere] = useState('all');
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        Promise.all([getNeedsYou(24), getMyTasks()])
            .then(([n, m]) => { if (active) { setRows(n || []); setMine(m || []); } })
            .catch(() => { if (active) { setRows([]); setMine([]); } })
            .finally(() => { if (active) setLoaded(true); });
        return () => { active = false; };
    }, [getNeedsYou, getMyTasks, user?.id]);

    const shown = useMemo(() => rows.filter((r) => where === 'all' || (where === 'remote' ? r.is_remote : !r.is_remote)), [rows, where]);
    const open = async (id) => { setError(''); if (!(await openIdea(id))) setError('That idea could not be opened. It may have been removed.'); };

    return (
        <Page>
            <PageHeader icon={HeartHandshake} title="Needs you" subtitle={user ? 'Small tasks picked for your skills, your town and the ideas you follow.' : 'Small tasks anyone can pick up. Log in for picks that fit you.'} />
            {error && <div role="alert" className="ds-chip is-brand" style={{ marginBottom: 12 }}>{error}</div>}

            <div className="ds-split">
            <aside className="ds-split-side">
                {mine.length > 0 && (
                    <Section title="You're doing" style={{ marginTop: 0 }}>
                        <List>{mine.map((t) => (
                            <Item key={t.id} lead={t.status === 'review' ? <Lead tone="coins" icon={Hourglass} /> : <Lead tone="needs" icon={Wrench} solid />}
                                title={t.title} meta={`${t.idea?.title || 'Idea'} · ${t.status === 'review' ? 'Waiting for review' : 'In progress'}`}
                                onClick={() => open(t.idea_id)} />
                        ))}</List>
                    </Section>
                )}
                <Card quiet className="ds-only-desktop">
                    <h3 className="ds-h3" style={{ margin: '0 0 var(--s2)' }}>How a task works</h3>
                    <ol className="ds-small" style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: 6 }}>
                        <li>Open the idea and claim a task.</li>
                        <li>Do it, then add proof: a link, photo or short note.</li>
                        <li>Someone else checks the proof and marks it done.</li>
                    </ol>
                </Card>
            </aside>

            <Section title={mine.length ? 'Open tasks' : null} className="ds-split-main" style={{ marginTop: 0 }}>
                <div style={{ marginBottom: 'var(--s3)' }}>
                    <Filters value={where} onChange={setWhere} options={[{ id: 'all', label: 'All' }, { id: 'remote', label: 'Remote' }, { id: 'local', label: 'In person' }]} />
                </div>
                {!loaded ? <div className="ds-muted">Loading tasks…</div> : shown.length === 0 ? (
                    <Empty icon="🤝" title="No open tasks right now" action={<Button kind="secondary" onClick={() => setCurrentPage('home')}>Browse ideas</Button>}>
                        When ideas get a plan, their tasks show up here.
                    </Empty>
                ) : (
                    <List>{shown.map((r) => {
                        const stage = STAGES[r.idea_stage] || STAGES.spark;
                        return (
                            <Item key={r.task_id} onClick={() => open(r.idea_id)}
                                lead={r.is_remote ? <Lead tone="inbox" icon={Globe} /> : <Lead tone="ranks" icon={MapPin} />}
                                title={<span style={{ whiteSpace: 'normal' }}>{r.title}</span>}
                                meta={<>for <strong style={{ color: 'var(--ink)' }}>{r.idea_title}</strong> · <span style={{ color: stage.color }}>{stage.label}</span></>}
                                trailing={<div className="ds-stack ds-only-desktop" style={{ '--gap': '4px', alignItems: 'flex-end' }}>
                                    <Chip tone="go">{r.reason}</Chip>
                                    <Chip hue={r.is_remote ? 'inbox' : 'ranks'}>{SIZE_LABELS[r.size] || r.size}</Chip>
                                </div>} />
                        );
                    })}</List>
                )}
            </Section>
            </div>
        </Page>
    );
};

export default NeedsScreen;
