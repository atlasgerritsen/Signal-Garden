import { describe, expect, it } from 'vitest';
import { placeHelpBox } from './knobHelp';
import { KDEF } from './theory';

describe('dial explanations', () => {
  it('every dial explains what it does in a full sentence', () => {
    for (const [key, knob] of Object.entries(KDEF)) {
      expect(knob.help.length, key).toBeGreaterThan(20);
      expect(knob.help, key).toMatch(/\.$/);
    }
  });
});

describe('placeHelpBox', () => {
  const viewport = { width: 1000, height: 800 };
  const box = { width: 200, height: 80 };

  it('centers the box above the dial when there is room', () => {
    expect(placeHelpBox({ left: 400, top: 300, width: 60, height: 60 }, box, viewport)).toEqual({ left: 330, top: 212 });
  });

  it('puts the box below a dial near the top of the window', () => {
    expect(placeHelpBox({ left: 400, top: 40, width: 60, height: 60 }, box, viewport).top).toBe(108);
  });

  it('keeps the box inside the window beside a dial at the edge', () => {
    expect(placeHelpBox({ left: 0, top: 300, width: 60, height: 60 }, box, viewport).left).toBe(16);
    expect(placeHelpBox({ left: 950, top: 300, width: 60, height: 60 }, box, viewport).left).toBe(784);
  });
});
