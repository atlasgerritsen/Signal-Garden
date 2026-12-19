import { describe, expect, it } from 'vitest';
import { DEFAULT_SCORE_BARS, barsUsed, clearBars, copyBars, describeInterval, drumHitLengths, emptyScore, transposeBars, insertRest, pasteBars, repeatNotes, resizeScore, sendToScore, uniquePartName, wholeStepNotes } from './score';
import type { Score } from './score';

const note = (midi: number, pos: number, len = 2) => ({ midi, pos, len });
const loopScore = (): Score<string> => ({
  bpm: 90, meter: '4/4', keySignature: -2, bars: 2,
  parts: [{ name: 'Loop melody', instrument: 'Piano', sound: 'piano', notes: [note(60, 0), note(62, 16)] }],
});

describe('a new score', () => {
  it('starts with one empty layer and a 16-bar page of 4/4', () => {
    const score = emptyScore('sound', 'Piano', 100);
    expect(score.parts.map((p) => p.name)).toEqual(['Layer 1']);
    expect([score.bars, score.meter, score.parts[0].notes]).toEqual([16, '4/4', []]);
  });
});

describe('sending a loop to the score', () => {
  const existing = (): Score<string> => ({
    bpm: 120, meter: '4/4', keySignature: 0, bars: 4,
    parts: [{ name: 'Loop melody', instrument: 'Flute', sound: 'flute', notes: [note(72, 4)] }],
  });

  it('replace swaps in the loop, tempo and key included, on a full page of bars', () => {
    expect(sendToScore(existing(), loopScore(), 'replace')).toEqual({ ...loopScore(), bars: DEFAULT_SCORE_BARS });
  });

  it('add puts the loop on new staves from bar 1, keeping the score\'s tempo and key', () => {
    const score = sendToScore(existing(), loopScore(), 'add');
    expect(score.parts.map((p) => p.name)).toEqual(['Loop melody', 'Loop melody 2']);
    expect(score.parts[1].notes.map((n) => n.pos)).toEqual([0, 16]);
    expect([score.bpm, score.keySignature, score.bars]).toEqual([120, 0, 4]);
  });

  it('append continues after the last bar with notes, on the part with the same name', () => {
    const score = sendToScore(existing(), loopScore(), 'append');
    expect(score.bars).toBe(4); // bar 1 has notes, so the loop fills bars 2 and 3 of the 4
    expect(score.parts).toHaveLength(1);
    expect(score.parts[0].notes.map((n) => n.pos)).toEqual([4, 16, 32]);
  });

  it('append grows the score when the loop runs past the last bar', () => {
    const full = { ...existing(), parts: [{ ...existing().parts[0], notes: [note(72, 50)] }] };
    const score = sendToScore(full, loopScore(), 'append');
    expect(score.bars).toBe(6);
    expect(score.parts[0].notes.map((n) => n.pos)).toEqual([50, 64, 80]);
  });

  it('stops at the longest score allowed', () => {
    const long = { ...existing(), bars: 63, parts: [{ ...existing().parts[0], notes: [note(72, 62 * 16)] }] };
    const score = sendToScore(long, loopScore(), 'append');
    expect(score.bars).toBe(64);
    expect(score.parts[0].notes.map((n) => n.pos)).toEqual([992, 1008]);
  });

  it('counts the bars in use up to the last note', () => {
    expect(barsUsed({ ...existing(), parts: [] })).toBe(0);
    expect(barsUsed(existing())).toBe(1);
    expect(barsUsed(loopScore())).toBe(2);
  });
});

describe('inserting a rest', () => {
  it('moves the selected note and everything after it later', () => {
    const notes = [note(60, 0), note(62, 4), note(64, 8)];
    expect(insertRest(notes, 1, 2, 64).map((n) => n.pos)).toEqual([0, 6, 10]);
  });

  it('drops notes pushed past the end', () => {
    expect(insertRest([note(60, 0), note(62, 14)], 0, 4, 16).map((n) => n.pos)).toEqual([4]);
  });
});

