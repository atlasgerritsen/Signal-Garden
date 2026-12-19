// Saving the current sound and loop in the browser so they survive a refresh.
// Everything read back is checked, because the stored copy may come from an
// older version of the app or have been edited by hand.

import { DRUMS, KDEF, METERS, PATTERNS, PRESETS, SCALES } from './theory';
import { RECORDINGS } from './recordings';
import { SNAP_GRIDS, TAKE_LENGTHS } from './studio';
import type { Layer, TakeNote } from './studio';
import { DEFAULT_SCORE_BARS, MAX_SCORE_BARS, SCORE_BPM } from './score';
import { DRUM_LINES } from './notation';
import type { Score, ScoreNote, ScorePart } from './score';
import type { MeterName, ScaleName, SynthEngine, SynthPreset } from './theory';

export interface SynthState extends SynthPreset {
  volume: number;
}

export interface LoopState {
  bpm: number; swing: number; gate: number;
  /** How loud the drums and the melody grid play, each on its own. */
  drumLevel: number; melLevel: number;
  root: number; scale: ScaleName; seqOct: number; drumsOn: boolean; melOn: boolean;
  /** Off plays straight while keeping the Swing knob's amount for when it is turned back on. */
  swingOn: boolean;
  meter: MeterName;
}

export interface Grid { drum: boolean[][]; mel: boolean[][] }

export interface Session {
  synth: SynthState;
  /** The instrument picked from the menu, or null once its knobs have been changed. */
  preset: string | null;
  /** The instrument last picked from the menu, which Reset sound returns to. */
  instrument: string;
  loop: LoopState;
  grid: Grid;
  /** The preset loop last clicked, which stays highlighted. */
  pattern: string | null;
  /** Studio layers recorded over the loop. */
  layers: Layer<SynthState>[];
  /** The Sheet music tab's score. Saved loops and loop files leave it out, so loading a loop never replaces it. */
  score?: Score<SynthState>;
}

export const STORAGE_KEY = 'sw-session';
export const MELODY_ROWS = 8;
const ENGINES: readonly SynthEngine[] = ['analog', 'super', 'fm', 'string', 'piano', 'organ'];
const WAVES: readonly OscillatorType[] = ['sine', 'square', 'sawtooth', 'triangle'];
const SEQ_OCTAVES = [2, 3, 4, 5];

type Settings = Record<string, unknown>;
export const isObject = (v: unknown): v is Settings => typeof v === 'object' && v !== null && !Array.isArray(v);
export const oneOf = <T>(allowed: readonly T[], v: unknown): v is T => allowed.includes(v as T);

/**
 * A copy of `defaults` with each setting replaced by the saved one when that is
 * the same kind of value and allowed: numbers are kept within their knob's range,
 * and `choices` lists the values allowed for a setting.
 */
function restoreSettings<T extends object>(defaults: T, saved: unknown, choices: Record<string, readonly unknown[]> = {}): T {
  const out = { ...defaults } as Settings;
  if (!isObject(saved)) return out as T;
  for (const [key, fallback] of Object.entries(defaults)) {
    const v = saved[key];
    if (typeof v !== typeof fallback || (choices[key] && !oneOf(choices[key], v))) continue;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) continue;
      const range = KDEF[key];
      out[key] = range ? Math.min(range.max, Math.max(range.min, v)) : v;
    } else out[key] = v;
  }
  return out as T;
}

function restoreRows(saved: unknown, rows: number, steps: number): boolean[][] | null {
  // Saves from before a row was added (like the drums' Shaker) are short a row or two; those start out empty.
  if (!Array.isArray(saved) || saved.length === 0 || saved.length > rows) return null;
  const ok = saved.every((row) => Array.isArray(row) && row.length === steps && row.every((cell) => typeof cell === 'boolean'));
  if (!ok) return null;
  const restored = (saved as boolean[][]).map((row) => [...row]);
  while (restored.length < rows) restored.push(Array(steps).fill(false));
  return restored;
}

export function serializeSession(session: Session): string {
  return JSON.stringify(session);
}

export function parseJson(json: string | null): unknown {
  if (!json) return null;
  try { return JSON.parse(json); } catch { return null; }
}

/**
 * The saved session, with anything missing or invalid replaced by the value in
 * `defaults`. Returns null when nothing usable was saved.
 */
