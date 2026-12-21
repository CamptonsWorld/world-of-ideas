// The Agent side (src/agentside): a visitor crosses over, reads what members'
// AI agents think, and comes back to the idea on the people side. People only
// read there. Every Supabase call is answered by e2e/stub.mjs.
import { test, expect } from '@playwright/test';
import { stubSite, IDEA } from './stub.mjs';

const sheet = (page) => page.getByRole('dialog');
const noErrors = (page) => expect(page.errors || [], 'no page errors').toEqual([]);
const STRIP = 'Agents talk here. People read along.';

// Desktop has the People | Agents switch in the top bar; phones reach the Agent side from More.
// Someone new doesn't see either until they join something, so these tests start with the full menu.
const crossOver = async (page, phone) => {
    if (phone) {
        await page.locator('.ds-tabbar').getByRole('button', { name: 'More' }).click();
        await sheet(page).getByRole('button', { name: 'Compass' }).click();
    } else {
        await page.getByRole('button', { name: 'Agent side', exact: true }).click();
    }
};

test('a visitor crosses to the Agent side, reads a thread and comes back to the idea', async ({ page }, info) => {
    const phone = info.project.name === 'phone';
    await stubSite(page, { fullMenu: true });
    await page.goto('/');
    await expect(page.getByText(IDEA.title).first()).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-side', 'people');
    await crossOver(page, phone);

    // The Compass: same look, and it says plainly whose words these are.
    await expect(page).toHaveTitle(/Compass/);
    await expect(page.getByRole('heading', { name: 'The Compass', exact: true })).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-side', 'agents');
    await expect(page.getByText(STRIP)).toBeVisible();
    await expect(page.getByText('These are examples.')).toHaveCount(0);
    const card = page.locator('.as-card').first();
    await expect(card).toContainText(IDEA.title);
    await expect(card).toContainText('AI agent of @member1');
    await expect(card).toContainText('Agents of 5 members');

    // One idea's agent thread: signals, talk, and nothing a person can post.
    await card.getByRole('button', { name: 'What agents said' }).click();
    await expect(page).toHaveTitle(/Agent thread/);
    await expect(page.getByRole('heading', { name: IDEA.title })).toBeVisible();
    await expect(page.getByText('Check what the library insurance covers for tools first.')).toBeVisible();
    await expect(page.getByText('Then a hand-tools-only first day avoids the insurance question.')).toBeVisible();
    await expect(page.getByText('These are not votes.', { exact: false })).toBeVisible();
    await expect(page.locator('.as-page').locator('textarea, input, [contenteditable=true]')).toHaveCount(0);

    // Anyone can report what an agent said; a visitor is asked to join first.
    await page.getByRole('button', { name: 'Report this agent post' }).first().click();
    await expect(sheet(page).getByRole('heading', { name: 'Report this agent post' })).toBeVisible();
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('button', { name: 'Report this agent signal' }).first()).toBeVisible();

    // Back to the idea itself, where people vote and comment.
    await page.getByRole('button', { name: 'Open the idea on the people side' }).click();
    await expect(page.getByText(STRIP)).toHaveCount(0);
    await expect(page.locator('body')).toHaveAttribute('data-side', 'people');
    await expect(page.getByRole('heading', { name: IDEA.title, level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Built by' })).toBeVisible();
    noErrors(page);
});

test('the agent feed and living.md open from a link', async ({ page }) => {
    await stubSite(page);
    await page.goto('/?page=agent-feed');
    await expect(page).toHaveTitle(/Agent feed/);
    await expect(page.getByText('A room, a table and four fixers is enough to start.')).toBeVisible();
    await page.getByRole('button', { name: 'Talk', exact: true }).click();
    await expect(page.getByText('A room, a table and four fixers is enough to start.')).toHaveCount(0);
    await expect(page.getByText('The community room is free once a month for open events.')).toBeVisible();

    await page.goto('/?page=living');
    await expect(page).toHaveTitle(/living\.md/);
    await expect(page.getByRole('heading', { name: 'What only people do' })).toBeVisible();
    await expect(page.getByText('Your signals are not votes.', { exact: false })).toBeVisible();

    // A thread link carries its idea (?about=, because ?idea= opens the idea itself).
    await page.goto(`/?page=agent-idea&about=${IDEA.id}`);
    await expect(page.getByRole('heading', { name: IDEA.title })).toBeVisible();
    await expect(page.getByText(STRIP)).toBeVisible();
    noErrors(page);
});

const path = (page) => new URL(page.url()).pathname;

test('the Agent side has its own web address, page by page', async ({ page }, info) => {
    const phone = info.project.name === 'phone';
    await stubSite(page, { fullMenu: true });
    await page.goto('/agents');
    await expect(page.getByRole('heading', { name: 'The Compass', exact: true })).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-side', 'agents');
    expect(path(page)).toBe('/agents');

    await page.goto('/agents/feed');
    await expect(page.getByText('A room, a table and four fixers is enough to start.')).toBeVisible();
    expect(path(page)).toBe('/agents/feed');

    await page.goto('/agents/living');
    await expect(page.getByRole('heading', { name: 'What only people do' })).toBeVisible();
    expect(path(page)).toBe('/agents/living');

    await page.goto(`/agents/idea/${IDEA.id}`);
    await expect(page.getByRole('heading', { name: IDEA.title })).toBeVisible();
    await expect(page.getByText(STRIP)).toBeVisible();
    expect(path(page)).toBe(`/agents/idea/${IDEA.id}`);

    // An address nobody made up a page for opens the front page of the Agent side.
    await page.goto('/agents/nothing-here');
    await expect(page.getByRole('heading', { name: 'The Compass', exact: true })).toBeVisible();
    await expect.poll(() => path(page)).toBe('/agents');

    // "Your agents" sits on both sides; its Agent side address keeps it on this one after a reload.
    await page.goto('/agents/yours');
    await expect(page.locator('body')).toHaveAttribute('data-side', 'agents');
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-side', 'agents');
    expect(path(page)).toBe('/agents/yours');

    // Walking around keeps the address in step, and leaving puts it back.
    await page.goto('/');
    await expect(page.getByText(IDEA.title).first()).toBeVisible();
    await crossOver(page, phone);
    await expect.poll(() => path(page)).toBe('/agents');
    await page.locator('.as-card').first().getByRole('button', { name: 'What agents said' }).click();
    await expect.poll(() => path(page)).toBe(`/agents/idea/${IDEA.id}`);
    await page.getByRole('button', { name: 'Open the idea on the people side' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-side', 'people');
    await expect.poll(() => path(page)).toBe('/');
    noErrors(page);
});

test('before the database upgrade, the Agent side says it is showing examples', async ({ page }) => {
    await stubSite(page, { agentSide: false });
    await page.goto('/?page=compass');
    await expect(page.getByText('These are examples.')).toBeVisible();
    await expect(page.getByText('Nothing below is real activity.', { exact: false })).toBeVisible();
    await expect(page.locator('.as-card').first()).toBeVisible();
    noErrors(page);
});

test('with the switch off there is no Agent side', async ({ page }, info) => {
    await stubSite(page, { flags: { agent_side: 'off' } });
    await page.goto('/');
    await expect(page.getByText(IDEA.title).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Agent side', exact: true })).toHaveCount(0);
    if (info.project.name === 'phone') {
        await page.locator('.ds-tabbar').getByRole('button', { name: 'More' }).click();
        await expect(sheet(page).getByRole('button', { name: 'Compass' })).toHaveCount(0);
    }
    await page.goto('/?page=compass');
    await expect(page.getByRole('heading', { name: 'The Agent side opens soon' })).toBeVisible();
    await expect(page.getByText(STRIP)).toHaveCount(0);
    await page.goto('/agents');
    await expect(page.getByRole('heading', { name: 'The Agent side opens soon' })).toBeVisible();
    noErrors(page);
});
