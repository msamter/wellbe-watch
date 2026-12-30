import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, motion, MotionValue, useMotionValue, useTransform } from 'motion/react';
import { ChevronDown, ChevronLeft, ChevronUp, Sun } from 'lucide-react';
import { TILES, TileId, WatchCaseFinish } from '../../types';

export interface WatchStageTransition {
  seq: number;
  kind: 'none' | 'left' | 'right' | 'radial';
}

interface WatchChassisProps {
  activeTile: TileId;
  onSelectTile: (tile: TileId, radial?: boolean, directionOverride?: 'left' | 'right') => void;
  onCrownNudge: (delta: number) => void;
  onSideButtonPress: () => void;
  onOpenQuickSettings: () => void;
  onOpenNotifications: () => void;
  onCloseVerticalOverlay?: () => void;
  verticalOverlay?: 'none' | 'notifications' | 'settings';
  renderTopSheet?: () => React.ReactNode;
  renderBottomSheet?: () => React.ReactNode;
  onBackGesture?: () => void;
  hasSubView?: boolean;
  scrollProgress: MotionValue<number>;
  hasScrollOverflow: boolean;
  scrollActive: boolean;
  hapticPulseSeq: number;
  hapticColor?: string;
  hapticsEnabled: boolean;
  stageTransition?: WatchStageTransition;
  caseFinish: WatchCaseFinish;
  aodEnabled: boolean;
  brightnessPct?: number;
  onWakeAod?: () => void;
  panicActive: boolean;
  overlayOpen: boolean;
  showLegend?: boolean;
  children: React.ReactNode;
}

const VIEWPORT_PX = 412;
const CASE_PX = 448;
const BEZEL_INSET_PX = (CASE_PX - VIEWPORT_PX) / 2;
// 25% of the 412px circular display from top & bottom edges (103px inside display + 18px glass bezel rim)
const VERTICAL_EDGE_ZONE_RATIO = 0.25;
const VERTICAL_EDGE_ZONE_PX = VIEWPORT_PX * VERTICAL_EDGE_ZONE_RATIO;

const CROWN_RIBS = Array.from({ length: 11 }, (_, i) => i);
const SCROLL_TRACK_START_DEG = 64;
const SCROLL_TRACK_END_DEG = 116;
const SCROLL_THUMB_SPAN = 16;

