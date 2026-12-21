// Makes the list of officials for Who stands for this from a copy of
// github.com/openstates/people (public domain, CC0).
//   node scripts/who-stands/officials.mjs <people folder> <date in office> > officials.json
// It never reads party, birth date, gender, social accounts or home details.
// Keep the output in the private staff repo and load it with stand_import().
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const AZ = 'ocd-jurisdiction/country:us/state:az/government';
const US = 'ocd-jurisdiction/country:us/government';
const DAY = 86400e3;
const iso = (d) => (d instanceof Date ? d.toISOString() : String(d || '')).slice(0, 10);
const slug = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// One role -> the office we show, or null when it is not in the pilot.
export const officeOf = (role) => {
    if (role.jurisdiction === AZ) {
        const base = { jurisdiction: 'Arizona', district: role.district ? String(role.district) : null };
        if (role.type === 'lower') return { ...base, office: 'State representative', body: 'state_house' };
        if (role.type === 'upper') return { ...base, office: 'State senator', body: 'state_senate' };
        if (role.type === 'governor') return { ...base, office: 'Governor', body: 'governor' };
    }
    if (role.jurisdiction === US) {
        const cd = /^AZ-(\d+)$/.exec(role.district || '');
        if (role.type === 'lower' && cd) return { jurisdiction: 'Arizona', district: cd[1], office: 'U.S. representative', body: 'us_house' };
        if (role.type === 'upper' && role.district === 'Arizona') return { jurisdiction: 'Arizona', district: null, office: 'U.S. senator', body: 'us_senate' };
    }
    return null;
};

const contactOf = (person, body) => {
    const links = (person.links || []).map((l) => l.url).filter((u) => /^https:/.test(u));
    if (body.startsWith('state')) {
        // The member page for the newest legislature. One link for each session is listed.
        const n = (u) => Number(/session=(\d+)/.exec(u)?.[1] || 0);
        return links.filter((u) => /azleg\.gov/.test(u)).sort((a, b) => n(b) - n(a))[0] || null;
    }
    return links.find((u) => /\.gov/.test(u)) || null;
};

export const officialOf = (person, on, file) => {
    const roles = (person.roles || []).map((r) => ({ ...r, start: iso(r.start_date), end: iso(r.end_date) }));
    const now = roles.find((r) => officeOf(r) && r.start && r.start <= on && (!r.end || r.end >= on));
    if (!now) return null;
    // Walk back through back-to-back terms in the same office.
    let since = now.start;
    let known = true; // false when an earlier term has no start date: then we do not say "since"
    for (const r of roles.filter((x) => x.type === now.type && x.jurisdiction === now.jurisdiction && x.end).sort((a, b) => (a.end < b.end ? 1 : -1))) {
        if (Date.parse(since) - Date.parse(r.end) > 14 * DAY || r.end > since && r.start >= since) continue;
        if (!r.start) { known = false; break; }
        since = r.start;
    }
    const office = officeOf(now);
    return {
        id: `az-${slug(person.name)}`, name: person.name, ...office, since: known ? since : null, until: now.end || null,
        contact_url: contactOf(person, office.body), source_url: `https://github.com/openstates/people/blob/main/${file}`,
        // Not stored: the vote script uses these to tie a roll call to a person.
        seated: since,
        bioguide: (person.other_identifiers || []).find((x) => x.scheme === 'bioguide')?.identifier,
        also: [...new Set([person.name, ...(person.other_names || []).map((o) => o.name)])],
        family: person.family_name,
    };
};

export const checkSeats = (list) => {
    const n = (body) => list.filter((o) => o.body === body).length;
    const want = { state_house: 60, state_senate: 30, governor: 1, us_house: 9, us_senate: 2 };
    const seats = {};
    list.forEach((o) => { const k = `${o.body} ${o.district || ''}`; seats[k] = (seats[k] || 0) + 1; });
    const bad = [
        ...Object.entries(want).filter(([b, k]) => n(b) !== k).map(([b, k]) => `${b}: ${n(b)} of ${k}`),
        ...Object.entries(seats).filter(([k, v]) => v > (/^(state_house|us_senate)/.test(k) ? 2 : 1)).map(([k, v]) => `${k}: ${v} people`),
    ];
    const ids = list.map((o) => o.id);
    ids.filter((x, i) => ids.indexOf(x) !== i).forEach((x) => bad.push(`two people share the id ${x}`));
    return bad;
};

if (import.meta.url === `file://${process.argv[1]}`) {
    const [root, on = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
    if (!root) { console.error('Usage: officials.mjs <people folder> <date>'); process.exit(1); }
    const list = [];
    for (const dir of ['data/az/legislature', 'data/az/executive', 'data/us/legislature']) {
        for (const f of fs.readdirSync(path.join(root, dir)).filter((x) => x.endsWith('.yml')).sort()) {
            const o = officialOf(yaml.load(fs.readFileSync(path.join(root, dir, f), 'utf8')), on, `${dir}/${encodeURIComponent(f)}`);
            if (o) list.push(o);
        }
    }
    const bad = checkSeats(list);
    // An empty seat is normal between appointments; two people in one seat is not.
    if (bad.length) console.error(`Check these seats before loading:\n  ${bad.join('\n  ')}`);
    console.log(JSON.stringify({ officials_as_of: on, officials: list }, null, 1));
}
