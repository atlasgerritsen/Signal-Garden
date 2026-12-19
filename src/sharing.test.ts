import { describe, expect, it } from 'vitest';
import { DRUMS } from './theory';
import { MELODY_ROWS } from './session';
import { parseSharedFile, safeFileName, serializeSharedFile } from './sharing';
import type { Session } from './session';

const emptyRows = (n: number) => Array.from({ length: n }, () => Array(16).fill(false));
const defaults: Session = {
  synth: { engine: 'analog', wave: 'sawtooth', octave: 0, detune: 12, fmRatio: 2, fmDepth: 3, vibrato: 0, body: 0, cutoff: 2400, res: 6, envAmt: .45, a: .01, d: .35, s: .55, r: .4, delayTime: .32, feedback: .38, delayMix: .25, reverb: .25, volume: .7 },
  preset: 'Glass Lead',
  instrument: 'Glass Lead',
  loop: { bpm: 118, swing: .1, gate: 1, drumLevel: .8, melLevel: .8, root: 0, scale: 'minPent', seqOct: 3, drumsOn: true, melOn: true, swingOn: true, meter: '4/4' },
  grid: { drum: emptyRows(DRUMS.length), mel: emptyRows(MELODY_ROWS) },
  pattern: null,
  layers: [],
};

describe('shared sound files', () => {
  it('bring back the sound someone exported', () => {
    const sound = { ...defaults.synth, engine: 'fm' as const, cutoff: 900, fmDepth: 7, recording: 'violin' as const };
    const file = { kind: 'sound' as const, name: 'Dark violin', sound, instrument: 'Violin' };
    expect(parseSharedFile(serializeSharedFile(file), defaults)).toEqual(file);
  });

  it('keep knobs within range and drop settings that make no sense', () => {
    const json = JSON.stringify({ app: 'synth-workbench', kind: 'sound', name: 'Broken', instrument: 'Kazoo', sound: { cutoff: 1e9, engine: 'laser', wave: 'square' } });
    const parsed = parseSharedFile(json, defaults);
    expect(parsed?.kind).toBe('sound');
    if (parsed?.kind !== 'sound') return;
    expect(parsed.sound.cutoff).toBeLessThan(1e9);
    expect(parsed.sound.engine).toBe(defaults.synth.engine);
    expect(parsed.sound.wave).toBe('square');
    expect(parsed.instrument).toBe(defaults.instrument);
  });
});

describe('shared loop files', () => {
  it('bring back the grid, tempo, key and layers someone exported', () => {
    const session: Session = structuredClone(defaults);
    session.loop.bpm = 92; session.loop.scale = 'dorian';
    session.grid.drum[0][0] = true; session.grid.mel[3][7] = true;
    session.layers = [{ name: 'Layer 1', bars: 2, notes: [{ midi: 60, pos: 1, len: 2 }], sound: defaults.synth, instrument: 'Glass Lead', muted: false, meter: '4/4', snap: 0 }];
    const file = { kind: 'loop' as const, name: 'Night drive', session };
    expect(parseSharedFile(serializeSharedFile(file), defaults)).toEqual(file);
  });
});

describe('shared score files', () => {
  const score = {
    bpm: 96, meter: '3/4' as const, keySignature: -2, bars: 2,
    parts: [
      { name: 'Drums', instrument: 'Drums', sound: defaults.synth, drums: true, hidden: true, notes: [{ midi: 36, pos: 0, len: 2 }] },
      { name: 'Flute', instrument: 'Flute', sound: { ...defaults.synth, recording: 'flute' as const }, muted: true, notes: [{ midi: 70, pos: 4, len: 6 }, { midi: 74, pos: 12, len: 4 }] },
    ],
  };

  it('bring back every staff, its instrument, notes, mute and visibility, and the tempo, time, key and bars', () => {
    const file = { kind: 'score' as const, name: 'Funk with flute', score };
    expect(parseSharedFile(serializeSharedFile(file), defaults)).toEqual(file);
  });

  it('drop notes past the last bar and keep the rest', () => {
    const json = JSON.stringify({ app: 'synth-workbench', kind: 'score', name: 'Too long', score: { ...score, parts: [{ ...score.parts[1], notes: [{ midi: 70, pos: 0, len: 4 }, { midi: 72, pos: 999, len: 4 }] }] } });
    const parsed = parseSharedFile(json, defaults);
    expect(parsed?.kind === 'score' && parsed.score.parts[0].notes).toEqual([{ midi: 70, pos: 0, len: 4 }]);
  });

  it('turn away a score file with no staves to read', () => {
    expect(parseSharedFile('{"app":"synth-workbench","kind":"score","score":{"bpm":90}}', defaults)).toBeNull();
  });
});

describe('importing other files', () => {
  it('turns away files that aren’t sounds, loops or scores from this app', () => {
    expect(parseSharedFile('not json{', defaults)).toBeNull();
    expect(parseSharedFile('{"name":"package","version":"1.0.0"}', defaults)).toBeNull();
    expect(parseSharedFile('{"app":"synth-workbench","kind":"song"}', defaults)).toBeNull();
    expect(parseSharedFile('{"app":"synth-workbench","kind":"loop","session":[]}', defaults)).toBeNull();
  });

  it('gives a file with no usable name a placeholder one', () => {
    const json = JSON.stringify({ app: 'synth-workbench', kind: 'sound', name: '   ', sound: {} });
    expect(parseSharedFile(json, defaults)?.name).toBe('Imported');
  });
});

describe('safeFileName', () => {
  it('uses the name, minus characters files can’t have', () => {
    expect(safeFileName('Night drive / v2', 'loop', 'wav')).toBe('Night drive v2.wav');
  });

  it('keeps letters and numbers from any language', () => {
    expect(safeFileName('Café noir', 'loop', 'loop.json')).toBe('Café noir.loop.json');
    expect(safeFileName('Señor Mañana 2', 'loop', 'wav')).toBe('Señor Mañana 2.wav');
    expect(safeFileName('夜の雨', 'loop', 'wav')).toBe('夜の雨.wav');
  });

  it('falls back when there is no name', () => {
    expect(safeFileName(null, 'signal-garden-loop', 'wav')).toBe('signal-garden-loop.wav');
    expect(safeFileName('???', 'my-sound', 'sound.json')).toBe('my-sound.sound.json');
  });
});
