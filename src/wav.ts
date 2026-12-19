// Turns recorded audio into a .wav file: a 44-byte header followed by
// 16-bit samples, with the channels interleaved (left, right, left, right…).

/** Encodes equal-length channels of samples (−1 to 1) as a 16-bit PCM .wav file. Samples past ±1 are clipped. */
export function encodeWav(channels: Float32Array[], sampleRate: number): ArrayBuffer {
  const frames = channels[0]?.length ?? 0, channelCount = channels.length, bytesPerFrame = channelCount * 2;
  const buffer = new ArrayBuffer(44 + frames * bytesPerFrame), view = new DataView(buffer);
  const text = (offset: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + frames * bytesPerFrame, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * bytesPerFrame, true);
  view.setUint16(32, bytesPerFrame, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, frames * bytesPerFrame, true);
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (const channel of channels) {
      const s = Math.max(-1, Math.min(1, channel[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true); offset += 2;
    }
  }
  return buffer;
}
