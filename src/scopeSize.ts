/* Height of the waveform screen, which you can drag to resize. Kept apart from main.ts so the
   limits can be tested without a browser. */

export const SCOPE_DEFAULT_HEIGHT = 180;
export const SCOPE_MIN_HEIGHT = 80;
const SCOPE_MAX_HEIGHT = 480;
/** Never let the waveform take more than this share of the window, so the controls stay reachable. */
const SCOPE_MAX_VIEWPORT_SHARE = 0.6;

/** The tallest the waveform may be in a window this tall. */
export function scopeMaxHeight(viewportHeight: number): number {
  return Math.max(SCOPE_MIN_HEIGHT, Math.min(SCOPE_MAX_HEIGHT, Math.round(viewportHeight * SCOPE_MAX_VIEWPORT_SHARE)));
}

/** Rounds a requested height and keeps it between the minimum and the most this window allows. */
export function clampScopeHeight(requested: number, viewportHeight: number): number {
  if (!Number.isFinite(requested)) return SCOPE_DEFAULT_HEIGHT;
  return Math.min(scopeMaxHeight(viewportHeight), Math.max(SCOPE_MIN_HEIGHT, Math.round(requested)));
}

/** The waveform's background grid always has this many columns across. */
export const SCOPE_GRID_COLUMNS = 10;

/** Where to draw the grid's horizontal lines on a waveform this big: one through the middle, where
    the trace rests when it's silent, then one every column-width above and below it. That keeps
    every cell square, so dragging the waveform taller adds rows instead of stretching them. */
export function scopeGridLines(width: number, height: number): number[] {
  const spacing = width / SCOPE_GRID_COLUMNS, middle = height / 2, lines = [middle];
  if (!(spacing > 0)) return lines;
  for (let offset = spacing; offset < middle; offset += spacing) lines.push(middle - offset, middle + offset);
  return lines.sort((a, b) => a - b);
}

/** Reads a height saved in storage, falling back to the default if it is missing or garbled. */
export function parseStoredScopeHeight(stored: string | null, viewportHeight: number): number {
  const parsed = stored === null ? NaN : Number(stored);
  return clampScopeHeight(Number.isFinite(parsed) && stored!.trim() !== '' ? parsed : SCOPE_DEFAULT_HEIGHT, viewportHeight);
}
