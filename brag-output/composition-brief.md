# Hyperframes Composition Brief: NOXES

## Objective
Create a short launch-style brag video for NOXES.

## Output
- Composition directory: `brag-output/composition/`
- Rendered video: `brag-output/brag.mp4`
- Format: landscape — 1920x1080
- Duration: 22.5 seconds

## Source Material
- Project root: `C:\Users\2026\Desktop\Noxes\Noxes-app`
- Primary files read: `apps/web/app/page.tsx`, `apps/web/components/landing/Hero.tsx`, `apps/web/components/landing/Features.tsx`, `apps/web/components/landing/GetStarted.tsx`, `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, `apps/web/PRODUCT.md`, `package.json`, `apps/web/public/brand/noxes-symbol.svg`, `apps/web/public/brand/noxes-wordmark.svg`
- Product name: NOXES
- Tagline / strongest claim: Worlds in motion. Clarity is authored. Files wait for approval before disk write.
- Key UI or visual moment to recreate: the hero product card — Prompt Studio structured output, then the FiveM diff on `resources/shop/config.lua` with checkpoint `a8f3c12` and "Ready to review".
- Copy that must appear verbatim:
  - Worlds in motion.
  - Clarity is authored.
  - Build a clean SaaS onboarding checklist for new users
  - Senior Product Designer & UX Writer
  - One primary action per step
  - Clear empty-state and completion copy
  - resources/shop/config.lua
  - Checkpoint a8f3c12
  - local discount = 0
  - local discount = Config.WeekendMultiplier and 0.2 or 0
  - -- verified against fxmanifest.lua
  - Files wait for your approval before disk write.
  - Ready to review
  - Nothing ships until you approve it.

## Creative Direction
- Tone preset: polished
- Creative direction: quiet premium product film, dark foundry, one ember accent
- Interpretation: four scenes, long holds, mixed case, soft content fades on a continuous charcoal ground
- Angle: authorship, not automation. Show the product working, then stop before anything is applied.
- Hook: "Worlds in motion." with the vermilion signal mark
- Outro / punchline: NOXES wordmark and "Nothing ships until you approve it."
- Avoid:
  - Generic SaaS language
  - Abstract filler visuals, waveforms, equalizers, floating orbs
  - Invented testimonials, logos, user counts, or unshipped products
  - Internal hostnames, IPs, emails, or real customer data
  - Redrawing the signal mark; use `noxes-symbol.svg`

LOOK: 2026 dark software foundry. Ground #0B0C0E solid, plus one local radial glow of #E83708 at about 18% opacity behind the hook only. Cards #121417, 1px #23262B, radius 8px. Ink #F4F1E9. Display Barlow Condensed 700, hero line about 92px. Body Inter 400/500. Code JetBrains Mono 400 at 22px. Accent #E83708 only on the mark, the plus-lines, the checkpoint, and the review chip. BANNED: full-frame linear gradients, purple, glass blur panels, three equal feature columns, pulsing type, Inter used as a display face.

## Visual Identity
- Background: #0B0C0E
- Text: #F4F1E9
- Accent: #E83708
- Display font: Barlow Condensed (ship a woff2; not a bundled family)
- Body font: Inter
- Visual references from the project: landing charcoal field, hero preview card, diff rows with struck line and ember-tinted additions, signal mark

## Storyboard
Use the storyboard in `brag-output/brag-plan.md` as the creative contract.

Scene summary:
1. Hook — 5.2s — signal mark, "Worlds in motion.", "Clarity is authored."
2. Prompt Studio — 7.0s — rough input, then three structured lines that stay
3. FiveM diff — 6.6s — config.lua diff, checkpoint, approval line, "Ready to review"
4. Outro — 3.7s — NOXES wordmark and the approval line

Absolute starts: 0, 5.2, 12.2, 18.8. Total 22.5s. Scenes do not overlap; the ground is continuous so content fades read as dissolves.

## Audio
- Audio role: cinematic support
- Audio arc: bed in immediately, stays under, fades across the outro
- Music: `happy-beats-business-moves-vol-11-by-ende-dot-app.mp3`
- Music treatment: volume about 0.32, fade-in 0.5s, fade-out 1.6s
- Music cue guidance: bundled preset for vol 11. Lock hook at 1.60s, Prompt Studio card at 5.80s, diff panel at 12.65s. Sequential text on every other beat. Ignore cues that shorten a reading hold.
- Audio-reactive treatment: subtle; vermilion glow and card presence may take a little bass energy at entrance. No waveform.
- Audio-coupled moments:
  - Hook headline — soft impact
  - Prompt card — soft place
  - Structured rows and diff rows — quiet clicks, one sound each, with the motion
  - Review chip — one dry confirm
  - Wordmark — one soft land
- SFX selection guidance: low HF risk. Prefer `impact/impactSoft_medium_000.ogg` for the two lands, `interface/click_003.ogg` and `interface/click_005.ogg` for rows and the chip.
- SFX analysis guidance: `C:\Users\2026\.agents\skills\brag\assets\sfx\sfx-analysis.md`
- Exact SFX choice: those files, sparse, no overlaps
- Audio files: copy music and the chosen SFX into `brag-output/composition/assets/`

## Hyperframes Instructions
This is a /brag run. Skip storyline proposals, SPEC.md, usage telemetry, history, feedback, and REVIEW.md. `check` is the gate, then render locally to `brag-output/brag.mp4`. No voiceover. No captions. No remote publish.

Credit in the delivery note, not on screen: Music: Sascha Ende, ende.app (CC BY 4.0).
