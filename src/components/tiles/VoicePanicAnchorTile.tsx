import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  Check,
  Heart,
  Moon,
  Pause,
  Play,
  ShieldAlert,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { VOICE_PANIC_ANCHOR_STAGES } from '../../data/seedData';
import { useBreathFrameLoop } from '../../hooks/useBreathCycleLoop';
import { LiveBiometrics } from '../../types';
import {
  playBreathCue,
  playPanicAnchorBell,
  prefetchCalmAnchorCues,
  primeVoiceAudio,
  speakCalmAnchor,
  stopSanctuaryAudio,
  stopSpeech,
} from '../../utils/audioHaptics';
import { SanctuaryAudioBar } from '../watch/SanctuaryAudioBar';
import {
  CurvedEdgeArc,
  CurvedTimeText,
  MicroRollNumber,
} from '../watch/WearPrimitives';
import {
  ExpressiveButton,
  ExpressiveChip,
  ExpressiveIconButton,
  ExpressiveSegmentButton,
} from '../watch/ExpressiveControls';

interface VoicePanicAnchorTileProps {
  timeText: string;
  biometrics: LiveBiometrics;
  audioEnabled: boolean;
  autoStartSeq: number;
  onConsumeAutoStart: () => void;
  onToggleAudio: () => void;
  onCompleteReset: (params: {
    protocolId: string;
    protocolName: string;
    durationMin: number;
    startHr: number;
    endHr: number;
    shiftRating: 'calmer' | 'same' | 'extended';
  }) => void;
  onPanicStateChange: (active: boolean) => void;
  onSubViewChange?: (active: boolean) => void;
  onHaptic: (color?: string) => void;
  backSignal?: number;
}

const PANIC_PHASES = [
  { label: 'INHALE', seconds: 4, type: 'inhale' as const },
  { label: 'HOLD', seconds: 4, type: 'hold' as const },
  { label: 'EXHALE', seconds: 6, type: 'exhale' as const },
];
const CYCLE_MS = 14_000;

const WAVE_BARS = [
  { height: 14, delayMs: 0 },
  { height: 22, delayMs: 140 },
  { height: 18, delayMs: 280 },
  { height: 26, delayMs: 420 },
  { height: 16, delayMs: 210 },
];
const WAVE_BARS_REVERSED = [...WAVE_BARS].reverse();

function computePanicRingScale(cycleMs: number): number {
  if (cycleMs < 4000) return 0.76 + (cycleMs / 4000) * 0.24;
  if (cycleMs < 8000) return 1.0;
  return 1.0 - ((cycleMs - 8000) / 6000) * 0.24;
}

