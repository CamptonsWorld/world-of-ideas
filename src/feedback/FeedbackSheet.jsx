// Feedback: tell the team what is broken, what you wish for, or what you like.
// Three tabs: Send (pick a kind, write, send), Yours (where each report stands
// and the team's answers) and Known issues (what staff already know about and
// what is planned, with "Me too" so nobody has to write the same report twice).
//
// Opened from the account menu, More, a crashed page's "Report this problem",
// /?feedback links, or openFeedback() in ./feedbackApi.js. Visitors can send
// too (no screenshot); the rules live in the database.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ImagePlus, Send, ThumbsUp, X } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Sheet, Button, Chip, Empty, Tabs, timeAgo } from '../redesign/ui';
import { coachFor } from './signal';
import {
    KINDS, KIND_BY_ID, STATUS_TONE, collectContext, knownIssues, lookalikes, meToo, myFeedback, sendFeedback, takePrefill, uploadShot,
} from './feedbackApi';
import './feedback.css';

// What each kind asks for.
const FORM = {
    bug: { title: 'What went wrong?', titleHint: 'e.g. The Send button on comments does nothing', body: 'What did you do, and what happened?', bodyHint: 'I opened an idea, wrote a comment and tapped Send. The button spun and nothing posted.', more: true },
    idea: { title: 'Your idea in a line', titleHint: 'e.g. Let clubs pin a post to the top', body: 'Who would it help, and how?', bodyHint: 'Club leads could keep meeting details where everyone sees them first.' },
    question: { title: 'Your question', titleHint: 'e.g. How do I hand a club to someone else?', body: 'Anything else we should know? (optional)', bodyHint: '' },
    praise: { title: null, body: 'What do you like?', bodyHint: 'The globe! Finding a cleanup near me took ten seconds.' },
};

const DETAIL_LABELS = { page: 'Page', path: 'Address', browser: 'Browser', os: 'System', device: 'Input', viewport: 'Screen', lang: 'Language', theme: 'Theme', layout: 'Layout', version: 'Site version', online: 'Online', app: 'Installed app', tz: 'Time zone' };

function Details({ context }) {
    const [open, setOpen] = useState(false);
    return (
        <div className="fb-details">
            <button type="button" className="fb-linkbtn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                What is included <ChevronDown size={14} aria-hidden="true" className={open ? 'is-open' : ''} />
            </button>
            {open && (
                <dl className="fb-dl">
                    {Object.entries(DETAIL_LABELS).filter(([k]) => context[k] !== undefined && context[k] !== '').map(([k, label]) => (
                        <React.Fragment key={k}><dt>{label}</dt><dd>{String(context[k] === true ? 'yes' : context[k] === false ? 'no' : context[k])}</dd></React.Fragment>
                    ))}
                    <dt>Recent errors</dt><dd>{context.errors?.length ? context.errors.join(' · ') : 'none'}</dd>
                </dl>
            )}
        </div>
    );
}

function KnownRow({ it, signedIn, onVote, busy }) {
    return (
        <li className="fb-known">
            <span className="fb-known-emoji" aria-hidden="true">{KIND_BY_ID[it.kind]?.emoji || '✉️'}</span>
            <span className="fb-known-main">
                <strong>{it.title}</strong>
                <span className="fb-known-meta">
                    <Chip hue={STATUS_TONE[it.status]}>{it.label}</Chip>
                    {it.note && <span className="ds-small">{it.note}</span>}
                </span>
            </span>
            <button type="button" className={`fb-metoo${it.mine ? ' is-on' : ''}`} aria-pressed={!!it.mine} disabled={busy || it.status === 'done'}
                title={signedIn ? (it.mine ? 'Take back your vote' : 'Me too') : 'Sign in to vote'} onClick={() => onVote(it)}>
                <ThumbsUp size={14} aria-hidden="true" /> {it.votes}<span className="fb-sr"> {it.mine ? 'votes, including yours' : 'votes. Me too'}</span>
            </button>
        </li>
    );
}

