import { describe, expect, it } from 'vitest';
import { describeLoopSettings } from './loopSummary';
import type { LoopState } from './session';

const startingLoop: LoopState = {
  bpm: 118, swing: .1, gate: 1, drumLevel: .8, melLevel: .8, root: 0, scale: 'minPent', seqOct: 3,
  drumsOn: true, melOn: true, swingOn: true, meter: '4/4',
};

describe('Advanced settings summary', () => {
  it('reads out the tempo, time signature, swing, key and mix', () => {
    expect(describeLoopSettings(startingLoop)).toBe('118 BPM · 4/4 · Swing 10% · C minor pentatonic · Drums 80% · Melody 80%');
  });

  it('says when swing, drums or melody are switched off', () => {
    expect(describeLoopSettings({ ...startingLoop, swingOn: false, drumsOn: false, melOn: false }))
      .toBe('118 BPM · 4/4 · No swing · C minor pentatonic · Drums off · Melody off');
  });

  it('uses sharps and the Scale menu names', () => {
    expect(describeLoopSettings({ ...startingLoop, root: 6, scale: 'dorian', meter: '6/8', bpm: 92.6 }))
      .toBe('93 BPM · 6/8 · Swing 10% · F♯ dorian · Drums 80% · Melody 80%');
  });
});
