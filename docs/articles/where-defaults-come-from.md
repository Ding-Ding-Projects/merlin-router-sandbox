---
title: Where the defaults come from
summary: The upstream tag and commit, the two source files, how preprocessor conditions are evaluated, and the measured numbers behind the baseline.
group: reference
category: Provenance
order: 9
updated: 2026-11-30
lang: en
---

# Where the defaults come from

The most important claim this project makes is that its baseline is not invented. This page shows
the chain from upstream source to the value you see on screen, so you can check it rather than trust
it.

## The upstream record

`source-data/merlin/provenance.json` is checked in and read at runtime:

| Field | Value |
| --- | --- |
| Upstream | `https://github.com/RMerl/asuswrt-merlin.ng` |
| Licence | GPL-2.0 |
| Tag | `3006.102.9` |
| Commit | `b1d6f916a50b9e76adb4c40c92f851b883e593d4` |
| Extracted | 2026-11-30T04:48:57.352Z |

Two inputs are recorded with their SHA-256 digests:

- `release/src/router/shared/defaults.c` at
  `3c983e964f853d777c263927bf5f59c6cd141c655f795bdfa40d57da907ca136`
- `release/src/router/www/EN.dict` at
  `25ed6e7fb3aef85fe0bd0bb0d8126399556e755020144c080385dd010516c2e9`

Four outputs are recorded with their digests too, and the counts are recorded alongside them: 4600
default rows, 405 interface pages, 46 menu items and 5183 interface strings. The counts are part of
the provenance, so a future extraction that silently loses rows is visible.

`scripts/extract-merlin-source.mjs` produces those files from a checkout of the upstream tree. The
application never needs the firmware to run; it reads the generated JSON.

## From C preprocessor rows to a settings map

The defaults table is not a flat list. Most rows are wrapped in conditions, for example
`defined(RTCONFIG_WIRELESS)` or `WL_UNIT_6G == 2`. Reproducing the compiled table means deciding
which rows a given build would have included.

`evaluateCondition` in `server/engine/nvram.mjs` is a small recursive descent evaluator. It supports
exactly:

- `defined(NAME)`
- `!`, `&&`, `||` and parentheses
- integer comparisons `==`, `!=`, `>`, `<`
- bare identifiers only when a numeric value is supplied for them

Anything outside that subset is reported, not guessed. A condition that cannot be decided leaves its
row out and is recorded in `unresolvedConditions`. With the RT-BE88U profile and the current table,
the measured result is:

- 4600 rows evaluated
- 463 keys seeded into the map
- 524 distinct condition strings the evaluator could not decide

Those numbers come from running `seedFromProfile("RT-BE88U")` against the checked-in table. They are
the honest measure of how much of the firmware's default surface this profile reproduces, and they
are why the About page lists unresolved conditions rather than hiding them.

## Profiles name their symbols explicitly

A model profile is the set of preprocessor symbols the real build would have defined. Three ship:

| Profile | Label | Notable symbols |
| --- | --- | --- |
| `RT-BE88U` | ASUS RT-BE88U (Wi-Fi 7, HND) | `RTCONFIG_WIFI7`, `RTBE88U`, `WL_UNIT_6G=2` |
| `RT-AX88U` | ASUS RT-AX88U (Wi-Fi 6, HND) | `RTCONFIG_HND_ROUTER_AX`, `WL_UNIT_6G=0` |
| `GT-AX11000` | ASUS GT-AX11000 (Wi-Fi 6, tri-band) | `GT-AX11000`, `WL_UNIT_6G=0` |

The profile is chosen at process start from `SANDBOX_PROFILE`, defaulting to `RT-BE88U`, and the
chosen label is shown in the interface. A wrong profile changes the baseline, which is why it is
recorded in the state and shown in the About panel rather than being an invisible environment
detail.

## Values the firmware computes instead of storing

Some first-boot values are not in the table at all. They are computed by the firmware, and
`runtimeDefaults` reproduces the same rules. The source note is explicit:
`release/src/router/rc/init.c, release/src/router/shared/rtstate.c`.

Examples with their rules:

- `wl0_ssid` is `ASUS_` plus the last MAC octet in uppercase hex. `wl1_ssid` appends `-1`,
  `wl2_ssid` appends `-2`, `wl3_ssid` appends `-6G`. A MAC ending `55` gives `ASUS_55`,
  `ASUS_55-1`, `ASUS_55-2` and `ASUS_55-6G`.
- `lan_ipaddr` is `192.168.50.1` for a fresh sandbox, with mask `255.255.255.0`.
- `dhcp_start` and `dhcp_end` are `.2` and `.254` in that subnet, with a lease of 86400 seconds.
- The WAN comes up on DHCP with MTU 1500 and automatic DNS.
- The web page listens on port 80, SSH on port 22, and the default time zone is Eastern.

At creation the engine merges them in this order: runtime values first, then the table's values,
where a table row wins if both provide the key. The keys that came only from the runtime pass are
recorded as `derivedKeys` so the interface can mark them. They are also the keys a factory reset
loses, which is documented in the limits article and in the feature status page.

## The household is derived, not stored

Device MAC addresses and addresses are not in the state file until a simulation runs. `deviceMac`
hashes `${seed}:${id}` with FNV-1a and formats six bytes with a locally administered prefix `02`.
`hostOffset` hashes `${seed}:ip:${id}` and maps it into the usable range, keeping the first handful
of addresses free for infrastructure. That is why two sandboxes with the same seed produce the same
household and two different seeds do not.

The seed defaults to a random UUID at creation and is stored, so a sandbox keeps its identity across
restarts. The overview footer shows the first eight characters of it, which is enough to tell two
sandboxes apart without printing the whole thing.

## What the extraction does not carry

- Compiled behaviour. Anything that exists only in C or in the closed-source components is out of
  reach. The extraction carries data, not logic.
- The regulatory channel plan. The lists in `derive.mjs` are a model, not a reading of the region.
- Encrypted backup formats and vendor key material.
- Images and interface assets. The sandbox writes its own markup; only the strings and page titles
  come from the dictionary.

## Refreshing the baseline

If you want to move to a newer upstream tag:

1. Check out the tag you want.
2. Run the extraction against that checkout, naming the tag and commit it is at:

   ```sh
   node scripts/extract-merlin-source.mjs --source /path/to/asuswrt-merlin.ng \
     --tag 3006.102.9 --commit b1d6f916a50b9e76adb4c40c92f851b883e593d4
   ```

   The script refuses to run without `--source`, and it writes the four JSON files plus
   `provenance.json` into `source-data/merlin/`.
3. Read `provenance.json` and confirm the tag, commit and input digests changed as expected.
4. Run the application and look at the About panel: counts and unresolved conditions should be
   plausible for the new tag.
5. Expect tests to fail where the new defaults differ. That is the table doing its job.

The rule is simple: never edit the generated JSON by hand to make a page look right. If a default is
wrong, the extraction or the evaluator is wrong, and the fix belongs there.
