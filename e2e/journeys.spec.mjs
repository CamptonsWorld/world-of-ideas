// The paths a visitor walks before and while joining (member journey audit,
// 2026-12-21). Every Supabase call is answered by e2e/stub.mjs.
import { test, expect } from '@playwright/test';
import { stubSite, IDEA } from './stub.mjs';

const sheet = (page) => page.getByRole('dialog');
const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);

test('a visitor sees ideas and a way to join', async ({ page }) => {
    await stubSite(page);
    await page.goto('/');
    await expect(page.getByText(IDEA.title).first()).toBeVisible();
    await page.getByRole('button', { name: 'Upvote' }).first().click();
    await expect(sheet(page)).toContainText('Join World of Ideas');
    await expect(sheet(page)).toContainText('Join to vote for the ideas you want to see happen.');
    noErrors(page);
});

test('keyboard users can vote too', async ({ page }) => {
    await stubSite(page);
    await page.goto('/');
    const up = page.getByRole('button', { name: 'Upvote' }).first();
    await up.focus();
    await page.keyboard.press('Enter');
    await expect(sheet(page)).toContainText('Join to vote for the ideas you want to see happen.');
});

test('Post asks a visitor to join first, and says why', async ({ page }) => {
    await stubSite(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Post', exact: true }).filter({ visible: true }).first().click();
    await expect(sheet(page)).toContainText('Join to share your idea');
});

test('a page link opens that page, not Home', async ({ page }) => {
    await stubSite(page);
    await page.goto('/?page=missions');
    await expect(page).toHaveTitle(/Globe/);
    await page.goto('/?page=library');
    await expect(page).toHaveTitle(/Library/);
    noErrors(page);
});

test('an idea link opens the idea', async ({ page }) => {
    await stubSite(page);
    await page.goto(`/?idea=${IDEA.id}`);
    await expect(page.getByRole('heading', { name: IDEA.title })).toBeVisible();
    noErrors(page);
});

test('signing in with Google comes back to the same idea', async ({ page }) => {
    const { oauth } = await stubSite(page);
    await page.goto(`/?idea=${IDEA.id}`);
    await expect(page.getByRole('heading', { name: IDEA.title })).toBeVisible();
    await page.getByRole('button', { name: 'Upvote' }).first().click();
    await expect(sheet(page)).toContainText('Join to vote');
    await sheet(page).getByText('18 or older').click();
    await sheet(page).getByRole('button', { name: 'Continue with Google' }).click();
    await expect.poll(() => oauth.length).toBe(1);
    const back = new URL(oauth[0]);
    expect(back.searchParams.get('idea')).toBe(IDEA.id);
});

test('email sign-in uses a password until email links are switched on', async ({ page }) => {
    await stubSite(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Log in' }).filter({ visible: true }).first().click();
    await expect(sheet(page).getByPlaceholder('Password')).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: 'Email me a link' })).toHaveCount(0);
    await expect(sheet(page).getByRole('button', { name: 'Forgot password?' })).toHaveCount(0);
});

test('with email links on, Forgot password leads to a reset form', async ({ page }) => {
    await stubSite(page, { flags: { email_links: 'on' } });
    await page.goto('/');
    await page.getByRole('button', { name: 'Log in' }).filter({ visible: true }).first().click();
    await sheet(page).getByRole('button', { name: 'Use a password' }).click();
    await sheet(page).getByRole('button', { name: 'Forgot password?' }).click();
    await expect(sheet(page)).toContainText('Reset your password');
    await expect(sheet(page).getByRole('button', { name: 'Email me a reset link' })).toBeVisible();
});

test('the main pages open without errors', async ({ page }) => {
    await stubSite(page);
    const pages = { needs: /Needs you/, groups: /Clubs/, people: /People/, library: /Library/, forum: /Forum/, start: /Start here/ };
    for (const [id, title] of Object.entries(pages)) {
        await page.goto(`/?page=${id}`);
        await expect(page, `/?page=${id}`).toHaveTitle(title);
        await page.waitForTimeout(400); // let late loads finish
    }
    noErrors(page);
});
