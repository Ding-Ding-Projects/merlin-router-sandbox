---
title: Move the router address and survive it
summary: What changes when lan_ipaddr moves, why every device keeps its old address, and the exact sequence that leaves you with a working page.
group: network
category: Network
order: 3
updated: 2026-11-30
lang: en
---

# Move the router address and survive it

Changing the router address is the classic way to lock yourself out of a router. The page you were
using is served by the address you just changed. Every device in the house still holds an address
from the old subnet, so nothing can reach the new one until a lease expires or a device rejoins. The
sandbox reproduces that, which makes it a good place to rehearse.

## What the three settings mean

| Key | Meaning | Typical value |
| --- | --- | --- |
| `lan_ipaddr` | The router's own address on the LAN | `192.168.50.1` |
| `lan_netmask` | The subnet mask | `255.255.255.0` |
| `dhcp_start` | First address the DHCP pool may hand out | `192.168.50.2` |
| `dhcp_end` | Last address the DHCP pool may hand out | `192.168.50.254` |
| `dhcp_lease` | Lease time in seconds | `86400` |
| `dhcp_enable_x` | Whether the DHCP server runs | `1` |

`deriveLan` turns those into the numbers the interface shows: network address, broadcast address,
usable range, size, and whether the pool is inside the subnet. Two mistakes are errors, not
warnings:

- `dhcp-pool-outside-subnet`: the pool start or end is outside the subnet defined by the address and
  mask, so clients get no address.
- `router-ip-in-pool`: the router's own address sits inside the pool, so the router can hand its own
  address to a client.

Either one blocks an apply, because validation returns errors and the editor applies nothing when
there are errors.

## Why devices keep the old address

In `simulate`, a device keeps the address it already holds until it renews or rejoins. If that
address is outside the new subnet, it is marked stale and stays offline. The consequence is visible
immediately: the household drops off, and the simulated laptop you administer the router from keeps
its old address too, so the administration page becomes unreachable.

The move is described before you commit. `subnetMoveWarning` compares the before and after state and
returns one of two sentences:

- Same subnet, different address: "The router address changes to 192.168.60.1; a device on the old
  address reaches it only after renewing its lease."
- Different subnet: "The router leaves 192.168.50.0/24 for 192.168.60.0/24; every device holding an
  old address loses the router until it renews or rejoins."

The apply preview shows that sentence with a warning or error style depending on which case applies.

## The sequence that leaves you working

1. **Take a snapshot.** Open **History** and press **Take a snapshot**. It costs one click and gives
   you a named state to return to.
2. **Change the address, the mask and both pool ends in one patch.** If you move to `192.168.60.1`,
   set `dhcp_start` to `192.168.60.2` and `dhcp_end` to `192.168.60.254`. A pool left behind is the
   most common way to turn a planned move into an outage.
3. **Read the preview.** You want the address-change notice to describe the move you intended, and
   no red diagnostics.
4. **Apply.** The revision counter goes up and the overview shows the new address.
5. **Renew this device's address.** The rescue console has **Renew this device's address**, which
   asks the model for a fresh address in the current subnet. On a real router the equivalent is
   disconnecting and reconnecting the client, or waiting for the lease to expire.
6. **Confirm.** The overview should show the admin device reachable again, and devices should come
   back as they pick up addresses.

## What if you skipped step 5 and cannot reach the page

That is the lockout, and it has its own article: [Recover from a
lockout](recover-from-lockout.html). The short version is that the sandbox offers three routes the
firmware does not: renew the lease, undo the last change, or reset.

## If you need to start over

Factory reset rebuilds the settings from the firmware's defaults table and then re-seeds the values
the firmware computes at first boot, so `wl0_ssid`, `lan_ipaddr`, `dhcp_start` and `dhcp_end` come
back with the rest. After a reset you should see four radios, a `192.168.50.1` router and a pool of
`.2` to `.254`, exactly as a fresh sandbox starts.

History and snapshots survive a reset, and the reset itself appears in History as a `factory-reset`
entry. The admin device also keeps the lease it already held, so if the restored subnet is not the
one that address belongs to, use **Renew this device's address** once. That is the only step a reset
does not do for you.

## Choosing an address range

Three practical rules:

- Avoid `192.168.0.x` and `192.168.1.x` if you might connect to another network that uses them. A
  VPN into an office that also uses `192.168.1.x` will not route.
- Avoid ranges that a provider's equipment already uses on the WAN side. Double NAT is not fatal,
  but the same subnet on both sides is.
- Keep the router near the bottom of the range and the pool away from it. The sandbox's runtime
  defaults do exactly that: router at `.1`, pool from `.2` to `.254`.

## Doing it on hardware

The same three keys exist on an Asuswrt-Merlin router. Change the LAN address and the DHCP pool in
the same page, apply, and expect the page to stop answering at the old address. Connect to the new
address directly, or release and renew the client lease. Have a physical route back: a cable, a
known static address on a laptop, or the reset button, because a real router has no undo.