export const VoicePanicAnchorTile: React.FC<VoicePanicAnchorTileProps> = ({
  timeText,
  biometrics,
  audioEnabled,
  autoStartSeq,
  onConsumeAutoStart,
  onToggleAudio,
  onCompleteReset,
  onPanicStateChange,
  onSubViewChange,
  onHaptic,
  backSignal = 0,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [sessionActive, setSessionActive] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [startHr, setStartHr] = useState(biometrics.hr);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);
  const [oledDim, setOledDim] = useState(false);

  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const elapsedMsRef = useRef(0);
  const totalSessionMsRef = useRef(0);
  const prevCycleRef = useRef(0);
  const prevPhaseRef = useRef(-1);
  const sessionRunIdRef = useRef(0);
  const spokenStageKeyRef = useRef<string | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const biometricsHrRef = useRef(biometrics.hr);
  biometricsHrRef.current = biometrics.hr;
  const sessionActiveRef = useRef(sessionActive);
  sessionActiveRef.current = sessionActive;
  const onConsumeAutoStartRef = useRef(onConsumeAutoStart);
  onConsumeAutoStartRef.current = onConsumeAutoStart;
  const onPanicStateChangeRef = useRef(onPanicStateChange);
  onPanicStateChangeRef.current = onPanicStateChange;

  const startSession = useCallback((initialStage = 0) => {
    primeVoiceAudio();
    sessionRunIdRef.current += 1;
    spokenStageKeyRef.current = null;
    elapsedMsRef.current = 0;
    totalSessionMsRef.current = 0;
    prevCycleRef.current = 0;
    prevPhaseRef.current = -1;
    setCompletionBanner(null);
    setOledDim(false);
    setStageIdx(initialStage);
    setElapsedSec(0);
    setSessionElapsedSec(0);
    setPaused(false);
    setVoiceError(null);
    setStartHr(biometricsHrRef.current);
    setSessionActive(true);
  }, []);

  const jumpToStage = useCallback((nextIdx: number) => {
    const cycleIndex = Math.floor(elapsedMsRef.current / CYCLE_MS);
    const cycleStartMs = cycleIndex * CYCLE_MS;
    elapsedMsRef.current = cycleStartMs;
    prevCycleRef.current = cycleIndex;
    prevPhaseRef.current = -1;
    spokenStageKeyRef.current = null;
    setStageIdx(nextIdx);
    setElapsedSec(Math.floor(cycleStartMs / 1000));
    if (ringRef.current) {
      ringRef.current.style.transform = `scale(${prefersReducedMotion ? 1 : 0.76})`;
    }
  }, [prefersReducedMotion]);

  const stopSessionToStandby = useCallback(() => {
    stopSpeech();
    stopSanctuaryAudio();
    spokenStageKeyRef.current = null;
    setOledDim(false);
    setSessionActive(false);
    setPaused(false);
    setVoiceError(null);
  }, []);

  // Auto-start immediately when launched from 2 o'clock button, Watch Face Anchor, Stress Alert, Notifications, Red Emotion, or Routines
  useEffect(() => {
    if (autoStartSeq > 0) {
      startSession();
      onConsumeAutoStartRef.current();
    }
  }, [autoStartSeq, startSession]);

  // Keep WatchChassis & App synced on active panic lock state
  useEffect(() => {
    onPanicStateChange(sessionActive);
    onSubViewChange?.(sessionActive);
  }, [sessionActive, onPanicStateChange, onSubViewChange]);

  // Handle Escape / left-edge back gesture while active
  useEffect(() => {
    if (backSignal > 0 && sessionActiveRef.current) {
      stopSessionToStandby();
    }
  }, [backSignal, stopSessionToStandby]);

  // Clean up audio & timers on unmount
  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      stopSpeech();
      stopSanctuaryAudio();
      onPanicStateChangeRef.current(false);
    };
  }, []);

  // Prefetch grounding voice cues only once a panic session begins (avoids idle requests when swiping past tile)
  useEffect(() => {
    if (!audioEnabled) {
      setVoiceError(null);
      return;
    }
    if (!sessionActive) return;
    prefetchCalmAnchorCues(
      VOICE_PANIC_ANCHOR_STAGES.map((s) => s.spokenText),
      true
    );
  }, [audioEnabled, sessionActive]);

  const cycleSec = elapsedSec % 14;
  const phaseIdx = cycleSec < 4 ? 0 : cycleSec < 8 ? 1 : 2;
  const currentPhase = PANIC_PHASES[phaseIdx];
  const phaseLocalSec =
    phaseIdx === 0 ? cycleSec : phaseIdx === 1 ? cycleSec - 4 : cycleSec - 8;
  const countdown = Math.max(1, currentPhase.seconds - phaseLocalSec);
  const stage = VOICE_PANIC_ANCHOR_STAGES[stageIdx];

  // Speak calm grounding cue once per stage (without replaying on Pause -> Resume)
  useEffect(() => {
    if (!sessionActive || paused || !audioEnabled) return;
    const key = `${sessionRunIdRef.current}:${stageIdx}`;
    if (spokenStageKeyRef.current === key) return;
    spokenStageKeyRef.current = key;
    playPanicAnchorBell(true);
    speakCalmAnchor(stage.spokenText, true, setVoiceError);
  }, [sessionActive, stageIdx, audioEnabled, paused, stage.spokenText]);

  // Soft breath chime on each 4-4-6 phase transition (avoid colliding with bell+voice at exact stage start)
  useEffect(() => {
    if (!sessionActive || paused) return;
    if (prevPhaseRef.current !== phaseIdx) {
      const wasInitialEntry = prevPhaseRef.current === -1;
      prevPhaseRef.current = phaseIdx;
      if (!(wasInitialEntry && phaseIdx === 0 && audioEnabled)) {
        playBreathCue(audioEnabled, currentPhase.type);
      }
    }
  }, [sessionActive, phaseIdx, paused, audioEnabled, currentPhase.type]);

  // 60fps rAF DOM scaling for breathing ring + 1Hz React state updates via shared loop hook
  useBreathFrameLoop(sessionActive && !paused, (dtSec) => {
    elapsedMsRef.current += dtSec * 1000;
    totalSessionMsRef.current += dtSec * 1000;

    const cycleMs = elapsedMsRef.current % CYCLE_MS;
    if (ringRef.current) {
      const scale = prefersReducedMotion ? 1 : computePanicRingScale(cycleMs);
      ringRef.current.style.transform = `scale(${scale.toFixed(4)})`;
    }

    const nextSec = Math.floor(elapsedMsRef.current / 1000);
    setElapsedSec((prev) => (prev === nextSec ? prev : nextSec));

    const nextTotalSec = Math.floor(totalSessionMsRef.current / 1000);
    setSessionElapsedSec((prev) => (prev === nextTotalSec ? prev : nextTotalSec));

    const cycleCount = Math.floor(elapsedMsRef.current / CYCLE_MS);
    if (cycleCount > prevCycleRef.current) {
      prevCycleRef.current = cycleCount;
      setStageIdx((s) => (s + 1) % VOICE_PANIC_ANCHOR_STAGES.length);
    }
  });

  // Gentle simulated parasympathetic HR settling during active panic de-escalation (monotonic across stage jumps)
  const simulatedDrop = Math.min(11, Math.floor(sessionElapsedSec / 6));
  const liveSettlingHr = Math.max(58, startHr - simulatedDrop);
  const hrDelta = startHr - liveSettlingHr;

  const handleExitSteadier = () => {
    onHaptic('#63D4A3');
    const durationMin = Math.max(1, Math.round(sessionElapsedSec / 60));
    const endHr = Math.max(58, startHr - Math.max(4, simulatedDrop));
    const drop = Math.max(0, startHr - endHr);

    stopSessionToStandby();
    onCompleteReset({
      protocolId: 'voice-panic-anchor',
      protocolName: 'Voice Panic Anchor',
      durationMin,
      startHr,
      endHr,
      shiftRating: 'calmer',
    });

    setCompletionBanner(drop > 0 ? `Steadier · HR -${drop} bpm` : 'Steadier · Reset Saved');
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setCompletionBanner(null), 4200);
  };

  /* ============================================================================
   * STANDBY / READY WATCH SCREEN (Swipeable Tile 5)
   * ==========================================================================*/
  if (!sessionActive) {
    const elevated = biometrics.cedaLevel === 'elevated' || biometrics.hr >= 95;
    const accent = elevated ? '#E89B8C' : '#63D4A3';

    return (
      <div className="relative flex h-full w-full flex-col items-center justify-between bg-[#0E1110] px-10 pb-9 pt-[46px] text-center">
        <CurvedTimeText timeText={timeText} label="Panic Anchor" />

        {/* Subtle Perimeter Beacon Halo */}
        <div
          className="animate-panic-beacon pointer-events-none absolute inset-[14px] rounded-full border"
          style={{
            borderColor: elevated ? 'rgba(232,155,140,0.28)' : 'rgba(99,212,163,0.18)',
          }}
        />

        {/* Top Live Biofeedback Status Pill */}
        <div className="relative z-10 flex flex-col items-center gap-1">
          {completionBanner ? (
            <div className="inline-flex items-center gap-1 rounded-full border border-[#63D4A3]/55 bg-[#152920] px-3 py-1 text-[10px] font-semibold text-[#63D4A3]">
              <Check className="h-3 w-3 stroke-[2.5]" />
              <span>{completionBanner}</span>
            </div>
          ) : (
            <div
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] tabular-nums"
              style={{
                borderColor: elevated ? 'rgba(232,155,140,0.45)' : '#2B312F',
                backgroundColor: elevated ? '#2A1B19' : '#161A19',
                color: elevated ? '#F0B0A3' : '#D1D6D4',
              }}
            >
              <Heart className="h-2.5 w-2.5" style={{ color: accent }} />
              <span>
                <MicroRollNumber value={biometrics.hr} /> bpm
              </span>
              <span aria-hidden="true" className="opacity-45">
                ·
              </span>
              <span className="capitalize">cEDA {biometrics.cedaLevel}</span>
            </div>
          )}
          <p className="text-[9.5px] font-medium text-[#9CA3A0]">
            4-4-6 Slow Exhale · 4 Voice Cues
          </p>
        </div>

        {/* Center 1-Tap Glowing Launch Orb */}
        <div className="relative z-10 flex items-center justify-center">
          <div
            className="animate-panic-beacon pointer-events-none absolute h-[142px] w-[142px] rounded-full"
            style={{
              background: elevated
                ? 'radial-gradient(circle, rgba(232,155,140,0.24) 0%, rgba(232,155,140,0) 70%)'
                : 'radial-gradient(circle, rgba(99,212,163,0.20) 0%, rgba(99,212,163,0) 70%)',
            }}
          />
          <button
            type="button"
            onClick={() => {
              onHaptic('#F0B0A3');
              startSession();
            }}
            className="wear-press group relative flex h-[118px] w-[118px] flex-col items-center justify-center rounded-full border-2 transition-all active:scale-[0.93] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0E1110]"
            style={{
              borderColor: elevated ? '#E89B8C' : '#63D4A3',
              background: elevated
                ? 'radial-gradient(circle at 35% 25%, #3A221F 0%, #231513 78%)'
                : 'radial-gradient(circle at 35% 25%, #1A3127 0%, #111D18 78%)',
              boxShadow: elevated
                ? '0 0 28px rgba(232,155,140,0.28)'
                : '0 0 26px rgba(99,212,163,0.22)',
            }}
            aria-label="Start Voice Panic Anchor"
          >
            <ShieldAlert
              className="h-6 w-6 transition-transform group-hover:scale-105"
              style={{ color: accent }}
            />
            <span className="mt-1.5 text-[13px] font-bold leading-none text-[#F4F6F5]">
              Start Anchor
            </span>
            <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-[#9CA3A0]">
              Tap to Begin
            </span>
          </button>
        </div>

        {/* Restored 4-Stage Grounding Preview + Quick Voice Toggle */}
        <div className="relative z-10 flex w-full max-w-[236px] flex-col items-center gap-2">
          <div className="grid w-full grid-cols-4 gap-1">
            {VOICE_PANIC_ANCHOR_STAGES.map((s) => (
              <ExpressiveSegmentButton
                key={s.step}
                selected={false}
                idleBg="#161A19"
                idleColor="#D1D6D4"
                idleBorder="#282F2C"
                selectedRadius="10px"
                idleRadius="14px"
                aria-label={`Start Panic Anchor at stage ${s.step}: ${s.headline}`}
                className="min-h-[42px] flex-col px-1 py-1 text-center"
                onClick={() => {
                  onHaptic('#F0B0A3');
                  startSession(s.step - 1);
                }}
              >
                <span className="font-mono text-[10px] font-bold text-[#63D4A3]">0{s.step}</span>
                <span className="mt-0.5 max-w-full truncate text-[10px] font-medium text-[#D1D6D4]">
                  {s.headline.split(' ')[0]}
                </span>
              </ExpressiveSegmentButton>
            ))}
          </div>

          <ExpressiveChip
            label={audioEnabled ? 'Calm Voice On' : 'Voice Muted'}
            selected={audioEnabled}
            size="sm"
            icon={
              audioEnabled ? (
                <Volume2 className="h-3 w-3 text-[#63D4A3]" />
              ) : (
                <VolumeX className="h-3 w-3 text-[#9CA3A0]" />
              )
            }
            onClick={() => {
              primeVoiceAudio();
              onHaptic();
              onToggleAudio();
            }}
          />
        </div>
      </div>
    );
  }

  /* ============================================================================
   * ACTIVE VOICE PANIC ANCHOR SANCTUARY (Full Dedicated Watch Screen)
   * ==========================================================================*/
  const overallCycleProgress = cycleSec / 14;
  const waveActive = audioEnabled && !paused;
  const initialRingScale = prefersReducedMotion
    ? 1
    : computePanicRingScale(elapsedMsRef.current % CYCLE_MS);

  return (
    <div
      className={`animate-radial-reveal relative flex h-full w-full flex-col items-center justify-between px-10 pb-9 pt-8 text-center transition-colors duration-300 ${
        oledDim ? 'bg-black' : 'bg-[#0D100F]'
      }`}
    >
      {/* Perimeter Panic Beacon Pulse Ring (suppressed in OLED dim mode) */}
      {!oledDim && (
        <div
          aria-hidden="true"
          className="animate-panic-beacon pointer-events-none absolute inset-[10px] rounded-full border border-[#63D4A3]/25"
        />
      )}

      {/* Outer Bezel 14s Breathing Cycle Progress Arc */}
      <CurvedEdgeArc
        startAngle={0}
        endAngle={359.5}
        progress={overallCycleProgress}
        radius={196}
        strokeWidth={oledDim ? 3 : 3.5}
        color={oledDim ? 'rgba(99,212,163,0.65)' : '#63D4A3'}
        trackColor={oledDim ? 'rgba(99,212,163,0.05)' : 'rgba(99,212,163,0.12)'}
      />

      {/* Circular-Safe Top Header: Stage Headline + Biofeedback + Voice/Dim/Close */}
      <div className="relative z-10 flex w-full max-w-[218px] flex-col items-center gap-1">
        <div className="text-center">
          <p
            aria-live="polite"
            aria-atomic="true"
            className={`font-mono text-[9px] font-semibold uppercase tracking-[0.12em] leading-none tabular-nums ${
              oledDim ? 'text-[#8FA89D]' : 'text-[#63D4A3]'
            }`}
          >
            {oledDim ? `OLED Dim · Stage ${stage.step}/4` : `Stage ${stage.step}/4 · ${stage.headline}`}
          </p>
          <div className="mt-1 flex items-center justify-center gap-1.5 font-mono text-[9.5px] leading-none text-[#9CA3A0] tabular-nums">
            <span className={oledDim ? 'text-[#9CB3A9]' : 'text-[#E5E9E7]'}>
              <MicroRollNumber value={liveSettlingHr} /> bpm
            </span>
            {hrDelta > 0 && (
              <span className={oledDim ? 'text-[#85A998]' : 'text-[#63D4A3]'}>{`-${hrDelta}`}</span>
            )}
            <span aria-hidden="true">·</span>
            <span className="capitalize">{biometrics.cedaLevel}</span>
          </div>
        </div>

        <div className="mt-0.5 flex items-center justify-center gap-1.5">
          <ExpressiveChip
            label={audioEnabled ? 'Voice On' : 'Voice Off'}
            selected={audioEnabled}
            size="xs"
            icon={
              audioEnabled ? (
                <Volume2 className="h-3 w-3 text-[#63D4A3]" />
              ) : (
                <VolumeX className="h-3 w-3 text-[#9CA3A0]" />
              )
            }
            onClick={() => {
              primeVoiceAudio();
              onHaptic();
              if (audioEnabled) {
                stopSpeech();
              } else {
                spokenStageKeyRef.current = null;
              }
              onToggleAudio();
            }}
          />

          <ExpressiveIconButton
            variant="outlined"
            size={36}
            toggled={oledDim}
            surfaceColor="#152920"
            accentColor="#8FD8B5"
            borderColor="#2A4D3D"
            ariaLabel={oledDim ? 'Wake full screen brightness' : 'Switch to OLED low-power dim mode'}
            title={oledDim ? 'Wake Screen' : 'OLED Dim Mode'}
            onClick={() => {
              onHaptic();
              setOledDim((d) => !d);
            }}
          >
            {oledDim ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </ExpressiveIconButton>

          <ExpressiveIconButton
            variant="outlined"
            size={40}
            ariaLabel="Stop Voice Panic Anchor"
            onClick={() => {
              onHaptic();
              stopSessionToStandby();
            }}
          >
            <X className="h-4 w-4" />
          </ExpressiveIconButton>
        </div>
      </div>

      {/* Center Breathing Ring Flanked by Animated Voice Waveform Bars */}
      <div className="relative z-10 flex items-center justify-center gap-4">
        <div
          className={`flex h-8 items-center gap-[3px] ${oledDim ? 'opacity-20' : ''}`}
          aria-hidden="true"
        >
          {WAVE_BARS.map((bar, i) => (
            <span
              key={`wl-${i}`}
              className={`w-[2.5px] rounded-full transition-opacity duration-300 ${
                waveActive && !oledDim
                  ? 'animate-wave-bar bg-[#63D4A3]/80 opacity-100'
                  : 'bg-[#3C4642] opacity-40'
              }`}
              style={{
                height: `${bar.height}px`,
                animationDelay: `${bar.delayMs}ms`,
              }}
            />
          ))}
        </div>

        {/* Expanding/Contracting Mint Breathing Ring (4s in · 4s hold · 6s slow exhale) */}
        <div className="relative flex h-[116px] w-[116px] items-center justify-center">
          <div
            ref={ringRef}
            className="absolute inset-0 rounded-full border will-change-transform"
            style={{
              transform: `scale(${initialRingScale.toFixed(4)})`,
              borderColor: oledDim ? 'rgba(99,212,163,0.45)' : '#63D4A3',
              background: oledDim
                ? 'transparent'
                : 'radial-gradient(circle, rgba(99,212,163,0.16) 0%, rgba(99,212,163,0.05) 68%, rgba(99,212,163,0.02) 100%)',
              boxShadow: oledDim ? 'none' : '0 0 24px rgba(99,212,163,0.16)',
            }}
          />
          <div className="relative z-10 flex flex-col items-center">
            <span
              aria-live="polite"
              aria-atomic="true"
              className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${
                oledDim ? 'text-[#8FA89D]' : 'text-[#63D4A3]'
              }`}
            >
              {currentPhase.label}
            </span>
            <span
              className={`mt-0.5 font-mono text-[34px] font-bold leading-none tabular-nums ${
                oledDim ? 'text-[#9CB3A9]' : 'text-[#F4F6F5]'
              }`}
            >
              {countdown}
            </span>
            {!oledDim && (
              <span className="mt-1 text-[10px] font-medium text-[#9CA3A0]">
                4 · 4 · 6 pace
              </span>
            )}
          </div>
        </div>

        <div
          className={`flex h-8 items-center gap-[3px] ${oledDim ? 'opacity-20' : ''}`}
          aria-hidden="true"
        >
          {WAVE_BARS_REVERSED.map((bar, i) => (
            <span
              key={`wr-${i}`}
              className={`w-[2.5px] rounded-full transition-opacity duration-300 ${
                waveActive && !oledDim
                  ? 'animate-wave-bar bg-[#63D4A3]/80 opacity-100'
                  : 'bg-[#3C4642] opacity-40'
              }`}
              style={{
                height: `${bar.height}px`,
                animationDelay: `${bar.delayMs + 90}ms`,
              }}
            />
          ))}
        </div>
      </div>

      {/* Interactive 4-Stage Grounding Stepper Dots (non-overlapping 32x32px hit targets) */}
      <div className="relative z-10 flex flex-col items-center gap-1">
        {voiceError && audioEnabled && !oledDim && (
          <p role="status" aria-live="polite" className="text-[10px] font-medium text-[#9CA3A0]">
            {voiceError}
          </p>
        )}

        <div className="flex items-center justify-center gap-1.5">
          {VOICE_PANIC_ANCHOR_STAGES.map((s, idx) => {
            const active = idx === stageIdx;
            return (
              <button
                key={s.step}
                type="button"
                onClick={() => {
                  primeVoiceAudio();
                  onHaptic();
                  jumpToStage(idx);
                }}
                aria-label={`Jump to stage ${s.step}: ${s.headline}`}
                aria-current={active ? 'step' : undefined}
                className="group flex h-[32px] min-w-[32px] items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/80"
              >
                <span
                  aria-hidden="true"
                  className={`h-[5px] rounded-full transition-all duration-200 ${
                    active ? 'w-5 bg-[#63D4A3]' : 'w-[5px] bg-[#6F7C77] group-hover:bg-[#A4B0AC]'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Soothing Sanctuary Ambient Audio Mini-Bar (hidden visually when OLED dim mode is enabled) */}
      <div className={`relative z-10 w-full max-w-[254px] ${oledDim ? 'invisible h-8' : ''}`}>
        <SanctuaryAudioBar autoPlay={audioEnabled} audioEnabled={audioEnabled} compact onHaptic={onHaptic} />
      </div>

      {/* Circular-Safe Bottom Controls: Pause | Next Cue + Centered Mint "I Feel Steadier" Pill */}
      <div className="relative z-10 flex w-full max-w-[206px] flex-col items-center gap-1.5">
        <div className="grid w-full grid-cols-2 gap-1.5">
          <ExpressiveButton
            variant="outlined"
            size="xs"
            fullWidth
            selected={paused}
            leadingIcon={paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            onClick={() => {
              primeVoiceAudio();
              onHaptic();
              setPaused((p) => {
                if (!p) stopSpeech();
                return !p;
              });
            }}
          >
            {paused ? 'Resume' : 'Pause'}
          </ExpressiveButton>

          <ExpressiveButton
            variant="outlined"
            size="xs"
            fullWidth
            onClick={() => {
              primeVoiceAudio();
              onHaptic();
              jumpToStage((stageIdx + 1) % VOICE_PANIC_ANCHOR_STAGES.length);
            }}
          >
            Next Cue
          </ExpressiveButton>
        </div>

        <ExpressiveButton
          variant="filled"
          size="sm"
          className="w-[152px] font-bold shadow-[0_0_18px_rgba(99,212,163,0.24)]"
          onClick={handleExitSteadier}
        >
          I Feel Steadier
        </ExpressiveButton>
      </div>
    </div>
  );
};
