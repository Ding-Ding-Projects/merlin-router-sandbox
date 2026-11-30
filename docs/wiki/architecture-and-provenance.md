---
title: Architecture and provenance
summary: The process, the modules, the state shape, how a request becomes a revision, and the exact upstream source every default comes from.
order: 6
updated: 2026-11-30
lang: en
---

# Architecture and provenance

## One process, four layers

```
server/index.mjs        reads the environment, starts the HTTP server
  server/app.mjs        routes /api/* and serves public/
    server/auth.mjs     owner account, sessions, throttling
    server/engine/      the model
    server/store.mjs    atomic JSON persistence
  server/http.mjs       JSON, text, downloads, static files, headers
public/                 the browser interface
source-data/merlin/     extracted firmware data, checked in
```

There is no framework, no bundler and no runtime dependency. `package.json` declares
`"type": "module"` and nothing under `dependencies`.

## The model

Four modules, each with one job:

**`nvram.mjs`** owns defaults. It loads the extracted table, evaluates row conditions, exposes the
three profiles, seeds a baseline, validates values, and reproduces the firmware's first-boot
computed values.

**`derive.mjs`** owns meaning. `deriveAll` turns a flat key/value map into WAN, LAN, radios, firewall,
VPN, QoS, parental state, system state, diagnostics and a small `reality` summary. `validatePatch`
runs validation and recomputes diagnostics against the candidate map.

**`world.mjs`** owns consequence. It builds the twelve devices, computes who is online, decides
whether the admin device can reach the router, evaluates inbound port tests, and summarises health.

**`sandbox.mjs`** owns history and state transitions: create, preview, apply, snapshot, restore, undo,
reset, scenario, export, import. It caps history at 500 entries and snapshots at 40.

`app.mjs` adds the HTTP surface. Most routes are thin: parse, call one method, persist if the state
changed, return JSON.

## The state document

One JSON object in `data/sandbox.json`:

| Field | Purpose |
| --- | --- |
| `schemaVersion` | 1 |
| `seed` | Deterministic identity for devices and traffic |
| `createdAt`, `updatedAt` | Timestamps |
| `revision` | Increments on every applied change |
| `profile` | The model profile name |
| `nvram` | The whole settings map |
| `baseline` | Profile, row count, unresolved conditions, derived keys, source note, provenance |
| `baselineSnapshot` | The map at boot, used for "changes from the factory defaults" |
| `history` | Entries with kind, reason, changes, revision; capped at 500 |
| `snapshots` | Named full maps; capped at 40 |
| `adminLease` | The admin device's address and when it renewed |
| `scenario` | Last applied scenario name, title and time |
| `world` | Tick and a compact device summary, so traffic accumulates |

Writes go through `store.mjs`, which writes a temporary file and renames it, so a crash cannot leave
a half-written sandbox.

## How a change becomes a revision

1. A view calls `editor.set(key, value)`. Nothing is sent; the value enters a local patch map.
2. Apply calls `POST /api/sandbox/preview` with the patch.
3. The server validates every key and value. Any error stops here.
4. The server derives the before and after worlds, computes the per-key diff, the derived diff, the
   diagnostics and the address-change notice.
5. On confirm, `POST /api/sandbox/apply` repeats the validation and commits the changed keys, bumps
   the revision, appends a history entry and persists.
6. The response includes the new view, so the interface does not need a second round trip.

`undoLast` reuses step 5 with the previous values, which is why an undo is itself an apply and can be
undone.

## Determinism

Device identity and traffic come from hashing `${seed}:${id}` with FNV-1a. Nothing about the household
is stored until a simulation runs, and the same seed always produces the same addresses and the same
traffic pattern. Traffic accumulates across reads through the stored `world` summary, so numbers
grow rather than reset.

Determinism has a boundary: `connectedAt` uses `Date.now()` for a first connection, and
`buildDevices` derives addresses from the current subnet, so changing the LAN changes the household.

## Access

- One owner, created by the first successful setup.
- scrypt with a 16-byte random salt and a 64-byte digest.
- Sessions are random 32-byte tokens in `data/auth.json`, with a 12-hour expiry.
- The cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`.
- Eight failed attempts per address within fifteen minutes are refused.
- Every API route except auth and `/health` requires a session.
- Static file serving resolves paths against `public/` and refuses anything outside it.

Not present: TLS, CSRF tokens, roles, multi-user. See the limits article.

## Security headers

`SECURITY_HEADERS` in `server/http.mjs` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options:
DENY`, `Referrer-Policy: same-origin`, `Cross-Origin-Opener-Policy: same-origin`,
`Cross-Origin-Resource-Policy: same-origin`, a restrictive `Permissions-Policy`, and a
`Content-Security-Policy` that allows only same-origin scripts, styles and connections, with inline
styles permitted and no inline scripts.

## Provenance

`source-data/merlin/provenance.json` records:

- Upstream `https://github.com/RMerl/asuswrt-merlin.ng`, licence GPL-2.0.
- Tag `3006.102.9`, commit `b1d6f916a50b9e76adb4c40c92f851b883e593d4`.
- SHA-256 for `release/src/router/shared/defaults.c` and `release/src/router/www/EN.dict`.
- SHA-256 for the four generated files.
- Counts: 4600 defaults, 405 pages, 46 menu items, 5183 strings.

`scripts/extract-merlin-source.mjs --source <checkout> --tag <tag> --commit <sha>` regenerates the
four data files. The application reads only the generated JSON.

## The documentation build

This site is generated by two zero-dependency scripts:

- `scripts/build-site.mjs` reads `site-src/` and `docs/`, renders Markdown, writes HTML pages, the
  search index, the sitemap and copies the CSS, script, favicon and i18n bundle.
- `scripts/build-pdf.mjs` reads the same source and writes a phone-sized PDF with a table of
  contents, outlines and internal link annotations.

Neither script touches the application. Neither fetches anything at build time.

## Related

- [Where the defaults come from](../articles/where-defaults-come-from.html)
- [Understand what the sandbox does not simulate](../articles/limits.html)
- [NVRAM reference basics](nvram-reference-basics.html)
