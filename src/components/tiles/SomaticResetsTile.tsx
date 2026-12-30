import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  Check,
  Clock,
  Heart,
  Meh,
  Mic,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  Sun,
  Timer,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  GRATITUDE_QUICK_CHIPS,
  SIMULATED_VOICE_GRATITUDES,
  SOMATIC_PROTOCOLS,
} from '../../data/seedData';
import {
  LiveBiometrics,
  MoodEntry,
  RulerQuadrant,
  ScheduledRoutine,
  SomaticProtocol,
} from '../../types';
import {
  playBreathCue,
  playConfirmChime,
  primeVoiceAudio,
  speakCalmAnchor,
  stopSanctuaryAudio,
  stopSpeech,
} from '../../utils/audioHaptics';
import { SanctuaryAudioBar } from '../watch/SanctuaryAudioBar';
import {
  CurvedEdgeArc,
  CurvedTimeText,
  EdgeActionButton,
  MicroRollNumber,
  WearScrollColumn,
} from '../watch/WearPrimitives';
import {
  ExpressiveButton,
  ExpressiveChip,
  ExpressiveIconButton,
  ExpressiveSegmentButton,
} from '../watch/ExpressiveControls';

export type SomaticSubView =
  | { type: 'home' }
  | { type: 'player'; protocol: SomaticProtocol; durationMin: number; titleOverride?: string }
  | { type: 'gratitude' }
  | { type: 'new-routine' };

interface SomaticResetsTileProps {
  timeText: string;
  biometrics: LiveBiometrics;
  latestMood?: MoodEntry;
  scheduledRoutines: ScheduledRoutine[];
  durationMin: number;
  audioEnabled: boolean;
  externalSubView: SomaticSubView | null;
  onConsumeExternalSubView: () => void;
  onChangeDuration: (mins: number) => void;
  onToggleAudio: () => void;
  onLaunchPanic: () => void;
  onCompleteReset: (params: {
    protocolId: string;
    protocolName: string;
    durationMin: number;
    startHr: number;
    endHr: number;
    shiftRating: 'calmer' | 'same' | 'extended';
  }) => void;
  onSaveGratitude: (text: string, tag: string) => void;
  onAddRoutine: (routine: Omit<ScheduledRoutine, 'id' | 'active'>) => void;
  onToggleRoutine: (id: string) => void;
  onSubViewChange?: (active: boolean) => void;
  crownDelta: { seq: number; delta: number };
  onScrollReport: (ratio: number, hasOverflow: boolean) => void;
  onHaptic: (color?: string) => void;
  backSignal?: number;
}

// Exact 5 duration presets shown in the companion smartphone Routines screen
const DURATIONS = [1, 2, 3, 5, 8] as const;

interface ActiveCheckInContext {
  accent: string;
  surface: string;
  border: string;
  headline: string;
  body: string;
  preferredTag: ScheduledRoutine['tag'];
  highlightGratitude: boolean;
  highlightPanic: boolean;
}

function getAdaptiveContext(quadrant: RulerQuadrant): ActiveCheckInContext {
  switch (quadrant) {
    case 'blue':
      return {
        accent: '#93BBE0',
        surface: '#161F27',
        border: '#2B4359',
        headline: 'Restorative & low-friction routines prioritized',
        body: 'Gentle pacing, Reset Duration controls, and a low-friction Gratitude Capture prompt are highlighted to support low energy without pressure.',
        preferredTag: 'Restorative',
        highlightGratitude: true,
        highlightPanic: false,
      };
    case 'red':
      return {
        accent: '#E89B8C',
        surface: '#241918',
        border: '#5A342E',
        headline: 'De-escalation & slow exhale prioritized',
        body: 'Voice Panic Anchor and parasympathetic exhale sequences are highlighted to gently lower autonomic arousal right away.',
        preferredTag: 'De-escalation',
        highlightGratitude: false,
        highlightPanic: true,
      };
    case 'yellow':
      return {
        accent: '#E8C96D',
        surface: '#231F14',
        border: '#524622',
        headline: 'Steady focus & gratitude anchor prioritized',
        body: 'Coherent pacing and a quick Gratitude Capture are highlighted to channel positive momentum without burnout.',
        preferredTag: 'Focus',
        highlightGratitude: true,
        highlightPanic: false,
      };
    case 'green':
    default:
      return {
        accent: '#8FD8B5',
        surface: '#15221C',
        border: '#2A4D3D',
        headline: 'Restorative balance & resonance prioritized',
        body: 'Gentle pacing, Reset Duration controls, and Gratitude Capture are highlighted to protect your calm baseline.',
        preferredTag: 'Grounding',
        highlightGratitude: true,
        highlightPanic: false,
      };
  }
}

