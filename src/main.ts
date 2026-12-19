import './style.css';
import { NOTE_NAMES, nn, mtof, DRUMS, rowMidi, p16, resizeRow, METERS, PRESETS, PRESET_CATEGORIES, FIXED_TONE_ENGINES, ORGAN_DRAWBARS, BODY_RESONANCES, PATTERNS, KDEF, metronomeBeat } from './theory';
import { pluckedString, pianoTone } from './instruments';
import { RECORDINGS, recordingFile, nearestRecording } from './recordings';
import { chooseDragMode, knobTurn } from './knobDrag';
import { attachKnobHelp } from './knobHelp';
import type { DragMode, Point } from './knobDrag';
import { askBarRange, askChoice, askConfirm, askText, askTranspose } from './dialog';
import { createPresetMenu } from './presetMenu';
import { describeLoopSettings } from './loopSummary';
import { EARLY_ALLOWANCE, exportBars, finishTake, layerBar, nextLayerName, notesInBar, snapNotes, swungPosition } from './studio';
import type { HeldNote, Layer } from './studio';
import { UndoHistory } from './history';
import { DRUM_LINES, accidentalCount, keySignature } from './notation';
import type { StaffNote } from './notation';
import { INTERVALS, MAX_SCORE_BARS, SCORE_BPM, barsUsed, clearBars, copyBars, describeInterval, drumHitLengths, transposeBars, emptyScore, hasNotes, insertRest, pasteBars, repeatNotes, resizeScore, scoreSteps, sendToScore, wholeStepNotes } from './score';
import type { BarClip, Score, ScoreNote, ScorePart, SendMode } from './score';
import { createSheetMusic } from './sheetMusic';
import type { StaffSpec } from './sheetMusic';
import { SCOPE_DEFAULT_HEIGHT, SCOPE_GRID_COLUMNS, SCOPE_MIN_HEIGHT, clampScopeHeight, parseStoredScopeHeight, scopeGridLines, scopeMaxHeight } from './scopeSize';
import { SAVED_LOOPS_KEY, STORAGE_KEY, cleanLoopName, deleteLoop, findSavedLoop, parseSavedLoops, parseSession, saveLoop, serializeSession, withoutScore } from './session';
import type { Meter, MeterName, ScaleName, SynthPreset, LoopVibe } from './theory';
import type { RecordingName } from './recordings';
import { MAX_SHARED_FILE_BYTES, parseSharedFile, safeFileName, serializeSharedFile } from './sharing';
import type { SharedFile } from './sharing';
import { printScore } from './printScore';
import { startTour, tabTourSteps } from './tour';
import { MAX_MUSIC_FILE_BYTES, importedScore, isMusicFileName, pieceBars, pieceMeter, readMusicFile } from './musicImport';
import { encodeWav } from './wav';
import { stepPages } from './stepPages';
import { chordKeyIndexes, chordLongName, chordName } from './chords';
import type { ChordKind } from './chords';
import { SONGS, songKeyIndexes } from './songs';
import type { Song } from './songs';
import { MAX_WINDOW_BARS, followSteps, keySpans, keysOnKeyboard, octaveToShow, slideWindow, stepPlayed } from './followAlong';
import type { FollowStep } from './followAlong';
import type { LoopState, SavedLoop, Session, SynthState } from './session';

const $ = <T extends Element = HTMLElement>(s: string): T => document.querySelector<T>(s)!;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/* ---------- state ---------- */
const state: SynthState = { engine: 'analog', wave: 'sawtooth', octave: 0, detune: 12, fmRatio: 2, fmDepth: 3, vibrato: 0, body: 0, cutoff: 2400, res: 6, envAmt: .45, a: .01, d: .35, s: .55, r: .4, delayTime: .32, feedback: .38, delayMix: .25, reverb: .25, volume: .7 };

const loop: LoopState = { bpm: 118, swing: .1, gate: 1, drumLevel: .8, melLevel: .8, root: 0, scale: 'minPent', seqOct: 3, drumsOn: true, melOn: true, swingOn: true, meter: '4/4' };

const grid = { drum: DRUMS.map(() => Array(16).fill(false)), mel: Array.from({ length: 8 }, () => Array(16).fill(false)) };

/* ---------- audio graph ---------- */
let ctx: AudioContext, master: GainNode, synthBus: GainNode, drumBus: GainNode, melodyBus: GainNode, analyser: AnalyserNode;
let delay: DelayNode, delayFb: GainNode, delaySend: GainNode;
let noiseBuf: AudioBuffer;

interface Voice { out: GainNode; filt: BiquadFilterNode; srcs: AudioScheduledSourceNode[]; t0: number; a: number; r: number; released: boolean }
const voices = new Set<Voice>();

function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new AudioContext();
  master = ctx.createGain(); master.gain.value = state.volume;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .2;
  analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
  master.connect(comp); comp.connect(analyser); analyser.connect(ctx.destination);
  synthBus = ctx.createGain(); synthBus.connect(master);
  drumBus = ctx.createGain(); drumBus.gain.value = loop.drumLevel; drumBus.connect(master);
  // The melody grid feeds the synth bus so it keeps the delay and reverb, with its own level on the way in.
  melodyBus = ctx.createGain(); melodyBus.gain.value = loop.melLevel; melodyBus.connect(synthBus);
  // delay
  delay = ctx.createDelay(2); delay.delayTime.value = state.delayTime;
  delayFb = ctx.createGain(); delayFb.gain.value = state.feedback;
  const dTone = ctx.createBiquadFilter(); dTone.type = 'lowpass'; dTone.frequency.value = 4200;
  delaySend = ctx.createGain(); delaySend.gain.value = state.delayMix;
  synthBus.connect(delaySend); delaySend.connect(delay); delay.connect(dTone); dTone.connect(delayFb); delayFb.connect(delay); dTone.connect(master);
  // reverb
  const conv = ctx.createConvolver(); conv.buffer = makeImpulse(2.6);
  const revSend = ctx.createGain(); revSend.gain.value = state.reverb;
  synthBus.connect(revSend); revSend.connect(conv); conv.connect(master);
  const drumRev = ctx.createGain(); drumRev.gain.value = .08; drumBus.connect(drumRev); drumRev.connect(conv);
  // noise
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  $('#startHint').hidden = true;
  prepareInstrument();
  studioLayers.forEach((l) => { const name = activeRecording(l.sound); if (name) loadRecordings(name); });
  revSendRef = revSend;
}
let revSendRef: GainNode;
function makeImpulse(sec: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  return b;
}

// Modeled tones are rendered once per pitch and reused, since rendering takes a few milliseconds.
const toneCache = new Map<string, AudioBuffer>();
function modeledTone(engine: 'string' | 'piano', midi: number): AudioBuffer {
  const key = engine + ':' + midi;
  let buf = toneCache.get(key);
  if (!buf) {
    const samples = engine === 'string' ? pluckedString(mtof(midi), ctx.sampleRate) : pianoTone(mtof(midi), ctx.sampleRate);
    buf = ctx.createBuffer(1, samples.length, ctx.sampleRate); buf.copyToChannel(samples, 0);
    toneCache.set(key, buf);
  }
  return buf;
}

/*
 * Recorded instruments, each loaded the first time it is used. Credits are shown on the page:
 * piano is the Salamander Grand Piano by Alexander Holm, the rest come from
 * Nicholas Brosowsky's tonejs-instruments; all CC BY 3.0.
 */
type LoadState = 'loading' | 'ready' | 'failed';
const recordings = new Map<string, AudioBuffer>();
const recordingLoad = new Map<RecordingName, LoadState>();
const recordingKey = (name: RecordingName, midi: number) => name + ':' + midi;

/** The recorded instrument a sound plays, if any. The Piano engine always uses the piano recordings. */
function activeRecording(sound: SynthState = state): RecordingName | undefined {
  return sound.recording ?? (sound.engine === 'piano' ? 'piano' : undefined);
}

async function loadRecordings(name: RecordingName) {
  const load = recordingLoad.get(name);
  if (load === 'loading' || load === 'ready') return;
  recordingLoad.set(name, 'loading'); renderInstrumentStatus();
  try {
    await Promise.all(RECORDINGS[name].notes.map(async (midi) => {
      const file = recordingFile(midi), res = await fetch(`${import.meta.env.BASE_URL}samples/${name}/${file}`);
      if (!res.ok) throw new Error(`${name}/${file}: HTTP ${res.status}`);
      recordings.set(recordingKey(name, midi), await ctx.decodeAudioData(await res.arrayBuffer()));
    }));
    recordingLoad.set(name, 'ready');
  } catch (err) {
    recordingLoad.set(name, 'failed');
    console.error(`Could not load the ${name} recordings`, err);
  }
  renderInstrumentStatus();
}
function renderInstrumentStatus() {
  const name = activeRecording(), load = name && recordingLoad.get(name);
  $('#instrumentStatus').textContent = load === 'loading' ? 'Loading instrument recordings…'
    : load === 'failed' ? 'Couldn’t load this instrument’s recordings, so it is using a synthesized sound. Reload the page to try again.'
    : '';
}

/**
 * Keys on the on-screen keyboard, counting black ones: C to the E two octaves up where
 * there's room, and one octave (C to C) on phones so each key is wide enough to tap
 * (Atlas, 2026-11-25: two octaves made the keys too thin); − and + reach the rest.
 */
const narrowScreen = matchMedia('(max-width: 560px)');
const keyboardKeys = () => (narrowScreen.matches ? 13 : 29);
/**
 * Get the current instrument ready to play instantly: load its recordings,
 * or render the visible keyboard's guitar tones a note at a time in the background.
 */
function prepareInstrument() {
  renderInstrumentStatus();
  if (!ctx) return;
  const recording = activeRecording();
  if (recording) { loadRecordings(recording); return; }
  const engine = state.engine;
  if (engine !== 'string') return;
  const first = 12 * (baseOct + 1 + state.octave);
  let next = 0;
  const renderOne = () => {
    if (state.engine !== engine || next >= keyboardKeys()) return;
    modeledTone(engine, first + next++);
    setTimeout(renderOne, 0);
  };
  setTimeout(renderOne, 0);
}

let organWaveCache: PeriodicWave | null = null;
function organWave(): PeriodicWave {
  if (!organWaveCache) {
    const harmonics = Object.keys(ORGAN_DRAWBARS).map(Number), size = Math.max(...harmonics) + 1;
    const sines = new Float32Array(size); harmonics.forEach((n) => (sines[n] = ORGAN_DRAWBARS[n]));
    organWaveCache = ctx.createPeriodicWave(new Float32Array(size), sines);
  }
  return organWaveCache;
}

const VIBRATO_HZ = 5.6, VIBRATO_DELAY = .18, VIBRATO_FADE_IN = .35;

/**
 * Starts a note at time `t`, played with `p`: the current sound unless a studio layer passes its own.
 * It goes to `bus`, which the melody grid sets so its notes follow the Melody level.
 */
function startVoice(midi: number, t: number, vel = 1, p: SynthState = state, bus: GainNode = synthBus): Voice {
  const pitched = midi + 12 * p.octave, f = mtof(pitched);
  const out = ctx.createGain(); out.gain.value = 0;
  const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = .7 + p.res;
  let tail: AudioNode = filt;
  if (p.body) BODY_RESONANCES.forEach((r) => {
    const peak = ctx.createBiquadFilter(); peak.type = 'peaking'; peak.frequency.value = r.freq; peak.Q.value = r.q; peak.gain.value = r.db * p.body!;
    tail.connect(peak); tail = peak;
  });
  tail.connect(out); out.connect(bus);
  const srcs: AudioScheduledSourceNode[] = [], pitchParams: AudioParam[] = [];
  const add = (type: OscillatorType, freq: number, det: number, gain: number) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = det;
    const g = ctx.createGain(); g.gain.value = gain; o.connect(g); g.connect(filt); o.start(t); srcs.push(o); pitchParams.push(o.detune); return o;
  };
  const recordingName = activeRecording(p), recordingSet = recordingName && RECORDINGS[recordingName];
  const nearest = recordingSet ? nearestRecording(recordingSet.notes, pitched) : undefined;
  const recording = recordingName && nearest && recordings.get(recordingKey(recordingName, nearest.sample));
  if (recordingSet && nearest && recording) {
    const src = ctx.createBufferSource(), level = ctx.createGain();
    src.buffer = recording; src.detune.value = nearest.detuneCents; level.gain.value = recordingSet.level;
    src.connect(level); level.connect(filt); src.start(t); srcs.push(src); pitchParams.push(src.detune);
  } else if (p.engine === 'string' || p.engine === 'piano') {
    // Rendered tones come out quieter than the oscillator engines, so bring them up to match.
    const src = ctx.createBufferSource(), level = ctx.createGain();
    src.buffer = modeledTone(p.engine, pitched); level.gain.value = p.engine === 'string' ? 2 : 1.4;
    src.connect(level); level.connect(filt); src.start(t); srcs.push(src); pitchParams.push(src.detune);
  } else if (p.engine === 'organ') {
    add('sine', f / 2, 0, .9).setPeriodicWave(organWave());
  } else if (p.engine === 'fm') {
    const car = add(p.wave, f, 0, .9);
    const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f * (p.fmRatio ?? 2);
    const mg = ctx.createGain(), depth = f * (p.fmDepth ?? 3);
    mg.gain.setValueAtTime(depth, t);
    mg.gain.setTargetAtTime(depth * (.15 + .5 * p.s), t + p.a, Math.max(.01, p.d / 3));
    mod.connect(mg); mg.connect(car.frequency); mod.start(t); srcs.push(mod); pitchParams.push(mod.detune);
  } else if (p.engine === 'super') {
    [-1, -.5, 0, .5, 1].forEach((k) => add(p.wave, f, k * (p.detune ?? 12) * 1.6, .24));
  } else {
    add(p.wave, f, -(p.detune ?? 12) / 2, .5); add(p.wave, f, (p.detune ?? 12) / 2, .5);
  }
  if (p.vibrato) {
    const lfo = ctx.createOscillator(), depth = ctx.createGain(); lfo.frequency.value = VIBRATO_HZ;
    depth.gain.setValueAtTime(0, t + VIBRATO_DELAY); depth.gain.linearRampToValueAtTime(p.vibrato, t + VIBRATO_DELAY + VIBRATO_FADE_IN);
    lfo.connect(depth); pitchParams.forEach((param) => depth.connect(param)); lfo.start(t); srcs.push(lfo);
  }
  const peak = .22 * vel, sus = Math.max(.0001, peak * p.s), g = out.gain;
  g.setValueAtTime(0, t); g.linearRampToValueAtTime(peak, t + p.a); g.setTargetAtTime(sus, t + p.a, Math.max(.005, p.d / 3));
  const c = p.cutoff, top = Math.min(18000, c * (1 + p.envAmt * 8));
  filt.frequency.setValueAtTime(c, t); filt.frequency.linearRampToValueAtTime(top, t + p.a); filt.frequency.setTargetAtTime(c, t + p.a, Math.max(.01, p.d / 3));
  const v: Voice = { out, filt, srcs, t0: t, a: p.a, r: p.r, released: false };
  srcs[0].onended = () => { out.disconnect(); voices.delete(v); updateVoiceCount(); };
  voices.add(v);
  if (voices.size > 32) { const oldest = voices.values().next().value; if (oldest) { oldest.r = .03; release(oldest, ctx.currentTime); } }
  updateVoiceCount();
  return v;
}
function release(v: Voice, t: number) {
  if (v.released) return; v.released = true;
  const g = v.out.gain, now = ctx.currentTime;
  t = Math.max(t, now);
  const gAny = g as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
  if (gAny.cancelAndHoldAtTime) gAny.cancelAndHoldAtTime(t);
  else if (t <= now + .01) { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); }
  else t = Math.max(t, v.t0 + v.a);
  g.setTargetAtTime(0, t, Math.max(.005, v.r / 4));
  const stopAt = t + v.r * 1.6 + .1;
  v.srcs.forEach((o) => { try { o.stop(stopAt); } catch { /* already stopped */ } });
}
function updateVoiceCount() { $('#voiceReadout').textContent = voices.size + (voices.size === 1 ? ' voice' : ' voices'); }

function applyParam(k: string) {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (k === 'volume') master.gain.setTargetAtTime(state.volume, now, .02);
  if (k === 'delayTime') delay.delayTime.setTargetAtTime(state.delayTime, now, .05);
  if (k === 'feedback') delayFb.gain.setTargetAtTime(state.feedback, now, .02);
  if (k === 'delayMix') delaySend.gain.setTargetAtTime(state.delayMix, now, .02);
  if (k === 'reverb') revSendRef.gain.setTargetAtTime(state.reverb, now, .02);
  if (k === 'cutoff' || k === 'res') voices.forEach((v) => {
    if (k === 'cutoff') { v.filt.frequency.cancelScheduledValues(now); v.filt.frequency.setTargetAtTime(state.cutoff, now, .03); }
    else v.filt.Q.setTargetAtTime(.7 + state.res, now, .03);
  });
}

/* ---------- drums ---------- */
function noise(t: number, dur: number) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.start(t); s.stop(t + dur); return s; }
function env(node: GainNode, t: number, peak: number, decay: number) { node.gain.setValueAtTime(peak, t); node.gain.exponentialRampToValueAtTime(.0008, t + decay); }
const drumFns: ((t: number, v: number) => void)[] = [
  (t, v) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + .12); env(g, t, 1 * v, .45); o.connect(g); g.connect(drumBus); o.start(t); o.stop(t + .5); },
  (t, v) => {
    const n = noise(t, .25), hp = ctx.createBiquadFilter(), g = ctx.createGain(); hp.type = 'highpass'; hp.frequency.value = 1200; env(g, t, .55 * v, .18); n.connect(hp); hp.connect(g); g.connect(drumBus);
    const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(150, t + .08); env(og, t, .4 * v, .1); o.connect(og); og.connect(drumBus); o.start(t); o.stop(t + .15);
  },
  (t, v) => {
    const n = noise(t, .3), bp = ctx.createBiquadFilter(), g = ctx.createGain(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = .8;
    [0, .012, .024].forEach((o) => { g.gain.setValueAtTime(.6 * v, t + o); g.gain.exponentialRampToValueAtTime(.05, t + o + .01); });
    g.gain.setValueAtTime(.5 * v, t + .034); g.gain.exponentialRampToValueAtTime(.0008, t + .22); n.connect(bp); bp.connect(g); g.connect(drumBus);
  },
  (t, v) => { const n = noise(t, .08), hp = ctx.createBiquadFilter(), g = ctx.createGain(); hp.type = 'highpass'; hp.frequency.value = 7000; env(g, t, .22 * v, .05); n.connect(hp); hp.connect(g); g.connect(drumBus); },
  (t, v) => { const n = noise(t, .4), hp = ctx.createBiquadFilter(), g = ctx.createGain(); hp.type = 'highpass'; hp.frequency.value = 6500; env(g, t, .2 * v, .32); n.connect(hp); hp.connect(g); g.connect(drumBus); },
  // A shaker swells in for a moment instead of snapping on like a hat, so its gain ramps up before it decays.
  (t, v) => {
    const n = noise(t, .12), bp = ctx.createBiquadFilter(), g = ctx.createGain(); bp.type = 'bandpass'; bp.frequency.value = 6000; bp.Q.value = 1.2;
    g.gain.setValueAtTime(.0008, t); g.gain.linearRampToValueAtTime(.18 * v, t + .015); g.gain.exponentialRampToValueAtTime(.0008, t + .1); n.connect(bp); bp.connect(g); g.connect(drumBus);
  },
];
/** Hats and shakers lean on the beat and lighten off it, so a row of them doesn't sound like a machine gun. */
const ACCENTED_DRUMS = new Set(['Hat', 'Shaker']);
const drumVelocity = (row: number, s: number) => (ACCENTED_DRUMS.has(DRUMS[row]) ? (s % 2 ? .65 : 1) : 1);

