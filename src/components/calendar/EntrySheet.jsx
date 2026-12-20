// One calendar entry: when, where, who's going, RSVP, private details for
// people with a spot, add to your own calendar, and edit/cancel for its hosts.
import React, { useEffect, useState } from 'react';
import { Clock, MapPin, Users, Repeat, Link2, Lock, Flag, CalendarPlus, Share2 } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { Sheet, Button, Chip } from '../../redesign/ui';
import { openShell } from '../../redesign/AppShell';
import { SOURCES, ENTRY_KINDS, REPEATS, whenLabel, whereLabel, getDetails, rsvp, cancelEntry, reportEntry, downloadIcs, linkFor, sourceLabel } from './api';
import { emojiFor } from './CalendarPage';
import { kindInfo } from '../volunteer/api';

const Row = ({ icon: Icon, children }) => (
    <div className="cal-detail-row"><Icon size={16} aria-hidden="true" /><div>{children}</div></div>
);

export default function EntrySheet({ row, onClose, onChanged, onEdit, onOpenPage, onOpenClub }) {
    const { user } = useAppContext();
    const [mine, setMine] = useState(row.my_status);
    const [details, setDetails] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [reporting, setReporting] = useState(false);
    const [reason, setReason] = useState('');
    const isCal = row.source === 'calendar';
    const src = SOURCES[row.source];

    useEffect(() => {
        let active = true;
        if (!isCal || !user || !(row.can_manage || ['going', 'maybe'].includes(mine))) { setDetails(null); return undefined; }
        getDetails(row.source_id).then((d) => { if (active) setDetails(d); }).catch(() => {});
        return () => { active = false; };
    }, [isCal, user, row.source_id, row.can_manage, mine]);

    const act = async (fn, after) => {
        setBusy(true); setError('');
        try { const r = await fn(); after?.(r); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };
    const answer = (status) => {
        if (!user) { openShell('signup'); return; }
        act(() => rsvp(row.source_id, status), (s) => { setMine(s); onChanged?.(); });
    };
    const [cancelling, setCancelling] = useState(false);
    const cancel = () => act(() => cancelEntry(row.source_id, reason), () => { onChanged?.('Cancelled. Everyone who said yes or maybe was told.'); onClose(); });
    const share = async () => {
        const url = `${window.location.origin}${linkFor(row)}`;
        try {
            if (navigator.share) await navigator.share({ title: row.title, url });
            else { await navigator.clipboard.writeText(url); onChanged?.('Link copied.'); }
        } catch { /* closed the share sheet */ }
    };

    const kindLabel = isCal ? ENTRY_KINDS[row.kind]?.label : row.source === 'mission' ? `${row.kind} mission` : kindInfo(row.kind)?.label;
    const full = isCal && row.spots && row.going >= row.spots && mine !== 'going';

    return (
        <Sheet title={row.title} onClose={onClose}
            footer={(
                <div className="ds-row ds-wrap" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                    <Button onClick={() => downloadIcs([row], row.title)}><CalendarPlus size={15} /> Add to my calendar</Button>
                    <Button kind="ghost" onClick={share} aria-label="Share"><Share2 size={15} /></Button>
                    {!isCal && <Button kind="primary" onClick={() => { onClose(); onOpenPage(row); }}>{row.source === 'mission' ? 'Open mission' : 'Open volunteer day'}</Button>}
                </div>
            )}>
            <div className="cal-detail" data-tone={src.tone}>
                <div className="ds-row ds-wrap" style={{ '--gap': '6px' }}>
                    <Chip hue={src.tone}><span aria-hidden="true">{emojiFor(row)}</span> {sourceLabel(row)}</Chip>
                    {kindLabel && <Chip>{kindLabel.charAt(0).toUpperCase() + kindLabel.slice(1)}</Chip>}
                    {row.status === 'review' && <Chip tone="gold">Waiting for a moderator</Chip>}
                    {row.status === 'cancelled' && <Chip tone="brand">Cancelled</Chip>}
                </div>
                <Row icon={Clock}><b>{whenLabel(row)}</b>{row.time_zone ? <div className="ds-small">Set in {row.time_zone.replace(/_/g, ' ')}; shown in your time.</div> : null}</Row>
                {row.repeat_rule && row.repeat_rule !== 'none' && <Row icon={Repeat}>{REPEATS[row.repeat_rule]}</Row>}
                {whereLabel(row) && <Row icon={MapPin}>{whereLabel(row)}{!row.is_online && isCal ? <div className="ds-small">The exact address goes to people who say going or maybe.</div> : null}</Row>}
                <Row icon={Users}>
                    {row.source === 'mission' ? `${row.going} of ${row.spots} spots taken` : `${row.going} going${row.spots ? ` of ${row.spots} spots` : ''}`}
                    {row.host_name ? <div className="ds-small">{row.source === 'mission' ? 'Posted' : 'Hosted'} by {row.host_name}</div> : null}
                </Row>
                {(row.group_name || row.mission_title || row.idea_title) && (
                    <Row icon={Link2}>
                        {row.group_name && (onOpenClub
                            ? <button type="button" className="ds-link" onClick={() => { onClose(); onOpenClub(row.group_id); }}>{row.group_name}</button>
                            : <span>{row.group_name}</span>)}
                        {row.group_name && (row.mission_title || row.idea_title) ? ' · ' : ''}
                        {row.mission_title && row.source !== 'mission' ? <span>Mission: {row.mission_title}</span> : null}
                        {!row.mission_title && row.idea_title ? <span>Idea: {row.idea_title}</span> : null}
                    </Row>
                )}
                {row.description && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{row.description}</p>}

                {isCal && row.status === 'scheduled' && (
                    <div>
                        <div className="ds-small" style={{ marginBottom: 6 }}>Are you going?</div>
                        <div className="cal-rsvp">
                            <Button size="sm" aria-pressed={mine === 'going'} disabled={busy || full} onClick={() => answer('going')}>{full ? 'Full' : 'Going'}</Button>
                            <Button size="sm" aria-pressed={mine === 'maybe'} disabled={busy} onClick={() => answer('maybe')}>Maybe</Button>
                            <Button size="sm" aria-pressed={mine === 'no'} disabled={busy || row.can_manage} onClick={() => answer('no')}>Can&apos;t go</Button>
                        </div>
                    </div>
                )}
                {details && (details.address || details.meeting_link) && (
                    <div className="cal-private">
                        <Row icon={Lock}>
                            <div className="ds-small">Only for people going and the hosts</div>
                            {details.address && <div><b>{details.address}</b></div>}
                            {details.meeting_link && <a href={details.meeting_link} target="_blank" rel="noopener noreferrer nofollow">{details.meeting_link}</a>}
                        </Row>
                    </div>
                )}
                {error && <p className="cal-error" role="alert">{error}</p>}

                {isCal && row.can_manage && row.status !== 'cancelled' && (cancelling ? (
                    <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                        <input className="ds-input" style={{ flex: '1 1 220px' }} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)}
                            placeholder="A note for people who said yes (optional)" aria-label="Note for people who said yes" />
                        <Button size="sm" onClick={() => setCancelling(false)}>Keep it</Button>
                        <Button size="sm" kind="danger" disabled={busy} onClick={cancel}>Cancel{row.repeat_rule !== 'none' ? ' every date' : ''} for everyone</Button>
                    </div>
                ) : (
                    <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                        <Button size="sm" onClick={() => onEdit(row)}>Edit</Button>
                        <Button size="sm" kind="danger" onClick={() => setCancelling(true)}>Cancel…</Button>
                    </div>
                ))}
                {isCal && user && !row.can_manage && (reporting ? (
                    <div className="ds-row ds-wrap" style={{ '--gap': '8px' }}>
                        <input className="ds-input" style={{ flex: '1 1 220px' }} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What's wrong? (optional)" aria-label="Report reason" />
                        <Button size="sm" kind="danger" disabled={busy} onClick={() => act(() => reportEntry(row.source_id, reason), () => { setReporting(false); onChanged?.('Thanks. A moderator will take a look.'); })}>Send report</Button>
                    </div>
                ) : (
                    <button type="button" className="ds-link" style={{ justifySelf: 'start', display: 'inline-flex', gap: 6, alignItems: 'center' }} onClick={() => setReporting(true)}>
                        <Flag size={13} /> Report this
                    </button>
                ))}
            </div>
        </Sheet>
    );
}
