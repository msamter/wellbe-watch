/* ============================================================================
 * Soothing Sanctuary — Self-Contained Peaceful Instrumental Engine
 * Original 16-bar pastoral composition in D Major (66 BPM) featuring:
 * - Warm Felt Grand Piano (detuned chorus harmonics + hammer filter + stereo spread)
 * - Fingerpicked Acoustic Harp / Nylon Guitar rolling arpeggios
 * - Lush Chamber Strings & Cello crossfading chord bed
 * - Airy Morning Flute phrases in Section B
 * - Stereo algorithmic hall convolution reverb & warm mastering bus
 * 100% self-contained in-app with zero external links or network calls.
 * ==========================================================================*/

import {
  disconnectNodes,
  getAudioContext,
  getSharedAudioContext,
  getWarmHallImpulse,
} from './audioContext';

interface SanctuaryBar {
  pad: number[];       // Cello / viola / violin sustained chord tones (Hz)
  arp: number[];       // Rolling acoustic harp/guitar arpeggio notes (Hz)
  melody: { beat: number; freq: number; dur: number; vel: number }[];
  flute?: { beat: number; freq: number; dur: number; vel: number }[];
}

// D Major / G Major pastoral pitch table (Hz)
const N = {
  E2: 82.41, Fs2: 92.5, G2: 98.0, A2: 110.0, B2: 123.47, Cs3: 138.59,
  D3: 146.83, E3: 164.81, Fs3: 185.0, G3: 196.0, A3: 220.0, B3: 246.94,
  Cs4: 277.18, D4: 293.66, E4: 329.63, Fs4: 369.99, G4: 392.0, A4: 440.0, B4: 493.88,
  Cs5: 554.37, D5: 587.33, E5: 659.25, Fs5: 739.99, G5: 783.99, A5: 880.0,
} as const;

