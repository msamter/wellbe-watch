# AGENTS.md — WELLBE+ Watch Project Guardrails

This file defines the technical, visual, accessibility, and security guardrails for **WELLBE+ Watch** — an interactive circular Google Pixel Watch 3 (45mm, Wear OS 5) companion prototype for RULER emotional check-ins, somatic resets, Voice Panic Anchor, and local-first wellness tracking.

All coding agents working in this repository MUST follow these conventions.

---

## 1. Tech Stack & Architecture

### Runtime & Libraries
- **UI Framework:** React 19 (`react`, `react-dom`, `react-is`) + TypeScript (`tsconfig.json`, `noEmit: true`)
- **Build & Dev Tooling:** Vite 8 (`vite.config.ts`) + `@vitejs/plugin-react`
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`, configured via `@import "tailwindcss"` and `@theme` in `src/index.css`)
- **Motion:** `motion/react` (Material 3 Expressive springs + GPU `MotionValue` gestures)
- **Icons:** `lucide-react`
- **Backend / TTS Proxy:** Express 4 (`server.ts`, dev via `tsx server.ts`, prod via `node server.ts`) serving Vite middleware in dev, `dist/` SPA in prod, and `POST /api/tts/panic-anchor` using `@google/genai` (`gemini-3.8-flash-tts`, presets `tender`/`Zephyr`, `warm`/`Kore`, `grounded`/`Charon`)
- **Hosting & Telemetry:** Vercel (`vercel.json`) + `@vercel/analytics/react` (`src/main.tsx`)

### Key Commands
- **Install:** `npm install --legacy-peer-deps` (matches `vercel.json`)
- **Dev Server:** `npm run dev` (`tsx server.ts`, binds `0.0.0.0:${PORT || 3000}`)
- **Typecheck / Lint:** `npm run lint` (`tsc --noEmit`)
- **Production Build:** `npm run build` (`vite build`)
- **Preview:** `npm run preview` (`vite preview`)
- **Clean:** `npm run clean` (`rm -rf dist server.js`)

### Architecture & Config Invariants
- **Watch Form Factor:** The active circular display is fixed at `412×412px` inside a `448×448px` hardware chassis (`src/components/watch/WatchChassis.tsx`), scaled responsively to fit any viewport via `watchScale` (`WATCH_BASE_W = 504`, `WATCH_BASE_H = 556`) in `src/App.tsx`.
- **Single Sources of Truth:**
  - Design tokens, springs, and shapes: `src/styles/m3Tokens.ts`
  - Domain types, `TILES`, `RULER_THEMES`, `RULER_EMOTIONS_16`, `CONTEXT_TAGS`: `src/types.ts`
  - Local-first state & exports: `src/hooks/useWellbeStore.ts` (`STORAGE_KEY = 'wellbe_pixel_watch_3_2_state'`)
  - Seed data & somatic protocols: `src/data/seedData.ts`
  - Analytics & reflections: `src/utils/coachEngine.ts`
  - Web Audio / Voice / Sanctuary synth: `src/utils/audioHaptics.ts`
- **Server-Side Secrets Only:** `@google/genai` and `GEMINI_API_KEY` / `API_KEY` MUST stay exclusively in `server.ts`. Never expose API keys via `VITE_*` variables or invoke Gemini directly from client code.
- **Do Not Modify Build Guardrails:** Keep the `copy-unbundled-src-assets` Vite plugin and `DISABLE_HMR` handling in `vite.config.ts`, and keep SPA rewrites excluding `/api/` and `/assets/` in `vercel.json`.
- **Local-First Clinical Privacy:** User mood logs, gratitudes, reset sessions, and biometric history stay in browser `localStorage` (debounced 250ms writes + `pagehide`/`beforeunload` flush). Keep all copy explicitly non-diagnostic.

---

## 2. Typography Tokens & Rules

Fonts are loaded in `index.html` and mapped in `src/index.css` via `@theme`:

| Token / Class | Font Stack | Weights | Usage |
| :--- | :--- | :--- | :--- |
| `--font-sans` (`font-sans`) | `"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` | `400, 500, 600, 700, 800` | Default body, watch clock, emotion names, headings, buttons, cards, therapist modal |
| `--font-mono` (`font-mono`) | `"JetBrains Mono", ui-monospace, SFMono-Regular, monospace` | `400, 500, 600` | Live telemetry (BPM, HRV, readiness, battery, sleep, steps), timers, timestamps, `CurvedTimeText`, clinical table numbers |

