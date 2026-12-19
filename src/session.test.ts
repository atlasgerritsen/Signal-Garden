import { describe, expect, it } from 'vitest';
import { DRUMS } from './theory';
import { MELODY_ROWS, cleanLoopName, deleteLoop, findSavedLoop, parseSavedLoops, parseSession, saveLoop, serializeSession } from './session';
import type { Session } from './session';

const emptyRows = (n: number, steps = 16) => Array.from({ length: n }, () => Array(steps).fill(false));
const defaults: Session = {
  synth: { engine: 'analog', wave: 'sawtooth', octave: 0, detune: 12, fmRatio: 2, fmDepth: 3, vibrato: 0, body: 0, cutoff: 2400, res: 6, envAmt: .45, a: .01, d: .35, s: .55, r: .4, delayTime: .32, feedback: .38, delayMix: .25, reverb: .25, volume: .7 },
  preset: 'Glass Lead',
  instrument: 'Glass Lead',
  loop: { bpm: 118, swing: .1, gate: 1, drumLevel: .8, melLevel: .8, root: 0, scale: 'minPent', seqOct: 3, drumsOn: true, melOn: true, swingOn: true, meter: '4/4' },
  grid: { drum: emptyRows(DRUMS.length), mel: emptyRows(MELODY_ROWS) },
  pattern: 'House',
  layers: [],
};

