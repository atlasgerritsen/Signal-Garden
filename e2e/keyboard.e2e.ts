import { expect, test, type Page } from '@playwright/test';
import { watchForErrors } from './helpers';

/* The on-screen keyboard: C4 to E6 where there's room, two on a phone. */

const keys = '#keyboard [data-midi]';

test('a wide screen shows C4 to E6, and the top keys play and are labelled', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/');
  await expect(page.locator(keys)).toHaveCount(29);
  await expect(page.locator('#octReadout')).toHaveText('C4–E6');
  const topKey = page.locator('#keyboard [data-midi="88"]'); // E6
  await expect(topKey.locator('.kl')).toHaveText('P');
  await topKey.click();
  await expect(page.locator('#noteReadout')).toHaveText(/^E6/);
  await page.keyboard.press('0'); // D♯6, a black key in the new half octave
  await expect(page.locator('#noteReadout')).toHaveText(/^D♯6/);
  // The computer keys still start at the bottom C.
  await page.keyboard.press('z');
  await expect(page.locator('#noteReadout')).toHaveText(/^C4/);
  expect(errors).toEqual([]);
});

test('a phone shows one octave so each key is wide enough to tap, and the octave buttons reach the rest', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.locator(keys)).toHaveCount(13);
  await expect(page.locator('#octReadout')).toHaveText('C4–C5');
  const whiteKey = (await page.locator('#keyboard .wk').first().boundingBox())!;
  expect(whiteKey.width).toBeGreaterThanOrEqual(36);
  await page.getByRole('button', { name: 'Octave up' }).click();
  await expect(page.locator('#octReadout')).toHaveText('C5–C6');
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Octave up' }).click();
  await expect(page.locator('#octReadout')).toHaveText('C7–C8');
});

test('the top key never goes past C8', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/');
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Octave up' }).click();
  await expect(page.locator('#octReadout')).toHaveText('C5–E7');
});

/* On a phone the keyboard used to sit 2–3 screens down, below everything else (2026-11-25); it's now pinned to the
   bottom of the screen with a button that folds it away (Atlas, 2026-11-29). */
const inView = (page: Page, selector: string) => page.locator(selector).evaluate((el) => {
  const r = el.getBoundingClientRect();
  return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1;
});

test('on a phone the keyboard stays on screen while the grid scrolls, and folding it away is remembered', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#loops');
  await page.locator('#grid').scrollIntoViewIfNeeded();
  expect(await inView(page, '#keyboard')).toBe(true);
  await page.locator('#keyboard [data-midi="60"]').click(); // and it plays from there
  await expect(page.locator('#noteReadout')).toHaveText(/^C4/);

  await page.getByRole('button', { name: '▾ Hide keys' }).click();
  await expect(page.locator('#keyboard')).toBeHidden();
  expect(await inView(page, '#keysFold')).toBe(true); // the slim bar to bring it back stays pinned
  await page.reload();
  await expect(page.locator('#keyboard')).toBeHidden();
  await page.getByRole('button', { name: '▴ Show keyboard' }).click();
  await expect(page.locator('#keyboard')).toBeVisible();
  // The recordings credit isn't pinned with the keys; it's at the very end of the page.
  await expect(page.locator('.keys-wrap .credit')).toHaveCount(0);
  await expect(page.locator('.credit')).toContainText('Salamander Grand Piano');
  expect(errors).toEqual([]);
});

test('on a laptop the keyboard stays where it was, with no fold button, even if it was folded on a phone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sw-keys-folded', '1'));
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/#loops');
  await expect(page.locator('#keysFold')).toBeHidden();
  await expect(page.locator('#keyboard')).toBeVisible();
  expect(await page.locator('.keys-wrap').evaluate((el) => getComputedStyle(el).position)).toBe('static');
  await expect(page.locator('.keys-wrap .credit')).toHaveCount(1);
});
