// The 60-second welcome: (1) pick what you care about, (2) how you like to help,
// (3) one club to join, one idea to follow and one task to try, each one tap.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Shuffle, ArrowLeft, Users, Lightbulb, HeartHandshake, Clock, MapPin, Globe2 } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePlans } from '../context/PlansContext';
import { Button, Lead, compact } from '../redesign/ui';
import { THEMES, getCategory } from '../data/categories';
import useOpenResult from '../search/useOpenResult';
import { WAYS, MAX_WAYS, pickFirstSteps, cleanPicks } from './picks';
import { saveOnboarding } from './api';
import { MISSION_CATEGORIES } from '../components/missions/api';
import { loadJoinables, openPick } from '../join/api';
import { missionPick } from '../join/picks';
import logo from '../assets/logo.png';
import './onboarding.css';

const STEPS = 3;
const SIZE = { hour: 'About an hour', day: 'About a day', week: 'About a week' };

// A real open mission, in the shape of a task, for when no idea needs a hand yet.
const missionTask = (m) => ({ id: m.id, mission: true, title: m.title, details: m.description, size: m.effort, is_remote: m.is_remote, city: m.city, idea_category: MISSION_CATEGORIES[m.category]?.site });

const firstName = (u) => String(u?.display_name || u?.username || '').trim().split(/\s+/)[0] || '';

