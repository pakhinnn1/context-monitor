---
name: Context Monitor
description: Operate-mode visual design system for the Antigravity Desktop single-column context window inspector.
colors:
  bg-light: "#ffffff"
  bg-dark: "#141416"
  surface-light: "#f4f4f6"
  surface-dark: "#1d1d21"
  surface-hover-light: "#ebebf0"
  surface-hover-dark: "#26262c"
  text-light: "#18181b"
  text-dark: "#f4f4f5"
  muted-light: "#4a4a54"
  muted-dark: "#b4b4bd"
  subtle-light: "#585862"
  subtle-dark: "#9494a0"
  border-light: "rgba(24, 24, 27, 0.14)"
  border-dark: "rgba(244, 244, 245, 0.14)"
  control-border-light: "rgba(24, 24, 27, 0.48)"
  control-border-dark: "rgba(244, 244, 245, 0.38)"
  track-light: "#e4e4e7"
  track-dark: "#2b2b30"
  free-swatch-light: "#d4d4d8"
  free-swatch-dark: "#2c2c31"
  tooltip-bg-light: "#18181b"
  tooltip-bg-dark: "#232329"
  tooltip-text-light: "#fafafa"
  tooltip-text-dark: "#f4f4f5"
  active-light: "#047857"
  active-dark: "#34d399"
  warn-light: "#92400e"
  warn-dark: "#fbbf24"
  warn-bg-light: "rgba(180, 83, 9, 0.1)"
  warn-bg-dark: "rgba(251, 191, 36, 0.14)"
  danger-light: "#b91c1c"
  danger-dark: "#fca5a5"
  danger-bg-light: "rgba(185, 28, 28, 0.08)"
  danger-bg-dark: "rgba(248, 113, 113, 0.12)"
  danger-border-light: "rgba(185, 28, 28, 0.35)"
  danger-border-dark: "rgba(248, 113, 113, 0.35)"
  skeleton-light: "#e8e8ec"
  skeleton-dark: "#25252b"
  cell-empty-light: "#ebedf0"
  cell-empty-dark: "#23242a"
  seg-blue-light: "#2563eb"
  seg-blue-dark: "#3b82f6"
  seg-orange-light: "#c2410c"
  seg-orange-dark: "#ea580c"
  seg-green-light: "#047857"
  seg-green-dark: "#10b981"
  seg-amber-light: "#b45309"
  seg-amber-dark: "#f59e0b"
  seg-violet-light: "#7c3aed"
  seg-violet-dark: "#8b5cf6"
  seg-slate-light: "#64748b"
  seg-slate-dark: "#9ca3af"
  seg-muted-light: "#52525b"
  seg-muted-dark: "#8e8e98"
typography:
  hero:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 600
    letterSpacing: "-0.015em"
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
  sm:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
  xs:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.4
rounded:
  cell: "2.5px"
  badge: "4px"
  item: "5px"
  control: "6px"
  popover: "7px"
  card: "8px"
  pill: "999px"
spacing:
  grid-gap: "3px"
  row-gap: "6px"
  header-gap: "8px"
  card-pad: "10px 11px"
  inspector-pad: "14px 16px 24px"
components:
  button-pill:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.text-light}"
    typography: "{typography.sm}"
    rounded: "{rounded.control}"
    padding: "0 9px"
    height: "28px"
  button-icon:
    backgroundColor: "transparent"
    textColor: "{colors.muted-light}"
    rounded: "{rounded.control}"
    size: "28px"
  select-trigger:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.text-light}"
    typography: "{typography.sm}"
    rounded: "{rounded.control}"
    padding: "3px 8px"
    height: "28px"
  badge-warn:
    backgroundColor: "{colors.warn-bg-light}"
    textColor: "{colors.warn-light}"
    typography: "{typography.xs}"
    rounded: "{rounded.badge}"
    padding: "0 5px"
    height: "16px"
  card-grid:
    backgroundColor: "{colors.surface-light}"
    rounded: "{rounded.card}"
    padding: "{spacing.card-pad}"
---

# Design System: Context Monitor

## Overview

**Creative North Star: "The Telemetry Instrument"**

