import { expect, test, type Page } from '@playwright/test';
import { openAdvancedSettings, openLiveLoops, pickInstrument, saveLoopAs, watchForErrors } from './helpers';

/*
 * Unusual actions: keys, buttons and timing people don't usually try, changing things in the
 * middle of a take or an export, and unusual browsers. For each one, the app must not crash,
 * must not lose saved work, and must say what happened.
 */

const savedChips = (page: Page) => page.locator('#savedLoops .chip');
const heldKeys = (page: Page) => page.locator('#keyboard .down');
const playButton = (page: Page) => page.locator('#playBtn');
const recordButton = (page: Page) => page.locator('#recordBtn');
const exportWavButton = (page: Page) => page.locator('#exportBtn');
const takeStatus = (page: Page) => page.locator('#takeStatus');
const exportStatus = (page: Page) => page.locator('#exportStatus');

/** The first ten computer keys that play notes, lowest note first. */
const TEN_NOTE_KEYS = ['z', 's', 'x', 'd', 'c', 'v', 'g', 'b', 'h', 'n'];

/** Presses Record with the given take length and count-in (0 = off). */
async function startTake(page: Page, bars: '1' | '2' | '4' | '8', countIn: '0' | '1' | '2') {
  await page.locator('#takeBars').selectOption(bars);
  await page.locator('#countInSel').selectOption(countIn);
  await recordButton(page).click();
}

async function startWavExport(page: Page) {
  await exportWavButton(page).click();
  await expect(exportStatus(page)).toHaveText(/Exporting/);
}

