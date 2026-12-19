// Reading sheet music from other programs: Standard MIDI files (.mid) and MusicXML
// (.musicxml, .xml, and MuseScore's compressed .mxl). Each file becomes an ImportedPiece,
// its notes in sixteenth-note steps, and importedScore() turns a range of its bars into a
// score for the Sheet music tab. Kept free of the app's DOM and audio so it can be unit tested.

import { METERS } from './theory';
import type { MeterName } from './theory';
import { MAX_SCORE_BARS, SCORE_BPM, drumHitLengths, uniquePartName } from './score';
import type { Score, ScoreNote } from './score';

export interface ImportedPart {
  name: string;
  /** One of the app's instruments (a PRESETS name), picked to match the file's instrument. */
  instrument: string;
  drums: boolean;
  /** Pitched parts: MIDI note numbers. Drum parts: General MIDI drum numbers, not yet matched to the app's kit. */
  notes: ScoreNote[];
}

export interface ImportedPiece {
  title: string | null;
  /** Quarter notes per minute, if the file says. */
  bpm: number | null;
  /** The time signature as written, e.g. 2 and 4 for 2/4. */
  beats: number;
  beatType: number;
  /** Sharps (positive) or flats (negative). */
  keySignature: number;
  /** How long an opening pickup bar is, in steps (0 if the piece starts on a full bar). */
  pickupSteps: number;
  parts: ImportedPart[];
}

/** Files bigger than this aren't sheet music (an uncompressed MusicXML symphony is a few MB). */
export const MAX_MUSIC_FILE_BYTES = 20_000_000;

const MUSIC_EXTENSIONS = ['.mid', '.midi', '.musicxml', '.xml', '.mxl'];
export const isMusicFileName = (name: string) => MUSIC_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext));

/** Reads a MIDI or MusicXML file. Throws an Error whose message says in plain words what's wrong. */
export async function readMusicFile(bytes: Uint8Array): Promise<ImportedPiece> {
  const magic = String.fromCharCode(...bytes.subarray(0, 4));
  if (magic === 'MThd') return parseMidi(bytes);
  if (magic.startsWith('PK')) return parseMusicXml(await musicXmlFromMxl(bytes));
  const text = new TextDecoder().decode(bytes);
  if (/<score-(partwise|timewise)[\s>]/.test(text)) return parseMusicXml(text);
  throw new Error('it isn’t a MIDI or MusicXML file');
}

/* ---------- instruments ---------- */

/** The app's instrument closest to each group of eight General MIDI programs (0 = Acoustic Grand Piano). */
export function instrumentForProgram(program: number): string {
  const p = Math.max(0, Math.min(127, Math.round(program)));
  if (p <= 3) return 'Piano';
  if (p <= 5) return 'Electric Piano';
  if (p <= 7) return 'Clavinet';
  if (p === 11) return 'Vibraphone';
  if (p === 12 || p === 13 || p === 15) return 'Marimba';
  if (p <= 15) return 'FM Bell';
  if (p <= 23) return 'Organ';
  if (p <= 25) return 'Acoustic Guitar';
  if (p <= 31) return 'Electric Guitar';
  if (p <= 37) return 'Fingered Bass';
  if (p <= 39) return 'Sub Bass';
  if (p <= 41) return 'Violin';
  if (p <= 43) return 'Cello';
  if (p <= 51) return 'String Ensemble';
  if (p <= 55) return 'Warm Pad';
  if (p === 57 || p === 58) return 'Trombone';
  if (p <= 63) return 'Trumpet';
  if (p <= 79) return 'Flute';
  if (p === 80) return 'Chip';
  if (p <= 87) return 'Glass Lead';
  if (p <= 103) return 'Warm Pad';
  if (p <= 107) return 'Acoustic Guitar';
  if (p === 108) return 'Marimba';
  if (p <= 111) return 'Flute';
  if (p <= 119) return 'Marimba';
  return 'Glass Lead';
}

