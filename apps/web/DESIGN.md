---
name: NOXES Web
description: Worlds in Motion — machined dark workbench for FiveM server builders and AI prompt authors.
colors:
  signal-vermilion: "#E83708"
  signal-vermilion-deep: "#d43106"
  obsidian-void: "#0B0C0E"
  deep-ink: "#111315"
  basalt-surface: "#121417"
  carbon-inset: "#181A1D"
  carbon-elevated: "#202326"
  carbon-hover: "#282C30"
  hairline-slate: "#23262B"
  graphite-line: "#414548"
  ash-strong: "#68665F"
  warm-chalk: "#F4F1E9"
  soft-chalk: "#EAE6DC"
  muted-stone: "#9E988E"
  paper-ash: "#B6B0A4"
  crimson-alert: "#dc2626"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 4.5vw, 3.5rem)"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 3vw, 2.25rem)"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "normal"
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "normal"
  mono:
    fontFamily: "JetBrains Mono, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "normal"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "64px"
components:
  button-primary:
    backgroundColor: "{colors.signal-vermilion}"
    textColor: "{colors.obsidian-void}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "10px 18px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.signal-vermilion-deep}"
  button-secondary:
    backgroundColor: "{colors.carbon-elevated}"
    textColor: "{colors.warm-chalk}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "10px 18px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.carbon-hover}"
  card-surface:
    backgroundColor: "{colors.basalt-surface}"
    textColor: "{colors.warm-chalk}"
    rounded: "{rounded.lg}"
    padding: "24px"
  input-field:
    backgroundColor: "{colors.carbon-inset}"
    textColor: "{colors.warm-chalk}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "8px 14px"
    height: "44px"
  chip-selector:
    backgroundColor: "{colors.basalt-surface}"
    textColor: "{colors.muted-stone}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
  chip-selector-active:
    backgroundColor: "{colors.signal-vermilion}"
    textColor: "{colors.warm-chalk}"
---

# Design System: NOXES Web

## Overview

**Creative North Star: "The Precision Foundry"**

NOXES Web is built like a calm, machined dark workbench where every code diff, Git checkpoint, and structured prompt is inspectable before it takes effect. Rather than theatrical marketing gradients or floating glass panels, the interface relies on crisp obsidian surfaces, disciplined 1px structural borders, and unmistakable Signal Vermilion actions.

The aesthetic mood is **calm, machined, deliberate, and transparent**. Every screen—whether the public landing narrative, the Prompt Studio workspace, or the FiveM server console—keeps attention on real user artifacts: diffs, Lua manifests, prompts, and telemetry. We explicitly reject glassmorphism, glowing neon accents, pill-button clutter, eyebrow tags above headings, hover bounce/scale transforms, and decorative gradients.

**Key Characteristics:**
- Deep obsidian and ink surfaces separated by 1px hairline borders rather than heavy drop shadows.
- A single high-conviction Signal Vermilion accent reserved strictly for primary actions, active selections, and diff additions.
- Restrained, purposeful typography pairing `Inter` across all UI copy with `JetBrains Mono` strictly for code, file paths, and diffs.
- Tactile, zero-bounce controls (`150ms–200ms ease`) with high-contrast keyboard focus indicators and `prefers-reduced-motion` compliance.

## Colors

The palette pairs near-black foundry foundations with warm neutral chalks and a single vermilion signal color.

### Primary
- **Signal Vermilion** (`colors.signal-vermilion`): Primary brand signal used for primary action buttons, active mode/target borders, diff additions, and keyboard focus rings.
- **Signal Vermilion Deep** (`colors.signal-vermilion-deep`): Hover and pressed fill state for primary vermilion buttons.

### Neutral
- **Obsidian Void** (`colors.obsidian-void`): Root canvas for the landing page, Prompt Studio, and embedded code/diff wells.
- **Deep Ink** (`colors.deep-ink`): Primary canvas for the FiveM dashboard and internal application routes.
- **Basalt Surface** (`colors.basalt-surface`): Raised card, modal, and interactive preview container surface on Obsidian Void.
- **Carbon Inset** (`colors.carbon-inset`): Default field background for text inputs, Prompt Studio sidebar, and nested dashboard wells.
- **Carbon Elevated** (`colors.carbon-elevated`): Dashboard cards, secondary buttons, and Prompt Studio user message bubbles.
- **Carbon Hover** (`colors.carbon-hover`): Subtle surface lift on hover for secondary buttons and interactive rows.
- **Hairline Slate** (`colors.hairline-slate`): Default 1px divider and card border on Obsidian Void surfaces.
- **Graphite Line** (`colors.graphite-line`): Default 1px divider and input border across Deep Ink dashboard surfaces.
- **Ash Strong** (`colors.ash-strong`): High-contrast hover border and muted helper/placeholder metadata.
- **Warm Chalk** (`colors.warm-chalk`): Primary headings, body text on dark surfaces, and active tab/button labels.
- **Soft Chalk** (`colors.soft-chalk`): Long-form reading text inside Prompt Studio outputs to reduce eye fatigue.
- **Muted Stone** (`colors.muted-stone`): Secondary descriptions, inactive navigation links, and unselected chip labels.
- **Paper Ash** (`colors.paper-ash`): Secondary supporting copy and sidebar labels inside the FiveM dashboard.
- **Crimson Alert** (`colors.crimson-alert`): Explicit destructive action fill (separate from Signal Vermilion so brand accents are never confused with data deletion).

