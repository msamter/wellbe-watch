/* ============================================================================
 * Calm, Relaxed & Compassionate Self-Guided Voice Engine
 * Uses server-side Gemini 3.8 Flash TTS (/api/tts/panic-anchor) played at native
 * 1.0x rate through a warm, de-essed Sanctuary Voice Bus (zero time-stretch
 * distortion), with a natural sentence-paced device fallback.
 * ==========================================================================*/

import {
  getAudioContext,
  getSharedAudioContext,
  getWarmHallImpulse,
} from './audioContext';
import { playPanicAnchorBell } from './hapticSfx';
import { duckSanctuaryAudio } from './sanctuarySynth';

export type AnchorVoicePreset = 'tender' | 'warm' | 'grounded';

let activeSpeechSessionId = 0;
let pendingPhraseTimer: number | null = null;
let speechKeepAliveTimer: number | null = null;
let activeAudioEl: HTMLAudioElement | null = null;
let activeVoiceSource: AudioBufferSourceNode | null = null;
let activeVoiceGain: GainNode | null = null;
let activeFetchController: AbortController | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let currentVoicePreset: AnchorVoicePreset = 'tender';

// Short backoff window when server TTS is unavailable (never permanently locks out recovery)
let serverTtsBackoffUntil = 0;
let serverTtsNotice: string | null = null;

// Bounded client-side caches of base64 WAV audio, decoded AudioBuffers, and in-flight fetches
const MAX_CLIENT_VOICE_CACHE = 24;
const clientVoiceBase64Cache = new Map<string, string>();
const clientVoiceBufferCache = new Map<string, AudioBuffer>();
const clientVoiceInFlight = new Map<string, Promise<string>>();

function setBoundedMap<T>(map: Map<string, T>, key: string, value: T, maxSize: number): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, value);
}

// Locked on-device voice per preset for voice consistency across grounding cues
let cachedVoices: SpeechSynthesisVoice[] = [];
const lockedDeviceVoiceByPreset: Partial<Record<AnchorVoicePreset, string>> = {};

export function setAnchorVoicePreset(preset: AnchorVoicePreset): void {
  currentVoicePreset = preset;
}

function refreshVoiceCache(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    const list = window.speechSynthesis.getVoices();
    if (list.length > 0) {
      cachedVoices = list;
    }
  } catch {
    // ignore
  }
  return cachedVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoiceCache();
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoiceCache);
  } catch {
    // Safari fallback
  }
}

function waitForVoices(timeoutMs = 350): Promise<SpeechSynthesisVoice[]> {
  const existing = refreshVoiceCache();
  if (existing.length > 0 || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    let settled = false;
    let timerId: number | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      try {
        window.speechSynthesis.removeEventListener?.('voiceschanged', onChanged);
      } catch {
        // ignore
      }
      resolve(refreshVoiceCache());
    };
    const onChanged = () => finish();
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', onChanged);
    } catch {
      // ignore
    }
    timerId = window.setTimeout(finish, timeoutMs);
  });
}

function selectLockedCalmVoice(
  voices: SpeechSynthesisVoice[],
  preset: AnchorVoicePreset
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  const existingURI = lockedDeviceVoiceByPreset[preset];
  if (existingURI) {
    const matched = voices.find((v) => v.voiceURI === existingURI);
    if (matched) return matched;
  }

  // Strictly reject novelty, robotic, and harsh synthetic voices (including Apple Flo/Shelley)
  const noveltyReject =
    /(fred|zarvox|bells|albert|bad news|bahh|boing|bubbles|cellos|trinoids|whisper|espeak|festival|compact|ralph|junior|kathy|deranged|hysterical|organ|pipe|superstar|wobble|good news|eddy|reed|grandpa|grandma|rocko|sandy|jacques|shelley|flo)/i;
  const roboticPenalty =
    /(microsoft zira|microsoft david|microsoft mark|microsoft george|microsoft hazel|google us english$|google uk english female|google uk english male)/i;

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1000;

  for (const v of voices) {
    if (!/^en/i.test(v.lang)) continue;
    let score = 0;
    const name = v.name || '';

    if (noveltyReject.test(name)) score -= 900;
    if (roboticPenalty.test(name)) score -= 110;

    // Heavily prioritize genuine neural / Siri / studio / enhanced human-grade voices
    if (/(natural|neural|wavenet|studio|premium|enhanced|siri)/i.test(name)) score += 220;
    if (/online/i.test(name)) score += 85;

    if (preset === 'grounded') {
      if (/(andrew|brian|guy|daniel|oliver|ryan|christopher|arthur|jamie|aaron|evan)/i.test(name)) {
        score += 95;
      }
      if (/male/i.test(name) && !/female/i.test(name)) score += 20;
    } else if (preset === 'warm') {
      if (/(jenny|emma|serena|moira|tessa|karen|allison|cora|sonia|samantha)/i.test(name)) {
        score += 85;
      }
      if (/female/i.test(name)) score += 16;
    } else {
      // 'tender' default: softest, gentlest natural voices
      if (/(ava|aria|zoe|libby|emma|serena|moira|samantha|michelle|sonia|jenny)/i.test(name)) {
        score += 85;
      }
      if (/female/i.test(name)) score += 16;
    }

    if (/en-GB|en-IE|en-AU/i.test(v.lang)) score += 14;
    else if (/en-US/i.test(v.lang)) score += 12;

    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }

  const chosen = best || voices.find((v) => /^en/i.test(v.lang)) || voices[0] || null;
  if (chosen) {
    lockedDeviceVoiceByPreset[preset] = chosen.voiceURI;
  }
  return chosen;
}

