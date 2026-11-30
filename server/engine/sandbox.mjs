// The sandbox itself: one router, its history, its snapshots and its exports.

import { randomUUID } from "node:crypto";
import { deriveAll, validatePatch } from "./derive.mjs";
import { PROFILES, loadProvenance, runtimeDefaults, RUNTIME_DEFAULTS_SOURCE, seedFromProfile } from "./nvram.mjs";
import { healthSummary, simulate, subnetMoveWarning, testInbound } from "./world.mjs";

const MAX_HISTORY = 500;
const MAX_SNAPSHOTS = 40;

export function createSandbox({ seed = randomUUID(), profile = "RT-BE88U", state } = {}) {
  if (state) return hydrate(state);
  const baseline = seedFromProfile(profile);
  const mac = bootstrapMac(seed);
  const runtime = runtimeDefaults({ mac, lanIp: baseline.values.lan_ipaddr ?? "192.168.50.1" });
  // The table wins where it has a row; the firmware-computed values fill the rest.
  const nvram = { ...runtime, ...baseline.values };
  const derivedKeys = Object.keys(runtime).filter((key) => !(key in baseline.values));
  const simulation = simulate(seed, nvram, null);
  const now = new Date().toISOString();
  return hydrate({
    schemaVersion: 1,
    seed,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    profile,
    nvram,
    baseline: {
      profile,
      rows: baseline.evaluatedRows,
      unresolvedConditions: baseline.unresolvedConditions,
      derivedKeys,
      derivedSource: RUNTIME_DEFAULTS_SOURCE,
      provenance: loadProvenance(),
    },
    history: [
      {
        id: randomUUID(),
        at: now,
        kind: "boot",
        reason: `Factory defaults from the firmware's own table (${PROFILES[profile]?.label ?? profile}).`,
        changes: [],
      },
    ],
    snapshots: [],
    adminLease: { ip: simulation.suggestedAdminIp, renewedAt: now },
    baselineSnapshot: { ...nvram },
    scenario: { name: null, appliedAt: null },
    world: { tick: simulation.tick, at: now },
    diagnosticsAtBoot: simulation.config.diagnostics,
  });
}

function bootstrapMac(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h >>>= 0;
  const bytes = [0x02, (h >> 24) & 0xff, (h >> 16) & 0xff, (h >> 8) & 0xff, h & 0xff, (h >> 4) & 0xff];
  return bytes.map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(":");
}

function hydrate(state) {
  return new Sandbox(state);
}

export class Sandbox {
  constructor(state) {
    this.state = state;
  }

  get seed() {
    return this.state.seed;
  }

  get nvram() {
    return this.state.nvram;
  }

  derived() {
    return deriveAll(this.state.nvram);
  }

  simulation() {
    return simulate(
      this.state.seed,
      this.state.nvram,
      this._lastSimulation ?? this.state.world ?? null,
      this.state.adminLease ?? null,
    );
  }

  // Everything the UI needs in one read.
  view({ testPort = null } = {}) {
    const simulation = this.simulation();
    this._lastSimulation = simulation;
    // Keep the leases across a restart so a moved LAN stays moved.
    this.state.world = {
      tick: simulation.tick,
      at: new Date().toISOString(),
      devices: simulation.devices.map(({ id, ip, rx, tx, connectedAt, stale }) => ({ id, ip, rx, tx, connectedAt, stale })),
    };
    const result = {
      schemaVersion: this.state.schemaVersion,
      seed: this.state.seed,
      profile: this.state.profile,
      profiles: Object.fromEntries(
        Object.entries(PROFILES).map(([key, value]) => [key, value.label]),
      ),
      createdAt: this.state.createdAt,
      updatedAt: this.state.updatedAt,
      revision: this.state.revision,
      nvram: this.state.nvram,
      config: simulation.config,
      health: healthSummary(simulation),
      world: {
        internet: simulation.internet,
        admin: simulation.admin,
        devices: simulation.devices,
        totals: simulation.totals,
        leases: simulation.devices
          .filter((device) => device.online && !device.static)
          .map((device) => ({ mac: device.mac, ip: device.ip, hostname: device.name })),
      },
      history: this.state.history.slice(-40).reverse(),
      snapshots: this.state.snapshots.map(({ nvram, ...rest }) => rest),
      changesSinceBoot: this.changesSinceBoot(),
      baseline: this.state.baseline,
      scenario: this.state.scenario,
    };
    if (testPort) result.portTest = testInbound(simulation, testPort);
    return result;
  }

