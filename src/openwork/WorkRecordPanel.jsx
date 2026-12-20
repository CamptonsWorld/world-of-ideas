// The Work Record tab on a profile: confirmed work of every kind, what the
// people they worked with said (no stars), skills vouched for by people who
// worked with them, and character vouches, shown apart. Under-18s show counts
// and strengths only. Hidden until the Open Work upgrade has run.
import React, { useCallback, useEffect, useState } from 'react';
import { Download, HeartHandshake } from 'lucide-react';
import { Section, Card, Chip, Button, Empty, List, Item, Lead, timeAgo } from '../redesign/ui';
import { STRENGTHS, kindInfo, themeInfo, getWorkRecord, vouchCharacter, unvouchCharacter, exportRecord } from './api';
import { Msg, useRun } from './parts';
import './openwork.css';

const Stat = ({ label, value, hint, tone }) => (
    <div className="ds-stat" data-tone={tone}>
        <span className="ds-stat-label">{label}</span>
        <span className="ds-stat-value">{value}</span>
        {hint && <span className="ds-stat-hint">{hint}</span>}
    </div>
);

function CharacterVouch({ record, onDone }) {
    const [open, setOpen] = useState(false);
    const [note, setNote] = useState(record.character?.mine || '');
    const { busy, msg, run } = useRun();
    if (!open) {
        return (
            <Button kind="secondary" size="sm" onClick={() => setOpen(true)}>
                <HeartHandshake size={15} aria-hidden="true" /> {record.character?.mine ? 'Edit your character vouch' : 'Vouch for them as a person'}
            </Button>
        );
    }
    return (
        <div className="ow-report">
            <textarea className="ds-input" rows={3} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)}
                placeholder="Why would you trust them? (10 to 280 characters)" aria-label="Character vouch" />
            <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                <Button kind="primary" size="sm" disabled={busy || note.trim().length < 10}
                    onClick={async () => { if (await run(() => vouchCharacter(record.user_id, note.trim()), 'Thanks. Your vouch is on their record.')) { setOpen(false); onDone(); } }}>Save vouch</Button>
                {record.character?.mine && (
                    <Button kind="ghost" size="sm" disabled={busy}
                        onClick={async () => { if (await run(() => unvouchCharacter(record.user_id), 'Vouch removed.')) { setOpen(false); onDone(); } }}>Remove</Button>
                )}
            </div>
            <p className="ds-muted" style={{ fontSize: '0.8rem', margin: 0 }}>Up to 5 a month. Your name shows with it.</p>
            <Msg tone={msg?.tone}>{msg?.text}</Msg>
        </div>
    );
}

