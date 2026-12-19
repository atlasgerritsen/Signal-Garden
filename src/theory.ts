// Pure music-theory helpers: note math, scales, presets and loop patterns.
// Kept free of audio/DOM state so it can be unit tested directly.

export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

/** MIDI note number -> display name, e.g. 60 -> "C4". */
export function nn(midi: number): string {
  return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

/** MIDI note number -> frequency in Hz. */
export function mtof(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export type ScaleName = 'minPent' | 'majPent' | 'minor' | 'dorian' | 'major';

export const SCALES: Record<ScaleName, number[]> = {
  minPent: [0, 3, 5, 7, 10],
  majPent: [0, 2, 4, 7, 9],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
};

export const DRUMS = ['Kick', 'Snare', 'Clap', 'Hat', 'Open hat', 'Shaker'];

/** Melody row index (0 = top row) -> MIDI note, given the current key/scale/octave. */
export function rowMidi(row: number, root: number, scale: ScaleName, seqOct: number): number {
  const sc = SCALES[scale];
  const deg = 7 - row;
  return 12 * (seqOct + 1) + root + sc[deg % sc.length] + 12 * Math.floor(deg / sc.length);
}

/** "x...x..." step string -> boolean array. */
export function p16(s: string): boolean[] {
  return [...s].map((c) => c === 'x');
}

export type MeterName = '4/4' | '3/4' | '6/8' | '5/4';
export interface Meter {
  /** Grid steps (sixteenth notes) in one bar. */
  steps: number;
  /** Steps between metronome clicks. */
  clickSteps: number;
  /** Clicks played louder, counted from 0. */
  accents: number[];
  /** Steps in each shaded group of grid columns. */
  groupSteps: number;
}
// 6/8 counts six eighth notes in two groups of three, so it clicks every eighth with beats 1 and 4 accented.
export const METERS: Record<MeterName, Meter> = {
  '4/4': { steps: 16, clickSteps: 4, accents: [0], groupSteps: 4 },
  '3/4': { steps: 12, clickSteps: 4, accents: [0], groupSteps: 4 },
  '6/8': { steps: 12, clickSteps: 2, accents: [0, 3], groupSteps: 6 },
  '5/4': { steps: 20, clickSteps: 4, accents: [0], groupSteps: 4 },
};

/** What the metronome plays on step `inBar` of a bar: 'accent' on the beats counted louder, 'beat' on the others, null between beats. */
export function metronomeBeat(meter: Meter, inBar: number): 'accent' | 'beat' | null {
  if (inBar % meter.clickSteps !== 0) return null;
  return meter.accents.includes(inBar / meter.clickSteps) ? 'accent' : 'beat';
}

/** The row lengthened with empty steps or cut short to `steps`. */
export function resizeRow(row: boolean[], steps: number): boolean[] {
  return Array.from({ length: steps }, (_, s) => row[s] ?? false);
}

import type { RecordingName } from './recordings';

export type SynthEngine = 'analog' | 'super' | 'fm' | 'string' | 'piano' | 'organ';

/** Engines whose tone is built in, so the waveform and detune controls do not apply to them. */
export const FIXED_TONE_ENGINES: readonly SynthEngine[] = ['string', 'piano', 'organ'];

/**
 * Organ drawbar levels. The organ's oscillator runs an octave below the played
 * note (its deepest pipe), and each entry is the level of that pitch's Nth harmonic.
 */
export const ORGAN_DRAWBARS: Record<number, number> = { 1: .8, 2: 1, 3: .8, 4: .45, 6: .25, 8: .2 };

export interface BodyResonance { freq: number; q: number; db: number }

/** The resonances of a violin's air cavity, wooden body and bridge. */
export const BODY_RESONANCES: BodyResonance[] = [{ freq: 290, q: 4, db: 8 }, { freq: 480, q: 4, db: 9 }, { freq: 2700, q: 2, db: 7 }];

export interface SynthPreset {
  engine: SynthEngine;
  wave: OscillatorType;
  octave: number;
  detune?: number;
  fmRatio?: number;
  fmDepth?: number;
  /** Pitch wobble depth in cents; it fades in shortly after the note starts. */
  vibrato?: number;
  /** 0-1 amount of violin-body resonance added after the filter. */
  body?: number;
  /** Real recordings to play instead of the engine; the engine only stands in while they load or if they fail. */
  recording?: RecordingName;
  cutoff: number;
  res: number;
  envAmt: number;
  a: number;
  d: number;
  s: number;
  r: number;
  delayTime: number;
  feedback: number;
  delayMix: number;
  reverb: number;
}

export const PRESETS: Record<string, SynthPreset> = {
  'Glass Lead': { engine: 'analog', wave: 'sawtooth', octave: 0, detune: 12, cutoff: 2400, res: 6, envAmt: .45, a: .01, d: .35, s: .55, r: .4, delayTime: .32, feedback: .38, delayMix: .25, reverb: .25 },
  'Sub Bass': { engine: 'analog', wave: 'square', octave: -1, detune: 4, cutoff: 420, res: 4, envAmt: .35, a: .005, d: .25, s: .7, r: .12, delayTime: .2, feedback: .1, delayMix: 0, reverb: .05 },
  'FM Bell': { engine: 'fm', wave: 'sine', octave: 0, fmRatio: 3.5, fmDepth: 4, cutoff: 9000, res: 1, envAmt: .1, a: .002, d: 1.2, s: 0, r: 1.4, delayTime: .36, feedback: .35, delayMix: .22, reverb: .45 },
  'Warm Pad': { engine: 'super', wave: 'sawtooth', octave: 0, detune: 22, cutoff: 1400, res: 2, envAmt: .2, a: .8, d: 1.5, s: .8, r: 2.2, delayTime: .4, feedback: .3, delayMix: .15, reverb: .6 },
  'Pluck': { engine: 'analog', wave: 'triangle', octave: 0, detune: 6, cutoff: 900, res: 8, envAmt: .7, a: .002, d: .22, s: 0, r: .25, delayTime: .24, feedback: .45, delayMix: .3, reverb: .2 },
  'Chip': { engine: 'analog', wave: 'square', octave: 0, detune: 0, cutoff: 14000, res: 0, envAmt: 0, a: .001, d: .1, s: .6, r: .05, delayTime: .12, feedback: .2, delayMix: .15, reverb: .05 },
  'Violin': { engine: 'analog', wave: 'sawtooth', octave: 0, recording: 'violin', cutoff: 12000, res: 0, envAmt: 0, a: .02, d: 1, s: 1, r: .3, delayTime: .3, feedback: .2, delayMix: 0, reverb: .35 },
  'Cello': { engine: 'analog', wave: 'sawtooth', octave: -1, recording: 'cello', cutoff: 12000, res: 0, envAmt: 0, a: .02, d: 1, s: 1, r: .3, delayTime: .3, feedback: .2, delayMix: 0, reverb: .35 },
  'String Ensemble': { engine: 'super', wave: 'sawtooth', octave: 0, detune: 14, vibrato: 8, body: .4, cutoff: 3000, res: 1, envAmt: .1, a: .25, d: .5, s: .9, r: .6, delayTime: .3, feedback: .2, delayMix: 0, reverb: .5 },
  'Acoustic Guitar': { engine: 'string', wave: 'sawtooth', octave: -1, recording: 'guitar-acoustic', cutoff: 12000, res: 0, envAmt: 0, a: .002, d: 1, s: 1, r: .35, delayTime: .3, feedback: .2, delayMix: .05, reverb: .2 },
  'Electric Guitar': { engine: 'string', wave: 'sawtooth', octave: -1, recording: 'guitar-electric', cutoff: 12000, res: 0, envAmt: 0, a: .002, d: 1, s: 1, r: .25, delayTime: .34, feedback: .3, delayMix: .18, reverb: .15 },
  'Fingered Bass': { engine: 'string', wave: 'sawtooth', octave: -2, recording: 'bass-electric', cutoff: 12000, res: 0, envAmt: 0, a: .002, d: 1, s: 1, r: .15, delayTime: .2, feedback: .1, delayMix: 0, reverb: .05 },
  // Recorded and piano tones carry their own attack and decay, so the envelope just holds them until the key is let go.
  'Piano': { engine: 'piano', wave: 'sawtooth', octave: 0, cutoff: 12000, res: 0, envAmt: 0, a: .002, d: 1, s: 1, r: .35, delayTime: .3, feedback: .2, delayMix: 0, reverb: .25 },
  'Electric Piano': { engine: 'fm', wave: 'sine', octave: 0, fmRatio: 1, fmDepth: 1.6, cutoff: 6000, res: .5, envAmt: .1, a: .002, d: 1.3, s: .2, r: .35, delayTime: .3, feedback: .2, delayMix: .05, reverb: .25 },
  'Organ': { engine: 'organ', wave: 'sine', octave: 0, recording: 'organ', cutoff: 12000, res: 0, envAmt: 0, a: .006, d: 1, s: 1, r: .08, delayTime: .3, feedback: .2, delayMix: 0, reverb: .3 },
  'Clavinet': { engine: 'analog', wave: 'square', octave: -1, detune: 0, cutoff: 1100, res: 6, envAmt: .8, a: .001, d: .28, s: .15, r: .07, delayTime: .2, feedback: .1, delayMix: 0, reverb: .08 },
  'Marimba': { engine: 'fm', wave: 'sine', octave: 0, fmRatio: 4, fmDepth: 1.4, cutoff: 5000, res: 0, envAmt: .2, a: .001, d: .4, s: 0, r: .35, delayTime: .3, feedback: .2, delayMix: 0, reverb: .25 },
  'Vibraphone': { engine: 'fm', wave: 'sine', octave: 0, fmRatio: 4, fmDepth: .8, vibrato: 4, cutoff: 8000, res: 0, envAmt: .1, a: .001, d: 2.6, s: 0, r: 1.6, delayTime: .3, feedback: .2, delayMix: 0, reverb: .45 },
  'Flute': { engine: 'analog', wave: 'triangle', octave: 1, recording: 'flute', cutoff: 12000, res: 0, envAmt: 0, a: .01, d: 1, s: 1, r: .15, delayTime: .3, feedback: .2, delayMix: 0, reverb: .35 },
  'Trumpet': { engine: 'analog', wave: 'sawtooth', octave: 0, recording: 'trumpet', cutoff: 12000, res: 0, envAmt: 0, a: .01, d: 1, s: 1, r: .15, delayTime: .3, feedback: .2, delayMix: 0, reverb: .3 },
  'Trombone': { engine: 'analog', wave: 'sawtooth', octave: -1, recording: 'trombone', cutoff: 12000, res: 0, envAmt: 0, a: .01, d: 1, s: 1, r: .15, delayTime: .3, feedback: .2, delayMix: 0, reverb: .3 },
  'FM Bass': { engine: 'fm', wave: 'sine', octave: -1, fmRatio: 1, fmDepth: 2.5, cutoff: 3000, res: 3, envAmt: .3, a: .003, d: .3, s: .3, r: .15, delayTime: .2, feedback: .1, delayMix: 0, reverb: .05 },
};

/** How the preset menu groups instruments; every preset belongs to exactly one category. */
export const PRESET_CATEGORIES: { name: string; presets: string[] }[] = [
  { name: 'Keys', presets: ['Piano', 'Electric Piano', 'Organ', 'Clavinet'] },
  { name: 'Mallets', presets: ['Marimba', 'Vibraphone', 'FM Bell'] },
  { name: 'Strings', presets: ['Violin', 'Cello', 'String Ensemble'] },
  { name: 'Guitar', presets: ['Acoustic Guitar', 'Electric Guitar'] },
  { name: 'Bass', presets: ['Fingered Bass', 'Sub Bass', 'FM Bass'] },
  { name: 'Winds and brass', presets: ['Flute', 'Trumpet', 'Trombone'] },
  { name: 'Synth leads', presets: ['Glass Lead', 'Pluck', 'Chip'] },
  { name: 'Pads', presets: ['Warm Pad'] },
];

/** Everything besides the notes that gives a loop its feel. */
export interface LoopVibe {
  bpm: number;
  swing: number;
  /** How long each melody note is held, in steps. */
  gate: number;
  /** Key of the melody, as a semitone offset from C. */
  root: number;
  scale: ScaleName;
  seqOct: number;
  /** Name of the instrument preset that plays the melody. */
  preset: string;
  /** Starting Mix levels; loops that leave them out play both parts at the usual level. */
  drumLevel?: number;
  melLevel?: number;
}

export interface LoopPattern {
  drums: string[];
  mel: [step: number, degree: number][];
  vibe: LoopVibe;
}

const EMPTY_ROW = '................';

export const PATTERNS: Record<string, LoopPattern> = {
  House: { drums: ['x...x...x...x...', EMPTY_ROW, '....x.......x...', '..x...x...x...x.', '......x.......x.', EMPTY_ROW], mel: [[0, 0], [3, 2], [6, 4], [8, 0], [10, 3], [12, 5], [14, 2]], vibe: { bpm: 118, swing: .1, gate: 1, root: 0, scale: 'minPent', seqOct: 3, preset: 'Glass Lead' } },
  'Boom bap': { drums: ['x.....x...x.....', '....x.......x...', EMPTY_ROW, 'x.x.x.x.x.x.x.x.', '...............x', EMPTY_ROW], mel: [[0, 2], [6, 1], [8, 0], [11, 3], [14, 4]], vibe: { bpm: 90, swing: .25, gate: 2, root: 7, scale: 'minPent', seqOct: 3, preset: 'Piano' } },
  Electro: { drums: ['x..x..x...x..x..', '....x.......x..x', '....x.......x...', 'xxxxxxxxxxxxxxxx', EMPTY_ROW, EMPTY_ROW], mel: [[0, 0], [2, 0], [3, 2], [6, 0], [8, 1], [10, 0], [11, 3], [14, 4]], vibe: { bpm: 126, swing: 0, gate: 1, root: 0, scale: 'minPent', seqOct: 3, preset: 'Chip' } },
  'Lo-fi': { drums: ['x......x..x.....', '....x.......x...', EMPTY_ROW, 'x.x.x.x.x.x.x.x.', '..............x.', EMPTY_ROW], mel: [[0, 0], [3, 2], [6, 4], [8, 6], [11, 4], [14, 1]], vibe: { bpm: 78, swing: .28, gate: 2, root: 2, scale: 'dorian', seqOct: 3, preset: 'Electric Piano' } },
  Trap: { drums: ['x......x..x.....', EMPTY_ROW, '........x.......', 'x.x.x.xxx.x.xxxx', '....x...........', EMPTY_ROW], mel: [[0, 0], [3, 2], [6, 0], [8, 4], [11, 2], [14, 1]], vibe: { bpm: 140, swing: 0, gate: 1, root: 1, scale: 'minor', seqOct: 4, preset: 'FM Bell' } },
  Synthwave: { drums: ['x...x...x...x...', '....x.......x...', EMPTY_ROW, 'x.x.x.x.x.x.x.x.', EMPTY_ROW, EMPTY_ROW], mel: [[0, 0], [2, 2], [4, 4], [6, 7], [8, 0], [10, 2], [12, 4], [14, 6]], vibe: { bpm: 104, swing: 0, gate: 1, root: 9, scale: 'minor', seqOct: 3, preset: 'Glass Lead' } },
  Reggaeton: { drums: ['x...x...x...x...', '...x..x....x..x.', EMPTY_ROW, 'x.x.x.x.x.x.x.x.', EMPTY_ROW, EMPTY_ROW], mel: [[0, 0], [3, 2], [6, 4], [8, 3], [11, 2], [14, 0]], vibe: { bpm: 95, swing: 0, gate: 1, root: 2, scale: 'minor', seqOct: 4, preset: 'Marimba' } },
  Funk: { drums: ['x..x......x..x..', '....x..x.x..x...', EMPTY_ROW, 'xxxxxxxxxxxxxxxx', '......x.......x.', EMPTY_ROW], mel: [[0, 0], [3, 0], [4, 2], [6, 3], [7, 4], [10, 6], [12, 7], [14, 4]], vibe: { bpm: 108, swing: .12, gate: .5, root: 4, scale: 'dorian', seqOct: 3, preset: 'Clavinet' } },
  Ambient: { drums: ['x...............', EMPTY_ROW, EMPTY_ROW, EMPTY_ROW, '........x.......', EMPTY_ROW], mel: [[0, 0], [4, 2], [8, 4], [12, 3]], vibe: { bpm: 70, swing: 0, gate: 4, root: 5, scale: 'majPent', seqOct: 3, preset: 'Warm Pad' } },
  'Drum & bass': { drums: ['x.........x.....', '....x.......x...', EMPTY_ROW, 'x.x.x.x.x.x.x.x.', EMPTY_ROW, EMPTY_ROW], mel: [[0, 0], [3, 0], [6, 3], [8, 0], [11, 4], [14, 2]], vibe: { bpm: 172, swing: 0, gate: 1, root: 5, scale: 'minor', seqOct: 3, preset: 'FM Bass' } },
  // Steps count as eighth notes here, so the two-bar bossa rhythm fits in one pass of the grid.
  'Bossa nova': {
    // A soft kick on the half notes, the clave on the clap, and the shaker carrying the eighths instead of a hi-hat.
    drums: ['x...x...x...x...', EMPTY_ROW, 'x..x..x...x..x..', EMPTY_ROW, EMPTY_ROW, 'xxxxxxxxxxxxxxxx'],
    // Guitar comping: Dm7 for a bar, then G7, with the thumb keeping the root on the beat.
    mel: [[0, 0], [0, 2], [0, 4], [0, 6], [3, 2], [3, 4], [3, 6], [4, 0], [6, 2], [6, 4], [6, 6],
      [8, 3], [10, 2], [10, 5], [10, 7], [12, 3], [13, 2], [13, 5], [13, 7]],
    vibe: { bpm: 62, swing: 0, gate: 2, root: 2, scale: 'dorian', seqOct: 4, preset: 'Acoustic Guitar', drumLevel: .45, melLevel: .85 },
  },
};

export interface KnobDef {
  label: string;
  min: number;
  max: number;
  step?: number;
  curve?: 'log';
  fm?: boolean;
  fmt: (v: number) => string;
  /** What turning this dial does to the sound, in everyday words, for people who don't know synth terms. */
  help: string;
}

const fmtPct = (v: number) => Math.round(v * 100) + '%';
const fmtSec = (v: number) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s');
const fmtHz = (v: number) => (v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + ' kHz' : Math.round(v) + ' Hz');

export const KDEF: Record<string, KnobDef> = {
  octave: { label: 'Octave', min: -2, max: 2, step: 1, fmt: (v) => (v > 0 ? '+' : '') + v, help: 'Moves every note you play up or down a whole octave. Turn it up for higher notes, down for lower ones.' },
  detune: { label: 'Detune', min: 0, max: 50, fmt: (v) => v.toFixed(0) + '¢', help: 'Plays slightly out-of-tune copies of each note together. A little sounds wide and rich; a lot sounds wobbly and sour. Not used by the FM engine or recorded instruments.' },
  fmRatio: { label: 'Ratio', min: .5, max: 8, step: .5, fmt: (v) => '×' + v, fm: true, help: 'Only for the FM engine. Picks the character of the tone: whole numbers sound smooth and musical, in-between ones sound clangy, like bells or metal.' },
  fmDepth: { label: 'FM depth', min: 0, max: 10, fmt: (v) => v.toFixed(1), fm: true, help: 'Only for the FM engine. How much the tone gets bent by FM. Low is soft and pure; high is bright, harsh and buzzy.' },
  vibrato: { label: 'Vibrato', min: 0, max: 50, fmt: (v) => v.toFixed(0) + '¢', help: 'Makes held notes gently waver up and down in pitch, like a singer or violinist. Starts a moment after the note does.' },
  cutoff: { label: 'Cutoff', min: 60, max: 16000, curve: 'log', fmt: fmtHz, help: 'How bright the sound is. Turn it down for a darker, muffled tone; turn it up for a bright, buzzy one.' },
  res: { label: 'Reso', min: 0, max: 20, fmt: (v) => v.toFixed(1), help: 'Adds a ringing, whistly peak right at the Cutoff point. Turn it up for a squelchy, “wah” sound.' },
  envAmt: { label: 'Env amt', min: 0, max: 1, fmt: fmtPct, help: 'How much each note starts brighter and then mellows, following the Envelope. Turn it up for a punchy “bwow” at the start of each note.' },
  body: { label: 'Body', min: 0, max: 1, fmt: fmtPct, help: "Adds the woody warmth of an acoustic instrument's body, like a cello's. Turn it up for a fuller, more hollow tone." },
  a: { label: 'Attack', min: .001, max: 3, curve: 'log', fmt: fmtSec, help: 'How long a note takes to reach full volume after you press it. Short starts instantly; long fades in slowly, like a swell.' },
  d: { label: 'Decay', min: .01, max: 3, curve: 'log', fmt: fmtSec, help: 'How quickly a note fades after its first hit, down to the Sustain level. Short sounds plucky; long fades slowly.' },
  s: { label: 'Sustain', min: 0, max: 1, fmt: fmtPct, help: 'How loud a note stays while you keep holding the key. At 0% it fades away completely; at 100% it stays at full volume.' },
  r: { label: 'Release', min: .01, max: 5, curve: 'log', fmt: fmtSec, help: 'How long a note keeps ringing after you let go of the key. Short stops right away; long trails off gently.' },
  delayTime: { label: 'Delay', min: .05, max: 1, fmt: (v) => Math.round(v * 1000) + ' ms', help: 'How far apart the echoes are. Short sounds like a quick slap-back; long sounds like shouting across a valley.' },
  feedback: { label: 'Feedback', min: 0, max: .9, fmt: fmtPct, help: 'How many times the echo repeats. Low gives one or two echoes; high keeps them going for a long time.' },
  delayMix: { label: 'Dly mix', min: 0, max: 1, fmt: fmtPct, help: 'How loud the echoes are compared to the notes you play. 0% turns the echo off.' },
  reverb: { label: 'Reverb', min: 0, max: 1, fmt: fmtPct, help: 'How big the room sounds. Low is dry and close; high sounds like a large hall or church.' },
  volume: { label: 'Volume', min: 0, max: 1, fmt: fmtPct, help: 'How loud everything is overall.' },
  bpm: { label: 'Tempo', min: 60, max: 180, step: 1, fmt: (v) => v + ' bpm', help: 'How fast the loop plays, in beats per minute. Most pop songs are around 90–130.' },
  swing: { label: 'Swing', min: 0, max: .45, fmt: fmtPct, help: 'Delays every other step a little, so the loop bounces instead of marching. Turn it up for a lazy, shuffling groove.' },
  gate: { label: 'Gate', min: .25, max: 4, step: .25, fmt: (v) => v + ' step' + (v === 1 ? '' : 's'), help: 'How long each melody note lasts, in grid steps. Short gives choppy, bouncy notes; long lets them blend into each other.' },
  drumLevel: { label: 'Drums', min: 0, max: 1, fmt: fmtPct, help: 'How loud the drums are in the loop.' },
  melLevel: { label: 'Melody', min: 0, max: 1, fmt: fmtPct, help: "How loud the melody in the grid is. Doesn't change what you play on the keyboard or your recorded layers." },
};
