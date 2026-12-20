// Anyone (a school, a scholarship, an employer) can check a service-hour
// letter by its code: /?page=hours-check&code=ABCD-EF12-3456. Shows only what
// the letter says. Not behind a switch, so a letter made during a staff
// preview can still be checked.
import React, { useEffect, useState } from 'react';
import { FileCheck2 } from 'lucide-react';
import { Page, PageHeader, Card, Button } from '../redesign/ui';
import { PROGRAM_NAME } from './name';
import { checkLetter, prettyCode } from './api';
import './program.css';

const day = (ts) => (ts ? new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '');

export default function HourCheckPage() {
    const [code, setCode] = useState(() => {
        try { return new URLSearchParams(window.location.search).get('code') || ''; } catch { return ''; }
    });
    const [result, setResult] = useState(null);
    const [busy, setBusy] = useState(false);
    const check = async (c = code) => {
        const clean = String(c).replace(/[^A-Fa-f0-9]/g, '');
        if (clean.length !== 12) { setResult({ valid: false, short: true }); return; }
        setBusy(true);
        try { setResult(await checkLetter(clean)); } catch { setResult({ valid: false }); } finally { setBusy(false); }
    };
    useEffect(() => { if (code) void check(code); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return (
        <Page className="pg-page">
            <PageHeader icon={FileCheck2} eyebrow={PROGRAM_NAME} title="Check a service-hour letter" subtitle="For schools, scholarships and employers." />
            <Card>
                <p className="ds-muted pg-small" style={{ marginTop: 0 }}>Type the 12-character code printed on the letter. You don&apos;t need an account.</p>
                <form className="ds-row ds-wrap" style={{ '--gap': '8px' }} onSubmit={(e) => { e.preventDefault(); void check(); }}>
                    <input className="ds-input pg-code" value={code} maxLength={16} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-EF12-3456" aria-label="Letter code" />
                    <Button kind="primary" type="submit" disabled={busy}>Check</Button>
                </form>
            </Card>
            {result && (
                <Card className="pg-letter" data-ok={result.valid ? 'yes' : 'no'} role="status">
                    {result.valid ? (
                        <>
                            <p className="pg-letter-head">This letter is real.</p>
                            <p><strong>{result.name}</strong> has <strong>{Number(result.hours)} confirmed hours</strong> across <strong>{result.deeds} deeds</strong> with {PROGRAM_NAME} on World of Ideas, from {day(result.first_at)} to {day(result.last_at)}.</p>
                            <p className="ds-muted pg-small">Letter {prettyCode(String(code).replace(/[^A-Fa-f0-9]/g, '').toUpperCase())}, made {day(result.issued_at)}. Each deed was confirmed by the person who posted or organized it and by the volunteer.</p>
                        </>
                    ) : result.revoked ? (
                        <p className="pg-letter-head">This letter was withdrawn. Ask the volunteer for a new one.</p>
                    ) : (
                        <p className="pg-letter-head">{result.short ? 'Codes have 12 letters and numbers.' : 'No letter has this code. Check for typos.'}</p>
                    )}
                </Card>
            )}
        </Page>
    );
}
