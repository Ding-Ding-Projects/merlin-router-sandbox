# Merlin Router Sandbox

A disposable Asuswrt-Merlin router you can break.

It is a working copy of the router's control surface: the same setting names, the same defaults,
the same page inventory, seeded from the firmware source rather than invented. Change the LAN
address, open a port forward, point the DMZ at a laptop, turn the wireless off, and watch the
household behind it react. Nothing it does can touch a real router.

- **Seeded from the source.** 4,600 rows of `release/src/router/shared/defaults.c`, 405 pages and
  5,183 interface strings, extracted from Asuswrt-Merlin `3006.102.9`.
- **Every change is staged first.** A diff, the diagnostics it would produce and the world it
  would create appear before anything is applied.
- **Mistakes are visible.** Move the LAN and the devices that still hold an old address drop off,
  which is what a real router does minus the paperclip. A rescue console puts it back.
- **Settings come out again.** Export a plain `nvram` file, a reviewed shell script, or a sandbox
  archive. The first two are usable on real hardware.

## Run it

```sh
node server/index.mjs
```

Then open `http://127.0.0.1:8791/` and finish setup. Node 22 or newer, no dependencies, no install
step.

Environment: `PORT` (default 8791), `BIND_ADDRESS` (default `0.0.0.0`), `DATA_DIR` (default
`./data`), `SANDBOX_PROFILE` (`RT-BE88U`, `RT-AX88U`, `GT-AX11000`).

## Run it in a container

```sh
node deploy/setup.mjs     # writes .env, prints the address
docker compose up -d
```

Or on Windows, `host.bat` with no arguments picks a mode interactively; `host.bat --detached`
starts the container and prints the LAN address; `host.bat --logs` opens a live log view.

## What it is not

- It does not run the firmware. It reproduces the settings model and the behaviour those settings
  produce.
- It cannot make a Merlin settings backup file. That format is encrypted and is not reproduced.
- It never contacts a real router and never opens a router port.

The honest limits are also on the About page inside the app.

## Where the defaults came from

`source-data/merlin/` holds the extracted pack, and `provenance.json` records the upstream tag,
commit and the SHA-256 of each input and output. `scripts/extract-merlin-source.mjs` rebuilds the
pack from a checkout:

```sh
node scripts/extract-merlin-source.mjs --source <asuswrt-merlin checkout> --tag 3006.102.9 --commit <sha>
```

The firmware is GPL-2.0. The pack is derived data; this application is MIT. See `LICENSE` and
`NOTICE.md`.

## Documentation

- `docs/articles/` — task-led guides, each written against the real behaviour.
- `docs/wiki/` — reference pages and the architecture note.
- `FEATURES.md` — every required feature and its true state.
- `ROADMAP.md` — what is finished, what is next, and what is deliberately out.
- `HANDOFF.md` — the current state for whoever picks this up next.

## Layout

```
server/            engine and HTTP API
  engine/nvram.mjs    the firmware's defaults table and its condition evaluator
  engine/derive.mjs   settings to interfaces, radios, firewall and diagnostics
  engine/world.mjs    the simulated household and reachability
  engine/sandbox.mjs  apply, preview, snapshots, scenarios, exports
public/            the interface, no build step
source-data/merlin/  the extracted pack and its provenance
deploy/            setup command and container helpers
appliance/         appliance image build definition
desktop/           build and deployment companions
tests/             engine and API checks
```

## Licence

MIT for this application. The extracted settings data derives from Asuswrt-Merlin, GPL-2.0; see
`NOTICE.md`.
