import { describe, expect, it } from 'vitest';
import { exportBars, finishTake, layerBar, nextLayerName, notesInBar, snapNotes, swungPosition } from './studio';

describe('a finished take', () => {
  it('keeps notes exactly where they were played', () => {
    expect(finishTake([{ midi: 60, start: 3.27, end: 5.1 }], 1, 16)).toEqual([{ midi: 60, pos: 3.27, len: 5.1 - 3.27 }]);
  });

  it('moves a note played just before the take to its first beat', () => {
    expect(finishTake([{ midi: 60, start: -.4, end: 2 }], 1, 16)).toEqual([{ midi: 60, pos: 0, len: 2 }]);
  });

  it('stops notes still held at the end, and drops notes outside the take', () => {
    const notes = finishTake([{ midi: 62, start: 60, end: null }, { midi: 64, start: -3, end: 1 }, { midi: 65, start: 64, end: 65 }], 4, 16);
    expect(notes).toEqual([{ midi: 62, pos: 60, len: 4 }]);
  });

  it('puts notes in the order they were played', () => {
    const notes = finishTake([{ midi: 67, start: 9, end: 10 }, { midi: 60, start: 1, end: 2 }], 1, 16);
    expect(notes.map((n) => n.midi)).toEqual([60, 67]);
  });
});

describe('layer playback', () => {
  it('starts a layer on its first bar and repeats it', () => {
    // A 4-bar layer recorded starting at loop bar 5 plays its bar 0 on loop bars 9, 13, ...
    expect([9, 10, 11, 12, 13].map((b) => layerBar(b, 5, 4))).toEqual([0, 1, 2, 3, 0]);
    expect(layerBar(0, 0, 2)).toBe(0);
  });

  it('finds the notes of one bar, timed from that bar', () => {
    const notes = [{ midi: 60, pos: 1, len: 1 }, { midi: 62, pos: 17.5, len: 1 }, { midi: 64, pos: 32, len: 1 }];
    expect(notesInBar(notes, 1, 16)).toEqual([{ midi: 62, pos: 1.5, len: 1 }]);
  });

  it('names new layers one after the highest so far', () => {
    expect(nextLayerName([])).toBe('Layer 1');
    expect(nextLayerName(['Layer 1', 'Layer 4', 'Bass'])).toBe('Layer 5');
  });
});

describe('snapping a layer', () => {
  const played = [{ midi: 60, pos: .3, len: 1 }, { midi: 62, pos: 5.8, len: 1 }, { midi: 64, pos: 10.9, len: 1 }];

  it('leaves exact timing alone when snap is off', () => {
    expect(snapNotes(played, 0, 16)).toBe(played);
  });

  it('moves notes to the nearest sixteenth, eighth or quarter note', () => {
    expect(snapNotes(played, 1, 16).map((n) => n.pos)).toEqual([0, 6, 11]);
    expect(snapNotes(played, 2, 16).map((n) => n.pos)).toEqual([0, 6, 10]);
    expect(snapNotes(played, 4, 16).map((n) => n.pos)).toEqual([0, 4, 12]);
  });

  it('moves a note pulled to the very end to the start of the next pass', () => {
    expect(snapNotes([{ midi: 60, pos: 15.6, len: 1 }], 4, 16)[0].pos).toBe(0);
  });

  it('delays snapped offbeat sixteenths by the swing, like the loop does', () => {
    expect(swungPosition(5, .25)).toBe(5.25);
    expect(swungPosition(4, .25)).toBe(4);
    expect(swungPosition(5.4, .25)).toBe(5.4);
  });
});

describe('a take in another time signature', () => {
  it('ends after the bars of that signature', () => {
    // 3/4 has 12 steps a bar, so a 1-bar take ends at step 12.
    expect(finishTake([{ midi: 60, start: 11, end: null }, { midi: 62, start: 12.5, end: 13 }], 1, 12)).toEqual([{ midi: 60, pos: 11, len: 1 }]);
  });
});

describe('exporting', () => {
  it('lasts long enough for the longest unmuted layer to play once', () => {
    const layer = (bars: number, muted = false) => ({ bars, muted });
    expect(exportBars([layer(2), layer(4)])).toBe(4);
    expect(exportBars([layer(2), layer(8, true)])).toBe(2);
  });

  it('is one bar of the loop when there are no layers', () => {
    expect(exportBars([])).toBe(1);
  });
});
