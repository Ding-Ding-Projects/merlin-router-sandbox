---
title: Read the diagnostics
summary: Every diagnostic code, the level it carries, the exact condition that raises it, and what to change when you see it.
group: safety
category: Diagnostics
order: 5
updated: 2026-11-30
lang: en
translation: read-the-diagnostics.zh-HK.md
---

# Read the diagnostics

The diagnostics list is the sandbox's opinion, in plain sentences, about what the firmware would do
with the current settings. It is recomputed every time you read a page. It is not a history of what
happened, and it is not advice in the moral sense: each entry names a concrete state and the effect
of that state. There is no way to dismiss an entry except by changing the setting behind it.

The list appears in three places: **Overview** (the full list), the apply preview (what would appear
if you applied), and the radio cards on **Wireless** (only that radio's wireless warnings).

## How a level becomes a health state

`healthSummary` counts entries by level:

| Condition | Health state | Where it shows |
| --- | --- | --- |
| At least one error | broken | red chip on Overview and a Rescue badge |
| No errors, at least one warning | attention | amber chip |
| Only information, or nothing | healthy | green chip |

Information entries never change the health state. Turning UPnP off is not a fault, and the sandbox
does not pretend it is.

## The complete code list

### Errors

**`dhcp-pool-outside-subnet`**
The DHCP pool start or end is not inside the subnet defined by `lan_ipaddr` and `lan_netmask`. The
message names both values, for example: "The DHCP pool 192.168.50.2-192.168.50.254 is outside
10.0.50.0/24, so clients get no address." Change `dhcp_start` and `dhcp_end` to addresses in the new
subnet, or change the subnet back.

**`router-ip-in-pool`**
The router address is inside the pool. "The router address 192.168.50.1 sits inside the DHCP pool,
so the router can hand its own address to a client." Move the pool start above the router address, or
move the router below the pool.

**`wan-fields-missing`**
The selected WAN protocol needs keys that are empty. The message lists them exactly, for example
"Static IP needs wan0_ipaddr, wan0_netmask, wan0_gateway before it can come up." This also makes the
overview report the internet as down, because `internet` requires an enabled WAN with no missing
fields.

### Warnings

**`wifi-<unit>`**
One entry per wireless warning on that radio. `derive.mjs` produces five kinds:

- A channel that is not in that band's supported list, for example channel 40 on 2.4 GHz.
- A channel width that runs past the top of the band, for example 160 MHz starting at channel 149 on
  5 GHz.
- A secured network with a password shorter than eight characters.
- An open network (`auth_mode_x` of 0 or 1): "anyone nearby can join it".
- 40 MHz on 2.4 GHz, which "uses most of the band and usually slows neighbours down".

**`wifi-guest-not-isolated-<unit>`**
A guest network is enabled and `wl<unit>.<slot>_ap_isolate` is not set. Guests can reach the main
network. This is exactly the state the add-guest button creates, because the firmware's own default
is not isolated.

**`channel-duplicate`**
The engine groups enabled radios that have a fixed channel by their band label and channel, and warns
when two share both. The message would read "Two radios use 5G:36." The four built-in radios have
four different labels (`2.4G`, `5G`, `5G-2`, `6G`), so two of them can never share a key and the
warning does not fire in the current build. Setting channel 36 on both 5 GHz radios produces no
diagnostic. That is a real gap between the check and the overlap it is meant to catch, and it is
listed as not built in the feature status page. Automatic channels (0) are skipped as well, because
the sandbox cannot know what the radio would pick.

**`dmz-open`**
`dmz_ipaddr` is set to something other than `0.0.0.0`. "DMZ points at 192.168.50.120: every
unsolicited inbound port goes to that device." This is a warning rather than an error because it is a
legitimate, if exposed, configuration.

**`wan-admin`**
`misc_http_x` is `1`, so the administration page answers from the internet. The message names the
port from `http_wanport`. The sandbox opens nothing; it reports what the firmware would expose.

### Information

**`upnp-off`**: `upnp_enable_x` is not `1`. Games and call apps cannot open ports by themselves.

**`ssh-on`**: `enable_sshd` is set to something other than `0`. The message adds the important part:
"The sandbox does not open a real SSH port."

**`tz-missing`**: `time_zone` is empty or absent. "No time zone is set, so schedules run on UTC."

## Reading them in the right order

When several entries appear, fix the errors first. An error usually explains two warnings: a pool
outside the subnet also makes devices offline, which then makes a port test report unreachable. Fix,
re-read, then judge what is left.

A worked example. You move the LAN to `10.0.50.1` but leave the pool at `192.168.50.2` to
`192.168.50.254`. You get one error, `dhcp-pool-outside-subnet`, and the household drops offline. You
fix the pool, apply, and the error clears. The internet chip was green the whole time, because WAN
state is independent of LAN state. That independence is a real property of the model, and it is
worth internalising: a broken LAN does not look like a broken uplink.

## What diagnostics are not

- They are not logs. Nothing is appended; the list describes the present.
- They are not a lint pass over your values. They only cover conditions the engine models. A
  perfectly valid but unwise setting, such as a pool of one address, produces no entry.
- They are not the firmware's own messages. The codes are the sandbox's names for conditions the
  firmware would enforce, and the sentences are written by the engine, not copied from the router.
- They are not exhaustive about hardware. A channel list is a model of the regulatory domain, not a
  reading of it.

## Where the list is produced

`collectDiagnostics` in `server/engine/derive.mjs` takes the derived LAN, WAN, radios and firewall and
returns the array. `deriveAll` calls it, and `deriveAll` runs on every read of the sandbox state, on
every preview and on every apply. That is why the list is always current, and why it costs nothing to
keep it open in a second tab.
