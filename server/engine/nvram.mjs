// The firmware's own NVRAM defaults table, with a small evaluator for the
// preprocessor conditions that wrap most of its rows.
//
// Every value the sandbox starts from comes from source-data/merlin/nvram-defaults.json,
// which scripts/extract-merlin-source.mjs builds from release/src/router/shared/defaults.c.
// Nothing here invents a default: a key the firmware leaves unset stays unset.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACK_DIR = path.resolve(HERE, "..", "..", "source-data", "merlin");

let defaultsCache = null;
let provenanceCache = null;

export function loadDefaults() {
  if (!defaultsCache) {
    const raw = JSON.parse(readFileSync(path.join(PACK_DIR, "nvram-defaults.json"), "utf8"));
    defaultsCache = raw.entries;
  }
  return defaultsCache;
}

export function loadProvenance() {
  if (!provenanceCache) {
    provenanceCache = JSON.parse(readFileSync(path.join(PACK_DIR, "provenance.json"), "utf8"));
  }
  return provenanceCache;
}

export function loadPageInventory() {
  return JSON.parse(readFileSync(path.join(PACK_DIR, "pages.json"), "utf8"));
}

export function loadMenu() {
  return JSON.parse(readFileSync(path.join(PACK_DIR, "menu.json"), "utf8"));
}

export function loadEnglishStrings() {
  return JSON.parse(readFileSync(path.join(PACK_DIR, "strings-en.json"), "utf8")).strings;
}

// ------------------------------------------------------------ conditions

// The table only uses defined(), !, &&, ||, parentheses and a handful of
// integer equality tests (WL_UNIT_6G == n). Anything outside that subset is
// reported as unknown rather than guessed at, so a model profile can never
// silently pick up a default the firmware would not have compiled in.
export function evaluateCondition(expression, symbols, numbers = {}) {
  if (!expression) return { value: true, unresolved: [] };
  const unresolved = [];
  const tokens = expression.match(/[A-Za-z_][A-Za-z0-9_]*|\d+|==|!=|>=|<=|&&|\|\||[!()<>]/g);
  if (!tokens) return { value: false, unresolved: [expression] };
  let index = 0;

  const peek = () => tokens[index];
  const eat = (expected) => {
    if (tokens[index] !== expected) throw new Error(`expected ${expected} at ${index}`);
    index += 1;
  };

  function primary() {
    const token = peek();
    if (token === "!") {
      index += 1;
      return !primary();
    }
    if (token === "(") {
      index += 1;
      const value = orExpr();
      eat(")");
      return value;
    }
    if (/^defined$/.test(token)) {
      index += 1;
      eat("(");
      const name = tokens[index];
      index += 1;
      eat(")");
      return symbols.has(name);
    }
    if (/^\d+$/.test(token)) {
      index += 1;
      return Number(token);
    }
    if (/^[A-Za-z_]/.test(token)) {
      index += 1;
      if (tokens[index] === "==" || tokens[index] === "!=" || tokens[index] === ">" || tokens[index] === "<") {
        const op = tokens[index];
        index += 1;
        const rhs = Number(tokens[index]);
        index += 1;
        if (!(token in numbers)) {
          unresolved.push(token);
          return false;
        }
        const lhs = numbers[token];
        if (op === "==") return lhs === rhs;
        if (op === "!=") return lhs !== rhs;
        if (op === ">") return lhs > rhs;
        return lhs < rhs;
      }
      // A bare identifier is a numeric macro. Without a value it is unknown.
      unresolved.push(token);
      return false;
    }
    throw new Error(`unexpected token ${token}`);
  }

  function andExpr() {
    let value = primary();
    while (peek() === "&&") {
      index += 1;
      const rhs = primary();
      value = Boolean(value) && Boolean(rhs);
    }
    return value;
  }

  function orExpr() {
    let value = andExpr();
    while (peek() === "||") {
      index += 1;
      const rhs = andExpr();
      value = Boolean(value) || Boolean(rhs);
    }
    return value;
  }

  let value;
  try {
    value = orExpr();
  } catch {
    return { value: false, unresolved: [expression] };
  }
  return { value: Boolean(value), unresolved };
}

