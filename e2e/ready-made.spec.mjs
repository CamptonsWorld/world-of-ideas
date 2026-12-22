// A page for a group that already exists: /?start=church, the first event that
// waits for a check, and the staff side of that check.
import { test, expect } from '@playwright/test';
import { stubSite, MEMBER } from './stub.mjs';

const CLUB = { id: 'c0000001-0000-4000-8000-000000000000', name: 'Riverside Church', kind: 'local', place: 'Tempe, Arizona', leader_id: MEMBER.id, badge: '🕊️', posting: 'members', join_policy: 'open', governance: 'led', description: '' };
const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);
const form = (page) => page.getByRole('form', { name: 'A page for your group' });

// Saves the club and remembers what was sent.
async function stubClubs(page, opts) {
    const sent = { club: null, rules: [], events: [] };
    const site = await stubSite(page, { ...opts, rpc: { club_creation_check: () => ({ problem: null, similar: [] }), host_event: (a) => { sent.events.push(a); return opts.answer || { check_id: 'k1' }; }, ...(opts.rpc || {}) } });
    await page.route(/rest\/v1\/groups(\?|$)/, (route) => {
        if (route.request().method() !== 'POST') return route.fallback();
        sent.club = route.request().postDataJSON();
        return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ ...CLUB, ...sent.club }) });
    });
    await page.route(/rest\/v1\/group_rules/, (route) => {
        if (route.request().method() !== 'POST') return route.fallback();
        sent.rules.push(route.request().postDataJSON());
        return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
    });
    return { ...sent, sent, oauth: site.oauth };
}
const fill = async (page) => {
    await form(page).getByLabel('Group name').fill(CLUB.name);
    await form(page).getByLabel('Town').fill(CLUB.place);
    await form(page).getByLabel('Where people meet').fill('Kiwanis Park, north lot');
    await form(page).getByText('I help run this group').click();
};

test('a church sets up its page and a first event that waits for a check', async ({ page }) => {
    const { sent } = await stubClubs(page, { member: true });
    await page.goto('/?start=church');
    await expect(form(page).getByRole('button', { name: 'Church or faith group' })).toHaveAttribute('aria-pressed', 'true');
    await form(page).getByRole('button', { name: 'Make our page and event' }).click();
    await expect(form(page).getByRole('alert')).toContainText('group’s name');
    await fill(page);
    await form(page).getByRole('button', { name: 'Make our page and event' }).click();
    await expect(page.getByRole('heading', { name: `${CLUB.name} has a page` })).toBeVisible();
    await expect(page.getByText('is waiting for a check')).toBeVisible();
    await expect(page.getByText(`/c/${CLUB.id}`)).toBeVisible();
    expect(sent.club).toMatchObject({ name: CLUB.name, kind: 'local', place: CLUB.place, leader_id: MEMBER.id });
    expect(sent.rules).toHaveLength(3);
    expect(sent.events[0]).toMatchObject({ p_group_id: CLUB.id, p_kind: 'care', p_city: CLUB.place, p_place_name: 'Kiwanis Park, north lot', p_is_online: false });
    noErrors(page);
});

test('another kind of group brings its own words, but keeps what they wrote', async ({ page }) => {
    await stubClubs(page, { member: true });
    await page.goto('/?start=church');
    await form(page).getByLabel('About').fill('Our own words.');
    await form(page).getByRole('button', { name: 'Run, walk or bike club' }).click();
    await expect(form(page).getByLabel('What you’ll do')).toHaveValue('Easy loop and a bag of litter');
    await expect(form(page).getByLabel('About')).toHaveValue('Our own words.');
});

