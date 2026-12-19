import { expect, test, type Page } from '@playwright/test';
import { openLiveLoops, watchForErrors } from './helpers';

/* The Sheet music tab is a score of its own (Atlas, 2026-11-16): Live loops sends its melody and
   layers into it with "Send to sheet music", and after that editing either doesn't change the other. */

const gridCells = (page: Page) => page.locator('#grid .cell.mel.on').count();
const sheetTab = (page: Page) => page.getByRole('tab', { name: 'Sheet music' });
const staff = (page: Page, i: number) => page.locator(`g.staff[data-staff="part-${i}"]`);
/** A staff's row in the Layers menu: show it, its instrument, clef, Mute and remove. */
const layerRow = (page: Page, i: number) => page.locator(`.layer-row[data-layer="part-${i}"]`);
/** What each layer is called in the Layers menu: the name typed in its box, or the clef shown greyed in it. */
const layerTitles = (page: Page) => page.locator('.layer-title').evaluateAll((boxes) => boxes.map((b) => (b as HTMLInputElement).value || (b as HTMLInputElement).placeholder));
/** Opens the View menu (zoom and spacing) under the top bar's View button. */
async function openView(page: Page) {
  if (!await page.locator('#sheetViewMenu').evaluate((d: HTMLDetailsElement) => d.open)) await page.locator('#sheetViewMenu summary').click();
}
async function openLayers(page: Page) {
  if (!await page.locator('#sheetLayersMenu').evaluate((d: HTMLDetailsElement) => d.open)) await page.locator('#sheetLayersMenu summary').click();
}

async function sendLoop(page: Page, name: string) {
  await openLiveLoops(page);
  await page.locator('#patternChips').getByRole('button', { name }).click();
  await page.getByRole('button', { name: '♪ Send to sheet music' }).click();
}

/** Where on the screen a step of a staff's first bar is, at its middle line. */
async function staffPoint(page: Page, i: number, step: number) {
  // Late-loading fonts reflow the text above the staff, so measure once they're in.
  await page.evaluate(() => document.fonts.ready);
  await staff(page, i).locator('.staff-line').first().evaluate((l) => l.scrollIntoView({ block: 'center' }));
  return staff(page, i).evaluate((g: SVGGElement, step) => {
    const lines = [...g.querySelectorAll('.staff-line')].slice(0, 5).map((l) => +l.getAttribute('y1')!);
    // The first system's bar lines, after the opening one.
    const bars = [...g.querySelectorAll('.bar-line')].filter((l) => +l.getAttribute('y1')! === lines[0]).map((l) => +l.getAttribute('x1')!).filter((x) => x > 10);
    const barStart = Math.max(...[...g.querySelectorAll('.time-sig')].map((t) => +t.getAttribute('x')!)) + 16;
    const stepW = (Math.min(...bars) - barStart - 28) / 16;
    // From the staff's own drawing units to the screen, past the name margin and at the page's zoom.
    const onScreen = new DOMPoint(barStart + 14 + (step + .5) * stepW, lines[2]).matrixTransform(g.getScreenCTM()!);
    return { x: onScreen.x, y: onScreen.y };
  }, step);
}

test('Send to sheet music writes the loop in its key, and editing the score leaves the grid alone', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sendLoop(page, 'Bossa nova');
  await expect(sheetTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(layerRow(page, 0).locator('.layer-title')).toHaveAttribute('placeholder', 'Drums');
  await expect(layerRow(page, 1).locator('.layer-title')).toHaveAttribute('placeholder', 'Bass'); // Bossa nova's guitar sits low
  await expect(page.locator('#sheetBars')).toHaveText('16'); // a 1-bar loop lands on a 16-bar page
  await expect(staff(page, 1).locator('.head')).toHaveCount(19); // every cell of the guitar chords
  await expect(staff(page, 1).locator('.accidental')).toHaveCount(0); // D dorian: no sharps or flats
  await expect(page.locator('#sheetTempo')).toHaveValue('62');

  const cells = await gridCells(page);
  // A sixteenth, so it can go just after the first beat (a quarter would land on the beat, where a chord already is).
  await page.getByRole('button', { name: 'Sixteenth note' }).click();
  const spot = await staffPoint(page, 1, 1);
  await page.mouse.click(spot.x, spot.y);
  await expect(staff(page, 1).locator('.head')).toHaveCount(20);
  expect(await gridCells(page)).toBe(cells);
  expect(errors).toEqual([]);
});

test('sending again asks first, and Append adds the loop after the last bar with notes', async ({ page }) => {
  await page.goto('/');
  await sendLoop(page, 'House');
  await expect(page.locator('#sheetBars')).toHaveText('16');
  const heads = await staff(page, 1).locator('.head').count();
  await sendLoop(page, 'House');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button')).toHaveText(['Cancel', 'Add as new staves', 'Replace', 'Append']);
  await expect(dialog).toContainText('after bar 1');
  await dialog.getByRole('button', { name: 'Append' }).click();
  await expect(page.locator('#sheetBars')).toHaveText('16'); // bar 2 was already there, empty
  await expect(staff(page, 1).locator('.head')).toHaveCount(heads * 2);
  await expect(page.locator('#sheetStatus')).toContainText('Appended');
});

test('the toolbar sets the length of new and selected notes, and Rest moves notes along', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sheetTab(page).click();
  await page.getByRole('button', { name: 'Quarter note' }).click();
  const first = await staffPoint(page, 0, 0);
  await page.mouse.click(first.x, first.y);
  await expect(staff(page, 0).locator('.head')).toHaveCount(1);
  await expect(page.locator('#sheetStatus')).toContainText('quarter');

  // The new note is selected: Eighth changes it.
  await page.getByRole('button', { name: 'Eighth note' }).click();
  await expect(page.locator('#sheetStatus')).toContainText('Selected a note in Treble: eighth');
  await expect(page.getByRole('button', { name: 'Eighth note' })).toHaveAttribute('aria-pressed', 'true');

  // A rest before it moves it later.
  const x = () => staff(page, 0).locator('.head').first().evaluate((h) => +h.getAttribute('cx')!);
  const before = await x();
  await page.getByRole('button', { name: /Rest/ }).click();
  await expect.poll(x).toBeGreaterThan(before);
  await page.getByRole('button', { name: /Undo/ }).click();
  await expect.poll(x).toBeCloseTo(before, 0);
  expect(errors).toEqual([]);
});

