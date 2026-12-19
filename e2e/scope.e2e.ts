import { expect, test } from '@playwright/test';
import { watchForErrors } from './helpers';

/* The waveform screen at the top can be hidden to give the panels below more room. */

test('hiding the waveform keeps the note readout and start hint, and survives a refresh', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  const scope = page.locator('#scope');
  const toggle = page.getByRole('button', { name: /Hide waveform/ });
  await expect(scope).toBeVisible();
  const openHeight = (await page.locator('.screen').boundingBox())!.height;

  await toggle.click();
  await expect(scope).toBeHidden();
  await expect(page.locator('#startHint')).toBeVisible();
  await expect(page.locator('#voiceReadout')).toBeVisible();
  const closedHeight = (await page.locator('.screen').boundingBox())!.height;
  expect(closedHeight).toBeLessThan(openHeight - 100);
  // Hiding it is a view choice, not a change to the sound or loop, so there's nothing to undo.
  await expect(page.locator('#undoBtn')).toBeDisabled();

  // Playing a note still shows it in the readout while the waveform is hidden.
  await page.keyboard.press('z');
  await expect(page.locator('#noteReadout')).toHaveText(/^C4/);

  await page.reload();
  await expect(scope).toBeHidden();
  await page.getByRole('button', { name: /Show waveform/ }).click();
  await expect(scope).toBeVisible();
  await page.reload();
  await expect(scope).toBeVisible();
  expect(errors).toEqual([]);
});

test('dragging the bar under the waveform resizes it, and the size survives hiding and a refresh', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/');
  const scope = page.locator('#scope');
  const bar = page.getByRole('separator', { name: /Waveform height/ });
  const height = async () => (await scope.boundingBox())!.height;
  expect(await height()).toBe(180);

  const box = (await bar.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 100, { steps: 5 });
  await page.mouse.up();
  expect(await height()).toBe(280);

  // Dragging way past the limit stops at 60% of the window, so the controls stay reachable.
  const box2 = (await bar.boundingBox())!;
  await page.mouse.move(x, box2.y + 7);
  await page.mouse.down();
  await page.mouse.move(x, box2.y + 2000, { steps: 5 });
  await page.mouse.up();
  expect(await height()).toBe(480);

  // Arrow keys on the bar resize it without playing notes.
  await bar.focus();
  await bar.press('ArrowUp');
  expect(await height()).toBe(460);
  await expect(page.locator('#voiceReadout')).toHaveText('0 voices');
  await expect(page.locator('#undoBtn')).toBeDisabled();

  await page.getByRole('button', { name: /Hide waveform/ }).click();
  await expect(bar).toBeHidden();
  await page.reload();
  await page.getByRole('button', { name: /Show waveform/ }).click();
  expect(await height()).toBe(460);

  await bar.dblclick();
  expect(await height()).toBe(180);
  expect(errors).toEqual([]);
});