describe('saved sessions', () => {
  it('bring back a loop and sound exactly as they were saved', () => {
    const edited: Session = structuredClone(defaults);
    edited.synth = { ...edited.synth, engine: 'fm', wave: 'sine', cutoff: 900, recording: 'violin' };
    edited.preset = null; edited.instrument = 'Piano';
    edited.loop = { ...edited.loop, bpm: 92, scale: 'dorian', root: 5, melOn: false, swingOn: false, drumLevel: .3, melLevel: .9 };
    edited.grid.drum[0][0] = true; edited.grid.mel[3][7] = true;
    edited.pattern = 'Trap';
    edited.layers = [{ name: 'Layer 1', bars: 4, notes: [{ midi: 48, pos: 0, len: 3.5 }, { midi: 55, pos: 17.2, len: 1 }], sound: { ...edited.synth, engine: 'super' }, instrument: 'Warm Pad', muted: true, meter: '4/4', snap: 2 }];
    expect(parseSession(serializeSession(edited), defaults)).toEqual(edited);
  });

  it('start fresh when nothing was saved or the save is unreadable', () => {
    expect(parseSession(null, defaults)).toBeNull();
    expect(parseSession('not json{', defaults)).toBeNull();
    expect(parseSession('[1,2,3]', defaults)).toBeNull();
  });

  it('give saves from before the Melody level existed the default level, keeping their Drums level', () => {
    const { melLevel: _, ...oldLoop } = { ...defaults.loop, drumLevel: .4 };
    const oldSave = { ...defaults, loop: oldLoop };
    const loop = parseSession(JSON.stringify(oldSave), defaults)!.loop;
    expect(loop.drumLevel).toBe(.4);
    expect(loop.melLevel).toBe(defaults.loop.melLevel);
  });

  it('keep the drums of saves from before the Shaker existed, with an empty Shaker row', () => {
    const oldSave = structuredClone(defaults);
    oldSave.grid.drum = emptyRows(DRUMS.length - 1);
    oldSave.grid.drum[0][4] = true;
    const { drum } = parseSession(JSON.stringify(oldSave), defaults)!.grid;
    expect(drum).toHaveLength(DRUMS.length);
    expect(drum[0][4]).toBe(true);
    expect(drum[DRUMS.length - 1].some(Boolean)).toBe(false);
  });

  it('remember which instrument to reset to in saves made before Reset sound existed', () => {
    const oldSave: Partial<Session> = { ...defaults, preset: 'Cello' };
    delete oldSave.instrument;
    expect(parseSession(JSON.stringify(oldSave), defaults)!.instrument).toBe('Cello');
  });

  it('keep a grid in another time signature, sized to fit it', () => {
    const waltz = { ...structuredClone(defaults), loop: { ...defaults.loop, meter: '3/4' as const }, grid: { drum: emptyRows(DRUMS.length, 12), mel: emptyRows(MELODY_ROWS, 12) } };
    waltz.grid.drum[0][11] = true;
    expect(parseSession(serializeSession(waltz), defaults)).toEqual(waltz);
    // A 16-step grid saved with 3/4 doesn't fit, so it is replaced by an empty 12-step one.
    const mismatched = parseSession(JSON.stringify({ ...waltz, grid: defaults.grid }), defaults)!;
    expect(mismatched.grid.mel.every((row) => row.length === 12 && !row.some(Boolean))).toBe(true);
  });

  it('treat layers saved before time signatures and snap existed as 4/4 and unsnapped', () => {
    const json = JSON.stringify({ layers: [{ name: 'Layer 1', bars: 1, notes: [{ midi: 60, pos: 15, len: 1 }], sound: {}, instrument: 'Piano', muted: false }] });
    const [layer] = parseSession(json, defaults)!.layers;
    expect(layer.meter).toBe('4/4'); expect(layer.snap).toBe(0); expect(layer.notes).toHaveLength(1);
  });

  it('keep good studio layers and notes, dropping broken ones', () => {
    const goodNote = { midi: 60, pos: 2, len: 1 };
    const json = JSON.stringify({
      layers: [
        { name: 'Layer 1', bars: 2, notes: [goodNote, { midi: 60, pos: 40, len: 1 }, { midi: 200, pos: 1, len: 1 }, 'x'], sound: { engine: 'kazoo' }, instrument: 'Cello', muted: false },
        { name: 'Layer 2', bars: 3, notes: [], sound: {}, instrument: 'Cello', muted: false },
        'junk',
      ],
    });
    const [layer, ...rest] = parseSession(json, defaults)!.layers;
    expect(rest).toEqual([]);
    expect(layer.notes).toEqual([goodNote]);
    expect(layer.sound.engine).toBe('analog');
    expect(parseSession('{}', defaults)!.layers).toEqual([]);
  });

  it('replace invalid or missing settings with the defaults', () => {
    const json = JSON.stringify({
      synth: { engine: 'kazoo', wave: 'square', cutoff: 'loud', recording: 'banjo' },
      preset: 'Not A Preset',
      loop: { bpm: 999, root: 14, seqOct: 9, drumsOn: 'yes' },
      grid: { drum: [[true]], mel: emptyRows(MELODY_ROWS).map((row) => row.map(() => true)) },
      pattern: 42,
    });
    const restored = parseSession(json, defaults)!;
    expect(restored.synth.engine).toBe('analog');
    expect(restored.synth.wave).toBe('square');
    expect(restored.synth.cutoff).toBe(2400);
    expect(restored.synth.recording).toBeUndefined();
    expect(restored.preset).toBeNull();
    expect(restored.instrument).toBe('Glass Lead');
    expect(restored.loop.bpm).toBe(180); // kept within the Tempo knob's range
    expect(restored.loop.root).toBe(0);
    expect(restored.loop.seqOct).toBe(3);
    expect(restored.loop.drumsOn).toBe(true);
    expect(restored.grid.drum).toEqual(defaults.grid.drum);
    expect(restored.grid.mel.every((row) => row.every(Boolean))).toBe(true);
    expect(restored.pattern).toBeNull();
  });
});

