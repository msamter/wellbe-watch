import { useCallback, useEffect, useRef, useState } from 'react';
import { createSeedState } from '../data/seedData';
import {
  AppSettings,
  DailyBiometricDay,
  GratitudeEntry,
  LiveBiometrics,
  MoodEntry,
  ResetSession,
  RulerQuadrant,
  ScheduledRoutine,
  StressAlertItem,
  WellbeState,
} from '../types';
import { computeAnalyticsSummary, formatLocalDateISO } from '../utils/coachEngine';

export const STORAGE_KEY = 'wellbe_pixel_watch_3_2_state';

function rollDailyBiometricsToToday(
  daily: DailyBiometricDay[],
  live: LiveBiometrics
): DailyBiometricDay[] {
  const today = new Date();
  const todayISO = formatLocalDateISO(today);
  if (daily.length === 0) {
    return [
      {
        dateISO: todayISO,
        avgHr: live.hr,
        restingHr: Math.max(52, live.hr - 8),
        avgHrv: live.hrv,
        sleepHours: live.sleepHours,
        sleepDeepPct: 21,
        sleepRemPct: 24,
        steps: 0,
      },
    ];
  }

  const last = daily[daily.length - 1];
  if (last.dateISO >= todayISO) return daily;

  const lastDate = new Date(`${last.dateISO}T12:00:00`);
  if (Number.isNaN(lastDate.getTime())) return daily;

  const todayNoon = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12, 0, 0);
  const diffDays = Math.min(
    30,
    Math.max(1, Math.round((todayNoon.getTime() - lastDate.getTime()) / (24 * 60 * 60 * 1000)))
  );

  const rolled = [...daily];
  for (let step = 1; step <= diffDays; step++) {
    const nextDate = new Date(lastDate);
    nextDate.setDate(lastDate.getDate() + step);
    const isToday = step === diffDays;
    rolled.push({
      dateISO: formatLocalDateISO(nextDate),
      avgHr: isToday ? live.hr : last.avgHr,
      restingHr: last.restingHr,
      avgHrv: isToday ? live.hrv : last.avgHrv,
      sleepHours: isToday ? live.sleepHours : last.sleepHours,
      sleepDeepPct: last.sleepDeepPct,
      sleepRemPct: last.sleepRemPct,
      steps: isToday ? 0 : last.steps ?? 6800,
    });
  }
  return rolled.slice(-30);
}

const VALID_QUADRANTS = new Set<RulerQuadrant>(['red', 'yellow', 'blue', 'green']);
const VALID_CEDA = new Set<LiveBiometrics['cedaLevel']>(['calm', 'moderate', 'elevated']);
const VALID_FINISHES = new Set<AppSettings['caseFinish']>(['obsidian', 'silver', 'champagne']);
const VALID_VOICES = new Set<AppSettings['anchorVoice']>(['tender', 'warm', 'grounded']);
const VALID_SHIFT_RATINGS = new Set<NonNullable<ResetSession['shiftRating']>>([
  'calmer',
  'same',
  'extended',
]);
const VALID_ROUTINE_TAGS = new Set<ScheduledRoutine['tag']>([
  'Restorative',
  'Grounding',
  'De-escalation',
  'Focus',
]);
const VALID_NOTIF_CATEGORIES = new Set<NonNullable<StressAlertItem['category']>>([
  'wellbe-alert',
  'wellbe-routine',
  'wellbe-checkin',
  'wellbe-insight',
]);
const VALID_NOTIF_TARGETS = new Set<NonNullable<StressAlertItem['actionTarget']>>([
  'panic',
  'emotions',
  'routines',
  'trends',
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isValidQuadrant(v: unknown): v is RulerQuadrant {
  return typeof v === 'string' && VALID_QUADRANTS.has(v as RulerQuadrant);
}

function isValidTimestamp(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && !Number.isNaN(Date.parse(v));
}

function clampFinite(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
}

function sanitizeMoods(raw: unknown): MoodEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const clean: MoodEntry[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item.id !== 'string' ||
      !item.id ||
      !isValidTimestamp(item.timestamp) ||
      !isValidQuadrant(item.quadrant) ||
      typeof item.emotion !== 'string' ||
      !item.emotion.trim()
    ) {
      continue;
    }
    const tags = Array.isArray(item.tags)
      ? item.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [];
    clean.push({
      id: item.id,
      timestamp: item.timestamp,
      quadrant: item.quadrant,
      emotion: item.emotion.trim(),
      tags,
      note: typeof item.note === 'string' ? item.note : undefined,
      hrAtLog: Math.round(clampFinite(item.hrAtLog, 35, 220, 72)),
      hrvAtLog: Math.round(clampFinite(item.hrvAtLog, 5, 200, 60)),
      sleepHoursAtLog: Number(clampFinite(item.sleepHoursAtLog, 0, 16, 7.2).toFixed(2)),
    });
  }
  return raw.length > 0 && clean.length === 0 ? null : clean;
}