Context Monitor operates in **Operate** mode inside Antigravity Desktop's compact single-column `aux_pane` (`context-monitor_context-monitor`, tool `open_context_monitor`, resource `ui://context-monitor/app.html`). Its visual language is built for mid-session developer triage: open the side panel, read remaining headroom and bloat drivers in under five seconds, and decide whether to continue, compact, or start a fresh conversation.

Every surface favors calm neutral density, exact tabular alignment, and strict visual honesty over decorative ornament. Interactive telemetry plots and breakdown rows cross-highlight on hover, click, or keyboard traversal while keeping exact transcript counters clearly separated from local estimates.

**Key Characteristics & Product Principles (from `PRODUCT.md`):**

- **Separate fact from estimate:** Exact transcript counters (active prompt tokens, cache split, output tokens, checkpoints) and local estimates (category splits, tool attribution, MCP/rule/artifact footprints) stay visually and verbally distinct at all times.
- **Design for five-second triage:** Hero capacity percentage, 100-square capacity grid, and category rows sit above progressive-disclosure drawers.
- **Stay local and non-invasive:** Read local Antigravity state offline with zero external network requests, mutate no host configuration, and store user preferences only in plugin-private storage.
- **Honor the side-panel envelope and bundle cap:** Every control fits cleanly inside a narrow single-column `aux_pane` and the compiled single-file UI (`dist/app.html`) remains strictly under 1 MiB.
- **Make dense telemetry accessible:** Full keyboard navigation, ARIA live-region announcements, forced-colors support, and WCAG-compliant light/dark contrast are non-negotiable.

## Colors

Context Monitor uses a dual-theme neutral palette paired with high-contrast semantic and chart segment tokens. Light and dark pairs live on `:root` (`--cm-*-light` / `--cm-*-dark` and `--seg-*-light` / `--seg-*-dark`) and resolve dynamically so the panel adapts seamlessly to both standalone OS preferences and host-injected MCP App themes.

### Host Variable Fallback Order & Theme Resolution

Every CSS color assignment checks Antigravity host style variables first and falls back to Context Monitor's own `--cm-*` tokens:

- **Backgrounds:** `var(--color-background-primary, var(--cm-bg))`, `var(--color-background-secondary, var(--cm-surface))`, `var(--color-background-tertiary, var(--cm-track))`
- **Text:** `var(--color-text-primary, var(--cm-text))`, `var(--color-text-secondary, var(--cm-muted))`, `var(--color-text-tertiary, var(--cm-subtle))`
- **Structural vs. Interactive Borders:** `var(--color-border-primary, var(--cm-border))` for cards, dividers, popups, and tooltips; `var(--color-border-primary, var(--cm-control-border))` for interactive control outlines
- **Semantic Status:** `var(--color-text-success, var(--cm-active))` and `var(--color-border-success, var(--cm-active))`; `var(--color-text-warning, var(--cm-warn))` and `var(--color-background-warning, var(--cm-warn-bg))`; `var(--color-text-danger, var(--cm-danger))`, `var(--color-background-danger, var(--cm-danger-bg))`, and `var(--color-border-danger, var(--cm-danger-border))`
- **Focus Ring:** `var(--color-ring-primary, CanvasText)`

Theme resolution follows a four-layer cascade:

1. `:root` initializes `color-scheme: light dark` and defaults active tokens to light values.
2. `@media (prefers-color-scheme: dark)` switches active tokens to dark values when the host has not forced a theme.
3. `@supports (color: light-dark(white, black))` binds dynamic `light-dark()` pairs across `--cm-*` and `--seg-*`.
4. `:root[data-theme="light"]` and `:root[data-theme="dark"]` (synchronized by `syncDocumentTheme` via `applyDocumentTheme`, `data-theme`, `style.colorScheme`, and `.dark`) lock the explicit host theme.

`@theme inline` exposes only the four Tailwind v4 base bindings used by `@layer base`: `--color-background`, `--color-foreground`, `--color-border`, and `--color-ring`.

### Neutral & Structural Tokens (`--cm-*`)

