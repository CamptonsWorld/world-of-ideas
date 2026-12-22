// Home for a first visit: the ideas, the globe, three real things to join, a short
// menu that opens up after joining, and "bring one friend". The welcome itself is
// in welcome.spec.mjs.
import { test, expect } from '@playwright/test';
import { stubSite, scrollTo, IDEA, MISSIONS, MEMBER } from './stub.mjs';

const sheet = (page) => page.getByRole('dialog');
const cards = (page) => page.locator('.jf-card');
const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);
const joinButton = (page, title) => page.getByRole('button', { name: `Join: ${title}` });
const showCards = (page) => scrollTo(page, page.getByRole('heading', { name: 'Pick one and join' })); // drawn as they get near
// The ideas have loaded and have their real height, so what's below them stays put.
const ideasLoaded = async (page) => {
    await expect(page.locator('.featured-idea-container')).toBeVisible();
    await expect(page.locator('.feed-list .skeleton')).toHaveCount(0);
};
const showGlobe = async (page, globe) => {
    await ideasLoaded(page);
    await scrollTo(page, globe.locator('canvas'));
};

test('a visitor sees the ideas, then the globe, then three real things to join', async ({ page }) => {
    await stubSite(page, { ideas: [IDEA, { ...IDEA, id: MISSIONS[0].id, title: 'Shade for the bus stop' }] });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'World of Ideas.' })).toBeVisible();
    await expect(page.locator('.featured-idea-container')).toContainText(IDEA.title);
    await showCards(page);
    await expect(page.getByRole('heading', { name: 'Pick one and join' })).toBeVisible();
    await expect(cards(page)).toHaveCount(3);
    await expect(page.getByText('Demo beach cleanup')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Start a new idea' })).toBeVisible();
    // The page in order, top to bottom.
    await scrollTo(page, page.getByRole('heading', { name: 'The Commons' }));
    const order = await page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents();
    expect(order.filter((h) => h !== IDEA.title)).toEqual(['Ideas looking for people', 'Globe of missions and ideas', 'Pick one and join', 'Have an idea of your own?', 'Find your people', 'The Commons']);
    noErrors(page);
});

test('a town typed at the top takes them to the globe and what they can join there', async ({ page }) => {
    await stubSite(page);
    await page.route(/geocoding-api/, (route) => route.fulfill({ json: { results: ['Arizona', 'Oregon', 'New York', 'Maryland', 'Illinois'].map((admin1) => ({ name: 'Phoenix', admin1, country: 'United States', latitude: 33.45, longitude: -112.07 })) } }));
    await page.goto('/');
    await ideasLoaded(page);
    const hero = page.locator('.home-hero').first();
    await hero.getByRole('textbox', { name: 'Your town' }).fill('Phoenix');
    await hero.getByRole('button', { name: 'Find' }).click();
    await hero.getByRole('button', { name: 'Phoenix, Arizona, United States' }).click();
    // The list of places above it is gone by then, and the globe's heading still lands right under the top bar.
    const heading = page.getByRole('heading', { name: 'Globe of missions and ideas' });
    await expect(cards(page)).toHaveCount(3);
    let y;
    await expect.poll(async () => { const was = y; y = await page.evaluate(() => window.scrollY); return y > 0 && y === was; }, { intervals: [400] }).toBe(true);
    const { y: top } = await heading.boundingBox();
    expect(top).toBeGreaterThan(50);
    expect(top).toBeLessThan(140);
    await expect(hero).toContainText('Near Phoenix');
    // Changing it at the top only opens the box again.
    await scrollTo(page, hero.getByRole('button', { name: 'Change' }));
    await hero.getByRole('button', { name: 'Change' }).click();
    await expect(hero.getByRole('textbox', { name: 'Your town' })).toBeInViewport();
    noErrors(page);
});

