# Iced UI framework research

## Sources

- [Iced 0.14 release](https://github.com/iced-rs/iced/releases/tag/0.14.0)
- [Iced 0.14 source and Cargo features](https://github.com/iced-rs/iced/blob/0.14.0/Cargo.toml)
- [Iced SVG handle API](https://docs.iced.rs/iced/widget/svg/struct.Handle.html)

## Findings

- Pin the new app to Iced 0.14.0, the current stable release found during this migration.
- Iced uses an Elm-style state, message, update, and view model and supports async tasks. The `application(new, update, view)` builder configures title, theme, window size, and resizability.
- The `svg` Cargo feature enables the SVG widget. `advanced` exposes the memory-backed SVG handle API; the first shell can embed the existing NOXES symbol rather than depend on a runtime working directory.
- Iced's release notes include Windows-specific resize fixes; the first build must be checked on Windows before feature work is considered complete.
- Iced is accepted by the user despite its experimental status. Assess accessibility and custom window chrome before product cutover.

## Semantic traps

- Iced 0.14 removed or changed some APIs from older examples; do not copy pre-0.14 code without checking current docs.
- A frameless window needs working drag, minimize, and close controls. Use native decorations for the first shell until custom chrome is deliberately implemented.
