/* A guided tour of every part of the app, started from the welcome screen. Each step switches to its
   tab, dims the page around one control, and explains it in a card beside it. The page stays usable
   underneath, so a visitor can try each thing as it is pointed out. */

export type TourTab = 'sound' | 'loops' | 'sheet' | 'play';

export interface TourStep {
  tab: TourTab;
  /** Where to point: a CSS selector list; the first match that is on screen wins. None on screen: the card sits in the middle. */
  target: string;
  /** Ring every match on screen together instead of only the first: for a few controls side by side in a busier row. */
  group?: boolean;
  title: string;
  text: string;
  /** A folded-away <details> to open while this step shows (it is folded again after, if it was). */
  unfold?: string;
  /** The welcome and goodbye of the whole tour, left out of a single tab's tips. */
  wholeTourOnly?: boolean;
}

export const TOUR_STEPS: TourStep[] = [
  { tab: 'sound', target: '.tabs', title: 'Four parts, four tabs', wholeTourOnly: true,
    text: 'Signal Garden has four tabs: Sound, Live loops, Sheet music and Play along. This tour walks through each one. You can click and play along the way.' },
  { tab: 'sound', target: '.keys-wrap', title: 'Play the keyboard',
    text: 'Click the keys, or use your computer keyboard: Z to M is the lower octave, Q to P the upper one. − and + (or the − and = keys) move it up or down an octave. Try a few notes now.' },
  { tab: 'sound', target: '#presetMenu', title: 'Pick an instrument',
    text: 'Click Instrument, hover a group like Keys or Strings, and pick one. Piano, guitars, strings and brass play real recordings; the rest are synthesizers you can reshape.' },
  { tab: 'sound', target: '#panel-sound .modules', title: 'Shape the sound',
    text: 'Choose an engine and a waveform, then turn the dials: drag up and down or spin in a circle. Hover any dial and a box says what it does. Reset sound puts everything back.' },
  { tab: 'sound', target: '.screen', title: 'See the sound',
    text: 'The waveform draws what you hear as you play. Drag its bottom edge to resize it, or click Hide waveform to make room.' },
  { tab: 'sound', target: '#undoBtn, #redoBtn, #exportFileBtn, #importFileBtn', group: true, title: 'Undo, export and import',
    text: 'Undo and Redo (⌘Z and ⇧⌘Z) take back any change. Export saves what you made on this tab as a file to share, and Import opens one someone sent you.' },
  { tab: 'loops', target: '#patternChips', title: 'Start from a loop',
    text: 'Live loops builds 16-step beats. Click a loop like Lo-fi or Funk to load its drums, melody, tempo and instrument.' },
  { tab: 'loops', target: '#gridWrap', title: 'Paint the grid',
    text: 'Click or drag across cells to turn steps on and off. Drum rows are on top, melody notes below. Each section has its own Clear, and ♪ Send copies it to Sheet music.' },
  { tab: 'loops', target: '#gridPlayBtn, #playBtn', title: 'Play the loop',
    text: 'Play loop (or Space) starts and stops it. Play the keyboard over it, and change the sound on the Sound tab while it runs.' },
  { tab: 'loops', target: '#saveLoopForm', title: 'Save your loops',
    text: 'Name a loop and save it. It shows up under My loops, with its sound, so you can come back to it later.' },
  { tab: 'loops', target: '#advancedSettings', unfold: '#advancedSettings', title: 'Advanced settings',
    text: 'Tempo, swing, time signature, the melody’s key and scale, and separate drum and melody volumes live here. Click the heading to fold it away again.' },
  { tab: 'loops', target: '.module.studio', title: 'Record over the loop',
    text: 'Press Record, wait for the count-in, and play. Your take becomes a layer that repeats with the loop. Stack as many as you like, and Export .wav saves it all as audio.' },
  { tab: 'sheet', target: '.sheet-toolbar .toolbar-row, .sheet-toolbar, #sheetQuickbar', title: 'Write sheet music',
    text: 'The Sheet music tab is a score of its own. Up top: play it, loop it, record into it, and set the tempo, time and key signatures, and number of bars.' },
  { tab: 'sheet', target: '#sheetLengths', title: 'Choose what to write',
    text: 'With ✎ Write on, pick a note length (and • for dotted), then click a staff to put a note there. Switch to Select to work with whole bars.' },
  { tab: 'sheet', target: '#sheetStaves, #sheetEmpty', title: 'Edit the score',
    text: 'Drag a note to move it, and double-click to remove it. In Select mode, drag over bars to transpose, delete, or copy and paste them with ⌘C and ⌘V.' },
  { tab: 'sheet', target: '#sheetLayersMenu', title: 'Layers, clefs and tab',
    text: 'Layers lists each staff: rename it, mute it, change its instrument or clef. Pick Guitar tab as the clef for fret numbers. + Add layer starts a new staff.' },
  { tab: 'sheet', target: '#exportFileBtn, #importFileBtn', group: true, title: 'Export, import and print',
    text: 'Import score opens MIDI and MusicXML files from other programs, like MuseScore, as well as scores saved here. Export score saves a score file, or a PDF you can print. View changes the zoom and spacing.' },
  { tab: 'play', target: '.follow-controls', title: 'Play a piece',
    text: 'Play along turns your score into a lesson: pick a layer (or Both together), and the next keys to press light up on the staff and keyboard. Play them to move on.' },
  { tab: 'play', target: '#chordsToggle', title: 'Chords and songs',
    text: 'New to playing? ♫ Chords & songs shows every major and minor chord on the keyboard, plus simple songs that light up one note at a time.' },
  { tab: 'play', target: '#homeLink', title: 'That’s everything', wholeTourOnly: true,
    text: 'Click Signal Garden at any time to get back to the welcome screen and take this tour again. Have fun!' },
];

