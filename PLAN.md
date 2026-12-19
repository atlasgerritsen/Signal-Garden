# Project Plan

<!-- Claude keeps this file current; see "Keeping PLAN.md" in CLAUDE.md. -->

## The App

Signal Garden — a browser-based polyphonic synth for messing around with
sounds and building short loops. It's a continuation of the prototype Atlas
built on claude.ai during the Tuesday activities: play it from an on-screen
or computer keyboard, shape the sound with three oscillator engines (Analog,
Super, FM) plus a filter/envelope/delay/reverb chain, and build 16-step
drum + melody loops on a "Live loops" tab. It's a personal instrument Atlas
wants to open and play with, not a tool built for someone else.

## Done

- 2026-10-06: Ported the claude.ai prototype (one ~800-line HTML file) into a
  proper TypeScript + Vite project (`src/main.ts` for audio/DOM wiring,
  `src/theory.ts` for pure music-theory helpers, `src/style.css`). Verified
  in the browser: keyboard play, all seven presets, knob dragging, the ADSR
  curve, and the Live Loops sequencer (patterns, drum/melody toggles, the
  playhead) all work the same as the original.
- 2026-10-06: Added a Vitest suite covering the pure helpers in `theory.ts`
  (note naming, MIDI-to-Hz, scale-degree math, step-pattern parsing).
- 2026-10-14: Instrument picker is now a hover menu: click "Instrument",
  hover a category (Keys, Strings, …) and its instruments fly out beside it;
  click one to pick it. Atlas tried it ("much better").
- 2026-10-14: Piano now plays real recordings (Salamander Grand Piano, 30
  MP3s in `public/samples/piano/`, every third note A0–C8) instead of the
  synthesized tone Atlas said "sounds like strings". Atlas listened: "sounds
  good".
- 2026-10-20: Organ, Violin, Cello, Acoustic Guitar, Electric Guitar,
  Fingered Bass, Flute, Trumpet and Trombone play real recordings
  (tonejs-instruments, CC BY 3.0, in `public/samples/<instrument>/`), each
  loaded the first time it is picked. Atlas listened: "they sound good".
- 2026-10-23: The sound and loop survive a refresh: every knob, the engine,
  waveform and picked instrument, plus the loop grid, tempo, swing, key,
  scale, octave, Drums/Melody switches and highlighted preset loop are saved
  in the browser (`src/session.ts`). Atlas tried it: "it survived".
- 2026-10-23: Refreshing no longer flashes a white, unstyled page. Atlas
  checked: "flashes are gone".
- 2026-10-23: My loops: name and save your own loops on the Live loops tab;
  clicking one brings back its grid, tempo, key and sound; × deletes it.
  The list survives a refresh. Atlas tried it: "all work".
- 2026-10-23: A button beside the Sound / Live loops tabs reads "Clear
  grid" on Live loops (empties every cell, keeps tempo, key and sound) and
  "Reset sound" on Sound (puts every knob, the engine and waveform back to
  the last-picked instrument's settings). Atlas tried both: "all work".
- 2026-10-23: Studio tab: press Record, hear a count-in, and what you play
  on the keyboard for 1–8 bars becomes a layer that repeats over the loop
  with the instrument it was recorded with. Layers can be muted, deleted
  and snapped (off, ¼, ⅛, 1/16) at any time; they survive a refresh and
  are kept in My loops. Atlas tried it: "all work".
- 2026-10-23: Count-in choice (off, 1 or 2 bars), a Swing on/off switch,
  and time signatures (4/4, 3/4, 6/8, 5/4) that resize the grid and set
  the metronome. Atlas tried them: "all work".
- 2026-10-27: Dials can be turned by spinning them in a circle as well as
  by dragging up/down (or right/left), because people trying the app kept
  spinning them and nothing happened. Grab-hand cursor and a hover tooltip
  explain it. Atlas tried spinning and dragging Cutoff: "it works".
- 2026-10-27: Mix panel on Live loops with separate Drums and Melody level
  knobs, so the drums no longer drown out the melody. Levels are saved with
  the session and saved loops. Atlas tried it: "It works!"
- 2026-10-27: Saving can't silently overwrite a saved loop: saving under a
  name already in My loops asks "Replace it?" first (Cancel keeps the
  original), and picking a preset loop or Clear grid empties the name box.
  Atlas tried it: saved Test, changed House, cancelled the replace, and Test
  was still the original.
- 2026-11-03: Export .wav on the Studio tab: plays the loop from the top
  with every unmuted layer and saves it to Downloads as an audio file,
  plus 2.5 seconds so the echoes fade out. Clicking it again (or Play /
  Space) cancels. Atlas exported Bossa nova and listened: "sounds right".
- 2026-11-03: A Shaker drum row, and a reworked Bossa nova loop (slower,
  guitar comping Dm7 to G7, clave on the clap, shaker on the eighths,
  quieter drums). Heard in Atlas's Bossa nova export.
- 2026-11-03: Share sounds and loops as files: Export / Import beside the
  tabs saves the Sound tab's sound as a `.sound.json` file, or the Live
  loops tab's loop (grid, tempo, key, sound, layers) as a `.loop.json`
  file; importing a loop adds it to My loops. Atlas exported a tweaked
  sound, reset, imported it: "it came back".
- 2026-11-03: Confirm and name boxes are part of the page (`src/dialog.ts`)
  instead of the browser's popups: deleting a saved loop or layer,
  replacing a loop, and naming an export. Atlas deleted a loop: "looks good".
- 2026-11-03: Studio merged into the Live loops tab (under the grid), so
  you record layers over the loop on the same screen you build it. Only
  Sound and Live loops tabs remain. Atlas recorded layers and downloaded a
  multi-layer .wav: "all layers do seem to have exported correctly".
- 2026-11-03: Melody key, Octave and Scale moved into the Clock panel
  ("Clock & key"), raising the Studio about 77px, because Atlas found it
  "too far down". Atlas looked and approved.
- 2026-11-03: "Studio hardware" restyle: IBM Plex Sans/Mono instead of the
  rounded Fredoka/Nunito, small 3–6px corners instead of pills, flatter
  panels, uppercase panel labels; the waveform display is warm charcoal
  instead of dark purple, and light mode's colors are washed out (paler,
  grayer). Atlas looked: "better", keeping the colors "for now".
- 2026-11-05: Every dial explains itself: hover it (or tab to it) and a box
  says in plain words what it does to the sound, e.g. Decay "How quickly a
  note fades after its first hit…". All 23 dials, text in `src/theory.ts`.
  Atlas hovered Decay: "Box appeared, works".
- 2026-11-10: Browser smoke tests (`npm run test:e2e`, `e2e/smoke.e2e.ts`):
  Playwright drives the app in Chromium and checks it loads without errors,
  a key plays a note, all 23 instruments make a sound, a preset loop plays,
  and a saved loop survives a refresh. Sound is checked by measuring the
  output level. Seen catching both past bug types on purpose (a startup
  crash, missing piano recordings).
- 2026-11-10: 17 more odd-input browser checks (`e2e/odd-actions.e2e.ts`):
  ten keys at once, key repeat, typing in the name box, keys with a dialog
  open, mashing Space during a count-in or export, changing time signature,
  tempo, instrument or loop mid-take, two tabs, full or blocked storage,
  refreshing mid-export, a phone-sized screen. Three bugs found and fixed
  (see Problems). Atlas saved loops in two tabs: "They both stay!"
- 2026-11-10: Undo and Redo for everything on screen except My loops:
  grid cells, dials, instrument, preset loops, Clear grid, Reset sound,
  clock and key, mix and layers. ↶ Undo / ↷ Redo buttons beside the tabs,
  plus Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z. Disabled buttons now look greyed
  out. Atlas cleared the grid, turned Cutoff, picked Flute and undid it
  all: "It came back".
- 2026-11-10: Public link: https://signal-garden-virid.vercel.app (Vercel,
  free Hobby plan). `npm run deploy` runs the unit tests and publishes the
  current version; README has the steps. Atlas opened it on their phone:
  "It works".
- 2026-11-10: On-screen keyboard looks more like a piano: black keys half a
  white key wide (were 60%), rounder key bottoms (8px white, 5px black), and
  C4–E6 instead of C4–C6 so white keys are narrower. The new top keys are
  labelled and played with I 9 O 0 P. Phones keep C4–C6. Atlas looked:
  "good".

