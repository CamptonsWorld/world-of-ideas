// The Plan tab: goal, milestones, claimable tasks, proof of done and the crew.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { levelInfo, usePlans } from '../../context/PlansContext';
import { FieldGuideLink } from '../FieldGuide';
import { SIZE_LABELS, ui } from './ui';
import IdeaEvents from '../volunteer/IdeaEvents';
import IdeaRoles from '../roles/IdeaRoles';
import { Gate } from '../../features';
import { askToJoin } from '../../auth/joinPrompt';

const PLAN_TEMPLATES = {
    local: {
        label: 'Local action',
        hint: 'A cleanup, garden, repair day or supply drive',
        milestones: [
            { title: 'Place and permission', done_when: 'A confirmed public location, date and any permits' },
            { title: 'People and supplies', done_when: 'Enough volunteers and supplies signed up' },
            { title: 'Action day', done_when: 'It happened, with photos and a headcount' },
        ],
        tasks: [
            { title: 'Find out who manages the site and ask for permission', size: 'hour' },
            { title: 'Write a one-page flyer', size: 'hour', skills: ['writing', 'design'] },
            { title: 'Make a supplies list with quantities', size: 'hour' },
        ],
    },
    build: {
        label: 'Build something',
        hint: 'An app, a product, a tool or an invention',
        milestones: [
            { title: 'Prototype', done_when: 'Something people can try, even if rough' },
            { title: 'First 10 users', done_when: '10 people used it and gave feedback' },
            { title: 'Public launch', done_when: 'Anyone can use it' },
        ],
        tasks: [
            { title: 'Write a one-page spec of what it does and for whom', size: 'hour', skills: ['writing'] },
            { title: 'Sketch the main screen or part', size: 'day', skills: ['design'] },
            { title: 'List 10 people who would try it first', size: 'hour' },
        ],
    },
    campaign: {
        label: 'Policy campaign',
        hint: 'Change a rule, law or decision',
        milestones: [
            { title: 'Know the issue', done_when: 'A one-page brief: current rule, proposed change, who it affects' },
            { title: 'Find who decides', done_when: 'Names of the decision-makers and their next public meeting' },
            { title: 'Show real support', done_when: 'Sign-ons from people the decision-makers represent' },
            { title: 'Get a decision', done_when: 'A vote, ruling or written answer, win or lose' },
        ],
        tasks: [
            { title: 'Write the one-page issue brief', size: 'day', skills: ['writing', 'research'] },
            { title: 'Find the date of the next public meeting', size: 'hour', skills: ['research'] },
            { title: 'Draft a letter supporters can personalize', size: 'hour', skills: ['writing'] },
        ],
    },
    community: {
        label: 'Community group or co-op',
        hint: 'A club, mutual aid network or co-op',
        milestones: [
            { title: 'Founding circle', done_when: '5 people committed to start it' },
            { title: 'Team agreement', done_when: 'A written agreement on decisions, conflict and money' },
            { title: 'First gathering', done_when: 'Held, with notes shared' },
        ],
        tasks: [
            { title: 'Draft the team agreement', size: 'hour', skills: ['writing'] },
            { title: 'Find a free public space to meet', size: 'hour' },
            { title: 'Invite 10 people who care about this', size: 'hour', skills: ['organizing'] },
        ],
    },
    research: {
        label: 'Research or study',
        hint: 'Find out what works before building it',
        milestones: [
            { title: 'Clear question', done_when: 'One research question everyone agrees on' },
            { title: 'Evidence gathered', done_when: 'Sources and data collected in the wiki' },
            { title: 'Findings shared', done_when: 'A short public summary with recommendations' },
        ],
        tasks: [
            { title: 'Write the research question in one sentence', size: 'hour', skills: ['research'] },
            { title: 'List 10 existing sources on this', size: 'day', skills: ['research'] },
            { title: 'Pick how to collect new data', size: 'hour', skills: ['research'] },
        ],
    },
};

const Person = ({ p }) => {
    const name = p?.display_name || p?.username || 'Someone';
    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontWeight: 600, verticalAlign: 'middle' }}>
            {p?.avatar_url
                ? <img src={p.avatar_url} alt="" style={{ width: 18, height: 18, borderRadius: '50%', objectFit: 'cover' }} />
                : <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: '50%', background: 'var(--bg-pill)', display: 'inline-block' }} />}
            {name}
        </span>
    );
};