test('four rows of ideas come before Swipe and More ideas', async ({ page, isMobile }) => {
    const many = Array.from({ length: 30 }, (_, n) => ({ ...IDEA, id: `1111${String(n).padStart(4, '0')}-1111-4111-8111-111111111111`, title: `Idea number ${n + 1}`, is_seed: n >= 20, votes: n >= 20 ? 41 : 0 }));
    await stubSite(page, { flags: { swipe_feed: 'on' }, ideas: many });
    await page.goto('/');
    const list = page.locator('.feed-list .idea-card');
    const first = isMobile ? 4 : 12;
    await expect(list).toHaveCount(first);
    // Four full rows, also on a wide screen: three across.
    if (!isMobile) {
        await page.setViewportSize({ width: 1920, height: 1000 });
        const lefts = await list.evaluateAll((all) => all.map((c) => Math.round(c.getBoundingClientRect().left)));
        expect(new Set(lefts).size).toBe(3);
    }
    // Example ideas with their numbers and real ones take turns; a real one says "New" until someone votes.
    await expect(page.locator('.featured-idea-container .action-count').first()).toHaveText('New');
    for (const [n, votes] of ['41', 'New', '41', 'New'].entries()) await expect(list.nth(n).locator('.action-bar-votes .action-count')).toHaveText(votes);
    await expect(list.nth(1).locator('.action-items-group')).toHaveText('');
    // The featured idea is not repeated under itself.
    const top = await page.locator('.featured-idea-title').textContent();
    await expect(list.filter({ has: page.getByText(top, { exact: true }) })).toHaveCount(0);
    await expect(page.getByRole('main').getByText('Search ideas, tags')).toHaveCount(0);
    await page.getByRole('button', { name: 'More ideas' }).click();
    await expect(list).toHaveCount(first * 2);
    await expect(page.locator('.feed-primary-tab').first()).toBeVisible();
    await page.getByRole('button', { name: 'Swipe through ideas' }).click();
    await expect(page).toHaveTitle(/Swipe/);
    noErrors(page);
});

test('the Home globe says what a pin is beside it, and the wheel still scrolls the page', async ({ page, isMobile }) => {
    const pin = { pin_type: 'idea', id: IDEA.id, title: IDEA.title, category: 'urban', kind: null, lat: 52, lng: 5, city: 'Utrecht', is_seed: false };
    await page.emulateMedia({ reducedMotion: 'reduce' }); // a globe that holds still
    await page.addInitScript(() => localStorage.setItem('woi_my_town', JSON.stringify({ lat: 33.45, lng: -112.07, city: 'Phoenix' })));
    await stubSite(page, { rpc: { globe_pins: () => [pin] } });
    await page.goto('/');
    // three.js waits until they are near it.
    const globe = page.getByRole('region', { name: 'Globe of missions and ideas' });
    await showGlobe(page, globe);
    // Flown to Phoenix: the cards people can do in their own town are pinned there.
    const here = globe.getByRole('button', { name: '3 pins here. Zoom in' });
    await expect(here).toBeVisible();
    if (!isMobile) {
        await globe.locator('canvas').hover({ position: { x: 250, y: 110 } });
        const from = await page.evaluate(() => window.scrollY);
        await page.mouse.wheel(0, 120);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(from + 50);
    }
    await here.click();
    const spot = globe.getByRole('status');
    await expect(spot.getByRole('heading', { name: 'In this spot' })).toBeVisible();
    await expect(spot.getByRole('listitem')).toHaveCount(3);
    // Switching missions off takes their pins and the list away; the rest of the panel stays.
    await globe.getByRole('button', { name: /^Missions/ }).click();
    await expect(here).toHaveCount(0);
    await expect(spot).toHaveCount(0);
    await globe.getByRole('button', { name: /^Missions/ }).click();
    await here.click();
    await spot.getByRole('button', { name: MISSIONS[0].title }).click();
    await expect(page).toHaveTitle(/Globe/);
    noErrors(page);
});