/** The app's instrument for a part named in a MusicXML file, when it gives no MIDI program. */
export function instrumentForName(name: string): string {
  const n = name.toLowerCase();
  const rules: [RegExp, string][] = [
    [/harpsichord|clavi/, 'Clavinet'], [/organ/, 'Organ'], [/electric piano|e\. ?piano|rhodes/, 'Electric Piano'], [/piano|keyboard/, 'Piano'],
    [/electric guitar|e\. ?guitar/, 'Electric Guitar'], [/guitar|banjo|ukulele|mandolin|harp/, 'Acoustic Guitar'],
    [/cello|contrabass|double bass/, 'Cello'], [/bass/, 'Fingered Bass'], [/violin|viola|fiddle/, 'Violin'], [/string/, 'String Ensemble'],
    [/trombone|tuba|euphonium/, 'Trombone'], [/trumpet|cornet|horn|brass/, 'Trumpet'],
    [/marimba|xylophone/, 'Marimba'], [/vibra/, 'Vibraphone'], [/bell|celesta|glock/, 'FM Bell'],
  ];
  return rules.find(([pattern]) => pattern.test(n))?.[1] ?? (/flute|piccolo|recorder|clarinet|oboe|bassoon|sax|voice|vocal|soprano|alto|tenor|baritone|choir|melody/.test(n) ? 'Flute' : 'Piano');
}

const isKeys = (instrument: string) => instrument === 'Piano' || instrument === 'Electric Piano';

/** General MIDI drum numbers matched to the app's kit: kick, snare, clap, hats, shaker. Cymbals become hats; toms and the rest are left out. */
const DRUM_MATCH: Record<number, number> = { 35: 36, 36: 36, 37: 38, 38: 38, 40: 38, 39: 39, 42: 42, 44: 42, 51: 42, 53: 42, 59: 42, 46: 46, 49: 46, 52: 46, 55: 46, 57: 46, 69: 70, 70: 70, 82: 70 };
export const kitDrum = (gm: number): number | undefined => DRUM_MATCH[gm];

/* ---------- MIDI ---------- */