const ProofView = ({ proof }) => (
    <div style={{ fontSize: '0.85rem', marginTop: '0.35rem' }}>
        {proof.url && (
            <a href={proof.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-secondary)', fontWeight: 700, wordBreak: 'break-all' }}>
                {proof.kind === 'photo' ? 'View photo' : proof.kind === 'document' ? 'Open document' : 'Open link'}
            </a>
        )}
        {proof.note && <div style={{ whiteSpace: 'pre-wrap', color: 'var(--color-text-main)' }}>{proof.note}</div>}
    </div>
);

const ProofForm = ({ onSubmit, onCancel, busy, milestone }) => {
    const [kind, setKind] = useState('photo');
    const [url, setUrl] = useState('');
    const [note, setNote] = useState('');
    return (
        <form
            onSubmit={(e) => { e.preventDefault(); onSubmit({ kind, url: url.trim(), note: note.trim() }); }}
            style={{ display: 'grid', gap: '0.45rem', marginTop: '0.6rem', padding: '0.75rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)' }}
        >
            <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                {milestone ? 'Show this milestone is done' : 'Send proof that it is done'}
            </div>
            <select aria-label="Kind of proof" value={kind} onChange={(e) => setKind(e.target.value)} style={ui.input}>
                <option value="photo">Photo (link)</option>
                <option value="link">Link</option>
                <option value="document">Document (link)</option>
                <option value="note">Just a note</option>
            </select>
            {kind !== 'note' && (
                <input aria-label="Link" style={ui.input} type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
            )}
            <textarea aria-label="Note" style={{ ...ui.input, minHeight: '60px' }} placeholder='What happened? Numbers help, like "34 people, 60 bags".' value={note} onChange={(e) => setNote(e.target.value)} />
            <div style={ui.muted}>
                Check photos for faces, children, plates and house numbers first. <FieldGuideLink articleId="protect-your-identity">Why?</FieldGuideLink>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="submit" disabled={busy || (!url.trim() && !note.trim())} style={ui.btnPrimary}>Send for review</button>
                <button type="button" onClick={onCancel} style={ui.btnGhost}>Cancel</button>
            </div>
        </form>
    );
};