test('recording on the Sheet music tab writes into the score; a Studio take on Live loops does not', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sheetTab(page).click();
  await page.locator('#sheetTempo').fill('180');
  await page.locator('#sheetTempo').press('Enter');
  await page.locator('#sheetRecordBtn').click();
  await expect(page.locator('#sheetStatus')).toContainText('Recording into Treble', { timeout: 5_000 });
  await page.keyboard.down('z'); await page.waitForTimeout(200); await page.keyboard.up('z');
  await page.waitForTimeout(400);
  await page.keyboard.down('b'); await page.waitForTimeout(200); await page.keyboard.up('b');
  await page.locator('#sheetRecordBtn').click();
  // Counted from the status, not the note heads: on a busy computer a key can be let go a little late, and a
  // note that then crosses a beat is rightly drawn as two tied heads (found 2026-11-29 by running this 60 times at once).
  await expect(page.locator('#sheetStatus')).toContainText('Wrote 2 notes into Treble');
  const heads = await staff(page, 0).locator('.head').count();
  expect(heads).toBeGreaterThanOrEqual(2);

  await openLiveLoops(page);
  await page.locator('#takeBars').selectOption('1');
  await page.locator('#countInSel').selectOption('0');
  await page.locator('#recordBtn').click();
  await expect(page.locator('#takeStatus')).toContainText('Recording', { timeout: 5_000 });
  await page.keyboard.down('c'); await page.waitForTimeout(150); await page.keyboard.up('c');
  await expect(page.locator('#takeStatus')).toContainText('Added Layer 1', { timeout: 5_000 });
  await page.locator('#playBtn').click();
  await sheetTab(page).click();
  await expect(staff(page, 0).locator('.head')).toHaveCount(heads); // still just the two notes written in
  await expect(staff(page, 1)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('each staff can switch clef, and the choice survives a refresh', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sendLoop(page, 'House'); // a low melody, so Auto picks bass clef
  await openLayers(page);
  const clef = layerRow(page, 1).getByRole('combobox', { name: /^Clef for / });
  const clefGlyph = () => staff(page, 1).locator('text.glyph').first().textContent();
  await expect(clef.locator('option').first()).toHaveText('Auto (bass)');
  expect(await clefGlyph()).toBe('\u{1D122}');

  await clef.selectOption('treble');
  await expect.poll(clefGlyph).toBe('\u{1D11E}');
  await page.reload();
  await sheetTab(page).click();
  await openLayers(page);
  await expect(layerRow(page, 1).getByRole('combobox', { name: /^Clef for / })).toHaveValue('treble');
  await layerRow(page, 1).getByRole('combobox', { name: /^Clef for / }).selectOption('auto');
  await expect.poll(clefGlyph).toBe('\u{1D122}');
  expect(errors).toEqual([]);
});

test('the drums come over as a drum staff, and each section can be sent on its own', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sendLoop(page, 'Funk');
  const drums = staff(page, 0);
  await expect(layerRow(page, 0).locator('.layer-title')).toHaveAttribute('placeholder', 'Drums');
  await expect(drums.locator('.head')).toHaveCount(26); // 4 kicks, 4 snares, 16 hats, 2 open hats
  await expect(drums.locator('.xhead')).toHaveCount(18); // hats are written with x heads
  await openLayers(page);
  await expect(layerRow(page, 0).locator('.clef-choice')).toBeHidden(); // always the percussion clef
  await expect(layerRow(page, 0)).toContainText('Drum kit');

  // Just the melody, from the button by its heading, added under what's there.
  await openLiveLoops(page);
  await page.locator('#grid [data-send="melody"]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add as new staves' }).click();
  await expect.poll(() => layerTitles(page)).toEqual(['Drums', 'Bass', 'Bass 2']); // Funk's melody sits low
  expect(errors).toEqual([]);
});

test('+ Add layer adds a blank treble staff played by the instrument picked beside it', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sheetTab(page).click();
  // The same hover menu as the Sound tab's: open it, hover a category, pick an instrument.
  await page.locator('.add-layer .preset-trigger').click();
  await page.getByRole('menuitem', { name: 'Winds and brass' }).hover();
  await page.getByRole('menu', { name: 'Winds and brass' }).getByRole('menuitem', { name: /^Flute/ }).click();
  await expect(page.locator('.add-layer .preset-trigger')).toContainText('Flute');
  await page.getByRole('button', { name: '+ Add layer' }).click();
  await openLayers(page);
  const layer = layerRow(page, 1);
  // A blank score already has one treble staff, so the new one is Treble 2.
  await expect(layer.locator('.layer-title')).toHaveAttribute('placeholder', 'Treble 2');
  await expect(layer.getByRole('combobox', { name: 'Instrument for Treble 2' })).toHaveValue('Flute');
  await expect(layer.getByRole('combobox', { name: 'Clef for Treble 2' }).locator('option').first()).toHaveText('Auto (treble)');
  await layer.getByRole('combobox', { name: 'Instrument for Treble 2' }).selectOption('Cello');
  await expect(page.locator('#sheetStatus')).toContainText('Treble 2 now plays Cello');
  expect(errors).toEqual([]);
});

/** Clicks Import score and picks a file in the file chooser, as a person would. */
async function importScoreFile(page: Page, name: string, text: string) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '⤒ Import score' }).click();
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
}

test('Export score saves a file, and Import score brings it back in place of the score', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sendLoop(page, 'Funk');
  const heads = await page.locator('g.staff .head').count();
  await page.locator('#sheetTempo').fill('90'); await page.locator('#sheetTempo').press('Enter');

  await page.getByRole('button', { name: '⤓ Export score' }).click();
  await page.getByRole('menuitem', { name: 'Score file' }).click();
  await page.locator('dialog input').fill('Funk sketch');
  const download = page.waitForEvent('download');
  await page.locator('dialog').getByRole('button', { name: 'Export' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Funk sketch.score.json');
  const text = await (await file.createReadStream()).toArray().then((parts) => Buffer.concat(parts).toString('utf8'));

  await page.getByRole('button', { name: 'Clear score' }).click();
  await expect(page.locator('g.staff .head')).toHaveCount(0);
  await page.locator('#sheetTempo').fill('140'); await page.locator('#sheetTempo').press('Enter');

  // Clear score kept the staves, so they have no notes and the import goes ahead without asking.
  await importScoreFile(page, 'Funk sketch.score.json', text);
  await expect(page.locator('g.staff .head')).toHaveCount(heads);
  await expect(page.locator('#sheetTempo')).toHaveValue('90');
  await expect.poll(() => layerTitles(page)).toEqual(['Drums', 'Bass']);

  // Importing over notes asks first, and Cancel keeps the score.
  await importScoreFile(page, 'again.score.json', text);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#shareStatus')).toContainText('Kept your score');
  expect(errors).toEqual([]);
});

/** Two bars of a two-staff piano in G major at 96 bpm, as MusicXML. */
const PIANO_XML = `<?xml version="1.0"?><score-partwise version="4.0"><work><work-title>Two bars in G</work-title></work>
<part-list><score-part id="P1"><part-name>Piano</part-name><midi-instrument id="I1"><midi-program>1</midi-program></midi-instrument></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
<direction><sound tempo="96"/></direction>
${['G', 'B', 'D', 'B'].map((step, i) => `<note><pitch><step>${step}</step><octave>${i === 2 ? 5 : 4}</octave></pitch><duration>1</duration><staff>1</staff></note>`).join('')}
<backup><duration>4</duration></backup><note><pitch><step>G</step><octave>2</octave></pitch><duration>4</duration><staff>2</staff></note></measure>
<measure number="2"><note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><staff>1</staff></note>
<backup><duration>4</duration></backup><note><pitch><step>D</step><octave>3</octave></pitch><duration>4</duration><staff>2</staff></note></measure></part></score-partwise>`;

/** A one-track MIDI file of `bars` bars of quarter notes on a flute. */
function longMidi(bars: number): Buffer {
  const vlq = (n: number) => { const out = [n & 0x7f]; while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80); return out; };
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const events = Array.from({ length: bars * 4 }, (_, i) => [...vlq(i ? 80 : 0), 0x90, 60 + (i % 8), 90, ...vlq(400), 0x80, 60 + (i % 8), 0]).flat();
  const body = [0, 0xc0, 73, ...events, 0, 0xff, 0x2f, 0];
  return Buffer.from([0x4d, 0x54, 0x68, 0x64, ...u32(6), 0, 0, 0, 1, 480 >> 8, 480 & 255, 0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body]);
}