  changesSinceBoot() {
    const baseline = this.state.baselineSnapshot ?? null;
    const source = baseline ?? null;
    if (!source) return this.state.history
      .filter((entry) => entry.kind === "apply")
      .flatMap((entry) => entry.changes.map((change) => ({ ...change, at: entry.at })));
    return Object.keys({ ...source, ...this.state.nvram })
      .filter((key) => (source[key] ?? "") !== (this.state.nvram[key] ?? ""))
      .map((key) => ({ key, before: source[key] ?? "", after: this.state.nvram[key] ?? "" }));
  }

  // A dry run: validate, and describe the world the patch would produce.
  preview(patch) {
    const { errors, normalized, diagnostics, candidate } = validatePatch(this.state.nvram, patch);
    if (errors.length) return { ok: false, errors };
    const before = this.derived();
    const after = deriveAll(candidate);
    const changes = Object.entries(normalized)
      .filter(([key, value]) => (this.state.nvram[key] ?? "") !== value)
      .map(([key, value]) => ({ key, before: this.state.nvram[key] ?? "", after: value }));
    const simulated = simulate(this.state.seed, candidate, this._lastSimulation ?? null, this.state.adminLease ?? null);
    return {
      ok: true,
      changes,
      diagnostics,
      before,
      after,
      simulation: {
        internet: simulated.internet,
        admin: simulated.admin,
        online: simulated.totals.online,
      },
      addressChange: subnetMoveWarning(before, after),
      diff: diffDerived(before, after),
    };
  }

  apply(patch, { reason = "Applied from the sandbox UI", kind = "apply" } = {}) {
    const preview = this.preview(patch);
    if (!preview.ok) return { ok: false, errors: preview.errors };
    if (!preview.changes.length) {
      return { ok: true, applied: 0, unchanged: true, view: this.view() };
    }
    const now = new Date().toISOString();
    this.state.nvram = { ...this.state.nvram, ...Object.fromEntries(preview.changes.map((c) => [c.key, c.after])) };
    this.state.revision += 1;
    this.state.updatedAt = now;
    this.state.history.push({
      id: randomUUID(),
      at: now,
      kind,
      reason,
      changes: preview.changes,
      revision: this.state.revision,
    });
    if (this.state.history.length > MAX_HISTORY) this.state.history.splice(0, this.state.history.length - MAX_HISTORY);
    this._lastSimulation = null;
    return {
      ok: true,
      applied: preview.changes.length,
      changes: preview.changes,
      addressChange: preview.addressChange,
      diagnostics: preview.diagnostics,
      view: this.view(),
    };
  }

  snapshot(label = "") {
    const now = new Date().toISOString();
    const snapshot = {
      id: randomUUID(),
      at: now,
      label: label || `Revision ${this.state.revision}`,
      revision: this.state.revision,
      nvram: { ...this.state.nvram },
    };
    this.state.snapshots.push(snapshot);
    if (this.state.snapshots.length > MAX_SNAPSHOTS) this.state.snapshots.shift();
    this.state.updatedAt = now;
    return { id: snapshot.id, at: now, label: snapshot.label, revision: snapshot.revision };
  }

  restore(snapshotId) {
    const snapshot = this.state.snapshots.find((entry) => entry.id === snapshotId);
    if (!snapshot) return { ok: false, error: "That snapshot no longer exists." };
    const before = { ...this.state.nvram };
    this.state.nvram = { ...snapshot.nvram };
    this.state.revision += 1;
    const now = new Date().toISOString();
    this.state.updatedAt = now;
    this.state.history.push({
      id: randomUUID(),
      at: now,
      kind: "restore",
      reason: `Restored snapshot "${snapshot.label}"`,
      changes: Object.keys({ ...before, ...snapshot.nvram })
        .filter((key) => (before[key] ?? "") !== (snapshot.nvram[key] ?? ""))
        .map((key) => ({ key, before: before[key] ?? "", after: snapshot.nvram[key] ?? "" })),
      revision: this.state.revision,
    });
    this._lastSimulation = null;
    return { ok: true, view: this.view() };
  }

  // Undo the last applied change set. This is the sandbox's rescue route, and it
  // is deliberately not something the firmware offers: a real router would need
  // a physical reset.
  undoLast() {
    const last = [...this.state.history].reverse().find((entry) => entry.kind === "apply" && entry.changes.length);
    if (!last) return { ok: false, error: "Nothing to undo yet." };
    const patch = Object.fromEntries(last.changes.map((change) => [change.key, change.before]));
    const result = this.apply(patch, { reason: `Undid: ${last.reason}`, kind: "undo" });
    return { ...result, undid: last.id };
  }

  // The admin machine keeps its address until it renews, which is exactly what
  // makes moving the LAN reachable-or-not in the sandbox.
  renewAdminLease() {
    const simulation = this.simulation();
    this.state.adminLease = { ip: simulation.suggestedAdminIp, renewedAt: new Date().toISOString() };
    this._lastSimulation = null;
    return { ok: true, ip: this.state.adminLease.ip, view: this.view() };
  }

