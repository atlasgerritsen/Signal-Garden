// Export score › PDF or print: puts a copy of the score on paper through the browser's own print window, which can also
// save it as a PDF. Only the copy prints (see "printing the score" in style.css); the page on screen is left alone.

/**
 * Opens the print window with just the score, under `title` (which the browser also suggests as the PDF's
 * name). Each line of music is a drawing of its own, so pages break between them.
 */
export async function printScore(title: string, lines: string[]): Promise<void> {
  document.querySelector('.print-score')?.remove();
  const root = document.createElement('div');
  root.className = 'print-score';
  root.setAttribute('aria-hidden', 'true');
  if (title) root.append(Object.assign(document.createElement('h1'), { textContent: title }));
  root.append(...lines.map((svg) => Object.assign(document.createElement('div'), { className: 'print-line', innerHTML: svg })));
  document.body.append(root);
  await document.fonts.ready;

  const pageTitle = document.title;
  document.title = title || 'Score';
  document.documentElement.classList.add('printing-score');
  // Cleaned up when the print window closes, so printing the page any other way later isn't affected.
  window.addEventListener('afterprint', () => {
    document.title = pageTitle;
    document.documentElement.classList.remove('printing-score');
    root.remove();
  }, { once: true });
  window.print();
}
