// Good deeds: the town map, logging one with a photo, checking someone else's,
// the leaderboard, and a friend arriving by link.
import { test, expect } from '@playwright/test';
import { stubSite, scrollTo, IDEA, MEMBER } from './stub.mjs';

const sheet = (page) => page.getByRole('dialog');
const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);
const PHOENIX = { lat: 33.45, lng: -112.07, city: 'Phoenix, Arizona' };
const inPhoenix = (page) => page.addInitScript((t) => localStorage.setItem('woi_my_town', JSON.stringify(t)), PHOENIX);
const PHOTO = { name: 'deed.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
const deed = (n, extra = {}) => ({
    id: `6d00000${n}-0000-4000-8000-000000000000`, creator_id: IDEA.author_id, creator_name: 'Pat', creator_avatar: null, kind: 'litter', place: 'water', note: 'Two bags from the canal path', photo_path: null,
    city: 'Phoenix, Arizona', status: 'open', held: false, points: 0, created_at: new Date(Date.now() - 36e5).toISOString(), confirmed_at: null, mine: false, my_answer: null, needs: 2, ...extra,
});
const DEED = deed(1);
const DONE = deed(2, { kind: 'pantry', place: 'store', note: 'Beans and rice for the 7th Ave pantry', status: 'confirmed', points: 10, needs: 0 });
const rpc = (over = {}) => ({
    deed_town: () => ({ places: { water: 2, store: 5 }, deeds: 7, people: 4, to_wake: 5 }),
    list_deeds: (a) => ({ check: [DEED], town: [DONE], one: [DEED, DONE].filter((d) => d.id === a.p_deed), mine: [] })[a.p_scope],
    deed_board: (a) => (a.p_scope === 'towns' ? [{ rank: 1, id: 'phoenix, arizona', name: 'Phoenix, Arizona', avatar: null, points: 70, deeds: 7, people: 4, me: false }]
        : [{ rank: 1, id: IDEA.author_id, name: 'Pat', avatar: null, points: 40, deeds: 4, people: 1, me: false }, { rank: 2, id: MEMBER.id, name: 'Sam', avatar: null, points: 10, deeds: 1, people: 1, me: true }]),
    ...over,
});

test('Home leads to it, and a visitor sees the town, the board and how it works', async ({ page }) => {
    await stubSite(page, { rpc: rpc() });
    await inPhoenix(page);
    await page.goto('/');
    const row = page.getByRole('button', { name: /Good deeds.*wake up your town/ });
    await scrollTo(page, row);
    await row.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Good deeds' })).toBeVisible();
    await expect(page.getByText('Phoenix, Arizona: 7 checked good deeds by 4 people')).toBeVisible();
    const store = page.getByRole('button', { name: /The free store Awake/ });
    await expect(store).toBeVisible();
    await expect(page.getByRole('button', { name: /The waterside Waking up · 2 of 5/ })).toBeVisible();
    await store.click();
    await expect(page.getByRole('region', { name: 'The free store' }).getByRole('button', { name: 'Stocked a free pantry' })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Pat' })).toContainText('40 points');
    await page.getByRole('tab', { name: 'Towns' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Phoenix' })).toContainText('by 4 people');
    await page.getByRole('button', { name: 'See it fully awake' }).click();
    await expect(page.getByText('It is a preview, not your town today.')).toBeVisible();
    await page.getByRole('button', { name: 'Log a good deed' }).click();
    await expect(sheet(page)).toContainText('Join to log a good deed');
    noErrors(page);
});

test('logging one needs a photo, then asks for someone to check it', async ({ page }) => {
    const made = [];
    await stubSite(page, { member: true, rpc: rpc({ log_deed: (a) => { made.push(a); return { id: DEED.id, place: 'water', held: false }; } }) });
    await page.route(/storage\/v1\/object\/idea-images/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"Key":"k"}' }));
    await inPhoenix(page);
    await page.goto('/?page=deeds');
    await page.getByRole('button', { name: 'Log a good deed' }).click();
    const send = sheet(page).getByRole('button', { name: 'Log it' });
    await send.click();
    await expect(sheet(page).getByRole('alert')).toContainText('Pick what you did');
    await sheet(page).getByRole('button', { name: 'Picked up litter' }).click();
    await send.click();
    await expect(sheet(page).getByRole('alert')).toContainText('Add a photo');
    await page.locator('input[type=file]').setInputFiles(PHOTO);
    await expect(sheet(page).getByAltText('The one you picked')).toBeVisible();
    await sheet(page).getByLabel(/Say it in a few words/).fill('Two bags from the canal path');
    await send.click();
    await expect(sheet(page)).toContainText('Ask someone to check it');
    await expect(sheet(page)).toContainText(`/?deed=${DEED.id}`);
    expect(made[0]).toMatchObject({ p_kind: 'litter', p_city: 'Phoenix, Arizona', p_note: 'Two bags from the canal path' });
    expect(made[0].p_photo_path).toMatch(new RegExp(`^posts/${MEMBER.id}/.+\\.(webp|jpg)$`));
    noErrors(page);
});

test('a friend opens the link and checks it in one tap', async ({ page }) => {
    const asked = [];
    await stubSite(page, { member: true, rpc: rpc({ check_deed: (a) => { asked.push(a); return { status: 'open', needs: 1 }; } }) });
    await page.goto(`/?deed=${DEED.id}`);
    const opened = page.getByRole('region', { name: 'The one you opened' });
    await expect(opened).toContainText('Two bags from the canal path');
    await expect(page.getByRole('article').filter({ hasText: 'Two bags' })).toHaveCount(1);
    await opened.getByRole('button', { name: 'Yes, it counts' }).click();
    await expect(opened).toContainText('One more person and it counts');
    expect(asked).toEqual([{ p_deed: DEED.id, p_answer: 'yes' }]);
    noErrors(page);
});

test('a visitor with a link is asked to join, and comes back to that deed', async ({ page }) => {
    const { oauth } = await stubSite(page, { rpc: rpc() });
    await page.goto(`/?deed=${DEED.id}`);
    await page.getByRole('region', { name: 'The one you opened' }).getByRole('button', { name: 'Yes, it counts' }).click();
    await sheet(page).getByText('18 or older').click();
    await sheet(page).getByRole('button', { name: 'Continue with Google' }).click();
    await expect.poll(() => oauth.length).toBe(1);
    expect(new URL(oauth[0]).searchParams.get('deed')).toBe(DEED.id);
});

test('someone under 18 can check but not log', async ({ page }) => {
    await stubSite(page, { member: { ageBand: '13-17' }, rpc: rpc() });
    await page.goto('/?page=deeds');
    await expect(page.getByText('Logging is for adults for now')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log a good deed' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Yes, it counts' })).toBeVisible();
});

test('with the switch off there is no trace of it', async ({ page }) => {
    await stubSite(page, { flags: { good_deeds: 'off' } });
    await page.goto('/');
    await scrollTo(page, page.getByRole('button', { name: 'Start a new idea' }));
    await expect(page.getByText('Good deeds')).toHaveCount(0);
});
