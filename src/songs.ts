// Simple, well-known tunes for the reference sheet, for people who don't know what to play.
// All are old enough to be free to use. Notes are written like "E4"; one note at a time.

import { NOTE_NAMES } from './theory';

export interface Song {
  id: string;
  title: string;
  /** Lines of the tune, each a space-separated list of notes such as "C4 C4 G4". */
  phrases: string[];
}

export const SONGS: Song[] = [
  {
    id: 'mary', title: 'Mary Had a Little Lamb',
    phrases: ['E4 D4 C4 D4 E4 E4 E4', 'D4 D4 D4 E4 G4 G4', 'E4 D4 C4 D4 E4 E4 E4', 'E4 D4 D4 E4 D4 C4'],
  },
  {
    id: 'twinkle', title: 'Twinkle Twinkle Little Star',
    phrases: ['C4 C4 G4 G4 A4 A4 G4', 'F4 F4 E4 E4 D4 D4 C4', 'G4 G4 F4 F4 E4 E4 D4', 'G4 G4 F4 F4 E4 E4 D4', 'C4 C4 G4 G4 A4 A4 G4', 'F4 F4 E4 E4 D4 D4 C4'],
  },
  {
    id: 'ode', title: 'Ode to Joy',
    phrases: ['E5 E5 F5 G5 G5 F5 E5 D5', 'C5 C5 D5 E5 E5 D5 D5', 'E5 E5 F5 G5 G5 F5 E5 D5', 'C5 C5 D5 E5 D5 C5 C5', 'D5 D5 E5 C5 D5 E5 F5 E5 C5', 'D5 E5 F5 E5 D5 C5 D5 G4', 'E5 E5 F5 G5 G5 F5 E5 D5', 'C5 C5 D5 E5 D5 C5 C5'],
  },
  {
    id: 'birthday', title: 'Happy Birthday',
    phrases: ['G4 G4 A4 G4 C5 B4', 'G4 G4 A4 G4 D5 C5', 'G4 G4 G5 E5 C5 B4 A4', 'F5 F5 E5 C5 D5 C5'],
  },
];

/** A note like "F♯4" or "E5" as keys above the keyboard's lowest C (C4 is 0). */
export function noteIndex(note: string): number {
  const match = /^([A-G]♯?)(\d)$/.exec(note);
  if (!match || !NOTE_NAMES.includes(match[1])) throw new Error(`Not a note: ${note}`);
  return NOTE_NAMES.indexOf(match[1]) + 12 * (Number(match[2]) - 4);
}

/** Every note of the song in order, as keys above the keyboard's lowest C. */
export function songKeyIndexes(song: Song): number[] {
  return song.phrases.flatMap((phrase) => phrase.split(' ').map(noteIndex));
}
