# Port rules

- Preserve the existing `config.json` schema, config migration behavior, orchestrator routes, and WebSocket messages.
- Never move or embed Clerk secret keys in a distributed desktop binary.
- Keep Tauri available as the reference until feature parity is demonstrated and the user approves cutover.
- Treat a difference reported by Rust Anything as a port bug unless the user explicitly approves a behavior change.
- Keep desktop UI behavior evidence separate from Rust Anything's CLI/server/library app replay; the latter does not exercise native desktop interactions.
