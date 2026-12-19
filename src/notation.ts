// Pure sheet-music rules: key signatures, how to spell each pitch, which clef to use,
// and how a list of notes (in sixteenth-note steps) becomes readable note values,
// rests and ties. Kept free of the DOM so it can be unit tested directly.

import type { ScaleName } from './theory';

/** A note to write on a staff. Positions and lengths are whole sixteenth-note steps. */
export interface StaffNote {
  midi: number;
  pos: number;
  len: number;
  /** Identifies the note to the code that owns it, so edits on the staff can find it. */
  ref: string;
  /** The string it was put on in tab, if any (see ScoreNote). */
  string?: number;
}

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Semitones from each scale's tonic up to the major key that shares its notes. */
const RELATIVE_MAJOR: Record<ScaleName, number> = { major: 0, majPent: 0, minor: 3, minPent: 3, dorian: 10 };

/** Sharps (positive) or flats (negative) in each major key, by the pitch class of its tonic (F♯ rather than G♭). */
const MAJOR_KEY_SIGNATURES = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

/** How many sharps (positive) or flats (negative) the key signature has. */
export function keySignature(root: number, scale: ScaleName): number {
  return MAJOR_KEY_SIGNATURES[mod(root + RELATIVE_MAJOR[scale], 12)];
}

/** A key signature written as its count of sharps or flats, e.g. "2♯", "3♭", or "0" for none. */
export function accidentalCount(signature: number): string {
  return signature === 0 ? '0' : `${Math.abs(signature)}${signature > 0 ? '♯' : '♭'}`;
}

/** Pitch class of each letter, C D E F G A B. */
const LETTER_PITCH = [0, 2, 4, 5, 7, 9, 11];
/** The letters a key signature sharpens or flattens, in the order they are added. */
export const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6];
export const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];

/** What the key signature does to each letter C–B: +1 sharp, -1 flat, 0 natural. */
export function keyAccidentals(signature: number): number[] {
  const acc = Array(7).fill(0);
  if (signature > 0) SHARP_ORDER.slice(0, signature).forEach((letter) => (acc[letter] = 1));
  else FLAT_ORDER.slice(0, -signature).forEach((letter) => (acc[letter] = -1));
  return acc;
}

/**
 * Where a pitch sits on the staff: `step` counts letter names up from C in MIDI's
 * octave −1, so C4 (middle C) is 35 and each line or space is one step.
 */
export interface Spelling { step: number; alter: number }

const spelled = (midi: number, letter: number, alter: number): Spelling =>
  ({ step: Math.floor((midi - alter) / 12) * 7 + letter, alter });

/** The pitch spelled the way the key expects: notes of the key as written in it, others with sharps in sharp keys and flats in flat keys. */
export function spell(midi: number, signature: number): Spelling {
  const keyAcc = keyAccidentals(signature), pc = mod(midi, 12);
  for (let letter = 0; letter < 7; letter++) if (mod(LETTER_PITCH[letter] + keyAcc[letter], 12) === pc) return spelled(midi, letter, keyAcc[letter]);
  const natural = LETTER_PITCH.indexOf(pc);
  if (natural >= 0) return spelled(midi, natural, 0);
  const alter = signature < 0 ? -1 : 1;
  return spelled(midi, LETTER_PITCH.indexOf(mod(pc - alter, 12)), alter);
}

/** The pitch at a staff step, with the key signature applied (what clicking that line or space means). */
export function pitchAtStep(step: number, signature: number): number {
  const letter = mod(step, 7);
  return Math.floor(step / 7) * 12 + LETTER_PITCH[letter] + keyAccidentals(signature)[letter];
}

export type Clef = 'treble' | 'bass';
/** Staff steps of the bottom line of each clef: E4 in treble, G2 in bass. */
export const BOTTOM_LINE: Record<Clef, number> = { treble: 37, bass: 25 };

/** Bass clef for notes that sit mostly below middle C, treble otherwise. */
export function chooseClef(midis: number[]): Clef {
  if (!midis.length) return 'treble';
  return midis.reduce((a, b) => a + b, 0) / midis.length < 57 ? 'bass' : 'treble';
}

/** Note values in sixteenth-note steps: whole, dotted half, half, dotted quarter, quarter, dotted eighth, eighth, sixteenth. */
const VALUES = [16, 12, 8, 6, 4, 3, 2, 1];

/**
 * Splits a note or rest into values that show where the beats fall: a value
 * longer than a beat starts on a beat it divides evenly (a half note on beat 1
 * or 3, a dotted half only at the start of the bar), and anything shorter stays
 * inside its beat. `start` is the step within the bar.
 */
export function splitDurations(start: number, length: number, beat: number, barSteps: number): number[] {
  const out: number[] = [];
  let at = start, left = length;
  while (left > 0) {
    const toBeat = beat - (at % beat);
    const fits = (v: number) => {
      if (v > left || at + v > barSteps) return false;
      if (at % beat) return v <= toBeat;
      if (v <= beat) return true;
      if (beat === 4 && v === 6) return at % 8 === 0;
      return v % beat === 0 && at % (v === 12 ? barSteps : v) === 0;
    };
    const value = VALUES.find(fits) ?? 1;
    out.push(value); at += value; left -= value;
  }
  return out;
}

