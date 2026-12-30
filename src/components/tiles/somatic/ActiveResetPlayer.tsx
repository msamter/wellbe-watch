import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  Moon,
  Pause,
  Play,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SomaticProtocol } from '../../../types';
import { cubicEaseInOut, useBreathFrameLoop } from '../../../hooks/useBreathCycleLoop';
import {
  playBreathCue,
  playConfirmChime,
  primeVoiceAudio,
  speakCalmAnchor,
  stopSanctuaryAudio,
  stopSpeech,
} from '../../../utils/audioHaptics';
import { ExpressiveButton, ExpressiveIconButton } from '../../watch/ExpressiveControls';
import { SanctuaryAudioBar } from '../../watch/SanctuaryAudioBar';
import { CurvedEdgeArc, MicroRollNumber } from '../../watch/WearPrimitives';

export interface ActiveResetPlayerProps {
  protocol: SomaticProtocol;
  titleOverride?: string;
  initialMinutes: number;
  startHr: number;
  startHrv: number;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  onFinish: (
    rating: 'calmer' | 'same' | 'extended',
    totalMin: number,
    endHr: number,
    capturedStartHr: number
  ) => void;
  onExit: () => void;
  onHaptic: (color?: string) => void;
}

function mapTargetOrbScale(targetScale: number): number {
  const norm = Math.max(0, Math.min(1, (targetScale - 0.4) / 0.6));
  return 0.74 + norm * 0.26;
}

function computeResetOrbScale(
  phases: SomaticProtocol['phases'],
  phaseIdx: number,
  phaseElapsedSec: number,
  interactiveTapAdvance?: boolean
): number {
  const len = phases.length;
  const cur = phases[phaseIdx % len];
  if (interactiveTapAdvance) return mapTargetOrbScale(cur.targetScale);
  const prev = phases[(phaseIdx - 1 + len) % len];
  const fromScale = mapTargetOrbScale(prev.targetScale);
  const toScale = mapTargetOrbScale(cur.targetScale);
  const eased = cubicEaseInOut(phaseElapsedSec / Math.max(0.5, cur.durationSec));
  return fromScale + (toScale - fromScale) * eased;
}