| Token                  | Light                      | Dark                        | Role                                                              |
| ---------------------- | -------------------------- | --------------------------- | ----------------------------------------------------------------- |
| `--cm-bg`              | `#ffffff`                  | `#141416`                   | Page background and popup surface                                 |
| `--cm-surface`         | `#f4f4f6`                  | `#1d1d21`                   | Card containers, pill buttons, select triggers                    |
| `--cm-surface-hover`   | `#ebebf0`                  | `#26262c`                   | Highlighted `.cm-select-item[data-highlighted]` surface           |
| `--cm-text`            | `#18181b`                  | `#f4f4f5`                   | Primary telemetry values, headings, active labels                 |
| `--cm-muted`           | `#4a4a54`                  | `#b4b4bd`                   | Secondary labels, inactive drawer triggers, fraction text         |
| `--cm-subtle`          | `#585862`                  | `#9494a0`                   | Tertiary metadata, axis ticks, counts, legends                    |
| `--cm-border`          | `rgba(24, 24, 27, 0.14)`   | `rgba(244, 244, 245, 0.14)` | Hairline structural borders on cards, popups, tooltips            |
| `--cm-control-border`  | `rgba(24, 24, 27, 0.48)`   | `rgba(244, 244, 245, 0.38)` | Interactive control outlines (`>= 3:1` vs background and surface) |
| `--cm-track`           | `#e4e4e7`                  | `#2b2b30`                   | Top-tool progress bar track                                       |
| `--cm-free-swatch`     | `#d4d4d8`                  | `#2c2c31`                   | Free-space category swatch in breakdown list                      |
| `--cm-cell-empty`      | `#ebedf0`                  | `#23242a`                   | Unused cells in the 20x5 capacity grid                            |
| `--cm-cell-outline`    | `rgba(27, 31, 35, 0.08)`   | `rgba(255, 255, 255, 0.07)` | Inset cell border inside `.commit-grid`                           |
| `--cm-row-hover`       | `rgba(24, 24, 27, 0.045)`  | `rgba(244, 244, 245, 0.06)` | Cross-highlighted `.row.is-highlighted` background                |
| `--cm-selection-bg`    | `rgba(59, 130, 246, 0.18)` | `rgba(96, 165, 250, 0.26)`  | Text selection highlight                                          |
| `--cm-tooltip-bg`      | `#18181b`                  | `#232329`                   | Inverted tooltip popover background                               |
| `--cm-tooltip-text`    | `#fafafa`                  | `#f4f4f5`                   | Tooltip body copy                                                 |
| `--cm-skeleton`        | `#e8e8ec`                  | `#25252b`                   | Static boot and inline skeleton blocks                            |
| `--cm-scrollbar-thumb` | `#6e6e78`                  | `#7c7c88`                   | Thin scrollbar thumb (`--cm-scrollbar-track: transparent`)        |

### Semantic Status Tokens

- **Active / Attached (`--cm-active`):** `#047857` (light) / `#34d399` (dark). Applied to `.pill-btn.is-attached`, `.icon-btn.refreshed`, `.badge-accent`, and active MCP group headers (`.drawer-subhead-active`).
- **Warning (`--cm-warn`, `--cm-warn-bg`):** `#92400e` on `rgba(180, 83, 9, 0.1)` (light) and `#fbbf24` on `rgba(251, 191, 36, 0.14)` (dark). `--cm-warn-light` (`#92400e`) ensures `.badge-warn` achieves WCAG AA (`>= 4.5:1`) over `--cm-warn-bg-light` on both `#ffffff` and `#f4f4f6`. Also styles the `>= 75%` axis tick (`.commit-grid-tick.col-75.is-warn`) and trajectory threshold label (`.traj-threshold-lbl`).
- **Danger (`--cm-danger`, `--cm-danger-bg`, `--cm-danger-border`):** `#b91c1c` / `rgba(185, 28, 28, 0.08)` / `rgba(185, 28, 28, 0.35)` (light) and `#fca5a5` / `rgba(248, 113, 113, 0.12)` / `rgba(248, 113, 113, 0.35)` (dark). Used exclusively on `.error-banner` (`Alert`).

### Theme-Aware Chart Segment Tokens (`--seg-*`)

Every `--seg-*` token ships as a light/dark pair verified to exceed WCAG 2.1 AA `3:1` non-text contrast against both `--cm-bg` and `--cm-surface` in its theme:

| Token          | Light     | Dark      | Telemetry Role                                               |
| -------------- | --------- | --------- | ------------------------------------------------------------ |
| `--seg-blue`   | `#2563eb` | `#3b82f6` | System / base prompt segment and trajectory active line      |
| `--seg-orange` | `#c2410c` | `#ea580c` | Tool calls / top-tool progress bars                          |
| `--seg-green`  | `#047857` | `#10b981` | Prompt cache area (`0.16` fill opacity) and cache dots       |
| `--seg-amber`  | `#b45309` | `#f59e0b` | Warning threshold dashed line and compaction peak diamonds   |
| `--seg-violet` | `#7c3aed` | `#8b5cf6` | Compaction checkpoint vertical markers and peak/base strokes |
| `--seg-slate`  | `#64748b` | `#9ca3af` | Secondary context segment                                    |
| `--seg-muted`  | `#52525b` | `#8e8e98` | Secondary estimated/cache swatch indicators                  |

### Named Rules

**The Interactive Outline Rule.** Structural cards and dividers use `--cm-border`, while every interactive control (`.pill-btn`, `.icon-btn` excluding `.icon-btn-quiet`, `.cm-select-trigger`, `.toggle-chip`, `.open-file-btn`) uses `var(--color-border-primary, var(--cm-control-border))` so clickable boundaries clear `3:1` contrast in both themes.

**The Forced-Colors Preservation Rule.** Under `@media (forced-colors: active)`, containers, buttons, triggers, popups, and banners receive `1px solid CanvasText` borders, `.traj-crosshair` switches to `CanvasText`, and data marks (`.commit-cell`, `.swatch`, `.tool-bar-fill`, `.traj-active-dot`, `.traj-cache-dot`, `.traj-cp-peak`, `.traj-cp-base`) preserve categorical color via `forced-color-adjust: none` with `CanvasText` outlines on `.commit-cell.cell-free` and `.swatch`.

## Typography

**Font Stack:** `var(--font-sans, var(--cm-font-sans))` where `--cm-font-sans` is `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`.
**Character:** System-native grotesque tuned for dense numeric tables and narrow container truncation. All scale tokens use `rem` so user browser font-size preferences scale the entire inspector proportionally.

### Scale & Hierarchy