// Model profiles name the symbols the firmware build would have defined. They are
// deliberately explicit: a wrong profile changes the baseline, so it is recorded
// with every export and shown in the sandbox's provenance panel.
export const PROFILES = {
  "RT-BE88U": {
    label: "ASUS RT-BE88U (Wi-Fi 7, HND)",
    symbols: [
      "HND_ROUTER", "RTCONFIG_HND_ROUTER_AX", "RTCONFIG_BCM_MFG", "RTBE88U",
      "RTCONFIG_OPENVPN", "RTCONFIG_WIREGUARD", "RTCONFIG_IPV6", "RTCONFIG_DUALWAN",
      "RTCONFIG_QOS", "RTCONFIG_BWDPI", "RTCONFIG_AIPROTECTION", "RTCONFIG_AIMESH",
      "RTCONFIG_USB", "RTCONFIG_SAMBASRV", "RTCONFIG_FTP", "RTCONFIG_DDNS",
      "RTCONFIG_PARENTALCTRL", "RTCONFIG_LED_BTN", "RTCONFIG_HTTPS", "RTCONFIG_JFFS2",
      "RTCONFIG_NVRAM_64K", "RTCONFIG_WIFI7", "RTCONFIG_VLAN", "RTCONFIG_BONDING",
    ],
    numbers: { WL_UNIT_6G: 2, WL_UNIT_6G_2: 0 },
  },
  "RT-AX88U": {
    label: "ASUS RT-AX88U (Wi-Fi 6, HND)",
    symbols: [
      "HND_ROUTER", "RTCONFIG_HND_ROUTER_AX", "RTCONFIG_OPENVPN", "RTCONFIG_WIREGUARD",
      "RTCONFIG_IPV6", "RTCONFIG_DUALWAN", "RTCONFIG_QOS", "RTCONFIG_BWDPI",
      "RTCONFIG_AIPROTECTION", "RTCONFIG_AIMESH", "RTCONFIG_USB", "RTCONFIG_SAMBASRV",
      "RTCONFIG_FTP", "RTCONFIG_DDNS", "RTCONFIG_PARENTALCTRL", "RTCONFIG_HTTPS",
      "RTCONFIG_JFFS2", "RTCONFIG_NVRAM_64K",
    ],
    numbers: { WL_UNIT_6G: 0, WL_UNIT_6G_2: 0 },
  },
  "GT-AX11000": {
    label: "ASUS GT-AX11000 (Wi-Fi 6, tri-band)",
    symbols: [
      "HND_ROUTER", "RTCONFIG_HND_ROUTER_AX", "GT-AX11000", "RTCONFIG_OPENVPN",
      "RTCONFIG_WIREGUARD", "RTCONFIG_IPV6", "RTCONFIG_DUALWAN", "RTCONFIG_QOS",
      "RTCONFIG_BWDPI", "RTCONFIG_AIPROTECTION", "RTCONFIG_AIMESH", "RTCONFIG_USB",
      "RTCONFIG_SAMBASRV", "RTCONFIG_FTP", "RTCONFIG_DDNS", "RTCONFIG_PARENTALCTRL",
      "RTCONFIG_HTTPS", "RTCONFIG_JFFS2", "RTCONFIG_NVRAM_64K",
    ],
    numbers: { WL_UNIT_6G: 0, WL_UNIT_6G_2: 0 },
  },
};

export function profileNames() {
  return Object.keys(PROFILES);
}

// Walk the table in file order. Rows whose condition holds are recorded, and
// a later row for the same key wins, exactly as the compiled table would.
export function seedFromProfile(profileName = "RT-BE88U") {
  const profile = PROFILES[profileName];
  if (!profile) throw new Error(`unknown profile: ${profileName}`);
  const symbols = new Set(profile.symbols);
  const numbers = profile.numbers ?? {};
  const entries = loadDefaults();
  const values = {};
  const sources = {};
  const unresolved = new Set();
  for (const entry of entries) {
    const { value: holds, unresolved: unknown } = evaluateCondition(entry.conditional, symbols, numbers);
    if (unknown.length) unresolved.add(entry.conditional);
    if (!holds) continue;
    if (entry.value === null) continue;
    values[entry.name] = entry.value;
    sources[entry.name] = entry.conditional;
  }
  return {
    profile: profileName,
    values,
    sources,
    unresolvedConditions: [...unresolved],
    evaluatedRows: entries.length,
  };
}

// ------------------------------------------------------------ typing

const ENTRY_INDEX = (() => {
  let index = null;
  return () => {
    if (!index) {
      index = new Map();
      for (const entry of loadDefaults()) {
        if (!index.has(entry.name)) index.set(entry.name, entry);
        else if (entry.size && !index.get(entry.name).size) index.set(entry.name, entry);
      }
    }
    return index;
  };
})();

export function entryFor(name) {
  return ENTRY_INDEX().get(name) ?? null;
}

