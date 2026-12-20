// Small pieces shared by the Open Work screens.
import React from 'react';
import { Chip } from '../redesign/ui';
import { kindInfo, themeInfo } from './api';

// An inline message under a form: tone "go" for done, "warn" for a problem.
export const Msg = ({ tone = 'go', children }) => (children ? <p className="ow-msg" data-tone={tone} role={tone === 'warn' ? 'alert' : 'status'}>{children}</p> : null);

export function KindChip({ kind }) {
    const k = kindInfo(kind);
    return <Chip color={k.color}>{k.label}</Chip>;
}

export function ThemeChip({ theme }) {
    const t = themeInfo(theme);
    if (!t) return null;
    return <Chip color={t.color}>{t.icon} {t.label}</Chip>;
}

// Runs a call, shows its error, and reports success.
export const useRun = () => {
    const [busy, setBusy] = React.useState(false);
    const [msg, setMsg] = React.useState(null);
    const run = React.useCallback(async (fn, done) => {
        setBusy(true); setMsg(null);
        try { const r = await fn(); if (done) setMsg({ tone: 'go', text: done }); return r ?? true; } catch (e) { setMsg({ tone: 'warn', text: e.message }); return false; } finally { setBusy(false); }
    }, []);
    return { busy, msg, setMsg, run };
};
