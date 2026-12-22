// The first visit: the globe of missions and ideas, three real things to join, a
// short menu that opens up after joining, and "bring one friend".
import { test, expect } from '@playwright/test';
import { stubSite, IDEA, MISSIONS, MEMBER } from './stub.mjs';

const sheet = (page) => page.getByRole('dialog');
const cards = (page) => page.locator('.jf-card');
const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);
const joinButton = (page, title) => page.getByRole('button', { name: `Join: ${title}` });

test('a visitor sees the globe and three real things to join', async ({ page }) => {
    await stubSite(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'World of Ideas.' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Globe of missions and ideas' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pick one and join' })).toBeVisible();
    await expect(cards(page)).toHaveCount(3);
    await expect(page.getByText('Demo beach cleanup')).toHaveCount(0);
    // Posting comes second, and the ideas below are real ones.
    await expect(page.getByRole('button', { name: 'Start a new idea' })).toBeVisible();
    await expect(page.locator('.featured-idea-container')).toContainText(IDEA.title);
    noErrors(page);
});

test('pins on the Home globe open what they stand for, and the wheel still scrolls the page', async ({ page, isMobile }) => {
    const pin = { pin_type: 'idea', id: IDEA.id, title: IDEA.title, category: 'urban', kind: null, lat: 52, lng: 5, city: 'Utrecht', is_seed: false };
    await page.emulateMedia({ reducedMotion: 'reduce' }); // a globe that holds still
    await page.addInitScript(() => localStorage.setItem('woi_my_town', JSON.stringify({ lat: 33.45, lng: -112.07, city: 'Phoenix' })));
    await stubSite(page, { rpc: { globe_pins: () => [pin] } });
    await page.goto('/');
    const globe = page.getByRole('region', { name: 'Globe of missions and ideas' });
    await expect(globe.locator('canvas')).toBeVisible();
    // Flown to Phoenix: the cards people can do in their own town are pinned there.
    const here = globe.getByRole('button', { name: '3 pins here. Zoom in' });
    await expect(here).toBeVisible();
    if (!isMobile) {
        await globe.locator('canvas').hover({ position: { x: 60, y: 60 } });
        await page.mouse.wheel(0, 200);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
        await page.evaluate(() => window.scrollTo(0, 0));
    }
    await here.click();
    await globe.getByRole('dialog', { name: 'Pins here' }).getByRole('button', { name: MISSIONS[0].title }).click();
    await expect(page).toHaveTitle(/Globe/);
    noErrors(page);
});

test('a visitor can swipe or see every idea from Home', async ({ page }) => {
    await stubSite(page, { flags: { swipe_feed: 'on' } });
    await page.goto('/');
    await page.getByRole('button', { name: 'See all ideas' }).click();
    await expect(page.locator('.feed-primary-tab').first()).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Swipe through ideas' }).click();
    await expect(page).toHaveTitle(/Swipe/);
    noErrors(page);
});

test('the menu is short until they ask for everything', async ({ page, isMobile }) => {
    await stubSite(page);
    await page.goto('/');
    const menu = page.getByRole(isMobile ? 'navigation' : 'complementary', { name: 'Main' }).filter({ visible: true });
    for (const name of ['Home', 'Globe', 'Clubs', 'Post', 'More']) await expect(menu.getByRole('button', { name, exact: true })).toBeVisible();
    for (const name of ['Forum', 'Library', 'Needs you', 'Vote board', 'Inbox']) await expect(menu.getByRole('button', { name, exact: true })).toHaveCount(0);
    await menu.getByRole('button', { name: 'More', exact: true }).click();
    await expect(sheet(page)).toContainText('open up once you join something');
    await sheet(page).getByRole('button', { name: 'Show everything now' }).click();
    await expect(sheet(page).getByRole('button', { name: /Forum/ }).or(menu.getByRole('button', { name: 'Forum' })).first()).toBeVisible();
    await page.reload();
    await expect(menu.getByRole('button', { name: isMobile ? 'Inbox' : 'Forum', exact: true })).toBeVisible();
});

test('a link to a page outside the short menu still opens it', async ({ page }) => {
    await stubSite(page);
    await page.goto('/?page=forum');
    await expect(page).toHaveTitle(/Forum/);
    noErrors(page);
});

test('Join asks a visitor to sign up and remembers what they picked', async ({ page }) => {
    const { oauth } = await stubSite(page);
    await page.goto('/');
    await joinButton(page, MISSIONS[1].title).click();
    await expect(sheet(page)).toContainText("you'll be signed up for this one");
    await sheet(page).getByText('18 or older').click();
    await sheet(page).getByRole('button', { name: 'Continue with Google' }).click();
    await expect.poll(() => oauth.length).toBe(1);
    expect(new URL(oauth[0]).searchParams.get('mission')).toBe(MISSIONS[1].id);
});