| Token          | Size (`rem`) | Role & Treatment                                                                                                                                                                                                                     |
| -------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--text-hero`  | `1.375rem`   | `.usage-percent` headline (`600`, `line-height: 1.2`, `letter-spacing: -0.025em`, `tabular-nums`)                                                                                                                                    |
| `--text-title` | `0.9375rem`  | `h1.title` ("Context", `600`, `letter-spacing: -0.015em`)                                                                                                                                                                            |
| `--text-base`  | `0.8125rem`  | Document body (`line-height: 1.45`), `.header-thread-title` (`500`), `.usage-fraction`, `.row`, `.drawer-summary`, `.empty-state`                                                                                                    |
| `--text-sm`    | `0.75rem`    | `.pill-btn` (`500`), `.cm-select-trigger`, `.cm-select-item`, `.thread-meta`, `.tip-popover`, `.drawer-subhead` (`600`), `.sub-row`, `.tool-row-top`, `.traj-readout`, `.kv-grid`, `.error-banner`                                   |
| `--text-xs`    | `0.6875rem`  | `.badge` (`500`), `.ws-source`, `.toggle-chip`, `.commit-grid-axis`, `.commit-grid-footer`, `.ws-active-note`, `.traj-y-axis`, `.traj-x-axis`, `.traj-threshold-lbl`, `.traj-legend`, `.traj-caption`, `.traj-empty`, `.traj-single` |

### Heading Hierarchy

1. `h1.title` ("Context") in `.header-top` (present in loading, live, and fatal error states).
2. `h2.drawer-heading` wrapping `<CollapsibleTrigger>` inside each drawer section.
3. `h3.drawer-subhead` for MCP active/cached server groups inside the MCP drawer.

### Named Rules

**The Tabular Numerals Rule.** Every numeric readout, percentage, token count, capacity fraction, axis tick, select option, and timestamp must declare `font-variant-numeric: tabular-nums` so numbers align vertically and never shift horizontally during 15-second polling or turn scrubbing.

## Layout

Context Monitor renders inside `.shell-host` > `.shell` > `section.inspector` (`container-type: inline-size; container-name: cm-inspector; min-width: 0`) > `.inspector-inner`.

- **Default Envelope:** `.inspector-inner` centers content with `max-width: 560px` and `padding: 14px 16px 24px`.
- **Scrollbar Stability:** `:root` sets `scrollbar-gutter: stable`, `scrollbar-width: thin`, and `scrollbar-color: var(--cm-scrollbar-thumb) var(--cm-scrollbar-track)`, with an `8px` `-webkit-scrollbar` fallback when `scrollbar-color` is unsupported.
- **Conditional Attach Controls:** `.attach-controls` renders only when `canAttachModelContext && current?.hasUsageData` is true, and `.attach-controls:empty` sets `display: none` so narrow toolbars never waste horizontal space.

### Responsive Breakpoints

#### Container Queries (`@container cm-inspector`)

| Condition          | Layout Adaptation                                                                                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `max-width: 340px` | `.header-toolbar` wraps cleanly (`flex-wrap: wrap`) so `.ws-picker` keeps usable width; `.ws-source` clamps to `max-width: 56px` with ellipsis truncation.                                   |
| `max-width: 439px` | `.cm-select-trigger-ws` and `.skel-ws` compact from `170px` (`flex: 0 1 170px`) to `136px` (`flex: 0 1 136px`).                                                                              |
| `min-width: 440px` | `.traj-readout` reduces reserved height from 3 lines (`calc(1.4em * 3)`) to 2 lines (`calc(1.4em * 2)`); `.skel-traj-caption` reduces from 2 lines to 1 line.                                |
| `min-width: 520px` | `.traj-plot` increases height from `116px` to `156px` for easier turn scrubbing.                                                                                                             |
| `min-width: 680px` | `.inspector-inner` widens to `max-width: 720px`; `.detail-pair` switches from 1 column to 2 columns (`grid-template-columns: repeat(2, minmax(0, 1fr))`, `gap: 10px`, `align-items: start`). |

#### Pointer & Touch Media Queries

- `@media (pointer: coarse)`: enforces `min-height: 44px` on `.icon-btn`, `.pill-btn`, `.open-file-btn`, `.tip-trigger`, `.drawer-summary`, `.cm-select-trigger`, `.cm-select-item`, `.toggle-chip`, and matching skeleton elements (`.skel-icon`, `.skel-ws`, `.skel-attach`, `.skel-select`, `.skel-toggle`, `.skel-drawer`), plus `min-width: 44px` on `.icon-btn`, `.open-file-btn`, `.tip-trigger`, and `.skel-icon`.
- `@media (hover: hover) and (pointer: fine)`: gates all hover surface/color changes and fine-pointer grid/row hover highlighting so touch devices never trigger sticky hover states.

## Elevation & Depth

Context Monitor uses **flat tonal layering** at rest: the page canvas (`--cm-bg`), recessed secondary surfaces (`--cm-surface`), and `1px` `--cm-border` hairlines establish hierarchy without drop shadows. Elevation is reserved strictly for floating overlays and active telemetry scrub states.

- **Overlay Shadows:** Floating Base UI portals apply light/dark theme-aware shadow tokens: `--cm-shadow-popup` (`0 8px 24px rgba(0, 0, 0, 0.14)` light / `0 8px 24px rgba(0, 0, 0, 0.45)` dark) on `.cm-select-popup`, and `--cm-shadow-tooltip` (`0 6px 20px rgba(0, 0, 0, 0.18)` light / `0 6px 20px rgba(0, 0, 0, 0.48)` dark) on `.tip-popover`.
- **Active Scrub Halo:** `.traj-active-dot[data-active="true"]` adds a `0 0 0 3px` halo computed dynamically via `color-mix(in srgb, var(--seg-blue) 22%, transparent)`.
- **Focus Ring:** `:where(button, select, input, summary, a, [tabindex]):focus-visible` and `.traj-plot:focus-visible` render `outline: 2px solid var(--color-ring)` (`var(--color-ring-primary, CanvasText)`), offset `2px` (`3px` on `.traj-plot`).

### Motion & Reduced-Motion Rules

- **Timing Curves:** `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for micro-interactions, press scale, and tooltip entry; `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)` for drawer choreography.
- **Transitions & Animations:** Interactive controls transition in `100ms–140ms`; `.tip-popover` scales from `0.96` in `120ms` (`0ms` under `[data-instant]`); `.drawer-chevron` rotates `180ms` only under `@media (prefers-reduced-motion: no-preference)`; `.icon-btn.spinning svg` rotates via `@keyframes cm-spin` (`650ms linear infinite`).
- **Press Feedback:** Active buttons/triggers scale to `0.97` (`.icon-btn`, `.pill-btn`, `.open-file-btn`, `.tip-trigger`) or `0.98` (`.cm-select-trigger`, `.toggle-chip`).
- **`@media (prefers-reduced-motion: reduce)`:** Disables all transform scales and rotations (`transform: none` on active/highlighted grid cells, scrub dots, and button presses), stops `.icon-btn.spinning svg` (`animation: none`, using `opacity: 0.6` on `.icon-btn.spinning` as the loading cue), and restricts transitions to `100ms ease` on `opacity`, `background-color`, and `color` only.

