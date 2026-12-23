// A club's project: end hunger and houselessness with a micro-home village, earth
// homes, a food garden or a free grocery store. Leads pick one and tick its steps; everyone sees
// the guide and how far the club has come. (supabase/migrations/20270107200000_campaign_builder.sql)
import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { Button, Card, Empty, go } from '../ui';
import { PROJECTS, getProject } from '../../data/projectGuides.js';
import { getStarter } from '../../causes/starters';
import ProjectGuide from '../../causes/ProjectGuide';
import * as api from '../../causes/causesApi';
import '../../causes/causes.css';

const toCauses = (params, setCurrentPage) => {
    const url = new URL(window.location.href);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    url.searchParams.delete('club');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    go(setCurrentPage, 'causes');
};

export default function ProjectTab({ ctx }) {
    const { club, canLead, run, busy } = ctx;
    const { user, setCurrentPage } = useAppContext();
    const [data, setData] = useState(undefined);
    const [mine, setMine] = useState([]);
    const [picking, setPicking] = useState(false);
    const load = useCallback(() => api.groupProject(club.id).then((d) => setData(d || null)).catch(() => setData(null)), [club.id]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => { if (canLead && user) api.overview().then((o) => setMine(o?.mine || [])).catch(() => {}); }, [canLead, user]);

    if (data === undefined) return <p className="ds-muted">Loading…</p>;
    const pick = async (key) => {
        if (data && data.project !== key && data.done.length && !window.confirm('Changing the project starts its steps again. Change it?')) return;
        const out = await run(() => api.setGroupProject(club.id, key), key ? 'Project saved. Here’s the guide.' : 'Project removed.');
        if (out !== false && out !== undefined) { setPicking(false); load(); }
    };
    if (!data || picking) {
        if (!canLead) return <Empty icon="🏡" title="No project yet">The people leading this club can pick one: micro homes, earth homes, a food garden or a free grocery store.</Empty>;
        return (
            <>
                <h2 className="ds-h2">Pick a project for {club.name}</h2>
                <p className="ds-muted">You get the full guide: every step, what it costs, how to pay for it and the legal side.</p>
                <div className="cb-choices">{PROJECTS.map((p) => (
                    <button key={p.key} type="button" className="cb-choice" aria-pressed={data?.project === p.key} disabled={busy} onClick={() => pick(p.key)}><i aria-hidden="true">{p.emoji}</i><span><b>{p.name}</b><small>{p.size}</small></span></button>
                ))}</div>
                {picking && <Button kind="ghost" onClick={() => setPicking(false)}>Keep {getProject(data.project).name.toLowerCase()}</Button>}
            </>
        );
    }
    const p = getProject(data.project);
    const c = data.campaign;
    const linkable = canLead && !c && !data.waiting ? mine.filter((m) => ['live', 'review'].includes(m.status) && getStarter(m.starter)?.project === p.key) : [];
    const tick = async (id, on) => { const out = await run(() => api.markStage(club.id, id, on)); if (Array.isArray(out)) setData((d) => ({ ...d, done: out })); };
    return (
        <div className="cb-core pg-club">
            <div>
                <h2 className="ds-h2"><span aria-hidden="true">{p.emoji}</span> {p.name}</h2>
                <p>{p.intro}</p>
                {canLead && <button type="button" className="ds-link" onClick={() => setPicking(true)}>Change project</button>}
            </div>
            <Card>
                {c ? (
                    <div className="pg-campaign"><span><b>{c.title}</b><br />{api.fmt(c.totals?.real)} of {api.fmt(c.target)} {c.unit}</span>
                        <Button kind="primary" onClick={() => toCauses({ campaign: c.id }, setCurrentPage)}>Log what you did</Button></div>
                ) : data.waiting ? (
                    <p>Your campaign is connected. It shows here once our team has checked it.</p>
                ) : linkable.length ? (
                    linkable.map((m) => <div key={m.id} className="pg-campaign"><span><b>{m.title}</b><br />{m.status === 'review' ? 'Connect it now. It shows here once it’s live.' : 'Connect it so your group and its count are in one place.'}</span>
                        <Button disabled={busy} onClick={async () => { if (await run(() => api.linkGroupCampaign(club.id, m.id), 'Connected.')) { setMine([]); load(); } }}>Connect</Button></div>)
                ) : (
                    <div className="pg-campaign"><span><b>Get your town moving</b><br />{canLead ? 'Start a campaign: a flyer, words to say, and a count everyone can see.' : 'See the campaign and what other towns are doing.'}</span>
                        <Button kind="primary" onClick={() => toCauses(canLead ? { build: '1', starter: p.key } : { core: p.slug }, setCurrentPage)}>{canLead ? 'Start a campaign' : 'See the campaign'}</Button></div>
                )}
            </Card>
            <ProjectGuide project={p} done={data.done} onTick={tick} canTick={canLead} busy={busy} />
        </div>
    );
}
