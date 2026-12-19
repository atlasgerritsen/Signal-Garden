// On a phone the Live loops grid is wider than the screen, and swiping on it paints cells instead
// of scrolling, so the steps are split into pages with a button for each.

/** The most steps a page holds: eight fit beside the row labels on a 375-pixel-wide phone. */
export const MAX_PAGE_STEPS = 8;

/** One page of the grid: its first step and one past its last, counting from 0. */
export interface StepPage { start: number; end: number; label: string }

/**
 * Splits a bar of `steps` steps into pages of at most eight, each starting on a beat group
 * (`groupSteps` long) so a page never cuts a beat in half.
 */
export function stepPages(steps: number, groupSteps: number): StepPage[] {
  const size = Math.max(groupSteps, Math.floor(MAX_PAGE_STEPS / groupSteps) * groupSteps);
  const pages: StepPage[] = [];
  for (let start = 0; start < steps; start += size) {
    const end = Math.min(start + size, steps);
    pages.push({ start, end, label: `Steps ${start + 1}–${end}` });
  }
  return pages;
}
