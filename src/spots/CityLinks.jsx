// The way to the city: its own report page, the words to paste there, and
// "I told the city". We never file a report for anyone.
import React, { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { useT } from '../i18n/index.jsx';
import { cityReport } from '../data/cityReports';
import { Button } from '../redesign/ui';

export default function CityLinks({ spot, told, busy, onTold }) {
    const t = useT();
    const [copied, setCopied] = useState(false);
    const page = cityReport(spot.city, spot.kind);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText([spot.line, [spot.place, spot.city].filter(Boolean).join(', ')].join('\n'));
            setCopied(true); setTimeout(() => setCopied(false), 2500);
        } catch { /* the words are on screen */ }
    };
    return (
        <div className="jf-after-row">
            <a className="ds-btn ds-btn-primary" href={page.url} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={15} aria-hidden="true" /> {page.official ? t('spot.openCity', { name: page.name }) : t('spot.findCity')}
            </a>
            <Button onClick={copy}><Copy size={15} aria-hidden="true" /> {t(copied ? 'after.copied' : 'spot.copy')}</Button>
            <Button aria-pressed={told} disabled={busy} onClick={onTold}>{told && <Check size={15} aria-hidden="true" />} {t('spot.told')}</Button>
        </div>
    );
}
