/* The one-line summary on the folded-away Advanced settings bar, so the tempo, key and mix can be
   read without opening it. */
import { NOTE_NAMES } from './theory';
import type { ScaleName } from './theory';
import type { LoopState } from './session';

/** How each scale is named in the Scale menu, in lower case to read inside the summary. */
const SCALE_LABELS: Record<ScaleName, string> = {
  minPent: 'minor pentatonic', majPent: 'major pentatonic', minor: 'natural minor', dorian: 'dorian', major: 'major',
};

const percent = (amount: number) => `${Math.round(amount * 100)}%`;

/** For example "118 BPM · 4/4 · Swing 10% · C minor pentatonic · Drums 80% · Melody 80%". */
export function describeLoopSettings(loop: LoopState): string {
  return [
    `${Math.round(loop.bpm)} BPM`,
    loop.meter,
    loop.swingOn ? `Swing ${percent(loop.swing)}` : 'No swing',
    `${NOTE_NAMES[loop.root] ?? NOTE_NAMES[0]} ${SCALE_LABELS[loop.scale] ?? loop.scale}`,
    loop.drumsOn ? `Drums ${percent(loop.drumLevel)}` : 'Drums off',
    loop.melOn ? `Melody ${percent(loop.melLevel)}` : 'Melody off',
  ].join(' · ');
}
