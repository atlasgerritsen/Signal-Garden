// Spacing the steps of a bar across its width, like printed music: each note or rest gets enough room
// after the one before it that their heads, flags, dots and accidentals don't touch, and whatever width
// is left over is shared equally among the steps.

/** A note or rest at `step` that needs to sit at least `distance` pixels after the one at step `after` on its staff. */
export interface SpacingNeed { step: number; after: number; distance: number }

/** Where each step of a bar sits, in pixels from the bar's first step. */
export interface StepSpacing {
  /** The left edge of each step's clickable band, plus the right edge of the last: barSteps + 1 numbers. */
  edges: number[];
  /** Where a note on each step is drawn. */
  centers: number[];
}

/** The extra room each step needs in front of it when every step is `base` pixels wide. */
function extrasFor(barSteps: number, base: number, needs: SpacingNeed[]): number[] {
  const extra = new Array<number>(barSteps).fill(0);
  // Earlier steps first, so room already given between two notes counts toward later needs.
  [...needs].sort((a, b) => a.step - b.step).forEach(({ step, after, distance }) => {
    if (step <= after || step >= barSteps) return;
    let between = (step - after) * base;
    for (let j = after + 1; j < step; j++) between += extra[j];
    extra[step] = Math.max(extra[step], distance - between);
  });
  return extra;
}

const totalWidth = (barSteps: number, base: number, needs: SpacingNeed[]) =>
  barSteps * base + extrasFor(barSteps, base, needs).reduce((a, b) => a + b, 0);

/** The narrowest the bar's steps can be with every step at least `minStep` wide and every need met. */
export function naturalWidth(barSteps: number, needs: SpacingNeed[], minStep: number): number {
  return totalWidth(barSteps, minStep, needs);
}

/**
 * Spreads `barSteps` steps across `width` pixels, meeting every need and sharing the rest equally.
 * If the bar is narrower than its natural width, everything is squeezed in proportion.
 */
export function spaceSteps(barSteps: number, width: number, needs: SpacingNeed[], minStep = 0): StepSpacing {
  const natural = totalWidth(barSteps, minStep, needs);
  let base = minStep, scale = 1;
  if (natural > width) {
    scale = width / natural;
  } else {
    // The widest even step that still fits: a wider step needs less extra room, so the total only grows with it.
    let low = minStep, high = width / barSteps;
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      if (totalWidth(barSteps, mid, needs) <= width) low = mid; else high = mid;
    }
    base = low;
  }
  const extra = extrasFor(barSteps, base, needs);
  // Whatever rounding leaves over goes to the even share, so the steps fill the bar exactly.
  const used = barSteps * base + extra.reduce((a, b) => a + b, 0);
  if (scale === 1) base += (width - used) / barSteps;
  const edges = [0], centers: number[] = [];
  for (let i = 0; i < barSteps; i++) {
    centers.push((edges[i] + (extra[i] + base / 2) * scale));
    edges.push(edges[i] + (extra[i] + base) * scale);
  }
  return { edges, centers };
}
