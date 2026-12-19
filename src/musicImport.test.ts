// @vitest-environment jsdom
// jsdom supplies DOMParser, which reads the MusicXML.
import { describe, expect, it } from 'vitest';
import { importedScore, instrumentForName, instrumentForProgram, musicXmlFromMxl, parseMidi, parseMusicXml, pieceBars, pieceMeter, readMusicFile } from './musicImport';
import type { ImportedPiece } from './musicImport';
import { PRESETS } from './theory';

/* ---------- building small MIDI files ---------- */

const PPQ = 480; // ticks per quarter note, so a sixteenth is 120
const vlq = (n: number) => { const out = [n & 0x7f]; while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80); return out; };
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
/** A track from [ticks since the last event, ...event bytes] pairs, with its end-of-track added. */
const track = (events: [number, ...number[]][]) => {
  const body = [...events.flatMap(([delta, ...bytes]) => [...vlq(delta), ...bytes]), 0, 0xff, 0x2f, 0];
  return [0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body];
};
const midiFile = (...tracks: number[][]) =>
  new Uint8Array([0x4d, 0x54, 0x68, 0x64, ...u32(6), 0, 1, 0, tracks.length, PPQ >> 8, PPQ & 255, ...tracks.flat()]);
const nameEvent = (name: string): [number, ...number[]] => [0, 0xff, 0x03, name.length, ...[...name].map((c) => c.charCodeAt(0))];
/** Notes as [MIDI note, start sixteenth, length in sixteenths] on one channel. */
const noteEvents = (channel: number, notes: [number, number, number][]): [number, ...number[]][] => {
  const events = notes.flatMap(([midi, pos, len]) => [{ tick: pos * 120, bytes: [0x90 | channel, midi, 90] }, { tick: (pos + len) * 120, bytes: [0x80 | channel, midi, 0] }])
    .sort((a, b) => a.tick - b.tick);
  let last = 0;
  return events.map(({ tick, bytes }) => { const delta = tick - last; last = tick; return [delta, ...bytes]; });
};

describe('MIDI files', () => {
  it('reads tempo, time and key signature, and each track as a part', () => {
    const conductor = track([
      nameEvent('Minuet'),
      [0, 0xff, 0x51, 3, ...[500_000 >> 16, (500_000 >> 8) & 255, 500_000 & 255]], // 120 bpm
      [0, 0xff, 0x58, 4, 3, 2, 24, 8], // 3/4
      [0, 0xff, 0x59, 2, 0xff, 0], // one flat
    ]);
    const right = track([nameEvent('Right'), [0, 0xc0, 0], ...noteEvents(0, [[72, 0, 4], [74, 4, 2], [76, 6, 6]])]);
    const left = track([nameEvent('Left'), [0, 0xc1, 0], ...noteEvents(1, [[48, 0, 12]])]);
    const piece = parseMidi(midiFile(conductor, right, left));
    expect(piece).toMatchObject({ title: 'Minuet', bpm: 120, beats: 3, beatType: 4, keySignature: -1 });
    expect(piece.parts.map((p) => [p.name, p.instrument, p.drums])).toEqual([['Right', 'Piano', false], ['Left', 'Piano', false]]);
    expect(piece.parts[0].notes).toEqual([{ midi: 72, pos: 0, len: 4 }, { midi: 74, pos: 4, len: 2 }, { midi: 76, pos: 6, len: 6 }]);
    expect(piece.parts[1].notes).toEqual([{ midi: 48, pos: 0, len: 12 }]);
  });

  it('splits a one-track piano into right and left hands at middle C', () => {
    const notes: [number, number, number][] = [[72, 0, 4], [76, 4, 4], [79, 8, 4], [48, 0, 8], [55, 8, 8]];
    const piece = parseMidi(midiFile(track([nameEvent('Piano'), ...noteEvents(0, notes)])));
    expect(piece.parts.map((p) => [p.name, p.notes.map((n) => n.midi)])).toEqual([['Piano (right hand)', [72, 76, 79]], ['Piano (left hand)', [48, 55]]]);
  });

  it('understands running status and note-on with no velocity as a note-off', () => {
    // 0x90 once, then data bytes alone; the second pair ends the note.
    const piece = parseMidi(midiFile(track([[0, 0x90, 60, 100], [240, 60, 0], [0, 62, 100], [240, 62, 0]])));
    expect(piece.parts[0].notes).toEqual([{ midi: 60, pos: 0, len: 2 }, { midi: 62, pos: 2, len: 2 }]);
  });

  it('puts channel 10 on a drum staff, keeping the drums the kit has and counting the rest', () => {
    const piece = parseMidi(midiFile(track(noteEvents(9, [[36, 0, 1], [38, 4, 1], [42, 2, 1], [45, 6, 1]]))));
    expect(piece.parts[0]).toMatchObject({ name: 'Drums', drums: true });
    const { score, droppedDrumHits } = importedScore(piece, 1, 1);
    expect(score.parts[0].notes.map((n) => n.midi).sort()).toEqual([36, 38, 42]);
    expect(droppedDrumHits).toBe(1); // the tom
  });

  it('says what’s wrong with a damaged or foreign file', async () => {
    const whole = midiFile(track(noteEvents(0, [[60, 0, 4]])));
    expect(() => parseMidi(whole.slice(0, 26))).toThrow('damaged or cut short');
    await expect(readMusicFile(new TextEncoder().encode('just some text'))).rejects.toThrow('isn’t a MIDI or MusicXML file');
  });
});

