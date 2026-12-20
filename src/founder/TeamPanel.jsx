// Team: the people who help run World of Ideas. Offers waiting for an answer,
// every role and committee with its people and how active they are, and the
// log of every decision. Staff tools are a separate, confirmed step.
import React, { useCallback, useEffect, useState } from 'react';
import {
    LOG_WORDS, OFFER_STATUS, TEAM_ROLE, addCommittee, decideOffer, fetchTeamOverview, giveTools, hoursLabel,
    inviteToTeam, removeCommittee, setTeamGroup, setTeamMember,
} from './teamAdminApi';
import { ago } from './homeApi';

const Err = ({ text }) => (text ? <div role="alert" className="fi-error fh-err">{text}</div> : null);
const fmtDay = (ts) => (ts ? new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const daysUntil = (ts) => Math.ceil((new Date(ts).getTime() - Date.now()) / 86400e3);
const OPEN = ['new', 'talking', 'trial'];

const TeamPanel = ({ onChanged }) => {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [showDone, setShowDone] = useState(false);
    const load = useCallback(async () => {
        const res = await fetchTeamOverview();
        if (res.success) { setData(res.data); setError(''); } else setError(res.reason);
    }, []);
    useEffect(() => { void load(); }, [load]);
    const after = async (res) => {
        if (!res.success) { setError(res.reason); return false; }
        setError('');
        await load();
        onChanged?.();
        return true;
    };

    if (!data) return <div className="fh-panel">{error ? <Err text={error} /> : <div className="fh-muted">Loading…</div>}</div>;
    const groups = data.groups || [];
    const apps = data.applications || [];
    const open = apps.filter((a) => OPEN.includes(a.status));
    const done = apps.filter((a) => !OPEN.includes(a.status));
    const helpers = new Set(groups.flatMap((g) => g.members.map((m) => m.user_id))).size;
    const seatsOpen = groups.filter((g) => g.recruiting).reduce((n, g) => n + Math.max(0, g.seats - g.members.length), 0);
    const trialsEnding = groups.flatMap((g) => g.members).filter((m) => m.role === 'trial' && m.trial_ends_at && daysUntil(m.trial_ends_at) <= 7).length;

    return (
        <div className="fh-panel">
            <Err text={error} />
            <div className="fh-card fh-team-top">
                <div>
                    <h3 className="fh-h3">Team and helpers</h3>
                    <p className="fh-muted fh-small fh-lead">
                        Moderators, admins, the social team, backers and committees. Members offer on the{' '}
                        <a className="fh-link" href="/helpers" target="_blank" rel="noopener noreferrer">Help run World of Ideas</a> page.
                        A trial lasts 30 days. Joining a team never gives staff tools: you give those separately.
                    </p>
                </div>
                <dl className="fh-nums">
                    <div><dt>Helpers</dt><dd>{helpers}</dd></div>
                    <div><dt>Offers waiting</dt><dd>{open.filter((a) => a.status === 'new').length}</dd></div>
                    <div><dt>Open seats</dt><dd>{seatsOpen}</dd></div>
                    <div><dt>Trials ending this week</dt><dd>{trialsEnding}</dd></div>
                </dl>
            </div>

            <section className="fh-card">
                <h3 className="fh-h3">Offers to help</h3>
                {open.length === 0 ? <p className="fh-muted">No open offers. Share the Help run World of Ideas page to find people.</p> : (
                    <ul className="fh-list">{open.map((a) => <OfferCard key={a.id} a={a} onDecide={async (s, note) => after(await decideOffer(a.id, s, note))} />)}</ul>
                )}
                {done.length > 0 && (
                    <>
                        <button type="button" className="fi-link" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
                            {showDone ? 'Hide' : 'Show'} answered in the last 30 days ({done.length})
                        </button>
                        {showDone && (
                            <ul className="fh-list fh-team-done">
                                {done.map((a) => (
                                    <li key={a.id} className="fh-small">
                                        <strong>{a.name}</strong> · {a.group_name} · <span className={`fh-status fh-tm-${a.status}`}>{OFFER_STATUS[a.status]}</span>
                                        <span className="fh-muted"> · {fmtDay(a.decided_at)}</span>
                                        {a.staff_note && <span className="fh-muted"> · {a.staff_note}</span>}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </section>

            <GroupList title="Roles" groups={groups.filter((g) => g.kind === 'role')} after={after} onError={setError} />
            <GroupList title="Committees" groups={groups.filter((g) => g.kind === 'committee')} after={after} onError={setError} canAdd />

            <section className="fh-card">
                <h3 className="fh-h3">Team log</h3>
                <p className="fh-muted fh-small fh-lead">Every offer, decision, staff-tools change and setting, newest first.</p>
                {(data.log || []).length === 0 ? <p className="fh-muted">Nothing yet.</p> : (
                    <ul className="fh-log">
                        {data.log.map((l, i) => (
                            <li key={i}>
                                <span className="fh-muted fh-small">{ago(l.created_at)}</span>
                                <span>
                                    {l.person ? <strong>{l.person}</strong> : null} {LOG_WORDS[l.action] || l.action}{' '}
                                    {l.group_key ? <em>{groups.find((g) => g.key === l.group_key)?.name || l.group_key}</em> : null}
                                    {l.detail && !['settings'].includes(l.action) ? <span className="fh-muted"> ({l.detail})</span> : null}
                                    {l.actor && l.actor !== l.person ? <span className="fh-muted"> · by {l.actor}</span> : null}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
};

const Fact = ({ children, tone }) => <span className={`fh-fact${tone ? ` is-${tone}` : ''}`}>{children}</span>;

const OfferCard = ({ a, onDecide }) => {
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const act = async (status) => {
        if (status === 'declined' && !window.confirm(`Decline ${a.name}'s offer to help with ${a.group_name}? They get a kind note.`)) return;
        setBusy(true);
        const ok = await onDecide(status, note);
        setBusy(false);
        if (ok) setNote('');
    };
    const ageLine = a.adult === true ? '18+' : a.adult === false ? 'Under 18' : 'Age not given';
    return (
        <li className="fh-item fh-offer">
            <div className="fh-offer-head">
                <div>
                    <div className="fh-item-title">{a.name} <span className="fh-muted fh-small">wants to help with</span> {a.group_name}</div>
                    <div className="fh-muted fh-small">{ago(a.created_at)}</div>
                </div>
                <span className={`fh-status fh-tm-${a.status}`}>{OFFER_STATUS[a.status]}</span>
            </div>
            <div className="fh-facts">
                <Fact>{a.account_days} days a member</Fact>
                <Fact>Trust {a.trust} · {a.trust_level}</Fact>
                <Fact tone={a.strikes_90d ? 'bad' : ''}>{a.strikes_90d ? `${a.strikes_90d} strike${a.strikes_90d === 1 ? '' : 's'} in 90 days` : 'No strikes'}</Fact>
                <Fact tone={a.adult === true ? '' : 'warn'}>{ageLine}</Fact>
                <Fact>{a.ideas} idea{a.ideas === 1 ? '' : 's'}</Fact>
                {a.hours_per_week ? <Fact>{hoursLabel(a.hours_per_week)}</Fact> : null}
                {a.time_zone ? <Fact>{a.time_zone}</Fact> : null}
                {a.site_role !== 'user' ? <Fact>Already {a.site_role}</Fact> : null}
                {(a.other_teams || []).length > 0 ? <Fact>Also on {a.other_teams.join(', ')}</Fact> : null}
            </div>
            <p className="fh-offer-why">{a.why}</p>
            {a.skills && <p className="fh-small"><span className="fh-muted">Skills:</span> {a.skills}</p>}
            {a.link && /^https:\/\//i.test(a.link) && (
                <p className="fh-small"><a className="fh-link" href={a.link} target="_blank" rel="noopener noreferrer nofollow">{a.link.replace(/^https:\/\//i, '')}</a></p>
            )}
            {a.staff_note && <p className="fh-small fh-muted">Your note: {a.staff_note}</p>}
            <div className="fh-row">
                <input className="fh-input fh-note-input" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)}
                    placeholder="Private note (only admins see it)" aria-label={`Private note about ${a.name}`} />
            </div>
            <div className="fh-row">
                {a.status === 'new' && <button type="button" className="fi-btn fi-btn-ghost" disabled={busy} onClick={() => act('talking')}>Talk first</button>}
                {a.status !== 'trial' && <button type="button" className="fi-btn" disabled={busy} onClick={() => act('trial')}>Start 30-day trial</button>}
                <button type="button" className={`fi-btn${a.status === 'trial' ? '' : ' fi-btn-ghost'}`} disabled={busy} onClick={() => act('accepted')}>Accept</button>
                <button type="button" className="fi-link fh-danger" disabled={busy} onClick={() => act('declined')}>Decline</button>
            </div>
        </li>
    );
};

const GroupList = ({ title, groups, after, onError, canAdd }) => {
    const [adding, setAdding] = useState(false);
    return (
        <section className="fh-card">
            <div className="fh-panel-head">
                <div>
                    <h3 className="fh-h3">{title}</h3>
                    <p className="fh-muted fh-small fh-lead">
                        {title === 'Roles' ? 'Moderators and admins are the only teams that come with staff tools.' : 'Small groups that own one part of the company. Add your own.'}
                    </p>
                </div>
                {canAdd && !adding && <button type="button" className="fi-btn" onClick={() => setAdding(true)}>Add a committee</button>}
            </div>
            {adding && <CommitteeForm onCancel={() => setAdding(false)} onSave={async (f) => { const ok = await after(await addCommittee(f.name, f.summary, f.seats)); if (ok) setAdding(false); }} />}
            <div className="fh-groups">
                {groups.map((g) => <GroupCard key={g.key} g={g} after={after} onError={onError} />)}
            </div>
        </section>
    );
};

const CommitteeForm = ({ onCancel, onSave }) => {
    const [f, setF] = useState({ name: '', summary: '', seats: 5 });
    return (
        <form className="fh-change" onSubmit={(e) => { e.preventDefault(); void onSave(f); }}>
            <div className="fh-grid3">
                <label className="fh-field">Name<input className="fh-input" required maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Schools committee" /></label>
                <label className="fh-field">What it does<input className="fh-input" maxLength={300} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></label>
                <label className="fh-field">Seats<input className="fh-input" type="number" min={1} max={500} value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} /></label>
            </div>
            <p className="fh-muted fh-small">It starts closed and 18+. Open it when you are ready for offers.</p>
            <div className="fh-row">
                <button type="submit" className="fi-btn" disabled={!f.name.trim()}>Add</button>
                <button type="button" className="fi-btn fi-btn-ghost" onClick={onCancel}>Cancel</button>
            </div>
        </form>
    );
};

const GroupCard = ({ g, after, onError }) => {
    const [invite, setInvite] = useState('');
    const [editSeats, setEditSeats] = useState(false);
    const [seats, setSeats] = useState(g.seats);
    const filled = g.members.length;
    const pct = Math.min(100, Math.round((filled / Math.max(1, g.seats)) * 100));
    const toolWord = g.grants_role === 'admin' ? 'admin' : 'moderator';
    const status = g.invite_only ? 'By invitation' : g.recruiting ? 'Taking offers' : g.paused_note ? 'Paused' : 'Closed';
    return (
        <article className={`fh-group${g.recruiting ? ' is-open' : ''}`} aria-labelledby={`grp-${g.key}`}>
            <div className="fh-group-head">
                <div>
                    <div id={`grp-${g.key}`} className="fh-item-title">{g.name}</div>
                    <div className="fh-muted fh-small">{g.summary}</div>
                </div>
                <span className={`fh-status ${g.recruiting ? 'fh-status-live' : ''}`}>{status}</span>
            </div>
            <div className="fh-seatline">
                <div className="fh-bar" role="progressbar" aria-valuemin={0} aria-valuemax={g.seats} aria-valuenow={filled} aria-label={`${filled} of ${g.seats} seats filled`}>
                    <span style={{ width: `${pct}%` }} />
                </div>
                {editSeats ? (
                    <form className="fh-row" onSubmit={async (e) => { e.preventDefault(); if (await after(await setTeamGroup(g.key, { seats: Number(seats) }))) setEditSeats(false); }}>
                        <input className="fh-input fh-num-input" type="number" min={1} max={500} value={seats} onChange={(e) => setSeats(e.target.value)} aria-label="Seats" />
                        <button type="submit" className="fi-link">Save</button>
                    </form>
                ) : (
                    <button type="button" className="fi-link fh-small" onClick={() => setEditSeats(true)} title="Change seats">{filled} of {g.seats} seats</button>
                )}
            </div>
            <div className="fh-group-meta fh-small fh-muted">
                {g.opens_with_name ? <span>Planned for {g.opens_with_name}</span> : null}
                {g.adults_only ? <span>18+</span> : <span>13+</span>}
                <span>{g.min_account_days}+ days a member</span>
                {g.clean_record ? <span>No recent strikes</span> : null}
                {g.grants_role ? <span>Comes with {toolWord} tools</span> : null}
            </div>
            {g.paused_note && !g.recruiting && <p className="fh-small fh-gate">{g.paused_note}</p>}

            {g.members.length > 0 && (
                <ul className="fh-members">
                    {g.members.map((m) => <MemberRow key={m.user_id} g={g} m={m} after={after} />)}
                </ul>
            )}

            <div className="fh-row fh-group-actions">
                {!g.invite_only && (
                    <label className="fh-check fh-small">
                        <input type="checkbox" checked={g.recruiting} onChange={async (e) => {
                            const on = e.target.checked;
                            if (on && g.paused_note && !window.confirm(`${g.name} is marked: "${g.paused_note}" Open it for offers anyway?`)) return;
                            await after(await setTeamGroup(g.key, on ? { recruiting: true, paused_note: '' } : { recruiting: false }));
                        }} /> Taking offers
                    </label>
                )}
                <form className="fh-row fh-invite" onSubmit={async (e) => {
                    e.preventDefault();
                    if (!invite.trim()) return;
                    if (await after(await inviteToTeam(g.key, invite.trim(), g.grants_role ? 'trial' : 'member'))) setInvite('');
                }}>
                    <input className="fh-input" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="Add by name" aria-label={`Add someone to ${g.name} by their name`} maxLength={60} />
                    <button type="submit" className="fi-btn fi-btn-ghost" disabled={!invite.trim()}>Add</button>
                </form>
                {g.kind === 'committee' && g.members.length === 0 && (
                    <button type="button" className="fi-link fh-danger fh-push" onClick={async () => {
                        if (!window.confirm(`Remove the ${g.name}?`)) return;
                        const res = await removeCommittee(g.key);
                        if (!res.success) onError(res.reason); else await after(res);
                    }}>Remove committee</button>
                )}
            </div>
        </article>
    );
};

const MemberRow = ({ g, m, after }) => {
    const hasTools = g.grants_role && m.site_role === g.grants_role;
    const isMods = g.grants_role === 'moderator';
    const quiet = isMods && (!m.last_decision_at || Date.now() - new Date(m.last_decision_at).getTime() > 14 * 86400e3);
    return (
        <li className="fh-member">
            <div className="fh-member-main">
                <span className="fh-item-title">{m.name}</span>
                <span className={`fh-status fh-tm-${m.role}`}>{TEAM_ROLE[m.role]}{m.role === 'trial' && m.trial_ends_at ? ` · ends ${fmtDay(m.trial_ends_at)}` : ''}</span>
                {hasTools && <span className="fh-pill">Has {g.grants_role} tools</span>}
                {m.adult === false && <span className="fh-pill fh-pill-warn">Under 18</span>}
            </div>
            {isMods && (
                <div className="fh-small fh-muted">
                    {m.decisions_30d} decision{m.decisions_30d === 1 ? '' : 's'} in 30 days
                    {m.overturned_90d ? ` · ${m.overturned_90d} overturned on appeal` : ''}
                    {quiet ? <span className="fh-quiet"> · quiet for 14+ days</span> : ''}
                </div>
            )}
            <div className="fh-row fh-member-actions">
                {m.role === 'trial' && <button type="button" className="fi-link" onClick={async () => after(await setTeamMember(g.key, m.user_id, 'member'))}>Make member</button>}
                {m.role === 'member' && <button type="button" className="fi-link" onClick={async () => after(await setTeamMember(g.key, m.user_id, 'lead'))}>Make lead</button>}
                {m.role === 'lead' && <button type="button" className="fi-link" onClick={async () => after(await setTeamMember(g.key, m.user_id, 'member'))}>Not lead</button>}
                {g.grants_role && !hasTools && m.adult === true && (
                    <button type="button" className="fi-link" onClick={async () => {
                        if (!window.confirm(`Give ${m.name} ${g.grants_role} tools? They can ${g.grants_role === 'admin' ? 'change every setting, including staff tools' : 'hide posts, give strikes and see reports'}.`)) return;
                        await after(await giveTools(g.key, m.user_id, true));
                    }}>Give {g.grants_role} tools</button>
                )}
                {hasTools && (
                    <button type="button" className="fi-link" onClick={async () => {
                        if (!window.confirm(`Take ${g.grants_role} tools from ${m.name}?`)) return;
                        await after(await giveTools(g.key, m.user_id, false));
                    }}>Take tools back</button>
                )}
                <button type="button" className="fi-link fh-danger" onClick={async () => {
                    if (!window.confirm(`Remove ${m.name} from ${g.name}?${g.grants_role ? ` This also takes back ${g.grants_role} tools if no other team gives them.` : ''}`)) return;
                    await after(await setTeamMember(g.key, m.user_id, null));
                }}>Remove</button>
            </div>
        </li>
    );
};

export default TeamPanel;
