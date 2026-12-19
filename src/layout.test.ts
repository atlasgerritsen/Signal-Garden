import { describe, expect, it } from 'vitest';
// The page's markup, read straight from index.html so the test checks what the browser loads.
import html from '../index.html?raw';

/** The markup of the <section> with the given id, up to its closing tag. */
function section(id: string): string {
  const start = html.indexOf(`<section id="${id}"`);
  if (start < 0) return '';
  return html.slice(start, html.indexOf('</section>', start));
}

describe('Live loops tab holds the studio', () => {
  it('has no separate Studio tab or panel', () => {
    expect(html).not.toContain('id="tab-studio"');
    expect(html).not.toContain('id="panel-studio"');
  });

  it('puts the melody key in the Clock panel with the tempo, so the studio sits higher', () => {
    const loops = section('panel-loops');
    const clockStart = loops.indexOf('<h3>Clock');
    const clock = loops.slice(clockStart, loops.indexOf('<div class="module">', clockStart));
    for (const id of ['k-clock', 'rootSel', 'scaleSel', 'seqOctSel']) {
      expect(clock, `#${id} should be in the Clock panel`).toContain(`id="${id}"`);
    }
    expect(loops).not.toContain('<h3>Melody key</h3>');
  });

  it('puts Studio above the grid, so Record is in view without scrolling past it', () => {
    const loops = section('panel-loops');
    expect(loops.indexOf('id="recordBtn"')).toBeLessThan(loops.indexOf('id="grid"'));
    expect(loops.indexOf('id="layerList"')).toBeLessThan(loops.indexOf('id="grid"'));
  });

  it('has a Record button next to Play loop at the top of the page', () => {
    const top = html.slice(html.indexOf('<div class="transport">'), html.indexOf('</header>'));
    expect(top).toContain('id="headerRecordBtn"');
    expect(top.indexOf('id="headerRecordBtn"')).toBeLessThan(top.indexOf('id="playBtn"'));
  });

  it('lets you record layers and export a .wav from the Live loops tab, alongside the grid', () => {
    const loops = section('panel-loops');
    for (const id of ['grid', 'recordBtn', 'takeBars', 'countInSel', 'layerList', 'exportBtn']) {
      expect(loops, `#${id} should be on Live loops`).toContain(`id="${id}"`);
    }
  });
});
