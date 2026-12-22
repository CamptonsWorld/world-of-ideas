// "Spot something": a photo, a place and one line. The city's page for city
// repairs, a small mission for what neighbors can fix.
import { test, expect } from '@playwright/test';
import { stubSite, scrollTo, SPOTS } from './stub.mjs';

const sheet = (page) => page.getByRole('dialog');
const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);
const PHOENIX = { lat: 33.45, lng: -112.07, city: 'Phoenix, Arizona' };
const inPhoenix = (page) => page.addInitScript((t) => localStorage.setItem('woi_my_town', JSON.stringify(t)), PHOENIX);
const PHOTO = { name: 'spot.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
const write = async (page, kind, line) => {
    await page.getByRole('button', { name: kind, exact: true }).click();
    await page.getByLabel('Where is it?').fill('Encanto Park, north gate');
    await page.getByLabel('Say it in one line').fill(line);
};

test('Home leads to it, and a visitor sees what others spotted', async ({ page }) => {
    await stubSite(page);
    await page.goto('/');
    await page.getByRole('button', { name: /Spot something/ }).filter({ hasText: 'needs fixing' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Spot something' })).toBeVisible();
    const pothole = page.getByRole('article').filter({ hasText: SPOTS[0].line });
    await expect(pothole.getByRole('link', { name: 'Open myPHX311' })).toHaveAttribute('href', 'https://myphx311.phoenix.gov/streetmaintenance/');
    await expect(pothole).toContainText('1 told the city');
    const glass = page.getByRole('article').filter({ hasText: SPOTS[1].line });
    await expect(glass).toContainText('2 of 5 going');
    await expect(glass.getByRole('link')).toHaveCount(0);
    noErrors(page);
});

test('a city repair ends at the city’s own page', async ({ page }) => {
    const made = [];
    const marks = [];
    await stubSite(page, { member: true, rpc: {
        create_spot: (a) => { made.push(a); return { id: SPOTS[0].id, lane: 'city', held: false, mission_id: null, mission_status: null }; },
        mark_spot: (a) => { marks.push(a); return { status: 'open' }; },
    } });
    await inPhoenix(page);
    await page.goto('/?page=spots');
    await page.getByRole('button', { name: 'Post it' }).click();
    await expect(page.getByRole('alert')).toContainText('Pick what kind of thing it is');
    await write(page, 'Street light out', 'Street light out by the crossing');
    await expect(page.getByText('When could people come and help?')).toHaveCount(0);
    await page.getByRole('button', { name: 'Post it' }).click();
    await expect(sheet(page)).toContainText('Now tell the city');
    expect(made[0]).toMatchObject({ p_kind: 'streetlight', p_line: 'Street light out by the crossing', p_city: 'Phoenix, Arizona', p_place_name: 'Encanto Park, north gate', p_until: null, p_photo_path: null });
    await expect(sheet(page).getByRole('link', { name: 'Open myPHX311' })).toHaveAttribute('href', 'https://myphx311.phoenix.gov/street_light/');
    await sheet(page).getByRole('button', { name: 'I told the city' }).click();
    await expect(sheet(page).getByRole('button', { name: 'I told the city' })).toHaveAttribute('aria-pressed', 'true');
    expect(marks[0]).toMatchObject({ p_mark: 'told', p_on: true });
    await expect(sheet(page)).toContainText('Bring one friend');
    noErrors(page);
});

test('litter becomes a small mission with a photo, a day and one friend', async ({ page }) => {
    const made = [];
    await stubSite(page, { member: true, rpc: { create_spot: (a) => { made.push(a); return { id: SPOTS[1].id, lane: 'neighbors', held: false, mission_id: 'm', mission_status: 'review' }; } } });
    await page.route(/storage\/v1\/object\/idea-images/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"Key":"k"}' }));
    await inPhoenix(page);
    await page.goto('/?page=spots');
    await write(page, 'Litter', 'Broken glass by the swings');
    await page.locator('input[type=file]').setInputFiles(PHOTO);
    await expect(page.getByAltText('The photo you picked')).toBeVisible();
    await expect.poll(() => page.getByAltText('The photo you picked').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    await page.getByRole('group', { name: 'When could people come and help?' }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Post it' }).click();
    await expect(sheet(page)).toContainText('A moderator checks it first');
    expect(made[0].p_photo_path).toMatch(/^posts\/33333333-3333-4333-8333-333333333333\/.+\.(webp|jpg)$/);
    expect([0, 6]).toContain(new Date(made[0].p_until).getDay());
    await expect(sheet(page)).toContainText('Come with me?');
    await expect(sheet(page)).toContainText(`/?spot=${SPOTS[1].id}`);
    noErrors(page);
});

test('what a visitor wrote is still there after they sign up', async ({ page }) => {
    const { oauth } = await stubSite(page);
    await inPhoenix(page);
    await page.goto('/?page=spots');
    await write(page, 'Pothole', 'Deep pothole by the school');
    await page.locator('input[type=file]').setInputFiles(PHOTO);
    await expect(page.getByAltText('The photo you picked')).toBeVisible();
    await page.getByRole('button', { name: 'Post it' }).click();
    await expect(sheet(page)).toContainText('what you wrote stays here');
    await sheet(page).getByText('18 or older').click();
    await sheet(page).getByRole('button', { name: 'Continue with Google' }).click();
    await expect.poll(() => oauth.length).toBe(1);
    expect(new URL(oauth[0]).searchParams.get('page')).toBe('spots');
    await expect(page.getByText('Provider sign-in page')).toBeVisible(); // fully there before coming back
    await page.goto('/?page=spots');
    await expect(page.getByLabel('Say it in one line')).toHaveValue('Deep pothole by the school');
    await expect(page.getByAltText('The photo you picked')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pothole' })).toHaveAttribute('aria-pressed', 'true');
});

test('a shared link opens that spot, and joining goes to its mission', async ({ page }) => {
    await stubSite(page, { member: true });
    await page.goto(`/?spot=${SPOTS[1].id}`);
    const opened = page.getByRole('region', { name: 'The one you opened' });
    await expect(opened).toContainText(SPOTS[1].line);
    await expect(page.getByRole('article').filter({ hasText: SPOTS[1].line })).toHaveCount(1);
    await opened.getByRole('button', { name: 'Join' }).click();
    await expect(page.locator(`#mission-${SPOTS[1].mission_id}`)).toBeVisible();
    noErrors(page);
});

test('with the switch off there is no trace of it', async ({ page }) => {
    await stubSite(page, { flags: { spots: 'off' } });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'World of Ideas.' })).toBeVisible();
    await scrollTo(page, page.getByRole('button', { name: 'Start a new idea' }));
    await expect(page.getByText('Spot something')).toHaveCount(0);
});
