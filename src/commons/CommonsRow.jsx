// The Commons on Home: the liveliest forum thread, an open poll and the newest
// wiki page, one of each, so Home shows that people talk, vote and write things
// down here without turning into another feed. Real rows only; a corner with
// nothing real yet invites the first one instead.
import React, { useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { useFeatures } from '../features';
import { useI18n } from '../i18n/index.jsx';
import { PAGE_BY_ID } from '../pages';
import { Lead, go } from '../redesign/ui';
import { listPolls } from '../civic/civicApi';
import { isDemo, listThreads, listWikiPages } from './commonsApi';
import useOpenResult, { COMMONS_LINK_EVENT } from '../search/useOpenResult';
import './commons.css';

const real = (rows) => (rows || []).filter((r) => r && !isDemo(r));
const count = (n, one, more) => `${Number(n).toLocaleString()} ${Number(n) === 1 ? one : more}`;
const LOAD = {
    forum: () => listThreads({ sort: 'active' }).then((rows) => real(rows).find((r) => !r.locked)),
    polls: () => listPolls({ tab: 'trending' }).then((rows) => real(rows).find((r) => !r.voted) || real(rows)[0]),
    wiki: () => listWikiPages().then((rows) => real(rows)[0]),
};
const CARDS = [
    { id: 'forum', feature: 'forum', name: 'Talk', invite: 'Ask a question or start the first conversation.', act: 'Start a thread',
        title: (r) => r.title, meta: (r) => (r.comments ? count(r.comments, 'reply', 'replies') : 'Be the first to reply'), open: 'Join in' },
    { id: 'polls', feature: 'polls', name: 'Vote', invite: 'Ask everyone a quick question.', act: 'Ask one',
        title: (r) => r.question, meta: (r) => (r.voters ? count(r.voters, 'person voted', 'people voted') : 'Cast the first vote'), open: 'Vote' },
    { id: 'wiki', feature: 'wiki', name: 'Learn', invite: 'Know how to do something? Write the first page.', act: 'Write a page',
        title: (r) => r.title, meta: (r) => r.summary || 'How to do it, step by step', open: 'Read' },
];

export default function CommonsRow() {
    const { setCurrentPage } = useAppContext();
    const { isOn } = useFeatures();
    const { t } = useI18n();
    const openResult = useOpenResult();
    const [rows, setRows] = useState(null);
    const cards = CARDS.filter((c) => isOn(c.feature));

    useEffect(() => {
        let live = true;
        Promise.all(CARDS.map(({ id }) => LOAD[id]().catch(() => null))).then((r) => { if (live) setRows(Object.fromEntries(CARDS.map((c, i) => [c.id, r[i] || null]))); });
        return () => { live = false; };
    }, []);

    if (cards.length === 0) return null;
    const open = (card, row) => {
        if (!row) { go(setCurrentPage, card.id); return; }
        if (card.id === 'polls') {
            const url = new URL(window.location.href);
            url.searchParams.set('poll', row.id);
            window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
            go(setCurrentPage, 'polls');
            window.dispatchEvent(new Event(COMMONS_LINK_EVENT));
            return;
        }
        openResult({ kind: card.id, id: card.id === 'wiki' ? row.slug : row.id });
    };
    return (
        <section className="hm-part" aria-labelledby="hm-commons">
            <h2 id="hm-commons" className="jf-title">{t('home.commons', null, 'The Commons')}</h2>
            <p className="hm-sub">{t('home.commonsSub', null, 'Talk it over, vote on it, write it down. Open to everyone.')}</p>
            <div className="cm-home">
                {cards.map((card) => {
                    const page = PAGE_BY_ID[card.id];
                    const row = rows?.[card.id];
                    return (
                        <button key={card.id} type="button" className="ds-card cm-home-card" data-tone={page.tone} aria-busy={!rows || undefined} onClick={() => open(card, row)}>
                            <span className="cm-home-kind"><Lead tone={page.tone} icon={page.icon} /> {card.name}</span>
                            <strong dir="auto">{rows ? (row ? card.title(row) : card.invite) : ''}</strong>
                            {row && <span className="cm-home-meta" dir="auto">{card.meta(row)}</span>}
                            <span className="cm-home-act">{rows ? (row ? card.open : card.act) : ''}</span>
                        </button>
                    );
                })}
            </div>
            <div className="jf-more">
                {['top', 'votes'].filter((id) => isOn(PAGE_BY_ID[id].feature)).map((id) => <button key={id} type="button" className="ds-link" onClick={() => go(setCurrentPage, id)}>{t(`nav.${id}`, null, PAGE_BY_ID[id].label)}</button>)}
            </div>
        </section>
    );
}
