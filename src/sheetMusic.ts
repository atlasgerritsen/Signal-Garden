// The Sheet music tab: draws the score as one page of SVG and turns clicks, drags,
// keys and the toolbar's note lengths into edits. It owns no music of its own:
// it asks main.ts for the staves each time it draws, and reports edits back
// through the handlers.
//
// The page is laid out in systems, like printed music: bars 1–4 of every shown
// staff stacked together, then bars 5–8, and so on. The Layers menu picks which
// staves are shown and holds each one's instrument, clef, mute and remove.
//
// Each sixteenth-note step gets the same width, so a note's x position is its
// time, like the grid. That keeps clicking and dragging simple to map back.

import { BOTTOM_LINE, DRUM_LINES, barAccidentals, beamGroups, chooseClef, drumAtStep, notate, pitchAtStep, spell } from './notation';
import type { Clef, NotationEvent, StaffNote } from './notation';
import { fingerings, fretOn, tuningFor } from './tab';
import type { Fingering, Tuning } from './tab';
import { naturalWidth, spaceSteps } from './stepSpacing';
import type { SpacingNeed, StepSpacing } from './stepSpacing';

export interface StaffSpec {
  id: string;
  /** The part's own name (Loop melody, Layer 1, …): it isn't shown, but keeps each staff's clef choice. */
  name: string;
  /** A name given in the Layers menu. Without one, a staff is called by its clef: Treble, Bass (or Drums). */
  label?: string;
  detail: string;
  notes: StaffNote[];
  bars: number;
  barSteps: number;
  /** Steps in one beat group (where beams break). */
  beat: number;
  timeSignature: string;
  keySignature: number;
  /** The instrument playing it, picked from the staff's menu. */
  instrument: string;
  /** A drum staff: notes sit on fixed drum lines (DRUM_LINES) under a percussion clef. */
  drums?: boolean;
  /** Silent when the score plays; drawn greyed out. */
  muted?: boolean;
  /** Left off the page. */
  hidden?: boolean;
  /** Bars of the score before this staff's first bar, when it shows only part of the score (numbers the bars). */
  barOffset?: number;
  /** A clef to draw it in whatever its notes, so Play along matches the Sheet music tab (see `clefOf`). */
  clef?: Clef;
  /**
   * Draw it as tab with these strings and frets, by note ref, whatever its own clef choice: Play along passes the
   * Sheet music tab's (see `tabPlaces`), worked out over the whole staff, so a few bars of it read the same there.
   */
  tabPlaces?: Map<string, Fingering>;
}

export interface SheetHandlers {
  staves(): StaffSpec[];
  /** Adds a note and returns its ref, or null if it couldn't be added. `string` is the tab string it was put on, if any. */
  add(staff: string, pos: number, midi: number, len: number, string?: number): string | null;
  /** Moves a note and returns its new ref, or null if something is already there. `string` puts it on that tab string. */
  move(staff: string, ref: string, pos: number, midi: number, string?: number): string | null;
  remove(staff: string, ref: string): void;
  setLength(staff: string, ref: string, len: number): void;
  /** Puts a rest of `len` steps where the note starts, moving it and the later notes along. */
  insertRest(staff: string, ref: string, len: number): void;
  removePart(staff: string): void;
  setInstrument(staff: string, instrument: string): void;
  setMuted(staff: string, muted: boolean): void;
  setHidden(staff: string, hidden: boolean): void;
  /** Gives the staff a name of its own; an empty one goes back to calling it by its clef. */
  rename(staff: string, label: string): void;
  audition(staff: string, midi: number): void;
  /** An edit finished: make an undo step and refresh the rest of the app. */
  committed(): void;
}

export interface SheetElements {
  /** The page the staves are drawn on. */
  staves: HTMLElement;
  /** The Layers drop-down, its list of rows, and the "3 of 3 shown" count in its button. */
  layersMenu: HTMLDetailsElement;
  layerRows: HTMLElement;
  layersCount: HTMLElement;
  /** The "Show names on the page" switch in the Layers menu. */
  showNamesToggle: HTMLInputElement;
  /** Buttons with `data-len` (whole 16 … sixteenth 1) for the length of new and selected notes. */
  lengthButtons: HTMLButtonElement[];
  dotButton: HTMLButtonElement;
  restButton: HTMLButtonElement;
  deleteButton: HTMLButtonElement;
  /** Write mode (clicks add notes) and Select mode (clicks select bars). */
  writeModeButton: HTMLButtonElement;
  selectModeButton: HTMLButtonElement;
  /** Enabled while bars are selected; main.ts handles the click. */
  transposeButton: HTMLButtonElement;
  /** Page zoom: smaller and larger, the percentage shown between them, and the staff spacing menu. */
  zoomOutButton: HTMLButtonElement;
  zoomInButton: HTMLButtonElement;
  zoomReadout: HTMLElement;
  spacingSelect: HTMLSelectElement;
  /** The View menu's "Tab: lowest frets" switch: every tab note at its lowest fret, whatever string it was put on. */
  lowestFretsToggle: HTMLInputElement;
  status: HTMLElement;
  /** The instruments a staff can be switched to, by category. */
  instruments: { name: string; presets: string[] }[];
}

/** Space between staff lines, in pixels. */
const SP = 9, HALF = SP / 2;
const CLEF_W = 34, TIME_W = 26, BAR_PAD = 14, RIGHT_PAD = 12;
/** At most this many bars to a line, however wide the page or far out the zoom (Atlas: six balances reading with fitting more in). */
const MAX_BARS_PER_LINE = 6;
/** How far apart a key signature's sharps, and its flats, are set: a flat is narrower, so flats sit closer. */
const KEY_SHARP_W = SP, KEY_FLAT_W = SP * .9;
const keySignatureWidth = (keySignature: number) => Math.abs(keySignature) * (keySignature > 0 ? KEY_SHARP_W : KEY_FLAT_W);
/** The font size that makes each time-signature number fill half the staff. */
const TIME_SIG_SIZE = SP * 2.85;
/** The left margin holds each staff's name, then the bracket joining a system's staves. */
const NAME_CHAR_W = 6.6, NAME_MAX_CHARS = 16, BRACKET_W = 14;
/** Room above the first system for its bar number. */
const TOP_PAD = SP * 2;
/** How much room each spacing leaves above and below a staff and between systems, in staff spaces. */
export const SPACINGS = { compact: { pad: 1.5, gap: 1 }, normal: { pad: 3, gap: 3 }, roomy: { pad: 4.5, gap: 5 } } as const;
export type Spacing = keyof typeof SPACINGS;
/** Page zoom steps; zooming out fits more bars on each line and more lines on the screen. */
export const ZOOM_STEPS = [.5, .6, .7, .8, .9, 1, 1.15, 1.3, 1.5] as const;
/** How wide the page is laid out for printing, whatever the window and zoom: the staves come out near 8 mm tall on paper. */
const PRINT_WIDTH = 900;
/** Room above each printed line of music for bar numbers, drum beams and open hi-hat circles that stick up past the staff's own room. */
const PRINT_LINE_PAD = SP * 4;
const ZOOM_KEY = 'sw-sheet-zoom', SPACING_KEY = 'sw-sheet-spacing', NAMES_KEY = 'sw-sheet-names', LOWEST_FRETS_KEY = 'sw-sheet-lowest-frets';
function loadView(): { zoom: number; spacing: Spacing; showNames: boolean; lowestFrets: boolean } {
  try {
    const zoom = Number(localStorage.getItem(ZOOM_KEY)), spacing = localStorage.getItem(SPACING_KEY);
    return {
      zoom: (ZOOM_STEPS as readonly number[]).includes(zoom) ? zoom : 1, spacing: spacing && spacing in SPACINGS ? spacing as Spacing : 'normal',
      showNames: localStorage.getItem(NAMES_KEY) === 'on', lowestFrets: localStorage.getItem(LOWEST_FRETS_KEY) === 'on',
    };
  } catch { return { zoom: 1, spacing: 'normal', showNames: false, lowestFrets: false }; }
}
const HEAD_RX = SP * .62, HEAD_RY = SP * .43, STEM = SP * 3.5;
/** Tab: the space between string lines, the fret numbers' size and the width of one digit, and its stems (below the strings). */
const TAB_SP = SP * 1.6, TAB_FONT = SP * 1.4, TAB_DIGIT_W = SP * .8, TAB_STEM = SP * 2.2, TAB_HALF_STEM = SP * 1.2;
/** Typing two digits this close together makes one fret number (1 then 2 is the 12th fret). */
const FRET_TYPING_MS = 700;
/** How far each drawn accidental (sharp, flat, natural) reaches right of its x, in staff spaces. */
const ACCIDENTAL_RIGHT: Record<number, number> = { 1: .425, [-1]: .45, 0: .275 };
/** The gap between an accidental and its note's head. */
const ACCIDENTAL_GAP = 2;
/** The clear space kept between neighbouring notes and rests, how far a flag reaches right of its stem, and half a rest's width. */
const SPACING_GAP = 2, FLAG_W = 1.15, REST_HALF_W = .55;
/** The narrowest an empty step gets, so a bar of long notes isn't squeezed to nothing. */
const MIN_EMPTY_STEP_W = 6;
const REST_GLYPH: Record<number, string> = { 16: '\u{1D13B}', 12: '\u{1D13C}', 8: '\u{1D13C}', 6: '\u{1D13D}', 4: '\u{1D13D}', 3: '\u{1D13E}', 2: '\u{1D13E}', 1: '\u{1D13F}' };
const DOTTED = new Set([3, 6, 12]);
const DEFAULT_NEW_LENGTH = 4, DOUBLE_CLICK_MS = 400;
/** Note values that can take a dot (half, quarter, eighth), which makes them half as long again. */
const DOTTABLE = new Set([8, 4, 2]);
const LENGTH_NAME: Record<number, string> = { 16: 'whole', 12: 'dotted half', 8: 'half', 6: 'dotted quarter', 4: 'quarter', 3: 'dotted eighth', 2: 'eighth', 1: 'sixteenth' };
/** Treble-clef staff steps of each sharp and flat in a key signature, in the order they're added. */
const KEY_SHARP_STEPS = [45, 42, 46, 43, 40, 44, 41], KEY_FLAT_STEPS = [41, 44, 40, 43, 39, 42, 38];

/** One staff's part of a system: which bars it holds and where they are on the page. */
interface Line {
  firstBar: number; barCount: number; top: number; height: number; topLineY: number; barsX: number;
  /** Where each bar starts, measured from barsX, plus where the last one ends: barCount + 1 numbers. */
  barEdges: number[];
  /** Where each bar's steps sit, shared by every staff in the system so their notes line up: one per bar on the line. */
  spacing: StepSpacing[];
}
/** Where everything on one staff landed, so clicks and the playhead can be mapped back to steps and pitches. */
interface Layout {
  spec: StaffSpec;
  clef: Clef;
  lines: Line[];
  heads: { refs: string[]; midi: number; x: number; y: number }[];
  /** The staff written out bar by bar. */
  bars: NotationEvent[][];
  /** For each bar, the notes in each event that show a sharp, flat or natural (none on a drum staff). */
  accidentals: Map<number, Map<number, number>>[];
  /** A staff written as tab: its strings, and the string and fret of each note by ref. */
  tab?: { tuning: Tuning; places: Map<string, Fingering> };
}
/** The page: the name margin's width, then each shown staff's layout, sharing the same systems. */
interface Page { x0: number; nameChars: number; width: number; height: number; zoom: number; layouts: Layout[] }

