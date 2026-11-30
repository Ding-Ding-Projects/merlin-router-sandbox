---
title: Troubleshooting
summary: Symptom, likely cause, exact check and the action that clears it, for the failures people actually hit.
order: 5
updated: 2026-11-30
lang: en
---

# Troubleshooting

Find the symptom, run the check, apply the action. Each entry names the mechanism, so the next
similar problem is easier.

## The administration page does not answer

**Likely causes, in order of frequency:** the LAN address moved and this device kept its old one; the
radio this device uses is off; the device is blocked by a firewall rule; the firewall is off.

**Check:** the Rescue screen. It prints this device's address, the router address and whether they
are in the same subnet, plus the engine's own reason string.

**Act:**

- Address moved: **Renew this device's address**.
- Anything else: **Undo last change**.
- Nothing sensible left: **Factory reset**, then read the reset caveat below.

## The wireless section is empty after a reset

**Cause:** factory reset rebuilds from the defaults table only. `wl0_ssid` and siblings are
firmware-computed and are not in that table, so no radio exists.

**Check:** open Settings and search `wl0_`. If `wl0_ssid` is missing, this is the known reset
behaviour.

**Act:** restore a snapshot if you have one, or stop the server and delete `data/sandbox.json` to
create a fresh sandbox. Then set the wireless keys you need.

## A DHCP pool error after a reset

**Cause:** the same reset path. `lan_ipaddr` is absent, so the LAN derivation falls back to
`192.168.50.1`, and the pool start becomes the network address with an empty end.

**Check:** Network screen, computed subnet panel. The pool shows `192.168.50.1` to an empty value.

**Act:** set `dhcp_start` to `192.168.50.2` and `dhcp_end` to `192.168.50.254`, or restore a snapshot.

## Internet shows down

**Check:** the Internet screen prints the missing keys when the WAN mode needs them.

**Act:** choose Automatic IP, or fill the keys the message names. Note that a LAN fault does not
turn the internet chip red, and an internet fault does not stop the administration page from
answering. They are independent in the model.

## Devices are all offline but the internet is up

**Check:** the LAN screen. Look for `dhcp_enable_x` at `0`, a pool outside the subnet, or a router
address outside its own subnet.

**Act:** fix the pool or turn DHCP back on. Devices come back on the next read, because online state
is computed, not stored.

## A port forward does not pass the test

**Check the four usual causes:**

1. `vts_enable_x` is not `1`.
2. The rule protocol is `UDP` and the test button sends `tcp`.
3. The target device is offline, so the rule matches but nothing answers.
4. A different rule claims the same port earlier in the table.

**Act:** enable the master switch, test a UDP rule through the API with `"proto": "udp"`, confirm the
target is online on Devices, and remove the duplicate slot.

## A port range is refused

**Cause:** the matcher understands `8080:8090`, but validation requires a single whole number for any
key containing `_port`. The patch is refused before the matcher sees it.

**Act:** store one port per slot. This is a known gap, not a mistake in your value.

## An import is refused

**Check the error list.** The common causes are a key with a hyphen or space, a key longer than 64
characters, an IPv4 field with a leading zero, a netmask that is not contiguous, a PSK shorter than 8
characters, or a file whose `kind` is not `merlin-router-sandbox`.

**Act:** fix the values in the file, or export a fresh one from a working sandbox.

## Sign-in says too many attempts

**Cause:** eight failed attempts from one address within fifteen minutes.

**Act:** wait fifteen minutes, or restart the server after clearing `data/auth.json` if you accept
losing the owner account and all sessions.

## The regex builder shows an error

**Check the message.** It is the JavaScript engine's own error text, which names the position and the
problem.

**Act:** fix the pattern, or switch to Plain mode. An invalid pattern filters nothing rather than
showing everything.

## A setting has no visible effect

**Cause:** the key is stored but nothing in the engine reads it. IPv6 keys are the clearest example.

**Check:** the About panel lists derived keys; the guides name the keys each view reads.

**Act:** none. It is a modelled gap, listed in the feature status page.

## The site's search box says the index could not load

**Cause:** the browser refused or failed to load `search-index.js`, which the page fetches lazily on
first focus. That can happen if the file is missing from the built output, or if the page is opened
from an origin that blocks sibling script loads.

**Act:** confirm `site/search-index.js` exists (rebuild with `node scripts/build-site.mjs`), then
serve the folder over HTTP, for example `npx serve site` or any static file server, and reload.

## Reset caveat, in one place

Factory reset keeps the owner account, the history and the snapshots. It drops firmware-computed
NVRAM keys and therefore the radios, the LAN address and the pool. Snapshots are outside the reset
path, so restoring one is the cheap way back. This is recorded as not built in the feature status
page; it is not intended behaviour.
