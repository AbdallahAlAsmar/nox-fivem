# Migration decisions

## ADR-001: Native desktop application shape
Status: accepted (2026-12-10)

Context: The user wants the Tauri desktop app recreated as a Rust desktop application. The existing Tauri backend already contains substantial Rust command logic, while its renderer is React/TypeScript.

Decision: Build a native Iced application in `apps/rust-desktop`. Keep Tauri available as the behavior reference while the replacement is developed.

Consequences: Reuse and extract existing Rust logic where possible. Replace Tauri window, plugin, and event APIs with native desktop adapters. Iced 0.14 is accepted despite its experimental status.

## ADR-002: Feature scope and compatibility
Status: accepted (2026-12-10)

Context: The desktop app includes server management, agent chat, resource/player tools, change review and Git, settings, account, and billing workflows.

Decision: Preserve all current user-facing workflows, configuration data, backend routes, and WebSocket message contracts. Investigate system-browser Clerk authentication and preserve the backend token contract.

Consequences: Auth and billing stay in scope. Clerk desktop auth is a tracked blocker until the browser flow is shown to supply a token accepted by the existing orchestrator. No Clerk secret key may be embedded in the desktop binary.

## ADR-003: Platform order
Status: accepted (2026-12-10)

Context: The current Tauri bundle targets all platforms; the migration is being developed on Windows.

Decision: Deliver the first native build for Windows and keep the structure portable so macOS and Linux can follow.

Consequences: Platform-specific adapters must stay isolated. The Tauri app remains available until the replacement reaches parity and cutover is approved.

## ADR-004: First unit and end state
Status: accepted (2026-12-10)

Context: Rust Anything's whole-app workflow requires a first unit and end state before porting. The user approved a reviewable first slice.

Decision: The first unit is `desktop-shell`: native Iced window, NOXES branding, main navigation, route state, and placeholder content for the active routes. Its end state is `replace` the existing renderer after parity.

Consequences: The first unit runs beside Tauri. It does not implement feature screens or perform cutover.

## ADR-005: Behavior evidence
Status: accepted (2026-12-10)

Context: The Rust Anything CLI analyzer does not recognize this desktop app correctly and its whole-app recorder does not record native UI interactions.

Decision: Use Rust Anything analysis and `record`/`diff`/`gate` where the unit boundary is supported. Use desktop-specific interactions for native UI parity and report the limits of the evidence.

Consequences: A passing Rust Anything app lift is not a completion criterion for this desktop migration. Never describe the UI as behavior-verified until its desktop interaction checks pass.
