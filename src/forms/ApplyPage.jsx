// "Sign up and apply": every way to get involved in one place. Forms the
// founder opens (work with us, programs, waitlists), the teams that run the
// site, and the member's own answers with their status. Admins read and
// answer them in Founder home > Sign-ups.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { fetchOpenTeams } from '../team/helpersApi';
import { FORM_GROUPS, MY_STATUS, checkAnswers, fetchMyAnswers, fetchOpenForms, sendForm, takeBackAnswer } from './formsApi';
import '../team/helpers.css';
import './forms.css';
import JoinLink from '../auth/JoinLink';

export const OPEN_FORM_KEY = 'woi_open_form';
const peekOpen = () => { try { return localStorage.getItem(OPEN_FORM_KEY) || null; } catch { return null; } };
const clearOpen = () => { try { localStorage.removeItem(OPEN_FORM_KEY); } catch { /* private mode */ } };
const OPEN_STATUSES = ['new', 'reviewing'];

const ApplyPage = () => {
    const { user, setCurrentPage } = useAppContext();
    const [forms, setForms] = useState(null);
    const [mine, setMine] = useState([]);
    const [teams, setTeams] = useState(null);
    const [error, setError] = useState('');
    const [thanks, setThanks] = useState('');
    const [focus, setFocus] = useState(peekOpen);

    const load = useCallback(async () => {
        const [f, m, t] = await Promise.all([
            fetchOpenForms(),
            user ? fetchMyAnswers() : Promise.resolve({ success: true, data: [] }),
            fetchOpenTeams(),
        ]);
        if (f.success) { setForms(f.data || []); setError(''); } else { setForms([]); setError(f.reason); }
        if (m.success) setMine(m.data || []);
        if (t.success) setTeams(t.data || []);
    }, [user]);
    useEffect(() => { void load(); }, [load]);

    // /?form=<key> (from a post, an email or a notification) opens that form.
    useEffect(() => {
        const onOpen = () => setFocus(peekOpen());
        window.addEventListener('woi-open-form', onOpen);
        return () => window.removeEventListener('woi-open-form', onOpen);
    }, []);
    useEffect(() => {
        if (!focus || !forms) return;
        clearOpen();
        const el = document.getElementById(`form-${focus}`);
        if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    }, [focus, forms]);

    const openTeams = (teams || []).filter((t) => t.recruiting && !t.invite_only).length;
    const groups = FORM_GROUPS.map((g) => ({ ...g, forms: (forms || []).filter((f) => f.kind === g.kind) })).filter((g) => g.forms.length);
    const openMine = mine.filter((m) => OPEN_STATUSES.includes(m.status));

    return (
        <div className="tm-page">
            <header className="tm-hero">
                <div className="tm-eyebrow">Get involved</div>
                <h1 className="tm-title">Sign up and apply</h1>
                <p className="tm-lead">Every way to get involved in one place: work with World of Ideas, lead a program, join a waitlist for what opens next, or help run the site. A person reads every answer.</p>
            </header>

            {error && <div role="alert" className="tm-error">{error}</div>}
            {thanks && <div role="status" className="tm-thanks">{thanks}</div>}

            {mine.length > 0 && (
                <section className="tm-card tm-mine" aria-labelledby="fm-mine">
                    <h2 id="fm-mine" className="tm-h2">Your sign-ups</h2>
                    <ul className="tm-mine-list">
                        {mine.map((m) => (
                            <li key={m.id}>
                                <span className="tm-mine-name">{m.form_title}</span>
                                <span className={`tm-chip tm-chip-${m.status === 'accepted' ? 'accepted' : m.status === 'reviewing' ? 'talking' : m.status === 'new' ? 'new' : 'closed'}`}>{MY_STATUS[m.status] || m.status}</span>
                                <span className="tm-muted tm-small">{new Date(m.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                                {OPEN_STATUSES.includes(m.status) && (
                                    <button type="button" className="tm-link" onClick={async () => {
                                        if (!window.confirm(`Take back your answer to "${m.form_title}"?`)) return;
                                        const res = await takeBackAnswer(m.id);
                                        if (!res.success) setError(res.reason); else void load();
                                    }}>Take it back</button>
                                )}
                                {m.reply && <p className="fm-reply" style={{ flexBasis: '100%' }}>{m.reply}</p>}
                            </li>
                        ))}
                    </ul>
                    {openMine.length > 0 && <p className="tm-muted tm-small tm-mine-note">You&apos;ll get a notification when someone answers.</p>}
                </section>
            )}

            <section className="tm-card fm-helpers" aria-labelledby="fm-helpers">
                <div>
                    <h2 id="fm-helpers" className="tm-h2">Help run World of Ideas</h2>
                    <p className="tm-muted tm-small" style={{ margin: '0.25rem 0 0' }}>
                        Moderators, the welcome team, the social team and committees.{teams ? ` ${openTeams} ${openTeams === 1 ? 'team is' : 'teams are'} taking offers now.` : ''}
                    </p>
                </div>
                <button type="button" className="tm-btn" onClick={() => setCurrentPage('helpers')}>See the teams</button>
            </section>

            {forms === null && !error && <p className="tm-muted">Loading forms…</p>}
            {forms && forms.length === 0 && !error && <p className="tm-muted">No forms are open right now. Check back soon.</p>}

            {groups.map((g) => (
                <section key={g.kind} className="tm-section fm-group" aria-label={g.title}>
                    <h2 className="tm-h2">{g.title}</h2>
                    <p className="tm-muted tm-section-note">{g.note}</p>
                    <div className="tm-grid">
                        {g.forms.map((f) => (
                            <FormCard key={f.key} f={f} user={user} focused={focus === f.key}
                                onSent={(msg) => { setThanks(msg); window.scrollTo?.({ top: 0, behavior: 'smooth' }); void load(); }} />
                        ))}
                    </div>
                </section>
            ))}

            <p className="tm-muted tm-small tm-foot">
                Only the founder and admins read what you send. We use it to answer you and nothing else, and you can take an answer back while it is still being read.
            </p>
        </div>
    );
};

const FormCard = ({ f, user, focused, onSent }) => {
    const [open, setOpen] = useState(focused && f.can_send);
    useEffect(() => { if (focused && f.can_send) setOpen(true); }, [focused, f.can_send]);
    const quietReasons = ['You already sent this one.'];
    return (
        <article id={`form-${f.key}`} className={`tm-card fm-card${focused ? ' is-focus' : ''}`} aria-labelledby={`form-${f.key}-title`}>
            <div className="fm-card-head">
                <h3 id={`form-${f.key}-title`} className="tm-h3">{f.title}</h3>
                {f.adults_only && <span className="tm-chip">18+</span>}
            </div>
            {f.summary && <p className="tm-summary">{f.summary}</p>}
            {f.closes_at && <p className="tm-small tm-muted" style={{ margin: 0 }}>Open until {new Date(f.closes_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</p>}
            <div className="tm-team-foot">
                {f.my_status && <span className={`tm-chip tm-chip-${f.my_status === 'accepted' ? 'accepted' : 'new'}`}>{MY_STATUS[f.my_status] || f.my_status}</span>}
                {f.can_send && !open && <button type="button" className="tm-btn" onClick={() => setOpen(true)}>{f.kind === 'signup' ? 'Sign up' : 'Fill it in'}</button>}
                {!f.can_send && f.why_not && !quietReasons.includes(f.why_not) && <span className="tm-small tm-muted">{f.why_not}</span>}
            </div>
            {open && <FormFiller f={f} user={user} onCancel={() => setOpen(false)} onSent={(msg) => { setOpen(false); onSent(msg); }} />}
        </article>
    );
};

const FormFiller = ({ f, user, onCancel, onSent }) => {
    const [answers, setAnswers] = useState({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const first = useRef(null);
    useEffect(() => { first.current?.focus(); }, []);
    if (!user) return <p className="tm-small"><JoinLink>Join to send this form</JoinLink></p>;
    const set = (k, v) => setAnswers((a) => ({ ...a, [k]: v }));
    const submit = async (e) => {
        e.preventDefault();
        const problem = checkAnswers(f.fields, answers);
        if (problem) { setError(problem); return; }
        setBusy(true); setError('');
        const res = await sendForm(f.key, answers);
        setBusy(false);
        if (!res.success) { setError(res.reason); return; }
        onSent(f.thanks || 'Thank you. A person will read it soon.');
    };
    return (
        <form className="tm-form" onSubmit={submit} aria-label={f.title} noValidate>
            {f.fields.map((q, i) => <Question key={q.key} q={q} id={`${f.key}-${q.key}`} value={answers[q.key]} onChange={(v) => set(q.key, v)} inputRef={i === 0 ? first : null} />)}
            {error && <div role="alert" className="tm-error">{error}</div>}
            <div className="tm-form-actions">
                <button type="submit" className="tm-btn" disabled={busy}>{busy ? 'Sending…' : 'Send'}</button>
                <button type="button" className="tm-btn tm-btn-ghost" onClick={onCancel}>Cancel</button>
            </div>
            <p className="tm-small tm-muted tm-form-note">Only the founder and admins see what you send.</p>
        </form>
    );
};

const Label = ({ q }) => (
    <>
        {q.label}{q.required ? <span className="fm-req" aria-hidden="true">*</span> : <span className="tm-muted fm-help"> (optional)</span>}
        {q.help && <span className="tm-small tm-muted fm-help"> {q.help}</span>}
    </>
);

const Question = ({ q, id, value, onChange, inputRef }) => {
    const common = { id, className: 'tm-input', 'aria-required': q.required ? 'true' : undefined };
    if (q.type === 'choice' || q.type === 'choices' || q.type === 'yes_no') {
        const options = q.type === 'yes_no' ? ['Yes', 'No'] : q.options;
        const many = q.type === 'choices';
        const picked = (o) => (many ? (value || []).includes(o) : q.type === 'yes_no' ? value === (o === 'Yes') : value === o);
        const pick = (o, on) => {
            if (many) onChange(on ? [...(value || []), o] : (value || []).filter((x) => x !== o));
            else onChange(q.type === 'yes_no' ? o === 'Yes' : o);
        };
        return (
            <fieldset className="fm-choices">
                <legend><Label q={q} />{many && <span className="tm-small tm-muted fm-help"> Pick any.</span>}</legend>
                {options.map((o, i) => (
                    <label key={o} className="fm-choice">
                        <input ref={i === 0 ? inputRef : null} type={many ? 'checkbox' : 'radio'} name={id} checked={picked(o)} onChange={(e) => pick(o, e.target.checked)} />
                        {o}
                    </label>
                ))}
            </fieldset>
        );
    }
    if (q.type === 'long') {
        const max = q.max || 3000;
        return (
            <label className="tm-field" htmlFor={id}><span><Label q={q} /></span>
                <textarea {...common} ref={inputRef} rows={4} maxLength={max} value={value || ''} onChange={(e) => onChange(e.target.value)} />
                <span className="tm-small tm-muted">{(value || '').length} / {max.toLocaleString()}</span>
            </label>
        );
    }
    const type = { email: 'email', link: 'url', number: 'number', date: 'date' }[q.type] || 'text';
    return (
        <label className="tm-field" htmlFor={id}><span><Label q={q} /></span>
            <input {...common} ref={inputRef} type={type} maxLength={q.type === 'short' ? (q.max || 200) : q.type === 'link' ? 300 : 200}
                inputMode={q.type === 'number' ? 'decimal' : undefined} placeholder={q.type === 'link' ? 'https://' : undefined}
                value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
        </label>
    );
};

export default ApplyPage;
