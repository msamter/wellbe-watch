// Shared Web Audio API context, cleanup helpers, and warm hall reverb impulse cache

let sharedAudioCtx: AudioContext | null = null;
let cachedReverbBuffer: AudioBuffer | null = null;

export function getSharedAudioContext(): AudioContext | null {
  return sharedAudioCtx;
}

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function disconnectNodes(nodes: (AudioNode | null | undefined)[]): void {
  for (const node of nodes) {
    if (!node) continue;
    try {
      node.disconnect();
    } catch {
      // ignore already-disconnected nodes
    }
  }
}

export function getWarmHallImpulse(ctx: AudioContext): AudioBuffer {
  if (cachedReverbBuffer && cachedReverbBuffer.sampleRate === ctx.sampleRate) {
    return cachedReverbBuffer;
  }
  const durationSec = 4.2;
  const length = Math.floor(ctx.sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lpState = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Smooth exponential decay with gentle early swell for sunlit hall warmth
      const attack = Math.min(1, i / (ctx.sampleRate * 0.035));
      const decay = Math.pow(1 - t, 2.75);
      const white = Math.random() * 2 - 1;
      // One-pole low-pass damping so tail is velvety dark, never harsh
      lpState = lpState * 0.84 + white * 0.16;
      data[i] = lpState * attack * decay * 0.85;
    }
  }
  cachedReverbBuffer = impulse;
  return impulse;
}
