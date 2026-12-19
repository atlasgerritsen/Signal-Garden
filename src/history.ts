// Undo and redo for the whole sound and loop. The app hands over a snapshot of everything
// (as text) after each action; when it differs from the last one, the last one is kept so it
// can be brought back. Snapshots are text, so they can't be changed by accident afterwards.

/** How many steps back Undo can go. */
export const UNDO_LIMIT = 100;

export class UndoHistory {
  private past: string[] = [];
  private future: string[] = [];
  private current: string;
  private readonly limit: number;

  constructor(start: string, limit = UNDO_LIMIT) {
    this.current = start;
    this.limit = limit;
  }

  /** Notes the state after an action. Returns true if anything changed, which also clears Redo. */
  record(now: string): boolean {
    if (now === this.current) return false;
    this.past.push(this.current);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
    this.current = now;
    return true;
  }

  /** The state to go back to, or undefined if there is nothing to undo. */
  undo(): string | undefined {
    const previous = this.past.pop();
    if (previous === undefined) return undefined;
    this.future.push(this.current);
    this.current = previous;
    return previous;
  }

  /** The state to go forward to again, or undefined if there is nothing to redo. */
  redo(): string | undefined {
    const next = this.future.pop();
    if (next === undefined) return undefined;
    this.past.push(this.current);
    this.current = next;
    return next;
  }

  /**
   * Replaces the current state without making an undo step. Used after Undo or Redo, since
   * putting a snapshot back can tidy it slightly (for example, filling in a missing setting).
   */
  settle(now: string) {
    this.current = now;
  }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}
