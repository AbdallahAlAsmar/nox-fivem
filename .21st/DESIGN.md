# NOXES for FiveM — Desktop design context

This is a native Rust/Iced desktop application. Use this file as the design context when editing the Rust UI; React, shadcn, and browser-only components from the 21st catalog do not fit this renderer.

## Direction

- Follow the owner-supplied NOXES dashboard reference: compact branded header, persistent left navigation, a large central terrain workspace, and a narrow contextual systems rail.
- Keep it an operational FiveM desktop tool. Show local folder facts from the scan and label agent-backed features as offline until they are connected.
- Use the NOXES Studio palette: Deep Ink `#111315`, Carbon `#202326`, Vermilion `#E83708`, Chalk `#F4F1E9`, and Graphite Line `#414548`.
- Use Inter for interface text and Barlow Condensed Bold for display headings. The supplied Studio logo and brand-element artwork are embedded from local assets.
- Use the brand's contour, target, glitch, brush, and dot motifs as small framing details. Keep dense text on plain surfaces.
- Prefer crisp dividers and compact controls; avoid oversized cards, generic gradients, fake analytics, and large unrelated campaign illustrations.

## Motion and accessibility

- Animate the terrain-orbit marker at a slow, steady pace and show scan progress while reading local files.
- Follow the Windows client-area animation preference. With animation disabled, keep the interface static.
- Preserve readable text, visible selection state, labeled navigation, and controls with comfortable hit areas.

## Current screen map

- Left: Servers, Resources, selected-server settings, agent tools, server output, and account navigation.
- Center: current page; the Servers page uses a generated abstract terrain field as brand artwork, not as live server metrics.
- Right: current local workspace/selected-server facts and the primary folder action.
