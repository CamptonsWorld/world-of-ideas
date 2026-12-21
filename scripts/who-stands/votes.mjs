// Reads official roll calls for Who stands for this and makes the file that
// stand_import() loads. Every record waits for a staff check after loading.
//   node scripts/who-stands/votes.mjs <bills.json> <officials.json> > pilot.json
// Sources (public, no key): the Arizona Legislature, the U.S. House Clerk and
// the U.S. Senate. Party is in some of those files and is never read.
//
// bills.json: [{ ...the stand_items fields, votes: [
//   { az: 'HB2928', session: 129 },            both chambers' last recorded vote, and the governor
//   { house: '2025/190', what: 'optional' },   roll call from clerk.house.gov
//   { senate: '119/1/372' } ] }]               roll call from senate.gov
// It stops, and makes no file, when a count or a name does not add up.
import fs from 'node:fs';

export const plain = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const text = (xml, tag) => new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`).exec(xml)?.[1].trim() || '';
const isoDay = (s) => { const d = new Date(`${s} 12:00 UTC`); if (Number.isNaN(+d)) throw new Error(`Cannot read the date "${s}"`); return d.toISOString().slice(0, 10); };
const AZ_SIDE = { Y: 'for', N: 'against', NV: 'absent', E: 'absent', A: 'absent', P: 'absent' };
const sideOf = (v) => (/^(yea|aye|yes)$/i.test(v) ? 'for' : /^(nay|no)$/i.test(v) ? 'against' : /^(not voting|present)/i.test(v) ? 'absent' : null);
export const said = (side, what) => ({ for: 'Voted yes', against: 'Voted no', absent: 'Did not vote yes or no' }[side] + ` on ${what}.`);

const checkCount = (votes, yes, no, where) => {
    const n = (s) => votes.filter((v) => v.side === s).length;
    if (n('for') !== yes || n('against') !== no) throw new Error(`${where}: names add up to ${n('for')}-${n('against')}, the official count is ${yes}-${no}`);
};

// The last recorded floor vote in one chamber, from BillStatusFloorAction rows.
export const lastRollCall = (actions) => actions.filter((a) => a.ReportDate && a.Votes?.length && a.Action !== 'No Action')
    .sort((a, b) => (a.ReportDate < b.ReportDate ? 1 : -1))[0] || null;

export const readAz = (a, where) => {
    const votes = a.Votes.filter((v) => v.Vote !== 'V').map((v) => {
        const side = AZ_SIDE[v.Vote];
        if (!side) throw new Error(`${where}: unknown vote "${v.Vote}"`);
        return { name: v.Legislator.FullName, side };
    });
    checkCount(votes, a.Ayes || 0, a.Nays || 0, where);
    return { on: a.ReportDate.slice(0, 10), votes };
};

export const readHouse = (xml, where) => {
    const all = [...xml.matchAll(/<recorded-vote>([\s\S]*?)<\/recorded-vote>/g)].map(([, r]) => {
        const tag = /<legislator ([^>]*)>/.exec(r)[1];
        const side = sideOf(text(r, 'vote'));
        if (!side) throw new Error(`${where}: unknown vote "${text(r, 'vote')}"`);
        return { bioguide: /name-id="([^"]+)"/.exec(tag)[1], state: /state="([^"]+)"/.exec(tag)[1], side };
    });
    const totals = /<totals-by-vote>([\s\S]*?)<\/totals-by-vote>/.exec(xml)[1];
    checkCount(all, Number(text(totals, 'yea-total')), Number(text(totals, 'nay-total')), where);
    return { on: isoDay(text(xml, 'action-date').replace(/-/g, ' ')), votes: all.filter((v) => v.state === 'AZ') };
};

export const readSenate = (xml, where) => {
    const all = [...xml.matchAll(/<member>([\s\S]*?)<\/member>/g)].map(([, r]) => {
        const side = sideOf(text(r, 'vote_cast'));
        if (!side) throw new Error(`${where}: unknown vote "${text(r, 'vote_cast')}"`);
        return { name: `${text(r, 'first_name')} ${text(r, 'last_name')}`, state: text(r, 'state'), side };
    });
    checkCount(all, Number(text(xml, 'yeas')), Number(text(xml, 'nays')), where);
    return { on: isoDay(text(xml, 'vote_date').split(',').slice(0, 2).join(',')), votes: all.filter((v) => v.state === 'AZ') };
};

// Ties each vote to an official now in office. People who have left are
// skipped; anyone who held the seat that day and is missing stops the run.
export const tie = (officials, body, { on, votes }, where) => {
    const used = new Set();
    const out = [];
    for (const v of votes) {
        const hits = officials.filter((o) => (v.bioguide ? o.bioguide === v.bioguide : o.also.some((n) => plain(n) === plain(v.name))));
        if (hits.length > 1) throw new Error(`${where}: "${v.name}" could be ${hits.map((o) => o.name).join(' or ')}`);
        if (hits[0] && !used.has(hits[0].id)) { used.add(hits[0].id); out.push({ official_id: hits[0].id, side: v.side }); }
    }
    const lost = officials.filter((o) => o.body === body && o.seated <= on && !used.has(o.id));
    if (lost.length) throw new Error(`${where}: no vote found for ${lost.map((o) => o.name).join(', ')}`);
    return out;
};

const get = async (url) => {
    for (let i = 0; ; i += 1) {
        const r = await fetch(url).catch((e) => ({ ok: false, status: e.message }));
        if (r.ok) return r.text();
        if (i === 2 || r.status === 403 || r.status === 404) throw new Error(`${url}: ${r.status}`);
        await new Promise((ok) => { setTimeout(ok, 2000 * (i + 1)); });
    }
};

const recordsOf = async (item, src, officials) => {
    const make = (list, rest) => list.map((x) => ({ item_id: item.id, ...x, ...rest(x) }));
    if (src.az) {
        const api = 'https://apps.azleg.gov/api';
        const bill = JSON.parse(await get(`${api}/Bill/?billNumber=${src.az}&sessionId=${src.session}&legislativeBody=${src.az[0]}`));
        const source_url = `https://apps.azleg.gov/BillStatus/BillOverview/${bill.BillId}?SessionId=${src.session}`;
        const out = [];
        for (const [letter, body, chamber] of [['H', 'state_house', 'House'], ['S', 'state_senate', 'Senate']]) {
            const actions = [];
            for (const h of bill.FloorHeaders.filter((x) => x.LegislativeBody === letter && ['THIRD', 'FINAL'].includes(x.CommitteeShortName))) {
                actions.push(...JSON.parse(await get(`${api}/BillStatusFloorAction?billStatusId=${bill.BillId}&billStatusActionId=${h.BillStatusActionId}&includeVotes=true`)));
            }
            const last = lastRollCall(actions);
            if (!last) continue;
            const where = `${src.az} ${chamber}`;
            const roll = readAz(last, where);
            console.error(`${where} ${roll.on}: ${last.Ayes}-${last.Nays}`);
            out.push(...make(tie(officials, body, roll, where), (x) => ({ kind: 'vote', happened_on: roll.on, what: said(x.side, `the final ${chamber} vote`), source_title: `${src.az}, Arizona ${chamber} final vote (${last.Ayes} to ${last.Nays}), under Floor votes`, source_url })));
        }
        const act = { Signed: ['signed', 'for', 'Signed the bill into law.'], Vetoed: ['vetoed', 'against', 'Vetoed the bill.'] }[bill.GovernorAction];
        const on = bill.GovernorActionDate?.slice(0, 10);
        const gov = act && officials.find((o) => o.body === 'governor' && o.seated <= on);
        if (gov) out.push({ item_id: item.id, official_id: gov.id, kind: act[0], side: act[1], happened_on: on, what: act[2], source_title: `${src.az}, governor's action`, source_url });
        return out;
    }
    if (src.house) {
        const [year, n] = src.house.split('/');
        const roll = readHouse(await get(`https://clerk.house.gov/evs/${year}/roll${n.padStart(3, '0')}.xml`), `House ${src.house}`);
        return make(tie(officials, 'us_house', roll, `House ${src.house}`), (x) => ({ kind: 'vote', happened_on: roll.on, what: said(x.side, src.what || 'final passage in the House'), source_title: `U.S. House roll call ${n}, ${year}`, source_url: `https://clerk.house.gov/Votes/${year}${n}` }));
    }
    const [congress, session, n] = src.senate.split('/');
    const base = `https://www.senate.gov/legislative/LIS/roll_call_votes/vote${congress}${session}/vote_${congress}_${session}_${n.padStart(5, '0')}`;
    const roll = readSenate(await get(`${base}.xml`), `Senate ${src.senate}`);
    return make(tie(officials, 'us_senate', roll, `Senate ${src.senate}`), (x) => ({ kind: 'vote', happened_on: roll.on, what: said(x.side, src.what || 'final passage in the Senate'), source_title: `U.S. Senate roll call ${n}, ${congress}th Congress, session ${session}`, source_url: `${base}.htm` }));
};

if (import.meta.url === `file://${process.argv[1]}`) {
    const [bills, people] = process.argv.slice(2).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
    const officials = people.officials;
    const records = (await Promise.all(bills.map(async (b) => (await Promise.all(b.votes.map((v) => recordsOf(b, v, officials)))).flat()))).flat();
    const keep = ({ also, bioguide, family, seated, ...o }) => o; // eslint-disable-line no-unused-vars
    const items = bills.map(({ votes, ...i }) => i); // eslint-disable-line no-unused-vars
    console.error(`${officials.length} officials, ${items.length} bills, ${records.length} records`);
    console.log(JSON.stringify({ ...people, officials: officials.map(keep), items, records }));
}