function sanitizeGratitudes(raw: unknown): GratitudeEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const clean: GratitudeEntry[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item.id !== 'string' ||
      !item.id ||
      !isValidTimestamp(item.timestamp) ||
      typeof item.text !== 'string' ||
      !item.text.trim()
    ) {
      continue;
    }
    clean.push({
      id: item.id,
      timestamp: item.timestamp,
      text: item.text.trim(),
      tag: typeof item.tag === 'string' && item.tag.trim() ? item.tag.trim() : 'Quiet Moment',
      linkedQuadrant: isValidQuadrant(item.linkedQuadrant) ? item.linkedQuadrant : undefined,
    });
  }
  return raw.length > 0 && clean.length === 0 ? null : clean;
}

function sanitizeResets(raw: unknown): ResetSession[] | null {
  if (!Array.isArray(raw)) return null;
  const clean: ResetSession[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item.id !== 'string' ||
      !item.id ||
      !isValidTimestamp(item.timestamp) ||
      typeof item.protocolId !== 'string' ||
      typeof item.protocolName !== 'string'
    ) {
      continue;
    }
    const shiftRating =
      typeof item.shiftRating === 'string' &&
      VALID_SHIFT_RATINGS.has(item.shiftRating as NonNullable<ResetSession['shiftRating']>)
        ? (item.shiftRating as ResetSession['shiftRating'])
        : undefined;
    clean.push({
      id: item.id,
      timestamp: item.timestamp,
      protocolId: item.protocolId,
      protocolName: item.protocolName,
      durationMin: Number(clampFinite(item.durationMin, 0.5, 60, 3).toFixed(1)),
      completed: typeof item.completed === 'boolean' ? item.completed : true,
      startHr: Math.round(clampFinite(item.startHr, 35, 220, 78)),
      endHr: Math.round(clampFinite(item.endHr, 35, 220, 70)),
      shiftRating,
    });
  }
  return raw.length > 0 && clean.length === 0 ? null : clean;
}

function sanitizeScheduledRoutines(raw: unknown): ScheduledRoutine[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const clean: ScheduledRoutine[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item.id !== 'string' ||
      !item.id ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      typeof item.timeLabel !== 'string' ||
      typeof item.daysLabel !== 'string' ||
      typeof item.protocolId !== 'string'
    ) {
      continue;
    }
    const tag: ScheduledRoutine['tag'] =
      typeof item.tag === 'string' && VALID_ROUTINE_TAGS.has(item.tag as ScheduledRoutine['tag'])
        ? (item.tag as ScheduledRoutine['tag'])
        : 'Grounding';
    clean.push({
      id: item.id,
      name: item.name.trim(),
      timeLabel: item.timeLabel,
      daysLabel: item.daysLabel,
      durationMin: Math.round(clampFinite(item.durationMin, 1, 30, 3)),
      protocolId: item.protocolId,
      tag,
      active: typeof item.active === 'boolean' ? item.active : true,
    });
  }
  return clean.length > 0 ? clean : null;
}

function sanitizeDailyBiometrics(raw: unknown): DailyBiometricDay[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const clean: DailyBiometricDay[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.dateISO !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.dateISO)) continue;
    clean.push({
      dateISO: item.dateISO,
      avgHr: Math.round(clampFinite(item.avgHr, 35, 220, 70)),
      restingHr: Math.round(clampFinite(item.restingHr, 35, 160, 62)),
      avgHrv: Math.round(clampFinite(item.avgHrv, 5, 200, 60)),
      sleepHours: Number(clampFinite(item.sleepHours, 0, 16, 7.2).toFixed(2)),
      sleepDeepPct: Math.round(clampFinite(item.sleepDeepPct, 0, 60, 21)),
      sleepRemPct: Math.round(clampFinite(item.sleepRemPct, 0, 60, 24)),
      steps:
        typeof item.steps === 'number' && Number.isFinite(item.steps)
          ? Math.round(clampFinite(item.steps, 0, 50000, 6800))
          : undefined,
    });
  }
  return clean.length > 0 ? clean : null;
}

