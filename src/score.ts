// The sheet music score: a piece of its own, separate from the Live loops grid.
// A loop can be sent into it (added, replacing it, or appended after it), and
// from then on the two don't affect each other. Kept free of the DOM and audio
// so it can be unit tested directly.

import { METERS } from './theory';
import type { MeterName } from './theory';

/**
 * A note in a score part. Positions and lengths are whole sixteenth-note steps; `midi` is the key played (the
 * sound's octave dial moves it). `string` is the guitar or bass string it was put on in tab (1 = the highest),
 * kept so the tab doesn't move it; without one the tab picks a string itself.
 */
export interface ScoreNote { midi: number; pos: number; len: number; string?: number }

export interface ScorePart<Sound> {
  /** The part's own name (Loop melody, Layer 1, …). Not shown: Append matches parts by it, and clef choices are kept by it. */
  name: string;
  /** A name given in the Layers menu, shown instead of the clef (Treble, Bass). */
  label?: string;
  /** The instrument the sound came from, shown beside the part's name. */
  instrument: string;
  sound: Sound;
  notes: ScoreNote[];
  /** A drum staff: each note's `midi` is a General MIDI drum number (see DRUM_LINES), and `sound` isn't used. */
  drums?: boolean;
  /** Silent when the score plays, though still shown. */
  muted?: boolean;
  /** Left off the page (ticked off in the Layers menu), though it still plays. */
  hidden?: boolean;
}

export interface Score<Sound> {
  bpm: number;
  meter: MeterName;
  /** Sharps (positive) or flats (negative) in the key signature. */
  keySignature: number;
  bars: number;
  parts: ScorePart<Sound>[];
}

export const MAX_SCORE_BARS = 64;
/** A new score is a page of 16 bars, and a loop sent into a fresh score is padded out to it. */
export const DEFAULT_SCORE_BARS = 16;
export const SCORE_BPM = { min: 40, max: 240 };

/** A score to write in from scratch: one empty layer and a page of 4/4 bars. */
export function emptyScore<Sound>(sound: Sound, instrument: string, bpm: number): Score<Sound> {
  return { bpm, meter: '4/4', keySignature: 0, bars: DEFAULT_SCORE_BARS, parts: [{ name: 'Layer 1', instrument, sound, notes: [] }] };
}

export const scoreSteps = (score: { meter: MeterName; bars: number }) => score.bars * METERS[score.meter].steps;
export const hasNotes = (score: Score<unknown>) => score.parts.some((p) => p.notes.length > 0);
/** How many bars from the start have notes in them (0 for an empty score). */
export function barsUsed(score: Score<unknown>): number {
  const end = Math.max(0, ...score.parts.flatMap((p) => p.notes.map((n) => n.pos + 1)));
  return Math.ceil(end / METERS[score.meter].steps);
}

