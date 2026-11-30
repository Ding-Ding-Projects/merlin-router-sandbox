// The simulated household behind the router, and the reachability rules that
// make a change observable: an address move, an SSID rename, a firewall block
// and a DMZ all produce a result the person can see instead of a saved form.

import { isIpv4, ipv4ToInt, subnetContains } from "./nvram.mjs";
import { deriveAll } from "./derive.mjs";

export const DEVICE_CAST = [
  { id: "pixel", name: "Pixel 9", kind: "phone", link: "wifi", band: "wl1", vendor: "Google", baseline: 2.4 },
  { id: "iphone", name: "iPhone 16", kind: "phone", link: "wifi", band: "wl1", vendor: "Apple", baseline: 3.1 },
  { id: "laptop", name: "Work Laptop", kind: "laptop", link: "wifi", band: "wl1", vendor: "Lenovo", baseline: 8.2 },
  { id: "macbook", name: "MacBook Air", kind: "laptop", link: "wifi", band: "wl3", vendor: "Apple", baseline: 6.4 },
  { id: "tv", name: "Living Room TV", kind: "tv", link: "wired", band: null, vendor: "LG", baseline: 14.0 },
  { id: "console", name: "Game Console", kind: "console", link: "wired", band: null, vendor: "Sony", baseline: 22.5 },
  { id: "nas", name: "NAS", kind: "storage", link: "wired", band: null, vendor: "Synology", baseline: 31.0 },
  { id: "printer", name: "Printer", kind: "printer", link: "wifi", band: "wl0", vendor: "Brother", baseline: 0.1 },
  { id: "doorbell", name: "Doorbell", kind: "camera", link: "wifi", band: "wl0", vendor: "Reolink", baseline: 1.8 },
  { id: "thermostat", name: "Thermostat", kind: "iot", link: "wifi", band: "wl0", vendor: "Ecobee", baseline: 0.05 },
  { id: "tablet", name: "Kitchen Tablet", kind: "tablet", link: "wifi", band: "wl1", vendor: "Samsung", baseline: 1.1 },
  { id: "guest-phone", name: "Guest Phone", kind: "phone", link: "guest", band: "wl1", vendor: "Xiaomi", baseline: 1.6 },
];

// A small deterministic hash so a sandbox keeps the same MAC addresses and
// traffic pattern across restarts without storing them.
function hash(input) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function deviceMac(seed, id) {
  const h = hash(`${seed}:${id}`);
  const bytes = [0x02, (h >> 24) & 0xff, (h >> 16) & 0xff, (h >> 8) & 0xff, h & 0xff, (h >> 4) & 0xff];
  return bytes.map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(":");
}

function hostOffset(seed, id, size) {
  const h = hash(`${seed}:ip:${id}`);
  // Keep the first handful of addresses for infrastructure.
  return 10 + (h % Math.max(1, Math.min(size - 20, 200)));
}

export function buildDevices(seed, config) {
  const lan = config.lan;
  const sizes = lan.subnet?.size ?? 256;
  return DEVICE_CAST.map((device) => {
    const mac = deviceMac(seed, device.id);
    const reservation = Object.entries(config.nvram ?? {}).find(
      ([key, value]) => /^dhcp_staticlist/.test(key) && String(value).toUpperCase().includes(mac),
    );
    const ip = reservation
      ? String(reservation[1]).toUpperCase().split("<")[1] ?? null
      : lan.subnet
        ? offsetToIp(lan.subnet.network, hostOffset(seed, device.id, sizes))
        : null;
    return {
      ...device,
      mac,
      ip,
      static: Boolean(reservation),
      online: false,
      rssi: null,
      rx: 0,
      tx: 0,
      connectedAt: null,
      blocked: false,
    };
  });
}

function offsetToIp(network, offset) {
  if (!isIpv4(network)) return null;
  const value = (ipv4ToInt(network) + offset) >>> 0;
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".");
}

// The machine the sandbox itself represents: the person's own device, which is
// the one that can lose the router's web page when the LAN address moves.
export function adminDevice(seed, config) {
  const lan = config.lan;
  const devices = buildDevices(seed, config);
  const admin = devices.find((d) => d.id === "laptop") ?? devices[0];
  return { ...admin, ip: lan.subnet ? offsetToIp(lan.subnet.network, 42) : admin.ip, link: "wifi", band: "wl1" };
}

export function radioFor(device, config) {
  if (!device.band) return null;
  return config.radios.find((r) => r.unit === device.band) ?? null;
}

function networkFor(device, config) {
  const radio = radioFor(device, config);
  if (!radio) return null;
  if (device.link === "guest") {
    return radio.guests.find((guest) => guest.enabled) ?? null;
  }
  return radio.bssEnabled && radio.enabled ? radio : null;
}

