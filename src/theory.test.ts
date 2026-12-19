import { describe, it, expect } from 'vitest';
import { nn, mtof, rowMidi, p16, DRUMS, SCALES, PRESETS, PRESET_CATEGORIES, PATTERNS, KDEF, METERS, resizeRow, metronomeBeat } from './theory';

describe('note math', () => {
  it('names middle C as C4', () => {
    expect(nn(60)).toBe('C4');
  });

  it('converts A4 (midi 69) to 440 Hz', () => {
    expect(mtof(69)).toBeCloseTo(440, 5);
  });

  it('wraps negative and large octaves correctly', () => {
    expect(nn(0)).toBe('C-1');
    expect(nn(12)).toBe('C0');
  });
});

describe('rowMidi', () => {
  it('maps the bottom melody row to the scale root in the chosen octave', () => {
    expect(rowMidi(7, 0, 'minPent', 3)).toBe(48); // C3, root of a 5-note scale wraps every 5 rows
  });

  it('climbs by an octave each time the scale wraps around', () => {
    // Rows 2 and 7 both land on scale degree 0, one wrap (5 rows) apart.
    expect(rowMidi(2, 0, 'minPent', 3) - rowMidi(7, 0, 'minPent', 3)).toBe(12);
  });

  it('every scale degree stays within the declared scale', () => {
    (Object.keys(SCALES) as (keyof typeof SCALES)[]).forEach((scale) => {
      for (let row = 0; row < 8; row++) {
        const midi = rowMidi(row, 0, scale, 3);
        expect(SCALES[scale]).toContain(((midi % 12) + 12) % 12);
      }
    });
  });
});

describe('p16', () => {
  it('parses a step string into booleans at the "x" positions', () => {
    expect(p16('x...x...')).toEqual([true, false, false, false, true, false, false, false]);
  });

  it('parses an all-empty pattern as all false', () => {
    expect(p16('................')).toEqual(Array(16).fill(false));
  });
});

describe('preset menu', () => {
  it('lists every preset under exactly one category', () => {
    const listed = PRESET_CATEGORIES.flatMap((category) => category.presets);
    expect([...listed].sort()).toEqual(Object.keys(PRESETS).sort());
  });

  it('offers at least one instrument in every category', () => {
    PRESET_CATEGORIES.forEach((category) => expect(category.presets.length).toBeGreaterThan(0));
  });

  it('keeps every preset inside the range of the knobs that control it', () => {
    Object.entries(PRESETS).forEach(([name, preset]) => {
      Object.entries(preset).forEach(([key, value]) => {
        const knob = KDEF[key];
        if (!knob || typeof value !== 'number') return;
        expect(value, `${name}.${key}`).toBeGreaterThanOrEqual(knob.min);
        expect(value, `${name}.${key}`).toBeLessThanOrEqual(knob.max);
      });
    });
  });
});

describe('preset loops', () => {
  const SEQUENCER_OCTAVES = [2, 3, 4, 5];

  it.each(Object.entries(PATTERNS))('%s fits the 16-step grid', (_name, pattern) => {
    expect(pattern.drums).toHaveLength(DRUMS.length);
    pattern.drums.forEach((row) => expect(row).toMatch(/^[x.]{16}$/));
    pattern.mel.forEach(([step, degree]) => {
      expect(step).toBeGreaterThanOrEqual(0); expect(step).toBeLessThan(16);
      expect(degree).toBeGreaterThanOrEqual(0); expect(degree).toBeLessThan(8);
    });
  });

  it('gives every loop a vibe the controls can actually show', () => {
    Object.entries(PATTERNS).forEach(([name, { vibe }]) => {
      (['bpm', 'swing', 'gate'] as const).forEach((key) => {
        expect(vibe[key], `${name}.${key}`).toBeGreaterThanOrEqual(KDEF[key].min);
        expect(vibe[key], `${name}.${key}`).toBeLessThanOrEqual(KDEF[key].max);
      });
      expect(vibe.root, name).toBeGreaterThanOrEqual(0); expect(vibe.root, name).toBeLessThan(12);
      expect(Object.keys(SCALES), name).toContain(vibe.scale);
      expect(SEQUENCER_OCTAVES, name).toContain(vibe.seqOct);
      expect(Object.keys(PRESETS), name).toContain(vibe.preset);
    });
  });

  it('makes every loop audible: at least one drum hit and one melody note', () => {
    Object.values(PATTERNS).forEach((pattern) => {
      expect(pattern.drums.join('')).toContain('x');
      expect(pattern.mel.length).toBeGreaterThan(0);
    });
  });
});

describe('time signatures', () => {
  it('give every bar a whole number of clicks and an even number of steps for swing', () => {
    Object.entries(METERS).forEach(([name, meter]) => {
      expect(meter.steps % meter.clickSteps, name).toBe(0);
      expect(meter.steps % 2, name).toBe(0);
    });
  });

  it('keep the steps a grid row has when it is resized', () => {
    expect(resizeRow([true, false, true], 2)).toEqual([true, false]);
    expect(resizeRow([true], 3)).toEqual([true, false, false]);
  });
});

describe('metronomeBeat', () => {
  const clicks = (name: keyof typeof METERS) =>
    Array.from({ length: METERS[name].steps }, (_, s) => metronomeBeat(METERS[name], s)).filter((b) => b !== null);

  it('clicks four times a bar in 4/4, louder on beat 1', () => {
    expect(clicks('4/4')).toEqual(['accent', 'beat', 'beat', 'beat']);
  });

  it('clicks six eighths in 6/8, louder on 1 and 4', () => {
    expect(clicks('6/8')).toEqual(['accent', 'beat', 'beat', 'accent', 'beat', 'beat']);
  });

  it('stays quiet between beats', () => {
    expect(metronomeBeat(METERS['4/4'], 2)).toBeNull();
  });
});
