// "Check the log": recomputes every fingerprint in the club's governance log
// in this browser (src/team/logCheck.js), so nobody has to take the server's
// word that the history wasn't changed.
import React, { useState } from 'react';
import { ShieldCheck, ShieldAlert, Copy } from 'lucide-react';
import { Button } from '../ui';
import * as api from '../../team/teamApi';
import { verifyLog, shortPrint } from '../../team/logCheck';

const LogCheck = ({ club, toast }) => {
    const [state, setState] = useState(null); // null | 'checking' | result
    const check = async () => {
        setState('checking');
        try {
            setState(await verifyLog(await api.getLogForCheck(club.id)));
        } catch (e) {
            setState(null);
            toast?.(e.message || 'Could not check the log.', true);
        }
    };
    const copy = async (hash) => {
        try { await navigator.clipboard.writeText(hash); toast?.('Fingerprint copied.'); } catch { /* clipboard blocked */ }
    };
    const result = state && state !== 'checking' ? state : null;
    return (
        <div className="ts-logcheck">
            <p className="ds-small" style={{ marginTop: 0 }}>
                Every entry carries a fingerprint of the one before it, so nobody, not even World of Ideas, can quietly change the club&apos;s history.
                Check it here; your browser does the math.
            </p>
            {result && (result.ok ? (
                <div className="ts-logcheck-ok" role="status">
                    <ShieldCheck size={18} /> <span>All {result.entries} entries check out.</span>
                </div>
            ) : (
                <div className="ts-logcheck-bad" role="alert">
                    <ShieldAlert size={18} /> <span>Entry {result.brokenAt} doesn&apos;t match. The log may have been changed; tell the site team.</span>
                </div>
            ))}
            {result?.head && (
                <div className="ds-row" style={{ '--gap': '6px', marginTop: 'var(--s2)' }}>
                    <span className="ds-small">Latest fingerprint</span>
                    <code className="ts-print" title={result.head}>{shortPrint(result.head)}</code>
                    <button type="button" className="ds-iconbtn" aria-label="Copy the full fingerprint" onClick={() => copy(result.head)}><Copy size={14} /></button>
                </div>
            )}
            <Button size="sm" style={{ marginTop: 'var(--s2)' }} disabled={state === 'checking'} onClick={check}>
                {state === 'checking' ? 'Checking…' : result ? 'Check again' : 'Check the log'}
            </Button>
        </div>
    );
};

export default LogCheck;
