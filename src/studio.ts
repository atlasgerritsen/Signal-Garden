// The studio: layers of keyboard playing recorded over the loop. Times are kept
// in steps (sixteenth notes) from the start of the take rather than in seconds,
// so a layer stays in time with the loop when the tempo changes.

import type { MeterName } from './theory';

export const TAKE_LENGTHS = [1, 2, 4, 8];
/** A note played up to this many steps before the take starts counts as its first beat. */
export const EARLY_ALLOWANCE = 1;

export interface TakeNote {
  midi: number;
  /** Steps from the start of the take. */
  pos: number;
  /** Length in steps. */
  len: number;
}

/** A note as it is being played: `end` is null while the key is still held. */
export interface HeldNote { midi: number; start: number; end: number | null }

/** Snap grid in steps: a quarter, eighth or sixteenth note, or 0 for the exact timing played. */
export const SNAP_GRIDS = [0, 4, 2, 1];

export interface Layer<Sound> {
  name: string;
  bars: number;
  /** The time signature the layer was recorded in. */
  meter: MeterName;
  snap: number;
  notes: TakeNote[];
  /** The sound the layer was recorded with, which it keeps playing with. */
  sound: Sound;
  /** The instrument the sound came from, for the layer list. */
  instrument: string;
  muted: boolean;
}

/**
 * The notes of a finished take: notes played just before it began move to its
 * start, notes still held at the end stop there, and anything outside is dropped.
 */
export function finishTake(played: HeldNote[], bars: number, stepsPerBar: number): TakeNote[] {
  const end = bars * stepsPerBar;
  return played
    .filter((n) => n.start >= -EARLY_ALLOWANCE && n.start < end)
    .map((n) => {
      const pos = Math.max(0, n.start), stop = Math.min(end, n.end ?? end);
      return { midi: n.midi, pos, len: Math.max(stop - pos, .05) };
    })
    .sort((a, b) => a.pos - b.pos);
}

/** Which bar of a layer plays during the loop's bar `barIndex`, for a layer whose first bar played at `firstBar`. */
export function layerBar(barIndex: number, firstBar: number, bars: number): number {
  return (((barIndex - firstBar) % bars) + bars) % bars;
}

/** The notes that start in bar `bar` of a layer, with positions counted from the start of that bar. */
export function notesInBar(notes: TakeNote[], bar: number, stepsPerBar: number): TakeNote[] {
  const from = bar * stepsPerBar, to = from + stepsPerBar;
  return notes.filter((n) => n.pos >= from && n.pos < to).map((n) => ({ ...n, pos: n.pos - from }));
}

/** "Layer 3": one more than the highest layer number so far. */
export function nextLayerName(names: string[]): string {
  const numbers = names.map((n) => Number(/^Layer (\d+)$/.exec(n)?.[1] ?? 0));
  return `Layer ${Math.max(0, ...numbers) + 1}`;
}

/**
 * The notes moved to the nearest `grid` steps; a note pulled to the very end of
 * the layer moves to its start, where the next pass begins.
 */
export function snapNotes(notes: TakeNote[], grid: number, totalSteps: number): TakeNote[] {
  if (!grid) return notes;
  return notes.map((n) => ({ ...n, pos: (Math.round(n.pos / grid) * grid) % totalSteps })).sort((a, b) => a.pos - b.pos);
}

/**
 * Where a snapped note sounds once the loop's swing is applied: swing makes each
 * even step longer and each odd step shorter, so an odd sixteenth starts late.
 */
export function swungPosition(pos: number, swing: number): number {
  return Number.isInteger(pos) && pos % 2 === 1 ? pos + swing : pos;
}

/** How many bars an export covers: enough for every unmuted layer to play through once, and at least one bar of the loop. */
export function exportBars(layers: { bars: number; muted: boolean }[]): number {
  return Math.max(1, ...layers.filter((l) => !l.muted).map((l) => l.bars));
}
