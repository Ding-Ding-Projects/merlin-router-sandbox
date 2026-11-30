---
title: Getting started
summary: Run the sandbox locally, claim the owner account, find your way around the interface, and know where the state lives.
order: 1
updated: 2026-11-30
lang: en
---

# Getting started

## What you need

- Node.js 22 or newer. The project declares `"engines": { "node": ">=22" }` and uses only built-in
  modules, so there is no install step and no dependency tree.
- A browser. The interface is plain modules and CSS.
- A few megabytes of disk for the data directory.

There is no database, no build step for the application, and no network access at runtime. The
firmware data is checked in under `source-data/merlin/`, so the sandbox runs without a copy of the
firmware source.

## Run it

```sh
node server/index.mjs
```

or, equivalently:

```sh
npm start
```

The server prints three lines:

```
Merlin Router Sandbox 0.1.0
Listening on http://0.0.0.0:8791 (ASUS RT-BE88U (Wi-Fi 7, HND))
Data directory: C:\...\data
```

Environment variables that change that:

| Variable | Default | Effect |
| --- | --- | --- |
| `PORT` | `8791` | Port to listen on |
| `BIND_ADDRESS` | `0.0.0.0` | Interface to bind |
| `DATA_DIR` | `data` | Where the JSON state files live |
| `APP_VERSION` | `0.1.0` | Version shown in the interface |
| `SANDBOX_PROFILE` | `RT-BE88U` | Which model profile seeds the defaults |

`SANDBOX_PROFILE` is validated against the three known profiles; an unknown value falls back to
`RT-BE88U` rather than failing to start.

## First run

Opening `/` with no owner account redirects to `/setup`. The setup form creates the single owner:

- A name of 3 to 32 characters.
- A password of at least 12 characters.
- The password is stored as a scrypt hash with a random salt, never in plain text.
- After claiming, the same request signs you in and sets the session cookie.

There is no second owner. A later claim is refused with "This sandbox already has an owner." If you
forget the password, delete `data/auth.json` and restart, which returns the sandbox to an unclaimed
state. That also signs out every session.

Sessions last 12 hours. Eight failed sign-in attempts from one address within fifteen minutes block
further attempts until the window passes.

## The screens

The left rail groups the screens into three sections:

**Router**
- **Overview**: a live topology of the household, health, address, internet state, diagnostics,
  recent changes, radio summary and changes from the factory defaults. Selecting a device opens its
  lease, signal and traffic.
- **Devices**: the twelve simulated devices, their leases, signal and traffic. Block or unblock one
  device, or select several and block them in one patch.
- **Internet**: WAN mode, DNS mode, MTU, exposure switches, dual WAN summary.
- **Network**: LAN address, mask, DHCP pool and lease, active leases, computed subnet.
- **Wireless**: one card per radio, guest networks, per-radio warnings.
- **Firewall**: master switch, DoS flag, DMZ, 32 forward slots, inbound port test, filters.
- **VPN**: OpenVPN server and client units, WireGuard server and peers.
- **Bandwidth**: QoS engine, ceilings, four priority rules.
- **Parental controls**: 16 filter entries and the DNS filter flag.

**Safety**
- **Break it lab**: eight named failure scenarios.
- **Rescue**: reachability status, renew the admin address, undo, factory reset.
- **History**: snapshots and the full change timeline, with restore.
- **Export & import**: the three exports and the import control.

**App**
- **Settings**: theme, density, accent, motion, sound, writing level, notifications, personal wording,
  preferences export and import, and the searchable settings table.
- **Source & about**: provenance, counts, unresolved conditions, and the honest limits list.

Tabs are per browser: a fresh install opens every page once, a tab you close stays closed, and
**New tab** opens a catalogue of every destination with its own filter.

## Editing model

No field writes to the router directly. Every control stages a value into a patch. The apply bar at
the bottom shows how many changes are pending. **Apply** requests a preview, which lists:

- each changed key with its before and after value;
- the differences in derived state (internet, wireless networks, forwards, DMZ, address, pool, SSIDs,
  WAN mode);
- the diagnostics that would exist afterwards;
- an address-change notice when the LAN moves.

Confirming applies the whole patch as one revision. Cancelling leaves the patch in place so you can
keep editing; the discard control clears it.

## Where state lives

Two JSON files in the data directory, written atomically through a temporary file and a rename:

- `data/sandbox.json`: the whole sandbox, including NVRAM, history, snapshots, baseline and scenario.
- `data/auth.json`: the owner record and sessions.

Both are plain JSON. You can read them, copy them, or delete them to start over. Do not put a real
router's credentials in either: the NVRAM map stores passphrases in clear text, because that is what
NVRAM is.

## Stopping and starting again

`Ctrl+C` stops the server; SIGINT and SIGTERM close it cleanly. Starting again resumes the same
sandbox from `data/sandbox.json`, with history and snapshots intact.

To start from a clean baseline, stop the server and delete `data/sandbox.json`. The next request
creates a new sandbox with a new seed and a fresh boot history entry.

## Next steps

- [NVRAM reference basics](nvram-reference-basics.html)
- [Diagnostics reference](diagnostics-reference.html)
- [Export formats](export-formats.html)
- The guides, starting with [Change your Wi-Fi password](../articles/change-wifi-password.html)
