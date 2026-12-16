# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two equal primary audiences served by NOXES on the web:

1. **FiveM server owners and developers** managing live or staging FiveM resources, configs, Lua scripts, player moderation, and server deployments via **NOXES for FiveM** (`/dashboard/*`).
2. **AI builders and creators** turning rough ideas into structured, model-ready prompts and project specifications via **Prompt Studio · Lyra** (`/prompt`, `/ai-studio`).

Secondary audience: **NOXES studio admins** monitoring website journeys, Prompt Studio funnel conversion, and user feedback (`/dashboard/admin/analytics`, `/dashboard/admin/projects`).

## Product Purpose

NOXES builds creator-first software for people who shape digital worlds:

- **NOXES for FiveM** connects to a builder's server through the companion agent and orchestrator so developers can inspect resources, propose scoped code edits, review diffs line-by-line, and apply changes safely behind Git checkpoints.
- **Prompt Studio (Lyra)** improves daily prompts ("AI for AI") by structuring role, context, constraints, and output format for a chosen target AI (`ChatGPT`, `Claude`, `Antigravity`, `Lovable`, `Cursor`), offering `Basic`, `Detailed`, and `Grill me` interview modes, and exporting supporting Markdown documentation for signed-in users.

Success means builders ship accurate changes without breaking live servers or getting vague AI outputs, while retaining full inspection and approval control.

## Positioning

**Human-in-the-loop authorship over opaque AI automation.**

- In **NOXES for FiveM**, AI never silently mutates server files: every change is staged as a reviewable diff with a Git checkpoint recorded before disk write.
- In **Prompt Studio**, **Grill me** mode actively interviews the user through unresolved design-tree decisions (with recommended defaults) rather than guessing silently from a vague one-liner.

## Operating Context

- **Web App (`apps/web`):** Next.js 14 App Router deployed on Vercel (`noxes.dev`), using Clerk authentication, PostgreSQL via Prisma (`@fivem-ai/db`), and first-party pageview/funnel/feedback tracking.
- **Backend Orchestrator (`apps/orchestrator`):** Fastify + WebSocket service hosted on VPS (`89.168.96.147:3001`), proxied by Next.js (`/api/orchestrator/*` and `/api/prompt/*`), connecting to desktop/CLI FiveM agents and OmniRoute model endpoints.
- **Guest vs. Signed-in Prompt Studio:** Guests receive 5 free turns per day (persisted locally in browser `localStorage`, no ZIP/file export); signed-in users receive saved searchable conversation history and downloadable `.md` ZIP packages.
- **Desktop Companion (`apps/tauri-agent` / `apps/agent`):** Paired via code/token from `/dashboard/servers/[serverId]/connect` to scan local FiveM server directories and execute approved patches/rollbacks.

## Capabilities and Constraints

- **Live routes:** `/` (landing), `/prompt` (Prompt Studio), `/ai-studio`, `/projects`, `/sign-in`, `/sign-up`, `/dashboard` (servers, resources, changes, players, audit, billing, docs, settings, onboarding), `/dashboard/admin/projects`, `/dashboard/admin/analytics`.
- **Input & timeout limits:** Prompt Studio inputs are capped at `12,000` characters (`MAX_MESSAGE`) with a `55s` Vercel proxy timeout and `52s` orchestrator generation budget.
- **Strict honesty rule:** Show only launched or verified products and capabilities. Never invent testimonials, customer logos, user counts, benchmarks, or unshipped features.
- **Undecided / future scope:** Additional "NOXES for [audience]" products remain reserved until built and confirmed by the owner.

## Brand Commitments

- **Naming:** Parent studio is **NOXES**; the FiveM product is **NOXES for FiveM**; the prompt tool is **Prompt Studio** (agent name **Lyra**). Avoid "Noxes AI" as the parent brand name.
- **Voice & approved lines:** Confident, direct, creator-respecting ("Worlds in Motion.", "Complexity moves. Clarity is authored.", "Built for creators. Not consumers.", "Shape systems. Tell stories. Move worlds.").
- **Assets & guidelines:** Brand reference guidelines live in `../Noxes-Studio/NOXES-AI-Design-Guidelines.md`, with raster/SVG brand assets in `apps/web/public/brand/` (never redraw or distort the approved NOXES wordmark/icon).
- **Theme commitment:** The web app uses a dark theme by owner requirement.

## Evidence on Hand

- Brand icon and approved Worlds in Motion raster artwork in `apps/web/public/brand/` (`13_Desktop_App_Icon.png`, `noxes-wordmark-vermilion.png`, etc.) and master brand exports in `../Noxes-Studio/NOXES-Brand-Exports/`.
- Live interactive Prompt Studio (`/prompt`) and FiveM server workspace (`/dashboard`) implementations.
- Real first-party analytics and user feedback stored in PostgreSQL (`analytics_events`, `user_feedback`).
- **Absences:** No external customer testimonials, press quotes, or third-party case studies exist; do not fabricate any.

## Product Principles

1. **Human control at every boundary:** Propose diffs and prompt structures visibly; require explicit user approval before modifying server files or locking in assumptions.
2. **Reversibility by default:** Record Git checkpoints before applying FiveM changes and allow one-click rollbacks or prompt refinements.
3. **Interrogate ambiguity before generating:** Surface missing context (`Grill me` rounds with recommended defaults) instead of padding outputs with generic guesswork.
4. **Honest capability scope:** Represent only live features, real project data, and actual product workflows.

## Accessibility & Inclusion

- Target **WCAG AA** contrast (`4.5:1` normal text, `3:1` large text and essential UI graphics), full keyboard navigation with visible focus indicators, descriptive labels on all inputs and icon buttons, comfortable touch targets (`>= 44px` on primary controls), and `prefers-reduced-motion` support.
