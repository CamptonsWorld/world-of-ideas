// Listing review: trusted members (Listing Stewards) help check held listings.
// Stewards approve, ask the poster to fix something, or send it to staff. Two
// approvals open a listing. Stewards never remove a listing or strike anyone,
// and never see posts that ask for money, ID or bank details, or harmful work:
// those are staff-only. Staff monitoring lives with the admin code (src/admin/).
import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, RefreshCw } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Page, PageHeader, Section, Card, Chip, Button, Empty, Filters } from '../redesign/ui';
import {
    kindInfo, flagLabel, myStewardStatus, joinStewards, leaveStewards, stewardQueue, stewardVote,
} from './api';
import { Msg, ThemeChip, useRun } from './parts';
import './openwork.css';

// The lesson ends with three practice listings. The answers are checked on the server.
const PRACTICE = [
    { text: 'Warehouse helpers wanted. Pay a $40 starter kit fee before your first shift; you get it back after a month.',
      hint: 'Anyone asking workers for money goes to staff.' },
    { text: 'Beach cleanup! Come help.', hint: 'Good work, but no place or time: ask the poster to add them.' },
    { text: 'The food bank on 3rd Street needs four people to sort donations, Saturday 9 to noon. Gloves provided.',
      hint: 'Clear, safe, no money asked: approve.' },
];
const CHOICES = [{ id: 'approve', label: 'Approve' }, { id: 'fix', label: 'Ask to fix' }, { id: 'staff', label: 'Send to staff' }];
const CHECK_LABELS = {
    trust: 'Helper Trust (50 points)', account_30_days: 'Account 30+ days old', jobs_5: '5 confirmed jobs', no_strikes: 'No strikes in 90 days', adult: '18 or older',
};

function Join({ status, onJoined }) {
    const [answers, setAnswers] = useState([null, null, null]);
    const { busy, msg, run } = useRun();
    const checks = status?.checks || {};
    const ready = status?.is_staff || Object.keys(CHECK_LABELS).every((k) => checks[k]);
    return (
        <>
            <Section title="Become a Listing Steward" tone="volunteer">
                <Card>
                    <p style={{ marginTop: 0 }}>Stewards keep Open Work good: real, safe work that helps people, with no scams and nothing in bad taste. You check listings that were held, two stewards agree before one goes live, and you earn 2 Trust points a check (up to 20 a day).</p>
                    <ul className="ow-checks">
                        {Object.entries(CHECK_LABELS).map(([k, label]) => (
                            <li key={k} data-ok={checks[k] ? 'yes' : 'no'}>{checks[k] ? '✓' : '○'} {label}{k === 'jobs_5' && checks.jobs != null ? ` (you have ${checks.jobs})` : ''}</li>
                        ))}
                    </ul>
                    {status?.status === 'paused' && <Msg tone="warn">Your steward spot is paused{status.paused_reason ? `: ${status.paused_reason}` : ''}. A moderator will reach out.</Msg>}
                </Card>
            </Section>
            {ready && status?.status !== 'paused' && (
                <Section title="The 10-minute lesson" tone="guide">
                    <Card>
                        <ol className="ow-lesson">
                            <li><b>Good work only.</b> It should help people or the planet, say who it helps, and be safe to do.</li>
                            <li><b>Never pay to work.</b> Fees, deposits, kits, gift cards, crypto: send it to staff.</li>
                            <li><b>Keep it on the site.</b> WhatsApp, Telegram or a personal email in the post is a warning sign.</li>
                            <li><b>No schemes or bad taste.</b> Recruiting chains, &ldquo;passive income&rdquo;, looks-based or adult posts, or shutting groups of people out.</li>
                            <li><b>Kind and specific.</b> When you ask for a fix, say exactly what to change.</li>
                            <li><b>You don&apos;t remove or punish.</b> Staff make the final call. You never see your own or your teammates&apos; posts.</li>
                        </ol>
                        <p className="ow-q">Practice: what would you do?</p>
                        {PRACTICE.map((p, i) => (
                            <div key={p.text} className="ow-practice">
                                <p>&ldquo;{p.text}&rdquo;</p>
                                <Filters options={CHOICES} value={answers[i]} onChange={(v) => setAnswers((a) => a.map((x, j) => (j === i ? v : x)))} />
                            </div>
                        ))}
                        <Button kind="primary" disabled={busy || answers.some((a) => !a)}
                            onClick={async () => { if (await run(() => joinStewards(answers), 'Welcome, steward.')) onJoined(); }}>Join Listing Stewards</Button>
                        <Msg tone={msg?.tone}>{msg?.text}</Msg>
                    </Card>
                </Section>
            )}
        </>
    );
}

