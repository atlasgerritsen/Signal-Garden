import { describe, expect, it } from 'vitest';
import { SCOPE_DEFAULT_HEIGHT, SCOPE_MIN_HEIGHT, clampScopeHeight, parseStoredScopeHeight, SCOPE_GRID_COLUMNS, scopeGridLines, scopeMaxHeight } from './scopeSize';

describe('waveform height', () => {
  it('starts taller than the old 120px screen', () => {
    expect(parseStoredScopeHeight(null, 900)).toBe(SCOPE_DEFAULT_HEIGHT);
    expect(SCOPE_DEFAULT_HEIGHT).toBeGreaterThan(120);
  });

  it('keeps a dragged height between the minimum and the window limit', () => {
    expect(clampScopeHeight(10, 900)).toBe(SCOPE_MIN_HEIGHT);
    expect(clampScopeHeight(5000, 900)).toBe(scopeMaxHeight(900));
    expect(clampScopeHeight(250.4, 900)).toBe(250);
  });

  it('never lets the waveform fill most of a short window', () => {
    expect(scopeMaxHeight(500)).toBe(300);
    expect(clampScopeHeight(400, 500)).toBe(300);
  });

  it('falls back to the default for a missing or garbled saved height', () => {
    for (const bad of ['', 'tall', 'NaN', 'Infinity']) {
      expect(parseStoredScopeHeight(bad, 900), JSON.stringify(bad)).toBe(SCOPE_DEFAULT_HEIGHT);
    }
    expect(parseStoredScopeHeight('260', 900)).toBe(260);
  });

  it('keeps grid cells square, adding rows as the waveform grows instead of stretching them', () => {
    // 960px wide: 10 columns of 96px, so rows are 96px apart around the middle line.
    expect(scopeGridLines(960, 180)).toEqual([90 - 96, 90, 90 + 96].filter(y => y > 0 && y < 180));
    expect(scopeGridLines(960, 400)).toEqual([8, 104, 200, 296, 392]);
    for (const width of [320, 960, 1400]) {
      for (let h = SCOPE_MIN_HEIGHT; h <= 480; h += 7) {
        const lines = scopeGridLines(width, h);
        expect(lines, `${width}×${h}`).toContain(h / 2);
        lines.slice(1).forEach((y, i) => expect(y - lines[i], `${width}×${h}`).toBeCloseTo(width / SCOPE_GRID_COLUMNS));
        expect(lines[0], `${width}×${h}`).toBeGreaterThan(0);
        expect(lines.at(-1)!, `${width}×${h}`).toBeLessThan(h);
      }
    }
    expect(scopeGridLines(960, 480).length).toBeGreaterThan(scopeGridLines(960, 180).length);
  });

  it('draws just the middle line before the waveform has a width', () => {
    expect(scopeGridLines(0, 180)).toEqual([90]);
  });
});