## Shapes

Border radii scale proportionally with container size to maintain crisp instrument geometry:

| Radius  | CSS Targets                                                                                                                                           |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2.5px` | `.commit-cell` (20x5 grid squares) and `.swatch` (`11x11px` category keys)                                                                            |
| `4px`   | `.ws-source`, `.badge`, `.commit-grid`, `.skel-grid-fill`, `.traj-plot`                                                                               |
| `5px`   | `.cm-select-item`, `.row`, `.drawer-summary`, `.open-file-btn`, `.skel`                                                                               |
| `6px`   | `.pill-btn`, `.icon-btn`, `.cm-select-trigger`, `.toggle-chip`, `.drawer`, `.error-banner`, matching skeleton controls                                |
| `7px`   | `.cm-select-popup`, `.tip-popover`                                                                                                                    |
| `8px`   | `.commit-grid-card`                                                                                                                                   |
| `999px` | `.tool-bar-track`, `.tool-bar-fill`, `-webkit-scrollbar-thumb`, circular chart dots (`.traj-cp-base`, `.traj-cache-dot`, `.traj-active-dot` at `50%`) |

## Components

### UI Primitives (`src/ui/components/ui/`)

- **`Button` (`button.tsx`):** Wraps `@base-ui/react/button` with CVA `buttonVariants` (`default` -> `.pill-btn`, `quiet` -> `.pill-btn.pill-btn-quiet`, `icon` -> `.icon-btn`, `icon-quiet` -> `.icon-btn.icon-btn-quiet`, `open-file` -> `.open-file-btn`), defaulting to `type="button"`.
- **`Select` (`select.tsx`):** Wraps `@base-ui/react/select` (`Select`, `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectGroup`, `SelectItem`), rendering `ChevronDown` (`.cm-select-icon`), portal popup (`sideOffset={4}`), and `Check` indicator (`.cm-select-check`).
- **`Tooltip` (`tooltip.tsx`):** Wraps `@base-ui/react/tooltip` (`TooltipProvider` with `delay={200}`, `closeDelay={100}`) plus `TooltipToggleContext` so clicking `.tip-trigger` toggles the tooltip for touch and keyboard users; `TooltipContent` portals with `side="bottom"`, `align="start"`, `sideOffset={6}`, `collisionPadding={8}`, `role="tooltip"`.
- **`Collapsible` (`collapsible.tsx`):** Wraps `@base-ui/react/collapsible` (`Collapsible` -> `.drawer`, `CollapsibleTrigger` -> `.drawer-summary`, `CollapsibleContent` -> `.drawer-panel`).
- **`Badge` (`badge.tsx`):** CVA `badgeVariants` (`default`, `muted`, `accent`, `warn`) on `.badge` `<span>`.
- **`Alert` (`alert.tsx`):** CVA `alertVariants` (`destructive` -> `.error-banner`, `role="alert"`) and `AlertDescription`.
- **`Skeleton` (`skeleton.tsx`):** Renders `<span aria-hidden="true" className="skel ...">` for layout-matched placeholders.

### Signature Telemetry Components

- **`ContextGrid` & `UsageSummary` (`ContextGrid.tsx`, `UsageSummary.tsx`):** 20x5 (`100`-cell) proportional capacity matrix (`role="group"`, `tabIndex={0}`, `aria-describedby="context-grid-desc"`) paired with `aria-live="polite"` / `aria-atomic="true"` on `.commit-grid-status`. Supports arrow-key, `Home`/`End`, and `Escape` category cycling synchronized with `MetricRow` items; rows without tooltips render a semantic `<button type="button" className="tip-trigger row-label-btn">` so every segment is keyboard- and touch-reachable.
- **`TrajectoryChart` (`TrajectoryChart.tsx`):** Inline SVG turn-by-turn chart plotting active tokens (`--seg-blue`), cached read area (`--seg-green`), optional warning threshold (`--seg-amber`), and compaction checkpoints (`--seg-violet` + `--seg-amber` peak). `#traj-scrubber` supports pointer drag and keyboard scrubbing (`ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `PageUp`, `PageDown`, `Home`, `End`, `Escape`).
- **`InspectorDrawers` (`InspectorDrawers.tsx`) & `WorkspacePicker` (`WorkspacePicker.tsx`):** Six collapsible sections (`trajectory`, `top-tools`, `artifacts`, `mcp`, `rules`, `exact`) with `h2.drawer-heading` triggers, `detail-pair` responsive card pairing for `top-tools` and `artifacts`, and `h3.drawer-subhead` MCP server groups.