function sanitizeLiveBiometrics(raw: unknown, seed: LiveBiometrics): LiveBiometrics {
  if (!isRecord(raw)) return seed;
  const hr = Math.round(clampFinite(raw.hr, 35, 220, seed.hr));
  const hrv = Math.round(clampFinite(raw.hrv, 5, 200, seed.hrv));
  const sleepHours = Number(clampFinite(raw.sleepHours, 0, 16, seed.sleepHours).toFixed(2));
  const cedaLevel: LiveBiometrics['cedaLevel'] =
    typeof raw.cedaLevel === 'string' &&
    VALID_CEDA.has(raw.cedaLevel as LiveBiometrics['cedaLevel'])
      ? (raw.cedaLevel as LiveBiometrics['cedaLevel'])
      : seed.cedaLevel;
  const rawHistory = Array.isArray(raw.hrHistory)
    ? raw.hrHistory
        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
        .map((n) => Math.round(Math.max(35, Math.min(220, n))))
        .slice(-12)
    : [];
  return {
    hr,
    hrv,
    sleepHours,
    cedaLevel,
    readiness: Math.round(clampFinite(raw.readiness, 1, 100, calcReadiness(hr, hrv, sleepHours, cedaLevel))),
    hrHistory: rawHistory.length > 0 ? rawHistory : seed.hrHistory,
    batteryLevel: Math.round(clampFinite(raw.batteryLevel, 1, 100, seed.batteryLevel)),
    isCharging: typeof raw.isCharging === 'boolean' ? raw.isCharging : seed.isCharging,
    lastSyncedAt: isValidTimestamp(raw.lastSyncedAt) ? raw.lastSyncedAt : seed.lastSyncedAt,
  };
}

function sanitizeSettings(raw: unknown, seed: AppSettings): AppSettings {
  if (!isRecord(raw)) return seed;
  return {
    aodEnabled: typeof raw.aodEnabled === 'boolean' ? raw.aodEnabled : seed.aodEnabled,
    audioEnabled: typeof raw.audioEnabled === 'boolean' ? raw.audioEnabled : seed.audioEnabled,
    hapticsEnabled: typeof raw.hapticsEnabled === 'boolean' ? raw.hapticsEnabled : seed.hapticsEnabled,
    dndStressAlerts:
      typeof raw.dndStressAlerts === 'boolean' ? raw.dndStressAlerts : seed.dndStressAlerts,
    caseFinish:
      typeof raw.caseFinish === 'string' &&
      VALID_FINISHES.has(raw.caseFinish as AppSettings['caseFinish'])
        ? (raw.caseFinish as AppSettings['caseFinish'])
        : seed.caseFinish,
    defaultResetMinutes: Math.round(clampFinite(raw.defaultResetMinutes, 1, 30, seed.defaultResetMinutes)),
    anchorVoice:
      typeof raw.anchorVoice === 'string' &&
      VALID_VOICES.has(raw.anchorVoice as AppSettings['anchorVoice'])
        ? (raw.anchorVoice as AppSettings['anchorVoice'])
        : seed.anchorVoice,
    brightnessPct: Math.round(clampFinite(raw.brightnessPct, 10, 100, seed.brightnessPct)),
    wifiEnabled: typeof raw.wifiEnabled === 'boolean' ? raw.wifiEnabled : seed.wifiEnabled,
    btConnected: typeof raw.btConnected === 'boolean' ? raw.btConnected : seed.btConnected,
  };
}

function sanitizeNotifications(raw: unknown): StressAlertItem[] | null {
  if (!Array.isArray(raw)) return null;
  const clean: StressAlertItem[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item.id !== 'string' ||
      !item.id ||
      !isValidTimestamp(item.timestamp) ||
      typeof item.title !== 'string' ||
      typeof item.detail !== 'string'
    ) {
      continue;
    }
    clean.push({
      id: item.id,
      timestamp: item.timestamp,
      title: item.title,
      detail: item.detail,
      hr:
        typeof item.hr === 'number' && Number.isFinite(item.hr)
          ? Math.round(clampFinite(item.hr, 35, 220, 88))
          : undefined,
      cedaLevel:
        typeof item.cedaLevel === 'string' &&
        VALID_CEDA.has(item.cedaLevel as LiveBiometrics['cedaLevel'])
          ? (item.cedaLevel as LiveBiometrics['cedaLevel'])
          : undefined,
      appName: typeof item.appName === 'string' ? item.appName : undefined,
      category:
        typeof item.category === 'string' &&
        VALID_NOTIF_CATEGORIES.has(item.category as NonNullable<StressAlertItem['category']>)
          ? (item.category as StressAlertItem['category'])
          : undefined,
      actionLabel: typeof item.actionLabel === 'string' ? item.actionLabel : undefined,
      actionTarget:
        typeof item.actionTarget === 'string' &&
        VALID_NOTIF_TARGETS.has(item.actionTarget as NonNullable<StressAlertItem['actionTarget']>)
          ? (item.actionTarget as StressAlertItem['actionTarget'])
          : undefined,
      dismissed: typeof item.dismissed === 'boolean' ? item.dismissed : false,
    });
  }
  return raw.length > 0 && clean.length === 0 ? null : clean;
}

