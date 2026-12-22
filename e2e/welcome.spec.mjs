// The welcome: topics, ideas to follow, clubs and people, one small first step.
// The same for a visitor (kept on their device until they join) and a member.
import { test, expect } from '@playwright/test';
import { stubSite, scrollTo, IDEA, MISSIONS, MEMBER } from './stub.mjs';

const ROSA = { id: '44444444-4444-4444-8444-444444444444', username: 'Rosa', bio: 'Community gardener', is_seed: false };
const CREW = { id: '55555555-5555-4555-8555-555555555555', name: 'Encanto Cleanup Crew', description: 'Two hours, one park.', badge: '🧹', join_policy: 'open', is_public: true, is_seed: false, members: [] };
const POLL = { id: '66666666-6666-4666-8666-666666666666', question: 'What does your street need most?', voters: 3, status: 'open', is_seed: false, options: [] };
const welcome = (page) => page.getByRole('dialog', { name: /What do you care about|Ideas |Find your people|One small thing/ });
const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);

// One person to follow and one club to join, on top of the usual answers. Collects what is written.
async function site(page, opts = {}) {
    const writes = [];
    await stubSite(page, { ...opts, rpc: { polls_feed: () => [POLL], ...(opts.rpc || {}) } });
    await page.route(/supabase\.co\/rest\/v1\/(profiles|groups|saved_ideas|follows|group_members|member_onboarding)/, async (route) => {
        const req = route.request();
        const table = new URL(req.url()).pathname.split('/').pop();
        if (req.method() !== 'GET' && req.method() !== 'HEAD') { writes.push({ table, method: req.method(), body: req.postDataJSON() }); return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); }
        const list = !req.headers().accept?.includes('vnd.pgrst.object');
        if (table === 'groups' && list) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CREW]) });
        if (table === 'profiles' && list) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([...(opts.member ? [MEMBER] : []), ROSA]) });
        return route.fallback();
    });
    return writes;
}

test('a visitor is shown around, and what they pick is kept until they join', async ({ page }) => {
    const writes = await site(page);
    await page.goto('/');
    await page.getByRole('button', { name: /Show me around/ }).click();
    await welcome(page).getByRole('button', { name: 'Community', exact: true }).click();
    await welcome(page).getByRole('button', { name: 'Show me ideas' }).click();
    await welcome(page).getByRole('button', { name: `Follow ${IDEA.title}` }).click();
    await expect(welcome(page).getByRole('button', { name: `Follow ${IDEA.title}` })).toHaveAttribute('aria-pressed', 'true');
    await welcome(page).getByRole('button', { name: 'Next' }).click();
    await welcome(page).getByRole('button', { name: `Join ${CREW.name}` }).click();
    await welcome(page).getByRole('button', { name: 'Follow Rosa' }).click();
    await welcome(page).getByRole('button', { name: 'Next' }).click();
    await expect(welcome(page)).toContainText('You picked 1 idea, 1 club and 1 person.');
    await expect(welcome(page).getByRole('button', { name: /^Join: / })).toBeVisible();
    await welcome(page).getByRole('button', { name: 'Join free and keep my picks' }).click();
    await expect(page.getByRole('dialog')).toContainText('Join to keep what you picked');
    expect(writes, 'nothing is sent before they join').toEqual([]);
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('woi_welcome_guest_v1')));
    expect([kept.interests, kept.ideas[0].id, kept.clubs[0].id, kept.people[0].id]).toEqual([['community'], IDEA.id, CREW.id, ROSA.id]);
    // Home remembers: no second invitation, and the same person shows as followed.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'World of Ideas.' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Show me around/ })).toHaveCount(0);
    await scrollTo(page, page.getByRole('main').getByRole('button', { name: 'Follow Rosa' }));
    await expect(page.getByRole('main').getByRole('button', { name: 'Follow Rosa' })).toHaveAttribute('aria-pressed', 'true');
    noErrors(page);
});

