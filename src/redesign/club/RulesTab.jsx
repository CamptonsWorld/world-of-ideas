// Governance: how the club decides, its charter and rules, its type and who
// can post, the roles, and a log anyone can check. In member-run clubs these
// change by vote.
import React, { useState } from 'react';
import { Pencil, Trash2, Plus, History } from 'lucide-react';
import { Card, Button, Section, Empty } from '../ui';
import * as api from '../../team/teamApi';
import { Field, Sheet } from './shared';
import LogCheck from './LogCheck';

// What each role can do (enforced in the database).
const ROLE_POWERS = [
    ['leader', 'Leader', 'Everything a co-lead can, plus making co-leads and handing over. Elected by vote in member-run clubs.'],
    ['co_lead', 'Co-lead', 'Edits settings, rules and channels, pins links, approves join requests.'],
    ['moderator', 'Moderator', 'Removes posts that break a rule, mutes for up to 7 days, pins and locks threads.'],
    ['member', 'Member', 'Posts, proposes and votes (after the waiting days).'],
];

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
    const { club, rules, canLead, role, run, busy, reload, goTab, isMember, members, toast, spaces = true } = ctx;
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
        const patch = { ...settings, place: String(settings.place || '').trim() || null };
        const ok = await run(() => api.updateClub(club.id, patch), 'Settings saved.');
        if (ok) { setSettings(null); await reload(); }
    };
    const order = { led: 1, council: 2, member_run: 3 };

    const kindLocked = club.kind === 'idea_team' || club.kind === 'official';
    const roleCount = (r) => members.filter((m) => m.role === r).length;

    return (
        <div className="ts-layout">
            <div>
                <Card quiet style={{ marginBottom: 'var(--s4)' }}>
                    <b>How {club.name} runs itself.</b> Who decides, the charter, the rules and the roles are all here and public.
                    {' '}Every change lands in a log anyone can check{spaces ? <>, and members can change things by vote on the <button type="button" className="ds-link" onClick={() => goTab('votes')}>Votes</button> tab</> : null}.
                </Card>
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
                                <li>{api.CLUB_KINDS[club.kind]?.label || 'Cause'} club{club.place ? ` in ${club.place}` : ''}.</li>
                                <li>{api.POSTING[club.posting]?.label}: {api.POSTING[club.posting]?.says}</li>
                                <li>{api.JOIN_POLICY[club.join_policy]?.label}: {api.JOIN_POLICY[club.join_policy]?.says}</li>
                                <li>Votes last {club.vote_days} days and need {club.quorum_pct}% turnout (at least 3 voters).</li>
                                <li>Members can vote after {club.min_member_days} days in the club.</li>
                                <li>One member, one vote. Votes can't be bought.</li>
                            </ul>
                            {canEdit && <Button size="sm" onClick={() => setSettings({ governance: club.governance, join_policy: club.join_policy, vote_days: club.vote_days, quorum_pct: club.quorum_pct, min_member_days: club.min_member_days, posting: club.posting, kind: club.kind, place: club.place || '' })}>Change settings</Button>}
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
                            <Field label="Who can post">
                                <select className="ts-select" value={settings.posting} onChange={(e) => setSettings((s) => ({ ...s, posting: e.target.value }))}>
                                    {Object.entries(api.POSTING).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
                                </select>
                                <em className="ts-hint" style={{ fontStyle: 'normal' }}>{api.POSTING[settings.posting]?.says}</em>
                            </Field>
                            {!kindLocked && (
                                <Field label="Type">
                                    <select className="ts-select" value={settings.kind} onChange={(e) => setSettings((s) => ({ ...s, kind: e.target.value }))}>
                                        {['cause', 'local', 'org'].map((id) => <option key={id} value={id}>{api.CLUB_KINDS[id].label}</option>)}
                                    </select>
                                </Field>
                            )}
                            {(settings.kind === 'local' || settings.place) && (
                                <Field label="Where" hint="Town, city or neighbourhood">
                                    <input className="ts-input" value={settings.place} maxLength={80} onChange={(e) => setSettings((s) => ({ ...s, place: e.target.value }))} />
                                </Field>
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
                <Card style={{ marginTop: 'var(--s4)' }}>
                    <h3 className="ds-h3" style={{ marginTop: 0 }}>Roles</h3>
                    <div className="ds-stack" style={{ '--gap': '8px' }}>
                        {ROLE_POWERS.map(([id, label, can]) => (
                            <div key={id} className="ds-small"><b>{label}{id !== 'leader' ? ` (${roleCount(id)})` : ''}:</b> {can}</div>
                        ))}
                    </div>
                    <button type="button" className="ds-link ds-small" style={{ marginTop: 8 }} onClick={() => goTab('members')}>See who has which role</button>
                </Card>
                <Card style={{ marginTop: 'var(--s4)' }}>
                    <h3 className="ds-h3" style={{ marginTop: 0 }}><History size={16} style={{ verticalAlign: '-2px' }} /> Governance log</h3>
                    <LogCheck club={club} toast={toast} />
                    {spaces && <p className="ds-small" style={{ marginBottom: 0 }}>The full log is on the Votes tab, under Log.</p>}
                </Card>
            </aside>
            {editing && <RuleSheet rule={editing === 'new' ? null : editing} busy={busy} onClose={() => setEditing(null)} onSave={saveRule} />}
        </div>
    );
};

export default RulesTab;
