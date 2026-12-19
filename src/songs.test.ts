import { describe, expect, it } from 'vitest';
import { SONGS, noteIndex, songKeyIndexes } from './songs';

describe('songs on the reference sheet', () => {
  it('reads notes as keys above the keyboard\'s lowest C', () => {
    expect(noteIndex('C4')).toBe(0);
    expect(noteIndex('G4')).toBe(7);
    expect(noteIndex('C5')).toBe(12);
    expect(noteIndex('F♯4')).toBe(6);
    expect(() => noteIndex('H4')).toThrow();
  });

  it('starts Twinkle Twinkle the way everyone knows it', () => {
    const twinkle = SONGS.find((s) => s.id === 'twinkle')!;
    expect(songKeyIndexes(twinkle).slice(0, 7)).toEqual([0, 0, 7, 7, 9, 9, 7]);
  });

  it('keeps every song on the laptop keyboard (29 keys from C), one note at a time', () => {
    for (const song of SONGS) {
      const keys = songKeyIndexes(song);
      expect(keys.length, song.title).toBeGreaterThan(10);
      for (const k of keys) {
        expect(k, song.title).toBeGreaterThanOrEqual(0);
        expect(k, song.title).toBeLessThan(29);
      }
    }
  });

  it('gives every song its own id', () => {
    expect(new Set(SONGS.map((s) => s.id)).size).toBe(SONGS.length);
  });
});