test('a visitor fills it in, signs up, and finds it as they left it', async ({ page }) => {
    const { oauth, sent } = await stubClubs(page, {});
    await page.goto('/?page=groups');
    await page.getByRole('button', { name: 'Set up our page' }).click();
    await form(page).getByRole('button', { name: 'Co-op' }).click();
    await fill(page);
    await form(page).getByRole('button', { name: 'Make our page and event' }).click();
    const join = page.getByRole('dialog');
    await expect(join).toContainText('what you typed is kept');
    await join.getByText('18 or older').click();
    await join.getByRole('button', { name: 'Continue with Google' }).click();
    await expect.poll(() => oauth.length).toBe(1);
    const back = new URL(oauth[0]);
    expect(back.searchParams.get('start')).toBe('co-op');
    expect(sent.club, 'nothing is saved before there is an account').toBeNull();
    await page.goto(`/${back.search}`);
    await expect(form(page).getByLabel('Group name')).toHaveValue(CLUB.name);
    await expect(form(page).getByLabel('Where people meet')).toHaveValue('Kiwanis Park, north lot');
});

test('if the event fails, the page stays and only the event is tried again', async ({ page }) => {
    const { sent } = await stubClubs(page, { member: true });
    let calls = 0;
    await page.route(/rpc\/host_event/, (route) => {
        calls += 1;
        return calls === 1 ? route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'pick a start time in the future' }) }) : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ event_id: 'e1' }) });
    });
    await page.goto('/?start=garden');
    await fill(page);
    await form(page).getByRole('button', { name: 'Make our page and event' }).click();
    await expect(form(page).getByRole('alert')).toContainText('Your page is up');
    sent.club = null;
    await form(page).getByRole('button', { name: 'Try the event again' }).click();
    await expect(page.getByText('Your first event is open')).toBeVisible();
    expect(sent.club, 'the club is not made twice').toBeNull();
    noErrors(page);
});

test('staff see the queue on the Volunteer page and can say yes', async ({ page }) => {
    const role = MEMBER.role;
    MEMBER.role = 'moderator';
    const starts = new Date(Date.now() + 9 * 864e5);
    const row = { id: 'k1', title: 'Pack care kits', kind: 'care', description: 'We pack kits.', starts_at: starts.toISOString(), ends_at: new Date(+starts + 54e5).toISOString(), city: 'Tempe', place_name: 'Kiwanis Park', spots: 20, organizer_id: 'x', organizer_name: 'Ana', organizer_since: '2026-12-20T00:00:00Z', group_name: 'Riverside Church', scan_flags: ['asks_for_money'], status: 'waiting' };
    const reviews = [];
    try {
        await stubSite(page, { member: true, rpc: { list_events: () => [], list_event_checks: (a) => (a.p_scope === 'staff' && !reviews.length ? [row] : []), review_event_check: (a) => { reviews.push(a); return { event_id: null }; } } });
        await page.goto('/?page=volunteer');
        const card = page.getByRole('article').filter({ hasText: 'Pack care kits' });
        await expect(card).toContainText('Look twice');
        await card.getByRole('button', { name: 'Send back' }).click();
        await expect(card.getByRole('alert')).toContainText('Say why');
        await card.getByRole('button', { name: 'Approve' }).click();
        await expect(card).toHaveCount(0);
        expect(reviews[0]).toMatchObject({ p_check_id: 'k1', p_approve: true });
        noErrors(page);
    } finally { MEMBER.role = role; }
});

test('with the switch off there is no trace of it', async ({ page }) => {
    await stubSite(page, { flags: { ready_made_clubs: 'off' } });
    await page.goto('/?page=groups');
    await expect(page.getByRole('heading', { level: 1, name: 'Clubs' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Set up our page' })).toHaveCount(0);
});

test('a food garden group starts with its project and the full guide', async ({ page }) => {
    const set = [];
    const { sent } = await stubClubs(page, { member: true, rpc: { set_group_project: (a) => { set.push(a); return { project: a.p_project, done: [] }; } } });
    await page.goto('/?start=food-garden');
    await expect(form(page).getByRole('button', { name: 'Free food garden' })).toHaveAttribute('aria-pressed', 'true');
    await fill(page);
    await form(page).getByRole('button', { name: 'Make our page and event' }).click();
    await expect(page.getByRole('button', { name: 'Open our page and guide' })).toBeVisible();
    expect(set[0]).toMatchObject({ p_group: CLUB.id, p_project: 'garden' });
    expect(sent.events[0]).toMatchObject({ p_kind: 'planting' });
    noErrors(page);
});
