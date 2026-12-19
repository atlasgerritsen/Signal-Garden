import { describe, expect, it } from 'vitest';
import { angleAround, chooseDragMode, knobTurn, turnBetween } from './knobDrag';

const center = { x: 100, y: 100 };

describe('angleAround', () => {
  it('measures clockwise from straight up', () => {
    expect(angleAround(center, { x: 100, y: 80 })).toBeCloseTo(0);
    expect(angleAround(center, { x: 120, y: 100 })).toBeCloseTo(90);
    expect(angleAround(center, { x: 80, y: 100 })).toBeCloseTo(-90);
  });
});

describe('turnBetween', () => {
  it('takes the short way across the bottom of the dial', () => {
    expect(turnBetween(170, -170)).toBeCloseTo(20);
    expect(turnBetween(-170, 170)).toBeCloseTo(-20);
  });
});

describe('chooseDragMode', () => {
  it('waits until the pointer has moved a few pixels', () => {
    expect(chooseDragMode(center, { x: 100, y: 80 }, { x: 102, y: 80 })).toBeNull();
  });

  it('treats moving around the edge as a spin', () => {
    expect(chooseDragMode(center, { x: 100, y: 80 }, { x: 108, y: 81 })).toBe('spin');
  });

  it('treats dragging up from the center as a slide', () => {
    expect(chooseDragMode(center, { x: 100, y: 100 }, { x: 100, y: 90 })).toBe('slide');
  });

  it('treats dragging straight up from the top of the dial as a slide', () => {
    expect(chooseDragMode(center, { x: 100, y: 80 }, { x: 100, y: 60 })).toBe('slide');
  });
});

describe('knobTurn', () => {
  it('turns the knob up when spinning clockwise and down when spinning back', () => {
    const top = { x: 100, y: 80 }, right = { x: 120, y: 100 };
    expect(knobTurn('spin', center, top, right, false)).toBeCloseTo(90 / 270);
    expect(knobTurn('spin', center, right, top, false)).toBeCloseTo(-90 / 270);
  });

  it('keeps sliding up and to the right as turning up', () => {
    expect(knobTurn('slide', center, { x: 100, y: 100 }, { x: 100, y: 84 }, false)).toBeCloseTo(0.1);
    expect(knobTurn('slide', center, { x: 100, y: 100 }, { x: 116, y: 100 }, false)).toBeCloseTo(0.1);
  });

  it('ignores spinning right over the center, where the angle is unreliable', () => {
    expect(knobTurn('spin', center, { x: 100, y: 80 }, { x: 101, y: 101 }, false)).toBe(0);
  });
});
