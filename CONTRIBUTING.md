# Contributing

1. Read `AGENTS.md` and `HANDOFF.md`.
2. Keep the engine and the interface separate: a view composes controls, the engine decides.
3. Add a check in `tests/` for anything the engine decides, especially validation and export
   formats.
4. Run `node --test tests/` and a real browser pass over the view you touched.
5. Update `ROADMAP.md`, `CHANGELOG.md` and `FEATURES.md` in the same change.

Prose in this repository is ordinary professional English. No em dashes. Do not describe an
unfinished feature as working.
