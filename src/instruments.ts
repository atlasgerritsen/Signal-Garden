// Physical-model instrument tones, rendered to raw samples.
// Pure number crunching (no audio/DOM state) so it can be unit tested directly.

const TONE_PEAK = .9;
const SHORT_FADE_OUT_SEC = .03;

/** Small seeded random generator, so a given note always renders the same pluck. */
function seededNoise(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), a | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 2147483648 - 1;
  };
}

/** Scale to a fixed peak and fade the last few milliseconds so the tone ends without a click. */
function finishTone(samples: Float32Array<ArrayBuffer>, sampleRate: number, fadeOutSec = SHORT_FADE_OUT_SEC): Float32Array<ArrayBuffer> {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  const scale = peak > 0 ? TONE_PEAK / peak : 0;
  const fade = Math.min(samples.length, Math.floor(sampleRate * fadeOutSec));
  for (let i = 0; i < samples.length; i++) {
    const fromEnd = samples.length - 1 - i;
    samples[i] *= scale * (fromEnd < fade ? fromEnd / fade : 1);
  }
  return samples;
}

/**
 * Plucked string (Karplus-Strong): a burst of noise circulates in a delay line
 * one period long, and a gentle averaging filter in the loop makes the high
 * harmonics die away first, the way a real string does.
 */
export function pluckedString(freq: number, sampleRate: number, seconds = 4): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.floor(sampleRate * seconds));
  // Plain averaging (blend .5) damps high notes too quickly, so they get a lighter blend.
  const blend = Math.min(.5, Math.max(.08, .5 * 330 / freq));
  // The blend filter itself delays the loop by `blend` samples; subtract it to stay in tune.
  const period = sampleRate / freq - blend;
  const whole = Math.floor(period), frac = period - whole;
  const lossPerPeriod = Math.pow(10, -3 / (freq * seconds));

  const burst = Math.min(out.length, whole + 2);
  const noise = seededNoise(Math.round(freq * 100));
  let smoothed = 0, mean = 0;
  for (let i = 0; i < burst; i++) { smoothed += .55 * (noise() - smoothed); out[i] = smoothed; mean += smoothed / burst; }
  for (let i = 0; i < burst; i++) out[i] -= mean;

  for (let i = burst; i < out.length; i++) {
    const a = out[i - whole] * (1 - frac) + out[i - whole - 1] * frac;
    const b = out[i - whole - 1] * (1 - frac) + out[i - whole - 2] * frac;
    out[i] = lossPerPeriod * ((1 - blend) * a + blend * b);
  }
  return finishTone(out, sampleRate);
}

/** How long (seconds) a piano note at this pitch rings: low strings sustain far longer than high ones. */
export function pianoRingTime(freq: number): number {
  return Math.min(8, Math.max(.8, 3.5 * Math.sqrt(220 / freq)));
}

const PIANO_MAX_SECONDS = 6;
const PIANO_FADE_OUT_SEC = 1;
const PIANO_INHARMONICITY = .0004;
const PIANO_MAX_PARTIALS = 24;
// Hammers strike about a seventh of the way along the string, which quietens the 7th harmonic.
const PIANO_HAMMER_POSITION = 1 / 7;
// How steeply the overtones fall off; steeper keeps the low end full instead of thin.
const PIANO_ROLLOFF = 1.4;
// Each note has several strings tuned about a cent apart; their slow beating is the piano's shimmer.
const PIANO_STRING_SPREAD_CENTS = 1;
const PIANO_BEAT_DEPTH = .3;
// Share of each partial's energy in the quick first drop; the rest is the long tail.
const PIANO_FAST_SHARE = .55;
const PIANO_ATTACK_SEC = .003;
const PIANO_HAMMER_SEC = .025;
const PIANO_HAMMER_LEVEL = .12;

/**
 * Struck piano string, built by adding up its partials. Each partial is tuned
 * slightly sharp of a pure harmonic (stiff strings do that), the higher ones
 * fade faster so the note mellows as it rings, and a short felt thump marks
 * the hammer strike.
 */
export function pianoTone(freq: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const ring = pianoRingTime(freq);
  const out = new Float32Array(Math.floor(sampleRate * Math.min(PIANO_MAX_SECONDS, ring * 3)));
  const highest = Math.min(sampleRate * .45, 9000);
  const spread = Math.pow(2, PIANO_STRING_SPREAD_CENTS / 1200) - 1;
  for (let n = 1; n <= PIANO_MAX_PARTIALS; n++) {
    const partialFreq = n * freq * Math.sqrt(1 + PIANO_INHARMONICITY * n * n);
    if (partialFreq > highest) break;
    const level = Math.abs(Math.sin(Math.PI * n * PIANO_HAMMER_POSITION)) / Math.pow(n, PIANO_ROLLOFF);
    const partialRing = ring / (1 + .22 * (n - 1));
    // Two-stage decay: a quick drop right after the strike, then a long tail.
    const fastStep = Math.exp(-1 / (sampleRate * partialRing * .3));
    const slowStep = Math.exp(-1 / (sampleRate * partialRing * 1.8));
    let fast = PIANO_FAST_SHARE * level, slow = (1 - PIANO_FAST_SHARE) * level;
    // Sine waves by recurrence (two multiplies per sample instead of a Math.sin call):
    // one for the partial itself, one for the slow beating between its strings.
    const w = 2 * Math.PI * partialFreq / sampleRate, k = 2 * Math.cos(w);
    let prev = 0, cur = Math.sin(w);
    const beatW = 2 * Math.PI * partialFreq * spread / sampleRate, beatK = 2 * Math.cos(beatW);
    let beatPrev = Math.cos(-beatW), beat = 1;
    for (let i = 1; i < out.length; i++) {
      out[i] += cur * (fast + slow) * (1 - PIANO_BEAT_DEPTH + PIANO_BEAT_DEPTH * beat);
      const next = k * cur - prev; prev = cur; cur = next;
      const beatNext = beatK * beat - beatPrev; beatPrev = beat; beat = beatNext;
      fast *= fastStep; slow *= slowStep;
    }
  }
  addHammerThump(out, freq, sampleRate);
  const attack = Math.floor(sampleRate * PIANO_ATTACK_SEC);
  for (let i = 0; i < attack && i < out.length; i++) out[i] *= i / attack;
  return finishTone(out, sampleRate, PIANO_FADE_OUT_SEC);
}

/** A short, soft burst of low noise: the felt hammer hitting the string. */
function addHammerThump(out: Float32Array, freq: number, sampleRate: number) {
  let strongest = 0;
  for (let i = 0; i < Math.min(out.length, sampleRate * .05); i++) strongest = Math.max(strongest, Math.abs(out[i]));
  const noise = seededNoise(Math.round(freq * 10)), length = Math.floor(sampleRate * PIANO_HAMMER_SEC);
  // Smoothing coefficient for a one-pole low-pass that keeps the thump dull and woody.
  const smoothing = 1 - Math.exp(-2 * Math.PI * Math.min(2000, freq * 4) / sampleRate);
  let smoothed = 0;
  for (let i = 0; i < length && i < out.length; i++) {
    smoothed += smoothing * (noise() - smoothed);
    out[i] += smoothed * strongest * PIANO_HAMMER_LEVEL * 4 * Math.exp(-i / (length / 4));
  }
}
