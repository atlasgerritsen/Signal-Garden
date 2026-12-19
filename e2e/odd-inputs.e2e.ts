import { expect, test, type Page } from '@playwright/test';
import { openLiveLoops, saveLoopAs, watchForErrors } from './helpers';

/*
 * Unusual and ambiguous inputs: names and files people don't usually give the app.
 * For each one, the app must not crash, must not lose saved work, and must say what happened.
 */

const savedChips = (page: Page) => page.locator('#savedLoops .chip');

/** Export the loop through the Export button and dialog; returns the file's name and text. */
async function exportLoop(page: Page, name: string) {
  await page.getByRole('button', { name: /Export loop/ }).click();
  await page.locator('dialog input').fill(name);
  const download = page.waitForEvent('download');
  await page.locator('dialog').getByRole('button', { name: 'Export' }).click();
  const file = await download;
  const text = await (await file.createReadStream()).toArray().then((parts) => Buffer.concat(parts).toString('utf8'));
  return { fileName: file.suggestedFilename(), text };
}

async function importFile(page: Page, name: string, contents: string | Buffer) {
  await page.locator('#importFileInput').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(contents) });
}

test.describe('loop names', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await openLiveLoops(page);
  });

  test('a name of only spaces is refused with a message', async ({ page }) => {
    const errors = watchForErrors(page);
    await saveLoopAs(page, '     ');
    await expect(page.locator('#savedLoopStatus')).toHaveText('Give your loop a name first.');
    await expect(savedChips(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a very long name is cut to 40 characters', async ({ page }) => {
    await saveLoopAs(page, 'x'.repeat(200));
    await expect(savedChips(page)).toHaveText('x'.repeat(40));
  });

  test('emoji and accented names are kept and survive a refresh', async ({ page }) => {
    await saveLoopAs(page, 'Café 🌧️ rain');
    await page.reload();
    await openLiveLoops(page);
    await expect(savedChips(page)).toHaveText('Café 🌧️ rain');
  });

  test('a name that looks like code is shown as plain text', async ({ page }) => {
    await saveLoopAs(page, '<b>bold</b><img src=x onerror=alert(1)>');
    await expect(savedChips(page)).toHaveText('<b>bold</b><img src=x onerror=alert(1)>');
    await expect(page.locator('#savedLoops b, #savedLoops img')).toHaveCount(0);
  });

  test('"test" when "Test" is saved asks first, and Cancel keeps "Test"', async ({ page }) => {
    await saveLoopAs(page, 'Test');
    await saveLoopAs(page, 'test');
    await expect(page.locator('dialog h2')).toHaveText('Replace “Test”?');
    await page.locator('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(savedChips(page)).toHaveText(['Test']);
  });

  test('a name of only symbols still exports with a usable file name', async ({ page }) => {
    const { fileName } = await exportLoop(page, '///***');
    expect(fileName).toBe('my-loop.loop.json');
  });

  test('accented letters stay in the exported file name', async ({ page }) => {
    const { fileName } = await exportLoop(page, 'Café noir');
    expect(fileName).toBe('Café noir.loop.json');
  });
});

test.describe('imported files', () => {
  let goodLoop = '';

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await openLiveLoops(page);
    await page.locator('#patternChips').getByRole('button', { name: 'Funk' }).click();
    goodLoop ||= (await exportLoop(page, 'Shared funk')).text;
  });

  const notOurs = /isn’t a Signal Garden sound, loop or score/;

  test('a photo renamed .json is turned away', async ({ page }) => {
    const errors = watchForErrors(page);
    await importFile(page, 'photo.json', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]));
    await expect(page.locator('#shareStatus')).toHaveText(notOurs);
    expect(errors).toEqual([]);
  });

  test('an empty file is turned away', async ({ page }) => {
    await importFile(page, 'empty.loop.json', '');
    await expect(page.locator('#shareStatus')).toHaveText(notOurs);
  });

  test('a half-written file is turned away and My loops is untouched', async ({ page }) => {
    await saveLoopAs(page, 'Keep me');
    await importFile(page, 'cut.loop.json', goodLoop.slice(0, goodLoop.length / 2));
    await expect(page.locator('#shareStatus')).toHaveText(notOurs);
    await expect(savedChips(page)).toHaveText(['Keep me']);
  });

  test('a file over 1 MB is turned away as too big', async ({ page }) => {
    await importFile(page, 'huge.loop.json', ' '.repeat(1_100_000));
    await expect(page.locator('#shareStatus')).toHaveText('huge.loop.json is too big to be a sound, loop or score file.');
  });

  test('a loop file imported on the Sound tab still imports, onto Live loops', async ({ page }) => {
    await page.getByRole('tab', { name: 'Sound' }).click();
    await importFile(page, 'shared.loop.json', goodLoop);
    await expect(page.getByRole('tab', { name: /Live loops/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#shareStatus')).toHaveText('Imported “Shared funk” and added it to My loops.');
  });

  test('importing the same loop twice asks before replacing', async ({ page }) => {
    await importFile(page, 'shared.loop.json', goodLoop);
    await importFile(page, 'shared.loop.json', goodLoop);
    await expect(page.locator('dialog h2')).toHaveText('Replace “Shared funk”?');
    await page.locator('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(savedChips(page)).toHaveText(['Shared funk']);
  });

  test('a file whose name is huge, code-like and emoji-filled is tidied, not broken', async ({ page }) => {
    const errors = watchForErrors(page);
    const file = JSON.parse(goodLoop);
    file.name = 'a' + '🎵'.repeat(30) + '<script>alert(1)</script>';
    await importFile(page, 'weird.loop.json', JSON.stringify(file));
    const chip = savedChips(page);
    await expect(chip).toHaveCount(1);
    const shown = await chip.textContent();
    expect(shown!.length).toBeLessThanOrEqual(40);
    // Cutting must not leave half an emoji behind (it shows as a � box).
    expect(shown).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    await expect(page.locator('#savedLoops script')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a file with nonsense settings imports with sensible ones', async ({ page }) => {
    const errors = watchForErrors(page);
    const file = JSON.parse(goodLoop);
    file.session.bpm = 99999;
    file.session.meter = 'banana';
    file.session.synth = { cutoff: -5, engine: 'kazoo' };
    await importFile(page, 'nonsense.loop.json', JSON.stringify(file));
    await expect(page.locator('#shareStatus')).toHaveText(/Imported/);
    await expect(page.locator('#bpmReadout')).not.toHaveText('99999 BPM');
    expect(errors).toEqual([]);
  });
});
