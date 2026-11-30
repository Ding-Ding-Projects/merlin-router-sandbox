---
title: Find a setting by its NVRAM name
summary: How the settings browser filters, the key naming families worth memorising, and the exact rules a key and value must satisfy before a change is accepted.
group: everyday
category: Settings
order: 10
updated: 2026-11-30
lang: en
---

# Find a setting by its NVRAM name

Sooner or later the interface does not have a field for the thing you need. The settings browser is
the way through: it lists every key in the map, lets you filter it, and edits one key at a time. This
page explains how the filter works, how to guess a key name, and what will be refused.

## Opening it

**Settings** in the sandbox shows the appearance and motion controls, the wording import, and a
searchable table of every key. The table is the part that matters here. Its filter box accepts plain
text or a pattern, with the regex builder directly under it.

The panel behind it is `GET /api/settings`, with three parameters:

| Parameter | Effect |
| --- | --- |
| `q` | Case-insensitive substring match against the key or the value |
| `prefix` | Only keys starting with this string |
| `limit` | Rows returned, default 200, capped at 2000 |

The response includes `total` (keys in the map), `returned`, the rows themselves, and the derived
config. Each row carries `key`, `value` and `baseline`, where `baseline` is the value at boot. The
interface shows up to 300 rows and marks a row as derived when the key came from the runtime pass
rather than the defaults table.

## The naming families

Key names follow the firmware's own conventions. Learning six prefixes covers most searches:

| Prefix | What lives there | Examples |
| --- | --- | --- |
| `wan0_` | Uplink | `wan0_proto`, `wan0_ipaddr`, `wan0_dns_x`, `wan0_mtu` |
| `lan_`, `dhcp_` | Local network | `lan_ipaddr`, `lan_netmask`, `lan_domain`, `dhcp_start`, `dhcp_end`, `dhcp_lease` |
| `wl<0-3>_` | Radios | `wl1_ssid`, `wl1_wpa_psk`, `wl1_channel`, `wl1_bw`, `wl1_closed` |
| `wl<0-3>.<1-3>_` | Guest networks | `wl1.1_ssid`, `wl1.1_ap_isolate`, `wl1.1_bss_enabled` |
| `vts_` | Port forwards | `vts_enable_x`, `vts_port_x1`, `vts_ipaddr_x1`, `vts_proto_x1` |
| `fw_` | Firewall rules | `fw_enable_x`, `fw_lw_enable_x1`, `fw_wl_enable_x1`, `fw_dos_x` |

Beyond those: `vpn_` for OpenVPN, `wgc` for the WireGuard server, `qos_` for bandwidth,
`MULTIFILTER_` for parental controls, `http_`, `sshport` and `enable_sshd` for access, `jffs2_` for
the writable partition, `time_zone` and `ntp_server0` for time.

Two details that cost people time:

- **Case matters.** Parental controls use uppercase `MULTIFILTER_MAC0`, `MULTIFILTER_TIME0` and
  `MULTIFILTER_ENABLE0`. A lowercase search for `multifilter` still finds them because the filter is
  case-insensitive, but a patch key must match exactly.
- **Guest keys use a dot, not an underscore.** `wl1.1_ssid` is valid. `wl1_1_ssid` is a different key
  and will simply be created as an unused string.

## What a key and value must satisfy

Every patch, including a single-field edit and a whole JSON import, goes through `validatePatch`:

- The key must match `^[A-Za-z0-9_.]{1,64}$`. Letters, digits, dots and underscores, 1 to 64
  characters. Hyphens are refused.
- The value length is capped by the table's recorded field size when one exists, and at 1024 bytes
  otherwise.
- Control characters are refused, except tab, newline and carriage return.
- Keys ending in `ipaddr`, `gateway`, `netmask`, `start`, `end`, `dns` and similar are checked as
  IPv4. A netmask must be a contiguous mask such as `255.255.255.0`.
- Keys matching `hwaddr`, `_mac` or `macaddr` must be `AA:BB:CC:DD:EE:FF`.
- Keys containing `_port` must be a whole number from 0 to 65535. This is why a port range is refused
  in a forward slot even though the matcher understands ranges.
- `ssid` keys must be 1 to 32 bytes.
- `wpa_psk`, `wl<number>_key` and `_passphrase` keys must be 8 to 64 characters, or one of the open
  values.
- `_channel` must be a whole number up to 233.
- `sw_mode` must be 1 to 4. Keys that end in `_enable` or `_enabled`, plus `wl<number>_radio` and
  `wl<number>_bss_enabled`, must be `0` or `1`. A key that merely starts with `enable_` is not
  constrained, which is how `enable_sshd` accepts the value `LAN`.

Empty values are allowed and mean "unset". The firmware stores many unset values as an empty string,
and the derivation treats absent and empty the same way.

## Editing one key

Each row in the table has an input. Changing it stages the value in the same patch as the rest of the
interface, so it joins the apply bar at the bottom: nothing is written until you press Apply and
confirm the preview. That also means a settings edit can be combined with a wireless edit in one
revision, which is usually what you want when the two are related.

If the change is refused, the dialog lists the key and the reason. Nothing is applied.

## Editing many keys

`POST /api/settings/bulk` accepts `{ "patch": { ... }, "reason": "..." }`. This is the route the
interface uses for bulk edits. It is also the honest way to set several related keys at once, because
they become one revision and one undo.

The JSON import uses the same path with the kind check in front, so an export and a bulk edit behave
identically once they reach the engine.

## Searching with a pattern

The builder beside the filter is the same component the documentation site uses. In plain mode the
pattern follows what you type. In regex mode your pattern drives the filter, and the box shows the
pattern so you can see what is being applied. Useful patterns for this table:

- `^wl1\.` finds every 5 GHz key including guest slots, because the dot is escaped.
- `_psk$` finds every passphrase.
- `^(dhcp|lan)_` finds the LAN block.
- `vts_(port|ipaddr)_x[0-9]+$` finds every forward target.

Validation is live. An invalid pattern tells you why and filters nothing, rather than silently
showing everything.

## A warning about the table

It shows the raw map. A key that the interface never writes can still be set here, and the engine may
ignore it entirely. If a value has no visible effect, check whether anything derives from it: the
About page lists the derived keys, and the articles name the keys each view reads. Setting
`ipv6_fw_enable` proves the point, because nothing in the engine reads it beyond storing it.
