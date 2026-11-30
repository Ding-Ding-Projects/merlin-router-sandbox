import assert from "node:assert/strict";
import test from "node:test";

import { buildScenarios } from "../server/engine/sandbox.mjs";
import { makeSandbox, applyOrThrow } from "./helpers.mjs";

test("a change is staged, previewed and only then applied", () => {
  const box = makeSandbox();
  const before = box.nvram.wl1_ssid;
  const preview = box.preview({ wl1_ssid: "New Name" });
  assert.equal(preview.ok, true);
  assert.equal(preview.changes.length, 1);
  assert.equal(box.nvram.wl1_ssid, before, "preview must not mutate");

  const applied = box.apply({ wl1_ssid: "New Name" });
  assert.equal(applied.ok, true);
  assert.equal(box.nvram.wl1_ssid, "New Name");
  assert.equal(applied.changes[0].before, before);
});

test("an unchanged value is not written again", () => {
  const box = makeSandbox();
  const revision = box.state.revision;
  const result = box.apply({ wl1_ssid: box.nvram.wl1_ssid });
  assert.equal(result.ok, true);
  assert.equal(result.unchanged, true);
  assert.equal(box.state.revision, revision);
});

test("moving the LAN leaves the devices behind, and the rescue puts it back", () => {
  const box = makeSandbox();
  assert.equal(box.view().world.admin.reachable, true);

  const move = box.apply({
    lan_ipaddr: "10.9.9.1",
    lan_netmask: "255.255.255.0",
    dhcp_start: "10.9.9.100",
    dhcp_end: "10.9.9.200",
  });
  assert.equal(move.ok, true);
  const locked = box.view();
  assert.equal(locked.world.admin.reachable, false);
  assert.match(locked.world.admin.reason, /10\.9\.9\.1/);
  assert.ok(locked.world.devices.every((device) => device.stale || !device.online));

  const renewed = box.renewAdminLease();
  assert.equal(renewed.ok, true);
  assert.equal(box.view().world.admin.reachable, true);
});

test("undo restores the previous value and keeps a record", () => {
  const box = makeSandbox();
  const original = box.nvram.wl1_ssid;
  applyOrThrow(box, { wl1_ssid: "Broken Name" });
  const undo = box.undoLast();
  assert.equal(undo.ok, true);
  assert.equal(box.nvram.wl1_ssid, original);
  assert.ok(box.state.history.some((entry) => entry.kind === "undo"));
});

test("a snapshot restores the exact settings it captured", () => {
  const box = makeSandbox();
  const snapshot = box.snapshot("before the mess");
  applyOrThrow(box, { wl1_ssid: "Mess" });
  applyOrThrow(box, { wl0_radio: "0" });
  assert.equal(box.nvram.wl1_ssid, "Mess");

  const restored = box.restore(snapshot.id);
  assert.equal(restored.ok, true);
  assert.notEqual(box.nvram.wl1_ssid, "Mess");
  assert.equal(box.nvram.wl0_radio, "1");
});

test("restoring a snapshot that is gone fails cleanly", () => {
  const box = makeSandbox();
  const result = box.restore("no-such-id");
  assert.equal(result.ok, false);
  assert.match(result.error, /no longer exists/);
});

test("a factory reset returns every value and clears the change list", () => {
  const box = makeSandbox();
  applyOrThrow(box, { wl1_ssid: "Changed", dmz_ipaddr: "192.168.50.120" });
  const reset = box.factoryReset();
  assert.equal(reset.ok, true);
  assert.equal(box.view().changesSinceBoot.length, 0);
  assert.equal(box.view().config.diagnostics.filter((diag) => diag.level === "error").length, 0);
});

test("switching the model profile rebuilds a usable baseline", () => {
  const box = makeSandbox();
  const result = box.factoryResetToProfile("RT-AX88U");
  assert.equal(result.ok, true);
  assert.equal(box.state.profile, "RT-AX88U");
  const view = box.view();
  assert.equal(view.config.lan.ip, "192.168.50.1");
  assert.equal(view.config.lan.dhcp.end, "192.168.50.254");
  assert.ok(view.world.admin.reachable);
});

test("every scenario applies something and is described honestly", () => {
  const box = makeSandbox();
  const scenarios = buildScenarios(box.nvram);
  assert.ok(scenarios.length >= 8);
  for (const scenario of scenarios) {
    assert.ok(scenario.title.length > 3);
    assert.ok(scenario.summary.length > 20);
    assert.ok(Object.keys(scenario.patch).length > 0);
    const fresh = makeSandbox();
    const result = fresh.runScenario(scenario.id);
    assert.equal(result.ok, true, `${scenario.id} should apply`);
  }
});

test("the lockout scenario really takes the router away", () => {
  const box = makeSandbox();
  const result = box.runScenario("lockout");
  assert.equal(result.ok, true);
  assert.equal(box.view().world.admin.reachable, false);
  assert.equal(box.view().scenario.name, "lockout");
});

test("an unknown scenario is refused", () => {
  const box = makeSandbox();
  const result = box.runScenario("does-not-exist");
  assert.equal(result.ok, false);
  assert.match(result.error, /Unknown scenario/);
});
