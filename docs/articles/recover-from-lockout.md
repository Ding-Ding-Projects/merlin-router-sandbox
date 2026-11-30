---
title: Recover from a lockout
summary: The four conditions that make the administration page unreachable, the three routes back, and why one of them drops the values the firmware computes.
group: safety
category: Recovery
order: 7
updated: 2026-11-30
lang: en
translation: recover-from-lockout.zh-HK.md
---

# Recover from a lockout

A lockout means the page you were using no longer answers. In the sandbox that is a modelled state,
not a broken server: the process is fine, your browser is fine, and the simulated laptop simply
cannot reach the router any more. This page lists the exact conditions, then the three ways back.

## The exact conditions

`simulate` sets `admin.reachable` only when all four of these hold:

1. The admin device has an address, and that address is inside the subnet defined by `lan_ipaddr` and
   `lan_netmask`.
2. The admin device has a network to join: its radio is enabled and its basic service set is
   enabled.
3. No firewall rule blocks the device. A blocked device is one whose MAC appears in
   `fw_lw_enable_x<1-16>` or `fw_wl_enable_x<1-16>`.
4. `fw_enable_x` is on.

When any condition fails, the overview shows a red notice and the rescue console explains which one.
The reason strings come straight from the engine:

- Address outside the subnet: "The router moved to 10.0.51.1/24 and this device still holds
  192.168.50.42."
- No network: "The wireless network this device uses is off or hidden behind a disabled radio."
- Blocked: "A firewall rule blocks this device."
- Firewall off: "The router is in a state where its web page is not answering."

That last one surprises people. Turning the firewall off makes the administration page unreachable in
this model, because reachability is defined as passing the firewall. It is a modelling choice, and it
is worth knowing before you turn the firewall off to "see if that helps".

## Before you fix anything

Read the notice. It names the cause, and the fix depends on it:

| Cause | Do not do this | Do this |
| --- | --- | --- |
| Router address moved | Reset | Renew the device address, or undo |
| Radio turned off | Reset | Undo, or turn the radio back on from a wired device |
| Device blocked by a rule | Reset | Undo, or clear the rule |
| Firewall off | Reset | Undo |

A reset works for all four, and it is also the route that loses the most state. Use it last.

## Route 1: renew this device's address

**Rescue**, then **Renew this device's address**.

The sandbox keeps the admin device at the address it already holds until it renews. Renewing asks
`simulate` for the suggested address in the current subnet (offset 42) and stores it as the admin
lease. If the LAN moved and the pool is sane, one click brings the page back.

This is the closest analogue to what you would do on hardware: release and renew the client lease, or
unplug and replug the cable, or rejoin the wireless network.

## Route 2: undo the last change

**Rescue**, then **Undo last change**.

`undoLast` looks for the most recent history entry of kind `apply` that actually changed something,
takes each before value, and applies them as a new entry of kind `undo`. Because the undo is itself an
apply, you can undo the undo. Two undos return you to where you were.

This is the sandbox's best trick and the one a real router cannot offer. On hardware, a wrong LAN
address means a cable, a static address on a laptop, or the reset button.

The undo only covers the most recent apply with changes. A scenario, an import or a restore is also
recorded, but the undo looks specifically for `apply` entries. If you applied three patches, undo
walks back one at a time.

## Route 3: factory reset

**Rescue**, then **Factory reset**.

This rebuilds the settings from the firmware's defaults table. Read the next section before using it.

## The reset caveat

`factoryReset` calls `seedFromProfile`, which returns only the values the defaults table contains.
The firmware-computed values that `runtimeDefaults` supplies at creation time are not re-seeded. After
a reset you should expect:

- No radios in the wireless view, because `wl0_ssid` and its siblings are gone and a radio only
  exists when its keys do.
- A DHCP pool error, because the LAN derivation falls back to `192.168.50.1` with a pool start equal
  to the network address and an empty pool end.
- An empty household, because devices derive their addresses from the subnet.

Recreating the sandbox restores everything. The reset is still the right last resort for a state you
cannot reason about, but it is not a clean "back to new" in the current build. This is recorded in the
feature status page as not built, not as intended behaviour.

## Prevention

Three habits remove most lockouts:

1. **Snapshot before a LAN change.** The snapshot stores the whole NVRAM map and can be restored even
   after a reset, because snapshots live outside the reset path.
2. **Change the address and the pool together.** One patch, one revision, one undo.
3. **Test with the quiet hours of the house in mind.** A real LAN move disconnects everyone,
   including anyone on a call.

## If you are locked out of a real router

The sandbox cannot help directly, but the shape of the answer is the same:

- Try the new address directly if you know it.
- Give the client a static address in the new subnet and connect again.
- Hold the reset button to return to factory defaults, then restore your last backup.
- If the router has a rescue or recovery mode, that is usually the next step after a failed firmware
  write rather than a wrong LAN address.

The sandbox's three routes exist because they are the three things you wish you had at that moment.
Use them here so that the real one is less frightening.
