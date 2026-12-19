import { expect, test } from '@playwright/test';
import { watchForErrors } from './helpers';

/* The app grew past what a newcomer can take in at a glance (2026-11-29), so the welcome screen has a
   Take the tour button that walks through each tab, pointing at one control at a time. */

test.use({ storageState: { cookies: [], origins: [] } }); // a first visit, so the welcome screen shows

test('the tour walks through every tab from the welcome screen and can be finished', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Take the tour' }).click();
  const card = page.getByRole('dialog', { name: 'Four parts, four tabs' });
  await expect(card).toBeVisible();
  await expect(page.locator('#home')).toBeHidden();
  await expect(page.locator('.tour-count')).toHaveText(/^Step 1 of \d+$/);

  const seen = new Set<string>();
  const next = page.locator('#tourNext');
  while (await next.textContent() !== 'Finish') {
    seen.add((await page.locator('[role=tab][aria-selected=true]').getAttribute('id'))!);
    await next.click();
  }
  seen.add((await page.locator('[role=tab][aria-selected=true]').getAttribute('id'))!);
  expect([...seen]).toEqual(['tab-sound', 'tab-loops', 'tab-sheet', 'tab-play']);

  await next.click();
  await expect(page.locator('.tour-card, .tour-spot')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Back goes to the step before, and Escape ends the tour and folds Advanced settings away again', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Take the tour' }).click();
  const next = page.locator('#tourNext');
  while (await page.locator('#tourTitle').textContent() !== 'Advanced settings') await next.click();
  await expect(page.locator('#advancedSettings')).toHaveAttribute('open', '');

  await page.locator('#tourBack').click();
  await expect(page.locator('#tourTitle')).toHaveText('Save your loops');
  await expect(page.locator('#advancedSettings')).not.toHaveAttribute('open');

  await next.click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.tour-card')).toHaveCount(0);
  await expect(page.locator('#advancedSettings')).not.toHaveAttribute('open');
});

test('each tab has its own tips button that tours just that tab', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/#loops');
  const tips = page.locator('#tabTourBtn');
  await expect(tips).toHaveText('? Live loops tips');
  await tips.click();
  await expect(page.locator('#tourTitle')).toHaveText('Start from a loop');
  await expect(page.locator('.tour-count')).toHaveText('Step 1 of 6');
  const next = page.locator('#tourNext');
  while (await next.textContent() !== 'Finish') {
    await expect(page.locator('#tab-loops')).toHaveAttribute('aria-selected', 'true');
    await next.click();
  }
  await next.click();
  await expect(page.locator('.tour-card')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Sheet music' }).click();
  await expect(tips).toHaveText('? Sheet music tips');
  await tips.click();
  await expect(page.locator('#tourTitle')).toHaveText('Write sheet music');
  expect(errors).toEqual([]);
});