export const ActiveResetPlayer: React.FC<ActiveResetPlayerProps> = ({
  protocol,
  titleOverride,
  initialMinutes,
  startHr,
  startHrv,
  audioEnabled,
  onToggleAudio,
  onFinish,
  onExit,
  onHaptic,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [sessionStartHr] = useState(startHr);
  const [sessionStartHrv] = useState(startHrv);
  const [totalSeconds, setTotalSeconds] = useState(initialMinutes * 60);
  const [elapsedWholeSec, setElapsedWholeSec] = useState(0);
  const [running, setRunning] = useState(true);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [cycleCount, setCycleCount] = useState(0);
  const [phaseCountdown, setPhaseCountdown] = useState(() =>
    Math.max(1, Math.ceil(protocol.phases[0].durationSec))
  );
  const [completed, setCompleted] = useState(false);
  const [oledDim, setOledDim] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  const orbRef = useRef<HTMLDivElement | null>(null);
  const lastPhaseRef = useRef(-1);
  const elapsedRef = useRef(0);
  const phaseElapsedRef = useRef(0);
  const phaseIdxRef = useRef(0);
  const totalSecondsRef = useRef(totalSeconds);
  totalSecondsRef.current = totalSeconds;
  const audioEnabledRef = useRef(audioEnabled);
  audioEnabledRef.current = audioEnabled;
  const currentPhase = protocol.phases[phaseIdx % protocol.phases.length];

  // Clean up voice speech on unmount, pause, mute, or completion
  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  useEffect(() => {
    if (!running || completed || !audioEnabled) {
      stopSpeech();
      if (!audioEnabled || completed) setVoiceStatus(null);
    }
  }, [running, completed, audioEnabled]);

  useEffect(() => {
    if (!running || completed) return;
    if (lastPhaseRef.current !== phaseIdx) {
      lastPhaseRef.current = phaseIdx;
      playBreathCue(audioEnabled, currentPhase.type);

      if (audioEnabled) {
        if (protocol.category === 'somatic' || protocol.category === 'sensory') {
          speakCalmAnchor(`${currentPhase.label}. ${currentPhase.cue}.`, true, setVoiceStatus);
        } else if (cycleCount < 2 && currentPhase.durationSec >= 2) {
          const spoken =
            currentPhase.type === 'inhale'
              ? 'Breathe in gently, nice and slow.'
              : currentPhase.type === 'hold'
                ? 'Rest softly right here.'
                : currentPhase.type === 'exhale'
                  ? 'Now let it go, slow and easy.'
                  : '';
          if (spoken) {
            speakCalmAnchor(spoken, true, setVoiceStatus);
          }
        }
      }
    }
  }, [
    phaseIdx,
    cycleCount,
    running,
    completed,
    audioEnabled,
    protocol.category,
    currentPhase.type,
    currentPhase.label,
    currentPhase.cue,
    currentPhase.durationSec,
  ]);

  // 60fps rAF DOM orb interpolation + 1Hz integer React state updates via shared loop hook
  useBreathFrameLoop(running && !completed, (dtSec) => {
    const targetTotal = totalSecondsRef.current;
    const nextElapsed = elapsedRef.current + dtSec;
    if (nextElapsed >= targetTotal) {
      elapsedRef.current = targetTotal;
      setElapsedWholeSec(targetTotal);
      setCompleted(true);
      setOledDim(false);
      playConfirmChime(audioEnabledRef.current);
      return;
    }

    elapsedRef.current = nextElapsed;
    const nextWholeSec = Math.floor(nextElapsed);
    setElapsedWholeSec((prev) => (prev === nextWholeSec ? prev : nextWholeSec));

    let activePhase = protocol.phases[phaseIdxRef.current % protocol.phases.length];
    if (!protocol.interactiveTapAdvance) {
      const nextPhaseElapsed = phaseElapsedRef.current + dtSec;
      if (nextPhaseElapsed >= activePhase.durationSec) {
        const nextIdx = (phaseIdxRef.current + 1) % protocol.phases.length;
        phaseIdxRef.current = nextIdx;
        phaseElapsedRef.current = 0;
        activePhase = protocol.phases[nextIdx];
        setPhaseIdx(nextIdx);
        if (nextIdx === 0) {
          setCycleCount((c) => c + 1);
        }
      } else {
        phaseElapsedRef.current = nextPhaseElapsed;
      }
    }

    const nextCountdown = Math.max(1, Math.ceil(activePhase.durationSec - phaseElapsedRef.current));
    setPhaseCountdown((prev) => (prev === nextCountdown ? prev : nextCountdown));

    if (orbRef.current) {
      const scale = prefersReducedMotion
        ? 1
        : computeResetOrbScale(
            protocol.phases,
            phaseIdxRef.current,
            phaseElapsedRef.current,
            protocol.interactiveTapAdvance
          );
      orbRef.current.style.transform = `scale(${scale.toFixed(4)})`;
    }
  });

  const progress = Math.min(1, elapsedWholeSec / Math.max(1, totalSeconds));
  const remaining = Math.max(0, totalSeconds - elapsedWholeSec);
  const remMin = Math.floor(remaining / 60);
  const remSec = remaining % 60;

  const hrDrop = Math.round(
    progress * Math.min(8, Math.max(3, Math.round((sessionStartHr - 56) * 0.25) + 3))
  );
  const liveHr = Math.max(54, sessionStartHr - hrDrop);
  const liveHrv = Math.min(95, sessionStartHrv + Math.round(progress * 6));
  const initialOrbScale = prefersReducedMotion
    ? 1
    : computeResetOrbScale(
        protocol.phases,
        phaseIdxRef.current,
        phaseElapsedRef.current,
        protocol.interactiveTapAdvance
      );
  const savedMinutes = Math.max(
    1,
    Math.round(
      (protocol.interactiveTapAdvance ? Math.max(60, elapsedWholeSec) : totalSeconds) / 60
    )
  );
  const isLastInteractiveStep =
    Boolean(protocol.interactiveTapAdvance) && phaseIdx === protocol.phases.length - 1;

  const handleCompleteNow = () => {
    onHaptic('#63D4A3');
    stopSpeech();
    setOledDim(false);
    setCompleted(true);
    playConfirmChime(audioEnabledRef.current);
  };

  if (completed) {
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center bg-[#0D100F] px-9 text-center">
        <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full border border-[#63D4A3]/50 bg-[#152920] text-[#63D4A3]">
          <Sparkles className="h-6 w-6" />
        </div>
        <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#63D4A3]">
          Routine Complete
        </p>
        <h3 className="mt-0.5 text-[17px] font-bold text-[#F4F6F5]">
          {titleOverride || protocol.name}
        </h3>
        <p className="mt-1 font-mono text-[11.5px] text-[#D1D6D4] tabular-nums">
          {`HR ${sessionStartHr} → ${liveHr} bpm · HRV ${liveHrv} ms`}
        </p>

        <p className="mt-3.5 text-[11px] font-medium text-[#9CA3A0]">How does your body feel?</p>
        <div className="mt-2.5 flex w-full max-w-[244px] flex-col gap-2">
          <ExpressiveButton
            variant="filled"
            size="md"
            fullWidth
            className="font-bold"
            onClick={() => {
              onHaptic();
              onFinish('calmer', savedMinutes, liveHr, sessionStartHr);
            }}
          >
            Calmer
          </ExpressiveButton>
          <div className="grid grid-cols-2 gap-2">
            <ExpressiveButton
              variant="outlined"
              size="sm"
              fullWidth
              onClick={() => {
                onHaptic();
                onFinish('same', savedMinutes, liveHr, sessionStartHr);
              }}
            >
              Same
            </ExpressiveButton>
            <ExpressiveButton
              variant="blue"
              size="sm"
              fullWidth
              onClick={() => {
                onHaptic();
                const nextTotal = Math.max(totalSeconds, Math.ceil(elapsedRef.current)) + 60;
                setTotalSeconds(nextTotal);
                if (protocol.interactiveTapAdvance && phaseIdxRef.current >= protocol.phases.length - 1) {
                  phaseIdxRef.current = 0;
                  phaseElapsedRef.current = 0;
                  setPhaseIdx(0);
                  setPhaseCountdown(Math.max(1, Math.ceil(protocol.phases[0].durationSec)));
                }
                setCompleted(false);
                setRunning(true);
              }}
            >
              Extend +1m
            </ExpressiveButton>
          </div>
          <ExpressiveButton
            variant="text"
            size="xs"
            className="mx-auto text-[#9CA3A0]"
            onClick={() => {
              onHaptic();
              stopSanctuaryAudio();
              onExit();
            }}
          >
            Exit without saving
          </ExpressiveButton>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`animate-radial-reveal relative flex h-full w-full flex-col items-center justify-between px-10 pb-8 pt-7 text-center transition-colors duration-300 ${
        oledDim ? 'bg-black' : 'bg-[#0D100F]'
      }`}
    >
      {/* Outer Bezel Progress Arc */}
      <CurvedEdgeArc
        startAngle={0}
        endAngle={359.5}
        progress={progress}
        radius={196}
        strokeWidth={oledDim ? 3 : 4}
        color={oledDim ? 'rgba(99,212,163,0.68)' : protocol.accent}
        trackColor={oledDim ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.09)'}
      />

      {/* Top Info Row */}
      <div className="relative z-10 flex flex-col items-center">
        <p className={`text-[11px] font-semibold ${oledDim ? 'text-[#8FA89D]' : 'text-[#D1D6D4]'}`}>
          {oledDim ? 'OLED Dim · Audio & Haptics Active' : titleOverride || protocol.name}
        </p>
        <p
          className={`font-mono text-[12.5px] font-bold tabular-nums ${
            oledDim ? 'text-[#85A998]' : 'text-[#63D4A3]'
          }`}
        >
          {`${remMin}:${String(remSec).padStart(2, '0')} remaining`}
        </p>
      </div>

      {/* Dedicated Screen Reader Phase Live Region */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {`${currentPhase.label}. ${currentPhase.cue}`}
      </div>

      {/* Sanctuary Mint Breathing Ring */}
      <button
        type="button"
        onClick={() => {
          primeVoiceAudio();
          if (protocol.interactiveTapAdvance) {
            if (isLastInteractiveStep) {
              handleCompleteNow();
              return;
            }
            onHaptic();
            const nextIdx = (phaseIdxRef.current + 1) % protocol.phases.length;
            phaseIdxRef.current = nextIdx;
            phaseElapsedRef.current = 0;
            const nextPhase = protocol.phases[nextIdx];
            setPhaseIdx(nextIdx);
            setPhaseCountdown(Math.max(1, Math.ceil(nextPhase.durationSec)));
            if (orbRef.current) {
              orbRef.current.style.transform = `scale(${
                prefersReducedMotion ? 1 : mapTargetOrbScale(nextPhase.targetScale)
              })`;
            }
          } else {
            onHaptic();
            setRunning((r) => !r);
          }
        }}
        aria-label={
          protocol.interactiveTapAdvance
            ? isLastInteractiveStep
              ? `${currentPhase.label}. Tap to finish grounding routine`
              : `${currentPhase.label}. Tap to advance to next grounding step`
            : running
              ? `${currentPhase.label}. Pause breathing session`
              : `${currentPhase.label}. Resume breathing session`
        }
        className="relative z-10 flex h-[144px] w-[144px] items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/75 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D100F]"
      >
        <div
          ref={orbRef}
          className="absolute inset-0 rounded-full border will-change-transform"
          style={{
            borderColor: oledDim ? 'rgba(99,212,163,0.45)' : protocol.accent,
            background: oledDim
              ? 'transparent'
              : `radial-gradient(circle, ${protocol.accent}24 0%, ${protocol.accent}06 72%)`,
            transform: `scale(${initialOrbScale.toFixed(4)})`,
          }}
        />
        <div className="relative z-10 flex flex-col items-center px-3">
          <span
            className="text-[10px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: oledDim ? '#8FA89D' : protocol.accent }}
          >
            {currentPhase.label}
          </span>
          {!protocol.interactiveTapAdvance && (
            <span
              className={`mt-0.5 font-mono text-[36px] font-bold leading-none tabular-nums ${
                oledDim ? 'text-[#9CB3A9]' : 'text-[#F4F6F5]'
              }`}
            >
              {phaseCountdown}
            </span>
          )}
          {!oledDim && (
            <span className="mt-1 text-[10px] leading-tight text-[#D1D6D4]">
              {currentPhase.cue}
            </span>
          )}
          {protocol.interactiveTapAdvance && (
            <span className="mt-1.5 text-[10px] font-semibold text-[#93BBE0]">
              {isLastInteractiveStep ? 'Tap ring to finish' : 'Tap ring for next'}
            </span>
          )}
        </div>
      </button>

      {/* Sanctuary Ambient Audio Strip (hidden in OLED dim mode to minimize pixel burn) */}
      <div className={`relative z-10 w-full max-w-[254px] ${oledDim ? 'invisible h-8' : ''}`}>
        <SanctuaryAudioBar
          autoPlay={false}
          audioEnabled={audioEnabled}
          compact
          onHaptic={onHaptic}
        />
      </div>

      {/* Bottom Live Biofeedback & Controls */}
      <div className="relative z-10 flex flex-col items-center gap-1.5">
        {voiceStatus && audioEnabled && !oledDim && (
          <p role="status" aria-live="polite" className="text-[8.5px] font-medium text-[#9CA3A0]">
            {voiceStatus}
          </p>
        )}

        <div
          className={`font-mono text-[10px] tabular-nums ${
            oledDim ? 'text-[#8FA89D]' : 'text-[#9CA3A0]'
          }`}
        >
          <span>HR </span>
          <MicroRollNumber value={liveHr} />
          <span> bpm</span>
          {hrDrop > 0 && (
            <span className={oledDim ? 'text-[#85A998]' : 'text-[#63D4A3]'}>{` (−${hrDrop})`}</span>
          )}
          {' · HRV '}
          <MicroRollNumber value={liveHrv} />
          <span> ms</span>
        </div>

        <div className="flex items-center gap-1.5">
          <ExpressiveIconButton
            variant="outlined"
            size={36}
            ariaLabel="Exit routine"
            onClick={() => {
              onHaptic();
              stopSpeech();
              onExit();
            }}
          >
            <ArrowLeft className="h-4 w-4" />
          </ExpressiveIconButton>

          <ExpressiveIconButton
            variant="filled"
            size={40}
            toggled={running}
            surfaceColor={oledDim ? '#152920' : '#63D4A3'}
            accentColor={oledDim ? '#8FA89D' : '#0B1A13'}
            borderColor={oledDim ? '#2A4D3D' : 'transparent'}
            ariaLabel={running ? 'Pause routine' : 'Resume routine'}
            onClick={() => {
              primeVoiceAudio();
              onHaptic();
              setRunning((r) => !r);
            }}
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
          </ExpressiveIconButton>

          <ExpressiveIconButton
            variant="outlined"
            size={36}
            toggled={audioEnabled}
            ariaLabel="Toggle voice and breath chimes"
            onClick={() => {
              primeVoiceAudio();
              onHaptic();
              onToggleAudio();
            }}
          >
            {audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </ExpressiveIconButton>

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
            {oledDim ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </ExpressiveIconButton>

          {protocol.interactiveTapAdvance && (
            <ExpressiveIconButton
              variant="tonal"
              size={36}
              surfaceColor="#152920"
              accentColor="#63D4A3"
              borderColor="rgba(99,212,163,0.45)"
              ariaLabel="Finish grounding routine and save"
              title="Complete & Save"
              onClick={handleCompleteNow}
            >
              <Check className="h-4 w-4 stroke-[2.5]" />
            </ExpressiveIconButton>
          )}
        </div>
      </div>
    </div>
  );
};
