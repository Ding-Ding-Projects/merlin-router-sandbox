---
title: Diagnostics reference
summary: Every diagnostic code with its level, trigger, exact message shape and the change that clears it.
order: 3
updated: 2026-11-30
lang: en
---

# Diagnostics reference

One table, for looking things up. The narrative version, with worked examples, is the guide
[Read the diagnostics](../articles/read-diagnostics.html).

## Levels and health

| Level | Effect on health | Shown as |
| --- | --- | --- |
| `error` | health becomes `broken` | red chip, Rescue badge count |
| `warning` | `attention`, unless an error exists | amber chip |
| `info` | no effect | neutral entry |

Health order is: any error wins, then any warning, otherwise healthy. Information entries are never
counted.

## Codes

| Code | Level | Trigger | Clear it by |
| --- | --- | --- | --- |
| `dhcp-pool-outside-subnet` | error | Pool start or end is not inside the LAN subnet, with DHCP on | Moving the pool into the subnet, or the subnet to the pool |
| `router-ip-in-pool` | error | `lan_ipaddr` falls between `dhcp_start` and `dhcp_end` | Moving the pool start above the router, or the router below the pool |
| `wan-fields-missing` | error | The selected WAN mode is missing required keys | Filling the keys the message names, or choosing DHCP |
| `wifi-<unit>` | warning | Any of the five radio warnings below | Changing the channel, width, mode or password |
| `wifi-guest-not-isolated-<unit>` | warning | A guest network is enabled and `ap_isolate` is not set | Setting `wl<unit>.<slot>_ap_isolate` to `1` |
| `channel-duplicate` | warning | Two enabled radios share both the band label and the channel | Not reachable with the four built-in radios, whose labels all differ; see the note below |
| `dmz-open` | warning | `dmz_ipaddr` is set and not `0.0.0.0` | Clearing the DMZ or setting it to `0.0.0.0` |
| `wan-admin` | warning | `misc_http_x` is `1` | Setting `misc_http_x` to `0` |
| `upnp-off` | info | `upnp_enable_x` is not `1` | Setting it to `1`, if you want UPnP |
| `ssh-on` | info | `enable_sshd` is set and not `0` | Setting it to `0`, if you do not want SSH |
| `tz-missing` | info | `time_zone` is empty or absent | Setting a time zone string |

## The five radio warnings

These appear both in the diagnostics list (prefixed with the band) and on the radio card itself.

| Warning | Condition |
| --- | --- |
| Channel not valid for the band | `wl<unit>_channel` is not 0 and not in that band's list |
| Width runs past the top of the band | Width is 40, 80 or 160, the channel is fixed, and the span passes the last channel |
| Secured network with a short password | Auth mode is 2 or above, not OWE, and the PSK is shorter than 8 characters |
| Open network | Auth mode is 0 or 1 |
| 40 MHz on 2.4 GHz | Unit `wl0` with width 40 |

## The duplicate-channel gap

`channel-duplicate` is computed from a map keyed by the radio's short band label plus its channel.
The labels are `2.4G`, `5G`, `5G-2` and `6G`, one per radio, so no two enabled radios can produce
the same key. The warning is present in the engine and cannot fire with the built-in profiles. Two
5 GHz radios on channel 36 is a real overlap that the current check does not report. It is recorded
as not built in the feature status page.

## Exact message shapes

The engine composes messages from the current values, so they contain your numbers:

- `The DHCP pool 192.168.50.2-192.168.50.254 is outside 10.0.50.0/24, so clients get no address.`
- `The router address 192.168.50.1 sits inside the DHCP pool, so the router can hand its own address to a client.`
- `Static IP needs wan0_ipaddr, wan0_netmask, wan0_gateway before it can come up.`
- `2.4 GHz: Channel 40 is not valid for 2.4 GHz.`
- `5 GHz: a guest network is not isolated, so guests can reach the main network.`
- `Two radios use 5G:36.`
- `DMZ points at 192.168.50.120: every unsolicited inbound port goes to that device.`
- `The router's web page answers from the internet on port 8443.`
- `UPnP is off, so games and call apps cannot open ports by themselves.`
- `SSH is on. The sandbox does not open a real SSH port.`
- `No time zone is set, so schedules run on UTC.`

## Where they are computed

`collectDiagnostics` in `server/engine/derive.mjs`, called by `deriveAll`. Every read of the sandbox
state, every preview and every apply recomputes the list, so it cannot go stale.

## What the list deliberately omits

- Nothing about IPv6, USB services, VPN tunnels or QoS enforcement, because those are not modelled.
- Nothing about timing, packet loss or client behaviour.
- No advice. An entry names a state and its effect. Whether the state is what you want is your call,
  which is why `dmz-open` is a warning and not an error.