- 2026-11-12: The waveform can be hidden ("Hide waveform" under it) to give
  the panels more room, and resized: it opens at 180px (was 120px), and a
  grip bar under it drags it taller or shorter (80px up to 60% of the
  window, 480px at most), also with the arrow keys; double-click resets.
  Hidden/shown and the height are remembered per browser and stay out of
  Undo. The grid keeps square cells: 10 columns, rows one column-width
  apart from the middle line, so a taller waveform gets more rows. Atlas
  tried it: "Keep big squares".

- 2026-11-12: Fixed: the six engine buttons on the Sound tab didn't line up
  between their two rows (Atlas spotted it). They're now an even 3×2 grid,
  with a test at desktop and phone widths. Atlas looked: lines up.

- 2026-11-12: "Clear all layers" button on the Record row, far right of
  Studio (Atlas's placement), shown once there's a layer. Asks first, keeps
  the drum/melody grid, and Undo brings the layers back. Deleting one layer
  no longer wrongly says it can't be undone. Atlas tried it.

- 2026-11-12: Live loops: Clock & key and Mix folded into an "Advanced
  settings" panel, closed by default and remembered per browser, so the grid
  and Studio sit higher. Loops and My loops stay in view. The closed bar shows
  the current tempo, time signature, swing, key and mix, and a Show/Hide
  settings button like the waveform's. Atlas tried it.

- 2026-11-12: Recording layers is easier to find: a Record button next to
  Play loop at the top (works from either tab, in step with Studio's), and
  Studio moved above the grid on Live loops (Record was ~500px below the
  fold before). Atlas checked on their screen: Record and layers in view.

- 2026-11-16: Sheet music tab (third tab). Writes out the loop's melody and
  every Studio layer on staves in the loop's key: key signature, clef, note
  values, rests, ties, chords, beams, an end-repeat sign and a playhead.
  Editing on the staff changes the loop: click to add a note, drag to move,
  double-click or Delete to remove, arrow keys to nudge; loop notes stay in
  the grid's 8 scale rows, layer notes can be any pitch and length (Note
  length menu). Undo covers it all. While recording a take, a "● Recording"
  staff fills in as you play, then becomes the layer's staff. Rules in
  `src/notation.ts` (13 unit tests), drawing and editing in
  `src/sheetMusic.ts`, 4 browser checks in `e2e/sheet-music.e2e.ts`.
- 2026-11-16: A Clef menu on each staff (Auto, Treble, Bass), remembered per
  staff name in the browser, because the automatic choice put House and
  Bossa nova in bass clef. Atlas switched Bossa nova to treble: "Looks right".
- 2026-11-16: Sheet music became a score of its own instead of mirroring the
  grid. "♪ Send to sheet music" on Live loops copies the loop in (drums,
  melody and each unmuted layer on their own staves, in the loop's key and
  tempo); if the score has notes it asks Append / Add as new staves /
  Replace. Small "♪ Send" buttons by the grid's Drums and Melody headings
  and on each Studio layer send one part. A toolbar pinned at the top: note
  lengths with a dot, Rest (inserted before the selected note, moving the
  rest along), Delete, Tempo, Time, Key, Bars, Play with Loop, Record with
  Snap. Record (or the top Record button on this tab) writes keyboard
  playing into the selected layer after a one-bar count-in; Studio takes on
  Live loops don't touch the score. "+ Add layer" with a "Played by" menu,
  and an instrument menu on every staff. Drums use a drum staff (percussion
  clef, × heads for hats, clap and shaker). Blank staves start in treble.
  The score is saved with the session and covered by Undo, but not stored in
  saved loops or loop files. Rules in `src/score.ts`, 7 browser checks in
  `e2e/sheet-music.e2e.ts`. Atlas sent Funk and added a Flute layer:
  "Looks right".
- 2026-11-16: The "Played by" picker for + Add layer uses the same hover menu
  as the Sound tab (categories fly out on hover), at Atlas's request. The
  instrument menu on each staff is still a plain dropdown. Atlas tried it:
  "Looks right".
- 2026-11-17: Scores can be saved as files. On the Sheet music tab, Export
  score saves a `.score.json` (every staff with its notes and instrument,
  tempo, time, key and bars) and Import score loads one back, asking first
  if it would replace notes (Undo brings the old score back). 3 unit tests
  in `src/sharing.test.ts`, 1 browser check in `e2e/sheet-music.e2e.ts`.
  Atlas exported, cleared and re-imported a score: "Looks right".
- 2026-11-17: Full-page sheet music editor, like MuseScore. The score sits on
  a page in systems: bars 1–4 of every shown staff stacked together under a
  bracket with names in the margin, then bars 5–8, and so on (3–4 bars a
  line on a laptop, 1 on a phone). New scores have 16 bars (max now 64). A
  Layers menu ("3 of 3 shown") has a row per staff: a checkbox to show or
  hide it (hidden staves still play), its instrument and clef, Mute (silent
  and greyed out but still shown) and ×. Mute and hide are saved with the
  score and in score files, and Undo covers them. + Add layer and Played by
  share one box. 2 new browser checks in `e2e/sheet-music.e2e.ts`, score
  rules in `src/score.test.ts`. Atlas sent Funk, added a Flute layer, hid
  Drums and muted the Flute: "these changes work".
- 2026-11-17: Transpose selected bars. A Write / Select switch in the Sheet
  music toolbar: in Select, click a bar, then drag or Shift-click to stretch
  the selection across bars and staves (shaded green; Esc clears it).
  Transpose… asks Up/Down, a named interval and extra octaves, and moves the
  notes that start in those bars. The key signature stays (moved notes get
  accidentals), drums never move, and Undo reverses it. Rules in
  `src/score.ts` (4 unit tests), 3 browser checks. Atlas tried it: "Yes".
- 2026-11-17: Zoom and Spacing for the sheet music page, because Atlas could
  only see a few bars at once. Zoom (50–150%) shrinks the whole page and
  fits more bars per line (up to 8); Spacing (Compact / Normal / Roomy) sets
  the gap between staves and lines. Both are remembered per browser. At 70%
  and Compact, 16 bars of three staves fit on one screen. 1 browser check.
  Atlas tried it: "Yes".
- 2026-11-17: Readable key and time signatures on the sheet music page.
  Key-signature sharps and flats are drawn as shapes in printed-music
  proportions (about 2.5 staff spaces tall, flats modelled on an A-flat major
  example Atlas found), so it's clear at a glance whether each sits on a line
  or in a space; each time-signature number fills half the staff. Accidentals
  beside notes inside bars still use the font's smaller glyphs. Atlas checked
  D major, A major and A-flat major: "Yes, everything looks good!"
- 2026-11-17: Accidentals beside notes use the same hand-drawn sharp, flat and
  (new) natural as the key signature. Notes and rests are spaced like printed
  music: each gets enough room after the one before it that heads, flags,
  dots, rests and accidentals don't touch (`src/stepSpacing.ts`, 5 unit
  tests; which notes show accidentals is `barAccidentals` in
  `src/notation.ts`, 2 unit tests). Each bar is as wide as its own notes
  need, lines fill bar by bar (still at most 8) and are widened to the right
  edge; a short last line isn't stretched. Atlas's score went from the same
  width for every bar (2–3 per line) to bars 1–7, 8–15, 16. Atlas: "Looks good!"

