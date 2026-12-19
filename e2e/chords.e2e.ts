import { expect, test } from '@playwright/test';
import { watchForErrors } from './helpers';

/* The chord reference sheet above the keyboard (Atlas, 2026-11-26): pick a chord, see and play its keys. */
test('the chord sheet lights up the keys of the picked chord and names the computer keys', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Chords & songs' });
  const sheet = page.getByRole('region', { name: 'Chords and songs' });
  const lit = page.locator('#keyboard .key-hint');
  await expect(sheet).toBeHidden();

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(sheet.getByRole('group', { name: 'Major chords' }).getByRole('button')).toHaveCount(12);
  await expect(sheet.getByRole('group', { name: 'Minor chords' }).getByRole('button')).toHaveCount(12);
  await expect(lit).toHaveCount(0);

  await sheet.getByRole('button', { name: 'C major' }).click();
  await expect(sheet.getByRole('button', { name: 'C major' })).toHaveAttribute('aria-pressed', 'true');
  await expect(lit).toHaveCount(3);
  await expect(page.locator('#chordDetail')).toHaveText('C major: C · E · G. Press the lit keys together, or Z C B on your computer keyboard.');

  await sheet.getByRole('button', { name: 'A minor' }).click();
  await expect(page.locator('#chordDetail')).toContainText('A minor: A · C · E');
  await expect(sheet.getByRole('button', { name: 'C major' })).toHaveAttribute('aria-pressed', 'false');
  // The lit keys are the ones the computer letters play.
  for (const letter of ['n', 'q', 'e']) {
    await page.keyboard.down(letter);
    await expect(page.locator('#keyboard .key-hint.down')).toHaveCount(1);
    await page.keyboard.up(letter);
  }

  // Shifting the octave moves the lit keys with it; closing the sheet clears them.
  const before = await lit.evaluateAll((keys) => keys.map((k) => Number((k as HTMLElement).dataset.midi)));
  await page.getByRole('button', { name: 'Octave up' }).click();
  const after = await lit.evaluateAll((keys) => keys.map((k) => Number((k as HTMLElement).dataset.midi)));
  expect(after).toEqual(before.map((m) => m + 12));
  await toggle.click();
  await expect(sheet).toBeHidden();
  await expect(lit).toHaveCount(0);
  expect(errors).toEqual([]);
});

/* Songs on the same sheet (Atlas, 2026-11-26): follow along one note at a time. */
test('a song lights up the next key, and playing it moves on to the one after', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Chords & songs' }).click();
  const sheet = page.getByRole('region', { name: 'Chords and songs' });
  await sheet.getByRole('button', { name: 'Songs' }).click();
  await expect(sheet.getByRole('group', { name: 'Major chords' })).toBeHidden();
  await sheet.getByRole('button', { name: 'Twinkle Twinkle Little Star' }).click();

  const lit = page.locator('#keyboard .key-hint'), status = page.locator('#songStatus');
  const litMidi = () => lit.evaluate((k) => Number((k as HTMLElement).dataset.midi));
  await expect(status).toHaveText('Note 1 of 42: press the lit key, or Z on your computer keyboard.');
  await expect(lit).toHaveCount(1);
  expect(await litMidi()).toBe(60); // C4

  // A wrong key doesn't move on; the right ones do, from the computer keyboard or the screen.
  await page.keyboard.press('x');
  await expect(status).toContainText('Note 1 of 42');
  await page.keyboard.press('z');
  await expect(status).toContainText('Note 2 of 42');
  await page.keyboard.press('z');
  await expect(status).toHaveText('Note 3 of 42: press the lit key, or B on your computer keyboard.');
  expect(await litMidi()).toBe(67); // G4
  await lit.click();
  await expect(status).toContainText('Note 4 of 42');
  await expect(page.locator('#songTune .song-note.played')).toHaveCount(3);
  await expect(page.locator('#songTune .song-note.current')).toHaveText(/G\s*B/);

  await sheet.getByRole('button', { name: 'Start over' }).click();
  await expect(status).toContainText('Note 1 of 42');

  // Playing a whole song through says so and lights nothing.
  await sheet.getByRole('button', { name: 'Mary Had a Little Lamb' }).click();
  for (let i = 0; i < 26; i++) {
    const letter = await page.locator('#songTune .song-note.current kbd').textContent();
    await page.keyboard.press(letter!.toLowerCase());
  }
  await expect(status).toHaveText('You played all of Mary Had a Little Lamb! Start over, or pick another song.');
  await expect(lit).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('on a phone the Chords & songs button stays hidden for now (laptop first)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.locator('#octReadout')).toBeVisible();
  await expect(page.locator('#chordsToggle')).toBeHidden();
});
