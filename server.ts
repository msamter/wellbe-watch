import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Deeply calming, compassionate human sanctuary guide voice presets (Gemini 3.8 Flash TTS)
type AnchorVoicePreset = 'tender' | 'warm' | 'grounded';

const VOICE_PRESETS: Record<
  AnchorVoicePreset,
  { voiceName: string; style: string }
> = {
  tender: {
    voiceName: 'Zephyr',
    style:
      'Whisper-soft, unhurried, deeply compassionate human voice comforting a loved one through anxiety in a quiet dim room. Speak very slowly with gentle breathy warmth, soft low-register chest resonance, spacious natural pauses between thoughts, and tender, reassuring downward inflections.',
  },
  warm: {
    voiceName: 'Kore',
    style:
      'Warm, nurturing, deeply empathetic human counselor voice with slow gentle pacing, comforting maternal warmth, unhurried soothing pauses, and soft loving cadence that feels safe and close.',
  },
  grounded: {
    voiceName: 'Charon',
    style:
      'Deep, velvety, deeply calm and compassionate human voice like a steady grounding presence beside you. Speak slowly, quietly, and warmly with comforting low resonance, gentle natural breath pauses, and tender empathy.',
  },
};

const VOICE_CACHE_VERSION = 'v3-compassionate';

// In-memory cache of generated WAV clips keyed by version, preset, and normalized text (bounded)
const ttsCache = new Map<string, string>();
const inFlightTts = new Map<string, Promise<string>>();
const MAX_CACHE_ENTRIES = 60;
const TTS_TIMEOUT_MS = 10_000;

// Lightweight bounded sliding-window per-IP rate limiter for TTS endpoint
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const MAX_RATE_LIMIT_IPS = 1000;
const rateLimitBuckets = new Map<string, number[]>();

type TtsErrorCode = 'MISSING_API_KEY' | 'TTS_TIMEOUT' | 'TTS_UPSTREAM_ERROR';

class TtsServiceError extends Error {
  readonly code: TtsErrorCode;

  constructor(code: TtsErrorCode, message: string) {
    super(message);
    this.name = 'TtsServiceError';
    this.code = code;
  }
}

function checkRateLimit(clientKey: string): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  // Periodically prune stale IP buckets before exceeding the memory cap
  if (rateLimitBuckets.size >= MAX_RATE_LIMIT_IPS) {
    for (const [ip, timestamps] of rateLimitBuckets) {
      const fresh = timestamps.filter((ts) => ts > windowStart);
      if (fresh.length === 0) {
        rateLimitBuckets.delete(ip);
      } else {
        rateLimitBuckets.set(ip, fresh);
      }
    }
    if (rateLimitBuckets.size >= MAX_RATE_LIMIT_IPS) {
      const oldestIp = rateLimitBuckets.keys().next().value;
      if (oldestIp) rateLimitBuckets.delete(oldestIp);
    }
  }

  const existing = rateLimitBuckets.get(clientKey);
  const recent = existing ? existing.filter((ts) => ts > windowStart) : [];
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldestInWindow = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateLimitBuckets.set(clientKey, recent);
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  // Refresh Map insertion order so active clients stay at the tail
  rateLimitBuckets.delete(clientKey);
  rateLimitBuckets.set(clientKey, recent);
  return { allowed: true };
}

let cachedAiClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) return null;
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: TTS_TIMEOUT_MS,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function formatSoothingCue(text: string): string {
  // Preserve natural human cadence with gentle ellipsis pauses so the voice breathes organically
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\.\s+/g, '... ');
}

