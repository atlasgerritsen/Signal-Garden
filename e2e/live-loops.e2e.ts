import { expect, test } from '@playwright/test';
import { clearGrid, openLiveLoops, saveLoopAs, watchForErrors } from './helpers';

/* Clock & key and Mix are folded into "Advanced settings" so the grid and Studio sit higher
   (Atlas, 2026-11-12). Loops and My loops stay in view, since that's how people start a beat. */

test('Advanced settings starts closed, keeps the presets in view, and remembers being opened', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await openLiveLoops(page);
  const advanced = page.getByText('Advanced settings');
  // The browser reports the panel opening or closing a moment after the click, so wait for the
  // choice to be saved before refreshing, as any person would.
  const saved = (choice: string) => expect.poll(() => page.evaluate(() => localStorage.getItem('sw-advanced'))).toBe(choice);
  const tempo = page.locator('#k-clock'), meter = page.locator('#meterSel'), drums = page.locator('#drumsToggle');

  await expect(advanced).toBeVisible();
  for (const hidden of [tempo, meter, drums]) await expect(hidden).toBeHidden();
  await expect(page.locator('#patternChips').getByRole('button', { name: 'House' })).toBeVisible();
  await expect(page.locator('#loopName')).toBeVisible();

  // While closed, the bar shows the current settings and keeps up when a preset loop changes them.
  const summary = page.locator('#advancedSummary');
  await expect(summary).toHaveText('118 BPM · 4/4 · Swing 10% · C minor pentatonic · Drums 80% · Melody 80%');
  await page.locator('#patternChips').getByRole('button', { name: 'Trap' }).click();
  const trapBpm = (await page.locator('#bpmReadout').textContent())!;
  expect(trapBpm).not.toBe('118 BPM');
  await expect(summary).toContainText(trapBpm);
  await expect(page.getByText('▾ Show settings')).toBeVisible();

  await advanced.click();
  for (const shown of [tempo, meter, drums]) await expect(shown).toBeVisible();
  await expect(page.getByText('▴ Hide settings')).toBeVisible();
  await expect(page.getByText('▾ Show settings')).toBeHidden();
  await page.locator('#drumsToggle').click();
  await expect(summary).toContainText('Drums off');

  await saved('open');
  await page.reload();
  await openLiveLoops(page);
  await expect(meter).toBeVisible();
  await advanced.click();
  await expect(meter).toBeHidden();
  await saved('closed');
  await page.reload();
  await openLiveLoops(page);
  await expect(meter).toBeHidden();
  expect(errors).toEqual([]);
});

test('the Record button at the top records a layer from the Sound tab, in step with the Studio one', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await openLiveLoops(page);
  await page.locator('#takeBars').selectOption('1');
  await page.locator('#countInSel').selectOption('0');
  await page.getByRole('tab', { name: 'Sound' }).click();

  const topRecord = page.locator('#headerRecordBtn');
  await topRecord.click();
  await expect(topRecord).toHaveText('Cancel take');
  await expect(page.locator('#recordBtn')).toHaveText('Cancel take');
  await page.keyboard.press('z');
  await expect(page.locator('#takeStatus')).toHaveText(/^Added Layer 1/, { timeout: 10_000 });
  await expect(topRecord).toHaveText('● Record');
  await page.locator('#playBtn').click(); // stop the loop

  await openLiveLoops(page);
  await expect(page.locator('#layerList .layer')).toHaveCount(1);
  expect(errors).toEqual([]);
});

/* The Live loops tab used to carry two unlabelled dots; a classmate asked what they meant (2026-11-18). */
test('the Live loops tab says in words when the loop is playing or recording, and nothing otherwise', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  const badge = page.locator('#loopBadge');
  await expect(badge).toBeHidden();
  await page.locator('#playBtn').click();
  await expect(badge).toHaveText('▶ Playing');
  await page.locator('#headerRecordBtn').click();
  await expect(badge).toHaveText('● Rec');
  await page.locator('#headerRecordBtn').click(); // Cancel take
  await expect(badge).toHaveText('▶ Playing');
  await page.locator('#playBtn').click();
  await expect(badge).toBeHidden();
  expect(errors).toEqual([]);
});