- 2026-11-18: Import sheet music from other programs. Import score on the
  Sheet music tab also opens MIDI (.mid) and MusicXML (.musicxml, .xml,
  MuseScore's zipped .mxl) files. Tempo, key, time signature and a pickup bar
  come from the file; a two-staff piano becomes "right hand" and "left hand"
  staves (a one-track piano MIDI is split at middle C); each part gets the
  closest of the app's instruments; MIDI channel 10 becomes a drum staff
  (toms and other drums the kit lacks are left out and counted). Pieces over
  64 bars ask "From bar / To bar" first. Notes are rounded to sixteenths.
  Rules in `src/musicImport.ts` (14 unit tests, using jsdom for XML), range
  box in `src/dialog.ts`, 1 browser check. Atlas imported a piano MIDI from
  Mutopia and played it: "It worked!"
- 2026-11-18: The Sheet music toolbar is two bars, like a document editor:
  playing and score settings on top (Play, Loop, Record, Snap │ Tempo │ Time,
  Key │ Bars │ Zoom, Spacing), editing below (Write, Select │ note lengths │
  Rest, Delete, Transpose │ Layers, + Add layer), with dividers between
  groups and labels beside their menus. The old third row is folded in. The
  Sheet music tab now uses the whole window instead of the 1080px column, so
  both bars fit on one line on a 1440px screen and the page holds more bars
  per line; narrower windows wrap each bar cleanly. 1 browser check. Atlas
  looked: works.
- 2026-11-18: Layers can be renamed: each name in the Layers menu is a box to
  type in (Enter keeps, Esc cancels, empty goes back). Unnamed layers are
  called by their clef (Treble, Bass, Treble 2) or Drums. Names are left off
  the page by default; "Show names on the page" in Layers brings them back
  (per browser). Names are saved with the score and covered by Undo.
  `staffTitles` in `src/sheetMusic.ts` (2 unit tests), 1 browser check. Atlas
  renamed a layer and tried the switch: works.
- 2026-11-18: Sheet music sized for reading: a line holds at most 6 bars
  (was 8), even zoomed out, and the paper stops at 1100px, centred, because
  Atlas couldn't take in a full-window line at a glance. The toolbar is the
  same 1100px and lined up with the page: Zoom and Spacing moved into a
  "View ▾" menu, Tempo is a number box (arrow keys, no −/+), Write and Select
  are icon buttons, and the "Played by" label is hidden (screen readers still
  hear it). The full-window Sheet music tab from earlier today is gone; the
  app's column grew from 1080px to 1162px on every tab so the page's box
  lines up with the header. 1 new browser check (6 bars, 1100px paper) plus
  width checks in the toolbar check. Atlas looked: "Looks right".
- 2026-11-18: From a friend's try-out. The two unlabelled dots on the Live
  loops tab are now words: "▶ Playing" while the loop plays, a red "● Rec"
  while recording, nothing otherwise (Sheet music got the same badge for
  the score). A Metronome switch clicks on every beat (louder on beat 1; 1
  and 4 in 6/8), in time with the loop or score, or on its own while
  nothing plays; off on every visit, not in Undo. It sits where Atlas
  looked for it: beside Instrument on Sound, beside Studio's Record on Live
  loops, after Play / Loop / Record on Sheet music (one shared switch). The
  Sheet music Loop button is now Play/Record's size, and the closed Key menu
  shows only the count ("2♯", "0" for none) so the top bar still fits one
  line; the full names are in the open menu and on hover (Atlas's idea).
  3 + 1 unit tests, 2 new browser checks, toolbar check extended. Atlas
  tried it: "All good".
- 2026-11-18: Welcome screen ("What would you like to do?") with a card for
  each tab (Play with sounds / Build loops / Write sheet music), because the
  friend couldn't tell Sound wasn't the only feature. Shown on a first visit
  per browser (Atlas's choice over every visit); picking a card opens that
  tab, and clicking the Signal Garden title brings it back. Links to #loops
  or #sheet skip it; Play/Record are hidden and Space does nothing while it
  shows. 4 browser checks in `e2e/home.e2e.ts`; the other browser tests
  start as returning visitors (`playwright.config.ts`). Atlas tried it:
  "Works".
- 2026-11-18: Clear buttons inside the Live loops grid, because "Clear grid"
  up in the tab bar felt too far from what it empties. Drums and Melody each
  have their own Clear beside Send, and a Clear all sits on the grid's top
  row; Send ("♪ Send", Atlas wanted the note kept) and Clear are each the
  size of one grid cell, lined up with the grid's left edge, and Clear all is
  two cells wide. Their text grows with the cell (13px on a laptop, down to
  8px on a phone) so it fills the box without being cut off. Clearing one part keeps the other part, tempo, key and
  sound; Undo brings it back. The tab bar's Clear grid is gone on Live loops
  (Sound and Sheet music keep their reset). Browser checks for each Clear,
  Undo, and the size and alignment. Atlas tried it: "Looks right".

- 2026-11-25: Phone view of Live loops. The grid is wider than a phone and
  swiping on it paints, so steps 9–16 were out of reach. On narrow screens,
  "Steps 1–8 / Steps 9–16" buttons above the grid slide the other half into
  view (pages of up to 8 steps, starting on a beat: 5/4 gets three), and the
  row labels stay put beside them. Send and Clear take two cells each and
  Clear all four on phones, with centered 12px labels; laptops unchanged.
  Unit test for the pages, browser tests at phone and laptop size. Atlas
  tried both on their phone (deployed): "They look fine".
- 2026-11-25: On phones, Send/Clear and Clear all stay pinned beside the row
  labels when the grid slides to steps 9–16, so every page has them (one set
  that follows you, rather than a second set; they still act on the whole
  bar). Laptop view unchanged. Atlas tried it on their phone: "It all works".
- 2026-11-25: On phones the on-screen keyboard shows one octave (C4–C5, 8
  white keys about 41px wide instead of about 21px); − and + still reach
  C1–C8. Laptops keep their wider range. Atlas tried it on their phone:
  "Looks good".
- 2026-11-25: On phones the Sheet music toolbar scrolls away, and Play,
  Write/Select and the note lengths move into a slim bar pinned above the
  music (two short rows, about 12% of the screen instead of 40%). The real
  buttons move there and back, so nothing is duplicated. Laptops unchanged.
  Atlas tried it on their phone: "This works".
- 2026-11-26: Chord reference sheet (laptop view). A ♫ Chords button by the
  octave −/+ opens a panel above the keyboard with all 12 major and 12 minor
  chords. Picking one plays it once, lights its keys (root in the keyboard's
  lowest octave, moving with the octave buttons) and spells out the notes and
  computer keys. Hidden on phones for now. Atlas tried it: "I like this",
  "Looks good".
- 2026-11-26: Songs on the same sheet (now "♫ Chords & songs", with a
  Chords | Songs switch): Mary Had a Little Lamb, Twinkle Twinkle, Ode to
  Joy, Happy Birthday, one note at a time. Follow along: the next key lights
  up, playing it (screen or computer key) moves on, a wrong key waits; the
  tune is written out with each note's computer key, played notes faded.
  Start over; a message at the end. Atlas tried it: "I like this!"
- 2026-11-26: Play along tab (laptop view). Play a layer of the score
  yourself, one note or chord at a time: the next one is marked on the staff,
  lit on the keyboard, and listed as computer keys with chords stacked
  highest-on-top like on the staff. A chord needs all its keys held together;
  Melody only follows just the top note. Rests and rhythm are skipped. The
  keyboard shifts octave by itself to reach the notes. Shows one line of bars
  (up to 8, fewer when busy), so the bars and keyboard are on screen
  together; past the middle of the line it starts again at your bar. Nothing
  can be edited there. Atlas tried it: "Good".
- 2026-11-26: Welcome screen updated for four parts, with a Play along card
  ("Play a piece"); cards sit four across on a laptop, two by two narrower,
  one column on a phone. An empty Play along points to Chords & songs too.
  Atlas looked at it: "Good".
- 2026-11-28: Clicked notes land on the grid of their own length (a quarter
  on a beat, an eighth on an eighth, a whole at the bar start), and dragging
  keeps that grid. Atlas tried it: "It works now".

- 2026-11-28: Selected bars (Select mode) can be cleared with Delete, and
  copied, cut and pasted with ⌘C, ⌘X and ⌘V (Ctrl on Windows); Undo takes
  each back. After a paste the selection moves to the bar after it, like a
  cursor, so ⌘V again carries on. Atlas tried it: "It works".

- 2026-11-28: Clear score keeps each staff's clef (with the key and time
  signature, which it already kept): an emptied Auto staff stays in the clef
  its notes last gave it, even after a refresh. Atlas tried it: "Good".

- 2026-11-28: Play along can follow both hands (or all layers) together:
  "Both together" in the Layer menu. Notes starting together on any staff
  are one step, each staff marks its own; Melody only keeps one note per
  hand. A key held while the other hand plays on stretches across those
  steps in the row of upcoming keys. Atlas tried it: "Good".

- 2026-10-13 (checked 2026-11-28): 15 new instruments and a grouped Presets
  drop-down (Violin, Cello, String Ensemble, Acoustic/Electric Guitar,
  Fingered Bass, Piano, Electric Piano, Organ, Clavinet, Marimba,
  Vibraphone, Flute, Trumpet, Trombone; Vibrato and Body knobs; Plucked,
  Piano and Organ engines). Atlas marked it checked on 2026-11-28.
- 2026-10-13 (checked 2026-11-28): eight preset loops on the Live loops tab
  (Lo-fi, Trap, Synthwave, Reggaeton, Funk, Ambient, Drum & bass, Bossa
  nova), each setting tempo, swing, note length, key and instrument. Atlas
  marked it checked on 2026-11-28.

- 2026-11-29: Guitar and bass tab on the Sheet music tab (from the friend's
  11/18 try-out). Pick "Guitar tab" in a layer's Clef menu (Layers) and that
  staff becomes six string lines with fret numbers, with stems and beams
  below for the rhythm; layers played by a Bass instrument get four strings
  ("Bass tab"). Click a string to add an open note, type a number for the
  fret (1 then 2 makes 12), ↑/↓ a fret at a time, drag to another string at
  the same pitch. The string a note was put on is saved with it; other notes
  get strings picked like a hand would (open strings, low frets, near the
  last position, one string per chord note). Notes out of reach show in red
  italics, an octave over. Tab reads the staff like guitar music, an octave
  above how it sounds. 11 unit tests (`src/tab.test.ts`), 1 browser check.
  Atlas tried it: "It works".
- 2026-11-29: View › "Tab: lowest frets" shows every tab note at its lowest
  fret, even off the string it was put on (Atlas saw a 12th fret on the D
  string that could be a 3rd fret); switching it off brings their strings
  back. Per browser, like zoom. 2 unit tests, 1 browser check. Atlas tried
  it: "Works".
- 2026-11-29: Guided tour, because the app had grown past what a newcomer
  takes in at a glance. "Take the tour" on the welcome screen walks through
  20 steps across all four tabs: each switches to its tab, rings the
  controls it means, dims the rest, and explains them in a card (Back,
  Next, End tour, Escape). Each tab also has its own tips button beside the
  tabs ("? Sound tips", "? Live loops tips", …) that tours just that tab.
  Steps live in one list in `src/tour.ts`, shared by both. 13 unit tests
  (`src/tour.test.ts`), 3 browser checks (`e2e/tour.e2e.ts`). Atlas tried
  the Sound tips: "Looks right".
- 2026-11-29: Play along shows guitar and bass tab: a staff set to Guitar
  tab (or Bass tab) on Sheet music is drawn as tab there too, the next fret
  in bold green, each note on the same string as on Sheet music (worked out
  over the whole staff, not just the bars shown), and View › Tab: lowest
  frets carries over. A next note out of the instrument's reach shows green
  rather than red (still italic). 1 browser check. Atlas tried it: "Works".
- 2026-11-30: On phones the keyboard is pinned to the bottom of the screen
  on every tab (it sat 2–3 screens down), and "▾ Hide keys" folds it to a
  slim bar, remembered per browser. The computer-key hints are hidden there
  and the recordings credit moves below the keys. Laptops are unchanged.
  2 browser checks. Atlas tried it: "Both work".
- 2026-11-30: On phones Play along only lights the key to tap: the row of
  computer-key letters and the mention of them are hidden (Atlas: there are
  no keyboard letters to press). 1 browser check. Atlas tried it.
- 2026-11-30: Scores can be saved as a PDF or printed. Export score on Sheet
  music is a menu: Score file, or PDF or print, which asks for a title and
  opens the browser's print window with only the score (shown layers, tab
  included). Laid out for paper separately from the screen (zoom makes no
  difference), black on white even in dark mode, pages break between lines
  of music. `src/printScore.ts`, `printLines` in `src/sheetMusic.ts`; 6
  browser checks (`e2e/print.e2e.ts`). Atlas tried it: "Works".
  Then on their phone: "It prints properly." (The pinned keyboard plays on
  their phone too.)
- 2026-11-30: On phones the Live loops grid has its own Play loop button
  beside the step pages, because with no Space bar Atlas had to scroll all
  the way up to play (found on their own phone). In step with the top Play
  button; not shown on laptops. 2 browser checks. Atlas tried it on a
  laptop at phone size: "It works".

## Next

- The PDF export hasn't been tried in Safari on a laptop.
- The Sheet music recording browser check no longer notices stray extra
  notes on the page (since 2026-11-29); compare the saved notes instead.
- Guitar tab, maybe later: a hammer-on/slide/bend notation if Atlas wants
  it.
- Chords & songs and Play along are laptop-first; on a phone's one-octave
  keyboard some chords and notes don't fit, so phones need their own design.

- Maybe later: show layers as track rows inside the grid with a "+ Record a
  layer" row (option 3 from 2026-11-12; Atlas chose Record-at-top + Studio
  above the grid first).

