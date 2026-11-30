# Third-party notice

## Asuswrt-Merlin

`source-data/merlin/` is derived from the Asuswrt-Merlin firmware source:

- Upstream: https://github.com/RMerl/asuswrt-merlin.ng
- Tag: 3006.102.9
- Commit: b1d6f916a50b9e76adb4c40c92f851b883e593d4
- Licence: GPL-2.0

The extracted data is a derivative of the following files:

- `release/src/router/shared/defaults.c` (the settings table)
- `release/src/router/www/EN.dict` and the page titles of `release/src/router/www/**/*.asp`
- `release/src/router/rc/init.c` and `release/src/router/shared/rtstate.c` (the rules for values
  the firmware computes at boot)

`source-data/merlin/provenance.json` records the SHA-256 of each input and each generated file.

This application's own source is MIT licensed. The derived data keeps its upstream licence. If you
redistribute the extracted pack outside this application, keep this notice with it.

## Fonts and icons

No font file or icon set is bundled. The interface uses the fonts already installed on the host and
plain text glyphs.