test('joining makes a visitor\u2019s picks real, once', async ({ page }) => {
    const clubs = [];
    const writes = await site(page, { member: { welcome: true }, rpc: { request_to_join_club: (a) => { clubs.push(a.p_group_id); return 'joined'; } } });
    await page.addInitScript(([idea, club, person]) => {
        if (localStorage.getItem('once')) return;
        localStorage.setItem('once', '1');
        localStorage.setItem('woi_welcome_guest_v1', JSON.stringify({ interests: ['community'], finished: true, ideas: [{ id: idea }], clubs: [{ id: club }], people: [{ id: person }] }));
    }, [IDEA.id, CREW.id, ROSA.id]);
    await page.goto('/');
    await expect(page.getByRole('alert').filter({ hasText: 'We kept what you picked: 1 idea, 1 club and 1 person.' })).toBeVisible();
    const tables = writes.map((w) => w.table);
    expect(clubs).toEqual([CREW.id]);
    for (const table of ['saved_ideas', 'follows', 'member_onboarding']) expect(tables.filter((t) => t === table), table).toHaveLength(1);
    expect(writes.find((w) => w.table === 'member_onboarding').body).toMatchObject({ interests: ['community'] });
    // They have been through the welcome, so it does not open again.
    await page.waitForTimeout(1500);
    await expect(welcome(page)).toHaveCount(0);
    noErrors(page);
});

test('a new member gets the welcome by itself and ends it by joining something small', async ({ page }) => {
    const claims = [];
    await site(page, { member: { welcome: true }, rpc: { claim_mission: (a) => { claims.push(a.p_mission_id); return { id: 'c1', status: 'claimed' }; } } });
    await page.goto('/');
    await expect(welcome(page)).toContainText('What do you care about?');
    await welcome(page).getByRole('button', { name: 'Show me a mix' }).click();
    await welcome(page).getByRole('button', { name: 'Next without following' }).click();
    await welcome(page).getByRole('button', { name: 'Next' }).click();
    await welcome(page).getByRole('button', { name: `Join: ${MISSIONS[0].title}` }).click();
    await expect(page.getByRole('dialog')).toContainText("You're in");
    expect(claims).toEqual([MISSIONS[0].id]);
    noErrors(page);
});

test('Escape skips the welcome, and it stays away', async ({ page }) => {
    await site(page);
    await page.goto('/?welcome=1');
    await expect(welcome(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(welcome(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'World of Ideas.' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Show me around/ })).toHaveCount(0);
});

test('a member can open the welcome again from a link', async ({ page }) => {
    await site(page, { member: true });
    await page.goto('/?welcome=1');
    await expect(welcome(page)).toContainText('Welcome, Sam');
    await welcome(page).getByRole('button', { name: 'Skip' }).click();
    await expect(welcome(page)).toHaveCount(0);
    noErrors(page);
});

test('the Commons row on Home opens an open poll, and invites where nothing is there yet', async ({ page }) => {
    await site(page);
    await page.goto('/');
    const row = page.getByRole('region', { name: 'The Commons' });
    await scrollTo(page, row);
    await expect(row.getByRole('button', { name: /start the first conversation/ })).toBeVisible();
    await row.getByRole('button', { name: new RegExp(POLL.question.replace('?', '')) }).click();
    await expect(page).toHaveTitle(/Polls/);
    noErrors(page);
});

test('Home and the welcome speak the reader\u2019s language', async ({ page }) => {
    await site(page);
    await page.goto('/?lang=es');
    await page.getByRole('button', { name: /Enséñame el sitio/ }).click();
    const box = page.getByRole('dialog');
    await box.getByRole('button', { name: 'Comunidad', exact: true }).click();
    await box.getByRole('button', { name: 'Muéstrame ideas' }).click();
    await box.getByRole('button', { name: `Seguir a ${IDEA.title}` }).click();
    await box.getByRole('button', { name: 'Siguiente' }).click();
    await box.getByRole('button', { name: 'Seguir a Rosa' }).click();
    await box.getByRole('button', { name: 'Siguiente' }).click();
    await expect(box).toContainText('Elegiste 1 idea y 1 persona.');
    await box.getByRole('button', { name: 'Primero quiero mirar' }).click();
    await scrollTo(page, page.getByRole('heading', { name: 'Los bienes comunes' }));
    await expect(page.getByRole('heading', { name: 'Encuentra a tu gente' })).toBeVisible();
    noErrors(page);
});
