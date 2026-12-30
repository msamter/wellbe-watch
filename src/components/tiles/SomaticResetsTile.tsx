import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Clock,
  Heart,
  Meh,
  Play,
  Plus,
  ShieldAlert,
  Sun,
  Timer,
  Wind,
} from 'lucide-react';
import { SOMATIC_PROTOCOLS } from '../../data/seedData';
import {
  LiveBiometrics,
  MoodEntry,
  RulerQuadrant,
  ScheduledRoutine,
  SomaticProtocol,
} from '../../types';
import {
  playConfirmChime,
  primeVoiceAudio,
  stopSanctuaryAudio,
  stopSpeech,
} from '../../utils/audioHaptics';
import {
  ExpressiveButton,
  ExpressiveChip,
  ExpressiveSegmentButton,
} from '../watch/ExpressiveControls';
import { CurvedTimeText, WearScrollColumn } from '../watch/WearPrimitives';
import { DURATIONS, getAdaptiveContext } from './somatic/adaptiveContext';
import { ActiveResetPlayer } from './somatic/ActiveResetPlayer';
import { GratitudeCaptureView } from './somatic/GratitudeCaptureView';
import { NewRoutineView } from './somatic/NewRoutineView';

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

          <div
            className="rounded-[20px] border p-3 text-left"
            style={{
              backgroundColor: adaptive.surface,
              borderColor: adaptive.border,
            }}
          >
            <div
              className="flex items-center gap-1.5 text-[10.5px] font-semibold"
              style={{ color: adaptive.accent }}
            >
              <ActiveIcon className="h-3.5 w-3.5 shrink-0" />
              <span>{`Active check-in: ${activeEmotion}`}</span>
            </div>
            <p
              className="mt-1 text-[11.5px] font-bold leading-snug"
              style={{ color: adaptive.accent }}
            >
              {adaptive.headline}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-[#D1D6D4]">{adaptive.body}</p>
          </div>

          <div className="rounded-[22px] border border-[#2B312F] bg-[#181C1B] p-3">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1.5">
                <Timer className="h-3.5 w-3.5 text-[#63D4A3]" />
                <span className="text-[12px] font-bold text-[#F4F6F5]">Reset Duration</span>
              </div>
              <span className="text-[9.5px] text-[#9CA3A0]">Applies below</span>
            </div>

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
                <span className="text-[10.5px] font-semibold leading-tight">Voice Panic Anchor</span>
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
                <span className="text-[10.5px] font-semibold leading-tight">Gratitude Capture</span>
              </ExpressiveSegmentButton>
            </div>
          </div>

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
                  SOMATIC_PROTOCOLS.find((p) => p.id === routine.protocolId) || SOMATIC_PROTOCOLS[0];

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
