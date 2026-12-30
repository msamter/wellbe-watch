// Tactile Wear OS vibration cues and synthesized Web Audio sound effects

import { disconnectNodes, getAudioContext } from './audioContext';

export function triggerDeviceHaptics(enabled: boolean, pattern: number | number[] = 12): void {
  if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore restricted/sandboxed vibrate failures
  }
}

export function playCrownClick(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.018);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => disconnectNodes([osc, gain]);
    osc.start(now);
    osc.stop(now + 0.024);
  } catch {
    // Graceful silent fallback
  }
}

export function playTapTick(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(510, now + 0.028);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => disconnectNodes([osc, gain]);
    osc.start(now);
    osc.stop(now + 0.035);
  } catch {
    // Silent fallback
  }
}

export function playConfirmChime(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.001, now + i * 0.08);
      gain.gain.linearRampToValueAtTime(0.06, now + i * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => disconnectNodes([osc, gain]);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.26);
    });
  } catch {
    // Silent fallback
  }
}

export function playBreathCue(
  enabled: boolean,
  phase: 'inhale' | 'inhale2' | 'hold' | 'exhale' | 'step'
): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    const startFreq =
      phase === 'inhale'
        ? 261.63
        : phase === 'inhale2'
          ? 329.63
          : phase === 'hold'
            ? 293.66
            : phase === 'exhale'
              ? 246.94
              : 293.66;
    const endFreq =
      phase === 'inhale'
        ? 329.63
        : phase === 'inhale2'
          ? 349.23
          : phase === 'hold'
            ? 293.66
            : phase === 'exhale'
              ? 196.0
              : 261.63;

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.55);

    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(0.032, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.72);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => disconnectNodes([osc, gain]);
    osc.start(now);
    osc.stop(now + 0.75);
  } catch {
    // Silent fallback
  }
}

export function playPanicAnchorBell(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Soft warm low-register harmonic pad swell (C3 + G3) with velvety attack
    [196.0, 293.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0005, now);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.032 : 0.016, now + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 1.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => disconnectNodes([osc, gain]);
      osc.start(now);
      osc.stop(now + 1.95);
    });
  } catch {
    // Silent fallback
  }
}
