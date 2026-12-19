import { expect, test, type Page } from '@playwright/test';
import { PRESET_CATEGORIES } from '../src/theory';
import { openLiveLoops, pickInstrument, saveLoopAs, watchForErrors } from './helpers';

/*
 * Smoke tests: open Signal Garden in a real Chrome window and use it the way a person would.
 * Each test gets a fresh browser profile, so nothing here touches loops saved in your own Chrome.
 *
 * To check that sound comes out without anyone listening, a small script runs before the page
 * loads and taps every connection into the speakers with an analyser, so a test can measure
 * how loud the output is.
 */

declare global {
  interface Window { __outputTaps?: AnalyserNode[] }
}

const SILENT = 0.001; // peak level below which we call the output silent (1.0 is full scale)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__outputTaps = [];
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => unknown;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] instanceof AudioDestinationNode) {
        const tap = this.context.createAnalyser();
        tap.fftSize = 2048;
        connect.call(this, tap);
        window.__outputTaps!.push(tap);
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
  });
});

/** The loudest sample reaching the speakers over the next `ms` milliseconds. */
async function peakOutput(page: Page, ms = 400): Promise<number> {
  return page.evaluate(async (duration) => {
    const taps = window.__outputTaps ?? [];
    const buf = new Float32Array(2048);
    let peak = 0;
    const end = performance.now() + duration;
    while (performance.now() < end) {
      for (const tap of taps) {
        tap.getFloatTimeDomainData(buf);
        for (const v of buf) peak = Math.max(peak, Math.abs(v));
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    return peak;
  }, ms);
}

test('the page loads without errors', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await expect(page).toHaveTitle('Signal Garden');
  await expect(page.locator('.mark')).toHaveText('Signal Garden');
  await expect(page.locator('#keyboard')).not.toBeEmpty();
  expect(errors).toEqual([]);
});

test('pressing a computer key plays a note you can hear', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await page.keyboard.down('z');
  expect(await peakOutput(page)).toBeGreaterThan(SILENT);
  await page.keyboard.up('z');
  expect(errors).toEqual([]);
});

for (const { name: category, presets } of PRESET_CATEGORIES) {
  for (const instrument of presets) {
    test(`${instrument} makes a sound`, async ({ page }) => {
      const errors = watchForErrors(page);
      await page.goto('/');
      await page.keyboard.press('z'); // start audio, so recordings can be decoded
      await pickInstrument(page, category, instrument);
      await expect(page.locator('#instrumentStatus')).not.toHaveText(/Couldn’t load/);
      await page.keyboard.down('c');
      expect(await peakOutput(page)).toBeGreaterThan(SILENT);
      await page.keyboard.up('c');
      expect(errors).toEqual([]);
    });
  }
}

test('a preset loop plays and keeps playing', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await openLiveLoops(page);
  await page.locator('#patternChips').getByRole('button', { name: 'House' }).click();
  await page.locator('#playBtn').click();
  await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'true');
  expect(await peakOutput(page, 1500)).toBeGreaterThan(SILENT);
  await page.locator('#playBtn').click();
  await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('a saved loop is still there after a refresh', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await openLiveLoops(page);
  await page.locator('#patternChips').getByRole('button', { name: 'Boom bap' }).click();
  await saveLoopAs(page, 'Smoke test loop');
  await expect(page.locator('#savedLoopStatus')).toHaveText('Saved “Smoke test loop”.');

  // Reloading also saves the session, the same as closing the tab.
  await page.reload();
  await openLiveLoops(page);
  await page.locator('#savedLoops').getByRole('button', { name: 'Smoke test loop', exact: true }).click();
  await expect(page.locator('#savedLoopStatus')).toHaveText('Loaded “Smoke test loop”.');
  expect(errors).toEqual([]);
});

test('the Metronome switch clicks on its own, with no loop playing, and stops when switched off', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  const metronome = page.getByRole('button', { name: 'Metronome' });
  expect(await peakOutput(page, 300)).toBeLessThan(SILENT);
  await metronome.click();
  await expect(metronome).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#playBtn')).toHaveAttribute('aria-pressed', 'false');
  expect(await peakOutput(page, 1200)).toBeGreaterThan(SILENT); // at 118 BPM a beat is about half a second
  await metronome.click();
  await page.waitForTimeout(300);
  expect(await peakOutput(page, 1200)).toBeLessThan(SILENT);
  expect(errors).toEqual([]);
});