export interface NotationEvent {
  /** Step within the bar. */
  start: number;
  /** Length in steps (one of the note values, or the whole bar for a bar of rest). */
  dur: number;
  /** MIDI notes sounding, lowest first; empty for a rest. */
  pitches: number[];
  /** Refs of the notes this chord came from. */
  refs: string[];
  /** Tied over to the next event. */
  tie: boolean;
  /** Continues a tie from the previous event, so it shows no accidentals of its own. */
  continued: boolean;
  /** A rest filling a whole empty bar, drawn as a whole rest in the middle whatever the time signature. */
  barRest?: boolean;
}

/**
 * Turns notes into bars of note values, rests and ties. Notes starting together
 * become a chord; each sounds until the next chord starts, so overlapping notes
 * are written shorter than they ring.
 */
export function notate(notes: StaffNote[], barSteps: number, bars: number, beat: number): NotationEvent[][] {
  const total = barSteps * bars;
  const byStart = new Map<number, StaffNote[]>();
  notes.filter((n) => n.pos >= 0 && n.pos < total).forEach((n) => byStart.set(n.pos, [...(byStart.get(n.pos) ?? []), n]));
  const starts = [...byStart.keys()].sort((a, b) => a - b);

  // Whole stretches of sound or silence, before splitting at bar lines and beats.
  const spans: { start: number; end: number; pitches: number[]; refs: string[] }[] = [];
  let cursor = 0;
  starts.forEach((start, i) => {
    const chord = byStart.get(start)!;
    const end = Math.min(start + Math.max(1, ...chord.map((n) => n.len)), starts[i + 1] ?? total, total);
    if (start > cursor) spans.push({ start: cursor, end: start, pitches: [], refs: [] });
    spans.push({ start, end, pitches: [...new Set(chord.map((n) => n.midi))].sort((a, b) => a - b), refs: chord.map((n) => n.ref) });
    cursor = end;
  });
  if (cursor < total) spans.push({ start: cursor, end: total, pitches: [], refs: [] });

  const result: NotationEvent[][] = Array.from({ length: bars }, () => []);
  spans.forEach((span) => {
    let at = span.start;
    while (at < span.end) {
      const bar = Math.floor(at / barSteps), inBar = at - bar * barSteps;
      const pieceEnd = Math.min(span.end, (bar + 1) * barSteps);
      splitDurations(inBar, pieceEnd - at, beat, barSteps).forEach((dur) => {
        const pos = at - bar * barSteps;
        result[bar].push({ start: pos, dur, pitches: span.pitches, refs: span.refs, tie: false, continued: at > span.start });
        at += dur;
      });
    }
  });
  // Tie each piece of a held note to the next one.
  const flat = result.flat();
  flat.forEach((e, i) => { if (e.pitches.length && flat[i + 1]?.continued && flat[i + 1].pitches.length) e.tie = true; });
  return result.map((events) =>
    events.every((e) => !e.pitches.length) ? [{ start: 0, dur: barSteps, pitches: [], refs: [], tie: false, continued: false, barRest: true }] : events);
}

/** Groups of event indexes in a bar to join with beams: two or more eighths or shorter in a row, within one beat. */
export function beamGroups(events: NotationEvent[], beat: number): number[][] {
  const groups: number[][] = [];
  let current: number[] = [];
  const flush = () => { if (current.length > 1) groups.push(current); current = []; };
  events.forEach((e, i) => {
    const beamable = e.pitches.length > 0 && e.dur < 4;
    const sameBeat = current.length > 0 && Math.floor(events[current[0]].start / beat) === Math.floor(e.start / beat);
    if (!beamable) { flush(); return; }
    if (!sameBeat) flush();
    current.push(i);
  });
  flush();
  return groups;
}

/** Where each drum sits on a percussion staff, in the same order as the Live loops drum rows. `midi` is its General MIDI drum number. */
export interface DrumLine { name: string; midi: number; step: number; head: 'normal' | 'x'; open?: boolean }
export const DRUM_LINES: DrumLine[] = [
  { name: 'Kick', midi: 36, step: 38, head: 'normal' }, // bottom space
  { name: 'Snare', midi: 38, step: 42, head: 'normal' }, // third space
  { name: 'Clap', midi: 39, step: 44, head: 'x' }, // top space
  { name: 'Hat', midi: 42, step: 46, head: 'x' }, // just above the staff
  { name: 'Open hat', midi: 46, step: 47, head: 'x', open: true }, // a ledger line up, marked "o"
  { name: 'Shaker', midi: 70, step: 41, head: 'x' }, // middle line
];
/** The drum line nearest a staff step (where a click lands). */
export function drumAtStep(step: number): DrumLine {
  return DRUM_LINES.reduce((best, d) => (Math.abs(d.step - step) < Math.abs(best.step - step) ? d : best));
}

/**
 * Which notes in one bar are written with an accidental: those whose sharp, flat or natural differs from
 * the key signature, or from an earlier note on the same line or space in the bar. Notes continuing a tie
 * show none. Returns, for each event index that has any, the MIDI notes and the accidental each shows.
 */
export function barAccidentals(events: NotationEvent[], signature: number): Map<number, Map<number, number>> {
  const keyAcc = keyAccidentals(signature);
  const shown = new Map<number, number>();
  const result = new Map<number, Map<number, number>>();
  events.forEach((event, index) => {
    if (event.continued) return;
    event.pitches.map((midi) => ({ midi, ...spell(midi, signature) })).sort((a, b) => b.step - a.step).forEach((s) => {
      const expected = shown.get(s.step) ?? keyAcc[((s.step % 7) + 7) % 7];
      if (s.alter !== expected) {
        if (!result.has(index)) result.set(index, new Map());
        result.get(index)!.set(s.midi, s.alter);
      }
      shown.set(s.step, s.alter);
    });
  });
  return result;
}
