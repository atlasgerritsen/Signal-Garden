import { describe, expect, it } from 'vitest';
import { NOTE_NAMES } from './theory';
import { chordKeyIndexes, chordLongName, chordName } from './chords';

const notesOf = (indexes: number[]) => indexes.map((i) => NOTE_NAMES[i % 12]);

describe('the chord reference sheet', () => {
  it('names chords the way they are written and said', () => {
    expect(chordName(0, 'major')).toBe('C');
    expect(chordName(6, 'minor')).toBe('F♯m');
    expect(chordLongName(9, 'minor')).toBe('A minor');
  });

  it('builds major and minor chords from the right notes', () => {
    expect(notesOf(chordKeyIndexes(0, 'major', 29))).toEqual(['C', 'E', 'G']);
    expect(notesOf(chordKeyIndexes(9, 'minor', 29))).toEqual(['A', 'C', 'E']);
    expect(notesOf(chordKeyIndexes(2, 'major', 29))).toEqual(['D', 'F♯', 'A']);
    expect(notesOf(chordKeyIndexes(4, 'minor', 29))).toEqual(['E', 'G', 'B']);
  });

  it('puts the root in the lowest octave, rising from there', () => {
    expect(chordKeyIndexes(0, 'major', 29)).toEqual([0, 4, 7]);
    expect(chordKeyIndexes(11, 'major', 29)).toEqual([11, 15, 18]);
  });

  it('fits every major and minor chord on the laptop keyboard', () => {
    for (let root = 0; root < 12; root++) {
      for (const kind of ['major', 'minor'] as const) expect(chordKeyIndexes(root, kind, 29)).toHaveLength(3);
    }
  });

  it('leaves out keys past the top of a shorter keyboard', () => {
    expect(chordKeyIndexes(11, 'major', 13)).toEqual([11]);
  });
});
