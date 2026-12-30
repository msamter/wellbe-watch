import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  BatteryLow,
  Check,
  CircleDashed,
  CircleDot,
  Droplet,
  Heart,
  Meh,
  Moon,
  ShieldAlert,
  Smile,
  Sparkle,
  Sun,
  Target,
  Waves,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  CONTEXT_TAGS,
  EmotionIconKey,
  LiveBiometrics,
  MoodEntry,
  RULER_EMOTIONS_16,
  RULER_THEMES,
  RulerQuadrant,
} from '../../types';
import { m3Springs } from '../../styles/m3Tokens';
import { ExpressiveButton } from '../watch/ExpressiveControls';
import { CurvedTimeText } from '../watch/WearPrimitives';
import {
  EmotionPersonalityHero,
  LiveLogEntryPreview,
} from '../watch/EmotionPersonality';

interface RulerGridTileProps {
  timeText: string;
  biometrics?: Pick<LiveBiometrics, 'hr' | 'cedaLevel'>;
  preselectedTags: string[];
  onLogMood: (quadrant: RulerQuadrant, emotion: string, tags: string[]) => MoodEntry;
  onToggleTag?: (moodId: string, tag: string) => void;
  onLaunchPanic: () => void;
  onLaunchProtocol: (protocolId: string) => void;
  onOpenMoodLog?: () => void;
  onSubViewChange?: (active: boolean) => void;
  onHaptic: (color?: string) => void;
  backSignal?: number;
}

const EMOTION_ICONS: Record<EmotionIconKey, React.ComponentType<{ className?: string }>> = {
  sun: Sun,
  smile: Smile,
  zap: Zap,
  sparkle: Sparkle,
  heart: Heart,
  waves: Waves,
  'circle-dot': CircleDot,
  moon: Moon,
  meh: Meh,
  'battery-low': BatteryLow,
  droplet: Droplet,
  'circle-dashed': CircleDashed,
  activity: Activity,
  'alert-triangle': AlertTriangle,
  'x-circle': XCircle,
  target: Target,
};

const CENTER_X = 206;
const CENTER_Y = 198;
const OUTER_CIRCLE_SIZE = 76;
const OUTER_RING_RADIUS = 153;
const INNER_CIRCLE_SIZE = 88;
const INNER_RING_RADIUS = 66;

const SELECTED_EMOTION_STYLES: Record<
  RulerQuadrant,
  { fill: string; border: string; glowRgb: string; ink: string }
> = {
  yellow: {
    fill: '#EAC463',
    border: '#F5DA8D',
    glowRgb: '234, 196, 99',
    ink: '#1A1508',
  },
  green: {
    fill: '#7BD7A8',
    border: '#A7E8C6',
    glowRgb: '123, 215, 168',
    ink: '#0C1C14',
  },
  blue: {
    fill: '#7FB3E3',
    border: '#ABD0F1',
    glowRgb: '127, 179, 227',
    ink: '#0D1924',
  },
  red: {
    fill: '#EA9586',
    border: '#F5B8AD',
    glowRgb: '234, 149, 134',
    ink: '#22100D',
  },
};

function getCirclePosition(angleDeg: number, ringRadius: number, size: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const cx = CENTER_X + ringRadius * Math.cos(rad);
  const cy = CENTER_Y + ringRadius * Math.sin(rad);
  return {
    left: cx - size / 2,
    top: cy - size / 2,
  };
}

const RULER_EMOTIONS_LAYOUT = RULER_EMOTIONS_16.map((item) => {
  const isInner = item.ring === 'inner';
  const circleSize = isInner ? INNER_CIRCLE_SIZE : OUTER_CIRCLE_SIZE;
  const ringRadius = isInner ? INNER_RING_RADIUS : OUTER_RING_RADIUS;
  const pos = getCirclePosition(item.angleDeg, ringRadius, circleSize);
  return {
    item,
    isInner,
    circleSize,
    pos,
    center: { x: pos.left + circleSize / 2, y: pos.top + circleSize / 2 },
  };
});

