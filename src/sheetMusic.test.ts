import { describe, expect, it } from 'vitest';
import { placementGrid, staffTitles } from './sheetMusic';
import type { Clef } from './notation';

describe('what each staff is called', () => {
  const clefs: Record<string, Clef> = { a: 'treble', b: 'bass', c: 'treble', d: 'treble' };
  const clefOf = (id: string) => clefs[id];

  it('calls unnamed staves by their clef, numbering repeats, and drums Drums', () => {
    const titles = staffTitles([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'x', drums: true }], clefOf);
    expect([...titles.values()]).toEqual(['Treble', 'Bass', 'Treble 2', 'Drums']);
  });

  it('uses a name given in the Layers menu, which doesn’t count towards the numbering', () => {
    const titles = staffTitles([{ id: 'a', label: 'Right hand' }, { id: 'c' }, { id: 'd', label: '   ' }], clefOf);
    expect([...titles.values()]).toEqual(['Right hand', 'Treble', 'Treble 2']);
  });
});

describe('where a clicked note lands', () => {
  it('lands on the grid of its own value, without the dot', () => {
    expect(placementGrid(4, 16)).toBe(4); // a quarter on the beat
    expect(placementGrid(2, 16)).toBe(2); // an eighth on each eighth
    expect(placementGrid(1, 16)).toBe(1); // a sixteenth anywhere
    expect(placementGrid(6, 16)).toBe(4); // a dotted quarter on the beat
    expect(placementGrid(3, 16)).toBe(2); // a dotted eighth on each eighth
  });

  it('never needs more than a bar', () => {
    expect(placementGrid(16, 16)).toBe(16); // a whole note at the start of a 4/4 bar
    expect(placementGrid(16, 12)).toBe(12); // and of a 3/4 bar
  });
});