### Boot-Skeleton Parity Contract (`src/ui/index.html` <-> `src/ui/components/SkeletonShell.tsx`)

To guarantee zero Cumulative Layout Shift between initial HTML paint and React mount:

1. `src/ui/index.html` embeds the static skeleton directly inside `<main class="shell-host" id="app" aria-busy="true">`, with `#status-live` (`role="status"`, `aria-live="polite"`, `aria-atomic="true"`) outside `#app`.
2. `SkeletonShell.tsx` mirrors the exact class tree and slot dimensions of `index.html`: `.shell > section.inspector > .inspector-inner > header.header` (`h1.title` "Context" + `.skel-title`, two `.skel-icon` placeholders, `.header-toolbar.header-actions` with `.skel-ws` and `.skel-attach`), followed by `.skeleton-panel` containing `.thread-bar` (`.skel-select`, `.skel-toggle`, `.skel-meta`), `.usage-block` (`.skel-hero`, `.skel-fraction`, `.commit-grid-card` with `.skel-grid-axis-tick`, `.skel-grid-matrix` with 5 `.skel-grid-spacer` + `.skel-grid-fill`, `.skel-grid-status`), 6 primary `.skel-row` entries (`""`, `skel-w-md`, `skel-w-sm`, `skel-w-lg`, `skel-w-md`, `skel-w-sm`), 3 `.rows-secondary` `.skel-row` entries (`skel-w-md`, `skel-w-lg`, `skel-w-lg`), and `.drawers` (1 `.drawer.drawer-card`, `.detail-pair` with 2 `.drawer.drawer-card`, and 3 `.drawer` rows).
3. `App.tsx` removes `aria-busy` from `#app` only once `snapshot`, `lastError`, or `connectError` resolves. Fatal pre-snapshot errors render inside `.shell > section.inspector > .inspector-inner` preserving `h1.title` ("Context"), `<Alert>`, and `.fatal-error-actions` (`#retry-btn`).
4. Any change to skeleton slot geometry, row count, or container breakpoints in `styles.css`, `index.html`, or `SkeletonShell.tsx` must update all three together.

## Do's and Don'ts

### Do:

- **Do** use `var(--color-*, var(--cm-*))` fallbacks on every host-overridable token and `var(--color-border-primary, var(--cm-control-border))` on interactive control outlines.
- **Do** apply `font-variant-numeric: tabular-nums` on every token readout, count, percentage, axis label, and timestamp.
- **Do** guard manual refresh triggers (`#refresh-btn` and the `'r'`/`'R'` shortcut) with `isSnapshotRefreshing` and disable App-level re-renders during chart scrubbing.
- **Do** use `clsx` via `cn()` without importing `tailwind-merge`, keeping `dist/app.html` lean and strictly under 1 MiB.
- **Do** verify zero host paths, zero personal emails, and zero fabricated metrics via `npm run check:privacy`.

### Don't:

- **Don't** blur exact transcript metrics with local estimates (`~bytes/4`), and never fabricate benchmarks, customer claims, or telemetry figures.
- **Don't** hardcode `px` font sizes or raw hex/rgba shadows where `--text-*` (`rem`), `--seg-*`, or `--cm-shadow-*` tokens exist.
- **Don't** reserve dead width on `.attach-controls` when `updateModelContext` or usage data is unavailable.
- **Don't** commit host home directory paths, personal emails, sibling account handles, build artifacts (`dist/`, `node_modules/`, `release/`), or host config mutations.
