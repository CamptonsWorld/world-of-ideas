// Hours That Count: what a volunteer and a record checker see, with no account.
import { test, expect } from '@playwright/test';
import { stubSite } from './stub.mjs';

const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);
const now = new Date();
const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const RECORD = {
    ok: true, code: 'ABCDEF123456', month: `${month}-01`, minutes: 185, issued_at: now.toISOString(), reduced: false, group_paused: false,
    name: 'Maria Lopez', group: 'Southside Food Bank', kind: 'nonprofit', city: 'Phoenix', state: 'AZ', contact_name: 'Ana Ruiz', contact_role: 'Volunteer manager',
    contact_email: 'ana@example.org', contact_phone: '602-555-0100', lines: [{ date: `${month}-01`, activity: 'Sorting food', minutes: 185, by: 'Ana Ruiz' }],
};
const CARD = {
    ok: true, name: 'Maria Lopez', group: 'Southside Food Bank', city: 'Phoenix', state: 'AZ', group_status: 'active', today: `${month}-01`,
    entries: [{ work_date: `${month}-01`, activity: 'Sorting food', minutes: 185, status: 'confirmed' }, { work_date: `${month}-01`, activity: 'Driving', minutes: 60, status: 'waiting' }],
};
const off = { hours_that_count: 'off' };

test('a new volunteer signs in at the door and gets a card', async ({ page }) => {
    const taps = [];
    await stubSite(page, { flags: off, rpc: {
        hours_door: () => ({ ok: true, name: 'Southside Food Bank', city: 'Phoenix', state: 'AZ', activities: ['Sorting food'] }),
        hours_door_join: (a) => ({ ok: true, name: a.p_name, card: 'WXYZ2345' }),
        hours_door_tap: (a) => { taps.push(a); return a.p_activity ? { ok: true, did: 'in', name: 'Maria Lopez' } : { ok: true, did: 'out', name: 'Maria Lopez', minutes: 185 }; },
    } });
    await page.goto('/?page=hours&door=ABCDEFGHJK');
    await expect(page.getByRole('heading', { name: 'Southside Food Bank' })).toBeVisible();
    await page.getByRole('button', { name: 'First time here' }).click();
    await page.getByLabel('First and last name').fill('Maria Lopez');
    await page.getByRole('button', { name: 'Get my card' }).click();
    await expect(page.getByTestId('card-code')).toHaveText('WXYZ-2345');
    await page.getByRole('button', { name: 'Next: sign in' }).click();
    await page.getByRole('button', { name: 'Sorting food' }).click();
    await page.getByRole('button', { name: 'Start my time' }).click();
    await expect(page.getByText('You are signed in, Maria Lopez.')).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();
    // The next person at a shared tablet starts with an empty card box.
    await expect(page.getByLabel('Your card code')).toHaveValue('');
    await page.getByLabel('Your card code').fill('wxyz2345');
    await page.getByRole('button', { name: 'Sign in or out' }).click();
    await expect(page.getByText('You are signed out, Maria Lopez. Today: 3 h 5 min.')).toBeVisible();
    expect(taps).toHaveLength(2);
    // A tablet by the door survives a reload, and leaving tidies the address.
    await page.reload();
    await expect(page.getByLabel('Your card code')).toBeVisible();
    await page.getByRole('button', { name: 'Home' }).filter({ visible: true }).first().click();
    await expect(page).not.toHaveURL(/door=/);
    noErrors(page);
});

test('a volunteer opens a card link, sees hours in Spanish and makes a record', async ({ page }) => {
    await stubSite(page, { flags: off, rpc: { hours_card: () => CARD, hours_make_record: () => RECORD } });
    await page.goto('/?page=hours#card=WXYZ2345');
    await expect(page.getByTestId('hours-total')).toHaveText('3 h 5 min');
    expect(page.url(), 'the card code leaves the address bar').not.toContain('WXYZ');
    await page.getByRole('button', { name: 'Español' }).click();
    await expect(page.getByRole('heading', { name: 'Mis horas de voluntariado' })).toBeVisible();
    await page.getByRole('button', { name: 'Hacer mi registro' }).click();
    await expect(page.getByTestId('hours-record')).toContainText('Maria Lopez');
    await expect(page.getByTestId('hours-record')).toContainText('ABCD-EF12-3456');
    noErrors(page);
});

test('anyone can check a record, and a wrong code says so', async ({ page }) => {
    await stubSite(page, { flags: off, rpc: { hours_check_record: (a) => (/ABCDEF123456/i.test(a.p_code) ? RECORD : { ok: false, error: 'no_record' }) } });
    await page.goto('/?page=hours&check=ABCDEF123456');
    await expect(page.getByText('This record is real.')).toBeVisible();
    await expect(page.getByTestId('hours-record')).toContainText('602-555-0100');
    await page.getByLabel('12-character code from the record').fill('000000000000');
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await expect(page.getByText('No record has this code.')).toBeVisible();
    noErrors(page);
});

test('the first page explains it, and setting up a group asks a visitor to join', async ({ page }) => {
    await stubSite(page, { rpc: { hours_places: () => [] } });
    await page.goto('/?page=hours');
    await expect(page.getByRole('heading', { name: 'Hours That Count' })).toBeVisible();
    await expect(page.getByText('Check if you are exempt first.')).toBeVisible();
    await page.getByRole('button', { name: 'Set up your group' }).first().click();
    await expect(page.getByRole('dialog')).toContainText('Join to set up your group');
    noErrors(page);
});