/* ---------- sequencer ---------- */
let playing = false, timer = 0, nextTime = 0, curStep = 0, nowStep = -1, barIndex = -1;
/** The score playing (or recording) on the Sheet music tab; the loop and the score never play at once. */
let scorePlayer: ScorePlayer | null = null;
/** When the loop's first bar started, in AudioContext time, and the bar it stops itself at (for exports). */
let loopStart = 0, loopEndBar = Infinity;
const uiQueue: { s: number; t: number }[] = [];
const stepDur = () => 60 / loop.bpm / 4;
const meter = () => METERS[loop.meter];
const swingAmount = () => (loop.swingOn ? loop.swing : 0);
function playStep(s: number, t: number) {
  if (loop.drumsOn) grid.drum.forEach((row, i) => { if (row[s]) drumFns[i](t, drumVelocity(i, s)); });
  if (loop.melOn) grid.mel.forEach((row, r) => { if (row[s]) { const v = startVoice(rowMidi(r, loop.root, loop.scale, loop.seqOct), t, .8, state, melodyBus); release(v, t + stepDur() * loop.gate); } });
}
function sched() {
  while (nextTime < ctx.currentTime + .12) {
    if (curStep === 0 && barIndex + 1 === loopEndBar) { stopLoop(); return; }
    if (curStep === 0) startBar(++barIndex, nextTime);
    playStep(curStep, nextTime);
    if (metronomeOn && take?.phase !== 'countin') clickOnBeat(meter(), curStep, nextTime);
    uiQueue.push({ s: curStep, t: nextTime });
    nextTime += stepDur() * (curStep % 2 === 0 ? 1 + swingAmount() : 1 - swingAmount());
    curStep = (curStep + 1) % meter().steps;
  }
}
function startLoop(endBar = Infinity) {
  initAudio(); if (playing) return;
  if (scorePlayer) stopScore();
  playing = true; curStep = 0; barIndex = -1; nextTime = loopStart = ctx.currentTime + .06; loopEndBar = endBar;
  layerFirstBar.clear();
  stopFreeMetronome();
  sched(); timer = window.setInterval(sched, 25); updateTransport();
}
function stopLoop() {
  playing = false; clearInterval(timer); uiQueue.length = 0; setPlayhead(-1); updateTransport();
  cancelLayerVoices(() => true);
  dropTake('The loop stopped, so that take was thrown away.');
  startFreeMetronome();
}
const PLAY_ICON = '<svg class="ico" viewBox="0 0 10 10"><path d="M1 0 L10 5 L1 10Z" fill="currentColor"/></svg>';
const STOP_ICON = '<svg class="ico" viewBox="0 0 10 10"><rect width="10" height="10" fill="currentColor"/></svg>';
/** The Play button at the top plays the score on the Sheet music tab and the loop everywhere else. */
function updateTransport() {
  const b = $('#playBtn'), onSheet = currentTab === 'sheet' || currentTab === 'play', active = onSheet ? !!scorePlayer : playing;
  b.setAttribute('aria-pressed', String(active));
  b.innerHTML = (active ? STOP_ICON : PLAY_ICON) + `<span>${active ? 'Stop' : 'Play'} ${onSheet ? 'score' : 'loop'}</span>`;
  const gridPlay = $('#gridPlayBtn');
  gridPlay.setAttribute('aria-pressed', String(playing));
  gridPlay.innerHTML = (playing ? STOP_ICON : PLAY_ICON) + `<span>${playing ? 'Stop' : 'Play'} loop</span>`;
  renderTabBadges();
  renderScoreTransport();
}
/** The Play button and Space bar: stopping during an export cancels it, so the file doesn't end in silence. */
function togglePlay() {
  if (exporting) cancelExport('Export cancelled.');
  else if (currentTab === 'sheet' || currentTab === 'play') toggleScore();
  else if (playing) stopLoop(); else startLoop();
}
$('#playBtn').addEventListener('click', togglePlay);
// On a phone the grid is far below the Play button at the top and there's no Space bar, so it has a Play of its own (Atlas, 2026-11-30).
$('#gridPlayBtn').addEventListener('click', togglePlay);

/* ---------- knobs ---------- */
type KnobTarget = Record<string, number>;
const knobs: Record<string, { set: (v: number, silent?: boolean) => void; render: () => void; el: HTMLElement }> = {};
function arcPath(r: number, a0: number, a1: number) {
  const pt = (a: number): [number, number] => [28 + r * Math.sin(a * Math.PI / 180), 28 - r * Math.cos(a * Math.PI / 180)];
  const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
function makeKnob(key: string, target: KnobTarget, mount: HTMLElement, onChange: (k: string) => void) {
  const d = KDEF[key], def = target[key];
  const toN = (v: number) => (d.curve === 'log' ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min));
  const fromN = (n: number) => (d.curve === 'log' ? d.min * Math.pow(d.max / d.min, n) : d.min + n * (d.max - d.min));
  const el = document.createElement('div'); el.className = 'knob';
  el.innerHTML = `<div class="knob-dial" role="slider" tabindex="0" id="knob-${key}" aria-label="${d.label}" aria-valuemin="${d.min}" aria-valuemax="${d.max}">
    <svg viewBox="0 0 56 56"><circle class="cap" cx="28" cy="28" r="16"/><path class="trk" d="${arcPath(23, -135, 135)}"/><path class="val"/><line class="ptr" x1="28" y1="28" x2="28" y2="15"/></svg></div>
    <div class="knob-label">${d.label}</div><div class="knob-value"></div>`;
  mount.appendChild(el);
  const dial = el.querySelector<HTMLElement>('.knob-dial')!, val = el.querySelector('.val')!, ptr = el.querySelector('.ptr')!, out = el.querySelector('.knob-value')!;
  function render() {
    const n = clamp(toN(target[key]), 0, 1), ang = -135 + 270 * n;
    val.setAttribute('d', n < .004 ? '' : arcPath(23, -135, ang));
    ptr.setAttribute('transform', `rotate(${ang} 28 28)`);
    out.textContent = d.fmt(target[key]);
    dial.setAttribute('aria-valuenow', String(target[key])); dial.setAttribute('aria-valuetext', d.fmt(target[key]));
  }
  function set(v: number, silent?: boolean) {
    if (d.step) v = Math.round(v / d.step) * d.step;
    v = clamp(v, d.min, d.max); v = +v.toFixed(4);
    if (v === target[key]) { render(); return; }
    target[key] = v; render(); if (!silent) onChange(key);
  }
  let drag: { center: Point; start: Point; prev: Point; mode: DragMode | null; n: number } | null = null;
  dial.addEventListener('pointerdown', (e) => {
    dial.setPointerCapture(e.pointerId);
    const box = dial.getBoundingClientRect(), at = { x: e.clientX, y: e.clientY };
    drag = { center: { x: box.left + box.width / 2, y: box.top + box.height / 2 }, start: at, prev: at, mode: null, n: toN(target[key]) };
    dial.focus(); e.preventDefault();
  });
  dial.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const now = { x: e.clientX, y: e.clientY };
    if (!drag.mode) {
      drag.mode = chooseDragMode(drag.center, drag.start, now);
      if (!drag.mode) return;
      drag.prev = drag.start;
    }
    drag.n = clamp(drag.n + knobTurn(drag.mode, drag.center, drag.prev, now, e.shiftKey), 0, 1);
    drag.prev = now;
    set(fromN(drag.n));
  });
  const end = () => (drag = null);
  dial.addEventListener('pointerup', end); dial.addEventListener('pointercancel', end);
  dial.addEventListener('dblclick', () => set(def));
  dial.addEventListener('keydown', (e) => {
    const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (dir) { e.preventDefault(); e.stopPropagation(); d.step ? set(target[key] + dir * d.step) : set(fromN(clamp(toN(target[key]) + dir * (e.shiftKey ? .005 : .025), 0, 1))); }
    if (e.key === 'Home') { e.preventDefault(); set(d.min); }
    if (e.key === 'End') { e.preventDefault(); set(d.max); }
  });
  attachKnobHelp(el, dial, d.label, d.help);
  render();
  knobs[key] = { set, render, el };
}
const stateAsKnobTarget = state as unknown as KnobTarget;
const loopAsKnobTarget = loop as unknown as KnobTarget;
const onSynthChange = (k: string) => { applyParam(k); markCustom(); drawAdsr(); };
(['octave', 'detune', 'fmRatio', 'fmDepth', 'vibrato'] as const).forEach((k) => makeKnob(k, stateAsKnobTarget, $('#k-osc'), onSynthChange));
(['cutoff', 'res', 'envAmt', 'body'] as const).forEach((k) => makeKnob(k, stateAsKnobTarget, $('#k-filter'), onSynthChange));
(['a', 'd', 's', 'r'] as const).forEach((k) => makeKnob(k, stateAsKnobTarget, $('#k-env'), onSynthChange));
(['delayTime', 'feedback', 'delayMix', 'reverb', 'volume'] as const).forEach((k) => makeKnob(k, stateAsKnobTarget, $('#k-fx'), (k) => { applyParam(k); if (k !== 'volume') markCustom(); }));
(['bpm', 'swing', 'gate'] as const).forEach((k) => makeKnob(k, loopAsKnobTarget, $('#k-clock'), () => ($('#bpmReadout').textContent = loop.bpm + ' BPM')));
/** Sets the drum and melody buses to the Mix knobs, so each part of the loop can be turned up or down on its own. */
function applyMixLevels() {
  if (!ctx) return;
  drumBus.gain.setTargetAtTime(loop.drumLevel, ctx.currentTime, .02);
  melodyBus.gain.setTargetAtTime(loop.melLevel, ctx.currentTime, .02);
}
(['drumLevel', 'melLevel'] as const).forEach((k) => makeKnob(k, loopAsKnobTarget, $('#k-mix'), applyMixLevels));

/* segmented */
function bindSeg(id: string, key: 'engine' | 'wave') {
  const seg = $(id);
  const render = () => seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === state[key])));
  seg.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    (state[key] as string) = b.dataset.v!; render(); markCustom();
    if (key === 'engine') { state.recording = undefined; dimFm(); prepareInstrument(); }
  });
  render(); return render;
}
const renderEngine = bindSeg('#engineSeg', 'engine'), renderWave = bindSeg('#waveSeg', 'wave');
function dimFm() {
  const fixedTone = FIXED_TONE_ENGINES.includes(state.engine) || state.recording !== undefined;
  ['fmRatio', 'fmDepth'].forEach((k) => knobs[k].el.classList.toggle('dim', state.engine !== 'fm'));
  knobs.detune.el.classList.toggle('dim', state.engine === 'fm' || fixedTone);
  $('#waveSeg').classList.toggle('dim', fixedTone);
}
dimFm();

/* presets */
let activePreset: string | null = 'Glass Lead';
/** The instrument last picked from the menu, which Reset sound returns to even after its knobs have been changed. */
let basePreset = 'Glass Lead';
type Tab = 'sound' | 'loops' | 'sheet' | 'play';
const TABS: Tab[] = ['sound', 'loops', 'sheet', 'play'];
let currentTab: Tab = 'sound';
/** Set once the on-screen keyboard (and the code after it) is set up, so the first tab switch at startup can wait for it. */
let keyboardReady = false;
const resetBtn = $('#resetBtn');
/** The button beside the tabs resets the sound on Sound, clears the grid on Live loops and clears the score on Sheet music. */
function renderResetButton() {
  const [label, title] = currentTab === 'sound' ? ['Reset sound', `Put every knob back to how ${basePreset} starts`]
    : currentTab === 'loops' ? ['', ''] // Live loops clears by the grid, with a Clear beside each section
    : ['Clear score', 'Remove every note from the score (the parts, tempo and key stay). Undo brings them back.'];
  resetBtn.textContent = label; resetBtn.title = title; resetBtn.hidden = currentTab === 'loops' || currentTab === 'play';
}
const presetMenu = createPresetMenu($('#presetMenu'), PRESET_CATEGORIES, applyPreset);
function renderPresets() { presetMenu.setCurrent(activePreset); }
function applyPreset(name: string) {
  applySound({ vibrato: 0, body: 0, recording: undefined, ...PRESETS[name] });
  activePreset = name; basePreset = name; renderPresets(); renderResetButton();
}
/** Turns every knob and switch to the given sound, including the parts already playing. */
function applySound(p: SynthPreset) {
  (Object.entries(p) as [string, number | string][]).forEach(([k, v]) => { if (typeof v === 'number' && knobs[k]) { knobs[k].set(v, true); applyParam(k); } else (state as unknown as Record<string, number | string>)[k] = v; });
  renderEngine(); renderWave(); dimFm(); drawAdsr(); prepareInstrument();
}
function markCustom() { activePreset = null; renderPresets(); }
renderPresets();

