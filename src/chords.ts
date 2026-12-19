// The chord reference sheet: which notes make each chord, and which keys play them on the on-screen keyboard.

import { NOTE_NAMES } from './theory';

export type ChordKind = 'major' | 'minor';

/** Semitones above the root for each note of the chord, in root position. */
export const CHORD_SHAPES: Record<ChordKind, number[]> = {
  major: [0, 4, 7],
  minor: [0, 3, 7],
};

/** How a chord is written: "C", "F♯m". */
export function chordName(root: number, kind: ChordKind): string {
  return NOTE_NAMES[root] + (kind === 'minor' ? 'm' : '');
}

/** How a chord is said: "C major", "F♯ minor". */
export function chordLongName(root: number, kind: ChordKind): string {
  return `${NOTE_NAMES[root]} ${kind}`;
}

/**
 * The keys to press for a chord, counted from the keyboard's lowest key (a C): the root in the lowest
 * octave and the other notes above it, so every major and minor chord fits on a two-octave keyboard.
 * Keys past the keyboard's top are left out.
 */
export function chordKeyIndexes(root: number, kind: ChordKind, keyCount: number): number[] {
  return CHORD_SHAPES[kind].map((step) => root + step).filter((index) => index < keyCount);
}