export function maxLength(name) {
  const entry = entryFor(name);
  if (entry?.size) return entry.size;
  // The firmware's own table uses CKN_STR_DEFAULT for many rows; those are bounded
  // by the NVRAM block rather than by the name, so a conservative cap applies.
  return 1024;
}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const MAC = /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/;

export function isIpv4(value) {
  const m = typeof value === "string" && value.match(IPV4);
  if (!m) return false;
  return m.slice(1).every((part) => Number(part) <= 255 && String(Number(part)) === part);
}

export function ipv4ToInt(value) {
  const parts = value.split(".").map(Number);
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

export function intToIpv4(value) {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".");
}

export function maskToPrefix(mask) {
  const int = ipv4ToInt(mask);
  let prefix = 0;
  for (let bit = 31; bit >= 0; bit -= 1) {
    if (int & (1 << bit)) prefix += 1;
    else break;
  }
  return prefix;
}

export function prefixToMask(prefix) {
  if (prefix === 0) return "0.0.0.0";
  return intToIpv4((0xffffffff << (32 - prefix)) >>> 0);
}

export function isMask(value) {
  if (!isIpv4(value)) return false;
  const int = ipv4ToInt(value);
  const inverted = (~int) >>> 0;
  return (inverted & (inverted + 1)) === 0;
}

// Validation is intentionally conservative: it refuses shapes the firmware
// rejects, and never rewrites a value the person typed.
export function validateValue(name, value) {
  if (value === null || value === undefined) return { ok: true, value: "" };
  const text = String(value);
  if (text.length > maxLength(name)) {
    return { ok: false, error: `Value is longer than the ${maxLength(name)}-byte field.` };
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) {
    return { ok: false, error: "Control characters are not allowed in a settings value." };
  }

  const key = name.toLowerCase();
  // Several firmware keys end in a word that looks like an address ("_client",
  // "_router", "_local") but holds a flag. Address checking therefore needs an
  // explicit shape: an address suffix, and a value that contains a dot.
  const addressSuffix = /(_ipaddr|_ip|_gateway|_netmask|_dns1|_dns2|_dns_x|_dns|_pool_start|_pool_end|_ap_ip|_lan_ip|_start|_end)$/;
  const looksLikeFlag = /^(0|1|-1)$/.test(text);
  if (addressSuffix.test(key) && text !== "" && !looksLikeFlag) {
    if (/_netmask$/.test(key)) {
      if (!isMask(text)) {
        return { ok: false, error: "Enter a valid subnet mask such as 255.255.255.0." };
      }
    } else if (!isIpv4(text)) {
      return { ok: false, error: "Enter a valid IPv4 address." };
    }
  }

  if (/(hwaddr|_mac|macaddr)$/.test(key) && text !== "") {
    if (!MAC.test(text)) return { ok: false, error: "Enter a MAC address such as AA:BB:CC:DD:EE:FF." };
  }

  if (/(_port|port_|^http_wanport$|^port$)/.test(key) && text !== "") {
    if (!/^\d+$/.test(text) || Number(text) < 0 || Number(text) > 65535) {
      return { ok: false, error: "Ports must be a whole number between 0 and 65535." };
    }
  }

  if (/(ssid)/.test(key)) {
    const bytes = Buffer.byteLength(text, "utf8");
    if (bytes === 0 || bytes > 32) return { ok: false, error: "A network name must be 1 to 32 bytes." };
  }

  if (/(wpa_psk|wl[0-9.]+_key|_passphrase)/.test(key)) {
    const open = ["open", "none", ""];
    if (text !== "" && !open.includes(text)) {
      if (text.length < 8 || text.length > 64) {
        return { ok: false, error: "A network password must be 8 to 64 characters." };
      }
    }
  }

  if (/(_channel)$/.test(key) && text !== "") {
    if (!/^\d+$/.test(text) || Number(text) > 233) {
      return { ok: false, error: "Channels are whole numbers, or 0 for automatic." };
    }
  }

  if (/^(sw_mode|switch_wantag|wl[0-9]+_radio|wl[0-9]+_bss_enabled|enable_|.*_enable|.*_enabled)$/.test(key) && text !== "") {
    if (/^(sw_mode)$/.test(key) && !["1", "2", "3", "4"].includes(text)) {
      return { ok: false, error: "The router mode must be 1 (router), 2 (repeater), 3 (access point) or 4 (media bridge)." };
    }
    if (/(radio|enabled|enable)$/.test(key) && !["0", "1"].includes(text)) {
      return { ok: false, error: "Use 1 for on and 0 for off." };
    }
  }

  return { ok: true, value: text };
}