/* ---------- ADSR drawing ---------- */
let css: Record<string, string> = {};
function readCss() { const cs = getComputedStyle(document.documentElement); ['--accent', '--edge', '--ink-soft', '--screen', '--screen-grid', '--trace', '--accent-soft', '--accent-deep'].forEach((k) => (css[k] = cs.getPropertyValue(k).trim())); }
readCss();
function fitCanvas(c: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] {
  const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); return [g, w, h];
}
function drawAdsr() {
  const c = $<HTMLCanvasElement>('#adsr'); const [g, w, h] = fitCanvas(c);
  g.clearRect(0, 0, w, h);
  const hold = .35, total = state.a + state.d + hold + state.r, sx = (w - 4) / total, top = 4, bot = h - 3;
  const pts: [number, number][] = [[0, bot], [state.a, top], [state.a + state.d, bot - (bot - top) * state.s], [state.a + state.d + hold, bot - (bot - top) * state.s], [total, bot]];
  g.beginPath(); pts.forEach(([t, y], i) => { const x = 2 + t * sx; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.fillStyle = css['--accent-soft']; g.lineTo(2 + total * sx, bot); g.closePath(); g.fill();
  g.beginPath(); pts.forEach(([t, y], i) => { const x = 2 + t * sx; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.strokeStyle = css['--accent-deep']; g.lineWidth = 2.5; g.lineJoin = 'round'; g.stroke();
  g.strokeStyle = css['--edge']; g.lineWidth = 1; g.beginPath(); g.moveTo(0, bot + .5); g.lineTo(w, bot + .5); g.stroke();
}

/* ---------- scope ---------- */
const scope = $<HTMLCanvasElement>('#scope'); let tbuf: Float32Array<ArrayBuffer> | null = null, frame = 0;
/* The waveform can be hidden to give the panels below more room. The note, voice count and start
   hint stay visible. Whether it's hidden is a per-browser view choice, like the open tab, so it is
   kept out of the saved sound, loops, exported files and Undo. */
const scopeToggle = $<HTMLButtonElement>('#scopeToggle');
function showScope(visible: boolean) {
  scope.hidden = !visible;
  scopeToggle.setAttribute('aria-expanded', String(visible));
  scopeToggle.textContent = visible ? '▴ Hide waveform' : '▾ Show waveform';
}
scopeToggle.addEventListener('click', () => {
  const visible = scope.hidden === true; // hidden can also be the string 'until-found'
  showScope(visible);
  try { localStorage.setItem('sw-scope', visible ? 'shown' : 'hidden'); } catch { /* storage unavailable */ }
});
try { showScope(localStorage.getItem('sw-scope') !== 'hidden'); } catch { /* storage unavailable */ }

/* The bar under the waveform resizes it: drag it, use the arrow keys on it, or double-click to
   reset. Like hiding it, the height is a per-browser view choice and stays out of Undo. */
const scopeResize = $('#scopeResize');
function setScopeHeight(requested: number, save: boolean) {
  const height = clampScopeHeight(requested, window.innerHeight);
  scope.style.height = `${height}px`;
  scopeResize.setAttribute('aria-valuemin', String(SCOPE_MIN_HEIGHT));
  scopeResize.setAttribute('aria-valuemax', String(scopeMaxHeight(window.innerHeight)));
  scopeResize.setAttribute('aria-valuenow', String(height));
  if (save) try { localStorage.setItem('sw-scope-height', String(height)); } catch { /* storage unavailable */ }
}
let scopeDrag: { startY: number; startHeight: number } | null = null;
scopeResize.addEventListener('pointerdown', e => {
  scopeDrag = { startY: e.clientY, startHeight: scope.clientHeight };
  scopeResize.setPointerCapture(e.pointerId);
  scopeResize.classList.add('dragging');
  e.preventDefault();
});
scopeResize.addEventListener('pointermove', e => {
  if (scopeDrag) setScopeHeight(scopeDrag.startHeight + e.clientY - scopeDrag.startY, false);
});
function endScopeDrag() {
  if (!scopeDrag) return;
  scopeDrag = null;
  scopeResize.classList.remove('dragging');
  setScopeHeight(scope.clientHeight, true);
}
scopeResize.addEventListener('pointerup', endScopeDrag);
scopeResize.addEventListener('pointercancel', endScopeDrag);
scopeResize.addEventListener('dblclick', () => setScopeHeight(SCOPE_DEFAULT_HEIGHT, true));
scopeResize.addEventListener('keydown', e => {
  const step = e.shiftKey ? 60 : 20;
  const change: Record<string, number> = { ArrowDown: step, ArrowUp: -step };
  if (!(e.key in change)) return;
  e.preventDefault();
  e.stopPropagation(); // arrow keys here resize; they shouldn't also reach the computer-keyboard synth
  setScopeHeight(scope.clientHeight + change[e.key], true);
});
// A window that gets shorter can push the saved height over its limit, so re-check without saving.
window.addEventListener('resize', () => setScopeHeight(scope.clientHeight, false));
try { setScopeHeight(parseStoredScopeHeight(localStorage.getItem('sw-scope-height'), window.innerHeight), false); }
catch { setScopeHeight(SCOPE_DEFAULT_HEIGHT, false); }

function drawScope() {
  if (scope.hidden) return;
  const [g, w, h] = fitCanvas(scope);
  g.fillStyle = css['--screen']; g.fillRect(0, 0, w, h);
  g.strokeStyle = css['--screen-grid']; g.lineWidth = 1; g.beginPath();
  for (let i = 1; i < SCOPE_GRID_COLUMNS; i++) { const x = Math.round(w * i / SCOPE_GRID_COLUMNS) + .5; g.moveTo(x, 0); g.lineTo(x, h); }
  for (const line of scopeGridLines(w, h)) { const y = Math.round(line) + .5; g.moveTo(0, y); g.lineTo(w, y); }
  g.stroke();
  g.strokeStyle = css['--trace']; g.lineWidth = 2; g.shadowColor = css['--trace']; g.shadowBlur = 6; g.beginPath();
  if (analyser) {
    if (!tbuf) tbuf = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(tbuf);
    let trig = 0; for (let i = 1; i < tbuf.length / 2; i++) if (tbuf[i - 1] < 0 && tbuf[i] >= 0) { trig = i; break; }
    const n = tbuf.length / 2;
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * w, y = h / 2 - clamp(tbuf[trig + i] * 1.8, -1, 1) * h * .44; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  } else { g.moveTo(0, h / 2); g.lineTo(w, h / 2); }
  g.stroke(); g.shadowBlur = 0;
}

/* Clock & key and Mix sit in a folded-away "Advanced settings" panel on Live loops, closed until
   someone opens it. Whether it's open is a per-browser view choice, like the hidden waveform. */
const advancedSettings = $<HTMLDetailsElement>('#advancedSettings');
try { advancedSettings.open = localStorage.getItem('sw-advanced') === 'open'; } catch { /* storage unavailable */ }
advancedSettings.addEventListener('toggle', () => {
  try { localStorage.setItem('sw-advanced', advancedSettings.open ? 'open' : 'closed'); } catch { /* storage unavailable */ }
});
/* The bar shows the current tempo, key and mix. So many things change them (knobs, menus, preset
   loops, loading a loop, Undo) that it is refreshed every frame, touching the page only on a change. */
const advancedSummary = $('#advancedSummary');
function renderAdvancedSummary() {
  const text = describeLoopSettings(loop);
  if (advancedSummary.textContent !== text) advancedSummary.textContent = text;
}

/* ---------- sequencer grid UI ---------- */
const gridEl = $('#grid');
let colCells: HTMLElement[][] = [], stepLeds: HTMLElement[] = [], melLabels: HTMLElement[] = [];
/** A grid button that fills its cell(s), lined up with the step columns. */
function gridButton(cls: string, text: string, label: string, title: string, data: Record<string, string>) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'grid-btn ' + cls;
  // The text sits in a span so CSS can size it to the button's width (container units).
  const face = document.createElement('span'); face.textContent = text;
  b.append(face); b.setAttribute('aria-label', label); b.title = title;
  Object.assign(b.dataset, data);
  return b;
}
/** A section heading row: the name in the label column, then Send and Clear each the size of one step cell. */
function sectionHeading(add: (cls: string, txt?: string) => HTMLElement, name: string, what: 'drums' | 'melody') {
  add('sec', name);
  add('part-btns').append(
    gridButton('send-part', '♪\u2009Send', `Send ${what}`, `Send just the ${what} to the Sheet music tab`, { send: what }),
    gridButton('clear-part', 'Clear', `Clear ${what}`, `Empty every ${what} cell (tempo, key, sound and the other section stay). Undo brings them back.`, { clear: what }),
  );
}
/** Builds the grid's cells, one column per step of the current time signature. */
function buildGrid() {
  const { steps, groupSteps } = meter();
  colCells = Array.from({ length: steps }, () => []); stepLeds = []; melLabels = []; nowStep = -1;
  gridEl.style.gridTemplateColumns = `76px repeat(${steps}, minmax(26px, 1fr))`;
  const frag = document.createDocumentFragment();
  const add = (cls: string, txt?: string) => { const d = document.createElement('div'); d.className = cls; if (txt) d.textContent = txt; frag.appendChild(d); return d; };
  // Clear all sits at the top, two cells wide and lined up with the first step, like the section buttons.
  add('rl');
  add('heading-btns').append(gridButton('clear-part clear-all', 'Clear all', 'Clear all', 'Empty every drum and melody cell (tempo, key and sound stay). Undo brings them back.', { clear: 'all' }));
  add('rl', 'Step');
  for (let s = 0; s < steps; s++) { const l = document.createElement('span'); l.className = 'led'; const w = document.createElement('div'); w.style.display = 'flex'; w.style.justifyContent = 'center'; w.appendChild(l); frag.appendChild(w); stepLeds.push(l); }
  add('sep'); sectionHeading(add, 'Drums', 'drums');
  const mkRow = (kind: string, r: number, label: string) => {
    const lbl = add('rl', label);
    for (let s = 0; s < steps; s++) {
      const b = document.createElement('button'); b.className = 'cell ' + kind + (Math.floor(s / groupSteps) % 2 === 0 ? ' beat' : '');
      b.dataset.kind = kind; b.dataset.r = String(r); b.dataset.s = String(s); b.setAttribute('aria-label', `${label} step ${s + 1}`);
      frag.appendChild(b); colCells[s].push(b);
    }
    return lbl;
  };
  DRUMS.forEach((n, r) => mkRow('drum', r, n));
  add('sep'); sectionHeading(add, 'Melody', 'melody');
  for (let r = 0; r < 8; r++) melLabels.push(mkRow('mel', r, ''));
  gridEl.replaceChildren(frag);
  updateMelLabels();
  buildStepPager(steps, groupSteps);
}
function updateMelLabels() { melLabels.forEach((l, r) => (l.textContent = nn(rowMidi(r, loop.root, loop.scale, loop.seqOct)))); }
function renderGrid() {
  gridEl.querySelectorAll<HTMLElement>('.cell').forEach((b) => {
    const on = (grid as Record<string, boolean[][]>)[b.dataset.kind!][+b.dataset.r!][+b.dataset.s!];
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  });
}
function setPlayhead(s: number) {
  if (nowStep >= 0) { colCells[nowStep].forEach((c) => c.classList.remove('now')); stepLeds[nowStep].classList.remove('on'); }
  nowStep = s;
  if (s >= 0) { colCells[s].forEach((c) => c.classList.add('now')); stepLeds[s].classList.add('on'); }
  $('#beatLed').classList.toggle('on', s >= 0 && s % meter().clickSteps === 0);
}
let paint: boolean | null = null;
function paintCell(b: Element | null) {
  if (!b || !b.classList.contains('cell')) return;
  const el = b as HTMLElement;
  const { kind, r, s } = el.dataset as { kind: string; r: string; s: string };
  const row = (grid as Record<string, boolean[][]>)[kind][+r];
  if (row[+s] === paint) return;
  row[+s] = paint!; el.classList.toggle('on', paint!); el.setAttribute('aria-pressed', String(paint));
  if (paint && !playing && ctx) { const t = ctx.currentTime + .01; kind === 'drum' ? drumFns[+r](t, 1) : release(startVoice(rowMidi(+r, loop.root, loop.scale, loop.seqOct), t, .8, state, melodyBus), t + .2); }
}
gridEl.addEventListener('pointerdown', (e) => {
  const b = (e.target as HTMLElement).closest('.cell') as HTMLElement | null; if (!b) return; e.preventDefault(); initAudio();
  const { kind, r, s } = b.dataset as { kind: string; r: string; s: string };
  paint = !(grid as Record<string, boolean[][]>)[kind][+r][+s]; paintCell(b);
});
document.addEventListener('pointermove', (e) => { if (paint === null) return; paintCell(document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.cell') ?? null); });
document.addEventListener('pointerup', () => (paint = null));
document.addEventListener('pointercancel', () => (paint = null));
gridEl.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement;
  if ((e.key === 'Enter' || e.key === ' ') && target.classList.contains('cell')) {
    e.preventDefault(); e.stopPropagation();
    const { kind, r, s } = target.dataset as { kind: string; r: string; s: string };
    paint = !(grid as Record<string, boolean[][]>)[kind][+r][+s]; paintCell(target); paint = null;
  }
});
const gridWrap = $('#gridWrap'), stepPager = $('#stepPager');
let pageStarts: number[] = [];
/** How far to scroll the grid so the step at `start` sits just right of the row labels. */
function scrollForStep(start: number) {
  const first = colCells[0]?.[0], cell = colCells[start]?.[0];
  if (!first || !cell) return 0;
  return Math.min(cell.offsetLeft - first.offsetLeft, gridWrap.scrollWidth - gridWrap.clientWidth);
}
/** One button per page of steps, for screens too narrow to show the whole bar. */
function buildStepPager(steps: number, groupSteps: number) {
  const pages = stepPages(steps, groupSteps);
  pageStarts = pages.map((p) => p.start);
  stepPager.replaceChildren(...pages.map((p) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = p.label; b.dataset.start = String(p.start);
    return b;
  }));
  gridWrap.scrollLeft = 0;
  updateStepPager();
}
/** Shows the page buttons only when the grid overflows, and marks the page in view. */
function updateStepPager() {
  stepPager.hidden = gridWrap.scrollWidth <= gridWrap.clientWidth + 1;
  $('#gridPlayBtn').hidden = stepPager.hidden;
  if (stepPager.hidden) return;
  const offsets = pageStarts.map(scrollForStep);
  const nearest = offsets.reduce((best, o, i) => (Math.abs(o - gridWrap.scrollLeft) < Math.abs(offsets[best] - gridWrap.scrollLeft) ? i : best), 0);
  stepPager.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === nearest)));
}
stepPager.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-start]'); if (!b) return;
  gridWrap.scrollTo({ left: scrollForStep(+b.dataset.start!), behavior: 'smooth' });
});
gridWrap.addEventListener('scroll', updateStepPager, { passive: true });
new ResizeObserver(updateStepPager).observe(gridWrap);
buildGrid();

const meterSel = $<HTMLSelectElement>('#meterSel');
/** Changes the time signature, keeping the cells that still fit. */
function setMeter(name: MeterName) {
  loop.meter = name; meterSel.value = name;
  const { steps } = meter();
  grid.drum = grid.drum.map((row) => resizeRow(row, steps)); grid.mel = grid.mel.map((row) => resizeRow(row, steps));
  buildGrid(); renderGrid();
  if (curStep >= steps) curStep = 0;
}
function renderSwingToggle() {
  const b = $('#swingToggle');
  b.setAttribute('aria-pressed', String(loop.swingOn)); b.querySelector('.led')!.classList.toggle('on', loop.swingOn);
  knobs.swing.el.classList.toggle('dim', !loop.swingOn);
}
const rootSel = $<HTMLSelectElement>('#rootSel'), scaleSel = $<HTMLSelectElement>('#scaleSel'), seqOctSel = $<HTMLSelectElement>('#seqOctSel');
NOTE_NAMES.forEach((n, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = n; rootSel.appendChild(o); });
const patWrap = $('#patternChips');
let activePattern: string | null = null;
function renderPatternChips() { patWrap.querySelectorAll<HTMLElement>('.chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.name === activePattern))); }
function applyVibe(vibe: LoopVibe) {
  knobs.bpm.set(vibe.bpm); knobs.swing.set(vibe.swing); knobs.gate.set(vibe.gate);
  knobs.drumLevel.set(vibe.drumLevel ?? .8); knobs.melLevel.set(vibe.melLevel ?? .8);
  loop.swingOn = true; renderSwingToggle();
  loop.root = vibe.root; loop.scale = vibe.scale; loop.seqOct = vibe.seqOct;
  rootSel.value = String(vibe.root); scaleSel.value = vibe.scale; seqOctSel.value = String(vibe.seqOct);
  updateMelLabels();
  applyPreset(vibe.preset);
}
function loadPattern(name: string) {
  const p = PATTERNS[name];
  setMeter('4/4'); // the preset loops are all written in 4/4
  p.drums.forEach((str, r) => (grid.drum[r] = p16(str)));
  grid.mel = Array.from({ length: 8 }, () => Array(meter().steps).fill(false));
  p.mel.forEach(([s, deg]) => (grid.mel[7 - deg][s] = true));
  applyVibe(p.vibe);
  renderGrid();
  activePattern = name; renderPatternChips();
}
Object.keys(PATTERNS).forEach((name) => {
  const b = document.createElement('button'); b.className = 'chip'; b.textContent = name; b.dataset.name = name;
  b.addEventListener('click', () => { loadPattern(name); startNewLoop(); }); patWrap.appendChild(b);
});
loadPattern('House');

function bindToggle(id: string, key: 'drumsOn' | 'melOn') {
  const b = $(id);
  const render = () => { b.setAttribute('aria-pressed', String(loop[key])); b.querySelector('.led')!.classList.toggle('on', loop[key]); };
  b.addEventListener('click', () => { loop[key] = !loop[key]; render(); });
  return render;
}
const renderDrumsToggle = bindToggle('#drumsToggle', 'drumsOn'), renderMelToggle = bindToggle('#melToggle', 'melOn');
resetBtn.addEventListener('click', () => {
  if (currentTab === 'sound') { applyPreset(basePreset); return; }
  if (currentTab === 'sheet') clearScore();
});
/** The Clear buttons on the grid: Clear all, or the one by the Drums or Melody heading, which empties that section, keeping the tempo, key and sound.
    Once the whole grid is empty it counts as a new loop, so saving won't overwrite the loop it came from. */
function clearSection(what: 'drums' | 'melody' | 'all') {
  if (what !== 'melody') grid.drum.forEach((row) => row.fill(false));
  if (what !== 'drums') grid.mel.forEach((row) => row.fill(false));
  renderGrid(); activePattern = null; renderPatternChips();
  if ([...grid.drum, ...grid.mel].every((row) => !row.includes(true))) startNewLoop();
}
$('#swingToggle').addEventListener('click', () => { loop.swingOn = !loop.swingOn; renderSwingToggle(); });
meterSel.addEventListener('change', () => {
  dropTake('The time signature changed, so that take was thrown away.');
  setMeter(meterSel.value as MeterName);
});
rootSel.addEventListener('change', () => { loop.root = +rootSel.value; updateMelLabels(); });
scaleSel.addEventListener('change', () => { loop.scale = scaleSel.value as ScaleName; updateMelLabels(); });
seqOctSel.addEventListener('change', () => { loop.seqOct = +seqOctSel.value; updateMelLabels(); });

/* ---------- studio ---------- */
// Press Record: the loop starts (if it isn't playing), the next bar counts in with
// four clicks, then everything played on the keyboard for the take's length is
// recorded and becomes a layer that repeats with the loop.
let studioLayers: Layer<SynthState>[] = [];
/** The loop bar each layer's first bar played on, so it keeps repeating in step; layers start together when the loop starts. */
const layerFirstBar = new Map<Layer<SynthState>, number>();
const layerVoices: { layer: Layer<SynthState>; v: Voice }[] = [];
interface Take {
  bars: number; meter: MeterName; countInBars: number; phase: 'waiting' | 'countin' | 'recording';
  /** When the count-in and the take start, in AudioContext time. */
  countInStart: number; start: number;
  firstBar: number; played: HeldNote[]; sound: SynthState; instrument: string;
}
let take: Take | null = null;
const recordBtn = $('#recordBtn'), takeStatus = $('#takeStatus'), layerList = $('#layerList'), takeBarsSel = $<HTMLSelectElement>('#takeBars');
const countInSel = $<HTMLSelectElement>('#countInSel');
try { countInSel.value = localStorage.getItem('sw-count-in') ?? countInSel.value; } catch { /* storage unavailable */ }
if (!countInSel.value) countInSel.value = '1';
countInSel.addEventListener('change', () => { try { localStorage.setItem('sw-count-in', countInSel.value); } catch { /* storage unavailable */ } });

function metronomeClick(t: number, accent: boolean) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = accent ? 1600 : 1100; env(g, t, .3, .05);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + .07);
}
/** A click if step `inBar` falls on a beat, with the beat light blinking in time. */
function clickOnBeat(m: Meter, inBar: number, t: number) {
  const beat = metronomeBeat(m, inBar);
  if (!beat) return;
  metronomeClick(t, beat === 'accent');
  if (!playing) flashBeatLed(t); // while the loop plays, the playhead already blinks it
}
function flashBeatLed(t: number) {
  const led = $('#beatLed'), wait = Math.max(0, (t - ctx.currentTime) * 1000);
  setTimeout(() => { led.classList.add('on'); setTimeout(() => led.classList.remove('on'), 90); }, wait);
}

/* The Metronome switch (one on each tab, all the same switch) clicks on every beat: in time with the loop or the score while one
   plays, and on its own (at the tab's tempo and time signature) while nothing does. Starts off on every visit. */
let metronomeOn = false;
let freeMetronome: { timer: number; nextTime: number; beat: number } | null = null;
const metronomeToggles = document.querySelectorAll<HTMLElement>('.metronome-toggle');
/** The tempo and time signature the metronome follows when nothing is playing: the score's on Sheet music, the loop's elsewhere. */
function freeMetronomeTiming() {
  return currentTab === 'sheet' ? { m: METERS[score.meter], stepDur: scoreStepDur() } : { m: meter(), stepDur: stepDur() };
}
function startFreeMetronome() {
  if (!metronomeOn || playing || scorePlayer || freeMetronome || !ctx) return;
  freeMetronome = { timer: 0, nextTime: ctx.currentTime + .06, beat: 0 };
  const tick = () => {
    const f = freeMetronome!, { m, stepDur: dur } = freeMetronomeTiming();
    while (f.nextTime < ctx.currentTime + .12) {
      f.beat %= m.steps / m.clickSteps; // counting beats, not steps, keeps it on the beat if the time signature changes
      clickOnBeat(m, f.beat * m.clickSteps, f.nextTime);
      f.beat++; f.nextTime += m.clickSteps * dur;
    }
  };
  tick(); freeMetronome.timer = window.setInterval(tick, 25);
}
function stopFreeMetronome() {
  if (!freeMetronome) return;
  clearInterval(freeMetronome.timer); freeMetronome = null;
}
function setMetronome(on: boolean) {
  metronomeOn = on;
  metronomeToggles.forEach((b) => { b.setAttribute('aria-pressed', String(on)); b.querySelector('.led')!.classList.toggle('on', on); });
  if (on) startFreeMetronome(); else stopFreeMetronome();
}
metronomeToggles.forEach((b) => b.addEventListener('click', () => { initAudio(); setMetronome(!metronomeOn); }));

