import React, { useCallback, useEffect, useState } from 'react';
import { CATEGORY_LABELS, categoryLabel, fetchSafetyRules, saveSafetyRule, testSafetyText } from '@/safety/safetyApi';

const ACTIONS = {
    flag: 'Flag for review (stays visible)',
    hold: 'Hold (hidden until a moderator decides)',
    support: 'Send the author support resources',
};

const BLANK = { id: null, category: 'spam', label: '', pattern: '', action: 'flag', applies_to: null, new_accounts_only: false, enabled: true };

// Staff: the automatic checks. Moderators can test text; only admins edit.
const SafetyRulesPanel = ({ isAdmin }) => {
    const [rules, setRules] = useState([]);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState(null);
    const [sample, setSample] = useState('');
    const [hits, setHits] = useState(null);

    const load = useCallback(async () => {
        const res = await fetchSafetyRules();
        setRules(res.rules);
        setError(res.success ? '' : res.reason);
    }, []);
    useEffect(() => { void load(); }, [load]);

    const runTest = async (e) => {
        e.preventDefault();
        const res = await testSafetyText(sample);
        setHits(res.success ? res.hits : []);
        if (!res.success) setError(res.reason);
    };

    const toggle = async (rule) => {
        const res = await saveSafetyRule({ ...rule, enabled: !rule.enabled });
        if (!res.success) { setError(res.reason); return; }
        void load();
    };

    return (
        <div style={{ display: 'grid', gap: '1rem' }}>
            <form onSubmit={runTest} style={{ padding: '1rem', border: '1px solid var(--color-border)', borderRadius: '12px', background: 'var(--bg-card)' }}>
                <label htmlFor="woi-rule-test" style={{ fontWeight: 700 }}>Test some text against the checks</label>
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                    <input id="woi-rule-test" value={sample} onChange={(e) => setSample(e.target.value)} placeholder="Paste a comment…" style={{ ...input, flex: 1 }} />
                    <button type="submit" style={chip(true)}>Test</button>
                </div>
                {hits && (
                    <div style={{ marginTop: '0.5rem', fontSize: '0.9rem' }}>
                        {hits.length === 0 ? 'No check matches this text.' : hits.map((h, i) => <div key={i}>{categoryLabel(h.category)}: {h.label} → {h.action}</div>)}
                    </div>
                )}
            </form>

            <div style={{ fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>
                Keep checks narrow: match the harmful act ("send me your seed phrase"), not the topic ("seed phrase"), so people can still warn each other.
                Patterns are case-insensitive Postgres regular expressions; \m and \M mark word edges.
            </div>
            {error && <div role="alert" style={{ color: '#d63031' }}>{error}</div>}
            {isAdmin && !editing && <div><button onClick={() => setEditing(BLANK)} style={chip(true)}>+ New check</button></div>}
            {editing && <RuleEditor rule={editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />}

            {rules.map((r) => (
                <div key={r.id} style={{ padding: '0.8rem 1rem', border: '1px solid var(--color-border)', borderRadius: '12px', background: 'var(--bg-card)', opacity: r.enabled ? 1 : 0.55 }}>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'baseline', flexWrap: 'wrap' }}>
                        <b>{r.label}</b>
                        <span style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>{categoryLabel(r.category)} · {r.action}{r.new_accounts_only ? ' · new accounts only' : ''}{r.applies_to?.length ? ` · ${r.applies_to.join(', ')}` : ''}</span>
                        {isAdmin && (
                            <span style={{ marginLeft: 'auto', display: 'flex', gap: '0.4rem' }}>
                                <button onClick={() => setEditing(r)} style={chip(false)}>Edit</button>
                                <button onClick={() => void toggle(r)} style={chip(false)}>{r.enabled ? 'Turn off' : 'Turn on'}</button>
                            </span>
                        )}
                    </div>
                    <code style={{ display: 'block', marginTop: '0.4rem', fontSize: '0.75rem', wordBreak: 'break-all', color: 'var(--color-text-muted)' }}>{r.pattern}</code>
                </div>
            ))}
        </div>
    );
};

const RuleEditor = ({ rule, onCancel, onSaved }) => {
    const [r, setR] = useState(rule);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const set = (k) => (e) => setR((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
    const save = async (e) => {
        e.preventDefault();
        setBusy(true);
        const res = await saveSafetyRule(r);
        setBusy(false);
        if (!res.success) { setError(res.reason); return; }
        onSaved();
    };
    return (
        <form onSubmit={save} style={{ padding: '1rem', border: '2px solid var(--color-primary)', borderRadius: '12px', background: 'var(--bg-card)', display: 'grid', gap: '0.5rem' }}>
            <b>{r.id ? 'Edit check' : 'New check'}</b>
            <input value={r.label} onChange={set('label')} placeholder="Name, e.g. Fake prize message" required style={input} />
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <select value={r.category} onChange={set('category')} style={input}>
                    {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <select value={r.action} onChange={set('action')} style={input}>
                    {Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.88rem' }}>
                    <input type="checkbox" checked={r.new_accounts_only} onChange={set('new_accounts_only')} /> Only accounts under a day old
                </label>
            </div>
            <textarea value={r.pattern} onChange={set('pattern')} placeholder="\mclaim\s+your\s+prize\M" required rows={3} style={{ ...input, fontFamily: 'monospace' }} />
            {error && <div role="alert" style={{ color: '#d63031' }}>{error}</div>}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="submit" disabled={busy} style={chip(true)}>{busy ? 'Saving…' : 'Save'}</button>
                <button type="button" onClick={onCancel} style={chip(false)}>Cancel</button>
            </div>
        </form>
    );
};

const input = { padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid var(--color-border)', background: 'var(--bg-panel)', color: 'var(--color-text-main)', fontSize: '0.88rem' };
const chip = (primary) => ({
    padding: '0.35rem 0.85rem', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, fontSize: '0.82rem',
    border: primary ? 'none' : '1px solid var(--color-border)',
    background: primary ? 'var(--color-primary)' : 'transparent',
    color: primary ? '#fff' : 'var(--color-text-main)',
});

export default SafetyRulesPanel;
