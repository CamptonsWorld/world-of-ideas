// "Alerts and email": install the phone app, turn alerts on for this device,
// pick what to be alerted about and quiet hours, and the weekly email.
// Each part shows only while its switch (phone_app, email_digest) is on.
import React, { useCallback, useEffect, useState } from 'react';
import { Smartphone, Mail, Moon, Share, PlusSquare, Check, Trash2 } from 'lucide-react';
import { Sheet } from '../redesign/ui';
import { useFeatures } from '../features';
import {
    pushSupport, currentSubscription, turnOnPush, turnOffPush, getPrefs, setPrefs, getDevices, removeDevice,
    browserTimeZone, registerServiceWorker,
} from './push';
import { canPromptInstall, promptInstall, onInstallChange, justInstalled } from './install';
import './notify.css';

export const ALERT_KINDS = [
    { id: 'replies', label: 'Replies and comments', hint: 'On your ideas, posts and chats' },
    { id: 'messages', label: 'Direct messages', hint: 'Who wrote, never what they wrote' },
    { id: 'follows', label: 'Follows and connections', hint: 'New followers and connection requests' },
    { id: 'clubs', label: 'Clubs and events', hint: 'Club votes, join requests, event changes' },
    { id: 'work', label: 'Tasks, roles and missions', hint: 'Claims, reviews, approvals, badges' },
    { id: 'safety', label: 'Safety and your account', hint: 'Reports, holds and appeals' },
    { id: 'other', label: 'Everything else', hint: 'Points and other updates' },
];

const QUIET = [
    { id: 'off', label: 'Off', start: null, end: null },
    { id: '22-7', label: '10 PM to 7 AM', start: 22, end: 7 },
    { id: '21-8', label: '9 PM to 8 AM', start: 21, end: 8 },
    { id: '23-9', label: '11 PM to 9 AM', start: 23, end: 9 },
];
const quietId = (p) => QUIET.find((q) => q.start === (p?.quiet_start ?? null) && q.end === (p?.quiet_end ?? null))?.id || 'custom';

export const Toggle = ({ on, onChange, label, disabled }) => (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled}
        className={`woi-switch${on ? ' is-on' : ''}`} onClick={() => onChange(!on)}>
        <span className="woi-switch-knob" />
    </button>
);

const InstallCard = ({ support }) => {
    const [, force] = useState(0);
    useEffect(() => onInstallChange(() => force((n) => n + 1)), []);
    if (support.standalone || justInstalled()) {
        return <p className="woi-notify-ok"><Check size={16} /> Installed. You're using the app.</p>;
    }
    if (canPromptInstall()) {
        return (
            <button type="button" className="ds-btn ds-btn-primary is-block" onClick={() => promptInstall()}>
                <PlusSquare size={16} /> Install the app
            </button>
        );
    }
    if (support.ios) {
        return (
            <ol className="woi-notify-steps">
                <li>Open this page in <b>Safari</b>.</li>
                <li>Tap <Share size={15} aria-label="Share" /> <b>Share</b>, then <b>Add to Home Screen</b>.</li>
                <li>Open World of Ideas from your home screen and turn alerts on there.</li>
            </ol>
        );
    }
    return (
        <p className="ds-muted woi-notify-small">
            In your browser's menu, choose <b>Install app</b> or <b>Add to Home screen</b>. It opens like an app, without the browser bars.
        </p>
    );
};