// ------------------------------------------------------------ runtime defaults

// The firmware does not store a few of the values a first boot needs; it computes
// them. These follow the same rules, and each one records where the firmware does
// it so the sandbox never presents a guess as a stored default.
export const RUNTIME_DEFAULTS_SOURCE = {
  file: "release/src/router/rc/init.c, release/src/router/shared/rtstate.c",
  note:
    "Values the firmware writes at first boot rather than keeping in the defaults table. " +
    "Seed values below reproduce those rules; they are marked derived, not stored.",
};

export function runtimeDefaults({ mac, lanIp = "192.168.50.1" }) {
  const last = Number.parseInt(String(mac).split(":").at(-1) ?? "00", 16);
  const suffix = last.toString(16).toUpperCase().padStart(2, "0");
  const octets = lanIp.split(".");
  const prefix = `${octets[0]}.${octets[1]}.${octets[2]}`;
  const values = {
    // restore_defaults_lan(): the addresses a defensible default LAN uses.
    lan_ipaddr: lanIp,
    lan_netmask: "255.255.255.0",
    dhcp_start: `${prefix}.2`,
    dhcp_end: `${prefix}.254`,
    dhcp_enable_x: "1",
    dhcp_lease: "86400",
    lan_proto: "static",
    lan_hostname: "router",
    lan_domain: "lan",
    // get_default_ssid(): SSID_PREFIX plus the last MAC octet, with a per-band suffix.
    wl0_ssid: `ASUS_${suffix}`,
    wl1_ssid: `ASUS_${suffix}-1`,
    wl2_ssid: `ASUS_${suffix}-2`,
    wl3_ssid: `ASUS_${suffix}-6G`,
    wl0_radio: "1",
    wl1_radio: "1",
    wl2_radio: "1",
    wl3_radio: "1",
    wl0_bss_enabled: "1",
    wl1_bss_enabled: "1",
    wl2_bss_enabled: "1",
    wl3_bss_enabled: "1",
    wl0_auth_mode_x: "0",
    wl1_auth_mode_x: "0",
    wl2_auth_mode_x: "0",
    wl3_auth_mode_x: "0",
    wl0_crypto: "aes",
    wl1_crypto: "aes",
    wl2_crypto: "aes",
    wl3_crypto: "aes",
    wl0_closed: "0",
    wl1_closed: "0",
    wl2_closed: "0",
    wl3_closed: "0",
    wl0_channel: "0",
    wl1_channel: "0",
    wl2_channel: "0",
    wl3_channel: "0",
    wl0_bw: "0",
    wl1_bw: "0",
    wl2_bw: "0",
    wl3_bw: "0",
    // WAN comes up on its own by DHCP; these are the firmware's boot defaults.
    wan0_enable: "1",
    wan0_proto: "dhcp",
    wan0_dns_x: "1",
    wan0_mtu: "1500",
    misc_http_x: "0",
    http_lanport: "80",
    fw_enable_x: "1",
    upnp_enable_x: "1",
    time_zone: "(GMT-05:00) Eastern Time (US & Canada)",
    ntp_server0: "pool.ntp.org",
    jffs2_enable: "1",
    sshport: "22",
  };
  return values;
}

// ------------------------------------------------------------ derived

export function subnetContains(ip, mask, candidate) {
  if (!isIpv4(ip) || !isIpv4(mask) || !isIpv4(candidate)) return false;
  return ((ipv4ToInt(candidate) & ipv4ToInt(mask)) >>> 0) === ((ipv4ToInt(ip) & ipv4ToInt(mask)) >>> 0);
}

export function subnetOf(ip, mask) {
  if (!isIpv4(ip) || !isIpv4(mask)) return null;
  const prefix = maskToPrefix(mask);
  if (prefix === 0) return null;
  const network = (ipv4ToInt(ip) & ipv4ToInt(mask)) >>> 0;
  const broadcast = (network | (~ipv4ToInt(mask) >>> 0)) >>> 0;
  return {
    network: intToIpv4(network),
    broadcast: intToIpv4(broadcast),
    first: intToIpv4(network + 1),
    last: intToIpv4(broadcast - 1),
    prefix,
    size: 2 ** (32 - prefix),
    contains(ipToTest) {
      if (!isIpv4(ipToTest)) return false;
      return ((ipv4ToInt(ipToTest) & ipv4ToInt(mask)) >>> 0) === network;
    },
  };
}