export default function FeedbackSheet({ onClose, start = '', page = '', onAuth }) {
    const { user } = useAppContext();
    const signedIn = !!user;
    const startKind = KIND_BY_ID[start] && start !== 'other' ? start : '';
    const [tab, setTab] = useState(start === 'mine' && signedIn ? 'mine' : start === 'known' ? 'known' : 'send');
    const [kind, setKind] = useState(startKind);
    const [form, setForm] = useState({ title: '', body: '', expected: '', steps: '', contact: '' });
    const [showMore, setShowMore] = useState(false);
    const [withDetails, setWithDetails] = useState(true);
    const [shot, setShot] = useState(null); // { file, url }
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [sent, setSent] = useState(null);
    const [mine, setMine] = useState(null);
    const [known, setKnown] = useState(null);
    const [voting, setVoting] = useState('');
    const titleRef = useRef(null);
    const context = useMemo(() => collectContext(page), [page]);

    // A crashed page (or another screen) can start the form with words.
    useEffect(() => {
        const pre = takePrefill();
        if (pre) {
            if (pre.kind && KIND_BY_ID[pre.kind]) setKind(pre.kind);
            setForm((f) => ({ ...f, title: pre.title || f.title, body: pre.body || f.body }));
        }
    }, []);
    useEffect(() => { void knownIssues().then((r) => setKnown(r.success ? r.data || [] : [])); }, []);
    useEffect(() => {
        if (tab === 'mine' && signedIn && mine === null) void myFeedback().then((r) => setMine(r.success ? r.data || [] : []));
    }, [tab, signedIn, mine]);
    useEffect(() => { if (kind) setTimeout(() => titleRef.current?.focus({ preventScroll: true }), 30); }, [kind]);
    useEffect(() => () => { if (shot?.url) URL.revokeObjectURL(shot.url); }, [shot]);

    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const spec = FORM[kind] || FORM.bug;
    const coach = kind ? coachFor(kind, form) : '';
    const similar = useMemo(() => (known && kind && kind !== 'praise' ? lookalikes(`${form.title} ${form.body}`, known.filter((k) => k.status !== 'done')) : []), [known, kind, form.title, form.body]);
    const empty = !form.title.trim() && !form.body.trim();

    const pickShot = (file) => {
        if (!file) return;
        if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { setError('Screenshots can be PNG, JPEG or WebP.'); return; }
        if (file.size > 5 * 1024 * 1024) { setError('That picture is over 5 MB. Try a smaller one.'); return; }
        setError('');
        setShot({ file, url: URL.createObjectURL(file) });
    };
    const onPaste = (e) => {
        if (!signedIn || !kind) return;
        const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'));
        if (file) { e.preventDefault(); pickShot(file); }
    };

    const vote = async (it) => {
        if (!signedIn) { onAuth?.('login'); return; }
        setVoting(it.id);
        const res = await meToo(it.id, !it.mine);
        setVoting('');
        if (!res.success) { setError(res.reason); return; }
        setKnown((list) => list.map((k) => (k.id === it.id ? { ...k, mine: !it.mine, votes: Number(res.data) } : k)));
    };

    const submit = async (e) => {
        e?.preventDefault();
        if (busy || empty || !kind) return;
        setBusy(true); setError('');
        let screenshot = null;
        if (shot && signedIn) {
            const up = await uploadShot(user.id, shot.file);
            if (!up.success) { setBusy(false); setError(up.reason); return; }
            screenshot = up.data;
        }
        const res = await sendFeedback({
            kind, title: form.title, body: form.body, expected: form.expected, steps: form.steps, page,
            context: withDetails ? context : { page }, screenshot, contact: signedIn ? '' : form.contact,
        });
        setBusy(false);
        if (!res.success) { setError(res.reason); return; }
        setSent(res.data);
        setMine(null);
    };

    const reset = (keepWords = false) => {
        setSent(null); setError('');
        if (!keepWords) { setForm({ title: '', body: '', expected: '', steps: '', contact: '' }); setShot(null); setKind(''); setShowMore(false); }
    };

    const tabs = [
        { id: 'send', label: 'Send' },
        ...(signedIn ? [{ id: 'mine', label: 'Yours', count: mine?.length || null }] : []),
        { id: 'known', label: 'Known issues', count: known?.length || null },
    ];

    return (
        <Sheet title="Feedback" onClose={onClose} className="fb-sheet">
            <div className="fb" onPaste={onPaste}>
                <Tabs tabs={tabs} value={tab} onChange={(id) => { setTab(id); setError(''); }} />
                {error && <p role="alert" className="fb-error">{error}</p>}

                {tab === 'send' && sent && (
                    <div className="fb-done" role="status">
                        {sent.status === 'fluff' ? (
                            <>
                                <div className="fb-done-icon is-quiet" aria-hidden="true">✏️</div>
                                <h3 className="ds-h3">We need a bit more to act on this</h3>
                                <p className="ds-muted">It was too short for us to tell what is going on, so it was filed away. Add a sentence about what happened, or what you would like, and send it again.</p>
                                <div className="fb-actions"><Button kind="primary" onClick={() => reset(true)}>Add more and send again</Button></div>
                            </>
                        ) : (
                            <>
                                <div className="fb-done-icon" aria-hidden="true"><Check size={26} /></div>
                                <h3 className="ds-h3">{sent.repeat ? 'We already have this one' : 'Thank you. It is with the team.'}</h3>
                                <p className="ds-muted">
                                    {kind === 'praise' ? 'This made someone on the team smile today.' : 'A person reads every report.'}
                                    {signedIn && kind !== 'praise' ? ' You will get a note when it is planned, fixed or answered.' : ''}
                                    {sent.similar ? ' Others have told us something like this too, so it moves up the list.' : ''}
                                </p>
                                <div className="fb-actions">
                                    <Button kind="primary" onClick={() => reset()}>Send something else</Button>
                                    {signedIn ? <Button onClick={() => { reset(); setTab('mine'); }}>See yours</Button> : <Button onClick={onClose}>Done</Button>}
                                </div>
                            </>
                        )}
                    </div>
                )}

                {tab === 'send' && !sent && !kind && (
                    <div className="fb-kinds" role="list">
                        <p className="ds-muted fb-lead">Tell us what is broken, what you wish for, or what you like. It goes straight to the people building World of Ideas.</p>
                        {KINDS.map((k) => (
                            <button key={k.id} type="button" role="listitem" className="fb-kind" data-kind={k.id} onClick={() => setKind(k.id)}>
                                <span className="fb-kind-emoji" aria-hidden="true">{k.emoji}</span>
                                <span className="fb-kind-text"><strong>{k.label}</strong><span>{k.hint}</span></span>
                            </button>
                        ))}
                        {(known?.length || 0) > 0 && (
                            <button type="button" className="fb-linkbtn fb-known-link" onClick={() => setTab('known')}>
                                See what we already know about ({known.length})
                            </button>
                        )}
                    </div>
                )}

                {tab === 'send' && !sent && kind && (
                    <form className="fb-form" onSubmit={submit} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e); }}>
                        <div className="fb-form-head">
                            <button type="button" className="fb-linkbtn" onClick={() => setKind('')}><ArrowLeft size={14} aria-hidden="true" /> Change</button>
                            <Chip hue={kind === 'bug' ? 'needs' : kind === 'praise' ? 'volunteer' : 'inbox'}>{KIND_BY_ID[kind].emoji} {KIND_BY_ID[kind].short}</Chip>
                        </div>

                        {spec.title && (
                            <label className="fb-field">
                                <span>{spec.title}</span>
                                <input ref={titleRef} className="ds-input" value={form.title} maxLength={140} placeholder={spec.titleHint} onChange={set('title')} />
                            </label>
                        )}

                        {similar.length > 0 && (
                            <div className="fb-similar" role="status">
                                <span className="ds-small">Is it one of these? A vote moves it up faster than a new report.</span>
                                <ul className="fb-known-list">
                                    {similar.map((it) => <KnownRow key={it.id} it={it} signedIn={signedIn} busy={voting === it.id} onVote={vote} />)}
                                </ul>
                            </div>
                        )}

                        <label className="fb-field">
                            <span>{spec.body}</span>
                            <textarea ref={spec.title ? undefined : titleRef} className="ds-input fb-textarea" rows={kind === 'question' ? 3 : 4} maxLength={4000}
                                value={form.body} placeholder={spec.bodyHint} onChange={set('body')} />
                        </label>

                        {spec.more && !showMore && (
                            <button type="button" className="fb-linkbtn" onClick={() => setShowMore(true)}>+ Add steps and what you expected</button>
                        )}
                        {spec.more && showMore && (
                            <>
                                <label className="fb-field">
                                    <span>Steps to see it (optional)</span>
                                    <textarea className="ds-input fb-textarea" rows={3} maxLength={2000} value={form.steps} placeholder={'1. Open an idea\n2. Write a comment\n3. Tap Send'} onChange={set('steps')} />
                                </label>
                                <label className="fb-field">
                                    <span>What did you expect? (optional)</span>
                                    <input className="ds-input" maxLength={1000} value={form.expected} placeholder="The comment shows up under the idea" onChange={set('expected')} />
                                </label>
                            </>
                        )}

                        {coach && <p className="fb-coach" aria-live="polite">{coach}</p>}

                        {signedIn && kind !== 'praise' && (
                            <div className="fb-shot">
                                {shot ? (
                                    <span className="fb-shot-preview">
                                        <img src={shot.url} alt="Your screenshot" />
                                        <button type="button" className="ds-iconbtn" aria-label="Remove the screenshot" onClick={() => setShot(null)}><X size={14} aria-hidden="true" /></button>
                                    </span>
                                ) : (
                                    <label className="fb-linkbtn fb-shot-add">
                                        <ImagePlus size={15} aria-hidden="true" /> Add a screenshot <span className="ds-small">(or paste one)</span>
                                        <input type="file" accept="image/png,image/jpeg,image/webp" className="fb-sr" onChange={(e) => pickShot(e.target.files?.[0])} />
                                    </label>
                                )}
                            </div>
                        )}

                        {!signedIn && kind !== 'praise' && (
                            <label className="fb-field">
                                <span>Email (optional, only if you would like an answer)</span>
                                <input className="ds-input" type="email" maxLength={200} value={form.contact} onChange={set('contact')} autoComplete="email" />
                            </label>
                        )}

                        {kind !== 'praise' && (
                            <div className="fb-include">
                                <label className="fb-check">
                                    <input type="checkbox" checked={withDetails} onChange={(e) => setWithDetails(e.target.checked)} />
                                    <span>Include page and device details. They help us find bugs fast and hold nothing personal.</span>
                                </label>
                                {withDetails && <Details context={context} />}
                            </div>
                        )}

                        <div className="fb-actions">
                            <Button kind="primary" type="submit" disabled={busy || empty}>
                                <Send size={15} aria-hidden="true" /> {busy ? 'Sending…' : 'Send'}
                            </Button>
                            <span className="ds-small fb-keys">Ctrl + Enter sends</span>
                        </div>
                    </form>
                )}

                {tab === 'mine' && (
                    mine === null ? <p className="ds-muted">Loading…</p>
                        : mine.length === 0 ? (
                            <Empty icon="📭" title="Nothing sent yet">When you send feedback, it shows here with where it stands and any answer from the team.</Empty>
                        ) : (
                            <ul className="fb-mine">
                                {mine.map((it) => (
                                    <li key={it.id} className="fb-mine-item">
                                        <span className="fb-known-emoji" aria-hidden="true">{KIND_BY_ID[it.kind]?.emoji}</span>
                                        <span className="fb-known-main">
                                            <strong>{it.title || it.body.slice(0, 80)}</strong>
                                            <span className="fb-known-meta">
                                                <Chip hue={STATUS_TONE[it.status]}>{it.label}</Chip>
                                                <span className="ds-small">{timeAgo(it.created_at)}</span>
                                                {Number(it.me_too) > 1 && <span className="ds-small">{it.me_too} people have this too</span>}
                                            </span>
                                            {it.reply && <span className="fb-reply"><b>The team:</b> {it.reply}</span>}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )
                )}

                {tab === 'known' && (
                    known === null ? <p className="ds-muted">Loading…</p>
                        : known.length === 0 ? (
                            <Empty icon="🌱" title="Nothing listed right now">When the team is working on something many people noticed, it shows here so you can add your vote.</Empty>
                        ) : (
                            <>
                                <p className="ds-small">What the team knows about and is working on. Tap the thumb if it affects you too.</p>
                                <ul className="fb-known-list">
                                    {known.map((it) => <KnownRow key={it.id} it={it} signedIn={signedIn} busy={voting === it.id} onVote={vote} />)}
                                </ul>
                            </>
                        )
                )}
            </div>
        </Sheet>
    );
}
