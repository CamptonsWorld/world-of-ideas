// The one-screen sign-up for the volunteer program. It asks only what matching
// needs: no legal name, address, school, ID or bank details.
import React, { useState } from 'react';
import { Button, Card } from '../redesign/ui';
import SkillInput from './SkillList';
import { TRACKS, GOALS, HOURS, TIMES, GETTING_AROUND, PROGRAM_NAME } from './name';
import { joinProgram } from './api';
import { kitUrl } from './kit';

const toggleIn = (list, id, max = 99) => (list.includes(id) ? list.filter((x) => x !== id) : list.length < max ? [...list, id] : list);

function Choices({ label, options, value, onChange, max, hint }) {
    return (
        <fieldset className="pg-field">
            <legend>{label}{hint && <span className="ds-muted"> {hint}</span>}</legend>
            <div className="pg-choices">
                {options.map((o) => (
                    <button key={o.id} type="button" aria-pressed={value.includes(o.id)} onClick={() => onChange(toggleIn(value, o.id, max))}>
                        {o.emoji ? `${o.emoji} ` : ''}{o.label}
                    </button>
                ))}
            </div>
        </fieldset>
    );
}

export default function JoinForm({ start, onJoined, onCancel }) {
    const [tracks, setTracks] = useState(start?.tracks || []);
    const [goals, setGoals] = useState(start?.goals || ['help']);
    const [hours, setHours] = useState(start?.hours_band || '2-4');
    const [onlineOnly, setOnlineOnly] = useState(!!start?.online_only);
    const [town, setTown] = useState(start?.town || '');
    const [times, setTimes] = useState(start?.free_times || []);
    const [getAround, setGetAround] = useState(start?.getting_around || []);
    const [skillsHave, setSkillsHave] = useState(start?.skills_have || []);
    const [skillsWant, setSkillsWant] = useState(start?.skills_want || []);
    const [wantsMentor, setWantsMentor] = useState(!!start?.wants_mentor);
    const [wantsToMentor, setWantsToMentor] = useState(!!start?.wants_to_mentor);
    const [pledge, setPledge] = useState(!!start);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');

    const ready = tracks.length > 0 && (onlineOnly || town.trim().length >= 2) && pledge;
    const submit = async (e) => {
        e.preventDefault();
        setBusy(true); setErr('');
        try {
            await joinProgram({ tracks, goals, hours, town, onlineOnly, times, getAround, skillsHave, skillsWant, wantsMentor, wantsToMentor, pledge });
            onJoined?.();
        } catch (x) { setErr(x.message); } finally { setBusy(false); }
    };

    return (
        <Card className="pg-form">
            <form onSubmit={submit}>
                <h2 className="ds-h3" style={{ marginTop: 0 }}>{start ? 'Change your answers' : `Join ${PROGRAM_NAME}`}</h2>
                <p className="ds-muted" style={{ marginTop: 0 }}>About 90 seconds. We only ask what we need to find you deeds and a crew.</p>

                <Choices label="Your track" hint="(one or two)" options={TRACKS} value={tracks} onChange={setTracks} max={2} />

                <fieldset className="pg-field">
                    <legend>Where</legend>
                    <label className="pg-inline">
                        <input type="checkbox" checked={onlineOnly} onChange={(e) => setOnlineOnly(e.target.checked)} /> Online only
                    </label>
                    {!onlineOnly && (
                        <input className="ds-input" value={town} maxLength={80} onChange={(e) => setTown(e.target.value)}
                            placeholder="Your town or city, for example Phoenix" aria-label="Town or city" autoComplete="address-level2" />
                    )}
                    <p className="ds-muted pg-small">Just the town. Never your address.</p>
                </fieldset>

                <fieldset className="pg-field">
                    <legend>Time each week</legend>
                    <div className="pg-choices">
                        {HOURS.map((h) => <button key={h.id} type="button" aria-pressed={hours === h.id} onClick={() => setHours(h.id)}>{h.label}</button>)}
                    </div>
                </fieldset>

                <Choices label="What you want from it" hint="(pick any)" options={GOALS} value={goals} onChange={setGoals} />
                <Choices label="When you are free" hint="(optional)" options={TIMES} value={times} onChange={setTimes} />
                <Choices label="How you get around" hint="(optional, keeps deeds reachable)" options={GETTING_AROUND} value={getAround} onChange={setGetAround} />

                <div className="pg-field">
                    <span className="pg-label">Skills you have <span className="ds-muted">(optional)</span></span>
                    <SkillInput value={skillsHave} onChange={setSkillsHave} placeholder="Gardening, design, Spanish…" />
                </div>
                <div className="pg-field">
                    <span className="pg-label">Skills you want to learn <span className="ds-muted">(optional)</span></span>
                    <SkillInput value={skillsWant} onChange={setSkillsWant} placeholder="First aid, web building…" />
                </div>

                <fieldset className="pg-field">
                    <legend>Mentoring <span className="ds-muted">(opens later)</span></legend>
                    <label className="pg-inline"><input type="checkbox" checked={wantsMentor} onChange={(e) => setWantsMentor(e.target.checked)} /> I&apos;d like a mentor</label>
                    <label className="pg-inline"><input type="checkbox" checked={wantsToMentor} onChange={(e) => setWantsToMentor(e.target.checked)} /> I&apos;d like to mentor someone</label>
                </fieldset>

                <fieldset className="pg-field pg-pledge">
                    <legend>The pledge</legend>
                    <label className="pg-inline">
                        <input type="checkbox" checked={pledge} onChange={(e) => setPledge(e.target.checked)} />
                        <span>I&apos;ll stay safe, log only what I really did, ask before I help, and follow the <a href={kitUrl('safety')} target="_blank" rel="noopener noreferrer">safety card</a> and the community rules.</span>
                    </label>
                </fieldset>

                {err && <p className="pg-msg" data-tone="warn" role="alert">{err}</p>}
                <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                    <Button kind="primary" type="submit" disabled={!ready || busy}>{start ? 'Save' : 'Join'}</Button>
                    {onCancel && <Button kind="ghost" type="button" onClick={onCancel}>Cancel</Button>}
                </div>
            </form>
        </Card>
    );
}