  factoryResetToProfile(profileName) {
    if (!PROFILES[profileName]) return { ok: false, error: "Unknown profile." };
    const baseline = seedFromProfile(profileName);
    const runtime = runtimeDefaults({
      mac: bootstrapMac(this.state.seed),
      lanIp: baseline.values.lan_ipaddr ?? "192.168.50.1",
    });
    baseline.values = { ...runtime, ...baseline.values };
    baseline.derivedKeys = Object.keys(runtime).filter((key) => !(key in seedFromProfile(profileName).values));
    const before = { ...this.state.nvram };
    this.state.profile = profileName;
    this.state.baseline = {
      profile: profileName,
      rows: baseline.evaluatedRows,
      unresolvedConditions: baseline.unresolvedConditions,
      provenance: loadProvenance(),
    };
    this.state.nvram = { ...baseline.values };
    this.state.baselineSnapshot = { ...baseline.values };
    this.state.revision += 1;
    const now = new Date().toISOString();
    this.state.updatedAt = now;
    this.state.history.push({
      id: randomUUID(),
      at: now,
      kind: "profile",
      reason: `Rebuilt defaults for ${PROFILES[profileName].label}`,
      changes: Object.keys({ ...before, ...this.state.nvram })
        .filter((key) => (before[key] ?? "") !== (this.state.nvram[key] ?? ""))
        .slice(0, 200)
        .map((key) => ({ key, before: before[key] ?? "", after: this.state.nvram[key] ?? "" })),
      revision: this.state.revision,
    });
    this.state.scenario = { name: null, appliedAt: null };
    this.state.adminLease = { ip: null, renewedAt: now };
    this._lastSimulation = null;
    return { ok: true, view: this.view() };
  }

  factoryReset() {
    const baseline = seedFromProfile(this.state.profile);
    const runtime = runtimeDefaults({
      mac: bootstrapMac(this.state.seed),
      lanIp: baseline.values.lan_ipaddr ?? "192.168.50.1",
    });
    baseline.values = { ...runtime, ...baseline.values };
    const before = { ...this.state.nvram };
    this.state.nvram = { ...baseline.values };
    this.state.baselineSnapshot = { ...baseline.values };
    this.state.revision += 1;
    const now = new Date().toISOString();
    this.state.updatedAt = now;
    this.state.history.push({
      id: randomUUID(),
      at: now,
      kind: "factory-reset",
      reason: "Factory reset to the firmware's default table",
      changes: Object.keys({ ...before, ...this.state.nvram })
        .filter((key) => (before[key] ?? "") !== (this.state.nvram[key] ?? ""))
        .map((key) => ({ key, before: before[key] ?? "", after: this.state.nvram[key] ?? "" })),
      revision: this.state.revision,
    });
    this.state.scenario = { name: null, appliedAt: null };
    this._lastSimulation = null;
    return { ok: true, view: this.view() };
  }

  // -------------------------------------------------------------- exports

  // `nvram restore` reads one key=value per line; this is that file.
  exportNvram() {
    const lines = Object.keys(this.state.nvram)
      .sort()
      .map((key) => `${key}=${this.state.nvram[key]}`);
    return `${lines.join("\n")}\n`;
  }

  // A shell script that sets the values on a real Merlin router, skipping keys
  // the firmware writes for itself.
  exportShellScript() {
    const skip = /^(nvramver|restore_defaults|Ate_|dsltmp_|PM_)/;
    const lines = Object.keys(this.state.nvram)
      .filter((key) => !skip.test(key))
      .sort()
      .map((key) => `nvram set ${key}='${String(this.state.nvram[key]).replace(/'/g, "'\\''")}'`);
    return [
      "#!/bin/sh",
      "# Generated by Merlin Router Sandbox. Review before running on a real router.",
      "# Every value below came from a sandbox; nothing was read from your router.",
      "set -e",
      ...lines,
      "nvram commit",
      "echo 'Values written. Reboot the router for services to pick them up.'",
    ].join("\n") + "\n";
  }

  exportJson() {
    return JSON.stringify(
      {
        kind: "merlin-router-sandbox",
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        profile: this.state.profile,
        revision: this.state.revision,
        nvram: this.state.nvram,
      },
      null,
      2,
    );
  }

  importJson(payload) {
    if (!payload || payload.kind !== "merlin-router-sandbox" || !payload.nvram) {
      return { ok: false, error: "That file is not a sandbox export." };
    }
    const patch = payload.nvram;
    const result = this.apply(patch, { reason: "Imported a sandbox export", kind: "import" });
    return result;
  }

