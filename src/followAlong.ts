// Following along with the sheet music: its notes as steps to play one after another, waiting for the
// player instead of keeping time (rests and rhythm are skipped). It can follow one layer or several at
// once, such as both hands of a piano piece.

/** A note to follow; `len` (in steps) says how long it's held, so later steps can show it still down. */
export interface FollowNote { midi: number; pos: number; len?: number }

/** One thing to play: every note that starts at the same moment, pressed together. */
export interface FollowStep {
  pos: number;
  /** Keys to hold down together, lowest first. */
  midis: number[];
  /** Where each of `midis` is let go (its note's end, in steps), in the same order. */
  ends: number[];
  /** Which notes this step covers: the layer (its place in the list followed) and the note's place in that layer. */
  notes: { layer: number; index: number }[];
}

/**
 * The layers' notes as steps in playing order. Notes starting together, in any of the layers, make one
 * step (a chord); with `melodyOnly`, each layer plays just its top note there, for pieces with too many
 * notes at once.
 */
export function followSteps(layers: FollowNote[][], melodyOnly: boolean): FollowStep[] {
  const byPos = new Map<number, { layer: number; index: number }[]>();
  layers.forEach((notes, layer) => notes.forEach((n, index) => {
    const at = byPos.get(n.pos);
    if (at) at.push({ layer, index }); else byPos.set(n.pos, [{ layer, index }]);
  }));
  const midiOf = (r: { layer: number; index: number }) => layers[r.layer][r.index].midi;
  return [...byPos.entries()].sort(([a], [b]) => a - b).map(([pos, refs]) => {
    let chosen = refs;
    if (melodyOnly) {
      chosen = refs.filter((r) => midiOf(r) === Math.max(...refs.filter((o) => o.layer === r.layer).map(midiOf)));
    }
    const midis = [...new Set(chosen.map(midiOf))].sort((a, b) => a - b);
    const ends = midis.map((m) => Math.max(...chosen.filter((r) => midiOf(r) === m).map((r) => pos + (layers[r.layer][r.index].len ?? 0))));
    return { pos, midis, ends, notes: chosen };
  });
}

/**
 * The keys to press for `midis` on a keyboard of `keyCount` keys from `lowest`: each note that's off it
 * moves by octaves onto it, so two hands far apart can still be played (the same notes, closer together).
 */
export function keysOnKeyboard(midis: number[], lowest: number, keyCount: number): number[] {
  const moved = midis.map((m) => {
    while (m < lowest) m += 12;
    while (m >= lowest + keyCount) m -= 12;
    return m;
  });
  return [...new Set(moved)].sort((a, b) => a - b);
}

/** Whether every one of a step's keys is held down right now. */
export function stepPlayed(keys: number[], held: Iterable<number>): boolean {
  const down = new Set(held);
  return keys.every((m) => down.has(m));
}

/**
 * The octave the keyboard should start on (its lowest C, as in C4 → 4) so the step's lowest key is on it,
 * keeping the current octave when the whole step already fits.
 */
export function octaveToShow(step: FollowStep, currentOctave: number, keyCount: number, lowest: number, highest: number): number {
  const start = 12 * (currentOctave + 1);
  if (step.midis.every((m) => m >= start && m < start + keyCount)) return currentOctave;
  return Math.max(lowest, Math.min(highest, Math.floor(step.midis[0] / 12) - 1));
}

/** The most bars the Play along tab shows at once; fewer when they don't all fit on one line. */
export const MAX_WINDOW_BARS = 8;

/**
 * The first bar to show on the Play along tab's single line, while playing `bar` (counting from 0) of a
 * score `bars` long, given the line now starts at `first` and holds `size` bars. The line stays put until
 * you're past its middle (or off it), then starts again at the bar you're on; once it reaches the end of the
 * score it stops, so the last bars stay on screen.
 */
export function slideWindow(bar: number, first: number, size: number, bars: number): number {
  const reachesEnd = first + size >= bars;
  const pastMiddle = bar >= first + Math.max(1, Math.ceil(size / 2));
  if (bar < first || bar >= first + size || (pastMiddle && !reachesEnd)) return bar;
  return first;
}

/** A key in the row of upcoming steps: the columns it's held across, and its lane (0 is the bottom). */
export interface KeySpan {
  midi: number;
  firstCol: number;
  lastCol: number;
  lane: number;
  /** False for a key pressed before the first column shown and still held there. */
  startsHere: boolean;
}

/**
 * Lays out `count` steps from `from` as columns of keys, with a key that's held while later steps are
 * played stretched across their columns. Keys go in lanes from the bottom, lowest first, so a chord
 * reads like on the staff and a held key keeps its lane. `toKey` gives the key to press for a note.
 */
export function keySpans(steps: FollowStep[], from: number, count: number, toKey: (midis: number[]) => number[] = (m) => m): KeySpan[] {
  const shown = Math.min(count, steps.length - from);
  if (shown <= 0) return [];
  /** The last step played while a note started at step `s` and let go at `end` is still down. */
  const lastHeld = (s: number, end: number) => { let j = s; while (j + 1 < steps.length && steps[j + 1].pos < end) j++; return j; };
  const spans: Omit<KeySpan, 'lane'>[] = [];
  steps.slice(0, from + shown).forEach((step, s) => {
    const keys = new Map<number, number>();
    step.midis.forEach((m, k) => {
      const key = toKey([m])[0], last = lastHeld(s, step.ends[k]);
      keys.set(key, Math.max(keys.get(key) ?? 0, last));
    });
    keys.forEach((last, midi) => {
      if (last < from) return;
      spans.push({ midi, firstCol: Math.max(0, s - from), lastCol: Math.min(shown - 1, last - from), startsHere: s >= from });
    });
  });
  // Keys still held from before go first, keeping the lowest lanes; then each column, lowest key first.
  spans.sort((a, b) => a.firstCol - b.firstCol || Number(a.startsHere) - Number(b.startsHere) || a.midi - b.midi);
  const busyUntil: number[] = [];
  return spans.map((span) => {
    let lane = busyUntil.findIndex((until) => until < span.firstCol);
    if (lane < 0) lane = busyUntil.length;
    busyUntil[lane] = span.lastCol;
    return { ...span, lane };
  });
}
