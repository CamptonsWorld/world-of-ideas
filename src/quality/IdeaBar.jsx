// The idea bar in the post form: a live score out of 100 and what would raise
// it. Ideas under the bar can still be posted, as a mini idea, so nobody's
// thought is thrown away. Ideas with spam signs post and wait for a quick
// moderator check. The database runs the same check when the idea is saved
// (supabase/migrations/20270104900000_idea_bar_polls_and_bills.sql), so this
// screen only explains it.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { checkIdea, CHECK_INFO, SIGNAL_LABELS, DEFAULT_BAR, ideaInputFromForm } from './ideaQuality';
import { ideaBarCheck, ideaBarLog, getBarSettings } from '../civic/civicApi';
import '../civic/civic.css';

const meterColor = (score, bar) => (score >= bar ? '#0f7f61' : score >= bar * 0.6 ? '#b45309' : '#c44a35');

// Local score right away; on the review step, the server's answer (which also
// knows about duplicates, trusted members, and whether the bar is switched on).
export const useIdeaBar = (form, categories, { server = false, ideaId = null } = {}) => {
    const [bar, setBar] = useState(DEFAULT_BAR);
    const [remote, setRemote] = useState(null);
    useEffect(() => {
        let live = true;
        getBarSettings().then((s) => { if (live) setBar(Number(s?.bar ?? DEFAULT_BAR)); }).catch(() => {});
        return () => { live = false; };
    }, []);
    const input = useMemo(() => ideaInputFromForm(form, categories), [form, categories]);
    const local = useMemo(() => checkIdea(input, { bar }), [input, bar]);
    useEffect(() => {
        if (!server) { setRemote(null); return undefined; }
        let live = true;
        const t = setTimeout(() => {
            ideaBarCheck(input, ideaId).then((r) => { if (live) setRemote(r && typeof r === 'object' ? r : null); }, () => { if (live) setRemote(null); });
        }, 500);
        return () => { live = false; clearTimeout(t); };
    }, [server, input, ideaId]);
    if (!remote || typeof remote.score !== 'number') return { ...local, enforced: null };
    return {
        ...local,
        score: remote.score,
        bar: Number(remote.bar ?? local.bar),
        lane: remote.lane || local.lane,
        signals: Array.isArray(remote.signals) ? remote.signals : local.signals,
        checks: Array.isArray(remote.checks) && remote.checks.length ? remote.checks : local.checks,
        trusted: !!remote.trusted,
        enforced: remote.enforced !== false,
    };
};

// A slim meter for the details step.
export const IdeaBarMeter = ({ result }) => {
    const { score, bar } = result;
    return (
        <div className="ib-card ib-slim" aria-live="polite">
            <div className="ib-head">
                <h4>Idea bar</h4>
                <span className="ib-score" style={{ color: meterColor(score, bar) }}>{score}<small> / 100</small></span>
            </div>
            <div className="ib-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-label={`Idea bar score ${score} of 100. The bar is ${bar}.`}>
                <span style={{ width: `${score}%`, background: meterColor(score, bar) }} />
                <i style={{ left: `${bar}%` }} />
            </div>
            <p className="ib-hint">
                {score >= bar
                    ? 'Clear enough to post as a full idea.'
                    : `${bar - score} more points to post it as a full idea. Say what problem it solves, how it would work and a first step.`}
            </p>
        </div>
    );
};

// The full card for the review step, with what to add and the two ways forward.
export const IdeaBarCard = ({ result, onAddMore, onPostMini }) => {
    const { score, bar, lane, signals = [], checks = [] } = result;
    const logged = useRef(false);
    useEffect(() => {
        if (logged.current || result.enforced === null) return;
        logged.current = true;
        if (lane !== 'idea') void ideaBarLog(score, 'shown');
    }, [lane, score, result.enforced]);
    const short = checks.filter((c) => c.points < c.max).sort((a, b) => (b.max - b.points) - (a.max - a.points));
    return (
        <section className="ib-card" aria-labelledby="ib-title">
            <div className="ib-head">
                <h4 id="ib-title">The idea bar</h4>
                <span className="ib-score" style={{ color: meterColor(score, bar) }}>{score}<small> / 100</small></span>
            </div>
            <div className="ib-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-label={`Idea bar score ${score} of 100. The bar is ${bar}.`}>
                <span style={{ width: `${score}%`, background: meterColor(score, bar) }} />
                <i style={{ left: `${bar}%` }} />
            </div>

            {lane === 'idea' && (
                <div className="ib-note is-pass">Clear, specific and ready for people to build on. Post it!</div>
            )}
            {lane === 'mini' && (
                <div className="ib-note is-mini">
                    <b>Almost there.</b> Full ideas need {bar} points so the feed stays worth reading. Add a little more detail, or post it as a
                    {' '}<b>mini idea</b>: a one or two line idea people can spark and help grow into a full one.
                    <div className="ib-actions">
                        <button type="button" onClick={() => { void ideaBarLog(score, 'added_more'); onAddMore?.(short[0]?.key); }}>Add more</button>
                        {onPostMini && <button type="button" className="is-primary" onClick={() => { void ideaBarLog(score, 'posted_mini'); onPostMini(); }}>Post as a mini idea</button>}
                    </div>
                </div>
            )}
            {lane === 'review' && (
                <div className="ib-note is-review">
                    <b>A moderator will take a quick look first.</b> Something here looks like it could be spam
                    {signals.length ? ` (${signals.map((s) => SIGNAL_LABELS[s] || s).join(', ').toLowerCase()})` : ''}.
                    {' '}You can still post it: it shows to everyone once it&rsquo;s checked, usually within a day. If that&rsquo;s a mistake, edit it now.
                </div>
            )}

            {short.length > 0 && (
                <ul className="ib-checks">
                    {checks.map((c) => {
                        const info = CHECK_INFO[c.key] || { label: c.key, tip: '' };
                        const full = c.points >= c.max;
                        return (
                            <li key={c.key} className={full ? 'is-full' : 'is-short'}>
                                <span aria-hidden="true">{full ? '\u2705' : c.points > 0 ? '\u{1F7E1}' : '\u26AA'}</span>
                                <span>{info.label}{!full && <small>{info.tip}</small>}</span>
                                <em>{c.points}/{c.max}</em>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
};