test('Import score opens MusicXML as right- and left-hand staves, and asks which bars of a long MIDI file to keep', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sheetTab(page).click();
  await importScoreFile(page, 'two-bars.musicxml', PIANO_XML);
  await expect(page.locator('#shareStatus')).toHaveText('Imported the score “Two bars in G”.');
  await expect.poll(() => layerTitles(page)).toEqual(['Treble', 'Bass']);
  await expect(page.locator('g.staff .head')).toHaveCount(7);
  await expect(page.locator('#sheetTempo')).toHaveValue('96');
  await expect(page.locator('#sheetKey')).toHaveValue('1');
  await expect(page.locator('#sheetBars')).toHaveText('2');

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '⤒ Import score' }).click();
  await (await chooser).setFiles({ name: 'long.mid', mimeType: 'audio/midi', buffer: longMidi(80) });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('It’s 80 bars long');
  await dialog.getByLabel('To bar').fill('70');
  await dialog.getByRole('button', { name: 'Import' }).click();
  await expect(dialog).toContainText('That’s 70 bars; a score holds at most 64.');
  await dialog.getByLabel('From bar').fill('17');
  await dialog.getByLabel('To bar').fill('48');
  await dialog.getByRole('button', { name: 'Import' }).click();
  await dialog.getByRole('button', { name: 'Replace' }).click();
  await expect(page.locator('#shareStatus')).toHaveText('Imported the score “long”. Bars 17–48 of 80.');
  await expect(page.locator('#sheetBars')).toHaveText('32');
  await expect.poll(() => layerTitles(page)).toEqual(['Treble']);
  expect(errors).toEqual([]);
});

test('the page stacks every shown staff in systems, and the Layers menu hides and mutes them', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await sendLoop(page, 'Funk');
  await page.getByRole('button', { name: '+ Add layer' }).click();
  await expect(page.locator('#sheetLayersCount')).toHaveText('3 of 3 shown');

  // Each system holds the same bars on every staff: Drums, Loop melody and Layer 1 line up.
  const systemTops = (i: number) => staff(page, i).locator('.staff-line').evaluateAll((ls) => ls.filter((_, k) => k % 5 === 0).map((l) => +l.getAttribute('y1')!));
  const [drums, melody, layer] = [await systemTops(0), await systemTops(1), await systemTops(2)];
  expect(drums.length).toBe(melody.length);
  expect(drums.length).toBeGreaterThanOrEqual(2); // 16 bars, as many to a line as their notes leave room for
  expect(drums[0]).toBeLessThan(melody[0]); expect(melody[0]).toBeLessThan(layer[0]);
  expect(layer[0]).toBeLessThan(drums[1]); // the second system starts below the first one's last staff
  // Names stay off the page until switched on in Layers.
  await expect(page.locator('.part-name')).toHaveCount(0);
  await openLayers(page);
  await page.getByLabel('Show names on the page').check();
  await expect(page.locator('.part-name').first()).toHaveText('Drums');

  // Hiding the drums takes them off the page, but they still play; muting dims a staff and silences it.
  await openLayers(page);
  await layerRow(page, 0).getByRole('checkbox', { name: 'Show Drums' }).uncheck();
  await expect(staff(page, 0)).toHaveCount(0);
  await expect(page.locator('#sheetLayersCount')).toHaveText('2 of 3 shown');
  await expect(page.locator('#sheetStatus')).toContainText('Drums is hidden from the page, but still plays');
  await openLayers(page);
  await layerRow(page, 1).getByRole('button', { name: /^Mute / }).click();
  await expect(layerRow(page, 1).getByRole('button', { name: /^Mute / })).toHaveAttribute('aria-pressed', 'true');
  await expect(staff(page, 1)).toHaveClass(/muted/);

  // Undo takes the mute back, and Redo puts it on again.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Undo/ }).click();
  await expect(staff(page, 1)).not.toHaveClass(/muted/);
  await page.getByRole('button', { name: /Redo/ }).click();
  await expect(staff(page, 1)).toHaveClass(/muted/);

  // Both are saved with the score, so they survive a refresh.
  await page.reload();
  await sheetTab(page).click();
  await expect(page.locator('#sheetLayersCount')).toHaveText('2 of 3 shown');
  await expect(staff(page, 1)).toHaveClass(/muted/);
  expect(errors).toEqual([]);
});

test('with every layer hidden, the page says how to bring one back', async ({ page }) => {
  await page.goto('/');
  await sheetTab(page).click();
  await openLayers(page);
  await layerRow(page, 0).getByRole('checkbox').uncheck();
  await expect(page.locator('#sheetStaves')).toContainText('Every layer is hidden');
  // Recording goes into a layer you can see, so it comes back onto the page.
  await page.keyboard.press('Escape');
  await page.locator('#sheetRecordBtn').click();
  await expect(staff(page, 0)).toHaveCount(1);
  await page.locator('#sheetRecordBtn').click();
});

/** Where on screen the middle of a bar of a staff is, at its middle line (bar counts from 0, on the first system). */
async function barPoint(page: Page, i: number, bar: number) {
  await page.evaluate(() => document.fonts.ready);
  await staff(page, i).locator('.staff-line').first().evaluate((l) => l.scrollIntoView({ block: 'center' }));
  return staff(page, i).evaluate((g: SVGGElement, bar) => {
    const lines = [...g.querySelectorAll('.staff-line')].slice(0, 5).map((l) => +l.getAttribute('y1')!);
    const ends = [...g.querySelectorAll('.bar-line')].filter((l) => +l.getAttribute('y1')! === lines[0]).map((l) => +l.getAttribute('x1')!).filter((x) => x > 10).sort((a, b) => a - b);
    const start = Math.max(...[...g.querySelectorAll('.time-sig')].map((t) => +t.getAttribute('x')!)) + 16;
    const left = bar === 0 ? start : ends[bar - 1], right = ends[bar];
    const onScreen = new DOMPoint((left + right) / 2, lines[2]).matrixTransform(g.getScreenCTM()!);
    return { x: onScreen.x, y: onScreen.y };
  }, bar);
}
const headHeights = (page: Page, i: number) => staff(page, i).locator('.head').evaluateAll((hs) => hs.map((h) => +(h.getAttribute('cy') ?? h.getAttribute('d')!.split(' ')[1])));