  // -------------------------------------------------------------- scenarios

  // A scenario applies a named, documented state so a person can see a failure
  // mode without having to invent it.
  runScenario(name) {
    const scenarios = buildScenarios(this.state.nvram);
    const scenario = scenarios.find((entry) => entry.id === name);
    if (!scenario) return { ok: false, error: "Unknown scenario." };
    const result = this.apply(scenario.patch, { reason: `Scenario: ${scenario.title}`, kind: "scenario" });
    if (result.ok) this.state.scenario = { name, title: scenario.title, appliedAt: new Date().toISOString() };
    return result;
  }

  describe() {
    return {
      seed: this.state.seed,
      profile: this.state.profile,
      revision: this.state.revision,
      createdAt: this.state.createdAt,
      updatedAt: this.state.updatedAt,
      history: this.state.history.length,
      snapshots: this.state.snapshots.length,
    };
  }
}

function diffDerived(before, after) {
  const changes = [];
  const compare = (label, a, b) => {
    if (a !== b) changes.push({ label, before: a, after: b });
  };
  compare("Internet", before.reality.internet, after.reality.internet);
  compare("Wireless networks", before.reality.wifiNetworks, after.reality.wifiNetworks);
  compare("Guest networks", before.reality.guestNetworks, after.reality.guestNetworks);
  compare("Port forwards", before.reality.openForwards, after.reality.openForwards);
  compare("DMZ target", before.reality.dmzTarget, after.reality.dmzTarget);
  compare("Router address", `${before.lan.ip}/${before.lan.prefix}`, `${after.lan.ip}/${after.lan.prefix}`);
  compare("DHCP pool", `${before.lan.dhcp.start}-${before.lan.dhcp.end}`, `${after.lan.dhcp.start}-${after.lan.dhcp.end}`);
  compare("SSIDs", before.radios.map((r) => r.ssid).join(" | "), after.radios.map((r) => r.ssid).join(" | "));
  compare("WAN mode", before.wan.label, after.wan.label);
  return changes;
}

export function buildScenarios(nvram) {
  const lan = deriveAll(nvram).lan;
  const nextSubnet = `10.${(lan.ip.split(".")[1] ?? "0")}.${(Number(lan.ip.split(".")[2] ?? "50") + 1) % 250}.1`;
  return [
    {
      id: "lockout",
      title: "Lock yourself out",
      summary: "Move the router to another subnet and leave the DHCP pool behind. The sandbox keeps the rescue console.",
      patch: {
        lan_ipaddr: nextSubnet,
        lan_netmask: "255.255.255.0",
        dhcp_start: `${nextSubnet.split(".").slice(0, 3).join(".")}.100`,
        dhcp_end: `${nextSubnet.split(".").slice(0, 3).join(".")}.200`,
      },
    },
    {
      id: "guest-leak",
      title: "Guest network that is not isolated",
      summary: "Guests join the same layer 2 network as the household.",
      patch: {
        "wl1.1_bss_enabled": "1",
        "wl1.1_ssid": "Cafe Guest",
        "wl1.1_ap_isolate": "0",
        "wl1.1_auth_mode_x": "2",
        "wl1.1_wpa_psk": "welcome2026",
      },
    },
    {
      id: "open-dmz",
      title: "DMZ pointed at a device",
      summary: "Every unsolicited inbound port lands on one machine.",
      patch: { dmz_ipaddr: lan.ip.split(".").slice(0, 3).join(".") + ".120" },
    },
    {
      id: "wan-admin",
      title: "Router page exposed to the internet",
      summary: "The web page answers from the WAN side on a non-standard port.",
      patch: { misc_http_x: "1", http_wanport: "8443" },
    },
    {
      id: "wifi-quiet",
      title: "Turn the wireless off",
      summary: "Only wired devices stay online.",
      patch: { wl0_radio: "0", wl1_radio: "0", wl2_radio: "0" },
    },
    {
      id: "dhcp-off",
      title: "DHCP server off",
      summary: "Nothing gets an address unless it is static.",
      patch: { dhcp_enable_x: "0", dhcp_enable: "0" },
    },
    {
      id: "fat-pool",
      title: "Pool that swallows the router",
      summary: "The pool starts at address one, so the router can hand out its own address.",
      patch: { dhcp_start: lan.ip, dhcp_end: `192.168.${lan.ip.split(".")[2]}.200` },
    },
    {
      id: "tangled-wifi",
      title: "Same channel twice",
      summary: "Two radios fight over one channel.",
      patch: { wl0_channel: "6", wl1_channel: "36", wl2_channel: "36" },
    },
  ];
}