export function parseSession(json: string | null, defaults: Session): Session | null {
  return restoreSession(parseJson(json), defaults);
}

export function restoreSession(saved: unknown, defaults: Session): Session | null {
  if (!isObject(saved)) return null;

  const synth = restoreSound(saved.synth, defaults.synth);

  const loop = restoreSettings(defaults.loop, saved.loop, { scale: Object.keys(SCALES), seqOct: SEQ_OCTAVES, meter: Object.keys(METERS) });
  if (!Number.isInteger(loop.root) || loop.root < 0 || loop.root > 11) loop.root = defaults.loop.root;

  const savedGrid = isObject(saved.grid) ? saved.grid : {}, steps = METERS[loop.meter].steps;
  // The default grid only fits when the time signature is the default one.
  const fallback = (rows: boolean[][]) => (loop.meter === defaults.loop.meter ? rows : rows.map(() => Array(steps).fill(false)));
  const grid = {
    drum: restoreRows(savedGrid.drum, DRUMS.length, steps) ?? fallback(defaults.grid.drum),
    mel: restoreRows(savedGrid.mel, MELODY_ROWS, steps) ?? fallback(defaults.grid.mel),
  };

  const presetName = (v: unknown) => (oneOf(Object.keys(PRESETS), v) ? v : null);
  const preset = presetName(saved.preset);
  // Saves from before Reset sound existed have no instrument; the picked preset, if any, is the best guess.
  const instrument = presetName(saved.instrument) ?? preset ?? defaults.instrument;
  const pattern = oneOf(Object.keys(PATTERNS), saved.pattern) ? saved.pattern : null;
  const layers = Array.isArray(saved.layers) ? saved.layers.flatMap((l) => restoreLayer(l, defaults.synth) ?? []) : defaults.layers;
  const score = restoreScore(saved.score, defaults.synth);
  return { synth, preset, instrument, loop, grid, pattern, layers, ...(score ? { score } : {}) };
}

/** The saved score with anything invalid dropped, or undefined if there isn't a usable one. */
export function restoreScore(saved: unknown, defaultSound: SynthState): Score<SynthState> | undefined {
  if (!isObject(saved) || !Array.isArray(saved.parts)) return undefined;
  const meter = oneOf(Object.keys(METERS) as MeterName[], saved.meter) ? saved.meter : '4/4';
  const bars = Number.isInteger(saved.bars) ? Math.min(MAX_SCORE_BARS, Math.max(1, saved.bars as number)) : DEFAULT_SCORE_BARS;
  const end = bars * METERS[meter].steps;
  const bpm = typeof saved.bpm === 'number' && Number.isFinite(saved.bpm) ? Math.min(SCORE_BPM.max, Math.max(SCORE_BPM.min, Math.round(saved.bpm))) : 100;
  const keySignature = Number.isInteger(saved.keySignature) && Math.abs(saved.keySignature as number) <= 7 ? saved.keySignature as number : 0;
  const isNote = (n: unknown): n is ScoreNote => isObject(n) && Number.isInteger(n.midi) && (n.midi as number) >= 0 && (n.midi as number) <= 127
    && Number.isInteger(n.pos) && (n.pos as number) >= 0 && (n.pos as number) < end && Number.isInteger(n.len) && (n.len as number) > 0;
  const parts = saved.parts.flatMap((p): ScorePart<SynthState>[] => (!isObject(p) || typeof p.name !== 'string' || !Array.isArray(p.notes)) ? [] : [{
    name: p.name.slice(0, 40),
    ...(typeof p.label === 'string' && p.label.trim() ? { label: p.label.trim().slice(0, 40) } : {}),
    instrument: typeof p.instrument === 'string' ? p.instrument.slice(0, 60) : 'Custom sound',
    sound: restoreSound(p.sound, defaultSound),
    notes: p.notes.filter(isNote).filter((n) => p.drums !== true || DRUM_LINES.some((d) => d.midi === n.midi))
      .map(({ midi, pos, len, string }) => ({ midi, pos, len: Math.min(len, end - pos), ...(Number.isInteger(string) && (string as number) >= 1 && (string as number) <= 6 ? { string } : {}) })),
    ...(p.drums === true ? { drums: true } : {}),
    ...(p.muted === true ? { muted: true } : {}),
    ...(p.hidden === true ? { hidden: true } : {}),
  }]);
  return { bpm, meter, keySignature, bars, parts };
}