### Typography Guardrails
- **Do not add extra font families** or third-party font CDNs beyond `Plus Jakarta Sans` and `JetBrains Mono`.
- **Always use `tabular-nums`** (`font-variant-numeric: tabular-nums`) on every live metric, timer, clock, percentage, date/time readout, and table column. Use `MicroRollNumber` (`src/components/watch/WearPrimitives.tsx`) for live-changing watch telemetry.
- **Scale discipline for the `412×412` circular viewport:**
  - Watch Face clock: `106px–120px`, `leading-[0.86]`, `tracking-[-0.05em]`, `font-extrabold` (outlined stroke in AOD).
  - Tile hero metrics (Steps / Sleep): `52px–60px`, `leading-[0.92]`, `font-bold`.
  - Section / tile headings: `12px–18px` bold (`tracking-tight`).
  - Interactive chips, buttons, and list items: `10.5px–13px` medium/semibold (`whitespace-nowrap` on pills/buttons).
  - Curved bezel header (`CurvedTimeText`) & micro-telemetry: `8.5px–11px` mono; keep labels concise so `<textPath>` never overflows the top arc.
- **Circular-safe text layout:** Apply `min-w-0` + `truncate` inside flex rows and keep standard circular safe padding (`px-9`–`px-11`, `pt-[42px]`–`pt-[46px]` below `CurvedTimeText`, `pb-[66px]`–`pb-[76px]` above `EdgeActionButton`) so copy never clips against the round bezel.

---

## 3. Color Tokens & Material 3 Expressive System

Prefer importing from `src/styles/m3Tokens.ts` (`m3Colors`, `m3Shapes`, `m3Springs`) and `src/types.ts` (`RULER_THEMES`) rather than inventing ad-hoc hex values.

### Core M3 Dark OLED Watch Tokens (`m3Colors` in `src/styles/m3Tokens.ts`)

| Token | Hex | Role |
| :--- | :--- | :--- |
| `surface` | `#121514` | Primary circular watch display background |
| `surfaceContainerLow` | `#161A18` | Recessed sub-surfaces |
| `surfaceContainer` | `#181C1B` | Standard cards, list rows, idle chips |
| `surfaceContainerHigh` | `#202523` | Tonal buttons, hover surfaces, skeleton bones |
| `surfaceContainerHighest` | `#262C2A` | Selected segments, gauge tracks |
| `primary` | `#63D4A3` | Signature WELLBE+ mint accent & filled CTAs |
| `onPrimary` | `#0B1A13` | High-contrast dark ink on `primary` fills |
| `primaryContainer` | `#152920` | Selected chip / active toggle container |
| `onPrimaryContainer` | `#A4DCC0` | Mint foreground on `primaryContainer` |
| `secondaryContainer` / `onSecondaryContainer` | `#23303B` / `#B0CCE5` | Blue/calm informational containers |
| `tertiaryContainer` / `onTertiaryContainer` | `#332D1F` / `#F0D57B` | Warm amber/yellow highlight containers |
| `errorContainer` / `onErrorContainer` | `#372622` / `#F0B0A3` | Elevated stress / panic / destructive containers |
| `onSurface` | `#F4F6F5` | Primary high-contrast foreground text |
| `onSurfaceVariant` | `#9CA3A0` | Secondary labels and metadata |
| `outlineVariant` | `#2B312F` | Subtle 1px card & control borders |

