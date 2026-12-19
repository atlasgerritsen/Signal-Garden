import { expect, test, type Page } from '@playwright/test';
import { clearGrid, openAdvancedSettings, openLiveLoops, pickInstrument, saveLoopAs, watchForErrors } from './helpers';

/*
 * Undo and Redo: everything on screen except My loops can be undone, with the buttons beside
 * Reset sound or Cmd/Ctrl+Z, and redone with Shift+Cmd/Ctrl+Z.
 */

const cellsOn = (page: Page) => page.locator('#grid .cell.on');
const undoButton = (page: Page) => page.getByRole('button', { name: '↶ Undo' });
const redoButton = (page: Page) => page.getByRole('button', { name: '↷ Redo' });
const cutoff = (page: Page) => page.locator('#knob-cutoff');
const instrument = (page: Page) => page.locator('#presetMenu .preset-trigger');

async function pressUndo(page: Page) { await page.keyboard.press('ControlOrMeta+z'); }
async function pressRedo(page: Page) { await page.keyboard.press('ControlOrMeta+Shift+z'); }

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('Undo and Redo start greyed out', async ({ page }) => {
  await expect(undoButton(page)).toBeDisabled();
  await expect(redoButton(page)).toBeDisabled();
});

test('Atlas’s check: clear the grid, turn Cutoff, pick Flute, then undo all three and redo them', async ({ page }) => {
  const errors = watchForErrors(page);
  await openLiveLoops(page);
  const fullGrid = await cellsOn(page).count();
  expect(fullGrid).toBeGreaterThan(0);
  await clearGrid(page);
  await expect(cellsOn(page)).toHaveCount(0);

  await page.getByRole('tab', { name: 'Sound' }).click();
  const cutoffBefore = await cutoff(page).getAttribute('aria-valuetext');
  await cutoff(page).focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  const cutoffAfter = await cutoff(page).getAttribute('aria-valuetext');
  expect(cutoffAfter).not.toBe(cutoffBefore);
  await pickInstrument(page, 'Winds and brass', 'Flute');
  await expect(instrument(page)).toContainText('Flute');

  // Turning Cutoff had already made the instrument "Custom (edited)", so that comes back first.
  await pressUndo(page);
  await expect(instrument(page)).toContainText('Custom (edited)');
  await expect(cutoff(page)).toHaveAttribute('aria-valuetext', cutoffAfter!);
  // Each arrow press was its own step; undo them all to get back to the old Cutoff and Glass Lead.
  for (let i = 0; i < 5; i++) await pressUndo(page);
  await expect(cutoff(page)).toHaveAttribute('aria-valuetext', cutoffBefore!);
  await expect(instrument(page)).toContainText('Glass Lead');
  await pressUndo(page); // the melody comes back…
  await pressUndo(page); // …then the drums
  await openLiveLoops(page);
  await expect(cellsOn(page)).toHaveCount(fullGrid);
  await expect(undoButton(page)).toBeDisabled();

  await pressRedo(page);
  await pressRedo(page);
  await expect(cellsOn(page)).toHaveCount(0);
  for (let i = 0; i < 6; i++) await pressRedo(page);
  await expect(instrument(page)).toContainText('Flute');
  await expect(redoButton(page)).toBeDisabled();
  expect(errors).toEqual([]);
});

test('a whole dial drag is one undo step', async ({ page }) => {
  const before = await cutoff(page).getAttribute('aria-valuetext');
  const box = (await cutoff(page).boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x, y + i * 8);
  await page.mouse.up();
  await expect(cutoff(page)).not.toHaveAttribute('aria-valuetext', before!);
  await undoButton(page).click();
  await expect(cutoff(page)).toHaveAttribute('aria-valuetext', before!);
  await expect(undoButton(page)).toBeDisabled();
});