- Atlas is still deciding on the washed-out light-mode palette (2026-11-03).
  If kept, darken the selected states (active tab, picked loop chip, "on"
  grid cells), which now stand out less.
- Atlas noticed the exported .wav "sounds slightly different" than playing
  live on the site (2026-11-03). Find out how (ask what differs) and why.
- Nothing chosen yet. Ideas raised earlier: MIDI keyboard input, per-layer delay/reverb; for sheet music (2026-11-17): copy/paste and delete for the new bar selection, print/PDF, triplets, dynamics, several bars per line.
- From a classmate's 10/27 try-out: make the dials' up/down dragging obvious, and
  show which computer keys play which notes.
## Validation plan

How we check that Signal Garden works, from cheapest to most human:

1. **Unit tests** (`npm test`): the pure logic in `src/*.test.ts`. Every commit.
2. **Browser smoke tests** (`npm run test:e2e`): a script loads the app,
   plays a note, sounds every instrument, plays a loop and saves one. Sound is
   checked by measuring the output level. Every commit. Not yet covered:
   recording a layer, .wav export.
3. **Independent agent uses the real app** (planned; Atlas's partner's idea,
   2026-11-10). A separate agent that has never seen the code or this plan
   opens the running app in a browser and is given only a goal a first-timer
   might have, for example "make a beat with drums and a melody and save it",
   "make the lead sound darker and echoey", or "play a C major scale on the
   computer keyboard". It works only from what's on screen (screenshots and
   the page's labels), and reports each step it took, where it hesitated or
   guessed, what it expected versus what happened, and any console errors.
   - Why it's independent: Claude wrote the app and knows how it is supposed
     to work, so it can't notice unclear labels or hidden actions; a fresh
     agent (ideally a different model) can.
   - When: after a feature that changes what's on screen, and before a
     classmate try-out, to fix obvious snags first.
   - Limits: it can't hear, so "does it sound right" stays with Atlas (it can
     still use the smoke tests' output-level check for "is anything playing");
     it reads labels more carefully than people do, so it finds fewer problems
     than a real first-timer. It supplements classmate feedback, not replaces it.
   - What happens to findings: Claude reports them to Atlas, Atlas picks which
     to fix, and any real bug also gets a smoke test so it stays fixed.
