// Core campaign pages, "Start a campaign" in five questions, and the 14-day guide.
import { test, expect } from '@playwright/test';
import { stubSite, causesRpc as site, CAMPAIGN_ID as ID, campaignCard as card } from './stub.mjs';

const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const guideOf = (o = {}) => ({ ...card({ title: 'Bring back the old Kmart lot in Phoenix' }), thing: 'the old Kmart lot', fixed: 'shade and benches', hours: 2, done: [], helpers: [], review_note: null, started_at: new Date().toISOString(), ...o });

async function answer(page) {
    await page.getByRole('button', { name: /A dead place/ }).click();
    await page.getByLabel('Name it in a few words').fill('The old Kmart lot');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Town or city').fill('Phoenix, Arizona');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Fixed means').fill('Shade and benches');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Friends or family' }).click();
    await page.getByLabel('Name 1').fill('Maria');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: '2 or 3 hours' }).click();
    await page.getByRole('button', { name: 'See my campaign' }).click();
}

test('a share link opens a core campaign, with one number, its source and honest zeros', async ({ page }) => {
    await stubSite(page, { rpc: site() });
    await page.goto('/go/bring-it-back');
    await expect(page.getByRole('heading', { level: 1, name: 'Bring It Back to Life' })).toBeVisible();
    await expect(page.getByText('Concept')).toBeVisible();
    await expect(page.getByRole('link', { name: /University of Pennsylvania/ })).toHaveAttribute('href', /penntoday/);
    await expect(page.getByText('No towns yet. Yours could be the first.')).toBeVisible();
    await page.getByLabel('Slide between before and after').fill('10');
    await page.getByRole('button', { name: 'All causes' }).click();
    await page.getByRole('button', { name: /Every Town Saves a Child/ }).click();
    await expect(page.getByText('920 nets to the first life')).toBeVisible();
    await expect(page.getByText(/No money ever comes through World of Ideas/)).toBeVisible();
    await expect(page.locator('.cb-core').getByRole('link', { name: /donate|give now/i })).toHaveCount(0);
    noErrors(page);
});

test('a visitor answers five questions, and it is all still there to send after joining', async ({ page }) => {
    await stubSite(page, { rpc: site() });
    await page.goto('/?page=causes&core=bring-it-back');
    await page.getByRole('button', { name: 'Run this in my town' }).click();
    await answer(page);
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Bring back the old Kmart lot in Phoenix');
    await expect(page.getByText('Picture taker')).toBeVisible();
    await page.getByRole('button', { name: 'Join and send it' }).click();
    await expect(page.getByRole('dialog')).toContainText('Your answers are saved on this device');
    noErrors(page);
    await page.goto('/?page=causes&build=1');
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Bring back the old Kmart lot in Phoenix');
});

test('a member sends it, and the guide gives one next step with the words ready', async ({ page }) => {
    const sent = []; const ticks = [];
    let done = [];
    await stubSite(page, { member: true, rpc: site({
        start_cause_campaign: (a) => { sent.push(a); return { id: ID, status: 'review' }; },
        my_cause_guide: () => guideOf({ status: 'review', done }),
        mark_cause_step: (a) => { ticks.push(a); done = [...done, a.p_step]; return done; },
    }) });
    await page.goto('/?page=causes&build=1');
    await answer(page);
    await page.getByRole('button', { name: 'Send it' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Ask Maria' })).toBeVisible();
    expect(sent[0]).toMatchObject({ p_starter: 'place', p_place: 'Phoenix, Arizona', p_thing: 'The old Kmart lot', p_target: 60, p_id: null });
    expect(JSON.stringify(sent)).not.toContain('Maria');
    await expect(page.getByText(/Hey Maria, I’m starting something small in Phoenix/)).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Go and look' })).toBeVisible();
    expect(ticks[0]).toMatchObject({ p_id: ID, p_step: 'friends', p_on: true });
    await page.getByRole('button', { name: /Put up five flyers/ }).click();
    await expect(page.getByText('Opens when your campaign is live.')).toBeVisible();
    noErrors(page);
});

test('once live: a day, a flyer with a code, and who is in', async ({ page }) => {
    const days = [];
    await stubSite(page, { member: true, rpc: site({
        my_cause_guide: () => guideOf({ event_on: days.at(-1)?.p_day || null, helpers: [{ id: 'h', name: 'Ben', avatar: null, job: 2 }], done: ['friends', 'look', 'permit'] }),
        set_cause_day: (a) => { days.push(a); return null; },
    }) });
    await page.goto(`/?page=causes&run=${ID}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Pick the day' })).toBeVisible();
    await page.getByLabel('We meet on').fill(day(10));
    await expect.poll(() => days[0]?.p_day).toBe(day(10));
    await page.getByRole('button', { name: /Put up five flyers/ }).click();
    await expect(page.locator('.cb-flyer svg')).toBeVisible();
    await expect(page.getByText('Work crew')).toBeVisible();
    await page.getByRole('button', { name: /Give everyone a job/ }).click();
    await expect(page.getByText(/Hi Ben, I’m glad you’re in/)).toBeVisible();
    noErrors(page);
});

test('a neighbor taps a job on a town’s campaign', async ({ page }) => {
    const joins = [];
    await stubSite(page, { member: true, rpc: site({
        cause_campaign: () => ({ ...card({ title: 'Bring back the lot', owner: { id: 'x', name: 'Ana' } }), updates: [], recent: [], fork_list: [], top_places: [], my_actions: [], can_post: false }),
        cause_campaign_joined: () => ({ joined: 1, mine: null }),
        join_cause_campaign: (a) => { joins.push(a); return { joined: 2, mine: { job: a.p_job } }; },
    }) });
    await page.goto(`/?page=causes&campaign=${ID}`);
    await page.getByRole('dialog').getByRole('button', { name: /Picture taker/ }).click();
    await expect(page.getByRole('dialog')).toContainText('You’re in.');
    expect(joins[0]).toMatchObject({ p_id: ID, p_job: 3 });
    noErrors(page);
});

test('with the switch off, members see Causes as before and visitors are asked to join', async ({ page, browser }) => {
    await stubSite(page, { member: true, flags: { campaign_builder: 'off' }, rpc: site() });
    await page.goto('/?page=causes&build=1');
    await expect(page.getByRole('heading', { level: 1, name: 'Causes' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Category leads/ }).or(page.getByRole('button', { name: /Category leads/ })).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start a campaign' })).toHaveCount(0);
    noErrors(page);
    const visitor = await (await browser.newContext()).newPage();
    await stubSite(visitor, { flags: { campaign_builder: 'off' }, rpc: site() });
    await visitor.goto(new URL('/go/bring-it-back', page.url()).href);
    await expect(visitor.getByText('Join to see the campaigns')).toBeVisible();
    await visitor.context().close();
});
