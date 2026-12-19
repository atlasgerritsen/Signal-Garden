import { describe, it, expect } from 'vitest';
import { RECORDINGS, recordingFile, noteFromName, nearestRecording } from './recordings';
import type { RecordingName } from './recordings';
import { PRESETS } from './theory';

const PIANO_NOTES = RECORDINGS.piano.notes;
const SAMPLE_FILES = new Set(Object.keys(import.meta.glob('/public/samples/*/*.mp3')));

describe('recorded instruments', () => {
  it('covers the full 88-key piano range from A0 to C8 with 30 recordings', () => {
    expect(PIANO_NOTES).toHaveLength(30);
    expect(recordingFile(PIANO_NOTES[0])).toBe('A0.mp3');
    expect(recordingFile(PIANO_NOTES[PIANO_NOTES.length - 1])).toBe('C8.mp3');
  });

  it('names files the way the recording sets do, with "s" for sharp', () => {
    expect(recordingFile(60)).toBe('C4.mp3');
    expect(recordingFile(63)).toBe('Ds4.mp3');
    expect(recordingFile(66)).toBe('Fs4.mp3');
    expect(noteFromName('Fs4')).toBe(66);
    expect(noteFromName('As1')).toBe(34);
  });

  it.each(Object.keys(RECORDINGS) as RecordingName[])('has a file in public/samples for every %s note it lists', (name) => {
    RECORDINGS[name].notes.forEach((midi) => {
      const path = `/public/samples/${name}/${recordingFile(midi)}`;
      expect(SAMPLE_FILES.has(path), path).toBe(true);
    });
  });

  it('plays a recorded key exactly as recorded', () => {
    expect(nearestRecording(PIANO_NOTES, 60)).toEqual({ sample: 60, detuneCents: 0 });
  });

  it('retunes every piano key by at most one semitone', () => {
    for (let midi = 21; midi <= 108; midi++) {
      const { sample, detuneCents } = nearestRecording(PIANO_NOTES, midi);
      expect(sample + detuneCents / 100).toBe(midi);
      expect(Math.abs(detuneCents)).toBeLessThanOrEqual(100);
    }
  });

  it('retunes to the nearest recording when they are unevenly spaced', () => {
    const trumpet = RECORDINGS.trumpet.notes; // ... C4 (60), Ds4 (63), F4 (65) ...
    expect(nearestRecording(trumpet, 64)).toEqual({ sample: 63, detuneCents: 100 });
    expect(nearestRecording(trumpet, 61)).toEqual({ sample: 60, detuneCents: 100 });
  });

  it('still plays keys beyond an instrument\'s range, using the end recordings', () => {
    expect(nearestRecording(PIANO_NOTES, 12).sample).toBe(21);
    expect(nearestRecording(PIANO_NOTES, 115).sample).toBe(108);
  });

  it('gives the default keyboard of every recorded preset a recording within a fifth', () => {
    Object.entries(PRESETS).forEach(([name, preset]) => {
      if (!preset.recording) return;
      const notes = RECORDINGS[preset.recording].notes;
      // The on-screen keyboard starts at C4 and spans two octaves; the preset's octave shifts it.
      for (let key = 60; key <= 84; key++) {
        const { detuneCents } = nearestRecording(notes, key + 12 * preset.octave);
        expect(Math.abs(detuneCents), `${name} key ${key}`).toBeLessThanOrEqual(700);
      }
    });
  });
});