/** Reads a Standard MIDI file: each track and channel with notes becomes a part. */
export function parseMidi(bytes: Uint8Array): ImportedPiece {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fail = (): never => { throw new Error('the MIDI file is damaged or cut short'); };
  if (bytes.length < 14) fail();
  const headerLength = view.getUint32(4);
  const trackCount = view.getUint16(10), division = view.getUint16(12);
  if (division & 0x8000) throw new Error('it counts time in video frames (SMPTE), which isn’t supported');
  const stepsPerTick = 4 / division;

  let bpm: number | null = null, beats = 4, beatType = 4, keySig: number | null = null, title: string | null = null;
  const groups = new Map<string, { track: number; channel: number; trackName: string | null; program: number | null; notes: ScoreNote[] }>();
  let at = 8 + headerLength;
  for (let track = 0; track < trackCount; track++) {
    if (at + 8 > bytes.length || String.fromCharCode(...bytes.subarray(at, at + 4)) !== 'MTrk') fail();
    const end = at + 8 + view.getUint32(at + 4);
    if (end > bytes.length) fail();
    let i = at + 8, tick = 0, status = 0, trackName: string | null = null;
    const programs = new Map<number, number>();
    const open = new Map<string, number[]>();
    const groupFor = (channel: number) => {
      const key = `${track}:${channel}`;
      if (!groups.has(key)) groups.set(key, { track, channel, trackName: null, program: null, notes: [] });
      return groups.get(key)!;
    };
    const readLength = () => {
      let value = 0, byte: number;
      do { if (i >= end) fail(); byte = bytes[i++]; value = (value << 7) | (byte & 0x7f); } while (byte & 0x80);
      return value;
    };
    const noteOff = (channel: number, pitch: number) => {
      const starts = open.get(`${channel}:${pitch}`);
      const start = starts?.shift();
      if (start === undefined) return;
      const group = groupFor(channel);
      group.program ??= programs.get(channel) ?? null;
      group.notes.push({ midi: pitch, pos: start * stepsPerTick, len: (tick - start) * stepsPerTick });
    };
    while (i < end) {
      tick += readLength();
      if (bytes[i] & 0x80) status = bytes[i++];
      else if (!status) fail();
      if (status === 0xff) {
        const type = bytes[i++], length = readLength(), data = bytes.subarray(i, i + length);
        i += length;
        if (type === 0x03 && !trackName) trackName = new TextDecoder().decode(data).replace(/\0/g, '').trim() || null;
        else if (type === 0x51 && bpm === null && length >= 3) bpm = 60_000_000 / ((data[0] << 16) | (data[1] << 8) | data[2]);
        else if (type === 0x58 && length >= 2 && tick === 0) { beats = data[0]; beatType = 2 ** data[1]; }
        else if (type === 0x59 && keySig === null && length >= 1) keySig = (data[0] << 24) >> 24;
        else if (type === 0x2f) break;
        status = 0;
      } else if (status === 0xf0 || status === 0xf7) {
        i += readLength(); status = 0;
      } else {
        const kind = status & 0xf0, channel = status & 0x0f;
        const a = bytes[i++], b = kind === 0xc0 || kind === 0xd0 ? 0 : bytes[i++];
        if (kind === 0x90 && b > 0) {
          const key = `${channel}:${a}`;
          open.set(key, [...(open.get(key) ?? []), tick]);
        } else if (kind === 0x80 || kind === 0x90) noteOff(channel, a);
        else if (kind === 0xc0) programs.set(channel, a);
      }
    }
    // Notes never let go of end with the track.
    [...open.entries()].forEach(([key, starts]) => starts.forEach(() => { const [channel, pitch] = key.split(':').map(Number); noteOff(channel, pitch); }));
    [...groups.values()].filter((g) => g.track === track).forEach((g) => { g.trackName = trackName; });
    if (track === 0 && trackName && ![...groups.values()].some((g) => g.track === 0)) title = trackName;
    at = end;
  }

  const found = [...groups.values()].filter((g) => g.notes.length);
  const parts = found.map((g): ImportedPart => {
    const drums = g.channel === 9, instrument = drums ? 'Drums' : instrumentForProgram(g.program ?? 0);
    const sameTrack = found.filter((other) => other.track === g.track).length > 1;
    const name = drums ? (g.trackName ?? 'Drums') : g.trackName && !sameTrack ? g.trackName : g.trackName ? `${g.trackName} (${instrument})` : instrument;
    return { name, instrument, drums, notes: g.notes.map(roundNote) };
  });
  return { title, bpm, beats, beatType, keySignature: clampKey(keySig ?? 0), pickupSteps: 0, parts: splitPianoHands(parts) };
}

const roundNote = (n: ScoreNote): ScoreNote => ({ midi: n.midi, pos: Math.round(n.pos), len: Math.max(1, Math.round(n.pos + n.len) - Math.round(n.pos)) });
const clampKey = (fifths: number) => Math.max(-7, Math.min(7, Math.round(fifths)));

/**
 * A piano played on one track holds both hands, which reads badly on one staff. When it's the
 * piece's only piano part and has plenty of notes on both sides of middle C, split it there.
 */
export function splitPianoHands(parts: ImportedPart[]): ImportedPart[] {
  const keys = parts.filter((p) => !p.drums && isKeys(p.instrument));
  if (keys.length !== 1) return parts;
  const piano = keys[0], high = piano.notes.filter((n) => n.midi >= 60), low = piano.notes.filter((n) => n.midi < 60);
  if (Math.min(high.length, low.length) < piano.notes.length * 0.15) return parts;
  return parts.flatMap((p) => p !== piano ? [p] : [{ ...p, name: `${p.name} (right hand)`, notes: high }, { ...p, name: `${p.name} (left hand)`, notes: low }]);
}

/* ---------- MusicXML ---------- */

