import test from 'node:test';
import assert from 'node:assert/strict';
import { officialOf, checkSeats } from './officials.mjs';
import { lastRollCall, readAz, readHouse, readSenate, tie } from './votes.mjs';

const az = 'ocd-jurisdiction/country:us/state:az/government';
const person = {
    name: 'Ána Cole', family_name: 'Cole', gender: 'x', party: [{ name: 'Example Party' }], other_names: [{ name: 'Ana Cole' }],
    links: [{ url: 'https://www.azleg.gov/m/?session=127&x=1' }, { url: 'https://www.azleg.gov/m/?session=129&x=2' }, { url: 'https://ana.example.com' }],
    roles: [
        { type: 'upper', jurisdiction: az, district: '9', start_date: '2027-01-11' },
        { type: 'lower', jurisdiction: az, district: '9', start_date: '2023-01-09', end_date: '2027-01-11' },
        { type: 'lower', jurisdiction: az, district: '4', start_date: '2021-01-11', end_date: '2023-01-09' },
        { type: 'lower', jurisdiction: az, district: '4', start_date: '2011-01-11', end_date: '2013-01-09' },
    ],
};
const ana = officialOf(person, '2026-12-21', 'f.yml');

test('officials: the seat held that day, no party, newest state page', () => {
    assert.equal(ana.body, 'state_house');
    assert.equal(ana.since, '2021-01-11');
    assert.equal(ana.contact_url, 'https://www.azleg.gov/m/?session=129&x=2');
    assert.doesNotMatch(JSON.stringify(ana), /party|gender/i);
    const gap = officialOf({ ...person, roles: person.roles.map((r) => (r.end_date === '2023-01-09' ? { ...r, start_date: undefined } : r)) }, '2026-12-21', 'f.yml');
    assert.deepEqual([gap.since, gap.seated], [null, '2023-01-09']);
    assert.equal(officialOf(person, '2027-01-12', 'f.yml').body, 'state_senate');
    assert.equal(officialOf(person, '2015-01-01', 'f.yml'), null);
    assert.ok(checkSeats([ana]).some((x) => /state_house: 1 of 60/.test(x)));
});
const v = (Vote, FullName) => ({ Vote, Legislator: { FullName, Party: 'X' } });
test('Arizona: the last vote with names wins, and counts must add up', () => {
    const a = { Action: 'Passed', ReportDate: '2026-02-01T10:00:00', Ayes: 1, Nays: 0, Votes: [v('Y', 'Ana Cole')] };
    const b = { ...a, ReportDate: '2026-03-01T10:00:00', Ayes: 0, Nays: 1, Votes: [v('N', 'Ana Cole'), v('V', 'Empty Seat')] };
    const empty = { ...a, ReportDate: '2026-04-01T10:00:00', Votes: [] };
    assert.equal(lastRollCall([a, b, empty]), b);
    assert.deepEqual(readAz(b, 't'), { on: '2026-03-01', votes: [{ name: 'Ana Cole', side: 'against' }] });
    assert.throws(() => readAz({ ...b, Nays: 2 }, 't'), /official count/);
    assert.throws(() => readAz({ ...b, Votes: [v('?', 'Ana Cole')] }, 't'), /unknown vote/);
});
test('names tie to people, accents aside, and a missing member stops the run', () => {
    assert.deepEqual(tie([ana], 'state_house', { on: '2026-03-01', votes: [{ name: 'Ana Cole', side: 'for' }, { name: 'Left Office', side: 'for' }] }, 't'), [{ official_id: 'az-ana-cole', side: 'for' }]);
    assert.throws(() => tie([ana], 'state_house', { on: '2026-03-01', votes: [] }, 't'), /no vote found for/);
    assert.throws(() => tie([ana, { ...ana, id: 'b' }], 'state_house', { on: '2026-03-01', votes: [{ name: 'Ana Cole', side: 'for' }] }, 't'), /could be/);
    assert.deepEqual(tie([ana], 'state_house', { on: '2020-01-01', votes: [] }, 't'), []);
});
test('Congress: Arizona only, checked against the official count', () => {
    const h = (id, st, x) => `<recorded-vote><legislator name-id="${id}" party="X" state="${st}">N</legislator><vote>${x}</vote></recorded-vote>`;
    const house = `<action-date>3-Jul-2025</action-date><totals-by-vote><yea-total>2</yea-total><nay-total>0</nay-total></totals-by-vote>${h('A1', 'AZ', 'Aye')}${h('B1', 'TX', 'Yea')}${h('A2', 'AZ', 'Not Voting')}`;
    assert.deepEqual(readHouse(house, 't'), { on: '2025-07-03', votes: [{ bioguide: 'A1', state: 'AZ', side: 'for' }, { bioguide: 'A2', state: 'AZ', side: 'absent' }] });
    const s = '<vote_date>July 1, 2025,  11:56 AM</vote_date><count><yeas>0</yeas><nays>1</nays></count><member><last_name>Cole</last_name><first_name>Ana</first_name><party>X</party><state>AZ</state><vote_cast>Nay</vote_cast></member>';
    assert.deepEqual(readSenate(s, 't'), { on: '2025-07-01', votes: [{ name: 'Ana Cole', state: 'AZ', side: 'against' }] });
});
