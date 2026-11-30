---
title: Export formats
summary: The exact contents of the NVRAM text, shell script and JSON exports, plus import rules and the format that is not supported.
order: 4
updated: 2026-11-30
lang: en
---

# Export formats

Three exports come from `GET /api/sandbox/export?format=...`, with `format` one of `nvram`, `shell`
or `json`. All three are generated from the live NVRAM map.

## `nvram` (sandbox-nvram.txt)

- Sorted `key=value` lines, one per key, every key in the map.
- No quoting and no escaping.
- Content type `text/plain; charset=utf-8`, filename `sandbox-nvram.txt`.
- The shape `nvram restore` reads on the router.

A value containing a newline would break the one-line-per-key assumption. Normal editing cannot
introduce one, because validation refuses most control characters, but tab, newline and carriage
return are not in that refusal list. Inspect a file from an untrusted source.

## `shell` (sandbox-apply.sh)

- `#!/bin/sh`, a two-line comment, `set -e`.
- One `nvram set key='value'` per key, sorted.
- Single quotes in a value escaped as `'\''`.
- Keys matching `^(nvramver|restore_defaults|Ate_|dsltmp_|PM_)` skipped.
- Ends with `nvram commit` and an echo telling you to reboot.

The script overwrites. It does not merge, prompt or back up. It also carries model-specific values
from the sandbox profile, which may not belong on a different router, so copying only the keys you
intend to change is safer than running the whole file.

## `json` (sandbox-export.json)

```json
{
  "kind": "merlin-router-sandbox",
  "schemaVersion": 1,
  "exportedAt": "2026-11-30T00:00:00.000Z",
  "profile": "RT-BE88U",
  "revision": 12,
  "nvram": {
    "lan_ipaddr": "192.168.50.1"
  }
}
```

Content type `application/json; charset=utf-8`. This file is for the sandbox only.

## Import

`POST /api/sandbox/import` with the JSON body. Requirements:

- `kind` must equal `merlin-router-sandbox`.
- `nvram` must be an object.
- Every key must match `^[A-Za-z0-9_.]{1,64}$`.
- Every value must pass `validateValue`.
- The request body is capped at 4 MB.

The import is applied as one revision of kind `import`. A refused import changes nothing. An import
with no differences reports `unchanged` and does not create a revision.

## A second export you may meet

Settings also offers **Export preferences**, which writes a file of kind
`merlin-router-sandbox-preferences`. It contains browser preferences and any personal wording you
loaded, not router settings. Do not confuse it with `sandbox-export.json`: the preferences file is
accepted only by the preferences importer, and the NVRAM importer rejects it.

## What all three share

- **Plain text passphrases.** `wl*_wpa_psk`, VPN credentials and every other secret are visible.
  Treat an export as sensitive.
- **Completeness.** The whole map is exported, not only what you changed. Use History or the diff in
  the apply preview to see the edited subset.
- **No firmware backup.** The encrypted Merlin settings file is not produced or read. Restoring an
  export on hardware means running a reviewed script or copying keys by hand.

## A safe workflow

1. Snapshot in the sandbox.
2. Export the JSON for a full record, or the shell script for a readable diff.
3. Redact passphrases before sharing anything.
4. On hardware, save the router's own backup first.
5. Copy only the keys you need into a short script.
6. Reboot and verify.

## Related

- Guide: [Export settings to a real Asuswrt-Merlin router](../articles/export-settings.html)
- Guide: [Understand what the sandbox does not simulate](../articles/limits.html)
