# Handoff

Written 2026-11-30.

## What this is

A disposable Asuswrt-Merlin router. The settings model, the field sizes, the page inventory and
the menu come from the firmware source at tag `3006.102.9`, commit `b1d6f916a50b`. A person can
break it, watch what happens, and put it back.

## Current state

Working and checked here:

- Engine, derived model, simulated household, staged edits, snapshots, scenarios, exports.
- Owner sign-in and the full interface.
- Search with the regex builder, three languages, wording files, sounds, motion editor, density,
  accent.
- `node deploy/setup.mjs` writes a real `.env` and prints the address it will use.

Verified in the hui:

- The container image builds, starts, answers its health check and publishes to
  `ghcr.io/ding-ding-projects/merlin-router-sandbox` (image workflow, run 46358019688).
- The documentation site is live at https://ding-ding-projects.github.io/merlin-router-sandbox/ and
  the repository homepage points at it.

- `v0.1.0` is published as a normal release with the docs bundle, the 363 KB PDF, the Squirrel
  installer, the unsigned fallback and both checksum files.
- The Windows build entrypoints run to exit 0, the checks pass at 49, and the two desktop
  companions were captured and driven off screen.

Written but not verified here:

- `host.bat` and `deploy/host.mjs`: no Docker daemon was running on the build machine, so the local
  launcher and the LAN address it prints are unproven.

## The appliance blocker

Three workflows attempted it. The base image downloads and verifies, then libguestfs stops:

```
virt-customize: error: libguestfs error: passt exited with status 1
```

Tried: the docker bridge for the guest network, an explicit hypervisor, and installing the `passt`
package. The user network helper still exits. The next move is a Linux host where libguestfs
networking works, or a hand-built rootfs with `debootstrap` and no libguestfs at all.
- `appliance/` and its workflow. No appliance image has been produced.
- `desktop/`, `build.bat`, `build-installer.bat`. Built in a separate lane; see that lane's
  report in `desktop/README.md` and `updater/README.md`.

## First things to do next

1. Start Docker, run `docker compose build`, then `docker compose up -d`, then open
   `http://<lan-ip>:8791/` and complete setup. Record the exact URL.
2. Run the appliance workflow and boot the image in a hypervisor. Record the health check output.
3. Deploy the documentation site and set the repository homepage to its exact address.
4. Create the GitHub wiki from `docs/wiki/pending/`.

## Decisions worth knowing

- The sandbox never models a real router's session drop directly. It models the device keeping its
  lease, which is the actual cause, and offers a rescue console because a sandbox that bricks is
  useless.
- The defaults table only covers part of a first boot. Values the firmware computes (DHCP range,
  default SSID) are reproduced from `init.c` and `rtstate.c` and marked derived in the About page
  rather than silently folded into the table.
- A factory unit has open wireless, so the baseline does too. Setup is where a password is set.

## Traps

- `scripts/extract-merlin-source.mjs` needs a checkout. On Windows, `git archive` fails on paths
  containing a colon, so extract blobs with `git cat-file --batch` instead.
- Windows PowerShell redirection writes UTF-16. The extractor detects a byte-order mark, but any
  new tool that reads a dumped file should too.
- The interface animates with transforms, never opacity, so a background tab cannot leave a large
  surface looking washed out in a capture.