/** `name`, or `name 2`, `name 3`… if a part already has it. */
export function uniquePartName(name: string, taken: string[]): string {
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/**
 * Drum hits as notes that last until the next hit, but never past the beat, so a row
 * of hats reads as eighth notes rather than sixteenths and rests.
 */
export function drumHitLengths(notes: ScoreNote[], beat: number, total: number): ScoreNote[] {
  const starts = [...new Set(notes.map((n) => n.pos))].sort((a, b) => a - b);
  return notes.map((n) => {
    const next = starts.find((p) => p > n.pos) ?? total;
    return { ...n, len: Math.max(1, Math.min(next - n.pos, beat - (n.pos % beat), total - n.pos)) };
  });
}

/** The notes repeated, one copy every `every` steps, until `total` steps are filled (the way a loop repeats). */
export function repeatNotes(notes: ScoreNote[], every: number, total: number): ScoreNote[] {
  const out: ScoreNote[] = [];
  for (let start = 0; start < total; start += every) {
    notes.forEach((n) => { if (start + n.pos < total) out.push({ ...n, pos: start + n.pos, len: Math.min(n.len, total - start - n.pos) }); });
  }
  return out;
}

/** Recorded notes in whole steps: snapped to `snap` steps if set, then to the nearest sixteenth, at least a sixteenth long. */
export function wholeStepNotes(notes: ScoreNote[], snap: number, total: number): ScoreNote[] {
  return notes.map((n) => {
    const pos = Math.round(snap ? Math.round(n.pos / snap) * snap : n.pos) % total;
    return { midi: n.midi, pos, len: Math.max(1, Math.min(Math.round(n.len), total - pos)) };
  });
}

export type SendMode = 'replace' | 'add' | 'append';

/**
 * The score after sending `incoming` (a loop turned into a score) into it:
 * replace swaps the whole score (padded out to a page of DEFAULT_SCORE_BARS),
 * add puts its parts below the ones there, and append continues after the last
 * bar with notes, extending parts with the same name. The score only grows when
 * the loop needs more bars, and anything past MAX_SCORE_BARS is left out.
 */
export function sendToScore<S>(score: Score<S>, incoming: Score<S>, mode: SendMode): Score<S> {
  if (mode === 'replace') return { ...structuredClone(incoming), bars: Math.min(MAX_SCORE_BARS, Math.max(DEFAULT_SCORE_BARS, incoming.bars)) };
  const barSteps = METERS[score.meter].steps;
  const incomingBars = Math.ceil(scoreSteps(incoming) / barSteps);
  const start = mode === 'append' ? barsUsed(score) : 0;
  const offset = start * barSteps;
  const bars = Math.min(MAX_SCORE_BARS, Math.max(score.bars, start + incomingBars));
  const total = bars * barSteps;
  const shift = (notes: ScoreNote[]) => notes.map((n) => ({ ...n, pos: n.pos + offset }))
    .filter((n) => n.pos < total).map((n) => ({ ...n, len: Math.min(n.len, total - n.pos) }));
  const parts = structuredClone(score.parts);
  incoming.parts.forEach((part) => {
    const same = mode === 'append' ? parts.find((p) => p.name === part.name) : undefined;
    if (same) same.notes.push(...shift(part.notes));
    else parts.push({ ...structuredClone(part), name: uniquePartName(part.name, parts.map((p) => p.name)), notes: shift(part.notes) });
  });
  return { ...score, bars, parts };
}

/**
 * Inserts a rest of `len` steps where the note at index `at` starts: that note and
 * every later one in the part move later. Notes pushed past the end are dropped.
 */
export function insertRest(notes: ScoreNote[], at: number, len: number, total: number): ScoreNote[] {
  const from = notes[at]?.pos;
  if (from === undefined) return notes;
  return notes
    .map((n) => (n.pos >= from ? { ...n, pos: n.pos + len } : n))
    .filter((n) => n.pos < total)
    .map((n) => ({ ...n, len: Math.min(n.len, total - n.pos) }));
}

/** The score with `bars` bars: notes in removed bars are dropped and notes ringing past the new end are shortened. */
export function resizeScore<S>(score: Score<S>, bars: number): Score<S> {
  const kept = Math.max(1, Math.min(MAX_SCORE_BARS, Math.round(bars)));
  const total = kept * METERS[score.meter].steps;
  return {
    ...score, bars: kept,
    parts: score.parts.map((p) => ({ ...p, notes: p.notes.filter((n) => n.pos < total).map((n) => ({ ...n, len: Math.min(n.len, total - n.pos) })) })),
  };
}

/** The intervals Transpose offers, smallest first; octaves are added on top separately. */
export const INTERVALS: readonly { name: string; semitones: number }[] = [
  { name: 'Unison (octaves only)', semitones: 0 },
  { name: 'Minor 2nd', semitones: 1 }, { name: 'Major 2nd', semitones: 2 },
  { name: 'Minor 3rd', semitones: 3 }, { name: 'Major 3rd', semitones: 4 },
  { name: 'Perfect 4th', semitones: 5 }, { name: 'Tritone', semitones: 6 },
  { name: 'Perfect 5th', semitones: 7 }, { name: 'Minor 6th', semitones: 8 },
  { name: 'Major 6th', semitones: 9 }, { name: 'Minor 7th', semitones: 10 },
  { name: 'Major 7th', semitones: 11 }, { name: 'Octave', semitones: 12 },
];
/** The lowest and highest keys a note may be moved to: a piano's range, as the arrow keys allow. */
export const NOTE_RANGE = { low: 21, high: 108 } as const;

/** A move in words, like "up a major 3rd" or "down an octave and a perfect 5th". */
export function describeInterval(semitones: number): string {
  const size = Math.abs(semitones), octaves = Math.floor(size / 12), rest = size % 12;
  const interval = INTERVALS.find((i) => i.semitones === rest)!.name.toLowerCase();
  const octaveWords = octaves === 1 ? 'an octave' : `${octaves} octaves`;
  const words = !octaves ? `a ${interval}` : !rest ? octaveWords : `${octaveWords} and a ${interval}`;
  return `${semitones < 0 ? 'down' : 'up'} ${words}`;
}

/** Bars `firstBar` to `lastBar` (counting from 0) on the parts at `parts` (indexes into the score's parts). */
export interface BarSelection { parts: number[]; firstBar: number; lastBar: number }

export type TransposeResult<S> =
  | { score: Score<S>; moved: number }
  | { error: 'nothing' | 'range'; moved: 0 };

/**
 * The score with every note that starts in the selected bars moved by `semitones`.
 * Drum staves don't move (their notes are drums, not pitches), and the key signature
 * stays as it is, so moved notes are written with accidentals. If any note would
 * leave NOTE_RANGE nothing moves, so a passage never comes back squashed together.
 */
export function transposeBars<S>(score: Score<S>, selection: BarSelection, semitones: number): TransposeResult<S> {
  const barSteps = METERS[score.meter].steps;
  const from = selection.firstBar * barSteps, to = (selection.lastBar + 1) * barSteps;
  const inRange = (n: ScoreNote) => n.pos >= from && n.pos < to;
  const parts = selection.parts.map((i) => score.parts[i]).filter((p) => p && !p.drums);
  const moving = parts.flatMap((p) => p.notes.filter(inRange));
  if (!moving.length || !semitones) return { error: 'nothing', moved: 0 };
  if (moving.some((n) => n.midi + semitones < NOTE_RANGE.low || n.midi + semitones > NOTE_RANGE.high)) return { error: 'range', moved: 0 };
  const next = structuredClone(score);
  selection.parts.forEach((i) => {
    const part = next.parts[i];
    if (part && !part.drums) part.notes.forEach((n) => { if (inRange(n)) n.midi += semitones; });
  });
  return { score: next, moved: moving.length };
}

/** The score with every note that starts in the selected bars removed, and how many went. */
export function clearBars<S>(score: Score<S>, selection: BarSelection): { score: Score<S>; cleared: number } {
  const barSteps = METERS[score.meter].steps;
  const from = selection.firstBar * barSteps, to = (selection.lastBar + 1) * barSteps;
  const next = structuredClone(score);
  let cleared = 0;
  selection.parts.forEach((i) => {
    const part = next.parts[i];
    if (!part) return;
    const kept = part.notes.filter((n) => n.pos < from || n.pos >= to);
    cleared += part.notes.length - kept.length;
    part.notes = kept;
  });
  return { score: next, cleared };
}

/** Copied bars: each copied staff's notes, counted in steps from the start of the first copied bar. */
export interface BarClip {
  bars: number;
  meter: MeterName;
  parts: { drums: boolean; notes: ScoreNote[] }[];
}

/** The notes that start in the selected bars, ready to paste somewhere else. */
export function copyBars(score: Score<unknown>, selection: BarSelection): BarClip {
  const barSteps = METERS[score.meter].steps;
  const from = selection.firstBar * barSteps, to = (selection.lastBar + 1) * barSteps;
  return {
    bars: selection.lastBar - selection.firstBar + 1,
    meter: score.meter,
    parts: selection.parts.map((i) => ({
      drums: !!score.parts[i]?.drums,
      notes: (score.parts[i]?.notes ?? []).filter((n) => n.pos >= from && n.pos < to).map((n) => ({ ...n, pos: n.pos - from })),
    })),
  };
}

export type PasteResult<S> =
  | { score: Score<S>; pasted: number; bars: number; skipped: number }
  | { error: 'meter' | 'mismatch' };

/**
 * The score with `clip` pasted in from bar `firstBar`, onto the parts at `parts` in order (the first copied
 * staff onto the first of them, and so on). What was in those bars is replaced, like pasting into a
 * spreadsheet. Drums paste only onto drum staves and pitched notes only onto pitched ones (`skipped` counts
 * staves left alone for that); bars that would run past the end of the score are left off.
 */
export function pasteBars<S>(score: Score<S>, clip: BarClip, parts: number[], firstBar: number): PasteResult<S> {
  if (clip.meter !== score.meter) return { error: 'meter' };
  const barSteps = METERS[score.meter].steps, total = scoreSteps(score);
  const bars = Math.min(clip.bars, score.bars - firstBar);
  const from = firstBar * barSteps, to = from + bars * barSteps;
  const next = structuredClone(score);
  let pasted = 0, skipped = 0, matched = 0;
  clip.parts.forEach((copied, k) => {
    const part = next.parts[parts[k]];
    if (!part) return;
    if (!!part.drums !== copied.drums) { skipped++; return; }
    matched++;
    const incoming = copied.notes
      .filter((n) => n.pos < bars * barSteps)
      .map((n) => ({ midi: n.midi, pos: from + n.pos, len: Math.min(n.len, total - from - n.pos), ...(n.string ? { string: n.string } : {}) }));
    part.notes = [...part.notes.filter((n) => n.pos < from || n.pos >= to), ...incoming].sort((a, b) => a.pos - b.pos);
    pasted += incoming.length;
  });
  if (!matched) return { error: 'mismatch' };
  return { score: next, pasted, bars, skipped };
}
