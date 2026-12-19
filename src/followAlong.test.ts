import { describe, expect, it } from 'vitest';
import { followSteps, keySpans, keysOnKeyboard, octaveToShow, slideWindow, stepPlayed } from './followAlong';

// A melody line with a chord on the third beat, written out of order the way edits can leave it.
const notes = [
  { midi: 64, pos: 4 },
  { midi: 60, pos: 0 },
  { midi: 67, pos: 8 }, { midi: 60, pos: 8 }, { midi: 64, pos: 8 },
  { midi: 72, pos: 12 },
];

describe('following along with a layer of the sheet music', () => {
  it('plays the notes in the order they come in the music, skipping rests', () => {
    expect(followSteps([notes], false).map((s) => s.pos)).toEqual([0, 4, 8, 12]);
    expect(followSteps([notes], false)[0]).toEqual({ pos: 0, midis: [60], ends: [0], notes: [{ layer: 0, index: 1 }] });
  });

  it('makes notes that start together one step, pressed together', () => {
    const chord = followSteps([notes], false)[2];
    expect(chord.midis).toEqual([60, 64, 67]);
    expect(chord.notes.map((n) => n.index).sort()).toEqual([2, 3, 4]);
  });

  it('keeps only the top note of a chord in Melody only', () => {
    const steps = followSteps([notes], true);
    expect(steps.map((s) => s.midis)).toEqual([[60], [64], [67], [72]]);
    expect(steps[2].notes).toEqual([{ layer: 0, index: 2 }]);
  });

  it('has nothing to follow in an empty layer', () => {
    expect(followSteps([[]], false)).toEqual([]);
    expect(followSteps([], false)).toEqual([]);
  });

  it('counts a step as played only when all its keys are down', () => {
    const chord = followSteps([notes], false)[2];
    expect(stepPlayed(chord.midis, [60, 64])).toBe(false);
    expect(stepPlayed(chord.midis, [60, 64, 67])).toBe(true);
    expect(stepPlayed(chord.midis, [59, 60, 64, 67])).toBe(true);
  });

  it('moves the keyboard only when the next keys are off it', () => {
    const step = (midis: number[]) => ({ pos: 0, midis, ends: midis.map(() => 0), notes: [] });
    // A 29-key keyboard from C4 (60) reaches E6 (88).
    expect(octaveToShow(step([72]), 4, 29, 1, 6)).toBe(4);
    expect(octaveToShow(step([48, 52]), 4, 29, 1, 6)).toBe(3);
    expect(octaveToShow(step([96]), 4, 29, 1, 6)).toBe(6);
    expect(octaveToShow(step([12]), 4, 29, 1, 6)).toBe(1);
  });
});

describe('following both hands at once', () => {
  // A right hand of quarter notes over a left hand of half notes, as on a piano score.
  const right = [{ midi: 72, pos: 0 }, { midi: 74, pos: 4 }, { midi: 76, pos: 8 }];
  const left = [{ midi: 48, pos: 0 }, { midi: 43, pos: 8 }];

  it('presses notes that start together in either hand as one step', () => {
    const steps = followSteps([right, left], false);
    expect(steps.map((s) => s.midis)).toEqual([[48, 72], [74], [43, 76]]);
    expect(steps[0].notes).toEqual([{ layer: 0, index: 0 }, { layer: 1, index: 0 }]);
  });

  it('keeps one note per hand in Melody only', () => {
    const chords = [[{ midi: 72, pos: 0 }, { midi: 76, pos: 0 }], [{ midi: 48, pos: 0 }, { midi: 55, pos: 0 }]];
    expect(followSteps(chords, true)[0].midis).toEqual([55, 76]);
  });

  it('brings notes the keyboard can\'t reach onto it by octaves', () => {
    // 29 keys from C3 (48) reach E5 (76): G5 (79) comes down to G4, and C2 (36) up to C3.
    expect(keysOnKeyboard([36, 79], 48, 29)).toEqual([48, 67]);
    expect(keysOnKeyboard([48, 72], 48, 29)).toEqual([48, 72]);
    // Two notes that land on the same key are pressed once.
    expect(keysOnKeyboard([48, 60], 60, 13)).toEqual([60]);
  });
});

describe('showing a key held while the other hand plays on', () => {
  // Right hand: four quarter notes. Left hand: a half note, then two quarters.
  const right = [{ midi: 72, pos: 0, len: 4 }, { midi: 74, pos: 4, len: 4 }, { midi: 76, pos: 8, len: 4 }, { midi: 77, pos: 12, len: 4 }];
  const left = [{ midi: 48, pos: 0, len: 8 }, { midi: 43, pos: 8, len: 4 }, { midi: 45, pos: 12, len: 4 }];
  const steps = followSteps([right, left], false);

  it('knows where each key is let go', () => {
    expect(steps[0]).toMatchObject({ midis: [48, 72], ends: [8, 4] });
  });

  it('stretches a held key across the steps played while it is down', () => {
    const spans = keySpans(steps, 0, 4);
    expect(spans.find((s) => s.midi === 48)).toMatchObject({ firstCol: 0, lastCol: 1, lane: 0, startsHere: true });
    // Every other key is in its own column; the right hand's keys sit above the held one.
    expect(spans.filter((s) => s.midi !== 48).every((s) => s.firstCol === s.lastCol)).toBe(true);
    expect(spans.find((s) => s.midi === 74)).toMatchObject({ firstCol: 1, lane: 1 });
  });

  it('shows a key still held from before at the start of the row', () => {
    const spans = keySpans(steps, 1, 3);
    expect(spans[0]).toMatchObject({ midi: 48, firstCol: 0, lastCol: 0, startsHere: false });
    expect(spans.filter((s) => s.startsHere).map((s) => s.firstCol)).toEqual([0, 1, 1, 2, 2]);
  });

  it('stacks a chord lowest at the bottom, and stops a hold at the edge of the row', () => {
    const chord = followSteps([[{ midi: 60, pos: 0, len: 16 }, { midi: 64, pos: 0, len: 4 }, { midi: 67, pos: 4, len: 4 }]], false);
    const spans = keySpans(chord, 0, 1);
    expect(spans.map((s) => [s.midi, s.lane, s.lastCol])).toEqual([[60, 0, 0], [64, 1, 0]]);
  });

  it('uses the keys given for each note, as when notes move onto the keyboard', () => {
    expect(keySpans(steps, 0, 1, (m) => m.map((n) => n + 12)).map((s) => s.midi)).toEqual([60, 84]);
  });
});

describe('the line of bars shown on the Play along tab', () => {
  it('stays put until you pass the middle of the line, then starts again at your bar', () => {
    // A line of 6 bars from bar 0, in a 32-bar score.
    expect([0, 1, 2].map((bar) => slideWindow(bar, 0, 6, 32))).toEqual([0, 0, 0]);
    expect(slideWindow(3, 0, 6, 32)).toBe(3);
    // A line of 5 bars: its middle is the third bar.
    expect(slideWindow(2, 10, 5, 32)).toBe(2);
    expect(slideWindow(12, 10, 5, 32)).toBe(10);
    expect(slideWindow(13, 10, 5, 32)).toBe(13);
  });

  it('moves on even with one bar on the line', () => {
    expect(slideWindow(1, 0, 1, 32)).toBe(1);
  });

  it('stops at the end of the score, so the last bars stay on screen', () => {
    expect(slideWindow(17, 14, 6, 20)).toBe(14);
    expect(slideWindow(19, 14, 6, 20)).toBe(14);
  });

  it('jumps to your bar after starting over', () => {
    expect(slideWindow(0, 14, 6, 20)).toBe(0);
  });
});
