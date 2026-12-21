// The daily question page: today's question (or the one a share link opened),
// the last two weeks of questions with their final results, and a form to
// suggest a question. Staff check every suggestion before it is asked.
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { ui } from '../components/plan/ui';
import DailyQuestionCard, { ResultBars } from './DailyQuestionCard';
import { OPEN_QUESTION_KEY, QUESTION_THEMES, getQuestionArchive, suggestQuestion } from './api';
import { SHOW_EXAMPLE_LABELS } from '../data/exampleLabels.js';
import { askToJoin } from '../auth/joinPrompt';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fmtDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

function SuggestForm() {
    const { user } = useAppContext();
    const [open, setOpen] = useState(false);
    const [question, setQuestion] = useState('');
    const [choices, setChoices] = useState(['', '']);
    const [theme, setTheme] = useState('fun');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState('');

    if (!open) {
        return (
            <div style={{ display: 'grid', gap: '0.4rem' }}>
                {done && <div role="status" style={{ fontWeight: 700 }}>{done}</div>}
                <button type="button" onClick={() => { setOpen(true); setDone(''); }} style={{ ...ui.btnGhost, justifySelf: 'start' }}>Suggest a question</button>
            </div>
        );
    }
    const setChoice = (i, v) => setChoices((cs) => cs.map((c, j) => (j === i ? v : c)));
    const submit = async (e) => {
        e.preventDefault();
        if (!user) { askToJoin('Join to suggest a question.'); return; }
        setBusy(true); setError('');
        try {
            await suggestQuestion(question.trim(), choices.map((c) => c.trim()).filter(Boolean), theme);
            setOpen(false); setQuestion(''); setChoices(['', '']);
            setDone('Thanks! A moderator will check it. You’ll get a note if it goes in the bank.');
        } catch (err) { setError(err.message); } finally { setBusy(false); }
    };
    return (
        <form onSubmit={submit} style={{ display: 'grid', gap: '0.6rem', maxWidth: 560 }}>
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', fontWeight: 700 }}>
                Your question <span style={{ ...ui.muted, fontWeight: 500 }}>(8 to 160 characters)</span>
                <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={160} required style={ui.input} placeholder="e.g. What would make your street nicer to walk on?" />
            </label>
            {choices.map((c, i) => (
                <label key={i} style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', fontWeight: 700 }}>
                    Answer {i + 1}
                    <input value={c} onChange={(e) => setChoice(i, e.target.value)} maxLength={60} required={i < 2} style={ui.input} />
                </label>
            ))}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {choices.length < 4 && <button type="button" onClick={() => setChoices((cs) => [...cs, ''])} style={ui.btnLink}>Add an answer</button>}
                {choices.length > 2 && <button type="button" onClick={() => setChoices((cs) => cs.slice(0, -1))} style={ui.btnLink}>Remove the last answer</button>}
            </div>
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', fontWeight: 700, maxWidth: 260 }}>
                Topic
                <select value={theme} onChange={(e) => setTheme(e.target.value)} style={ui.input}>
                    {Object.entries(QUESTION_THEMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
            </label>
            <div style={ui.muted}>
                Keep it light and open to everyone: no people’s names, no candidates or parties, nothing that asks for private details.
                Up to 3 suggestions a day.
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="submit" disabled={busy} style={ui.btnPrimary}>Send it</button>
                <button type="button" onClick={() => setOpen(false)} style={ui.btnGhost}>Cancel</button>
            </div>
            {error && <div role="alert" style={ui.error}>{error}</div>}
        </form>
    );
}

function Archive() {
    const [items, setItems] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => {
        getQuestionArchive(14).then(setItems).catch((e) => { setItems([]); setError(e.message); });
    }, []);
    if (error) return <div style={ui.error}>{error}</div>;
    if (!items) return <div style={ui.muted}>Loading…</div>;
    if (!items.length) return <div style={ui.muted}>Past questions show here once they close.</div>;
    return (
        <div style={{ display: 'grid', gap: '0.8rem' }}>
            {items.map((q) => (
                <div key={q.id} style={{ display: 'grid', gap: '0.45rem', padding: '0.8rem', borderRadius: 12, background: 'var(--bg-panel)', border: '1px solid var(--color-border)' }}>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={ui.muted}>{fmtDay(q.ask_on)}</span>
                        <span style={ui.chip}>{QUESTION_THEMES[q.theme] || 'Just for fun'}</span>
                        {SHOW_EXAMPLE_LABELS && q.results?.example && <span style={ui.chip}>Example</span>}
                    </div>
                    <strong dir="auto">{q.question}</strong>
                    {q.results && <ResultBars choices={q.choices} counts={q.results.counts} total={q.results.total} mine={q.mine} />}
                    {q.results && <span style={ui.muted}>{Number(q.results.total || 0).toLocaleString()} answers</span>}
                </div>
            ))}
        </div>
    );
}

export default function QuestionPage() {
    // Peek in the initializer, clear in an effect: React may run an initializer twice.
    const peek = () => { try { const s = localStorage.getItem(OPEN_QUESTION_KEY); return UUID_RE.test(s || '') ? s : null; } catch { return null; } };
    const clear = () => { try { localStorage.removeItem(OPEN_QUESTION_KEY); } catch { /* private mode */ } };
    const [linked, setLinked] = useState(peek);
    useEffect(() => { clear(); }, []);
    const onOpen = useCallback(() => { const s = peek(); clear(); if (s) setLinked(s); }, []);
    useEffect(() => {
        window.addEventListener('woi-open-question', onOpen);
        return () => window.removeEventListener('woi-open-question', onOpen);
    }, [onOpen]);

    return (
        <div className="feed-container" style={{ display: 'grid', gap: '1rem', paddingBottom: '2rem' }}>
            <div>
                <h2 style={{ margin: '0 0 0.3rem 0' }}>The daily question</h2>
                <div style={{ ...ui.muted, fontSize: '0.95rem', lineHeight: 1.5, maxWidth: 720 }}>
                    One question a day, the same for everyone. Tap an answer, then see how everyone and your state answered.
                    A new one comes at your midnight.
                </div>
            </div>
            {linked && <DailyQuestionCard key={linked} questionId={linked} />}
            {linked && <button type="button" onClick={() => setLinked(null)} style={{ ...ui.btnLink, justifySelf: 'start' }}>Go to today’s question</button>}
            {!linked && <DailyQuestionCard />}
            <section style={{ ...ui.card, display: 'grid', gap: '0.6rem' }}>
                <h3 style={{ ...ui.sectionTitle, margin: 0 }}>Got a good question?</h3>
                <div style={ui.muted}>Members’ questions go in the bank once a moderator says yes, and get a “Suggested by a member” tag.</div>
                <SuggestForm />
            </section>
            <section style={{ ...ui.card, display: 'grid', gap: '0.6rem' }}>
                <h3 style={{ ...ui.sectionTitle, margin: 0 }}>The last two weeks</h3>
                <Archive />
            </section>
        </div>
    );
}