export const SYNC_CHANNEL_NAME = 'wellbe_sync_v1';

export interface SoftStressNudge {
  hr: number;
  cedaLevel: LiveBiometrics['cedaLevel'];
  reason: string;
  seq: number;
}

function parseVaultState(parsed: unknown, fallbackBase?: WellbeState): WellbeState | null {
  if (!isRecord(parsed)) return null;
  const base = fallbackBase ?? createSeedState();
  const moods = sanitizeMoods(parsed.moods);
  if (moods === null) return null;

  const mergedLive = sanitizeLiveBiometrics(parsed.liveBiometrics, base.liveBiometrics);
  const cleanDaily = sanitizeDailyBiometrics(parsed.dailyBiometrics) ?? base.dailyBiometrics;
  const cleanNotifications = sanitizeNotifications(parsed.notifications);
  const hasCurrentSchema =
    typeof parsed.schemaVersion === 'number' && parsed.schemaVersion >= 2;
  const isLegacySingleNotif =
    !hasCurrentSchema &&
    cleanNotifications !== null &&
    cleanNotifications.length === 1 &&
    cleanNotifications[0]?.id === 'notif-1';

  return {
    schemaVersion: 2,
    moods,
    gratitudes: sanitizeGratitudes(parsed.gratitudes) ?? base.gratitudes,
    resets: sanitizeResets(parsed.resets) ?? base.resets,
    scheduledRoutines:
      sanitizeScheduledRoutines(parsed.scheduledRoutines) ?? base.scheduledRoutines,
    dailyBiometrics: rollDailyBiometricsToToday(cleanDaily, mergedLive),
    liveBiometrics: mergedLive,
    settings: sanitizeSettings(parsed.settings, base.settings),
    notifications:
      cleanNotifications !== null && !isLegacySingleNotif ? cleanNotifications : base.notifications,
  };
}

function loadInitialState(): WellbeState {
  if (typeof window === 'undefined') return createSeedState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    const parsed: unknown = JSON.parse(raw);
    return parseVaultState(parsed) ?? createSeedState();
  } catch {
    return createSeedState();
  }
}

function calcReadiness(hr: number, hrv: number, sleepHours: number, ceda: LiveBiometrics['cedaLevel']): number {
  const sleepScore = Math.min(40, (sleepHours / 8) * 40);
  const hrvScore = Math.min(40, ((hrv - 18) / 72) * 40);
  const hrPenalty = hr > 85 ? Math.min(20, (hr - 85) * 0.4) : 0;
  const cedaPenalty = ceda === 'elevated' ? 14 : ceda === 'moderate' ? 6 : 0;
  return Math.max(22, Math.min(99, Math.round(20 + sleepScore + hrvScore - hrPenalty - cedaPenalty)));
}