const STEP_PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Reads a MusicXML document (score-partwise, the kind every notation program writes). A part with two staves (piano) becomes two parts. */
export function parseMusicXml(xml: string): ImportedPiece {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('the MusicXML is damaged');
  const root = doc.documentElement;
  if (root.tagName === 'score-timewise') throw new Error('it’s timewise MusicXML; export it from your notation program as ordinary (partwise) MusicXML');
  if (root.tagName !== 'score-partwise') throw new Error('it isn’t a MusicXML score');
  const child = (el: Element | null | undefined, tag: string) => el ? [...el.children].find((c) => c.tagName === tag) ?? null : null;
  const text = (el: Element | null | undefined, tag: string) => child(el, tag)?.textContent?.trim() ?? null;
  const num = (el: Element | null | undefined, tag: string) => { const t = text(el, tag); return t === null || t === '' || Number.isNaN(+t) ? null : +t; };

  const title = text(child(root, 'work'), 'work-title') ?? text(root, 'movement-title');
  const partInfo = new Map<string, { name: string; program: number | null; drums: boolean; unpitched: Map<string, number> }>();
  [...(child(root, 'part-list')?.children ?? [])].filter((c) => c.tagName === 'score-part').forEach((sp) => {
    const midiInstruments = [...sp.children].filter((c) => c.tagName === 'midi-instrument');
    const unpitched = new Map<string, number>();
    midiInstruments.forEach((mi) => { const u = num(mi, 'midi-unpitched'); if (u !== null) unpitched.set(mi.getAttribute('id') ?? '', u - 1); });
    const program = midiInstruments.map((mi) => num(mi, 'midi-program')).find((p) => p !== null);
    partInfo.set(sp.getAttribute('id') ?? '', {
      name: text(sp, 'part-name') || text(sp, 'part-abbreviation') || 'Part',
      program: program == null ? null : program - 1,
      drums: midiInstruments.some((mi) => num(mi, 'midi-channel') === 10) || unpitched.size > 0,
      unpitched,
    });
  });

  let bpm: number | null = null, beats: number | null = null, beatType = 4, keySig: number | null = null, pickupSteps = 0;
  const parts: ImportedPart[] = [];
  [...root.children].filter((c) => c.tagName === 'part').forEach((partEl, partIndex) => {
    const info = partInfo.get(partEl.getAttribute('id') ?? '') ?? { name: `Part ${partIndex + 1}`, program: null, drums: false, unpitched: new Map() };
    const instrument = info.drums ? 'Drums' : info.program !== null ? instrumentForProgram(info.program) : instrumentForName(info.name);
    const staves = new Map<number, ScoreNote[]>();
    const tied = new Map<string, ScoreNote>();
    let divisions = 1, measureStart = 0, staffCount = 1;
    [...partEl.children].filter((c) => c.tagName === 'measure').forEach((measure, measureIndex) => {
      let cursor = 0, longest = 0, lastStart = 0;
      const toSteps = (d: number) => (d / divisions) * 4;
      for (const el of measure.children) {
        if (el.tagName === 'attributes') {
          divisions = num(el, 'divisions') ?? divisions;
          staffCount = num(el, 'staves') ?? staffCount;
          if (partIndex === 0 && keySig === null) { const f = num(child(el, 'key'), 'fifths'); if (f !== null) keySig = f; }
          const time = child(el, 'time');
          if (partIndex === 0 && beats === null && time) { beats = num(time, 'beats') ?? 4; beatType = num(time, 'beat-type') ?? 4; }
        } else if (el.tagName === 'backup') cursor -= toSteps(num(el, 'duration') ?? 0);
        else if (el.tagName === 'forward') cursor += toSteps(num(el, 'duration') ?? 0);
        else if (el.tagName === 'direction' || el.tagName === 'sound') {
          const sound = el.tagName === 'sound' ? el : child(el, 'sound');
          const tempo = sound?.getAttribute('tempo');
          if (bpm === null && tempo && +tempo > 0) bpm = +tempo;
        } else if (el.tagName === 'note') {
          if (child(el, 'grace')) continue;
          const duration = toSteps(num(el, 'duration') ?? 0);
          const start = child(el, 'chord') ? lastStart : cursor;
          if (!child(el, 'chord')) { lastStart = cursor; cursor += duration; }
          longest = Math.max(longest, cursor);
          if (child(el, 'rest') || child(el, 'cue')) continue;
          const pitch = child(el, 'pitch'), unpitched = child(el, 'unpitched');
          let midi: number | null = null;
          if (pitch) midi = ((num(pitch, 'octave') ?? 4) + 1) * 12 + (STEP_PITCH[text(pitch, 'step') ?? 'C'] ?? 0) + Math.round(num(pitch, 'alter') ?? 0);
          else if (unpitched) midi = info.unpitched.get(child(el, 'instrument')?.getAttribute('id') ?? '') ?? null;
          if (midi === null) continue;
          const staff = info.drums ? 1 : num(el, 'staff') ?? 1;
          const ties = [...el.children].filter((c) => c.tagName === 'tie').map((t) => t.getAttribute('type'));
          const key = `${staff}:${midi}`, pos = measureStart + start;
          const held = tied.get(key);
          let note: ScoreNote;
          if (ties.includes('stop') && held && Math.abs(held.pos + held.len - pos) < 0.5) { held.len += duration; note = held; }
          else {
            note = { midi, pos, len: duration };
            staves.set(staff, [...(staves.get(staff) ?? []), note]);
          }
          if (ties.includes('start')) tied.set(key, note); else tied.delete(key);
        }
      }
      longest = Math.max(longest, cursor);
      // A short first bar (marked implicit, or just shorter than the time signature) is a pickup.
      const fullBar = (beats ?? 4) * (16 / beatType);
      if (measureIndex === 0 && partIndex === 0 && longest > 0 && longest < fullBar - 0.5) pickupSteps = Math.round(longest);
      measureStart += longest > 0 ? longest : fullBar;
    });
    const staffNumbers = [...staves.keys()].sort((a, b) => a - b);
    const handNames = staffCount === 2 && isKeys(instrument) ? ['right hand', 'left hand'] : null;
    staffNumbers.forEach((staff) => parts.push({
      name: staffNumbers.length > 1 || staffCount > 1 ? `${info.name} (${handNames?.[staff - 1] ?? `staff ${staff}`})` : info.name,
      instrument, drums: info.drums, notes: staves.get(staff)!.map(roundNote),
    }));
  });
  return { title, bpm, beats: beats ?? 4, beatType, keySignature: clampKey(keySig ?? 0), pickupSteps, parts };
}