/** Called as each loop bar is scheduled: moves a take along and schedules the layers' notes for the bar. */
function startBar(bar: number, t: number) {
  const { steps, clickSteps, accents } = meter(), barSeconds = steps * stepDur();
  if (take?.phase === 'recording' && bar === take.firstBar + take.bars) endTake();
  else if (take?.phase === 'countin' && bar === take.firstBar) { take.phase = 'recording'; take.start = t; }
  else if (take?.phase === 'waiting') {
    take.phase = take.countInBars ? 'countin' : 'recording';
    take.countInStart = t; take.start = t + take.countInBars * barSeconds; take.firstBar = bar + take.countInBars;
    const clicks = take.countInBars * steps / clickSteps;
    for (let c = 0; c < clicks; c++) metronomeClick(t + c * clickSteps * stepDur(), accents.includes(c % (steps / clickSteps)));
  }
  for (let i = layerVoices.length - 1; i >= 0; i--) if (layerVoices[i].v.t0 < ctx.currentTime) layerVoices.splice(i, 1);
  studioLayers.forEach((layer) => {
    if (layer.muted) return;
    if (!layerFirstBar.has(layer)) layerFirstBar.set(layer, bar);
    // A layer recorded in another time signature still plays, minus any notes past the end of the current bar.
    const layerSteps = METERS[layer.meter].steps, notes = snapNotes(layer.notes, layer.snap, layer.bars * layerSteps);
    notesInBar(notes, layerBar(bar, layerFirstBar.get(layer)!, layer.bars), layerSteps).filter((n) => n.pos < steps).forEach((n) => {
      const pos = layer.snap ? swungPosition(n.pos, swingAmount()) : n.pos;
      const start = t + pos * stepDur(), v = startVoice(n.midi, start, 1, layer.sound);
      release(v, start + n.len * stepDur()); layerVoices.push({ layer, v });
    });
  });
}
/** Silences layer notes that were scheduled but haven't started yet. */
function cancelLayerVoices(which: (layer: Layer<SynthState>) => boolean) {
  if (!ctx) return;
  const now = ctx.currentTime;
  for (let i = layerVoices.length - 1; i >= 0; i--) {
    const { layer, v } = layerVoices[i];
    if (!which(layer)) continue;
    if (v.t0 > now) v.srcs.forEach((o) => { try { o.stop(now); } catch { /* already stopped */ } });
    layerVoices.splice(i, 1);
  }
}
const takePosition = () => (ctx.currentTime - take!.start) / stepDur();
function recordNoteOn(midi: number) {
  if (!take || take.phase === 'waiting') return;
  const pos = takePosition();
  if (pos >= -EARLY_ALLOWANCE) take.played.push({ midi, start: pos, end: null });
}
function recordNoteOff(midi: number) {
  const note = take?.played.findLast((n) => n.midi === midi && n.end === null);
  if (note) note.end = takePosition();
}
function endTake() {
  const done = take!; take = null; renderRecordButton();
  const notes = finishTake(done.played, done.bars, METERS[done.meter].steps);
  if (!notes.length) { takeStatus.textContent = 'Nothing was played during the take, so no layer was added.'; return; }
  const layer: Layer<SynthState> = { name: nextLayerName(studioLayers.map((l) => l.name)), bars: done.bars, meter: done.meter, snap: 0, notes, sound: done.sound, instrument: done.instrument, muted: false };
  studioLayers = [...studioLayers, layer]; layerFirstBar.set(layer, done.firstBar);
  renderLayers(); noteChange();
  takeStatus.textContent = `Added ${layer.name}. Press Record again to add another layer on top.`;
}
/** Stops a take without adding a layer, saying why. Does nothing if no take is under way. */
function dropTake(reason: string) {
  if (!take) return;
  take = null; takeStatus.textContent = reason; renderRecordButton();
}
/** Record sits both in Studio and next to Play loop at the top, so it can be found without scrolling. */
const recordBtns = [recordBtn, $('#headerRecordBtn')], RECORD_HINT = $('#headerRecordBtn').title;
function renderRecordButton() {
  recordBtns.forEach((button) => {
    // On the Sheet music tab the top Record button records into the score instead of making a Studio layer.
    const scoreRecording = button !== recordBtn && currentTab === 'sheet';
    const active = scoreRecording ? !!scorePlayer?.take : !!take;
    button.textContent = active ? (scoreRecording ? 'Stop recording' : 'Cancel take') : '● Record';
    button.setAttribute('aria-pressed', String(active));
    button.title = scoreRecording ? 'Write what you play on the keyboard into the score, after a one-bar count-in' : RECORD_HINT;
  });
  takeBarsSel.disabled = !!take; countInSel.disabled = !!take;
  exportBtn.disabled = !!take;
  exportBtn.title = take ? 'Finish or cancel the take first' : EXPORT_HINT;
  renderTabBadges();
}
/** Words on the Live loops and Sheet music tabs saying what's running there, so it's visible from the other tabs. */
function renderTabBadges() {
  const badge = (el: HTMLElement, rec: boolean, play: boolean) => {
    el.hidden = !rec && !play; el.classList.toggle('rec', rec);
    el.textContent = rec ? '● Rec' : play ? '▶ Playing' : '';
  };
  badge($('#loopBadge'), !!take, playing);
  badge($('#sheetBadge'), !!scorePlayer?.take, !!scorePlayer);
}
/** The count-in and recording progress, updated every frame while a take is under way. */
function renderTakeProgress() {
  if (!take || !ctx) return;
  const { steps, clickSteps } = METERS[take.meter], now = ctx.currentTime, barSeconds = steps * stepDur();
  const clicksPerBar = steps / clickSteps, click = Math.floor((now - take.countInStart) / (clickSteps * stepDur()));
  const countBar = take.countInBars > 1 ? ` (bar ${Math.floor(click / clicksPerBar) + 1} of ${take.countInBars})` : '';
  const text = now < take.countInStart ? `Get ready: ${take.countInBars ? 'the count-in' : 'recording'} starts at the next bar…`
    : now < take.start ? `Count-in${countBar}: ${(click % clicksPerBar) + 1}…`
    : `● Recording: bar ${Math.min(take.bars, Math.floor((now - take.start) / barSeconds) + 1)} of ${take.bars}. Play on the keyboard!`;
  if (takeStatus.textContent !== text) takeStatus.textContent = text;
}
function startOrCancelTake(button: HTMLElement) {
  if (exporting) return;
  if (button !== recordBtn && currentTab === 'sheet') { button.blur(); toggleScoreRecording(); return; }
  if (take) { dropTake('Take cancelled.'); return; }
  initAudio();
  take = {
    bars: +takeBarsSel.value, meter: loop.meter, countInBars: +countInSel.value, phase: 'waiting', countInStart: Infinity, start: Infinity, firstBar: 0, played: [],
    sound: structuredClone(state), instrument: activePreset ?? `${basePreset} (tweaked)`,
  };
  renderRecordButton(); renderTakeProgress();
  button.blur(); // so Space and the note keys play instead of pressing the button again
  if (!playing) startLoop();
}
recordBtns.forEach((button) => button.addEventListener('click', () => startOrCancelTake(button)));
const SNAP_CHOICES: [number, string][] = [[0, 'Snap: off'], [4, 'Snap: ¼'], [2, 'Snap: ⅛'], [1, 'Snap: 1/16']];
const clearLayersBtn = $<HTMLButtonElement>('#clearLayersBtn');
/** Stops and removes the layers that match, as one step Undo can take back. */
function removeLayers(match: (layer: Layer<SynthState>) => boolean, status: string) {
  cancelLayerVoices(match);
  studioLayers.filter(match).forEach((layer) => layerFirstBar.delete(layer));
  studioLayers = studioLayers.filter((layer) => !match(layer));
  renderLayers(); noteChange(); takeStatus.textContent = status;
}
clearLayersBtn.addEventListener('click', async () => {
  const count = studioLayers.length;
  if (!await askConfirm({
    title: `Clear all ${count} layer${count === 1 ? '' : 's'}?`,
    message: 'Every recorded layer will be removed. The drum and melody grid stay as they are. Undo brings the layers back.',
    confirmLabel: 'Clear all', danger: true,
  })) return;
  removeLayers(() => true, `Cleared ${count} layer${count === 1 ? '' : 's'}. Undo brings ${count === 1 ? 'it' : 'them'} back.`);
});
function renderLayers() {
  layerList.replaceChildren();
  clearLayersBtn.hidden = !studioLayers.length;
  if (!studioLayers.length) {
    const empty = document.createElement('li'); empty.className = 'hint';
    empty.textContent = 'No layers yet. Pick a length, press Record, and play along after the four count-in clicks.';
    layerList.appendChild(empty); return;
  }
  studioLayers.forEach((layer) => {
    const row = document.createElement('li'); row.className = 'layer' + (layer.muted ? ' muted' : '');
    const info = document.createElement('div'); info.className = 'layer-info';
    const name = document.createElement('strong'); name.textContent = layer.name;
    const detail = document.createElement('span'); detail.className = 'hint';
    detail.textContent = `${layer.instrument} · ${layer.bars} bar${layer.bars === 1 ? '' : 's'} of ${layer.meter} · ${layer.notes.length} note${layer.notes.length === 1 ? '' : 's'}`;
    info.append(name, detail);
    const snap = document.createElement('select'); snap.setAttribute('aria-label', `Snap ${layer.name} to the beat`);
    snap.title = 'Snap the notes to the nearest beat. Your exact playing is kept, so you can turn it off again.';
    SNAP_CHOICES.forEach(([steps, label]) => { const o = document.createElement('option'); o.value = String(steps); o.textContent = label; snap.appendChild(o); });
    snap.value = String(layer.snap);
    snap.addEventListener('change', () => { layer.snap = +snap.value; });
    const mute = document.createElement('button'); mute.className = 'btn'; mute.type = 'button';
    mute.textContent = layer.muted ? 'Unmute' : 'Mute'; mute.setAttribute('aria-pressed', String(layer.muted));
    mute.addEventListener('click', () => { layer.muted = !layer.muted; if (layer.muted) cancelLayerVoices((l) => l === layer); renderLayers(); });
    const remove = document.createElement('button'); remove.className = 'chip-x'; remove.type = 'button'; remove.textContent = '×';
    remove.setAttribute('aria-label', `Delete ${layer.name}`); remove.title = `Delete ${layer.name}`;
    remove.addEventListener('click', async () => {
      if (!await askConfirm({ title: `Delete ${layer.name}?`, message: 'Undo brings it back.', confirmLabel: 'Delete', danger: true })) return;
      removeLayers((l) => l === layer, `Deleted ${layer.name}.`);
    });
    const send = document.createElement('button'); send.className = 'btn send-part'; send.type = 'button'; send.textContent = '♪ Send';
    send.title = `Send just ${layer.name} to the Sheet music tab`; send.setAttribute('aria-label', `Send ${layer.name} to sheet music`);
    send.addEventListener('click', () => sendToSheet(layer, takeStatus));
    row.append(info, snap, mute, send, remove); layerList.appendChild(row);
  });
}
renderLayers();

/* ---------- sheet music ---------- */
// The Sheet music tab holds a score of its own. Live loops can send its melody and
// layers into it, and after that the two don't affect each other: the score is
// edited, played and recorded into on its own.
let score: Score<SynthState> = emptyScore(structuredClone(state), 'Glass Lead', 100);
const partId = (i: number) => `part-${i}`;
const partOf = (staff: string): ScorePart<SynthState> | undefined => score.parts[+staff.replace('part-', '')];
const scoreBarSteps = () => METERS[score.meter].steps;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const instrumentName = () => activePreset ?? `${basePreset} (tweaked)`;

/** Semitones between the key played and what sounds (the sound's Octave dial); drum notes are drum numbers, not pitches. */
const shiftOf = (part: ScorePart<SynthState>) => (part.drums ? 0 : 12 * part.sound.octave);
const DRUM_ORDER = [...DRUM_LINES].sort((a, b) => b.step - a.step).map((d) => d.name.toLowerCase()).join(', ');
function partStaff(part: ScorePart<SynthState>, i: number): StaffSpec {
  const { steps, groupSteps } = METERS[score.meter], shift = shiftOf(part);
  return {
    id: partId(i), name: part.name, label: part.label,
    detail: part.drums ? `${plural(part.notes.length, 'hit')} · lines from the top: ${DRUM_ORDER}` : plural(part.notes.length, 'note'),
    notes: part.notes.map((n, j): StaffNote => ({ midi: n.midi + shift, pos: n.pos, len: n.len, ref: String(j), ...(n.string ? { string: n.string } : {}) })),
    bars: score.bars, barSteps: steps, beat: groupSteps, timeSignature: score.meter,
    keySignature: part.drums ? 0 : score.keySignature, instrument: part.instrument, drums: part.drums,
    muted: part.muted, hidden: part.hidden,
  };
}
/** A sound for an instrument from the menu, starting from the Sound tab's volume. */
const soundOf = (instrument: string): SynthState => ({ ...structuredClone(state), vibrato: 0, body: 0, recording: undefined, ...PRESETS[instrument] });
/** Plays one drum of the kit by its General MIDI number. */
function playDrum(midi: number, t: number, step: number) {
  const row = DRUM_LINES.findIndex((d) => d.midi === midi);
  if (row >= 0) drumFns[row](t, drumVelocity(row, step));
}

const sheetStatus = $('#sheetStatus');
const sheet = createSheetMusic(
  {
    staves: $('#sheetStaves'), layersMenu: $<HTMLDetailsElement>('#sheetLayersMenu'), layerRows: $('#sheetLayerRows'), layersCount: $('#sheetLayersCount'), showNamesToggle: $<HTMLInputElement>('#sheetShowNames'),
    lengthButtons: [...document.querySelectorAll<HTMLButtonElement>('#sheetLengths [data-len]')],
    dotButton: $<HTMLButtonElement>('#sheetDot'), restButton: $<HTMLButtonElement>('#sheetRest'),
    deleteButton: $<HTMLButtonElement>('#sheetDeleteBtn'),
    writeModeButton: $<HTMLButtonElement>('#sheetWriteMode'), selectModeButton: $<HTMLButtonElement>('#sheetSelectMode'),
    transposeButton: $<HTMLButtonElement>('#sheetTransposeBtn'),
    zoomOutButton: $<HTMLButtonElement>('#sheetZoomOut'), zoomInButton: $<HTMLButtonElement>('#sheetZoomIn'),
    zoomReadout: $('#sheetZoom'), spacingSelect: $<HTMLSelectElement>('#sheetSpacing'), lowestFretsToggle: $<HTMLInputElement>('#sheetLowestFrets'), status: sheetStatus, instruments: PRESET_CATEGORIES,
  },
  {
    staves: () => score.parts.map(partStaff),
    add(staff, pos, midi, len, string) {
      const part = partOf(staff);
      if (!part) return null;
      part.notes.push({ midi: midi - shiftOf(part), pos, len: Math.min(len, scoreSteps(score) - pos), ...(string ? { string } : {}) });
      return String(part.notes.length - 1);
    },
    move(staff, ref, pos, midi, string) {
      const part = partOf(staff), note = part?.notes[+ref];
      if (!part || !note) return null;
      note.midi = midi - shiftOf(part); note.pos = pos; note.len = Math.min(note.len, scoreSteps(score) - pos);
      if (string) note.string = string;
      return ref;
    },
    remove(staff, ref) { partOf(staff)?.notes.splice(+ref, 1); },
    setLength(staff, ref, len) {
      const note = partOf(staff)?.notes[+ref];
      if (note) note.len = Math.min(len, scoreSteps(score) - note.pos);
    },
    insertRest(staff, ref, len) {
      const part = partOf(staff);
      if (part) part.notes = insertRest(part.notes, +ref, len, scoreSteps(score));
    },
    async removePart(staff) {
      const part = partOf(staff);
      if (!part) return;
      if (part.notes.length && !await askConfirm({ title: `Remove ${partTitle(part)}?`, message: `Its ${plural(part.notes.length, 'note')} go with it. Undo brings it back.`, confirmLabel: 'Remove', danger: true })) return;
      score.parts.splice(score.parts.indexOf(part), 1);
      noteChange(); renderSheet();
    },
    audition(staff, midi) {
      initAudio();
      const part = partOf(staff), t = ctx.currentTime + .01;
      if (part?.drums) { playDrum(midi, t, 0); return; }
      const sound = part?.sound ?? state;
      release(startVoice(midi - 12 * sound.octave, t, .8, sound), t + .3);
    },
    setInstrument(staff, instrument) {
      const part = partOf(staff);
      if (!part || !PRESETS[instrument]) return;
      part.sound = soundOf(instrument); part.instrument = instrument;
      initAudio();
      const name = activeRecording(part.sound); if (name) loadRecordings(name);
      noteChange(); renderSheet();
      sheetStatus.textContent = `${partTitle(part)} now plays ${instrument}.`;
    },
    setMuted(staff, muted) {
      const part = partOf(staff);
      if (!part) return;
      if (muted) part.muted = true; else delete part.muted;
      noteChange(); renderSheet();
      sheetStatus.textContent = muted ? `${partTitle(part)} is muted: it stays on the page but is silent when the score plays.` : `${partTitle(part)} plays again.`;
    },
    setHidden(staff, hidden) {
      const part = partOf(staff);
      if (!part) return;
      if (hidden) part.hidden = true; else delete part.hidden;
      noteChange(); renderSheet();
      sheetStatus.textContent = hidden ? `${partTitle(part)} is hidden from the page${part.muted ? '' : ', but still plays'}. Tick it in Layers to show it.` : `${partTitle(part)} is back on the page.`;
    },
    rename(staff, label) {
      const part = partOf(staff);
      if (!part || (part.label ?? '') === label) return;
      const before = partTitle(part);
      if (label) part.label = label.slice(0, 40); else delete part.label;
      noteChange(); renderSheet();
      sheetStatus.textContent = label ? `Renamed ${before} to ${partTitle(part)}.` : `${before} is called by its clef again: ${partTitle(part)}.`;
    },
    committed() { noteChange(); renderScoreToolbar(); },
  },
);
/** What a part is called on the Sheet music tab: the name given in Layers, or its clef (Treble, Bass) or Drums. */
function partTitle(part: ScorePart<SynthState>): string { return sheet.title(partId(score.parts.indexOf(part))); }
/* Transpose: moves the notes in the selected bars by an interval picked in a box. */
$('#sheetTransposeBtn').addEventListener('click', async () => {
  const bars = sheet.barSelection();
  if (!bars) return;
  // A take writes into the score's parts as you play, so the notes hold still until it's done.
  if (scorePlayer?.take) { sheetStatus.textContent = 'Finish recording first, then transpose.'; return; }
  const parts = bars.staves.map((id) => +id.replace('part-', ''));
  const pitched = parts.map((i) => score.parts[i]).filter((p) => p && !p.drums);
  const where = bars.firstBar === bars.lastBar ? `bar ${bars.firstBar + 1}` : `bars ${bars.firstBar + 1}–${bars.lastBar + 1}`;
  if (!pitched.length) { sheetStatus.textContent = 'Drums play drum sounds, not pitches, so they can\u2019t be transposed. Select a pitched layer.'; return; }
  const semitones = await askTranspose({
    title: `Transpose ${where}`,
    message: `Moves the notes in ${where} of ${pitched.map(partTitle).join(', ')}. The key signature stays; moved notes get accidentals.${pitched.length < parts.length ? ' Drums stay put.' : ''}`,
    intervals: INTERVALS,
  });
  if (semitones === null) return;
  const result = transposeBars(score, { parts, firstBar: bars.firstBar, lastBar: bars.lastBar }, semitones);
  if ('error' in result) {
    sheetStatus.textContent = result.error === 'range'
      ? `Moving ${describeInterval(semitones)} would push some notes off the end of the piano, so nothing moved. Try a smaller interval.`
      : semitones ? `There are no notes in ${where} to move.` : 'Pick an interval or some octaves to move by.';
    return;
  }
  score = result.score;
  noteChange(); renderSheet();
  sheetStatus.textContent = `Moved ${plural(result.moved, 'note')} in ${where} ${describeInterval(semitones)}. Undo puts them back.`;
});
/*
 * Delete clears the selected bars, and Cmd/Ctrl+C, X and V copy, cut and paste them (Atlas, 2026-11-28).
 * A paste starts at the first selected bar and replaces what's there; copied staves fill the top selected
 * staff and the ones shown below it.
 */
