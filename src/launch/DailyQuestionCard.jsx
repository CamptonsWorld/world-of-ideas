// The daily question: one light question a day, two to four answers. Tap one,
// then see how everyone answered and how your state answered (from 3 answers
// there). Results stay hidden until you answer, so nobody is nudged. Until
// anyone real answers, demo answers stand in and the card says so.
//
// Used on the home page (compact) and on the question page (full), where a
// share link (/q/<id>) lands.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { ui } from '../components/plan/ui';
import ShareSheet from '../share/ShareSheet';
import StatePicker from './StatePicker';
import { QUESTION_THEMES, answerQuestion, getDailyQuestion, getMyState, getQuestionById, setMyState } from './api';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';
import JoinLink from '../auth/JoinLink';

const pct = (n, total) => (total > 0 ? Math.round((100 * n) / total) : 0);
const fmt = (n) => Number(n || 0).toLocaleString();

export function ResultBars({ choices, counts, total, mine = null, color = 'var(--color-secondary)' }) {
    return (
        <div style={{ display: 'grid', gap: '0.4rem' }}>
            {choices.map((c, i) => {
                const n = counts?.[i] || 0;
                const p = pct(n, total);
                return (
                    <div key={c} style={{ display: 'grid', gap: 2 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', fontSize: '0.9rem' }}>
                            <span style={{ fontWeight: mine === i ? 800 : 600 }}>{c}{mine === i ? ' (you)' : ''}</span>
                            <span style={{ fontWeight: 700 }}>{p}%</span>
                        </div>
                        <div aria-hidden="true" style={{ height: 8, borderRadius: 99, background: 'var(--bg-pill)', overflow: 'hidden' }}>
                            <div style={{ width: `${p}%`, height: '100%', borderRadius: 99, background: mine === i ? color : 'var(--color-text-muted)', opacity: mine === i ? 1 : 0.45 }} />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function Results({ q }) {
    const r = q.results;
    if (!r) return null;
    const st = r.state;
    return (
        <div style={{ display: 'grid', gap: '0.7rem' }}>
            <ResultBars choices={q.choices} counts={r.counts} total={r.total} mine={q.mine} />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                <span style={ui.muted}>{fmt(r.total)} {r.total === 1 ? 'answer' : 'answers'}{q.closed ? ', final' : ' so far'}</span>
                {SHOW_EXAMPLE_LABELS && r.example && <span style={ui.chip}>Example answers from demo accounts, until real people answer</span>}
            </div>
            {st && (
                st.counts ? (
                    <div style={{ display: 'grid', gap: '0.4rem', padding: '0.7rem', borderRadius: 12, background: 'var(--bg-panel)', border: '1px solid var(--color-border)' }}>
                        <strong>How {st.name} answered <span style={{ ...ui.muted, fontWeight: 500 }}>({fmt(st.total)})</span></strong>
                        <ResultBars choices={q.choices} counts={st.counts} total={st.total} mine={q.mine} />
                    </div>
                ) : (
                    <div style={ui.muted}>{st.name}: {st.total < 1 ? 'no answers yet' : `${fmt(st.total)} so far`}. Your state’s split shows from 3 answers, so nobody stands out.</div>
                )
            )}
        </div>
    );
}

export default function DailyQuestionCard({ questionId = null, compact = false, onMore }) {
    const { user } = useAppContext();
    const [q, setQ] = useState(null);
    const [loaded, setLoaded] = useState(false);
    const [error, setError] = useState('');
    const [state, setState] = useState(getMyState);
    const [busy, setBusy] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [needLogin, setNeedLogin] = useState(false);
    const [actionError, setActionError] = useState('');

    const load = useCallback(async () => {
        try {
            setQ(await (questionId ? getQuestionById(questionId) : getDailyQuestion()));
            setError('');
        } catch (e) { setError(e.message); } finally { setLoaded(true); }
    }, [questionId, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { void load(); }, [load]);

    if (!loaded) return compact ? null : <div style={ui.muted}>Loading the question…</div>;
    if (error) return compact ? null : <div role="alert" style={ui.error}>Couldn’t load the question: {error}</div>;
    if (!q) return compact ? null : <div style={{ ...ui.card, ...ui.muted }}>That question isn’t out yet. Try today’s.</div>;

    const answer = async (i) => {
        if (!user) { setNeedLogin(true); return; }
        setBusy(true); setActionError('');
        try {
            const next = await answerQuestion(q.id, i, state);
            setMyState(state);
            setQ(next);
        } catch (e) { setActionError(e.message); } finally { setBusy(false); }
    };

    const label = questionId ? (q.closed ? 'A past question' : 'A question') : 'Today’s question';
    const shareData = { question: q.question, choices: q.choices, theme: q.theme, share: { line: `${q.question} Tap your answer, then see how your state answered:`, tags: ['#DailyQuestion'] } };

    return (
        <section aria-label={label} style={{
            ...ui.card, display: 'grid', gap: '0.75rem', margin: compact ? '0 0 1rem 0' : 0,
            borderLeft: '5px solid var(--color-secondary)',
            background: 'linear-gradient(135deg, color-mix(in srgb, var(--color-secondary) 10%, transparent) 0%, var(--bg-surface) 65%)',
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span aria-hidden="true" style={{ fontSize: '1.3rem' }}>❓</span>
                <strong>{label}</strong>
                <span style={ui.chip}>{QUESTION_THEMES[q.theme] || 'Just for fun'}</span>
                {q.from_member && <span style={ui.chip}>Suggested by a member</span>}
            </div>
            <div style={{ fontWeight: 800, fontSize: compact ? '1.15rem' : '1.35rem', lineHeight: 1.3 }} dir="auto">{q.question}</div>

            {q.can_answer && (
                <>
                    {user && <StatePicker value={state} onChange={setState} label="Your state" hint="(optional: see how your state answered)" />}
                    <div style={{ display: 'grid', gap: '0.45rem', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
                        {q.choices.map((c, i) => (
                            <button key={c} type="button" disabled={busy} onClick={() => answer(i)}
                                style={{ ...ui.btnGhost, borderRadius: 12, padding: '0.7rem 0.9rem', textAlign: 'left', fontSize: '0.95rem' }}>
                                {c}
                            </button>
                        ))}
                    </div>
                    {needLogin
                        ? <div role="status"><JoinLink reason="Join to answer the daily question and see how everyone answered.">Join to answer and see how everyone answered</JoinLink></div>
                        : <div style={ui.muted}>Answers are final. You’ll see the results right after.</div>}
                </>
            )}
            {!q.can_answer && !q.results && <div style={ui.muted}>Results show once the question closes.</div>}
            <Results q={q} />
            {actionError && <div role="alert" style={ui.error}>{actionError}</div>}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button type="button" onClick={() => setSharing(true)} style={ui.btnPrimary}>Ask your friends</button>
                {onMore && <button type="button" onClick={onMore} style={ui.btnGhost}>Past questions · suggest one</button>}
            </div>
            {sharing && <ShareSheet kind="question" id={q.id} data={shareData} title="Share this question" onClose={() => setSharing(false)} />}
        </section>
    );
}
