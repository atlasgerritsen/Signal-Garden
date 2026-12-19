// Which recorded note to play for each key, for the instruments that use real recordings.
// Each instrument is recorded at a handful of pitches; keys in between play the
// nearest recording, retuned up or down to land on the key.

const FILE_NOTE_NAMES = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];

export type RecordingName =
  | 'piano' | 'organ' | 'violin' | 'cello' | 'guitar-acoustic' | 'guitar-electric'
  | 'bass-electric' | 'flute' | 'trumpet' | 'trombone';

export interface RecordingSet {
  /** MIDI note numbers that have a recording, lowest first. */
  notes: number[];
  /** Gain that brings the recordings to a common loudness (measured: each set was recorded at a different level). */
  level: number;
}

/** File name of the recording for a MIDI note, e.g. 60 -> "C4.mp3", 66 -> "Fs4.mp3". */
export function recordingFile(midi: number): string {
  return FILE_NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1) + '.mp3';
}

/** MIDI note number for a recording's note name, e.g. "C4" -> 60, "Fs4" -> 66. */
export function noteFromName(name: string): number {
  const match = /^([A-G]s?)(-?\d)$/.exec(name);
  if (!match) throw new Error(`Not a note name: ${name}`);
  return FILE_NOTE_NAMES.indexOf(match[1]) + 12 * (Number(match[2]) + 1);
}

const notesNamed = (names: string) => names.split(' ').map(noteFromName).sort((a, b) => a - b);

// The Salamander Grand Piano samples every third semitone from A0 (21) to C8 (108).
const PIANO_NOTES: number[] = [];
for (let midi = 21; midi <= 108; midi += 3) PIANO_NOTES.push(midi);

export const RECORDINGS: Record<RecordingName, RecordingSet> = {
  'piano': { notes: PIANO_NOTES, level: 3 },
  'organ': { notes: notesNamed('C1 Ds1 Fs1 A1 C2 Ds2 Fs2 A2 C3 Ds3 Fs3 A3 C4 Ds4 Fs4 A4 C5 Ds5 Fs5 A5 C6'), level: 1.2 },
  'violin': { notes: notesNamed('G3 A3 C4 E4 G4 A4 C5 E5 G5 A5 C6 E6 G6 A6 C7'), level: 1.2 },
  'cello': { notes: notesNamed('C2 D2 Ds2 E2 F2 G2 Gs2 A2 As2 B2 C3 Cs3 D3 Ds3 E3 F3 Fs3 G3 Gs3 A3 As3 B3 C4 Cs4 D4 Ds4 E4 F4 Fs4 G4 Gs4 A4 B4 C5'), level: 1 },
  'guitar-acoustic': { notes: notesNamed('D2 Ds2 E2 F2 Fs2 G2 Gs2 A2 As2 B2 C3 Cs3 D3 Ds3 E3 F3 Fs3 G3 Gs3 A3 As3 B3 C4 Cs4 D4 Ds4 E4 F4 Fs4 G4 Gs4 A4 As4 B4 C5 Cs5 D5'), level: 1.1 },
  'guitar-electric': { notes: notesNamed('Cs2 E2 Fs2 A2 C3 Ds3 Fs3 A3 C4 Ds4 Fs4 A4 C5 Ds5 Fs5 A5 C6'), level: 1.5 },
  'bass-electric': { notes: notesNamed('Cs1 E1 G1 As1 Cs2 E2 G2 As2 Cs3 E3 G3 As3 Cs4 E4 G4 As4 Cs5'), level: .9 },
  'flute': { notes: notesNamed('C4 E4 A4 C5 E5 A5 C6 E6 A6 C7'), level: .7 },
  'trumpet': { notes: notesNamed('F3 A3 C4 Ds4 F4 G4 As4 D5 F5 A5 C6'), level: .9 },
  'trombone': { notes: notesNamed('As1 Cs2 Ds2 F2 Gs2 As2 C3 D3 Ds3 F3 Gs3 As3 C4 Cs4 D4 Ds4 F4'), level: 3 },
};

/** The recording to play for a key, and how far (in cents) to retune it to land on that key. */
export function nearestRecording(notes: number[], midi: number): { sample: number; detuneCents: number } {
  let sample = notes[0];
  for (const note of notes) if (Math.abs(note - midi) < Math.abs(sample - midi)) sample = note;
  return { sample, detuneCents: (midi - sample) * 100 };
}