// 16-bar seamless pastoral relaxation composition (Section A: Morning Light, Section B: Warm Horizon)
const PASTORAL_SCORE: SanctuaryBar[] = [
  // Bar 1: Dmaj9
  {
    pad: [N.D3 / 2, N.A2, N.Fs3, N.E4],
    arp: [N.D3, N.A3, N.D4, N.E4, N.Fs4, N.E4, N.D4, N.A3],
    melody: [
      { beat: 0, freq: N.Fs5, dur: 2.2, vel: 0.72 },
      { beat: 2, freq: N.E5, dur: 1.1, vel: 0.62 },
      { beat: 3, freq: N.D5, dur: 1.3, vel: 0.58 },
    ],
  },
  // Bar 2: Aadd9/C#
  {
    pad: [N.Cs3 / 2, N.A2, N.E3, N.B3],
    arp: [N.Cs3, N.A3, N.E4, N.B3, N.Cs4, N.E4, N.A3, N.E3],
    melody: [
      { beat: 0, freq: N.E5, dur: 2.6, vel: 0.68 },
      { beat: 2.5, freq: N.Cs5, dur: 1.0, vel: 0.52 },
      { beat: 3.5, freq: N.D5, dur: 0.9, vel: 0.55 },
    ],
  },
  // Bar 3: Bm9
  {
    pad: [N.B2 / 2, N.Fs2, N.D3, N.A3],
    arp: [N.B2, N.Fs3, N.B3, N.Cs4, N.D4, N.Cs4, N.B3, N.Fs3],
    melody: [
      { beat: 0, freq: N.D5, dur: 2.4, vel: 0.66 },
      { beat: 2, freq: N.A4, dur: 1.2, vel: 0.54 },
      { beat: 3, freq: N.B4, dur: 1.4, vel: 0.6 },
    ],
  },
  // Bar 4: Gmaj9
  {
    pad: [N.G2 / 2, N.D3, N.B3, N.A4],
    arp: [N.G2, N.D3, N.G3, N.A3, N.B3, N.D4, N.B3, N.G3],
    melody: [
      { beat: 0, freq: N.A4, dur: 3.2, vel: 0.62 },
      { beat: 3, freq: N.B4, dur: 1.1, vel: 0.5 },
    ],
  },
  // Bar 5: Dmaj9/F#
  {
    pad: [N.Fs2, N.D3, N.A3, N.E4],
    arp: [N.Fs3, N.A3, N.D4, N.E4, N.Fs4, N.D4, N.A3, N.Fs3],
    melody: [
      { beat: 0, freq: N.Fs5, dur: 1.8, vel: 0.7 },
      { beat: 1.5, freq: N.G5, dur: 0.9, vel: 0.64 },
      { beat: 2.5, freq: N.Fs5, dur: 1.6, vel: 0.62 },
    ],
  },
  // Bar 6: Gmaj7
  {
    pad: [N.G2, N.D3, N.B3, N.Fs4],
    arp: [N.G2, N.D3, N.G3, N.B3, N.D4, N.Fs4, N.D4, N.B3],
    melody: [
      { beat: 0, freq: N.D5, dur: 2.2, vel: 0.65 },
      { beat: 2, freq: N.B4, dur: 1.8, vel: 0.56 },
    ],
  },
  // Bar 7: Em9
  {
    pad: [N.E2, N.B2, N.G3, N.Fs4],
    arp: [N.E3, N.B3, N.E4, N.Fs4, N.G4, N.Fs4, N.E4, N.B3],
    melody: [
      { beat: 0, freq: N.E5, dur: 2.0, vel: 0.64 },
      { beat: 2, freq: N.D5, dur: 1.1, vel: 0.58 },
      { beat: 3, freq: N.Cs5, dur: 1.2, vel: 0.54 },
    ],
  },
  // Bar 8: A7sus4 -> A9 (gentle breath cadence)
  {
    pad: [N.A2, N.E3, N.A3, N.D4],
    arp: [N.A2, N.E3, N.A3, N.B3, N.D4, N.Cs4, N.A3, N.E3],
    melody: [
      { beat: 0, freq: N.D5, dur: 1.9, vel: 0.6 },
      { beat: 2, freq: N.Cs5, dur: 2.2, vel: 0.55 },
    ],
  },
  // --- Section B: Warm Horizon (with airy morning flute counter-melody) ---
  // Bar 9: Gmaj9
  {
    pad: [N.G2, N.D3, N.B3, N.A4],
    arp: [N.G2, N.D3, N.A3, N.B3, N.D4, N.A3, N.B3, N.D3],
    melody: [
      { beat: 0, freq: N.B4, dur: 1.5, vel: 0.6 },
      { beat: 1.5, freq: N.D5, dur: 1.5, vel: 0.65 },
      { beat: 3, freq: N.Fs5, dur: 1.4, vel: 0.68 },
    ],
    flute: [
      { beat: 0.5, freq: N.A5, dur: 3.1, vel: 0.45 },
    ],
  },
  // Bar 10: Dadd9/F#
  {
    pad: [N.Fs2, N.D3, N.A3, N.E4],
    arp: [N.Fs3, N.D4, N.E4, N.Fs4, N.A4, N.Fs4, N.E4, N.D4],
    melody: [
      { beat: 0, freq: N.A5, dur: 2.4, vel: 0.72 },
      { beat: 2.5, freq: N.Fs5, dur: 1.6, vel: 0.62 },
    ],
    flute: [
      { beat: 0, freq: N.Fs5, dur: 2.0, vel: 0.42 },
      { beat: 2, freq: N.E5, dur: 1.9, vel: 0.38 },
    ],
  },
  // Bar 11: Em9
  {
    pad: [N.E2, N.B2, N.G3, N.D4],
    arp: [N.E3, N.B3, N.D4, N.Fs4, N.G4, N.Fs4, N.D4, N.B3],
    melody: [
      { beat: 0, freq: N.G5, dur: 1.8, vel: 0.66 },
      { beat: 2, freq: N.Fs5, dur: 1.1, vel: 0.6 },
      { beat: 3, freq: N.E5, dur: 1.3, vel: 0.56 },
    ],
    flute: [
      { beat: 0.5, freq: N.D5, dur: 2.8, vel: 0.4 },
    ],
  },
  // Bar 12: Dmaj9
  {
    pad: [N.D3 / 2, N.A2, N.Fs3, N.E4],
    arp: [N.D3, N.A3, N.D4, N.E4, N.Fs4, N.E4, N.D4, N.A3],
    melody: [
      { beat: 0, freq: N.Fs5, dur: 3.2, vel: 0.66 },
      { beat: 3, freq: N.E5, dur: 1.1, vel: 0.52 },
    ],
  },
  // Bar 13: Bm9
  {
    pad: [N.B2 / 2, N.Fs2, N.D3, N.A3],
    arp: [N.B2, N.Fs3, N.A3, N.Cs4, N.D4, N.A3, N.Fs3, N.D3],
    melody: [
      { beat: 0, freq: N.D5, dur: 2.0, vel: 0.64 },
      { beat: 2, freq: N.Cs5, dur: 1.1, vel: 0.58 },
      { beat: 3, freq: N.B4, dur: 1.2, vel: 0.55 },
    ],
    flute: [
      { beat: 0, freq: N.Fs5, dur: 3.4, vel: 0.42 },
    ],
  },
  // Bar 14: F#m7
  {
    pad: [N.Fs2, N.Cs3, N.A3, N.E4],
    arp: [N.Fs3, N.Cs4, N.E4, N.A4, N.E4, N.Cs4, N.A3, N.Fs3],
    melody: [
      { beat: 0, freq: N.A4, dur: 2.2, vel: 0.6 },
      { beat: 2, freq: N.Cs5, dur: 1.9, vel: 0.58 },
    ],
    flute: [
      { beat: 0.5, freq: N.E5, dur: 3.0, vel: 0.38 },
    ],
  },
  // Bar 15: Gmaj9
  {
    pad: [N.G2, N.D3, N.B3, N.A4],
    arp: [N.G2, N.D3, N.G3, N.A3, N.B3, N.D4, N.B3, N.G3],
    melody: [
      { beat: 0, freq: N.B4, dur: 1.5, vel: 0.6 },
      { beat: 1.5, freq: N.D5, dur: 1.5, vel: 0.62 },
      { beat: 3, freq: N.E5, dur: 1.2, vel: 0.58 },
    ],
  },
  // Bar 16: A6sus4 -> gentle resolve back into Bar 1 Dmaj9
  {
    pad: [N.A2, N.E3, N.A3, N.Cs4],
    arp: [N.A2, N.E3, N.A3, N.B3, N.Cs4, N.E4, N.Cs4, N.A3],
    melody: [
      { beat: 0, freq: N.E5, dur: 2.2, vel: 0.58 },
      { beat: 2.5, freq: N.D5, dur: 1.8, vel: 0.5 },
    ],
  },
];