export default function WelcomeFlow({ initial, onDone }) {
    const { user, ideas, getGroups, joinGroup, saveIdea, savedIdeaIds, setCurrentPage } = useAppContext();
    const { getNeedsYou } = usePlans();
    const openResult = useOpenResult();
    const [step, setStep] = useState(0);
    const [interests, setInterests] = useState(() => initial?.interests || []);
    const [ways, setWays] = useState(() => initial?.ways || []);
    const [clubs, setClubs] = useState(null);
    const [tasks, setTasks] = useState(null);
    const [turn, setTurn] = useState({ club: 0, idea: 0, task: 0 });
    const [took, setTook] = useState({});
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const started = useRef(Date.now());
    const dialogRef = useRef(null);

    // Fetch clubs and tasks while they pick, so step 3 is ready when they get there.
    useEffect(() => {
        let live = true;
        Promise.resolve(getGroups?.()).then((rows) => live && setClubs(Array.isArray(rows) ? rows : [])).catch(() => live && setClubs([]));
        Promise.all([
            Promise.resolve(getNeedsYou?.(40)).catch(() => []),
            loadJoinables().then((r) => r.missions.filter((m) => missionPick(m, { userId: user?.id }))).catch(() => []),
        ]).then(([rows, missions]) => { if (live) setTasks([...(Array.isArray(rows) ? rows : []), ...missions.map(missionTask)]); });
        return () => { live = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, []);
    useEffect(() => { dialogRef.current?.querySelector('h2')?.focus(); }, [step]);

    const picks = useMemo(() => (step < 2 ? null : pickFirstSteps({
        interests, ways, ideas: ideas || [], clubs: clubs || [], tasks: tasks || [], userId: user?.id, savedIds: savedIdeaIds || [],
    })), [step, interests, ways, ideas, clubs, tasks, user?.id, savedIdeaIds]);
    // "Show another" walks through the spares; whatever they already acted on stays put.
    const current = (kind) => {
        const list = picks?.[`${kind}s`] || [];
        return list.length ? list[turn[kind] % list.length] : null;
    };
    const club = current('club');
    const idea = current('idea');
    const task = current('task');

    const finish = async (how, after, extra = {}) => {
        const seconds = (Date.now() - started.current) / 1000;
        const p = cleanPicks({ interests, ways });
        const did = { ...took, ...extra };
        onDone(how);
        if (after) after();
        await saveOnboarding(user?.id, {
            ...p,
            first: { club: did.club ? club?.item?.id : null, idea: did.idea ? idea?.item?.id : null, task: did.task && !task?.item?.mission ? (task?.item?.task_id || task?.item?.id) : null },
            took: did,
            done: how,
            seconds,
        });
    };

    const onKeyDown = (e) => { if (e.key === 'Escape') { e.preventDefault(); void finish('skipped'); } };

    const toggle = (list, set, id, max) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-max));

    const join = async () => {
        if (!club || busy) return;
        setBusy('club'); setError('');
        try {
            const res = await joinGroup(club.item.id, user.id);
            if (res?.success) setTook((t) => ({ ...t, club: res.requested ? 'requested' : 'joined' }));
            else setError(res?.reason || 'Could not join that club. Try another.');
        } catch (e) { setError(e?.message || 'Could not join that club.'); }
        setBusy('');
    };
    const save = async () => {
        if (!idea || busy) return;
        setBusy('idea'); setError('');
        try {
            if (!(savedIdeaIds || []).map(String).includes(String(idea.item.id))) {
                const res = await saveIdea(idea.item.id);
                if (res && res.success === false) throw new Error(res.reason);
            }
            setTook((t) => ({ ...t, idea: 'saved' }));
        } catch (e) { setError(e?.message || 'Could not save that idea.'); }
        setBusy('');
    };
    const openTask = () => {
        if (!task) return;
        if (task.item.mission) {
            void finish('completed', () => openPick({ kind: 'mission', id: task.item.id }, setCurrentPage), { task: 'opened' });
            return;
        }
        const row = { kind: 'work', id: task.item.task_id || task.item.id, meta: { type: 'task', idea_id: task.item.idea_id } };
        void finish('completed', () => { void openResult(row); }, { task: 'opened' });
    };
    const another = (kind) => { setError(''); setTurn((t) => ({ ...t, [kind]: t[kind] + 1 })); };

    const name = firstName(user);
    const loadingPicks = step === 2 && (clubs === null || tasks === null);

    return (
        <>
            <div className="ds-scrim ob-scrim" />
            <div className="ob" role="dialog" aria-modal="true" aria-labelledby="ob-title" ref={dialogRef} onKeyDown={onKeyDown}>
                <div className="ob-top">
                    {step > 0
                        ? <button type="button" className="ob-back" onClick={() => setStep((s) => s - 1)}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
                        : <span className="ob-brand"><img src={logo} alt="" /> World of Ideas</span>}
                    <div className="ob-progress" role="progressbar" aria-label="Welcome progress" aria-valuemin={1} aria-valuemax={STEPS} aria-valuenow={step + 1} aria-valuetext={`Step ${step + 1} of ${STEPS}`}>
                        {Array.from({ length: STEPS }, (_, i) => <span key={i} className={i <= step ? 'is-on' : ''} />)}
                    </div>
                    <button type="button" className="ob-skip" onClick={() => finish('skipped')}>Skip</button>
                </div>

                <div className="ob-body">
                    {step === 0 && (
                        <>
                            <p className="ob-eyebrow">Welcome{name ? `, ${name}` : ''} · about a minute</p>
                            <h2 id="ob-title" className="ob-title" tabIndex={-1}>What do you care about?</h2>
                            <p className="ob-sub">Pick a few. We’ll suggest a club, an idea and a task to start with.</p>
                            <div className="ob-themes" role="group" aria-label="Topics">
                                {THEMES.map((t) => {
                                    const on = interests.includes(t.id);
                                    return (
                                        <button key={t.id} type="button" className="ob-theme" aria-pressed={on} style={{ '--hue': t.color }} onClick={() => toggle(interests, setInterests, t.id, 9)}>
                                            <span className="ob-theme-icon" aria-hidden="true">{t.icon}</span>
                                            <span className="ob-theme-label">{t.label}</span>
                                            {on && <span className="ob-check" aria-hidden="true"><Check size={13} strokeWidth={3} /></span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    {step === 1 && (
                        <>
                            <p className="ob-eyebrow">Step 2 of 3</p>
                            <h2 id="ob-title" className="ob-title" tabIndex={-1}>How do you like to help?</h2>
                            <p className="ob-sub">Pick up to two, so the tasks we show fit you. You can change this later.</p>
                            <div className="ob-ways" role="group" aria-label="Ways to help">
                                {WAYS.map((w) => {
                                    const on = ways.includes(w.id);
                                    return (
                                        <button key={w.id} type="button" className="ob-way" aria-pressed={on} onClick={() => toggle(ways, setWays, w.id, MAX_WAYS)}>
                                            <span aria-hidden="true">{w.icon}</span>{w.label}
                                            {on && <Check size={15} className="ob-way-check" aria-hidden="true" />}
                                        </button>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    {step === 2 && (
                        <>
                            <p className="ob-eyebrow">Step 3 of 3</p>
                            <h2 id="ob-title" className="ob-title" tabIndex={-1}>Your first three</h2>
                            <p className="ob-sub">One tap each. Picked from what you care about.</p>
                            {loadingPicks ? <p className="ob-loading" role="status">Finding your matches…</p> : (
                                <div className="ob-picks">
                                    <PickCard tone="clubs" label="Join a club" icon={Users} pick={club} onAnother={() => another('club')} canShuffle={(picks?.clubs || []).length > 1 && !took.club}
                                        empty="No clubs match yet. You can start one from Create.">
                                        {club && (
                                            <>
                                                <div className="ob-pick-main">
                                                    <Lead tone="clubs" icon={club.item.badge || '🏠'} />
                                                    <div>
                                                        <p className="ob-pick-title">{club.item.name}</p>
                                                        <p className="ob-pick-meta">{[(club.item.members || []).length ? `${compact((club.item.members || []).length)} member${(club.item.members || []).length === 1 ? '' : 's'}` : 'New club', club.item.description].filter(Boolean).join(' · ')}</p>
                                                    </div>
                                                </div>
                                                <Button kind={took.club ? 'secondary' : 'primary'} size="sm" disabled={!!took.club || busy === 'club'} onClick={join}>
                                                    {took.club === 'joined' ? <><Check size={15} aria-hidden="true" /> Joined</> : took.club === 'requested' ? 'Request sent' : busy === 'club' ? 'Joining…' : club.item.join_policy === 'request' ? 'Ask to join' : 'Join'}
                                                </Button>
                                            </>
                                        )}
                                    </PickCard>

                                    <PickCard tone="ideas" label="Follow an idea" icon={Lightbulb} pick={idea} onAnother={() => another('idea')} canShuffle={(picks?.ideas || []).length > 1 && !took.idea}
                                        empty="No ideas here yet. Yours could be the first.">
                                        {idea && (() => {
                                            const cat = getCategory(idea.item.category || idea.item.type);
                                            const votes = Number(idea.item.votes ?? 0) + Number(idea.item.base_votes ?? 0);
                                            return (
                                                <>
                                                    <div className="ob-pick-main">
                                                        <Lead color={cat.color} icon={cat.icon} />
                                                        <div>
                                                            <p className="ob-pick-title">{idea.item.title}</p>
                                                            <p className="ob-pick-meta">{cat.label}{votes ? ` · ${compact(votes)} votes` : ''}</p>
                                                        </div>
                                                    </div>
                                                    <Button kind={took.idea ? 'secondary' : 'primary'} size="sm" disabled={!!took.idea || busy === 'idea'} onClick={save}>
                                                        {took.idea ? <><Check size={15} aria-hidden="true" /> Saved</> : busy === 'idea' ? 'Saving…' : 'Save idea'}
                                                    </Button>
                                                </>
                                            );
                                        })()}
                                    </PickCard>

                                    <PickCard tone="needs" label="Try a task" icon={HeartHandshake} pick={task} onAnother={() => another('task')} canShuffle={(picks?.tasks || []).length > 1}
                                        empty="No open tasks in these topics yet. Check Needs you on Home soon.">
                                        {task && (
                                            <>
                                                <div className="ob-pick-main">
                                                    <Lead tone="needs" icon={HeartHandshake} />
                                                    <div>
                                                        <p className="ob-pick-title">{task.item.title}</p>
                                                        <p className="ob-pick-meta">
                                                            <span><Clock size={12} aria-hidden="true" /> {SIZE[task.item.size] || 'Small task'}</span>
                                                            <span>{task.item.is_remote ? <><Globe2 size={12} aria-hidden="true" /> Remote</> : <><MapPin size={12} aria-hidden="true" /> {task.item.city || 'In person'}</>}</span>
                                                            {task.item.idea_title && <span>for {task.item.idea_title}</span>}
                                                        </p>
                                                    </div>
                                                </div>
                                                <Button kind="primary" size="sm" onClick={openTask}>See task</Button>
                                            </>
                                        )}
                                    </PickCard>
                                </div>
                            )}
                            {error && <p className="ob-error" role="alert">{error}</p>}
                        </>
                    )}
                </div>

                <div className="ob-foot">
                    {step === 0 && (
                        <Button kind="primary" block disabled={!interests.length} onClick={() => setStep(1)}>
                            {interests.length ? `Continue with ${interests.length} topic${interests.length === 1 ? '' : 's'}` : 'Pick at least one topic'}
                        </Button>
                    )}
                    {step === 1 && (
                        <Button kind={ways.length ? 'primary' : 'secondary'} block onClick={() => setStep(2)}>
                            {ways.length ? 'Continue' : 'Skip this step'}
                        </Button>
                    )}
                    {step === 2 && (
                        <Button kind="primary" block onClick={() => finish('completed')}>
                            {Object.keys(took).length ? 'Finish' : 'Finish for now'}
                        </Button>
                    )}
                </div>
            </div>
        </>
    );
}

function PickCard({ tone, label, icon, pick, onAnother, canShuffle, empty, children }) {
    return (
        <section className="ob-pick" data-tone={tone} aria-label={label}>
            <div className="ob-pick-head">
                <span className="ob-pick-label"><Lead tone={tone} icon={icon} solid /> {label}</span>
                {canShuffle && <button type="button" className="ob-another" onClick={onAnother}><Shuffle size={13} aria-hidden="true" /> Another</button>}
            </div>
            {pick ? (
                <>
                    {pick.reason && <p className="ob-reason">{pick.reason}</p>}
                    <div className="ob-pick-row">{children}</div>
                </>
            ) : <p className="ob-empty">{empty}</p>}
        </section>
    );
}
