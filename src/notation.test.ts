import { describe, expect, it } from 'vitest';
import { DRUM_LINES, accidentalCount, barAccidentals, beamGroups, chooseClef, drumAtStep, keySignature, notate, pitchAtStep, spell, splitDurations } from './notation';
import { DRUMS } from './theory';
import type { StaffNote } from './notation';

const note = (midi: number, pos: number, len: number): StaffNote => ({ midi, pos, len, ref: `${midi}@${pos}` });

describe('key signatures', () => {
  it('matches the key and scale picked on Live loops', () => {
    expect(keySignature(0, 'major')).toBe(0); // C major
    expect(keySignature(9, 'minor')).toBe(0); // A minor shares C major's notes
    expect(keySignature(2, 'dorian')).toBe(0); // D dorian too
    expect(keySignature(7, 'minPent')).toBe(-2); // G minor pentatonic: B♭ and E♭, like G minor
    expect(keySignature(4, 'dorian')).toBe(2); // E dorian: D major's F♯ and C♯
    expect(keySignature(1, 'minor')).toBe(4); // C♯ minor: four sharps
  });
});

describe('spelling', () => {
  it('puts middle C on step 35 and E4 on the treble bottom line', () => {
    expect(spell(60, 0)).toEqual({ step: 35, alter: 0 });
    expect(spell(64, 0)).toEqual({ step: 37, alter: 0 });
  });

  it('spells black keys with sharps in sharp keys and flats in flat keys', () => {
    expect(spell(61, 2)).toEqual({ step: 35, alter: 1 }); // C♯ in D major
    expect(spell(70, -2)).toEqual({ step: 41, alter: -1 }); // B♭ in B♭ major
    expect(spell(61, 0)).toEqual({ step: 35, alter: 1 }); // C♯ in C major
  });

  it('uses the key\'s own letters, even E♯ in F♯ major', () => {
    expect(spell(65, 6)).toEqual({ step: 37, alter: 1 }); // E♯4, not F4
  });

  it('turns a clicked line or space back into the pitch the key gives it', () => {
    expect(pitchAtStep(35, 0)).toBe(60);
    expect(pitchAtStep(38, 1)).toBe(66); // F line in G major is F♯
    // Every note of D major (two sharps) lands back on itself.
    for (const midi of [62, 64, 66, 67, 69, 71, 73, 74]) expect(pitchAtStep(spell(midi, 2).step, 2)).toBe(midi);
  });
});

describe('clef', () => {
  it('uses bass clef for low parts and treble otherwise', () => {
    expect(chooseClef([40, 43, 45])).toBe('bass');
    expect(chooseClef([60, 64, 67])).toBe('treble');
    expect(chooseClef([])).toBe('treble');
  });
});

describe('splitting into note values', () => {
  it('keeps whole beats whole and short notes inside their beat', () => {
    expect(splitDurations(0, 16, 4, 16)).toEqual([16]);
    expect(splitDurations(0, 6, 4, 16)).toEqual([6]); // dotted quarter on beat 1
    expect(splitDurations(2, 4, 4, 16)).toEqual([2, 2]); // across the beat: eighth tied to eighth
    expect(splitDurations(4, 8, 4, 16)).toEqual([4, 4]); // a half note on beat 2 is two tied quarters
    expect(splitDurations(8, 8, 4, 16)).toEqual([8]); // but on beat 3 it's a half
    expect(splitDurations(1, 3, 4, 16)).toEqual([3]);
  });

  it('works in 6/8, counted in dotted quarters', () => {
    expect(splitDurations(0, 12, 6, 12)).toEqual([12]);
    expect(splitDurations(0, 6, 6, 12)).toEqual([6]);
    expect(splitDurations(2, 6, 6, 12)).toEqual([4, 2]);
  });
});

describe('notate', () => {
  it('fills the gaps with rests and writes an empty bar as one whole-bar rest', () => {
    const bars = notate([note(60, 0, 4), note(62, 8, 4)], 16, 2, 4);
    expect(bars[0].map((e) => [e.start, e.dur, e.pitches.length])).toEqual([[0, 4, 1], [4, 4, 0], [8, 4, 1], [12, 4, 0]]);
    expect(bars[1]).toHaveLength(1);
    expect(bars[1][0].barRest).toBe(true);
  });

  it('makes a chord of notes that start together', () => {
    const [bar] = notate([note(64, 0, 2), note(60, 0, 2), note(67, 0, 2)], 16, 1, 4);
    expect(bar[0].pitches).toEqual([60, 64, 67]);
    expect(bar[0].refs).toHaveLength(3);
  });

  it('ties a note held over the bar line', () => {
    const bars = notate([note(60, 12, 8)], 16, 2, 4);
    const last = bars[0].at(-1)!, next = bars[1][0];
    expect([last.dur, last.tie]).toEqual([4, true]);
    expect([next.dur, next.continued, next.pitches]).toEqual([4, true, [60]]);
  });

  it('cuts a held note short where the next one starts', () => {
    const [bar] = notate([note(60, 0, 8), note(62, 2, 2)], 16, 1, 4);
    expect(bar[0]).toMatchObject({ start: 0, dur: 2, pitches: [60] });
  });

  it('beams eighths and sixteenths within a beat but not across beats or rests', () => {
    const [bar] = notate([note(60, 0, 2), note(62, 2, 1), note(64, 3, 1), note(65, 4, 2), note(67, 8, 2), note(69, 12, 1)], 16, 1, 4);
    expect(beamGroups(bar, 4).map((g) => g.map((i) => bar[i].start))).toEqual([[0, 2, 3]]);
  });
});

describe('drum staff', () => {
  it('has a line for every Live loops drum row, in the same order', () => {
    expect(DRUM_LINES.map((d) => d.name)).toEqual(DRUMS);
  });

  it('puts a click on the nearest drum: kick in the bottom space, snare in the third', () => {
    expect(drumAtStep(38).name).toBe('Kick');
    expect(drumAtStep(37).name).toBe('Kick');
    expect(drumAtStep(42).name).toBe('Snare');
    expect(drumAtStep(50).name).toBe('Open hat');
  });
});

describe('accidentals in a bar', () => {
  it('marks notes outside the key, then holds them for the rest of the bar', () => {
    // D major (F# and C#): F natural needs a natural sign, a second F natural doesn't, and F# then needs a sharp back.
    const [bar] = notate([note(65, 0, 4), note(65, 4, 4), note(66, 8, 4), note(61, 12, 4)], 16, 1, 4);
    const marks = barAccidentals(bar, 2);
    expect([...marks.entries()].map(([i, notes]) => [i, [...notes.entries()]])).toEqual([[0, [[65, 0]]], [2, [[66, 1]]]]);
  });
  it('shows none on a note continuing a tie', () => {
    const [first, second] = notate([note(63, 12, 8)], 16, 2, 4);
    expect(barAccidentals(first, 0).size).toBe(1);
    expect(barAccidentals(second, 0).size).toBe(0);
  });
});

describe('accidentalCount', () => {
  it('writes sharps, flats and none as a short count', () => {
    expect(accidentalCount(2)).toBe('2♯');
    expect(accidentalCount(-3)).toBe('3♭');
    expect(accidentalCount(0)).toBe('0');
  });
});
