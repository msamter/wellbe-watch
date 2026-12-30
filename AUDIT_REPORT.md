# WELLBE+ Watch — Comprehensive Engineering, Wearable UX & WCAG 2.2 AA Audit Report

**Scope:** Read-only full inspection of all 27 source files under `src/` (15,896 lines total), `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, and `server.ts` console/build touchpoints.  
**Verification Baseline (Zero Source Edits Made):**
- `npm run lint` (`tsc --noEmit`): **Passed** (0 errors)
- `npm run build` (`vite build` v8.4.0): **Passed** in 1.00s (2,089 modules; `dist/assets/index-BJVXrZkT.js` `260.92 kB` / gzip `70.15 kB`, `vendor-react` `218.22 kB`, `vendor-motion` `132.81 kB`, `TherapistSummaryModal` `10.84 kB`, CSS `61.41 kB`)

---

## Executive Summary

**WELLBE+ Watch** delivers a polished Material 3 Expressive circular visual aesthetic (`412×412px` watch face inside a `448×448px` hardware chassis), GPU-backed `MotionValue` sheet dragging, lazy clinical print modal loading, and zero TypeScript/build failures.

However, deep code and ergonomic auditing uncovered **several user-facing state bugs**, **destructive one-tap deletions without confirmation**, **accessibility barriers for wrist touch targets and font scaling**, and **architectural bloat** across four 970–1,520 line monoliths:

- **Top State/Data Risks:** Immediate mood commit with an uncancelled confirmation timer on back-navigation (`RulerGridTile`), irreversible single-tap deletions of Mood/Gratitude entries and Notifications (`MoodLogTile`, `Overlays`), quick-anchor chips that silently overwrite user-typed gratitude text (`SomaticResetsTile`), AOD remaining enabled across tile switches (`App`, `WatchChassis`), `"Extend +1m"` miscalculating remaining time after early reset completion (`SomaticResetsTile`), and `formatSleepHours` producing `"Xh 60m"` (`WearPrimitives`).
- **Top Wearable/WCAG Barriers:** Heavy reliance on hardcoded sub-12px pixel text (`71` occurrences of `7.5px–9.5px` CSS/SVG font sizes) inside a viewport scaled down to `0.34x`, widespread `< 44×44px` and `< 24×24px` touch targets (`14×28px` tile dots, `24px` height `xs` chips, `32–34px` circular buttons), missing keyboard parity on 30-day chart points (`TrendsAnalyticsTile`), and an `aria-live` status nested inside an `aria-label`-overridden `<button>` (`SomaticResetsTile`).
- **Top Performance/Architecture Issues:** `touch-action: none` + synchronous JS `scrollTop` overriding native touch momentum on sheets (`index.css`, `WatchChassis`), a subtree `MutationObserver` re-measuring layout on animated number ticks (`WearPrimitives`), and five oversized files accounting for over 6,000 lines (`SomaticResetsTile`, `audioHaptics`, `WatchChassis`, `App`, `Overlays`).

---

## 1. Bugs, Glitches & State Errors

### 1.1 Uncancelled confirmation timer & non-atomic mood save on rapid back navigation
- **Severity:** `High`
- **Category:** Bug
- **Location:** `src/components/tiles/RulerGridTile.tsx` (`L156-204`)
- **Issue:** `handleDirectSelect` commits the mood immediately via `onLogMood(quadrant, emotion, preselectedTags)` at `L196` and schedules a `280ms` timeout (`selectTimerRef.current`) before calling `setLoggedEntry(saved)`. If `backSignal` triggers or the user switches tiles within that 280ms window, `L157-163` clears state without calling `window.clearTimeout(selectTimerRef.current)`, causing the "Logged" overlay to re-open unexpectedly (and leaving an orphaned check-in behind with no undo).
- **Recommended Fix:** Clear `selectTimerRef.current` inside the `backSignal` effect and commit (or expose an immediate `Undo` action on the Logged confirmation) after the transition completes:
```ts
useEffect(() => {
  if (backSignal > 0) {
    if (selectTimerRef.current) {
      window.clearTimeout(selectTimerRef.current);
      selectTimerRef.current = null;
    }
    setLoggedEntry(null);
    setSelectedEmotion(null);
  }
}, [backSignal]);
```

### 1.2 Tapping a Gratitude Quick-Anchor chip or simulated mic overwrites user text
- **Severity:** `High`
- **Category:** Bug
- **Location:** `src/components/tiles/SomaticResetsTile.tsx` (`L658-675`, `L750-768`)
- **Issue:** In `GratitudeCaptureView`, tapping any `GRATITUDE_QUICK_CHIPS` button unconditionally overwrites the textarea via `setText(\`Grateful for a steady moment of ${chip.toLowerCase()} today.\`)` (`L763`), even if the user just typed or dictated a personal reflection and only intended to change the category tag. Similarly, `handleMicTap` (`L669`) replaces existing textarea content without checking `text.trim().length > 0`.
- **Recommended Fix:** Always update `setSelectedTag(chip)` on chip click, and only populate the template string if `text.trim().length === 0` (or when the text currently matches another chip's boilerplate); similarly, append or confirm before overwriting user text on Voice Note capture.

### 1.3 Destructive deletes and "Clear All" execute in one tap without undo or confirmation
- **Severity:** `High`
- **Category:** Bug
- **Location:** `src/components/tiles/MoodLogTile.tsx` (`L305-318`, `L372-386`), `src/components/watch/Overlays.tsx` (`L895-907`)
- **Issue:** Unlike `CompanionPanel` (`L630-660`), which guards `"Reset 30D Data"` behind a two-step inline confirmation, tapping `Delete` on a Mood or Gratitude detail sheet (`MoodLogTile`) or `Clear All` on Notifications (`Overlays`) immediately and irreversibly deletes entries on a single tap—highly error-prone on a 412px circular watch screen.
- **Recommended Fix:** Require a 2-step confirmation pill (`"Tap again to delete"`) with a 4-second auto-reset timer, or show a brief 5-second non-blocking Undo pill backed by a reversible buffer before committing deletion.

### 1.4 AOD stays locked in dimmed grayscale across secondary tiles `1–7`
- **Severity:** `High`
- **Category:** Bug
- **Location:** `src/App.tsx` (`L561-573`), `src/components/watch/WatchChassis.tsx` (`L804-823`, `L1102-1103`, `L1161-1188`)
- **Issue:** Side-button and crown handlers wake the screen from Always-On Display (`updateSettings({ aodEnabled: false })`), but horizontal pointer swipes (Case 5 in `WatchChassis`), pagination dot taps (`L1167`), and keyboard `ArrowLeft`/`ArrowRight` (`App.tsx:561-573`) change `activeTile` without waking AOD. Users land on secondary tiles rendered at `opacity: 0.45` and `filter: 'grayscale(0.75)'` while `hasScrollOverflow` rotary arcs and indicators stay suppressed (`L1156, L1161`).
- **Recommended Fix:** Either block tile swiping/pagination while AOD is active so a tap wakes the Watch Face first (matching real Wear OS 5 behavior), or call `onWakeAod?.()` inside `handleSelectTile` and horizontal swipe completion whenever `aodEnabled` is true.

### 1.5 `ActiveResetPlayer` "Extend +1m" miscalculates duration and traps interactive grounding
- **Severity:** `High`
- **Category:** Bug
- **Location:** `src/components/tiles/SomaticResetsTile.tsx` (`L1086-1255`, `L1300-1311`)
- **Issue:** Completing a reset early via `handleCompleteNow()` (`L1250`, e.g., finishing `5-4-3-2-1 Anchor` at 45s of a 180s preset) leaves `elapsedRef.current` at `45` while `totalSeconds` remains `180`. Tapping **`Extend +1m`** (`L1304`) executes `setTotalSeconds((s) => s + 60)` (`240s`), suddenly leaving `195s` remaining instead of `60s`. For `interactiveTapAdvance` protocols, extending also keeps `phaseIdx` on the final step (`"Tap ring to finish"`).
- **Recommended Fix:** On `Extend +1m`, compute the new target from elapsed time (`Math.max(totalSeconds, Math.ceil(elapsedRef.current)) + 60`) so the user reliably receives one additional minute, and reset `phaseIdxRef.current` / `phaseIdx` to `0` if extending an `interactiveTapAdvance` protocol that reached its final step.

### 1.6 `syncTimerRef` omitted from cleanup + mid-sync radio-off race & random HR jitter
- **Severity:** `Medium`
- **Category:** Bug
- **Location:** `src/App.tsx` (`L182-190`, `L454-475`), `src/hooks/useWellbeStore.ts` (`L761`)
- **Issue:** `handleSyncWatch` assigns a `950ms` timeout to `syncTimerRef.current`, but `syncTimerRef` is omitted from the unmount cleanup effect (`L183-190`). Furthermore, if a user switches off both Bluetooth and Wi-Fi in Quick Settings during that 950ms delay, the callback closure still invokes `syncNow()`, which also applies unseeded random jitter (`Math.random() > 0.5 ? 1 : -1`) to live heart rate.
- **Recommended Fix:** Clear `syncTimerRef.current` on unmount, read current radio state from refs inside the timeout before invoking `syncNow()`, and replace random HR mutation with deterministic telemetry or explicit sensor simulation feedback.

### 1.7 `formatSleepHours` outputs `"Xh 60m"` + Watch vs Studio sleep clamp mismatch
- **Severity:** `Medium`
- **Category:** Bug
- **Location:** `src/components/watch/WearPrimitives.tsx` (`L23-27`), `src/components/tiles/WatchFaceTile.tsx` (`L271`), `src/components/tiles/SleepTrackerTile.tsx` (`L34`), `src/components/studio/CompanionPanel.tsx` (`L252-261`)
- **Issue:** `formatSleepHours` computes `whole = Math.floor(hours)` and `mins = Math.round((hours - whole) * 60)` independently; fractional values such as `7.996` round `mins` to `60`, displaying `"7h 60m"` instead of `"8h 00m"` (unlike `SleepTrackerTile` `L35-37`, which converts total minutes first). Additionally, `SleepTrackerTile` clamps sleep to `[3.0, 11.0]` in `0.25h` steps while `CompanionPanel`'s slider restricts `[4.0, 9.5]` with `step={0.1}`, causing out-of-range clamping and visual precision drift (`7.75h` -> `7.8 hrs`).
- **Recommended Fix:** Compute total minutes first inside `formatSleepHours`:
```ts
const totalMins = Math.max(0, Math.round(hours * 60));
return `${Math.floor(totalMins / 60)}h ${String(totalMins % 60).padStart(2, '0')}m`;
```
Align `CompanionPanel`'s sleep range slider to `min={3.0} max={11.0} step={0.25}`.

### 1.8 Reloading state with 1 remaining `'notif-1'` alert silently re-seeds dismissed alerts
- **Severity:** `Medium`
- **Category:** Bug
- **Location:** `src/hooks/useWellbeStore.ts` (`L378-395`)
- **Issue:** The migration guard `cleanNotifications.length === 1 && cleanNotifications[0]?.id === 'notif-1'` treats a user who intentionally dismissed all notifications except `'notif-1'` as a legacy store and restores all seed notifications on next page load.
- **Recommended Fix:** Persist a schema version number inside `WellbeState` (or `STORAGE_KEY`) and run legacy migrations strictly once when upgrading older schemas.

### 1.9 Daily rollover resets steps to `0`, omits rollover in reset/spike handlers, and drifts in analytics
- **Severity:** `Medium`
- **Category:** Bug
- **Location:** `src/hooks/useWellbeStore.ts` (`L35`, `L65`, `L557-578`, `L697-734`), `src/utils/coachEngine.ts` (`L47-57`, `L214-215`, `L261`, `L275-278`)
- **Issue:**
  1. Opening the app on a new local day triggers `rollDailyBiometricsToToday`, which resets today's step count to `0` (`L35, L65`), while `logResetSession` (`L557-578`) and `triggerStressSpike` (`L697-734`) update `liveBiometrics` without syncing today's `dailyBiometrics` slice.
  2. `computeAnalyticsSummary` filters `moodsInRange` by rolling `now.getTime() - rangeDays * 86400000` (`L48`) while `bioSlice` (`L57`) buckets by full calendar days (`dailyCurve`), silently dropping morning moods on the earliest day in range.
  3. Empty days and empty sleep/step comparison buckets inject synthetic numeric fallbacks (`3.4`, `3.8`, `2.7`, `3.9`, `3.0`) presented as measured user scores.
- **Recommended Fix:** Anchor `cutoffMs` to local midnight of `startDate`, ensure all mutators roll `dailyBiometrics` consistently, and return `null` (rendered as `—` / `"Insufficient data"`) when a mood day or comparison bucket has zero entries.

### 1.10 Panic Anchor eager prefetching, startup audio collision & HR delta regression
- **Severity:** `Medium`
- **Category:** Bug
- **Location:** `src/components/tiles/VoicePanicAnchorTile.tsx` (`L134-146`, `L189-225`, `L261-263`), `src/utils/audioHaptics.ts` (`L226-251`, `L713-725`)
- **Issue:**
  1. Swiping onto Standby Tile 5 immediately fires 4 `/api/tts/panic-anchor` `POST` prefetches (`L189-198`), even if the user only swipes past toward Steps/Sleep.
  2. Starting Panic Anchor fires `playPanicAnchorBell`, `speakCalmAnchor`, and `playBreathCue('inhale')` in the same frame (`L209-225`).
  3. `jumpToStage` (`L134-146`) snaps `elapsedMsRef.current` backward to the start of the 14s cycle, causing `simulatedDrop` (`Math.floor(elapsedSec / 6)`) to decrease mid-session.
  4. In `audioHaptics.ts`, `waitForVoices` (`L249`) does not cancel its `350ms` timeout when `voiceschanged` resolves early, and an `HTMLAudioElement.play()` `NotAllowedError` (`L715`) returns without attempting Web Speech fallback.
- **Recommended Fix:** Defer TTS prefetch until Panic session start (or orb hover/focus), suppress `playBreathCue` on initial phase `0` launch when bell + voice play, track `totalSessionSec` separately from `cycleElapsedMs` so `hrDelta` stays monotonic, and clear `waitForVoices`'s timer on settlement.

### 1.11 `TherapistSummaryModal` ignores `7D`/`30D` range selector in two sections
- **Severity:** `Medium`
- **Category:** Bug
- **Location:** `src/components/studio/TherapistSummaryModal.tsx` (`L49`, `L247-250`, `L298-305`, `L310-338`)
- **Issue:** Switching between `7-Day` and `30-Day` updates summary counts, distribution bars, and correlations, yet **Gratitude Themes & Anchors** always slices global `state.gratitudes.slice(0, 4)` and the bottom table renders `"Recent 7-Day Daily Snapshot"` with `summary.dailyCurve.slice(-7)` even in `30-Day` mode. If `summary.topEmotions` is empty, `L249` renders an empty blank block.
- **Recommended Fix:** Filter `recentGratitudes` using the selected `rangeDays` cutoff, adapt the snapshot table heading/row granularity for `30-Day` view (e.g., weekly aggregates or expandable 30-day rows), and add a `"No emotions logged in this period"` fallback.

### 1.12 Watch clock drifts up to 15 seconds & `URL.revokeObjectURL` executes immediately
- **Severity:** `Low`
- **Category:** Bug
- **Location:** `src/App.tsx` (`L151-163`), `src/hooks/useWellbeStore.ts` (`L416-426`)
- **Issue:** The clock polling interval ticks every `15000ms` unaligned to minute boundaries, causing up to ~15s minute-change lag on the watch face. In `triggerFileDownload`, `URL.revokeObjectURL(url)` runs synchronously right after `a.click()`, which can abort downloads in slower iframe/WebKit webviews.
- **Recommended Fix:** Schedule a `setTimeout` aligned to `(60 - now.getSeconds()) * 1000` (with 1-minute cadence or `visibilitychange` resync), and defer `URL.revokeObjectURL(url)` via `window.setTimeout(..., 1500)`.

### 1.13 Returning from Mood/Gratitude detail view resets timeline scroll position
- **Severity:** `Low`
- **Category:** Bug
- **Location:** `src/components/tiles/MoodLogTile.tsx` (`L189-391`)
- **Issue:** Opening a mood or gratitude detail entry early-returns and unmounts the main `WearScrollColumn`, resetting the user's scroll position back to `0` upon closing detail.
- **Recommended Fix:** Keep the timeline scroll container mounted (`hidden` / `inert` underneath the detail sheet) or save and restore `scrollTop` across sub-view transitions.

---

## 2. UI, Circular Layout & Animation Polish

### 2.1 Bottom Watch Face complications crowd the curved bezel (`11px` margin)
- **Severity:** `High`
- **Category:** UI/Animation
- **Location:** `src/components/tiles/WatchFaceTile.tsx` (`L423-456`)
- **Issue:** The subtle Somatic Resets (`bottom-[52px] left-[76px]`) and Notifications (`bottom-[52px] right-[76px]`) `32×32px` icon buttons have circle outer edges `195px` from the `(206, 206)` center on a `206px` radius screen—leaving only `11px` of bezel margin and `13px` of horizontal gap next to the Anchor/Trends complications.
- **Recommended Fix:** Pull both secondary quick-launch controls slightly inward toward the safe chord (e.g., `bottom-[56px] left-[82px]` / `right-[82px]` or fold into a single curved bottom row) and enlarge touch wrappers.

### 2.2 Mobile virtual keyboards compress the circular watch via `100dvh` scaling
- **Severity:** `High`
- **Category:** UI/Animation
- **Location:** `src/App.tsx` (`L708-727`), `src/components/tiles/SomaticResetsTile.tsx` (`L727-736`, `L856-863`)
- **Issue:** `watchScale` computes directly against `viewport.h` (`availWatchH / 524`), down to `0.34`. When a user focuses `<textarea id="gratitude-note-input">` or `<input id="new-routine-name-input">` on mobile, the virtual keyboard cuts `100dvh` roughly in half, abruptly shrinking the entire watch display down to ~`180–220px` while the user is typing.
- **Recommended Fix:** Lock the watch stage scale during active virtual-keyboard focus (`visualViewport` height drop while `activeElement` is an input inside the watch) or move text composition to a mobile-friendly companion modal/sheet when rendered in compact viewports.

### 2.3 Top & bottom vignette fade masks overlap `MoodLog` and `Trends` scroll content
- **Severity:** `Medium`
- **Category:** UI/Animation
- **Location:** `src/components/watch/WearPrimitives.tsx` (`L444-463`), `src/components/tiles/MoodLogTile.tsx` (`L401-402`), `src/components/tiles/TrendsAnalyticsTile.tsx` (`L319-320`)
- **Issue:** `WearScrollColumn` overlays a `50px` top fade (`z-10`) and `54px` bottom fade (`z-10`). `MoodLogTile` specifies `pt-[40px] pb-[56px]` and `TrendsAnalyticsTile` specifies `pt-[46px] pb-[54px]`, placing the first header row slightly inside the top fade zone and leaving the last item flush against the bottom fade + curved page-indicator bar.
- **Recommended Fix:** Standardize scrollable tiles on `pt-[50px]`–`pt-[54px]` and `pb-[68px]`–`pb-[76px]` so initial and trailing content clear the curved bezel and vignette edges cleanly.

### 2.4 Non-GPU layout/paint animations (`width`, `boxShadow`, `borderRadius`) & missing reduced-motion guards
- **Severity:** `Medium`
- **Category:** UI/Animation
- **Location:** `src/components/tiles/TrendsAnalyticsTile.tsx` (`L436-437`, `L461-464`, `L717`), `src/components/tiles/SleepTrackerTile.tsx` (`L131-145`), `src/components/watch/ExpressiveLoaders.tsx` (`L83-113`), `src/components/watch/WatchChassis.tsx` (`L294, L319, L426, L479, L483, L939`), `src/index.css` (`L240-257`)
- **Issue:**
  - `TrendsAnalyticsTile` (`L461-464`) and `SleepTrackerTile` (`L131-145`) transition CSS `width` instead of GPU `transform: scaleX(...)` (reflow on change).
  - `TrendsAnalyticsTile` inline SVG/needle `transition` strings (`L436, L463, L717`), `WearPrimitives` `CurvedEdgeArc` (`L151`), `WatchChassis` imperative `animate(...)` + `el.animate(...)`, and Tailwind `transition-all` classes bypass `<MotionConfig reducedMotion="user">` and the `@media (prefers-reduced-motion: reduce)` rule in `src/index.css`.
  - `ExpressiveMorphLoader` drives `borderRadius` via a 620ms React `setInterval`.
- **Recommended Fix:** Convert progress bars to `transform: scaleX(...)` with `origin-left`, guard imperative `animate()`/`el.animate()` with `useReducedMotion()`, and add a global `*, *::before, *::after { transition-duration: 0.01ms !important; }` override inside `@media (prefers-reduced-motion: reduce)` (or gate transitions via Tailwind `motion-safe:`).

### 2.5 Horizontal overflow risk on `SleepTracker` legend and `EmotionPersonality` long labels
- **Severity:** `Medium`
- **Category:** UI/Animation
- **Location:** `src/components/tiles/SleepTrackerTile.tsx` (`L149-166`), `src/components/watch/EmotionPersonality.tsx` (`L400-421`), `src/components/watch/WearPrimitives.tsx` (`L44-75`)
- **Issue:** `SleepTrackerTile`'s 4-item inline legend (`-mx-2 flex items-center justify-center gap-2`) lacks `flex-wrap`, overflowing its `204px` track at larger text sizes. `EmotionPersonalityHero`'s `25px` flex `<h3>` (`L403`) omits `max-w-full`/`truncate` protections for wide words like `"Overwhelmed"` (`11` chars). Long labels in `CurvedTimeText` (`radius=190`, `64°` arc ≈ `212px`) near 24 characters clip silently at `<textPath>` arc bounds.
- **Recommended Fix:** Add `flex-wrap` + `gap-x-2 gap-y-0.5` on Sleep stage legend, constrain `EmotionPersonalityHero` `<h3>` with `max-w-[290px] flex-wrap` or responsive scaling for `>= 10` char names, and shorten `CurvedTimeText` labels or widen `halfAngle` (`38°`).

### 2.6 `TrendsAnalyticsTile` mixes simulator presets into the personal analytics tile & `NewRoutineView` hides protocols 5–6
- **Severity:** `Medium`
- **Category:** UI/Animation
- **Location:** `src/components/tiles/TrendsAnalyticsTile.tsx` (`L34`, `L68`, `L623-655`), `src/components/tiles/SomaticResetsTile.tsx` (`L885-911`), `src/data/seedData.ts` (`L68-95`)
- **Issue:** `TrendsAnalyticsTile` displays simulated `Live | Bal | Strain | High` fake score presets (`score: 24/48/79`, synthetic sleep/RHR) directly inside the watch analytics card, creating confusion between real data and studio testing controls (which already live in `CompanionPanel`). Meanwhile, `NewRoutineView` calls `SOMATIC_PROTOCOLS.slice(0, 4)`, silently excluding `"5-4-3-2-1 Anchor"` and `"Resonance Pacing"` from custom routine scheduling.
- **Recommended Fix:** Move or gate the `Bal/Strain/High` burnout simulator into `CompanionPanel`, and remove `.slice(0, 4)` in `NewRoutineView` so all 6 protocols are selectable.

### 2.7 Heavy `backdrop-blur-*` layers stacked inside circular clipping masks
- **Severity:** `Low`
- **Category:** UI/Animation
- **Location:** `src/components/watch/WatchChassis.tsx` (`L1149`, `L1163`), `src/components/watch/Overlays.tsx` (`L941`), `src/components/studio/CompanionPanel.tsx` (`L132`), `src/components/studio/TherapistSummaryModal.tsx` (`L63`, `L71`), `src/App.tsx` (`L1170`)
- **Issue:** Multiple overlapping `backdrop-blur-sm` / `backdrop-blur-md` surfaces run inside the clipped circular watch viewport (`clip-path: circle(50% at 50% 50%)`) over animated ambient halos, increasing mobile GPU fill-rate cost for minimal visual difference on `#181C1B`/`#141212` high-opacity backgrounds.
- **Recommended Fix:** Replace in-watch `backdrop-blur-sm`/`md` with solid high-opacity dark surfaces (`#181C1B/95`, `#141212/98`), reserving blur only for desktop Studio sheets if desired.

---

## 3. Accessibility (WCAG 2.2 AA & Wearable Usability)

### 3.1 Widespread sub-44px and sub-24px touch targets exacerbated by `watchScale`
- **Severity:** `High`
- **Category:** Accessibility
- **Location:**
  - `src/components/watch/WatchChassis.tsx` (`L1173`: `h-[28px] min-w-[14px]` pagination dots)
  - `src/components/watch/ExpressiveControls.tsx` (`L38-43`: `xs` button `28px`, `sm` `34px`; `L381-385`: `xs` chip `24px`, `sm` `28px`, `md` `34px`)
  - `src/components/tiles/WatchFaceTile.tsx` (`L161` `24px` battery chip; `L424, L442` `32×32px` Somatic & Bell buttons)
  - `src/components/watch/Overlays.tsx` (`L290, L800, L853` `34×34px` Close/Dismiss; `L375, L896` `24–28px` chips/Clear All)
  - `src/components/tiles/VoicePanicAnchorTile.tsx` (`L499` `34px` Stop button; `L603` `-my-[13px]` `36×36px` stage dots overlapping adjacent blocks)
  - `src/components/watch/SanctuaryAudioBar.tsx` (`L62, L103`: `32px` play toggle & `56px` slider)
  - `src/components/tiles/TrendsAnalyticsTile.tsx` (`L565-599`: `7`-col day buttons ~`34×30px`), `src/components/studio/CompanionPanel.tsx` (`L155` `32px`; `L393-400` unpadded inline `"Turn On"` link)
- **Issue:** On a `412×412` preview scaled down via `watchScale` (down to `0.34–0.85` on narrow screens), `14×28px` dots violate **WCAG 2.2 SC 2.5.8 (Target Size Minimum: 24×24px)** even at `1:1` scale, and most interactive buttons fall well below Wear OS `48dp`/`44×44px` wrist touch ergonomics. Overlapping `-my-[13px]`/`-my-[10px]` negative margins also increase accidental adjacent taps.
- **Recommended Fix:** Raise Wear interactive minimums (`ExpressiveChip` `>= 32–36px` in-list / `44px` primary, `ExpressiveIconButton` `>= 40–44px` for Close/Bell/Somatic/Stop), group pagination dots into a wider swipe/tap stepper or `>= 24×32px` targets without overlap, and avoid sub-1.0 CSS scaling on mobile watch interaction modes or increase minimum hit-area wrappers.

### 3.2 Hardcoded sub-10px typography fails system/browser font scaling
- **Severity:** `High`
- **Category:** Accessibility
- **Location:** `src/components/tiles/SomaticResetsTile.tsx` (`17` instances), `src/components/tiles/MoodLogTile.tsx` (`13`), `src/components/tiles/TrendsAnalyticsTile.tsx` (`13`), `src/components/watch/Overlays.tsx` (`11`), `src/components/tiles/VoicePanicAnchorTile.tsx` (`9`), plus `WatchFaceTile`, `EmotionPersonality`, `SanctuaryAudioBar`, `SleepTrackerTile`, `StepCounterTile`, `RulerGridTile` (**71** total `7.5px–9.5px` pixel literals)
- **Issue:** Because font sizes use hardcoded `px` values (`text-[8.5px]`, `fontSize="7.5"`) inside fixed `px` containers (`76px`/`88px` emotion circles in `RulerGridTile.tsx:480-486` with `truncate`), browser text-zoom preferences (`rem` scaling) are ignored, while browser "Minimum Font Size" overrides (`12px–16px`) cause `truncate` clipping (`Frustrated`, `Overwhelmed`) and horizontal bar overflows.
- **Recommended Fix:** Eliminate `< 11px` micro-copy where possible (10.5px–11px minimum body/metadata on `412×412`), convert UI typography to `rem` tokens anchored on an explicit root container scale, and replace `truncate` on critical emotion names with multi-line balanced sizing or adaptive radial layout.

### 3.3 Nested `aria-live` announcements inside an `aria-label` `<button>` are suppressed
- **Severity:** `Medium`
- **Category:** Accessibility
- **Location:** `src/components/tiles/SomaticResetsTile.tsx` (`L1354-1427`)
- **Issue:** In `ActiveResetPlayer`, the central `<button aria-label={...}>` wraps two `<span aria-live="polite">` regions (`currentPhase.label` at `L1402` and `currentPhase.cue` at `L1415`). Because elements inside a native `<button>` are flattened/ignored by screen readers when `aria-label` is set on the button, breath phase and countdown announcements do not reliably speak in VoiceOver/TalkBack.
- **Recommended Fix:** Separate the `aria-live="polite"` phase announcement region outside the `<button>` (sibling `sr-only` or wrapper element, matching `VoicePanicAnchorTile.tsx:457, 546`).

### 3.4 Keyboard vs pointer disparity in 30-Day Mood Curve & unlabeled SVG/icon gaps
- **Severity:** `Medium`
- **Category:** Accessibility
- **Location:** `src/components/tiles/TrendsAnalyticsTile.tsx` (`L207-221`, `L538-559`), `src/components/tiles/MoodLogTile.tsx` (`L658-666`)
- **Issue:** In `30D` mode on `TrendsAnalyticsTile`, pointer users can tap all 30 nodes directly on the SVG (`L538-559`), whereas `selectorPoints` (`L207-221`) only creates 7 sampled pill buttons below—blocking keyboard and screen-reader users from inspecting 23 days of history. In `MoodLogTile` (`L658-666`), row heart rate omits the `"bpm"` unit and decorative icons lack `aria-hidden="true"`.
- **Recommended Fix:** Support Left/Right arrow stepping across all `curvePoints` via an interactive chart `listbox`/`slider` or `"Prev/Next Day"` stepper buttons, add `aria-hidden="true"` to row micro-icons, and include explicit `"bpm"` units or concise `aria-label` row summaries.

### 3.5 Color-only RULER encoding, low-contrast 30D chart elements & `forced-colors` gaps
- **Severity:** `Medium`
- **Category:** Accessibility
- **Location:** `src/components/tiles/RulerGridTile.tsx` (`L422-487`), `src/components/tiles/WatchFaceTile.tsx` (`L119-124`), `src/components/tiles/TrendsAnalyticsTile.tsx` (`L674, L682, L690, L905`), `src/components/tiles/StepCounterTile.tsx` (`L180`), `src/components/tiles/SleepTrackerTile.tsx` (`L176, L191`)
- **Issue:**
  - `RulerGridTile` communicates quadrant valence/energy solely via color fill/border until clicked (the quadrant description exists only in HTML `title`, invisible on touch devices and color-vision-deficient screens).
  - `WatchFaceTile` AOD clock uses `text-transparent` + `-webkit-text-stroke`, which vanishes under OS `forced-colors: active` high-contrast mode.
  - Inactive Burnout arc segments (`opacity: 0.45`) and Mind-Body background step/sleep bars (`#2B3431` / `#3A4642` on `#181C1B`, ~1.4:1 contrast) fall below **WCAG 1.4.11 (3:1 UI non-text contrast)**; `StepCounterTile` and `SleepTrackerTile` CTA buttons use `borderColor="transparent"`, losing pill outlines in `forced-colors`.
- **Recommended Fix:** Add tiny subtle quadrant energy/valence micro-labels or icons on RULER ring quadrants, add `@media (forced-colors: active)` fallbacks (`ButtonBorder` and solid `CanvasText` AOD clock), and raise Mind-Body bar fills/strokes to `>= 3:1` against `#181C1B` (e.g., `#43514C` fill / `#60726C` stroke).

### 3.6 Missing `Escape` / clear exit hint on `StressAlertOverlay` & no hardware vibration haptics
- **Severity:** `Medium`
- **Category:** Accessibility
- **Location:** `src/components/watch/Overlays.tsx` (`L925-997`), `src/utils/audioHaptics.ts` (`L29-156`)
- **Issue:** `StressAlertOverlay` correctly uses `role="alertdialog"` and `useFocusTrap`, yet `Dismiss` is styled as a low-emphasis `variant="text"` button (`L985`) alongside two larger actions. Meanwhile, `audioHaptics.ts` never invokes `navigator.vibrate(...)` when `settings.hapticsEnabled` is enabled, offering no physical tactile cue on Wear/Android browsers when audio is muted.
- **Recommended Fix:** Upgrade `Dismiss` on `StressAlertOverlay` to a standard `outlined` button with clear `onSurface` contrast, and call a guarded `navigator.vibrate?.(...)` pattern inside haptic helpers (`try/catch`, gated on `hapticsEnabled` and `prefers-reduced-motion` safety).

---

## 4. Performance, Architecture & Code Health

### 4.1 Native touch scrolling disabled on sheets in favor of JS `scrollTop` math
- **Severity:** `High`
- **Category:** Performance
- **Location:** `src/index.css` (`L41-43`), `src/components/watch/WatchChassis.tsx` (`L664-676`, `L1072-1076`)
- **Issue:** `.wear-sheet-host .wear-scroll { touch-action: none; }` combined with pointer-move JS `scroller.scrollTop = ...` overrides native compositor scrolling inside Notifications and Quick Settings, eliminating browser inertial fling momentum and forcing synchronous main-thread scroll updates on every pointer move frame.
- **Recommended Fix:** Restore `touch-action: pan-y` inside `.wear-scroll` sheets and detect sheet dismissal exclusively at scroll bounds (`scrollTop <= 2` / `scrollTop >= maxScroll - 2` via `overscroll-behavior-y: contain` + edge drag start thresholds).

### 4.2 `WearScrollColumn` subtree `MutationObserver` triggers layout recalculations on rolling numbers
- **Severity:** `Medium`
- **Category:** Performance
- **Location:** `src/components/watch/WearPrimitives.tsx` (`L389-407`)
- **Issue:** Attaching `new MutationObserver(...)` with `{ childList: true, subtree: true }` on `contentEl` causes `itemsDirtyRef = true; scheduleScrollUpdate()`—which queries child bounding rects via `getBoundingClientRect()`—whenever *any* descendant DOM node mounts/unmounts inside the scroll area (such as `MicroRollNumber` ticks, loading skeletons, or shimmer spans).
- **Recommended Fix:** Restrict `MutationObserver` to `{ childList: true, subtree: false }` (direct list items only) or explicitly trigger recalculation only when direct row count/keys change (`ResizeObserver` already handles height changes).

### 4.3 Monolithic file sizing & missing code-splitting for secondary watch tiles/studio
- **Severity:** `Medium`
- **Category:** Performance
- **Location:**
  - `src/components/tiles/SomaticResetsTile.tsx` (`1,519` lines), `src/utils/audioHaptics.ts` (`1,494`), `src/components/watch/WatchChassis.tsx` (`1,257`), `src/App.tsx` (`1,219`), `src/components/watch/Overlays.tsx` (`997`), `src/hooks/useWellbeStore.ts` (`971`), `src/components/tiles/TrendsAnalyticsTile.tsx` (`971`)
  - `src/App.tsx` (`L1-40`, `L935-1100`): synchronous imports pack all 8 tiles + `CompanionPanel` into the main `260.92 kB` JS bundle while only `TherapistSummaryModal` (`10.84 kB`) is lazy-loaded.
- **Recommended Fix:**
  1. Split `SomaticResetsTile` into `SomaticRoutinesHome`, `ActiveResetPlayer`, `GratitudeCaptureView`, and `NewRoutineView`.
  2. Split `audioHaptics.ts` into `hapticSfx.ts`, `voiceTtsClient.ts`, and `sanctuarySynth.ts`.
  3. Extract `WatchChassis` gesture physics (`useWatchGestures.ts`) and hardware bezel UI (`WatchHardwareFrame.tsx`).
  4. `React.lazy()` secondary tiles (`1–7`) and `CompanionPanel` with a circular `ExpressiveMorphLoader` `<Suspense>` fallback.

### 4.4 Dead CSS classes, unused exported primitive, and unused dependencies
- **Severity:** `Low`
- **Category:** Performance
- **Location:**
  - Dead CSS: `src/index.css` (`L208-215`: `.animate-tile-right` and `.animate-tile-left` have **0** component usages; motion transitions moved into `WatchChassis`)
  - Dead Component Export: `src/components/watch/WearPrimitives.tsx` (`L518-575`: `WearChip` has **0** callers across the codebase)
  - Unused Packages: `package.json` (`L32`: `"autoprefixer": "^10.4.21"` has no PostCSS config; Tailwind v4 `@tailwindcss/vite` handles prefixing) and `package.json` (`L25`: `"react-is": "^19.3.1"` referenced only in `vite.config.ts:48` manualChunks with **0** imports in `src/` or `server.ts`)
  - Duplicate logic: `VoicePanicAnchorTile` (`L228-258`) and `ActiveResetPlayer` (`SomaticResetsTile.tsx:1161-1221`) duplicate nearly identical 60fps `requestAnimationFrame` ring/countdown loops.
- **Recommended Fix:** Remove `.animate-tile-right`/`.animate-tile-left`, delete unused `WearChip` (or migrate `xs` chips onto an accessible `WearChip`), prune `autoprefixer` & `react-is` (plus its `vite.config.ts:48` pattern), and extract a shared `useBreathCycleLoop` hook.

### 4.5 Local-first `localStorage` serialization on full 30-day state + fragile Blob export
- **Severity:** `Low`
- **Category:** Performance
- **Location:** `src/hooks/useWellbeStore.ts` (`L437-465`)
- **Issue:** Every state change (`debounced 250ms`) serializes the entire `30`-day biometric array + `70+` moods + settings via single-key `JSON.stringify` (`localStorage.setItem`). As logs grow over months, single-key serialization scales linearly on the main thread.
- **Recommended Fix:** Keep settings/live metrics lightweight or cap/archive moods older than `365` days cleanly, and ensure `try/catch` surfaces a non-blocking storage quota warning if `QuotaExceededError` occurs.

---

## 5. High-Impact Wearable UX Iteration Opportunities (Zero-Guilt, Sub-5s Wear OS)

### 5.1 One-Tap "Same As Yesterday / Quick Shift" Smart Pre-Selected Emotion Pill on Home
- **Severity:** `High`
- **Category:** UX Iteration
- **Location:** `src/components/tiles/WatchFaceTile.tsx` (`L315-342`), `src/components/tiles/RulerGridTile.tsx` (`L132-179`)
- **Issue:** Currently, tapping the Home mood pill jumps to `Mood Log` (`L319`), while logging a mood requires tapping `Emotions` (`50px`) and then choosing from 16 bubbles. Users repeating a steady baseline or mild shift take multiple taps.
- **Recommended Fix:** Add a swipe/long-press or single-tap **"+ Log Now"** inline chip / quick confirmation on the Watch Face mood pill (or highlight the top-2 probable RULER emotions based on live HR/cEDA telemetry on Tile 1 entry) for true 1.5-second wrist check-ins.

### 5.2 Gentle Ambient Passive Stress/HR Nudge Banner ("Take 3 Breaths?") Without Full Screen Modal Interruption
- **Severity:** `High`
- **Category:** UX Iteration
- **Location:** `src/components/watch/Overlays.tsx` (`L925-997`), `src/hooks/useWellbeStore.ts` (`L622-640`)
- **Issue:** Elevated HR/cEDA triggers a full-screen blocking `StressAlertOverlay` (`bg-[#141212]/96`) directly over whatever tile the user is viewing, which can feel jarring/clinical in meetings.
- **Recommended Fix:** Introduce a subtle, dismissible top-arc "Gentle Check-In" chip on non-panic tiles (`"HR elevated · 3 sighs?"`) for moderate rises, reserving full-screen modal takeover only when escalated or triggered intentionally, and always keeping zero-guilt copy (`"Notice & release"` vs alarm framing).

### 5.3 Dedicated 60-Second "Single-Tap Physiological Sigh" Emergency Complication Mode
- **Severity:** `High`
- **Category:** UX Iteration
- **Location:** `src/components/tiles/WatchFaceTile.tsx` (`L367-383`, `L423-437`), `src/components/tiles/SomaticResetsTile.tsx` (`L370-478`)
- **Issue:** The Home Screen has `Anchor` (Voice Panic Anchor) and `Somatic Resets` (`32px` mini button), which lands on a scrollable Routines menu (`SomaticResetsTile`) requiring another scroll/tap to start a quick breath.
- **Recommended Fix:** Make tapping the Watch Face `Somatic Resets` complication launch directly into a silent, battery-light **1-minute Physiological Sigh** (no spoken voice required), giving users an instant discreet regulation option in public without audio/menu navigation.

### 5.4 Bidirectional Local Companion Sync Handoff (`BroadcastChannel` + QR/Link Transfer Token)
- **Severity:** `Medium`
- **Category:** UX Iteration
- **Location:** `src/components/studio/CompanionPanel.tsx` (`L172-188`, `L406-455`), `src/hooks/useWellbeStore.ts` (`L751-780`)
- **Issue:** Offline-first behavior relies strictly on one-way manual file exports (`.json`/`.csv`/`.md`), while `"Sync"` only bumps a timestamp and adds `±1 bpm` HR jitter. Opening `wellbe-mobile` in another browser tab/window has no instant state bridge.
- **Recommended Fix:** Add `BroadcastChannel('wellbe_sync_v1')` live synchronization between tabs + a local `.json` **Import Vault** action inside `CompanionPanel` so users can seamlessly restore or mirror mobile check-ins cleanly offline.

### 5.5 Battery-Saving True Black Dimmed State for Active Breathing Sessions (`> 2 min`)
- **Severity:** `Medium`
- **Category:** UX Iteration
- **Location:** `src/components/tiles/VoicePanicAnchorTile.tsx` (`L435-441`), `src/components/tiles/SomaticResetsTile.tsx` (`L1331-1400`)
- **Issue:** Active resets and Panic Anchor continuously drive 60fps `rAF` DOM scaling, radial gradients, and CSS waveform bars, consuming heavy OLED power if held open for 5–8 minutes.
- **Recommended Fix:** Add a `"Low-Power Dim"` mode toggle (or auto-dim after 30s of inactivity into pure `#000000` background with a thin perimeter progress arc + crisp rhythmic haptic cues so users can breathe with eyes closed).

### 5.6 Zero-Guilt Contextual Micro-Trends Glance ("Last 24h Flow" Without Diagnostic Scoring)
- **Severity:** `Medium`
- **Category:** UX Iteration
- **Location:** `src/components/tiles/TrendsAnalyticsTile.tsx` (`L613-782`)
- **Issue:** Scrolling down `Trends` reveals an 850-line analytical deep dive (`Burnout Resilience Gauge` labeled `"0 - Balanced"` to `"100 - Risk"`), which exceeds glanceable smartwatch time budgets (~3 seconds) and borders on risk-scoring language.
- **Recommended Fix:** Place a single non-scrolling top **3-second Glance Card** (`"Today's Shift: Anxious -> Steady"` + `"HR -6 after Reset"`) right above the fold, and reframe `"Burnout Risk"` to non-judgmental `"Recovery Reserve"` terminology.

### 5.7 Gentle Zero-Guilt Check-In Streak Alternative ("Moments Logged This Week")
- **Severity:** `Low`
- **Category:** UX Iteration
- **Location:** `src/components/tiles/MoodLogTile.tsx` (`L407-413`), `src/components/tiles/WatchFaceTile.tsx` (`L315-342`)
- **Issue:** Missed days currently leave gaps or synthetic `3.4` placeholder points (`coachEngine.ts:261`), without positive reinforcement when a user returns after several quiet days.
- **Recommended Fix:** Display a soft non-punitive metric (`"6 check-ins · 3 resets this week"`) with warm welcome-back phrasing when days have zero logs—zero broken-streak guilt.

---

## Prioritized Action Plan

### 1. Quick Wins (Under 15 Minutes Each)
1. **Fix `formatSleepHours` `"Xh 60m"` rounding bug** in [`WearPrimitives.tsx`](src/components/watch/WearPrimitives.tsx#L23-L27) (compute total minutes first).
2. **Cancel `selectTimerRef.current` on back signal** in [`RulerGridTile.tsx`](src/components/tiles/RulerGridTile.tsx#L156-L163) and clear `syncTimerRef.current` on unmount in [`App.tsx`](src/App.tsx#L183-L190).
3. **Preserve typed text on Gratitude chip tap** in [`SomaticResetsTile.tsx`](src/components/tiles/SomaticResetsTile.tsx#L760-L765) (only insert template when textarea is empty).
4. **Wake AOD when navigating tiles or block tile switching in AOD** in [`App.tsx`](src/App.tsx#L561-L573) and [`WatchChassis.tsx`](src/components/watch/WatchChassis.tsx#L805-L823,L1167).
5. **Fix `TherapistSummaryModal` empty `topEmotions` fallback** in [`TherapistSummaryModal.tsx`](src/components/studio/TherapistSummaryModal.tsx#L248-L250) and remove `.slice(0, 4)` in [`NewRoutineView`](src/components/tiles/SomaticResetsTile.tsx#L885) so all 6 protocols appear.
6. **Prune dead CSS / unused exports / unused deps:** Remove `.animate-tile-left`/`.animate-tile-right` in [`index.css`](src/index.css#L208-L215), remove dead `WearChip` in [`WearPrimitives.tsx`](src/components/watch/WearPrimitives.tsx#L518-L575), drop `autoprefixer` / `react-is` in [`package.json`](package.json#L25-L32), and align `CompanionPanel`'s sleep slider range (`3.0–11.0`, `step={0.25}`).
7. **Sync Blob revocation delay & minute-aligned clock** (`setTimeout(..., 1500)` on export; second-aligned timeout in [`App.tsx`](src/App.tsx#L151-L163)).

### 2. Core Stability & Bug Fixes
1. **Guard destructive watch deletes with 2-step confirm or 5s Undo** (`MoodLogTile` Mood/Gratitude `Delete`, `Overlays` `Clear All`).
2. **Fix `ActiveResetPlayer` `Extend +1m` duration & interactive step calculation** (`SomaticResetsTile.tsx`) and isolate `VoicePanicAnchorTile` `hrDelta` counter from stage-skipping; defer TTS prefetches until session active + separate phase chime from start bell.
3. **Replace `coachEngine` synthetic fallback numbers (`3.4`, `3.8`, `2.7`, `3.9`, `3.0`) & rolling ms cutoff** with local-midnight windowing and `null`/empty-state UI handling; sync `dailyBiometrics` rollover across all mutators (`logResetSession`, `triggerStressSpike`) and add schema versioning to replace the `notif-1` reload bug (`useWellbeStore.ts`).
4. **Fix `TherapistSummaryModal` `30-Day` filtering** on Gratitude list and daily table granularity, plus `waitForVoices` timer cleanup & `NotAllowedError` speech fallback (`audioHaptics.ts`).
5. **Restore native `touch-action: pan-y` momentum scrolling inside sheets** (`index.css`, `WatchChassis.tsx`) and scope `WearScrollColumn`'s `MutationObserver` to direct children only (`WearPrimitives.tsx`).

### 3. Polish & High-Impact Iterations
1. **WCAG 2.2 AA / Wrist Ergonomics Overhaul:** Increase touch targets (`>= 44×44px` primary watch actions, `>= 28–36px` chips, `>= 24px` pagination dots), eliminate `< 10.5px` micro-text with responsive `rem`/scalable styles, wrap `SleepTrackerTile` legend, fix `RulerGridTile` quadrant labels + `EmotionPersonality` word constraints, move `ActiveResetPlayer` `aria-live` out of `<button>`, add keyboard parity to `30D` Mood Curve nodes, raise Mind-Body chart bar contrast (`>= 3:1`), and add `@media (forced-colors: active)` + global `prefers-reduced-motion` transition rules.
2. **Mobile Virtual Keyboard Handling:** Prevent `watchScale` from collapsing to `0.34x` when typing into watch inputs (`App.tsx`).
3. **Modularize Codebase & Lazy-Load Tiles:** Split `SomaticResetsTile`, `audioHaptics`, `WatchChassis`, and `App`, convert CSS progress/shimmer animations to GPU `transform: scaleX`, replace in-watch `backdrop-blur` with crisp high-opacity surfaces, add `React.lazy()` per tile, and wire `navigator.vibrate` tactile patterns.
4. **Ship Wearable UX Quick-Wins:** Move `Bal/Strain/High` simulator out of `TrendsAnalyticsTile` into Studio, add 1-tap `Physiological Sigh` complication + Home `"+ Log Now"` shortcut, add low-power OLED dim mode for active resets, replace `"Burnout Risk"` with `"Recovery Reserve"`, and add offline `BroadcastChannel` + `.json` vault import for companion handoff.
