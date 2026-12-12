# Rust desktop migration map

## Goal

Replace the Tauri + React desktop renderer with a native Iced desktop application. Keep the existing Tauri app runnable as the reference until the Rust app reaches feature parity.

## Decisions

See [DECISIONS.md](DECISIONS.md). The accepted direction is Iced, all current workflows, Windows first, and preservation of current configuration and backend contracts.

## Units

| Unit | State | Scope | Evidence / next step |
|---|---|---|---|
| `desktop-shell` | implemented; rendered review pending | `apps/rust-desktop/`; native window, Studio identity, first-run dashboard, full existing route list, route state | `cargo fmt`, `cargo check --offline`, and `cargo build --offline` pass. CUA did not expose the native window, so pixel/focus review remains unverified. |
| `auth-session` | open, blocked on research | Clerk sign-in, persisted session, backend token contract | Determine a Windows system-browser flow that keeps the current orchestrator contract. Never embed a Clerk secret key. |
| `server-management` | partial local slice | list, add, select, remove, inspect, configure servers | Rust preview can register/remove local folders, inspect `server.cfg` and resource directories, and persist the workspace list. Existing Tauri config, agent connect/auth, server configuration workflows, and parity remain open. |
| `agent-chat` | open | agent lifecycle, WebSocket events, chat, console, nested server settings | Move Tauri event delivery to an app-owned channel. |
| `resource-player-tools` | open | resource scan/finder and player controls | Preserve current filesystem and orchestrator behavior. |
| `changes-git` | open | diff review, apply/discard, checkpoints, Git history/rollback | Keep file scoping and confirmation semantics. |
| `account-settings-billing` | open | account, billing, settings, onboarding | Preserve Clerk/backend contract and persisted configuration. |
| `desktop-packaging` | open | Windows packaging first; cross-platform follow-on | Keep original bundle available until cutover is approved. |

## Analyzer notes

`rust-anything analyze apps/tauri-agent --whole-app --json` found 5,443 LOC, 25 source files, 19 UI files, 12 units, 7 ready, 1 caution, 4 keep, and 1 parse-error unit. It chose `src/api.ts` as `start_here`, but classified this desktop package as a server because it matches a `createServer` call. Its default `keep` recommendation for UI is intentionally overridden by the user's request to replace the UI with Rust.

Rust Anything's app record/front-door/replay/lift workflow does not record native desktop interactions. Use its analysis and applicable unit gates for portable behavior; track UI behavior with desktop-specific interaction checks. Do not claim that `app lift` proves desktop parity.

## Open items

- Establish a safe Windows sign-in flow for Clerk without changing the existing backend token contract.
- Confirm the native dialog and app-data path in a visible interaction review; implement browser opening and event-channel adapters while extracting existing Rust logic from Tauri.
- Define the desktop interaction replay/checklist before feature cutover.
- Visually inspect the redesigned shell and verify route clicks in a Windows UI capture surface; CUA did not expose the running native window in its window list.

## Out of scope for the first unit

- Replacing the existing Tauri app or deleting its source.
- Implementing feature behavior, Clerk sign-in, or backend calls in Iced. The server dashboard currently presents the source app's real empty-state copy; it does not yet connect to server data.
- Changing backend routes, WebSocket messages, or persisted configuration formats.