/* ---------- MusicXML ---------- */

/** A two-staff piano in 3/4, F major, 90 bpm: a one-beat pickup, then a bar with a tie across the bar line. */
const PIANO_XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Little Waltz</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name>
    <midi-instrument id="P1-I1"><midi-channel>1</midi-channel><midi-program>1</midi-program></midi-instrument></score-part></part-list>
  <part id="P1">
    <measure number="0" implicit="yes">
      <attributes><divisions>2</divisions><key><fifths>-1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
      <direction><sound tempo="90"/></direction>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><staff>1</staff></note>
      <backup><duration>2</duration></backup>
      <note><rest/><duration>2</duration><staff>2</staff></note>
    </measure>
    <measure number="1">
      <note><pitch><step>F</step><octave>5</octave></pitch><duration>2</duration><staff>1</staff></note>
      <note><chord/><pitch><step>A</step><octave>5</octave></pitch><duration>2</duration><staff>1</staff></note>
      <note><pitch><step>B</step><alter>-1</alter><octave>5</octave></pitch><duration>1</duration><staff>1</staff></note>
      <note><grace/><pitch><step>D</step><octave>6</octave></pitch><staff>1</staff></note>
      <note><pitch><step>C</step><octave>6</octave></pitch><duration>3</duration><tie type="start"/><staff>1</staff></note>
      <backup><duration>6</duration></backup>
      <note><pitch><step>F</step><octave>3</octave></pitch><duration>6</duration><staff>2</staff></note>
    </measure>
    <measure number="2">
      <note><pitch><step>C</step><octave>6</octave></pitch><duration>2</duration><tie type="stop"/><staff>1</staff></note>
      <note><rest/><duration>4</duration><staff>1</staff></note>
      <backup><duration>6</duration></backup>
      <note><rest/><duration>6</duration><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`;

describe('MusicXML files', () => {
  it('reads a piano’s two staves as right and left hands, with chords, ties, accidentals and a pickup', () => {
    const piece = parseMusicXml(PIANO_XML);
    expect(piece).toMatchObject({ title: 'Little Waltz', bpm: 90, beats: 3, beatType: 4, keySignature: -1, pickupSteps: 4 });
    const [right, left] = piece.parts;
    expect([right.name, left.name, right.instrument]).toEqual(['Piano (right hand)', 'Piano (left hand)', 'Piano']);
    // Pickup C5 at 0; bar 1 starts at step 4: F5+A5, B♭5, then C6 tied over the bar line (6 + 4 steps). The grace note is skipped.
    expect(right.notes).toEqual([
      { midi: 72, pos: 0, len: 4 }, { midi: 77, pos: 4, len: 4 }, { midi: 81, pos: 4, len: 4 },
      { midi: 82, pos: 8, len: 2 }, { midi: 84, pos: 10, len: 10 },
    ]);
    expect(left.notes).toEqual([{ midi: 53, pos: 4, len: 12 }]);
  });

  it('lines the pickup up so bar 2 starts on the first full bar', () => {
    const { score } = importedScore(parseMusicXml(PIANO_XML), 1, 3);
    expect(score).toMatchObject({ bpm: 90, meter: '3/4', keySignature: -1, bars: 3 });
    // A 3/4 bar is 12 steps, so the one-beat pickup starts 8 steps in.
    expect(score.parts[0].notes[0]).toEqual({ midi: 72, pos: 8, len: 4 });
    expect(score.parts[1].notes[0]).toEqual({ midi: 53, pos: 12, len: 12 });
  });

  it('opens a compressed .mxl file', async () => {
    const zipped = await zip({ 'META-INF/container.xml': '<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>', 'score.xml': PIANO_XML });
    expect(await musicXmlFromMxl(zipped)).toBe(PIANO_XML);
    expect((await readMusicFile(zipped)).title).toBe('Little Waltz');
  });

  it('turns away a file that isn’t a score', () => {
    expect(() => parseMusicXml('<html><body/></html>')).toThrow('isn’t a MusicXML score');
    expect(() => parseMusicXml('<score-partwise><part')).toThrow('damaged');
  });
});

/** A zip of text files, deflated the way MuseScore writes .mxl. */
async function zip(files: Record<string, string>): Promise<Uint8Array> {
  const u16 = (n: number) => [n & 255, n >> 8], le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  const local: number[] = [], central: number[] = [];
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = [...new TextEncoder().encode(name)];
    const stream = new Response(content).body!.pipeThrough(new CompressionStream('deflate-raw'));
    const data = [...new Uint8Array(await new Response(stream).arrayBuffer())];
    const size = new TextEncoder().encode(content).length, offset = local.length;
    // The reader doesn't check CRCs, so they're left as 0.
    local.push(...le32(0x04034b50), ...u16(20), ...u16(0), ...u16(8), ...u16(0), ...u16(0), ...le32(0), ...le32(data.length), ...le32(size), ...u16(nameBytes.length), ...u16(0), ...nameBytes, ...data);
    central.push(...le32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(8), ...u16(0), ...u16(0), ...le32(0), ...le32(data.length), ...le32(size),
      ...u16(nameBytes.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...le32(0), ...le32(offset), ...nameBytes);
  }
  const count = Object.keys(files).length;
  return new Uint8Array([...local, ...central, ...le32(0x06054b50), ...u16(0), ...u16(0), ...u16(count), ...u16(count), ...le32(central.length), ...le32(local.length), ...u16(0)]);
}

/* ---------- into a score ---------- */

describe('importing a range of bars', () => {
  const long: ImportedPiece = {
    title: null, bpm: 300, beats: 4, beatType: 4, keySignature: 0, pickupSteps: 0,
    // A note at the start of each of 80 bars, plus one held from bar 48 into bar 49.
    parts: [{ name: 'Melody', instrument: 'Flute', drums: false, notes: [...Array.from({ length: 80 }, (_, bar) => ({ midi: 60 + (bar % 12), pos: bar * 16, len: 4 })), { midi: 50, pos: 47 * 16 + 8, len: 16 }] }],
  };

  it('counts the bars a piece fills', () => expect(pieceBars(long)).toBe(80));

  it('keeps only the chosen bars, cuts notes at the end, and keeps the tempo in range', () => {
    const { score } = importedScore(long, 17, 48);
    expect(score.bars).toBe(32);
    expect(score.bpm).toBe(240);
    const notes = score.parts[0].notes;
    expect(notes[0]).toEqual({ midi: 60 + 16 % 12, pos: 0, len: 4 });
    expect(notes.filter((n) => n.midi !== 50)).toHaveLength(32);
    expect(notes.find((n) => n.midi === 50)).toEqual({ midi: 50, pos: 31 * 16 + 8, len: 8 });
  });

  it('leaves out parts with nothing in the chosen bars', () => {
    const piece: ImportedPiece = { ...long, parts: [...long.parts, { name: 'Intro', instrument: 'Piano', drums: false, notes: [{ midi: 60, pos: 0, len: 4 }] }] };
    expect(importedScore(piece, 2, 3).score.parts.map((p) => p.name)).toEqual(['Melody']);
  });
});

describe('time signatures and instruments', () => {
  it('uses the file’s time signature when the app has it, and 4/4 otherwise', () => {
    expect(pieceMeter({ beats: 6, beatType: 8 })).toEqual({ meter: '6/8', exact: true });
    expect(pieceMeter({ beats: 2, beatType: 2 })).toEqual({ meter: '4/4', exact: true });
    expect(pieceMeter({ beats: 12, beatType: 8 })).toEqual({ meter: '4/4', exact: false });
  });

  it('only ever picks instruments the app has', () => {
    for (let program = 0; program < 128; program++) expect(PRESETS).toHaveProperty([instrumentForProgram(program)]);
    ['Piano', 'Violin', 'Alto Sax', 'Tuba', 'Soprano', 'Electric Guitar', 'Kazoo'].forEach((name) => expect(PRESETS).toHaveProperty([instrumentForName(name)]));
    expect([instrumentForProgram(0), instrumentForProgram(40), instrumentForProgram(73)]).toEqual(['Piano', 'Violin', 'Flute']);
  });
});
