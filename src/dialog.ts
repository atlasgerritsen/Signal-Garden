// In-page versions of the browser's confirm and prompt boxes, styled like the rest of the app.
// Esc, Cancel and clicking outside the box all count as cancelling.

interface DialogOptions {
  title: string;
  message?: string;
  /** The button that goes ahead, e.g. "Delete" or "Replace". */
  confirmLabel: string;
  /** Colours the confirm button as a warning and focuses Cancel, so Enter can't do something permanent by accident. */
  danger?: boolean;
}

interface TextOptions extends DialogOptions {
  label: string;
  value: string;
}

/** Resolves true if they confirm, false if they cancel. */
export function askConfirm(options: DialogOptions): Promise<boolean> {
  return showDialog(options).then((answer) => answer !== null);
}

/** Resolves to what they typed, or null if they cancel. */
export function askText(options: TextOptions): Promise<string | null> {
  return showDialog(options, options);
}

interface ChoiceOptions { title: string; message?: string; choices: { value: string; label: string }[] }

/** Resolves to the value of the button they pick (the first is the main one), or null if they cancel. */
export function askChoice(options: ChoiceOptions): Promise<string | null> {
  return showDialog({ title: options.title, message: options.message, confirmLabel: options.choices[0].label }, undefined, options.choices);
}

interface TransposeOptions { title: string; message?: string; intervals: readonly { name: string; semitones: number }[] }

/**
 * Asks which way and how far to move some notes: Up or Down, a named interval, and extra
 * octaves. Resolves to the move in semitones (negative for down), or null if they cancel.
 */
export function askTranspose(options: TransposeOptions): Promise<number | null> {
  const body = document.createElement('div'); body.className = 'transpose-fields';
  const direction = document.createElement('div'); direction.className = 'direction'; direction.setAttribute('role', 'radiogroup'); direction.setAttribute('aria-label', 'Direction');
  const radios = (['Up', 'Down'] as const).map((label, i) => {
    const wrap = document.createElement('label'); const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'transpose-direction'; radio.value = label; radio.checked = i === 0;
    wrap.append(radio, document.createTextNode(` ${label}`)); direction.append(wrap);
    return radio;
  });
  const intervalLabel = document.createElement('label'); intervalLabel.className = 'field';
  const intervalCaption = document.createElement('span'); intervalCaption.className = 'label'; intervalCaption.textContent = 'Interval';
  const interval = document.createElement('select');
  options.intervals.forEach((i) => {
    const o = document.createElement('option'); o.value = String(i.semitones);
    o.textContent = i.semitones ? `${i.name} (${i.semitones} semitone${i.semitones === 1 ? '' : 's'})` : i.name; interval.append(o);
  });
  interval.value = '2';
  intervalLabel.append(intervalCaption, interval);
  const octaveLabel = document.createElement('label'); octaveLabel.className = 'field';
  const octaveCaption = document.createElement('span'); octaveCaption.className = 'label'; octaveCaption.textContent = 'Plus octaves';
  const octaves = document.createElement('select');
  [0, 1, 2, 3].forEach((n) => { const o = document.createElement('option'); o.value = String(n); o.textContent = String(n); octaves.append(o); });
  octaveLabel.append(octaveCaption, octaves);
  body.append(direction, intervalLabel, octaveLabel);
  const read = () => (radios[1].checked ? -1 : 1) * (+interval.value + 12 * +octaves.value);
  return showDialog({ title: options.title, message: options.message, confirmLabel: 'Transpose' }, undefined, undefined, { element: body, focus: interval })
    .then((answer) => (answer === null ? null : read()));
}

interface BarRangeOptions { title: string; message?: string; totalBars: number; maxBars: number }

/**
 * Asks which bars to bring in: a first and last bar, at most `maxBars` apart. Starts on the first
 * `maxBars` bars. Resolves to [first, last] counted from 1, or null if they cancel.
 */