### Named Rules
**The One Signal Rule.** Signal Vermilion is reserved for primary calls to action, active selection boundaries, focus rings, and diff additions—never as a decorative section fill or background glow.

**The Obsidian Hierarchy Rule.** Depth is created by stepping cleanly between Obsidian Void, Basalt Surface, and Carbon Inset/Elevated separated by 1px borders—never with gray slabs or colored glows.

## Typography

**Display Font:** `Inter` (fallback: `system-ui, sans-serif`), paired with `Barlow Condensed` only where explicitly retained in legacy brand display classes.
**Body Font:** `Inter` (fallback: `Segoe UI, system-ui, sans-serif`).
**Label/Mono Font:** `JetBrains Mono` (fallback: `monospace`).

**Character:** Crisp, neutral, and engineering-first. Using `Inter` across both headings and controls keeps the interface consistent and readable at every density, while `JetBrains Mono` signals literal code, file paths, and line diffs.

### Hierarchy
- **Display** (Semi Bold `600`, `clamp(2.25rem, 4.5vw, 3.5rem)`, line-height `1.08`, tracking `-0.03em`): Landing hero headline (`Worlds in motion.`).
- **Headline** (Semi Bold `600`, `clamp(1.75rem, 3vw, 2.25rem)`, line-height `1.15`, tracking `-0.02em`): Major landing section titles (`One studio. Many worlds.`, `You stay at the controls.`).
- **Title** (Semi Bold `600`, `1.125rem`, line-height `1.3`, tracking `-0.01em`): Card titles, modal headers, and dashboard sub-panels.
- **Body** (Regular `400`, `0.9375rem`, line-height `1.6`): Main copy, prompt output prose, and descriptions (constrained to `680px` max reading width in Prompt Studio).
- **Label** (Medium `500`, `0.75rem`, line-height `1.3`): Navigation items, button text, selector chips, and compact metadata.
- **Mono** (Regular `400`, `0.75rem`, line-height `1.6`): File paths (`resources/shop/config.lua`), diff lines, telemetry timestamps, and badge statuses.

### Named Rules
**The Clean Hierarchy Rule.** Lead sections directly with an `h1` or `h2` and supporting sentence—never place uppercase `<small>` eyebrow tags above headings.

**The Literal Mono Rule.** Reserve monospace strictly for file paths, code diffs, counts, and timestamps; keep UI prose and buttons in `Inter`.

## Layout

- **Landing & Public Pages:** Centered `max-w-7xl` (`1280px`) container with `24px` mobile (`px-6`) and `40px` desktop (`px-10`) horizontal padding, `64px–96px` (`py-16 md:py-24`) section rhythm, and predictable 2-column / 4-column CSS grids.
- **Prompt Studio (`/prompt`):** Full-viewport `100dvh` workspace with a fixed `252px` collapsible history sidebar (`border-r`) and a centered `680px` reading/composer column.
- **FiveM Dashboard (`/dashboard/*`):** Fixed `72px` collapsed (`240px` expanded on hover) left navigation rail with solid `1px` right border and responsive mobile drawer.
- **Spacing Scale:** Built on a `4px` / `8px` grid (`4px`, `8px`, `16px`, `24px`, `32px`, `64px`).

## Elevation & Depth

NOXES Web is **flat and hairline-layered by default**. Surfaces sit on the same optical plane and communicate containment through 1px borders (`Hairline Slate` or `Graphite Line`) and dark tonal steps. Shadows are omitted from standard cards and buttons, appearing only as restrained structural separation (`0 2px 8px rgba(0, 0, 0, 0.3)`–`0 2px 8px rgba(0, 0, 0, 0.35)`) on interactive hero preview frames and floating feedback popovers.

### Shadow Vocabulary
- **Preview & Popover Elevation** (`box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35)`): Applied sparingly to interactive preview panels and the floating feedback popover.

### Named Rules
**The Flat-By-Default Rule.** Standard cards, sidebars, and buttons carry zero drop shadow and zero backdrop blur; borders and surface contrast define every boundary.

## Shapes

The form language is architectural and square-edged, with tightly bounded corner radii (`4px` to `12px`) and zero pill-shaped UI buttons.

