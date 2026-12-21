// Who stands for this: closed to members, and what staff see in the pilot.
import { test, expect } from '@playwright/test';
import { stubSite } from './stub.mjs';

const off = (id, name, office, body, district = null) => ({ id, name, office, body, district, jurisdiction: 'Arizona', since: '2023-01-09', contact_url: 'https://example.gov/contact' });
const rec = (id, official_id, side, what) => ({ id, item_id: 'ex-1', official_id, kind: 'vote', side, happened_on: '2026-04-16', what, context: null, source_title: 'House roll call', source_url: 'https://example.gov/vote', checked_at: '2026-12-01' });
const BOARD = {
    pause: null, replies: [], fixes: [],
    items: [
        { id: 'ex-1', kind: 'bill', tag: 'EX 1', title: 'Right to repair farm tools', summary: 'Makers must sell parts and manuals.', topic: 'policy', stage: 'Passed the House', basis: 'Final votes on EX 1.', bodies: ['state_house', 'state_senate', 'governor'], source_url: 'https://example.gov/ex1' },
        { id: 'ex-2', kind: 'bill', tag: 'EX 2', title: 'Shade at bus stops', summary: 'Cities plan shade for the hottest stops.', topic: 'policy', stage: '', basis: 'Final votes on EX 2.', bodies: ['state_house', 'state_senate'], source_url: 'https://example.gov/ex2' },
    ],
    officials: [
        off('a', 'Imani Thistlewood', 'State representative', 'state_house', '12'), off('b', 'Dov Castellmoor', 'State representative', 'state_house', '12'),
        off('z', 'Other District', 'State representative', 'state_house', '3'), off('c', 'Wren Okonjo-Vale', 'State senator', 'state_senate', '12'),
        off('g', 'Pilar Quennell', 'Governor', 'governor'), off('u', 'Tamsin Abernook', 'U.S. representative', 'us_house', '4'),
    ],
    records: [rec('r1', 'a', 'for', 'Voted yes on final passage.'), rec('r2', 'b', 'against', 'Voted no on final passage.'), rec('r3', 'c', 'absent', 'Did not vote on final passage.')],
};

test('members cannot open the pilot', async ({ page }) => {
    let asked = 0;
    await stubSite(page, { flags: { who_stands: 'staff' }, rpc: { stand_board: () => { asked += 1; return BOARD; } } });
    await page.goto('/?page=who-stands');
    await expect(page.locator('main, #root').first()).toBeVisible();
    await expect(page.getByText('Right to repair farm tools')).toHaveCount(0);
    expect(asked).toBe(0);
});

test('picks show matches, misses and gaps, and never leave the device', async ({ page }) => {
    const sent = [];
    await stubSite(page, { rpc: { stand_board: (a) => { sent.push(a); return BOARD; } } });
    await page.goto('/?page=who-stands');
    await page.getByLabel('Legislature').selectOption('12');
    await page.getByLabel('Congress').selectOption('4');
    for (const t of ['Right to repair farm tools', 'Shade at bus stops']) await page.getByRole('group', { name: `Your view on ${t}` }).getByRole('button', { name: 'Support' }).click();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/choose-${test.info().project.name}.png`, fullPage: true });
    await page.getByRole('button', { name: 'See the records' }).click();

    await expect(page.getByRole('button', { name: 'Imani Thistlewood, Right to repair farm tools: Lines up' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Wren Okonjo-Vale, Right to repair farm tools: Absent, no position' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Imani Thistlewood, Shade at bus stops: No public record found' })).toBeVisible();
    await expect(page.getByText('Other District')).toHaveCount(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/grid-${test.info().project.name}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Dov Castellmoor, Right to repair farm tools: Does not line up' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Voted no on final passage.')).toBeVisible();
    await expect(sheet.getByRole('link', { name: 'House roll call' })).toHaveAttribute('href', 'https://example.gov/vote');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sheet-${test.info().project.name}.png` });
    await sheet.getByRole('button', { name: 'Full record' }).click();
    await expect(page.getByRole('heading', { name: 'Dov Castellmoor' })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/person-${test.info().project.name}.png`, fullPage: true });

    expect(sent.every((a) => Object.keys(a).length === 0)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(page.errors || []).toEqual([]);
});

test('near an election nothing is compared', async ({ page }) => {
    await stubSite(page, { rpc: { stand_board: () => ({ ...BOARD, pause: { label: 'The Arizona primary', election_on: '2028-08-01' } }) } });
    await page.goto('/?page=who-stands');
    await page.getByLabel('Legislature').selectOption('12');
    await page.getByRole('group', { name: 'Your view on Right to repair farm tools' }).getByRole('button', { name: 'Support' }).click();
    await page.getByRole('button', { name: 'See the records' }).click();
    await expect(page.getByText('Comparisons are paused for the election')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Imani Thistlewood, Right to repair farm tools: On record' })).toBeVisible();
    await expect(page.getByText('Lines up')).toHaveCount(0);
});
