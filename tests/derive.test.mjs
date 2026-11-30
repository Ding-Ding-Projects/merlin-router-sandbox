import assert from "node:assert/strict";
import test from "node:test";

import { deriveAll, deriveLan, deriveRadios, validatePatch } from "../server/engine/derive.mjs";
import { makeSandbox, applyOrThrow } from "./helpers.mjs";

test("a new sandbox boots into a working router", () => {
  const box = makeSandbox();
  const view = box.view();
  assert.equal(view.config.lan.ip, "192.168.50.1");
  assert.equal(view.config.lan.prefix, 24);
  assert.equal(view.config.lan.dhcp.start, "192.168.50.2");
  assert.equal(view.config.lan.dhcp.end, "192.168.50.254");
  assert.equal(view.world.internet, true);
  assert.equal(view.world.admin.reachable, true);
  assert.equal(view.config.radios.length, 4);
  assert.equal(view.world.devices.length, 12);
  assert.ok(view.world.totals.online > 0);
});

test("a diagnostic explains a pool that is outside the subnet", () => {
  const box = makeSandbox();
  applyOrThrow(box, { dhcp_start: "10.0.0.5", dhcp_end: "10.0.0.9" });
  const codes = box.view().config.diagnostics.map((diag) => diag.code);
  assert.ok(codes.includes("dhcp-pool-outside-subnet"));
});

test("the router address inside the pool is reported", () => {
  const box = makeSandbox();
  applyOrThrow(box, { dhcp_start: "192.168.50.1", dhcp_end: "192.168.50.200" });
  const codes = box.view().config.diagnostics.map((diag) => diag.code);
  assert.ok(codes.includes("router-ip-in-pool"));
});

test("an open wireless network is reported as open", () => {
  const box = makeSandbox();
  applyOrThrow(box, { wl1_auth_mode_x: "0", wl1_wpa_psk: "" });
  const warnings = box.view().config.diagnostics.filter((diag) => diag.code === "wifi-wl1").map((diag) => diag.message);
  assert.ok(warnings.some((message) => /open/i.test(message)));
});

test("a short password on a secured network is refused before it is applied", () => {
  const box = makeSandbox();
  const preview = box.preview({ wl1_wpa_psk: "short" });
  assert.equal(preview.ok, false);
  assert.equal(preview.errors[0].key, "wl1_wpa_psk");
});

test("a WAN mode that needs fields reports the ones it lacks", () => {
  const box = makeSandbox();
  const view = box.apply({ wan0_proto: "pppoe" });
  assert.equal(view.ok, true);
  assert.ok(view.diagnostics.some((diag) => diag.code === "wan-fields-missing"));
});

test("a DMZ target is reported as exposed", () => {
  const box = makeSandbox();
  applyOrThrow(box, { dmz_ipaddr: "192.168.50.120" });
  const view = box.view();
  assert.equal(view.config.reality.dmzTarget, "192.168.50.120");
  assert.ok(view.config.diagnostics.some((diag) => diag.code === "dmz-open"));
});

test("deriving is a pure function of the settings", () => {
  const box = makeSandbox();
  const first = deriveAll(box.nvram);
  const second = deriveAll(box.nvram);
  assert.deepEqual(JSON.parse(JSON.stringify(first)), JSON.parse(JSON.stringify(second)));
});

test("LAN derivation reports a subnet it can compute", () => {
  const lan = deriveLan({
    lan_ipaddr: "10.20.0.1",
    lan_netmask: "255.255.0.0",
    dhcp_start: "10.20.0.10",
    dhcp_end: "10.20.0.200",
    dhcp_enable_x: "1",
  });
  assert.equal(lan.prefix, 16);
  assert.equal(lan.subnet.network, "10.20.0.0");
  assert.equal(lan.subnet.size, 65536);
  assert.equal(lan.dhcp.poolWithinSubnet, true);
  assert.equal(lan.dhcp.routerInsidePool, false);
});

test("radios follow the firmware's per-unit keys", () => {
  const radios = deriveRadios({
    wl0_ssid: "Home",
    wl0_channel: "6",
    wl0_bw: "40",
    wl0_auth_mode_x: "2",
    wl0_wpa_psk: "longenough",
    wl1_ssid: "Home-5G",
    wl1_channel: "0",
    wl1_auth_mode_x: "6",
    wl1_wpa_psk: "longenough",
  });
  assert.equal(radios.length, 2);
  assert.equal(radios[0].channel, 6);
  assert.equal(radios[0].autoChannel, false);
  assert.equal(radios[1].autoChannel, true);
  assert.ok(radios.some((radio) => radio.warnings.some((warning) => /40 MHz/.test(warning))));
});

test("a patch is validated as a whole before anything changes", () => {
  const box = makeSandbox();
  const before = JSON.stringify(box.nvram);
  const result = validatePatch(box.nvram, { wl0_ssid: "", lan_ipaddr: "nope" });
  assert.equal(result.errors.length, 2);
  assert.equal(JSON.stringify(box.nvram), before);
});

test("two radios on one channel are reported, and the scenario proves it", () => {
  const box = makeSandbox();
  const applied = box.runScenario("tangled-wifi");
  assert.equal(applied.ok, true);
  const codes = box.view().config.diagnostics.map((diag) => diag.code);
  assert.ok(codes.includes("channel-duplicate"), "the check must fire when two 5 GHz radios share a channel");
});

test("radios on different channels are not reported as duplicates", () => {
  const box = makeSandbox();
  applyOrThrow(box, { wl1_channel: "36", wl2_channel: "149" });
  const codes = box.view().config.diagnostics.map((diag) => diag.code);
  assert.ok(!codes.includes("channel-duplicate"));
});