test('toggling grid cells undoes one cell at a time', async ({ page }) => {
  await openLiveLoops(page);
  const start = await cellsOn(page).count();
  const first = page.locator('#grid .cell:not(.on)').first();
  const label = (await first.getAttribute('aria-label'))!;
  await first.click();
  await page.locator('#grid .cell:not(.on)').first().click();
  await expect(cellsOn(page)).toHaveCount(start + 2);
  await undoButton(page).click();
  await expect(cellsOn(page)).toHaveCount(start + 1);
  await expect(page.getByRole('button', { name: label, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await undoButton(page).click();
  await expect(cellsOn(page)).toHaveCount(start);
});

test('picking a preset loop and changing the time signature can be undone', async ({ page }) => {
  await openLiveLoops(page);
  await page.locator('#patternChips').getByRole('button', { name: 'Funk' }).click();
  await expect(page.locator('#bpmReadout')).toHaveText('108 BPM');
  await openAdvancedSettings(page);
  await page.locator('#meterSel').selectOption('3/4');
  await pressUndo(page);
  await expect(page.locator('#meterSel')).toHaveValue('4/4');
  await pressUndo(page);
  await expect(page.locator('#bpmReadout')).toHaveText('118 BPM');
  await expect(page.locator('#patternChips').getByRole('button', { name: 'House' })).toHaveAttribute('aria-pressed', 'true');
});

test('a recorded layer can be undone and redone', async ({ page }) => {
  await openLiveLoops(page);
  await page.locator('#takeBars').selectOption('1');
  await page.locator('#countInSel').selectOption('0');
  await page.locator('#recordBtn').click();
  await page.keyboard.press('z');
  await expect(page.locator('#takeStatus')).toHaveText(/^Added Layer 1/, { timeout: 10_000 });
  await page.locator('#playBtn').click(); // stop the loop
  await expect(page.locator('#layerList .layer')).toHaveCount(1);
  await pressUndo(page);
  await expect(page.locator('#layerList .layer')).toHaveCount(0);
  await pressRedo(page);
  await expect(page.locator('#layerList .layer')).toHaveCount(1);
});

test('Clear all layers asks first, keeps the grid, and Undo brings the layers back', async ({ page }) => {
  await openLiveLoops(page);
  const layers = page.locator('#layerList .layer'), clearAll = page.getByRole('button', { name: 'Clear all layers' });
  await expect(clearAll).toBeHidden(); // nothing to clear yet
  await page.locator('#takeBars').selectOption('1');
  await page.locator('#countInSel').selectOption('0');
  for (const n of [1, 2]) {
    await page.locator('#recordBtn').click();
    // With the loop already playing, a take waits for the next bar, so play only once it's recording.
    await expect(page.locator('#takeStatus')).toHaveText(/Recording/, { timeout: 10_000 });
    await page.keyboard.press('z');
    await expect(page.locator('#takeStatus')).toHaveText(new RegExp(`^Added Layer ${n}`), { timeout: 10_000 });
  }
  await page.locator('#playBtn').click(); // stop the loop
  await expect(layers).toHaveCount(2);
  const paintedCells = await page.locator('#grid .cell.on').count();
  expect(paintedCells).toBeGreaterThan(0);

  await clearAll.click();
  await expect(page.getByRole('dialog')).toContainText('Clear all 2 layers?');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(layers).toHaveCount(2);

  await clearAll.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Clear all' }).click();
  await expect(layers).toHaveCount(0);
  await expect(clearAll).toBeHidden();
  await expect(page.locator('#takeStatus')).toHaveText('Cleared 2 layers. Undo brings them back.');
  await expect(page.locator('#grid .cell.on')).toHaveCount(paintedCells);

  await pressUndo(page);
  await expect(layers).toHaveCount(2);
});

test('Cmd/Ctrl+Z in the name box undoes typing, not the loop', async ({ page }) => {
  await openLiveLoops(page);
  await clearGrid(page);
  await page.locator('#loopName').click();
  await page.keyboard.type('Night');
  await pressUndo(page);
  await expect(cellsOn(page)).toHaveCount(0);
});

test('Undo doesn’t bring back or remove loops in My loops', async ({ page }) => {
  await openLiveLoops(page);
  await saveLoopAs(page, 'Kept');
  await expect(undoButton(page)).toBeDisabled(); // saving changed nothing on screen
  await clearGrid(page);
  await undoButton(page).click();
  await expect(page.locator('#savedLoops .chip')).toHaveText(['Kept']);
});