let barClip: BarClip | null = null;
const describeBars = (first: number, last: number) => (first === last ? `bar ${first + 1}` : `bars ${first + 1}\u2013${last + 1}`);
/** Handles a key for the selected bars; true if it did something with it. */
function barShortcut(e: KeyboardEvent): boolean {
  if (currentTab !== 'sheet') return false;
  const bars = sheet.barSelection();
  if (!bars) return false;
  const command = e.metaKey || e.ctrlKey, key = e.key.toLowerCase();
  const action = !command && !e.altKey && (key === 'delete' || key === 'backspace') ? 'clear'
    : command && !e.altKey && !e.shiftKey && (key === 'c' || key === 'x' || key === 'v') ? ({ c: 'copy', x: 'cut', v: 'paste' } as const)[key]
    : null;
  if (!action) return false;
  e.preventDefault();
  const parts = bars.staves.map((id) => +id.replace('part-', ''));
  const where = describeBars(bars.firstBar, bars.lastBar);
  if (action !== 'copy' && scorePlayer?.take) { sheetStatus.textContent = 'Finish recording first, then change the bars.'; return true; }
  if (action === 'copy' || action === 'cut') {
    barClip = copyBars(score, { parts, firstBar: bars.firstBar, lastBar: bars.lastBar });
    if (action === 'copy') { sheetStatus.textContent = `Copied ${where}. Select a bar and press \u2318V to paste.`; return true; }
  }
  if (action === 'clear' || action === 'cut') {
    const result = clearBars(score, { parts, firstBar: bars.firstBar, lastBar: bars.lastBar });
    if (result.cleared) { score = result.score; noteChange(); renderSheet(); }
    sheetStatus.textContent = !result.cleared ? `${where[0].toUpperCase()}${where.slice(1)} ${bars.firstBar === bars.lastBar ? 'is' : 'are'} already empty.`
      : action === 'cut' ? `Cut ${where}. Select a bar and press \u2318V to paste.` : `Cleared ${where}. Undo brings ${result.cleared === 1 ? 'it' : 'them'} back.`;
    return true;
  }
  if (!barClip) { sheetStatus.textContent = 'Nothing copied yet: select some bars and press \u2318C first.'; return true; }
  // The staves shown on the page, top to bottom, from the top selected one down.
  const shown = score.parts.map((_, i) => i).filter((i) => !score.parts[i].hidden);
  const targets = shown.slice(shown.indexOf(parts[0]));
  const result = pasteBars(score, barClip, targets, bars.firstBar);
  if ('error' in result) {
    sheetStatus.textContent = result.error === 'meter' ? 'Those bars were copied in a different time signature, so they can\u2019t be pasted here.'
      : barClip.parts[0]?.drums ? 'Drums paste only onto a drum staff. Select a bar of one.' : 'Notes paste only onto a staff with notes, not drums. Select a bar of one.';
    return true;
  }
  score = result.score; noteChange(); renderSheet();
  // Like a text cursor, the selection moves on to the bar after the paste, so ⌘V again carries on from there.
  const pastedOnto = targets.slice(0, barClip.parts.length).filter((i) => score.parts[i]);
  const after = bars.firstBar + result.bars;
  if (after < score.bars) sheet.selectBars(partId(pastedOnto[0]), partId(pastedOnto[pastedOnto.length - 1]), after);
  const fit = result.bars < barClip.bars ? ` Only ${plural(result.bars, 'bar')} fit before the end of the score.` : '';
  const skipped = result.skipped ? ` ${plural(result.skipped, 'staff')} skipped: drums and notes don\u2019t mix.`.replace('staffs', 'staves') : '';
  const next = after < score.bars ? ` Bar ${after + 1} is selected next.` : ' That reaches the end of the score.';
  sheetStatus.textContent = `Pasted into ${describeBars(bars.firstBar, after - 1)}.${next}${fit}${skipped} Undo takes it back.`;
  return true;
}
function renderSheet() {
  updateFollow();
  if (currentTab !== 'sheet') return;
  sheet.render();
  $('#sheetEmpty').hidden = score.parts.length > 0;
}

/*
 * Play along (Atlas, 2026-11-26): a tab of its own for playing a layer of the score yourself, one step at
 * a time, like the songs on the reference sheet. It shows eight bars of the score at once, read-only, so a
 * key you press only ever plays. The next note (or chord, pressed together) is marked on the staff, lit on
 * the keyboard and spelled out as computer keys, chords stacked like on the staff; playing it moves on,
 * and the bars slide along. Rests and rhythm are skipped. The keyboard shifts octave to keep the keys on it.
 */
const followLayer = $<HTMLSelectElement>('#followLayer'), followMelodyOnly = $<HTMLInputElement>('#followMelodyOnly');
const followStatus = $('#followStatus'), followNext = $('#followNext'), playStaves = $('#playStaves'), playWindow = $('#playWindow');
/** The layer followed (a part's index), or 'all' to follow every followable layer together, like both hands. */
const follow: { part: number | 'all'; melodyOnly: boolean; next: number } = { part: -1, melodyOnly: false, next: 0 };
/** The bars shown: from `windowFirst`, as many as fit on one line (so the keyboard stays in view below). */
let windowFirst = 0, windowSize = MAX_WINDOW_BARS;
const onPlayTab = () => currentTab === 'play';
/** The score's staves cut down to the bars shown, keeping each note's ref so the marked note can be found. */
function windowStaves(): StaffSpec[] {
  const { steps } = METERS[score.meter], last = Math.min(score.bars, windowFirst + windowSize);
  const from = windowFirst * steps, to = last * steps;
  // Each staff keeps the clef it has on the Sheet music tab, which goes by the whole staff, not just these bars;
  // a guitar or bass tab staff stays tab, with each note on the string and fret it has there.
  return score.parts.map(partStaff).map((spec) => ({
    ...spec, bars: last - windowFirst, barOffset: windowFirst, clef: spec.drums ? undefined : sheet.clefOf(spec), tabPlaces: sheet.tabPlaces(spec) ?? undefined,
    notes: spec.notes.filter((n) => n.pos >= from && n.pos < to).map((n) => ({ ...n, pos: n.pos - from, len: Math.min(n.len, to - n.pos) })),
  }));
}
// The same drawing as the Sheet music tab, with nothing to edit: its toolbar parts are stand-ins that aren't shown.
const standIn = <T extends HTMLElement>(tag: string) => document.createElement(tag) as T;
const playSheet = createSheetMusic(
  {
    staves: playStaves, layersMenu: standIn<HTMLDetailsElement>('details'), layerRows: standIn('div'), layersCount: standIn('span'),
    showNamesToggle: standIn<HTMLInputElement>('input'), lengthButtons: [], dotButton: standIn<HTMLButtonElement>('button'),
    restButton: Object.assign(standIn<HTMLButtonElement>('button'), { innerHTML: '<span class="rest-glyph"></span>' }), deleteButton: standIn<HTMLButtonElement>('button'),
    writeModeButton: standIn<HTMLButtonElement>('button'), selectModeButton: standIn<HTMLButtonElement>('button'),
    transposeButton: standIn<HTMLButtonElement>('button'), zoomOutButton: standIn<HTMLButtonElement>('button'),
    zoomInButton: standIn<HTMLButtonElement>('button'), zoomReadout: standIn('span'), spacingSelect: standIn<HTMLSelectElement>('select'), lowestFretsToggle: standIn<HTMLInputElement>('input'),
    status: standIn('span'), instruments: PRESET_CATEGORIES,
  },
  {
    staves: windowStaves, add: () => null, move: () => null, remove() {}, setLength() {}, insertRest() {}, removePart() {},
    setInstrument() {}, setMuted() {}, setHidden() {}, rename() {}, audition() {}, committed() {},
  },
);
playStaves.removeAttribute('tabindex');
/** The layers worth playing along with: pitched ones with notes. */
const followableParts = () => score.parts.map((p, i) => ({ p, i })).filter(({ p }) => !p.drums && p.notes.length > 0);
/** The parts being followed, top staff first. */
function followedParts(): number[] {
  const parts = followableParts().map(({ i }) => i);
  return follow.part === 'all' ? parts : parts.filter((i) => i === follow.part);
}
function currentFollowSteps(): FollowStep[] {
  return followSteps(followedParts().map((i) => score.parts[i].notes), follow.melodyOnly);
}
/** The keys to press for a step on the keyboard as it is now: notes off it move by octaves onto it. */
const followKeys = (step: FollowStep) => keysOnKeyboard(step.midis, 12 * (baseOct + 1), keyboardKeys());
/** The keys (MIDI numbers) to press next, lit only on the Play along tab. */
function followMidis(): number[] {
  const step = onPlayTab() ? currentFollowSteps()[follow.next] : undefined;
  return step ? followKeys(step) : [];
}
/**
 * The upcoming steps as columns of computer keys, chords stacked highest on top like on the staff. A key
 * held while later steps are played stretches across their columns (Atlas, 2026-11-28), and one already
 * held from before starts at the left edge.
 */
function renderFollowNext(steps: FollowStep[]) {
  const start = 12 * (baseOct + 1), count = Math.min(12, steps.length - follow.next);
  const spans = keySpans(steps, follow.next, count, (midis) => keysOnKeyboard(midis, start, keyboardKeys()));
  const lanes = Math.max(1, ...spans.map((s) => s.lane + 1));
  const columns = steps.slice(follow.next, follow.next + count).map((step, col) => {
    const column = document.createElement('span');
    column.className = 'follow-step' + (col === 0 ? ' current' : '');
    column.setAttribute('role', 'listitem');
    column.setAttribute('aria-label', followKeys(step).map((m) => nn(m)).join(' + '));
    column.style.gridColumn = String(col + 1);
    return column;
  });
  const keys = spans.map((span) => {
    const k = document.createElement('kbd');
    k.className = 'follow-key' + (span.firstCol === 0 ? ' now' : '') + (span.lastCol > span.firstCol || !span.startsHere ? ' held' : '') + (span.startsHere ? '' : ' held-over');
    k.textContent = COMP[span.midi - start]?.toUpperCase() ?? nn(span.midi); // a key off the keyboard shows its note name instead
    k.title = span.lastCol > span.firstCol || !span.startsHere ? `${nn(span.midi)}: keep it held` : nn(span.midi);
    k.setAttribute('aria-hidden', 'true');
    k.dataset.col = String(span.firstCol); k.dataset.row = String(lanes - span.lane);
    if (!span.startsHere) k.dataset.heldOver = '';
    k.style.gridColumn = `${span.firstCol + 1} / ${span.lastCol + 2}`;
    k.style.gridRow = String(lanes - span.lane);
    return k;
  });
  followNext.style.gridTemplateRows = `repeat(${lanes}, auto)`;
  followNext.replaceChildren(...columns, ...keys);
}
/** Brings the Play along tab up to date: settings, the eight bars and the marked notes, the lit keys and the octave. */
function updateFollow() {
  if (!onPlayTab()) return;
  const parts = followableParts();
  if (follow.part === 'all' ? parts.length < 2 : !parts.some(({ i }) => i === follow.part)) { follow.part = parts[0]?.i ?? -1; follow.next = 0; }
  const option = (value: string, text: string) => Object.assign(document.createElement('option'), { value, textContent: text });
  followLayer.replaceChildren(
    ...parts.map(({ i }) => option(String(i), sheet.title(partId(i)))),
    ...(parts.length > 1 ? [option('all', parts.length === 2 ? `Both together (${parts.map(({ i }) => sheet.title(partId(i))).join(' + ')})` : 'All layers together')] : []),
  );
  followLayer.value = String(follow.part); followLayer.disabled = !parts.length;
  followMelodyOnly.checked = follow.melodyOnly;
  const steps = currentFollowSteps();
  follow.next = Math.min(follow.next, steps.length);
  const step = steps[follow.next];
  if (!parts.length) followStatus.textContent = 'There is nothing to play along with yet. Write some notes or import a piece on the Sheet music tab, or try ♫ Chords & songs by the keyboard below.';
  else if (!step) followStatus.textContent = `You played the whole ${follow.part === 'all' ? 'piece' : 'layer'}! ${plural(steps.length, 'step')}. Start over, or pick another layer.`;
  else {
    const octave = octaveToShow(step, baseOct, keyboardKeys(), 1, highestBaseOct());
    if (octave !== baseOct) { baseOct = octave; buildKeyboard(); prepareInstrument(); }
    const keys = followKeys(step), moved = step.midis.some((m) => !keys.includes(m));
    followStatus.textContent = `Step ${follow.next + 1} of ${steps.length}: ${keys.length > 1 ? 'press the lit keys together' : 'press the lit key'}.${moved ? ' The notes are further apart than the keyboard reaches, so some are lit an octave or more closer.' : ''}`;
  }
  const { steps: barSteps } = METERS[score.meter];
  // The bar being played; once the layer is finished, its last one, so the end stays on screen.
  const at = step ?? steps[steps.length - 1];
  windowFirst = Math.min(slideWindow(at ? Math.floor(at.pos / barSteps) : 0, windowFirst, windowSize, score.bars), Math.max(0, score.bars - 1));
  const followed = followedParts();
  playSheet.setFollow(step ? followed.map((part, layer) => ({ staff: partId(part), refs: step.notes.filter((n) => n.layer === layer).map((n) => String(n.index)) })) : []);
  fitWindow();
  const lastShown = Math.min(score.bars, windowFirst + windowSize);
  playWindow.textContent = parts.length ? `Bars ${windowFirst + 1}–${lastShown} of ${score.bars}` : '';
  playStaves.setAttribute('aria-label', `Bars ${windowFirst + 1} to ${lastShown} of the score, with the next note to play marked.`);
  renderFollowNext(steps);
  showReferenceKeys();
}
/** Draws as many bars from `windowFirst` as fit on one line: up to eight, fewer where the music is busy. */
function fitWindow() {
  for (windowSize = Math.min(MAX_WINDOW_BARS, score.bars - windowFirst); ; windowSize--) {
    playSheet.render();
    if (windowSize <= 1 || playSheet.lineCount() <= 1) break;
  }
}
// A wider or narrower window fits a different number of bars.
let playWidth = 0;
new ResizeObserver(() => {
  if (!onPlayTab() || playStaves.clientWidth === playWidth) return;
  playWidth = playStaves.clientWidth; updateFollow();
}).observe(playStaves);
/** Moves on when every key of the next step is down, from the screen or the computer keyboard. */
function followKeyDown() {
  if (!onPlayTab()) return;
  const step = currentFollowSteps()[follow.next];
  if (!step || !stepPlayed(followKeys(step), held.keys())) return;
  follow.next++;
  updateFollow();
}
// After a change these let go of the keyboard, so the next letter typed plays a note instead of going to them.
followLayer.addEventListener('change', () => { follow.part = followLayer.value === 'all' ? 'all' : +followLayer.value; follow.next = 0; updateFollow(); followLayer.blur(); });
followMelodyOnly.addEventListener('change', () => { follow.melodyOnly = followMelodyOnly.checked; follow.next = 0; updateFollow(); followMelodyOnly.blur(); });
$('#followRestart').addEventListener('click', () => { follow.next = 0; updateFollow(); });

/* The toolbar's score settings: tempo, time signature, key and length. */
const sheetTempo = $<HTMLInputElement>('#sheetTempo'), sheetMeter = $<HTMLSelectElement>('#sheetMeter'), sheetKey = $<HTMLSelectElement>('#sheetKey');
const MAJOR_KEYS: Record<number, string> = { [-7]: 'C♭', [-6]: 'G♭', [-5]: 'D♭', [-4]: 'A♭', [-3]: 'E♭', [-2]: 'B♭', [-1]: 'F', 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F♯', 7: 'C♯' };
const MINOR_KEYS: Record<number, string> = { [-7]: 'A♭', [-6]: 'E♭', [-5]: 'B♭', [-4]: 'F', [-3]: 'C', [-2]: 'G', [-1]: 'D', 0: 'A', 1: 'E', 2: 'B', 3: 'F♯', 4: 'C♯', 5: 'G♯', 6: 'D♯', 7: 'A♯' };
for (let sig = -7; sig <= 7; sig++) {
  const o = document.createElement('option'); o.value = String(sig);
  const marks = sig === 0 ? '' : ` (${Math.abs(sig)}${sig > 0 ? '♯' : '♭'})`;
  o.textContent = `${MAJOR_KEYS[sig]} major / ${MINOR_KEYS[sig]} minor${marks}`;
  sheetKey.appendChild(o);
}
/** The closed Key menu shows only the count of sharps or flats; the full key name is in the open menu and on hover. */
function renderKeyFace() {
  $('#sheetKeyFace').textContent = accidentalCount(score.keySignature);
  $('#sheetKeyBox').title = `Key: ${sheetKey.selectedOptions[0]?.textContent ?? ''}`;
}
/** Marks each toolbar group that starts a line, so a bar that wraps on a narrow screen doesn't begin its second line with a divider. */
function markToolbarLines() {
  document.querySelectorAll<HTMLElement>('.toolbar-row').forEach((row) => {
    const groups = [...row.children] as HTMLElement[];
    groups.forEach((group) => group.classList.remove('line-start'));
    // Groups are centred in their line and differ in height, so compare middles; lines are at least 40px apart.
    let lastMiddle = -Infinity;
    groups.forEach((group) => {
      const middle = group.offsetTop + group.offsetHeight / 2;
      group.classList.toggle('line-start', middle > lastMiddle + 20);
      lastMiddle = Math.max(lastMiddle, middle);
    });
  });
}
new ResizeObserver(markToolbarLines).observe($('.sheet-toolbar'));
/*
 * On a phone the whole toolbar pinned at the top covered about 40% of the screen (2026-11-25), so there
 * it scrolls away and only the tools used while writing stay pinned, in a slim bar of their own.
 * The real controls move (not copies), so their state and listeners come along; a marker remembers
 * where each one goes back to on a wider screen.
 */
const sheetQuickbar = $('#sheetQuickbar');
const quickTools = [$('#sheetPlayBtn'), $('#sheetWriteMode').parentElement!, $('#sheetLengths')].map((tool) => {
  const home = document.createComment('quickbar tool home'); tool.before(home);
  return { tool, home };
});
function placeQuickTools() {
  const phone = narrowScreen.matches;
  sheetQuickbar.hidden = !phone;
  quickTools.forEach(({ tool, home }) => (phone ? sheetQuickbar.append(tool) : home.after(tool)));
  markToolbarLines();
}
narrowScreen.addEventListener('change', placeQuickTools);
placeQuickTools();
function renderScoreToolbar() {
  if (document.activeElement !== sheetTempo) sheetTempo.value = String(score.bpm);
  sheetMeter.value = score.meter; sheetKey.value = String(score.keySignature);
  renderKeyFace();
  $('#sheetBars').textContent = String(score.bars);
  $<HTMLButtonElement>('#sheetBarsDown').disabled = score.bars <= 1;
  $<HTMLButtonElement>('#sheetBarsUp').disabled = score.bars >= MAX_SCORE_BARS;
}
/** Changes a score setting as one undo step and redraws. */
function changeScore(change: () => void) { change(); noteChange(); renderScoreToolbar(); renderSheet(); }
function setTempo(bpm: number) {
  if (!Number.isFinite(bpm)) { renderScoreToolbar(); return; }
  changeScore(() => { score.bpm = Math.round(Math.min(SCORE_BPM.max, Math.max(SCORE_BPM.min, bpm))); });
}
sheetTempo.addEventListener('change', () => setTempo(+sheetTempo.value));
sheetTempo.addEventListener('blur', renderScoreToolbar);
// The View menu (zoom and spacing) drops down over the page; clicking anywhere else or pressing Esc closes it.
const sheetViewMenu = $<HTMLDetailsElement>('#sheetViewMenu');
document.addEventListener('pointerdown', (e) => { if (sheetViewMenu.open && !sheetViewMenu.contains(e.target as Node)) sheetViewMenu.open = false; });
sheetViewMenu.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetViewMenu.open) { sheetViewMenu.open = false; sheetViewMenu.querySelector('summary')?.focus(); } });
// A new time signature keeps every note where it is in time; the bars just divide differently.
sheetMeter.addEventListener('change', () => changeScore(() => { score = resizeScore({ ...score, meter: sheetMeter.value as MeterName }, score.bars); }));
sheetKey.addEventListener('change', () => changeScore(() => { score.keySignature = +sheetKey.value; }));
$('#sheetBarsDown').addEventListener('click', () => changeScore(() => { score = resizeScore(score, score.bars - 1); }));
$('#sheetBarsUp').addEventListener('click', () => changeScore(() => { score = resizeScore(score, score.bars + 1); }));
/* + Add layer: a new empty staff, played by the instrument picked beside the button (the same menu as the Sound tab's). */
let newLayerInstrument = 'Piano';
const newLayerMenu = createPresetMenu($('#sheetNewInstrument'), PRESET_CATEGORIES, (name) => { newLayerInstrument = name; newLayerMenu.setCurrent(name); });
newLayerMenu.setCurrent(newLayerInstrument);
$('#sheetAddLayer').addEventListener('click', () => changeScore(() => {
  const instrument = newLayerInstrument, part = { name: nextLayerName(score.parts.map((p) => p.name)), instrument, sound: soundOf(instrument), notes: [] };
  score.parts.push(part);
  initAudio();
  const recording = activeRecording(soundOf(instrument)); if (recording) loadRecordings(recording);
  sheetStatus.textContent = `Added ${partTitle(part)}, played by ${instrument}. Click its staff to write notes, or name it in Layers.`;
}));
function clearScore() {
  if (scorePlayer) stopScore();
  changeScore(() => score.parts.forEach((p) => (p.notes = [])));
  sheetStatus.textContent = 'Cleared every note. Undo brings them back.';
}

