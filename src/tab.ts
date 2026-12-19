// Guitar and bass tab: which string and fret plays each note of a staff. Kept free of the DOM
// so it can be unit tested directly. Strings are numbered the way players count them: string 1
// is the highest (the thin E on a guitar), so it's drawn as the top line of the tab.

import { PRESET_CATEGORIES } from './theory';

export interface Tuning {
  name: 'Guitar' | 'Bass';
  /** Each open string's pitch (MIDI), string 1 (highest) first. */
  strings: number[];
  /** The highest fret that can be played. */
  frets: number;
}

/*
 * The open strings are given as written in guitar and bass music, an octave above how they sound, so the
 * tab reads the staff the way a guitarist would: middle C on a treble staff is the 3rd fret of the A string
 * (Atlas, 2026-11-29). Only the tab changes; the notes sound as the staff shows them.
 */
/** Standard tuning, E A D G B E, as written (the low E is E3, three ledger lines below the treble staff). */
export const GUITAR: Tuning = { name: 'Guitar', strings: [76, 71, 67, 62, 57, 52], frets: 22 };
/** A four-string bass, E A D G, as written (an octave above how it sounds). */
export const BASS: Tuning = { name: 'Bass', strings: [55, 50, 45, 40], frets: 20 };

const BASS_INSTRUMENTS = new Set(PRESET_CATEGORIES.find((c) => c.name === 'Bass')?.presets ?? []);
/** Bass tab for the instruments in the Bass menu, guitar tab for everything else. */
export const tuningFor = (instrument: string): Tuning => (BASS_INSTRUMENTS.has(instrument) ? BASS : GUITAR);

/** The lowest and highest pitches the tuning can play. */
export const tuningRange = (t: Tuning) => ({ low: Math.min(...t.strings), high: Math.max(...t.strings) + t.frets });

/** The fret that plays `midi` on `string` (1 = highest), or null if that string can't reach it. */
export function fretOn(t: Tuning, string: number, midi: number): number | null {
  const open = t.strings[string - 1];
  if (open === undefined) return null;
  const fret = midi - open;
  return fret >= 0 && fret <= t.frets ? fret : null;
}

export interface TabNote { midi: number; pos: number; ref: string; string?: number }

export interface Fingering {
  string: number;
  fret: number;
  /** Octaves the note was moved to fit on the instrument (1: too low, shown an octave up; -1: too high). 0 when it fits. */
  octaves: number;
  /** No string was free for it (a chord with more notes than strings): it shares one with another note. */
  clash?: boolean;
}

/** How far a fret is from a hand whose first finger sits at `hand`: frets hand…hand+3 are under the fingers. Open strings are free. */
const reach = (fret: number, hand: number) => (fret === 0 ? 0 : fret < hand ? hand - fret : Math.max(0, fret - hand - 3));
/** A small nudge towards lower frets, so of two equally near choices the one nearer the nut wins. */
const LOW_FRET_PULL = .2;
/** A chord whose fretted notes span more than four frets is hard to hold. */
const STRETCH_COST = 10;
/** Leaving a note without a string of its own is the last resort. */
const CLASH_COST = 1000;

/**
 * A string and fret for every note, by ref. Notes starting together are a chord, each on its own
 * string. Going through the piece in time, each chord is placed as near as it can be to where the
 * last one left the hand, preferring open strings and low frets. A note's own `string` (picked by
 * clicking on the tab) is kept whenever that string can play it.
 *
 * With `lowest` (the View menu's "Tab: lowest frets", Atlas 2026-11-29), every note goes as near the nut
 * as it can instead, whatever string it was put on and wherever the hand was: the simplest tab to read.
 */
export function fingerings(notes: TabNote[], t: Tuning, { lowest = false } = {}): Map<string, Fingering> {
  const out = new Map<string, Fingering>();
  const { low, high } = tuningRange(t);
  const byStart = new Map<number, TabNote[]>();
  notes.forEach((n) => byStart.set(n.pos, [...(byStart.get(n.pos) ?? []), n]));
  let hand = 0;
  [...byStart.keys()].sort((a, b) => a - b).forEach((pos) => {
    // Notes with a chosen string go first, so they get their string before anything else takes it.
    const chord = byStart.get(pos)!.map((n) => {
      let midi = n.midi, octaves = 0;
      while (midi < low) { midi += 12; octaves++; }
      while (midi > high) { midi -= 12; octaves--; }
      const all = t.strings.map((_, i) => i + 1).filter((s) => fretOn(t, s, midi) !== null);
      const chosen = !lowest && octaves === 0 && n.string !== undefined && all.includes(n.string) ? [n.string] : null;
      return { note: n, midi, octaves, options: chosen ?? all, chosen: !!chosen };
    }).sort((a, b) => Number(b.chosen) - Number(a.chosen) || b.midi - a.midi);

    let best: { cost: number; strings: (number | null)[] } = { cost: Infinity, strings: [] };
    const used = new Set<number>(), picked: (number | null)[] = [];
    const search = (i: number, cost: number) => {
      if (cost >= best.cost) return;
      if (i === chord.length) {
        const fretted = picked.flatMap((s, k) => (s === null ? [] : [fretOn(t, s, chord[k].midi)!])).filter((f) => f > 0);
        const span = fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
        const total = cost + Math.max(0, span - 4) * STRETCH_COST;
        if (total < best.cost) best = { cost: total, strings: [...picked] };
        return;
      }
      chord[i].options.forEach((s) => {
        if (used.has(s)) return;
        const fret = fretOn(t, s, chord[i].midi)!;
        used.add(s); picked.push(s);
        search(i + 1, cost + (lowest ? fret : reach(fret, hand) + fret * LOW_FRET_PULL));
        used.delete(s); picked.pop();
      });
      picked.push(null);
      search(i + 1, cost + CLASH_COST);
      picked.pop();
    };
    search(0, 0);

    chord.forEach((c, k) => {
      const own = best.strings[k];
      // A note left without a string goes on the nearest one that can play it, on top of what's there.
      const string = own ?? c.options[0] ?? 1;
      out.set(c.note.ref, { string, fret: fretOn(t, string, c.midi) ?? 0, octaves: c.octaves, ...(own === null ? { clash: true } : {}) });
    });
    const fretted = best.strings.flatMap((s, k) => (s === null ? [] : [fretOn(t, s, chord[k].midi)!])).filter((f) => f > 0);
    if (fretted.length) hand = Math.min(...fretted);
  });
  return out;
}