function splitIntoNaturalSentences(text: string): string[] {
  // Split ONLY on sentence boundaries so commas keep natural human phrasing & intonation
  const raw = text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return raw.length > 0 ? raw : [text];
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function primeVoiceAudio(): void {
  getAudioContext();
  refreshVoiceCache();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.resume();
    } catch {
      // ignore
    }
  }
}

async function fetchCalmAnchorBase64(
  text: string,
  preset: AnchorVoicePreset,
  signal?: AbortSignal
): Promise<string> {
  const trimmed = text.trim();
  const cacheKey = `${preset}:${trimmed}`;
  const cached = clientVoiceBase64Cache.get(cacheKey);
  if (cached) return cached;

  if (Date.now() < serverTtsBackoffUntil) {
    throw new Error(serverTtsNotice || 'Studio voice offline');
  }

  const existing = clientVoiceInFlight.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    const res = await fetch('/api/tts/panic-anchor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: trimmed, preset }),
      signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      audioBase64?: string;
      mimeType?: string;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.audioBase64) {
      if (
        res.status === 503 ||
        res.status === 404 ||
        res.status === 403 ||
        res.status === 401 ||
        data.code === 'MISSING_API_KEY'
      ) {
        serverTtsBackoffUntil = Date.now() + 30_000;
        serverTtsNotice = 'Using calm device voice';
      } else {
        serverTtsBackoffUntil = Date.now() + 12_000;
        serverTtsNotice = 'Studio voice busy · using device voice';
      }
      throw new Error(data.error || `Voice guidance unavailable (${res.status}).`);
    }
    serverTtsBackoffUntil = 0;
    serverTtsNotice = null;
    setBoundedMap(clientVoiceBase64Cache, cacheKey, data.audioBase64, MAX_CLIENT_VOICE_CACHE);
    return data.audioBase64;
  })().finally(() => {
    clientVoiceInFlight.delete(cacheKey);
  });

  clientVoiceInFlight.set(cacheKey, promise);
  return promise;
}

async function playStudioWavBuffer(
  cacheKey: string,
  audioBase64: string,
  sessionId: number
): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }
  if (ctx.state !== 'running') return false;

  let decoded = clientVoiceBufferCache.get(cacheKey);
  if (!decoded) {
    const rawBuf = base64ToArrayBuffer(audioBase64);
    decoded = await ctx.decodeAudioData(rawBuf.slice(0));
    setBoundedMap(clientVoiceBufferCache, cacheKey, decoded, MAX_CLIENT_VOICE_CACHE);
  }
  if (sessionId !== activeSpeechSessionId) return true;

  const now = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = decoded;
  // Strictly 1.0x native rate so there is ZERO metallic time-stretching distortion
  source.playbackRate.setValueAtTime(1.0, now);

  // Warm, intimate Sanctuary Voice Bus: chest warmth + gentle de-esser + silky air + subtle room halo
  const chestWarmth = ctx.createBiquadFilter();
  chestWarmth.type = 'lowshelf';
  chestWarmth.frequency.setValueAtTime(185, now);
  chestWarmth.gain.setValueAtTime(1.8, now);

  const softDeEsser = ctx.createBiquadFilter();
  softDeEsser.type = 'peaking';
  softDeEsser.frequency.setValueAtTime(3400, now);
  softDeEsser.Q.setValueAtTime(1.1, now);
  softDeEsser.gain.setValueAtTime(-2.0, now);

  const silkAir = ctx.createBiquadFilter();
  silkAir.type = 'highshelf';
  silkAir.frequency.setValueAtTime(8000, now);
  silkAir.gain.setValueAtTime(-2.8, now);

  const voiceGain = ctx.createGain();
  voiceGain.gain.setValueAtTime(0.0001, now);
  voiceGain.gain.linearRampToValueAtTime(0.92, now + 0.055);

  // Subtle 9% warm hall air so the voice sits warmly inside the sanctuary rather than dry/clinical
  const reverbSend = ctx.createGain();
  reverbSend.gain.setValueAtTime(0.09, now);
  const reverbConv = ctx.createConvolver();
  reverbConv.buffer = getWarmHallImpulse(ctx);
  const reverbTone = ctx.createBiquadFilter();
  reverbTone.type = 'lowpass';
  reverbTone.frequency.setValueAtTime(2100, now);

  source.connect(chestWarmth);
  chestWarmth.connect(softDeEsser);
  softDeEsser.connect(silkAir);
  silkAir.connect(voiceGain);
  voiceGain.connect(ctx.destination);

  voiceGain.connect(reverbSend);
  reverbSend.connect(reverbConv);
  reverbConv.connect(reverbTone);
  reverbTone.connect(ctx.destination);

  activeVoiceSource = source;
  activeVoiceGain = voiceGain;
  duckSanctuaryAudio(true);

  source.onended = () => {
    if (activeVoiceSource === source) {
      activeVoiceSource = null;
      activeVoiceGain = null;
    }
    if (sessionId === activeSpeechSessionId) {
      duckSanctuaryAudio(false);
    }
    try {
      source.disconnect();
      chestWarmth.disconnect();
      softDeEsser.disconnect();
      silkAir.disconnect();
      voiceGain.disconnect();
      reverbSend.disconnect();
      reverbConv.disconnect();
      reverbTone.disconnect();
    } catch {
      // ignore
    }
  };

  source.start(now);
  return true;
}