test('a new member joins in one tap, picks a day, brings a friend, and the menu opens', async ({ page, isMobile }) => {
    const claims = [];
    await stubSite(page, { member: true, rpc: { claim_mission: (a) => { claims.push(a.p_mission_id); return { id: 'c1', status: 'claimed' }; } } });
    // The "have they joined anything?" check answers late: it must not close the menu again.
    let answer;
    const late = new Promise((done) => { answer = done; });
    await page.route(/rest\/v1\/commitments/, async (route) => { await late; await route.fallback(); });
    await page.goto('/');
    await joinButton(page, MISSIONS[0].title).click();
    await expect(sheet(page)).toContainText("You're in");
    expect(claims).toEqual([MISSIONS[0].id]);
    await sheet(page).getByRole('group', { name: 'Pick a day to do it' }).getByRole('button').first().click();
    const file = page.waitForEvent('download');
    await sheet(page).getByRole('button', { name: 'Add to my calendar' }).click();
    expect((await file).suggestedFilename()).toBe('world-of-ideas.ics');
    await expect(sheet(page)).toContainText('Bring one friend');
    await expect(sheet(page)).toContainText(`/mi/${MISSIONS[0].id}`);
    await expect(sheet(page)).toContainText('The rest of the site is open now too');
    const checked = page.waitForResponse(/rest\/v1\/commitments/);
    answer();
    await checked;
    await sheet(page).getByRole('button', { name: 'Done' }).click();
    if (isMobile) await expect(page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('button', { name: 'Inbox' })).toBeVisible();
    else await expect(page.getByRole('complementary', { name: 'Main' }).getByRole('button', { name: 'Forum' })).toBeVisible();
    noErrors(page);
});

test('signing up from a mission finishes joining it', async ({ page }) => {
    const claims = [];
    await stubSite(page, { member: { ageBand: null }, rpc: { claim_mission: (a) => { claims.push(a.p_mission_id); return { id: 'c1', status: 'claimed' }; } } });
    // Back from Google with a brand-new account, and the mission they tapped before.
    await page.addInitScript(([m]) => {
        if (!localStorage.getItem('once')) { localStorage.setItem('once', '1'); sessionStorage.setItem('woi_join_wanted', JSON.stringify({ kind: 'mission', id: m.id, title: m.title, adultsOnly: false, at: Date.now() })); }
    }, [MISSIONS[2]]);
    await page.goto(`/?mission=${MISSIONS[2].id}`);
    await expect(sheet(page)).toContainText('Finish setting up');
    expect(claims, 'nothing is joined before the age question').toEqual([]);
    await sheet(page).getByRole('combobox').selectOption('18+');
    await sheet(page).getByRole('button', { name: 'Save and continue' }).click();
    await expect(sheet(page)).toContainText("You're in");
    await expect(sheet(page)).toContainText(MISSIONS[2].title);
    expect(claims).toEqual([MISSIONS[2].id]);
});

test('someone who joined before the change gets the same top of Home, with the full menu', async ({ page, isMobile }) => {
    const created = MEMBER.created_at;
    MEMBER.created_at = '2026-12-01T00:00:00Z';
    try {
        await stubSite(page, { member: true });
        await page.goto('/');
        await expect(page.getByRole('heading', { level: 1, name: 'World of Ideas.' })).toBeVisible();
        await expect(page.getByText('Fix something in your town. Find people to help.').first()).toBeVisible();
        await expect(cards(page)).toHaveCount(3);
        const menu = page.getByRole(isMobile ? 'navigation' : 'complementary', { name: 'Main' }).filter({ visible: true });
        await expect(menu.getByRole('button', { name: isMobile ? 'Inbox' : 'Forum', exact: true })).toBeVisible();
    } finally { MEMBER.created_at = created; }
});

test('demo missions on the Globe page can be copied, not taken', async ({ page }) => {
    await stubSite(page);
    await page.goto('/?page=missions');
    const demo = page.getByRole('article').filter({ hasText: 'Demo beach cleanup' });
    await expect(demo.getByRole('button', { name: 'Run one like this' })).toBeVisible();
    await expect(demo.getByRole('button', { name: 'Take it' })).toHaveCount(0);
    await expect(page.getByRole('article').first()).not.toContainText('Demo');
});