### RULER 4-Quadrant Tokens (`RULER_THEMES` in `src/types.ts` & `SELECTED_EMOTION_STYLES` in `RulerGridTile.tsx`)

| Quadrant | Meaning | Accent | Surface | Border | Selected Fill / Dark Ink |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Yellow** | High Energy · Pleasant | `#F0D57B` | `#332D1F` | `#685B3A` | `#EAC463` / `#1A1508` |
| **Green** | Low Energy · Pleasant | `#A4DCC0` | `#1F3028` | `#3F6352` | `#7BD7A8` / `#0C1C14` |
| **Blue** | Low Energy · Unpleasant | `#B0CCE5` | `#23303B` | `#495F74` | `#7FB3E3` / `#0D1924` |
| **Red** | High Energy · Unpleasant | `#F0B0A3` | `#372622` | `#6B4841` | `#EA9586` / `#22100D` |

*(Semantic status accents across overlays/charts also use `#E89B8C` terracotta for alert/panic, `#E8C96D` warm gold for moderate/strain, `#93BBE0` sky blue for sleep/connectivity, and `#8FD8B5` soft mint.)*

### Context-Specific Palettes
- **Studio Showcase Backdrop (`src/App.tsx`, `src/index.css`, `CompanionPanel.tsx`):** Warm neutral charcoal canvas `#272525` (radial gradient `#323030 -> #272525 -> #171616`), docked companion panel `#1B1919/92` with `border-white/10`, foreground `#F5F4F2`, secondary `#A8A4A4`.
- **True OLED Black Surfaces:** Always-On Display (`WatchFaceTile`), `StepCounterTile` (`#000000` canvas, `#4FD8EB` cyan / `#7CE8B9` goal-met mint, `#152528` track), and `SleepTrackerTile` (`#000000` canvas, `#A8C7FA` periwinkle, `#5B7FFF` Deep, `#7C89C9` Light, `#E89B8C` Awake, `#171F33` track).
- **Light / Printable Clinical Sheet (`TherapistSummaryModal.tsx`, `tone="light"` in `ExpressiveControls.tsx`):** `#FFFFFF` sheet, `#0F172A` (`slate-900`) primary text, `#334155`–`#475569` secondary text, `#E2E8F0` borders, `#047857` (`emerald-700`) clinical highlights.

### Shape & Motion Primitives (`m3Shapes`, `m3Springs`)
- Reuse `ExpressiveButton`, `ExpressiveIconButton`, `ExpressiveChip`, `ExpressiveSegmentButton` (`src/components/watch/ExpressiveControls.tsx`) and `WearScrollColumn`, `EdgeActionButton`, `WearChip`, `CurvedTimeText`, `CurvedEdgeArc` (`src/components/watch/WearPrimitives.tsx`).
- Maintain the M3 Expressive **pill (`999px`) → rounded squircle (`10px`–`16px`)** morph on press/selection using `m3Springs.fastSpatial`, layout transitions with `m3Springs.defaultSpatial`, and non-bouncing opacity/color transitions with `m3Springs.defaultEffects`.

---

## 4. Contrast, Accessibility & Wear OS Ergonomics

### Contrast Expectations (WCAG 2.1)
- **Minimum ratios:** Enforce **≥ 4.5:1** for body/control text and **≥ 3:1** for large text (`≥ 18px` or `≥ 14px` bold), icons, borders, and focus indicators. On the dark OLED watch screen, target **≥ 7:1 (AAA)** for primary text and status readouts to preserve wrist glanceability.
  - Verified dark baselines: `onSurface` on `surface`–`surfaceContainerHighest` is **13.1:1–16.9:1**; `onSurfaceVariant` (`#9CA3A0`) on `surface`–`surfaceContainerHigh` is **6.0:1–7.1:1**; all four `RULER_THEMES` accent/surface pairs are **7.8:1–9.5:1**.