describe('my saved loops', () => {
  const withBpm = (bpm: number): Session => ({ ...structuredClone(defaults), loop: { ...defaults.loop, bpm } });

  it('keep each loop under its own name and survive being stored', () => {
    let loops = saveLoop([], 'Night drive', withBpm(90));
    loops = saveLoop(loops, 'Sunday', withBpm(120));
    const restored = parseSavedLoops(JSON.stringify(loops), defaults);
    expect(restored.map((l) => l.name)).toEqual(['Night drive', 'Sunday']);
    expect(restored[0].session.loop.bpm).toBe(90);
    expect(restored[1].session.loop.bpm).toBe(120);
  });

  it('replace a loop saved again under the same name, ignoring capitals', () => {
    let loops = saveLoop([], 'Groove', withBpm(90));
    loops = saveLoop(loops, 'Other', withBpm(100));
    loops = saveLoop(loops, 'groove', withBpm(140));
    expect(loops.map((l) => [l.name, l.session.loop.bpm])).toEqual([['groove', 140], ['Other', 100]]);
  });

  it('can tell when a name is already taken, ignoring capitals, so saving can ask before replacing', () => {
    const loops = saveLoop([], 'Night drive', withBpm(90));
    expect(findSavedLoop(loops, 'night DRIVE')?.name).toBe('Night drive');
    expect(findSavedLoop(loops, 'Sunday')).toBeUndefined();
  });

  it('are not changed by later edits to the loop that was saved', () => {
    const live = withBpm(90);
    const loops = saveLoop([], 'Snapshot', live);
    live.grid.drum[0][0] = true; live.loop.bpm = 150;
    expect(loops[0].session.grid.drum[0][0]).toBe(false);
    expect(loops[0].session.loop.bpm).toBe(90);
  });

  it('can be deleted', () => {
    const loops = saveLoop(saveLoop([], 'Keep', defaults), 'Remove me', defaults);
    expect(deleteLoop(loops, 'remove me').map((l) => l.name)).toEqual(['Keep']);
  });

  it('skip unreadable entries instead of losing the whole list', () => {
    const json = JSON.stringify([{ name: 'Good', session: defaults }, { name: '   ', session: defaults }, { name: 'No session' }, 'junk', { name: 'good', session: defaults }]);
    expect(parseSavedLoops(json, defaults).map((l) => l.name)).toEqual(['Good']);
    expect(parseSavedLoops('{oops', defaults)).toEqual([]);
    expect(parseSavedLoops(null, defaults)).toEqual([]);
  });

  it('get tidy names', () => {
    expect(cleanLoopName('  my   new  loop ')).toBe('my new loop');
    expect(cleanLoopName('   ')).toBe('');
    expect(cleanLoopName('x'.repeat(60))).toHaveLength(40);
  });

  it('are cut short without splitting an emoji in half', () => {
    // Each 🎵 takes two of the 40 slots, so a cut at 40 would land in the middle of the 20th.
    expect(cleanLoopName('a' + '🎵'.repeat(30))).toBe('a' + '🎵'.repeat(19));
    // A family emoji is several emoji joined together; it is kept whole or left out.
    expect(cleanLoopName('x'.repeat(35) + '👨‍👩‍👧')).toBe('x'.repeat(35));
  });
});

describe('the sheet music score', () => {
  const withScore = (): Session => ({
    ...structuredClone(defaults),
    score: { bpm: 96, meter: '3/4', keySignature: -3, bars: 2, parts: [{ name: 'Part 1', instrument: 'Flute', sound: defaults.synth, notes: [{ midi: 72, pos: 4, len: 8 }] }] },
  });

  it('survives a refresh exactly as it was', () => {
    expect(parseSession(serializeSession(withScore()), defaults)).toEqual(withScore());
  });

  it('drops notes that are out of range and fixes impossible settings', () => {
    const broken = JSON.parse(serializeSession(withScore()));
    broken.score.bpm = 9000; broken.score.keySignature = 12;
    broken.score.parts[0].notes.push({ midi: 200, pos: 0, len: 1 }, { midi: 60, pos: 999, len: 1 }, { midi: 60, pos: 1.5, len: 1 });
    const score = parseSession(JSON.stringify(broken), defaults)!.score!;
    expect([score.bpm, score.keySignature]).toEqual([240, 0]);
    expect(score.parts[0].notes).toEqual([{ midi: 72, pos: 4, len: 8 }]);
  });

  it('keeps a name given to a layer, trimmed, and forgets a blank one', () => {
    const named = JSON.parse(serializeSession(withScore()));
    named.score.parts[0].label = '  Right hand  ';
    named.score.parts.push({ ...named.score.parts[0], name: 'Part 2', label: '   ' });
    const [first, second] = parseSession(JSON.stringify(named), defaults)!.score!.parts;
    expect(first.label).toBe('Right hand');
    expect(second).not.toHaveProperty('label');
  });

  it('keeps a drum staff, dropping anything that isn\'t a drum', () => {
    const drums = withScore();
    drums.score!.parts.push({ name: 'Drums', instrument: 'Drums', sound: defaults.synth, drums: true, notes: [{ midi: 36, pos: 0, len: 2 }, { midi: 61, pos: 2, len: 2 }] });
    const part = parseSession(serializeSession(drums), defaults)!.score!.parts[1];
    expect([part.drums, part.notes]).toEqual([true, [{ midi: 36, pos: 0, len: 2 }]]);
  });

  it('is left out of saved loops, so loading one never replaces the sheet music', () => {
    const [saved] = saveLoop([], 'Mine', withScore());
    expect(saved.session.score).toBeUndefined();
  });
});