/* Clear grid used to sit in the tab bar, far above the grid (Atlas, 2026-11-18). Each section now has its own Clear. */
test('Clear by the Drums heading empties only the drums; Clear by Melody only the melody; Undo brings them back', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await openLiveLoops(page);
  await expect(page.locator('#resetBtn')).toBeHidden(); // no Clear grid up in the tab bar any more
  const drums = page.locator('#grid .cell.drum.on'), melody = page.locator('#grid .cell.mel.on');
  const melodyCount = await melody.count();
  expect(await drums.count()).toBeGreaterThan(0);
  expect(melodyCount).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Clear drums' }).click();
  await expect(drums).toHaveCount(0);
  await expect(melody).toHaveCount(melodyCount);
  await page.getByRole('button', { name: 'Clear melody' }).click();
  await expect(melody).toHaveCount(0);
  await page.locator('#undoBtn').click();
  await expect(melody).toHaveCount(melodyCount);

  // Clear all empties both sections in one step, and one Undo brings both back.
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.locator('#grid .cell.on')).toHaveCount(0);
  await page.locator('#undoBtn').click();
  await expect(melody).toHaveCount(melodyCount);
  await expect(drums).toHaveCount(0);

  // Send, Clear and Clear all line up with the first step column and are the height of a cell
  // (Send and Clear one cell wide, Clear all two), at Atlas's request.
  const firstCell = (await page.locator('#grid .cell').first().boundingBox())!;
  for (const name of ['Send drums', 'Clear drums', 'Send melody', 'Clear melody', 'Clear all']) {
    const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
    expect(Math.abs(box.height - firstCell.height), name).toBeLessThan(1);
    expect(Math.abs(box.width - (name === 'Clear all' ? 2 * firstCell.width + 3 : firstCell.width)), name).toBeLessThan(1.5);
  }
  for (const name of ['Send drums', 'Send melody', 'Clear all']) {
    expect(Math.abs((await page.getByRole('button', { name, exact: true }).boundingBox())!.x - firstCell.x), name).toBeLessThan(1);
  }

  // The tab-bar button still resets the sound on Sound.
  await page.getByRole('tab', { name: 'Sound' }).click();
  await expect(page.locator('#resetBtn')).toHaveText('Reset sound');
  expect(errors).toEqual([]);
});

test('clearing one section keeps the loop name; clearing both starts a new loop', async ({ page }) => {
  await page.goto('/');
  await openLiveLoops(page);
  await saveLoopAs(page, 'Mine');
  await page.getByRole('button', { name: 'Clear drums' }).click();
  await expect(page.locator('#loopName')).toHaveValue('Mine');
  await clearGrid(page);
  await expect(page.locator('#loopName')).toHaveValue('');
});

/* On a phone the grid is wider than the screen, and swiping on it paints, so steps 9–16 were out
   of reach (found 2026-11-25). Buttons above the grid switch which steps are in view. */
test('on a phone, the step buttons bring steps 9–16 into view so they can be painted', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await openLiveLoops(page);
  const pager = page.getByRole('group', { name: 'Which steps to show' });
  const firstHalf = pager.getByRole('button', { name: 'Steps 1–8' }), secondHalf = pager.getByRole('button', { name: 'Steps 9–16' });
  await expect(firstHalf).toHaveAttribute('aria-pressed', 'true');
  const step12 = page.getByRole('button', { name: 'Snare step 12', exact: true });
  await expect(step12).not.toBeInViewport();
  // A single cell is too narrow on a phone for "♪ Send" to fit, so Send and Clear take two cells each.
  const cellWidth = (await page.getByRole('button', { name: 'Kick step 1', exact: true }).boundingBox())!.width;
  for (const name of ['Send drums', 'Clear drums', 'Send melody', 'Clear melody']) {
    const button = page.getByRole('button', { name, exact: true });
    expect((await button.boundingBox())!.width, `${name} should be wider than one cell`).toBeGreaterThan(cellWidth * 1.5);
    expect(await button.evaluate((b) => b.scrollWidth <= b.clientWidth), `${name} label should not be cut off`).toBe(true);
  }

  await secondHalf.click();
  await expect(secondHalf).toHaveAttribute('aria-pressed', 'true');
  await expect(step12).toBeInViewport();
  // Send and Clear come along, lined up over the first step in view.
  for (const name of ['Send drums', 'Clear drums', 'Send melody', 'Clear melody', 'Clear all']) await expect(page.getByRole('button', { name, exact: true })).toBeInViewport();
  // The grid slides over smoothly, so wait for it to settle before comparing positions.
  const left = async (name: string) => Math.round((await page.getByRole('button', { name, exact: true }).boundingBox())!.x);
  await expect.poll(async () => await left('Kick step 9') - await left('Send drums')).toBe(0);
  // The row labels stay beside the cells, so you can still tell which row is which.
  await expect(page.locator('#grid .rl', { hasText: 'Snare' })).toBeInViewport();
  const wasOn = await step12.getAttribute('aria-pressed');
  await step12.click();
  await expect(step12).toHaveAttribute('aria-pressed', wasOn === 'true' ? 'false' : 'true');

  await firstHalf.click();
  await expect(firstHalf).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('on a wide screen the whole bar fits, so there are no step buttons', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await openLiveLoops(page);
  await expect(page.locator('#grid')).toBeVisible();
  await expect(page.locator('#stepPager')).toBeHidden();
});

test('on a phone the grid has its own Play loop beside the step pages, in step with the one at the top', async ({ page }) => {
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('/#loops');
    const gridPlay = page.locator('#gridPlayBtn'), topPlay = page.locator('#playBtn');
    await expect(gridPlay).toHaveText('Play loop');
    await gridPlay.click();
    await expect(gridPlay).toHaveText('Stop loop');
    await expect(topPlay).toHaveAttribute('aria-pressed', 'true');
    // It's still on screen, whole, on the second page of steps.
    await page.getByRole('button', { name: 'Steps 9–16' }).click();
    const box = (await gridPlay.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await topPlay.click();
    await expect(gridPlay).toHaveText('Play loop');
    await expect(gridPlay).toHaveAttribute('aria-pressed', 'false');
  }
});

test('on a laptop, where the Play button and Space are at hand, the grid has no second Play button', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/#loops');
  await expect(page.locator('#grid')).toBeVisible();
  await expect(page.locator('#gridPlayBtn')).toBeHidden();
});