interface SanctuaryEngine {
  masterGain: GainNode;
  compressor: DynamicsCompressorNode;
  warmthShelf: BiquadFilterNode;
  dryBus: GainNode;
  reverbSend: GainNode;
  convolver: ConvolverNode;
  wetFilter: BiquadFilterNode;
  lfoOsc: OscillatorNode;
  lfoGain: GainNode;
  padFilter: BiquadFilterNode;
  padVoices: { oscA: OscillatorNode; oscB: OscillatorNode; gain: GainNode }[];
  timerId: number;
  stopped: boolean;
}

let sanctuaryEngine: SanctuaryEngine | null = null;
let sanctuaryTargetVolume = 0.68;
let sanctuaryDucked = false;

function scheduleFeltPianoNote(
  ctx: AudioContext,
  dryDest: AudioNode,
  wetDest: AudioNode,
  freq: number,
  startTime: number,
  durSec: number,
  velocity: number
): void {
  const noteFilter = ctx.createBiquadFilter();
  noteFilter.type = 'lowpass';
  const peakCutoff = Math.min(3400, Math.max(950, freq * 4.2 * velocity));
  noteFilter.frequency.setValueAtTime(peakCutoff, startTime);
  noteFilter.frequency.exponentialRampToValueAtTime(
    Math.max(380, freq * 1.45),
    startTime + Math.min(2.6, durSec)
  );
  noteFilter.Q.setValueAtTime(0.6, startTime);

  const env = ctx.createGain();
  const peakGain = 0.15 * velocity;
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(peakGain, startTime + 0.022);
  env.gain.exponentialRampToValueAtTime(peakGain * 0.42, startTime + 0.55);
  env.gain.exponentialRampToValueAtTime(0.0002, startTime + durSec + 1.4);

  const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (panner) {
    // Gentle grand piano stereo spread: lower notes slightly left, upper notes slightly right
    const pan = Math.max(-0.42, Math.min(0.42, ((freq - 360) / 520) * 0.35));
    panner.pan.setValueAtTime(pan, startTime);
    noteFilter.connect(env);
    env.connect(panner);
    panner.connect(dryDest);
    panner.connect(wetDest);
  } else {
    noteFilter.connect(env);
    env.connect(dryDest);
    env.connect(wetDest);
  }

  // Detuned fundamental pair + warm 2nd harmonic + delicate 3rd harmonic overtone
  const partials: { mult: number; detune: number; amp: number; type: OscillatorType }[] = [
    { mult: 1, detune: -1.8, amp: 0.62, type: 'triangle' },
    { mult: 1, detune: 1.8, amp: 0.58, type: 'sine' },
    { mult: 2, detune: 0.6, amp: 0.22, type: 'sine' },
    { mult: 3, detune: -0.5, amp: 0.06, type: 'sine' },
  ];

  const stopTime = startTime + durSec + 1.5;
  const noteNodes: (AudioNode | null)[] = [noteFilter, env, panner];
  let lastOsc: OscillatorNode | null = null;
  for (const p of partials) {
    const osc = ctx.createOscillator();
    const pg = ctx.createGain();
    osc.type = p.type;
    osc.frequency.setValueAtTime(freq * p.mult, startTime);
    osc.detune.setValueAtTime(p.detune, startTime);
    pg.gain.setValueAtTime(p.amp, startTime);
    osc.connect(pg);
    pg.connect(noteFilter);
    noteNodes.push(osc, pg);
    lastOsc = osc;
    osc.start(startTime);
    osc.stop(stopTime);
  }
  if (lastOsc) {
    lastOsc.onended = () => disconnectNodes(noteNodes);
  }
}

