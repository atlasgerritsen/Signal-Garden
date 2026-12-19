import { describe, expect, it } from 'vitest';
import { METERS } from './theory';
import { MAX_PAGE_STEPS, stepPages } from './stepPages';

const labels = (meter: keyof typeof METERS) => stepPages(METERS[meter].steps, METERS[meter].groupSteps).map((p) => p.label);

describe('pages of the Live loops grid on a phone', () => {
  it('splits a 4/4 bar into two halves of eight', () => {
    expect(labels('4/4')).toEqual(['Steps 1–8', 'Steps 9–16']);
  });

  it('starts every page on a beat, even when the bar does not halve evenly', () => {
    expect(labels('3/4')).toEqual(['Steps 1–8', 'Steps 9–12']);
    expect(labels('6/8')).toEqual(['Steps 1–6', 'Steps 7–12']);
    expect(labels('5/4')).toEqual(['Steps 1–8', 'Steps 9–16', 'Steps 17–20']);
  });

  it('covers every step exactly once, with no page wider than fits on a phone', () => {
    for (const { steps, groupSteps } of Object.values(METERS)) {
      const pages = stepPages(steps, groupSteps);
      expect(pages[0].start).toBe(0);
      expect(pages.at(-1)!.end).toBe(steps);
      pages.forEach((p, i) => {
        if (i > 0) expect(p.start).toBe(pages[i - 1].end);
        expect(p.end - p.start).toBeLessThanOrEqual(MAX_PAGE_STEPS);
        expect(p.start % groupSteps).toBe(0);
      });
    }
  });
});