- **Tight UI Controls (`4px` radius):** Dashboard cards, buttons, standard inputs, and navigation icons.
- **Studio Controls & Code Wells (`6px` radius):** Landing action buttons, mode/target-AI selector chips, feedback trigger, and inline diff/code blocks.
- **Major Containers (`8px` radius):** Landing product preview frames, workflow review boards, and the feedback popover card.
- **Prompt Composer (`12px` radius):** The multi-line `Message Lyra` composer shell.

## Components

Controls feel **tactile and restrained**: crisp `1px` borders, solid fills, immediate `150ms ease` color/border transitions, and visible `2px` focus rings without bounce or scale gimmicks.

### Buttons
- **Shape:** Subtle square corners (`6px` radius on landing/Prompt Studio buttons; `4px` radius in dashboard primitives).
- **Primary:** Solid Signal Vermilion fill (`colors.signal-vermilion`) with Obsidian Void dark text (`colors.obsidian-void`), `600` weight, `40px–44px` minimum height, `10px 18px` padding.
- **Hover / Focus:** Transitions fill to Signal Vermilion Deep (`colors.signal-vermilion-deep`) over `150ms ease`; keyboard focus shows a `2px` Signal Vermilion outline with `2px` offset.
- **Secondary / Ghost:** Carbon Elevated (`colors.carbon-elevated`) or Basalt (`colors.basalt-surface`) fill with `1px` border (`colors.graphite-line` or `colors.hairline-slate`) and Warm Chalk text; transitions border/background subtly on hover.

### Chips
- **Style:** Compact rectangular selectors (`6px` radius, `4px 10px` padding, `12px` medium text) with `1px` Hairline Slate border on Basalt Surface.
- **State:** Active selection switches border to Signal Vermilion and applies a subtle `15%` vermilion tint with Warm Chalk text; never use `rounded-full` pill shapes or sliding indicator gimmicks.

### Cards / Containers
- **Corner Style:** `4px` in dashboard primitives; `8px` on landing showcase cards.
- **Background:** Basalt Surface (`colors.basalt-surface`) on Obsidian Void, or Carbon Elevated (`colors.carbon-elevated`) on Deep Ink.
- **Shadow Strategy:** Flat (`none`) at rest; subtle `1px` border shift on hover (`#343942` / `colors.ash-strong`).
- **Border:** `1px solid` Hairline Slate or Graphite Line.
- **Internal Padding:** `24px` (`p-6`) standard, `32px` (`p-8`) on flagship feature cards.

### Inputs / Fields
- **Style:** `1px solid` Graphite Line border over Carbon Inset background (`colors.carbon-inset`), `4px` radius (`44px` height) for standard inputs or `12px` radius for the multi-line Prompt Studio composer.
- **Focus:** `1px–2px` border and ring shift to Signal Vermilion (or Paper Ash outline on the Prompt Studio composer shell) with persistent visible labels above fields.
- **Error / Disabled:** `50%` opacity and `not-allowed` cursor when disabled; inline error text positioned immediately below or adjacent to the field.

### Navigation
- **Top Landing Bar:** Fixed `64px` solid Obsidian Void bar with `1px` Hairline Slate bottom border, `14px` medium links (`Muted Stone` -> `Warm Chalk` on hover), `4px` square brand icon, and mobile menu toggle.
- **Dashboard Rail:** Fixed `72px` solid `#181A1D` sidebar (`240px` expanded) with `1px` right border (`colors.graphite-line`) and solid vermilion active link accent.

### Signature Component: Diff & Checkpoint Review Frame
Used in both the landing workflow preview and NOXES for FiveM's change review screen: a two-pane container (`184px` file tree rail + main diff canvas) displaying numbered Lua/config lines inside an Obsidian Void code well, where deletions appear in muted strike-through and staged additions appear in Signal Vermilion (`12%` vermilion tint) above an explicit **Approve & apply** action footer.

## Do's and Don'ts

### Do:
- **Do** keep every background solid within the Obsidian Void / Deep Ink / Basalt / Carbon dark hierarchy with `1px` borders defining containers.
- **Do** restrict Signal Vermilion (`#E83708`) strictly to primary actions, active selections, focus outlines, and code additions (<= 10% of any viewport).
- **Do** use `6px` (`rounded-[6px]`) or `4px` (`rounded-sm`) corners on buttons, chips, and cards, and `150ms–200ms ease` color/border transitions.
- **Do** provide visible `2px` focus-visible rings, accessible labels on every input/icon button, and `>= 40px–44px` hit targets on primary controls.

### Don't:
- **Don't** add frosted glassmorphism (`backdrop-blur`), ambient radial glow blobs, gradient button fills, or dramatic `24px+` drop shadows.
- **Don't** place uppercase eyebrow `<small>` labels above section headings (`h1`/`h2`) or fake pulsing status dots on static labels.
- **Don't** use `rounded-full` pill buttons for controls, hover scale/translate bounce animations, or unapproved neon colors (purple, cyan, lime).
- **Don't** switch landing or dashboard screens to light mode defaults or invent unverified metrics, testimonials, or product claims.
