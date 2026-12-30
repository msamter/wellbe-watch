import React from 'react';
import { ChevronDown, ChevronUp, Sun } from 'lucide-react';
import { TileId, WatchCaseFinish } from '../../types';

const CROWN_RIBS = Array.from({ length: 11 }, (_, i) => i);

const CASE_STYLES: Record<
  WatchCaseFinish,
  {
    outerGradient: string;
    crownGradient: string;
    lugColor: string;
    rimBorder: string;
  }
> = {
  obsidian: {
    outerGradient: 'radial-gradient(circle at 30% 20%, #3a3f4a 0%, #1c1f26 42%, #0c0d11 100%)',
    crownGradient: 'linear-gradient(180deg, #4b5262 0%, #1f232b 50%, #0e1015 100%)',
    lugColor: '#12141a',
    rimBorder: 'rgba(255,255,255,0.16)',
  },
  silver: {
    outerGradient: 'radial-gradient(circle at 30% 20%, #f1f5f9 0%, #cbd5e1 44%, #64748b 100%)',
    crownGradient: 'linear-gradient(180deg, #f8fafc 0%, #94a3b8 52%, #475569 100%)',
    lugColor: '#1e242d',
    rimBorder: 'rgba(255,255,255,0.55)',
  },
  champagne: {
    outerGradient: 'radial-gradient(circle at 30% 20%, #f7e6c4 0%, #c8ad7f 46%, #6f5a38 100%)',
    crownGradient: 'linear-gradient(180deg, #faebd0 0%, #b89b6a 52%, #645032 100%)',
    lugColor: '#1c1814',
    rimBorder: 'rgba(250,235,208,0.45)',
  },
};

