---
title: Understand what the sandbox does not simulate
summary: A complete list of the gaps, from client re-authentication and NAT to the encrypted backup format and the parts of the interface that are still missing, with what the model does instead.
group: reference
category: Limits
order: 6
updated: 2026-11-30
lang: en
---

# Understand what the sandbox does not simulate

Every model is smaller than the thing it describes. The useful question is not whether there are
gaps, but whether you know where they are. This page lists every gap the engine has, in the order a
person is likely to meet one, and says what the sandbox does instead. Anything on this page is also
listed in the feature status page as not built when it is a missing capability rather than a
deliberate simplification.

## Wireless

**Client re-authentication.** A device is online in the model when the internet is up, its radio and
basic service set are enabled, its address is inside the current subnet, and DHCP is on. The
passphrase is not part of that test. Change `wl1_wpa_psk` and the modelled household stays connected.
Real clients do not: they hold the old key and fail the handshake. The sandbox cannot tell you which
of your devices will need the new password typed in, which is usually the slowest part of the job.

**Radio frequency behaviour.** There is no signal propagation, no interference and no rate
adaptation. Received signal strength is a deterministic number derived from the sandbox seed:
`-(38 + hash % 40)` dBm for wireless devices, nothing for wired ones. Throughput is a baseline
multiplied by a seeded jitter factor. Moving a device closer does nothing, because there is no
"closer".

**Regulatory domains.** The channel lists in `derive.mjs` are a fixed model of what each band offers,
not a reading of the configured region. A channel the sandbox accepts may be refused by hardware in
your country.

**WPS, MAC filtering and RADIUS.** `wl<unit>_macmode` and the RADIUS keys are stored and displayed.
No client is ever refused because of them.

## Network

**No DHCP protocol.** The lease table is derived, not served. `expiresAt` is computed as now plus
`dhcp_lease` seconds for display, and nothing reclaims an address when it passes. A lease always
looks fresh.

**No NAT, no conntrack, no packet path.** `testInbound` walks the rule table and returns the decision
the firmware would make. Nothing is forwarded, and no connection state exists. A service that is not
listening, a provider that blocks the port, or a carrier-grade NAT in front of you will all defeat a
correct rule, and the sandbox cannot see any of them.

**No IPv6 model.** `ipv6_fw_enable` and related keys are stored like any other key. No address is
derived from them, and no diagnostic mentions them.

**One administrative device.** The machine you administer from is modelled as a single wireless
laptop. It has no name you choose, no wired option, and no second admin device. Its address is the
address at offset 42 in the current subnet, or the address it already holds if the LAN moved and it
has not renewed.

**No routing table, DNS or NTP.** Static routes, DDNS and NTP keys can be edited in the settings
browser. Nothing resolves, nothing synchronises, and `tz-missing` only reports whether a time zone
string exists.

## Firewall and services

**No stateful inspection.** `fw_enable_x`, `fw_dos_x` and `fw_log_x` are modelled as flags. DoS
protection and packet logging have no behaviour behind them.

**URL and keyword filters are inert.** The lists are split on `<` and newlines and shown. No
simulated request is ever filtered.

**No VPN.** OpenVPN and WireGuard settings are editable and derived into a readable summary. No
tunnel is built, no key material is generated, and no peer handshakes.

**No QoS enforcement.** `qos_enable`, the bandwidth ceilings and the four priority rules are stored.
Traffic numbers are not shaped by them.

**No parental schedule enforcement.** `MULTIFILTER_*` entries are listed. No device is blocked at a
scheduled hour.

**USB, Samba, FTP, AiMesh, DDNS and the rest of the 405 firmware pages** are recorded in
`source-data/merlin/pages.json` for reference. The sandbox has no view and no model for them.

## Data and persistence

**No encrypted Merlin backup.** The firmware's own settings file is encrypted. The sandbox reads and
writes three plaintext formats only: an NVRAM text file, a shell script, and its own JSON. None of
them is accepted by the firmware's restore page.

**No real router connection.** There is no SSH client, no HTTP client to hardware, no serial support.
The sandbox never contacts a router. Exports are text for a person to review and carry across.

**No firmware execution.** The engine is JavaScript that reproduces the settings model. It does not
run compiled firmware, a kernel, or a network stack, so a behaviour that lives only in compiled code
is out of reach even when the setting is modelled.

## Reset and profile behaviour

Factory reset rebuilds the settings from the defaults table and then merges `runtimeDefaults` back
in, so the firmware-computed keys (`wl0_ssid`, `lan_ipaddr`, `dhcp_start`, `dhcp_end` and the rest)
return with the table values. History, snapshots and the owner account survive, and the reset is
recorded as a `factory-reset` entry.

Two details remain:

- The admin device keeps the lease it already held across a reset. If the restored subnet does not
  contain that address, the page is unreachable until you renew the device address.
- Switching the model profile is available through `POST /api/sandbox/profile`, but no screen
  exposes it. It also rebuilds the map the same way, and the rebuilt `baseline` does not carry the
  `derivedKeys` list, so the settings table stops marking derived rows until the sandbox is
  recreated.

## Access and deployment

**No TLS.** The server speaks plain HTTP. Run it behind a reverse proxy with a certificate if it is
reachable by anything other than your own machine, and do not expose it to the internet.

**No CSRF token.** State-changing requests rely on the session cookie being `HttpOnly` and
`SameSite=Lax`, plus the API requiring JSON bodies. That is reasonable for a local tool and not a
substitute for a token on a shared host.

**No multi-user model.** One owner account, created by the first person to finish setup. There are no
roles, no viewers and no second administrator.

**Rate limiting is per address.** Eight failed attempts within fifteen minutes block sign-in from
that address until the window passes. The counter is stored in `data/auth.json` and cleared by a
successful sign-in.

## How to use a limit honestly

When you are about to rely on something the sandbox showed you, ask which side of this page it is on.
Key names, validation, diagnostics and the rule order are modelled faithfully and transfer to
hardware. Timing, radio behaviour, client behaviour and anything involving a packet are not. A
rehearsal here can save you from a wrong key or a bad pool. It cannot promise that the television
will reconnect.
