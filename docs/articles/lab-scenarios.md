---
title: Break it lab scenarios explained
summary: All eight deliberate failures, the exact patch each one applies, the diagnostics you should expect, and the fastest way back.
group: safety
category: Lab
order: 8
updated: 2026-11-30
lang: en
---

# Break it lab scenarios explained

**Break it lab** applies a named, documented bad state so you can watch a failure without inventing
it. Every scenario is an ordinary patch: it goes through validation, it becomes a revision, it
appears in History as kind `scenario`, and it can be undone like anything else. Nothing here is a
special code path, which is why the lesson transfers.

The scenarios are built from the current settings each time the list is requested, so an address in a
scenario follows your LAN. Below is each one: the exact keys it writes, what the engine should then
report, and the way back.

## 1. Lock yourself out

**Patch:** `lan_ipaddr` becomes `10.<second octet>.<third octet plus one, modulo 250>.1`,
`lan_netmask` becomes `255.255.255.0`, and the pool becomes `.100` to `.200` in the new subnet.

On a default sandbox at `192.168.50.1` that is `10.168.51.1` with a pool of `10.168.51.100` to
`10.168.51.200`.

**Expected:** the household drops offline because every device still holds a `192.168.50.x` address,
and the admin device loses the page. The overview shows the lockout notice with the address reason.
No diagnostic error appears, because the new pool is valid in the new subnet. The failure is a
reachability failure, not a configuration error.

**Way back:** **Renew this device's address**, which moves the admin device into the new subnet, or
**Undo last change**, which returns the old address and pool.

## 2. Guest network that is not isolated

**Patch:** `wl1.1_bss_enabled` to `1`, `wl1.1_ssid` to `Cafe Guest`, `wl1.1_ap_isolate` to `0`,
`wl1.1_auth_mode_x` to `2`, `wl1.1_wpa_psk` to `welcome2026`.

**Expected:** one warning, `wifi-guest-not-isolated-wl1`: the guest network is enabled and guests can
reach the main network. The guest phone in the model joins the guest network, and nothing else
changes. This is the same state the add-guest button creates, which is the point of the scenario.

**Way back:** set `wl1.1_ap_isolate` to `1`, or delete the guest by clearing `wl1.1_ssid` and
`wl1.1_bss_enabled`.

## 3. DMZ pointed at a device

**Patch:** `dmz_ipaddr` becomes the current subnet plus `.120`.

**Expected:** one warning, `dmz-open`, naming that address and explaining that every unsolicited
inbound port goes there. A port test for a port no forward claims now reports the DMZ path instead of
a drop, and is reachable only if a device holds that address and is online.

**Way back:** clear `dmz_ipaddr` or set it to `0.0.0.0`.

## 4. Router page exposed to the internet

**Patch:** `misc_http_x` to `1`, `http_wanport` to `8443`.

**Expected:** one warning, `wan-admin`: the router's web page answers from the internet on port 8443.
The derived reality object records `adminPortReachableFromWan: 8443`, and the overview's exposure
counts change. Nothing is actually exposed by the sandbox.

**Way back:** set `misc_http_x` to `0`.

## 5. Turn the wireless off

**Patch:** `wl0_radio`, `wl1_radio` and `wl2_radio` to `0`.

**Expected:** only wired devices stay online. The admin laptop is wireless, so the page becomes
unreachable with the reason "The wireless network this device uses is off or hidden behind a disabled
radio." No diagnostic error is raised: the sandbox does not have a code for "you just turned off the
network you are standing on", because on hardware that is exactly the mistake the firmware cannot
warn you about in time.

**Way back:** undo. Note that you cannot reach the wireless page while it is applied, which is why
the rescue console exists.

## 6. DHCP server off

**Patch:** `dhcp_enable_x` to `0`, `dhcp_enable` to `0`.

**Expected:** the internet chip stays green, because WAN state is independent. Every device goes
offline, because `shouldBeOnline` requires the DHCP server. The lease table empties. The
administration page, however, stays reachable: the admin reachability test checks the address, the
radio, the firewall and `fw_enable_x`, and does not require the DHCP server. That asymmetry is worth
knowing. The house is dark, and you can still log in to fix it.

**Way back:** undo, or turn DHCP back on from a device that still has a static address.

## 7. Pool that swallows the router

**Patch:** `dhcp_start` becomes the router address, `dhcp_end` becomes `192.168.<third octet>.200`.

**Expected:** one error, `router-ip-in-pool`. The apply is still allowed, because the condition is a
diagnostic rather than a validation refusal; the health state becomes broken and the rescue badge
appears. This is the most interesting scenario for understanding the difference between validation
and diagnostics: the values are well formed, and the configuration is still wrong.

**Way back:** move the pool start above the router address.

## 8. Same channel twice

**Patch:** `wl0_channel` to `6`, `wl1_channel` to `36`, `wl2_channel` to `36`.

**Expected:** no diagnostic. The scenario sets both 5 GHz radios to channel 36, and the duplicate check
keys on the radio's band label plus its channel. The labels are `5G` and `5G-2`, so the two entries
never share a key and the warning does not appear. The channels do change, and both radios stay
online. Two 5 GHz radios on the same channel is a real overlap, and the current check does not catch
it; that gap is listed as not built in the feature status page.

**Way back:** undo. Setting one radio to automatic (`0`) or another channel avoids the overlap on
hardware, even though the sandbox does not report it.

## Practising with intent

A short exercise that covers most of the model:

1. Take a snapshot.
2. Apply scenario 5 and watch the admin notice. Try to reach Wireless, fail, then use the rescue
   console.
3. Undo. Confirm the household returns.
4. Apply scenario 7. Read the diagnostics, then fix only the pool start value and watch the error
   clear without touching anything else.
5. Restore the snapshot. Compare History: the restore is its own entry, and the scenario entries are
   still there.

That sequence teaches the three separate mechanisms: reachability, diagnostics and history. They are
independent on purpose, and they are the three things a person needs when a real change goes wrong.

## What the lab does not teach

It does not teach timing, radio behaviour or client behaviour. A real guest network that is not
isolated leaks because of layer 2 forwarding, not because a warning appeared. The scenario gives you
the configuration state; the consequence is described, not simulated. Read the limits article before
drawing conclusions about hardware.
