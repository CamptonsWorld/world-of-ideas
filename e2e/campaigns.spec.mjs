// Core campaign pages, "Start a campaign" in five questions, and the 14-day guide.
import { test, expect } from '@playwright/test';
import { MEMBER, stubSite, causesRpc as site, CAMPAIGN_ID as ID, campaignCard as card } from './stub.mjs';

const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const guideOf = (o = {}) => ({ ...card({ title: 'Free food garden at the old Kmart lot in Phoenix' }), thing: 'the old Kmart lot', fixed: 'six raised beds', hours: 2, done: [], helpers: [], review_note: null, started_at: new Date().toISOString(), ...o });

async function answer(page) {
    await page.getByRole('button', { name: /Free food garden/ }).click();
    await page.getByLabel('Which place do you have in mind?').fill('The old Kmart lot');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Town or city').fill('Phoenix, Arizona');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Done means').fill('Six raised beds');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Friends or family' }).click();
    await page.getByLabel('Name 1').fill('Maria');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: '2 or 3 hours' }).click();
    await page.getByRole('button', { name: 'See my campaign' }).click();
}

test('a share link opens the goal, its projects and the full guide, with sources and honest zeros', async ({ page }) => {
    await stubSite(page, { rpc: site() });
    await page.goto('/go/end-hunger-and-houselessness');
    await expect(page.getByRole('heading', { level: 1, name: 'End Hunger and Houselessness' })).toBeVisible();
    await expect(page.getByText('Concept')).toBeVisible();
    await expect(page.getByRole('link', { name: /USDA/ })).toHaveAttribute('href', /ers\.usda\.gov/);
    await page.getByLabel('Slide between before and after').fill('10');
    await page.getByRole('button', { name: /Build a Micro-Home Village/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Build a Micro-Home Village' })).toBeVisible();
    await expect(page.getByText('No towns yet. Yours could be the first.')).toBeVisible();
    const guide = page.getByRole('region', { name: 'Full guide: Micro-home village' });
    await expect(guide.getByRole('tabpanel', { name: 'Steps' })).toBeVisible();
    for (const [tab, words] of [['Pay for it', 'Money open now and next'], ['Who to email', 'Emails to copy'], ['Legal', 'It isn’t legal advice'], ['Get people moving', ''], ['What to post', 'Short videos to film'], ['Rewards', '']]) {
        await guide.getByRole('tab', { name: tab }).click();
        await expect(guide.getByRole('tabpanel', { name: tab })).toContainText(words);
    }
    await expect(page.locator('.cb-core').getByRole('link', { name: /donate|give now/i })).toHaveCount(0);
    noErrors(page);
});

test('earth homes: its own page, guide and open money, with no way to pay here', async ({ page }) => {
    await stubSite(page, { rpc: site() });
    await page.goto('/go/earth-homes');
    await expect(page.getByRole('heading', { level: 1, name: 'Build Earth Homes' })).toBeVisible();
    const guide = page.getByRole('region', { name: 'Full guide: Earth homes' });
    await expect(guide.getByText('Find two people first')).toBeVisible();
    await guide.getByRole('tab', { name: 'Pay for it' }).click();
    await expect(guide.getByText('Split the house into parts')).toBeVisible();
    await guide.getByRole('tab', { name: 'Legal' }).click();
    await expect(guide.getByRole('link', { name: 'Arizona law 9-461.20' })).toHaveAttribute('href', /azleg\.gov/);
    await expect(page.locator('.cb-core').getByRole('link', { name: /donate|give now/i })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    noErrors(page);
});

test('a visitor answers five questions, and it is all still there to send after joining', async ({ page }) => {
    await stubSite(page, { rpc: site() });
    await page.goto('/?page=causes&core=food-gardens');
    await page.getByRole('button', { name: 'Start one in my town' }).click();
    await answer(page);
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('A free food garden for Phoenix');
    await expect(page.getByText('Plant finder')).toBeVisible();
    await page.getByRole('button', { name: 'Join and send it' }).click();
    await expect(page.getByRole('dialog')).toContainText('Your answers are saved on this device');
    noErrors(page);
    await page.goto('/?page=causes&build=1');
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('A free food garden for Phoenix');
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
    expect(sent[0]).toMatchObject({ p_starter: 'garden', p_place: 'Phoenix, Arizona', p_thing: 'The old Kmart lot', p_id: null });
    expect(JSON.stringify(sent)).not.toContain('Maria');
    await expect(page.getByText(/Hey Maria, I’m starting something in Phoenix/)).toBeVisible();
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
    await expect(page.getByText('Waterer')).toBeVisible();
    await page.getByRole('button', { name: /Give everyone a job/ }).click();
    await expect(page.getByText(/Hi Ben, I’m glad you’re in/)).toBeVisible();
    noErrors(page);
});

test('a neighbor taps a job on a town’s campaign', async ({ page }) => {
    const joins = [];
    await stubSite(page, { member: true, rpc: site({
        cause_campaign: () => ({ ...card({ title: 'Food on the lot', owner: { id: 'x', name: 'Ana' } }), updates: [], recent: [], fork_list: [], top_places: [], my_actions: [], can_post: false }),
        cause_campaign_joined: () => ({ joined: 1, mine: null }),
        join_cause_campaign: (a) => { joins.push(a); return { joined: 2, mine: { job: a.p_job } }; },
    }) });
    await page.goto(`/?page=causes&campaign=${ID}`);
    await page.getByRole('dialog').getByRole('button', { name: /Plant finder/ }).click();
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
    await visitor.goto(new URL('/go/micro-homes', page.url()).href);
    await expect(visitor.getByText('Join to see the campaigns')).toBeVisible();
    await visitor.context().close();
});

test('a club takes on a project: pick it, tick steps, start its campaign', async ({ page }) => {
    const calls = [];
    const club = { id: 'c0000001-0000-4000-8000-000000000000', name: 'Sunnyslope Garden Crew', kind: 'local', place: 'Phoenix, Arizona', leader_id: MEMBER.id, badge: '🥕', posting: 'members', join_policy: 'open', governance: 'led', description: 'Food for all.' };
    let now = null;
    await stubSite(page, { member: true, rpc: site({
        group_project: () => now,
        set_group_project: (a) => { calls.push(a); now = { project: a.p_project, done: [], campaign: null, waiting: false }; return now; },
        mark_group_stage: (a) => { calls.push(a); now = { ...now, done: [a.p_stage] }; return now.done; },
    }) });
    await page.route(/rest\/v1\/groups(\?|$)/, (route) => {
        const single = (route.request().headers().accept || '').includes('object');
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(single ? club : [club]) });
    });
    await page.route(/rest\/v1\/group_members/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ group_id: club.id, user_id: MEMBER.id, role: 'leader', profiles: MEMBER, profile: MEMBER }]) }));
    await page.addInitScript((id) => { localStorage.setItem('woi_open_club_id', id); sessionStorage.setItem(`woi_club_tab:${id}`, 'project'); }, club.id);
    await page.goto('/?page=groups');
    await page.getByRole('button', { name: /Free food garden/ }).click();
    await expect(page.getByText('0 of 8 steps done')).toBeVisible();
    expect(calls[0]).toMatchObject({ p_group: club.id, p_project: 'garden' });
    await page.getByRole('button', { name: /^Mark done/ }).click();
    await expect(page.getByText('1 of 8 steps done')).toBeVisible();
    expect(calls[1]).toMatchObject({ p_stage: 'land', p_on: true });
    await page.getByRole('button', { name: 'Start a campaign' }).click();
    await expect(page.getByLabel('Which place do you have in mind?')).toBeVisible();
    noErrors(page);
});