// Decides which devices can join and what each one sees.
export function simulate(seed, nvram, previous, adminLease = null) {
  const config = { ...deriveAll(nvram), nvram };
  const devices = buildDevices(seed, config);
  const admin = adminDevice(seed, config);
  // A device keeps the address it already holds until it renews or rejoins.
  if (adminLease?.ip) admin.ip = adminLease.ip;
  const wan = config.wan;
  const internet = wan.enabled && wan.missing.length === 0;

  const online = devices.map((device) => {
    const network = device.link === "wired" ? true : Boolean(networkFor(device, config));
    const prior = previous?.devices?.find((d) => d.id === device.id);
    // A device keeps the address it already holds. Moving the LAN therefore takes
    // the household offline until each device renews, which is the whole lesson.
    if (prior?.ip && !subnetContains(config.lan.ip, config.lan.mask, prior.ip)) {
      device.ip = prior.ip;
      device.stale = true;
    }
    const hasIp = Boolean(device.ip && subnetContains(config.lan.ip, config.lan.mask, device.ip));
    const shouldBeOnline = internet && network && hasIp && config.lan.dhcp.enabled;
    const jitter = (hash(`${seed}:${device.id}:${previous?.tick ?? 0}`) % 100) / 100;
    const rx = shouldBeOnline ? Number((device.baseline * (0.6 + jitter)).toFixed(3)) : 0;
    return {
      ...device,
      online: shouldBeOnline,
      stale: Boolean(device.stale),
      rssi: device.link === "wired" ? null : shouldBeOnline ? -(38 + (hash(`${seed}:${device.id}:rssi`) % 40)) : null,
      rx: Number(((prior?.rx ?? 0) + rx).toFixed(2)),
      tx: Number(((prior?.tx ?? 0) + rx * 0.18).toFixed(2)),
      connectedAt: shouldBeOnline ? prior?.connectedAt ?? Date.now() - (hash(`${seed}:${device.id}:up`) % 3_600_000) : null,
    };
  });

  const leases = online
    .filter((device) => device.online && !device.static)
    .map((device) => ({
      mac: device.mac,
      hostname: device.name.replace(/\s+/g, "-").toLowerCase(),
      ip: device.ip,
      expiresAt: Date.now() + config.lan.dhcp.lease * 1000,
      static: false,
    }));

  const adminRadio = radioFor(admin, config);
  const adminNetwork = networkFor(admin, config);
  const adminReachable =
    Boolean(admin.ip && subnetContains(config.lan.ip, config.lan.mask, admin.ip)) &&
    Boolean(adminNetwork) &&
    !deviceBlocked(admin, config) &&
    config.firewall.enabled;

  return {
    config,
    suggestedAdminIp: adminDevice(seed, config).ip,
    tick: (previous?.tick ?? 0) + 1,
    devices: online,
    admin: {
      ...admin,
      ip: admin.ip,
      reachable: adminReachable,
      reason: adminReachable
        ? null
        : !admin.ip || !subnetContains(config.lan.ip, config.lan.mask, admin.ip)
          ? `The router moved to ${config.lan.ip}/${config.lan.prefix ?? "?"} and this device still holds ${admin.ip}.`
          : !adminNetwork
            ? "The wireless network this device uses is off or hidden behind a disabled radio."
            : deviceBlocked(admin, config)
              ? "A firewall rule blocks this device."
              : "The router is in a state where its web page is not answering.",
    },
    internet,
    totals: {
      online: online.filter((d) => d.online).length,
      rx: Number(online.reduce((sum, d) => sum + d.rx, 0).toFixed(2)),
      tx: Number(online.reduce((sum, d) => sum + d.tx, 0).toFixed(2)),
    },
  };
}

export function deviceBlocked(device, config) {
  if (config.firewall.dmz === device.ip) return false;
  return config.firewall.rules.some(
    (rule) => rule.remote === device.mac || rule.local === device.mac,
  );
}

// A port test answers the way the router would: a forward wins, then the DMZ,
// then nothing.
export function testInbound(simulation, { port, proto = "tcp" }) {
  const forwards = simulation.config.firewall.forwards.filter((f) => f.enabled);
  const match = forwards.find((forward) => portMatches(forward.port, Number(port), proto, forward.proto));
  if (match) {
    const target = simulation.devices.find((d) => d.ip === match.ipaddr);
    return {
      reachable: Boolean(target?.online),
      path: `port forward "${match.name || `rule ${match.index}`}" to ${match.ipaddr}`,
      target: target?.name ?? null,
    };
  }
  const dmz = simulation.config.firewall.dmz;
  if (dmz) {
    const target = simulation.devices.find((d) => d.ip === dmz);
    return { reachable: Boolean(target?.online), path: `DMZ to ${dmz}`, target: target?.name ?? null };
  }
  return { reachable: false, path: "no rule matches, so the packet is dropped", target: null };
}

function portMatches(spec, port, proto, ruleProto) {
  if (String(ruleProto ?? "").toLowerCase().includes(proto) === false && ruleProto && ruleProto !== "both") {
    return false;
  }
  if (!spec) return false;
  for (const part of String(spec).split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (trimmed.includes(":")) {
      const [from, to] = trimmed.split(":").map(Number);
      if (port >= from && port <= to) return true;
    } else if (Number(trimmed) === port) return true;
  }
  return false;
}

export function healthSummary(simulation) {
  const errors = simulation.config.diagnostics.filter((d) => d.level === "error");
  const warnings = simulation.config.diagnostics.filter((d) => d.level === "warning");
  return {
    state: errors.length ? "broken" : warnings.length ? "attention" : "healthy",
    errors: errors.length,
    warnings: warnings.length,
    internet: simulation.internet,
    adminReachable: simulation.admin.reachable,
    online: simulation.totals.online,
  };
}

export function subnetMoveWarning(before, after) {
  if (!before?.lan?.subnet || !after?.lan?.subnet) return null;
  if (before.lan.ip === after.lan.ip && before.lan.mask === after.lan.mask) return null;
  const stillInside =
    subnetContains(after.lan.ip, after.lan.mask, before.lan.ip) && subnetContains(before.lan.ip, before.lan.mask, after.lan.ip);
  return {
    from: `${before.lan.ip}/${before.lan.prefix}`,
    to: `${after.lan.ip}/${after.lan.prefix}`,
    sameSubnet: stillInside,
    message: stillInside
      ? `The router address changes to ${after.lan.ip}; a device on the old address reaches it only after renewing its lease.`
      : `The router leaves ${before.lan.subnet.network}/${before.lan.prefix} for ${after.lan.subnet.network}/${after.lan.prefix}; every device holding an old address loses the router until it renews or rejoins.`,
  };
}