describe('changing the number of bars', () => {
  it('drops notes in removed bars and shortens one held over the new end', () => {
    const score = { ...loopScore(), parts: [{ ...loopScore().parts[0], notes: [note(60, 12, 8), note(62, 20)] }] };
    const shorter = resizeScore(score, 1);
    expect(shorter.parts[0].notes).toEqual([note(60, 12, 4)]);
  });
});

describe('helpers', () => {
  it('repeats a one-bar melody to fill a four-bar layer', () => {
    expect(repeatNotes([note(60, 0), note(62, 8)], 16, 64).map((n) => n.pos)).toEqual([0, 8, 16, 24, 32, 40, 48, 56]);
  });

  it('rounds played notes to whole steps, snapped if asked', () => {
    expect(wholeStepNotes([{ midi: 60, pos: 1.6, len: .3 }], 0, 16)).toEqual([note(60, 2, 1)]);
    expect(wholeStepNotes([{ midi: 60, pos: 2.9, len: 3.6 }], 4, 16)).toEqual([note(60, 4, 4)]);
  });

  it('names parts without clashing', () => {
    expect(uniquePartName('Layer 1', ['Layer 1', 'Layer 1 2'])).toBe('Layer 1 3');
  });

  it('writes drum hits as lasting until the next hit, within the beat', () => {
    const hits = [note(42, 0, 1), note(36, 0, 1), note(42, 2, 1), note(42, 4, 1), note(38, 6, 1), note(36, 13, 1)];
    expect(drumHitLengths(hits, 4, 16).map((n) => n.len)).toEqual([2, 2, 2, 2, 2, 3]);
  });
});

describe('transposing selected bars', () => {
  const twoParts = (): Score<string> => ({
    bpm: 100, meter: '4/4', keySignature: 2, bars: 4,
    parts: [
      { name: 'Drums', instrument: 'Drums', sound: 'kit', drums: true, notes: [note(36, 0), note(38, 4)] },
      { name: 'Melody', instrument: 'Piano', sound: 'piano', notes: [note(62, 0), note(66, 12), note(69, 16), note(74, 40)] },
      { name: 'Flute', instrument: 'Flute', sound: 'flute', notes: [note(74, 2)] },
    ],
  });

  it('moves only the notes that start in the selected bars of the selected parts', () => {
    const result = transposeBars(twoParts(), { parts: [1], firstBar: 0, lastBar: 1 }, 4);
    if ('error' in result) throw new Error(result.error);
    expect(result.moved).toBe(3);
    expect(result.score.parts[1].notes.map((n) => n.midi)).toEqual([66, 70, 73, 74]); // bar 3's note stays
    expect(result.score.parts[2].notes[0].midi).toBe(74); // the Flute wasn't selected
    expect(result.score.keySignature).toBe(2); // the key stays; accidentals show the change
  });

  it('leaves drums where they are, even when selected', () => {
    const result = transposeBars(twoParts(), { parts: [0, 1], firstBar: 0, lastBar: 0 }, -2);
    if ('error' in result) throw new Error(result.error);
    expect(result.score.parts[0].notes.map((n) => n.midi)).toEqual([36, 38]);
    expect(result.moved).toBe(2);
  });

  it('refuses a move that would push a note off the piano, and says when there is nothing to move', () => {
    expect(transposeBars(twoParts(), { parts: [1], firstBar: 0, lastBar: 3 }, 36)).toEqual({ error: 'range', moved: 0 });
    expect(transposeBars(twoParts(), { parts: [0], firstBar: 0, lastBar: 3 }, 2)).toEqual({ error: 'nothing', moved: 0 });
    expect(transposeBars(twoParts(), { parts: [1], firstBar: 3, lastBar: 3 }, 2)).toEqual({ error: 'nothing', moved: 0 });
  });

  it('describes the move in words', () => {
    expect(describeInterval(4)).toBe('up a major 3rd');
    expect(describeInterval(-12)).toBe('down an octave');
    expect(describeInterval(19)).toBe('up an octave and a perfect 5th');
    expect(describeInterval(-24)).toBe('down 2 octaves');
  });
});

