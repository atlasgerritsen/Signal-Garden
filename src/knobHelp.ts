/* The box that explains a dial in plain words when you hover it or tab to it. */

interface Rect { left: number; top: number; width: number; height: number }
interface Size { width: number; height: number }

const GAP = 8; // space between the dial and the box
const MARGIN = 16; // the box never comes closer than this to the window's edge
const SHOW_DELAY_MS = 150; // short, so sweeping the mouse across a row of dials doesn't flash every box

/** Where the box goes: centered above the dial, or below it if there isn't room above, and always fully on screen. */
export function placeHelpBox(anchor: Rect, box: Size, viewport: Size): { left: number; top: number } {
  const centered = anchor.left + anchor.width / 2 - box.width / 2;
  const left = Math.max(MARGIN, Math.min(centered, viewport.width - MARGIN - box.width));
  const above = anchor.top - GAP - box.height;
  const top = above >= MARGIN ? above : anchor.top + anchor.height + GAP;
  return { left, top };
}

const BOX_ID = 'knobHelp';
let box: HTMLElement | null = null; // made on first use, so tests can import placeHelpBox without a page
let showTimer = 0;

function getBox(): HTMLElement {
  if (!box) {
    box = document.createElement('div');
    box.className = 'knob-help'; box.id = BOX_ID; box.setAttribute('role', 'tooltip'); box.hidden = true;
    document.body.appendChild(box);
    window.addEventListener('scroll', hide, { passive: true }); // the box stays put while the page moves, so close it rather than leave it beside the wrong dial
  }
  return box;
}

function show(anchor: HTMLElement, label: string, help: string) {
  const box = getBox();
  box.innerHTML = '';
  const title = document.createElement('div'); title.className = 'knob-help-title'; title.textContent = label;
  const body = document.createElement('div'); body.textContent = help;
  const how = document.createElement('div'); how.className = 'knob-help-how'; how.textContent = 'Spin or drag to turn · double-click to reset';
  box.append(title, body, how);
  box.hidden = false;
  const { left, top } = placeHelpBox(anchor.getBoundingClientRect(), box.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight });
  box.style.left = left + 'px'; box.style.top = top + 'px';
}

function hide() { clearTimeout(showTimer); if (box) box.hidden = true; }

/** Shows `help` beside `knob` on hover and keyboard focus; hides it once the dial is grabbed so it doesn't cover the dials nearby. */
export function attachKnobHelp(knob: HTMLElement, dial: HTMLElement, label: string, help: string) {
  getBox();
  dial.setAttribute('aria-describedby', BOX_ID);
  knob.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return; // touch has no hover, and dragging across a dial shouldn't pop its box
    clearTimeout(showTimer);
    showTimer = window.setTimeout(() => show(knob, label, help), SHOW_DELAY_MS);
  });
  knob.addEventListener('pointerleave', hide);
  dial.addEventListener('pointerdown', hide);
  dial.addEventListener('focus', () => { if (dial.matches(':focus-visible')) show(knob, label, help); });
  dial.addEventListener('blur', hide);
  dial.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
}