/** Where a note would go: its step and pitch, and on tab the string. */
interface Target { pos: number; midi: number; string?: number }

/** Where each staff's clef choice is kept, by the part's own name (Loop melody, Layer 1, …). Per browser, outside Undo. */
const CLEF_STORAGE_KEY = 'sw-sheet-clefs';
/** Written as tab instead of on a staff: chosen in the same menu as the clef, and kept the same way. */
type Written = Clef | 'tab';
type ClefChoice = 'auto' | Written;
/** The clef each Auto staff last had from its notes, so emptying it (Clear score) doesn't flip a bass staff to treble. */
const LAST_CLEF_STORAGE_KEY = 'sw-sheet-last-clefs';
function loadChoices<T extends string>(key: string, allowed: readonly T[]): Record<string, T> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (!saved || typeof saved !== 'object') return {};
    return Object.fromEntries(Object.entries(saved).filter(([, v]) => allowed.includes(v))) as Record<string, T>;
  } catch { return {}; }
}
/** The clef the notes call for; a blank staff keeps the clef it last had (`lastClef`), or starts in treble. */
const autoClef = (spec: Pick<StaffSpec, 'notes'>, lastClef?: Clef): Clef => (spec.notes.length ? chooseClef(spec.notes.map((n) => n.midi)) : lastClef ?? 'treble');
/** What a staff is written as, for its name: a clef, or guitar or bass tab. */
export type StaffKind = Clef | 'guitarTab' | 'bassTab';
const KIND_TITLES: Record<StaffKind, string> = { treble: 'Treble', bass: 'Bass', guitarTab: 'Guitar tab', bassTab: 'Bass tab' };

/**
 * What each staff is called, by id: its own name if it has one, otherwise its clef (Treble, Bass), tab
 * (Guitar tab, Bass tab) or Drums, numbered when several share one: Treble, Treble 2.
 */
export function staffTitles(specs: Pick<StaffSpec, 'id' | 'label' | 'drums'>[], kindOf: (id: string) => StaffKind): Map<string, string> {
  const titles = new Map<string, string>(), counts = new Map<string, number>();
  specs.forEach((spec) => {
    const own = spec.label?.trim();
    if (own) { titles.set(spec.id, own); return; }
    const base = spec.drums ? 'Drums' : KIND_TITLES[kindOf(spec.id)];
    const n = (counts.get(base) ?? 0) + 1;
    counts.set(base, n);
    titles.set(spec.id, n === 1 ? base : `${base} ${n}`);
  });
  return titles;
}
const drumOf = (midi: number) => DRUM_LINES.find((d) => d.midi === midi);
/** The staff step a note sits on: its drum's line on a drum staff, otherwise where the key spells it. */
const stepOf = (spec: StaffSpec, midi: number) => (spec.drums ? drumOf(midi)?.step ?? 41 : spell(midi, spec.keySignature).step);

/**
 * The steps a note of `len` lands on when placed by clicking or dragging: its own value without the dot
 * (a quarter on the beat, an eighth on each eighth, a whole note at the start of the bar), never wider than
 * a bar. Clicks used to land on any sixteenth, so a quarter could start just after a beat and be written as
 * an eighth tied to a sixteenth (Atlas, 2026-11-26).
 */
export function placementGrid(len: number, barSteps: number): number {
  let base = 1;
  while (base * 2 <= len) base *= 2;
  return Math.min(base, barSteps);
}