4. **Unusual and ambiguous inputs** (Atlas's partner's idea, 2026-11-10;
   names and imported files done in `e2e/odd-inputs.e2e.ts`, 15 checks,
   which found two bugs; keys, mid-action changes and the browser done in
   `e2e/odd-actions.e2e.ts`, 17 checks, which found three more: see
   Problems. Only the ambiguous goals, below, are still planned). Deliberately feed the app what people don't usually do, and
   check it never crashes, never silently loses saved work, and says in
   words what happened. The rules for files and browser saves already have
   unit tests (broken entries skipped, out-of-range knobs clamped, other
   apps' files turned away, names matched ignoring capitals); what's left is
   the screen. Candidates, roughly most likely to matter first:
   - **Names:** spaces only, 40+ characters, emoji, `<b>tags</b>`, "test"
     when "Test" is saved, a name that's only characters files can't have.
   - **Imported files:** a `.wav` or photo renamed `.json`, an empty file,
     a half-written file, a loop file on the Sound tab, a huge file, an old
     file from before the rename (tagged `synth-workbench`).
   - **Keys and buttons:** holding ten keys at once, mashing Space or Play
     during the count-in or a .wav export, Record while exporting, typing
     in the name box (shouldn't play notes), pressing keys with a dialog open.
   - **Changing things mid-action:** switching time signature, tempo or
     instrument while recording or exporting; Clear grid or loading a saved
     loop while layers play; deleting the loop that's loaded.
   - **The browser:** two tabs open at once (which one's save wins?), a
     private window or full storage, refreshing mid-export, a phone screen.
   - **Ambiguous goals** for the independent agent (step 3): "make it sound
     like rain", "make it faster", "undo that", to see where the app's words
     don't match what people mean.
   How: the cheap, repeatable ones become smoke tests (`e2e/`), anything
   about validation becomes a unit test, and the fuzzy ones go to the
   independent agent. Each surprising result goes to Atlas to decide
   whether it's a bug or fine as is; fixed bugs keep their test.
5. **Break the implementation to validate the tests** (Atlas's partner's
   idea, 2026-11-10). A test that passes no matter what the code does is
   worthless, so we break the app on purpose and check a test turns red.
   - **By hand, for each new test** (doing this now): before a fix, write
     the test and watch it fail ("red-green"); for a new kind of test,
     plant the bug it's meant to catch. Done so far: a startup crash and
     deleted piano recordings both turned the smoke tests red (2026-11-10);
     the accented-file-name and split-emoji tests failed before their fixes.
   - **Automatically, for the unit tests** (planned): a mutation-testing
     tool (StrykerJS, which works with Vitest) makes hundreds of tiny
     changes to `session.ts`, `sharing.ts`, `theory.ts`, `knobDrag.ts` and
     friends (`<` to `<=`, `+` to `-`, a `return` emptied) and reruns the
     tests after each. Every change that no test notices points at a gap.
     It reports a score per file; we'd add tests for the surviving changes
     that matter, not chase 100%.
   - Not for `main.ts` or the browser tests: each run takes ~30 s, so
     hundreds of changes would take hours. Those get the by-hand breaks.
6. **Atlas tries it**: one quick action in the app after each feature,
   especially anything about sound or feel. Required before a feature is Done.
7. **Classmates try it** while Atlas watches (one classmate 10/27, group 11/05).

## Decisions

- 2026-11-03: Restyle, because the app felt "childish" and
  "round/cartoonish" to Atlas, who wanted a professional music app that
  isn't cold. Of three directions (studio hardware, modern DAW, boutique
  gear), Atlas picked studio hardware. Claude's choices: IBM Plex over
  Inter (a little warmer); knobs and LEDs stay round like real gear; the
  washed-out palette applies to light mode only. Atlas found the dark purple
  display "throwing me off"; charcoal was tried first, with oscilloscope
  green or a light LCD screen as alternatives.
- 2026-11-03: Atlas asked to combine Studio and Live loops. Recording
  layers and multi-layer export already existed, so the change was moving
  the Studio panel onto Live loops (below the grid) rather than rebuilding
  it. A stored "studio" tab now opens Live loops. Added `src/layout.test.ts`,
  which checks index.html, written first and seen failing (red-green).
- 2026-10-06: Kept it a web app (TypeScript + Vite, no framework, no
  backend). Reason: the prototype was already a self-contained browser app,
  and a web app is the simplest thing for a classmate to try from a link or
  on Atlas's own laptop.
- 2026-10-06: Split the single-file prototype into `theory.ts` (pure,
  testable music-theory data/helpers) and `main.ts` (audio graph + DOM
  wiring), rather than breaking it up further. Reason: most of the original
  code is tightly-coupled shared mutable state (`state`, `loop`, the live
  `AudioContext`), so splitting it further would mean redesigning it, which
  wasn't the goal of this port — the goal was getting it into a real project
  without changing behavior.
- 2026-10-06: Tried to enable GitHub Pages for a one-click deploy link, but
  Atlas's role on this repo is "write", not "admin" — the course org
  controls that setting, so it can't be flipped from here (confirmed via the
  GitHub API: Pages creation returned 404, and the collaborator-permission
  check shows `write`, not `admin`). Atlas chose to skip remote hosting for
  now and share the app locally (`npm run build && npm run preview`) instead
  of setting up Netlify/Vercel or asking course staff for access.

- 2026-10-13: New instruments are synthesized, not sampled. Atlas chose
  this when offered both; the alternative was playing back recordings of
  real instruments, which would sound more realistic but needs licensed
  audio files and would not respond to the oscillator/filter knobs.
- 2026-10-13: Atlas asked for "all default GarageBand options". Scoped to
  one or two synthesized instruments per GarageBand category instead
  (GarageBand ships several hundred mostly-sampled patches). Atlas approved
  the proposed list and added Trombone.
- 2026-10-13: Presets moved from a row of chips to a drop-down grouped by
  instrument category, at Atlas's request. The category grouping itself was
  Claude's choice.

- 2026-10-13: Clicking a preset loop now also sets tempo, swing, gate, key
  and the Sound-tab instrument, and House/Boom bap/Electro were given their
  own settings to match. This was Claude's choice (Atlas asked only for
  "preset loop options with different vibes"); the alternative was loops
  that change only the grid and leave the current sound alone. Atlas has
  not yet weighed in.
- 2026-10-14: Replaced the native grouped drop-down with a custom hover
  menu (`src/presetMenu.ts`), because Atlas wanted to hover a category and
  then pick from its list, which a native `<select>` can't do. Claude's
  additions: the label reads "Instrument" instead of "Presets", tapping a
  category also opens it (phones have no hover), arrow keys/Enter/Esc work,
  and on narrow screens the instruments open under their category instead
  of beside it.

- 2026-10-14: Piano uses recordings after all, an exception to the
  2026-10-13 "synthesized, not sampled" decision (other instruments stay
  synthesized). Atlas wanted it to "sound like a real piano", which
  synthesis wasn't achieving. Alternatives considered: a General MIDI
  SoundFont piano (smaller but flatter-sounding) or a library like
  `smplr`/Tone.js that fetches samples online each load (adds a dependency
  and needs internet). Recordings are served from the project so it works
  offline; credit to Alexander Holm (CC BY 3.0) is shown on the page.

- 2026-10-20: Nine more instruments switched to recordings, extending the
  Piano exception. Atlas asked for recordings "for every instrument that has
  an available, high quality" option. Chose the tonejs-instruments set (the
  same collection the piano files were downloaded from) for the nine it
  covers. Electric Piano, Clavinet, Marimba, Vibraphone and String Ensemble
  stay synthesized: the only free source found was a General MIDI SoundFont,
  which sounds flatter; Atlas chose to leave them for now. Synth-by-nature
  sounds (FM Bell, basses, leads, pad) were never candidates. Claude's
  choices: each recorded preset now uses a pass-through envelope and open
  filter (like Piano) so the recording isn't muffled; clicking an engine
  button switches back to that synth engine; the waveform and detune
  controls dim while a recording plays; each set's volume was measured and
  evened out (Trombone needed 3× like Piano). The unused cello body
  resonance was removed.

- 2026-10-23: Atlas chose saving loops and sounds as the next improvement
  (over audio export, a public link, MIDI input and undo), because losing
  work on refresh was the biggest gap. Claude's choices: it saves silently
  when the page is hidden or closed (not after every change, and with no
  "start over" button; clicking a preset loop or instrument still resets),
  and it saves one current session rather than a list of named loops.
  Anything invalid in a save falls back to the default.

- 2026-10-23: Saved loops keep their sound as well as the grid, tempo and
  key (Atlas's choice; the alternative kept the current sound). Saved loops
  were built before the studio because they are smaller and the studio can
  save its layers the same way (Atlas agreed). Claude's choices: saving
  under an existing name replaces that loop, delete asks for confirmation,
  loops list in the order they were made.
- 2026-10-23: The Clear preset loop became its own button, because it was
  easy to miss among the presets. Atlas then asked for it beside the tabs,
  doubling as "reset your pedals to the default for that instrument" on the
  Sound tab. Claude's reading of "pedals": every knob plus engine and
  waveform, not volume. Clear grid asks no confirmation (a grid is easy to
  rebuild); Reset sound remembers the last-picked instrument across refreshes.

- 2026-10-23: Studio design, Atlas's choices: a layer records the notes
  played rather than audio (so it keeps its own instrument and saves
  small); takes can be several bars; exact timing is kept, with a one-bar
  count-in. Then: snap is a switch on each layer (not studio-wide at record
  time) with a choice of grid; "measure lengths" means time signatures;
  the swing toggle is an on/off switch that keeps the knob's amount.
  Claude's choices: notes are stored in steps rather than seconds so layers
  follow tempo changes; delay and reverb stay shared rather than per layer;
  snapped off-beat notes follow the loop's swing; preset loops switch back
  to 4/4 with swing on; a layer recorded in another time signature still
  plays, minus notes past the end of the bar.
- 2026-10-27: Separate drum and melody levels, because the drums were
  overpowering the melody (Atlas). Claude's choices: the existing Drums knob
  moved out of the Clock panel (where it was easy to miss) into a new Mix
  panel beside a new Melody knob and the Drums/Melody on-off switches; the
  melody keeps the shared delay and reverb; live keyboard playing and
  studio layers are not affected by the Melody knob.
- 2026-10-27: Classmate feedback (while Atlas watched): their saved
  track got overwritten after they played other loops. Atlas chose fixing
  this first because it was too easy to accidentally overwrite a saved loop.
  Cause: the name box kept the saved loop's name after switching loops, so
  the next Save replaced it with no warning. Claude's choices: a confirm box
  like the one Delete uses (rather than refusing duplicate names), and
  emptying the name box on preset loops and Clear grid. Other feedback not
  acted on yet: dials look like they turn in a circle but drag up and down;
  first-timers wonder which computer keys play which notes.

- 2026-10-27: Dial spinning, Claude's choices (Atlas asked only that
  spinning work): spin and slide both stay, and each drag picks one from
  its first few pixels (moving around the dial = spin, moving away from the
  center or starting in the middle = slide) so they never fight; spinning
  is relative, not jump-to-finger, so grabbing a dial never changes it by
  itself; dragging right now also turns a dial up; the up-down arrow
  cursor became a grab hand. The angle math is in `src/knobDrag.ts`.

