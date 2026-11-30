---
title: Change your Wi-Fi password without losing your devices
summary: Which NVRAM keys hold the wireless password, what the sandbox validates, and what the model cannot show you about clients that must rejoin.
group: everyday
category: Wireless
order: 1
updated: 2026-11-30
lang: en
translation: change-wifi-password.zh-HK.md
---

# Change your Wi-Fi password without losing your devices

Changing a wireless password is a two minute job on the router and an afternoon of reconnecting
everything else. The sandbox lets you do the first half safely and shows you the second half as a
model, but it is honest about where the model stops. This page covers the keys, the validation, the
order to work in, and the exact point where a real household behaves differently from the sandbox.

## Where the password actually lives

Asuswrt-Merlin stores one passphrase per radio, not one per router. The names follow the radio
number:

| Radio | Network name key | Password key | Security mode key |
| --- | --- | --- | --- |
| 2.4 GHz | `wl0_ssid` | `wl0_wpa_psk` | `wl0_auth_mode_x` |
| 5 GHz | `wl1_ssid` | `wl1_wpa_psk` | `wl1_auth_mode_x` |
| 5 GHz-2 | `wl2_ssid` | `wl2_wpa_psk` | `wl2_auth_mode_x` |
| 6 GHz | `wl3_ssid` | `wl3_wpa_psk` | `wl3_auth_mode_x` |

Guest networks add a dot and a slot number: `wl1.1_ssid`, `wl1.1_wpa_psk`,
`wl1.1_auth_mode_x`, `wl1.1_ap_isolate`. Each radio has three guest slots (`wl0.1` to `wl0.3`, and
so on). A radio only appears in the sandbox when its keys exist, so a settings map without the `wl*`
keys shows no wireless at all.

The firmware's defaults table sets `wl0_auth_mode_x` to `0` on every radio and provides no
passphrase, so a fresh sandbox starts with four open networks. That is not a sandbox choice: it is
what the table says, and it is why Overview lists four open-network warnings at boot. The mode you
want is usually `6`, WPA2/WPA3-Personal, or `5`, WPA3-Personal. The numeric values are:

| Value | Mode | Offered in the interface |
| --- | --- | --- |
| `0`, `1` | Open | `0` is |
| `2` | WPA2-Personal | yes |
| `3` | WPA/WPA2-Personal | yes |
| `4` | WPA2-Enterprise | yes |
| `5` | WPA3-Personal | yes |
| `6` | WPA2/WPA3-Personal | yes |
| `8` | WPA3-Enterprise | no, key edit only |
| `9` | OWE | no, key edit only |

## What the sandbox will refuse

Validation runs before anything is applied, in `validateValue` in `server/engine/nvram.mjs`. For a
wireless password the rules are:

- A value between 8 and 64 characters. `open`, `none` and an empty string are treated as "no
  password" and are allowed through, because an open network is a legitimate firmware state.
- The key must match the pattern used for passphrases: `wpa_psk`, `wl<number>_key` or
  `_passphrase`. `wl1_wpa_psk` matches, so the length rule applies to it.
- A network name must be 1 to 32 bytes of UTF-8. Byte length, not character count, so a name built
  from multi-byte characters runs out sooner than expected.
- Control characters are refused in any value, apart from tab, newline and carriage return, which
  the current check does not catch.

If a value fails, the apply dialog lists the key and the exact reason and applies nothing at all.
Validation is all or nothing per patch.

## The order that works

1. Open **Wireless** in the sandbox.
2. Change `wl1_wpa_psk` (5 GHz) first if most of your devices use 5 GHz. Set the security mode to `6`
   (WPA2/WPA3-Personal) or `5` (WPA3-Personal) in the same patch, because the factory state is `0`,
   which is open.
3. Change the same password on every radio you actually use. The sandbox does not synchronize them
   for you, and neither does the firmware.
4. Watch the apply preview: it lists every changed key with its before and after value, plus any
   diagnostics that would appear afterwards.
5. Apply, then open **Overview** and confirm the SSID list still shows the networks you expect.

Changing a password does not move the router address, so it cannot lock you out of the
administration page. Changing an SSID is different: your own laptop treats a renamed network as a
new network, and on a real router you may need to rejoin before you can reach the page again.

## What the sandbox shows, and what it does not

In the model, a device is online when five things hold: the internet is up, the radio it uses is
enabled, that radio's basic service set is enabled, its address is inside the current LAN subnet,
and the DHCP server is on. The wireless passphrase is not one of those five conditions. That means
the modelled household reconnects instantly after a password change.

That is a deliberate simplification and it is the most important limit to understand on this page.
A real client stores the old key, fails the four-way handshake after you change it, and stays off
the network until somebody types the new password on the device itself. The sandbox cannot show you
which of your devices will be annoying about it.

Two related limits:

- The sandbox does not model a client that is refused because of a MAC filter (`wl<unit>_macmode`
  and the filter list are stored but not evaluated against the household).
- It does not model WPS, so the WPS button cannot be used as a shortcut back onto a network you just
  changed.

## Guest networks are the easy mistake

The **Add guest** button in the sandbox creates a guest network with `ap_isolate` set to `0`, which
means guests are not isolated from the main network. That is exactly what the firmware's own
defaults do, and the sandbox says so: as soon as the guest network is enabled and not isolated, the
diagnostics list gains a warning with the code `wifi-guest-not-isolated-wl1` (the radio suffix
changes with the band).

If you are changing a guest password because the guest network was too open, set
`wl1.1_ap_isolate` to `1` in the same patch. One apply, one revision, one undo if you dislike it.

## Checking your work

Open **Overview**. The diagnostics panel is derived from the current settings every time the page is
read, so it always describes the state you are in now, not the state you were in when you applied.
For a password change you are looking for an empty list, or only informational entries. A warning
about a short password means some radio still has a value shorter than eight characters. A warning
about an open network means some radio has `auth_mode_x` set to `0` or `1`.

If the change was wrong, **Rescue** offers **Undo last change**, which applies the previous
values as a new revision. History keeps both, so you can see the password change and the undo as
separate entries.

## On real hardware

The same keys exist on a Merlin router. The safe sequence is: take a settings backup first, change
one radio, rejoin one client to prove it works, then change the rest. The sandbox can rehearse the
key values and the validation, and it cannot rehearse the part where the television refuses to
accept a new password without being unplugged.
