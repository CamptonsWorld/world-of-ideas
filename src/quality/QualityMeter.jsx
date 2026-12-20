// A small live meter for the poll and mini idea forms: the score, where the
// floor for Trending or Hot sits, and the top things to add. It never blocks
// posting: under the floor a post still shows in New and on its link.
import React from 'react';
import { tipsFor } from './civicQuality';
import '../civic/civic.css';

const color = (score, floor) => (score >= floor ? '#0f7f61' : score >= floor * 0.6 ? '#b45309' : '#c44a35');

const QualityMeter = ({ title, score, floor, checks, info, mark = 'Trending', above, below, max = 2 }) => {
    const tips = tipsFor(checks, info).slice(0, max);
    return (
        <div className="ib-card ib-slim" aria-live="polite">
            <div className="ib-head">
                <h4>{title}</h4>
                <span className="ib-score" style={{ color: color(score, floor) }}>{score}<small> / 100</small></span>
            </div>
            <div className="ib-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score}
                aria-label={`${title}: ${score} of 100. ${mark} starts at ${floor}.`}>
                <span style={{ width: `${score}%`, background: color(score, floor) }} />
                <i style={{ left: `${floor}%` }} data-mark={mark} />
            </div>
            <p className="ib-hint" style={{ marginTop: 24 }}>{score >= floor ? above : below}</p>
            {tips.length > 0 && (
                <ul className="ib-checks" style={{ marginTop: 8 }}>
                    {tips.map((t) => <li key={t.key} className="is-short"><span aria-hidden="true">+</span><span>{t.tip}</span><em /></li>)}
                </ul>
            )}
        </div>
    );
};

export default QualityMeter;
