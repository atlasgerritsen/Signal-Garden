// Instrument picker: a button that opens a list of categories; hovering (or tapping) a
// category flies out its instruments to the side, and clicking one picks it.

export interface PresetCategory { name: string; presets: string[] }

export interface PresetMenu {
  /** Show which preset is active, or null once a knob has been changed. */
  setCurrent(name: string | null): void;
}

const CUSTOM_LABEL = 'Custom (edited)';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function createPresetMenu(root: HTMLElement, categories: PresetCategory[], onPick: (name: string) => void): PresetMenu {
  const trigger = el('button', 'preset-trigger');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  const triggerText = el('span', 'preset-trigger-text');
  trigger.append(triggerText, el('span', 'preset-caret', '▾'));

  const categoryList = el('ul', 'preset-list preset-categories');
  categoryList.setAttribute('role', 'menu');
  categoryList.hidden = true;

  const categoryButtons: HTMLButtonElement[] = [];
  const subLists: HTMLUListElement[] = [];
  const presetButtons = new Map<string, HTMLButtonElement>();

  categories.forEach((category, index) => {
    const item = el('li', 'preset-category');
    item.setAttribute('role', 'none');
    const button = el('button', 'preset-item');
    button.type = 'button';
    button.setAttribute('role', 'menuitem');
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.append(el('span', '', category.name), el('span', 'preset-arrow', '›'));

    const subList = el('ul', 'preset-list preset-submenu');
    subList.setAttribute('role', 'menu');
    subList.setAttribute('aria-label', category.name);
    subList.hidden = true;
    category.presets.forEach((name) => {
      const subItem = el('li', '');
      subItem.setAttribute('role', 'none');
      const presetButton = el('button', 'preset-item', name);
      presetButton.type = 'button';
      presetButton.setAttribute('role', 'menuitem');
      presetButton.addEventListener('click', () => { closeMenu(); onPick(name); });
      presetButtons.set(name, presetButton);
      subItem.appendChild(presetButton);
      subList.appendChild(subItem);
    });

    item.addEventListener('mouseenter', () => openCategory(index));
    button.addEventListener('click', () => openCategory(index, true));
    item.append(button, subList);
    categoryList.appendChild(item);
    categoryButtons.push(button);
    subLists.push(subList);
  });

  root.append(trigger, categoryList);

  function openCategory(index: number, focusFirst = false) {
    subLists.forEach((list, i) => {
      list.hidden = i !== index;
      categoryButtons[i].setAttribute('aria-expanded', String(i === index));
    });
    if (focusFirst) subLists[index].querySelector('button')?.focus();
  }

  function openMenu() {
    categoryList.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    // Start on the category of the current sound, so its instruments are already showing.
    const current = categoryButtons.findIndex((b) => b.classList.contains('current'));
    openCategory(Math.max(0, current));
    categoryButtons[Math.max(0, current)].focus();
  }

  function closeMenu() {
    categoryList.hidden = true;
    subLists.forEach((list) => (list.hidden = true));
    trigger.setAttribute('aria-expanded', 'false');
    // Hand focus back to the page so the computer keyboard plays notes again right away.
    (document.activeElement as HTMLElement | null)?.blur();
  }

  trigger.addEventListener('click', () => (categoryList.hidden ? openMenu() : closeMenu()));
  document.addEventListener('pointerdown', (e) => {
    if (!categoryList.hidden && !root.contains(e.target as Node)) closeMenu();
  });

  // Arrow keys move within a list; Right/Enter opens a category, Left goes back, Esc closes.
  root.addEventListener('keydown', (e) => {
    if (categoryList.hidden) return;
    const focused = document.activeElement as HTMLButtonElement;
    const categoryIndex = categoryButtons.indexOf(focused);
    const subList = focused.closest('.preset-submenu');
    const siblings = categoryIndex >= 0 ? categoryButtons : subList ? [...subList.querySelectorAll('button')] : [];
    const at = siblings.indexOf(focused);
    const handled = (): void => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Escape') { handled(); closeMenu(); trigger.focus(); return; }
    if (at < 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      handled();
      const next = siblings[(at + (e.key === 'ArrowDown' ? 1 : siblings.length - 1)) % siblings.length];
      next.focus();
      if (categoryIndex >= 0) openCategory(categoryButtons.indexOf(next));
    } else if (e.key === 'ArrowRight' && categoryIndex >= 0) {
      handled(); openCategory(categoryIndex, true);
    } else if (e.key === 'ArrowLeft' && subList) {
      handled(); categoryButtons[subLists.indexOf(subList as HTMLUListElement)].focus();
    } else {
      // Keep letter and space presses from playing notes or starting the loop while the menu has focus.
      e.stopPropagation();
    }
  });

  return {
    setCurrent(name) {
      triggerText.textContent = name ?? CUSTOM_LABEL;
      presetButtons.forEach((button, presetName) => button.classList.toggle('current', presetName === name));
      categories.forEach((category, i) => categoryButtons[i].classList.toggle('current', name !== null && category.presets.includes(name)));
    },
  };
}
