# Closeout prompt

Copy this into a fresh session to continue.

---

You are continuing work on `Ding-Ding-Projects/merlin-router-sandbox`, a public repository at
`C:\Users\cntow\Documents\GitHub\merlin-router-sandbox`.

## What it is

A disposable Asuswrt-Merlin router. Settings, field sizes, page inventory and menu come from the
firmware source at tag `3006.102.9`, commit `b1d6f916a50b`. A person can break it, watch the
household react, and put it back. It never touches a real router.

## Current state (main at the closeout pre-dew)

- Engine: NVRAM store, condition evaluator, three model profiles, derived model, simulated
  household with stale leases, staged edits with preview, snapshots, undo, factory reset, eight
  failure scenarios, three export formats and archive import.
- Interface: a live topology stage, dock rail, floating command bar, 14 views, search with a
  bounded regex builder (replacement preview, saved patterns, code export), three languages,
  writing styles, personal wording files, motion editor, density, accent, bulk device actions,
  inline explanations, a three step tour and per-view error boundaries.
- Checks: 49 passing in CI.
- Container: builds, starts, passes its health check and publishes to
  `ghcr.io/ding-ding-projects/merlin-router-sandbox` on every push to main.
- Documentation: live at https://ding-ding-projects.github.io/merlin-router-sandbox/ with 13
  articles, 6 wiki pages, a search index and a 73 page phone PDF; the repository homepage points
  there.
- Release `v0.1.0` is a normal release with the docs bundle, the PDF, the Squirrel installer, the
  unsigned fallback and both checksum files.
- Windows: `build.bat`, `build-installer.bat`, a build companion and a deploy companion, all run
  and captured.

## What is not done

1. **The appliance image (Super Hing Teet Hui).** The build downloads and verifies Debian, then
   libguestfs fails with `passt exited with status 1` on the runner. Three attempts with different
   settings. Next move: a Linux host where libguestfs networking works, or a `debootstrap` rootfs
   with no libguestfs.
2. **The arm64 Raspberry Pi image.** Not started; needs a Pi bootloader and a board to boot-test.
3. **The Minecraft server creator and manager.** Required by the shared feature contract, not
   started. See `FEATURES.md`.
4. **dockview split panes and saved layouts.** The tab shelf is hand written.
5. **Full RegexBuddy parity.** The missing parts are listed in `FEATURES.md`.
6. **The 360 px layout** has rules but no capture on any view.
7. **`host.bat` and `deploy/host.mjs`** have never run against a live Docker engine, so no LAN
   address has been recorded from a real host.
8. **The GitHub wiki** is not created; its pages live in the deployed site and are staged in
   `docs/wiki/pending/`.
9. **Squirrel update delivery** is not implemented; `updater/README.md` states what is missing.

## Rules that must keep holding

- The sandbox never contacts a real router and never opens a router port.
- Every default comes from the extracted pack; every derived value says it is derived.
- A change is staged and previewed with its diagnostics before it is applied.
- Exported shell scripts keep their warning and skip the keys the firmware writes itself.
- Repository prose is ordinary professional English, no em dashes.
- Entrance animations are transform only; a background tab must not leave a surface half drawn.

## First actions

1. Run `node --test tests/*.test.mjs` and confirm 49 pass.
2. Read `HANDOFF.md` for the trap list, then pick item 1 or 3 above.
3. Keep dewing to `main` after each coherent unit and keep `FEATURES.md`, `ROADMAP.md` and
   `HANDOFF.md` in step with what actually ran.