export default function WorkRecordPanel({ userId, isSelf, signedIn }) {
    const [record, setRecord] = useState(undefined);
    const load = useCallback(async () => {
        try { setRecord(await getWorkRecord(userId)); } catch { setRecord(null); }
    }, [userId]);
    useEffect(() => { void load(); }, [load]);

    if (record === undefined) return <p className="ds-muted">Loading…</p>;
    if (!record) return <Card quiet><Empty icon="🧰" title="Work Record">The Work Record isn&apos;t switched on yet.</Empty></Card>;

    const s = record.stats || {};
    const again = record.would_again || { yes: 0, total: 0 };
    const show = record.show_up || { attended: 0, no_show: 0 };
    const strengths = Object.entries(record.strengths || {}).sort((a, b) => b[1] - a[1]);
    const download = () => {
        const blob = new Blob([JSON.stringify(exportRecord(record), null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'work-record.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    return (
        <div className="ow-record">
            <div className="ds-stats">
                <Stat tone="volunteer" label="Confirmed jobs" value={s.jobs || 0} hint={s.since ? `since ${new Date(s.since).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}` : 'none yet'} />
                <Stat tone="people" label="Would work again" value={again.total ? `${again.yes} of ${again.total}` : '–'} hint="from the people they worked with" />
                <Stat tone="clubs" label="Hours given" value={Number(s.hours || 0)} hint={s.places != null ? `${s.places} places` : null} />
                <Stat tone="ranks" label="Showed up" value={show.attended + show.no_show ? `${show.attended} of ${show.attended + show.no_show}` : '–'} hint="volunteer days" />
            </div>

            {strengths.length > 0 && (
                <div className="ds-row ds-wrap" style={{ '--gap': '6px', marginTop: 'var(--s3)' }}>
                    {strengths.map(([t, n]) => <Chip key={t} hue="people">{STRENGTHS[t] || t} · {n}</Chip>)}
                </div>
            )}

            <Section title="Work" tone="volunteer">
                {record.jobs?.length ? (
                    <List>
                        {record.jobs.map((j) => {
                            const k = kindInfo(j.kind);
                            const t = themeInfo(j.theme);
                            return (
                                <Item key={j.id} lead={<Lead color={k.color} icon={t?.icon || '✓'} />} title={j.title}
                                    meta={`${k.label}${j.city ? ` · ${j.city}` : j.is_remote ? ' · Remote' : ''}${j.poster_name ? ` · confirmed by ${j.poster_name}` : ''} · ${timeAgo(j.done_at)}`} />
                            );
                        })}
                    </List>
                ) : <Card quiet><Empty icon="🌱" title={isSelf ? 'Your first job shows here' : 'No confirmed work yet'}>{isSelf ? 'Do a task, mission, shift, role or gig. When the poster confirms it, it lands here.' : null}</Empty></Card>}
            </Section>

            <Section title="What people said" tone="people">
                {record.reviews?.length ? (
                    <div style={{ display: 'grid', gap: 'var(--s2)' }}>
                        {record.reviews.map((r) => (
                            <Card key={r.id} quiet>
                                <p style={{ margin: 0, fontWeight: 700 }}>{r.would_again ? 'Would work with them again' : 'Would not work with them again'}</p>
                                {r.note && <p style={{ margin: '4px 0' }}>&ldquo;{r.note}&rdquo;</p>}
                                <p className="ds-muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                                    {(r.tags || []).map((t) => STRENGTHS[t] || t).join(' · ')}{r.tags?.length ? ' · ' : ''}{r.reviewer_name || 'A member'}, who {r.reviewer_role === 'poster' ? 'posted' : 'did'} &ldquo;{r.title}&rdquo;
                                </p>
                            </Card>
                        ))}
                    </div>
                ) : <Card quiet><Empty icon="💬" title="No reviews yet">Reviews show once both people have written one.</Empty></Card>}
            </Section>

            <Section title="Skills, vouched by people who worked with them" tone="clubs">
                {record.skills?.length ? (
                    <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                        {record.skills.map((sk) => <Chip key={sk.skill} hue="clubs">{sk.skill} · {sk.vouches}{sk.from_jobs ? ' from jobs' : ''}</Chip>)}
                    </div>
                ) : <p className="ds-muted">No skill vouches yet. Teammates can vouch from the Trust tab.</p>}
            </Section>

            <Section title="Character" tone="you">
                <p className="ds-muted" style={{ marginTop: 0 }}>{record.character?.total || 0} {record.character?.total === 1 ? 'person vouches' : 'people vouch'} for them as a person.</p>
                {record.character?.recent?.map((c) => (
                    <Card key={c.voucher_id} quiet style={{ marginBottom: 'var(--s2)' }}>
                        <p style={{ margin: 0 }}>&ldquo;{c.note}&rdquo;</p>
                        <p className="ds-muted" style={{ margin: 0, fontSize: '0.82rem' }}>{c.voucher_name} · {timeAgo(c.created_at)}</p>
                    </Card>
                ))}
                {signedIn && !isSelf && <CharacterVouch record={record} onDone={load} />}
            </Section>

            {isSelf && (
                <Button kind="secondary" onClick={download}><Download size={16} aria-hidden="true" /> Download my Work Record</Button>
            )}
        </div>
    );
}