function clearSpeechKeepAlive(): void {
  if (speechKeepAliveTimer !== null) {
    window.clearInterval(speechKeepAliveTimer);
    speechKeepAliveTimer = null;
  }
}

async function speakWithLockedDeviceVoice(
  text: string,
  preset: AnchorVoicePreset,
  sessionId: number
): Promise<void> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const voices = await waitForVoices(350);
  if (sessionId !== activeSpeechSessionId) return;

  const voice = selectLockedCalmVoice(voices, preset);
  const sentences = splitIntoNaturalSentences(text);

  // Cancel any stale browser utterance and allow Chromium's speech queue 55ms to clear cleanly
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }

  const speakSentence = (index: number) => {
    if (sessionId !== activeSpeechSessionId || index >= sentences.length) {
      if (sessionId === activeSpeechSessionId) {
        duckSanctuaryAudio(false);
        clearSpeechKeepAlive();
      }
      return;
    }

    const utterance = new SpeechSynthesisUtterance(sentences[index]);
    activeUtterance = utterance;
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = 'en-US';
    }
    const isNeural = Boolean(
      voice && /(natural|neural|online|enhanced|premium|siri)/i.test(voice.name)
    );
    // Keep pitch at 1.0 to completely prevent metallic Web Speech DSP pitch-shifting artifacts,
    // and use a calm, hushed rate + softer volume with generous breath pauses between sentences
    utterance.rate = isNeural ? 0.84 : 0.9;
    utterance.pitch = 1.0;
    utterance.volume = 0.78;

    utterance.onstart = () => {
      if (sessionId === activeSpeechSessionId) {
        duckSanctuaryAudio(true);
      }
    };

    utterance.onend = () => {
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      if (sessionId !== activeSpeechSessionId) return;
      if (index + 1 < sentences.length) {
        pendingPhraseTimer = window.setTimeout(() => {
          pendingPhraseTimer = null;
          speakSentence(index + 1);
        }, 620);
      } else {
        duckSanctuaryAudio(false);
        clearSpeechKeepAlive();
      }
    };

    utterance.onerror = () => {
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      if (sessionId === activeSpeechSessionId) {
        duckSanctuaryAudio(false);
        clearSpeechKeepAlive();
      }
    };

    try {
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utterance);
      // Keep-alive heartbeat prevents Chromium from silently pausing speech
      clearSpeechKeepAlive();
      speechKeepAliveTimer = window.setInterval(() => {
        if (sessionId !== activeSpeechSessionId) {
          clearSpeechKeepAlive();
          return;
        }
        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        } catch {
          // ignore
        }
      }, 4500);
    } catch {
      duckSanctuaryAudio(false);
      clearSpeechKeepAlive();
    }
  };

  pendingPhraseTimer = window.setTimeout(() => {
    pendingPhraseTimer = null;
    speakSentence(0);
  }, 55);
}

