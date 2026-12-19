import { expect, test, type Page } from '@playwright/test';
import { openLiveLoops, watchForErrors } from './helpers';

/* Export score › PDF or print on the Sheet music tab (2026-11-30). The print window itself can't be driven from a test, so it's
   swapped for a counter; the copy made for it stays until the afterprint event and can be looked at. */
const catchPrint = (page: Page) => page.addInitScript(() => {
  const counted = window as unknown as { printed: number };
  counted.printed = 0; window.print = () => { counted.printed++; };
});
const timesPrinted = (page: Page) => page.evaluate(() => (window as unknown as { printed: number }).printed);

async function loopOnSheet(page: Page) {
  await page.goto('/');
  await openLiveLoops(page);
  await page.locator('#patternChips').getByRole('button', { name: 'Funk' }).click();
  await page.locator('#sendToSheetBtn').click();
  await page.getByRole('tab', { name: /Sheet music/ }).click();
}
async function choosePdf(page: Page) {
  await page.getByRole('button', { name: '⤓ Export score' }).click();
  await page.getByRole('menuitem', { name: 'PDF or print' }).click();
}
async function print(page: Page, title: string) {
  await choosePdf(page);
  await page.getByLabel('Title at the top').fill(title);
  await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
  await expect.poll(() => timesPrinted(page)).toBe(1);
}

test('printing shows only the score in black on white, even in dark mode, and puts the page back after', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await catchPrint(page);
  await loopOnSheet(page);
  const onScreen = () => page.locator('#sheetStaves svg').evaluate((svg) => svg.outerHTML);
  const before = await onScreen();
  await print(page, 'Night <drive>');
  expect(await page.title()).toBe('Night <drive>');
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(page.locator('.app')).toBeHidden();
  await expect(page.locator('.print-score h1')).toHaveText('Night <drive>');
  const colors = await page.locator('.print-score').evaluate((el) => [getComputedStyle(el).color, getComputedStyle(document.body).backgroundColor, getComputedStyle(el.querySelector('.staff-line')!).stroke]);
  expect(colors).toEqual(['rgb(0, 0, 0)', 'rgb(255, 255, 255)', 'rgb(0, 0, 0)']);
  await page.emulateMedia({ media: 'screen', colorScheme: 'dark' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('.print-score')).toHaveCount(0);
  expect(await page.title()).toBe('Signal Garden');
  expect(await onScreen()).toBe(before);
  expect(errors).toEqual([]);
});

test('every note and bar number prints once, each line of music whole, and zoom makes no difference', async ({ page }) => {
  await catchPrint(page);
  await loopOnSheet(page);
  const count = (where: string, what: string) => page.locator(`${where} ${what}`).count();
  const heads = await count('#sheetStaves', '.head');
  await print(page, '');
  expect(await count('.print-score', '.head')).toBe(heads);
  await expect(page.locator('.print-score h1')).toHaveCount(0);
  const lines = await count('.print-score', '.print-line');
  expect(lines).toBeGreaterThan(1);
  expect(await count('.print-score', '.bar-number')).toBe(lines - 1);
  const drawing = () => page.locator('.print-score').evaluate((el) => el.innerHTML);
  const atFullSize = await drawing();
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.locator('#sheetViewMenu summary').click();
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await choosePdf(page);
  await page.getByLabel('Title at the top').fill('');
  await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
  await expect.poll(() => timesPrinted(page)).toBe(2);
  expect(await drawing()).toBe(atFullSize);
});

test('beams, stems and everything else print with the line of music they belong to', async ({ page }) => {
  await catchPrint(page);
  await loopOnSheet(page);
  // Several lines of sixteenth-note drums, whose beams stick up past their own line (seen torn off in a real PDF, 2026-11-30).
  for (let i = 0; i < 5; i++) {
    await openLiveLoops(page);
    await page.locator('#sendToSheetBtn').click();
    await page.getByRole('dialog').getByRole('button', { name: /Append|end/i }).first().click();
  }
  await page.getByRole('tab', { name: /Sheet music/ }).click();
  const kinds = ['.head', '.stem', '.ledger', '.flag', '.open-mark', '.tie', '.time-sig', '.ink'];
  const counts = (where: string) => page.locator(where).evaluate((el, kinds) => kinds.map((k) => el.querySelectorAll(`g.staff > ${k}`).length), kinds);
  const onScreen = await counts('#sheetStaves');
  await print(page, '');
  const printed = await counts('.print-score');
  expect(printed.slice(0, 7)).toEqual(onScreen.slice(0, 7));
  // Nothing sits outside its own line's block.
  const strays = await page.locator('.print-line').evaluateAll((lines) => lines.flatMap((line) => {
    const box = line.getBoundingClientRect();
    return [...line.querySelectorAll('g.staff > *:not(.ghost):not(.playhead)')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top < box.top - 1 || r.bottom > box.bottom + 1;
    }).map((el) => `${el.tagName}.${el.getAttribute('class')}`);
  }));
  expect(strays).toEqual([]);
});

test('a hidden layer is left out, and with every layer hidden it says so instead of printing', async ({ page }) => {
  await catchPrint(page);
  await page.goto('/#sheet');
  await page.locator('#sheetLayersMenu summary').click();
  await page.locator('.layer-row').first().getByRole('checkbox').first().uncheck();
  await page.keyboard.press('Escape');
  await choosePdf(page);
  await expect(page.locator('#shareStatus')).toContainText('Every layer is hidden');
  expect(await timesPrinted(page)).toBe(0);
});

test('the Export menu is only on the Sheet music tab, and Cancel prints nothing', async ({ page }) => {
  await catchPrint(page);
  await page.goto('/#loops');
  await page.locator('#exportFileBtn').click(); // a loop has one kind of file, so Export goes straight to naming it
  await expect(page.locator('#exportList')).toBeHidden();
  await expect(page.getByRole('dialog')).toContainText('Name this loop');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('tab', { name: /Sheet music/ }).click();
  await choosePdf(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect(await timesPrinted(page)).toBe(0);
  await expect(page.locator('.print-score')).toHaveCount(0);
});

test('the Export menu works from the keyboard, closes on Escape or a click elsewhere, and fits a phone', async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#sheet');
  const menu = page.locator('#exportList'), button = page.locator('#exportFileBtn');
  await button.click();
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#exportPdf')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
  await button.click();
  await page.locator('.sub').click();
  await expect(menu).toBeHidden();
  await button.click();
  await page.locator('#tab-sound').click();
  await expect(menu).toBeHidden();
  await expect(button).toHaveText('⤓ Export sound');
  expect(errors).toEqual([]);
});