/** Just the tips for one tab, for its own tips button. */
export function tabTourSteps(tab: TourTab): TourStep[] {
  return TOUR_STEPS.filter((step) => step.tab === tab && !step.wholeTourOnly);
}

export interface Box { left: number; top: number; width: number; height: number }
export interface Size { width: number; height: number }

const MARGIN = 16, GAP = 12;

/** Where the explaining card goes: below the target if it fits, else above, else at the bottom of the window; centered if there is no target. */
export function placeTourCard(target: Box | null, card: Size, viewport: Size): { left: number; top: number } {
  const clampLeft = (x: number) => Math.max(MARGIN, Math.min(x, viewport.width - card.width - MARGIN));
  if (!target) return { left: clampLeft((viewport.width - card.width) / 2), top: Math.max(MARGIN, (viewport.height - card.height) / 2) };
  const left = clampLeft(target.left + target.width / 2 - card.width / 2);
  const below = target.top + target.height + GAP;
  if (below + card.height <= viewport.height - MARGIN) return { left, top: below };
  const above = target.top - GAP - card.height;
  if (above >= MARGIN) return { left, top: above };
  return { left, top: Math.max(MARGIN, viewport.height - card.height - MARGIN) }; // a tall target: the card sits over its bottom
}

/** The smallest box around all the given boxes; null for none. */
export function boxAround(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const left = Math.min(...boxes.map((b) => b.left)), top = Math.min(...boxes.map((b) => b.top));
  const right = Math.max(...boxes.map((b) => b.left + b.width)), bottom = Math.max(...boxes.map((b) => b.top + b.height));
  return { left, top, width: right - left, height: bottom - top };
}

/** One box per line of controls: boxes whose heights overlap share a line. A row that wraps gets a ring on each line, so the ring never takes in what sits between them. */
export function boxesByLine(boxes: Box[]): Box[] {
  const lines: Box[][] = [];
  for (const box of [...boxes].sort((a, b) => a.top - b.top)) {
    const line = lines.find((l) => l.some((b) => box.top < b.top + b.height && b.top < box.top + box.height));
    if (line) line.push(box); else lines.push([box]);
  }
  return lines.map((line) => boxAround(line)!);
}

/** The elements matching the selector list that take up space on the page: the first one, or with `all`, every one. */
function visibleTargets(selector: string, all: boolean): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (const one of selector.split(',')) {
    const el = document.querySelector<HTMLElement>(one.trim());
    if (el && el.getClientRects().length > 0) { found.push(el); if (!all) break; }
  }
  return found;
}

interface TourHooks {
  /** Switches the app to a tab (and away from the welcome screen). */
  showTab(tab: TourTab): void;
}

let endCurrentTour: (() => void) | null = null;

