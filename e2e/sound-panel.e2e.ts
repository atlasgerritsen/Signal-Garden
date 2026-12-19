import { expect, test } from '@playwright/test';

/* The six engine buttons wrap onto two rows; Atlas saw the dividers between them not line up
   (2026-11-12), because each button was as wide as its own label. */

for (const size of [{ width: 1200, height: 900 }, { width: 375, height: 812 }]) {
  test(`engine buttons line up in even columns at ${size.width}px wide`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await page.getByRole('tab', { name: 'Sound' }).click();
    const boxes = await page.locator('#engineSeg button').evaluateAll(buttons =>
      buttons.map(b => { const r = b.getBoundingClientRect(); return { left: r.left, width: r.width, top: r.top }; }));
    expect(boxes).toHaveLength(6);
    const [topRow, bottomRow] = [boxes.slice(0, 3), boxes.slice(3)];
    expect(bottomRow[0].top).toBeGreaterThan(topRow[0].top);
    for (let i = 0; i < 3; i++) {
      expect(bottomRow[i].left).toBeCloseTo(topRow[i].left, 0);
      expect(bottomRow[i].width).toBeCloseTo(topRow[i].width, 0);
      expect(topRow[i].width).toBeCloseTo(topRow[0].width, 0);
    }
  });
}