function scheduleHarpPluck(
  ctx: AudioContext,
  dryDest: AudioNode,
  wetDest: AudioNode,
  freq: number,
  startTime: number,
  velocity: number,
  panPos: number
): void {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.min(2200, freq * 4.5), startTime);
  filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.25), startTime + 1.5);

  const env = ctx.createGain();
  const peak = 0.062 * velocity;
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(peak, startTime + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0002, startTime + 2.15);

  const osc1 = ctx.createOscillator();
  osc1.type = 'triangle';
  osc1.frequency.setValueAtTime(freq, startTime);

  const osc2 = ctx.createOscillator();
  const g2 = ctx.createGain();
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(freq * 2, startTime);
  g2.gain.setValueAtTime(0.18, startTime);

  osc1.connect(filter);
  osc2.connect(g2);
  g2.connect(filter);
  filter.connect(env);

  const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (panner) {
    panner.pan.setValueAtTime(panPos, startTime);
    env.connect(panner);
    panner.connect(dryDest);
    panner.connect(wetDest);
  } else {
    env.connect(dryDest);
    env.connect(wetDest);
  }

  osc1.onended = () => disconnectNodes([osc1, osc2, g2, filter, env, panner]);
  osc1.start(startTime);
  osc2.start(startTime);
  osc1.stop(startTime + 2.25);
  osc2.stop(startTime + 2.25);
}

function scheduleMorningFluteNote(
  ctx: AudioContext,
  dryDest: AudioNode,
  wetDest: AudioNode,
  freq: number,
  startTime: number,
  durSec: number,
  velocity: number
): void {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  // Subtle delayed vibrato (4.6Hz) for organic human breath phrasing
  const vib = ctx.createOscillator();
  const vibGain = ctx.createGain();
  vib.type = 'sine';
  vib.frequency.setValueAtTime(4.6, startTime);
  vibGain.gain.setValueAtTime(0.01, startTime);
  vibGain.gain.linearRampToValueAtTime(freq * 0.0045, startTime + 0.65);
  vib.connect(vibGain);
  vibGain.connect(osc.frequency);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1600, startTime);

  const env = ctx.createGain();
  const peak = 0.055 * velocity;
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(peak, startTime + Math.min(0.55, durSec * 0.35));
  env.gain.setValueAtTime(peak * 0.88, startTime + durSec * 0.72);
  env.gain.exponentialRampToValueAtTime(0.0002, startTime + durSec + 0.65);

  osc.connect(filter);
  filter.connect(env);

  const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (panner) {
    panner.pan.setValueAtTime(-0.18, startTime);
    env.connect(panner);
    panner.connect(dryDest);
    panner.connect(wetDest);
  } else {
    env.connect(dryDest);
    env.connect(wetDest);
  }

  osc.onended = () => disconnectNodes([osc, vib, vibGain, filter, env, panner]);
  osc.start(startTime);
  vib.start(startTime);
  osc.stop(startTime + durSec + 0.75);
  vib.stop(startTime + durSec + 0.75);
}

