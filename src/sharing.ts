// Sounds, loops and scores as files people can download and send to each other.
// An imported file may come from anyone, so it gets the same checks as a save
// read back from the browser: anything invalid falls back to the default.

import { PRESETS } from './theory';
import { cleanLoopName, isObject, oneOf, parseJson, restoreScore, restoreSession, restoreSound, withoutScore } from './session';
import type { Session, SynthState } from './session';
import type { Score } from './score';

/** Marks a file as one of ours, so a random .json file is turned away instead of loaded as nonsense. */
// The app's old name, kept on purpose: files exported before the rename to Signal Garden carry it, and must still import.
const APP = 'synth-workbench';
/** Bigger than any real sound, loop or score file; anything larger isn't worth reading. */
export const MAX_SHARED_FILE_BYTES = 1_000_000;

/** A sound file: the knobs, engine and waveform, plus the instrument Reset sound goes back to. */
export interface SharedSound { kind: 'sound'; name: string; sound: SynthState; instrument: string }
/** A loop file: everything a saved loop keeps, layers included. */
export interface SharedLoop { kind: 'loop'; name: string; session: Session }
/** A score file: the Sheet music tab's staves, tempo, time signature, key and length. */
export interface SharedScore { kind: 'score'; name: string; score: Score<SynthState> }
export type SharedFile = SharedSound | SharedLoop | SharedScore;

/** A name safe to save a file under: letters and numbers in any language, spaces, dashes and underscores, or `fallback` if nothing is left. */
export function safeFileName(name: string | null, fallback: string, extension: string): string {
  const clean = (name ?? '').replace(/[^\p{L}\p{M}\p{N}_\- ]+/gu, '').replace(/\s+/g, ' ').trim();
  return `${clean || fallback}.${extension}`;
}

export function serializeSharedFile(file: SharedFile): string {
  return JSON.stringify({ app: APP, version: 1, ...file }, null, 2);
}

/** The sound, loop or score in a shared file, or null when it isn't one of ours or can't be read. */
export function parseSharedFile(json: string, defaults: Session): SharedFile | null {
  const saved = parseJson(json);
  if (!isObject(saved) || saved.app !== APP) return null;
  const name = cleanLoopName(typeof saved.name === 'string' ? saved.name : '') || 'Imported';
  if (saved.kind === 'sound') {
    if (!isObject(saved.sound)) return null;
    const sound = restoreSound(saved.sound, defaults.synth);
    const instrument = oneOf(Object.keys(PRESETS), saved.instrument) ? saved.instrument : defaults.instrument;
    return { kind: 'sound', name, sound, instrument };
  }
  if (saved.kind === 'loop') {
    const session = restoreSession(saved.session, defaults);
    return session ? { kind: 'loop', name, session: { ...withoutScore(session), pattern: null } } : null;
  }
  if (saved.kind === 'score') {
    const score = restoreScore(saved.score, defaults.synth);
    return score ? { kind: 'score', name, score } : null;
  }
  return null;
}
