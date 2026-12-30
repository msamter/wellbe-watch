import { Component, lazy, ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig, useMotionValue } from 'motion/react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, SlidersHorizontal, Sun } from 'lucide-react';
import { SOMATIC_PROTOCOLS } from './data/seedData';
import { useWellbeStore } from './hooks/useWellbeStore';
import { RulerQuadrant, TILES, TileId } from './types';
import {
  playConfirmChime,
  playCrownClick,
  playTapTick,
  primeVoiceAudio,
  setAnchorVoicePreset,
  stopSanctuaryAudio,
  stopSpeech,
  triggerDeviceHaptics,
} from './utils/audioHaptics';
import { WatchChassis, WatchStageTransition } from './components/watch/WatchChassis';
import { formatClock } from './components/watch/WearPrimitives';
import {
  GentleStressNudgeBanner,
  NotificationsDrawer,
  QuickSettingsShade,
  StressAlertOverlay,
} from './components/watch/Overlays';
import { WatchFaceTile } from './components/tiles/WatchFaceTile';
import { RulerGridTile } from './components/tiles/RulerGridTile';
import { SomaticResetsTile, SomaticSubView } from './components/tiles/SomaticResetsTile';
import { MoodLogTile } from './components/tiles/MoodLogTile';
import { GaugePreviewMode, TrendsAnalyticsTile } from './components/tiles/TrendsAnalyticsTile';
import { VoicePanicAnchorTile } from './components/tiles/VoicePanicAnchorTile';
import { StepCounterTile } from './components/tiles/StepCounterTile';
import { SleepTrackerTile } from './components/tiles/SleepTrackerTile';
import { CompanionPanel } from './components/studio/CompanionPanel';
import { ExpressiveButton, ExpressiveIconButton } from './components/watch/ExpressiveControls';

const TherapistSummaryModal = lazy(() =>
  import('./components/studio/TherapistSummaryModal').then((m) => ({
    default: m.TherapistSummaryModal,
  }))
);

interface TileErrorBoundaryProps {
  resetKey: string | number;
  onBackHome?: () => void;
  children: ReactNode;
}