export function startSanctuaryAudio(volume: number): void {
  const preserveDuck = sanctuaryDucked;
  stopSanctuaryAudio();
  sanctuaryDucked = preserveDuck;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const clampedVol = Math.max(0, Math.min(1, volume));
    sanctuaryTargetVolume = clampedVol;
    const duckFactor = sanctuaryDucked ? 0.44 : 1.0;

    // Warm mastering chain: dry + stereo convolution hall reverb -> gentle low-shelf -> compressor -> masterGain
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(clampedVol * 0.42 * duckFactor, now + 1.4);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, now);
    compressor.knee.setValueAtTime(24, now);
    compressor.ratio.setValueAtTime(3, now);
    compressor.attack.setValueAtTime(0.02, now);
    compressor.release.setValueAtTime(0.35, now);

    const warmthShelf = ctx.createBiquadFilter();
    warmthShelf.type = 'lowshelf';
    warmthShelf.frequency.setValueAtTime(240, now);
    warmthShelf.gain.setValueAtTime(2.5, now);

    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.68, now);

    const reverbSend = ctx.createGain();
    reverbSend.gain.setValueAtTime(0.56, now);

    const convolver = ctx.createConvolver();
    convolver.buffer = getWarmHallImpulse(ctx);

    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.setValueAtTime(1950, now);

    dryBus.connect(warmthShelf);
    reverbSend.connect(convolver);
    convolver.connect(wetFilter);
    wetFilter.connect(warmthShelf);
    warmthShelf.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Lush breathing chamber strings & cello chord bed (4 voices, detuned pairs, slow breathing filter LFO)
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(540, now);
    padFilter.Q.setValueAtTime(0.65, now);
    padFilter.connect(dryBus);
    padFilter.connect(reverbSend);

    const lfoOsc = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfoOsc.type = 'sine';
    lfoOsc.frequency.setValueAtTime(0.075, now); // ~13.3s slow serene swell
    lfoGain.gain.setValueAtTime(150, now);
    lfoOsc.connect(lfoGain);
    lfoGain.connect(padFilter.frequency);
    lfoOsc.start(now);

    const firstPad = PASTORAL_SCORE[0].pad;
    const padVoices = firstPad.map((freq, i) => {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const gain = ctx.createGain();
      oscA.type = i === 0 ? 'sine' : 'triangle';
      oscB.type = 'sine';
      oscA.frequency.setValueAtTime(freq, now);
      oscB.frequency.setValueAtTime(freq, now);
      oscA.detune.setValueAtTime(-4.5, now);
      oscB.detune.setValueAtTime(4.5, now);
      gain.gain.setValueAtTime(i === 0 ? 0.14 : 0.052, now);
      oscA.connect(gain);
      oscB.connect(gain);
      gain.connect(padFilter);
      oscA.start(now);
      oscB.start(now);
      return { oscA, oscB, gain };
    });

    // 66 BPM -> 0.909s per beat, 3.636s per 4-beat bar (~58s seamless 16-bar loop)
    const beatSec = 60 / 66;
    const barSec = beatSec * 4;
    let barIdx = 0;
    let nextBarTime = now + 0.06;

    const engine: SanctuaryEngine = {
      masterGain,
      compressor,
      warmthShelf,
      dryBus,
      reverbSend,
      convolver,
      wetFilter,
      lfoOsc,
      lfoGain,
      padFilter,
      padVoices,
      timerId: 0,
      stopped: false,
    };

    const scheduleBarAt = (barStart: number) => {
      if (engine.stopped) return;
      try {
        const bar = PASTORAL_SCORE[barIdx % PASTORAL_SCORE.length];
        barIdx += 1;

        // Smoothly glide chamber strings/cello to the new bar's harmony
        bar.pad.forEach((freq, i) => {
          const voice = engine.padVoices[i];
          if (!voice) return;
          voice.oscA.frequency.setTargetAtTime(freq, barStart, 0.42);
          voice.oscB.frequency.setTargetAtTime(freq, barStart, 0.42);
        });

        // Schedule flowing 8th-note acoustic harp / guitar arpeggio with subtle human rubato
        bar.arp.forEach((freq, stepIdx) => {
          const rubato = (Math.random() - 0.5) * 0.022;
          const t = Math.max(barStart, barStart + stepIdx * (beatSec * 0.5) + rubato);
          const accent = stepIdx === 0 ? 0.95 : stepIdx % 2 === 0 ? 0.72 : 0.56;
          const panPos = stepIdx % 2 === 0 ? -0.22 : 0.22;
          scheduleHarpPluck(ctx, dryBus, reverbSend, freq, t, accent, panPos);
        });

        // Schedule singing right-hand felt grand piano melody
        for (const note of bar.melody) {
          const rubato = (Math.random() - 0.5) * 0.026;
          const t = Math.max(barStart, barStart + note.beat * beatSec + rubato);
          scheduleFeltPianoNote(
            ctx,
            dryBus,
            reverbSend,
            note.freq,
            t,
            note.dur * beatSec,
            note.vel
          );
        }

        // Schedule delicate morning flute phrases on Section B bars
        if (bar.flute) {
          for (const fNote of bar.flute) {
            const t = barStart + fNote.beat * beatSec;
            scheduleMorningFluteNote(
              ctx,
              dryBus,
              reverbSend,
              fNote.freq,
              t,
              fNote.dur * beatSec,
              fNote.vel
            );
          }
        }
      } catch {
        // Silent fallback
      }
    };

    // Drift-free Web Audio lookahead clock (avoids setInterval drift and background-tab note bursts)
    const pumpLookahead = () => {
      if (engine.stopped) return;
      const curTime = ctx.currentTime;
      if (nextBarTime < curTime - barSec) {
        nextBarTime = curTime + 0.06;
      }
      while (nextBarTime < curTime + 0.45) {
        scheduleBarAt(nextBarTime);
        nextBarTime += barSec;
      }
    };

    pumpLookahead();
    engine.timerId = window.setInterval(pumpLookahead, 250);
    sanctuaryEngine = engine;
  } catch {
    // Graceful silent fallback
  }
}

