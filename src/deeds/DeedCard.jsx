// One good deed: what, where, who, and the check another member gives it.
import React, { useState } from 'react';
import { Check, HelpCircle, Share2, Trash2 } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { askToJoin } from '../auth/joinPrompt';
import { useShareCode, withShareCode } from '../components/impact/spread';
import ReportButton from '../moderation/ReportButton';
import { photoUrl } from '../spots/api';
import { Button, Chip, timeAgo } from '../redesign/ui';
import { KIND_BY_ID } from './kinds';
import { checkDeed, deedLink, deleteDeed } from './api';

export default function DeedCard({ deed: d, onChanged }) {
    const { user, viewProfile } = useAppContext();
    const code = useShareCode(user?.id);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [said, setSaid] = useState('');
    const [copied, setCopied] = useState(false);
    const [asked, setAsked] = useState(false);
    const kind = KIND_BY_ID[d.kind] || { emoji: '⭐', name: 'Good deed' };
    const photo = photoUrl(d.photo_path);
    const waiting = d.status === 'open' && !d.held;

    const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
    const answer = (value) => {
        if (!user) { askToJoin('Join to check a neighbor’s good deed. It takes one tap.', { deed: d.id }); return; }
        void run(async () => {
            const r = await checkDeed(d.id, value);
            setSaid(value === 'unsure' ? 'Thanks for being honest. Nobody sees who said it.' : r.status === 'confirmed' ? 'Checked. It counts now, and their town just woke up a little.' : 'Thanks. One more person and it counts.');
            onChanged?.(r);
        });
    };
    const share = async () => {
        const link = withShareCode(deedLink(d.id), code);
        const text = d.mine && waiting ? `I ${kind.did} in ${d.city}. Can you check it?` : `A good deed in ${d.city}.`;
        try {
            if (navigator.share) { await navigator.share({ text, url: link }); return; }
            await navigator.clipboard.writeText(`${text} ${link}`); setCopied(true); setTimeout(() => setCopied(false), 2500);
        } catch { /* they closed it */ }
    };

    return (
        <article className="ds-card sp-card">
            {photo && <img className="sp-card-photo" src={photo} alt={`Photo: ${kind.name}`} loading="lazy" />}
            <div className="sp-card-body">
                <h3 className="ds-h3"><span aria-hidden="true">{kind.emoji}</span> {kind.name}</h3>
                {d.note && <p className="gd-note" dir="auto">{d.note}</p>}
                <p className="jf-facts"><button type="button" className="ds-link" onClick={() => viewProfile?.(d.creator_id)}>{d.creator_name || 'Someone'}</button> · {d.city} · {timeAgo(d.created_at)}</p>
                {d.status === 'confirmed' && <Chip tone="go"><Check size={13} aria-hidden="true" /> Checked{d.points > 0 ? ` · ${d.points} points` : ''}</Chip>}
                {d.held && <p className="sp-hint">A moderator is taking a look. Only you can see it for now.</p>}
                {d.status === 'closed' && <p className="sp-hint">Nobody checked this one within 30 days, so it closed without points.</p>}
                {d.mine && waiting && <p className="sp-hint">Waiting for {d.needs === 1 ? 'one more check' : 'a check'}. Send the link to someone who was there or knows you.</p>}
                {!d.mine && waiting && !d.my_answer && !said && (
                    <div className="gd-ask">
                        <p>Does this look real to you?</p>
                        <Button kind="primary" disabled={busy} onClick={() => answer('yes')}><Check size={15} aria-hidden="true" /> Yes, it counts</Button>
                        <Button disabled={busy} onClick={() => answer('unsure')}><HelpCircle size={15} aria-hidden="true" /> Not sure</Button>
                    </div>
                )}
                {said && <p className="sp-hint" role="status">{said}</p>}
                {error && <p className="jf-note is-error" role="alert">{error}</p>}
                <div className="sp-card-foot">
                    {!d.held && d.status !== 'closed' && <button type="button" onClick={share}><Share2 size={15} aria-hidden="true" /> {copied ? 'Copied' : d.mine && waiting ? 'Ask a friend to check' : 'Share'}</button>}
                    {d.mine && <button type="button" disabled={busy} onClick={() => (asked ? run(async () => { await deleteDeed(d.id); onChanged?.({}); }) : setAsked(true))}><Trash2 size={15} aria-hidden="true" /> {asked ? 'Tap again to take it down' : 'Take it down'}</button>}
                    <ReportButton targetType="deed" targetId={d.id} authorId={d.creator_id} />
                </div>
            </div>
        </article>
    );
}