- 2026-11-03: Export, Claude's choices: it records what actually comes out
  of the speakers while the loop plays once in real time, rather than
  rendering faster offline, so the file sounds exactly like the app
  (recordings, effects, layers) at the cost of waiting for it to play;
  the export is as long as the longest unmuted layer (at least one bar);
  16-bit .wav, named after the loaded saved loop. Saved loops from before
  the Shaker row load with that row empty.

- 2026-11-03: Sharing files, Atlas's idea: every tab exports what you made
  there, so people can trade presets and loops. Atlas's choice of a file
  per tab over a second, layer-free .wav. Claude's choices: the buttons sit
  beside Reset sound and follow the open tab (hidden on Studio, which
  already has .wav export); export asks for a name; an imported sound
  keeps the listener's own Volume; a file of the other kind still imports
  and switches tabs; importing over a same-named loop asks first; files
  are checked like browser saves (`src/sharing.ts`). Also fixed: loading a
  saved loop while audio was running left the old delay/reverb/volume in
  place until a knob was touched.

- 2026-11-03: In-page dialogs, Atlas asked for the saved-loop delete;
  Claude's choice to switch every browser popup over so they match. Delete
  and Replace buttons are red and Cancel is focused, so Enter can't delete
  by accident; Esc or clicking outside cancels; keys don't play notes while
  a box is open.

- 2026-11-05: Group feedback: the dials are confusing for someone who
  isn't a music person; they suggested hovering a dial to read what it
  changes about the sound. Atlas chose this over the classmate's saving feedback (the
  overwrite fix from 10/27 already covers it), to make the dials "a little
  more beginner-friendly" by explaining terms like "decay". Claude's
  choices: a styled box that appears almost at once instead of the
  browser's slow grey tooltip (the old "spin or drag" tooltip became the
  box's last line); it hides when you grab the dial or scroll; touch
  screens don't show it, since they have no hover.

- 2026-11-05: New fonts and a new name. Atlas still wasn't in love with
  the font (IBM Plex) but couldn't say why yet, so we compared four
  pairings side by side; Atlas picked Archivo for words, Archivo Narrow for
  the all-caps labels and headers (like lettering printed on gear), and
  JetBrains Mono for numbers. Alternatives: Space Grotesk + JetBrains Mono,
  DM Sans + DM Mono. Atlas then asked for the title in the same caps font
  and a better name, and chose "Signal Garden" from seven ideas (others
  included Patchbay, Knobwork, Loophouse). Claude's choice: exported
  sound/loop files keep the hidden tag `synth-workbench`, so files saved
  before the rename still import.

- 2026-11-05: Greenhouse colors to match the new name. From four palettes
  (the old lavender/peach, Greenhouse, Rose garden, Moss and brass) Atlas
  picked Greenhouse, then tuned it by eye: liked the sage green, not the
  terracotta drums and lights (now honey yellow); found a sky-blue
  playing-step outline jarring (now a deeper sage); asked for a paler page
  background. Dark mode got a matching "greenhouse at night" set. The
  subtitle stays "a little polyphonic synth" but is no longer all caps, at
  Atlas's request.

- 2026-11-10: Keyboard refinement, Atlas's choices: narrower black keys and
  rounder bottoms "more like real piano keys"; white keys narrower by showing
  more keys rather than capping the keyboard's width. Three octaves felt
  crowded, 2.5 ending on F looked odd ending on two white keys, so it ends on
  E6. Claude's choices: black keys exactly half a white key; 8px/5px corners
  (visible but not cartoonish); new keys use the usual music-app layout
  (letters for white, number row for black); phones keep two octaves so keys
  stay tappable; the octave buttons stop where the top key would pass C8.

- 2026-11-10: Public link on Vercel, so classmates can use the app without
  borrowing Atlas's computer. Atlas picked Vercel over Netlify and Cloudflare
  Pages and asked Claude to follow Vercel's agent setup guide; only its
  first part (command-line tool and sign-in) was done, since the plugin and
  account connection change Claude Code everywhere and aren't needed for a
  link. Claude's choices: the tool is a dev dependency rather than installed
  system-wide; the project is named signal-garden, but signal-garden.vercel.app
  belongs to someone else, so the link ends in -virid. Deploys are run by hand
  because Vercel can't connect to the course's GitHub organization (the same
  reason GitHub Pages failed on 2026-10-06).

- 2026-11-10: Undo, Atlas's choices: "universal", covering everything on
  screen except My loops (saving and deleting there stay as they are), with
  Redo too. Atlas also decided picking a preset loop mid-take keeps the
  take. Claude's choices: a snapshot of the whole session after each
  action, rather than undo code in every control, so features added later
  are covered automatically; a dial drag or grid swipe is one step, each
  arrow-key press is one; 100 steps; history doesn't survive a refresh;
  Cmd+Z in the name box undoes typing.

- 2026-11-10: Atlas asked what could check the app works; of browser smoke
  tests, a simulated first-time user, an in-app debug log and audio
  measurements, Atlas picked smoke tests first. Claude's choices: Playwright
  (the standard browser-test tool), using its own Chromium rather than the
  installed Chrome (see Problems); sound is measured by tapping every
  connection to the speakers in the test only, so the app's code is
  unchanged; studio recording and .wav export aren't covered yet.

- 2026-11-12: Waveform grid squares: big (10 columns, rows to match), over
  small ~30px "graph paper" squares or medium ~48px ones. Atlas first found
  stretching rows strange and wanted cells to stay roughly square as it
  grows; picked big squares after trying them. Trade-off: at the default
  180px only the middle row line shows. Medium squares would be a
  one-number change if that bothers anyone.