export function startTour(hooks: TourHooks, steps: TourStep[] = TOUR_STEPS): void {
  endCurrentTour?.();
  // The dimming is one layer with a hole cut for each ring (a single ring's shadow can't leave several holes).
  const dim = document.createElement('div');
  dim.className = 'tour-dim';
  const rings: HTMLElement[] = [];
  const card = document.createElement('div');
  card.className = 'tour-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'tourTitle');
  card.innerHTML = `
    <div class="tour-count" id="tourCount"></div>
    <h2 id="tourTitle"></h2>
    <p id="tourText"></p>
    <div class="tour-actions">
      <button class="btn" type="button" id="tourEnd">End tour</button>
      <span class="tour-spacer"></span>
      <button class="btn" type="button" id="tourBack">← Back</button>
      <button class="btn primary" type="button" id="tourNext">Next →</button>
    </div>`;
  document.body.append(dim, card);
  const part = <T extends HTMLElement>(id: string) => card.querySelector<T>('#' + id)!;
  const backBtn = part<HTMLButtonElement>('tourBack'), nextBtn = part<HTMLButtonElement>('tourNext');

  let index = 0, targets: HTMLElement[] = [], frame = 0;
  let unfolded: HTMLDetailsElement | null = null;

  function place() {
    frame = 0;
    const PAD = 6;
    const lines = boxesByLine(targets.map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0))
      .map((b) => ({ left: b.left - PAD, top: b.top - PAD, width: b.width + 2 * PAD, height: b.height + 2 * PAD }));
    while (rings.length < lines.length) { const ring = document.createElement('div'); ring.className = 'tour-spot'; dim.before(ring); rings.push(ring); }
    rings.forEach((ring, i) => {
      const b = lines[i];
      ring.hidden = !b;
      if (b) Object.assign(ring.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
    });
    dim.hidden = !lines.length;
    const { innerWidth: w, innerHeight: h } = window;
    const holes = lines.map((b) => `M${b.left} ${b.top}h${b.width}v${b.height}h${-b.width}Z`).join('');
    dim.style.clipPath = `path(evenodd, 'M0 0H${w}V${h}H0Z${holes}')`;
    const at = placeTourCard(boxAround(lines), { width: card.offsetWidth, height: card.offsetHeight }, { width: w, height: h });
    Object.assign(card.style, { left: `${at.left}px`, top: `${at.top}px` });
  }
  const placeSoon = () => { if (!frame) frame = requestAnimationFrame(place); };

  function refold() { if (unfolded) { unfolded.open = false; unfolded = null; } }

  function show(i: number) {
    index = i;
    const step = steps[i];
    refold();
    hooks.showTab(step.tab);
    if (step.unfold) {
      const details = document.querySelector<HTMLDetailsElement>(step.unfold);
      if (details && !details.open) { details.open = true; unfolded = details; }
    }
    targets = visibleTargets(step.target, step.group ?? false);
    part('tourCount').textContent = `Step ${i + 1} of ${steps.length}`;
    part('tourTitle').textContent = step.title;
    part('tourText').textContent = step.text;
    backBtn.disabled = i === 0;
    nextBtn.textContent = i === steps.length - 1 ? 'Finish' : 'Next →';
    const target = targets[0];
    if (target) {
      // Leave room for the card: tall things scroll to the top of the window, short ones to its middle.
      const tall = target.getBoundingClientRect().height > window.innerHeight * 0.5;
      target.scrollIntoView({ block: tall ? 'start' : 'center', behavior: 'instant' });
    }
    place(); placeSoon(); // and again once the tab's layout has settled
    nextBtn.focus();
  }

  function end() {
    refold();
    rings.forEach((ring) => ring.remove()); dim.remove(); card.remove();
    window.removeEventListener('resize', placeSoon);
    document.removeEventListener('scroll', placeSoon, true);
    document.removeEventListener('keydown', onKey, true);
    if (frame) cancelAnimationFrame(frame);
    endCurrentTour = null;
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.preventDefault(); end(); }
  }

  backBtn.addEventListener('click', () => { if (index > 0) show(index - 1); });
  nextBtn.addEventListener('click', () => { if (index < steps.length - 1) show(index + 1); else end(); });
  part('tourEnd').addEventListener('click', end);
  window.addEventListener('resize', placeSoon);
  document.addEventListener('scroll', placeSoon, true); // capture: also the sheet music page and other scrolling boxes
  document.addEventListener('keydown', onKey, true);
  endCurrentTour = end;
  show(0);
}