/* Playing the score, and recording into it. */
interface ScoreTake {
  part: ScorePart<SynthState>;
  /** The step recording starts at, after the count-in. */
  from: number;
  snap: number;
  /** Keys held down, with the note each is writing and the position it was pressed at. */
  held: Map<number, { note: ScoreNote; start: number }>;
  /** Notes written during this take, which the player mustn't play a second time. */
  written: Set<ScoreNote>;
}
interface ScorePlayer {
  /** The next step to schedule (negative during the count-in) and when it sounds. */
  step: number; nextTime: number; timer: number;
  /** When the last note finishes, once the end has been scheduled. */
  endsAt: number | null;
  take: ScoreTake | null;
}
const scoreUi: { s: number; t: number }[] = [];
const scoreStepDur = () => 60 / score.bpm / 4;
const sheetLoopToggle = $('#sheetLoopToggle'), sheetSnap = $<HTMLSelectElement>('#sheetSnap');
let scoreLooping = false;
sheetLoopToggle.addEventListener('click', () => {
  scoreLooping = !scoreLooping;
  sheetLoopToggle.setAttribute('aria-pressed', String(scoreLooping)); sheetLoopToggle.querySelector('.led')!.classList.toggle('on', scoreLooping);
});

function startScore(from = 0, take: ScoreTake | null = null) {
  initAudio();
  if (playing) stopLoop();
  if (scorePlayer) stopScore();
  score.parts.forEach((p) => { const name = activeRecording(p.sound); if (name) loadRecordings(name); });
  const countIn = take ? scoreBarSteps() : 0;
  scorePlayer = { step: from - countIn, nextTime: ctx.currentTime + .06, timer: 0, endsAt: null, take };
  stopFreeMetronome();
  scorePlayer.timer = window.setInterval(schedScore, 25);
  schedScore(); updateTransport(); renderRecordButton();
}
function schedScore() {
  const p = scorePlayer!;
  if (p.endsAt !== null) { if (ctx.currentTime >= p.endsAt) stopScore(); return; }
  const { steps: barSteps } = METERS[score.meter];
  while (p.nextTime < ctx.currentTime + .12) {
    const total = scoreSteps(score);
    if (p.step >= total) {
      if (scoreLooping && !p.take) p.step = 0;
      else { p.endsAt = p.nextTime; return; }
    }
    const t = p.nextTime, inBar = ((p.step % barSteps) + barSteps) % barSteps;
    // While recording, a click on every beat (louder on the first), starting with a bar of count-in.
    if (p.take || metronomeOn) clickOnBeat(METERS[score.meter], inBar, t);
    if (p.step >= 0) score.parts.forEach((part) => part.notes.forEach((n) => {
      if (part.muted || n.pos !== p.step || p.take?.written.has(n)) return;
      if (part.drums) playDrum(n.midi, t, n.pos);
      else release(startVoice(n.midi, t, .9, part.sound), t + n.len * scoreStepDur());
    }));
    scoreUi.push({ s: p.step, t });
    p.step++; p.nextTime += scoreStepDur();
  }
}
function stopScore() {
  const p = scorePlayer;
  if (!p) return;
  clearInterval(p.timer); scorePlayer = null; scoreUi.length = 0;
  sheet.setPlayheads(new Map(score.parts.map((_, i) => [partId(i), null])));
  if (p.take) finishScoreTake(p.take);
  updateTransport(); renderRecordButton(); renderScoreTransport();
  startFreeMetronome();
}
function toggleScore() { if (scorePlayer) stopScore(); else startScore(0); }

/** Where the score is right now, in steps (fractions included). */
function scorePosition(): number {
  const p = scorePlayer!;
  return p.step - (p.nextTime - ctx.currentTime) / scoreStepDur();
}
function toggleScoreRecording() {
  if (scorePlayer?.take) { stopScore(); return; }
  // Keys play notes, not drums, so recording goes into a layer that isn't a drum staff, adding one if needed.
  if (!score.parts.some((p) => !p.drums)) score.parts.push({ name: nextLayerName(score.parts.map((p) => p.name)), instrument: instrumentName(), sound: structuredClone(state), notes: [] });
  // Record into the part of the selected note, from the start of its bar; otherwise the first shown layer from bar 1.
  const sel = sheet.selection(), picked = sel ? partOf(sel.staff) : undefined;
  const part = picked && !picked.drums ? picked : score.parts.find((p) => !p.drums && !p.hidden) ?? score.parts.find((p) => !p.drums)!;
  // What's recorded should be seen being written, so a hidden layer comes back onto the page.
  if (part.hidden) { delete part.hidden; renderSheet(); }
  const selNote = sel && picked === part ? part.notes[+sel.ref] : undefined;
  const from = selNote ? Math.floor(selNote.pos / scoreBarSteps()) * scoreBarSteps() : 0;
  startScore(from, { part, from, snap: +sheetSnap.value, held: new Map(), written: new Set() });
  sheetStatus.textContent = `Count-in… then play on the keyboard to write into ${partTitle(part)} from bar ${from / scoreBarSteps() + 1}.`;
}
function scoreNoteOn(midi: number) {
  const take = scorePlayer?.take;
  if (!take) return;
  const at = scorePosition(), total = scoreSteps(score);
  // A note played just before the count-in ends counts as the first beat.
  if (at < take.from - 1 || at >= total) return;
  const pos = Math.max(take.from, Math.round(at / take.snap) * take.snap);
  if (pos >= total) return;
  const note = { midi, pos, len: Math.min(take.snap, total - pos) };
  take.part.notes.push(note); take.written.add(note); take.held.set(midi, { note, start: Math.max(at, take.from) });
  renderSheet();
}
/** Sets a held note's length from how long it has been held so far, in whole snap lengths. */
function holdNote(take: ScoreTake, midi: number, until: number) {
  const h = take.held.get(midi);
  if (!h) return;
  h.note.len = Math.max(take.snap, Math.min(Math.round((until - h.start) / take.snap) * take.snap, scoreSteps(score) - h.note.pos));
}
function scoreNoteOff(midi: number) {
  const take = scorePlayer?.take;
  if (!take?.held.has(midi)) return;
  holdNote(take, midi, scorePosition());
  take.held.delete(midi);
  renderSheet();
}
function finishScoreTake(take: ScoreTake) {
  const end = scoreSteps(score);
  [...take.held.keys()].forEach((midi) => holdNote(take, midi, end));
  sheetStatus.textContent = take.written.size
    ? `Wrote ${plural(take.written.size, 'note')} into ${partTitle(take.part)}. Undo takes them out again.`
    : 'Nothing was played, so nothing was written.';
  noteChange(); renderSheet();
}
$('#sheetPlayBtn').addEventListener('click', toggleScore);
$('#sheetRecordBtn').addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); toggleScoreRecording(); });
function renderScoreTransport() {
  const playBtn = $('#sheetPlayBtn'), recBtn = $('#sheetRecordBtn'), recording = !!scorePlayer?.take;
  playBtn.innerHTML = (scorePlayer && !recording ? STOP_ICON + '<span>Stop</span>' : PLAY_ICON + '<span>Play</span>');
  playBtn.setAttribute('aria-pressed', String(!!scorePlayer && !recording));
  recBtn.textContent = recording ? 'Stop recording' : '● Record';
  recBtn.setAttribute('aria-pressed', String(recording));
  sheetTempo.disabled = recording; sheetSnap.disabled = recording;
}
/** Moves the playhead, and grows held notes while recording; called every frame while the score plays. */
function tickScore() {
  let s: number | null = null;
  while (scoreUi.length && scoreUi[0].t <= ctx.currentTime) s = scoreUi.shift()!.s;
  if (s === null) return;
  const take = scorePlayer?.take;
  if (take && take.held.size) { const at = scorePosition(); take.held.forEach((_, midi) => holdNote(take, midi, at)); renderSheet(); }
  if (take && s < take.from) {
    const clicks = METERS[score.meter].steps / METERS[score.meter].clickSteps;
    sheetStatus.textContent = `Count-in: ${Math.floor((s - take.from + scoreBarSteps()) / METERS[score.meter].clickSteps) + 1} of ${clicks}…`;
  } else if (take && sheetStatus.textContent?.startsWith('Count')) sheetStatus.textContent = `● Recording into ${partTitle(take.part)}. Play on the keyboard!`;
  sheet.setPlayheads(new Map(score.parts.map((_, i) => [partId(i), s! >= 0 ? s : null])));
}

/* Send to sheet music: the loop's drums, melody and layers as a score, all together or one at a time. */
const sendToSheetBtn = $<HTMLButtonElement>('#sendToSheetBtn');
/** Which part of the loop to send: everything, the grid's drums or melody, or one recorded layer. */
type SendWhat = 'all' | 'drums' | 'melody' | Layer<SynthState>;
/**
 * The loop as a score, as it sounds: each part on its own staff, repeated to the longest layer.
 * Sending everything leaves out muted layers and switched-off drums or melody; sending one part sends it anyway.
 */
function loopAsScore(what: SendWhat): Score<SynthState> {
  const { steps, groupSteps } = meter(), all = what === 'all';
  const layers = all ? studioLayers.filter((l) => !l.muted && l.meter === loop.meter) : typeof what === 'object' ? [what] : [];
  const bars = Math.max(1, ...layers.map((l) => l.bars)), total = bars * steps;
  const parts: ScorePart<SynthState>[] = [];
  if (what === 'drums' || (all && loop.drumsOn)) {
    const hits: ScoreNote[] = [];
    grid.drum.forEach((row, r) => row.forEach((on, s) => { if (on) hits.push({ midi: DRUM_LINES[r].midi, pos: s, len: 1 }); }));
    if (hits.length) parts.push({ name: 'Drums', instrument: 'Drums', sound: structuredClone(state), drums: true, notes: repeatNotes(drumHitLengths(hits, groupSteps, steps), steps, total) });
  }
  if (what === 'melody' || (all && loop.melOn)) {
    const melody: ScoreNote[] = [];
    grid.mel.forEach((row, r) => row.forEach((on, s) => {
      if (on) melody.push({ midi: rowMidi(r, loop.root, loop.scale, loop.seqOct), pos: s, len: Math.max(1, Math.min(Math.round(loop.gate), steps - s)) });
    }));
    melody.sort((a, b) => a.pos - b.pos);
    if (melody.length) parts.push({ name: 'Loop melody', instrument: instrumentName(), sound: structuredClone(state), notes: repeatNotes(melody, steps, total) });
  }
  layers.forEach((l) => {
    const length = l.bars * METERS[l.meter].steps;
    parts.push({ name: l.name, instrument: l.instrument, sound: structuredClone(l.sound), notes: repeatNotes(wholeStepNotes(l.notes, l.snap, length), length, total) });
  });
  return { bpm: loop.bpm, meter: typeof what === 'object' ? what.meter : loop.meter, keySignature: keySignature(loop.root, loop.scale), bars, parts };
}
/** Sends part or all of the loop into the score, asking how when the score already has notes. */
async function sendToSheet(what: SendWhat, status: HTMLElement) {
  const incoming = loopAsScore(what);
  if (!incoming.parts.length) {
    status.textContent = what === 'drums' ? 'The drum rows are empty, so there\u2019s nothing to send.'
      : what === 'melody' ? 'The melody rows are empty, so there\u2019s nothing to send.'
      : 'Nothing to send yet: put notes in the grid or record a layer.';
    return;
  }
  const names = incoming.parts.map((p) => p.name).join(', ');
  let mode: SendMode = 'replace';
  if (hasNotes(score)) {
    const choice = await askChoice({
      title: 'The sheet music already has notes',
      message: `Sending ${names}. Add puts it on new staves under what's there, Replace swaps the score for it, and Append adds it after bar ${barsUsed(score)}, the last with notes. Undo can take any of them back.`,
      choices: [{ value: 'append', label: 'Append' }, { value: 'add', label: 'Add as new staves' }, { value: 'replace', label: 'Replace' }],
    });
    if (!choice) return;
    mode = choice as SendMode;
  }
  if (scorePlayer) stopScore();
  score = sendToScore(score, incoming, mode);
  noteChange(); renderScoreToolbar();
  selectTab('sheet');
  sheetStatus.textContent = mode === 'replace' ? `The score is now the loop's ${names}.` : mode === 'add' ? `Added ${names} as new staves.` : `Appended ${names} after the last bar with notes.`;
}
sendToSheetBtn.addEventListener('click', () => sendToSheet('all', shareStatus));
// The small Send buttons by the grid's Drums and Melody headings.
gridEl.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const send = target.closest<HTMLElement>('[data-send]'), clear = target.closest<HTMLElement>('[data-clear]');
  if (send) sendToSheet(send.dataset.send as 'drums' | 'melody', shareStatus);
  if (clear) clearSection(clear.dataset.clear as 'drums' | 'melody' | 'all');
});
renderScoreToolbar();

/* ---------- export ---------- */
// Export plays the loop from the top and records what comes out of the speakers,
// so the file sounds exactly like the app: every layer, effect and recording.
/** Seconds recorded after the last bar so the delay and reverb can ring out. */
const EXPORT_TAIL = 2.5;
/** Copies each block of output audio to the page, with the frame it started at. */
const RECORDER_WORKLET = `registerProcessor('wav-recorder', class extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input.length) this.port.postMessage({ frame: currentFrame, channels: input.map((c) => c.slice()) });
    return true;
  }
});`;
let recorderModule: Promise<void> | null = null;
interface Export { node: AudioWorkletNode; bars: number; startFrame: number; endFrame: number; parts: Float32Array[][]; name: string }
let exporting: Export | null = null;
const exportBtn = $<HTMLButtonElement>('#exportBtn'), exportStatus = $('#exportStatus'), EXPORT_HINT = exportBtn.title;

/** Hands the browser a file to save to the downloads folder. */
function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** Resolves once every recorded instrument the loop and its layers use has finished loading. */
async function recordingsLoaded() {
  const names = new Set([state, ...studioLayers.map((l) => l.sound)].map((sound) => activeRecording(sound)).filter((n) => n !== undefined));
  names.forEach((name) => loadRecordings(name));
  while ([...names].some((name) => recordingLoad.get(name) === 'loading')) await new Promise((r) => setTimeout(r, 100));
}
async function startExport() {
  if (exporting || take) return;
  initAudio();
  exportBtn.disabled = true; exportStatus.textContent = 'Getting ready to export…';
  try {
    await ctx.resume();
    recorderModule ??= ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([RECORDER_WORKLET], { type: 'text/javascript' })));
    await recorderModule;
    await recordingsLoaded();
  } catch {
    exportBtn.disabled = false; exportStatus.textContent = 'This browser couldn’t start the export. Try again, or try Chrome or Firefox.';
    recorderModule = null; return;
  }
  if (playing) stopLoop();
  const node = new AudioWorkletNode(ctx, 'wav-recorder', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' });
  const bars = exportBars(studioLayers);
  startLoop(bars);
  const rate = ctx.sampleRate, seconds = bars * meter().steps * stepDur();
  exporting = { node, bars, startFrame: Math.round(loopStart * rate), endFrame: Math.round((loopStart + seconds + EXPORT_TAIL) * rate), parts: [[], []], name: safeFileName(activeSavedLoop, 'signal-garden-loop', 'wav') };
  node.port.onmessage = (e: MessageEvent<{ frame: number; channels: Float32Array[] }>) => keepExportAudio(e.data.frame, e.data.channels);
  analyser.connect(node);
  renderExportButton();
}
/** Keeps the part of a block of audio that falls inside the export, and finishes once the end is reached. */
function keepExportAudio(frame: number, channels: Float32Array[]) {
  if (!exporting) return;
  const { startFrame, endFrame, parts } = exporting, length = channels[0].length;
  const from = Math.max(0, startFrame - frame), to = Math.min(length, endFrame - frame);
  if (to > from) parts.forEach((part, i) => part.push((channels[i] ?? channels[0]).subarray(from, to)));
  if (frame + length >= endFrame) finishExport();
  else renderExportProgress(frame);
}
function renderExportProgress(frame: number) {
  if (!exporting) return;
  const seconds = (frame - exporting.startFrame) / ctx.sampleRate, barSeconds = meter().steps * stepDur();
  const bar = Math.floor(seconds / barSeconds) + 1;
  const text = seconds < 0 ? 'Exporting: starting…'
    : bar <= exporting.bars ? `Exporting: bar ${bar} of ${exporting.bars}. Anything you play now goes in too.`
    : 'Exporting: letting the echoes fade out…';
  if (exportStatus.textContent !== text) exportStatus.textContent = text;
}
function stopRecorder() {
  if (!exporting) return;
  analyser.disconnect(exporting.node); exporting.node.port.close();
  exporting = null; renderExportButton();
}
function finishExport() {
  const { parts, name } = exporting!;
  stopRecorder();
  const channels = parts.map((part) => {
    const joined = new Float32Array(part.reduce((n, p) => n + p.length, 0));
    let at = 0; part.forEach((p) => { joined.set(p, at); at += p.length; });
    return joined;
  });
  downloadFile(new Blob([encodeWav(channels, ctx.sampleRate)], { type: 'audio/wav' }), name);
  exportStatus.textContent = `Saved ${name} (${(channels[0].length / ctx.sampleRate).toFixed(1)} seconds) to your downloads.`;
}
function cancelExport(message: string) {
  stopRecorder(); if (playing) stopLoop();
  exportStatus.textContent = message;
}
function renderExportButton() {
  exportBtn.disabled = false;
  exportBtn.textContent = exporting ? 'Cancel export' : '⤓ Export .wav';
  exportBtn.setAttribute('aria-pressed', String(!!exporting));
  recordBtns.forEach((button) => button.toggleAttribute('disabled', !!exporting));
}
exportBtn.addEventListener('click', () => (exporting ? cancelExport('Export cancelled.') : startExport()));

