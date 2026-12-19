import { describe, it, expect } from 'vitest';
import { pluckedString, pianoTone, pianoRingTime } from './instruments';

const SAMPLE_RATE = 44100;

/** Estimate pitch by finding the lag (near the expected period) where the tone best matches itself. */
function measuredPitch(samples: Float32Array, expectedHz: number): number {
  const start = Math.floor(SAMPLE_RATE * .1), window = 8192;
  const correlationAt = (lag: number) => {
    let sum = 0;
    for (let i = start; i < start + window; i++) sum += samples[i] * samples[i + lag];
    return sum;
  };
  const expectedLag = SAMPLE_RATE / expectedHz;
  let bestLag = 0, best = -Infinity;
  for (let lag = Math.floor(expectedLag * .8); lag <= Math.ceil(expectedLag * 1.2); lag++) {
    const c = correlationAt(lag);
    if (c > best) { best = c; bestLag = lag; }
  }
  // Fit a parabola through the peak and its neighbors to land between whole samples.
  const before = correlationAt(bestLag - 1), after = correlationAt(bestLag + 1);
  return SAMPLE_RATE / (bestLag + (before - after) / (2 * (before - 2 * best + after)));
}

function loudness(samples: Float32Array, fromSec: number, toSec: number): number {
  let sum = 0;
  const from = Math.floor(fromSec * SAMPLE_RATE), to = Math.floor(toSec * SAMPLE_RATE);
  for (let i = from; i < to; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / (to - from));
}

const peakLevel = (samples: Float32Array) => samples.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0);

/**
 * Pitch of the lowest partial alone, found by testing which nearby frequency the tone contains most strongly.
 * A piano's upper partials are deliberately sharp, which would skew the self-matching estimate above.
 */
function fundamentalPitch(samples: Float32Array, expectedHz: number): number {
  const start = Math.floor(SAMPLE_RATE * .05), window = 16384;
  let bestHz = 0, best = -Infinity;
  for (let cents = -40; cents <= 40; cents++) {
    const hz = expectedHz * Math.pow(2, cents / 1200), w = 2 * Math.PI * hz / SAMPLE_RATE;
    let re = 0, im = 0;
    for (let i = 0; i < window; i++) { re += samples[start + i] * Math.cos(w * i); im += samples[start + i] * Math.sin(w * i); }
    if (re * re + im * im > best) { best = re * re + im * im; bestHz = hz; }
  }
  return bestHz;
}

/** How strongly a tone contains one exact frequency, measured over its first half second. */
function strengthAt(samples: Float32Array, hz: number): number {
  const w = 2 * Math.PI * hz / SAMPLE_RATE, length = SAMPLE_RATE / 2;
  let re = 0, im = 0;
  for (let i = 0; i < length; i++) { re += samples[i] * Math.cos(w * i); im += samples[i] * Math.sin(w * i); }
  return Math.hypot(re, im);
}

const centsApart = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b));

describe('pluckedString (guitar)', () => {
  it.each([82.41, 220, 440, 987.77])('plays in tune at %d Hz', (hz) => {
    expect(centsApart(measuredPitch(pluckedString(hz, SAMPLE_RATE), hz), hz)).toBeLessThan(5);
  });

  it('rings and then dies away like a plucked string', () => {
    const tone = pluckedString(220, SAMPLE_RATE);
    expect(loudness(tone, 0, .2)).toBeGreaterThan(loudness(tone, 2, 2.2) * 3);
    expect(loudness(tone, 2, 2.2)).toBeGreaterThan(0);
  });

  it('stays within range and ends in silence, so it cannot click or clip', () => {
    const tone = pluckedString(440, SAMPLE_RATE);
    expect(peakLevel(tone)).toBeLessThanOrEqual(1);
    expect(tone[tone.length - 1]).toBe(0);
  });

  it('renders the same pluck every time for a given note', () => {
    expect(pluckedString(330, SAMPLE_RATE, .5)).toEqual(pluckedString(330, SAMPLE_RATE, .5));
  });
});

describe('pianoTone', () => {
  it.each([65.41, 261.63, 1046.5])('plays in tune at %d Hz', (hz) => {
    expect(centsApart(fundamentalPitch(pianoTone(hz, SAMPLE_RATE), hz), hz)).toBeLessThan(3);
  });

  it('is loudest at the strike and decays from there', () => {
    const tone = pianoTone(261.63, SAMPLE_RATE);
    expect(loudness(tone, 0, .1)).toBeGreaterThan(loudness(tone, 3, 3.1) * 2);
  });

  it('keeps sounding while the key is held instead of dying away like a pluck', () => {
    const tone = pianoTone(261.63, SAMPLE_RATE);
    expect(loudness(tone, 1, 1.1)).toBeGreaterThan(loudness(tone, 0, .1) * .4);
  });

  it('has a fundamental stronger than any overtone, so it sounds full rather than thin', () => {
    const hz = 261.63, tone = pianoTone(hz, SAMPLE_RATE);
    const fundamental = strengthAt(tone, hz);
    for (let n = 2; n <= 6; n++) expect(strengthAt(tone, hz * n * Math.sqrt(1 + .0004 * n * n))).toBeLessThan(fundamental);
  });

  it('lets low notes ring longer than high notes', () => {
    expect(pianoRingTime(55)).toBeGreaterThan(pianoRingTime(880));
    expect(pianoTone(55, SAMPLE_RATE).length).toBeGreaterThan(pianoTone(1760, SAMPLE_RATE).length);
  });

  it('stays within range and ends in silence', () => {
    const tone = pianoTone(110, SAMPLE_RATE);
    expect(peakLevel(tone)).toBeLessThanOrEqual(1);
    expect(tone[tone.length - 1]).toBe(0);
  });
});