/* ---------- .mxl (zipped MusicXML) ---------- */

/** Unzips a compressed MusicXML (.mxl) file and returns the score inside it. */
export async function musicXmlFromMxl(bytes: Uint8Array): Promise<string> {
  const entries = readZip(bytes);
  const read = async (name: string) => new TextDecoder().decode(await unzipEntry(bytes, entries.get(name)!));
  let path: string | undefined;
  if (entries.has('META-INF/container.xml')) path = (await read('META-INF/container.xml')).match(/full-path="([^"]+)"/)?.[1];
  path ??= [...entries.keys()].find((n) => !n.startsWith('META-INF/') && /\.(musicxml|xml)$/i.test(n));
  if (!path || !entries.has(path)) throw new Error('the .mxl file has no score inside');
  return read(path);
}

interface ZipEntry { method: number; compressedSize: number; localHeader: number }

/** The files listed in a zip's central directory, by name. */
function readZip(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('the .mxl file is damaged');
  const entries = new Map<string, ZipEntry>();
  let at = view.getUint32(eocd + 16, true);
  for (let n = view.getUint16(eocd + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('the .mxl file is damaged');
    const nameLength = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), comment = view.getUint16(at + 32, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    entries.set(name, { method: view.getUint16(at + 10, true), compressedSize: view.getUint32(at + 20, true), localHeader: view.getUint32(at + 42, true) });
    at += 46 + nameLength + extra + comment;
  }
  return entries;
}

async function unzipEntry(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = entry.localHeader + 30 + view.getUint16(entry.localHeader + 26, true) + view.getUint16(entry.localHeader + 28, true);
  const data = bytes.slice(start, start + entry.compressedSize);
  if (entry.method === 0) return data;
  if (entry.method !== 8) throw new Error('the .mxl file uses a kind of compression that isn’t supported');
  const stream = new Response(data).body!.pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/* ---------- into a score ---------- */

/** The app's time signature for the piece's, and whether it's the same one (2/2 counts as 4/4: same bar length and feel). */
export function pieceMeter(piece: Pick<ImportedPiece, 'beats' | 'beatType'>): { meter: MeterName; exact: boolean } {
  const written = `${piece.beats}/${piece.beatType}`;
  if (written in METERS) return { meter: written as MeterName, exact: true };
  return { meter: '4/4', exact: written === '2/2' };
}

/** Steps of silence put before the first note so a pickup ends where bar 2 begins. */
const leadIn = (piece: ImportedPiece, barSteps: number) => (piece.pickupSteps > 0 && piece.pickupSteps < barSteps ? barSteps - piece.pickupSteps : 0);

/** How many bars the piece fills in the app's time signature, counting a pickup as a bar. */
export function pieceBars(piece: ImportedPiece): number {
  const barSteps = METERS[pieceMeter(piece).meter].steps, offset = leadIn(piece, barSteps);
  const end = Math.max(0, ...piece.parts.flatMap((p) => p.notes.map((n) => n.pos + n.len)));
  return Math.max(1, Math.ceil((end + offset) / barSteps));
}

export interface ImportResult {
  score: Score<null>;
  /** Drum hits left out because the app's kit has nothing like them (toms, for example). */
  droppedDrumHits: number;
}

/**
 * Bars `firstBar` to `lastBar` (counted from 1, at most MAX_SCORE_BARS of them) as a score.
 * Notes that start before the range are left out and notes running past it are cut at its end.
 * Parts with no notes in the range are left out. Each part's `sound` is null, for the app to fill in.
 */
export function importedScore(piece: ImportedPiece, firstBar: number, lastBar: number): ImportResult {
  const { meter } = pieceMeter(piece), { steps: barSteps, groupSteps } = METERS[meter];
  const bars = Math.max(1, Math.min(MAX_SCORE_BARS, lastBar - firstBar + 1));
  const from = (firstBar - 1) * barSteps - leadIn(piece, barSteps), total = bars * barSteps;
  let droppedDrumHits = 0;
  const taken: string[] = [];
  const parts = piece.parts.flatMap((part) => {
    let notes = part.notes.filter((n) => n.pos >= from && n.pos < from + total).map((n) => ({ midi: n.midi, pos: n.pos - from, len: Math.min(n.len, from + total - n.pos) }));
    if (part.drums) {
      const known = notes.flatMap((n) => { const midi = kitDrum(n.midi); return midi === undefined ? [] : [{ ...n, midi }]; });
      droppedDrumHits += notes.length - known.length;
      notes = drumHitLengths(known, groupSteps, total);
    }
    // One note per key and step: the longest, if the file doubled any.
    const kept = new Map<string, ScoreNote>();
    notes.forEach((n) => { const key = `${n.midi}:${n.pos}`; if ((kept.get(key)?.len ?? 0) < n.len) kept.set(key, n); });
    if (!kept.size) return [];
    const name = uniquePartName(part.name.slice(0, 40), taken);
    taken.push(name);
    return [{ name, instrument: part.instrument, sound: null, notes: [...kept.values()].sort((a, b) => a.pos - b.pos || a.midi - b.midi), ...(part.drums ? { drums: true } : {}) }];
  });
  const bpm = Math.round(Math.min(SCORE_BPM.max, Math.max(SCORE_BPM.min, piece.bpm ?? 100)));
  return { score: { bpm, meter, keySignature: piece.keySignature, bars, parts }, droppedDrumHits };
}
