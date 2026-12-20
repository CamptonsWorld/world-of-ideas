// /?unsubscribe=<token> from the weekly email: one button turns the email off.
// Works signed out (the token is the proof). A button rather than an automatic
// change, because mail scanners open links on their own.
import React, { useState } from 'react';
import { MailX } from 'lucide-react';
import { Page } from '../redesign/ui';
import { unsubscribeDigest } from './push';
import { UNSUB_KEY } from './unsubscribeKey';
import './notify.css';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const UnsubscribePage = ({ onHome }) => {
    const [state, setState] = useState('ask'); // ask | busy | done | bad
    let token = '';
    try { token = sessionStorage.getItem(UNSUB_KEY) || ''; } catch { /* private mode */ }
    const valid = UUID.test(token);

    const stop = async () => {
        setState('busy');
        try {
            const ok = await unsubscribeDigest(token);
            setState(ok ? 'done' : 'bad');
            try { sessionStorage.removeItem(UNSUB_KEY); } catch { /* */ }
        } catch {
            setState('bad');
        }
    };

    return (
        <Page>
            <div className="woi-unsub ds-card">
                <MailX size={40} color="var(--brand)" aria-hidden="true" />
                {state === 'done' ? (
                    <>
                        <h1>You're unsubscribed</h1>
                        <p>No more weekly emails. You can turn them back on any time in Your space, under Alerts and email.</p>
                        <button type="button" className="ds-btn ds-btn-primary" onClick={onHome}>Go to World of Ideas</button>
                    </>
                ) : !valid || state === 'bad' ? (
                    <>
                        <h1>That link didn't work</h1>
                        <p>It may be old or already used. Sign in and open Your space, then Alerts and email, to turn the weekly email off.</p>
                        <button type="button" className="ds-btn ds-btn-secondary" onClick={onHome}>Go to World of Ideas</button>
                    </>
                ) : (
                    <>
                        <h1>Stop the weekly email?</h1>
                        <p>You'll still get account emails like sign-in links. Alerts in the app don't change.</p>
                        <button type="button" className="ds-btn ds-btn-primary" disabled={state === 'busy'} onClick={stop}>
                            {state === 'busy' ? 'Stopping…' : 'Stop weekly emails'}
                        </button>
                        <button type="button" className="ds-btn ds-btn-ghost" onClick={onHome}>Keep them</button>
                    </>
                )}
            </div>
        </Page>
    );
};

export default UnsubscribePage;