class TileErrorBoundary extends Component<TileErrorBoundaryProps, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: TileErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#121514] px-8 text-center">
          <p className="text-[12px] font-bold text-[#F4F6F5]">Screen unavailable</p>
          <p className="text-[10px] text-[#9CA3A0]">Check connection or retry loading this watch tile.</p>
          <div className="mt-1 flex items-center gap-2">
            <ExpressiveButton
              variant="filled"
              size="xs"
              onClick={() => this.setState({ hasError: false })}
            >
              Retry
            </ExpressiveButton>
            {this.props.onBackHome && (
              <ExpressiveButton variant="outlined" size="xs" onClick={this.props.onBackHome}>
                Home
              </ExpressiveButton>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const IDLE_CROWN = { seq: 0, delta: 0 } as const;
const EMPTY_TAGS: string[] = [];
const NOOP_SCROLL_REPORT = () => {};
const NON_SCROLLABLE_TILES = new Set<TileId>([0, 1, 5, 6, 7]);
const DESKTOP_STUDIO_BREAKPOINT = 920;

function isTextEntryElement(el: Element | null): boolean {
  if (!el) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return ['text', 'search', 'email', 'url', 'tel', 'number', 'password'].includes(type);
  }
  return false;
}

function readViewportSize(): { w: number; h: number } {
  if (typeof window === 'undefined') return { w: 1280, h: 820 };
  const vv = window.visualViewport;
  return {
    w: Math.round(vv?.width ?? window.innerWidth),
    h: Math.round(vv?.height ?? window.innerHeight),
  };
}

export default function App() {
  const {
    state,
    activeStressAlert,
    softStressNudge,
    dismissSoftStressNudge,
    importVaultJSON,
    logMood,
    toggleTagOnMood,
    deleteMood,
    logGratitude,
    deleteGratitude,
    logResetSession,
    addScheduledRoutine,
    toggleScheduledRoutine,
    updateBiometrics,
    triggerStressSpike,
    dismissNotification,
    dismissStressAlert,
    clearNotifications,
    syncNow,
    updateTodaySteps,
    updateTodaySleep,
    updateSettings,
    resetDemoData,
    exportJSON,
    exportCSV,
    exportMarkdown,
  } = useWellbeStore();

  const [activeTile, setActiveTile] = useState<TileId>(0);
  const [now, setNow] = useState<Date>(() => new Date());
  const [trendsRange, setTrendsRange] = useState<7 | 30>(7);
  const [trendsGaugeMode, setTrendsGaugeMode] = useState<GaugePreviewMode>('live');

  // Overlays & Studio UI
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [companionOpen, setCompanionOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= DESKTOP_STUDIO_BREAKPOINT
  );
  const [showcaseMode, setShowcaseMode] = useState(false);
  const [therapistModalOpen, setTherapistModalOpen] = useState(false);
  const [exportFlashSeq, setExportFlashSeq] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [stressSpikeNote, setStressSpikeNote] = useState<string | null>(null);
  const [recentlyLoggedMood, setRecentlyLoggedMood] = useState<{ id: string; seq: number } | null>(
    null
  );
  const syncTimerRef = useRef<number | null>(null);
  const syncNoticeTimerRef = useRef<number | null>(null);
  const spikeNoteTimerRef = useRef<number | null>(null);

  // Watch sub-view & rotary crown plumbing
  const [somaticExternalSubView, setSomaticExternalSubView] = useState<SomaticSubView | null>(null);
  const [hasSubView, setHasSubView] = useState(false);
  const [panicActive, setPanicActive] = useState(false);
  const [autoStartPanicSeq, setAutoStartPanicSeq] = useState(0);
  const [backSignal, setBackSignal] = useState(0);

  const [crownDelta, setCrownDelta] = useState({ seq: 0, delta: 0 });
  const scrollProgress = useMotionValue(0);
  const [hasScrollOverflow, setHasScrollOverflow] = useState(false);
  const [scrollActive, setScrollActive] = useState(false);
  const [hapticPulseSeq, setHapticPulseSeq] = useState(0);
  const [hapticColor, setHapticColor] = useState<string>('#63D4A3');
  const [stageTransition, setStageTransition] = useState<WatchStageTransition>({
    seq: 0,
    kind: 'none',
  });
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => readViewportSize());

  const scrollHideTimerRef = useRef<number | null>(null);
  const exportFlashTimerRef = useRef<number | null>(null);

  // Track visualViewport + window size while locking scale height against mobile virtual keyboard shrink during watch typing
  useEffect(() => {
    let rafId: number | null = null;
    let blurTimer: number | null = null;
    const updateViewport = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const next = readViewportSize();
        const typingActive = isTextEntryElement(document.activeElement);
        setViewport((prev) => {
          const nextH = typingActive ? Math.max(prev.h, next.h) : next.h;
          return prev.w === next.w && prev.h === nextH ? prev : { w: next.w, h: nextH };
        });
      });
    };
    const onFocusOut = () => {
      if (blurTimer) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(updateViewport, 90);
    };
    window.addEventListener('resize', updateViewport, { passive: true });
    window.addEventListener('orientationchange', updateViewport, { passive: true });
    document.addEventListener('focusout', onFocusOut);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      document.removeEventListener('focusout', onFocusOut);
      vv?.removeEventListener('resize', updateViewport);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (blurTimer) window.clearTimeout(blurTimer);
    };
  }, []);

  // Keep watch clock synced cleanly at minute rollovers and when tab regains visibility
  useEffect(() => {
    let timerId: number | null = null;
    const syncClock = () => {
      const next = new Date();
      setNow((prev) =>
        prev.getMinutes() === next.getMinutes() &&
        prev.getHours() === next.getHours() &&
        prev.getDate() === next.getDate()
          ? prev
          : next
      );
      const msUntilNextMinute = (60 - next.getSeconds()) * 1000 - next.getMilliseconds() + 50;
      timerId = window.setTimeout(syncClock, Math.max(250, msUntilNextMinute));
    };
    const msToNextMin = (60 - new Date().getSeconds()) * 1000 - new Date().getMilliseconds() + 50;
    timerId = window.setTimeout(syncClock, Math.max(250, msToNextMin));
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (timerId !== null) window.clearTimeout(timerId);
        syncClock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Keep Anchor Voice tone preset synced with the voice engine
  useEffect(() => {
    setAnchorVoicePreset(state.settings.anchorVoice || 'tender');
  }, [state.settings.anchorVoice]);

  useEffect(() => {
    if (state.settings.btConnected || state.settings.wifiEnabled) {
      setSyncNotice(null);
    }
  }, [state.settings.btConnected, state.settings.wifiEnabled]);

  useEffect(() => {
    if (!state.settings.dndStressAlerts) {
      setStressSpikeNote(null);
    }
  }, [state.settings.dndStressAlerts]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (scrollHideTimerRef.current) window.clearTimeout(scrollHideTimerRef.current);
      if (exportFlashTimerRef.current) window.clearTimeout(exportFlashTimerRef.current);
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      if (syncNoticeTimerRef.current) window.clearTimeout(syncNoticeTimerRef.current);
      if (spikeNoteTimerRef.current) window.clearTimeout(spikeNoteTimerRef.current);
    };
  }, []);

  const triggerHaptic = useCallback(
    (color?: string) => {
      playTapTick(state.settings.audioEnabled);
      if (state.settings.hapticsEnabled) {
        triggerDeviceHaptics(true, 10);
        setHapticColor(color || '#63D4A3');
        setHapticPulseSeq((n) => n + 1);
      }
    },
    [state.settings.audioEnabled, state.settings.hapticsEnabled]
  );

  // Curved Rotary Arc Flash: zero-rerender MotionValue progress + 500ms visibility hold
  const handleScrollReport = useCallback(
    (ratio: number, overflow: boolean) => {
      if (Math.abs(scrollProgress.get() - ratio) >= 0.005) {
        scrollProgress.set(ratio);
      }
      setHasScrollOverflow((prev) => (prev !== overflow ? overflow : prev));
      if (overflow) {
        setScrollActive((prev) => (prev ? prev : true));
        if (scrollHideTimerRef.current) window.clearTimeout(scrollHideTimerRef.current);
        scrollHideTimerRef.current = window.setTimeout(() => setScrollActive(false), 500);
      }
    },
    [scrollProgress]
  );

  const handleSelectTile = useCallback(
    (tile: TileId, radial = false, directionOverride?: 'left' | 'right') => {
      if (state.settings.aodEnabled) {
        updateSettings({ aodEnabled: false });
      }
      if (tile !== 5 && panicActive) {
        stopSpeech();
        stopSanctuaryAudio();
        setPanicActive(false);
      } else if (tile !== 2 && tile !== 5) {
        stopSpeech();
        stopSanctuaryAudio();
      }
      setQuickSettingsOpen(false);
      setNotificationsOpen(false);
      setHasSubView(false);
      setHasScrollOverflow(false);
      scrollProgress.set(0);

      if (tile !== activeTile) {
        const diff = (tile - activeTile + TILES.length) % TILES.length;
        const kind: WatchStageTransition['kind'] = radial
          ? 'radial'
          : directionOverride
          ? directionOverride
          : diff <= TILES.length / 2
          ? 'right'
          : 'left';
        setStageTransition((prev) => ({ seq: prev.seq + 1, kind }));
      }
      setActiveTile(tile);
      triggerHaptic();
    },
    [
      activeTile,
      panicActive,
      scrollProgress,
      state.settings.aodEnabled,
      triggerHaptic,
      updateSettings,
    ]
  );

  const launchVoicePanicAnchor = useCallback(() => {
    primeVoiceAudio();
    dismissStressAlert();
    setQuickSettingsOpen(false);
    setNotificationsOpen(false);
    setHasSubView(false);
    setHasScrollOverflow(false);
    scrollProgress.set(0);
    if (state.settings.aodEnabled) {
      updateSettings({ aodEnabled: false });
    }
    setStageTransition((prev) => ({ seq: prev.seq + 1, kind: 'radial' }));
    setActiveTile(5);
    setAutoStartPanicSeq((n) => n + 1);
    triggerHaptic('#F0B0A3');
  }, [dismissStressAlert, scrollProgress, state.settings.aodEnabled, triggerHaptic, updateSettings]);

  const launchProtocol = useCallback(
    (protocolId: string, minsOverride?: number) => {
      primeVoiceAudio();
      const proto = SOMATIC_PROTOCOLS.find((p) => p.id === protocolId) || SOMATIC_PROTOCOLS[0];
      if (state.settings.aodEnabled) {
        updateSettings({ aodEnabled: false });
      }
      handleSelectTile(2, true);
      setSomaticExternalSubView({
        type: 'player',
        protocol: proto,
        durationMin: minsOverride ?? state.settings.defaultResetMinutes,
      });
    },
    [handleSelectTile, state.settings.aodEnabled, state.settings.defaultResetMinutes, updateSettings]
  );

  const handleWakeFromAod = useCallback(() => {
    updateSettings({ aodEnabled: false });
    triggerHaptic('#63D4A3');
  }, [triggerHaptic, updateSettings]);

  const handleSideButtonPress = useCallback(() => {
    dismissStressAlert();
    setQuickSettingsOpen(false);
    setNotificationsOpen(false);
    if (state.settings.aodEnabled) {
      updateSettings({ aodEnabled: false });
    }
    if (panicActive) {
      stopSpeech();
      stopSanctuaryAudio();
      setPanicActive(false);
    }
    if (activeTile === 1 && !hasSubView) {
      handleSelectTile(0, true);
    } else {
      handleSelectTile(1, true);
      triggerHaptic('#F0D57B');
    }
  }, [
    activeTile,
    hasSubView,
    panicActive,
    state.settings.aodEnabled,
    dismissStressAlert,
    handleSelectTile,
    triggerHaptic,
    updateSettings,
  ]);

  const handleCrownNudge = useCallback(
    (delta: number) => {
      playCrownClick(state.settings.audioEnabled);
      if (state.settings.hapticsEnabled) {
        setHapticPulseSeq((n) => n + 1);
      }

      if (state.settings.aodEnabled && !quickSettingsOpen && !notificationsOpen && !activeStressAlert) {
        updateSettings({ aodEnabled: false });
        triggerHaptic('#63D4A3');
        return;
      }

      // Context-aware crown physics on Watch Home (0):
      // Scroll/Arrow Up -> Notifications tile screen above Home
      // Scroll/Arrow Down -> Pixel Watch Wear OS 5 Settings tile screen below Home
      if (
        activeTile === 0 &&
        !hasSubView &&
        !quickSettingsOpen &&
        !notificationsOpen &&
        !activeStressAlert
      ) {
        if (delta < 0) {
          setQuickSettingsOpen(false);
          setNotificationsOpen(true);
          triggerHaptic('#E8C96D');
        } else if (delta > 0) {
          setNotificationsOpen(false);
          setQuickSettingsOpen(true);
          triggerHaptic('#93BBE0');
        }
        return;
      }

      setScrollActive(true);
      if (scrollHideTimerRef.current) window.clearTimeout(scrollHideTimerRef.current);
      scrollHideTimerRef.current = window.setTimeout(() => setScrollActive(false), 1200);
      setCrownDelta((prev) => ({ seq: prev.seq + 1, delta }));
    },
    [
      state.settings.audioEnabled,
      state.settings.hapticsEnabled,
      state.settings.aodEnabled,
      activeTile,
      hasSubView,
      quickSettingsOpen,
      notificationsOpen,
      activeStressAlert,
      triggerHaptic,
      updateSettings,
    ]
  );

  const handleOpenQuickSettings = useCallback(() => {
    triggerHaptic('#93BBE0');
    setNotificationsOpen(false);
    setQuickSettingsOpen(true);
  }, [triggerHaptic]);

  const handleOpenNotifications = useCallback(() => {
    triggerHaptic('#E8C96D');
    setQuickSettingsOpen(false);
    setNotificationsOpen(true);
  }, [triggerHaptic]);

  const handleCloseVerticalOverlay = useCallback(() => {
    triggerHaptic();
    setQuickSettingsOpen(false);
    setNotificationsOpen(false);
    if (NON_SCROLLABLE_TILES.has(activeTile)) {
      setHasScrollOverflow(false);
      scrollProgress.set(0);
      setScrollActive(false);
    }
  }, [activeTile, scrollProgress, triggerHaptic]);

  const handleBackGesture = useCallback(() => {
    if (quickSettingsOpen) {
      triggerHaptic();
      setQuickSettingsOpen(false);
      if (NON_SCROLLABLE_TILES.has(activeTile)) {
        setHasScrollOverflow(false);
        scrollProgress.set(0);
        setScrollActive(false);
      }
      return;
    }
    if (notificationsOpen) {
      triggerHaptic();
      setNotificationsOpen(false);
      if (NON_SCROLLABLE_TILES.has(activeTile)) {
        setHasScrollOverflow(false);
        scrollProgress.set(0);
        setScrollActive(false);
      }
      return;
    }
    if (activeStressAlert) {
      triggerHaptic();
      dismissStressAlert();
      return;
    }
    if (hasSubView) {
      triggerHaptic();
      setBackSignal((n) => n + 1);
      return;
    }
    if (activeTile !== 0) {
      handleSelectTile(0, false, 'left');
    }
  }, [
    triggerHaptic,
    quickSettingsOpen,
    notificationsOpen,
    activeStressAlert,
    dismissStressAlert,
    hasSubView,
    activeTile,
    handleSelectTile,
    scrollProgress,
  ]);

  const handleWatchExport = useCallback(() => {
    exportJSON();
    playConfirmChime(state.settings.audioEnabled);
    setExportFlashSeq((n) => n + 1);
    if (exportFlashTimerRef.current) window.clearTimeout(exportFlashTimerRef.current);
    exportFlashTimerRef.current = window.setTimeout(() => {
      setExportFlashSeq(0);
      exportFlashTimerRef.current = null;
    }, 2600);
  }, [exportJSON, state.settings.audioEnabled]);

  const radiosRef = useRef({
    btConnected: state.settings.btConnected ?? true,
    wifiEnabled: state.settings.wifiEnabled ?? true,
  });
  radiosRef.current = {
    btConnected: state.settings.btConnected ?? true,
    wifiEnabled: state.settings.wifiEnabled ?? true,
  };

  const handleSyncWatch = useCallback(() => {
    const btOn = radiosRef.current.btConnected;
    const wifiOn = radiosRef.current.wifiEnabled;
    if (!btOn && !wifiOn) {
      triggerHaptic('#E8C96D');
      setSyncNotice('Enable Bluetooth or Wi-Fi in Settings to sync.');
      if (syncNoticeTimerRef.current) window.clearTimeout(syncNoticeTimerRef.current);
      syncNoticeTimerRef.current = window.setTimeout(() => {
        setSyncNotice(null);
        syncNoticeTimerRef.current = null;
      }, 3600);
      return;
    }
    setSyncNotice(null);
    triggerHaptic('#63D4A3');
    setIsSyncing(true);
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      setIsSyncing(false);
      if (!radiosRef.current.btConnected && !radiosRef.current.wifiEnabled) {
        setSyncNotice('Enable Bluetooth or Wi-Fi in Settings to sync.');
        return;
      }
      syncNow();
    }, 950);
  }, [syncNow, triggerHaptic]);

  const isDesktopLayout = viewport.w >= DESKTOP_STUDIO_BREAKPOINT;
  const isDesktopLayoutRef = useRef(isDesktopLayout);
  isDesktopLayoutRef.current = isDesktopLayout;
  const showCompanion = !showcaseMode && companionOpen;
  const isMobileCompanionDrawer = showCompanion && !isDesktopLayout;

  const handleCloseCompanion = useCallback(() => setCompanionOpen(false), []);
  const handleSelectTileFromStudio = useCallback(
    (tile: TileId) => {
      handleSelectTile(tile);
      if (!isDesktopLayoutRef.current) {
        setCompanionOpen(false);
      }
    },
    [handleSelectTile]
  );
  const handleOpenTherapistModal = useCallback(() => {
    if (!isDesktopLayoutRef.current) {
      setCompanionOpen(false);
    }
    setTherapistModalOpen(true);
  }, []);
  const handleTriggerStressSpike = useCallback(() => {
    triggerHaptic();
    const { suppressedByDnd } = triggerStressSpike();
    if (suppressedByDnd) {
      setStressSpikeNote('Spike logged quietly to Watch Notifications (DND On).');
      if (spikeNoteTimerRef.current) window.clearTimeout(spikeNoteTimerRef.current);
      spikeNoteTimerRef.current = window.setTimeout(() => {
        setStressSpikeNote(null);
        spikeNoteTimerRef.current = null;
      }, 4500);
      return;
    }
    setStressSpikeNote(null);
    if (!isDesktopLayoutRef.current) {
      setCompanionOpen(false);
    }
  }, [triggerHaptic, triggerStressSpike]);
  const handleExportMarkdownCurrentRange = useCallback(
    () => exportMarkdown(trendsRange),
    [exportMarkdown, trendsRange]
  );

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, []);

  // Global keyboard shortcuts (ArrowLeft/Right tiles, ArrowUp/Down crown, Escape back, Space panic)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (therapistModalOpen) {
          setTherapistModalOpen(false);
        } else if (isMobileCompanionDrawer) {
          setCompanionOpen(false);
        } else {
          handleBackGesture();
        }
        return;
      }

      if (therapistModalOpen || isMobileCompanionDrawer) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;

      const inArrowWidget = Boolean(
        target?.closest('[role="slider"], [role="spinbutton"], [role="listbox"], [role="menu"], [role="tablist"]')
      );

      if (e.key === 'ArrowRight') {
        if (inArrowWidget) return;
        e.preventDefault();
        if (!hasSubView && !quickSettingsOpen && !notificationsOpen && !activeStressAlert) {
          handleSelectTile((((activeTile + 1) % TILES.length) as TileId), false, 'right');
        }
      } else if (e.key === 'ArrowLeft') {
        if (inArrowWidget) return;
        e.preventDefault();
        if (!hasSubView && !quickSettingsOpen && !notificationsOpen && !activeStressAlert) {
          handleSelectTile((((activeTile - 1 + TILES.length) % TILES.length) as TileId), false, 'left');
        }
      } else if (e.key === 'ArrowUp') {
        if (inArrowWidget) return;
        e.preventDefault();
        if (activeTile === 2 && !hasSubView && e.shiftKey) {
          const presets = [1, 2, 3, 5, 8];
          const idx = presets.indexOf(state.settings.defaultResetMinutes);
          const next = idx > 0 ? presets[idx - 1] : presets[0];
          updateSettings({ defaultResetMinutes: next });
        } else if (activeTile === 4 && !hasSubView && e.shiftKey) {
          setTrendsRange(7);
        } else {
          handleCrownNudge(-1);
        }
      } else if (e.key === 'ArrowDown') {
        if (inArrowWidget) return;
        e.preventDefault();
        if (activeTile === 2 && !hasSubView && e.shiftKey) {
          const presets = [1, 2, 3, 5, 8];
          const idx = presets.indexOf(state.settings.defaultResetMinutes);
          const next = idx >= 0 && idx < presets.length - 1 ? presets[idx + 1] : presets[presets.length - 1];
          updateSettings({ defaultResetMinutes: next });
        } else if (activeTile === 4 && !hasSubView && e.shiftKey) {
          setTrendsRange(30);
        } else {
          handleCrownNudge(1);
        }
      } else if (e.code === 'Space') {
        if (
          e.shiftKey ||
          target?.closest(
            'button, a[href], summary, [role="button"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="slider"], [role="menuitem"]'
          )
        ) {
          return;
        }
        e.preventDefault();
        handleSideButtonPress();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTile,
    hasSubView,
    quickSettingsOpen,
    notificationsOpen,
    activeStressAlert,
    therapistModalOpen,
    isMobileCompanionDrawer,
    state.settings.defaultResetMinutes,
    handleSelectTile,
    handleCrownNudge,
    handleBackGesture,
    handleSideButtonPress,
    updateSettings,
  ]);

  const latestMood = state.moods[0];
  const todayBio = state.dailyBiometrics[state.dailyBiometrics.length - 1];
  const todaySteps = todayBio?.steps ?? 7200;
  const unreadNotificationCount = state.notifications.filter((n) => !n.dismissed).length;
  const timeText = formatClock(now);
  const verticalOverlay: 'none' | 'notifications' | 'settings' = notificationsOpen
    ? 'notifications'
    : quickSettingsOpen
    ? 'settings'
    : 'none';
  const overlayOpen = quickSettingsOpen || notificationsOpen || Boolean(activeStressAlert);
  const tileCrownDelta = verticalOverlay === 'none' ? crownDelta : IDLE_CROWN;
  const tileScrollReport = verticalOverlay === 'none' ? handleScrollReport : NOOP_SCROLL_REPORT;

  const handleOpenNotificationsDirect = useCallback(() => setNotificationsOpen(true), []);
  const handleToggleCharging = useCallback(
    () => updateBiometrics({ isCharging: !state.liveBiometrics.isCharging }),
    [state.liveBiometrics.isCharging, updateBiometrics]
  );
  const handleRulerLogMood = useCallback(
    (q: RulerQuadrant, emo: string, tags: string[]) => {
      playConfirmChime(state.settings.audioEnabled);
      const saved = logMood(q, emo, tags);
      setRecentlyLoggedMood((prev) => ({
        id: saved.id,
        seq: (prev?.seq ?? 0) + 1,
      }));
      return saved;
    },
    [logMood, state.settings.audioEnabled]
  );
  const handleLaunchProtocolDefault = useCallback(
    (id: string) => launchProtocol(id),
    [launchProtocol]
  );
  const handleOpenMoodLog = useCallback(() => handleSelectTile(3, true), [handleSelectTile]);
  const handleJumpToEmotions = useCallback(() => handleSelectTile(1, true), [handleSelectTile]);
  const handleConsumeExternalSubView = useCallback(() => setSomaticExternalSubView(null), []);
  const handleChangeResetDuration = useCallback(
    (mins: number) => updateSettings({ defaultResetMinutes: mins }),
    [updateSettings]
  );
  const handleToggleAudio = useCallback(
    () => updateSettings({ audioEnabled: !state.settings.audioEnabled }),
    [state.settings.audioEnabled, updateSettings]
  );
  const handleCompleteReset = useCallback(
    (params: Parameters<typeof logResetSession>[0]) => {
      playConfirmChime(state.settings.audioEnabled);
      logResetSession(params);
    },
    [logResetSession, state.settings.audioEnabled]
  );
  const handleSaveGratitude = useCallback(
    (text: string, tag: string) => {
      logGratitude(text, tag);
      const saved = logMood('green', 'Grateful', [tag], text);
      setRecentlyLoggedMood((prev) => ({
        id: saved.id,
        seq: (prev?.seq ?? 0) + 1,
      }));
    },
    [logGratitude, logMood]
  );
  const handleConsumeRecentlyLogged = useCallback(() => setRecentlyLoggedMood(null), []);
  const handleStartReset3m = useCallback(
    (protocolId: string) => launchProtocol(protocolId, 3),
    [launchProtocol]
  );
  const handleQuickRepeatMood = useCallback(() => {
    const q = latestMood?.quadrant || 'green';
    const emo = latestMood?.emotion || 'Calm';
    const tags = latestMood?.tags || EMPTY_TAGS;
    playConfirmChime(state.settings.audioEnabled);
    const saved = logMood(q, emo, tags);
    setRecentlyLoggedMood((prev) => ({
      id: saved.id,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, [latestMood, logMood, state.settings.audioEnabled]);
  const handleQuickSigh = useCallback(() => {
    dismissSoftStressNudge();
    launchProtocol('phys-sigh', 1);
  }, [dismissSoftStressNudge, launchProtocol]);
  const handleChangeTrendsGaugeMode = useCallback(
    (mode: GaugePreviewMode) => {
      setTrendsGaugeMode(mode);
      if (activeTile !== 4 && mode !== 'live') {
        handleSelectTile(4, false);
      }
    },
    [activeTile, handleSelectTile]
  );
  const handleOpenTherapistSheetFromWatch = useCallback(() => setTherapistModalOpen(true), []);
  const handleConsumeAutoStartPanic = useCallback(() => setAutoStartPanicSeq(0), []);
  const handleAddSteps = useCallback(
    (delta: number) => updateTodaySteps(todaySteps + delta),
    [todaySteps, updateTodaySteps]
  );

  // Compute exact viewport-fit scale so the entire watch (bezel, straps, crown & screen) never clips on narrow/short screens
  const WATCH_BASE_W = 504;
  const WATCH_BASE_H = 524;
  const showHardwareLegend = !showcaseMode && viewport.h >= 440;
  const isSideBySide = isDesktopLayout && showCompanion;
  const sidePanelW = viewport.w >= 1280 ? 356 : 340;
  const availWatchW = isSideBySide
    ? Math.max(260, viewport.w - sidePanelW - 64)
    : Math.max(220, viewport.w - 16);
  const reservedH = showcaseMode
    ? viewport.h < 520
      ? 52
      : 76
    : (viewport.w < 640 || viewport.h < 580 ? 118 : 142) + (showHardwareLegend ? 32 : 0);
  const availWatchH = Math.max(196, viewport.h - reservedH);
  const watchScale = Math.max(
    0.34,
    Math.min(1, availWatchW / WATCH_BASE_W, availWatchH / WATCH_BASE_H)
  );
  const scaledWatchW = Math.round(WATCH_BASE_W * watchScale);
  const scaledWatchH = Math.round(WATCH_BASE_H * watchScale);

  return (
    <MotionConfig reducedMotion="user">
    <div
      className={`no-scrollbar relative flex min-h-[100dvh] w-full flex-col overflow-x-clip bg-[#272525] text-[#F5F4F2] min-[920px]:h-[100dvh] min-[920px]:overflow-y-auto ${
        isMobileCompanionDrawer ? 'h-[100dvh] overflow-hidden' : ''
      }`}
      style={{
        backgroundImage:
          'radial-gradient(ellipse 92% 82% at 50% 42%, #323030 0%, #272525 48%, #171616 100%)',
      }}
    >
      {/* Overhead Neutral Studio Light Shining onto the Watch Showcase */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 transition-all duration-700"
        style={{
          backgroundImage: [
            'radial-gradient(ellipse 64% 46% at 50% -6%, rgba(255, 255, 255, 0.17) 0%, rgba(248, 247, 245, 0.08) 36%, rgba(39, 37, 37, 0) 74%)',
            'linear-gradient(155deg, rgba(255, 255, 255, 0.055) 0%, rgba(39, 37, 37, 0) 42%, rgba(12, 11, 11, 0.34) 100%)',
          ].join(', '),
        }}
      />

      {/* Minimal Floating Top Studio Controls */}
      <div
        inert={therapistModalOpen || isMobileCompanionDrawer || undefined}
        aria-hidden={therapistModalOpen || isMobileCompanionDrawer || undefined}
        className="no-print relative z-20 flex shrink-0 items-center justify-between gap-2 px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-6 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))]"
      >
        {!showcaseMode ? (
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-bold tracking-tight text-[#F5F4F2] sm:text-base">
              WELLBE+ <span className="hidden min-[380px]:inline">Watch</span>
            </span>
          </div>
        ) : (
          <div />
        )}

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ExpressiveButton
            variant="outlined"
            size="sm"
            selected={showcaseMode}
            leadingIcon={
              showcaseMode ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />
            }
            className="backdrop-blur-sm"
            onClick={() => setShowcaseMode((s) => !s)}
          >
            {showcaseMode ? (
              'Exit Showcase'
            ) : (
              <>
                <span className="hidden sm:inline">Pure </span>Showcase
              </>
            )}
          </ExpressiveButton>

          {!showcaseMode && (
            <ExpressiveButton
              variant="outlined"
              size="sm"
              selected={companionOpen}
              aria-expanded={companionOpen}
              aria-controls="companion-studio-panel"
              leadingIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
              className="backdrop-blur-sm"
              onClick={() => setCompanionOpen((o) => !o)}
            >
              <span className="hidden sm:inline">Studio </span>Controls
            </ExpressiveButton>
          )}
        </div>
      </div>

      {/* Main Full-Width Stage: Centered Pixel Watch 3 + Far-Right Docked Companion Panel */}
      <main
        inert={therapistModalOpen || isMobileCompanionDrawer || undefined}
        aria-hidden={therapistModalOpen || isMobileCompanionDrawer || undefined}
        className="no-print relative z-10 flex w-full flex-1 flex-col items-center justify-center gap-4 px-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] min-[920px]:min-h-0 min-[920px]:flex-row min-[920px]:items-center min-[920px]:justify-between min-[920px]:gap-6 min-[920px]:pb-6 min-[920px]:pl-6 min-[920px]:pr-4"
      >
        {/* Balancing spacer on ultra-wide screens so watch stays true viewport-center while panel hugs the far-right wall */}
        {isSideBySide && (
          <div className="hidden 2xl:block 2xl:w-[356px] 2xl:shrink-0" aria-hidden="true" />
        )}

        {/* Center Watch Stage */}
        <div className="relative flex w-full flex-1 flex-col items-center justify-center">
          {/* Soft Neutral Key-Light Halo Centered Behind Watch */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 h-[min(640px,100vw)] w-[min(640px,100vw)] -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255, 255, 255, 0.095) 0%, rgba(245, 244, 242, 0.04) 36%, rgba(39, 37, 37, 0) 70%)',
            }}
          />

          {/* Tile Switcher Header Above Watch (hidden in Pure Showcase Mode) */}
          {!showcaseMode ? (
            <div className="relative z-10 mb-2 sm:mb-4 flex items-center gap-3">
              <ExpressiveIconButton
                variant="outlined"
                size={32}
                ariaLabel="Previous tile"
                onClick={() =>
                  handleSelectTile(
                    (((activeTile - 1 + TILES.length) % TILES.length) as TileId),
                    false,
                    'left'
                  )
                }
              >
                <ChevronLeft className="h-4 w-4" />
              </ExpressiveIconButton>

              <div
                aria-live="polite"
                aria-atomic="true"
                className="min-w-[164px] sm:min-w-[172px] text-center"
              >
                <p className="text-xs font-semibold text-[#F5F4F2]">{TILES[activeTile].label}</p>
                <p className="font-mono text-[11px] text-[#A8A4A4] tabular-nums">
                  {`Screen ${activeTile + 1} of ${TILES.length}`}
                </p>
              </div>

              <ExpressiveIconButton
                variant="outlined"
                size={32}
                ariaLabel="Next tile"
                onClick={() =>
                  handleSelectTile((((activeTile + 1) % TILES.length) as TileId), false, 'right')
                }
              >
                <ChevronRight className="h-4 w-4" />
              </ExpressiveIconButton>
            </div>
          ) : (
            <p className="sr-only" aria-live="polite" aria-atomic="true">
              {`${TILES[activeTile].label}, Screen ${activeTile + 1} of ${TILES.length}`}
            </p>
          )}

          {/* Layout-sized responsive wrapper: guarantees the entire watch fits cleanly on any mobile screen */}
          <div
            className="relative z-10 shrink-0"
            style={{
              width: `${scaledWatchW}px`,
              height: `${scaledWatchH}px`,
            }}
          >
            <div
              className="flex origin-top-left items-start justify-center"
              style={{
                width: `${WATCH_BASE_W}px`,
                height: `${WATCH_BASE_H}px`,
                transform: `scale(${watchScale})`,
              }}
            >
            <WatchChassis
              activeTile={activeTile}
              onSelectTile={handleSelectTile}
              onCrownNudge={handleCrownNudge}
              onSideButtonPress={handleSideButtonPress}
              onOpenQuickSettings={handleOpenQuickSettings}
              onOpenNotifications={handleOpenNotifications}
              onCloseVerticalOverlay={handleCloseVerticalOverlay}
              verticalOverlay={verticalOverlay}
              renderTopSheet={() => (
                <NotificationsDrawer
                  active={notificationsOpen}
                  timeText={timeText}
                  notifications={state.notifications}
                  dndStressAlerts={state.settings.dndStressAlerts}
                  crownDelta={notificationsOpen ? crownDelta : IDLE_CROWN}
                  onScrollReport={notificationsOpen ? handleScrollReport : NOOP_SCROLL_REPORT}
                  onLaunchPanic={launchVoicePanicAnchor}
                  onOpenEmotions={() => handleSelectTile(1, true)}
                  onOpenRoutines={() => handleSelectTile(2, true)}
                  onOpenTrends={() => handleSelectTile(4, false)}
                  onDismissNotification={dismissNotification}
                  onClearAll={clearNotifications}
                  onClose={handleCloseVerticalOverlay}
                  onHaptic={triggerHaptic}
                />
              )}
              renderBottomSheet={() => (
                <QuickSettingsShade
                  active={quickSettingsOpen}
                  timeText={timeText}
                  settings={state.settings}
                  biometrics={state.liveBiometrics}
                  crownDelta={quickSettingsOpen ? crownDelta : IDLE_CROWN}
                  onScrollReport={quickSettingsOpen ? handleScrollReport : NOOP_SCROLL_REPORT}
                  onUpdateSettings={updateSettings}
                  onToggleCharging={handleToggleCharging}
                  onQuickExport={handleWatchExport}
                  onSyncWatch={handleSyncWatch}
                  isSyncing={isSyncing}
                  syncNotice={syncNotice}
                  onClose={handleCloseVerticalOverlay}
                  onHaptic={triggerHaptic}
                />
              )}
              onBackGesture={handleBackGesture}
              hasSubView={hasSubView}
              scrollProgress={scrollProgress}
              hasScrollOverflow={hasScrollOverflow}
              scrollActive={scrollActive}
              hapticPulseSeq={hapticPulseSeq}
              hapticColor={hapticColor}
              hapticsEnabled={state.settings.hapticsEnabled}
              stageTransition={stageTransition}
              caseFinish={state.settings.caseFinish}
              aodEnabled={state.settings.aodEnabled}
              brightnessPct={state.settings.brightnessPct}
              onWakeAod={handleWakeFromAod}
              panicActive={panicActive}
              overlayOpen={overlayOpen}
              showLegend={false}
            >
              {/* Active Tile Content: 0 Home | 1 Emotions | 2 Routines | 3 Log | 4 Trends | 5 Panic Anchor */}
              <div
                className="relative h-full w-full"
                inert={Boolean(activeStressAlert) || undefined}
                aria-hidden={Boolean(activeStressAlert) || undefined}
              >
                {activeTile === 0 && (
                  <WatchFaceTile
                    now={now}
                    latestMood={latestMood}
                    biometrics={state.liveBiometrics}
                    aodEnabled={state.settings.aodEnabled}
                    btConnected={state.settings.btConnected}
                    wifiEnabled={state.settings.wifiEnabled}
                    unreadCount={unreadNotificationCount}
                    isSyncing={isSyncing}
                    onJumpTile={handleSelectTile}
                    onQuickRepeatMood={handleQuickRepeatMood}
                    onQuickSigh={handleQuickSigh}
                    onLaunchPanic={launchVoicePanicAnchor}
                    onOpenNotifications={handleOpenNotificationsDirect}
                    onToggleCharging={handleToggleCharging}
                    onWakeAod={handleWakeFromAod}
                    onHaptic={triggerHaptic}
                  />
                )}

                <TileErrorBoundary
                  resetKey={activeTile}
                  onBackHome={() => handleSelectTile(0, true)}
                >
                  {activeTile === 1 && (
                    <RulerGridTile
                      timeText={timeText}
                      biometrics={state.liveBiometrics}
                      preselectedTags={EMPTY_TAGS}
                      onLogMood={handleRulerLogMood}
                      onToggleTag={toggleTagOnMood}
                      onLaunchPanic={launchVoicePanicAnchor}
                      onLaunchProtocol={handleLaunchProtocolDefault}
                      onOpenMoodLog={handleOpenMoodLog}
                      onSubViewChange={setHasSubView}
                      onHaptic={triggerHaptic}
                      backSignal={backSignal}
                    />
                  )}

                  {activeTile === 2 && (
                    <SomaticResetsTile
                      timeText={timeText}
                      biometrics={state.liveBiometrics}
                      latestMood={latestMood}
                      scheduledRoutines={state.scheduledRoutines}
                      durationMin={state.settings.defaultResetMinutes}
                      audioEnabled={state.settings.audioEnabled}
                      externalSubView={somaticExternalSubView}
                      onConsumeExternalSubView={handleConsumeExternalSubView}
                      onChangeDuration={handleChangeResetDuration}
                      onToggleAudio={handleToggleAudio}
                      onLaunchPanic={launchVoicePanicAnchor}
                      onCompleteReset={handleCompleteReset}
                      onSaveGratitude={handleSaveGratitude}
                      onAddRoutine={addScheduledRoutine}
                      onToggleRoutine={toggleScheduledRoutine}
                      onSubViewChange={setHasSubView}
                      crownDelta={tileCrownDelta}
                      onScrollReport={tileScrollReport}
                      onHaptic={triggerHaptic}
                      backSignal={backSignal}
                    />
                  )}

                  {activeTile === 3 && (
                    <MoodLogTile
                      timeText={timeText}
                      moods={state.moods}
                      gratitudes={state.gratitudes}
                      onToggleTag={toggleTagOnMood}
                      onDeleteMood={deleteMood}
                      onDeleteGratitude={deleteGratitude}
                      onJumpToEmotions={handleJumpToEmotions}
                      onSyncNow={handleSyncWatch}
                      isSyncing={isSyncing}
                      syncNotice={syncNotice}
                      onSubViewChange={setHasSubView}
                      crownDelta={tileCrownDelta}
                      onScrollReport={tileScrollReport}
                      onHaptic={triggerHaptic}
                      backSignal={backSignal}
                      recentlyLoggedMood={recentlyLoggedMood}
                      onConsumeRecentlyLogged={handleConsumeRecentlyLogged}
                    />
                  )}

                  {activeTile === 4 && (
                    <TrendsAnalyticsTile
                      timeText={timeText}
                      state={state}
                      rangeDays={trendsRange}
                      previewMode={trendsGaugeMode}
                      onChangeRange={setTrendsRange}
                      onStartReset={handleStartReset3m}
                      onOpenFullTherapistSheet={handleOpenTherapistSheetFromWatch}
                      isSyncing={isSyncing}
                      onSubViewChange={setHasSubView}
                      crownDelta={tileCrownDelta}
                      onScrollReport={tileScrollReport}
                      onHaptic={triggerHaptic}
                      backSignal={backSignal}
                    />
                  )}

                  {activeTile === 5 && (
                    <VoicePanicAnchorTile
                      timeText={timeText}
                      biometrics={state.liveBiometrics}
                      audioEnabled={state.settings.audioEnabled}
                      autoStartSeq={autoStartPanicSeq}
                      onConsumeAutoStart={handleConsumeAutoStartPanic}
                      onToggleAudio={handleToggleAudio}
                      onCompleteReset={handleCompleteReset}
                      onPanicStateChange={setPanicActive}
                      onSubViewChange={setHasSubView}
                      onHaptic={triggerHaptic}
                      backSignal={backSignal}
                    />
                  )}

                  {activeTile === 6 && (
                    <StepCounterTile
                      timeText={timeText}
                      steps={todaySteps}
                      goal={10000}
                      dailyBiometrics={state.dailyBiometrics}
                      onAddSteps={handleAddSteps}
                      onHaptic={triggerHaptic}
                    />
                  )}

                  {activeTile === 7 && (
                    <SleepTrackerTile
                      timeText={timeText}
                      sleepHours={state.liveBiometrics.sleepHours}
                      deepPct={todayBio?.sleepDeepPct ?? 21}
                      remPct={todayBio?.sleepRemPct ?? 24}
                      goalHours={8}
                      onUpdateSleep={updateTodaySleep}
                      onHaptic={triggerHaptic}
                    />
                  )}
                </TileErrorBoundary>
              </div>

              {softStressNudge &&
                !activeStressAlert &&
                !panicActive &&
                !state.settings.aodEnabled &&
                verticalOverlay === 'none' &&
                !hasSubView && (
                  <GentleStressNudgeBanner
                    key={softStressNudge.seq}
                    reason={softStressNudge.reason}
                    onStartQuickSigh={handleQuickSigh}
                    onDismiss={dismissSoftStressNudge}
                  />
                )}

              {activeStressAlert && (
                <StressAlertOverlay
                  alert={activeStressAlert}
                  onLaunchPanic={launchVoicePanicAnchor}
                  onOpenGrid={() => {
                    dismissStressAlert();
                    handleSelectTile(1, true);
                  }}
                  onDismiss={dismissStressAlert}
                />
              )}
            </WatchChassis>
            </div>
          </div>

          {/* Crisp Unscaled Hardware Cue Legend Below Watch (never shrinks to unreadably tiny text on phones) */}
          {showHardwareLegend && (
            <div className="relative z-10 mt-2.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 px-3 text-[11px] text-[#A8A4A4]">
              <button
                type="button"
                onClick={handleSideButtonPress}
                className="flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[#E5E9E7] transition-colors hover:text-[#F0D57B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/75"
              >
                <Sun aria-hidden="true" className="h-3.5 w-3.5 text-[#F0D57B]" />
                <span>2 o&apos;clock: Emotions</span>
              </button>
              <span aria-hidden="true" className="text-[#5A625F]">·</span>
              <span className="whitespace-nowrap">Swipe ← → Tiles</span>
              <span aria-hidden="true" className="hidden text-[#5A625F] min-[440px]:inline">
                ·
              </span>
              <span className="whitespace-nowrap">Swipe ↑ ↓ Edge</span>
            </div>
          )}
        </div>

        {/* Far-Right Anchored Companion Studio Panel (Desktop >= 920px) */}
        {isSideBySide && (
          <div className="min-[920px]:ml-auto min-[920px]:flex min-[920px]:w-[340px] min-[920px]:shrink-0 min-[920px]:justify-end xl:w-[356px]">
            <CompanionPanel
              open={companionOpen}
              onClose={handleCloseCompanion}
              activeTile={activeTile}
              onSelectTile={handleSelectTileFromStudio}
              biometrics={state.liveBiometrics}
              todaySteps={todaySteps}
              settings={state.settings}
              exportFlashSeq={exportFlashSeq}
              trendsGaugeMode={trendsGaugeMode}
              onChangeTrendsGaugeMode={handleChangeTrendsGaugeMode}
              onUpdateBiometrics={updateBiometrics}
              onUpdateTodaySteps={updateTodaySteps}
              onTriggerStressSpike={handleTriggerStressSpike}
              onSyncWatch={handleSyncWatch}
              isSyncing={isSyncing}
              syncNotice={syncNotice}
              stressSpikeNote={stressSpikeNote}
              onUpdateSettings={updateSettings}
              onOpenTherapistModal={handleOpenTherapistModal}
              onExportJSON={exportJSON}
              onExportCSV={exportCSV}
              onExportMarkdown={handleExportMarkdownCurrentRange}
              onImportVaultJSON={importVaultJSON}
              onResetDemoData={resetDemoData}
            />
          </div>
        )}
      </main>

      {/* Mobile Companion Studio Bottom-Sheet Drawer (< 920px) */}
      {isMobileCompanionDrawer && (
        <div className="no-print fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-4">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Close Companion Studio Panel"
            onClick={handleCloseCompanion}
            className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
          />
          <div className="relative z-10 flex w-full justify-center">
            <CompanionPanel
              open={companionOpen}
              mobileDrawer
              onClose={handleCloseCompanion}
              activeTile={activeTile}
              onSelectTile={handleSelectTileFromStudio}
              biometrics={state.liveBiometrics}
              todaySteps={todaySteps}
              settings={state.settings}
              exportFlashSeq={exportFlashSeq}
              trendsGaugeMode={trendsGaugeMode}
              onChangeTrendsGaugeMode={handleChangeTrendsGaugeMode}
              onUpdateBiometrics={updateBiometrics}
              onUpdateTodaySteps={updateTodaySteps}
              onTriggerStressSpike={handleTriggerStressSpike}
              onSyncWatch={handleSyncWatch}
              isSyncing={isSyncing}
              syncNotice={syncNotice}
              stressSpikeNote={stressSpikeNote}
              onUpdateSettings={updateSettings}
              onOpenTherapistModal={handleOpenTherapistModal}
              onExportJSON={exportJSON}
              onExportCSV={exportCSV}
              onExportMarkdown={handleExportMarkdownCurrentRange}
              onImportVaultJSON={importVaultJSON}
              onResetDemoData={resetDemoData}
            />
          </div>
        </div>
      )}

      {/* One-Page Therapist Summary & Print Modal (code-split and mounted lazily when open) */}
      {therapistModalOpen && (
        <TileErrorBoundary
          resetKey={String(therapistModalOpen)}
          onBackHome={() => setTherapistModalOpen(false)}
        >
          <Suspense fallback={null}>
            <TherapistSummaryModal
              open={therapistModalOpen}
              onClose={() => setTherapistModalOpen(false)}
              state={state}
              rangeDays={trendsRange}
              onChangeRange={setTrendsRange}
              onExportJSON={exportJSON}
              onExportCSV={exportCSV}
              onExportMarkdown={exportMarkdown}
            />
          </Suspense>
        </TileErrorBoundary>
      )}
    </div>
    </MotionConfig>
  );
}