async function generatePanicAnchorAudio(
  text: string,
  preset: AnchorVoicePreset
): Promise<string> {
  const ai = getAiClient();
  if (!ai) {
    throw new TtsServiceError('MISSING_API_KEY', 'GEMINI_API_KEY is not configured on the server.');
  }

  const profile = VOICE_PRESETS[preset];
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      reject(new TtsServiceError('TTS_TIMEOUT', `Voice synthesis exceeded ${TTS_TIMEOUT_MS}ms timeout.`));
    }, TTS_TIMEOUT_MS);
  });

  try {
    const upstreamPromise = ai.models.generateContent({
      model: 'gemini-3.8-flash-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: formatSoothingCue(text),
              speechMetadata: {
                style: profile.style,
              },
            },
          ],
        },
      ],
      config: {
        abortSignal: controller.signal,
        httpOptions: {
          timeout: TTS_TIMEOUT_MS,
        },
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: profile.voiceName,
            },
          },
        },
      },
    });
    // Prevent unhandled rejection if timeoutPromise wins the race and upstream later aborts
    upstreamPromise.catch(() => {});

    const response = await Promise.race([upstreamPromise, timeoutPromise]);

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new TtsServiceError('TTS_UPSTREAM_ERROR', 'Voice synthesis returned no audio data.');
    }
    return base64Audio;
  } catch (err) {
    if (err instanceof TtsServiceError) throw err;
    if (controller.signal.aborted) {
      throw new TtsServiceError('TTS_TIMEOUT', `Voice synthesis aborted after ${TTS_TIMEOUT_MS}ms.`);
    }
    throw err;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function synthesizeAndCacheAudio(
  rawText: string,
  preset: AnchorVoicePreset,
  cacheKey: string
): Promise<string> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const audioBase64 = await generatePanicAnchorAudio(rawText, preset);
      if (ttsCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(cacheKey, audioBase64);
      return audioBase64;
    } catch (err) {
      lastErr = err;
      if (err instanceof TtsServiceError && (err.code === 'MISSING_API_KEY' || err.code === 'TTS_TIMEOUT')) {
        break;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }
  throw lastErr;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.post('/api/tts/panic-anchor', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const limitResult = checkRateLimit(clientIp);
    if (!limitResult.allowed) {
      res.setHeader('Retry-After', String(limitResult.retryAfterSec));
      res.status(429).json({
        error: 'Too many voice guidance requests. Please pause a moment and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText || rawText.length > 500) {
      res.status(400).json({ error: 'Please provide a valid grounding cue between 1 and 500 characters.' });
      return;
    }

    const requestedPreset = typeof req.body?.preset === 'string' ? req.body.preset.trim() : '';
    const preset: AnchorVoicePreset =
      requestedPreset === 'warm' || requestedPreset === 'grounded' ? requestedPreset : 'tender';
    const voiceName = VOICE_PRESETS[preset].voiceName;

    const cacheKey = `${VOICE_CACHE_VERSION}:${preset}:${rawText}`;
    const hit = ttsCache.get(cacheKey);
    if (hit) {
      // Promote hot clip in cache order
      ttsCache.delete(cacheKey);
      ttsCache.set(cacheKey, hit);
      res.json({ audioBase64: hit, mimeType: 'audio/wav', voice: voiceName, preset, cached: true });
      return;
    }

    // Coalesce concurrent cold-cache requests for the same cue + preset into one upstream call
    let pending = inFlightTts.get(cacheKey);
    const joinedInFlight = Boolean(pending);
    if (!pending) {
      pending = synthesizeAndCacheAudio(rawText, preset, cacheKey).finally(() => {
        inFlightTts.delete(cacheKey);
      });
      inFlightTts.set(cacheKey, pending);
    }

    try {
      const audioBase64 = await pending;
      res.json({
        audioBase64,
        mimeType: 'audio/wav',
        voice: voiceName,
        preset,
        cached: joinedInFlight,
      });
    } catch (err) {
      const errorCode: TtsErrorCode =
        err instanceof TtsServiceError ? err.code : 'TTS_UPSTREAM_ERROR';
      if (errorCode !== 'MISSING_API_KEY') {
        console.error('[TTS panic-anchor] Synthesis failed:', {
          code: errorCode,
          preset,
          message: err instanceof Error ? err.message : String(err),
        });
      }

      if (errorCode === 'MISSING_API_KEY') {
        res.status(503).json({
          error: 'Voice service is not configured on this server.',
          code: 'MISSING_API_KEY',
        });
        return;
      }

      if (errorCode === 'TTS_TIMEOUT') {
        res.status(504).json({
          error: 'Voice guidance timed out. Falling back to device voice.',
          code: 'TTS_TIMEOUT',
        });
        return;
      }

      res.status(502).json({
        error: 'Voice guidance is temporarily unavailable.',
        code: 'TTS_UPSTREAM_ERROR',
      });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'API route not found.',
      code: 'API_NOT_FOUND',
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WELLBE+ server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
