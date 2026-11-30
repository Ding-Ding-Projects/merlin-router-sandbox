# Captures

This folder holds inspected screenshots of the real built interface. An image goes here only when
it was captured from a running build, inspected, and recorded beside its source revision.

## Current state

No capture is checked in yet. The captures taken on 2026-11-30 (overview topology, devices with a
bulk selection, settings) were made from the running build at revision `4`, but the capture
transfer from the desktop browser returned no server path, so they could not be copied into the
repository.

That is a tooling gap, not a reason to add a placeholder. Re-capture and copy the files in when the
transfer works, then fill in the table below.

## How to capture

1. Run the build: `node server/index.mjs`.
2. Open `http://127.0.0.1:8791/` in a browser at 1440 by 900, dark theme, English.
3. Capture each state below and inspect the image before saving it.
4. Record the source revision from `git rev-parse HEAD` and the build's own revision from the rail
   footer.

| File | State | Viewport | Theme | Language | Source revision | Date |
| --- | --- | --- | --- | --- | --- | --- |
| `overview-dark.png` | Overview, topology stage, healthy | 1440x900 | dark | English | pending | pending |
| `devices-bulk.png` | Devices, two rows selected, bulk bar visible | 1440x900 | dark | English | pending | pending |
| `preview-diff.png` | Apply dialog with the LAN address warning | 1440x900 | dark | English | pending | pending |
| `rescue-locked-out.png` | Overview after the lockout scenario | 1440x900 | dark | English | pending | pending |
| `settings-motion.png` | Settings, motion editor open | 1440x900 | dark | English | pending | pending |
| `search-regex.png` | Search with the regex builder open | 1440x900 | dark | English | pending | pending |
| `overview-light.png` | Overview in the light theme | 1440x900 | light | English | pending | pending |

Never edit a capture to remove a defect. A capture that shows a problem is evidence, not a
marketing asset.