export function createSheetMusic(els: SheetElements, handlers: SheetHandlers) {
  const rows = new Map<string, { row: HTMLElement; show: HTMLInputElement; title: HTMLInputElement; detail: HTMLElement; instrumentSelect: HTMLSelectElement; drumKit: HTMLElement; clefLabel: HTMLElement; clefSelect: HTMLSelectElement; muteButton: HTMLButtonElement; removeButton: HTMLButtonElement }>();
  const pageEl = els.staves;
  pageEl.tabIndex = 0; pageEl.setAttribute('role', 'group');
  let page: Page | null = null;
  /** The staff showing the hover ghost note, if any. */
  let ghostStaff: string | null = null;
  /** Write mode adds notes where you click; Select mode picks out bars to transpose. */
  let mode: 'write' | 'select' = 'write';
  /** Selected bars: from the corner where the selection started to the one it was stretched to, as staff ids and bars. */
  let barRange: { anchor: { staff: string; bar: number }; focus: { staff: string; bar: number } } | null = null;
  /** The pointer dragging out a bar selection, if any. */
  let selecting: number | null = null;
  /** How big the page is drawn and how far apart its staves are: per browser, outside Undo, like the clef choice. */
  const view = loadView();
  const clefChoices = loadChoices<Written>(CLEF_STORAGE_KEY, ['treble', 'bass', 'tab']);
  const lastClefs = loadChoices<Clef>(LAST_CLEF_STORAGE_KEY, ['treble', 'bass']);
  /** While the pointer is over a staff its Auto clef holds still, so a note never jumps away from the pointer mid-edit. */
  const clefHeld = new Map<string, Clef>();
  const layouts = new Map<string, Layout>();
  let specs: StaffSpec[] = [];
  let selected: { staff: string; ref: string } | null = null;
  /** The notes to play next while following along (main.ts sets it), by staff: drawn marked. */
  let follow = new Map<string, Set<string>>();
  /** The toolbar's note value, and whether it's dotted. */
  let baseLength = DEFAULT_NEW_LENGTH, dotted = false;
  const currentLength = () => (dotted && DOTTABLE.has(baseLength) ? baseLength * 1.5 : baseLength);
  let drag: { staff: string; ref: string; pointerId: number; changed: boolean } | null = null;
  /** The last note pressed, to spot a double-click. (Each press redraws the staff, so the browser's own dblclick doesn't fire reliably.) */
  let lastPress: { staff: string; ref: string; time: number } | null = null;
  /** The fret last typed on a tab note, so a second digit straight after makes a two-digit fret. */
  let fretTyping: { ref: string; fret: number; time: number } | null = null;
  const playheads = new Map<string, number | null>();
  /** The last status the toolbar wrote, so it can tell its own message from someone else's. */
  let lastToolStatus = '';
  let lastSelection = '';

  const specOf = (id: string) => specs.find((s) => s.id === id);
  /** The clef a staff is written in, apart from the hold while the pointer is over it. */
  const chosenClef = (spec: StaffSpec): Clef => spec.clef ?? notationChoice(spec) ?? autoClef(spec, lastClefs[spec.name]);
  /** The clef picked for a staff, if one was (tab isn't a clef: a tab staff's clef is its Auto one). */
  const notationChoice = (spec: StaffSpec): Clef | undefined => { const c = clefChoices[spec.name]; return c === 'tab' ? undefined : c; };
  /** Written as tab: handed its strings and frets (Play along's copy), or picked in its menu on a pitched staff without a clef handed to it. */
  const isTab = (spec: StaffSpec) => !spec.drums && (spec.tabPlaces !== undefined || (!spec.clef && clefChoices[spec.name] === 'tab'));
  const kindOf = (spec: StaffSpec): StaffKind => (isTab(spec) ? (tuningFor(spec.instrument).name === 'Bass' ? 'bassTab' : 'guitarTab') : chosenClef(spec));
  /** What each staff is called on the page and in the Layers menu, worked out on each render. */
  let titles = new Map<string, string>();
  const titleOf = (spec: StaffSpec) => titles.get(spec.id) ?? spec.name;
  const noteOf = (spec: StaffSpec, ref: string) => spec.notes.find((n) => n.ref === ref);

  function render() {
    specs = handlers.staves();
    titles = staffTitles(specs, (id) => kindOf(specOf(id)!));
    const selectedSpec = selected ? specOf(selected.staff) : undefined;
    if (selected && !(selectedSpec && !selectedSpec.hidden && noteOf(selectedSpec, selected.ref))) selected = null;
    renderLayersMenu();
    const visible = specs.filter((s) => !s.hidden);
    layouts.clear(); ghostStaff = null;
    // A selection only lasts while both of its corners are still on the page.
    const onPage = (corner: { staff: string; bar: number }) => visible.some((v) => v.id === corner.staff) && corner.bar < (visible[0]?.bars ?? 0);
    if (barRange && !(onPage(barRange.anchor) && onPage(barRange.focus))) barRange = null;
    if (!visible.length) {
      page = null;
      pageEl.innerHTML = specs.length ? '<p class="hint page-empty">Every layer is hidden. Tick one in the Layers menu to show it again.</p>' : '';
      pageEl.removeAttribute('aria-label');
      renderTools();
      return;
    }
    const style = getComputedStyle(pageEl);
    const width = Math.max(320, (pageEl.clientWidth || 900) - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0'));
    // The page is laid out at a wider width when zoomed out, then the whole drawing is scaled to fit.
    page = layOutPage(visible, width / view.zoom);
    page.layouts.forEach((l) => layouts.set(l.spec.id, l));
    pageEl.innerHTML = drawPage(page);
    pageEl.classList.toggle('select-mode', mode === 'select');
    pageEl.setAttribute('aria-label', `Score: ${visible.map(staffSummary).join('; ')}. Click a staff to add a note, drag a note to move it, or click one and use the arrow keys to move it and Delete to remove it.`);
    visible.forEach((s) => placePlayhead(s.id));
    renderTools();
  }

  function staffSummary(spec: StaffSpec): string {
    return `${titleOf(spec)}, ${spec.notes.length} note${spec.notes.length === 1 ? '' : 's'}${spec.muted ? ', muted' : ''}`;
  }

  /* ---------- the Layers menu ---------- */
  function renderLayersMenu() {
    const defaults = staffTitles(specs.map((s) => ({ ...s, label: undefined })), (id) => kindOf(specOf(id)!));
    els.showNamesToggle.checked = view.showNames;
    const keep = new Set(specs.map((s) => s.id));
    rows.forEach((r, id) => { if (!keep.has(id)) { r.row.remove(); rows.delete(id); } });
    specs.forEach((spec, i) => {
      const r = rows.get(spec.id) ?? makeRow(spec.id);
      if (els.layerRows.children[i] !== r.row) els.layerRows.insertBefore(r.row, els.layerRows.children[i] ?? null);
      r.show.checked = !spec.hidden; r.show.setAttribute('aria-label', `Show ${titleOf(spec)}`);
      r.show.title = spec.hidden ? `Show ${titleOf(spec)} on the page` : `Hide ${titleOf(spec)} from the page (it still plays)`;
      // The name box shows a name given here; otherwise it's empty, with what the staff is called (Treble, Bass) greyed in.
      if (document.activeElement !== r.title) r.title.value = spec.label ?? '';
      r.title.placeholder = defaults.get(spec.id) ?? '';
      r.title.setAttribute('aria-label', `Name of ${titleOf(spec)}`);
      r.title.title = 'Type a name for this layer. Leave it empty to call it by its clef.';
      r.detail.textContent = spec.detail;
      r.clefSelect.options[0].textContent = `Auto (${autoClef(spec, lastClefs[spec.name])})`;
      r.clefSelect.options[3].textContent = `${tuningFor(spec.instrument).name} tab`;
      r.clefSelect.value = clefChoices[spec.name] ?? 'auto';
      r.clefSelect.setAttribute('aria-label', `Clef for ${titleOf(spec)}`);
      // Drums have no clef choice or instrument menu: they always use the percussion clef and the drum kit.
      r.clefLabel.hidden = r.instrumentSelect.hidden = !!spec.drums;
      r.drumKit.hidden = !spec.drums;
      if (!spec.drums) setInstrumentOptions(r.instrumentSelect, spec);
      r.muteButton.setAttribute('aria-pressed', String(!!spec.muted));
      r.muteButton.setAttribute('aria-label', `Mute ${titleOf(spec)}`);
      r.muteButton.title = spec.muted ? `${titleOf(spec)} is muted: click to hear it again` : `Silence ${titleOf(spec)} when the score plays (it stays on the page)`;
      r.muteButton.lastChild!.textContent = spec.muted ? 'Muted' : 'Mute';
      r.row.classList.toggle('muted', !!spec.muted);
      r.removeButton.setAttribute('aria-label', `Remove ${titleOf(spec)}`); r.removeButton.title = `Remove ${titleOf(spec)} from the score`;
    });
    const shown = specs.filter((s) => !s.hidden).length;
    els.layersCount.textContent = specs.length ? `${shown} of ${specs.length} shown` : 'none yet';
  }

  function makeRow(id: string) {
    const row = document.createElement('div'); row.className = 'layer-row'; row.dataset.layer = id;
    const showLabel = document.createElement('label'); showLabel.className = 'layer-show';
    const show = document.createElement('input'); show.type = 'checkbox';
    show.addEventListener('change', () => handlers.setHidden(id, !show.checked));
    const names = document.createElement('span'); names.className = 'layer-names';
    const title = document.createElement('input'); title.type = 'text'; title.className = 'layer-title'; title.maxLength = 40; title.autocomplete = 'off';
    title.addEventListener('change', () => handlers.rename(id, title.value.trim()));
    // Enter keeps the name; Esc puts the old one back without closing the menu.
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); title.value = specOf(id)?.label ?? ''; title.blur(); }
      if (e.key === 'Enter') title.blur();
    });
    const detail = document.createElement('span'); detail.className = 'hint';
    names.append(title, detail);
    showLabel.append(show);
    const drumKit = document.createElement('span'); drumKit.className = 'hint drum-kit'; drumKit.textContent = 'Drum kit';
    const clefLabel = document.createElement('label'); clefLabel.className = 'clef-choice';
    const clefText = document.createElement('span'); clefText.className = 'label'; clefText.textContent = 'Clef';
    const clefSelect = document.createElement('select');
    clefSelect.title = 'Auto picks bass clef for low parts and treble for the rest. Tab shows which string and fret plays each note.';
    ([['auto', 'Auto'], ['treble', 'Treble'], ['bass', 'Bass'], ['tab', 'Guitar tab']] as [ClefChoice, string][]).forEach(([value, text]) => {
      const option = document.createElement('option'); option.value = value; option.textContent = text; clefSelect.appendChild(option);
    });
    clefSelect.addEventListener('change', () => setClef(id, clefSelect.value as ClefChoice));
    clefLabel.append(clefText, clefSelect);
    const removeButton = document.createElement('button'); removeButton.type = 'button'; removeButton.className = 'chip-x'; removeButton.textContent = '×';
    removeButton.addEventListener('click', () => handlers.removePart(id));
    const instrumentSelect = document.createElement('select'); instrumentSelect.className = 'instrument-choice';
    instrumentSelect.addEventListener('change', () => handlers.setInstrument(id, instrumentSelect.value));
    const muteButton = document.createElement('button'); muteButton.type = 'button'; muteButton.className = 'toggle mute-toggle';
    const led = document.createElement('span'); led.className = 'led';
    muteButton.append(led, document.createTextNode('Mute'));
    muteButton.addEventListener('click', () => handlers.setMuted(id, muteButton.getAttribute('aria-pressed') !== 'true'));
    row.append(showLabel, names, instrumentSelect, drumKit, clefLabel, muteButton, removeButton);
    const entry = { row, show, title, detail, instrumentSelect, drumKit, clefLabel, clefSelect, muteButton, removeButton };
    rows.set(id, entry);
    return entry;
  }

  /** Fills a staff's instrument menu once, then keeps its choice current; a tweaked sound shows as its own entry. */
  function setInstrumentOptions(select: HTMLSelectElement, spec: StaffSpec) {
    select.setAttribute('aria-label', `Instrument for ${titleOf(spec)}`);
    if (!select.options.length) {
      els.instruments.forEach((category) => {
        const group = document.createElement('optgroup'); group.label = category.name;
        category.presets.forEach((name) => { const o = document.createElement('option'); o.value = o.textContent = name; group.appendChild(o); });
        select.appendChild(group);
      });
    }
    select.querySelector('option.custom')?.remove();
    if (![...select.options].some((o) => o.value === spec.instrument)) {
      const custom = document.createElement('option'); custom.className = 'custom'; custom.value = custom.textContent = spec.instrument;
      select.prepend(custom);
    }
    select.value = spec.instrument;
  }

  function setClef(id: string, choice: ClefChoice) {
    const spec = specOf(id);
    if (!spec) return;
    if (choice === 'auto') delete clefChoices[spec.name]; else clefChoices[spec.name] = choice;
    try { localStorage.setItem(CLEF_STORAGE_KEY, JSON.stringify(clefChoices)); } catch { /* storage unavailable: the choice lasts until a refresh */ }
    render();
  }

  /** Notes the clef a whole staff's notes call for, saved for when it's emptied. (Play along's part of the piece doesn't count.) */
  function rememberClef(name: string, clef: Clef) {
    if (lastClefs[name] === clef) return;
    lastClefs[name] = clef;
    try { localStorage.setItem(LAST_CLEF_STORAGE_KEY, JSON.stringify(lastClefs)); } catch { /* storage unavailable: remembered until a refresh */ }
  }

  /* ---------- layout ---------- */
  /**
   * Lays the shown staves out in systems across `width`: the same bars per line for every
   * staff, so bar 5 of the drums sits right above bar 5 of the melody.
   */
  function layOutPage(visible: StaffSpec[], width: number): Page {
    // Names are left off the page unless switched on in the Layers menu; on a phone-sized page they're cut shorter to leave room for the bars.
    const nameChars = view.showNames ? Math.min(width < 520 ? 8 : NAME_MAX_CHARS, Math.max(...visible.map((s) => titleOf(s).length))) : 0;
    const x0 = Math.ceil(nameChars * NAME_CHAR_W + 10 + (visible.length > 1 ? BRACKET_W : 0));
    const inner = width - x0;
    // Every staff gets room for the widest key signature, so their bar lines line up.
    const header = CLEF_W + Math.max(0, ...visible.map((s) => keySignatureWidth(s.keySignature))) + 10;
    const firstHeader = header + TIME_W;
    const { bars, barSteps } = visible[0];
    const { pad, gap } = SPACINGS[view.spacing];
    // Each staff's clef and room above and below for notes far from it, the same on every system.
    const staves = visible.map((spec) => {
      const clef: Clef = spec.drums ? 'treble' : spec.clef ?? notationChoice(spec) ?? clefHeld.get(spec.id) ?? autoClef(spec, lastClefs[spec.name]);
      if (!spec.drums && spec.notes.length && spec.barOffset === undefined) rememberClef(spec.name, autoClef(spec));
      const written = notate(spec.notes, spec.barSteps, spec.bars, spec.beat);
      if (isTab(spec)) {
        // Tab: the strings, with room below them for the stems and beams.
        const tuning = tuningFor(spec.instrument);
        const tab = { tuning, places: spec.tabPlaces ?? fingerings(spec.notes, tuning, { lowest: view.lowestFrets }) };
        const layout: Layout = { spec, clef, lines: [], heads: [], bars: written, accidentals: written.map(() => new Map()), tab };
        return { layout, above: SP * Math.max(1.5, pad), below: TAB_STEM + SP * (1 + Math.min(pad, 2)) };
      }
      const bottom = BOTTOM_LINE[clef], top = bottom + 8;
      const steps = spec.notes.map((n) => stepOf(spec, n.midi));
      // Notes far above or below the staff always get room; otherwise the spacing setting decides.
      const above = Math.max(SP * pad, (Math.max(top, ...steps) - top) * HALF + SP * Math.min(pad, 2));
      const below = Math.max(SP * pad, (bottom - Math.min(bottom, ...steps)) * HALF + SP * Math.min(pad, 2));
      const accidentals = written.map((events) => (spec.drums ? new Map<number, Map<number, number>>() : barAccidentals(events, spec.keySignature)));
      return { layout: { spec, clef, lines: [], heads: [], bars: written, accidentals } as Layout, above, below };
    });
    // Each bar is as wide as its own notes need: its busiest beats, with notes, rests and accidentals not touching.
    const staffLayouts = staves.map((s) => s.layout);
    const needs = Array.from({ length: bars }, (_, bar) => spacingNeeds(staffLayouts, bar));
    const natural = needs.map((barNeeds) => naturalWidth(barSteps, barNeeds, MIN_EMPTY_STEP_W) + 2 * BAR_PAD);
    // Fill each line with as many bars as fit, then widen them in proportion so the line reaches the right edge.
    const systems: { firstBar: number; barCount: number; barsX: number; stretch: number }[] = [];
    for (let firstBar = 0; firstBar < bars;) {
      const barsX = firstBar === 0 ? firstHeader : header, room = inner - barsX - RIGHT_PAD;
      let barCount = 1, used = natural[firstBar];
      while (firstBar + barCount < bars && barCount < MAX_BARS_PER_LINE && used + natural[firstBar + barCount] <= room) used += natural[firstBar + barCount++];
      systems.push({ firstBar, barCount, barsX, stretch: room / used });
      firstBar += barCount;
    }
    // A short last line isn't pulled across the page: it's widened only as much as the lines above it.
    if (systems.length > 1) {
      const last = systems[systems.length - 1], above = systems.slice(0, -1);
      last.stretch = Math.min(last.stretch, above.reduce((a, sys) => a + sys.stretch, 0) / above.length);
    }
    let y = TOP_PAD;
    systems.forEach(({ firstBar, barCount, barsX, stretch }) => {
      const barEdges = [0];
      for (let b = 0; b < barCount; b++) barEdges.push(barEdges[b] + natural[firstBar + b] * stretch);
      const spacing = Array.from({ length: barCount }, (_, b) =>
        spaceSteps(barSteps, barEdges[b + 1] - barEdges[b] - 2 * BAR_PAD, needs[firstBar + b], MIN_EMPTY_STEP_W));
      staves.forEach(({ layout, above, below }) => {
        const height = above + staffHeight(layout) + below;
        layout.lines.push({ firstBar, barCount, top: y, height, topLineY: y + above, barsX, barEdges, spacing });
        y += height;
      });
      y += SP * gap;
    });
    return { x0, nameChars, width, height: y, zoom: view.zoom, layouts: staves.map((s) => s.layout) };
  }

  /**
   * How far each note or rest has to sit from the one before it on its staff, so that one's head, flag or
   * dot clears this one's head, rest or accidentals. Holds for every staff in the bar, since they share its spacing.
   */
  function spacingNeeds(staffLayouts: Layout[], bar: number): SpacingNeed[] {
    const needs: SpacingNeed[] = [];
    staffLayouts.forEach((layout) => {
      const events = layout.bars[bar] ?? [];
      const reaches = events.map((_, index) => eventReach(layout, events, index, bar));
      events.forEach((event, index) => {
        if (index === 0 || event.barRest) return;
        needs.push({ step: event.start, after: events[index - 1].start, distance: reaches[index - 1].right + SPACING_GAP + reaches[index].left });
      });
    });
    return needs;
  }

  /** How far a note or rest reaches left and right of where it's drawn, in pixels. */
  function eventReach(layout: Layout, events: NotationEvent[], index: number, bar: number): { left: number; right: number } {
    const event = events[index];
    if (!event.pitches.length) {
      const half = REST_HALF_W * SP;
      return { left: half, right: DOTTED.has(event.dur) ? SP * 1.1 + 2 : half };
    }
    const { spec } = layout;
    if (layout.tab) {
      // Tab: as wide as its widest fret number (in brackets where a tied note carries on), plus a flag on a lone eighth.
      const half = Math.max(...eventNotes(layout, event).map((n) => fretLabel(layout, n.ref, event.continued).length)) * TAB_DIGIT_W / 2 + 1;
      const beamed = beamGroups(events, spec.beat).some((group) => group.includes(index));
      return { left: half, right: event.dur < 4 && !beamed ? Math.max(half, FLAG_W * SP) : DOTTED.has(event.dur) ? Math.max(half, 6) : half };
    }
    const steps = event.pitches.map((m) => stepOf(spec, m)).sort((a, b) => a - b);
    // A chord with two notes a step apart puts one head beside the stem, on either side.
    const secondHead = steps.some((step, i) => i > 0 && step - steps[i - 1] === 1) ? HEAD_RX * 2 : 0;
    let left = HEAD_RX + secondHead, right = HEAD_RX + secondHead;
    const marks = layout.accidentals[bar]?.get(index);
    // Accidentals in a chord take up to two columns, a staff space apart.
    if (marks?.size) left += ACCIDENTAL_GAP + (.9 + (marks.size > 1 ? 1 : 0)) * SP;
    if (DOTTED.has(event.dur)) right = Math.max(right, HEAD_RX + 7);
    // A lone eighth or sixteenth on an up stem has a flag sticking out to the right.
    const beamed = beamGroups(events, spec.beat).some((group) => group.includes(index));
    const middle = BOTTOM_LINE[layout.clef] + 4;
    const up = spec.drums || steps.reduce((a, b) => a + b, 0) / steps.length < middle;
    if (event.dur < 4 && !beamed && up) right = Math.max(right, HEAD_RX + FLAG_W * SP);
    return { left, right };
  }

  /** From the top line to the bottom one: four staff spaces, or the strings of a tab. */
  const staffHeight = (layout: Layout) => (layout.tab ? (layout.tab.tuning.strings.length - 1) * TAB_SP : 4 * SP);
  /** The notes an event writes (tied notes carrying on into it included), by their place in the staff. */
  const eventNotes = (layout: Layout, event: NotationEvent) => layout.spec.notes.filter((n) => event.refs.includes(n.ref));
  /** A note's fret as written on the tab: in brackets where a tied note carries on, as tab shows held notes. */
  function fretLabel(layout: Layout, ref: string, continued?: boolean): string {
    const fret = String(layout.tab?.places.get(ref)?.fret ?? '');
    return continued ? `(${fret})` : fret;
  }
  /** Where string `string` (1 = highest) is drawn. */
  const stringY = (line: Line, string: number) => line.topLineY + (string - 1) * TAB_SP;
  const lineOfBar = (layout: Layout, bar: number) => layout.lines.find((l) => bar >= l.firstBar && bar < l.firstBar + l.barCount)!;
  const barX = (line: Line, bar: number) => line.barsX + line.barEdges[bar - line.firstBar];
  const barWidth = (line: Line, bar: number) => line.barEdges[bar - line.firstBar + 1] - line.barEdges[bar - line.firstBar];
  /** The bar on a line whose span holds `x`, or -1 left of the first or right of the last. */
  function barIndexAt(line: Line, x: number): number {
    const offset = x - line.barsX, { barEdges } = line;
    if (offset < 0 || offset >= barEdges[barEdges.length - 1]) return -1;
    return barEdges.findIndex((edge, i) => offset >= edge && offset < barEdges[i + 1]);
  }
  const spacingOf = (line: Line, bar: number) => line.spacing[bar - line.firstBar];
  const stepX = (line: Line, bar: number, step: number) => barX(line, bar) + BAR_PAD + spacingOf(line, bar).centers[step];
  /** The step whose band of the bar holds `x`, or -1 outside the bar's steps. */
  function stepAtX(line: Line, bar: number, x: number): number {
    const { edges } = spacingOf(line, bar), offset = x - barX(line, bar) - BAR_PAD;
    if (offset < 0 || offset >= edges[edges.length - 1]) return -1;
    return edges.findIndex((edge, i) => offset >= edge && offset < edges[i + 1]);
  }
  const lineEnd = (line: Line) => line.barsX + line.barEdges[line.barCount];
  const yOf = (layout: Layout, line: Line, step: number) => line.topLineY + (BOTTOM_LINE[layout.clef] + 8 - step) * HALF;

  /* ---------- drawing ---------- */
  /** The whole page (or the `part` of it from one height down): names and brackets in the margin, then every staff's lines, shifted right past the margin. */
  function drawPage(p: Page, part = { y: 0, height: p.height }): string {
    const out: string[] = [];
    const first = p.layouts[0], last = p.layouts[p.layouts.length - 1];
    first.lines.forEach((_, k) => {
      const top = first.lines[k].topLineY, bottom = last.lines[k].topLineY + staffHeight(last);
      if (p.layouts.length > 1) {
        // A bracket joins the system's staves, with the system's opening bar line beside it.
        const bx = p.x0 - BRACKET_W + 3;
        out.push(`<rect class="ink" x="${bx}" y="${top - 2}" width="3.4" height="${bottom - top + 4}" />`);
        out.push(`<path class="bracket-tip" d="M${bx} ${top - 2} Q${bx + 6} ${top - 3} ${bx + 10} ${top - 8}" />`);
        out.push(`<path class="bracket-tip" d="M${bx} ${bottom + 2} Q${bx + 6} ${bottom + 3} ${bx + 10} ${bottom + 8}" />`);
        out.push(`<line class="bar-line" x1="${p.x0 + 4}" x2="${p.x0 + 4}" y1="${top}" y2="${bottom}" />`);
      }
      if (p.nameChars) p.layouts.forEach((layout) => {
        const line = layout.lines[k], name = titleOf(layout.spec);
        const shown = name.length > p.nameChars ? `${name.slice(0, p.nameChars - 1)}…` : name;
        out.push(`<text class="part-name${layout.spec.muted ? ' muted' : ''}" x="${p.x0 - (p.layouts.length > 1 ? BRACKET_W : 0) - 4}" y="${line.topLineY + staffHeight(layout) / 2}">${escapeText(shown)}</text>`);
      });
    });
    out.push(`<g transform="translate(${p.x0} 0)">`);
    p.layouts.forEach((layout, i) => {
      out.push(`<g class="staff${layout.spec.muted ? ' muted' : ''}" data-staff="${layout.spec.id}">${draw(layout, i === 0)}</g>`);
    });
    out.push('</g>');
    return `<svg width="${p.width * p.zoom}" height="${part.height * p.zoom}" viewBox="0 ${part.y} ${p.width} ${part.height}" xmlns="http://www.w3.org/2000/svg">${out.join('')}</svg>`;
  }
  const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /** One staff's lines on every system; `topStaff` also gets the bar numbers. */
  function draw(layout: Layout, topStaff: boolean): string {
    const { spec, clef } = layout;
    const bottom = BOTTOM_LINE[clef], top = bottom + 8, middle = bottom + 4;
    const out: string[] = [];
    const selectedMidi = selected?.staff === spec.id ? noteOf(spec, selected.ref)?.midi : undefined;
    out.push(`<rect class="playhead" x="0" y="0" width="0" height="0" />`);
    const sel = barSelection();
    if (sel?.staves.includes(spec.id)) {
      // The selected bars get a shaded box, joined up with the staves above and below it in the selection.
      const first = sel.staves[0] === spec.id, last = sel.staves[sel.staves.length - 1] === spec.id;
      layout.lines.forEach((line) => {
        const a = Math.max(sel.firstBar, line.firstBar), b = Math.min(sel.lastBar, line.firstBar + line.barCount - 1);
        if (a > b) return;
        const y0 = first ? line.topLineY - SP * 1.5 : line.top, y1 = last ? line.topLineY + staffHeight(layout) + SP * 1.5 : line.top + line.height;
        out.push(`<rect class="bar-sel" x="${barX(line, a)}" y="${y0}" width="${barX(line, b) + barWidth(line, b) - barX(line, a)}" height="${y1 - y0}" />`);
      });
    }
    if (layout.tab) { drawTab(layout, layout.tab, topStaff, out); return out.join(''); }

    layout.lines.forEach((line) => {
      const yTop = line.topLineY, x1 = lineEnd(line);
      for (let i = 0; i < 5; i++) out.push(`<line class="staff-line" x1="4" x2="${x1}" y1="${yTop + i * SP}" y2="${yTop + i * SP}" />`);
      out.push(`<line class="bar-line" x1="4" x2="4" y1="${yTop}" y2="${yTop + 4 * SP}" />`);
      // Clef: two bars for drums; the treble clef curls around the G line; the bass clef's dots sit around the F line.
      out.push(spec.drums
        ? `<rect class="ink" x="13" y="${yTop + SP}" width="3.2" height="${2 * SP}" /><rect class="ink" x="19" y="${yTop + SP}" width="3.2" height="${2 * SP}" />`
        : clef === 'treble'
        ? `<text class="glyph" x="8" y="${yTop + 3 * SP}" font-size="${SP * 4}">\u{1D11E}</text>`
        : `<text class="glyph" x="8" y="${yTop + SP * 3.33}" font-size="${SP * 4}">\u{1D122}</text>`);
      // Key signature, in the standard places: sharps F C G D A E B from the top line, flats B E A D G C F
      // from the middle line (treble clef steps, moved down two octaves for bass clef).
      const places = spec.keySignature > 0 ? KEY_SHARP_STEPS : KEY_FLAT_STEPS;
      for (let i = 0; i < Math.abs(spec.keySignature); i++) {
        const step = places[i] - (clef === 'bass' ? 14 : 0);
        out.push(accidentalShape(CLEF_W + 9 + i * (spec.keySignature > 0 ? KEY_SHARP_W : KEY_FLAT_W), yOf(layout, line, step), spec.keySignature > 0 ? 1 : -1));
      }
      if (line.firstBar === 0) {
        // Each number fills half the staff: the top one sits on the middle line, the bottom one on the bottom line.
        const [num, den] = spec.timeSignature.split('/');
        const tx = line.barsX - TIME_W / 2 - 4;
        out.push(`<text class="time-sig" x="${tx}" y="${yTop + 2 * SP}" font-size="${TIME_SIG_SIZE}">${num}</text>`);
        out.push(`<text class="time-sig" x="${tx}" y="${yTop + 4 * SP}" font-size="${TIME_SIG_SIZE}">${den}</text>`);
      }
      // Every line but the first is numbered; so is the first, when the staff starts partway through the score.
      if (topStaff && (line.firstBar > 0 || spec.barOffset)) {
        out.push(`<text class="bar-number" x="${line.barsX}" y="${yTop - SP * 1.4}">${line.firstBar + 1 + (spec.barOffset ?? 0)}</text>`);
      }
      for (let b = 0; b < line.barCount; b++) {
        const bar = line.firstBar + b, xEnd = line.barsX + line.barEdges[b + 1];
        const last = bar === spec.bars - 1;
        if (last) {
          // The final bar line: thin then thick.
          out.push(`<line class="bar-line" x1="${xEnd - 6}" x2="${xEnd - 6}" y1="${yTop}" y2="${yTop + 4 * SP}" />`);
          out.push(`<rect class="thick-bar" x="${xEnd - 3}" y="${yTop}" width="3" height="${4 * SP}" />`);
        } else {
          out.push(`<line class="bar-line" x1="${xEnd}" x2="${xEnd}" y1="${yTop}" y2="${yTop + 4 * SP}" />`);
        }
      }
    });

    layout.heads = [];
    const { bars } = layout;
    const flat: { bar: number; event: NotationEvent; x: number }[] = [];
    bars.forEach((events, bar) => {
      if (!events.length) return; // a bar on a line that isn't being drawn (see printLines)
      const line = lineOfBar(layout, bar);
      const barAcc = layout.accidentals[bar];
      const beams = beamGroups(events, spec.beat);
      const beamed = new Map<number, number[]>();
      beams.forEach((g) => g.forEach((i) => beamed.set(i, g)));
      const stemInfo = new Map<number, { up: boolean; x: number; ends: [number, number] }>();

      // Stem direction for each beam group comes from all its notes together.
      const groupUp = new Map<number[], boolean>();
      beams.forEach((g) => {
        const all = g.flatMap((i) => events[i].pitches.map((m) => stepOf(spec, m)));
        groupUp.set(g, all.reduce((a, b) => a + b, 0) / all.length < middle);
      });

      events.forEach((event, i) => {
        const x = event.barRest ? barX(line, bar) + barWidth(line, bar) / 2 : stepX(line, bar, event.start);
        flat.push({ bar, event, x });
        if (!event.pitches.length) { out.push(rest(line, x, event)); return; }
        const spellings = event.pitches.map((m) => ({ midi: m, ...(spec.drums ? { step: stepOf(spec, m), alter: 0 } : spell(m, spec.keySignature)) }))
          .sort((a, b) => a.step - b.step);
        const avg = spellings.reduce((a, s) => a + s.step, 0) / spellings.length;
        const group = beamed.get(i);
        // Drum parts are written as one voice with every stem up.
        const up = spec.drums || (group ? groupUp.get(group)! : avg < middle);
        const hollow = event.dur >= 8;

        // Heads a step apart sit on opposite sides of the stem.
        const order = up ? [...spellings] : [...spellings].reverse();
        let prevStep: number | null = null, prevShifted = false;
        const placed = order.map((s) => {
          const shifted = prevStep !== null && Math.abs(s.step - prevStep) === 1 && !prevShifted;
          prevStep = s.step; prevShifted = shifted;
          return { ...s, hx: x + (shifted ? (up ? 1 : -1) * (HEAD_RX * 2 - 1) : 0) };
        });
        let accOffset = 0;
        [...placed].sort((a, b) => b.step - a.step).forEach((s) => {
          const y = yOf(layout, line, s.step);
          // Ledger lines above or below the staff.
          for (let l = top + 2; l <= s.step; l += 2) out.push(ledger(x, yOf(layout, line, l)));
          for (let l = bottom - 2; l >= s.step; l -= 2) out.push(ledger(x, yOf(layout, line, l)));
          // An accidental shows when the note differs from the key signature or an earlier note in the bar.
          if (barAcc.get(i)?.has(s.midi)) {
            // Accidentals in a chord alternate between two columns so tall ones a third apart don't collide.
            out.push(accidentalShape(x - HEAD_RX - ACCIDENTAL_GAP - ACCIDENTAL_RIGHT[s.alter] * SP - accOffset, y, s.alter));
            accOffset = accOffset ? 0 : SP;
          }
          const refs = spec.notes.filter((n) => event.refs.includes(n.ref) && n.midi === s.midi).map((n) => n.ref);
          const isSelected = selectedMidi === s.midi && !!selected && refs.includes(selected.ref);
          const isFollow = refs.some((r) => follow.get(spec.id)?.has(r));
          const marks = (isSelected ? ' sel' : '') + (isFollow ? ' follow' : '');
          const drum = spec.drums ? drumOf(s.midi) : undefined;
          if (drum?.head === 'x') {
            // Cymbals and claps get an × instead of a round head; an open hat also gets a small "o" above.
            const r = HEAD_RX * .8;
            out.push(`<path class="head xhead${marks}" d="M${s.hx - r} ${y - r}L${s.hx + r} ${y + r}M${s.hx - r} ${y + r}L${s.hx + r} ${y - r}" />`);
            if (drum.open && !event.continued) out.push(`<circle class="open-mark" cx="${s.hx + HEAD_RX - .7}" cy="${y - STEM - SP * 1.2}" r="2.6" />`);
          } else out.push(`<ellipse class="head${hollow ? ' hollow' : ''}${marks}" cx="${s.hx}" cy="${y}" rx="${event.dur === 16 ? HEAD_RX * 1.25 : HEAD_RX}" ry="${HEAD_RY}" transform="rotate(${event.dur === 16 ? 0 : -20} ${s.hx} ${y})" />`);
          if (DOTTED.has(event.dur)) out.push(`<circle class="ink" cx="${x + HEAD_RX + 5}" cy="${(s.step - bottom) % 2 === 0 ? y - HALF : y}" r="1.6" />`);
          layout.heads.push({ refs, midi: s.midi, x: s.hx, y });
        });

        if (event.dur < 16) {
          const lowY = yOf(layout, line, spellings[0].step), highY = yOf(layout, line, spellings[spellings.length - 1].step);
          const sx = up ? x + HEAD_RX - .7 : x - HEAD_RX + .7;
          const midY = yOf(layout, line, middle);
          // A stem is 3½ spaces long, and always reaches the middle line.
          const tip = up ? Math.min(highY - STEM, midY) : Math.max(lowY + STEM, midY);
          stemInfo.set(i, { up, x: sx, ends: [up ? lowY : highY, tip] });
          if (!group) {
            out.push(`<line class="stem" x1="${sx}" x2="${sx}" y1="${up ? lowY : highY}" y2="${tip}" />`);
            if (event.dur < 4) out.push(flags(sx, tip, up, event.dur === 1 ? 2 : 1));
          }
        }
      });

      // Beams: one flat bar across the group's stems, and a second for sixteenths.
      beams.forEach((g) => {
        const infos = g.map((i) => stemInfo.get(i)!);
        const up = infos[0].up;
        const beamY = up ? Math.min(...infos.map((s) => s.ends[1])) : Math.max(...infos.map((s) => s.ends[1]));
        infos.forEach((s) => out.push(`<line class="stem" x1="${s.x}" x2="${s.x}" y1="${s.ends[0]}" y2="${beamY}" />`));
        const thick = SP * .5, dir = up ? 1 : -1;
        out.push(beam(infos[0].x, infos[infos.length - 1].x, beamY, thick, up));
        g.forEach((idx, k) => {
          if (events[idx].dur !== 1) return;
          const y2 = beamY + dir * SP * .8, x = infos[k].x;
          const nextIs16 = k + 1 < g.length && events[g[k + 1]].dur === 1, prevIs16 = k > 0 && events[g[k - 1]].dur === 1;
          if (nextIs16) out.push(beam(x, infos[k + 1].x, y2, thick, up));
          else if (!prevIs16) out.push(beam(k === 0 ? x : x - SP, k === 0 ? x + SP : x, y2, thick, up));
        });
      });
    });

    // Ties: an arc from each held note to where it carries on, curving away from the stems.
    flat.forEach((item, i) => {
      if (!item.event.tie) return;
      const next = flat[i + 1];
      const line = lineOfBar(layout, item.bar), sameLine = next && lineOfBar(layout, next.bar) === line;
      const endX = sameLine ? next.x - HEAD_RX - 1 : lineEnd(line) - 2;
      item.event.pitches.forEach((m) => {
        const s = stepOf(spec, m), y = yOf(layout, line, s);
        const below = s < middle ? 1 : -1;
        const x0 = item.x + HEAD_RX + 1, y0 = y + below * HALF * .9, bulge = below * SP * .9;
        out.push(`<path class="tie" d="M${x0} ${y0} Q${(x0 + endX) / 2} ${y0 + bulge} ${endX} ${y0}" />`);
      });
    });

    out.push(`<ellipse class="ghost" cx="-50" cy="-50" rx="${HEAD_RX}" ry="${HEAD_RY}" />`);
    return out.join('');
  }

  /** A tab staff: its strings, then each note's fret number on its string, with the rhythm's stems and beams below. */
  function drawTab(layout: Layout, tab: NonNullable<Layout['tab']>, topStaff: boolean, out: string[]) {
    const { spec } = layout, strings = tab.tuning.strings.length, height = staffHeight(layout);
    const selectedRef = selected?.staff === spec.id ? selected.ref : undefined;
    layout.lines.forEach((line) => {
      const yTop = line.topLineY, x1 = lineEnd(line), yBottom = yTop + height;
      for (let i = 0; i < strings; i++) out.push(`<line class="staff-line" x1="4" x2="${x1}" y1="${yTop + i * TAB_SP}" y2="${yTop + i * TAB_SP}" />`);
      out.push(`<line class="bar-line" x1="4" x2="4" y1="${yTop}" y2="${yBottom}" />`);
      // "TAB" written down the start of each line, where a staff has its clef.
      ['T', 'A', 'B'].forEach((letter, i) => out.push(`<text class="tab-clef" x="18" y="${yTop + height / 2 + (i - 1) * height * .3}" font-size="${height * .24}">${letter}</text>`));
      if (line.firstBar === 0) {
        const [num, den] = spec.timeSignature.split('/');
        const tx = line.barsX - TIME_W / 2 - 4, size = height * .55;
        out.push(`<text class="time-sig tab-time" x="${tx}" y="${yTop + height * .27}" font-size="${size}">${num}</text>`);
        out.push(`<text class="time-sig tab-time" x="${tx}" y="${yTop + height * .75}" font-size="${size}">${den}</text>`);
      }
      if (topStaff && (line.firstBar > 0 || spec.barOffset)) {
        out.push(`<text class="bar-number" x="${line.barsX}" y="${yTop - SP * 1.4}">${line.firstBar + 1 + (spec.barOffset ?? 0)}</text>`);
      }
      for (let b = 0; b < line.barCount; b++) {
        const xEnd = line.barsX + line.barEdges[b + 1];
        if (line.firstBar + b === spec.bars - 1) {
          out.push(`<line class="bar-line" x1="${xEnd - 6}" x2="${xEnd - 6}" y1="${yTop}" y2="${yBottom}" />`);
          out.push(`<rect class="thick-bar" x="${xEnd - 3}" y="${yTop}" width="3" height="${height}" />`);
        } else out.push(`<line class="bar-line" x1="${xEnd}" x2="${xEnd}" y1="${yTop}" y2="${yBottom}" />`);
      }
    });

    layout.heads = [];
    layout.bars.forEach((events, bar) => {
      if (!events.length) return; // a bar on a line that isn't being drawn (see printLines)
      const line = lineOfBar(layout, bar);
      const stemTop = line.topLineY + height + SP * .5;
      const beams = beamGroups(events, spec.beat), beamed = new Set(beams.flat());
      const stemX = new Map<number, number>();
      events.forEach((event, i) => {
        const x = event.barRest ? barX(line, bar) + barWidth(line, bar) / 2 : stepX(line, bar, event.start);
        if (!event.pitches.length) { out.push(rest(line, x, event, line.topLineY + height / 2)); return; }
        eventNotes(layout, event).forEach((note) => {
          const place = tab.places.get(note.ref);
          if (!place) return;
          const y = stringY(line, place.string), label = fretLabel(layout, note.ref, event.continued), w = label.length * TAB_DIGIT_W + 3;
          const off = place.octaves !== 0 || place.clash;
          const marks = (selectedRef === note.ref ? ' sel' : '') + (follow.get(spec.id)?.has(note.ref) ? ' follow' : '') + (off ? ' off-range' : '');
          const why = place.clash ? 'No string left for this note: it shares one with another note of the chord'
            : place.octaves > 0 ? `Too low for ${tab.tuning.name.toLowerCase()}: shown ${place.octaves === 1 ? 'an octave' : `${place.octaves} octaves`} up`
            : place.octaves < 0 ? `Too high for ${tab.tuning.name.toLowerCase()}: shown ${place.octaves === -1 ? 'an octave' : `${-place.octaves} octaves`} down` : '';
          // A gap in the string behind the number, so the number reads clearly.
          out.push(`<rect class="tab-gap" x="${x - w / 2}" y="${y - TAB_FONT * .55}" width="${w}" height="${TAB_FONT * 1.1}" />`);
          out.push(`<text class="tab-num${marks}" x="${x}" y="${y}" font-size="${TAB_FONT}">${label}${why ? `<title>${why}</title>` : ''}</text>`);
          layout.heads.push({ refs: [note.ref], midi: note.midi, x, y });
        });
        // Whole notes have no stem; halves get a short one, so they look different from quarters.
        if (event.dur >= 16) return;
        const tip = stemTop + (event.dur >= 8 ? TAB_HALF_STEM : TAB_STEM);
        stemX.set(i, x);
        if (!beamed.has(i)) {
          out.push(`<line class="stem" x1="${x}" x2="${x}" y1="${stemTop}" y2="${tip}" />`);
          if (event.dur < 4) out.push(flags(x, tip, false, event.dur === 1 ? 2 : 1));
        }
        if (DOTTED.has(event.dur)) out.push(`<circle class="ink" cx="${x + 4}" cy="${tip - SP * .5}" r="1.6" />`);
      });
      beams.forEach((g) => {
        const xs = g.map((i) => stemX.get(i)!), beamY = stemTop + TAB_STEM, thick = SP * .5;
        xs.forEach((x) => out.push(`<line class="stem" x1="${x}" x2="${x}" y1="${stemTop}" y2="${beamY}" />`));
        out.push(beam(xs[0], xs[xs.length - 1], beamY, thick, false));
        g.forEach((idx, k) => {
          if (events[idx].dur !== 1) return;
          const y2 = beamY - SP * .8, x = xs[k];
          const nextIs16 = k + 1 < g.length && events[g[k + 1]].dur === 1, prevIs16 = k > 0 && events[g[k - 1]].dur === 1;
          if (nextIs16) out.push(beam(x, xs[k + 1], y2, thick, false));
          else if (!prevIs16) out.push(beam(k === 0 ? x : x - SP, k === 0 ? x + SP : x, y2, thick, false));
        });
      });
    });
    out.push(`<text class="ghost tab-ghost" x="-50" y="-50" font-size="${TAB_FONT}">0</text>`);
  }

  const ledger = (x: number, y: number) => `<line class="ledger" x1="${x - HEAD_RX - 4}" x2="${x + HEAD_RX + 4}" y1="${y}" y2="${y}" />`;
  /**
   * A sharp, flat or natural, drawn by hand in printed-music proportions rather than taken from the font,
   * whose flat is stubby and whose sharp is tall and narrow. Used both in key signatures and beside notes,
   * so the two match. Sizes are in staff spaces (SP), with (x, y) at the middle of the accidental's width
   * and of the line or space it belongs to.
   */
  function accidentalShape(x: number, y: number, alter: number): string {
    // Builds an SVG path from points given in staff spaces from (ox, y).
    const at = (ox: number, points: [number, number][]) => points.map(([px, py]) => `${(ox + px * SP).toFixed(2)} ${(y + py * SP).toFixed(2)}`);
    // Every outline is traced clockwise, so where a bar crosses an upright the overlap stays filled.
    const upright = (left: number, sx: number, top: number, bottom: number, stem = .1) =>
      `M${at(left, [[sx - stem / 2, top], [sx + stem / 2, top], [sx + stem / 2, bottom], [sx - stem / 2, bottom]]).join(' L')} Z`;
    // A thick bar rising to the right, whose middle sits at cy - bar / 2.
    const risingBar = (left: number, width: number, cy: number, bar: number, rise: number) =>
      `M${at(left, [[0, cy + rise / 2 - bar], [width, cy - rise / 2 - bar], [width, cy - rise / 2], [0, cy + rise / 2]]).join(' L')} Z`;
    if (alter > 0) {
      // A sharp: two thin uprights, the right one set a little higher, crossed by two thick rising bars
      // half a space above and below its line or space.
      const width = .85, left = x - width / 2 * SP;
      const d = [upright(left, .22, -1.05, 1.3), upright(left, .63, -1.3, 1.05), ...[-.33, .64].map((cy) => risingBar(left, width, cy, .28, .2))];
      return `<path class="ink accidental" d="${d.join(' ')}" />`;
    }
    if (alter === 0) {
      // A natural: the left upright rises above, the right one drops below, joined by two thick rising bars
      // that box in its line or space.
      const width = .55, left = x - width / 2 * SP;
      const d = [upright(left, .05, -1.35, .55), upright(left, .5, -.55, 1.35), ...[-.32, .56].map((cy) => risingBar(left, width, cy, .26, .15))];
      return `<path class="ink accidental" d="${d.join(' ')}" />`;
    }
    // A flat: a thin stem rising about two staff spaces, and a bowl one space tall that hangs just below its
    // line or space, thick on the right and fine where it meets the stem at the top.
    const stemX = x - .35 * SP;
    const [b0, o1, o2, o3, o4, o5, o6] = at(stemX, [[0, .67], [.55, .35], [.95, .05], [.78, -.25], [.62, -.5], [.18, -.47], [0, -.12]]);
    const [i0, j1, j2, j3, j4, j5, j6] = at(stemX, [[0, .5], [.35, .3], [.62, .05], [.56, -.17], [.48, -.33], [.2, -.3], [0, -.02]]);
    // The bowl is its own even-odd path so its hole stays open without cutting into the stem where they overlap.
    return `<g class="accidental"><path class="ink" d="${upright(stemX, 0, -1.75, .67, .11)}" />`
      + `<path class="ink" fill-rule="evenodd" d="M${b0} C${o1} ${o2} ${o3} C${o4} ${o5} ${o6} Z M${i0} C${j1} ${j2} ${j3} C${j4} ${j5} ${j6} Z" /></g>`;
  }
  function beam(xa: number, xb: number, y: number, thick: number, up: boolean) {
    const y2 = up ? y + thick : y - thick;
    return `<path class="ink" d="M${xa - .7} ${y} L${xb + .7} ${y} L${xb + .7} ${y2} L${xa - .7} ${y2}Z" />`;
  }
  function flags(x: number, tip: number, up: boolean, count: number) {
    let d = '';
    for (let i = 0; i < count; i++) {
      const y = tip + (up ? 1 : -1) * i * SP * .85, s = up ? 1 : -1;
      d += `M${x} ${y} C${x + SP * .2} ${y + s * SP * 1.2} ${x + SP * 1.6} ${y + s * SP * 1.5} ${x + SP * 1} ${y + s * SP * 3}`;
    }
    return `<path class="flag" d="${d}" />`;
  }
  function rest(line: Line, x: number, event: NotationEvent, middleY = line.topLineY + 2 * SP) {
    const value = event.barRest ? 16 : event.dur;
    // Whole rests hang from the fourth line, half rests sit on the middle line; the others centre on the staff.
    const y = value === 16 ? middleY - SP : value >= 8 ? middleY : middleY + SP * .1;
    const dot = DOTTED.has(value) ? `<circle class="ink" cx="${x + SP * 1.1}" cy="${middleY - HALF}" r="1.6" />` : '';
    return `<text class="glyph rest" x="${x}" y="${y}" font-size="${SP * 4}" text-anchor="middle" dominant-baseline="${value >= 8 ? 'auto' : 'central'}">${REST_GLYPH[value]}</text>${dot}`;
  }

  /* ---------- playhead ---------- */
  function placePlayhead(id: string) {
    const layout = layouts.get(id), rect = staffGroup(id)?.querySelector<SVGRectElement>('.playhead');
    if (!layout || !rect) return;
    const step = playheads.get(id);
    if (step === null || step === undefined) { rect.setAttribute('width', '0'); return; }
    const bar = Math.floor(step / layout.spec.barSteps), line = lineOfBar(layout, bar);
    if (!line) { rect.setAttribute('width', '0'); return; }
    const { edges } = spacingOf(line, bar), within = step - bar * layout.spec.barSteps;
    rect.setAttribute('x', String(barX(line, bar) + BAR_PAD + edges[within])); rect.setAttribute('width', String(edges[within + 1] - edges[within]));
    rect.setAttribute('y', String(line.topLineY - SP * 2)); rect.setAttribute('height', String(staffHeight(layout) + SP * 4));
  }
  /** Shows where playback is on each staff (a step counted from the start of the staff), or hides it with null. */
  function setPlayheads(steps: Map<string, number | null>) {
    steps.forEach((step, id) => { if (playheads.get(id) !== step) { playheads.set(id, step); placePlayhead(id); } });
  }

  const staffGroup = (id: string) => pageEl.querySelector<SVGGElement>(`g.staff[data-staff="${id}"]`);

  /* ---------- editing ---------- */
  /** Where the pointer is on the page, measured from the staves' left edge (past the name margin). */
  function pointIn(e: { clientX: number; clientY: number }) {
    const svg = pageEl.querySelector('svg')!.getBoundingClientRect(), zoom = page?.zoom ?? 1;
    return { x: (e.clientX - svg.left) / zoom - (page?.x0 ?? 0), y: (e.clientY - svg.top) / zoom };
  }
  /** The shown staff whose band of the page the point is in. */
  const staffAt = (p: { y: number }) => page?.layouts.find((l) => l.lines.some((line) => p.y >= line.top && p.y < line.top + line.height));
  function headAt(layout: Layout, p: { x: number; y: number }) {
    let best: Layout['heads'][number] | null = null, bestD = Infinity;
    layout.heads.forEach((h) => {
      const dx = Math.abs(h.x - p.x), dy = Math.abs(h.y - p.y);
      if (dx <= SP * 1.1 && dy <= HALF * 1.3 && dx + dy < bestD) { best = h; bestD = dx + dy; }
    });
    return best as Layout['heads'][number] | null;
  }
  /** The bar under the pointer on a staff: the nearest bar of that line, so the margins count too. Null between staves. */
  function barAt(layout: Layout, p: { x: number; y: number }): number | null {
    const line = layout.lines.find((l) => p.y >= l.top && p.y < l.top + l.height);
    if (!line) return null;
    const k = barIndexAt(line, p.x);
    if (k >= 0) return line.firstBar + k;
    return p.x < line.barsX ? line.firstBar : line.firstBar + line.barCount - 1;
  }

  /** The selected bars as the staves they cover (top to bottom) and the first and last bar, or null. */
  function barSelection(): { staves: string[]; firstBar: number; lastBar: number } | null {
    if (!barRange || !page) return null;
    const ids = page.layouts.map((l) => l.spec.id);
    const a = ids.indexOf(barRange.anchor.staff), b = ids.indexOf(barRange.focus.staff);
    if (a < 0 || b < 0) return null;
    return {
      staves: ids.slice(Math.min(a, b), Math.max(a, b) + 1),
      firstBar: Math.min(barRange.anchor.bar, barRange.focus.bar), lastBar: Math.max(barRange.anchor.bar, barRange.focus.bar),
    };
  }

  /** Selects bar `bar` (counting from 0) on the staves from `top` down to `bottom`, in Select mode. */
  function selectBars(top: string, bottom: string, bar: number) {
    if (mode !== 'select') return;
    barRange = { anchor: { staff: top, bar }, focus: { staff: bottom, bar } };
    render();
  }

  function setMode(next: 'write' | 'select') {
    mode = next;
    // Each mode keeps to its own kind of selection.
    if (mode === 'select') selected = null; else barRange = null;
    showGhost(null, null);
    render();
  }

  /** The step and pitch under the pointer, or null if it isn't over the bars. */
  /** Where a note would go under the pointer, its start rounded down to a multiple of `grid` steps in the bar. */
  function targetAt(layout: Layout, p: { x: number; y: number }, grid: number): Target | null {
    const { spec } = layout;
    const line = layout.lines.find((l) => p.y >= l.top && p.y < l.top + l.height);
    if (!line) return null;
    const k = barIndexAt(line, p.x);
    if (k < 0) return null;
    const bar = line.firstBar + k;
    const fine = stepAtX(line, bar, p.x);
    if (fine < 0) return null;
    const step = Math.floor(fine / grid) * grid;
    if (layout.tab) {
      // On tab, the nearest string, played open: typing a number then sets the fret.
      const { strings } = layout.tab.tuning;
      const string = Math.max(1, Math.min(strings.length, Math.round((p.y - line.topLineY) / TAB_SP) + 1));
      return { pos: bar * spec.barSteps + step, midi: strings[string - 1], string };
    }
    const top = BOTTOM_LINE[layout.clef] + 8;
    const staffStep = Math.max(top - 22, Math.min(top + 14, Math.round((line.topLineY - p.y) / HALF) + top));
    return { pos: bar * spec.barSteps + step, midi: spec.drums ? drumAtStep(staffStep).midi : pitchAtStep(staffStep, spec.keySignature) };
  }
  /** Shows the ghost note at `target` on staff `id`, or hides it with a null id or target. */
  function showGhost(id: string | null, target: Target | null) {
    // The ghost is a note head on a staff (placed by cx) and a "0" on tab (placed by x).
    const hide = (ghost: Element | null | undefined) => { ghost?.setAttribute('cx', '-50'); ghost?.setAttribute('x', '-50'); };
    if (ghostStaff && ghostStaff !== id) hide(staffGroup(ghostStaff)?.querySelector('.ghost'));
    ghostStaff = id;
    const layout = id ? layouts.get(id) : undefined, ghost = id ? staffGroup(id)?.querySelector<SVGElement>('.ghost') : null;
    if (!layout || !ghost) return;
    if (!target) { hide(ghost); return; }
    const bar = Math.floor(target.pos / layout.spec.barSteps), line = lineOfBar(layout, bar);
    const x = stepX(line, bar, target.pos - bar * layout.spec.barSteps);
    if (layout.tab) { ghost.setAttribute('x', String(x)); ghost.setAttribute('y', String(stringY(line, target.string ?? 1))); return; }
    const y = yOf(layout, line, stepOf(layout.spec, target.midi));
    ghost.setAttribute('cx', String(x)); ghost.setAttribute('cy', String(y));
    ghost.setAttribute('transform', `rotate(-20 ${x} ${y})`);
  }

  function select(staff: string, ref: string | null) {
    selected = ref === null ? null : { staff, ref };
    render();
  }

  function bindPage() {
    const staff = pageEl;
    staff.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !page) return;
      const p = pointIn(e), layout = staffAt(p);
      if (mode === 'select') {
        e.preventDefault(); staff.focus({ preventScroll: true });
        const bar = layout ? barAt(layout, p) : null;
        if (!layout || bar === null) { barRange = null; render(); return; }
        const corner = { staff: layout.spec.id, bar };
        // Shift-click stretches the selection from where it started; a plain click starts a new one.
        barRange = e.shiftKey && barRange ? { anchor: barRange.anchor, focus: corner } : { anchor: corner, focus: corner };
        selecting = e.pointerId; staff.setPointerCapture(e.pointerId);
        render();
        return;
      }
      if (!layout) return;
      const id = layout.spec.id;
      e.preventDefault(); staff.focus({ preventScroll: true });
      clefHeld.set(id, layout.clef);
      const head = headAt(layout, p);
      let ref: string | null;
      if (head) {
        ref = selected?.staff === id && head.refs.includes(selected.ref) ? selected.ref : head.refs[0];
        if (lastPress?.staff === id && lastPress.ref === ref && e.timeStamp - lastPress.time < DOUBLE_CLICK_MS) {
          lastPress = null; removeSelected(id, ref); return;
        }
        lastPress = { staff: id, ref, time: e.timeStamp };
        handlers.audition(id, head.midi);
      } else {
        const target = targetAt(layout, p, placementGrid(currentLength(), layout.spec.barSteps));
        if (!target) { select(id, null); return; }
        ref = handlers.add(id, target.pos, target.midi, currentLength(), target.string);
        if (ref) handlers.audition(id, target.midi);
      }
      if (!ref) return;
      drag = { staff: id, ref, pointerId: e.pointerId, changed: !head };
      staff.setPointerCapture(e.pointerId);
      showGhost(id, null);
      select(id, ref);
    });
    staff.addEventListener('pointermove', (e) => {
      if (!page) return;
      const p = pointIn(e);
      if (mode === 'select') {
        if (selecting !== e.pointerId || !barRange) return;
        const layout = staffAt(p) ?? layouts.get(barRange.focus.staff), bar = layout ? barAt(layout, p) : null;
        if (!layout || bar === null || (layout.spec.id === barRange.focus.staff && bar === barRange.focus.bar)) return;
        barRange.focus = { staff: layout.spec.id, bar };
        render();
        return;
      }
      if (!drag || drag.pointerId !== e.pointerId) {
        const over = staffAt(p);
        // Over a note, the ghost would hide it, so it only shows over empty places.
        showGhost(over?.spec.id ?? null, over && !headAt(over, p) ? targetAt(over, p, placementGrid(currentLength(), over.spec.barSteps)) : null);
        return;
      }
      const id = drag.staff, layout = layouts.get(id);
      if (!layout) return;
      const note = noteOf(layout.spec, drag.ref);
      // A dragged note keeps to the grid of its own length; one already off that grid (a recorded note) moves freely.
      const grid = note ? placementGrid(note.len, layout.spec.barSteps) : 1;
      let target = targetAt(layout, p, note && note.pos % layout.spec.barSteps % grid === 0 ? grid : 1);
      if (!target || !note) return;
      const place = layout.tab?.places.get(drag.ref);
      if (layout.tab && place) {
        // On tab, dragging up or down moves the note to another string at the same pitch, if that string can play it
        // (not with lowest frets on, which puts every note on its lowest fret whatever string it's dragged to).
        const string = !view.lowestFrets && target.string !== place.string && place.octaves === 0 && fretOn(layout.tab.tuning, target.string!, note.midi) !== null ? target.string : place.string;
        target = { pos: target.pos, midi: note.midi, string };
      }
      if (target.pos === note.pos && target.midi === note.midi && target.string === place?.string) return;
      const moved = handlers.move(id, drag.ref, target.pos, target.midi, target.string);
      if (!moved) return;
      if (target.midi !== note.midi || target.string !== place?.string) handlers.audition(id, target.midi);
      drag.ref = moved; drag.changed = true; lastPress = null;
      select(id, moved);
    });
    const endDrag = (e: PointerEvent) => {
      if (selecting === e.pointerId) selecting = null;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const changed = drag.changed; drag = null;
      if (changed) handlers.committed();
    };
    staff.addEventListener('pointerup', endDrag);
    staff.addEventListener('pointercancel', endDrag);
    staff.addEventListener('pointerleave', () => {
      showGhost(null, null);
      // Let the clefs settle now that nothing is being placed under the pointer.
      if (!drag && clefHeld.size) { clefHeld.clear(); render(); }
    });
    staff.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && barRange) { barRange = null; render(); return; }
      if (!selected) return;
      const id = selected.staff, spec = specOf(id);
      if (!spec) return;
      const note = noteOf(spec, selected.ref);
      if (!note) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(id, note.ref); return; }
      if (e.key === 'Escape') { select(id, null); return; }
      const tab = layouts.get(id)?.tab, place = tab?.places.get(note.ref);
      // On tab, a typed number is the note's fret on its string, and up and down go a fret at a time.
      const onString = tab && place && place.octaves === 0 ? place.string : undefined;
      if (tab && place && onString) {
        let fret: number | null = null;
        if (/^[0-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
          // Keep the digit from playing a note on the keyboard too.
          e.preventDefault(); e.stopPropagation();
          const digit = +e.key, follows = fretTyping?.ref === note.ref && e.timeStamp - fretTyping.time < FRET_TYPING_MS;
          const typed = follows ? fretTyping!.fret * 10 + digit : digit;
          fret = typed <= tab.tuning.frets ? typed : digit;
          fretTyping = { ref: note.ref, fret, time: e.timeStamp };
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          fret = Math.max(0, Math.min(tab.tuning.frets, place.fret + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1)));
        }
        if (fret !== null) {
          const midi = tab.tuning.strings[onString - 1] + fret;
          if (midi === note.midi) return;
          const moved = handlers.move(id, note.ref, note.pos, midi, onString);
          if (!moved) return;
          handlers.audition(id, midi); handlers.committed(); select(id, moved);
          return;
        }
      }
      let pos = note.pos, midi = note.midi;
      const total = spec.bars * spec.barSteps;
      if (e.key === 'ArrowLeft') pos = Math.max(0, pos - 1);
      else if (e.key === 'ArrowRight') pos = Math.min(total - 1, pos + 1);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const dir = e.key === 'ArrowUp' ? 1 : -1;
        if (spec.drums) {
          // Up and down move a hit to the next drum line.
          const lines = [...DRUM_LINES].sort((a, b) => a.step - b.step), at = lines.findIndex((d) => d.midi === midi);
          midi = lines[Math.max(0, Math.min(lines.length - 1, at + dir))].midi;
        } else midi = Math.max(21, Math.min(108, midi + dir * (e.shiftKey ? 12 : 1)));
      } else return;
      e.preventDefault();
      if (pos === note.pos && midi === note.midi) return;
      const moved = handlers.move(id, note.ref, pos, midi, onString);
      if (!moved) return;
      if (midi !== note.midi) handlers.audition(id, midi);
      handlers.committed();
      select(id, moved);
    });
  }

  function removeSelected(id: string, ref: string) {
    handlers.remove(id, ref);
    selected = null;
    handlers.committed();
    render();
  }

  /* ---------- toolbar ---------- */
  function selectedNote() {
    const spec = selected ? specOf(selected.staff) : undefined;
    return spec && selected ? noteOf(spec, selected.ref) : undefined;
  }
  function renderTools() {
    const note = selectedNote(), spec = selected ? specOf(selected.staff) : undefined;
    // Selecting a note picks up its length, so the buttons show it and new notes match it.
    let shown = true;
    if (note) {
      const dot = DOTTABLE.has(note.len / 1.5), base = dot ? note.len / 1.5 : note.len;
      shown = els.lengthButtons.some((b) => +b.dataset.len! === base);
      if (shown) { baseLength = base; dotted = dot; }
    }
    els.lengthButtons.forEach((b) => b.setAttribute('aria-pressed', String(shown && +b.dataset.len! === baseLength)));
    els.dotButton.setAttribute('aria-pressed', String(shown && dotted));
    els.dotButton.disabled = !DOTTABLE.has(baseLength);
    els.deleteButton.disabled = !note;
    els.writeModeButton.setAttribute('aria-pressed', String(mode === 'write'));
    els.selectModeButton.setAttribute('aria-pressed', String(mode === 'select'));
    const bars = barSelection();
    els.transposeButton.disabled = !bars;
    els.transposeButton.title = bars ? 'Move the notes in the selected bars up or down' : 'Switch to Select and pick some bars first';
    els.restButton.disabled = !note;
    const restLen = currentLength();
    els.restButton.title = note ? `Put a ${LENGTH_NAME[restLen]} rest before the selected note, moving it and the notes after it along` : 'Select a note first: the rest goes in before it';
    els.restButton.querySelector('.rest-glyph')!.textContent = REST_GLYPH[restLen] ?? REST_GLYPH[4];
    // A message from elsewhere (like "Appended the loop…") stays until a note is selected; the toolbar only replaces its own.
    const barsText = bars && `Selected ${bars.firstBar === bars.lastBar ? `bar ${bars.firstBar + 1}` : `bars ${bars.firstBar + 1}–${bars.lastBar + 1}`} of ${bars.staves.map((id) => titleOf(specOf(id)!)).join(', ')}. Delete clears them, ⌘C and ⌘V copy and paste, Transpose… moves them; Shift-click or drag to select more.`;
    const place = note && spec ? layouts.get(spec.id)?.tab?.places.get(note.ref) : undefined;
    const anyTab = specs.some((s) => !s.hidden && isTab(s));
    const text = mode === 'select'
      ? barsText || 'Select mode: click a bar to select it, then drag or Shift-click to take in more bars and staves.'
      : note && spec && place
      ? `Selected a ${LENGTH_NAME[note.len] ?? `${note.len}-sixteenth`} note in ${titleOf(spec)}: string ${place.string}, fret ${place.fret}${place.octaves ? ` (${place.octaves > 0 ? 'too low' : 'too high'} to play: shown ${Math.abs(place.octaves) === 1 ? 'an octave' : `${Math.abs(place.octaves)} octaves`} ${place.octaves > 0 ? 'up' : 'down'})` : ''}. Type a number for the fret (↑/↓ go a fret at a time), ${view.lowestFrets ? 'and it shows at its lowest fret (View › Tab: lowest frets)' : 'drag it to another string'}. Delete removes it.`
      : note && spec
      ? `Selected a note in ${titleOf(spec)}: ${LENGTH_NAME[note.len] ?? `${note.len} sixteenths`}. Pick a length to change it. Arrow keys move it (Shift+↑/↓ an octave), Delete removes it.`
      : `New notes: ${LENGTH_NAME[currentLength()]}. Click a staff${anyTab ? ', or a string of the tab,' : ''} to add one.`;
    const current = els.status.textContent ?? '', selectionKey = selected ? `${selected.staff}/${selected.ref}` : mode === 'select' ? `bars:${barsText}` : '';
    if (((note || mode === 'select') && selectionKey !== lastSelection) || !current || current === lastToolStatus) { els.status.textContent = text; lastToolStatus = text; }
    lastSelection = selectionKey;
  }
  /** Applies the toolbar's length to the selected note, if there is one. */
  function lengthChanged() {
    if (selected && selectedNote()) { handlers.setLength(selected.staff, selected.ref, currentLength()); handlers.committed(); }
    render();
  }
  els.lengthButtons.forEach((b) => b.addEventListener('click', () => {
    baseLength = +b.dataset.len!;
    if (!DOTTABLE.has(baseLength)) dotted = false;
    lengthChanged();
  }));
  els.dotButton.addEventListener('click', () => { dotted = !dotted; lengthChanged(); });
  els.restButton.addEventListener('click', () => {
    if (!selected || !selectedNote()) return;
    handlers.insertRest(selected.staff, selected.ref, currentLength());
    handlers.committed(); render();
  });
  els.deleteButton.addEventListener('click', () => { if (selected) removeSelected(selected.staff, selected.ref); });
  /* ---------- zoom and spacing ---------- */
  function renderView() {
    const at = ZOOM_STEPS.indexOf(view.zoom as typeof ZOOM_STEPS[number]);
    els.zoomReadout.textContent = `${Math.round(view.zoom * 100)}%`;
    els.zoomOutButton.disabled = at <= 0; els.zoomInButton.disabled = at >= ZOOM_STEPS.length - 1;
    els.spacingSelect.value = view.spacing;
    els.lowestFretsToggle.checked = view.lowestFrets;
  }
  function changeView(change: () => void) {
    change();
    try { localStorage.setItem(ZOOM_KEY, String(view.zoom)); localStorage.setItem(SPACING_KEY, view.spacing); localStorage.setItem(NAMES_KEY, view.showNames ? 'on' : 'off'); localStorage.setItem(LOWEST_FRETS_KEY, view.lowestFrets ? 'on' : 'off'); } catch { /* storage unavailable: lasts until a refresh */ }
    renderView(); render();
  }
  const zoomBy = (dir: number) => changeView(() => {
    const at = ZOOM_STEPS.indexOf(view.zoom as typeof ZOOM_STEPS[number]);
    view.zoom = ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, at + dir))];
  });
  els.zoomOutButton.addEventListener('click', () => zoomBy(-1));
  els.zoomInButton.addEventListener('click', () => zoomBy(1));
  els.spacingSelect.addEventListener('change', () => changeView(() => { view.spacing = els.spacingSelect.value as Spacing; }));
  els.showNamesToggle.addEventListener('change', () => changeView(() => { view.showNames = els.showNamesToggle.checked; }));
  els.lowestFretsToggle.addEventListener('change', () => changeView(() => { view.lowestFrets = els.lowestFretsToggle.checked; }));
  renderView();

  els.writeModeButton.addEventListener('click', () => setMode('write'));
  els.selectModeButton.addEventListener('click', () => setMode('select'));

  bindPage();
  // The Layers menu drops down over the page; clicking anywhere else or pressing Esc closes it.
  document.addEventListener('pointerdown', (e) => {
    if (els.layersMenu.open && !els.layersMenu.contains(e.target as Node)) els.layersMenu.open = false;
  });
  els.layersMenu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && els.layersMenu.open) { els.layersMenu.open = false; els.layersMenu.querySelector('summary')?.focus(); }
  });

  new ResizeObserver(() => { if (pageEl.offsetParent) render(); }).observe(pageEl);

  /** What a staff is called right now (its own name, or Treble, Bass, Drums), for messages elsewhere in the app. */
  function title(id: string): string {
    const current = handlers.staves(), spec = current.find((s) => s.id === id);
    if (!spec) return 'that layer';
    return staffTitles(current, (sid) => kindOf(current.find((c) => c.id === sid)!)).get(id)!;
  }

  /** Marks the notes to play next while following along, on any number of staves. Takes effect on the next render. */
  function setFollow(next: { staff: string; refs: string[] }[]) { follow = new Map(next.map((n) => [n.staff, new Set(n.refs)])); }

  /** A tab staff's strings and frets as this page shows them (with View › Tab: lowest frets if on); null for a staff written in notes. */
  function tabPlaces(spec: StaffSpec): Map<string, Fingering> | null {
    return isTab(spec) ? fingerings(spec.notes, tuningFor(spec.instrument), { lowest: view.lowestFrets }) : null;
  }

  /**
   * The shown staves laid out for paper, a drawing for each line of music, without selections or other
   * on-screen marks; empty if none are shown. Each line is drawn on its own rather than cut out of the whole
   * page, because tall drum beams reach up past the line they belong to.
   */
  function printLines(): string[] {
    render();
    const visible = specs.filter((s) => !s.hidden);
    if (!visible.length) return [];
    const printed = layOutPage(visible, PRINT_WIDTH), kept = { selected, barRange };
    selected = null; barRange = null;
    const last = printed.layouts[printed.layouts.length - 1];
    const drawings = printed.layouts[0].lines.map(({ firstBar, barCount, top }, k) => {
      const onLine = (bar: number) => bar >= firstBar && bar < firstBar + barCount;
      const layouts = printed.layouts.map((l) => ({ ...l, lines: [l.lines[k]], bars: l.bars.map((events, bar) => (onLine(bar) ? events : [])) }));
      const y = top - PRINT_LINE_PAD, bottom = last.lines[k].top + last.lines[k].height;
      return drawPage({ ...printed, zoom: 1, layouts }, { y, height: bottom - y });
    });
    ({ selected, barRange } = kept);
    return drawings;
  }

  /** How many lines (systems) the page was laid out in on the last render. */
  const lineCount = () => page?.layouts[0]?.lines.length ?? 0;

  return { render, setPlayheads, selection: () => (selected ? { ...selected } : null), barSelection, selectBars, title, clefOf: chosenClef, tabPlaces, printLines, setFollow, lineCount };
}
