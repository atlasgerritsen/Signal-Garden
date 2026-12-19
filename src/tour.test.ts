// @vitest-environment jsdom
// jsdom supplies DOMParser, which reads index.html to check each step points at something real.
import { describe, expect, it } from 'vitest';
import html from '../index.html?raw';
import { TOUR_STEPS, boxAround, boxesByLine, placeTourCard, tabTourSteps } from './tour';

describe('the tour steps', () => {
  it('visits all four tabs, in tab order', () => {
    const tabs = TOUR_STEPS.map((step) => step.tab).filter((tab, i, all) => tab !== all[i - 1]);
    expect(tabs).toEqual(['sound', 'loops', 'sheet', 'play']);
  });

  it('points each step at something on the page', () => {
    const page = new DOMParser().parseFromString(html, 'text/html');
    for (const step of TOUR_STEPS) {
      const found = step.target.split(',').some((one) => page.querySelector(one.trim()));
      expect(found, step.title).toBe(true);
    }
  });

  it('explains every step in full sentences', () => {
    for (const step of TOUR_STEPS) expect(step.text, step.title).toMatch(/[.!]$/);
  });
});

describe('each tab’s own tips', () => {
  it('has tips for every tab, all about that tab, without the whole tour’s welcome and goodbye', () => {
    for (const tab of ['sound', 'loops', 'sheet', 'play'] as const) {
      const steps = tabTourSteps(tab);
      expect(steps.length, tab).toBeGreaterThan(1);
      expect(steps.every((step) => step.tab === tab), tab).toBe(true);
    }
    const all = (['sound', 'loops', 'sheet', 'play'] as const).flatMap(tabTourSteps).map((step) => step.title);
    expect(all).not.toContain('Four parts, four tabs');
    expect(all).not.toContain('That’s everything');
  });
});

describe('boxAround', () => {
  it('rings a few buttons in a row as one box, without the space beyond them', () => {
    const undo = { left: 300, top: 100, width: 70, height: 30 }, importBtn = { left: 560, top: 100, width: 110, height: 30 };
    expect(boxAround([undo, importBtn])).toEqual({ left: 300, top: 100, width: 370, height: 30 });
  });

  it('has nothing to ring when nothing is on screen', () => {
    expect(boxAround([])).toBeNull();
  });
});

describe('boxesByLine', () => {
  it('gives a row of buttons that wrapped onto two lines a ring on each line', () => {
    const undo = { left: 500, top: 100, width: 60, height: 30 }, exportBtn = { left: 640, top: 100, width: 120, height: 30 };
    const importBtn = { left: 10, top: 140, width: 120, height: 30 };
    expect(boxesByLine([undo, exportBtn, importBtn])).toEqual([
      { left: 500, top: 100, width: 260, height: 30 },
      { left: 10, top: 140, width: 120, height: 30 },
    ]);
  });

  it('keeps buttons on one line in one ring', () => {
    expect(boxesByLine([{ left: 0, top: 100, width: 50, height: 30 }, { left: 60, top: 102, width: 50, height: 26 }])).toEqual([{ left: 0, top: 100, width: 110, height: 30 }]);
  });
});

describe('placeTourCard', () => {
  const viewport = { width: 1000, height: 800 };
  const card = { width: 300, height: 150 };

  it('centers the card under a target near the top', () => {
    expect(placeTourCard({ left: 400, top: 100, width: 200, height: 50 }, card, viewport)).toEqual({ left: 350, top: 162 });
  });

  it('puts the card above a target near the bottom', () => {
    expect(placeTourCard({ left: 400, top: 700, width: 200, height: 50 }, card, viewport).top).toBe(538);
  });

  it('keeps the card inside the window beside a target at the edge', () => {
    expect(placeTourCard({ left: 0, top: 100, width: 40, height: 40 }, card, viewport).left).toBe(16);
    expect(placeTourCard({ left: 980, top: 100, width: 20, height: 40 }, card, viewport).left).toBe(684);
  });

  it('sits at the bottom of the window over a target too tall to go around', () => {
    expect(placeTourCard({ left: 0, top: 20, width: 1000, height: 760 }, card, viewport).top).toBe(634);
  });

  it('sits in the middle when the target is not on screen', () => {
    expect(placeTourCard(null, card, viewport)).toEqual({ left: 350, top: 325 });
  });
});
