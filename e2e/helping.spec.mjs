// The ways in for someone who wants to help: the short links in posts and
// emails, and the Apply form on an idea. Supabase is answered by e2e/stub.mjs.
import { test, expect } from '@playwright/test';
import { stubSite, IDEA, MEMBER } from './stub.mjs';

for (const [path, heading] of [['/helpers', 'Help run World of Ideas'], ['/apply', 'Sign up and apply']]) {
    test(`${path} opens its page for a visitor, and stays there`, async ({ page }) => {
        await stubSite(page);
        await page.goto(path);
        await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
        await page.waitForTimeout(1500); // start-up used to send visitors to Home about now
        await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
        expect(page.errors || []).toEqual([]);
    });
}

const openForm = async (page, reply) => {
    await stubSite(page, { member: true, ideas: [{ ...IDEA, roles_needed: ['Organizer'] }] });
    const sent = [];
    await page.route(/supabase\.co\/rest\/v1\/applications/, (route) => {
        if (route.request().method() !== 'POST') return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
        sent.push(route.request().postDataJSON());
        return reply(route, sent);
    });
    await page.goto(`/?idea=${IDEA.id}`);
    await page.getByRole('button', { name: /Contribute/ }).filter({ visible: true }).first().click();
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    await page.getByLabel('Portfolio/LinkedIn').fill('https://example.org/sam');
    await page.getByLabel('Relevant Experience').fill('Ran a tool library for two years.');
    await page.getByLabel('Why this idea?').fill('My street throws away good lamps.');
    return sent;
};

test('the Apply form on an idea saves what people type', async ({ page }) => {
    const dialogs = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); return d.accept(); });
    const sent = await openForm(page, (route, all) => route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'a1', ...all.at(-1) }) }));
    await page.getByRole('button', { name: 'Send application' }).click();
    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0]).toContain('Application submitted');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ idea_id: IDEA.id, applicant_id: MEMBER.id, role_name: 'Organizer' });
    expect(sent[0].message).toBe('Why this idea: My street throws away good lamps.\n\nExperience: Ran a tool library for two years.\n\nLink: https://example.org/sam');
});

test('if an application does not save, the form says so and keeps the words', async ({ page }) => {
    const dialogs = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); return d.accept(); });
    await openForm(page, (route) => route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'no' }) }));
    await page.getByRole('button', { name: 'Send application' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'did not save' })).toBeVisible();
    await expect(page.getByLabel('Why this idea?')).toHaveValue('My street throws away good lamps.');
    expect(dialogs).toEqual([]);
});
