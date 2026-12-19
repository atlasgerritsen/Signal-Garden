/** Pure geometry for turning a knob with the pointer, kept apart from the DOM so it can be tested. */

export type Point = { x: number; y: number };
/** "spin" turns the knob by circling around it; "slide" turns it by dragging up/right or down/left. */
export type DragMode = 'spin' | 'slide';

/** How far the pointer must move before a drag commits to spinning or sliding. */
export const DECIDE_DISTANCE = 4;
/** Closer to the center than this, the angle jumps around too much to spin by. */
export const MIN_SPIN_RADIUS = 8;

/** The pointer's angle around the center in degrees, clockwise from straight up (0 = up, 90 = right). */
export function angleAround(center: Point, p: Point): number {
  return (Math.atan2(p.x - center.x, center.y - p.y) * 180) / Math.PI;
}

/** The clockwise turn from angle a0 to angle a1, taking the short way round (−180 to 180). */
export function turnBetween(a0: number, a1: number): number {
  return ((((a1 - a0 + 180) % 360) + 360) % 360) - 180;
}

/**
 * Decides whether a drag is a spin or a slide once it has moved far enough, or returns null while undecided.
 * Motion that goes around the center is a spin; motion toward or away from it (or starting at the very center) is a slide.
 */
export function chooseDragMode(center: Point, start: Point, now: Point): DragMode | null {
  const dx = now.x - start.x, dy = now.y - start.y;
  if (Math.hypot(dx, dy) < DECIDE_DISTANCE) return null;
  const rx = start.x - center.x, ry = start.y - center.y, r = Math.hypot(rx, ry);
  if (r < MIN_SPIN_RADIUS) return 'slide';
  const radial = Math.abs((dx * rx + dy * ry) / r), around = Math.abs((dx * -ry + dy * rx) / r);
  return around > radial ? 'spin' : 'slide';
}

/**
 * How much one pointer move turns the knob, as a fraction of its full range (positive turns it up).
 * Spinning follows the finger: the knob's 270° sweep is the whole range. Sliding turns it up by moving up or right.
 */
export function knobTurn(mode: DragMode, center: Point, prev: Point, now: Point, fine: boolean): number {
  if (mode === 'spin') {
    if (Math.hypot(now.x - center.x, now.y - center.y) < MIN_SPIN_RADIUS) return 0;
    return turnBetween(angleAround(center, prev), angleAround(center, now)) / 270 / (fine ? 4 : 1);
  }
  return ((prev.y - now.y) + (now.x - prev.x)) / (fine ? 600 : 160);
}