/* ============================================================================
 * Main Routines / Somatic Resets Tile
 * ==========================================================================*/
export const SomaticResetsTile: React.FC<SomaticResetsTileProps> = ({
  timeText,
  biometrics,
  latestMood,
  scheduledRoutines,
  durationMin,
  audioEnabled,
  externalSubView,
  onConsumeExternalSubView,
  onChangeDuration,
  onToggleAudio,
  onLaunchPanic,
  onCompleteReset,
  onSaveGratitude,
  onAddRoutine,
  onToggleRoutine,
  onSubViewChange,
  crownDelta,
  onScrollReport,
  onHaptic,
  backSignal = 0,
}) => {
  const [subView, setSubView] = useState<SomaticSubView>({ type: 'home' });
  const [dialBoundBounce, setDialBoundBounce] = useState<'min' | 'max' | null>(null);
  const dialBounceTimerRef = useRef<number | null>(null);

  const triggerDialBound = (edge: 'min' | 'max') => {
    setDialBoundBounce(null);
    requestAnimationFrame(() => setDialBoundBounce(edge));
    if (dialBounceTimerRef.current) window.clearTimeout(dialBounceTimerRef.current);
    dialBounceTimerRef.current = window.setTimeout(() => setDialBoundBounce(null), 190);
  };

  useEffect(() => {
    return () => {
      if (dialBounceTimerRef.current) window.clearTimeout(dialBounceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (externalSubView) {
      setSubView(externalSubView);
      onConsumeExternalSubView();
    }
  }, [externalSubView, onConsumeExternalSubView]);

  useEffect(() => {
    onSubViewChange?.(subView.type !== 'home');
    if (subView.type !== 'player') {
      stopSpeech();
    }
    if (subView.type === 'home') {
      stopSanctuaryAudio();
    }
  }, [subView, onSubViewChange]);

  const subViewTypeRef = useRef(subView.type);
  subViewTypeRef.current = subView.type;

  useEffect(() => {
    if (backSignal > 0 && subViewTypeRef.current !== 'home') {
      stopSpeech();
      stopSanctuaryAudio();
      setSubView({ type: 'home' });
    }
  }, [backSignal]);

  const activeEmotion = latestMood?.emotion || 'Tired';
  const activeQuadrant: RulerQuadrant = latestMood?.quadrant || 'blue';
  const adaptive = getAdaptiveContext(activeQuadrant);
  const activeRoutineCount = scheduledRoutines.filter((r) => r.active).length;

  // Sub-view 2: Active Somatic / Routine Player
  if (subView.type === 'player') {
    return (
      <ActiveResetPlayer
        protocol={subView.protocol}
        titleOverride={subView.titleOverride}
        initialMinutes={subView.durationMin}
        startHr={biometrics.hr}
        startHrv={biometrics.hrv}
        audioEnabled={audioEnabled}
        onToggleAudio={onToggleAudio}
        onFinish={(shiftRating, totalMin, endHr, capturedStartHr) => {
          stopSanctuaryAudio();
          onCompleteReset({
            protocolId: subView.protocol.id,
            protocolName: subView.titleOverride || subView.protocol.name,
            durationMin: totalMin,
            startHr: capturedStartHr,
            endHr,
            shiftRating,
          });
          setSubView({ type: 'home' });
        }}
        onExit={() => {
          stopSanctuaryAudio();
          setSubView({ type: 'home' });
        }}
        onHaptic={onHaptic}
      />
    );
  }

  // Sub-view 3: Gratitude Capture (matching companion app)
  if (subView.type === 'gratitude') {
    return (
      <GratitudeCaptureView
        timeText={timeText}
        activeEmotion={activeEmotion}
        durationMin={durationMin}
        audioEnabled={audioEnabled}
        crownDelta={crownDelta}
        onScrollReport={onScrollReport}
        onSave={(text, tag) => {
          stopSanctuaryAudio();
          onSaveGratitude(text, tag);
          setSubView({ type: 'home' });
        }}
        onBack={() => {
          stopSanctuaryAudio();
          setSubView({ type: 'home' });
        }}
        onHaptic={onHaptic}
      />
    );
  }

  // Sub-view 4: + New Routine Composer
  if (subView.type === 'new-routine') {
    return (
      <NewRoutineView
        timeText={timeText}
        defaultDuration={durationMin}
        crownDelta={crownDelta}
        onScrollReport={onScrollReport}
        onSave={(routine) => {
          onAddRoutine(routine);
          playConfirmChime(audioEnabled);
          setSubView({ type: 'home' });
        }}
        onCancel={() => setSubView({ type: 'home' })}
        onHaptic={onHaptic}
      />
    );
  }

  const ActiveIcon =
    activeQuadrant === 'red'
      ? Activity
      : activeQuadrant === 'yellow'
      ? Sun
      : activeQuadrant === 'green'
      ? Heart
      : Meh;

  return (
    <div className="relative h-full w-full bg-[#121514]">
      <CurvedTimeText timeText={timeText} label="Routines" />

      <WearScrollColumn
        crownDelta={crownDelta}
        onScrollReport={onScrollReport}
        paddingTopClass="pt-[46px]"
        paddingBottomClass="pb-[66px]"
      >
        <div className="flex flex-col gap-3">
          {/* Top Title Subtitle + Mint "+ New Routine" Button */}
          <div className="flex flex-col items-center text-center">
            <p className="text-[10px] font-medium text-[#9CA3A0]">
              Somatic Sequences · Reset Duration
            </p>
            <ExpressiveButton
              variant="filled"
              size="sm"
              leadingIcon={<Plus className="h-3.5 w-3.5 stroke-[2.5]" />}
              className="mt-2 font-bold"
              onClick={() => {
                onHaptic('#63D4A3');
                setSubView({ type: 'new-routine' });
              }}
            >
              New Routine
            </ExpressiveButton>
          </div>

          {/* 1. Adaptive Active Check-In Context Card */}
          <div
            className="rounded-[20px] border p-3 text-left"
            style={{
              backgroundColor: adaptive.surface,
              borderColor: adaptive.border,
            }}
          >
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold" style={{ color: adaptive.accent }}>
              <ActiveIcon className="h-3.5 w-3.5 shrink-0" />
              <span>{`Active check-in: ${activeEmotion}`}</span>
            </div>
            <p
              className="mt-1 text-[11.5px] font-bold leading-snug"
              style={{ color: adaptive.accent }}
            >
              {adaptive.headline}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-[#D1D6D4]">
              {adaptive.body}
            </p>
          </div>

          {/* 2. Reset Duration & Quick Modules Card */}
          <div className="rounded-[22px] border border-[#2B312F] bg-[#181C1B] p-3">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1.5">
                <Timer className="h-3.5 w-3.5 text-[#63D4A3]" />
                <span className="text-[12px] font-bold text-[#F4F6F5]">Reset Duration</span>
              </div>
              <span className="text-[9.5px] text-[#9CA3A0]">Applies below</span>
            </div>

            {/* Exact 5 duration pills: 1 min, 2 min, 3 min, 5 min, 8 min */}
            <div
              className={`mt-2 grid grid-cols-5 gap-1 ${
                dialBoundBounce === 'min'
                  ? 'animate-bounce-top'
                  : dialBoundBounce === 'max'
                  ? 'animate-bounce-bottom'
                  : ''
              }`}
            >
              {DURATIONS.map((m) => {
                const active = m === durationMin;
                return (
                  <ExpressiveSegmentButton
                    key={m}
                    selected={active}
                    selectedBg="#63D4A3"
                    selectedColor="#0B1A13"
                    selectedBorder="#63D4A3"
                    idleBg="#202523"
                    idleColor="#D1D6D4"
                    idleBorder="#2E3532"
                    selectedRadius="10px"
                    idleRadius="999px"
                    className="min-h-[32px] font-mono text-[10.5px] tabular-nums"
                    onClick={() => {
                      onHaptic('#63D4A3');
                      if (m === durationMin && m === DURATIONS[0]) {
                        triggerDialBound('min');
                      } else if (m === durationMin && m === DURATIONS[DURATIONS.length - 1]) {
                        triggerDialBound('max');
                      }
                      onChangeDuration(m);
                    }}
                  >
                    {`${m}m`}
                  </ExpressiveSegmentButton>
                );
              })}
            </div>

            <div className="my-2.5 border-t border-[#2B312F]" />

            {/* Side-by-Side Quick Modules: Voice Panic Anchor & Gratitude Capture */}
            <div className="grid grid-cols-2 gap-1.5">
              <ExpressiveSegmentButton
                selected={adaptive.highlightPanic}
                selectedBg="#2A1B19"
                selectedColor="#F4F6F5"
                selectedBorder="rgba(232, 155, 140, 0.75)"
                idleBg="#202523"
                idleColor="#F4F6F5"
                idleBorder="#2E3532"
                selectedRadius="14px"
                idleRadius="18px"
                className="min-h-[42px] gap-1.5 px-2 py-1.5 text-left"
                onClick={() => {
                  primeVoiceAudio();
                  onHaptic('#F0B0A3');
                  onLaunchPanic();
                }}
              >
                <ShieldAlert
                  className={`h-3.5 w-3.5 shrink-0 ${
                    adaptive.highlightPanic ? 'text-[#E89B8C]' : 'text-[#D1D6D4]'
                  }`}
                />
                <span className="text-[10.5px] font-semibold leading-tight">
                  Voice Panic Anchor
                </span>
              </ExpressiveSegmentButton>

              <ExpressiveSegmentButton
                selected={adaptive.highlightGratitude}
                selectedBg="#18222B"
                selectedColor="#F4F6F5"
                selectedBorder="#4B79A1"
                idleBg="#202523"
                idleColor="#F4F6F5"
                idleBorder="#2E3532"
                selectedRadius="14px"
                idleRadius="18px"
                className="min-h-[42px] gap-1.5 px-2 py-1.5 text-left"
                onClick={() => {
                  onHaptic('#B0CCE5');
                  setSubView({ type: 'gratitude' });
                }}
              >
                <Heart
                  className={`h-3.5 w-3.5 shrink-0 ${
                    adaptive.highlightGratitude ? 'text-[#93BBE0]' : 'text-[#D1D6D4]'
                  }`}
                />
                <span className="text-[10.5px] font-semibold leading-tight">
                  Gratitude Capture
                </span>
              </ExpressiveSegmentButton>
            </div>
          </div>

          {/* 3. Scheduled Routines Section */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between px-1">
              <h3 className="text-[12px] font-bold text-[#F4F6F5]">Scheduled Routines</h3>
              <span className="font-mono text-[9.5px] text-[#9CA3A0] tabular-nums">
                {`${activeRoutineCount} active · ${scheduledRoutines.length} total`}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {scheduledRoutines.map((routine, idx) => {
                const isPrioritized =
                  routine.tag === adaptive.preferredTag || (idx === 0 && routine.active);
                const proto =
                  SOMATIC_PROTOCOLS.find((p) => p.id === routine.protocolId) ||
                  SOMATIC_PROTOCOLS[0];

                return (
                  <div
                    key={routine.id}
                    className="rounded-[20px] border p-3 transition-colors"
                    style={{
                      backgroundColor: '#181C1B',
                      borderColor: isPrioritized && routine.active ? adaptive.border : '#2B312F',
                    }}
                  >
                    {isPrioritized && routine.active && (
                      <span
                        className="mb-1.5 inline-block rounded-full border px-2 py-0.5 text-[9px] font-semibold"
                        style={{
                          color: adaptive.accent,
                          borderColor: adaptive.border,
                          backgroundColor: adaptive.surface,
                        }}
                      >
                        {`Prioritized for ${activeEmotion} · ${routine.tag}`}
                      </span>
                    )}

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-bold text-[#F4F6F5]">
                          {routine.name}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1 text-[9.5px] text-[#9CA3A0]">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span className="truncate">
                            {`${routine.timeLabel} · ${routine.daysLabel} · ${routine.durationMin}m`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <ExpressiveChip
                        label={routine.active ? 'Scheduled' : 'Paused'}
                        selected={routine.active}
                        size="xs"
                        leadingDotColor={routine.active ? '#63D4A3' : '#565E5B'}
                        selectedSurface="#202523"
                        selectedBorder="#2E3532"
                        accentColor="#E5E9E7"
                        onClick={() => {
                          onHaptic('#63D4A3');
                          onToggleRoutine(routine.id);
                        }}
                      />

                      <ExpressiveButton
                        variant="tonal"
                        size="xs"
                        surfaceColor="rgba(99, 212, 163, 0.15)"
                        accentColor="#63D4A3"
                        borderColor="rgba(99, 212, 163, 0.4)"
                        leadingIcon={<Play className="h-2.5 w-2.5 fill-current" />}
                        onClick={() => {
                          primeVoiceAudio();
                          onHaptic(proto.accent);
                          setSubView({
                            type: 'player',
                            protocol: proto,
                            durationMin: routine.durationMin,
                            titleOverride: routine.name,
                          });
                        }}
                      >
                        Start
                      </ExpressiveButton>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Integrated Routine Modules (Somatic Sequences) */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between px-1">
              <h3 className="text-[12px] font-bold text-[#F4F6F5]">Routine Modules</h3>
              <span className="font-mono text-[9.5px] text-[#63D4A3] tabular-nums">
                {`${durationMin} min preset`}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {SOMATIC_PROTOCOLS.map((proto) => (
                <button
                  key={proto.id}
                  type="button"
                  onClick={() => {
                    primeVoiceAudio();
                    onHaptic(proto.accent);
                    setSubView({ type: 'player', protocol: proto, durationMin });
                  }}
                  className="wear-press flex min-h-[52px] w-full items-center justify-between rounded-[20px] border border-[#2B312F] bg-[#181C1B] px-3.5 py-2 text-left transition-colors hover:bg-[#202523] active:scale-[0.93] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/75"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate text-[12.5px] font-semibold text-[#F4F6F5]">
                      {proto.name}
                    </p>
                    <p className="truncate text-[10px] text-[#9CA3A0]">{proto.shortSubtitle}</p>
                  </div>
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                    style={{ backgroundColor: `${proto.accent}20`, color: proto.accent }}
                  >
                    <Wind className="h-4 w-4" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </WearScrollColumn>
    </div>
  );
};


/* ============================================================================
 * Gratitude Capture View — Exact Match to Companion Video (00:08 - 00:09)
 * ==========================================================================*/
interface GratitudeCaptureViewProps {
  timeText: string;
  activeEmotion: string;
  durationMin: number;
  audioEnabled: boolean;
  crownDelta: { seq: number; delta: number };
  onScrollReport: (ratio: number, hasOverflow: boolean) => void;
  onSave: (text: string, tag: string) => void;
  onBack: () => void;
  onHaptic: (color?: string) => void;
}

const GratitudeCaptureView: React.FC<GratitudeCaptureViewProps> = ({
  timeText,
  activeEmotion,
  durationMin,
  audioEnabled,
  crownDelta,
  onScrollReport,
  onSave,
  onBack,
  onHaptic,
}) => {
  const [text, setText] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('Quiet Moment');
  const [listening, setListening] = useState(false);
  const [promptIdx, setPromptIdx] = useState(0);
  const micTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (micTimerRef.current) window.clearTimeout(micTimerRef.current);
      stopSanctuaryAudio();
    };
  }, []);

  const handleMicTap = () => {
    onHaptic();
    if (listening) {
      if (micTimerRef.current) window.clearTimeout(micTimerRef.current);
      setListening(false);
      return;
    }
    setListening(true);
    micTimerRef.current = window.setTimeout(() => {
      micTimerRef.current = null;
      const sample = SIMULATED_VOICE_GRATITUDES[promptIdx % SIMULATED_VOICE_GRATITUDES.length];
      setText(sample.text);
      setSelectedTag(sample.tag);
      setPromptIdx((i) => i + 1);
      setListening(false);
      playConfirmChime(audioEnabled);
    }, 1100);
  };

  const handleSave = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onHaptic();
    playConfirmChime(audioEnabled);
    onSave(trimmed, selectedTag);
  };

  return (
    <div className="animate-radial-reveal relative h-full w-full bg-[#121514]">
      <CurvedTimeText timeText={timeText} label="Gratitude" />

      <WearScrollColumn
        crownDelta={crownDelta}
        onScrollReport={onScrollReport}
        paddingTopClass="pt-[46px]"
        paddingBottomClass="pb-[76px]"
      >
        <div className="mx-auto flex w-full max-w-[292px] flex-col gap-2 text-left">
          {/* Header Row: Circular-safe centered header so title & Close (X) stay cleanly inside the bezel */}
          <div className="mx-auto flex w-full max-w-[224px] items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-mono text-[9.5px] text-[#9CA3A0] tabular-nums">
                {`For ${activeEmotion} · ${durationMin} min`}
              </p>
              <h3 className="truncate text-[13.5px] font-bold text-[#F4F6F5]">Gratitude Capture</h3>
            </div>
            <ExpressiveIconButton
              variant="outlined"
              size={32}
              ariaLabel="Close Gratitude Capture"
              onClick={() => {
                onHaptic();
                onBack();
              }}
            >
              <X className="h-3.5 w-3.5" />
            </ExpressiveIconButton>
          </div>

          {/* Soothing Sanctuary Ambient Audio Bar */}
          <SanctuaryAudioBar autoPlay={audioEnabled} audioEnabled={audioEnabled} compact onHaptic={onHaptic} />

          {/* Companion Prompt Copy */}
          <p className="px-0.5 text-[9.5px] leading-snug text-[#D1D6D4]">
            Capture one concrete moment, person, or steady anchor from today. Saving adds a
            Grateful entry directly to your Mood Log.
          </p>

          {/* Dark Textarea matching video */}
          <textarea
            id="gratitude-note-input"
            aria-label="Gratitude note"
            data-no-swipe
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Today I'm grateful for..."
            className="w-full resize-none rounded-[16px] border border-[#2E3532] bg-[#0F1211] p-2 text-[11.5px] leading-snug text-[#F4F6F5] placeholder-[#7B8480] focus:border-[#63D4A3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/65"
          />

          {/* Watch-Friendly Voice Dictation + Quick Anchor Chips */}
          <div className="flex items-center justify-between gap-2">
            <ExpressiveChip
              label={listening ? 'Listening…' : 'Voice Note'}
              selected={listening}
              size="sm"
              icon={<Mic className="h-3 w-3 text-[#63D4A3]" />}
              onClick={handleMicTap}
            />
            <span className="text-[9.5px] text-[#9CA3A0]">or tap anchor:</span>
          </div>

          <div className="mx-auto flex w-full max-w-[266px] flex-wrap justify-center gap-1">
            {GRATITUDE_QUICK_CHIPS.map((chip) => {
              const isSelected = selectedTag === chip && text.length > 0;
              return (
                <ExpressiveChip
                  key={chip}
                  label={chip}
                  selected={isSelected}
                  showCheckOnSelect
                  size="xs"
                  onClick={() => {
                    onHaptic();
                    setSelectedTag(chip);
                    setText(`Grateful for a steady moment of ${chip.toLowerCase()} today.`);
                  }}
                />
              );
            })}
          </div>
        </div>
      </WearScrollColumn>

      {/* Pinned Bottom Mint CTA matching video ("✓ Save Gratitude to Mood Log") */}
      <EdgeActionButton
        onClick={handleSave}
        disabled={text.trim().length === 0}
        label="Save Gratitude to Log"
        icon={<Check className="h-3.5 w-3.5 stroke-[2.5]" />}
        variant="emerald"
      />
    </div>
  );
};

/* ============================================================================
 * + New Routine Composer Sub-View
 * ==========================================================================*/
interface NewRoutineViewProps {
  timeText: string;
  defaultDuration: number;
  crownDelta: { seq: number; delta: number };
  onScrollReport: (ratio: number, hasOverflow: boolean) => void;
  onSave: (routine: Omit<ScheduledRoutine, 'id' | 'active'>) => void;
  onCancel: () => void;
  onHaptic: (color?: string) => void;
}

const ROUTINE_PRESET_NAMES = [
  'Midday Reset',
  'Evening Wind-Down',
  'Pre-Meeting Calm',
  'Deep Sleep Prep',
];
const ROUTINE_TIMES = ['7:30 AM', '12:30 PM', '5:30 PM', '8:30 PM', '10:00 PM'];
const ROUTINE_DAYS = ['Daily', 'Weekdays', 'Mon, Wed, Fri, Sun', 'Weekends'];

const NewRoutineView: React.FC<NewRoutineViewProps> = ({
  timeText,
  defaultDuration,
  crownDelta,
  onScrollReport,
  onSave,
  onCancel,
  onHaptic,
}) => {
  const [name, setName] = useState('Midday Reset');
  const [protocolId, setProtocolId] = useState(SOMATIC_PROTOCOLS[0].id);
  const [timeLabel, setTimeLabel] = useState('12:30 PM');
  const [daysLabel, setDaysLabel] = useState('Weekdays');
  const [durationMin, setDurationMin] = useState<number>(defaultDuration);
  const [tag, setTag] = useState<ScheduledRoutine['tag']>('Restorative');

  return (
    <div className="animate-radial-reveal relative h-full w-full bg-[#121514]">
      <CurvedTimeText timeText={timeText} label="New Routine" />

      <WearScrollColumn
        crownDelta={crownDelta}
        onScrollReport={onScrollReport}
        paddingTopClass="pt-[48px]"
        paddingBottomClass="pb-[84px]"
      >
        <div className="mx-auto flex w-full max-w-[296px] flex-col gap-2.5 text-left">
          <div className="mx-auto flex w-full max-w-[224px] items-center justify-between gap-2">
            <span className="truncate text-[12px] font-bold text-[#F4F6F5]">Create Routine</span>
            <ExpressiveIconButton
              variant="outlined"
              size={32}
              ariaLabel="Cancel new routine"
              onClick={() => {
                onHaptic();
                onCancel();
              }}
            >
              <X className="h-3.5 w-3.5" />
            </ExpressiveIconButton>
          </div>

          {/* Name Input + Presets */}
          <div className="rounded-[18px] border border-[#2B312F] bg-[#181C1B] p-2.5">
            <label
              htmlFor="new-routine-name-input"
              className="block text-[9.5px] font-semibold text-[#9CA3A0]"
            >
              Routine Name
            </label>
            <input
              id="new-routine-name-input"
              data-no-swipe
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-[10px] border border-[#2E3532] bg-[#121514] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#F4F6F5] focus:border-[#63D4A3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/65"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {ROUTINE_PRESET_NAMES.map((preset) => (
                <ExpressiveChip
                  key={preset}
                  label={preset}
                  selected={name === preset}
                  showCheckOnSelect
                  size="xs"
                  onClick={() => {
                    onHaptic();
                    setName(preset);
                  }}
                />
              ))}
            </div>
          </div>

          {/* Somatic Sequence Selector */}
          <div className="rounded-[18px] border border-[#2B312F] bg-[#181C1B] p-2.5">
            <p className="text-[9.5px] font-semibold text-[#9CA3A0]">Somatic Sequence</p>
            <div className="mt-1.5 flex flex-col gap-1">
              {SOMATIC_PROTOCOLS.slice(0, 4).map((p) => {
                const active = protocolId === p.id;
                return (
                  <ExpressiveSegmentButton
                    key={p.id}
                    selected={active}
                    selectedBg="#152920"
                    selectedColor="#63D4A3"
                    selectedBorder="#63D4A3"
                    idleBg="#202523"
                    idleColor="#E5E9E7"
                    idleBorder="#2E3532"
                    selectedRadius="11px"
                    idleRadius="16px"
                    className="w-full justify-between gap-2 px-2.5 py-1.5 text-left text-[10.5px]"
                    onClick={() => {
                      onHaptic();
                      setProtocolId(p.id);
                    }}
                  >
                    <span className="min-w-0 truncate">{p.name}</span>
                    <span className="shrink-0 text-[9px] font-normal opacity-80">
                      {p.shortSubtitle}
                    </span>
                  </ExpressiveSegmentButton>
                );
              })}
            </div>
          </div>

          {/* Time, Days, Duration & Focus Tag */}
          <div className="rounded-[18px] border border-[#2B312F] bg-[#181C1B] p-2.5 space-y-2">
            <div>
              <p className="text-[9.5px] font-semibold text-[#9CA3A0]">Schedule Time</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {ROUTINE_TIMES.map((t) => (
                  <ExpressiveChip
                    key={t}
                    label={t}
                    selected={timeLabel === t}
                    size="xs"
                    selectedSurface="#63D4A3"
                    selectedBorder="#63D4A3"
                    accentColor="#0B1A13"
                    className="font-mono"
                    onClick={() => {
                      onHaptic();
                      setTimeLabel(t);
                    }}
                  />
                ))}
              </div>
            </div>

            <div>
              <p className="text-[9.5px] font-semibold text-[#9CA3A0]">Days</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {ROUTINE_DAYS.map((d) => (
                  <ExpressiveChip
                    key={d}
                    label={d}
                    selected={daysLabel === d}
                    showCheckOnSelect
                    size="xs"
                    onClick={() => {
                      onHaptic();
                      setDaysLabel(d);
                    }}
                  />
                ))}
              </div>
            </div>

            <div>
              <p className="text-[9.5px] font-semibold text-[#9CA3A0]">Duration &amp; Focus</p>
              <div className="mt-1 grid grid-cols-5 gap-1">
                {DURATIONS.map((m) => (
                  <ExpressiveSegmentButton
                    key={m}
                    selected={durationMin === m}
                    selectedBg="#63D4A3"
                    selectedColor="#0B1A13"
                    selectedBorder="#63D4A3"
                    idleBg="#202523"
                    idleColor="#D1D6D4"
                    idleBorder="#2E3532"
                    selectedRadius="9px"
                    idleRadius="999px"
                    className="py-1 font-mono text-[9.5px]"
                    onClick={() => {
                      onHaptic();
                      setDurationMin(m);
                    }}
                  >
                    {`${m}m`}
                  </ExpressiveSegmentButton>
                ))}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {(['Restorative', 'Grounding', 'De-escalation', 'Focus'] as const).map((t) => (
                  <ExpressiveChip
                    key={t}
                    label={t}
                    selected={tag === t}
                    showCheckOnSelect
                    size="xs"
                    onClick={() => {
                      onHaptic();
                      setTag(t);
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </WearScrollColumn>

      <EdgeActionButton
        onClick={() => {
          if (!name.trim()) return;
          onHaptic();
          onSave({
            name: name.trim(),
            protocolId,
            timeLabel,
            daysLabel,
            durationMin,
            tag,
          });
        }}
        disabled={!name.trim()}
        label="Save Routine"
        icon={<Check className="h-3.5 w-3.5 stroke-[2.5]" />}
        variant="emerald"
      />
    </div>
  );
};

/* ============================================================================
 * Active Full-Screen Somatic Reset Player (Harmonized with WELLBE+ Sanctuary)
 * ==========================================================================*/
interface ActiveResetPlayerProps {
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
  const rawRatio = Math.min(1, Math.max(0, phaseElapsedSec / Math.max(0.5, cur.durationSec)));
  const eased =
    rawRatio < 0.5
      ? 4 * rawRatio * rawRatio * rawRatio
      : 1 - Math.pow(-2 * rawRatio + 2, 3) / 2;
  return fromScale + (toScale - fromScale) * eased;
}

const ActiveResetPlayer: React.FC<ActiveResetPlayerProps> = ({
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
          // Calm, unhurried breath voice cues for the first 2 cycles (skipping 1s top-up)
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

  // 60fps rAF DOM orb interpolation + 1Hz integer React state updates (no interval thrashing on mute/+1m)
  useEffect(() => {
    if (!running || completed) return;
    let rafId = 0;
    let lastTs = performance.now();

    const frame = (nowTs: number) => {
      const dtSec = Math.min(0.25, Math.max(0, (nowTs - lastTs) / 1000));
      lastTs = nowTs;

      const targetTotal = totalSecondsRef.current;
      const nextElapsed = elapsedRef.current + dtSec;
      if (nextElapsed >= targetTotal) {
        elapsedRef.current = targetTotal;
        setElapsedWholeSec(targetTotal);
        setCompleted(true);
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

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [running, completed, protocol.interactiveTapAdvance, protocol.phases, prefersReducedMotion]);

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
                setTotalSeconds((s) => s + 60);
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
    <div className="animate-radial-reveal relative flex h-full w-full flex-col items-center justify-between bg-[#0D100F] px-10 pb-8 pt-7 text-center">
      {/* Outer Bezel Progress Arc */}
      <CurvedEdgeArc
        startAngle={0}
        endAngle={359.5}
        progress={progress}
        radius={196}
        strokeWidth={4}
        color={protocol.accent}
        trackColor="rgba(255,255,255,0.09)"
      />

      {/* Top Info Row */}
      <div className="relative z-10 flex flex-col items-center">
        <p className="text-[11px] font-semibold text-[#D1D6D4]">
          {titleOverride || protocol.name}
        </p>
        <p className="font-mono text-[12.5px] font-bold text-[#63D4A3] tabular-nums">
          {`${remMin}:${String(remSec).padStart(2, '0')} remaining`}
        </p>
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
            borderColor: protocol.accent,
            background: `radial-gradient(circle, ${protocol.accent}24 0%, ${protocol.accent}06 72%)`,
            transform: `scale(${initialOrbScale.toFixed(4)})`,
          }}
        />
        <div className="relative z-10 flex flex-col items-center px-3">
          <span
            aria-live="polite"
            aria-atomic="true"
            className="text-[10px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: protocol.accent }}
          >
            {currentPhase.label}
          </span>
          {!protocol.interactiveTapAdvance && (
            <span className="mt-0.5 font-mono text-[36px] font-bold leading-none text-[#F4F6F5] tabular-nums">
              {phaseCountdown}
            </span>
          )}
          <span
            aria-live="polite"
            aria-atomic="true"
            className="mt-1 text-[10px] text-[#D1D6D4] leading-tight"
          >
            {currentPhase.cue}
          </span>
          {protocol.interactiveTapAdvance && (
            <span className="mt-1.5 text-[9.5px] font-semibold text-[#93BBE0]">
              {isLastInteractiveStep ? 'Tap ring to finish' : 'Tap ring for next'}
            </span>
          )}
        </div>
      </button>

      {/* Compact Sanctuary Ambient Audio Strip */}
      <div className="relative z-10 w-full max-w-[254px]">
        <SanctuaryAudioBar autoPlay={false} audioEnabled={audioEnabled} compact onHaptic={onHaptic} />
      </div>

      {/* Bottom Live Biofeedback & Controls */}
      <div className="relative z-10 flex flex-col items-center gap-1.5">
        {voiceStatus && audioEnabled && (
          <p role="status" aria-live="polite" className="text-[8.5px] font-medium text-[#9CA3A0]">
            {voiceStatus}
          </p>
        )}

        <div className="font-mono text-[10px] text-[#9CA3A0] tabular-nums">
          <span>HR </span>
          <MicroRollNumber value={liveHr} />
          <span> bpm</span>
          {hrDrop > 0 && <span className="text-[#63D4A3]">{` (−${hrDrop})`}</span>}
          {' · HRV '}
          <MicroRollNumber value={liveHrv} />
          <span> ms</span>
        </div>

        <div className="flex items-center gap-2">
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
            surfaceColor="#63D4A3"
            accentColor="#0B1A13"
            borderColor="transparent"
            ariaLabel={running ? 'Pause routine' : 'Resume routine'}
            onClick={() => {
              primeVoiceAudio();
              onHaptic();
              setRunning((r) => !r);
            }}
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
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
            {audioEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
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
