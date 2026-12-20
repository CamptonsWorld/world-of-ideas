import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAppContext } from '../context/AppContext';
import { SupportLinks } from './CommunityRules';
import { OUTCOME_LABELS, categoryLabel, explainAccountReview, fetchMyAccountReview, fetchMyStanding, fileAppeal } from './safetyApi';

const fmt = (ts) => new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const fmtDay = (ts) => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// "Account standing": your strikes, any suspension, and appeals.
const SafetyCenter = () => {
    const { user, setCurrentPage } = useAppContext();
    const [state, setState] = useState({ loading: true });
    const [review, setReview] = useState(null);

    const load = useCallback(async () => {
        if (!user?.id) { setState({ loading: false }); return; }
        const [res, rev] = await Promise.all([fetchMyStanding(user.id), fetchMyAccountReview()]);
        setReview(rev.success ? rev.data : null);
        setState({ loading: false, ...res });
    }, [user?.id]);

    useEffect(() => { void load(); }, [load]);

    const rulesLink = <a href="/rules" onClick={(e) => { e.preventDefault(); setCurrentPage('rules'); window.scrollTo(0, 0); }}>community rules</a>;

    if (!user) {
        return <Page><p>Log in to see your account standing.</p></Page>;
    }
    if (state.loading) return <Page><p style={{ color: 'var(--color-text-muted)' }}>Loading…</p></Page>;
    if (!state.success) return <Page><p role="alert">{state.reason}</p></Page>;

    const active = state.strikes.filter((s) => s.active);
    const past = state.strikes.filter((s) => !s.active);

    return (
        <Page>
            <StatusCard banned={state.banned} suspendedUntil={state.suspendedUntil} activeCount={state.activeCount}
                reviewing={!state.banned && !!review?.under_review} />
            {!state.banned && review?.under_review && <ReviewCard review={review} onChanged={load} />}
            <p style={{ color: 'var(--color-text-muted)' }}>
                Strikes follow the {rulesLink}: a warning, then 24 hours without posting, then 7 days, then a ban. Each strike expires after 90 days.
                You can appeal a strike within 30 days, and a different moderator reviews it.
            </p>

            <h2 style={{ fontSize: '1.15rem', marginTop: '1.8rem' }}>Active strikes</h2>
            {active.length === 0 ? <p style={{ color: 'var(--color-text-muted)' }}>None. Thanks for keeping World of Ideas a good place to build.</p>
                : active.map((s) => <StrikeCard key={s.id} strike={s} onAppealed={load} />)}

            {past.length > 0 && (
                <details style={{ marginTop: '1.5rem' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Expired or removed strikes ({past.length})</summary>
                    {past.map((s) => <StrikeCard key={s.id} strike={s} onAppealed={load} />)}
                </details>
            )}

            <h2 style={{ fontSize: '1.15rem', marginTop: '2rem' }}>Need to talk to someone?</h2>
            <p style={{ marginBottom: 0 }}>Free and confidential, any time. If you're in immediate danger, call your local emergency number.</p>
            <SupportLinks />
        </Page>
    );
};

// Shown when the account looks linked to a banned one: new posts wait for a
// moderator. Never says which account.
const ReviewCard = ({ review, onChanged }) => {
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const send = async () => {
        setBusy(true);
        setError('');
        const res = await explainAccountReview(note.trim());
        setBusy(false);
        if (!res.success) { setError(res.reason); return; }
        setNote('');
        void onChanged();
    };
    return (
        <div role="status" style={{ padding: '1rem', borderRadius: '12px', border: '1px solid #f0b37e', background: 'rgba(240, 179, 126, 0.12)', margin: '1rem 0' }}>
            <b>A moderator checks your new posts before others see them.</b>
            <p style={{ margin: '0.4rem 0 0' }}>
                Your account looks linked to an account that was banned, for example through a shared computer or email.
                This happens to families and housemates too, so a person looks at it, usually within a day. Until then your
                comments, posts and messages wait for them. Nothing has been removed.
            </p>
            {review.note_sent ? (
                <p style={{ margin: '0.6rem 0 0', color: 'var(--color-text-muted)' }}>Thanks, the moderators have your note.</p>
            ) : (
                <>
                    <label htmlFor="woi-review-note" style={{ display: 'block', marginTop: '0.7rem', fontWeight: 700 }}>Think this is a mistake? Tell the moderators</label>
                    <textarea id="woi-review-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3}
                        placeholder="For example: my brother had an account on this laptop."
                        style={{ width: '100%', boxSizing: 'border-box', marginTop: '0.3rem', padding: '0.5rem 0.7rem', borderRadius: '8px', border: '1px solid var(--color-border)', background: 'var(--bg-panel)', color: 'var(--color-text-main)', font: 'inherit' }} />
                    {error && <div role="alert" style={{ color: '#d63031', marginTop: '0.3rem' }}>{error}</div>}
                    <button type="button" onClick={() => void send()} disabled={busy || note.trim().length < 10}
                        style={{ marginTop: '0.5rem', padding: '0.45rem 1rem', borderRadius: '999px', border: 'none', background: '#00b894', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                        {busy ? 'Sending…' : 'Send note'}
                    </button>
                </>
            )}
        </div>
    );
};

const Page = ({ children }) => (
    <div className="feed-container" style={{ maxWidth: '720px', margin: '0 auto', padding: '1rem 1rem 4rem', lineHeight: 1.6, color: 'var(--color-text-main)' }}>
        <h1 style={{ fontFamily: 'var(--font-title)' }}>Account standing</h1>
        {children}
    </div>
);

const StatusCard = ({ banned, suspendedUntil, activeCount, reviewing }) => {
    const tone = banned ? '#d63031' : suspendedUntil ? '#e17055' : (activeCount || reviewing) ? '#fdcb6e' : '#00b894';
    const title = banned ? 'Your account is banned'
        : suspendedUntil ? `You can't post until ${fmt(suspendedUntil)}`
            : activeCount ? `In good standing, with ${activeCount} active ${activeCount === 1 ? 'strike' : 'strikes'}`
                : 'In good standing';
    const body = banned ? 'You can still appeal the strike that led to the ban below.'
        : suspendedUntil ? 'You can still read, vote and appeal. Posting comes back on its own when the time is up.'
            : reviewing ? `${activeCount ? `${activeCount} active ${activeCount === 1 ? 'strike' : 'strikes'}. ` : 'No strikes. '}For now a moderator checks your new posts first (below).`
            : activeCount ? 'Nothing is limited right now. Another strike would mean time without posting.'
                : 'No strikes. Nothing is limited.';
    return (
        <div style={{ borderLeft: `6px solid ${tone}`, background: 'var(--bg-card)', border: '1px solid var(--color-border)', borderLeftWidth: '6px', borderLeftColor: tone, borderRadius: '12px', padding: '1rem 1.2rem' }}>
            <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{title}</div>
            <div style={{ color: 'var(--color-text-muted)' }}>{body}</div>
        </div>
    );
};

const StrikeCard = ({ strike, onAppealed }) => {
    const [open, setOpen] = useState(false);
    const appeal = strike.appeal;
    return (
        <div style={{ border: '1px solid var(--color-border)', borderRadius: '12px', padding: '0.9rem 1.1rem', marginTop: '0.7rem', background: 'var(--bg-card)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'baseline' }}>
                <b>{categoryLabel(strike.category)}</b>
                <span style={{ color: 'var(--color-text-muted)' }}>· {OUTCOME_LABELS[strike.outcome] || strike.outcome} · {fmtDay(strike.created_at)}</span>
                {strike.revoked_at
                    ? <span style={pill('#00b894')}>Removed</span>
                    : strike.active ? <span style={{ marginLeft: 'auto', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>expires {fmtDay(strike.expires_at)}</span>
                        : <span style={pill('#636e72')}>Expired</span>}
            </div>
            {strike.reason && <div style={{ marginTop: '0.3rem' }}>Moderator's note: {strike.reason}</div>}
            {strike.snapshot && (strike.snapshot.text || strike.snapshot.content || strike.snapshot.body || strike.snapshot.title) && (
                <blockquote style={{ margin: '0.5rem 0 0', padding: '0.4rem 0.8rem', borderLeft: '3px solid var(--color-border)', color: 'var(--color-text-muted)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {String(strike.snapshot.text || strike.snapshot.content || strike.snapshot.body || strike.snapshot.title).slice(0, 400)}
                </blockquote>
            )}
            {appeal ? (
                <div style={{ marginTop: '0.6rem', fontSize: '0.92rem' }}>
                    {appeal.status === 'pending' && <>Appeal sent {fmtDay(appeal.created_at)}. A different moderator will review it.</>}
                    {appeal.status === 'overturned' && <>Appeal granted{appeal.decision_notes ? `: ${appeal.decision_notes}` : '.'}</>}
                    {appeal.status === 'upheld' && <>Appeal reviewed; the strike stands{appeal.decision_notes ? `: ${appeal.decision_notes}` : '.'}</>}
                </div>
            ) : strike.canAppeal && (
                open ? <AppealForm strikeId={strike.id} onDone={() => { setOpen(false); onAppealed?.(); }} onCancel={() => setOpen(false)} />
                    : <button type="button" onClick={() => setOpen(true)} style={{ ...btn(false), marginTop: '0.6rem' }}>Appeal this strike</button>
            )}
        </div>
    );
};

export const AppealForm = ({ strikeId, onDone, onCancel }) => {
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const send = async (e) => {
        e.preventDefault();
        setBusy(true);
        const res = await fileAppeal(strikeId, text);
        setBusy(false);
        if (!res.success) { setError(res.reason); return; }
        onDone?.();
    };
    return (
        <form onSubmit={send} style={{ marginTop: '0.6rem' }}>
            <label htmlFor={`appeal-${strikeId}`} style={{ display: 'block', fontSize: '0.88rem', color: 'var(--color-text-muted)', marginBottom: '0.3rem' }}>
                Why was this a mistake? Context helps: who you were replying to, what you meant, or a link.
            </label>
            <textarea id={`appeal-${strikeId}`} value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} required
                style={{ width: '100%', boxSizing: 'border-box', padding: '0.6rem', borderRadius: '10px', border: '1px solid var(--color-border)', background: 'transparent', color: 'inherit', font: 'inherit' }} />
            {error && <div role="alert" style={{ color: '#d63031', fontSize: '0.88rem' }}>{error}</div>}
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button type="submit" disabled={busy || text.trim().length < 10} style={{ ...btn(true), opacity: busy || text.trim().length < 10 ? 0.6 : 1 }}>{busy ? 'Sending…' : 'Send appeal'}</button>
                {onCancel && <button type="button" onClick={onCancel} style={btn(false)}>Cancel</button>}
            </div>
        </form>
    );
};

// Shown when a banned account signs in: why, and a chance to appeal.
export const BannedNotice = () => {
    const { bannedNotice, dismissBannedNotice } = useAppContext();
    const [sent, setSent] = useState(false);
    if (!bannedNotice) return null;
    const { strike, appeal, canAppeal } = bannedNotice;
    return createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 4000, background: 'rgba(20,20,30,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
            <div role="dialog" aria-modal="true" aria-labelledby="woi-banned-title" style={{ width: '100%', maxWidth: '460px', background: 'var(--bg-panel)', color: 'var(--color-text-main)', borderRadius: '18px', padding: '1.4rem', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', lineHeight: 1.5 }}>
                <h2 id="woi-banned-title" style={{ marginTop: 0 }}>This account is banned</h2>
                {strike ? (
                    <p>It was banned on {fmtDay(strike.created_at)} for breaking the rule on <b>{categoryLabel(strike.category).toLowerCase()}</b>{strike.reason ? ` (${strike.reason})` : ''}.</p>
                ) : <p>A moderator banned this account.</p>}
                {sent || appeal?.status === 'pending' ? (
                    <p>Your appeal is in. A different moderator will review it, and you'll be able to sign in again if it's granted.</p>
                ) : appeal?.status === 'upheld' ? (
                    <p>A second moderator reviewed your appeal and the ban stands.</p>
                ) : canAppeal ? (
                    <AppealForm strikeId={strike.id} onDone={() => setSent(true)} />
                ) : strike ? (
                    <p>The 30 days to appeal this ban have passed.</p>
                ) : null}
                <div style={{ textAlign: 'right', marginTop: '1rem' }}>
                    <button type="button" onClick={() => void dismissBannedNotice()} style={btn(false)}>Sign out</button>
                </div>
            </div>
        </div>,
        document.body
    );
};

// A strip across the top while the signed-in account can't post.
export const SuspensionBanner = () => {
    const { user, setCurrentPage } = useAppContext();
    const until = user?.postingSuspendedUntil;
    if (!until || new Date(until).getTime() <= Date.now()) return null;
    return (
        <div role="status" style={{ background: '#fff4e5', color: '#7a4b00', borderBottom: '1px solid #f5c26b', padding: '0.5rem 1rem', textAlign: 'center', fontSize: '0.9rem' }}>
            You can't post until {fmt(until)}.{' '}
            <a href="/safety" onClick={(e) => { e.preventDefault(); setCurrentPage('safety'); window.scrollTo(0, 0); }} style={{ color: 'inherit', fontWeight: 700 }}>See why or appeal</a>
        </div>
    );
};

// Small label on a post the author can see but others can't yet.
// reason 'raid_shield': a new account posted while Calm mode was on; a member releases it.
export const HeldLabel = ({ style = {}, reason = null }) => (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', fontWeight: 600, color: '#9a5b00', background: 'rgba(253,203,110,0.25)', borderRadius: '8px', padding: '2px 8px', ...style }}>
        <span aria-hidden="true">⏸</span>
        {reason === 'raid_shield'
            ? "Calm mode is on here, so posts from new accounts wait for a member to release them. Only you can see this for now."
            : "Only you and moderators can see this while it's reviewed."}
    </div>
);

const pill = (color) => ({ fontSize: '0.75rem', fontWeight: 700, color, border: `1px solid ${color}`, borderRadius: '999px', padding: '0 8px' });
const btn = (primary) => ({
    padding: '0.45rem 1rem', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, fontSize: '0.88rem',
    border: primary ? 'none' : '1px solid var(--color-border)', background: primary ? 'var(--color-primary)' : 'transparent', color: primary ? '#fff' : 'var(--color-text-main)',
});

export default SafetyCenter;