/* ---------- saving ---------- */
// The sound and loop are saved whenever the page is hidden or closed, which includes a refresh.
const currentSession = (): Session => ({ synth: state, preset: activePreset, instrument: basePreset, loop, grid, pattern: activePattern, layers: studioLayers, score });
const defaultSession = structuredClone(currentSession());
function saveSession() {
  try { localStorage.setItem(STORAGE_KEY, serializeSession(currentSession())); } catch { /* storage unavailable or full */ }
}
function readStorage(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
/** Puts a saved sound and loop into every knob, menu and grid cell. */
function applySession(saved: Session) {
  Object.assign(state, saved.synth); Object.assign(loop, saved.loop);
  grid.drum = saved.grid.drum; grid.mel = saved.grid.mel;
  Object.values(knobs).forEach((k) => k.render()); Object.keys(knobs).forEach(applyParam);
  renderEngine(); renderWave(); dimFm(); drawAdsr(); prepareInstrument();
  activePreset = saved.preset; basePreset = saved.instrument; renderPresets(); renderResetButton();
  rootSel.value = String(loop.root); scaleSel.value = loop.scale; seqOctSel.value = String(loop.seqOct);
  meterSel.value = loop.meter; buildGrid(); renderSwingToggle();
  renderDrumsToggle(); renderMelToggle(); applyMixLevels();
  $('#bpmReadout').textContent = loop.bpm + ' BPM';
  renderGrid(); activePattern = saved.pattern; renderPatternChips();
  cancelLayerVoices(() => true); studioLayers = saved.layers; layerFirstBar.clear(); renderLayers();
  // Saved loops and loop files carry no score, so loading one leaves the sheet music alone.
  if (saved.score) { if (scorePlayer) stopScore(); score = saved.score; renderScoreToolbar(); }
  if (ctx) studioLayers.forEach((l) => { const name = activeRecording(l.sound); if (name) loadRecordings(name); });
}

/* My loops: the student's own loops, each saved under a name. */
let savedLoops: SavedLoop[] = parseSavedLoops(readStorage(SAVED_LOOPS_KEY), defaultSession);
let activeSavedLoop: string | null = null;
const savedLoopsEl = $('#savedLoops'), loopNameInput = $<HTMLInputElement>('#loopName'), savedLoopStatus = $('#savedLoopStatus');
/**
 * Re-reads My loops from the browser. Another tab of the app may have saved or deleted a loop
 * since this one last looked, and writing back an old copy of the list would undo that.
 */
function refreshSavedLoops() {
  const stored = readStorage(SAVED_LOOPS_KEY);
  if (stored === null) return;
  savedLoops = parseSavedLoops(stored, defaultSession); renderSavedLoops();
}
/** Applies a change to the latest My loops and stores it; false if the browser won't store it. */
function storeSavedLoops(change: (loops: SavedLoop[]) => SavedLoop[]): boolean {
  refreshSavedLoops();
  const updated = change(savedLoops);
  try { localStorage.setItem(SAVED_LOOPS_KEY, JSON.stringify(updated)); } catch { return false; }
  savedLoops = updated; renderSavedLoops(); return true;
}
// Keeps the list up to date while another tab of the app saves or deletes loops.
window.addEventListener('storage', (e) => { if (e.key === SAVED_LOOPS_KEY) refreshSavedLoops(); });
function renderSavedLoops() {
  savedLoopsEl.replaceChildren();
  if (!savedLoops.length) {
    const empty = document.createElement('span'); empty.className = 'hint';
    empty.textContent = 'No saved loops yet. Build a loop, name it and save it here.';
    savedLoopsEl.appendChild(empty); return;
  }
  savedLoops.forEach(({ name }) => {
    const item = document.createElement('span'); item.className = 'saved-loop';
    const load = document.createElement('button'); load.className = 'chip'; load.textContent = name;
    load.setAttribute('aria-pressed', String(name === activeSavedLoop));
    load.addEventListener('click', () => loadSavedLoop(name));
    const remove = document.createElement('button'); remove.className = 'chip-x'; remove.textContent = '×';
    remove.setAttribute('aria-label', `Delete ${name}`); remove.title = `Delete ${name}`;
    remove.addEventListener('click', () => removeSavedLoop(name));
    item.append(load, remove); savedLoopsEl.appendChild(item);
  });
}
function loadSavedLoop(name: string) {
  const found = savedLoops.find((l) => l.name === name); if (!found) return;
  dropTake(`You loaded “${name}”, so that take was thrown away.`);
  applySession(structuredClone(found.session));
  activeSavedLoop = name; loopNameInput.value = name; renderSavedLoops();
  savedLoopStatus.textContent = `Loaded “${name}”.`;
}
/** Leaves the saved loop behind, emptying the name box so the next save can't land on it by accident. */
function startNewLoop() {
  activeSavedLoop = null; loopNameInput.value = ''; renderSavedLoops();
}
async function removeSavedLoop(name: string) {
  if (!await askConfirm({ title: `Delete “${name}”?`, message: 'It will be removed from My loops. This can’t be undone.', confirmLabel: 'Delete', danger: true })) return;
  if (!storeSavedLoops((loops) => deleteLoop(loops, name))) { savedLoopStatus.textContent = 'Couldn’t delete it: this browser isn’t letting the page store data.'; return; }
  if (activeSavedLoop === name) { activeSavedLoop = null; renderSavedLoops(); }
  savedLoopStatus.textContent = `Deleted “${name}”.`;
}
$('#saveLoopForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = cleanLoopName(loopNameInput.value);
  if (!name) { savedLoopStatus.textContent = 'Give your loop a name first.'; loopNameInput.focus(); return; }
  refreshSavedLoops();
  const existing = findSavedLoop(savedLoops, name), replacing = existing !== undefined;
  if (existing && !await askConfirm({ title: `Replace “${existing.name}”?`, message: 'A loop with this name is already saved. Replacing it saves what’s playing now in its place.', confirmLabel: 'Replace', danger: true })) {
    savedLoopStatus.textContent = `Kept “${existing.name}” as it was. Pick a new name to save this as another loop.`;
    loopNameInput.focus(); loopNameInput.select(); return;
  }
  if (!storeSavedLoops((loops) => saveLoop(loops, name, currentSession()))) { savedLoopStatus.textContent = 'Couldn’t save: this browser’s storage is full or turned off.'; return; }
  activeSavedLoop = name; loopNameInput.value = name; renderSavedLoops();
  savedLoopStatus.textContent = replacing ? `Updated “${name}”.` : `Saved “${name}”.`;
});
renderSavedLoops();

/* Sharing: export the sound, loop or score as a file, and import ones other people made. */
const exportFileBtn = $('#exportFileBtn'), importFileBtn = $('#importFileBtn'), importFileInput = $<HTMLInputElement>('#importFileInput'), shareStatus = $('#shareStatus');
/** What Export and Import beside the tabs say on each tab: they act on the sound, the loop or the score. */
const SHARE_BUTTONS: Record<Exclude<Tab, 'play'>, { what: string; exportHint: string; importHint: string }> = {
  sound: { what: 'sound', exportHint: 'Save every knob and the instrument as a file to share', importHint: 'Open a sound file someone shared' },
  loops: { what: 'loop', exportHint: 'Save this loop (grid, tempo, key, sound and layers) as a file to share', importHint: 'Open a loop file someone shared and add it to My loops' },
  sheet: { what: 'score', exportHint: 'Save this score as a file to share, or as a PDF to print', importHint: 'Open a score file, or sheet music from another program as MIDI (.mid) or MusicXML (.musicxml, .mxl), in place of this score' },
};
function renderShareButtons() {
  $('#exportMenu').hidden = importFileBtn.hidden = currentTab === 'play';
  showExportList(false);
  if (currentTab === 'play') { sendToSheetBtn.hidden = true; return; }
  const { what, exportHint, importHint } = SHARE_BUTTONS[currentTab];
  sendToSheetBtn.hidden = currentTab !== 'loops';
  exportFileBtn.textContent = `⤓ Export ${what}${currentTab === 'sheet' ? ' ▾' : ''}`;
  importFileBtn.textContent = `⤒ Import ${what}`;
  exportFileBtn.title = exportHint; importFileBtn.title = importHint;
  importFileInput.accept = currentTab === 'sheet' ? '.json,application/json,.mid,.midi,.musicxml,.xml,.mxl' : '.json,application/json';
}
/** The name the score was last exported or imported under, suggested for the next export. */
let scoreName = 'My score';
/** Asks what to call the file; null if they cancel, and the suggestion if they leave it blank. */
async function askName(title: string, suggested: string): Promise<string | null> {
  const answer = await askText({ title, label: 'Name', value: suggested, confirmLabel: 'Export' });
  return answer === null ? null : cleanLoopName(answer) || suggested;
}
function exportShared(file: SharedFile) {
  const name = safeFileName(file.name, `my-${file.kind}`, `${file.kind}.json`);
  downloadFile(new Blob([serializeSharedFile(file)], { type: 'application/json' }), name);
  const tab = { sound: 'Sound', loop: 'Live loops', score: 'Sheet music' }[file.kind];
  shareStatus.textContent = `Saved ${name} to your downloads. Anyone can open it with Import on the ${tab} tab.`;
}
/* A score can be exported two ways, so there Export opens a menu; a sound or loop has one kind of file. */
const exportList = $('#exportList'), exportItems = [...exportList.querySelectorAll('button')];
function showExportList(open: boolean) {
  exportList.hidden = !open;
  if (currentTab === 'sheet') { exportFileBtn.setAttribute('aria-haspopup', 'menu'); exportFileBtn.setAttribute('aria-expanded', String(open)); }
  else { exportFileBtn.removeAttribute('aria-haspopup'); exportFileBtn.removeAttribute('aria-expanded'); }
  if (!open) return;
  // Lined up with the button, unless that would run off the right of a narrow screen.
  exportList.style.left = '0px';
  exportList.style.left = `${Math.min(0, document.documentElement.clientWidth - 8 - exportList.getBoundingClientRect().right)}px`;
  exportItems[0].focus();
}
document.addEventListener('pointerdown', (e) => { if (!$('#exportMenu').contains(e.target as Node)) showExportList(false); });
$('#exportMenu').addEventListener('keydown', (e) => {
  if (exportList.hidden) return;
  const at = exportItems.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); exportItems[(at + (e.key === 'ArrowDown' ? 1 : -1) + exportItems.length) % exportItems.length].focus(); }
  else if (e.key === 'Escape') { e.preventDefault(); showExportList(false); exportFileBtn.focus(); }
  else if (e.key === 'Tab') showExportList(false);
});
$('#exportScoreFile').addEventListener('click', async () => {
  showExportList(false);
  const name = await askName('Name this score', scoreName);
  if (name !== null) { scoreName = name; exportShared({ kind: 'score', name, score: structuredClone(score) }); }
});
exportFileBtn.addEventListener('click', async () => {
  if (currentTab === 'loops') {
    const name = await askName('Name this loop', cleanLoopName(loopNameInput.value) || activePattern || 'My loop');
    if (name !== null) exportShared({ kind: 'loop', name, session: { ...structuredClone(withoutScore(currentSession())), pattern: null } });
  } else if (currentTab === 'sheet') {
    showExportList(!!exportList.hidden);
  } else {
    const name = await askName('Name this sound', activePreset ?? `${basePreset} (tweaked)`);
    if (name !== null) exportShared({ kind: 'sound', name, sound: structuredClone(state), instrument: basePreset });
  }
});
/* PDF or print: the shown layers on paper. The print window freezes the page while it's open, so a recording
   in progress has to finish first, and anything playing stops. */
$('#exportPdf').addEventListener('click', async () => {
  showExportList(false);
  if (take || scorePlayer?.take) { shareStatus.textContent = 'Finish recording first, then print.'; return; }
  if (!sheet.printLines().length) { shareStatus.textContent = score.parts.length ? 'Every layer is hidden. Tick one in Layers to print it.' : 'There is nothing to print yet. Use + Add layer to write some music.'; return; }
  const title = await askText({ title: 'Export as PDF', message: 'Next, pick Save as PDF (or a printer) in the print window. Leave the title blank for none.', label: 'Title at the top', value: scoreName, confirmLabel: 'Continue' });
  if (title === null) return;
  if (scorePlayer) stopScore();
  if (playing) stopLoop();
  if (metronomeOn) document.querySelector<HTMLElement>('.metronome-toggle')?.click();
  await printScore(title.trim(), sheet.printLines());
});
importFileBtn.addEventListener('click', () => importFileInput.click());
importFileInput.addEventListener('change', async () => {
  const file = importFileInput.files?.[0];
  importFileInput.value = '';
  if (!file) return;
  if (isMusicFileName(file.name)) { await importMusicFile(file); return; }
  if (file.size > MAX_SHARED_FILE_BYTES) { shareStatus.textContent = `${file.name} is too big to be a sound, loop or score file.`; return; }
  let shared: SharedFile | null = null;
  try { shared = parseSharedFile(await file.text(), defaultSession); } catch { /* unreadable file, reported below */ }
  if (!shared) { shareStatus.textContent = `${file.name} isn’t a Signal Garden sound, loop or score. Pick a file that ends in .sound.json, .loop.json or .score.json.`; return; }
  if (shared.kind === 'sound') importSound(shared.name, shared.sound, shared.instrument);
  else if (shared.kind === 'score') await importScore(shared.name, shared.score);
  else await importLoop(shared.name, shared.session);
});
function importSound(name: string, sound: SynthState, instrument: string) {
  // Volume is how loud the listener likes it, not part of the sound, so it stays put.
  const { volume: _volume, ...rest } = sound;
  applySound(rest);
  activePreset = null; basePreset = instrument; renderPresets(); noteChange();
  selectTab('sound');
  shareStatus.textContent = `Loaded the sound “${name}”. Reset sound goes back to plain ${instrument}.`;
}
/** Puts an imported score on the Sheet music tab, asking first if it would replace notes. Undo brings the old score back. */
async function importScore(name: string, imported: Score<SynthState>, details = '') {
  selectTab('sheet');
  if (hasNotes(score) && !await askConfirm({ title: `Replace this score with “${name}”?`, message: 'The notes on the Sheet music tab now will be replaced. Undo brings them back.', confirmLabel: 'Replace', danger: true })) {
    shareStatus.textContent = 'Kept your score as it was. Nothing was imported.'; return;
  }
  if (scorePlayer) stopScore();
  scoreName = name;
  changeScore(() => { score = imported; });
  shareStatus.textContent = `Imported the score “${name}”.${details}`;
}
/** Turns a MIDI or MusicXML file into a score, asking which bars to keep if it's longer than a score can be. */
async function importMusicFile(file: File) {
  if (file.size > MAX_MUSIC_FILE_BYTES) { shareStatus.textContent = `${file.name} is too big to be sheet music.`; return; }
  let piece;
  try { piece = await readMusicFile(new Uint8Array(await file.arrayBuffer())); } catch (e) {
    shareStatus.textContent = `Couldn’t open ${file.name}: ${e instanceof Error ? e.message : 'it couldn’t be read'}.`; return;
  }
  if (!piece.parts.length) { shareStatus.textContent = `${file.name} has no notes in it, so there was nothing to import.`; return; }
  const name = piece.title || file.name.replace(/\.[^.]+$/, '');
  const totalBars = pieceBars(piece);
  let range: [number, number] = [1, totalBars];
  if (totalBars > MAX_SCORE_BARS) {
    selectTab('sheet');
    const picked = await askBarRange({ title: `Which bars of “${name}”?`, message: `It’s ${totalBars} bars long, and a score holds ${MAX_SCORE_BARS}. Pick up to ${MAX_SCORE_BARS} bars to import.`, totalBars, maxBars: MAX_SCORE_BARS });
    if (!picked) { shareStatus.textContent = 'Nothing was imported.'; return; }
    range = picked;
  }
  const { score: plain, droppedDrumHits } = importedScore(piece, ...range);
  const imported: Score<SynthState> = {
    ...plain,
    parts: plain.parts.map((part) => {
      const sound = soundOf(part.drums ? 'Piano' : part.instrument);
      // A score note is the key played, and the sound's octave dial moves it, so undo that shift here.
      return { ...part, sound, notes: part.drums ? part.notes : part.notes.map((n) => ({ ...n, midi: n.midi - 12 * sound.octave })) };
    }),
  };
  const meter = pieceMeter(piece);
  const details = [
    totalBars > MAX_SCORE_BARS ? ` Bars ${range[0]}–${range[1]} of ${totalBars}.` : '',
    meter.exact ? '' : ` Its ${piece.beats}/${piece.beatType} time is written as ${meter.meter} here.`,
    droppedDrumHits ? ` ${droppedDrumHits} drum hit${droppedDrumHits === 1 ? '' : 's'} (toms and other drums the kit doesn’t have) were left out.` : '',
  ].join('');
  await importScore(name.slice(0, 40), imported, details);
}
async function importLoop(name: string, session: Session) {
  selectTab('loops'); refreshSavedLoops();
  const existing = findSavedLoop(savedLoops, name);
  if (existing && !await askConfirm({ title: `Replace “${existing.name}”?`, message: 'A loop with this name is already in My loops. Replacing it puts the imported loop in its place.', confirmLabel: 'Replace', danger: true })) {
    shareStatus.textContent = `Kept your “${existing.name}” as it was. Nothing was imported.`; return;
  }
  dropTake(`You imported “${name}”, so that take was thrown away.`);
  applySession(structuredClone(session)); noteChange();
  if (!storeSavedLoops((loops) => saveLoop(loops, name, session))) {
    startNewLoop(); shareStatus.textContent = `Loaded “${name}”, but couldn’t add it to My loops: this browser’s storage is full or turned off.`; return;
  }
  activeSavedLoop = name; loopNameInput.value = name; renderSavedLoops();
  shareStatus.textContent = `Imported “${name}” and added it to My loops.`;
}

const savedSession = parseSession(readStorage(STORAGE_KEY), defaultSession);
if (savedSession) applySession(savedSession);
window.addEventListener('pagehide', saveSession);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveSession(); });

/* ---------- undo ---------- */
// Undo and Redo cover the whole sound and loop: grid, dials, instrument, clock, mix and layers.
// After each action the app takes a snapshot, and if anything changed, the old one becomes an
// undo step. My loops is separate: saving and deleting there aren't undone.
const snapshot = () => serializeSession(currentSession());
const history = new UndoHistory(snapshot());
const undoBtn = $<HTMLButtonElement>('#undoBtn'), redoBtn = $<HTMLButtonElement>('#redoBtn');
function renderUndoButtons() { undoBtn.disabled = !history.canUndo; redoBtn.disabled = !history.canRedo; }
/** Makes an undo step if the last action changed the sound or loop. */
function noteChange() { if (history.record(snapshot())) { renderUndoButtons(); renderSheet(); } }
function restoreStep(step: string | undefined) {
  const restored = step === undefined ? null : parseSession(step, defaultSession);
  if (!restored) return;
  applySession(restored);
  if (take && take.meter !== loop.meter) dropTake('The time signature changed, so that take was thrown away.');
  history.settle(snapshot()); renderUndoButtons(); renderSheet();
}
// Each first notes any change that hasn't been noted yet, in case Undo is pressed straight after it.
const undo = () => { noteChange(); restoreStep(history.undo()); };
const redo = () => { noteChange(); restoreStep(history.redo()); };
undoBtn.addEventListener('click', undo); redoBtn.addEventListener('click', redo);
// Checked just after each action has finished, so a whole dial drag or grid swipe is one step.
(['click', 'change', 'pointerup', 'keyup'] as const).forEach((type) => document.addEventListener(type, () => setTimeout(noteChange), true));
renderUndoButtons();