describe('clearing, copying and pasting selected bars', () => {
  // 4/4, so a bar is 16 steps. Bar 1 of the melody has two notes; bar 2 has one held past the bar line.
  const piece = (): Score<string> => ({
    bpm: 100, meter: '4/4', keySignature: 0, bars: 4,
    parts: [
      { name: 'Melody', instrument: 'Piano', sound: 'piano', notes: [note(60, 0), note(64, 4), note(67, 16, 24)] },
      { name: 'Bass', instrument: 'Piano', sound: 'piano', notes: [note(48, 0, 16), note(43, 32)] },
      { name: 'Drums', instrument: 'Drums', sound: 'kit', drums: true, notes: [note(36, 0), note(38, 20)] },
    ],
  });

  it('clears only the notes that start in the selected bars of the selected staves', () => {
    const { score, cleared } = clearBars(piece(), { parts: [0, 2], firstBar: 0, lastBar: 0 });
    expect(cleared).toBe(3);
    expect(score.parts[0].notes.map((n) => n.pos)).toEqual([16]);
    expect(score.parts[1].notes).toHaveLength(2); // the bass wasn't selected
    expect(score.parts[2].notes.map((n) => n.pos)).toEqual([20]);
  });

  it('pastes copied bars over the bars it lands on, keeping their rhythm', () => {
    const clip = copyBars(piece(), { parts: [0], firstBar: 0, lastBar: 0 });
    const result = pasteBars(piece(), clip, [0], 1);
    if ('error' in result) throw new Error(result.error);
    // Bar 2's held note is replaced by bar 1's two notes, moved a bar along.
    expect(result.score.parts[0].notes).toEqual([note(60, 0), note(64, 4), note(60, 16), note(64, 20)]);
    expect(result.pasted).toBe(2);
  });

  it('fills the staves below the one selected when more than one was copied', () => {
    const clip = copyBars(piece(), { parts: [0, 1], firstBar: 0, lastBar: 0 });
    const result = pasteBars(piece(), clip, [0, 1, 2], 2);
    if ('error' in result) throw new Error(result.error);
    expect(result.score.parts[1].notes).toEqual([note(48, 0, 16), note(48, 32, 16)]);
    expect(result.score.parts[2].notes).toEqual(piece().parts[2].notes); // nothing was copied for the drums
  });

  it('keeps drums and notes apart', () => {
    const drums = copyBars(piece(), { parts: [2], firstBar: 0, lastBar: 0 });
    expect(pasteBars(piece(), drums, [0], 1)).toEqual({ error: 'mismatch' });
    const both = copyBars(piece(), { parts: [1, 2], firstBar: 0, lastBar: 0 });
    const result = pasteBars(piece(), both, [0, 1], 3);
    if ('error' in result) throw new Error(result.error);
    expect(result.skipped).toBe(1); // drums don't go onto the bass
  });

  it('leaves off bars and note ends past the end of the score', () => {
    const clip = copyBars(piece(), { parts: [0], firstBar: 0, lastBar: 1 });
    const result = pasteBars(piece(), clip, [0], 3);
    if ('error' in result) throw new Error(result.error);
    expect(result.bars).toBe(1);
    expect(result.score.parts[0].notes.slice(-2)).toEqual([note(60, 48), note(64, 52)]);
    const held = pasteBars(piece(), copyBars(piece(), { parts: [0], firstBar: 1, lastBar: 1 }), [0], 3);
    if ('error' in held) throw new Error(held.error);
    expect(held.score.parts[0].notes.at(-1)).toEqual(note(67, 48, 16)); // cut at the last bar line
  });

  it('refuses to paste into a different time signature', () => {
    const clip = copyBars(piece(), { parts: [0], firstBar: 0, lastBar: 0 });
    expect(pasteBars({ ...piece(), meter: '3/4' }, clip, [0], 0)).toEqual({ error: 'meter' });
  });
});