function makeBezelArc(r: number, a1: number, a2: number): string {
  const rad1 = ((a1 - 90) * Math.PI) / 180;
  const rad2 = ((a2 - 90) * Math.PI) / 180;
  const x1 = 206 + r * Math.cos(rad1);
  const y1 = 206 + r * Math.sin(rad1);
  const x2 = 206 + r * Math.cos(rad2);
  const y2 = 206 + r * Math.sin(rad2);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

const SCROLL_TRACK_PATH = makeBezelArc(200, SCROLL_TRACK_START_DEG, SCROLL_TRACK_END_DEG);

function computeScrollThumbPath(progress: number): string {
  const clamped = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const start =
    SCROLL_TRACK_START_DEG + clamped * (SCROLL_TRACK_END_DEG - SCROLL_TRACK_START_DEG - SCROLL_THUMB_SPAN);
  return makeBezelArc(200, start, start + SCROLL_THUMB_SPAN);
}

const CurvedScrollbarArc: React.FC<{
  scrollProgress: MotionValue<number>;
  scrollActive: boolean;
}> = React.memo(({ scrollProgress, scrollActive }) => {
  const thumbPathRef = useRef<SVGPathElement | null>(null);

  useEffect(() => {
    const updateThumb = (v: number) => {
      thumbPathRef.current?.setAttribute('d', computeScrollThumbPath(v));
    };
    updateThumb(scrollProgress.get());
    return scrollProgress.on('change', updateThumb);
  }, [scrollProgress]);

  return (
    <svg
      width="412"
      height="412"
      viewBox="0 0 412 412"
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-30 transition-opacity ${
        scrollActive
          ? 'opacity-100 duration-75 ease-out'
          : 'opacity-0 duration-[250ms] ease-in'
      }`}
    >
      <path
        d={SCROLL_TRACK_PATH}
        fill="none"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        ref={thumbPathRef}
        d={computeScrollThumbPath(scrollProgress.get())}
        fill="none"
        stroke="#63D4A3"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
});

const SHEET_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 36,
  mass: 0.85,
};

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

export const WatchChassis: React.FC<WatchChassisProps> = ({
  activeTile,
  onSelectTile,
  onCrownNudge,
  onSideButtonPress,
  onOpenQuickSettings,
  onOpenNotifications,
  onCloseVerticalOverlay,
  verticalOverlay = 'none',
  renderTopSheet,
  renderBottomSheet,
  onBackGesture,
  hasSubView = false,
  scrollProgress,
  hasScrollOverflow,
  scrollActive,
  hapticPulseSeq,
  hapticColor = '#63D4A3',
  hapticsEnabled,
  stageTransition,
  caseFinish,
  aodEnabled,
  brightnessPct = 80,
  onWakeAod,
  panicActive,
  overlayOpen,
  showLegend = true,
  children,
}) => {
  const finish = CASE_STYLES[caseFinish];
  const clampedBrightness = Math.max(20, Math.min(100, brightnessPct));
  const brightnessScrimOpacity = aodEnabled
    ? 0
    : Math.max(0, Math.min(0.42, ((100 - clampedBrightness) / 50) * 0.34));
  const crownAngleRef = useRef(0);
  const crownRibsRef = useRef<HTMLDivElement | null>(null);
  const [mountedSheet, setMountedSheet] = useState<'none' | 'notifications' | 'settings'>(
    verticalOverlay
  );

  // Zero-rerender GPU MotionValues for butter-smooth 1:1 horizontal, vertical, and back-peek swiping
  const dragX = useMotionValue(0);
  const backPeekX = useMotionValue(0);
  const topSheetY = useMotionValue(verticalOverlay === 'notifications' ? 0 : -VIEWPORT_PX);
  const bottomSheetY = useMotionValue(verticalOverlay === 'settings' ? 0 : VIEWPORT_PX);

  const stageX = useTransform([dragX, backPeekX], ([dx, bx]: number[]) => (bx > 0 ? bx : dx));

  // Smooth stage scale & depth response synchronized to vertical sheets, horizontal drag, and back-peek
  const stageScale = useTransform(
    [dragX, backPeekX, topSheetY, bottomSheetY],
    ([dx, bx, ty, by]: number[]) => {
      if (bx > 0) {
        return 1 - Math.min(1, bx / 92) * 0.06;
      }
      const topProgress = Math.max(0, Math.min(1, (ty + VIEWPORT_PX) / VIEWPORT_PX));
      const botProgress = Math.max(0, Math.min(1, (VIEWPORT_PX - by) / VIEWPORT_PX));
      const vProgress = Math.max(topProgress, botProgress);
      const hProgress = Math.min(1, Math.abs(dx) / 140);
      return 1 - vProgress * 0.08 - hProgress * 0.045;
    }
  );

  const backChevronOpacity = useTransform(backPeekX, [4, 52], [0, 1]);
  const backChevronScale = useTransform(backPeekX, [4, 64], [0.72, 1.08]);

  const stageOpacity = useTransform([topSheetY, bottomSheetY], ([ty, by]: number[]) => {
    const topProgress = Math.max(0, Math.min(1, (ty + VIEWPORT_PX) / VIEWPORT_PX));
    const botProgress = Math.max(0, Math.min(1, (VIEWPORT_PX - by) / VIEWPORT_PX));
    return 1 - Math.max(topProgress, botProgress) * 0.45;
  });

  const stageYOffset = useTransform([topSheetY, bottomSheetY], ([ty, by]: number[]) => {
    const topProgress = Math.max(0, Math.min(1, (ty + VIEWPORT_PX) / VIEWPORT_PX));
    const botProgress = Math.max(0, Math.min(1, (VIEWPORT_PX - by) / VIEWPORT_PX));
    return topProgress * 34 - botProgress * 34;
  });

  const pointerStartRef = useRef<{
    x: number;
    y: number;
    sheetDragOriginY: number;
    startSheetY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    vx: number;
    vy: number;
    rect: DOMRect;
    scroller: HTMLElement | null;
    startScrollTop: number;
    pointerId: number;
    pointerType: string;
    swiped: boolean;
    axis: 'none' | 'x' | 'y' | 'scroll' | 'back';
    activeSheet: 'none' | 'notifications' | 'settings';
  } | null>(null);

  const wheelCooldownRef = useRef(0);
  const crownRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageAnimRef = useRef<Animation | null>(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const topAnimRef = useRef<ReturnType<typeof animate> | null>(null);
  const botAnimRef = useRef<ReturnType<typeof animate> | null>(null);
  const topAnimTokenRef = useRef(0);
  const botAnimTokenRef = useRef(0);
  const verticalOverlayRef = useRef(verticalOverlay);
  verticalOverlayRef.current = verticalOverlay;
  const dragXAnimRef = useRef<ReturnType<typeof animate> | null>(null);
  const backPeekAnimRef = useRef<ReturnType<typeof animate> | null>(null);
  const gestureHandledOverlayRef = useRef<'none' | 'notifications' | 'settings' | null>(null);

  useEffect(() => {
    return () => {
      stageAnimRef.current?.cancel();
      topAnimRef.current?.stop();
      botAnimRef.current?.stop();
      dragXAnimRef.current?.stop();
      backPeekAnimRef.current?.stop();
      if (suppressClickTimerRef.current) window.clearTimeout(suppressClickTimerRef.current);
    };
  }, []);

  const stopTopAnim = useCallback(() => {
    topAnimTokenRef.current += 1;
    topAnimRef.current?.stop();
    topAnimRef.current = null;
  }, []);

  const stopBotAnim = useCallback(() => {
    botAnimTokenRef.current += 1;
    botAnimRef.current?.stop();
    botAnimRef.current = null;
  }, []);

  const animateTopSheet = useCallback(
    (targetY: number, velocity = 0, unmountWhenClosed = false) => {
      stopTopAnim();
      const token = topAnimTokenRef.current;
      topAnimRef.current = animate(topSheetY, targetY, {
        ...SHEET_SPRING,
        velocity,
        onComplete: () => {
          if (token !== topAnimTokenRef.current) return;
          topAnimRef.current = null;
          if (
            unmountWhenClosed &&
            verticalOverlayRef.current === 'none' &&
            pointerStartRef.current === null &&
            topSheetY.get() <= -VIEWPORT_PX + 2
          ) {
            topSheetY.set(-VIEWPORT_PX);
            setMountedSheet((cur) => (cur === 'notifications' ? 'none' : cur));
          }
        },
      });
    },
    [stopTopAnim, topSheetY]
  );

  const animateBottomSheet = useCallback(
    (targetY: number, velocity = 0, unmountWhenClosed = false) => {
      stopBotAnim();
      const token = botAnimTokenRef.current;
      botAnimRef.current = animate(bottomSheetY, targetY, {
        ...SHEET_SPRING,
        velocity,
        onComplete: () => {
          if (token !== botAnimTokenRef.current) return;
          botAnimRef.current = null;
          if (
            unmountWhenClosed &&
            verticalOverlayRef.current === 'none' &&
            pointerStartRef.current === null &&
            bottomSheetY.get() >= VIEWPORT_PX - 2
          ) {
            bottomSheetY.set(VIEWPORT_PX);
            setMountedSheet((cur) => (cur === 'settings' ? 'none' : cur));
          }
        },
      });
    },
    [stopBotAnim, bottomSheetY]
  );

  // Sync top/bottom vertical sheet animations whenever verticalOverlay state changes programmatically
  useEffect(() => {
    if (gestureHandledOverlayRef.current === verticalOverlay) {
      gestureHandledOverlayRef.current = null;
      return;
    }
    gestureHandledOverlayRef.current = null;

    if (verticalOverlay === 'notifications') {
      stopBotAnim();
      bottomSheetY.set(VIEWPORT_PX);
      setMountedSheet('notifications');
      animateTopSheet(0, 0, false);
    } else if (verticalOverlay === 'settings') {
      stopTopAnim();
      topSheetY.set(-VIEWPORT_PX);
      setMountedSheet('settings');
      animateBottomSheet(0, 0, false);
    } else {
      const topNeedClose = topSheetY.get() > -VIEWPORT_PX + 1;
      const botNeedClose = bottomSheetY.get() < VIEWPORT_PX - 1;

      if (topNeedClose) {
        animateTopSheet(-VIEWPORT_PX, 0, true);
      } else {
        stopTopAnim();
        topSheetY.set(-VIEWPORT_PX);
      }

      if (botNeedClose) {
        animateBottomSheet(VIEWPORT_PX, 0, true);
      } else {
        stopBotAnim();
        bottomSheetY.set(VIEWPORT_PX);
      }

      if (!topNeedClose && !botNeedClose) {
        setMountedSheet('none');
      }
    }
  }, [
    verticalOverlay,
    topSheetY,
    bottomSheetY,
    stopTopAnim,
    stopBotAnim,
    animateTopSheet,
    animateBottomSheet,
  ]);

  // Run GPU-composited directional entrance synchronously before paint
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el || !stageTransition || stageTransition.seq === 0 || stageTransition.kind === 'none') {
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    stageAnimRef.current?.cancel();

    let keyframes: Keyframe[];
    let duration = 210;

    if (stageTransition.kind === 'right') {
      keyframes = [
        { transform: 'translate3d(48px, 0, 0) scale(0.94)', opacity: 0.48 },
        { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
      ];
    } else if (stageTransition.kind === 'left') {
      keyframes = [
        { transform: 'translate3d(-48px, 0, 0) scale(0.94)', opacity: 0.48 },
        { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
      ];
    } else {
      duration = 220;
      keyframes = [
        { clipPath: 'circle(14% at 50% 78%)', opacity: 0.55 },
        { clipPath: 'circle(50% at 50% 50%)', opacity: 1 },
      ];
    }

    const anim = el.animate(keyframes, {
      duration,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    });
    stageAnimRef.current = anim;
    anim.onfinish = () => {
      if (stageAnimRef.current === anim) {
        stageAnimRef.current = null;
      }
    };
  }, [stageTransition]);

  const handleCrownStep = useCallback(
    (delta: number) => {
      crownAngleRef.current += delta * 18;
      if (crownRibsRef.current) {
        const offset = (((crownAngleRef.current % 12) + 12) % 12) - 6;
        crownRibsRef.current.style.transform = `translateY(${offset}px)`;
      }
      onCrownNudge(delta);
    },
    [onCrownNudge]
  );

  // Native non-passive wheel listener ONLY on the 3 o'clock hardware crown widget
  useEffect(() => {
    const el = crownRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - wheelCooldownRef.current < 55) return;
      wheelCooldownRef.current = now;
      if (Math.abs(e.deltaY) > 4) {
        handleCrownStep(e.deltaY > 0 ? 1 : -1);
      }
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [handleCrownStep]);

  const armClickSuppression = () => {
    suppressClickRef.current = true;
    if (suppressClickTimerRef.current) window.clearTimeout(suppressClickTimerRef.current);
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 100);
  };

  const snapDragBack = (vx = 0, vy = 0) => {
    if (backPeekX.get() !== 0) {
      backPeekAnimRef.current?.stop();
      backPeekAnimRef.current = animate(backPeekX, 0, { ...SHEET_SPRING, velocity: vx * 1000 });
    }
    if (dragX.get() !== 0) {
      dragXAnimRef.current?.stop();
      dragXAnimRef.current = animate(dragX, 0, { ...SHEET_SPRING, velocity: vx * 1000 });
    }
    if (verticalOverlay === 'notifications') {
      stopBotAnim();
      bottomSheetY.set(VIEWPORT_PX);
      animateTopSheet(0, vy * 1000, false);
    } else if (verticalOverlay === 'settings') {
      stopTopAnim();
      topSheetY.set(-VIEWPORT_PX);
      animateBottomSheet(0, vy * 1000, false);
    } else {
      if (topSheetY.get() > -VIEWPORT_PX + 1) {
        animateTopSheet(-VIEWPORT_PX, vy * 1000, true);
      } else {
        stopTopAnim();
        topSheetY.set(-VIEWPORT_PX);
      }
      if (bottomSheetY.get() < VIEWPORT_PX - 1) {
        animateBottomSheet(VIEWPORT_PX, vy * 1000, true);
      } else {
        stopBotAnim();
        bottomSheetY.set(VIEWPORT_PX);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.pointerType === 'touch' && pointerStartRef.current !== null) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('input, textarea, select, [data-no-swipe]') !== null) {
      pointerStartRef.current = null;
      return;
    }

    const scroller = target ? (target.closest('.wear-scroll') as HTMLElement | null) : null;
    const rect = e.currentTarget.getBoundingClientRect();
    const now = performance.now();
    const initialSheetY =
      verticalOverlay === 'notifications'
        ? topSheetY.get()
        : verticalOverlay === 'settings'
        ? bottomSheetY.get()
        : 0;

    pointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      sheetDragOriginY: e.clientY,
      startSheetY: initialSheetY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: now,
      vx: 0,
      vy: 0,
      rect,
      scroller,
      startScrollTop: scroller ? scroller.scrollTop : 0,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      swiped: false,
      axis: 'none',
      activeSheet: verticalOverlay,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || e.pointerId !== start.pointerId || panicActive) return;

    if (start.pointerType === 'mouse' && (e.buttons & 1) === 0) {
      pointerStartRef.current = null;
      if (start.swiped) snapDragBack();
      return;
    }

    // Ignore non-vertical modal overlays (like stress alert)
    if (overlayOpen && verticalOverlay === 'none') return;

    // On non-vertical-sheet tiles, yield to native touch scroll if list already scrolled
    if (
      verticalOverlay === 'none' &&
      !start.swiped &&
      start.scroller &&
      Math.abs(start.scroller.scrollTop - start.startScrollTop) > 4
    ) {
      pointerStartRef.current = null;
      return;
    }

    const prevY = start.lastY;
    const now = performance.now();
    const dt = Math.max(1, now - start.lastTime);
    const instVx = (e.clientX - start.lastX) / dt;
    const instVy = (e.clientY - start.lastY) / dt;
    // Smooth exponential velocity filter for silky flick physics
    start.vx = start.vx * 0.45 + instVx * 0.55;
    start.vy = start.vy * 0.45 + instVy * 0.55;
    start.lastX = e.clientX;
    start.lastY = e.clientY;
    start.lastTime = now;

    // Normalize screen-space drag into 412px watch-display coordinates (handles responsive watchScale + 448px bezel)
    const scaleFactor = start.rect.width > 0 ? CASE_PX / start.rect.width : 1;
    const dx = (e.clientX - start.x) * scaleFactor;
    const dy = (e.clientY - start.y) * scaleFactor;
    const stepDy = (e.clientY - prevY) * scaleFactor;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const localStartX = (start.x - start.rect.left) * scaleFactor - BEZEL_INSET_PX;
    const localStartY = (start.y - start.rect.top) * scaleFactor - BEZEL_INSET_PX;

    // Case 1: Vertical sheet (Notifications above OR Pixel Settings below) is open
    // Unified 1:1 vertical scroll + seamless boundary-to-dismiss sliding for both mouse & touch
    if (verticalOverlay !== 'none') {
      const scroller = start.scroller;
      const maxScroll = scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : 0;
      const hasOverflow = maxScroll > 3;
      const scrollerAtTop = !scroller || scroller.scrollTop <= 3;
      const scrollerAtBottom = !scroller || !hasOverflow || scroller.scrollTop >= maxScroll - 3;

      const captureVertical = (mode: 'y' | 'scroll') => {
        if (!start.swiped) {
          start.swiped = true;
          stopTopAnim();
          stopBotAnim();
          try {
            e.currentTarget.setPointerCapture(start.pointerId);
          } catch {
            // Ignore synthetic pointer capture failures
          }
        }
        if (mode === 'y' && start.axis !== 'y') {
          start.sheetDragOriginY = start.axis === 'none' ? start.y : e.clientY;
          start.startSheetY =
            verticalOverlay === 'notifications' ? topSheetY.get() : bottomSheetY.get();
        }
        start.axis = mode;
      };

      // Decide initial vertical mode once past forgiving 5px deadzone
      if (start.axis === 'none' && absY > 5 && absY > absX * 0.85) {
        if (verticalOverlay === 'notifications') {
          if (dy < 0) {
            // Swiping UP on Notifications: dismiss immediately if at bottom or started in bottom 25% edge; otherwise scroll first
            const inDismissEdge = localStartY >= VIEWPORT_PX - VERTICAL_EDGE_ZONE_PX;
            if (scrollerAtBottom || inDismissEdge) {
              captureVertical('y');
            } else {
              captureVertical('scroll');
            }
          } else {
            // Swiping DOWN on Notifications: scroll back up if scrolled, else elastic rubber-band
            if (scroller && scroller.scrollTop > 3) {
              captureVertical('scroll');
            } else {
              captureVertical('y');
            }
          }
        } else {
          // verticalOverlay === 'settings'
          if (dy > 0) {
            // Swiping DOWN on Settings: dismiss immediately if at top or started in top 25% edge; otherwise scroll first
            const inDismissEdge = localStartY <= VERTICAL_EDGE_ZONE_PX;
            if (scrollerAtTop || inDismissEdge) {
              captureVertical('y');
            } else {
              captureVertical('scroll');
            }
          } else {
            // Swiping UP on Settings: scroll down through categories if more content below, else elastic rubber-band
            if (scroller && !scrollerAtBottom) {
              captureVertical('scroll');
            } else {
              captureVertical('y');
            }
          }
        }
      }

      if (start.axis === 'scroll' && scroller) {
        const nextTop = scroller.scrollTop - stepDy;
        if (verticalOverlay === 'notifications' && stepDy < 0 && nextTop >= maxScroll) {
          scroller.scrollTop = maxScroll;
          // Seamless handoff into dismissing Notifications once bottom of list is reached
          captureVertical('y');
        } else if (verticalOverlay === 'settings' && stepDy > 0 && nextTop <= 0) {
          scroller.scrollTop = 0;
          // Seamless handoff into dismissing Settings once top of list is reached
          captureVertical('y');
        } else {
          scroller.scrollTop = Math.max(0, Math.min(maxScroll, nextTop));
          return;
        }
      }

      if (start.axis === 'y') {
        const sheetDy = (e.clientY - start.sheetDragOriginY) * scaleFactor;
        const rawNextY = start.startSheetY + sheetDy;
        if (verticalOverlay === 'notifications') {
          if (rawNextY <= 0) {
            topSheetY.set(Math.max(-VIEWPORT_PX, rawNextY));
          } else {
            // Subtle damped elastic pull when swiping down at top of Notifications
            topSheetY.set(Math.min(24, rawNextY * 0.18));
          }
        } else {
          if (rawNextY >= 0) {
            bottomSheetY.set(Math.min(VIEWPORT_PX, rawNextY));
          } else {
            // Subtle damped elastic pull when swiping up at bottom of Settings
            bottomSheetY.set(Math.max(-24, rawNextY * 0.18));
          }
        }
      }
      return;
    }

    // Case 2: Vertical 1:1 drag-to-open -> Top 25% pulls Notifications down, Bottom 25% pulls Quick Settings up
    // Works across all tiles from the expanded 25% top/bottom edge zones (plus full-screen vertical drag on Watch Home)
    if (!hasSubView && !aodEnabled) {
      const inTopEdgeZone = localStartY <= VERTICAL_EDGE_ZONE_PX;
      const inBottomEdgeZone = localStartY >= VIEWPORT_PX - VERTICAL_EDGE_ZONE_PX;
      const scroller = start.scroller;
      const maxScroll = scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : 0;
      const hasOverflow = maxScroll > 3;
      const scrollerAtTop = !scroller || scroller.scrollTop <= 3;
      const scrollerAtBottom = !scroller || !hasOverflow || scroller.scrollTop >= maxScroll - 3;

      const canPullNotifications =
        dy > 0 &&
        (activeTile === 0 || (inTopEdgeZone && (scrollerAtTop || localStartY <= 52)));
      const canPullSettings =
        dy < 0 &&
        (activeTile === 0 ||
          (inBottomEdgeZone && (scrollerAtBottom || localStartY >= VIEWPORT_PX - 52)));

      const inActiveEdgeZone = (inTopEdgeZone && dy > 0) || (inBottomEdgeZone && dy < 0);
      const shouldLockVertical =
        start.axis === 'none' &&
        (canPullNotifications || canPullSettings) &&
        (inActiveEdgeZone
          ? absY > 5 && absY > absX * 0.85
          : absY > 6 && absY > absX * 1.05);

      if (start.axis === 'y' || shouldLockVertical) {
        if (!start.swiped) {
          start.swiped = true;
          start.axis = 'y';
          start.sheetDragOriginY = start.y;
          stageAnimRef.current?.cancel();
          stopTopAnim();
          stopBotAnim();
          try {
            e.currentTarget.setPointerCapture(start.pointerId);
          } catch {
            // Ignore synthetic pointer capture failures
          }
        }

        const currentSheetClosed =
          start.activeSheet === 'none' ||
          (start.activeSheet === 'notifications' && topSheetY.get() <= -VIEWPORT_PX + 2) ||
          (start.activeSheet === 'settings' && bottomSheetY.get() >= VIEWPORT_PX - 2);
        const allowSwitchAcrossZero = activeTile === 0 && currentSheetClosed;
        const targetSheet: 'notifications' | 'settings' =
          allowSwitchAcrossZero || start.activeSheet === 'none'
            ? dy >= 0
              ? 'notifications'
              : 'settings'
            : start.activeSheet;

        if (targetSheet === 'notifications') {
          if (start.activeSheet !== 'notifications') {
            start.activeSheet = 'notifications';
            start.sheetDragOriginY = start.y;
            start.startSheetY = topSheetY.get();
            stopBotAnim();
            bottomSheetY.set(VIEWPORT_PX);
            setMountedSheet('notifications');
          }
          const pullDy = (e.clientY - start.sheetDragOriginY) * scaleFactor;
          topSheetY.set(Math.max(-VIEWPORT_PX, Math.min(0, start.startSheetY + pullDy)));
        } else {
          if (start.activeSheet !== 'settings') {
            start.activeSheet = 'settings';
            start.sheetDragOriginY = start.y;
            start.startSheetY = bottomSheetY.get();
            stopTopAnim();
            topSheetY.set(-VIEWPORT_PX);
            setMountedSheet('settings');
          }
          const pullDy = (e.clientY - start.sheetDragOriginY) * scaleFactor;
          bottomSheetY.set(Math.min(VIEWPORT_PX, Math.max(0, start.startSheetY + pullDy)));
        }
        return;
      }
    }

    // Case 3: Vertical scroll on non-Home tiles -> yield cleanly to native scroll
    if (!start.swiped && absY > 12 && absY > absX) {
      pointerStartRef.current = null;
      return;
    }

    // Case 4: Left-edge back peek on sub-views
    if (
      hasSubView &&
      (start.axis === 'back' ||
        (start.axis === 'none' && localStartX < 80 && dx > 8 && dx > absY * 1.25))
    ) {
      if (!start.swiped) {
        start.swiped = true;
        start.axis = 'back';
        stageAnimRef.current?.cancel();
        backPeekAnimRef.current?.stop();
      }
      backPeekX.set(Math.max(0, Math.min(92, dx * 0.72)));
      return;
    }

    // Case 5: Fluid 1:1 horizontal tile swiping
    if (
      !hasSubView &&
      (start.axis === 'x' || (start.axis === 'none' && absX > 7 && absX > absY * 1.15))
    ) {
      if (!start.swiped) {
        start.swiped = true;
        start.axis = 'x';
        stageAnimRef.current?.cancel();
        dragXAnimRef.current?.stop();
        try {
          e.currentTarget.setPointerCapture(start.pointerId);
        } catch {
          // Ignore synthetic pointer capture failures
        }
      }
      // Subtle edge resistance beyond 90px so horizontal drag feels crisp and responsive
      const clamped = Math.max(-110, Math.min(110, dx * 0.58));
      dragX.set(clamped);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || e.pointerId !== start.pointerId) return;
    pointerStartRef.current = null;
    if (start.swiped) {
      try {
        if (e.currentTarget.hasPointerCapture(start.pointerId)) {
          e.currentTarget.releasePointerCapture(start.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }
    snapDragBack();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || e.pointerId !== start.pointerId) return;
    pointerStartRef.current = null;

    if (start.swiped) {
      armClickSuppression();
      try {
        if (e.currentTarget.hasPointerCapture(start.pointerId)) {
          e.currentTarget.releasePointerCapture(start.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }

    if (
      !start.swiped &&
      start.scroller &&
      Math.abs(start.scroller.scrollTop - start.startScrollTop) > 4
    ) {
      return;
    }

    if (start.axis === 'scroll') {
      return;
    }

    const scaleFactor = start.rect.width > 0 ? CASE_PX / start.rect.width : 1;
    const dx = (e.clientX - start.x) * scaleFactor;
    const dy = (e.clientY - start.y) * scaleFactor;
    const isStaleVelocity = performance.now() - start.lastTime > 80;
    const vx = isStaleVelocity ? 0 : start.vx * scaleFactor;
    const vy = isStaleVelocity ? 0 : start.vy * scaleFactor;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    // Commit or snap back open vertical sheet dismissal based on true sheet position + fresh velocity
    if (verticalOverlay === 'notifications' && start.axis === 'y') {
      const currentY = topSheetY.get();
      if (currentY < -52 || (currentY < -18 && vy < -0.22)) {
        gestureHandledOverlayRef.current = 'none';
        verticalOverlayRef.current = 'none';
        animateTopSheet(-VIEWPORT_PX, vy * 1000, true);
        onCloseVerticalOverlay?.();
      } else {
        snapDragBack(vx, vy);
      }
      return;
    }

    if (verticalOverlay === 'settings' && start.axis === 'y') {
      const currentY = bottomSheetY.get();
      if (currentY > 52 || (currentY > 18 && vy > 0.22)) {
        gestureHandledOverlayRef.current = 'none';
        verticalOverlayRef.current = 'none';
        animateBottomSheet(VIEWPORT_PX, vy * 1000, true);
        onCloseVerticalOverlay?.();
      } else {
        snapDragBack(vx, vy);
      }
      return;
    }

    // Commit or snap back vertical overlay pull (Home full-screen or any tile's 25% top/bottom edge zone)
    if (start.axis === 'y' && !overlayOpen && !panicActive && !aodEnabled) {
      if (start.activeSheet === 'notifications') {
        const openedPx = topSheetY.get() + VIEWPORT_PX;
        if (openedPx > 52 || (openedPx > 18 && vy > 0.22)) {
          gestureHandledOverlayRef.current = 'notifications';
          verticalOverlayRef.current = 'notifications';
          animateTopSheet(0, vy * 1000, false);
          onOpenNotifications();
          return;
        }
      }
      if (start.activeSheet === 'settings') {
        const openedPx = VIEWPORT_PX - bottomSheetY.get();
        if (openedPx > 52 || (openedPx > 18 && vy < -0.22)) {
          gestureHandledOverlayRef.current = 'settings';
          verticalOverlayRef.current = 'settings';
          animateBottomSheet(0, vy * 1000, false);
          onOpenQuickSettings();
          return;
        }
      }
      snapDragBack(vx, vy);
      return;
    }

    // Commit left-edge back gesture on sub-views
    if (start.axis === 'back' && hasSubView && onBackGesture) {
      backPeekAnimRef.current?.stop();
      if (dx > 52 || (dx > 22 && vx > 0.35)) {
        backPeekX.set(0);
        onBackGesture();
      } else {
        backPeekAnimRef.current = animate(backPeekX, 0, { ...SHEET_SPRING, velocity: vx * 1000 });
      }
      return;
    }

    // Commit responsive horizontal tile swipe (distance OR quick flick velocity)
    if (
      start.axis === 'x' &&
      !overlayOpen &&
      !panicActive &&
      !hasSubView &&
      (absX > 42 || (absX > 18 && Math.abs(vx) > 0.32)) &&
      absX > absY * 1.1
    ) {
      dragXAnimRef.current?.stop();
      dragX.set(0);
      if (dx < 0) {
        const next = ((activeTile + 1) % TILES.length) as TileId;
        onSelectTile(next, false, 'right');
      } else {
        const prev = ((activeTile - 1 + TILES.length) % TILES.length) as TileId;
        onSelectTile(prev, false, 'left');
      }
      return;
    }

    snapDragBack(vx, vy);
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressClickRef.current = false;
    }
  };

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
            onClick={() => handleCrownStep(-1)}
            aria-label="Rotate crown up"
            className="relative z-10 flex h-[63px] w-8 items-start justify-center rounded-t-md pt-2 text-slate-400 transition-colors hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/70"
          >
            <ChevronUp className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => handleCrownStep(1)}
            aria-label="Rotate crown down"
            className="relative z-10 flex h-[63px] w-8 items-end justify-center rounded-b-md pb-2 text-slate-400 transition-colors hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/70"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>

        {/* Outer Anodized Aluminum Watch Case + Domed Glass Rim (Full 448x448 Swipe Surface) */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onClickCapture={handleClickCapture}
          onDragStart={(e) => e.preventDefault()}
          className={`relative flex h-[448px] w-[448px] items-center justify-center rounded-full p-[18px] shadow-[0_32px_90px_rgba(0,0,0,0.88),inset_0_2px_4px_rgba(255,255,255,0.25)] ${
            ((activeTile === 0 || !hasScrollOverflow) && !overlayOpen && !hasSubView) ||
            verticalOverlay !== 'none'
              ? 'touch-none'
              : 'touch-pan-y'
          }`}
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
              {/* Tile Content Stage: 120fps GPU MotionValue Horizontal + Vertical Parallax */}
              <motion.div
                className="relative h-full w-full will-change-transform"
                style={{
                  x: stageX,
                  y: stageYOffset,
                  scale: stageScale,
                  opacity: aodEnabled && activeTile !== 0 ? 0.45 : stageOpacity,
                  filter: aodEnabled && activeTile !== 0 ? 'grayscale(0.75)' : undefined,
                }}
              >
                <div
                  ref={stageRef}
                  inert={verticalOverlay !== 'none' || undefined}
                  aria-hidden={verticalOverlay !== 'none' || undefined}
                  className="relative h-full w-full"
                >
                  {children}
                </div>
              </motion.div>

              {/* Top Vertical Sheet (Notifications Tile Screen ABOVE Home — 1:1 GPU Slide) */}
              {mountedSheet === 'notifications' && renderTopSheet && (
                <motion.div
                  inert={verticalOverlay !== 'notifications' || undefined}
                  aria-hidden={verticalOverlay !== 'notifications' || undefined}
                  className="wear-sheet-host absolute inset-0 z-30 will-change-transform"
                  style={{ y: topSheetY }}
                >
                  {renderTopSheet()}
                </motion.div>
              )}

              {/* Bottom Vertical Sheet (Pixel Watch Wear OS 5 Settings BELOW Home — 1:1 GPU Slide) */}
              {mountedSheet === 'settings' && renderBottomSheet && (
                <motion.div
                  inert={verticalOverlay !== 'settings' || undefined}
                  aria-hidden={verticalOverlay !== 'settings' || undefined}
                  className="wear-sheet-host absolute inset-0 z-30 will-change-transform"
                  style={{ y: bottomSheetY }}
                >
                  {renderBottomSheet()}
                </motion.div>
              )}

              {/* Interactive Curved Left-Arc Back Chevron During Right-Swipe Back Peek */}
              {hasSubView && (
                <motion.div
                  className="pointer-events-none absolute inset-y-0 left-2 z-30 flex items-center will-change-transform"
                  style={{
                    opacity: backChevronOpacity,
                    scale: backChevronScale,
                  }}
                >
                  <div className="flex h-12 w-7 items-center justify-center rounded-full border border-white/20 bg-[#181C1B]/90 text-[#63D4A3] shadow-lg backdrop-blur-sm">
                    <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
                  </div>
                </motion.div>
              )}

              {/* Curved Right-Arc Wear OS Rotary Scrollbar (Zero-rerender MotionValue path) */}
              {hasScrollOverflow && !aodEnabled && !panicActive && (
                <CurvedScrollbarArc scrollProgress={scrollProgress} scrollActive={scrollActive} />
              )}

              {/* Curved Bottom Tile Indicator Dots (28px hit-height buttons with sleek 5px visual dots) */}
              {!aodEnabled && !panicActive && !overlayOpen && !hasSubView && (
                <div className="pointer-events-none absolute inset-x-0 bottom-[3px] z-30 flex items-center justify-center">
                  <div className="pointer-events-auto flex items-center rounded-full border border-white/[0.08] bg-[#181C1B]/85 px-2.5 py-[3px] backdrop-blur-sm">
                    {TILES.map((t) => {
                      const isActive = t.id === activeTile;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onSelectTile(t.id)}
                          aria-label={`Switch to ${t.label}`}
                          aria-current={isActive ? 'true' : undefined}
                          className="group -my-[10px] flex h-[28px] min-w-[14px] items-center justify-center rounded-full px-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/80"
                        >
                          <span
                            aria-hidden="true"
                            className={`h-[5px] rounded-full transition-all duration-200 ${
                              isActive
                                ? 'w-[14px] bg-[#63D4A3]'
                                : 'w-[5px] bg-[#727E7A] group-hover:bg-[#A4B0AC]'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Ambient Wake Control when AOD is enabled on secondary tiles 1–7 */}
              {aodEnabled && activeTile !== 0 && !panicActive && !overlayOpen && onWakeAod && (
                <div className="pointer-events-none absolute inset-x-0 bottom-[26px] z-30 flex justify-center">
                  <button
                    type="button"
                    onClick={onWakeAod}
                    aria-label="Always-On Display dimming active. Tap to wake watch screen"
                    className="pointer-events-auto rounded-full border border-[#63D4A3]/45 bg-[#121514]/92 px-3.5 py-1.5 text-[10.5px] font-semibold text-[#A4DCC0] shadow-lg transition-colors hover:bg-[#152920] hover:text-[#F4F6F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/80"
                  >
                    Ambient · Tap to wake
                  </button>
                </div>
              )}

              {/* Watch Display Brightness Scrim (wired to brightnessPct) */}
              {!aodEnabled && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[35] rounded-full bg-black transition-opacity duration-200"
                  style={{ opacity: brightnessScrimOpacity }}
                />
              )}

              {/* Domed 3D Glass Specular Reflection Overlay */}
              <div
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