const ReviewBox = ({ proof, canReview, isSubmitter, onReview, busy }) => {
    const [note, setNote] = useState('');
    return (
        <div style={{ marginTop: '0.5rem', padding: '0.7rem', borderRadius: '12px', background: 'rgba(9,132,227,0.06)', border: '1px solid rgba(9,132,227,0.25)' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                Proof from <Person p={proof.submitter} />, waiting for review
            </div>
            <ProofView proof={proof} />
            {canReview && !isSubmitter && (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <button type="button" disabled={busy} onClick={() => onReview(proof.id, true, note)} style={ui.btnPrimary}>Confirm done</button>
                    <input aria-label="Note for the sender" style={{ ...ui.input, flex: '1 1 160px', width: 'auto' }} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
                    <button type="button" disabled={busy} onClick={() => onReview(proof.id, false, note)} style={ui.btnGhost}>Send back</button>
                </div>
            )}
            {isSubmitter && <div style={{ ...ui.muted, marginTop: '0.35rem' }}>A crewmate or steward who isn't you will confirm it.</div>}
            {!canReview && !isSubmitter && <div style={{ ...ui.muted, marginTop: '0.35rem' }}>The crew will review this.</div>}
        </div>
    );
};

const PlanPanel = ({ idea, refreshKey = 0, onChanged, onStageChange }) => {
    const { user, isAdmin, isModerator } = useAppContext();
    const plans = usePlans();
    const { ageBand } = plans;
    const ideaId = idea?.id;

    const [data, setData] = useState(null);
    const [commitments, setCommitments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [planForm, setPlanForm] = useState(null);
    const [msForm, setMsForm] = useState(null);
    const [taskForm, setTaskForm] = useState(null);
    const [proofFor, setProofFor] = useState(null); // { type, id }
    const [gate, setGate] = useState(null); // { kind: 'age' | 'safety', task }
    const [birthDate, setBirthDate] = useState('');
    const [safetyRead, setSafetyRead] = useState(false);
    const [follow, setFollow] = useState(null); // fetch_idea_follow_through

    const load = useCallback(async () => {
        if (!ideaId) return;
        try {
            const [planData, rows, ft] = await Promise.all([
                plans.getPlan(ideaId), plans.getCommitments('idea', ideaId), plans.getFollowThrough(ideaId),
            ]);
            setData(planData);
            setFollow(ft);
            setCommitments(rows);
            onStageChange?.(planData.stage);
            setError('');
        } catch (e) {
            setError(e.message || 'Could not load the plan.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ideaId, plans.getPlan, plans.getCommitments, plans.getFollowThrough]);

    useEffect(() => { void load(); }, [load, refreshKey]);

    // The parent bumps refreshKey when told, which reloads; otherwise reload here.
    const changed = useCallback(async () => {
        if (onChanged) onChanged();
        else await load();
    }, [load, onChanged]);

    const run = async (fn, successText = '') => {
        setBusy(true); setError(''); setNotice('');
        try {
            await fn();
            await changed();
            if (successText) setNotice(successText);
            return true;
        } catch (e) {
            setError(e.message || 'Something went wrong.');
            return false;
        } finally {
            setBusy(false);
        }
    };

    const mine = useMemo(() => commitments.find((c) => c.user_id === user?.id) || null, [commitments, user?.id]);
    const isAuthor = !!user?.id && user.id === idea?.author_id;
    const canEdit = !!user?.id && (isAuthor || mine?.level === 'steward' || isAdmin || isModerator);
    const isCrew = canEdit || mine?.level === 'crew';

    const plan = data?.plan || null;
    const milestones = data?.milestones || [];
    const tasks = data?.tasks || [];
    const proofs = data?.proofs || [];
    const pendingProof = (field, id) => proofs.find((p) => p.status === 'pending' && p[field] === id) || null;
    const confirmedProof = (field, id) => proofs.find((p) => p.status === 'confirmed' && p[field] === id) || null;

    const msOrder = useMemo(() => Object.fromEntries(milestones.map((m, i) => [m.id, i])), [milestones]);
    const nextActions = useMemo(() => tasks
        .filter((t) => t.status === 'open')
        .sort((a, b) => (msOrder[a.milestone_id] ?? 999) - (msOrder[b.milestone_id] ?? 999) || a.position - b.position)
        .slice(0, 3), [tasks, msOrder]);
    const crewRequests = commitments.filter((c) => c.requested_level);
    const crew = commitments.filter((c) => c.level === 'crew' || c.level === 'steward');

    // --- actions ---
    const doClaim = (task) => run(() => plans.claimTask(task.id), `You took "${task.title}". When it's done, send proof.`);

    const startClaim = (task) => {
        setError(''); setNotice('');
        if (!user?.id) { askToJoin('Join to take this task. It’s free.'); return; }
        if (!task.is_remote) {
            if (!ageBand) { setGate({ kind: 'age', task }); return; }
            if (ageBand !== '18+') { setError('In-person tasks are for adults. Remote tasks are open to you.'); return; }
            setSafetyRead(false);
            setGate({ kind: 'safety', task });
            return;
        }
        void doClaim(task);
    };

    const submitAge = async (e) => {
        e.preventDefault();
        const task = gate?.task;
        setBusy(true); setError('');
        try {
            const band = await plans.confirmAge(birthDate);
            setBirthDate('');
            if (band === '18+' && task) { setSafetyRead(false); setGate({ kind: 'safety', task }); }
            else { setGate(null); setError('Thanks. In-person tasks are for adults, but remote tasks are open to you.'); }
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const applyTemplate = (key) => run(async () => {
        const t = PLAN_TEMPLATES[key];
        await plans.savePlan(ideaId, { goal: idea?.description || idea?.title || '', template: key });
        const ms = await plans.addMilestones(ideaId, t.milestones.map((m, i) => ({ ...m, position: i + 1 })));
        const first = [...ms].sort((a, b) => a.position - b.position)[0];
        await plans.addTasks(ideaId, t.tasks.map((task, i) => ({
            ...task, skills: task.skills || [], milestone_id: first?.id || null, position: i + 1,
            is_remote: !idea?.isLocal, city: idea?.isLocal ? (idea?.location?.city || idea?.city || null) : null,
        })));
        setPlanForm({ goal: idea?.description || idea?.title || '', target_date: '', success_measure: '', paused: false });
    }, 'Template added. Now make the goal specific: a number and a date.');

    const savePlanForm = (e) => {
        e.preventDefault();
        void run(async () => {
            await plans.savePlan(ideaId, {
                goal: planForm.goal.trim(),
                target_date: planForm.target_date || null,
                success_measure: planForm.success_measure.trim(),
                paused: !!planForm.paused,
            });
            setPlanForm(null);
        }, 'Plan saved.');
    };

    const saveMilestone = (e) => {
        e.preventDefault();
        void run(async () => {
            await plans.addMilestones(ideaId, [{ title: msForm.title.trim(), done_when: msForm.done_when.trim(), position: milestones.length + 1 }]);
            setMsForm(null);
        });
    };

    const saveTask = (e) => {
        e.preventDefault();
        void run(async () => {
            await plans.addTasks(ideaId, [{
                title: taskForm.title.trim(),
                details: taskForm.details.trim(),
                size: taskForm.size,
                skills: taskForm.skills.split(',').map((s) => s.trim()).filter(Boolean),
                is_remote: taskForm.is_remote,
                city: taskForm.is_remote ? null : (taskForm.city.trim() || null),
                milestone_id: taskForm.milestone_id || null,
                position: tasks.filter((t) => (t.milestone_id || '') === (taskForm.milestone_id || '')).length + 1,
            }]);
            setTaskForm(null);
        });
    };

    const openTaskForm = (milestoneId) => setTaskForm({
        milestone_id: milestoneId || '', title: '', details: '', size: 'hour', skills: '',
        is_remote: !idea?.isLocal, city: idea?.location?.city || idea?.city || '',
    });

    // --- pieces ---
    const renderTaskRow = (task) => {
        const pending = pendingProof('task_id', task.id);
        const confirmed = confirmedProof('task_id', task.id);
        const mineTask = task.claimed_by && task.claimed_by === user?.id;
        return (
            <li key={task.id} style={{ listStyle: 'none', padding: '0.75rem 0', borderTop: '1px solid var(--color-border)' }}>
                <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                        <div style={{ fontWeight: 700, textDecoration: task.status === 'done' ? 'line-through' : 'none', opacity: task.status === 'done' ? 0.7 : 1 }}>
                            {task.status === 'done' ? '\u2713 ' : ''}{task.title}
                        </div>
                        {task.details && <div style={{ ...ui.muted, marginTop: '0.15rem' }}>{task.details}</div>}
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
                            <span style={ui.chip}>{SIZE_LABELS[task.size] || task.size}</span>
                            <span style={ui.chip}>{task.is_remote ? 'Remote' : `In person${task.city ? ` · ${task.city}` : ''}`}</span>
                            {(task.skills || []).map((s) => <span key={s} style={ui.chip}>{s}</span>)}
                            {task.status === 'claimed' && task.due_at && (
                                <span style={{ ...ui.chip, ...(new Date(task.due_at) < new Date() ? { color: '#9a5b00', background: 'rgba(253,203,110,0.25)' } : {}) }}>
                                    {new Date(task.due_at) < new Date() ? 'Past due' : 'Due'} {new Date(task.due_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                </span>
                            )}
                            {task.status === 'claimed' && task.checkin_status === 'need_help' && <span style={ui.chip}>Asked for help</span>}
                        </div>
                        {task.status === 'claimed' && mineTask && (
                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.45rem' }}>
                                <span style={ui.muted}>
                                    {task.checkin_at ? `Checked in ${new Date(task.checkin_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}. ` : ''}How's it going?
                                </span>
                                <button type="button" disabled={busy} onClick={() => run(() => plans.taskCheckin(task.id, 'on_track'), 'Thanks. The team can see you are on track.')} style={ui.btnLink}>On track</button>
                                <button type="button" disabled={busy} onClick={() => run(() => plans.taskCheckin(task.id, 'need_help'), 'The stewards were asked to help.')} style={ui.btnLink}>Need help</button>
                            </div>
                        )}
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        {task.status === 'open' && (
                            <button type="button" disabled={busy} onClick={() => startClaim(task)} style={ui.btnPrimary}>Take this task</button>
                        )}
                        {task.status !== 'open' && task.status !== 'done' && !mineTask && (
                            <span style={ui.muted}>Being done by <Person p={task.claimer} /></span>
                        )}
                        {task.status === 'claimed' && mineTask && (
                            <>
                                <button type="button" disabled={busy} onClick={() => setProofFor({ type: 'task', id: task.id })} style={ui.btnPrimary}>Send proof</button>
                                <button type="button" disabled={busy} onClick={() => run(() => plans.taskCheckin(task.id, 'let_go'), 'Task given back. Thanks for being upfront.')} style={ui.btnGhost}>Let it go</button>
                            </>
                        )}
                        {task.status === 'done' && <span style={ui.muted}>Done by <Person p={task.claimer} /></span>}
                        {canEdit && task.status !== 'open' && task.status !== 'done' && !mineTask && (
                            <button type="button" disabled={busy} onClick={() => run(() => plans.releaseTask(task.id), 'Task is open again.')} style={ui.btnLink}>Free it up</button>
                        )}
                        {canEdit && task.status !== 'done' && (
                            <button type="button" aria-label={`Delete task ${task.title}`} disabled={busy} onClick={() => run(() => plans.deleteTask(task.id))} style={ui.btnLink}>Delete</button>
                        )}
                    </div>
                </div>

                {gate?.task?.id === task.id && gate.kind === 'age' && (
                    <form onSubmit={submitAge} style={{ marginTop: '0.6rem', padding: '0.75rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)', display: 'grid', gap: '0.45rem' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>In-person tasks are for adults. What's your date of birth?</div>
                        <div style={ui.muted}>We only keep whether you're 13 to 17 or 18+, never the date. You can only set this once.</div>
                        <input aria-label="Date of birth" type="date" required value={birthDate} onChange={(e) => setBirthDate(e.target.value)} style={{ ...ui.input, maxWidth: '220px' }} />
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <button type="submit" disabled={busy || !birthDate} style={ui.btnPrimary}>Confirm</button>
                            <button type="button" onClick={() => setGate(null)} style={ui.btnGhost}>Cancel</button>
                        </div>
                    </form>
                )}
                {gate?.task?.id === task.id && gate.kind === 'safety' && (
                    <div style={{ marginTop: '0.6rem', padding: '0.85rem', borderRadius: '12px', background: 'rgba(253,203,110,0.15)', border: '1px solid rgba(225,112,85,0.35)', display: 'grid', gap: '0.45rem' }}>
                        <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>This task is in person. Before you go:</div>
                        <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.88rem' }}>
                            <li>Meet in a public place, never at someone's home.</li>
                            <li>Bring a buddy if you can, and tell someone where you'll be and when you'll be back.</li>
                            <li>You can leave at any time, for any reason.</li>
                        </ul>
                        <div style={{ fontSize: '0.85rem' }}>Read the full guide: <FieldGuideLink articleId="before-you-meet" /></div>
                        <label style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', fontSize: '0.88rem' }}>
                            <input type="checkbox" checked={safetyRead} onChange={(e) => setSafetyRead(e.target.checked)} />
                            I've read this and will meet somewhere public.
                        </label>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <button type="button" disabled={busy || !safetyRead} onClick={async () => { if (await doClaim(task)) setGate(null); }} style={ui.btnPrimary}>Take the task</button>
                            <button type="button" onClick={() => setGate(null)} style={ui.btnGhost}>Cancel</button>
                        </div>
                    </div>
                )}
                {proofFor?.type === 'task' && proofFor.id === task.id && (
                    <ProofForm busy={busy} onCancel={() => setProofFor(null)} onSubmit={(p) => run(async () => { await plans.submitProof('task', task.id, p); setProofFor(null); }, 'Sent. A crewmate or steward will confirm it.')} />
                )}
                {pending && (
                    <ReviewBox proof={pending} busy={busy} canReview={isCrew} isSubmitter={pending.submitted_by === user?.id}
                        onReview={(id, ok, note) => run(() => plans.reviewProof(id, ok, note || null), ok ? 'Confirmed. Nice work, crew.' : 'Sent back with your note.')} />
                )}
                {task.status === 'done' && confirmed && <ProofView proof={confirmed} />}
            </li>
        );
    };

    const renderMilestone = (milestone, index) => {
        const msTasks = tasks.filter((t) => t.milestone_id === milestone.id);
        const pending = pendingProof('milestone_id', milestone.id);
        const confirmed = confirmedProof('milestone_id', milestone.id);
        const done = milestone.status === 'done';
        return (
            <section key={milestone.id} style={{ ...ui.card, marginBottom: '1rem', borderLeft: `4px solid ${done ? '#27ae60' : 'var(--color-border)'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 260px' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: done ? '#27ae60' : 'var(--color-text-muted)' }}>
                            Milestone {index + 1}{done ? ' · done' : ''}{milestone.due_date ? ` · by ${milestone.due_date}` : ''}
                        </div>
                        <h4 style={{ margin: '0.15rem 0', fontSize: '1.05rem' }}>{milestone.title}</h4>
                        {milestone.done_when && <div style={ui.muted}>Done when: {milestone.done_when}</div>}
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {!done && !pending && isCrew && (
                            <button type="button" disabled={busy} onClick={() => setProofFor({ type: 'milestone', id: milestone.id })} style={ui.btnGhost}>Mark done with proof</button>
                        )}
                        {canEdit && !done && (
                            <button type="button" disabled={busy} onClick={() => run(() => plans.deleteMilestone(milestone.id))} style={ui.btnLink}>Delete</button>
                        )}
                    </div>
                </div>
                {proofFor?.type === 'milestone' && proofFor.id === milestone.id && (
                    <ProofForm milestone busy={busy} onCancel={() => setProofFor(null)} onSubmit={(p) => run(async () => { await plans.submitProof('milestone', milestone.id, p); setProofFor(null); }, 'Sent. Another crew member will confirm it.')} />
                )}
                {pending && (
                    <ReviewBox proof={pending} busy={busy} canReview={isCrew} isSubmitter={pending.submitted_by === user?.id}
                        onReview={(id, ok, note) => run(() => plans.reviewProof(id, ok, note || null), ok ? 'Milestone confirmed. This idea is now Proven.' : 'Sent back with your note.')} />
                )}
                {done && confirmed && <ProofView proof={confirmed} />}
                <ul style={{ margin: '0.5rem 0 0 0', padding: 0 }}>
                    {msTasks.map((t) => renderTaskRow(t))}
                </ul>
                {msTasks.length === 0 && <div style={{ ...ui.muted, marginTop: '0.5rem' }}>No tasks yet.</div>}
                {canEdit && (taskForm?.milestone_id === milestone.id
                    ? renderTaskForm()
                    : <button type="button" onClick={() => openTaskForm(milestone.id)} style={{ ...ui.btnLink, marginTop: '0.5rem' }}>+ Add a task</button>)}
            </section>
        );
    };

    function renderTaskForm() {
        return (
            <form onSubmit={saveTask} style={{ display: 'grid', gap: '0.45rem', marginTop: '0.6rem', padding: '0.75rem', borderRadius: '12px', background: 'var(--bg-panel)', border: '1px dashed var(--color-border)' }}>
                <input aria-label="Task" required maxLength={200} style={ui.input} placeholder="A task a stranger could pick up this week" value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} />
                <textarea aria-label="Details" style={{ ...ui.input, minHeight: '50px' }} placeholder="Details (optional)" value={taskForm.details} onChange={(e) => setTaskForm({ ...taskForm, details: e.target.value })} />
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <select aria-label="Size" value={taskForm.size} onChange={(e) => setTaskForm({ ...taskForm, size: e.target.value })} style={{ ...ui.input, width: 'auto' }}>
                        <option value="hour">About an hour</option>
                        <option value="day">About a day</option>
                        <option value="week">About a week</option>
                    </select>
                    <input aria-label="Skills" style={{ ...ui.input, flex: '1 1 160px', width: 'auto' }} placeholder="Skills, separated by commas" value={taskForm.skills} onChange={(e) => setTaskForm({ ...taskForm, skills: e.target.value })} />
                </div>
                <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.88rem' }}>
                    <input type="checkbox" checked={taskForm.is_remote} onChange={(e) => setTaskForm({ ...taskForm, is_remote: e.target.checked })} />
                    Can be done remotely
                </label>
                {!taskForm.is_remote && (
                    <input aria-label="City" style={ui.input} placeholder="Town or city (no street addresses)" value={taskForm.city} onChange={(e) => setTaskForm({ ...taskForm, city: e.target.value })} />
                )}
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button type="submit" disabled={busy || !taskForm.title.trim()} style={ui.btnPrimary}>Add task</button>
                    <button type="button" onClick={() => setTaskForm(null)} style={ui.btnGhost}>Cancel</button>
                </div>
            </form>
        );
    }

    if (loading) return <div style={{ ...ui.muted, textAlign: 'center', padding: '2rem' }}>Loading the plan…</div>;

    const unassigned = tasks.filter((t) => !t.milestone_id);

    return (
        <div style={{ maxWidth: '860px', margin: '0 auto', color: 'var(--color-text-main)' }}>
            {error && <div role="alert" style={{ ...ui.error, marginBottom: '0.8rem' }}>{error}</div>}
            {notice && <div role="status" style={{ color: 'var(--color-secondary)', fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.8rem' }}>{notice}</div>}

            {/* No plan yet */}
            {!plan && !planForm && (
                <div style={{ ...ui.card, textAlign: 'center', padding: '2rem 1.2rem' }}>
                    <h3 style={{ margin: '0 0 0.4rem 0' }}>This idea doesn't have a plan yet</h3>
                    <p style={{ ...ui.muted, margin: '0 auto 1.2rem', maxWidth: '520px' }}>
                        A plan is one goal, a few milestones and tasks small enough that a stranger could pick one up this week. It's how an idea turns into something people can join.
                    </p>
                    {canEdit ? (
                        <>
                            <div style={{ fontWeight: 700, marginBottom: '0.6rem' }}>Start from a template</div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.6rem', textAlign: 'left' }}>
                                {Object.entries(PLAN_TEMPLATES).map(([key, t]) => (
                                    <button key={key} type="button" disabled={busy} onClick={() => applyTemplate(key)}
                                        style={{ ...ui.card, cursor: 'pointer', fontFamily: 'inherit', color: 'var(--color-text-main)', textAlign: 'left' }}>
                                        <div style={{ fontWeight: 800 }}>{t.label}</div>
                                        <div style={{ ...ui.muted, fontSize: '0.8rem' }}>{t.hint}</div>
                                    </button>
                                ))}
                            </div>
                            <button type="button" onClick={() => setPlanForm({ goal: '', target_date: '', success_measure: '', paused: false })} style={{ ...ui.btnLink, marginTop: '1rem' }}>
                                Or start from a blank plan
                            </button>
                        </>
                    ) : (
                        <p style={ui.muted}>The founder or a steward can add one. Join as Support or Watch to hear when it's ready.</p>
                    )}
                </div>
            )}

            {/* Plan form */}
            {planForm && (
                <form onSubmit={savePlanForm} style={{ ...ui.card, display: 'grid', gap: '0.55rem', marginBottom: '1rem' }}>
                    <h3 style={ui.sectionTitle}>The plan</h3>
                    <label style={{ fontSize: '0.85rem', fontWeight: 700 }}>Goal
                        <textarea required style={{ ...ui.input, minHeight: '60px', marginTop: '0.25rem' }} placeholder="One sentence with a number and a date, e.g. Plant 200 street trees in Ward 4 by October 2027" value={planForm.goal} onChange={(e) => setPlanForm({ ...planForm, goal: e.target.value })} />
                    </label>
                    <label style={{ fontSize: '0.85rem', fontWeight: 700 }}>Target date
                        <input type="date" style={{ ...ui.input, maxWidth: '220px', marginTop: '0.25rem', display: 'block' }} value={planForm.target_date || ''} onChange={(e) => setPlanForm({ ...planForm, target_date: e.target.value })} />
                    </label>
                    <label style={{ fontSize: '0.85rem', fontWeight: 700 }}>How we'll know it worked
                        <textarea style={{ ...ui.input, minHeight: '50px', marginTop: '0.25rem' }} placeholder="What you'll measure" value={planForm.success_measure} onChange={(e) => setPlanForm({ ...planForm, success_measure: e.target.value })} />
                    </label>
                    {plan && (
                        <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.88rem' }}>
                            <input type="checkbox" checked={!!planForm.paused} onChange={(e) => setPlanForm({ ...planForm, paused: e.target.checked })} />
                            Pause this plan
                        </label>
                    )}
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button type="submit" disabled={busy || !planForm.goal.trim()} style={ui.btnPrimary}>Save plan</button>
                        <button type="button" onClick={() => setPlanForm(null)} style={ui.btnGhost}>Cancel</button>
                    </div>
                </form>
            )}

            {/* Plan header */}
            {plan && !planForm && (
                <section style={{ ...ui.card, marginBottom: '1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                            Goal{plan.target_date ? ` · by ${plan.target_date}` : ''}{plan.paused ? ' · paused' : ''}
                        </div>
                        {canEdit && (
                            <button type="button" onClick={() => setPlanForm({ goal: plan.goal || '', target_date: plan.target_date || '', success_measure: plan.success_measure || '', paused: !!plan.paused })} style={ui.btnLink}>Edit plan</button>
                        )}
                    </div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 700, margin: '0.25rem 0 0.5rem' }}>{plan.goal || 'No goal written yet.'}</div>
                    {plan.success_measure && <div style={ui.muted}><strong>How we'll know it worked:</strong> {plan.success_measure}</div>}
                </section>
            )}

            {/* Follow-through: an idea with no confirmed work for 45+ days shows as quiet */}
            {plan && !plan.paused && follow?.is_quiet && (
                <div role="status" style={{ ...ui.card, marginBottom: '1rem', borderColor: 'rgba(253,203,110,0.9)', background: 'rgba(253,203,110,0.12)' }}>
                    <strong>Quiet for {follow.quiet_days} days.</strong>{' '}
                    <span style={ui.muted}>No work has been confirmed here in a while. Taking one small task below is the fastest way to restart it.</span>
                </div>
            )}

            {/* Next 3 actions */}
            {plan && nextActions.length > 0 && (
                <section style={{ marginBottom: '1.2rem' }}>
                    <h3 style={ui.sectionTitle}>Next 3 things to do</h3>
                    <ol style={{ margin: 0, paddingLeft: '1.2rem' }}>
                        {nextActions.map((t) => (
                            <li key={t.id} style={{ marginBottom: '0.3rem' }}>
                                <span style={{ fontWeight: 600 }}>{t.title}</span>{' '}
                                <span style={ui.chip}>{t.is_remote ? 'Remote' : 'In person'}</span>
                            </li>
                        ))}
                    </ol>
                </section>
            )}

            {/* Milestones and tasks */}
            {plan && (
                <>
                    <h3 style={ui.sectionTitle}>Milestones and tasks</h3>
                    {milestones.map((m, i) => renderMilestone(m, i))}
                    {(unassigned.length > 0 || (canEdit && taskForm && !taskForm.milestone_id)) && (
                        <section style={{ ...ui.card, marginBottom: '1rem' }}>
                            <h4 style={{ margin: 0 }}>Other tasks</h4>
                            <ul style={{ margin: '0.5rem 0 0 0', padding: 0 }}>
                                {unassigned.map((t) => renderTaskRow(t))}
                            </ul>
                            {canEdit && taskForm && !taskForm.milestone_id && renderTaskForm()}
                        </section>
                    )}
                    {canEdit && (
                        msForm ? (
                            <form onSubmit={saveMilestone} style={{ ...ui.card, display: 'grid', gap: '0.45rem', marginBottom: '1rem' }}>
                                <input aria-label="Milestone" required maxLength={200} style={ui.input} placeholder="Milestone, e.g. First cleanup day" value={msForm.title} onChange={(e) => setMsForm({ ...msForm, title: e.target.value })} />
                                <input aria-label="Done when" style={ui.input} placeholder="Done when… e.g. 30 people turn up" value={msForm.done_when} onChange={(e) => setMsForm({ ...msForm, done_when: e.target.value })} />
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <button type="submit" disabled={busy || !msForm.title.trim()} style={ui.btnPrimary}>Add milestone</button>
                                    <button type="button" onClick={() => setMsForm(null)} style={ui.btnGhost}>Cancel</button>
                                </div>
                            </form>
                        ) : (
                            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
                                <button type="button" onClick={() => setMsForm({ title: '', done_when: '' })} style={ui.btnGhost}>+ Add a milestone</button>
                                {!taskForm && <button type="button" onClick={() => openTaskForm('')} style={ui.btnLink}>+ Add a task without a milestone</button>}
                            </div>
                        )
                    )}
                </>
            )}

            <Gate feature="roles_marketplace"><IdeaRoles idea={idea} canPost={canEdit} /></Gate>
            <Gate feature="volunteer_days"><IdeaEvents idea={idea} canHost={canEdit} /></Gate>

            {/* Crew */}
            <section style={{ ...ui.card, marginTop: '0.5rem' }}>
                <h3 style={ui.sectionTitle}>Crew</h3>
                {crew.length === 0 && <div style={ui.muted}>No crew yet.</div>}
                <ul style={{ margin: 0, padding: 0 }}>
                    {crew.map((c) => (
                        <li key={c.id} style={{ listStyle: 'none', display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0', flexWrap: 'wrap' }}>
                            <Person p={c.profile} />
                            <span style={ui.chip}>{levelInfo(c.level)?.active}</span>
                            {c.role && <span style={ui.muted}>{c.role}</span>}
                            {canEdit && c.level === 'crew' && (
                                <button type="button" disabled={busy} onClick={() => run(() => plans.setMemberLevel(c.id, 'steward'), 'Made a steward.')} style={ui.btnLink}>Make steward</button>
                            )}
                        </li>
                    ))}
                </ul>
                {canEdit && crewRequests.length > 0 && (
                    <div style={{ marginTop: '0.8rem' }}>
                        <div style={{ fontWeight: 800, fontSize: '0.9rem', marginBottom: '0.3rem' }}>Asking to join the crew</div>
                        {crewRequests.map((c) => (
                            <div key={c.id} style={{ padding: '0.5rem 0', borderTop: '1px solid var(--color-border)' }}>
                                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                    <Person p={c.profile} />
                                    {c.role && <span style={ui.chip}>{c.role}</span>}
                                    {c.hours_per_week != null && <span style={ui.chip}>{c.hours_per_week} h/week</span>}
                                    {(c.skills || []).map((s) => <span key={s} style={ui.chip}>{s}</span>)}
                                </div>
                                {c.message && <div style={{ ...ui.muted, margin: '0.3rem 0', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{c.message}</div>}
                                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.3rem' }}>
                                    <button type="button" disabled={busy} onClick={() => run(() => plans.reviewCommitment(c.id, true), 'Welcomed to the crew.')} style={ui.btnPrimary}>Accept</button>
                                    <button type="button" disabled={busy} onClick={() => run(() => plans.reviewCommitment(c.id, false))} style={ui.btnGhost}>Not now</button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <p style={{ ...ui.muted, marginTop: '1.2rem', textAlign: 'center' }}>
                New here? Read <FieldGuideLink articleId="how-it-works" /> and <FieldGuideLink articleId="before-you-meet" />.
            </p>
        </div>
    );
};

export default PlanPanel;