test.describe('keys and buttons', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('holding ten keys at once plays ten notes, and letting go stops them all', async ({ page }) => {
    const errors = watchForErrors(page);
    for (const key of TEN_NOTE_KEYS) await page.keyboard.down(key);
    await expect(heldKeys(page)).toHaveCount(10);
    await expect(page.locator('#voiceReadout')).toHaveText('10 voices');
    for (const key of TEN_NOTE_KEYS) await page.keyboard.up(key);
    await expect(heldKeys(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('holding a key down plays one note, not a new one each time it repeats', async ({ page }) => {
    for (let i = 0; i < 5; i++) await page.keyboard.down('z'); // later presses arrive as auto-repeat
    await expect(page.locator('#voiceReadout')).toHaveText('1 voice');
    await page.keyboard.up('z');
  });

  test('typing a loop name plays no notes, and Space types a space instead of starting the loop', async ({ page }) => {
    await openLiveLoops(page);
    await page.locator('#loopName').click();
    await page.keyboard.type('zx cv');
    await expect(page.locator('#loopName')).toHaveValue('zx cv');
    await expect(page.locator('#voiceReadout')).toHaveText('0 voices');
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'false');
  });

  test('keys pressed while a dialog is open play nothing, and Esc keeps the loop', async ({ page }) => {
    await openLiveLoops(page);
    await saveLoopAs(page, 'Keep me');
    await page.getByRole('button', { name: 'Delete Keep me' }).click();
    await expect(page.locator('dialog h2')).toHaveText('Delete “Keep me”?');
    await page.keyboard.press('z');
    await page.keyboard.press('Space');
    await expect(page.locator('#voiceReadout')).toHaveText('0 voices');
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog')).toHaveCount(0);
    await expect(savedChips(page)).toHaveText(['Keep me']);
  });

  test('mashing Space during the count-in leaves Play and Record agreeing, and says the take was thrown away', async ({ page }) => {
    const errors = watchForErrors(page);
    await openLiveLoops(page);
    await startTake(page, '4', '1');
    for (let i = 0; i < 6; i++) await page.keyboard.press('Space');
    // The first press stopped the loop (and with it the take); the other five toggled it, ending on playing.
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(recordButton(page)).toHaveText('● Record');
    await expect(page.locator('#loopBadge')).toHaveText('▶ Playing');
    await expect(takeStatus(page)).toHaveText('The loop stopped, so that take was thrown away.');
    expect(errors).toEqual([]);
  });

  test('Space during a .wav export cancels it, and mashing Play afterwards is harmless', async ({ page }) => {
    const errors = watchForErrors(page);
    await openLiveLoops(page);
    await startWavExport(page);
    await page.keyboard.press('Space');
    await expect(exportStatus(page)).toHaveText('Export cancelled.');
    await expect(exportWavButton(page)).toHaveText('⤓ Export .wav');
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'false');
    for (let i = 0; i < 5; i++) await playButton(page).click();
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(exportWavButton(page)).toHaveText('⤓ Export .wav');
    expect(errors).toEqual([]);
  });

  test('Record can’t be pressed while a .wav export is running', async ({ page }) => {
    await openLiveLoops(page);
    await startWavExport(page);
    await expect(recordButton(page)).toBeDisabled();
    await exportWavButton(page).click(); // Cancel export
    await expect(recordButton(page)).toBeEnabled();
  });

  test('Export .wav can’t be pressed during a take, and says why', async ({ page }) => {
    await openLiveLoops(page);
    await startTake(page, '4', '1');
    await expect(exportWavButton(page)).toBeDisabled();
    await expect(exportWavButton(page)).toHaveAttribute('title', 'Finish or cancel the take first');
    await recordButton(page).click(); // Cancel take
    await expect(exportWavButton(page)).toBeEnabled();
  });
});

test.describe('changing things in the middle of a take', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await openLiveLoops(page);
  });

  test('changing the time signature throws the take away and says so', async ({ page }) => {
    const errors = watchForErrors(page);
    await startTake(page, '4', '1');
    await openAdvancedSettings(page);
    await page.locator('#meterSel').selectOption('3/4');
    await expect(takeStatus(page)).toHaveText('The time signature changed, so that take was thrown away.');
    await expect(recordButton(page)).toHaveText('● Record');
    expect(errors).toEqual([]);
  });

  test('turning the tempo up mid-take still adds the layer', async ({ page }) => {
    const errors = watchForErrors(page);
    await startTake(page, '1', '0');
    await page.keyboard.press('z');
    await page.locator('#knob-bpm').focus();
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowUp');
    await expect(takeStatus(page)).toHaveText(/^Added Layer 1/, { timeout: 10_000 });
    await expect(page.locator('#voiceReadout')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('switching instrument mid-take keeps the instrument the take started with', async ({ page }) => {
    const errors = watchForErrors(page);
    await startTake(page, '2', '0');
    await page.keyboard.down('z');
    await page.getByRole('tab', { name: 'Sound' }).click();
    await pickInstrument(page, 'Winds and brass', 'Flute');
    await page.keyboard.up('z');
    await openLiveLoops(page);
    await expect(takeStatus(page)).toHaveText(/^Added Layer 1/, { timeout: 15_000 });
    await expect(page.locator('#layerList .layer .hint')).toHaveText(/^Glass Lead · 2 bars/);
    expect(errors).toEqual([]);
  });

  test('loading a saved loop mid-take throws the take away and says so', async ({ page }) => {
    await saveLoopAs(page, 'Saved one');
    await startTake(page, '4', '1');
    await savedChips(page).filter({ hasText: 'Saved one' }).click();
    await expect(recordButton(page)).toHaveText('● Record');
    await expect(takeStatus(page)).toHaveText('You loaded “Saved one”, so that take was thrown away.');
  });
});

test.describe('the browser', () => {
  test('two tabs saving loops keep both loops', async ({ context }) => {
    const first = await context.newPage(), second = await context.newPage();
    for (const page of [first, second]) { await page.goto('/'); await openLiveLoops(page); }
    await saveLoopAs(first, 'From tab one');
    await saveLoopAs(second, 'From tab two');
    await first.reload();
    await openLiveLoops(first);
    await expect(savedChips(first)).toHaveText(['From tab one', 'From tab two']);
  });

  test('when storage is full, saving a loop says it couldn’t save', async ({ page }) => {
    const errors = watchForErrors(page);
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Storage is full', 'QuotaExceededError'); };
    });
    await page.goto('/');
    await openLiveLoops(page);
    await saveLoopAs(page, 'No room');
    await expect(page.locator('#savedLoopStatus')).toHaveText('Couldn’t save: this browser’s storage is full or turned off.');
    await expect(savedChips(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('with storage turned off entirely, the app still opens and plays', async ({ page }) => {
    const errors = watchForErrors(page);
    await page.addInitScript(() => {
      const blocked = () => { throw new DOMException('Storage is turned off', 'SecurityError'); };
      Object.defineProperty(window, 'localStorage', { get: blocked });
    });
    await page.goto('/');
    await page.keyboard.down('z');
    await expect(page.locator('#voiceReadout')).toHaveText('1 voice');
    await page.keyboard.up('z');
    expect(errors).toEqual([]);
  });

  test('refreshing in the middle of a .wav export leaves nothing stuck', async ({ page }) => {
    await page.goto('/');
    await openLiveLoops(page);
    await startWavExport(page);
    const errors = watchForErrors(page);
    await page.reload();
    await openLiveLoops(page);
    await expect(exportWavButton(page)).toHaveText('⤓ Export .wav');
    await expect(recordButton(page)).toBeEnabled();
    await expect(playButton(page)).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });

  test('on a phone-sized screen nothing sticks out sideways', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await openLiveLoops(page);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await expect(page.locator('#keyboard')).toBeVisible();
  });
});