const NotifySettings = ({ onClose }) => {
    const { isOn } = useFeatures();
    const phone = isOn('phone_app');
    const email = isOn('email_digest');
    const [prefs, setPrefsState] = useState(null);
    const [devices, setDevices] = useState([]);
    const [here, setHere] = useState(false); // alerts on for this device
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const support = pushSupport();

    const load = useCallback(async () => {
        try {
            const [p, d, sub] = await Promise.all([getPrefs(), phone ? getDevices() : [], phone ? currentSubscription() : null]);
            setPrefsState(p);
            setDevices(Array.isArray(d) ? d : []);
            setHere(!!sub && Notification.permission === 'granted');
        } catch (e) {
            setMessage(e.message);
        }
    }, [phone]);
    useEffect(() => { void load(); }, [load]);
    useEffect(() => { if (phone) void registerServiceWorker(); }, [phone]);

    const save = async (changes) => {
        setMessage('');
        const before = prefs;
        setPrefsState((p) => ({ ...p, ...changes }));
        try {
            setPrefsState(await setPrefs(changes));
        } catch (e) {
            setPrefsState(before);
            setMessage(e.message);
        }
    };

    const toggleHere = async (on) => {
        setBusy(true);
        setMessage('');
        try {
            if (on) {
                await turnOnPush();
                if (prefs && prefs.time_zone !== browserTimeZone()) await setPrefs({ time_zone: browserTimeZone() }).catch(() => {});
                setMessage('Alerts are on for this device.');
            } else {
                await turnOffPush();
            }
        } catch (e) {
            setMessage(e.message);
        } finally {
            setBusy(false);
            void load();
        }
    };

    const kinds = new Set(prefs?.push_kinds || []);
    const flipKind = (id) => {
        const next = new Set(kinds);
        if (next.has(id)) next.delete(id); else next.add(id);
        void save({ push_kinds: [...next] });
    };
    const pickQuiet = (id) => {
        const q = QUIET.find((x) => x.id === id);
        if (q) void save({ quiet_start: q.start, quiet_end: q.end, time_zone: browserTimeZone() });
    };

    return (
        <Sheet title="Alerts and email" onClose={onClose}>
            <div className="woi-notify">
                {!phone && !email && (
                    <p className="ds-muted">Alerts and the weekly email are opening soon.</p>
                )}
                {message && <p className="woi-notify-msg" role="status">{message}</p>}

                {phone && (
                    <section className="woi-notify-card" data-tone="people">
                        <h3><Smartphone size={18} /> The phone app</h3>
                        <p className="ds-muted woi-notify-small">Put World of Ideas on your home screen. No app store, nothing to update.</p>
                        <InstallCard support={support} />

                        <div className="woi-notify-row">
                            <div>
                                <div className="woi-notify-label">Alerts on this device</div>
                                <div className="ds-muted woi-notify-small">
                                    {!support.supported ? 'This browser can’t show alerts.'
                                        : support.needsInstall ? 'On iPhone and iPad, alerts work once the app is on your home screen.'
                                        : support.permission === 'denied' ? 'Blocked in your browser’s site settings.'
                                        : here ? 'On. We’ll buzz you when something needs you.' : 'Off'}
                                </div>
                            </div>
                            <Toggle label="Alerts on this device" on={here} disabled={busy || !support.supported || support.needsInstall}
                                onChange={toggleHere} />
                        </div>

                        {prefs && (
                            <>
                                <div className="woi-notify-row">
                                    <div>
                                        <div className="woi-notify-label">Alerts on all my devices</div>
                                        <div className="ds-muted woi-notify-small">A quick way to pause everything.</div>
                                    </div>
                                    <Toggle label="Alerts on all my devices" on={prefs.push_on} onChange={(v) => save({ push_on: v })} />
                                </div>
                                <fieldset className="woi-notify-kinds" disabled={!prefs.push_on}>
                                    <legend className="woi-notify-label">Alert me about</legend>
                                    {ALERT_KINDS.map((k) => (
                                        <label key={k.id} className="woi-notify-kind">
                                            <input type="checkbox" checked={kinds.has(k.id)} onChange={() => flipKind(k.id)} />
                                            <span><b>{k.label}</b><span className="ds-muted">{k.hint}</span></span>
                                        </label>
                                    ))}
                                </fieldset>
                                <label className="woi-notify-row">
                                    <div>
                                        <div className="woi-notify-label"><Moon size={15} /> Quiet hours</div>
                                        <div className="ds-muted woi-notify-small">Alerts wait until quiet hours end. Your time zone: {prefs.time_zone}</div>
                                    </div>
                                    <select className="woi-notify-select" value={quietId(prefs)} onChange={(e) => pickQuiet(e.target.value)} disabled={!prefs.push_on}>
                                        {QUIET.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
                                        {quietId(prefs) === 'custom' && <option value="custom">{`${prefs.quiet_start}:00 to ${prefs.quiet_end}:00`}</option>}
                                    </select>
                                </label>
                                {devices.length > 0 && (
                                    <div className="woi-notify-devices">
                                        <div className="woi-notify-label">Devices with alerts</div>
                                        {devices.map((d) => (
                                            <div key={d.id} className="woi-notify-device">
                                                <span>{d.label || 'A device'}<span className="ds-muted"> · added {new Date(d.created_at).toLocaleDateString()}</span></span>
                                                <button type="button" className="ds-iconbtn" aria-label={`Remove ${d.label || 'device'}`}
                                                    onClick={async () => { await removeDevice(d.id).catch((e) => setMessage(e.message)); void load(); }}>
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </>
                        )}
                    </section>
                )}

                {email && prefs && (
                    <section className="woi-notify-card" data-tone="you">
                        <h3><Mail size={18} /> Weekly email</h3>
                        <div className="woi-notify-row">
                            <div>
                                <div className="woi-notify-label">Weekly digest</div>
                                <div className="ds-muted woi-notify-small">
                                    Once a week: sparks and comments on your ideas, new followers, club news and a few tasks that need you.
                                    Skipped on quiet weeks.{prefs.last_digest_at ? ` Last one: ${new Date(prefs.last_digest_at).toLocaleDateString()}.` : ''}
                                </div>
                            </div>
                            <Toggle label="Weekly digest" on={prefs.digest_weekly} onChange={(v) => save({ digest_weekly: v })} />
                        </div>
                    </section>
                )}
            </div>
        </Sheet>
    );
};

export default NotifySettings;