- **Never put white text on mint or pastel fills:** Any bright filled CTA or selected pill (`#63D4A3`, `#EAC463`, `#7BD7A8`, `#7FB3E3`, `#EA9586`, `#E8C96D`, `#E89B8C`) MUST use dark ink (`#0B1A13`, `#1A1508`, `#0C1C14`, `#0D1924`, `#22100D`, `#1B170A`, `#1D0F0D`) to keep contrast **≥ 7.9:1**.
- **Light / Print contrast (`TherapistSummaryModal`):** Keep printed and modal text dark (`slate-900` `#0F172A` / `slate-700` `#334155`) on `#FFFFFF`. When styling green filled buttons or green text on light backgrounds, prefer `emerald-700` (`#047857`, ~5.5:1) or `#0F172A` over lighter greens (`#059669` is only 3.77:1 against white). Preserve `@media print` `.no-print` and `.print-only-sheet` rules in `src/index.css`.
- **Never rely on color alone:** Pair quadrant/state colors with explicit text labels, distinct Lucide icons, or shape state changes (e.g., pill → squircle + checkmark).

### Semantics, Keyboard & Screen Readers
- **Interactive elements:** Use native `<button type="button">` and form inputs—never clickable `<div>`/`<span>` elements.
- **Visible keyboard focus:** Preserve clear focus-visible styling on all controls (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/60`).
- **Required ARIA attributes:**
  - Icon-only buttons MUST have an `aria-label` (required by `ExpressiveIconButton`'s `ariaLabel` prop).
  - Toggle buttons, chips, and segmented controls MUST expose `aria-pressed`.
  - Loading indicators MUST use `role="status"` + descriptive `aria-label` (`ExpressiveMorphLoader`).
  - Non-text visual charts/meters (e.g., sleep stage bar, distribution rings) MUST provide `role="img"` and an `aria-label` summarizing the values.
  - Modals/dialogs MUST use `role="dialog"`, `aria-modal="true"`, `aria-label`, and support `Escape` dismissal.
  - Purely decorative elements (ambient halos, sparks, droplets, waveform bars, separator dots `·`, layout spacers, scroll fade vignettes) MUST carry `aria-hidden="true"`.
- **Keyboard shortcuts (`src/App.tsx`):** Preserve `ArrowLeft`/`ArrowRight` (tile switch), `ArrowUp`/`ArrowDown` (crown / notifications / quick settings), `Shift+ArrowUp/Down` (reset duration / trends range), `Escape` (close modal / back gesture), and `Space` (2 o'clock side button -> Emotions). Never intercept keys when focus is inside an `INPUT` or `TEXTAREA`.

### Touch Targets, Gestures & Reduced Motion
- **Touch targets:** Keep primary watch actions generous (`min-h-[42px]`–`44px` for `EdgeActionButton`/`WearChip`, `44px–50px` bottom-arc complications, `80px`/`94px` circular RULER targets). Avoid tiny hit targets near the curved glass edge.
- **Swipe-conflict opt-out:** Any slider, text input, or interactive strip inside `WatchChassis` whose drag should not trigger tile swiping MUST include `data-no-swipe` (or be an `input`/`textarea`/`select`).
- **Reduced motion:**
  - Keep `<MotionConfig reducedMotion="user">` at the app root (`src/App.tsx`).
  - Gate spring/looping Framer Motion animations with `useReducedMotion()` (`motion/react`) in custom components.
  - Add every new CSS keyframe utility class in `src/index.css` to the `@media (prefers-reduced-motion: reduce)` block.
- **GPU-only animation & scroll performance:** Animate `transform`, `opacity`, and `clip-path` only; batch DOM geometry reads before style writes (as in `WearScrollColumn.applyPolarFalloff`) to prevent layout thrashing.

---

## 5. Iframe, Embed & External-Link Rules

### Iframes & Third-Party Embeds
- **No third-party `<iframe>` embeds:** Do NOT add `<iframe>` elements for audio players (YouTube, Spotify, SoundCloud), external charts, third-party forms, or external widgets. All audio (`Soothing Sanctuary` Web Audio synthesizer, breath cues, chimes in `src/utils/audioHaptics.ts`) and visualizations (SVG arcs, rings, curves) MUST remain 100% self-contained in-app.
- **Keep `metadata.json` permissions minimal:** Do not expand `requestFramePermissions` (currently `[]`) without explicit user approval.
- **Iframe-safe host embedding:** WELLBE+ Watch may be rendered inside an `<iframe>` (e.g., Google AI Studio preview or portfolio embed). Therefore:
  - Never access `window.top` or `window.parent` DOM properties, and never use blocking `window.alert()`, `confirm()`, or `prompt()`.
  - Wrap `localStorage`, `AudioContext`, `speechSynthesis`, and `setPointerCapture`/`releasePointerCapture` in defensive `try/catch` guards so sandboxed iframes degrade gracefully.
  - Preserve responsive `100dvh` + `watchScale` fitting and `overflow-x-clip` so the watch never clips or triggers horizontal scrollbars inside compact iframe viewports.
  - Do not add restrictive framing headers (such as `X-Frame-Options: DENY` or `frame-ancestors 'none'`) unless explicitly requested.

### External Links & Network Boundaries
- **No external links inside the watch screen:** Never place outbound `<a href="http...">` links inside the `412×412` circular watch display, overlays, or notifications. The smartwatch UI must remain completely self-contained without spawning external browser tabs during grounding or check-ins.
- **External links outside the watch (Studio / Modal / Docs only, when explicitly requested):**
  - MUST use `https://` URLs only (never `http://`, `javascript:`, or untrusted `data:` navigation).
  - MUST include `target="_blank"` and `rel="noopener noreferrer"` (prevents reverse-tabnabbing and prevents hijacking a host preview iframe).
  - MUST clearly communicate external navigation via visible cue or `aria-label` and meet contrast + focus-ring standards.
- **Approved external/network touchpoints only:**
  1. Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`) in `index.html`.
  2. Same-origin `POST /api/tts/panic-anchor` (`server.ts` -> Gemini TTS), which MUST gracefully fall back to browser `speechSynthesis` when offline or unconfigured.
  3. `@vercel/analytics` in `src/main.tsx`.
  - Do NOT add external media URLs, third-party audio streams, unapproved CDNs/trackers, or direct client-side calls to external APIs.
- **Local file exports:** Keep `.json`, `.csv`, and `.md` exports 100% client-side via `Blob` + `URL.createObjectURL` + immediate `URL.revokeObjectURL` (`triggerFileDownload` in `src/hooks/useWellbeStore.ts`).

---

## 6. Audio, Haptics & Task-Scoping Workflow

### Audio & Haptics Hygiene
- Call `primeVoiceAudio()` inside user gesture handlers before playing speech/audio; respect `settings.audioEnabled` and `settings.hapticsEnabled`; call `stopSpeech()` and `stopSanctuaryAudio()` on tile switches, back navigation, and component unmount.

### Narrow Task Scoping & Per-Pass Review
- **One concrete pass at a time:** Scope each pass to a single concrete feature, audit, or bug fix (e.g., responsive layout check, contrast/a11y fix, or render-performance cleanup). Avoid bundling unrelated refactors or drive-by edits into the same pass.
- **Review diff & build output after every pass:**
  1. Inspect the diff (`git diff --stat` and targeted `git diff`) to confirm changes stay tightly scoped and obey all guardrails in this file.
  2. Run `npm run lint` (`tsc --noEmit`) and verify zero TypeScript errors.
  3. Run `npm run build` (`vite build`) and verify a clean production bundle (noting any bundle size changes or warnings).
  4. Confirm new or modified UI uses `m3Tokens` / `RULER_THEMES`, passes WCAG contrast (including dark ink on bright fills), supports keyboard focus and `prefers-reduced-motion`, and introduces no third-party iframes or watch-surface external links.
