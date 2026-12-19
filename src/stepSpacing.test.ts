import { describe, expect, it } from 'vitest';
import { naturalWidth, spaceSteps } from './stepSpacing';

describe('spacing the steps of a bar', () => {
  it('spreads steps evenly when nothing needs extra room', () => {
    const { edges, centers } = spaceSteps(4, 80, []);
    expect(edges).toEqual([0, 20, 40, 60, 80]);
    expect(centers).toEqual([10, 30, 50, 70]);
  });

  it('gives a note room after the note before it, keeping the bar the same width', () => {
    const { edges, centers } = spaceSteps(16, 240, [{ step: 5, after: 4, distance: 28 }]);
    expect(centers[5] - centers[4]).toBeCloseTo(28);
    expect(edges[16]).toBeCloseTo(240);
    // The other steps stay evenly spaced, just a little narrower.
    expect(centers[2] - centers[1]).toBeCloseTo(centers[9] - centers[8]);
    expect(centers[2] - centers[1]).toBeLessThan(15);
  });

  it('adds nothing when the notes are already far enough apart', () => {
    const { centers } = spaceSteps(16, 480, [{ step: 8, after: 4, distance: 28 }]);
    expect(centers[8] - centers[4]).toBeCloseTo(120);
  });

  it('meets every need on every staff at once', () => {
    const needs = [{ step: 1, after: 0, distance: 22 }, { step: 2, after: 1, distance: 22 }, { step: 4, after: 0, distance: 70 }];
    const { centers } = spaceSteps(8, 200, needs, 6);
    expect(centers[1] - centers[0]).toBeGreaterThanOrEqual(22 - 1e-6);
    expect(centers[2] - centers[1]).toBeGreaterThanOrEqual(22 - 1e-6);
    expect(centers[4] - centers[0]).toBeGreaterThanOrEqual(70 - 1e-6);
  });

  it('knows how wide a busy bar has to be, and squeezes evenly if it gets less', () => {
    // Sixteen sixteenths that each need 20px after the last: 15 gaps of 20, plus half a 6px step at each end.
    const needs = Array.from({ length: 15 }, (_, i) => ({ step: i + 1, after: i, distance: 20 }));
    expect(naturalWidth(16, needs, 6)).toBeCloseTo(306);
    const { centers, edges } = spaceSteps(16, 153, needs, 6);
    expect(edges[16]).toBeCloseTo(153);
    expect(centers[1] - centers[0]).toBeCloseTo(10);
  });
});