function escapeCsvCell(raw: unknown): string {
  const normalized = String(raw ?? '').replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(normalized) ? `'${normalized}` : normalized;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function useWellbeStore() {
  const [state, setState] = useState<WellbeState>(() => loadInitialState());
  const [activeStressAlert, setActiveStressAlert] = useState<StressAlertItem | null>(null);
  const [softStressNudge, setSoftStressNudge] = useState<SoftStressNudge | null>(null);
  const stateRef = useRef<WellbeState>(state);
  stateRef.current = state;
  const activeStressAlertRef = useRef<StressAlertItem | null>(activeStressAlert);
  activeStressAlertRef.current = activeStressAlert;
  const tabIdRef = useRef(`tab-${Math.random().toString(36).slice(2, 10)}`);
  const isRemoteSyncRef = useRef(false);
  const broadcastRef = useRef<BroadcastChannel | null>(null);

  // Offline multi-tab companion handoff via BroadcastChannel + localStorage storage event fallback
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let channel: BroadcastChannel | null = null;
    try {
      if ('BroadcastChannel' in window) {
        channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
        broadcastRef.current = channel;
        channel.onmessage = (event: MessageEvent) => {
          const msg = event.data as { sourceId?: string; state?: unknown } | null;
          if (!msg || msg.sourceId === tabIdRef.current) return;
          const next = parseVaultState(msg.state, stateRef.current);
          if (next) {
            isRemoteSyncRef.current = true;
            setState(next);
          }
        };
      }
    } catch {
      // Restricted sandboxed iframe fallback
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const parsed: unknown = JSON.parse(e.newValue);
        const next = parseVaultState(parsed, stateRef.current);
        if (next) {
          isRemoteSyncRef.current = true;
          setState(next);
        }
      } catch {
        // ignore invalid remote payload
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      broadcastRef.current = null;
      if (channel) {
        try {
          channel.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Debounced localStorage persistence + offline BroadcastChannel handoff
  useEffect(() => {
    if (isRemoteSyncRef.current) {
      isRemoteSyncRef.current = false;
      return;
    }

    const saveAndBroadcast = () => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stateRef.current));
      } catch {
        // Storage quota fallback
      }
      if (broadcastRef.current) {
        try {
          broadcastRef.current.postMessage({
            sourceId: tabIdRef.current,
            state: stateRef.current,
          });
        } catch {
          // ignore postMessage failures
        }
      }
    };

    const timer = window.setTimeout(saveAndBroadcast, 250);
    return () => window.clearTimeout(timer);
  }, [state]);

  // Flush latest state on page hide / unload so debounced changes are never lost
  useEffect(() => {
    const flush = () => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stateRef.current));
      } catch {
        // Storage quota fallback
      }
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, []);

  const logMood = useCallback(
    (quadrant: RulerQuadrant, emotion: string, tags: string[] = [], note?: string): MoodEntry => {
      const bio = stateRef.current.liveBiometrics;
      const entry: MoodEntry = {
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        quadrant,
        emotion,
        tags,
        note,
        hrAtLog: bio.hr,
        hrvAtLog: bio.hrv,
        sleepHoursAtLog: bio.sleepHours,
      };
      setState((prev) => ({
        ...prev,
        moods: [entry, ...prev.moods],
      }));
      return entry;
    },
    []
  );

  const toggleTagOnMood = useCallback((moodId: string, tag: string) => {
    setState((prev) => ({
      ...prev,
      moods: prev.moods.map((m) => {
        if (m.id !== moodId) return m;
        const exists = m.tags.includes(tag);
        return {
          ...m,
          tags: exists ? m.tags.filter((t) => t !== tag) : [...m.tags, tag],
        };
      }),
    }));
  }, []);

  const deleteMood = useCallback((moodId: string) => {
    setState((prev) => ({
      ...prev,
      moods: prev.moods.filter((m) => m.id !== moodId),
    }));
  }, []);

  const logGratitude = useCallback(
    (text: string, tag: string): GratitudeEntry => {
      const latestQ = stateRef.current.moods[0]?.quadrant;
      const entry: GratitudeEntry = {
        id: `g-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        text,
        tag,
        linkedQuadrant: latestQ,
      };
      setState((prev) => ({
        ...prev,
        gratitudes: [entry, ...prev.gratitudes],
      }));
      return entry;
    },
    []
  );

  const deleteGratitude = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      gratitudes: prev.gratitudes.filter((g) => g.id !== id),
    }));
  }, []);

  const logResetSession = useCallback(
    (params: {
      protocolId: string;
      protocolName: string;
      durationMin: number;
      startHr: number;
      endHr: number;
      shiftRating?: 'calmer' | 'same' | 'extended';
    }): ResetSession => {
      const session: ResetSession = {
        id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        protocolId: params.protocolId,
        protocolName: params.protocolName,
        durationMin: params.durationMin,
        completed: true,
        startHr: params.startHr,
        endHr: params.endHr,
        shiftRating: params.shiftRating,
      };
      setState((prev) => {
        const nextHr = Math.max(54, Math.min(prev.liveBiometrics.hr, params.endHr));
        const nextHrv = Math.min(95, prev.liveBiometrics.hrv + 4);
        const nextCeda: LiveBiometrics['cedaLevel'] =
          nextHr < 85 && prev.liveBiometrics.cedaLevel === 'elevated'
            ? 'moderate'
            : nextHr < 78
            ? 'calm'
            : prev.liveBiometrics.cedaLevel;
        const nextLive: LiveBiometrics = {
          ...prev.liveBiometrics,
          hr: nextHr,
          hrv: nextHrv,
          cedaLevel: nextCeda,
          readiness: calcReadiness(nextHr, nextHrv, prev.liveBiometrics.sleepHours, nextCeda),
          hrHistory: [...prev.liveBiometrics.hrHistory.slice(-11), nextHr],
        };
        const rolledDaily = rollDailyBiometricsToToday(prev.dailyBiometrics, nextLive);
        const nextDaily = rolledDaily.map((d, i, arr) =>
          i === arr.length - 1 ? { ...d, avgHr: nextHr, avgHrv: nextHrv } : d
        );
        return {
          ...prev,
          resets: [session, ...prev.resets],
          dailyBiometrics: nextDaily,
          liveBiometrics: nextLive,
        };
      });
      return session;
    },
    []
  );

  const addScheduledRoutine = useCallback(
    (routine: Omit<ScheduledRoutine, 'id' | 'active'>): ScheduledRoutine => {
      const created: ScheduledRoutine = {
        ...routine,
        id: `routine-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        active: true,
      };
      setState((prev) => ({
        ...prev,
        scheduledRoutines: [created, ...prev.scheduledRoutines],
      }));
      return created;
    },
    []
  );

  const toggleScheduledRoutine = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      scheduledRoutines: prev.scheduledRoutines.map((r) =>
        r.id === id ? { ...r, active: !r.active } : r
      ),
    }));
  }, []);

  const updateBiometrics = useCallback(
    (
      patch: Partial<
        Pick<
          LiveBiometrics,
          'hr' | 'hrv' | 'sleepHours' | 'cedaLevel' | 'batteryLevel' | 'isCharging'
        >
      >
    ) => {
      const current = stateRef.current;
      const nextHr = patch.hr ?? current.liveBiometrics.hr;
      const nextCeda = patch.cedaLevel ?? current.liveBiometrics.cedaLevel;
      const shouldAlert =
        !current.settings.dndStressAlerts &&
        ((patch.cedaLevel === 'elevated' && current.liveBiometrics.cedaLevel !== 'elevated') ||
          (patch.hr !== undefined && patch.hr >= 104 && current.liveBiometrics.hr < 104));

      const shouldSoftNudge =
        !shouldAlert &&
        !current.settings.dndStressAlerts &&
        ((patch.cedaLevel === 'moderate' && current.liveBiometrics.cedaLevel === 'calm') ||
          (patch.hr !== undefined &&
            patch.hr >= 92 &&
            patch.hr < 104 &&
            current.liveBiometrics.hr < 92));

      const alert: StressAlertItem | null = shouldAlert
        ? {
            id: `alert-${Date.now()}`,
            timestamp: new Date().toISOString(),
            appName: 'WELLBE+',
            category: 'wellbe-alert',
            title: 'Elevated Body Response',
            detail: `HR ${nextHr} bpm · cEDA ${nextCeda}. Take a moment to ground?`,
            hr: nextHr,
            cedaLevel: 'elevated',
            actionLabel: 'Voice Anchor',
            actionTarget: 'panic',
            dismissed: false,
          }
        : null;

      setState((prev) => {
        const hr = patch.hr ?? prev.liveBiometrics.hr;
        const hrv = patch.hrv ?? prev.liveBiometrics.hrv;
        const sleepHours = patch.sleepHours ?? prev.liveBiometrics.sleepHours;
        const cedaLevel = patch.cedaLevel ?? prev.liveBiometrics.cedaLevel;
        const batteryLevel =
          patch.batteryLevel !== undefined
            ? Math.max(1, Math.min(100, Math.round(patch.batteryLevel)))
            : prev.liveBiometrics.batteryLevel;
        const isCharging = patch.isCharging ?? prev.liveBiometrics.isCharging;
        const readiness = calcReadiness(hr, hrv, sleepHours, cedaLevel);
        const hrHistory =
          patch.hr !== undefined
            ? [...prev.liveBiometrics.hrHistory.slice(-11), hr]
            : prev.liveBiometrics.hrHistory;

        const rolledDaily = rollDailyBiometricsToToday(prev.dailyBiometrics, {
          ...prev.liveBiometrics,
          hr,
          hrv,
          sleepHours,
          cedaLevel,
        });
        const nextDaily =
          patch.sleepHours !== undefined && rolledDaily.length > 0
            ? rolledDaily.map((d, i, arr) =>
                i === arr.length - 1 ? { ...d, sleepHours } : d
              )
            : rolledDaily;

        return {
          ...prev,
          dailyBiometrics: nextDaily,
          liveBiometrics: {
            ...prev.liveBiometrics,
            hr,
            hrv,
            sleepHours,
            cedaLevel,
            batteryLevel,
            isCharging,
            readiness,
            hrHistory,
          },
          notifications: alert ? [alert, ...prev.notifications].slice(0, 10) : prev.notifications,
        };
      });

      if (alert) {
        setSoftStressNudge(null);
        setActiveStressAlert(alert);
      } else if (shouldSoftNudge) {
        setSoftStressNudge((prev) => ({
          hr: nextHr,
          cedaLevel: nextCeda,
          reason:
            patch.cedaLevel === 'moderate'
              ? `cEDA ${nextCeda} · 1m exhale?`
              : `HR ${nextHr} bpm · 1m exhale?`,
          seq: (prev?.seq ?? 0) + 1,
        }));
      } else if (nextHr < 86 && nextCeda === 'calm') {
        setSoftStressNudge(null);
      }
    },
    []
  );

  const triggerStressSpike = useCallback((): { suppressedByDnd: boolean } => {
    const spikeHr = 104;
    const spikeHrv = 29;
    const dndPaused = stateRef.current.settings.dndStressAlerts;
    const alert: StressAlertItem = {
      id: `spike-${Date.now()}`,
      timestamp: new Date().toISOString(),
      appName: 'WELLBE+',
      category: 'wellbe-alert',
      title: 'Elevated Body Response',
      detail: dndPaused
        ? `HR ${spikeHr} bpm · cEDA spike logged quietly (DND On)`
        : `HR ${spikeHr} bpm · cEDA spike detected on Pixel Watch`,
      hr: spikeHr,
      cedaLevel: 'elevated',
      actionLabel: 'Voice Anchor',
      actionTarget: 'panic',
      dismissed: false,
    };

    setState((prev) => {
      const nextLive: LiveBiometrics = {
        ...prev.liveBiometrics,
        hr: spikeHr,
        hrv: spikeHrv,
        cedaLevel: 'elevated',
        readiness: calcReadiness(spikeHr, spikeHrv, prev.liveBiometrics.sleepHours, 'elevated'),
        hrHistory: [...prev.liveBiometrics.hrHistory.slice(-11), spikeHr],
      };
      return {
        ...prev,
        dailyBiometrics: rollDailyBiometricsToToday(prev.dailyBiometrics, nextLive),
        liveBiometrics: nextLive,
        notifications: [alert, ...prev.notifications].slice(0, 10),
      };
    });

    setSoftStressNudge(null);
    if (!dndPaused) {
      setActiveStressAlert(alert);
    }
    return { suppressedByDnd: dndPaused };
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === id ? { ...n, dismissed: true } : n
      ),
    }));
  }, []);

  const dismissStressAlert = useCallback(() => {
    const activeId = activeStressAlertRef.current?.id;
    setActiveStressAlert(null);
    if (activeId) {
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === activeId ? { ...n, dismissed: true } : n
        ),
      }));
    }
  }, []);

  const clearNotifications = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: [],
    }));
  }, []);

  const syncNow = useCallback(() => {
    setState((prev) => {
      const nextLive = {
        ...prev.liveBiometrics,
        lastSyncedAt: new Date().toISOString(),
      };
      return {
        ...prev,
        dailyBiometrics: rollDailyBiometricsToToday(prev.dailyBiometrics, nextLive),
        liveBiometrics: nextLive,
      };
    });
  }, []);

  const updateTodaySteps = useCallback((steps: number) => {
    const clamped = Math.max(0, Math.min(50000, Math.round(steps)));
    setState((prev) => {
      const nextDaily = [...rollDailyBiometricsToToday(prev.dailyBiometrics, prev.liveBiometrics)];
      const lastIdx = nextDaily.length - 1;
      nextDaily[lastIdx] = {
        ...nextDaily[lastIdx],
        steps: clamped,
      };
      return {
        ...prev,
        dailyBiometrics: nextDaily,
      };
    });
  }, []);

  const updateTodaySleep = useCallback((hours: number) => {
    const clamped = Number(Math.max(3.0, Math.min(11.0, hours)).toFixed(2));
    setState((prev) => {
      const rolledDaily = rollDailyBiometricsToToday(prev.dailyBiometrics, prev.liveBiometrics);
      const nextDaily = rolledDaily.map((d, i, arr) =>
        i === arr.length - 1 ? { ...d, sleepHours: clamped } : d
      );
      const readiness = calcReadiness(
        prev.liveBiometrics.hr,
        prev.liveBiometrics.hrv,
        clamped,
        prev.liveBiometrics.cedaLevel
      );
      return {
        ...prev,
        dailyBiometrics: nextDaily,
        liveBiometrics: {
          ...prev.liveBiometrics,
          sleepHours: clamped,
          readiness,
        },
      };
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const resetDemoData = useCallback(() => {
    const fresh = createSeedState();
    setState(fresh);
    setActiveStressAlert(null);
    setSoftStressNudge(null);
  }, []);

  // Export helpers (read from stateRef so callbacks remain referentially stable)
  const exportJSON = useCallback(() => {
    const cur = stateRef.current;
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'WELLBE+ Watch for Google Pixel Watch',
      storage: 'local-first',
      summary7d: computeAnalyticsSummary(cur, 7),
      summary30d: computeAnalyticsSummary(cur, 30),
      moods: cur.moods,
      gratitudes: cur.gratitudes,
      resets: cur.resets,
      dailyBiometrics: cur.dailyBiometrics,
    };
    triggerFileDownload(
      `wellbe-pixel-watch-log-${formatLocalDateISO(new Date())}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
  }, []);

  const exportCSV = useCallback(() => {
    const cur = stateRef.current;
    const headers = ['Timestamp', 'Type', 'Quadrant', 'Emotion_or_Title', 'Tags', 'HR_BPM', 'HRV_ms', 'Sleep_Hours', 'Note'];
    const rows: string[][] = [headers];

    for (const m of cur.moods) {
      rows.push([
        m.timestamp,
        'Mood',
        m.quadrant,
        m.emotion,
        m.tags.join('; '),
        String(m.hrAtLog),
        String(m.hrvAtLog),
        String(m.sleepHoursAtLog),
        m.note || '',
      ]);
    }
    for (const g of cur.gratitudes) {
      rows.push([
        g.timestamp,
        'Gratitude',
        g.linkedQuadrant || '',
        g.tag,
        g.tag,
        '',
        '',
        '',
        g.text,
      ]);
    }
    for (const r of cur.resets) {
      rows.push([
        r.timestamp,
        'SomaticReset',
        '',
        `${r.protocolName} (${r.durationMin}m)`,
        r.shiftRating || '',
        `${r.startHr}->${r.endHr}`,
        '',
        '',
        '',
      ]);
    }

    const csv = rows.map((r) => r.map((v) => escapeCsvCell(v)).join(',')).join('\n');
    triggerFileDownload(
      `wellbe-mood-log-${formatLocalDateISO(new Date())}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  }, []);

  const exportMarkdown = useCallback((rangeDays: 7 | 30 = 30) => {
    const cur = stateRef.current;
    const s = computeAnalyticsSummary(cur, rangeDays);
    const md = [
      `# WELLBE+ Watch Clinical Summary — Last ${rangeDays} Days`,
      `Generated: ${new Date().toLocaleString()} · Source: Pixel Watch Local-First Vault`,
      ``,
      `## Emotional Distribution (RULER · ${s.totalMoods} Check-Ins)`,
      `- **Green (Calm / Pleasant):** ${s.quadrantPcts.green}% (${s.quadrantCounts.green})`,
      `- **Yellow (Energized / Pleasant):** ${s.quadrantPcts.yellow}% (${s.quadrantCounts.yellow})`,
      `- **Blue (Low / Unpleasant):** ${s.quadrantPcts.blue}% (${s.quadrantCounts.blue})`,
      `- **Red (High Stress / Unpleasant):** ${s.quadrantPcts.red}% (${s.quadrantCounts.red})`,
      ``,
      `## Pixel Watch Biometrics & Correlation`,
      `- **Average Sleep:** ${s.avgSleep} hrs/night`,
      `- **Average HRV (rMSSD):** ${s.avgHrv} ms (${s.hrvDelta >= 0 ? '+' : ''}${s.hrvDelta} ms vs 30D baseline)`,
      `- **Average / Resting HR:** ${s.avgHr} / ${s.avgRestingHr} bpm`,
      `- **Sleep-Mood Finding:** ${s.sleepMoodCorrelationText}`,
      ``,
      `## Contexts & Triggers`,
      `- **Frequent Stress/Low Contexts:** ${s.redTriggerTags.map((t) => `${t.tag} (${t.count})`).join(', ') || 'None'}`,
      `- **Protective / Steadying Contexts:** ${s.greenSupportTags.map((t) => `${t.tag} (${t.count})`).join(', ') || 'None'}`,
      ``,
      `## Somatic Resets & Gratitude`,
      `- **Resets Completed:** ${s.resetsCompleted} sessions (${s.totalResetMinutes} min total)`,
      `- **Avg Heart Rate Reduction:** -${s.avgResetHrDrop} bpm · Reported Calmer: ${s.calmerRatePct}%`,
      `- **Gratitude Captures:** ${s.gratitudeCount} entries (Top themes: ${s.topGratitudeTags.map((t) => t.tag).join(', ') || 'Quiet Moment'})`,
    ].join('\n');

    triggerFileDownload(
      `wellbe-therapist-summary-${rangeDays}d-${formatLocalDateISO(new Date())}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  }, []);

  const dismissSoftStressNudge = useCallback(() => {
    setSoftStressNudge(null);
  }, []);

  const importVaultJSON = useCallback((rawText: string): { ok: boolean; message: string } => {
    try {
      const parsed: unknown = JSON.parse(rawText);
      if (!isRecord(parsed)) {
        return { ok: false, message: 'Invalid backup file: expected a JSON object.' };
      }
      const candidate = isRecord(parsed.state) ? parsed.state : parsed;
      const merged = parseVaultState(candidate, stateRef.current);
      if (!merged) {
        return { ok: false, message: 'Could not find valid mood logs in that JSON file.' };
      }
      setState(merged);
      setActiveStressAlert(null);
      setSoftStressNudge(null);
      return {
        ok: true,
        message: `Imported ${merged.moods.length} moods · ${merged.resets.length} resets · ${merged.gratitudes.length} gratitudes.`,
      };
    } catch {
      return { ok: false, message: 'Could not parse JSON backup file.' };
    }
  }, []);

  return {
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
  };
}