test('Select mode picks out bars, and Transpose moves just their notes, leaving the key and drums alone', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await sendLoop(page, 'Funk');
  await expect(page.getByRole('button', { name: 'Transpose…' })).toBeDisabled();
  const melodyBefore = await headHeights(page, 1), drumsBefore = await headHeights(page, 0);
  const key = await page.locator('#sheetKey').inputValue();

  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await expect(page.locator('#sheetStatus')).toContainText('Select mode');
  const from = await barPoint(page, 1, 0), to = await barPoint(page, 1, 1);
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up();
  await expect(page.locator('#sheetStatus')).toContainText('Selected bars 1–2 of Bass');
  await expect(staff(page, 1).locator('.bar-sel')).toHaveCount(1);

  await page.getByRole('button', { name: 'Transpose…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Interval' }).selectOption({ label: 'Major 3rd (4 semitones)' });
  await dialog.getByRole('button', { name: 'Transpose' }).click();
  await expect(page.locator('#sheetStatus')).toContainText('Moved 8 notes in bars 1–2 up a major 3rd');
  // Up a third is two staff steps (one space) higher on the page; the drums and the key don't change.
  const melodyAfter = await headHeights(page, 1);
  melodyAfter.forEach((y, k) => expect(y).toBeCloseTo(melodyBefore[k] - 9, 0));
  expect(await headHeights(page, 0)).toEqual(drumsBefore);
  await expect(page.locator('#sheetKey')).toHaveValue(key);

  await page.getByRole('button', { name: /Undo/ }).click();
  await expect.poll(() => headHeights(page, 1)).toEqual(melodyBefore);
  expect(errors).toEqual([]);
});

test('transposing past the end of the piano moves nothing and says why', async ({ page }) => {
  await page.goto('/');
  await sendLoop(page, 'Funk');
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  const bar = await barPoint(page, 1, 0);
  await page.mouse.click(bar.x, bar.y);
  await page.getByRole('button', { name: 'Transpose…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Down').check();
  await dialog.getByRole('combobox', { name: 'Plus octaves' }).selectOption('3');
  await dialog.getByRole('button', { name: 'Transpose' }).click();
  await expect(page.locator('#sheetStatus')).toContainText('off the end of the piano, so nothing moved');
});

test('changing the key rewrites the key signature and accidentals but keeps every note’s pitch', async ({ page }) => {
  await page.goto('/');
  await sendLoop(page, 'Funk');
  const exportNotes = async () => {
    await page.getByRole('button', { name: '⤓ Export score' }).click();
  await page.getByRole('menuitem', { name: 'Score file' }).click();
    const download = page.waitForEvent('download');
    await page.locator('dialog').getByRole('button', { name: 'Export' }).click();
    const text = await (await (await download).createReadStream()).toArray().then((parts) => Buffer.concat(parts).toString('utf8'));
    const file = JSON.parse(text);
    return { key: file.score.keySignature as number, notes: JSON.stringify(file.score.parts.map((p: { notes: unknown }) => p.notes)) };
  };
  const before = await exportNotes();
  const accidentals = await staff(page, 1).locator('.accidental').count();
  await page.locator('#sheetKey').selectOption({ index: 0 });
  const after = await exportNotes();
  expect(after.key).not.toBe(before.key);
  expect(after.notes).toBe(before.notes);
  await expect.poll(() => staff(page, 1).locator('.accidental').count()).not.toBe(accidentals);
});

test('zooming out fits more bars on each line, Compact spacing packs the lines closer, and clicks still land', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await sendLoop(page, 'Funk');
  const pageHeight = () => page.locator('#sheetStaves svg').evaluate((svg) => svg.getBoundingClientRect().height);
  // Measured once the page is drawn in its music font: measuring straight after sending once read a height of 0 (2026-11-29).
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(pageHeight).toBeGreaterThan(0);
  const barsOnFirstLine = () => staff(page, 0).locator('.staff-line').first().evaluate((first) => {
    const y = first.getAttribute('y1');
    return [...first.parentElement!.querySelectorAll('.bar-line')].filter((l) => l.getAttribute('y1') === y).length - 1;
  });
  const [heightBefore, barsBefore] = [await pageHeight(), await barsOnFirstLine()];

  await expect(page.locator('#sheetZoom')).toHaveText('100%');
  await openView(page);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect(page.locator('#sheetZoom')).toHaveText('70%');
  await expect.poll(barsOnFirstLine).toBeGreaterThan(barsBefore);
  await expect.poll(pageHeight).toBeLessThan(heightBefore);
  const zoomedHeight = await pageHeight();
  await page.locator('#sheetSpacing').selectOption('compact');
  await expect.poll(pageHeight).toBeLessThan(zoomedHeight);

  // A click on the zoomed page still adds the note where the pointer is (after closing View, which hangs over the editing bar).
  await page.locator('#sheetViewMenu summary').click();
  await expect(page.locator('.view-panel')).toBeHidden();
  await page.getByRole('button', { name: '+ Add layer' }).click();
  const spot = await staffPoint(page, 2, 4); // on beat 2, so the quarter note is written as one head
  await page.mouse.click(spot.x, spot.y);
  await expect(staff(page, 2).locator('.head')).toHaveCount(1);
  const head = await staff(page, 2).locator('.head').evaluate((h) => h.getBoundingClientRect());
  expect(Math.abs(head.x + head.width / 2 - spot.x)).toBeLessThan(6);

  // The view is remembered in this browser.
  await page.reload();
  await sheetTab(page).click();
  await expect(page.locator('#sheetZoom')).toHaveText('70%');
  await expect(page.locator('#sheetSpacing')).toHaveValue('compact');
  expect(errors).toEqual([]);
});

