import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  Clock,
  Heart,
  Moon,
  Plus,
  RefreshCw,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  CONTEXT_TAGS,
  GratitudeEntry,
  MoodEntry,
  RULER_THEMES,
  RulerQuadrant,
} from '../../types';
import { m3Colors, m3Shapes, m3Springs } from '../../styles/m3Tokens';
import {
  ExpressiveMorphLoader,
  ExpressiveWatchCardSkeleton,
} from '../watch/ExpressiveLoaders';
import {
  CurvedTimeText,
  MicroRollNumber,
  WearScrollColumn,
  formatRelativeTime,
} from '../watch/WearPrimitives';
import { AnimatedLogEmotionName } from '../watch/EmotionPersonality';
import { ExpressiveButton, ExpressiveChip } from '../watch/ExpressiveControls';

interface MoodLogTileProps {
  timeText: string;
  moods: MoodEntry[];
  gratitudes: GratitudeEntry[];
  onToggleTag: (moodId: string, tag: string) => void;
  onDeleteMood: (moodId: string) => void;
  onDeleteGratitude: (gratitudeId: string) => void;
  onJumpToEmotions: () => void;
  onSyncNow?: () => void;
  isSyncing?: boolean;
  syncNotice?: string | null;
  onSubViewChange?: (active: boolean) => void;
  crownDelta: { seq: number; delta: number };
  onScrollReport: (ratio: number, hasOverflow: boolean) => void;
  onHaptic: (color?: string) => void;
  backSignal?: number;
  recentlyLoggedMood?: { id: string; seq: number } | null;
  onConsumeRecentlyLogged?: () => void;
}

type LogFilter = 'all' | RulerQuadrant | 'gratitude';

type TimelineItem =
  | { kind: 'mood'; id: string; timestamp: string; entry: MoodEntry }
  | { kind: 'gratitude'; id: string; timestamp: string; entry: GratitudeEntry };

const FILTER_OPTIONS: { id: LogFilter; label: string; dotColor?: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'yellow', label: 'Yellow', dotColor: RULER_THEMES.yellow.accent },
  { id: 'green', label: 'Green', dotColor: RULER_THEMES.green.accent },
  { id: 'blue', label: 'Blue', dotColor: RULER_THEMES.blue.accent },
  { id: 'red', label: 'Red', dotColor: RULER_THEMES.red.accent },
  { id: 'gratitude', label: 'Gratitude', dotColor: '#63D4A3' },
];

function formatExactTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const MoodLogTile: React.FC<MoodLogTileProps> = ({
  timeText,
  moods,
  gratitudes,
  onToggleTag,
  onDeleteMood,
  onDeleteGratitude,
  onJumpToEmotions,
  onSyncNow,
  isSyncing = false,
  syncNotice = null,
  onSubViewChange,
  crownDelta,
  onScrollReport,
  onHaptic,
  backSignal = 0,
  recentlyLoggedMood = null,
  onConsumeRecentlyLogged,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [filter, setFilter] = useState<LogFilter>('all');
  const [filterSeq, setFilterSeq] = useState(0);
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [selectedMoodId, setSelectedMoodId] = useState<string | null>(null);
  const [selectedGratitudeId, setSelectedGratitudeId] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [highlightedMood, setHighlightedMood] = useState<{ id: string; seq: number } | null>(
    recentlyLoggedMood
  );
  const consumeLoggedRef = React.useRef(onConsumeRecentlyLogged);
  consumeLoggedRef.current = onConsumeRecentlyLogged;

  useEffect(() => {
    if (!confirmDeleteKey) return;
    const t = window.setTimeout(() => setConfirmDeleteKey(null), 4000);
    return () => window.clearTimeout(t);
  }, [confirmDeleteKey]);

  useEffect(() => {
    setConfirmDeleteKey(null);
  }, [selectedMoodId, selectedGratitudeId]);

  // Trigger the fresh-log UI animation once per newly logged emotion when shown in the Emotion Log
  useEffect(() => {
    if (!recentlyLoggedMood) return;
    const { id, seq } = recentlyLoggedMood;
    setHighlightedMood({ id, seq });
    const timer = window.setTimeout(() => {
      setHighlightedMood((cur) => (cur?.seq === seq ? null : cur));
      consumeLoggedRef.current?.();
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [recentlyLoggedMood?.id, recentlyLoggedMood?.seq]);

  const selectedMood = useMemo(
    () => (selectedMoodId ? moods.find((m) => m.id === selectedMoodId) || null : null),
    [moods, selectedMoodId]
  );

  const selectedGratitude = useMemo(
    () =>
      selectedGratitudeId
        ? gratitudes.find((g) => g.id === selectedGratitudeId) || null
        : null,
    [gratitudes, selectedGratitudeId]
  );

  const hasDetail = Boolean(selectedMood || selectedGratitude);

  useEffect(() => {
    onSubViewChange?.(hasDetail);
  }, [hasDetail, onSubViewChange]);

  useEffect(() => {
    if (backSignal > 0 && hasDetail) {
      setSelectedMoodId(null);
      setSelectedGratitudeId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backSignal]);

  const counts = useMemo(() => {
    const q: Record<RulerQuadrant, number> = { red: 0, yellow: 0, blue: 0, green: 0 };
    const weekCutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let weekMoods = 0;
    for (const m of moods) {
      q[m.quadrant] += 1;
      if (new Date(m.timestamp).getTime() >= weekCutoffMs) {
        weekMoods += 1;
      }
    }
    let weekGratitudes = 0;
    for (const g of gratitudes) {
      if (new Date(g.timestamp).getTime() >= weekCutoffMs) {
        weekGratitudes += 1;
      }
    }
    return {
      all: moods.length + gratitudes.length,
      ...q,
      gratitude: gratitudes.length,
      weekMoments: weekMoods + weekGratitudes,
    };
  }, [moods, gratitudes]);

  const fullTimeline = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [];

    if (filter === 'all' || filter === 'gratitude') {
      for (const g of gratitudes) {
        items.push({ kind: 'gratitude', id: `g-${g.id}`, timestamp: g.timestamp, entry: g });
      }
    }

    if (filter !== 'gratitude') {
      for (const m of moods) {
        if (filter === 'all' || m.quadrant === filter) {
          items.push({ kind: 'mood', id: `m-${m.id}`, timestamp: m.timestamp, entry: m });
        }
      }
    }

    return items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [moods, gratitudes, filter]);

  const timeline = useMemo(
    () => fullTimeline.slice(0, visibleLimit),
    [fullTimeline, visibleLimit]
  );

  const detailOverlay = selectedMood ? (
    <div
      key={`mood-detail-${selectedMood.id}`}
      className="animate-radial-reveal absolute inset-0 z-20 h-full w-full bg-[#121514]"
    >
      {(() => {
        const theme = RULER_THEMES[selectedMood.quadrant];
        const confirmKey = `mood:${selectedMood.id}`;
        const isConfirming = confirmDeleteKey === confirmKey;
        return (
          <>
            <CurvedTimeText timeText={timeText} label="Entry Detail" />

            <WearScrollColumn
              key={`scroll-mood-${selectedMood.id}`}
              crownDelta={crownDelta}
              onScrollReport={onScrollReport}
              paddingTopClass="pt-[54px]"
              paddingBottomClass="pb-[64px]"
            >
              <div className="flex flex-col gap-2.5">
                {/* Emotion Header Card */}
                <div
                  className="mx-auto w-full max-w-[254px] rounded-[20px] border p-3.5 text-center"
                  style={{
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  }}
                >
                  <div
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/25 px-2.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider"
                    style={{ color: theme.accent }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: theme.accent }}
                    />
                    <span>{`${theme.name} · ${theme.energyLabel}`}</span>
                  </div>
                  <h3 className="mt-1.5 text-[18px] font-bold text-[#F4F6F5]">
                    {selectedMood.emotion}
                  </h3>
                  <p className="mt-0.5 flex items-center justify-center gap-1 font-mono text-[10px] text-[#D1D6D4]/85 tabular-nums">
                    <Clock className="h-3 w-3 opacity-80" />
                    <span>{formatExactTime(selectedMood.timestamp)}</span>
                  </p>
                </div>

                {/* Biometric Snapshot at Check-In */}
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="rounded-[14px] border border-[#2B312F] bg-[#181C1B] py-2 text-center">
                    <p className="text-[9px] text-[#9CA3A0]">HR</p>
                    <p className="mt-0.5 font-mono text-[11.5px] font-bold text-[#F4F6F5] tabular-nums">
                      {`${selectedMood.hrAtLog} bpm`}
                    </p>
                  </div>
                  <div className="rounded-[14px] border border-[#2B312F] bg-[#181C1B] py-2 text-center">
                    <p className="text-[9px] text-[#9CA3A0]">HRV</p>
                    <p className="mt-0.5 font-mono text-[11.5px] font-bold text-[#63D4A3] tabular-nums">
                      {`${selectedMood.hrvAtLog} ms`}
                    </p>
                  </div>
                  <div className="rounded-[14px] border border-[#2B312F] bg-[#181C1B] py-2 text-center">
                    <p className="text-[9px] text-[#9CA3A0]">Sleep</p>
                    <p className="mt-0.5 font-mono text-[11.5px] font-bold text-[#B0CCE5] tabular-nums">
                      {`${selectedMood.sleepHoursAtLog.toFixed(1)}h`}
                    </p>
                  </div>
                </div>

                {/* Optional Note */}
                {selectedMood.note && (
                  <div className="rounded-[18px] border border-[#2B312F] bg-[#181C1B] p-3 text-left">
                    <p className="text-[9.5px] font-semibold uppercase tracking-wider text-[#9CA3A0]">
                      Reflection Note
                    </p>
                    <p className="mt-1 text-[11px] leading-snug text-[#E5E9E7]">
                      {selectedMood.note}
                    </p>
                  </div>
                )}

                {/* Editable Context Tags */}
                <div className="rounded-[18px] border border-[#2B312F] bg-[#181C1B] p-3 text-left">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#9CA3A0]">
                    <Tag className="h-3 w-3 text-[#63D4A3]" />
                    <span>Context Tags</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {CONTEXT_TAGS.map((tag) => {
                      const active = selectedMood.tags.includes(tag);
                      return (
                        <ExpressiveChip
                          key={tag}
                          label={tag}
                          selected={active}
                          showCheckOnSelect
                          size="xs"
                          onClick={() => {
                            onHaptic(theme.accent);
                            onToggleTag(selectedMood.id, tag);
                          }}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Actions: Back & 2-Step Delete */}
                <div className="mx-auto grid w-full max-w-[254px] grid-cols-2 gap-2 pt-0.5">
                  <ExpressiveButton
                    variant="outlined"
                    size="sm"
                    fullWidth
                    leadingIcon={<ArrowLeft className="h-3.5 w-3.5" />}
                    onClick={() => {
                      onHaptic();
                      setSelectedMoodId(null);
                    }}
                  >
                    Back
                  </ExpressiveButton>

                  <ExpressiveButton
                    variant="danger"
                    size="sm"
                    fullWidth
                    aria-label={isConfirming ? 'Confirm delete mood entry' : 'Delete mood entry'}
                    leadingIcon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => {
                      if (!isConfirming) {
                        onHaptic('#E8C96D');
                        setConfirmDeleteKey(confirmKey);
                        return;
                      }
                      onHaptic('#F0B0A3');
                      const idToDelete = selectedMood.id;
                      setConfirmDeleteKey(null);
                      setSelectedMoodId(null);
                      onDeleteMood(idToDelete);
                    }}
                  >
                    {isConfirming ? 'Confirm?' : 'Delete'}
                  </ExpressiveButton>
                </div>
              </div>
            </WearScrollColumn>
          </>
        );
      })()}
    </div>
  ) : selectedGratitude ? (
    <div
      key={`gratitude-detail-${selectedGratitude.id}`}
      className="animate-radial-reveal absolute inset-0 z-20 h-full w-full bg-[#121514]"
    >
      {(() => {
        const confirmKey = `gratitude:${selectedGratitude.id}`;
        const isConfirming = confirmDeleteKey === confirmKey;
        return (
          <>
            <CurvedTimeText timeText={timeText} label="Gratitude" />

            <WearScrollColumn
              key={`scroll-gratitude-${selectedGratitude.id}`}
              crownDelta={crownDelta}
              onScrollReport={onScrollReport}
              paddingTopClass="pt-[54px]"
              paddingBottomClass="pb-[64px]"
            >
              <div className="flex flex-col gap-3">
                <div className="mx-auto w-full max-w-[254px] rounded-[20px] border border-[#2A4D3D] bg-[#15221C] p-3.5 text-center">
                  <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-[#63D4A3]/15 text-[#63D4A3]">
                    <Heart className="h-4 w-4" />
                  </div>
                  <p className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-[#63D4A3]">
                    {selectedGratitude.tag}
                  </p>
                  <p className="mt-1.5 text-[12.5px] font-semibold leading-snug text-[#F4F6F5]">
                    &ldquo;{selectedGratitude.text}&rdquo;
                  </p>
                  <p className="mt-2 font-mono text-[9.5px] text-[#9CA3A0] tabular-nums">
                    {formatExactTime(selectedGratitude.timestamp)}
                  </p>
                </div>

                <div className="mx-auto grid w-full max-w-[254px] grid-cols-2 gap-2">
                  <ExpressiveButton
                    variant="outlined"
                    size="sm"
                    fullWidth
                    leadingIcon={<ArrowLeft className="h-3.5 w-3.5" />}
                    onClick={() => {
                      onHaptic();
                      setSelectedGratitudeId(null);
                    }}
                  >
                    Back
                  </ExpressiveButton>

                  <ExpressiveButton
                    variant="danger"
                    size="sm"
                    fullWidth
                    aria-label={
                      isConfirming ? 'Confirm delete gratitude entry' : 'Delete gratitude entry'
                    }
                    leadingIcon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => {
                      if (!isConfirming) {
                        onHaptic('#E8C96D');
                        setConfirmDeleteKey(confirmKey);
                        return;
                      }
                      onHaptic('#F0B0A3');
                      const idToDelete = selectedGratitude.id;
                      setConfirmDeleteKey(null);
                      setSelectedGratitudeId(null);
                      onDeleteGratitude(idToDelete);
                    }}
                  >
                    {isConfirming ? 'Confirm?' : 'Delete'}
                  </ExpressiveButton>
                </div>
              </div>
            </WearScrollColumn>
          </>
        );
      })()}
    </div>
  ) : null;

  return (
    <div key="mood-log-main" className="relative h-full w-full bg-[#121514]">
      <div
        inert={hasDetail || undefined}
        aria-hidden={hasDetail || undefined}
        className={`h-full w-full ${hasDetail ? 'invisible pointer-events-none' : ''}`}
      >
      <CurvedTimeText timeText={timeText} label="Mood Log" />

      <WearScrollColumn
        key="scroll-mood-log-main"
        crownDelta={crownDelta}
        onScrollReport={onScrollReport}
        paddingTopClass="pt-[52px]"
        paddingBottomClass="pb-[68px]"
        resetScrollKey={`${filter}-${filterSeq}`}
      >
        <div className="flex flex-col gap-2">
          {/* Compact Header Count + Shape-Morphing Actions */}
          <div className="flex flex-col items-center text-center">
            <p className="font-mono text-[10.5px] text-[#9CA3A0] tabular-nums">
              <MicroRollNumber value={moods.length} className="font-semibold text-[#E5E9E7]" />
              {' moods · '}
              <MicroRollNumber value={gratitudes.length} className="font-semibold text-[#63D4A3]" />
              {' gratitudes'}
            </p>
            <p className="mt-0.5 text-[9.5px] text-[#8E9693]">
              {counts.weekMoments > 0
                ? `${counts.weekMoments} checked-in ${counts.weekMoments === 1 ? 'moment' : 'moments'} this week`
                : 'Log at your own pace whenever you check in'}
            </p>
            <div className="mt-1.5 flex items-center justify-center gap-1.5">
              <ExpressiveButton
                variant="tonal"
                size="xs"
                surfaceColor="#152920"
                accentColor="#63D4A3"
                borderColor="rgba(99, 212, 163, 0.45)"
                leadingIcon={<Plus className="h-3 w-3 stroke-[2.5]" />}
                onClick={() => {
                  onHaptic('#63D4A3');
                  onJumpToEmotions();
                }}
              >
                Log Emotion
              </ExpressiveButton>

              {onSyncNow && (
                <ExpressiveButton
                  variant="outlined"
                  size="xs"
                  aria-label="Sync mood log"
                  leadingIcon={
                    isSyncing ? (
                      <ExpressiveMorphLoader size={16} label="Syncing mood timeline" />
                    ) : (
                      <RefreshCw className="h-3 w-3 text-[#63D4A3]" />
                    )
                  }
                  onClick={() => {
                    onHaptic('#63D4A3');
                    onSyncNow();
                  }}
                >
                  {isSyncing ? 'Syncing' : 'Sync'}
                </ExpressiveButton>
              )}
            </div>
            {syncNotice && (
              <p role="status" aria-live="polite" className="mt-1 text-[10px] font-medium text-[#E8C96D]">
                {syncNotice}
              </p>
            )}
          </div>

          {/* M3 Expressive Shape-Morphing Category Filter Chips (Pill -> 10px Rounded Square on Select) */}
          <div className="flex flex-wrap items-center justify-center gap-1">
            {FILTER_OPTIONS.map((opt) => {
              const active = filter === opt.id;
              const count = counts[opt.id];
              return (
                <ExpressiveChip
                  key={opt.id}
                  label={opt.label}
                  selected={active}
                  size="xs"
                  leadingDotColor={opt.dotColor}
                  selectedSurface={m3Colors.surfaceContainerHighest}
                  selectedBorder={opt.dotColor || m3Colors.primary}
                  accentColor={m3Colors.onSurface}
                  trailing={
                    <span className="font-mono text-[10px] opacity-80 tabular-nums">
                      <MicroRollNumber value={count} />
                    </span>
                  }
                  onClick={() => {
                    onHaptic(opt.dotColor || '#63D4A3');
                    setFilter(opt.id);
                    setVisibleLimit(40);
                    setFilterSeq((s) => s + 1);
                  }}
                />
              );
            })}
          </div>

          {/* Expressive Skeleton -> Spring-Staggered Timeline Entries */}
          <AnimatePresence mode="wait">
            {isSyncing ? (
              <motion.div
                key="timeline-skeletons"
                initial={prefersReducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                transition={m3Springs.defaultEffects}
                className="flex flex-col gap-2"
              >
                <ExpressiveWatchCardSkeleton variant="timeline" />
                <ExpressiveWatchCardSkeleton variant="timeline" />
                <ExpressiveWatchCardSkeleton variant="timeline" />
              </motion.div>
            ) : timeline.length === 0 ? (
              <motion.div
                key="timeline-empty"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={prefersReducedMotion ? m3Springs.defaultEffects : m3Springs.defaultSpatial}
                className="rounded-[20px] border border-[#2B312F] bg-[#181C1B] p-4 text-center"
              >
                <Sparkles className="mx-auto h-5 w-5 text-[#63D4A3]" />
                <p className="mt-1.5 text-[11.5px] font-semibold text-[#F4F6F5]">
                  No entries in this view
                </p>
                <p className="mt-0.5 text-[10px] text-[#9CA3A0]">
                  Log an emotion or capture a gratitude note to populate your timeline.
                </p>
              </motion.div>
            ) : (
              <motion.div
                key={`timeline-loaded-${filter}-${filterSeq}`}
                className="flex flex-col gap-2"
              >
                {timeline.map((item, idx) => {
                  const staggerDelay = prefersReducedMotion ? 0 : Math.min(idx * 0.04, 0.24);

                  if (item.kind === 'gratitude') {
                    const g = item.entry;
                    return (
                      <motion.button
                        key={item.id}
                        type="button"
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                        transition={
                          prefersReducedMotion
                            ? m3Springs.defaultEffects
                            : { ...m3Springs.defaultSpatial, delay: staggerDelay }
                        }
                        onClick={() => {
                          onHaptic('#63D4A3');
                          setSelectedGratitudeId(g.id);
                        }}
                        className="flex w-full flex-col gap-1 rounded-[18px] border border-[#2A4D3D]/80 bg-[#15221C] px-3 py-2.5 text-left transition-colors hover:bg-[#192A22] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/75"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#63D4A3]">
                            <Heart className="h-3 w-3" />
                            <span>{g.tag}</span>
                          </span>
                          <span className="font-mono text-[9px] text-[#9CA3A0] tabular-nums">
                            {formatRelativeTime(g.timestamp)}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-[11px] leading-snug text-[#E5E9E7]">
                          {g.text}
                        </p>
                      </motion.button>
                    );
                  }

                  const m = item.entry;
                  const theme = RULER_THEMES[m.quadrant];
                  const isJustLogged = Boolean(highlightedMood && highlightedMood.id === m.id);
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      initial={
                        prefersReducedMotion
                          ? false
                          : isJustLogged
                          ? { opacity: 0, y: -16, scale: 0.92 }
                          : { opacity: 0, y: 14, scale: 0.96 }
                      }
                      animate={{
                        opacity: 1,
                        y: 0,
                        scale: 1,
                        borderColor: isJustLogged ? theme.accent : '#2B312F',
                        boxShadow: isJustLogged
                          ? `0 0 22px ${theme.accent}4D, inset 0 0 14px ${theme.accent}1F`
                          : '0 0 0px rgba(0,0,0,0)',
                      }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                      transition={
                        prefersReducedMotion
                          ? m3Springs.defaultEffects
                          : {
                              ...m3Springs.defaultSpatial,
                              delay: isJustLogged ? 0.02 : staggerDelay,
                            }
                      }
                      onClick={() => {
                        onHaptic(theme.accent);
                        setSelectedMoodId(m.id);
                      }}
                      className="relative flex w-full items-center justify-between gap-2 overflow-hidden rounded-[18px] border bg-[#181C1B] px-3 py-2.5 text-left transition-colors hover:bg-[#202523] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/75"
                    >
                      {/* Color-matched shimmer wave sweeping across the freshly logged row */}
                      {isJustLogged && !prefersReducedMotion && (
                        <motion.span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 w-20 -skew-x-12"
                          style={{
                            background: `linear-gradient(90deg, transparent 0%, ${theme.accent}33 50%, transparent 100%)`,
                          }}
                          initial={{ x: '-140%' }}
                          animate={{ x: '460%' }}
                          transition={{ duration: 1.05, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                        />
                      )}

                      <div className="relative z-10 flex min-w-0 items-center gap-2.5">
                        {/* M3 Expressive 8-Point Scalloped Organic Cookie Avatar */}
                        <motion.span
                          initial={
                            isJustLogged && !prefersReducedMotion ? { scale: 0.45, rotate: -35 } : false
                          }
                          animate={{ scale: 1, rotate: 0 }}
                          transition={
                            prefersReducedMotion ? m3Springs.defaultEffects : m3Springs.fastSpatial
                          }
                          className="grid h-8 w-8 shrink-0 place-items-center"
                          style={{
                            clipPath: m3Shapes.cookie8,
                            backgroundColor: theme.surface,
                          }}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{
                              backgroundColor: theme.accent,
                              boxShadow: isJustLogged ? `0 0 10px ${theme.accent}` : undefined,
                            }}
                          />
                        </motion.span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <AnimatedLogEmotionName
                              emotion={m.emotion}
                              quadrant={m.quadrant}
                              isJustLogged={isJustLogged}
                              className="text-[12.5px] font-bold text-[#F4F6F5]"
                            />
                            <span
                              className="shrink-0 text-[10px] font-semibold"
                              style={{ color: theme.accent }}
                            >
                              {isJustLogged ? 'Logged' : theme.name}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-[#9CA3A0] tabular-nums">
                            <span>{formatRelativeTime(m.timestamp)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5">
                              <Activity aria-hidden="true" className="h-2.5 w-2.5 text-[#63D4A3]" />
                              <span>{`${m.hrAtLog} bpm`}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5">
                              <Moon aria-hidden="true" className="h-2.5 w-2.5 text-[#B0CCE5]" />
                              <span>{`${m.sleepHoursAtLog.toFixed(1)}h`}</span>
                            </span>
                          </div>
                          {m.tags.length > 0 && (
                            <p className="mt-0.5 truncate text-[10px] font-medium text-[#A4B0AC]">
                              {m.tags.slice(0, 3).join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>
                    </motion.button>
                  );
                })}

                {fullTimeline.length > timeline.length && (
                  <div className="mt-1 flex flex-col items-center gap-1.5 pb-1 text-center">
                    <p className="font-mono text-[9.5px] text-[#9CA3A0] tabular-nums">
                      {`Showing ${timeline.length} of ${fullTimeline.length}`}
                    </p>
                    <ExpressiveButton
                      variant="outlined"
                      size="xs"
                      onClick={() => {
                        onHaptic('#63D4A3');
                        setVisibleLimit((lim) => lim + 40);
                      }}
                    >
                      {`Load ${Math.min(40, fullTimeline.length - timeline.length)} older`}
                    </ExpressiveButton>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </WearScrollColumn>
      </div>
      {detailOverlay}
    </div>
  );
};
