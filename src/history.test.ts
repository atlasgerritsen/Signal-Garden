import { describe, expect, it } from 'vitest';
import { UndoHistory } from './history';

describe('UndoHistory', () => {
  it('starts with nothing to undo or redo', () => {
    const history = new UndoHistory('start');
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toBeUndefined();
    expect(history.redo()).toBeUndefined();
  });

  it('undoes changes newest first, all the way back to the start', () => {
    const history = new UndoHistory('grid full');
    history.record('grid cleared');
    history.record('cutoff turned');
    history.record('flute picked');
    expect(history.undo()).toBe('cutoff turned');
    expect(history.undo()).toBe('grid cleared');
    expect(history.undo()).toBe('grid full');
    expect(history.canUndo).toBe(false);
  });

  it('redoes what was undone, in order', () => {
    const history = new UndoHistory('a');
    history.record('b');
    history.record('c');
    history.undo();
    history.undo();
    expect(history.redo()).toBe('b');
    expect(history.redo()).toBe('c');
    expect(history.canRedo).toBe(false);
  });

  it('an action that changes nothing makes no undo step', () => {
    const history = new UndoHistory('a');
    expect(history.record('a')).toBe(false);
    expect(history.canUndo).toBe(false);
  });

  it('a new change after undoing clears Redo', () => {
    const history = new UndoHistory('a');
    history.record('b');
    history.undo();
    expect(history.record('c')).toBe(true);
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toBe('a');
  });

  it('keeps only the most recent steps once the limit is reached', () => {
    const history = new UndoHistory('0', 3);
    ['1', '2', '3', '4', '5'].forEach((s) => history.record(s));
    expect(history.undo()).toBe('4');
    expect(history.undo()).toBe('3');
    expect(history.undo()).toBe('2');
    expect(history.undo()).toBeUndefined();
  });

  it('settling after an undo makes no extra step', () => {
    const history = new UndoHistory('a');
    history.record('b');
    history.undo();
    history.settle('a, tidied');
    expect(history.canUndo).toBe(false);
    expect(history.redo()).toBe('b');
  });
});