export function askBarRange(options: BarRangeOptions): Promise<[number, number] | null> {
  const body = document.createElement('div'); body.className = 'transpose-fields';
  const field = (caption: string, value: number) => {
    const label = document.createElement('label'); label.className = 'field';
    const span = document.createElement('span'); span.className = 'label'; span.textContent = caption;
    const input = document.createElement('input'); input.type = 'number'; input.min = '1'; input.max = String(options.totalBars); input.step = '1'; input.value = String(value);
    label.append(span, input); body.append(label);
    return input;
  };
  const first = field('From bar', 1), last = field('To bar', Math.min(options.totalBars, options.maxBars));
  const read = (): [number, number] => [+first.value, +last.value];
  const check = () => {
    const [a, b] = read();
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b > options.totalBars) return `Pick bars between 1 and ${options.totalBars}.`;
    if (a > b) return 'The first bar has to come before the last one.';
    if (b - a + 1 > options.maxBars) return `That’s ${b - a + 1} bars; a score holds at most ${options.maxBars}.`;
    return null;
  };
  return showDialog({ title: options.title, message: options.message, confirmLabel: 'Import' }, undefined, undefined, { element: body, focus: first, check })
    .then((answer) => (answer === null ? null : read()));
}

/** Extra fields shown in the box, the one to focus first, and a check that returns what's wrong (or null) before the box can close. */
interface DialogContent { element: HTMLElement; focus: HTMLElement; check?: () => string | null }

function showDialog(options: DialogOptions, field?: { label: string; value: string }, choices?: ChoiceOptions['choices'], content?: DialogContent): Promise<string | null> {
  const dialog = document.createElement('dialog'); dialog.className = 'app-dialog';
  const form = document.createElement('form');
  const title = document.createElement('h2'); title.textContent = options.title;
  form.append(title);
  if (options.message) { const message = document.createElement('p'); message.textContent = options.message; form.append(message); }

  let input: HTMLInputElement | null = null;
  if (field) {
    const label = document.createElement('label'); label.className = 'field';
    const caption = document.createElement('span'); caption.className = 'label'; caption.textContent = field.label;
    input = document.createElement('input'); input.type = 'text'; input.value = field.value; input.maxLength = 40; input.autocomplete = 'off';
    label.append(caption, input); form.append(label);
  }
  if (content) form.append(content.element);
  const problem = document.createElement('p'); problem.className = 'dialog-problem'; problem.setAttribute('role', 'alert'); problem.hidden = true;
  form.append(problem);

  const actions = document.createElement('div'); actions.className = 'dialog-actions';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'btn'; cancel.textContent = 'Cancel';
  const confirm = document.createElement('button'); confirm.type = 'submit'; confirm.className = options.danger ? 'btn danger' : 'btn primary';
  confirm.textContent = options.confirmLabel;
  // Extra choices sit between Cancel and the main button, each answering with its own value.
  const extras = (choices ?? []).slice(1).map((choice) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'btn'; button.textContent = choice.label;
    return { button, value: choice.value };
  });
  actions.append(cancel, ...extras.map((e) => e.button), confirm); form.append(actions); dialog.append(form);

  return new Promise((resolve) => {
    // Buttons finish straight away; the close event covers Esc and clicks outside the box.
    let done = false;
    const finish = (answer: string | null) => {
      if (done) return;
      done = true; dialog.close(); dialog.remove(); resolve(answer);
    };
    extras.forEach((e) => e.button.addEventListener('click', () => finish(e.value)));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const wrong = content?.check?.() ?? null;
      problem.textContent = wrong ?? ''; problem.hidden = !wrong;
      if (wrong) return;
      finish(input ? input.value : choices ? choices[0].value : '');
    });
    cancel.addEventListener('click', () => finish(null));
    // The dialog element itself is only hit outside the form, on the dimmed backdrop.
    dialog.addEventListener('click', (e) => { if (e.target === dialog) finish(null); });
    dialog.addEventListener('close', () => finish(null));
    document.body.append(dialog); dialog.showModal();
    if (input) { input.focus(); input.select(); } else if (content) content.focus.focus(); else (options.danger ? cancel : confirm).focus();
  });
}