function applySanctuaryGain(): void {
  const ctx = getSharedAudioContext();
  if (!sanctuaryEngine || !ctx) return;
  try {
    const factor = sanctuaryDucked ? 0.44 : 1.0;
    sanctuaryEngine.masterGain.gain.setTargetAtTime(
      sanctuaryTargetVolume * 0.42 * factor,
      ctx.currentTime,
      0.16
    );
  } catch {
    // ignore
  }
}

export function duckSanctuaryAudio(ducked: boolean): void {
  if (sanctuaryDucked === ducked) return;
  sanctuaryDucked = ducked;
  applySanctuaryGain();
}

export function setSanctuaryVolume(volume: number): void {
  sanctuaryTargetVolume = Math.max(0, Math.min(1, volume));
  applySanctuaryGain();
}

export function stopSanctuaryAudio(): void {
  sanctuaryDucked = false;
  if (!sanctuaryEngine) return;
  const engine = sanctuaryEngine;
  engine.stopped = true;
  sanctuaryEngine = null;
  try {
    window.clearInterval(engine.timerId);
    const ctx = getSharedAudioContext();
    if (ctx) {
      const now = ctx.currentTime;
      engine.masterGain.gain.cancelScheduledValues(now);
      engine.masterGain.gain.setTargetAtTime(0.0001, now, 0.1);
    }
    window.setTimeout(() => {
      try {
        engine.lfoOsc.stop();
      } catch {
        // ignore
      }
      engine.padVoices.forEach(({ oscA, oscB, gain }) => {
        try {
          oscA.stop();
        } catch {
          // ignore
        }
        try {
          oscB.stop();
        } catch {
          // ignore
        }
        disconnectNodes([oscA, oscB, gain]);
      });
      disconnectNodes([
        engine.lfoOsc,
        engine.lfoGain,
        engine.padFilter,
        engine.dryBus,
        engine.reverbSend,
        engine.convolver,
        engine.wetFilter,
        engine.warmthShelf,
        engine.compressor,
        engine.masterGain,
      ]);
    }, 340);
  } catch {
    // ignore
  }
}
