import test from 'node:test';
import assert from 'node:assert/strict';
import { OPEN_MONEY, WATCH_FOR, emailsFor, jobsFor, moneyFor, moneyStatus } from '../src/data/openMoney.js';
import { PROJECTS } from '../src/data/projectGuides.js';

const ids = (p, day) => moneyFor(p, day).map((m) => `${m.id}:${m.status}`);

test('money opens and closes on the funder’s days', () => {
    const m = { opens: '2027-01-06', closes: '2027-02-05' };
    assert.deepEqual(['2027-01-05', '2027-01-06', '2027-02-05', '2027-02-06'].map((d) => moneyStatus(m, d)), ['soon', 'open', 'open', 'closed']);
});

test('open money is on top, soonest to close first, and closed money is gone', () => {
    assert.deepEqual(ids('garden', '2026-12-23').slice(0, 2), ['walmart:open', 'awesome:open']);
    assert.ok(!ids('garden', '2027-01-06').some((x) => x.startsWith('walmart')));
    assert.deepEqual(ids('garden', '2027-01-06').slice(0, 2), ['gromoregood:open', 'fedco:open']);
    assert.ok(!ids('homes', '2027-01-06').some((x) => /fedco|gromoregood/.test(x)));
});

test('every project has five jobs, each with an email ready, and links are https', () => {
    for (const { key } of PROJECTS) {
        const mails = emailsFor(key);
        const jobs = jobsFor(key);
        assert.equal(jobs.length, 5);
        jobs.forEach((j) => { assert.ok(mails.some((m) => m.id === j.email), j.title); assert.doesNotMatch(j.text, /undefined/); });
        mails.forEach((m) => assert.doesNotMatch(m.body, /undefined/));
    }
    [...OPEN_MONEY, ...WATCH_FOR].forEach((m) => assert.match(m.url, /^https:\/\//));
});