- 2026-11-12: Advanced settings on Live loops. Atlas proposed folding Clock &
  key, Loops and Mix away to make recording layers easier to find. Kept Loops
  visible (Claude's suggestion, Atlas agreed) because presets are how
  first-timers start a beat; closed by default. Atlas found the first version
  "a bit too hidden"; of four fixes offered (live summary, Show/Hide button,
  keeping Tempo out, opening on first visit) Atlas picked summary + button.
  The summary refreshes every frame rather than being wired to the ~10
  places that change loop settings, so none can be missed.

- 2026-11-12: Making layers findable. Atlas felt layers were hidden even
  with Advanced settings folded; Claude measured Record ~1,250px down a
  768px window because the ~480px grid came first. Options: Record next to
  Play, Studio above the grid, layers as grid tracks, or a Beat/Layers switch
  (not recommended: can't see the grid while recording). Atlas picked the
  first two "for now"; tracks stay a maybe for later.

- 2026-11-16: Sheet music, Atlas's choices: edits on the loop's staff change
  the loop (staff and grid stay in sync, so loop notes are limited to the
  scale rows) rather than editing a separate copy; transcription notates
  Studio takes (with count-in and bar lines) rather than a free scratch pad.
  Claude's choices: the staff is drawn as SVG by hand instead of with a
  notation library (VexFlow), so every step has a fixed x and clicks map
  straight back to steps; symbols use the free Noto Music font; drums are
  not written out; overlapping notes are written as ending where the next
  one starts; the loop staff shows one note length (the Gate dial).
- 2026-11-16: Sheet music redesign, Atlas's choices: disconnect it from Live
  loops ("the user can insert whatever notes they want over the existing
  loop, or just write freely"), with a Send button like Export; send melody
  and layers (and drums by default), each on its own staff; Play plays only
  the score; recording works both ways (into the score on the Sheet music
  tab, Studio takes on Live loops without touching the score); sending into
  a score with notes asks add, replace or append; a per-section Send option;
  "+ Add layer" with an instrument menu. Claude's choices: the score isn't
  kept in saved loops or loop files, so loading a loop never overwrites it;
  muted layers and switched-off drums/melody are left out of a full Send;
  melody and layers repeat to the longest layer, as they sound; drum hits
  are written as lasting until the next hit within the beat (hats read as
  eighths, not sixteenths and rests); drum placement: kick bottom space,
  snare third space, clap top space, shaker middle line, hat above the
  staff, open hat a ledger line up with "o"; the score-only Export/Import
  buttons are hidden on this tab and Clear reads "Clear score".
- 2026-11-16: Clef: Auto picks bass when the notes average below A3 (it goes
  by what you hear, octave dials included). Atlas found the bass clef
  surprising; of "always treble", "a switch per staff" and "leave it", Atlas
  picked the switch. It's a per-browser view setting (like the waveform
  size), not part of Undo or saved loops.

- 2026-11-17: Saving scores, Atlas's choice: files first, picked from
  Claude's suggestions (save to files, select and copy bars, print/PDF).
  Claude's choices: the score gets its own `.score.json` file instead of
  riding along in loop files and My loops, so loading a loop still never
  replaces the score; importing over notes asks Replace/Cancel (no Append,
  unlike Send); the score's name is remembered only until a refresh.

- 2026-11-17: Full-page editor, Atlas's choices: lay parts out in systems
  like MuseScore (not each part wrapping on its own); 16 bars by default;
  unticking a layer only hides it ("hidden but still plays") and each layer
  gets its own mute/unmute button; each part's instrument, clef, mute and
  remove live in the Layers menu rather than beside its name on the page.
  Atlas found + Add layer and Played by looked unrelated, so they now share
  one bordered box. Claude's choices: Send pads a fresh score to 16 bars;
  Append continues after the last bar with notes (not after bar 16);
  recording into a hidden layer shows it again; mute and hide are stored in
  the score (so they're in files and Undo); narrower steps so 3–4 bars fit.

- 2026-11-17: Transpose, Atlas's choices: it acts on selected bars (not the
  whole score or picked layers); the key signature stays the same, and
  changing the Key menu only rewrites the key signature and accidentals,
  never the notes (already how it worked; now tested); intervals are picked
  by name with Up/Down and extra octaves, not by semitones. Claude's
  choices: a Write/Select switch, because clicking empty space already adds
  a note; a move that would push any note off the piano moves nothing; no
  transposing during a recording take; only notes that start inside the
  selected bars move.

- 2026-11-17: Seeing more bars, Atlas asked to shrink the bars or the space
  between them. Claude's choices: one Zoom control for the whole page (like
  MuseScore) rather than separate bar-width controls, plus a three-step
  Spacing menu; both are view settings kept per browser, not saved in the
  score, its files or Undo.
- 2026-11-18: Sheet music from outside. Atlas first asked about turning an
  mp3 into sheet music (feasible for a single melody, messy for full songs),
  then a photo of sheet music. Reading a photo well needs an AI model (Claude)
  behind a small paid server function with an API key; Atlas didn't want a
  paid service, so photo import was dropped. Picked instead: import MIDI and
  MusicXML files, which hold the exact notes and are free from sites like
  Mutopia. For pieces longer than the 64-bar limit, Atlas chose to pick a bar
  range over importing the first 64 bars or raising the limit. Atlas's
  finish line: a piano piece shows treble and bass staves with the right
  notes and plays on Piano.
- 2026-11-18: Toolbar, Atlas's choices: two bars with every control still
  visible (over one condensed bar or a settings menu); when they didn't fit
  in the 1080px column, widen the Sheet music tab rather than shrink
  controls or add a third bar. Claude put Layers beside + Add layer in the
  editing bar and Transpose beside Rest/Delete.
- 2026-11-18: Layer names, Atlas's request: unlabeled on the page by default,
  called "Treble"/"Bass" in the Layers menu unless renamed. The part's old
  internal name is kept (Append and clef choices use it); the typed name is
  stored separately as `label`.
- 2026-11-18: Reading width, Atlas's choices: at most six bars a line ("a
  good balance between readability and content density"), with the page
  capped at a printed page's width rather than stretched; then the toolbar
  matched to the page by tightening it (View menu, icon buttons) rather than
  letting each bar wrap. This replaces the full-window tab chosen earlier the
  same day. Claude widened the app column on every tab, not just Sheet music,
  so the header doesn't jump between tabs.
- 2026-11-18: Clearing the loop grid, Atlas's choices: a Clear per section
  rather than one button moved next to the grid, the tab-bar button removed
  on Live loops rather than kept as a second way in, then a Clear all added
  back inside the grid because a single unified clear was still wanted. The
  buttons were made cell-sized because the first ones "felt too small".

- 2026-11-25: Steps 9–16 on phones are reached with page buttons rather than
  by swiping the grid sideways, because a drag on the grid already means
  "paint these cells". Atlas asked that Send/Clear be allowed to be wider
  than one cell on mobile only.
- 2026-11-26: Chord sheet sits in a panel right above the on-screen keyboard
  (Atlas's pick over a sidebar or a pop-up), so the chord list and the lit
  keys are seen together. First version has the 24 major and minor chords;
  7ths and sus could come later. Laptop first; on a phone's one-octave
  keyboard some chords don't fit, so phones need their own design.
- 2026-11-26: Follow-along got its own Play along tab instead of a button on
  Sheet music. Atlas's reason: pressing a key jumped the page, and it was
  ambiguous whether a key was writing to the score or just playing. Atlas
  then asked for one line of bars (a variable number) so the music and the
  keyboard are visible at the same time.

- 2026-11-28: Paste replaces what's in the bars it lands on, like a
  spreadsheet (my choice, not overruled). Copied staves fill the selected
  staff and the ones shown below it; drums paste only onto drums; bars past
  the end of the score are left off. Cut (⌘X) added alongside copy/paste.
  Atlas asked for the selection to move past a paste so repeated ⌘V fills
  bars in a row.

- 2026-11-28: Following both hands: when the hands are further apart than
  the on-screen keyboard reaches, the far note is lit and accepted in the
  nearest octave that fits, so no step is unplayable (my choice, not
  overruled). Held keys are shown but not enforced: the next step moves on
  even if a held key was let go, to keep it forgiving.

- 2026-11-29: Guitar tab. Atlas picked, from options: tab in place of the
  staff (a choice in the layer's Clef menu) rather than under it or a
  whole-page switch; editable on the tab rather than read-only; stems under
  the numbers rather than numbers alone; bass tab for Bass instruments. Each
  note remembers the string it was put on (my choice: otherwise clicking a
  string could put the note on another). First version read the staff at the
  pitch it sounds; Atlas asked for an octave lower "just like in real guitar
  sheet music", so middle C on a treble staff is the A string's 3rd fret.
  Only the tab changed; the sound didn't.
- 2026-11-29: "Simplify" tab as a View switch that only changes how the tab
  is shown (my choice, not overruled) rather than rewriting the saved
  strings, so switching off loses nothing. While on, dragging to another
  string does nothing, since every note goes to its lowest fret anyway.
- 2026-11-29: Tour, Claude's choices (not overruled): a ring around the
  real controls with a card beside them, rather than a slideshow; the page
  stays usable under it so people can try things mid-tour; finishing
  leaves you on the last tab; one tips button whose label follows the tab
  rather than a button inside each panel. Atlas asked that the Undo/Export/
  Import step ring just those buttons, not the whole bar.
- 2026-11-30: Phone keyboard, Atlas's choice: pinned with a fold button,
  over pinned and always open, or moved up under the tabs unpinned.
  Claude's choices: the label "▾ Hide keys" (not to be confused with Hide
  waveform) and moving the credit rather than hiding it.
- 2026-11-30: PDF, Atlas's choices: the browser's print window over a
  one-click download (which needs a PDF library and an embedded font), and
  a choice in the Export menu instead of a button of its own. Claude's
  choices (not overruled): muted layers print solid, hidden ones don't;
  printing stops playback and the metronome, and waits for a recording.
- 2026-12-19: CS 124 ended, so Signal Garden moved to Atlas's own private
  GitHub repository (`Signal-Garden`), and the course's rules came out of
  CLAUDE.md. The project description, Atlas's preferences and the coding
  guidelines stayed.
- 2026-12-19: The repository went public so Atlas can link it from their
  website. It started from a fresh history, over publishing the old one, to
  keep personal details and course material out of the public commits.

## Problems

- 2026-11-30: The first PDF had drum beams printed under the wrong line,
  though its checks (which counted noteheads) passed; making a real PDF and
  looking at it showed it. Shapes had been sorted into lines by height, and
  drum beams reach into the line above. Each line is now drawn on its own,
  and a check compares every kind of mark and looks for strays.
- 2026-11-29: Two browser checks failed now and then in full runs and
  passed alone. Repeating them under load (zoom 25 times on 8 browsers,
  recording 25 times on 8, then 60 on 12) made them fail and showed why; both were the tests, not the app. (1) Zoom measured the
  page's height straight after sending a loop, before it was drawn (it read
  0); it now waits for the music font and a drawn page, and keeps measuring
  until zoom has redrawn. (2) Recording counted note heads: on a busy
  computer a key let go a little late makes a note cross a beat, rightly
  drawn as two tied heads (3–4 heads for 2 notes, while the app said "Wrote
  2 notes"). It now counts notes from that message. 60 of 60 runs of each passed on
  12 browsers after the fix.
- 2026-11-29: Ringing Undo, Redo, Export and Import with one box took in
  the tabs too when that row wrapped onto two lines in a narrow window.
  Fixed by ringing each line separately and cutting matching holes in one
  dimming layer (a ring's own shadow can only leave one hole).
- 2026-11-26: Play along crashed the app on load when it was the saved tab:
  the tab switch at startup ran before the keyboard and chord sheet were set
  up. Fixed with a "keyboard ready" flag that holds that work until then.
- 2026-11-26: After picking a layer or ticking Melody only, typed letters went
  into those controls instead of playing notes; they now hand the keyboard
  back after a change.

- 2026-11-10: Pressing Undo straight after a change could skip that change,
  because the snapshot is taken a moment after each action. Undo and Redo
  now take any pending snapshot first. Caught by the browser tests.

- 2026-11-10: The odd-actions checks found three bugs. (1) Two open tabs
  erased each other's saved loops: each tab wrote back its own old copy of
  My loops. Now every save or delete re-reads the list first, and other
  open tabs update their list straight away (Claude's addition). (2)
  Loading or importing a saved loop during a take kept recording and added
  the layer to the loaded loop; now the take is thrown away with a message,
  like changing the time signature. (3) Export .wav silently did nothing
  during a take; now it is greyed out with a "Finish or cancel the take
  first" hover, like Record during an export. Not changed: picking a preset
  loop mid-take still keeps the take.

- 2026-11-10: The first smoke-test run made macOS ask Atlas to let a
  program "modify apps", because the tests launched the Google Chrome in
  /Applications. Atlas was told to decline; the tests now use Playwright's
  own Chromium (downloaded into its cache folder), which needs no permission
  and also works on a fresh clone.
- 2026-11-10: The odd-inputs checks found two bugs. Exported file names
  dropped accented letters ("Café noir" saved as `Caf noir.loop.json`),
  because the "safe characters" rule only knew English letters; it now
  keeps letters and numbers from any language. Names cut to 40 characters
  could end in half an emoji (a broken �), because JavaScript stores an
  emoji in two slots and the cut could land between them; names are now
  cut only between whole characters. Unit and browser tests cover both.
  Atlas exported "Café noir" and got `Café noir.loop.json`.

- 2026-10-14: Piano "still sounds like strings". Cause: an earlier session
  wrote the code to play piano recordings but never downloaded them, and
  the dev server answers a missing file with the web page itself, so
  decoding failed and Piano fell back to its synthesized tone. Fixed by
  downloading the files (from the Tone.js audio repo, which hosts the
  Salamander set with matching names) and raising their volume 3× to match
  the other instruments.
- 2026-10-23: The page flashed white on every refresh. Cause: under the dev
  server, Vite loads `style.css` through JavaScript, so the browser briefly
  drew the page unstyled. Fixed with a small inline style in `index.html`
  that paints the app's background and hides the content until `style.css`
  shows it again.
- 2026-10-23: Twice a new feature crashed the page on load: code run at
  startup used a variable declared further down the file (`activeSavedLoop`,
  then `currentTab`). Caught in the browser console before Atlas saw it, and
  fixed by moving the declarations above their first use.
- 2026-11-16: Two sheet-music bugs caught by the new browser tests. (1) On an
  empty staff the clef defaulted to treble, so the first note added flipped
  it to bass and the note jumped away from the pointer; the loop staff now
  picks its clef from the pitches its rows can play. (2) Double-clicking a
  note didn't remove it: each click redraws the staff, so the browser never
  saw two clicks on the same element; the staff now spots two presses on
  the same note within 0.4 s itself.
- 2026-11-16: A full browser test run failed widely (silence, font load
  errors) while this Mac's internet and sound dropped out; the last commit
  failed the same way, so it wasn't the app. Once both came back, all 80
  browser tests passed.
- 2026-11-16: Pop-up questions (like Send's append/add/replace) could get
  stuck: they waited for the browser's dialog "close" event, which the
  in-app test browser never delivered while hidden. The buttons now finish
  the question directly; the close event is only used for Esc and clicking
  outside.
- 2026-11-16: The sheet's status line kept losing messages like "Appended…"
  or "Wrote 3 notes…" because the toolbar rewrote its own hint on every
  redraw. The toolbar now only replaces its own messages, or shows a newly
  selected note.
- 2026-11-17: Hand-drawn key-signature sharps had blank holes where the bars
  crossed the uprights. The uprights were traced clockwise and the bars
  counter-clockwise, and SVG's default fill rule leaves overlaps of opposite
  windings empty. Fixed by tracing every stroke clockwise. Earlier the font's
  flat had too small a bowl to tell line from space, which is why key
  signatures are drawn by hand rather than with the music font.
- 2026-11-17: Sixteenth-note flags ran into the rests after them, and
  accidentals into the previous note. Every step had the same width, and
  fast passages need more. Fixed by spacing each note and rest by what it and
  its neighbour reach, and letting each bar's content set its width. Seen
  once afterwards: the browser test "recording on the Sheet music tab writes
  into the score" failed in one full run, then passed in 4 full runs and 8
  runs on its own; probably timing under load, not yet confirmed.
- 2026-11-18: The first XML test library (happy-dom) quietly read MusicXML
  as a web page, so every tag looked wrong; switched the unit tests to jsdom,
  which has a real XML parser. Also, the full browser suite at its default
  parallelism failed widely (sound checks timing out) right after a build;
  the smoke tests passed one at a time and all 91 checks passed with
  `--workers=2`, so it was load, not the app.
- 2026-11-18: The Layers menu ran off the right of the window (Atlas spotted
  it). It grew rightward from the Layers button, which moved near the right
  edge with the two-bar toolbar; its width was already capped to the window.
  Measuring it in code and nudging it back failed when the window resized
  (resize events didn't always arrive), so it now hangs from the right edge
  of the editing bar instead, with a browser check at 1440, 1024 and 375px
  that fails on the old layout. Atlas looked: it fits.
- 2026-11-28: Clicking a quarter note just after a beat wrote an eighth tied
  to a sixteenth, which looked like two sixteenths (Atlas spotted it). Clicks
  snapped to the nearest sixteenth whatever the length, and the same press
  kept dragging, so a tiny wobble moved it too. Fixed by snapping to the
  note's own length; a browser test that fails on the old code covers it.
- 2026-11-28: Clear score turned a bass staff into treble (Atlas spotted it).
  An Auto staff picks its clef from its notes and an empty one fell back to
  treble. Fixed by remembering, per staff, the clef its notes last called for
  (saved in the browser); a browser test that fails on the old code covers it.
- 2026-11-28: Play along drew staves in treble that are bass on Sheet music
  (Atlas spotted it). Its second copy of the drawing read Layers clef choices
  only at page load and judged Auto by just the bars on screen. Fixed by
  passing each staff's Sheet music clef to it; a browser test that fails on
  the old code covers it.