export const RulerGridTile: React.FC<RulerGridTileProps> = React.memo(({
  timeText,
  biometrics,
  preselectedTags,
  onLogMood,
  onToggleTag,
  onLaunchPanic,
  onLaunchProtocol,
  onOpenMoodLog,
  onSubViewChange,
  onHaptic,
  backSignal = 0,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [loggedEntry, setLoggedEntry] = useState<MoodEntry | null>(null);
  const [dismissPaused, setDismissPaused] = useState(false);
  const [hasTagged, setHasTagged] = useState(false);
  const [selectedEmotion, setSelectedEmotion] = useState<string | null>(null);
  const [tapRipple, setTapRipple] = useState<{ x: number; y: number; color: string; seq: number } | null>(null);
  const selectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onSubViewChange?.(Boolean(loggedEntry));
  }, [loggedEntry, onSubViewChange]);

  useEffect(() => {
    if (backSignal > 0) {
      if (selectTimerRef.current) {
        window.clearTimeout(selectTimerRef.current);
        selectTimerRef.current = null;
      }
      setLoggedEntry(null);
      setSelectedEmotion(null);
      setDismissPaused(false);
      setHasTagged(false);
    }
  }, [backSignal]);

  useEffect(() => {
    return () => {
      if (selectTimerRef.current) window.clearTimeout(selectTimerRef.current);
    };
  }, []);

  // Auto-dismiss confirmation sheet after 6.2s unless user hovers, focuses, or tags
  useEffect(() => {
    if (!loggedEntry || dismissPaused || hasTagged) return;
    const t = window.setTimeout(() => {
      setLoggedEntry(null);
    }, 6200);
    return () => window.clearTimeout(t);
  }, [loggedEntry, dismissPaused, hasTagged]);

  const handleDirectSelect = (
    quadrant: RulerQuadrant,
    emotion: string,
    ripplePos?: { x: number; y: number }
  ) => {
    if (selectedEmotion) return;

    const theme = RULER_THEMES[quadrant];
    onHaptic(theme.accent);
    setSelectedEmotion(emotion);
    setDismissPaused(false);
    setHasTagged(false);
    if (ripplePos) {
      setTapRipple({ x: ripplePos.x, y: ripplePos.y, color: theme.accent, seq: Date.now() });
    }

    const saved = onLogMood(quadrant, emotion, preselectedTags);

    // Let the selected emotion button vividly glow in its color before switching to the Logged screen
    if (selectTimerRef.current) window.clearTimeout(selectTimerRef.current);
    selectTimerRef.current = window.setTimeout(() => {
      setSelectedEmotion(null);
      setLoggedEntry(saved);
    }, 280);
  };

  // Instant Save Confirmation Overlay — personality-driven animation based on emotion color
  if (loggedEntry) {
    const theme = RULER_THEMES[loggedEntry.quadrant];
    const selectedStyle = SELECTED_EMOTION_STYLES[loggedEntry.quadrant];
    const matchedDef = RULER_EMOTIONS_16.find((e) => e.emotion === loggedEntry.emotion);
    const LoggedIcon = matchedDef ? EMOTION_ICONS[matchedDef.icon] : Check;
    const isRed = loggedEntry.quadrant === 'red';
    const isBlue = loggedEntry.quadrant === 'blue';

    return (
      <div
        key={`logged-${loggedEntry.id}`}
        onPointerEnter={() => setDismissPaused(true)}
        onPointerLeave={() => setDismissPaused(false)}
        onFocusCapture={() => setDismissPaused(true)}
        className="animate-radial-reveal relative flex h-full w-full flex-col items-center justify-center px-8 text-center transition-colors duration-200"
        style={{
          background: `radial-gradient(circle at 50% 42%, ${theme.accent}52 0%, ${theme.surface} 58%, #101413 100%)`,
          boxShadow: `inset 0 0 70px ${theme.accent}42`,
        }}
      >
        <CurvedTimeText timeText={timeText} label="Logged" />

        {/* Illuminated perimeter bezel glow + 180ms color-matched haptic pulse ring */}
        <div
          className="pointer-events-none absolute inset-2 rounded-full border-2 opacity-65"
          style={{
            borderColor: theme.accent,
            boxShadow: `0 0 28px ${theme.accent}66, inset 0 0 24px ${theme.accent}33`,
          }}
        />
        <div
          className="animate-haptic-ring pointer-events-none absolute inset-4 rounded-full border-2"
          style={{ borderColor: theme.accent }}
        />

        {tapRipple && (
          <div
            key={tapRipple.seq}
            className="animate-tap-ripple pointer-events-none absolute h-24 w-24 rounded-full border-2"
            style={{
              left: `${tapRipple.x - 48}px`,
              top: `${tapRipple.y - 48}px`,
              borderColor: tapRipple.color,
              backgroundColor: `${tapRipple.color}30`,
            }}
          />
        )}

        {/* Personality-Animated Emotion Emblem & Bouncing Emotion Name */}
        <div role="status" aria-live="polite" className="mt-2">
          <span className="sr-only">
            {`Logged ${loggedEntry.emotion} in ${theme.name} quadrant. Heart rate ${loggedEntry.hrAtLog} beats per minute, HRV ${loggedEntry.hrvAtLog} milliseconds.`}
          </span>
          <EmotionPersonalityHero
            quadrant={loggedEntry.quadrant}
            emotion={loggedEntry.emotion}
            Icon={LoggedIcon}
          />
        </div>

        <p className="mt-1 font-mono text-[10px] text-[#E5E9E7]/85 tabular-nums">
          {`${loggedEntry.hrAtLog} bpm · HRV ${loggedEntry.hrvAtLog} ms`}
        </p>

        {/* Live Emotion Log Arrival Row — Emotion Name Animates as It's Logged */}
        <LiveLogEntryPreview
          quadrant={loggedEntry.quadrant}
          emotion={loggedEntry.emotion}
          onOpenLog={() => {
            onHaptic(theme.accent);
            setLoggedEntry(null);
            onOpenMoodLog?.();
          }}
        />

        {/* Quick Context Tag Pills */}
        {onToggleTag && (
          <div
            aria-label="Quick context tags"
            className="mt-1.5 flex max-w-[244px] flex-wrap items-center justify-center gap-1"
          >
            {CONTEXT_TAGS.map((tag) => {
              const active = loggedEntry.tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    onHaptic(theme.accent);
                    setHasTagged(true);
                    onToggleTag(loggedEntry.id, tag);
                    setLoggedEntry((prev) =>
                      prev
                        ? {
                            ...prev,
                            tags: prev.tags.includes(tag)
                              ? prev.tags.filter((t) => t !== tag)
                              : [...prev.tags, tag],
                          }
                        : null
                    );
                  }}
                  style={
                    active
                      ? {
                          backgroundColor: selectedStyle.fill,
                          borderColor: selectedStyle.border,
                          color: selectedStyle.ink,
                        }
                      : undefined
                  }
                  className={`min-h-[28px] rounded-full border px-2.5 py-1 text-[10px] font-semibold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/75 ${
                    active
                      ? 'shadow-sm'
                      : 'border-[#313835] bg-[#141817]/90 text-[#D1D6D4] hover:border-[#4A5550]'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        )}

        {/* Adaptive Suggestion CTA (Red/Blue only) + Done */}
        <div className="mt-2 flex w-full max-w-[238px] flex-col items-center gap-1.5">
          {isRed && (
            <ExpressiveButton
              variant="danger"
              size="sm"
              fullWidth
              surfaceColor="rgba(27, 18, 17, 0.92)"
              borderColor="rgba(232, 155, 140, 0.7)"
              accentColor="#F4F6F5"
              leadingIcon={<ShieldAlert className="h-3.5 w-3.5 text-[#E89B8C]" />}
              onClick={() => {
                onHaptic();
                setLoggedEntry(null);
                onLaunchPanic();
              }}
              className="min-h-[36px] font-bold"
            >
              Voice Panic Anchor
            </ExpressiveButton>
          )}

          {isBlue && (
            <ExpressiveButton
              variant="blue"
              size="sm"
              fullWidth
              surfaceColor="rgba(18, 26, 34, 0.92)"
              borderColor="rgba(147, 187, 224, 0.65)"
              accentColor="#F4F6F5"
              onClick={() => {
                onHaptic();
                setLoggedEntry(null);
                onLaunchProtocol('body-drop');
              }}
              className="min-h-[36px]"
            >
              Try Somatic Body Drop
            </ExpressiveButton>
          )}

          <ExpressiveButton
            variant="outlined"
            size="sm"
            surfaceColor="rgba(18, 21, 20, 0.8)"
            borderColor={theme.border}
            accentColor="#F4F6F5"
            onClick={() => {
              onHaptic();
              setLoggedEntry(null);
            }}
            className="min-w-[108px] px-5"
          >
            Done
          </ExpressiveButton>
        </div>
      </div>
    );
  }

  const hr = biometrics?.hr ?? 72;
  const ceda = biometrics?.cedaLevel ?? 'calm';
  const suggestedEmotions = new Set<string>(
    ceda === 'elevated' || hr >= 95
      ? ['Stressed', 'Overwhelmed']
      : ceda === 'moderate' || hr >= 85
        ? ['Anxious', 'Drained']
        : hr < 72 && ceda === 'calm'
          ? ['Calm', 'Rested']
          : ['Content', 'Energized']
  );

  // Primary Circular 16-Emotion Watch Face — Full-Bleed Enlarged Bubbles with Color-Matched Selection Glow
  return (
    <div className="relative h-full w-full bg-[#101312]">
      {/* Subtle Grey-Scale Quadrant Hairlines & Concentric Ring Guide */}
      <div className="pointer-events-none absolute inset-y-4 left-1/2 w-px -translate-x-1/2 bg-[#232826]" />
      <div
        className="pointer-events-none absolute inset-x-4 h-px -translate-y-1/2 bg-[#232826]"
        style={{ top: `${CENTER_Y}px` }}
      />
      <div
        className="pointer-events-none absolute rounded-full border border-[#232826]/75"
        style={{
          left: `${CENTER_X - 113}px`,
          top: `${CENTER_Y - 113}px`,
          width: '226px',
          height: '226px',
        }}
      />

      {/* Non-color RULER axis cues tucked cleanly into unobstructed ring runways */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[91px] left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#232826] bg-[#101312]/95 px-2 py-[2px] font-mono text-[8.5px] font-semibold uppercase tracking-[0.07em] text-[#9CA3A0] leading-none"
      >
        ↑ High Energy
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[292px] left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#232826] bg-[#101312]/95 px-2 py-[2px] font-mono text-[8.5px] font-semibold uppercase tracking-[0.07em] text-[#9CA3A0] leading-none"
      >
        ↓ Low Energy
      </span>
      <span
        aria-hidden="true"
        style={{ top: `${CENTER_Y}px` }}
        className="pointer-events-none absolute left-[10px] z-10 -translate-y-1/2 font-mono text-[11px] font-bold text-[#9CA3A0]"
      >
        −
      </span>
      <span
        aria-hidden="true"
        style={{ top: `${CENTER_Y}px` }}
        className="pointer-events-none absolute right-[10px] z-10 -translate-y-1/2 font-mono text-[11px] font-bold text-[#9CA3A0]"
      >
        +
      </span>

      {/* 16 Enlarged Circular Emotion Buttons (12 Outer 76px + 4 Inner 88px filling the center space) */}
      {RULER_EMOTIONS_LAYOUT.map(({ item, isInner, circleSize, pos, center }) => {
        const theme = RULER_THEMES[item.quadrant];
        const selectedStyle = SELECTED_EMOTION_STYLES[item.quadrant];
        const Icon = EMOTION_ICONS[item.icon];
        const isSelected = selectedEmotion === item.emotion;
        const isDimmed = Boolean(selectedEmotion && !isSelected);
        const isSuggested = Boolean(biometrics) && suggestedEmotions.has(item.emotion);
        const isLongName = item.emotion.length >= 10;

        const activeGlowShadow = `0 0 6px rgba(${selectedStyle.glowRgb}, 0.62), 0 0 14px rgba(${selectedStyle.glowRgb}, 0.40), 0 0 22px rgba(${selectedStyle.glowRgb}, 0.18)`;

        return (
          <motion.button
            key={item.emotion}
            type="button"
            aria-label={`${item.emotion}, ${theme.energyLabel}, ${theme.valenceLabel}${
              isSuggested ? ', likely match for live biometrics' : ''
            }`}
            title={`${item.emotion} (${theme.name}: ${theme.energyLabel} · ${theme.valenceLabel}${
              isSuggested ? ' · Biometrics match' : ''
            })`}
            onClick={() => handleDirectSelect(item.quadrant, item.emotion, center)}
            animate={{
              scale: prefersReducedMotion ? 1 : isSelected ? 1.08 : isDimmed ? 0.94 : 1,
              opacity: isDimmed ? 0.44 : 1,
            }}
            whileHover={selectedEmotion || prefersReducedMotion ? undefined : { scale: 1.06 }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
            transition={prefersReducedMotion ? m3Springs.defaultEffects : m3Springs.fastSpatial}
            style={
              {
                left: `${pos.left}px`,
                top: `${pos.top}px`,
                width: `${circleSize}px`,
                height: `${circleSize}px`,
                zIndex: isSelected ? 30 : isSuggested ? 2 : 1,
                borderColor: isSelected ? selectedStyle.border : isSuggested ? theme.accent : theme.border,
                background: isSelected
                  ? selectedStyle.fill
                  : `linear-gradient(155deg, ${theme.surface} 0%, #1C201F 145%)`,
                color: isSelected ? selectedStyle.ink : theme.accent,
                boxShadow: isSelected
                  ? activeGlowShadow
                  : isSuggested
                    ? `0 0 10px rgba(${selectedStyle.glowRgb}, 0.16), inset 0 1px 0 rgba(255,255,255,0.10)`
                    : 'inset 0 1px 0 rgba(255,255,255,0.06)',
                '--emotion-hover-border': theme.accent,
                '--emotion-hover-glow': `rgba(${selectedStyle.glowRgb}, 0.34)`,
                '--emotion-hover-inset': `rgba(${selectedStyle.glowRgb}, 0.16)`,
              } as React.CSSProperties
            }
            className={`group absolute flex flex-col items-center justify-center gap-[3px] rounded-full border ${
              isLongName ? 'px-1' : 'px-1.5'
            } text-center transition-[background,color,border-color,box-shadow] duration-200 ease-out hover:z-20 focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/80 focus-visible:ring-offset-1 focus-visible:ring-offset-[#101312] ${
              isSelected ? '' : 'emotion-btn-idle'
            }`}
          >
            {/* Subtle Biometric Match Dot (non-color paired indicator) */}
            {isSuggested && !isSelected && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-[6px] h-[4px] w-[4px] rounded-full"
                style={{ backgroundColor: theme.accent }}
              />
            )}

            {/* Expanding Color Halo Ring on Selection */}
            {isSelected && !prefersReducedMotion && (
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-full border-2"
                style={{
                  borderColor: selectedStyle.border,
                  boxShadow: `0 0 12px rgba(${selectedStyle.glowRgb}, 0.55)`,
                }}
                initial={{ scale: 0.92, opacity: 0.85 }}
                animate={{ scale: 1.24, opacity: 0 }}
                transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
              />
            )}

            <Icon
              aria-hidden="true"
              className={
                isInner
                  ? 'relative z-10 h-[20px] w-[20px] shrink-0 stroke-[1.9]'
                  : 'relative z-10 h-[17px] w-[17px] shrink-0 stroke-[1.85]'
              }
            />
            <span
              className={
                isInner
                  ? isLongName
                    ? 'relative z-10 whitespace-nowrap text-[9.5px] font-semibold leading-[1.08] tracking-[-0.025em]'
                    : 'relative z-10 max-w-full break-words text-[11px] font-semibold leading-[1.08] tracking-[-0.015em]'
                  : isLongName
                    ? 'relative z-10 whitespace-nowrap text-[8.6px] font-semibold leading-[1.08] tracking-[-0.03em]'
                    : 'relative z-10 max-w-full break-words text-[10px] font-semibold leading-[1.08] tracking-[-0.015em]'
              }
            >
              {item.emotion}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
});
