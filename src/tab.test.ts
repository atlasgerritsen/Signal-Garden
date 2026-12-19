import { describe, expect, it } from 'vitest';
import { BASS, GUITAR, fingerings, fretOn, tuningFor } from './tab';
import type { TabNote } from './tab';

const notes = (...list: [midi: number, pos: number, string?: number][]): TabNote[] =>
  list.map(([midi, pos, string], i) => ({ midi, pos, ref: String(i), ...(string ? { string } : {}) }));
/** Each note's place as "string/fret", in ref order. */
const places = (list: TabNote[], t = GUITAR) => {
  const f = fingerings(list, t);
  return list.map((n) => `${f.get(n.ref)!.string}/${f.get(n.ref)!.fret}`);
};

describe('guitar and bass tunings', () => {
  it('picks bass tab for the Bass instruments and guitar tab for the rest', () => {
    expect(tuningFor('Fingered Bass')).toBe(BASS);
    expect(tuningFor('Sub Bass')).toBe(BASS);
    expect(tuningFor('Acoustic Guitar')).toBe(GUITAR);
    expect(tuningFor('Piano')).toBe(GUITAR);
  });

  it('works out frets from the open strings, string 1 being the high E', () => {
    expect(fretOn(GUITAR, 1, 76)).toBe(0); // open high E, written E5
    expect(fretOn(GUITAR, 6, 55)).toBe(3); // G on the low E string
    expect(fretOn(GUITAR, 6, 51)).toBeNull(); // below the low E
    expect(fretOn(GUITAR, 1, 76 + 23)).toBeNull(); // past the last fret
  });
});

describe('where each note goes on the tab', () => {
  it('reads the staff like guitar music, an octave above how it sounds: middle C is the 3rd fret of the A string', () => {
    expect(places(notes([60, 0]))).toEqual(['5/3']);
    expect(places(notes([40, 0]), BASS)).toEqual(['4/0']); // E2 on a bass staff is the open low E
  });

  it('plays a low melody in first position, using open strings', () => {
    // E3 G3 A3 C4 D4 as written: open E, 3rd fret E, open A, 3rd fret A, open D.
    expect(places(notes([52, 0], [55, 4], [57, 8], [60, 12], [62, 16]))).toEqual(['6/0', '6/3', '5/0', '5/3', '4/0']);
  });

  it('gives each note of a chord its own string', () => {
    // An open C major chord, as written: C4 E4 G4 C5 E5.
    const chord = places(notes([60, 0], [64, 0], [67, 0], [72, 0], [76, 0]));
    expect(chord).toEqual(['5/3', '4/2', '3/0', '2/1', '1/0']);
    expect(new Set(chord.map((p) => p.split('/')[0])).size).toBe(5);
  });

  it('stays near the hand, rather than jumping back to the open strings', () => {
    // A run up from the 7th fret of the A string: E4 then F#4 G#4 A4 stay up the neck on the A and D strings.
    const run = places(notes([64, 0, 5], [66, 4], [68, 8], [69, 12]));
    expect(run[0]).toBe('5/7');
    run.slice(1).forEach((p) => expect(+p.split('/')[1]).toBeGreaterThanOrEqual(4));
  });

  it('keeps the string a note was put on, when that string can play it', () => {
    // E5 is the open high E, but put on the B string it's the 5th fret.
    expect(places(notes([76, 0, 2]))).toEqual(['2/5']);
    // A string that can't reach it is ignored.
    expect(places(notes([76, 0, 6]))).toEqual(['1/0']);
  });

  it('moves notes the instrument can’t reach by octaves, and says so', () => {
    const f = fingerings(notes([40, 0], [102, 4]), GUITAR);
    expect(f.get('0')).toMatchObject({ octaves: 1, string: 6, fret: 0 }); // E2 shown as the open low E
    expect(f.get('1')!.octaves).toBe(-1);
  });

  it('still places every note of a chord with more notes than strings', () => {
    const f = fingerings(notes([40, 0], [45, 0], [50, 0], [55, 0], [60, 0]), BASS);
    expect(f.size).toBe(5);
    expect([...f.values()].filter((p) => p.clash)).toHaveLength(1);
  });

  it('with lowest frets on, puts every note at its lowest fret, even off the string it was put on', () => {
    // D5 put on the D string is its 12th fret; its lowest is the 3rd fret of the B string.
    const picked = notes([74, 0, 4]);
    expect(places(picked)).toEqual(['4/12']);
    expect(fingerings(picked, GUITAR, { lowest: true }).get('0')).toMatchObject({ string: 2, fret: 3 });
    // The run that stayed up the neck comes down to the open strings and first frets.
    const run = notes([64, 0, 5], [66, 4], [68, 8], [69, 12]);
    const f = fingerings(run, GUITAR, { lowest: true });
    expect(run.map((n) => `${f.get(n.ref)!.string}/${f.get(n.ref)!.fret}`)).toEqual(['4/2', '4/4', '3/1', '3/2']);
  });

  it('with lowest frets on, still gives each note of a chord its own string', () => {
    const chord = fingerings(notes([60, 0], [64, 0], [67, 0], [72, 0], [76, 0]), GUITAR, { lowest: true });
    expect(new Set([...chord.values()].map((p) => p.string)).size).toBe(5);
  });
});
