import { describe, expect, it } from 'vitest';
import { encodeWav } from './wav';

const read = (buffer: ArrayBuffer, offset: number, length: number) => String.fromCharCode(...new Uint8Array(buffer, offset, length));

describe('encodeWav', () => {
  it('writes a header that audio players can read', () => {
    const wav = encodeWav([new Float32Array(10), new Float32Array(10)], 48000), view = new DataView(wav);
    expect(read(wav, 0, 4)).toBe('RIFF');
    expect(read(wav, 8, 4)).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(48000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(10 * 2 * 2);
    expect(wav.byteLength).toBe(44 + 40);
  });

  it('interleaves left and right samples', () => {
    const view = new DataView(encodeWav([Float32Array.of(1, 0), Float32Array.of(-1, 0.5)], 44100));
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32768);
    expect(view.getInt16(48, true)).toBe(0);
    expect(view.getInt16(50, true)).toBe(16383);
  });

  it('clips samples that are too loud instead of wrapping around', () => {
    const view = new DataView(encodeWav([Float32Array.of(2, -3)], 44100));
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32768);
  });
});