test('the toolbar is two bars, playing and settings above editing, each on one line on a laptop screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await sheetTab(page).click();
  const rows = page.locator('.toolbar-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('#sheetPlayBtn, .metronome-toggle, #sheetTempo, #sheetKey, #sheetZoomIn')).toHaveCount(5);
  // Play, Loop, Record and Metronome are the same height (Atlas, 2026-11-18).
  const heights = await rows.nth(0).locator('#sheetPlayBtn, #sheetLoopToggle, #sheetRecordBtn, .metronome-toggle').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
  // The closed Key menu shows only the count of sharps or flats.
  await expect(page.locator('#sheetKeyFace')).toHaveText(/^(0|[1-7][♯♭])$/);
  await expect(rows.nth(1).locator('#sheetWriteMode, #sheetDot, #sheetTransposeBtn, #sheetAddLayer')).toHaveCount(4);
  // The toolbar is as wide as the page and lined up with it, not the whole window.
  const bar = (await page.locator('.sheet-toolbar').boundingBox())!, paper = (await page.locator('#sheetStaves').boundingBox())!;
  expect(bar.width).toBeLessThanOrEqual(1100);
  expect(Math.abs(bar.x - paper.x)).toBeLessThan(2);
  // No group starts a second line within either bar.
  await expect(page.locator('.toolbar-row > .line-start:not(:first-child)')).toHaveCount(0);
  for (const row of await rows.all()) {
    const middles = await row.locator(':scope > .tool-group').evaluateAll((groups) => groups.map((g) => { const r = g.getBoundingClientRect(); return r.top + r.height / 2; }));
    expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(2);
  }
});

test('a layer can be given a name in the Layers menu; without one it’s called by its clef', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sheetTab(page).click();
  await importScoreFile(page, 'two-bars.musicxml', PIANO_XML);
  await openLayers(page);
  const name = layerRow(page, 0).locator('.layer-title');
  await expect(name).toHaveAccessibleName('Name of Treble');
  await name.fill('Right hand');
  await name.press('Enter');
  await expect(page.locator('#sheetStatus')).toHaveText('Renamed Treble to Right hand.');
  await expect.poll(() => layerTitles(page)).toEqual(['Right hand', 'Bass']);
  // Esc while typing puts the name back and leaves the menu open.
  await name.fill('Oops');
  await name.press('Escape');
  await expect(name).toHaveValue('Right hand');
  await expect(page.locator('#sheetLayersMenu')).toHaveAttribute('open', '');

  await page.getByLabel('Show names on the page').check();
  await expect(page.locator('.part-name').first()).toHaveText('Right hand');
  // Emptying the box goes back to the clef; Undo brings the name back, and it survives a refresh.
  await name.fill('');
  await name.press('Enter');
  await expect.poll(() => layerTitles(page)).toEqual(['Treble', 'Bass']);
  await page.getByRole('button', { name: '↶ Undo' }).click();
  await expect.poll(() => layerTitles(page)).toEqual(['Right hand', 'Bass']);
  await page.reload();
  await sheetTab(page).click();
  await expect.poll(() => layerTitles(page)).toEqual(['Right hand', 'Bass']);
  await expect(page.locator('.part-name').first()).toHaveText('Right hand');
  expect(errors).toEqual([]);
});

test('the Layers menu opens inside the window on a laptop and on a phone', async ({ page }) => {
  await page.goto('/');
  await sendLoop(page, 'Funk');
  for (const size of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 375, height: 812 }]) {
    await page.setViewportSize(size);
    await openLayers(page);
    const box = (await page.locator('.layers-panel').boundingBox())!;
    expect(box.x, `left edge at ${size.width}px`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `right edge at ${size.width}px`).toBeLessThanOrEqual(size.width);
  }
});

test('a line holds at most six bars, and the paper stops at a printed page’s width on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/');
  await sendLoop(page, 'House');
  const paper = (await page.locator('#sheetStaves').boundingBox())!;
  expect(paper.width).toBeLessThanOrEqual(1100);
  expect(Math.abs(paper.x + paper.width / 2 - 800)).toBeLessThan(20); // centred
  // Zoomed all the way out there's room for many more, but a line still stops at six.
  await openView(page);
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect(page.locator('#sheetZoom')).toHaveText('50%');
  const barsPerLine = await staff(page, 0).locator('.staff-line').evaluateAll((lines) => {
    const counts = new Map<string, number>();
    lines.filter((_, k) => k % 5 === 0).forEach((line) => counts.set(line.getAttribute('y1')!, 0));
    lines[0].parentElement!.querySelectorAll('.bar-line').forEach((bar) => { const y = bar.getAttribute('y1')!; if (counts.has(y)) counts.set(y, counts.get(y)! + 1); });
    return [...counts.values()].map((n) => n - 1);
  });
  expect(Math.max(...barsPerLine)).toBe(6);
});

/* On a phone the whole toolbar pinned at the top covered about 40% of the screen (2026-11-25). There it
   scrolls away, and only Play, Write/Select and the note lengths stay pinned, in a slim bar. */