test('a demo pin on the Home globe is not counted, and offers a copy', async ({ page }) => {
    const pin = { pin_type: 'mission', id: MISSIONS[4].id, title: 'Demo beach cleanup', subtitle: 'Pier 21', category: 'cleanup', kind: 'volunteer', lat: 45, lng: 5, city: 'Galveston, TX', is_seed: true };
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await stubSite(page, { rpc: { globe_pins: () => [pin, { ...pin, pin_type: 'idea', id: IDEA.id, title: IDEA.title, subtitle: 'One line about it.', lat: 5, lng: 0, is_seed: false }] } });
    await page.goto('/');
    const globe = page.getByRole('region', { name: 'Globe of missions and ideas' });
    await showGlobe(page, globe);
    await expect(globe.getByRole('button', { name: /^Missions Small/ })).toBeVisible();
    await expect(globe.getByRole('button', { name: /^Ideas · 1/ })).toBeVisible();
    await globe.getByRole('button', { name: /mission: Demo beach cleanup/ }).dispatchEvent('click');
    await expect(globe.getByRole('status')).toContainText('Pier 21 · Galveston, TX');
    await globe.getByRole('status').getByRole('button', { name: 'Run one like this' }).click();
    await expect(page).toHaveTitle(/Globe/);
    noErrors(page);
});

test('the menu is short until they ask for everything', async ({ page, isMobile }) => {
    await stubSite(page);
    await page.goto('/');
    const menu = page.getByRole(isMobile ? 'navigation' : 'complementary', { name: 'Main' }).filter({ visible: true });
    for (const name of ['Home', 'Globe', 'Clubs', 'Post', 'More']) await expect(menu.getByRole('button', { name, exact: true })).toBeVisible();
    for (const name of ['Library', 'Needs you', 'People', 'Take part', 'Inbox']) await expect(menu.getByRole('button', { name, exact: true })).toHaveCount(0);
    // The Commons is there from the first visit: in the sidebar, and under More on a phone.
    if (!isMobile) for (const name of ['Forum', 'Vote board', 'Polls']) await expect(menu.getByRole('button', { name, exact: true })).toBeVisible();
    await menu.getByRole('button', { name: 'More', exact: true }).click();
    if (isMobile) for (const name of ['Forum', 'Vote board', 'Polls']) await expect(sheet(page).getByRole('button', { name, exact: true })).toBeVisible();
    await expect(sheet(page)).toContainText('open up once you join something');
    await sheet(page).getByRole('button', { name: 'Show everything now' }).click();
    await expect(sheet(page).getByRole('button', { name: 'Library' }).or(menu.getByRole('button', { name: 'Library' })).first()).toBeVisible();
    await page.reload();
    await expect(menu.getByRole('button', { name: isMobile ? 'Inbox' : 'Library', exact: true })).toBeVisible();
});

test('a link to a page outside the short menu still opens it', async ({ page }) => {
    await stubSite(page);
    await page.goto('/?page=library');
    await expect(page).toHaveTitle(/Library/);
    noErrors(page);
});

test('Join asks a visitor to sign up and remembers what they picked', async ({ page }) => {
    const { oauth } = await stubSite(page);
    await page.goto('/');
    await showCards(page);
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
    await showCards(page);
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
    else await expect(page.getByRole('complementary', { name: 'Main' }).getByRole('button', { name: 'Library' })).toBeVisible();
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
        await expect(page.locator('.featured-idea-container')).toBeVisible();
        const menu = page.getByRole(isMobile ? 'navigation' : 'complementary', { name: 'Main' }).filter({ visible: true });
        await expect(menu.getByRole('button', { name: isMobile ? 'Inbox' : 'Library', exact: true })).toBeVisible();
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

test('on the Globe page the list of pins in one spot covers the pins under it', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'on a wide screen the list opens beside the pin');
    const pin = { pin_type: 'mission', title: 'Water the young trees', category: 'cleanup', kind: 'volunteer', lat: 20, lng: 0, city: null, is_seed: false };
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await stubSite(page, { rpc: { globe_pins: () => [{ ...pin, id: MISSIONS[0].id }, { ...pin, id: MISSIONS[1].id, title: 'Paint the crossing' }] } });
    await page.goto('/?page=missions');
    const spot = page.getByRole('button', { name: '2 pins here. Zoom in' });
    await spot.click();
    const list = page.getByRole('dialog', { name: 'Pins here' });
    await expect(list).toBeVisible();
    const box = await spot.boundingBox();
    const inList = await list.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), [box.x + box.width / 2, box.y + box.height - 4]);
    expect(inList).toBe(true);
});
