import assert from "node:assert/strict";
import test from "node:test";

import {
  PROFILES,
  evaluateCondition,
  isIpv4,
  isMask,
  loadDefaults,
  loadPageInventory,
  loadProvenance,
  maskToPrefix,
  runtimeDefaults,
  seedFromProfile,
  subnetContains,
  validateValue,
} from "../server/engine/nvram.mjs";

test("the extracted pack records where it came from", () => {
  const provenance = loadProvenance();
  assert.equal(provenance.upstream, "https://github.com/RMerl/asuswrt-merlin.ng");
  assert.match(provenance.tag, /^\d+\.\d+/);
  assert.match(provenance.commit, /^[0-9a-f]{40}$/);
  assert.ok(provenance.counts.nvramDefaults > 1000, "the settings table should hold thousands of rows");
  assert.ok(provenance.counts.pageInventory > 300, "the page inventory should cover the firmware UI");
  assert.equal(provenance.license, "GPL-2.0");
});

test("every default row has a usable shape", () => {
  const rows = loadDefaults();
  let checked = 0;
  for (const row of rows) {
    assert.equal(typeof row.name, "string");
    assert.ok(row.name.length > 0);
    assert.ok(row.value === null || typeof row.value === "string");
    if (row.size !== null) assert.ok(Number.isInteger(row.size) && row.size > 0);
    checked += 1;
  }
  assert.equal(checked, rows.length);
});

test("the page inventory keeps the firmware's own titles", () => {
  const pages = loadPageInventory();
  assert.ok(pages.pages.some((page) => page.path === "Advanced_LAN_Content.asp"));
  const lanPage = pages.pages.find((page) => page.path === "Advanced_LAN_Content.asp");
  assert.equal(lanPage.menuKey, "menu5_2_1");
});

test("the condition evaluator handles the shapes the table uses", () => {
  const symbols = new Set(["A", "B"]);
  assert.equal(evaluateCondition("defined(A)", symbols).value, true);
  assert.equal(evaluateCondition("defined(C)", symbols).value, false);
  assert.equal(evaluateCondition("!defined(C)", symbols).value, true);
  assert.equal(evaluateCondition("defined(A) && defined(B)", symbols).value, true);
  assert.equal(evaluateCondition("defined(A) && defined(C)", symbols).value, false);
  assert.equal(evaluateCondition("defined(A) || defined(C)", symbols).value, true);
  assert.equal(evaluateCondition("defined(A) && !defined(C)", symbols).value, true);
  assert.equal(evaluateCondition("(defined(A) || defined(C)) && !defined(B)", symbols).value, false);
  assert.equal(evaluateCondition("WL_UNIT_6G == 2", symbols, { WL_UNIT_6G: 2 }).value, true);
  assert.equal(evaluateCondition("WL_UNIT_6G == 2", symbols, { WL_UNIT_6G: 0 }).value, false);
  assert.equal(evaluateCondition("WL_UNIT_6G == 2", symbols, {}).value, false);
});

test("a profile seeds a usable router", () => {
  const seeded = seedFromProfile("RT-BE88U");
  assert.ok(Object.keys(seeded.values).length > 100);
  assert.equal(seeded.profile, "RT-BE88U");
  for (const profile of Object.keys(PROFILES)) {
    const result = seedFromProfile(profile);
    assert.ok(Object.keys(result.values).length > 50, `${profile} should seed something`);
  }
  assert.throws(() => seedFromProfile("nope"), /unknown profile/);
});

test("the firmware-computed boot values fill the gaps", () => {
  const values = runtimeDefaults({ mac: "02:11:22:33:44:AB", lanIp: "192.168.50.1" });
  assert.equal(values.dhcp_start, "192.168.50.2");
  assert.equal(values.dhcp_end, "192.168.50.254");
  assert.equal(values.wl0_ssid, "ASUS_AB");
  assert.equal(values.wl1_ssid, "ASUS_AB-1");
  assert.equal(values.wan0_proto, "dhcp");
});

test("address helpers agree with the arithmetic", () => {
  assert.equal(isIpv4("192.168.1.1"), true);
  assert.equal(isIpv4("192.168.1.256"), false);
  assert.equal(isIpv4("192.168.01.1"), false);
  assert.equal(isMask("255.255.255.0"), true);
  assert.equal(isMask("255.0.255.0"), false);
  assert.equal(maskToPrefix("255.255.255.0"), 24);
  assert.equal(maskToPrefix("255.255.0.0"), 16);
  assert.equal(subnetContains("192.168.1.1", "255.255.255.0", "192.168.1.50"), true);
  assert.equal(subnetContains("192.168.1.1", "255.255.255.0", "192.168.2.50"), false);
});

test("validation refuses what the firmware refuses", () => {
  assert.equal(validateValue("lan_ipaddr", "not an address").ok, false);
  assert.equal(validateValue("lan_ipaddr", "192.168.1.1").ok, true);
  assert.equal(validateValue("lan_netmask", "255.0.255.0").ok, false);
  assert.equal(validateValue("wl0_ssid", "").ok, false);
  assert.equal(validateValue("wl0_ssid", "x".repeat(33)).ok, false);
  assert.equal(validateValue("wl0_ssid", "ok").ok, true);
  assert.equal(validateValue("wl0_wpa_psk", "short").ok, false);
  assert.equal(validateValue("wl0_wpa_psk", "longenough").ok, true);
  assert.equal(validateValue("vts_port_x1", "70000").ok, false);
  assert.equal(validateValue("vts_port_x1", "8080").ok, true);
  assert.equal(validateValue("wl0_radio", "2").ok, false);
  assert.equal(validateValue("sw_mode", "9").ok, false);
  assert.equal(validateValue("wl0_hwaddr", "nope").ok, false);
  assert.equal(validateValue("wl0_hwaddr", "AA:BB:CC:DD:EE:FF").ok, true);
  assert.equal(validateValue("comment", "ok\u0007bad").ok, false);
});