test('on a phone, only a slim bar of writing tools stays pinned above the music', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await sheetTab(page).click();
  const quickbar = page.getByRole('toolbar', { name: 'Writing tools' });
  for (const tool of ['#sheetPlayBtn', '#sheetWriteMode', '#sheetSelectMode', '#sheetLengths [data-len="16"]', '#sheetDot']) {
    await expect(quickbar.locator(tool)).toBeVisible();
  }
  // Scrolled down into the music, the bar is pinned at the top and the full toolbar has gone by.
  await page.locator('#sheetStaves').evaluate((staves) => window.scrollTo(0, staves.getBoundingClientRect().bottom + window.scrollY - 400));
  await expect.poll(async () => Math.round((await quickbar.boundingBox())!.y)).toBe(0);
  expect((await quickbar.boundingBox())!.height).toBeLessThan(812 * 0.15);
  await expect(page.locator('#sheetTempo')).not.toBeInViewport();
  // The pinned tools still work.
  await quickbar.getByRole('button', { name: 'Eighth note' }).click();
  await expect(quickbar.getByRole('button', { name: 'Eighth note' })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('on a laptop there is no separate writing bar, and Play is back at the start of the toolbar', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await sheetTab(page).click();
  await page.setViewportSize({ width: 1300, height: 900 });
  await expect(page.getByRole('toolbar', { name: 'Writing tools' })).toBeHidden();
  const firstRow = page.locator('.toolbar-row').first();
  await expect(firstRow.locator('.tool-group').first().locator('> *').first()).toHaveId('sheetPlayBtn');
  await expect(page.locator('.toolbar-row').nth(1).locator('#sheetWriteMode, #sheetLengths')).toHaveCount(2);
});

/* Follow along (Atlas, 2026-11-26): play a layer of the score yourself, one note or chord at a time. */
const CHORD_XML = `<?xml version="1.0"?><score-partwise version="4.0"><work><work-title>Follow me</work-title></work>
<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><staff>1</staff></note>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><staff>1</staff></note>
<note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><staff>1</staff></note>
<note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><staff>1</staff></note>
<note><rest/><duration>1</duration><staff>1</staff></note>
<note><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration><staff>1</staff></note>
<backup><duration>4</duration></backup><note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><staff>2</staff></note></measure></part></score-partwise>`;

test('Play along marks the next note, stacks a chord’s keys, waits for all of them, and moves the keyboard to reach them', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await sheetTab(page).click();
  await importScoreFile(page, 'follow.musicxml', CHORD_XML);
  await expect.poll(() => layerTitles(page)).toEqual(['Treble', 'Bass']);

  await page.getByRole('tab', { name: 'Play along' }).click();
  const settings = page.getByRole('group', { name: 'Play along settings' });
  const status = page.locator('#followStatus'), lit = page.locator('#keyboard .key-hint'), marked = page.locator('#playStaves .head.follow');
  // Each upcoming step's keys, top to bottom (keys held from before aren't counted again).
  const columns = () => page.locator('#followNext').evaluate((row) => [...row.querySelectorAll('.follow-step')].map((_, col) =>
    [...row.querySelectorAll<HTMLElement>(`kbd[data-col="${col}"]:not([data-held-over])`)].sort((a, b) => +a.dataset.row! - +b.dataset.row!).map((k) => k.textContent).join('/')));
  await expect(settings.getByLabel('Layer')).toHaveValue('0');
  await expect(status).toHaveText('Step 1 of 3: press the lit key.');
  await expect(page.locator('#playWindow')).toHaveText('Bars 1–1 of 1');
  // The chord's keys stack with the highest on top, like on the staff; the rest is skipped.
  expect(await columns()).toEqual(['Z', 'B/C/Z', 'E']);
  await expect(marked).toHaveCount(1);
  await expect(lit).toHaveCount(1);
  // Nothing to edit here, and the score's own buttons are put away.
  for (const name of ['↶ Undo', '⤒ Import score', 'Clear score']) await expect(page.getByRole('button', { name, exact: true })).toBeHidden();

  await page.keyboard.press('z');
  await expect(status).toHaveText('Step 2 of 3: press the lit keys together.');
  await expect(marked).toHaveCount(3);
  await expect(lit).toHaveCount(3);
  // Two of the three keys isn't enough; all three together is.
  await page.keyboard.down('z'); await page.keyboard.down('c');
  await expect(status).toContainText('Step 2 of 3');
  await page.keyboard.down('b');
  await expect(status).toContainText('Step 3 of 3');
  for (const k of ['z', 'c', 'b']) await page.keyboard.up(k);

  // Melody only keeps just the top note of the chord, starting over.
  await settings.getByLabel('Melody only').check();
  await expect(status).toContainText('Step 1 of 3');
  expect(await columns()).toEqual(['Z', 'B', 'E']);

  // The bass is below the keyboard, so the keyboard moves down an octave to reach it.
  await settings.getByLabel('Layer').selectOption({ label: 'Bass' });
  await expect(page.locator('#octReadout')).toHaveText('C3–E5');
  await expect(lit).toHaveCount(1);
  await page.keyboard.press('z');
  await expect(status).toHaveText('You played the whole layer! 1 step. Start over, or pick another layer.');
  await expect(lit).toHaveCount(0);

  // Leaving the tab puts the lit keys away; coming back carries on where you were.
  await sheetTab(page).click();
  await expect(page.locator('#keyboard .key-hint')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Play along' }).click();
  await expect(status).toContainText('You played the whole layer!');
  expect(errors).toEqual([]);
});

test('Play along shows one line of bars, with the keyboard in view, and starts a new line past the middle', async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await sheetTab(page).click();
  // A MIDI file of 20 bars of quarter notes: four steps a bar.
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '⤒ Import score' }).click();
  await (await chooser).setFiles({ name: 'long.mid', mimeType: 'audio/midi', buffer: longMidi(20) });
  await page.getByRole('tab', { name: 'Play along' }).click();
  const where = page.locator('#playWindow'), status = page.locator('#followStatus');
  const shown = async () => { const [, a, b] = /Bars (\d+)–(\d+) of 20/.exec((await where.textContent())!)!; return [+a, +b]; };
  await expect(where).toHaveText(/^Bars 1–\d+ of 20$/);
  const [, firstLast] = await shown();
  expect(firstLast).toBeGreaterThanOrEqual(2);
  // One line: a second line would bring a bar number at its start.
  await expect(page.locator('#playStaves .bar-number')).toHaveCount(0);
  // The bars, the keys coming up and the keyboard fit on screen together.
  await page.locator('#keyboard').scrollIntoViewIfNeeded();
  for (const part of ['#playStaves', '#followNext', '#keyboard']) await expect(page.locator(part)).toBeInViewport({ ratio: 1 });

  const playNext = async () => {
    const letter = (await page.locator('#followNext kbd.now').first().textContent())!;
    await page.keyboard.press(letter.toLowerCase());
  };
  // Past the middle of the line, the line starts again at the bar being played.
  const middle = Math.ceil(firstLast / 2);
  for (let i = 0; i < middle * 4; i++) await playNext();
  await expect(status).toContainText(`Step ${middle * 4 + 1} of 80`);
  await expect(where).toHaveText(new RegExp(`^Bars ${middle + 1}–`));
  await expect(page.locator('#playStaves .bar-number')).toHaveCount(1);
  await expect(page.locator('#playStaves .bar-number')).toHaveText(String(middle + 1));
  // At the end it stops moving, so the last bars stay on screen.
  for (let i = middle * 4; i < 80; i++) await playNext();
  await expect(status).toContainText('You played the whole layer!');
  expect((await shown())[1]).toBe(20);
});

/* Clicks used to land on any sixteenth, so a quarter clicked just after a beat was written as an eighth tied
   to a sixteenth, which looked like two short notes (Atlas, 2026-11-26). Now a note lands on its own grid. */
test('a quarter note clicked just after a beat lands on the beat, even if the mouse wobbles', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await sheetTab(page).click();
  await expect(page.getByRole('button', { name: 'Quarter note' })).toHaveAttribute('aria-pressed', 'true');
  // The app saves when the page is hidden (switching away); pretend it was, then read where the notes went.
  const notes = () => page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    return JSON.parse(localStorage.getItem('sw-session')!).score.parts[0].notes.map((n: { pos: number; len: number }) => [n.pos, n.len]);
  });

  // Just after the first beat, and just before the third, of bar 1; a small wobble while the button is down.
  for (const step of [1, 7]) {
    const spot = await staffPoint(page, 0, step);
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    await page.mouse.move(spot.x + 3, spot.y);
    await page.mouse.up();
  }
  await expect.poll(notes).toEqual([[0, 4], [4, 4]]);
  // Two plain quarter notes: no ties, no rests squeezed in front of them.
  await expect(staff(page, 0).locator('.head')).toHaveCount(2);
  await expect(staff(page, 0).locator('.tie')).toHaveCount(0);

  // A sixteenth still goes on any sixteenth. (Esc first: picking a length while a note is selected changes that note.)
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Sixteenth note' }).click();
  const spot = await staffPoint(page, 0, 9);
  await page.mouse.click(spot.x, spot.y);
  await expect.poll(notes).toEqual([[0, 4], [4, 4], [9, 1]]);
  expect(errors).toEqual([]);
});

