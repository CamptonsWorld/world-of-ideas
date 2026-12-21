// "Help run World of Ideas": the roles and committees that run the site, what
// each asks, and a short form to offer help. Admins decide in Founder home.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { HOURS, MY_STATUS, fetchMyOffers, fetchOpenTeams, offerToHelp, withdrawOffer } from './helpersApi';
import './helpers.css';
import JoinLink from '../auth/JoinLink';

export const OPEN_HELPERS_KEY = 'woi_open_helpers';
const peekOpen = () => { try { return localStorage.getItem(OPEN_HELPERS_KEY) || null; } catch { return null; } };
const clearOpen = () => { try { localStorage.removeItem(OPEN_HELPERS_KEY); } catch { /* private mode */ } };
const OPEN_STATUSES = ['new', 'talking', 'trial'];

const HelpersPage = () => {
    const { user } = useAppContext();
    const [teams, setTeams] = useState(null);
    const [offers, setOffers] = useState([]);
    const [error, setError] = useState('');
    const [focus, setFocus] = useState(peekOpen);
    const [thanks, setThanks] = useState('');

    const load = useCallback(async () => {
        const [t, o] = await Promise.all([fetchOpenTeams(), user ? fetchMyOffers() : Promise.resolve({ success: true, data: [] })]);
        if (t.success) { setTeams(t.data || []); setError(''); } else setError(t.reason);
        if (o.success) setOffers(o.data || []);
    }, [user]);
    useEffect(() => { void load(); }, [load]);

    // /?helpers=<team> (from a notification) opens that team's card.
    useEffect(() => {
        const onOpen = () => setFocus(peekOpen());
        window.addEventListener('woi-open-helpers', onOpen);
        return () => window.removeEventListener('woi-open-helpers', onOpen);
    }, []);
    useEffect(() => {
        if (!focus || !teams) return;
        clearOpen();
        const el = document.getElementById(`team-${focus}`);
        if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    }, [focus, teams]);

    const roles = (teams || []).filter((t) => t.kind === 'role');
    const committees = (teams || []).filter((t) => t.kind === 'committee');
    const open = offers.filter((o) => OPEN_STATUSES.includes(o.status));

    return (
        <div className="tm-page">
            <header className="tm-hero">
                <div className="tm-eyebrow">Join the team</div>
                <h1 className="tm-title">Help run World of Ideas</h1>
                <p className="tm-lead">
                    World of Ideas is run by the people who use it. Pick a role or committee, tell us why you want to help,
                    and the founder reads every offer. New helpers start with a 30-day trial, and nobody gets staff tools until the founder says so.
                </p>
            </header>

            {error && <div role="alert" className="tm-error">{error}</div>}
            {thanks && <div role="status" className="tm-thanks">{thanks}</div>}

            {offers.length > 0 && (
                <section className="tm-card tm-mine" aria-labelledby="tm-mine">
                    <h2 id="tm-mine" className="tm-h2">Your offers</h2>
                    <ul className="tm-mine-list">
                        {offers.slice(0, 10).map((o) => (
                            <li key={o.id}>
                                <span className="tm-mine-name">{o.group_name}</span>
                                <span className={`tm-chip tm-chip-${o.status}`}>{MY_STATUS[o.status] || o.status}</span>
                                <span className="tm-muted tm-small">{new Date(o.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                                {OPEN_STATUSES.includes(o.status) && (
                                    <button type="button" className="tm-link" onClick={async () => {
                                        if (!window.confirm(`Take back your offer to help with ${o.group_name}?`)) return;
                                        const res = await withdrawOffer(o.id);
                                        if (!res.success) setError(res.reason); else { setThanks(''); void load(); }
                                    }}>Take back</button>
                                )}
                            </li>
                        ))}
                    </ul>
                    {open.length > 0 && <p className="tm-muted tm-small tm-mine-note">You&apos;ll get a notification when the founder answers.</p>}
                </section>
            )}

            {!teams && !error && <p className="tm-muted">Loading teams…</p>}
            {roles.length > 0 && <TeamGrid title="Roles" note="Day-to-day jobs that keep the site safe, friendly and growing." teams={roles} user={user} focus={focus} onSent={(t) => { setThanks(t); void load(); }} />}
            {committees.length > 0 && <TeamGrid title="Committees" note="Small groups that own one part of World of Ideas and plan its next steps." teams={committees} user={user} focus={focus} onSent={(t) => { setThanks(t); void load(); }} />}

            <p className="tm-muted tm-small tm-foot">
                Helping is unpaid for now, and nothing about money is offered or promised here. Teams that review posts or speak for
                World of Ideas are for members 18 and older.
            </p>
        </div>
    );
};

const TeamGrid = ({ title, note, teams, user, focus, onSent }) => (
    <section className="tm-section" aria-label={title}>
        <h2 className="tm-h2">{title}</h2>
        <p className="tm-muted tm-section-note">{note}</p>
        <div className="tm-grid">
            {teams.map((t) => <TeamCard key={t.key} team={t} user={user} highlighted={focus === t.key} onSent={onSent} />)}
        </div>
    </section>
);

const statusOf = (t) => {
    if (t.invite_only) return { tone: 'quiet', text: 'By invitation' };
    if (t.recruiting) return { tone: 'open', text: 'Taking offers' };
    if (t.opens_with_name) return { tone: 'soon', text: `Opens with ${t.opens_with_name}` };
    return { tone: 'quiet', text: 'Not taking offers yet' };
};

const TeamCard = ({ team: t, user, highlighted, onSent }) => {
    const [open, setOpen] = useState(false);
    const st = statusOf(t);
    const seatsLeft = Math.max(0, Number(t.seats) - Number(t.filled));
    return (
        <article id={`team-${t.key}`} className={`tm-card tm-team${highlighted ? ' is-focus' : ''}`} aria-labelledby={`team-${t.key}-name`}>
            <div className="tm-team-head">
                <h3 id={`team-${t.key}-name`} className="tm-h3">{t.name}</h3>
                <span className={`tm-chip tm-chip-${st.tone}`}>{st.text}</span>
            </div>
            <p className="tm-summary">{t.summary}</p>
            <div className="tm-seats" aria-label={`${t.filled} of ${t.seats} seats filled`}>
                <span className="tm-seat-bar"><span style={{ width: `${Math.min(100, (Number(t.filled) / Math.max(1, Number(t.seats))) * 100)}%` }} /></span>
                <span className="tm-small tm-muted">{seatsLeft ? `${seatsLeft} of ${t.seats} seats open` : 'All seats filled'}</span>
            </div>
            <div className="tm-lists">
                {t.duties?.length > 0 && (
                    <div>
                        <div className="tm-list-title">What you&apos;d do</div>
                        <ul className="tm-list">{t.duties.map((d) => <li key={d}>{d}</li>)}</ul>
                    </div>
                )}
                {t.needs?.length > 0 && (
                    <div>
                        <div className="tm-list-title">What it asks</div>
                        <ul className="tm-list tm-list-needs">{t.needs.map((d) => <li key={d}>{d}</li>)}</ul>
                    </div>
                )}
            </div>
            <div className="tm-team-foot">
                {t.my_status && <span className={`tm-chip tm-chip-${t.my_status}`}>{MY_STATUS[t.my_status] || t.my_status}</span>}
                {t.can_apply && !open && <button type="button" className="tm-btn" onClick={() => setOpen(true)}>Offer to help</button>}
                {!t.can_apply && t.why_not && !['You already offered to help here.', 'You are already on this team.'].includes(t.why_not) && (
                    <span className="tm-small tm-muted">{t.why_not}</span>
                )}
            </div>
            {open && <OfferForm team={t} user={user} onCancel={() => setOpen(false)} onSent={(msg) => { setOpen(false); onSent(msg); }} />}
        </article>
    );
};

const guessZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

const OfferForm = ({ team, user, onCancel, onSent }) => {
    const [f, setF] = useState({ why: '', skills: '', hours: 3, timeZone: guessZone(), link: '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const first = useRef(null);
    useEffect(() => { first.current?.focus(); }, []);
    const set = (p) => setF((x) => ({ ...x, ...p }));
    if (!user) return <p className="tm-small"><JoinLink>Join to offer help</JoinLink></p>;
    const tooShort = f.why.trim().length < 20;
    const submit = async (e) => {
        e.preventDefault();
        if (tooShort) { setError('Tell us a little more about why you want to help (20 characters or more).'); return; }
        if (f.link && !/^https:\/\/\S+$/i.test(f.link.trim())) { setError('Links must start with https://'); return; }
        setBusy(true);
        const res = await offerToHelp({ group: team.key, ...f, link: f.link.trim() });
        setBusy(false);
        if (!res.success) { setError(res.reason); return; }
        onSent(`Thanks! Your offer to help with ${team.name} is in. You'll get a notification when the founder answers.`);
    };
    const id = `offer-${team.key}`;
    return (
        <form className="tm-form" onSubmit={submit} aria-label={`Offer to help with ${team.name}`}>
            <label className="tm-field" htmlFor={`${id}-why`}>Why do you want to help?
                <textarea id={`${id}-why`} ref={first} className="tm-input" rows={4} maxLength={1500} required value={f.why}
                    onChange={(e) => set({ why: e.target.value })} placeholder="What draws you to this team, and what have you done like it before?" />
                <span className="tm-small tm-muted">{f.why.trim().length < 20 ? `${20 - f.why.trim().length} more characters` : `${f.why.length} / 1,500`}</span>
            </label>
            <label className="tm-field" htmlFor={`${id}-skills`}>Skills you bring (optional)
                <input id={`${id}-skills`} className="tm-input" maxLength={800} value={f.skills} onChange={(e) => set({ skills: e.target.value })}
                    placeholder="e.g. community moderation, video editing, React" />
            </label>
            <div className="tm-form-row">
                <label className="tm-field" htmlFor={`${id}-hours`}>Time you can give
                    <select id={`${id}-hours`} className="tm-input" value={f.hours} onChange={(e) => set({ hours: Number(e.target.value) })}>
                        {HOURS.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
                    </select>
                </label>
                <label className="tm-field" htmlFor={`${id}-tz`}>Your time zone
                    <input id={`${id}-tz`} className="tm-input" maxLength={60} value={f.timeZone} onChange={(e) => set({ timeZone: e.target.value })} />
                </label>
            </div>
            <label className="tm-field" htmlFor={`${id}-link`}>A link to your work (optional, https)
                <input id={`${id}-link`} className="tm-input" type="url" maxLength={300} value={f.link} onChange={(e) => set({ link: e.target.value })}
                    placeholder="https://" />
            </label>
            {error && <div role="alert" className="tm-error">{error}</div>}
            <div className="tm-form-actions">
                <button type="submit" className="tm-btn" disabled={busy || tooShort}>{busy ? 'Sending…' : 'Send my offer'}</button>
                <button type="button" className="tm-btn tm-btn-ghost" onClick={onCancel}>Cancel</button>
            </div>
            <p className="tm-small tm-muted tm-form-note">Only the founder and admins see your offer.</p>
        </form>
    );
};

export default HelpersPage;
