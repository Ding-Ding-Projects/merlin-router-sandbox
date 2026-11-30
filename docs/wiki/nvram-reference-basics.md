---
title: NVRAM reference basics
summary: How the settings map is shaped, which keys are stored and which are derived, the validation rules, and how to search the map safely.
order: 2
updated: 2026-11-30
lang: en
---

# NVRAM reference basics

NVRAM is the firmware's key/value store. Every setting in the sandbox is one string in that store,
including the ones the interface presents as numbers, switches and addresses. Understanding the shape
makes the rest of the tool easier to read.

## Shape of the map

The sandbox state holds `nvram` as a plain object of string keys to string values. There are no types
in the store: `dhcp_enable_x` is the string `"1"`, not a boolean, and `dhcp_lease` is `"86400"`, not a
number. The engine converts on read with `num`, `bool` and `text` helpers in `derive.mjs`:

- `bool` treats `"1"`, `"on"` and `"true"` as true, and an absent, empty or `null` value as the
  caller's fallback.
- `firstText` treats an absent value and an empty string the same way, which matters because the
  firmware stores many unset values as empty strings rather than leaving them out.
- `num` falls back when the value does not parse.

## Stored versus derived

Two kinds of key end up in the map:

**Stored** keys come from the firmware's defaults table, from your edits, or from an import. They are
what a real router would have in NVRAM.

**Derived** keys are produced at creation by `runtimeDefaults` to reproduce values the firmware
computes at first boot. The set is recorded in `baseline.derivedKeys`. Examples:

| Key | Rule |
| --- | --- |
| `wl0_ssid` | `ASUS_` plus the last MAC octet, uppercase hex |
| `wl1_ssid` | same, with `-1` appended |
| `wl2_ssid` | same, with `-2` appended |
| `wl3_ssid` | same, with `-6G` appended |
| `lan_ipaddr` | `192.168.50.1` |
| `dhcp_start` / `dhcp_end` | `.2` and `.254` in that subnet |
| `dhcp_lease` | `86400` seconds |
| `wan0_proto` | `dhcp` |
| `http_lanport` | `80` |
| `sshport` | `22` |

Stored values win where both exist. A factory reset keeps only stored values, which is why derived
keys disappear and why the radios vanish from the model afterwards. Snapshots store the full map, so
restoring one brings the derived keys back.

The settings table marks derived rows with a small **derived** chip when the key is in
`baseline.derivedKeys`.

## Naming families

| Prefix | Area | Notes |
| --- | --- | --- |
| `wan0_` | Uplink | `wan0_proto` selects the mode; static and tunnel modes need extra keys |
| `wans_` | Dual WAN | `wans_dualwan` and `wans_primary` |
| `lan_`, `dhcp_` | LAN | Address, mask, pool, lease, gateway, DNS, hostname, domain |
| `wl0_` to `wl3_` | Radios | SSID, PSK, auth mode, channel, width, hidden, radio, BSS |
| `wl0.1_` to `wl3.3_` | Guest networks | Same fields plus `ap_isolate` and `macmode` |
| `vts_` | Port forwards | 32 slots, `_x` variants with non-`_x` fallbacks |
| `dmz_ipaddr` | DMZ | Single address |
| `fw_` | Firewall | Master switch, DoS, logging, local and remote rule slots |
| `vpn_`, `wgc` | VPN | OpenVPN units, WireGuard server and peers |
| `qos_` | Bandwidth | Engine, ceilings, four rules |
| `MULTIFILTER_` | Parental | Uppercase, 16 entries |
| `http_`, `enable_sshd`, `sshport` | Access | Page port, HTTPS flag, SSH |
| `time_zone`, `ntp_server0` | Time | Time zone string and NTP server |

Guest keys use a dot: `wl1.1_ssid`. Parental keys use no separator beyond the index:
`MULTIFILTER_MAC0`.

## Validation rules

`validateValue` runs per key and is the only gate between a typed value and the map. In summary:

- Key syntax, enforced by `validatePatch`: `^[A-Za-z0-9_.]{1,64}$`.
- Length: the recorded field size if the table has one, otherwise 1024 bytes.
- Control characters refused, except tab, newline and carriage return.
- IPv4 for keys ending in `ipaddr`, `gateway`, `netmask`, `start`, `end`, `dns`, `from`, `to`,
  `remote`, `local`, `server`, `client`, `router`, `ap_ip`, `lan_ip`, `pool_start`, `pool_end`.
- Contiguous subnet mask for `netmask`.
- `AA:BB:CC:DD:EE:FF` for `hwaddr`, `_mac` and `macaddr`.
- 0 to 65535 for keys containing `_port`.
- 1 to 32 bytes for `ssid`.
- 8 to 64 characters for `wpa_psk`, `wl<number>_key` and `_passphrase`, with `open`, `none` and empty
  allowed.
- Whole number up to 233 for `_channel`.
- 1 to 4 for `sw_mode`; 0 or 1 for keys ending `_enable` or `_enabled`, and for `wl<number>_radio`
  and `wl<number>_bss_enabled`.

Validation is all or nothing per patch: one bad value refuses the whole change set, and the dialog
names every offending key.

## Searching the map

`GET /api/settings?q=&prefix=&limit=` returns rows with `key`, `value` and `baseline`. The settings
screen wraps it with a plain filter and a regex builder. Two habits make it fast:

- Search by prefix, not by guess. `prefix=wl1.` returns the whole 5 GHz block including guests.
- Search values when you know the value but not the key. `q=welcome2026` finds the passphrase.

## Editing by hand

The table accepts any key that passes the syntax check, including a key nothing reads. That is useful
for exploring, and a trap for conclusions: a value with no visible effect may simply have no consumer
in the engine. The articles name the keys each view reads, and the About panel lists the derived set.

## A minimal useful subset

If you remember five keys, remember these:

- `lan_ipaddr` and `lan_netmask`: where the router is.
- `dhcp_start` and `dhcp_end`: what it hands out.
- `wl1_ssid` and `wl1_wpa_psk`: the network most devices join.

Everything else can be found from those by prefix.
