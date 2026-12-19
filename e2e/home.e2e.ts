import { expect, test } from '@playwright/test';
import { watchForErrors } from './helpers';

/* A friend trying the app couldn't tell Sound wasn't the only feature (2026-11-18), so a first visit
   opens on a welcome screen with a card for each tab. Returning visitors go straight to the app. */

test.use({ storageState: { cookies: [], origins: [] } }); // a first visit: nothing saved yet

test('a first visit shows the welcome screen; a card opens its tab, and the welcome stays away after a refresh', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  const home = page.locator('#home');
  await expect(home).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
  for (const hidden of ['.tab-bar', '#panel-sound', '.keys-wrap', '#playBtn']) await expect(page.locator(hidden)).toBeHidden();

  await page.getByRole('button', { name: /Build loops/ }).click();
  await expect(home).toBeHidden();
  await expect(page.locator('#tab-loops')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#grid')).toBeVisible();

  await page.reload();
  await expect(home).toBeHidden();
  await expect(page.locator('#tab-loops')).toHaveAttribute('aria-selected', 'true');
  expect(errors).toEqual([]);
});

test('clicking the Signal Garden title brings the welcome back, and each card opens the right tab', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  for (const [card, tab] of [['Play with sounds', 'sound'], ['Write sheet music', 'sheet'], ['Build loops', 'loops'], ['Play a piece', 'play']]) {
    await page.getByRole('button', { name: new RegExp(card) }).click();
    await expect(page.locator(`#tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator(`#panel-${tab}`)).toBeVisible();
    await page.getByRole('button', { name: 'Signal Garden' }).click();
    await expect(page.locator('#home')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('Space on the welcome screen does not start the hidden loop', async ({ page }) => {
  await page.goto('/');
  // The first card has focus, and Space on a button presses it; press Space with nothing focused instead.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: /Build loops/ }).click();
  await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'false');
});

test('a link straight to a tab skips the welcome', async ({ page }) => {
  await page.goto('/#sheet');
  await expect(page.locator('#home')).toBeHidden();
  await expect(page.locator('#panel-sheet')).toBeVisible();
});

test('the welcome screen has a card for each of the four tabs', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#home .home-card')).toHaveCount(await page.locator('.tabs [role=tab]').count()); // the tabs are hidden behind the welcome, so counted by markup
  await expect(page.locator('.home-sub')).toContainText('four parts');
});