/** The session without its score, for saved loops and loop files. */
export function withoutScore(session: Session): Session {
  const { score, ...rest } = session;
  return rest;
}

export function restoreSound(saved: unknown, defaults: SynthState): SynthState {
  const sound = restoreSettings(defaults, saved, { engine: ENGINES, wave: WAVES });
  const recording = isObject(saved) ? saved.recording : undefined;
  sound.recording = oneOf(Object.keys(RECORDINGS), recording) ? recording as SynthState['recording'] : undefined;
  return sound;
}

function restoreLayer(saved: unknown, defaultSound: SynthState): Layer<SynthState> | null {
  if (!isObject(saved) || typeof saved.name !== 'string' || !oneOf(TAKE_LENGTHS, saved.bars) || !Array.isArray(saved.notes)) return null;
  // Layers saved before time signatures existed were all recorded in 4/4.
  const meter = oneOf(Object.keys(METERS) as MeterName[], saved.meter) ? saved.meter : '4/4';
  const end = saved.bars * METERS[meter].steps;
  const isNote = (n: unknown): n is TakeNote => isObject(n) && Number.isInteger(n.midi) && (n.midi as number) >= 0 && (n.midi as number) <= 127
    && typeof n.pos === 'number' && n.pos >= 0 && n.pos < end && typeof n.len === 'number' && n.len > 0 && n.len <= end;
  return {
    name: saved.name.slice(0, 40), bars: saved.bars, meter, snap: oneOf(SNAP_GRIDS, saved.snap) ? saved.snap : 0,
    notes: saved.notes.filter(isNote).map(({ midi, pos, len }) => ({ midi, pos, len })),
    sound: restoreSound(saved.sound, defaultSound),
    instrument: typeof saved.instrument === 'string' ? saved.instrument.slice(0, 60) : 'Custom sound',
    muted: saved.muted === true,
  };
}

/* ---------- the student's own saved loops ---------- */

export const SAVED_LOOPS_KEY = 'sw-saved-loops';
export const MAX_LOOP_NAME_LENGTH = 40;

/** A loop saved under a name: its grid, tempo and key, and the sound it was made with. */
export interface SavedLoop { name: string; session: Session }

/** The name with spaces tidied and cut to a sensible length; empty if nothing is left. */
export function cleanLoopName(name: string): string {
  return cutWhole(name.trim().replace(/\s+/g, ' '), MAX_LOOP_NAME_LENGTH).trim();
}

/**
 * At most `max` UTF-16 units of `text` (the units a text box's maxlength counts), cut only
 * between whole characters as people see them, so an emoji is never split into a broken �.
 */
function cutWhole(text: string, max: number): string {
  let kept = '';
  for (const { segment } of new Intl.Segmenter().segment(text)) {
    if (kept.length + segment.length > max) break;
    kept += segment;
  }
  return kept;
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The saved loops, skipping any that are unreadable or repeat an earlier name. */
export function parseSavedLoops(json: string | null, defaults: Session): SavedLoop[] {
  const saved = parseJson(json);
  if (!Array.isArray(saved)) return [];
  const loops: SavedLoop[] = [];
  for (const item of saved) {
    if (!isObject(item) || typeof item.name !== 'string') continue;
    const name = cleanLoopName(item.name), session = restoreSession(item.session, defaults);
    if (name && session && !loops.some((l) => sameName(l.name, name))) loops.push({ name, session: { ...withoutScore(session), pattern: null } });
  }
  return loops;
}

/** The loop already saved under `name`, ignoring capitals, if there is one. */
export function findSavedLoop(loops: SavedLoop[], name: string): SavedLoop | undefined {
  return loops.find((l) => sameName(l.name, name));
}

/** The list with `session` saved under `name`, replacing a loop of the same name or adding it at the end. */
export function saveLoop(loops: SavedLoop[], name: string, session: Session): SavedLoop[] {
  const saved = { name, session: { ...structuredClone(withoutScore(session)), pattern: null } };
  const at = loops.findIndex((l) => sameName(l.name, name));
  return at < 0 ? [...loops, saved] : loops.map((l, i) => (i === at ? saved : l));
}

export function deleteLoop(loops: SavedLoop[], name: string): SavedLoop[] {
  return loops.filter((l) => !sameName(l.name, name));
}