export function prefetchCalmAnchorCues(
  texts: string[],
  enabled: boolean,
  presetOverride?: AnchorVoicePreset
): void {
  if (!enabled || typeof window === 'undefined' || Date.now() < serverTtsBackoffUntil) return;
  const preset = presetOverride ?? currentVoicePreset;
  for (const raw of texts) {
    const trimmed = raw.trim();
    const cacheKey = `${preset}:${trimmed}`;
    if (!trimmed || clientVoiceBase64Cache.has(cacheKey) || clientVoiceInFlight.has(cacheKey)) continue;
    fetchCalmAnchorBase64(trimmed, preset).catch(() => {
      // Handled gracefully during active playback
    });
  }
}

export function speakCalmAnchor(
  text: string,
  enabled: boolean,
  onError?: (message: string | null) => void,
  presetOverride?: AnchorVoicePreset
): void {
  if (!enabled || typeof window === 'undefined') {
    onError?.(null);
    return;
  }

  const preset = presetOverride ?? currentVoicePreset;
  stopSpeech();
  onError?.(null);
  const sessionId = activeSpeechSessionId;
  const controller = new AbortController();
  activeFetchController = controller;

  const startPlayback = async () => {
    if (Date.now() >= serverTtsBackoffUntil) {
      try {
        const audioBase64 = await fetchCalmAnchorBase64(text, preset, controller.signal);
        if (sessionId !== activeSpeechSessionId) return;

        // Primary path: native-rate decoded WAV via warm Sanctuary Voice Bus
        try {
          const playedViaBus = await playStudioWavBuffer(
            `${preset}:${text.trim()}`,
            audioBase64,
            sessionId
          );
          if (playedViaBus) {
            if (sessionId === activeSpeechSessionId) {
              onError?.(null);
            }
            return;
          }
        } catch {
          // Fall through cleanly to native HTMLAudioElement playback
        }

        if (sessionId !== activeSpeechSessionId) return;
        const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
        audio.volume = 0.9;
        audio.playbackRate = 1.0;
        activeAudioEl = audio;

        audio.onplay = () => {
          if (sessionId === activeSpeechSessionId) {
            duckSanctuaryAudio(true);
          }
        };

        audio.onended = () => {
          if (activeAudioEl === audio) {
            activeAudioEl = null;
          }
          if (sessionId === activeSpeechSessionId) {
            duckSanctuaryAudio(false);
          }
        };

        audio.onerror = () => {
          if (activeAudioEl === audio) {
            activeAudioEl = null;
          }
          if (sessionId === activeSpeechSessionId) {
            duckSanctuaryAudio(false);
          }
        };

        await audio.play();
        if (sessionId === activeSpeechSessionId) {
          onError?.(null);
        }
        return;
      } catch (err) {
        if (controller.signal.aborted || sessionId !== activeSpeechSessionId) return;
        if (err instanceof Error && err.name === 'NotAllowedError') {
          onError?.('Using calm device voice (tap Voice On for studio audio)');
        }
      }
    }

    if (sessionId !== activeSpeechSessionId) return;
    onError?.(serverTtsNotice || 'Using calm device voice');
    await speakWithLockedDeviceVoice(text, preset, sessionId);
  };

  // Brief 140ms lead-in so the voice floats warmly over the soft harmonic bell
  pendingPhraseTimer = window.setTimeout(() => {
    pendingPhraseTimer = null;
    if (sessionId !== activeSpeechSessionId) return;
    void startPlayback();
  }, 140);
}

export function previewAnchorVoice(
  preset: AnchorVoicePreset,
  onStatus?: (message: string | null) => void
): void {
  primeVoiceAudio();
  currentVoicePreset = preset;
  // Reset backoff so clicking Preview immediately retries studio voice if key was just added
  serverTtsBackoffUntil = 0;
  playPanicAnchorBell(true);
  speakCalmAnchor(
    "I'm right here with you. Take a slow breath, and let your shoulders soften.",
    true,
    onStatus,
    preset
  );
}

export function stopSpeech(): void {
  activeSpeechSessionId += 1;
  clearSpeechKeepAlive();
  duckSanctuaryAudio(false);
  if (pendingPhraseTimer !== null) {
    window.clearTimeout(pendingPhraseTimer);
    pendingPhraseTimer = null;
  }
  if (activeFetchController) {
    activeFetchController.abort();
    activeFetchController = null;
  }
  if (activeVoiceSource) {
    const src = activeVoiceSource;
    const gain = activeVoiceGain;
    activeVoiceSource = null;
    activeVoiceGain = null;
    try {
      const sharedAudioCtx = getSharedAudioContext();
      if (gain && sharedAudioCtx) {
        const now = sharedAudioCtx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0.0001, now, 0.03);
        window.setTimeout(() => {
          try {
            src.stop();
          } catch {
            // ignore
          }
        }, 90);
      } else {
        src.stop();
      }
    } catch {
      // ignore
    }
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  activeUtterance = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
