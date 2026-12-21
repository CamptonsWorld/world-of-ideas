// One Join button for ideas and clubs: watch, support, contribute, crew, steward.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { LEVELS, levelInfo, levelRank, usePlans } from '../../context/PlansContext';
import { ui } from './ui';
import SkillInput from '../SkillInput';
import { askToJoin } from '../../auth/joinPrompt';

export const summarizeCommitments = (rows) => {
    const counts = { watch: 0, support: 0, contribute: 0, crew: 0, steward: 0 };
    rows.forEach((r) => { counts[r.level] = (counts[r.level] || 0) + 1; });
    const parts = [];
    if (counts.steward + counts.crew) parts.push(`${counts.steward + counts.crew} on the crew`);
    if (counts.contribute) parts.push(`${counts.contribute} contributing`);
    if (counts.support) parts.push(`${counts.support} supporting`);
    if (counts.watch) parts.push(`${counts.watch} watching`);
    return parts.join(' · ');
};

const JoinButton = ({ spaceType = 'idea', spaceId, onChange, refreshKey = 0 }) => {
    const { user } = useAppContext();
    const { getCommitments, setCommitment, leaveSpace } = usePlans();
    const [rows, setRows] = useState([]);
    const [open, setOpen] = useState(false);
    const [crewForm, setCrewForm] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const boxRef = useRef(null);

    const load = useCallback(async () => {
        if (!spaceId) return;
        try { setRows(await getCommitments(spaceType, spaceId)); } catch (e) { setError(e.message); }
    }, [getCommitments, spaceType, spaceId]);
    useEffect(() => { void load(); }, [load, refreshKey]);

    useEffect(() => {
        if (!open) return undefined;
        const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) { setOpen(false); setCrewForm(null); } };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [open]);

    const mine = useMemo(() => rows.find((r) => r.user_id === user?.id) || null, [rows, user?.id]);
    const summary = useMemo(() => summarizeCommitments(rows), [rows]);

    const choose = async (level, extra = {}) => {
        setBusy(true); setError('');
        try {
            await setCommitment(spaceType, spaceId, level, extra);
            await load();
            setCrewForm(null);
            setOpen(false);
            onChange?.();
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    };

    const leave = async () => {
        setBusy(true); setError('');
        try {
            await leaveSpace(spaceType, spaceId);
            await load();
            setOpen(false);
            onChange?.();
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    };

    const current = mine ? levelInfo(mine.level) : null;
    const label = current ? current.active : 'Join';
    const pending = mine?.requested_level === 'crew';

    return (
        <div ref={boxRef} style={{ position: 'relative', display: 'inline-flex', flexDirection: 'column', gap: '0.3rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                    type="button"
                    aria-haspopup="true"
                    aria-expanded={open}
                    onClick={() => { if (!user) { askToJoin(spaceType === 'club' ? 'Join to be part of this club.' : 'Join to help build this idea.', spaceType === 'club' ? { club: spaceId } : { idea: spaceId }); return; } setOpen((o) => !o); }}
                    style={{ ...(current ? ui.btnGhost : ui.btnPrimary), padding: '0.5rem 1.1rem' }}
                >
                    {current ? `\u2713 ${label}` : 'Join'} <span aria-hidden="true">{'\u25be'}</span>
                </button>
                {pending && <span style={ui.chip}>Crew request pending</span>}
                {summary && <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>{summary}</span>}
            </div>
            {error && <div role="alert" style={ui.error}>{error}</div>}

            {open && (
                <div role="menu" style={{
                    position: 'absolute', top: '110%', left: 0, zIndex: 50, width: 'min(360px, 86vw)',
                    background: 'var(--bg-panel)', border: '1px solid var(--color-border)', borderRadius: '14px',
                    boxShadow: 'var(--shadow-hover)', padding: '0.5rem',
                }}>
                    {LEVELS.map((lvl) => {
                        const isCurrent = mine?.level === lvl.id;
                        const stewardOnly = lvl.id === 'steward' && mine?.level !== 'steward';
                        const crewAlready = lvl.id === 'crew' && levelRank(mine?.level) >= 4;
                        const disabled = busy || stewardOnly || isCurrent || (lvl.id === 'crew' && pending) || crewAlready;
                        return (
                            <button
                                key={lvl.id}
                                type="button"
                                role="menuitem"
                                disabled={disabled}
                                onClick={() => (lvl.id === 'crew' && spaceType === 'idea'
                                    ? setCrewForm({ role: '', skills: '', hours: '', message: '' })
                                    : choose(lvl.id))}
                                style={{
                                    display: 'block', width: '100%', textAlign: 'left', padding: '0.6rem 0.7rem', borderRadius: '10px',
                                    border: 'none', background: isCurrent ? 'var(--bg-pill)' : 'transparent',
                                    cursor: disabled ? 'default' : 'pointer', opacity: stewardOnly ? 0.55 : 1,
                                    fontFamily: 'inherit', color: 'var(--color-text-main)',
                                }}
                            >
                                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                                    {isCurrent ? '\u2713 ' : ''}{lvl.label} <span style={{ fontWeight: 500, color: 'var(--color-text-muted)' }}>· "{lvl.says}"</span>
                                </div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>{lvl.gets}</div>
                            </button>
                        );
                    })}

                    {crewForm && (
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                const hours = parseInt(crewForm.hours, 10);
                                void choose('crew', {
                                    role: crewForm.role.trim(),
                                    skills: crewForm.skills.split(',').map((s) => s.trim()).filter(Boolean),
                                    hours: Number.isFinite(hours) ? Math.min(Math.max(hours, 0), 80) : undefined,
                                    message: crewForm.message.trim(),
                                });
                            }}
                            style={{ padding: '0.6rem', borderTop: '1px solid var(--color-border)', marginTop: '0.3rem', display: 'grid', gap: '0.45rem' }}
                        >
                            <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>Ask to join the crew</div>
                            <input aria-label="Role" style={ui.input} placeholder="Role you'd take, e.g. Volunteer lead" value={crewForm.role} onChange={(e) => setCrewForm({ ...crewForm, role: e.target.value })} />
                            <SkillInput ariaLabel="Skills" style={ui.input} placeholder="Skills, separated by commas" value={crewForm.skills} onChange={(e) => setCrewForm({ ...crewForm, skills: e.target.value })} />
                            <input aria-label="Hours per week" style={ui.input} type="number" min="0" max="80" placeholder="Hours per week" value={crewForm.hours} onChange={(e) => setCrewForm({ ...crewForm, hours: e.target.value })} />
                            <textarea aria-label="Message to the stewards" style={{ ...ui.input, minHeight: '60px' }} placeholder="A note to the stewards (optional)" value={crewForm.message} onChange={(e) => setCrewForm({ ...crewForm, message: e.target.value })} />
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button type="submit" disabled={busy} style={ui.btnPrimary}>Send request</button>
                                <button type="button" onClick={() => setCrewForm(null)} style={ui.btnGhost}>Cancel</button>
                            </div>
                        </form>
                    )}

                    {mine && mine.level !== 'steward' && (
                        <button type="button" onClick={leave} disabled={busy} style={{ ...ui.btnLink, display: 'block', margin: '0.3rem 0.7rem 0.4rem' }}>
                            Leave
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

export default JoinButton;