/* ---------- tabs ---------- */
const TAB_NAMES: Record<Tab, string> = { sound: 'Sound', loops: 'Live loops', sheet: 'Sheet music', play: 'Play along' };
// Each tab's own tips: the steps of the whole tour (from the welcome screen) that are about that tab.
const tabTourBtn = $<HTMLButtonElement>('#tabTourBtn');
tabTourBtn.addEventListener('click', () => startTour({ showTab: (tab) => { if (tab !== currentTab) selectTab(tab); } }, tabTourSteps(currentTab)));
function selectTab(which: Tab) {
  currentTab = which;
  TABS.forEach((t) => { $('#tab-' + t).setAttribute('aria-selected', String(t === which)); $<HTMLElement>('#panel-' + t).hidden = t !== which; });
  try { localStorage.setItem('sw-tab', which); } catch { /* storage unavailable */ }
  if (which === 'sound') drawAdsr();
  if (which === 'sheet') renderSheet();
  // The next keys to play are lit only on Play along. (At startup the keyboard isn't built yet; it does this when it is.)
  if (keyboardReady) { if (which === 'play') updateFollow(); else showReferenceKeys(); }
  // Play along only plays: no clearing, undoing, saving or recording there.
  for (const b of [undoBtn, redoBtn, $('#headerRecordBtn')]) b.hidden = which === 'play';
  tabTourBtn.textContent = `? ${TAB_NAMES[which]} tips`; tabTourBtn.title = `A quick tour of just the ${TAB_NAMES[which]} tab`;
  renderResetButton(); renderShareButtons(); renderRecordButton(); updateTransport(); shareStatus.textContent = '';
}
TABS.forEach((t) => $('#tab-' + t).addEventListener('click', () => selectTab(t)));

/* ---------- home ---------- */
// A welcome screen with a card for each tab, because a first-time visitor landing on Sound couldn't tell
// Live loops and Sheet music were whole features (a friend's try-out, 2026-11-18). It shows on the first
// visit in each browser; clicking the Signal Garden title brings it back.
const home = $('#home'), appEl = $('.app');
let homeOpen = false;
function showHome(open: boolean) {
  homeOpen = open; home.hidden = !open; appEl.classList.toggle('home-open', open);
  if (open) { window.scrollTo(0, 0); home.querySelector<HTMLElement>('.home-card')?.focus(); }
}
home.querySelectorAll<HTMLElement>('.home-card').forEach((card) => card.addEventListener('click', () => {
  try { localStorage.setItem('sw-welcomed', '1'); } catch { /* storage unavailable */ }
  showHome(false); selectTab(card.dataset.tab as Tab); window.scrollTo(0, 0);
}));
$('#homeLink').addEventListener('click', () => showHome(true));
$('#tourBtn').addEventListener('click', () => {
  try { localStorage.setItem('sw-welcomed', '1'); } catch { /* storage unavailable */ }
  startTour({ showTab: (tab) => { if (homeOpen) showHome(false); if (tab !== currentTab) selectTab(tab); } });
});
let savedTab: Tab = 'sound';
try {
  const stored = localStorage.getItem('sw-tab');
  // The studio used to be its own tab; it now lives on Live loops.
  if (stored === 'studio') savedTab = 'loops';
  else if (TABS.includes(stored as Tab)) savedTab = stored as Tab;
} catch { /* storage unavailable */ }
if (location.hash === '#loops') savedTab = 'loops';
if (location.hash === '#sheet') savedTab = 'sheet';
selectTab(savedTab);
let welcomed = true;
try { welcomed = localStorage.getItem('sw-welcomed') === '1'; } catch { /* storage unavailable: skip the welcome rather than show it every time */ }
// A link straight to a tab (#loops, #sheet) skips the welcome.
if (!welcomed && !location.hash) showHome(true);

/* ---------- keyboard ---------- */
/* On a phone the keyboard is pinned to the bottom of the screen (style.css), with ▾ Hide keys to fold it to a slim
   bar when the room is needed: remembered per browser, like the waveform. The recordings credit moves out
   from under the keys there, so it isn't pinned too, and comes back on a wider screen. */
const keysWrap = $('.keys-wrap'), keysFold = $<HTMLButtonElement>('#keysFold'), keysCredit = $('.keys-bar .credit');
const keysCreditHome = document.createComment('credit home'); keysCredit.before(keysCreditHome);
function setKeysFolded(folded: boolean) {
  keysWrap.classList.toggle('folded', folded);
  keysFold.textContent = folded ? '▴ Show keyboard' : '▾ Hide keys';
  keysFold.setAttribute('aria-expanded', String(!folded));
  try { localStorage.setItem('sw-keys-folded', folded ? '1' : '0'); } catch { /* storage unavailable: lasts until a refresh */ }
}
keysFold.addEventListener('click', () => { setKeysFolded(!keysWrap.classList.contains('folded')); keysFold.blur(); });
function placeKeysCredit() {
  const phone = narrowScreen.matches;
  keysCredit.classList.toggle('below-keys', phone);
  if (phone) keysWrap.after(keysCredit); else keysCreditHome.after(keysCredit);
}
narrowScreen.addEventListener('change', placeKeysCredit);
placeKeysCredit();
try { setKeysFolded(localStorage.getItem('sw-keys-folded') === '1'); } catch { setKeysFolded(false); }
let baseOct = 4;
const kbEl = $('#keyboard'), keyEls = new Map<number, HTMLElement>(), held = new Map<number, { v: Voice; src: string }>();
// Two rows of computer keys cover every key: the bottom row plays the lower octave and the top row
// (with the number row for black keys) plays from the next C up to the top E.
const COMP = ['z', 's', 'x', 'd', 'c', 'v', 'g', 'b', 'h', 'n', 'j', 'm', 'q', '2', 'w', '3', 'e', 'r', '5', 't', '6', 'y', '7', 'u', 'i', '9', 'o', '0', 'p'];
const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(m % 12);
/** A black key's width, as a fraction of a white key's. */
const BLACK_KEY_WIDTH = .5;
function buildKeyboard() {
  kbEl.innerHTML = ''; keyEls.clear();
  const start = 12 * (baseOct + 1), whites: number[] = [];
  const keys = keyboardKeys();
  for (let i = 0; i < keys; i++) if (!isBlack(start + i)) whites.push(i);
  const ww = 100 / whites.length;
  let wi = 0;
  for (let i = 0; i < keys; i++) {
    const m = start + i, k = document.createElement('div'), lbl = COMP[i] ? COMP[i].toUpperCase() : '';
    k.dataset.midi = String(m);
    if (isBlack(m)) {
      k.className = 'bk'; k.style.left = `${(wi - BLACK_KEY_WIDTH / 2) * ww}%`; k.style.width = BLACK_KEY_WIDTH * ww + '%';
      k.innerHTML = `<span class="kl">${lbl}</span>`;
    } else {
      k.className = 'wk'; wi++;
      k.innerHTML = `<span class="kl">${lbl}</span>${m % 12 === 0 ? `<span class="cn">${nn(m)}</span>` : ''}`;
    }
    if (held.has(m)) k.classList.add('down');
    kbEl.appendChild(k); keyEls.set(m, k);
  }
  $('#octReadout').textContent = `${nn(start)}–${nn(start + keyboardKeys() - 1)}`;
  showReferenceKeys();
}
function noteOn(m: number, src: string) {
  initAudio();
  if (held.has(m)) return;
  const v = startVoice(m, ctx.currentTime + .003, 1, scorePlayer?.take?.part.sound ?? state);
  held.set(m, { v, src }); keyEls.get(m)?.classList.add('down');
  recordNoteOn(m); scoreNoteOn(m);
  followSong(m); followKeyDown();
  const pm = m + 12 * state.octave;
  $('#noteReadout').textContent = `${nn(pm)} · ${mtof(pm).toFixed(1)} Hz`;
}
function noteOff(m: number) {
  const h = held.get(m); if (!h) return;
  release(h.v, ctx.currentTime); held.delete(m); keyEls.get(m)?.classList.remove('down');
  recordNoteOff(m); scoreNoteOff(m);
}
const pointers = new Map<number, number | null>();
kbEl.addEventListener('pointerdown', (e) => {
  const k = (e.target as HTMLElement).closest<HTMLElement>('[data-midi]'); if (!k) return; e.preventDefault();
  const m = +k.dataset.midi!; pointers.set(e.pointerId, m); noteOn(m, 'ptr');
});
document.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const k = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#keyboard [data-midi]') as HTMLElement | null;
  const cur = pointers.get(e.pointerId) ?? null, m = k ? +k.dataset.midi! : null;
  if (m === cur) return;
  if (cur !== null) noteOff(cur);
  pointers.set(e.pointerId, m); if (m !== null) noteOn(m, 'ptr');
});
const ptrEnd = (e: PointerEvent) => { if (!pointers.has(e.pointerId)) return; const m = pointers.get(e.pointerId); if (m !== null && m !== undefined) noteOff(m); pointers.delete(e.pointerId); };
document.addEventListener('pointerup', ptrEnd); document.addEventListener('pointercancel', ptrEnd);

const keyHeld = new Map<string, number>();
/** The highest octave the keyboard can start on, so its top key is at most C8 (MIDI 108), like a piano's. */
const highestBaseOct = () => Math.floor((108 - keyboardKeys() + 1) / 12) - 1;
function shiftOct(d: number) { const n = clamp(baseOct + d, 1, highestBaseOct()); if (n === baseOct) return; baseOct = n; buildKeyboard(); prepareInstrument(); }
// Turning a phone sideways or resizing the window can change how many octaves fit.
narrowScreen.addEventListener('change', () => { baseOct = Math.min(baseOct, highestBaseOct()); buildKeyboard(); prepareInstrument(); });
/*
 * Reference sheet (Atlas, 2026-11-26): a panel above the keyboard for people who don't know what to play.
 * Chords: every major and minor chord; picking one plays it once and lights up its keys, root in the
 * keyboard's lowest octave. Songs: simple tunes to follow along, one note at a time; the next key to
 * press lights up, and playing it moves on to the one after. Lit keys go away when the sheet is closed.
 */
const chordsToggle = $('#chordsToggle'), chordSheet = $('#chordSheet'), chordDetail = $('#chordDetail');
const chordView = $('#chordView'), songView = $('#songView'), songStatus = $('#songStatus'), songTune = $('#songTune'), songRestart = $('#songRestart');
let referenceMode: 'chords' | 'songs' = 'chords';
let pickedChord: { root: number; kind: ChordKind } | null = null;
let pickedSong: { song: Song; keys: number[]; next: number } | null = null;
const chipButton = (text: string, label: string, data: Record<string, string>) => {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = text;
  b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', 'false'); Object.assign(b.dataset, data);
  return b;
};
for (const kind of ['major', 'minor'] as const) {
  $(kind === 'major' ? '#chordMajor' : '#chordMinor').replaceChildren(...NOTE_NAMES.map((_, root) =>
    chipButton(chordName(root, kind), chordLongName(root, kind), { root: String(root), kind })));
}
$('#songChips').replaceChildren(...SONGS.map((song) => chipButton(song.title, song.title, { song: song.id })));
/** The keyboard keys (MIDI numbers) to light up: the picked chord, or the song's next note. */
function referenceMidis(): number[] {
  if (chordSheet.hidden) return [];
  const start = 12 * (baseOct + 1);
  if (referenceMode === 'chords') return pickedChord ? chordKeyIndexes(pickedChord.root, pickedChord.kind, keyboardKeys()).map((i) => start + i) : [];
  if (!pickedSong || pickedSong.next >= pickedSong.keys.length) return [];
  return [start + pickedSong.keys[pickedSong.next]];
}
const letterFor = (index: number) => (COMP[index] ?? '').toUpperCase();
function renderChordDetail() {
  chordView.querySelectorAll<HTMLElement>('.chip').forEach((b) =>
    b.setAttribute('aria-pressed', String(!!pickedChord && +b.dataset.root! === pickedChord.root && b.dataset.kind === pickedChord.kind)));
  if (!pickedChord) { chordDetail.textContent = 'Pick a chord to light up its keys below.'; return; }
  const indexes = chordKeyIndexes(pickedChord.root, pickedChord.kind, keyboardKeys());
  const notes = indexes.map((i) => `<strong>${NOTE_NAMES[i % 12]}</strong>`).join(' · ');
  const letters = indexes.map((i) => `<kbd>${letterFor(i)}</kbd>`).join(' ');
  chordDetail.innerHTML = `${chordLongName(pickedChord.root, pickedChord.kind)}: ${notes}. Press the lit keys together, or ${letters} on your computer keyboard.`;
}
function renderSong() {
  songView.querySelectorAll<HTMLElement>('.chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.song === pickedSong?.song.id)));
  songRestart.hidden = !pickedSong;
  if (!pickedSong) { songStatus.textContent = 'Pick a song. The key to press next lights up below; play it and the next one lights up.'; songTune.replaceChildren(); return; }
  const { song, keys, next } = pickedSong;
  songStatus.textContent = next >= keys.length
    ? `You played all of ${song.title}! Start over, or pick another song.`
    : `Note ${next + 1} of ${keys.length}: press the lit key${COMP[keys[next]] ? `, or ${letterFor(keys[next])} on your computer keyboard` : ''}.`;
  let n = 0;
  songTune.replaceChildren(...song.phrases.map((phrase) => {
    const line = document.createElement('div'); line.className = 'song-line';
    for (const note of phrase.split(' ')) {
      const cell = document.createElement('span'), i = n++;
      cell.className = 'song-note' + (i < next ? ' played' : i === next ? ' current' : '');
      cell.innerHTML = `<span class="song-name">${note.replace(/\d$/, '')}</span><kbd>${letterFor(keys[i])}</kbd>`;
      line.append(cell);
    }
    return line;
  }));
}
/** Redraws the sheet and lights up the keys it points to. */
function showReferenceKeys() {
  const midis = [...referenceMidis(), ...followMidis()];
  keyEls.forEach((k, m) => k.classList.toggle('key-hint', midis.includes(m)));
  chordView.hidden = referenceMode !== 'chords'; songView.hidden = referenceMode !== 'songs';
  chordSheet.querySelectorAll<HTMLElement>('.ref-mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === referenceMode)));
  renderChordDetail(); renderSong();
}
/** Moves a song along when its next key is played, from the screen or the computer keyboard. */
function followSong(m: number) {
  if (!pickedSong || chordSheet.hidden || referenceMode !== 'songs') return;
  if (m !== 12 * (baseOct + 1) + pickedSong.keys[pickedSong.next]) return;
  pickedSong.next++;
  showReferenceKeys();
}
chordsToggle.addEventListener('click', () => {
  chordSheet.hidden = !chordSheet.hidden;
  chordsToggle.setAttribute('aria-expanded', String(!chordSheet.hidden));
  showReferenceKeys();
});
chordSheet.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const mode = target.closest<HTMLElement>('.ref-mode button');
  if (mode) { referenceMode = mode.dataset.mode as 'chords' | 'songs'; showReferenceKeys(); return; }
  const songChip = target.closest<HTMLElement>('.chip[data-song]');
  if (songChip) {
    const song = SONGS.find((s) => s.id === songChip.dataset.song)!;
    pickedSong = { song, keys: songKeyIndexes(song), next: 0 };
    showReferenceKeys(); return;
  }
  const chordChip = target.closest<HTMLElement>('.chip[data-root]'); if (!chordChip) return;
  pickedChord = { root: +chordChip.dataset.root!, kind: chordChip.dataset.kind as ChordKind };
  showReferenceKeys();
  // Play it once, so you know what you're aiming for.
  initAudio();
  const t = ctx.currentTime + .01;
  referenceMidis().forEach((m) => release(startVoice(m, t, .8, state), t + .9));
});
songRestart.addEventListener('click', () => { if (pickedSong) pickedSong.next = 0; showReferenceKeys(); });
$('#octDown').addEventListener('click', () => shiftOct(-1));
$('#octUp').addEventListener('click', () => shiftOct(1));
document.addEventListener('keydown', (e) => {
  // While a dialog is open, keys answer it instead of playing notes or the loop.
  if (document.querySelector('dialog[open]')) return;
  const tag = (e.target as HTMLElement).tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && barShortcut(e)) return;
  // Cmd/Ctrl+Z undoes and Shift+Cmd/Ctrl+Z or Ctrl+Y redoes, except in a text box, where they undo typing.
  if ((e.metaKey || e.ctrlKey) && !e.altKey && tag !== 'INPUT' && tag !== 'TEXTAREA') {
    const key = e.key.toLowerCase();
    if (key === 'z' || key === 'y') { e.preventDefault(); if (key === 'y' || e.shiftKey) redo(); else undo(); return; }
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  const key = e.key.toLowerCase();
  if (key === ' ' && homeOpen) return; // the loop's Play button is hidden on the home screen
  if (key === ' ') { if ((e.target as HTMLElement).closest && (e.target as HTMLElement).closest('button')) return; e.preventDefault(); togglePlay(); return; }
  if (e.repeat) { if (COMP.includes(key)) e.preventDefault(); return; }
  if (key === '-' || key === '_') return shiftOct(-1);
  if (key === '=' || key === '+') return shiftOct(1);
  const i = COMP.indexOf(key);
  if (i >= 0) { e.preventDefault(); const m = 12 * (baseOct + 1) + i; keyHeld.set(key, m); noteOn(m, 'kbd'); }
});
document.addEventListener('keyup', (e) => {
  const key = e.key.toLowerCase(); if (!keyHeld.has(key)) return;
  noteOff(keyHeld.get(key)!); keyHeld.delete(key);
});
window.addEventListener('blur', () => { if (!ctx) return; [...held.keys()].forEach(noteOff); keyHeld.clear(); pointers.clear(); });
buildKeyboard();
keyboardReady = true;
if (onPlayTab()) updateFollow();

/* ---------- render loop ---------- */
function tick() {
  if (++frame % 60 === 0) readCss();
  if (ctx && playing) {
    let s: number | null = null;
    while (uiQueue.length && uiQueue[0].t <= ctx.currentTime) s = uiQueue.shift()!.s;
    if (s !== null) setPlayhead(s);
  }
  if (ctx && scorePlayer) tickScore();
  renderTakeProgress();
  renderAdvancedSummary();
  drawScope();
  requestAnimationFrame(tick);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { readCss(); drawAdsr(); });
new MutationObserver(() => { readCss(); drawAdsr(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
window.addEventListener('resize', drawAdsr);
drawAdsr();
requestAnimationFrame(tick);
