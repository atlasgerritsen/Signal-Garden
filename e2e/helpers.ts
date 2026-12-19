import { expect, type Page } from '@playwright/test';

/** Collects anything the page throws or logs as an error, so a test can fail on it. */
export function watchForErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  return errors;
}

export async function openLiveLoops(page: Page) {
  await page.getByRole('tab', { name: /Live loops/ }).click();
}

/** Opens the folded-away panel on Live loops that holds Clock & key and Mix. */
export async function openAdvancedSettings(page: Page) {
  const panel = page.locator('#advancedSettings');
  if (!await panel.evaluate((d: HTMLDetailsElement) => d.open)) await panel.locator('summary').click();
}

/** Empties the Live loops grid with the Clear buttons by the Drums and Melody headings (two undo steps). */
export async function clearGrid(page: Page) {
  await page.getByRole('button', { name: 'Clear drums' }).click();
  await page.getByRole('button', { name: 'Clear melody' }).click();
}

export async function saveLoopAs(page: Page, name: string) {
  await page.locator('#loopName').fill(name);
  await page.getByRole('button', { name: 'Save loop' }).click();
}

/** Picks an instrument from the hover menu on the Sound tab and waits for any recordings to load. */
export async function pickInstrument(page: Page, category: string, instrument: string) {
  await page.locator('#presetMenu .preset-trigger').click();
  // Hover, the way a mouse user opens a category. (Clicking the category that is already open,
  // such as the current instrument's, closes it again.)
  await page.getByRole('menuitem', { name: category }).hover();
  await page.getByRole('menu', { name: category }).getByRole('menuitem', { name: new RegExp(`^${instrument}( ✓)?$`) }).click(); // ✓ marks the current one
  // Recorded instruments load their files the first time they are picked.
  await expect(page.locator('#instrumentStatus')).not.toHaveText(/Loading/, { timeout: 15_000 });
}