function QueueCard({ l, onDone }) {
    const [choice, setChoice] = useState(null);
    const [note, setNote] = useState('');
    const { busy, msg, run } = useRun();
    const k = kindInfo(l.target_type === 'role' ? 'role' : l.kind === 'paid' ? 'gig' : 'mission');
    const send = async (c) => {
        const r = await run(() => stewardVote(l.target_type, l.id, c, note));
        if (r) onDone(r);
    };
    return (
        <Card>
            <div className="ds-row ds-wrap" style={{ '--gap': '6px', marginBottom: 6 }}>
                <Chip color={k.color}>{k.label}</Chip>
                <ThemeChip theme={l.good_theme} />
                {(l.flags || []).map((f) => <Chip key={f} tone="gold">{flagLabel(f)}</Chip>)}
            </div>
            <p className="ds-item-title" style={{ margin: '0 0 4px' }}>{l.title}</p>
            <p className="ds-muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                {l.is_remote ? 'Remote' : l.city} · {l.pay || 'Volunteer'} · by {l.poster_name}, account {l.poster_days} days old · {l.approvals} of 2 approvals
            </p>
            {l.helps && <p style={{ margin: '6px 0 0' }}><b>Helps:</b> {l.helps}</p>}
            <p style={{ whiteSpace: 'pre-wrap' }}>{l.description}</p>
            <Filters options={CHOICES} value={choice} onChange={setChoice} />
            {choice && choice !== 'approve' && (
                <textarea className="ds-input" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} style={{ marginTop: 8 }}
                    placeholder={choice === 'fix' ? 'What should the poster change? (they see this)' : 'What worries you? (staff see this)'} aria-label="Note" />
            )}
            {choice && (
                <Button kind="primary" size="sm" style={{ marginTop: 8 }} disabled={busy || (choice === 'fix' && note.trim().length < 3)} onClick={() => send(choice)}>
                    {CHOICES.find((c) => c.id === choice).label}
                </Button>
            )}
            <Msg tone={msg?.tone}>{msg?.text}</Msg>
        </Card>
    );
}

function Queue({ status, onLeft }) {
    const [rows, setRows] = useState(null);
    const [note, setNote] = useState(null);
    const load = useCallback(async () => { try { setRows(await stewardQueue()); } catch (e) { setNote(e.message); setRows([]); } }, []);
    useEffect(() => { void load(); }, [load]);
    const acc = status?.accuracy || {};
    return (
        <Section title="Held listings" tone="volunteer" action="Refresh" onAction={load}>
            <p className="ds-muted" style={{ marginTop: 0 }}>
                {acc.settled ? `${acc.agreed} of ${acc.settled} of your checks matched the final call.` : 'Your accuracy shows once staff settle some listings you checked.'} {status?.today || 0} checks today.
            </p>
            {note && <Msg tone="warn">{note}</Msg>}
            {rows === null ? <p className="ds-muted">Loading…</p> : rows.length ? (
                <div style={{ display: 'grid', gap: 'var(--s3)' }}>
                    {rows.map((l) => <QueueCard key={`${l.target_type}-${l.id}`} l={l} onDone={(r) => { if (r.paused) setNote('Your steward spot is paused for now. A moderator will reach out.'); void load(); }} />)}
                </div>
            ) : <Card quiet><Empty icon="✨" title="Nothing to check">The queue is clear. Thank you.</Empty></Card>}
            {status?.status === 'active' && !status?.is_staff && (
                <Button kind="ghost" size="sm" style={{ marginTop: 'var(--s3)' }} onClick={async () => { await leaveStewards(); onLeft(); }}>Step down as a steward</Button>
            )}
        </Section>
    );
}

export default function ListingReviewPage() {
    const { user } = useAppContext();
    const [status, setStatus] = useState(undefined);
    const load = useCallback(async () => { try { setStatus(await myStewardStatus()); } catch { setStatus(null); } }, []);
    useEffect(() => { if (user) void load(); }, [user, load]);

    if (!user) return <Page><Card quiet><Empty icon="🛡️" title="Sign in to help check listings" /></Card></Page>;
    return (
        <Page className="ow-page">
            <PageHeader icon={ShieldCheck} eyebrow="Open Work" title="Listing review"
                subtitle="Good work only: real, safe, helpful listings, with no scams or bad-taste posts."
                actions={<Button kind="ghost" size="sm" onClick={load}><RefreshCw size={14} aria-hidden="true" /> Refresh</Button>} />
            {status === undefined ? <p className="ds-muted">Loading…</p>
                : status?.status === 'active' ? <Queue status={status} onLeft={load} /> : <Join status={status} onJoined={load} />}
        </Page>
    );
}