export interface WatchHardwareFrameProps {
  caseFinish: WatchCaseFinish;
  activeTile: TileId;
  hapticsEnabled: boolean;
  hapticPulseSeq: number;
  hapticColor: string;
  showLegend: boolean;
  aodEnabled: boolean;
  brightnessScrimOpacity: number;
  caseTouchClass: string;
  crownRef: React.RefObject<HTMLDivElement | null>;
  crownRibsRef: React.RefObject<HTMLDivElement | null>;
  onCrownStep: (delta: number) => void;
  onSideButtonPress: () => void;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void;
  onClickCapture: (e: React.MouseEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}

export const WatchHardwareFrame: React.FC<WatchHardwareFrameProps> = ({
  caseFinish,
  activeTile,
  hapticsEnabled,
  hapticPulseSeq,
  hapticColor,
  showLegend,
  aodEnabled,
  brightnessScrimOpacity,
  caseTouchClass,
  crownRef,
  crownRibsRef,
  onCrownStep,
  onSideButtonPress,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onClickCapture,
  children,
}) => {
  const finish = CASE_STYLES[caseFinish];

  return (
    <div className="relative flex flex-col items-center select-none">
      {/* Top Active Band / Watch Strap Stub */}
      <div
        className="h-14 w-[142px] rounded-t-[26px] border-x border-t border-white/[0.08] shadow-inner"
        style={{
          background: `linear-gradient(180deg, #0b0d12 0%, ${finish.lugColor} 80%, #090b0f 100%)`,
          marginBottom: '-22px',
          zIndex: 0,
        }}
      />

      {/* Main 448x448 Circular Pixel Watch 3 (45mm) Hardware Chassis */}
      <div className="relative z-10 flex h-[448px] w-[448px] items-center justify-center">
        {/* Color-Tinted 1px Bezel Haptic Pulse Ring (180ms GPU-only) */}
        {hapticsEnabled && hapticPulseSeq > 0 && (
          <div
            key={hapticPulseSeq}
            aria-hidden="true"
            className="animate-haptic-ring pointer-events-none absolute -inset-1.5 rounded-full border"
            style={{
              borderColor: hapticColor,
              boxShadow: `0 0 18px ${hapticColor}66`,
            }}
          />
        )}

        {/* Side Button (2 o'clock) — Instant Emotions Check-In Shortcut */}
        <button
          type="button"
          onClick={onSideButtonPress}
          title="Side Button: Open Emotions (Space)"
          aria-label="Side button: Open Emotions"
          className="group absolute -right-[8px] top-[98px] z-0 flex h-[54px] w-[20px] origin-left rotate-[-28deg] items-center justify-end rounded-r-lg border border-white/15 shadow-lg transition-transform duration-150 hover:translate-x-[1px] active:translate-x-[-2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/70"
          style={{ background: finish.crownGradient }}
        >
          <span
            className={`mr-1 h-5 w-[2px] rounded-full transition-colors ${
              activeTile === 1 ? 'bg-[#F0D57B]' : 'bg-white/30 group-hover:bg-[#F0D57B]'
            }`}
          />
        </button>

        {/* Interactive Rotating Crown (3 o'clock) */}
        <div
          ref={crownRef}
          className="absolute -right-[24px] top-1/2 z-20 flex h-[126px] w-8 -translate-y-1/2 flex-col items-center justify-between"
          title="Rotating Crown: Scroll or click top/bottom to nudge (ArrowUp / ArrowDown)"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[32px] left-1/2 flex h-[62px] w-[22px] -translate-x-1/2 flex-col items-center justify-between overflow-hidden rounded-r-[10px] rounded-l-[3px] border border-white/25 py-1.5 shadow-[4px_4px_16px_rgba(0,0,0,0.85)]"
            style={{ background: finish.crownGradient }}
          >
            <div
              ref={crownRibsRef}
              className="flex w-full flex-col gap-[4px] transition-transform duration-150"
              style={{ transform: 'translateY(-6px)' }}
            >
              {CROWN_RIBS.map((idx) => (
                <div
                  key={idx}
                  className="mx-auto h-[1.5px] w-[14px] rounded-full bg-black/45 shadow-[0_1px_0_rgba(255,255,255,0.22)]"
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onCrownStep(-1)}
            aria-label="Rotate crown up"
            className="relative z-10 flex h-[63px] w-8 items-start justify-center rounded-t-md pt-2 text-slate-400 transition-colors hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/70"
          >
            <ChevronUp className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onCrownStep(1)}
            aria-label="Rotate crown down"
            className="relative z-10 flex h-[63px] w-8 items-end justify-center rounded-b-md pb-2 text-slate-400 transition-colors hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/70"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>

        {/* Outer Anodized Aluminum Watch Case + Domed Glass Rim */}
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onClickCapture={onClickCapture}
          onDragStart={(e) => e.preventDefault()}
          className={`relative flex h-[448px] w-[448px] items-center justify-center rounded-full p-[18px] shadow-[0_32px_90px_rgba(0,0,0,0.88),inset_0_2px_4px_rgba(255,255,255,0.25)] ${caseTouchClass}`}
          style={{
            background: finish.outerGradient,
            border: `1.5px solid ${finish.rimBorder}`,
          }}
        >
          {/* Black Domed 3D Bezel Ring */}
          <div className="relative flex h-full w-full items-center justify-center rounded-full bg-black shadow-[inset_0_0_24px_rgba(255,255,255,0.08)]">
            {/* Active 412x412 Circular AMOLED Display */}
            <div
              className="relative isolate h-[412px] w-[412px] overflow-clip rounded-full bg-[#121514] text-[#F4F6F5]"
              style={{
                clipPath: 'circle(50% at 50% 50%)',
                maskImage: 'radial-gradient(circle closest-side, #000 99.6%, transparent 100%)',
                WebkitMaskImage:
                  'radial-gradient(circle closest-side, #000 99.6%, transparent 100%)',
                boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.07)',
              }}
            >
              {children}

              {/* Watch Display Brightness Scrim */}
              {!aodEnabled && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[35] rounded-full bg-black transition-opacity duration-200"
                  style={{ opacity: brightnessScrimOpacity }}
                />
              )}

              {/* Domed 3D Glass Specular Reflection Overlay */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-40 rounded-full"
                style={{
                  background:
                    'radial-gradient(120% 75% at 28% 12%, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0.02) 34%, transparent 56%)',
                  boxShadow:
                    'inset 0 1px 1px rgba(255,255,255,0.22), inset 0 -10px 24px rgba(0,0,0,0.45)',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Active Band / Watch Strap Stub */}
      <div
        className="h-14 w-[142px] rounded-b-[26px] border-x border-b border-white/[0.08] shadow-inner"
        style={{
          background: `linear-gradient(0deg, #0b0d12 0%, ${finish.lugColor} 80%, #090b0f 100%)`,
          marginTop: '-22px',
          zIndex: 0,
        }}
      />

      {/* Compact Subtle Hardware Cue Legend Below Strap */}
      {showLegend && (
        <div className="mt-3 flex items-center gap-2.5 text-[11px] text-[#9CA3A0]">
          <button
            type="button"
            onClick={onSideButtonPress}
            className="flex items-center gap-1.5 rounded-md px-1 text-[#D1D6D4] transition-colors hover:text-[#F0D57B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/75"
          >
            <Sun className="h-3.5 w-3.5 text-[#F0D57B]" />
            <span>2 o&apos;clock: Emotions</span>
          </button>
          <span aria-hidden="true" className="text-[#4B5350]">·</span>
          <span>Swipe ← → Tiles</span>
          <span aria-hidden="true" className="text-[#4B5350]">·</span>
          <span>Swipe ↑ ↓ Edge</span>
        </div>
      )}
    </div>
  );
};
