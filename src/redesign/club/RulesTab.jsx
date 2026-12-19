// Rules, charter and club settings. In member-run clubs these change by vote.
import React, { useState } from 'react';
import { Pencil, Trash2, Plus } from 'lucide-react';
import { Card, Button, Section, Sheet, Empty } from '../ui';
import * as api from '../../team/teamApi';
import { Field } from './shared';

const RuleSheet = ({ rule, onClose, onSave, busy }) => {
    const [title, setTitle] = useState(rule?.title || '');
    const [body, setBody] = useState(rule?.body || '');
    return (
        <Sheet title={rule ? 'Edit rule' : 'New rule'} onClose={onClose}
            footer={<div className="ds-row" style={{ padding: 'var(--s4)', '--gap': '8px', justifyContent: 'flex-end' }}>
                <Button onClick={onClose}>Cancel</Button>
                <Button kind="primary" disabled={busy || !title.trim()} onClick={() => onSave(title.trim(), body.trim())}>Save</Button>
            </div>}>
            <Field label="Rule" hint="Short, like: Be kind and assume good faith"><input className="ts-input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="What it means (optional)"><textarea className="ts-textarea" value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} /></Field>
        </Sheet>
    );
};

const RulesTab = ({ ctx }) => {
    const { club, rules, canLead, role, run, busy, reload, goTab, isMember } = ctx;
    const memberRun = club.governance === 'member_run';
    const canEdit = canLead && !memberRun;
    const [editing, setEditing] = useState(null); // rule | 'new'
    const [charter, setCharter] = useState(null);
    const [settings, setSettings] = useState(null);

    const saveRule = async (title, body) => {
        const ok = editing === 'new'
            ? await run(() => api.addRule(club.id, title, body, (rules.at(-1)?.position || rules.length) + 1), 'Rule added.')
            : await run(() => api.updateRule(editing.id, { title, body }), 'Rule saved.');
        if (ok) { setEditing(null); await reload(); }
    };
    const saveSettings = async () => {
        const ok = await run(() => api.updateClub(club.id, settings), 'Settings saved.');
        if (ok) { setSettings(null); await reload(); }
    };
    const order = { led: 1, council: 2, member_run: 3 };

    return (
        <div className="ts-layout">
            <div>
                <Section title="Rules" style={{ marginTop: 0 }} action={canEdit && rules.length < 20 ? 'Add a rule' : null} onAction={() => setEditing('new')}>
                    <p className="ds-small" style={{ marginTop: 0 }}>Club rules add to the <button type="button" className="ds-link" onClick={() => window.dispatchEvent(new CustomEvent('woi-shell-open', { detail: 'rules' }))}>site rules</button>; they can never loosen them. Moderators cite a rule whenever they remove something.</p>
                    {rules.length === 0 ? (
                        <Empty icon="📜" title="No club rules yet" action={canEdit ? <Button kind="primary" onClick={() => setEditing('new')}><Plus size={16} /> Add the first rule</Button> : null}>
                            Three or four short rules help moderators be fair.
                        </Empty>
                    ) : (
                        <Card>
                            {rules.map((r, i) => (
                                <div key={r.id} className="ts-rule">
                                    <span className="ts-rule-n">{i + 1}</span>
                                    <div style={{ flex: 1 }}>
                                        <b>{r.title}</b>
                                        {r.body && <div className="ds-small">{r.body}</div>}
                                    </div>
                                    {canEdit && (
                                        <div className="ds-row" style={{ '--gap': '4px' }}>
                                            <button type="button" className="ds-iconbtn" aria-label="Edit rule" onClick={() => setEditing(r)}><Pencil size={15} /></button>
                                            <button type="button" className="ds-iconbtn" aria-label="Delete rule"
                                                onClick={() => window.confirm(`Delete the rule "${r.title}"?`) && run(() => api.deleteRule(r.id), 'Rule deleted.').then(reload)}><Trash2 size={15} /></button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </Card>
                    )}
                    {memberRun && isMember && <p className="ds-small">This club is member-run: rules change by vote. <button type="button" className="ds-link" onClick={() => goTab('votes')}>Propose a change</button></p>}
                </Section>

                <Section title="Charter" action={canEdit && charter === null ? 'Edit' : null} onAction={() => setCharter(club.charter || '')}>
                    {charter === null ? (
                        <Card><p className="ts-prose" style={{ margin: 0 }}>{club.charter || 'No charter yet. A charter says what the club is for and how it works.'}</p></Card>
                    ) : (
                        <div>
                            <textarea className="ts-textarea" style={{ minHeight: 180 }} value={charter} maxLength={20000} onChange={(e) => setCharter(e.target.value)} aria-label="Charter" />
                            <div className="ds-row" style={{ '--gap': '8px', justifyContent: 'flex-end', marginTop: 'var(--s2)' }}>
                                <Button onClick={() => setCharter(null)}>Cancel</Button>
                                <Button kind="primary" disabled={busy} onClick={() => run(() => api.updateClub(club.id, { charter }), 'Charter saved.').then(async (ok) => { if (ok) { setCharter(null); await reload(); } })}>Save charter</Button>
                            </div>
                        </div>
                    )}
                </Section>
            </div>

            <aside>
                <Card>
                    <h3 className="ds-h3" style={{ marginTop: 0 }}>How this club decides</h3>
                    {(settings === null) ? (
                        <>
                            <p className="ds-small"><b>{api.GOVERNANCE[club.governance]?.label}.</b> {api.GOVERNANCE[club.governance]?.says}</p>
                            <ul className="ds-small" style={{ paddingLeft: '1.1em' }}>
                                <li>{api.JOIN_POLICY[club.join_policy]?.label}: {api.JOIN_POLICY[club.join_policy]?.says}</li>
                                <li>Votes last {club.vote_days} days and need {club.quorum_pct}% turnout (at least 3 voters).</li>
                                <li>Members can vote after {club.min_member_days} days in the club.</li>
                                <li>One member, one vote. Votes can't be bought.</li>
                            </ul>
                            {canEdit && <Button size="sm" onClick={() => setSettings({ governance: club.governance, join_policy: club.join_policy, vote_days: club.vote_days, quorum_pct: club.quorum_pct, min_member_days: club.min_member_days })}>Change settings</Button>}
                            {memberRun && isMember && <Button size="sm" onClick={() => goTab('votes')}>Propose a change</Button>}
                        </>
                    ) : (
                        <>
                            <Field label="Who decides">
                                <div className="ts-options">
                                    {Object.entries(api.GOVERNANCE).map(([id, g]) => {
                                        const back = order[id] < order[club.governance];
                                        return (
                                            <button key={id} type="button" className="ts-option" aria-pressed={settings.governance === id}
                                                disabled={back || (id !== club.governance && role !== 'leader')}
                                                onClick={() => setSettings((s) => ({ ...s, governance: id }))}>
                                                {g.label}<small>{back ? 'Needs a members\u2019 vote to go back.' : g.says}</small>
                                            </button>
                                        );
                                    })}
                                </div>
                            </Field>
                            {settings.governance === 'member_run' && club.governance !== 'member_run' && (
                                <p className="ds-small"><b>Heads up:</b> once member-run, you can't change rules, roles or settings without a vote, and you'd need a vote to undo this.</p>
                            )}
                            <Field label="Joining">
                                <select className="ts-select" value={settings.join_policy} onChange={(e) => setSettings((s) => ({ ...s, join_policy: e.target.value }))}>
                                    {Object.entries(api.JOIN_POLICY).map(([id, j]) => <option key={id} value={id}>{j.label}</option>)}
                                </select>
                            </Field>
                            <Field label="Days a vote lasts"><input className="ts-input" type="number" min={1} max={14} value={settings.vote_days} onChange={(e) => setSettings((s) => ({ ...s, vote_days: Number(e.target.value) }))} /></Field>
                            <Field label="Quorum %"><input className="ts-input" type="number" min={1} max={100} value={settings.quorum_pct} onChange={(e) => setSettings((s) => ({ ...s, quorum_pct: Number(e.target.value) }))} /></Field>
                            <Field label="Days in the club before voting"><input className="ts-input" type="number" min={0} max={90} value={settings.min_member_days} onChange={(e) => setSettings((s) => ({ ...s, min_member_days: Number(e.target.value) }))} /></Field>
                            <div className="ds-row" style={{ '--gap': '8px', justifyContent: 'flex-end' }}>
                                <Button onClick={() => setSettings(null)}>Cancel</Button>
                                <Button kind="primary" disabled={busy} onClick={saveSettings}>Save</Button>
                            </div>
                        </>
                    )}
                </Card>
            </aside>
            {editing && <RuleSheet rule={editing === 'new' ? null : editing} busy={busy} onClose={() => setEditing(null)} onSave={saveRule} />}
        </div>
    );
};

export default RulesTab;