test('in Select mode, ⌘C and ⌘V copy a bar onto another and move on past it, and Delete clears the selected bar', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await sendLoop(page, 'Funk');
  // The app saves when the page is hidden (switching away); pretend it was, then read the Bass staff's notes.
  const bass = () => page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    return JSON.parse(localStorage.getItem('sw-session')!).score.parts[1].notes as { midi: number; pos: number; len: number }[];
  });
  const inBar = (notes: { midi: number; pos: number; len: number }[], bar: number) =>
    notes.filter((n) => n.pos >= bar * 16 && n.pos < (bar + 1) * 16).map((n) => ({ ...n, pos: n.pos - bar * 16 }));
  const clickBar = async (bar: number) => { const p = await barPoint(page, 1, bar); await page.mouse.click(p.x, p.y); };

  await page.getByRole('button', { name: 'Select', exact: true }).click();
  const bar1 = inBar(await bass(), 0);
  expect(bar1.length).toBeGreaterThan(0);

  await clickBar(0);
  await expect(page.locator('#sheetStatus')).toContainText('Delete clears them');
  await page.keyboard.press('ControlOrMeta+c');
  await expect(page.locator('#sheetStatus')).toContainText('Copied bar 1');
  await clickBar(3);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('#sheetStatus')).toContainText('Pasted into bar 4');
  await expect.poll(async () => inBar(await bass(), 3)).toEqual(bar1);
  // The selection moves on past the paste, like a cursor, so pasting again fills the next bar.
  await expect(page.locator('#sheetStatus')).toContainText('Bar 5 is selected next');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('#sheetStatus')).toContainText('Pasted into bar 5');
  await expect.poll(async () => inBar(await bass(), 4)).toEqual(bar1);

  await clickBar(0);
  await page.keyboard.press('Delete');
  await expect(page.locator('#sheetStatus')).toContainText('Cleared bar 1');
  await expect.poll(async () => inBar(await bass(), 0)).toEqual([]);
  // The pasted copy stays, and Undo brings bar 1 back.
  expect(inBar(await bass(), 3)).toEqual(bar1);
  await page.getByRole('button', { name: /Undo/ }).click();
  await expect.poll(async () => inBar(await bass(), 0)).toEqual(bar1);
  expect(errors).toEqual([]);
});

test('Clear score keeps each staff’s clef, the key and the time signature, even after a refresh', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sendLoop(page, 'House'); // a low melody, so its staff is in bass clef on Auto
  const clefGlyph = () => staff(page, 1).locator('text.glyph').first().textContent();
  expect(await clefGlyph()).toBe('\u{1D122}');
  await page.locator('#sheetKey').selectOption({ index: 3 });
  await page.locator('#sheetMeter').selectOption('3/4');
  const key = await page.locator('#sheetKey').inputValue();

  await page.getByRole('button', { name: 'Clear score' }).click();
  await expect(page.locator('g.staff .head')).toHaveCount(0);
  expect(await clefGlyph()).toBe('\u{1D122}');
  await expect(page.locator('#sheetKey')).toHaveValue(key);
  await expect(page.locator('#sheetMeter')).toHaveValue('3/4');
  await openLayers(page);
  await expect(layerRow(page, 1).getByRole('combobox', { name: /^Clef for / }).locator('option').first()).toHaveText('Auto (bass)');

  // The page saves when it's hidden; after a refresh the empty staff is still in bass clef.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.reload();
  await sheetTab(page).click();
  expect(await clefGlyph()).toBe('\u{1D122}');
  await expect(page.locator('#sheetMeter')).toHaveValue('3/4');
  expect(errors).toEqual([]);
});

test('Play along can follow both hands together, marking and lighting the notes of both staves, with a held key stretched across', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await sheetTab(page).click();
  await importScoreFile(page, 'follow.musicxml', CHORD_XML);
  await expect.poll(() => layerTitles(page)).toEqual(['Treble', 'Bass']);

  await page.getByRole('tab', { name: 'Play along' }).click();
  const layer = page.getByRole('group', { name: 'Play along settings' }).getByLabel('Layer');
  const status = page.locator('#followStatus'), lit = page.locator('#keyboard .key-hint');
  await layer.selectOption({ label: 'Both together (Treble + Bass)' });
  // The first beat has a note in each hand: one marked on each staff, both keys lit, pressed together.
  await expect(status).toHaveText('Step 1 of 3: press the lit keys together.');
  await expect(page.locator('#playStaves g.staff[data-staff="part-0"] .head.follow')).toHaveCount(1);
  await expect(page.locator('#playStaves g.staff[data-staff="part-1"] .head.follow')).toHaveCount(1);
  await expect(lit).toHaveCount(2);
  // The keyboard moves down to reach the bass.
  await expect(page.locator('#octReadout')).toHaveText('C3–E5');

  // The bass is a whole note under three steps of the treble: its key stretches across all three.
  const held = page.locator('#followNext kbd.held');
  await expect(held).toHaveCount(1);
  expect(await held.evaluate((k) => (k as HTMLElement).style.gridColumn)).toBe('1 / 4');
  const firstKeys = await page.locator('#followNext kbd[data-col="0"]').allTextContents();
  expect(firstKeys).toHaveLength(2);
  await page.keyboard.down(firstKeys[0].toLowerCase());
  await expect(status).toContainText('Step 1 of 3');
  await page.keyboard.down(firstKeys[1].toLowerCase());
  await expect(status).toContainText('Step 2 of 3');
  for (const k of firstKeys) await page.keyboard.up(k.toLowerCase());
  expect(errors).toEqual([]);
});

test('Play along draws each staff in the same clef as the Sheet music tab, and leaves that tab’s clefs alone', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await sheetTab(page).click();
  await importScoreFile(page, 'follow.musicxml', CHORD_XML);
  await expect.poll(() => layerTitles(page)).toEqual(['Treble', 'Bass']);
  const glyph = (where: string, i: number) => page.locator(`${where} g.staff[data-staff="part-${i}"] text.glyph`).first().textContent();
  const BASS = '\u{1D122}';
  expect(await glyph('#sheetStaves', 1)).toBe(BASS);
  // A clef picked in Layers after the page loaded.
  await openLayers(page);
  await layerRow(page, 0).getByRole('combobox', { name: /^Clef for / }).selectOption('bass');
  await expect.poll(() => glyph('#sheetStaves', 0)).toBe(BASS);

  await page.getByRole('tab', { name: 'Play along' }).click();
  await expect.poll(() => glyph('#playStaves', 0)).toBe(BASS);
  expect(await glyph('#playStaves', 1)).toBe(BASS);
  await sheetTab(page).click();
  expect(await glyph('#sheetStaves', 0)).toBe(BASS);
  expect(await glyph('#sheetStaves', 1)).toBe(BASS);
  expect(errors).toEqual([]);
});

