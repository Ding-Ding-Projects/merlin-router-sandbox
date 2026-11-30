---
title: Make a port forward that actually works
summary: The 32 virtual server slots, the exact key names, the order the router checks rules in, and why the built-in test says no for a UDP rule.
group: network
category: Firewall
order: 2
updated: 2026-11-30
lang: en
---

# Make a port forward that actually works

A port forward is a promise: anything arriving from the internet on this port belongs to that
machine inside the house. Most failed forwards are not firewall bugs. They are a wrong target
address, a protocol that does not match, a device that is not actually online, or a DMZ quietly
taking the traffic first. The sandbox models all four, and it lets you test the rule table without
opening anything.

## The keys behind the form

The firmware calls port forwards "virtual servers", and the settings use `vts_` names:

| Key | Meaning |
| --- | --- |
| `vts_enable_x` | Master switch. Must be `1` for any rule to count. |
| `vts_name<1-32>` | Rule label, shown in the table. |
| `vts_enable<1-32>` | Per-rule switch. Missing means enabled. |
| `vts_port_x<1-32>` | External port. `vts_port<1-32>` is read as a fallback. |
| `vts_ipaddr_x<1-32>` | Target address inside the LAN. `vts_ipaddr<1-32>` is a fallback. |
| `vts_proto_x<1-32>` | `TCP`, `UDP` or `BOTH`. Missing means TCP. |

There are 32 slots. The interface finds the first slot whose port and address are both empty and
offers that one for a new rule. Deleting a rule clears the name, port and address for that slot
rather than shifting the others, which keeps the numbering stable.

## Four steps, in this order

1. **Find the target first.** Open **Devices** and note the address of the machine that should
   receive the traffic. The sandbox derives device addresses from the sandbox seed and the current
   subnet, so they stay stable until the LAN address or netmask changes.
2. **Fill one slot.** On **Firewall**, use the new rule row: name, external port, target address and
   protocol. Keep the target inside the current subnet; an address outside it will never be found
   by the test.
3. **Apply and read the preview.** The apply dialog lists the changed keys, any diagnostics that
   appear afterwards, and the difference in the derived world. A forward that counts is reflected
   in the overview as one more open forward.
4. **Test it.** The **Test an inbound port** button on the firewall page sends a port number to the
   sandbox and reports the path the rule table took.

## How the test decides

`testInbound` in `server/engine/world.mjs` checks in a fixed order:

1. Look for an enabled forward whose port specification matches. If one matches, the packet goes to
   that rule's target, and the result is reachable only when that device is online.
2. Otherwise, if `dmz_ipaddr` is set, the packet goes to the DMZ target, again reachable only when
   that device is online.
3. Otherwise nothing matches and the packet is dropped.

The path is returned as a sentence the interface shows verbatim, for example
`port forward "NAS" to 192.168.50.24` or `no rule matches, so the packet is dropped`.

Two behaviours in that code are easy to miss:

- **Protocol matching is a substring test.** A rule protocol of `BOTH` matches both `tcp` and
  `udp`, and `TCP` matches a `tcp` test. A rule stored as `UDP` does not match a `tcp` test.
- **The interface always tests TCP.** The firewall view calls the test endpoint with a port and no
  protocol, and the endpoint defaults to `tcp`. A correctly stored UDP-only forward will therefore
  report "no rule matches" from the button. That is the test being narrow, not the rule being wrong.
  Send `{"port": 51820, "proto": "udp"}` to `POST /api/sandbox/test-port` to check a UDP rule.

## The range syntax that validation will not let you use

The matcher understands more than a single port. `portMatches` splits the stored specification on
commas and accepts either `8080` or `8080:8090`. Ranges and lists are real in the engine.

The validator does not agree. Any key containing `_port` is checked as a whole number between 0 and
65535, and `8080:8090` fails that check, so the patch is refused before the matcher ever sees it.
In the current build you can store one port per slot, which is also how most people use the form.
Ranges remain supported by the evaluation code and unreachable through the sandbox's own validation.

## Things that make a working rule look broken

- **The master switch is off.** `vts_enable_x` must be `1`. A rule can be perfectly filled in and
  still ignored.
- **The target is offline.** Reachability requires the device to be online in the model. A forward
  to a device that is blocked by a firewall rule, or that lost its address after a subnet move,
  reports unreachable even though the rule matched.
- **A DMZ is set.** The DMZ is checked after forwards, so it cannot steal a port a forward claims.
  It can still make unrelated ports reachable, which is why `dmz-open` is a warning diagnostic.
- **UPnP is on.** `upnp_enable_x` defaults to `1`, and the diagnostics list `upnp-off` only when it
  is turned off. With UPnP on, a real router's applications can create their own mappings, so the
  rule table is not the whole story on hardware.

## What this is not

The sandbox has no NAT table, no connection tracking and no packet path. `testInbound` evaluates the
same decision the firmware would make for a new inbound connection, and returns the answer. It does
not prove that a service is listening on the target, that the provider allows the port, or that a
carrier-grade NAT is in the way. Those are the failures that survive a correct rule, and no
simulator can rule them out for you.

## Before you do it for real

Publishing a port is a decision, not a configuration detail. Ask what the service is, who needs it,
and whether a VPN would do the job with less exposure. If the answer is still yes:

- Forward one port to one address, not a range to a subnet.
- Prefer a high external port over the well known one when the client lets you choose.
- Keep the administration page off the WAN side. `misc_http_x` should stay `0`; the sandbox raises
  `wan-admin` when it does not.
- Write down the rule. The sandbox's history and JSON export both give you a record of what you
  changed and when.
