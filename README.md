# Signal Garden

A browser-based polyphonic synth: play it from the on-screen keyboard (or your
computer keyboard), shape the sound with an oscillator/filter/envelope/effects
chain, and build 16-step drum + melody loops on the Live Loops tab.

Built with plain TypeScript, [Vite](https://vite.dev), and the Web Audio API —
no framework, no backend.

**Try it:** https://signal-garden-virid.vercel.app

## Develop

```bash
npm install
npm run dev
```

Opens a local dev server with hot reload.

## Test

```bash
npm test
```

Runs the [Vitest](https://vitest.dev) unit tests (`src/*.test.ts`): music
theory, saving, sharing files, layers, .wav writing and dial dragging.

### Browser smoke tests

```bash
npx playwright install chromium
```

Run that once, to download Playwright's own Chromium. Then:

```bash
npm run test:e2e
```

[Playwright](https://playwright.dev) opens the app in a hidden Chromium
window (starting the dev server if it isn't running) and uses it like a
person: the page loads with no errors, a computer key plays a note, every
instrument makes a sound, a preset loop plays, and a saved loop survives a
refresh. Sound is checked by measuring the output level, not by listening.
Tests are in `e2e/smoke.e2e.ts`, and each run uses a fresh browser profile.
`npx playwright test --headed` shows the window.

## Build

```bash
npm run build
```

Type-checks and produces a static site in `dist/`.

## Sharing it with someone

There's no public hosting set up yet (this repo doesn't have the admin access
needed to turn on GitHub Pages). For now, the easiest way to let someone try
it is on your own machine:

```bash
npm run build
npm run preview
```

`preview` serves the production build and prints a `localhost` URL — open
that on your laptop and hand it over, or share your screen.

## Deploy

The public link is hosted on [Vercel](https://vercel.com) (free Hobby plan).
Sign in once per computer, and link this folder to the `signal-garden` project:

```bash
npx vercel login
npx vercel link --project signal-garden
```

Then, to put the current version online:

```bash
npm run deploy
```

It runs the unit tests, then Vercel builds the app (`npm run build`) and
publishes it at https://signal-garden-virid.vercel.app. Pushing to GitHub does
not deploy by itself, because the repository isn't connected to Vercel. To
deploy on every push instead, connect it in the Vercel project's Git settings.