/** Where on the screen the start of a tab staff's first bar is, on string `string` (1 = the top line). */
/** How many strings a tab staff has: its string lines, over the lines of music it takes. */
const tabStrings = async (page: Page, i: number) => await staff(page, i).locator('.staff-line').count() / await staff(page, i).locator('.tab-clef').count() * 3;
async function tabPoint(page: Page, i: number, string: number) {
  await page.evaluate(() => document.fonts.ready);
  await staff(page, i).locator('.staff-line').first().evaluate((l) => l.scrollIntoView({ block: 'center' }));
  return staff(page, i).evaluate((g: SVGGElement, string) => {
    const y = +g.querySelectorAll('.staff-line')[string - 1].getAttribute('y1')!;
    const barStart = Math.max(...[...g.querySelectorAll('.time-sig')].map((t) => +t.getAttribute('x')!)) + 16;
    const onScreen = new DOMPoint(barStart + 18, y).matrixTransform(g.getScreenCTM()!);
    return { x: onScreen.x, y: onScreen.y };
  }, string);
}

test('a layer can be written as guitar tab: click a string, type the fret, and it stays on that string', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sheetTab(page).click();
  await openLayers(page);
  await layerRow(page, 0).getByRole('combobox', { name: /^Clef for / }).selectOption('tab');
  await expect(layerRow(page, 0).locator('.layer-title')).toHaveAttribute('placeholder', 'Guitar tab');
  await expect.poll(() => tabStrings(page, 0)).toBe(6);
  await expect(staff(page, 0).locator('.tab-clef').first()).toHaveText('T');
  await page.keyboard.press('Escape');

  // Clicking the low E string adds an open E there; typing 1 then 2 makes it the 12th fret, and ↓ the 11th.
  const low = await tabPoint(page, 0, 6);
  await page.mouse.click(low.x, low.y);
  await expect(staff(page, 0).locator('.tab-num.sel')).toHaveText('0');
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await expect(staff(page, 0).locator('.tab-num.sel')).toHaveText('12');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#sheetStatus')).toContainText('string 6, fret 11');
  // The typed digits wrote the fret instead of playing the keyboard's 2 key.
  await expect(page.locator('#sheetStatus')).not.toContainText('Recording');

  // The 11th fret of the low E is also the 6th of the A string, but it stays where it was put, even after a refresh.
  await page.reload();
  await sheetTab(page).click();
  await expect(staff(page, 0).locator('.tab-num')).toHaveText(['11']);
  const y11 = await staff(page, 0).locator('.tab-num').getAttribute('y');
  expect(y11).toBe(await staff(page, 0).locator('.staff-line').nth(5).getAttribute('y1'));

  // A bass plays from four strings.
  await openLayers(page);
  await layerRow(page, 0).getByRole('combobox', { name: /^Instrument for / }).selectOption('Fingered Bass');
  await expect(layerRow(page, 0).locator('.layer-title')).toHaveAttribute('placeholder', 'Bass tab');
  await expect.poll(() => tabStrings(page, 0)).toBe(4);
  expect(errors).toEqual([]);
});

test('View › Tab: lowest frets shows each tab note at its lowest fret, and switching it off brings back the string it was put on', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto('/');
  await sheetTab(page).click();
  await openLayers(page);
  await layerRow(page, 0).getByRole('combobox', { name: /^Clef for / }).selectOption('tab');
  await page.keyboard.press('Escape');
  // The 12th fret of the D string (string 4)…
  const d = await tabPoint(page, 0, 4);
  await page.mouse.click(d.x, d.y);
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await expect(staff(page, 0).locator('.tab-num')).toHaveText(['12']);
  const stringOf = async () => {
    const y = await staff(page, 0).locator('.tab-num').getAttribute('y');
    return staff(page, 0).locator('.staff-line').evaluateAll((lines, y) => lines.findIndex((l) => l.getAttribute('y1') === y) + 1, y);
  };
  expect(await stringOf()).toBe(4);
  // …is the 3rd fret of the B string (string 2) with lowest frets on.
  await openView(page);
  await page.getByLabel('Tab: lowest frets').check();
  await expect(staff(page, 0).locator('.tab-num')).toHaveText(['3']);
  expect(await stringOf()).toBe(2);
  // It's only how the tab is shown: switching it off puts the note back where it was put.
  await page.getByLabel('Tab: lowest frets').uncheck();
  await expect(staff(page, 0).locator('.tab-num')).toHaveText(['12']);
  expect(await stringOf()).toBe(4);
  expect(errors).toEqual([]);
});

test('Play along shows a tab staff as tab, with the next fret marked and each note on the string it has on Sheet music', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
  await sheetTab(page).click();
  await openLayers(page);
  await layerRow(page, 0).getByRole('combobox', { name: /^Clef for / }).selectOption('tab');
  await page.keyboard.press('Escape');
  // The 12th fret of the D string (string 4), which with lowest frets on is the 3rd of the B string (string 2).
  const d = await tabPoint(page, 0, 4);
  await page.mouse.click(d.x, d.y);
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await expect(staff(page, 0).locator('.tab-num')).toHaveText(['12']);

  const playStaff = page.locator('#playStaves g.staff[data-staff="part-0"]');
  const stringOf = async () => {
    const y = await playStaff.locator('.tab-num').getAttribute('y');
    return playStaff.locator('.staff-line').evaluateAll((lines, y) => lines.findIndex((l) => l.getAttribute('y1') === y) + 1, y);
  };
  await page.getByRole('tab', { name: 'Play along' }).click();
  await expect(playStaff.locator('.tab-clef').first()).toHaveText('T');
  await expect(playStaff.locator('.tab-num.follow')).toHaveText('12');
  expect(await stringOf()).toBe(4);

  // View › Tab: lowest frets on the Sheet music tab carries over.
  await sheetTab(page).click();
  await openView(page);
  await page.getByLabel('Tab: lowest frets').check();
  await page.getByRole('tab', { name: 'Play along' }).click();
  await expect(playStaff.locator('.tab-num.follow')).toHaveText('3');
  expect(await stringOf()).toBe(2);
  expect(errors).toEqual([]);
});

test('on a phone Play along just lights the keys to tap, without the row of computer-key letters', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await sheetTab(page).click();
  await importScoreFile(page, 'follow.musicxml', CHORD_XML);
  await page.getByRole('tab', { name: 'Play along' }).click();
  await expect(page.locator('#followStatus')).toHaveText('Step 1 of 3: press the lit key.');
  await expect(page.locator('#keyboard .key-hint')).toHaveCount(1);
  await expect(page.locator('#followNext')).toBeHidden();
  expect(await page.locator('#panel-play .note').innerText()).not.toContain('computer keys'); // what's shown, not the hidden part
  await page.locator('#keyboard .key-hint').click(); // tapping the lit key moves on
  await expect(page.locator('#followStatus')).toHaveText(/^Step 2 of 3/);
  expect(errors).toEqual([]);
});
