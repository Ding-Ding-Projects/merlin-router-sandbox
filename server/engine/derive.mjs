// Turns a plain NVRAM map into the router the sandbox shows: interfaces,
// wireless radios, DHCP scope, firewall policy, VPN endpoints and the rest.
//
// The mapping follows the firmware's own variable names. Where the firmware
// derives a value at runtime (an interface name, a channel list) this module
// derives the same shape so the UI can explain it without guessing.

import { isIpv4, maskToPrefix, prefixToMask, subnetOf, validateValue } from "./nvram.mjs";

const BANDS = {
  wl0: { band: "2.4 GHz", short: "2.4G", channels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], widths: [20, 40], maxMbps: 1148 },
  wl1: { band: "5 GHz", short: "5G", channels: [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165], widths: [20, 40, 80, 160], maxMbps: 4804 },
  wl2: { band: "5 GHz-2", short: "5G-2", channels: [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 149, 153, 157, 161], widths: [20, 40, 80, 160], maxMbps: 4804 },
  wl3: { band: "6 GHz", short: "6G", channels: [1, 5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45, 49, 53, 57, 61], widths: [20, 40, 80, 160], maxMbps: 11529 },
};

const SECURITY = {
  0: "Open",
  1: "Open",
  2: "WPA2-Personal",
  3: "WPA/WPA2-Personal",
  4: "WPA2-Enterprise",
  5: "WPA3-Personal",
  6: "WPA2/WPA3-Personal",
  8: "WPA3-Enterprise",
  9: "OWE",
};

function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  return value === "1" || value === "on" || value === "true";
}

function text(value, fallback = "") {
  return value === undefined || value === null ? fallback : String(value);
}

// The firmware stores many "unset" values as an empty string rather than leaving
// the key absent, so a display default has to treat both the same way.
function firstText(...candidates) {
  const fallback = typeof candidates.at(-1) === "string" && candidates.length > 1 ? candidates.pop() : "";
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null && String(candidate).trim() !== "") return String(candidate);
  }
  return fallback;
}

// ------------------------------------------------------------------ WAN

const WAN_PROTOCOLS = {
  dhcp: { label: "Automatic IP", needs: [] },
  static: { label: "Static IP", needs: ["wan0_ipaddr", "wan0_netmask", "wan0_gateway"] },
  pppoe: { label: "PPPoE", needs: ["wan0_pppoe_username", "wan0_pppoe_passwd"] },
  pptp: { label: "PPTP", needs: ["wan0_pppoe_username", "wan0_pppoe_passwd", "wan0_gateway"] },
  l2tp: { label: "L2TP", needs: ["wan0_pppoe_username", "wan0_pppoe_passwd", "wan0_gateway"] },
};

export function deriveWan(nvram) {
  const proto = text(nvram.wan0_proto, "dhcp");
  const enabled = bool(nvram.wan0_enable, true);
  const spec = WAN_PROTOCOLS[proto] ?? { label: proto, needs: [] };
  const missing = spec.needs.filter((key) => !text(nvram[key]).trim());
  return {
    enabled,
    proto,
    label: spec.label,
    missing,
    hostname: text(nvram.wan0_hostname),
    dns: text(nvram.wan0_dns_x, "1") === "1" ? "automatic" : [text(nvram.wan0_dns1_x), text(nvram.wan0_dns2_x)].filter(Boolean),
    mtu: num(nvram.wan0_mtu, 1500),
    adminFromWan: bool(nvram.misc_http_x),
    adminPort: num(nvram.http_wanport, 8443),
    upnp: bool(nvram.upnp_enable_x, true),
    dnssec: bool(nvram.dnssec_enable, false),
    dualWan: {
      enabled: bool(nvram.wans_dualwan && !nvram.wans_dualwan.includes("none")),
      primary: text(nvram.wans_primary),
      secondary: text(nvram.wans_dualwan),
    },
  };
}

// ------------------------------------------------------------------ LAN

export function deriveLan(nvram) {
  const ip = text(nvram.lan_ipaddr, "192.168.50.1");
  const mask = text(nvram.lan_netmask, "255.255.255.0");
  const subnet = subnetOf(ip, mask);
  const dhcp = bool(nvram.dhcp_enable_x, text(nvram.dhcp_enable) === "1" || nvram.dhcp_enable === undefined);
  const start = text(nvram.dhcp_start, subnet ? subnet.first : "");
  const end = text(nvram.dhcp_end, "");
  const poolWithinSubnet =
    !!subnet && isIpv4(start) && isIpv4(end) && subnet.contains(start) && subnet.contains(end);
  const routerInsidePool =
    !!subnet && isIpv4(start) && isIpv4(end) && isIpv4(ip)
      ? ipInRange(ip, start, end)
      : false;

  return {
    ip,
    mask,
    prefix: subnet?.prefix ?? null,
    subnet: subnet
      ? { network: subnet.network, broadcast: subnet.broadcast, first: subnet.first, last: subnet.last, size: subnet.size }
      : null,
    hostname: firstText(nvram.lan_hostname, "router"),
    domain: text(nvram.lan_domain, "lan"),
    dhcp: {
      enabled: dhcp,
      start,
      end,
      lease: num(nvram.dhcp_lease, 86400),
      gateway: text(nvram.lan_gateway, ip),
      dns1: text(nvram.dhcp_dns1_x || nvram.lan_dns1, ""),
      dns2: text(nvram.lan_dns2, ""),
      wins: text(nvram.dhcp_wins_x, ""),
      poolWithinSubnet,
      routerInsidePool,
    },
    stp: bool(nvram.stp_enable_x),
    jumbo: bool(nvram.jumbo_frame_enable),
    vlan: {
      enabled: bool(nvram.vlan_enable, false),
      tagged: text(nvram.vlan_vid, ""),
    },
  };
}

function ipInRange(ip, start, end) {
  const toInt = (v) => v.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
  if (!isIpv4(ip) || !isIpv4(start) || !isIpv4(end)) return false;
  const value = toInt(ip);
  return value >= toInt(start) && value <= toInt(end);
}

// ------------------------------------------------------------------ wireless

export function deriveRadios(nvram) {
  const radios = [];
  for (const [unit, meta] of Object.entries(BANDS)) {
    const present =
      nvram[`${unit}_ssid`] !== undefined ||
      nvram[`${unit}_nband`] !== undefined ||
      nvram[`${unit}_radio`] !== undefined;
    if (!present) continue;
    const channel = num(nvram[`${unit}_channel`], 0);
    const width = num(nvram[`${unit}_bw`], 0) || meta.widths[0];
    const authMode = num(nvram[`${unit}_auth_mode_x`], 2);
    const guests = [];
    for (let index = 1; index <= 3; index += 1) {
      const prefix = `${unit}.${index}`;
      if (nvram[`${prefix}_ssid`] === undefined) continue;
      guests.push({
        index,
        ssid: text(nvram[`${prefix}_ssid`]),
        enabled: bool(nvram[`${prefix}_bss_enabled`], true),
        security: SECURITY[num(nvram[`${prefix}_auth_mode_x`], 2)],
        password: text(nvram[`${prefix}_wpa_psk`]),
        isolated: bool(nvram[`${prefix}_ap_isolate`]),
        macmode: text(nvram[`${prefix}_macmode`], "disabled"),
      });
    }
    radios.push({
      unit,
      band: meta.band,
      short: meta.short,
      enabled: bool(nvram[`${unit}_radio`], true),
      ssid: text(nvram[`${unit}_ssid`], `ASUS_${meta.short}`),
      hidden: bool(nvram[`${unit}_closed`]),
      channel,
      autoChannel: channel === 0,
      width,
      supportedChannels: meta.channels,
      supportedWidths: meta.widths,
      security: SECURITY[authMode] ?? `Mode ${authMode}`,
      authMode,
      password: text(nvram[`${unit}_wpa_psk`]),
      crypto: text(nvram[`${unit}_crypto`], "aes"),
      pmf: text(nvram[`${unit}_pmf`], "0"),
      bssEnabled: bool(nvram[`${unit}_bss_enabled`], true),
      maxThroughput: meta.maxMbps,
      guests,
      warnings: radioWarnings({ nvram, unit, channel, width, authMode, password: text(nvram[`${unit}_wpa_psk`]), meta }),
    });
  }
  return radios;
}

function radioWarnings({ channel, width, authMode, password, meta, unit }) {
  const warnings = [];
  if (channel !== 0 && !meta.channels.includes(channel)) {
    warnings.push(`Channel ${channel} is not valid for ${meta.band}.`);
  }
  if (width > 20 && channel !== 0) {
    const span = width === 160 ? 8 : width === 80 ? 4 : 2;
    const position = meta.channels.indexOf(channel);
    if (position >= 0 && (position + span) > meta.channels.length) {
      warnings.push(`A ${width} MHz channel at ${channel} runs past the top of ${meta.band}.`);
    }
  }
  if (authMode >= 2 && authMode !== 9 && password.length < 8) {
    warnings.push("A secured network needs a password of at least 8 characters.");
  }
  if (authMode === 0 || authMode === 1) {
    warnings.push("This network is open: anyone nearby can join it.");
  }
  if (unit === "wl0" && width === 40) {
    warnings.push("40 MHz on 2.4 GHz uses most of the band and usually slows neighbours down.");
  }
  return warnings;
}

// ------------------------------------------------------------------ firewall

export function deriveFirewall(nvram) {
  const forwards = [];
  for (let index = 1; index <= 32; index += 1) {
    const name = text(nvram[`vts_enable_x`] === "1" ? nvram[`vts_name${index}`] : "");
    const enabled = text(nvram[`vts_enable_x`]) === "1" && text(nvram[`vts_enable${index}`] === undefined ? "1" : nvram[`vts_enable${index}`]) !== "0";
    const port = text(nvram[`vts_port_x${index}`] ?? nvram[`vts_port${index}`] ?? "");
    const ipaddr = text(nvram[`vts_ipaddr_x${index}`] ?? nvram[`vts_ipaddr${index}`] ?? "");
    if (!port || !ipaddr) continue;
    forwards.push({ index, enabled, name, port, ipaddr, proto: text(nvram[`vts_proto_x${index}`], "TCP") });
  }
  const dmz = text(nvram.dmz_ipaddr, "");
  const rules = [];
  for (let index = 1; index <= 16; index += 1) {
    const local = text(nvram[`fw_lw_enable_x${index}`] ?? "");
    const remote = text(nvram[`fw_wl_enable_x${index}`] ?? "");
    if (!local && !remote) continue;
    rules.push({ index, local, remote });
  }
  return {
    enabled: bool(nvram.fw_enable_x, true),
    dosProtection: bool(nvram.fw_dos_x),
    loggedPackets: bool(nvram.fw_log_x),
    dmz: dmz && dmz !== "0.0.0.0" ? dmz : null,
    forwards,
    rules,
    urlFilter: {
      enabled: bool(nvram.url_enable_x),
      list: text(nvram.url_list, "").split(/[<\n]/).filter(Boolean),
    },
    keywordFilter: {
      enabled: bool(nvram.keyword_enable),
      list: text(nvram.keyword_list, "").split(/[<\n]/).filter(Boolean),
    },
    ipv6Firewall: bool(nvram.ipv6_fw_enable, true),
  };
}

// ------------------------------------------------------------------ VPN

export function deriveVpn(nvram) {
  return {
    openvpnServer: {
      enabled: bool(nvram.vpn_server_enable ?? nvram.vpn_server, false),
      proto: text(nvram.vpn_server_proto, "udp") || "udp",
      port: num(nvram.vpn_server_port, 1194),
      subnet: text(nvram.vpn_server_subnet, ""),
      clientAccess: text(nvram.vpn_server_client_access, "both"),
      ciphers: text(nvram.vpn_server_ncp_ciphers, "AES-256-GCM:AES-128-GCM"),
      localOnly: bool(nvram.vpn_server_localonly),
    },
    openvpnClient: {
      units: [1, 2, 3, 4, 5].map((unit) => ({
        unit,
        enabled: bool(nvram[`vpn_client${unit}_enable`], false),
        description: text(nvram[`vpn_client${unit}_desc`], ""),
        address: text(nvram[`vpn_client${unit}_addr`], ""),
        port: num(nvram[`vpn_client${unit}_port`], 1194),
        proto: text(nvram[`vpn_client${unit}_proto`], "udp"),
      })),
    },
    wireguard: {
      serverEnabled: bool(nvram.wgc_enable, false),
      port: num(nvram.wgc_port, 51820),
      peers: [1, 2, 3].map((index) => ({
        index,
        enabled: bool(nvram[`wgc${index}_enable`], false),
        address: text(nvram[`wgc${index}_address`], ""),
      })),
    },
    pptp: { enabled: bool(nvram.pptpd_enable), clients: text(nvram.pptpd_clients, "") },
    ipsec: { enabled: bool(nvram.ipsec_enable) },
  };
}

// ------------------------------------------------------------------ QoS and parental

export function deriveQos(nvram) {
  return {
    engine: text(nvram.qos_type, "0") === "1" ? "adaptive" : num(nvram.qos_enable, 0) === 1 ? "traditional" : "off",
    enable: bool(nvram.qos_enable, false) || text(nvram.qos_type, "0") === "1",
    upload: num(nvram.qos_ibw, 0),
    download: num(nvram.qos_obw, 0),
    defaultClass: text(nvram.qos_default, "0"),
    priorities: [1, 2, 3, 4].map((index) => ({
      index,
      name: text(nvram[`qos_rule${index}_name`], ""),
      ip: text(nvram[`qos_rule${index}_ip`], ""),
      port: text(nvram[`qos_rule${index}_port`], ""),
      priority: text(nvram[`qos_rule${index}_prio`], ""),
    })),
  };
}

export function deriveParental(nvram) {
  const controls = [];
  for (let index = 0; index < 16; index += 1) {
    const mac = text(nvram[`MULTIFILTER_MAC${index}`] ?? "");
    if (!mac) continue;
    controls.push({
      index,
      mac,
      timemode: text(nvram[`MULTIFILTER_TIME${index}`], ""),
      enable: text(nvram[`MULTIFILTER_ENABLE${index}`], "") === "Enable",
    });
  }
  return {
    controls,
    dnsfilterEnabled: bool(nvram.dnsfilter_enable_x),
  };
}

// ------------------------------------------------------------------ system

export function deriveSystem(nvram) {
  return {
    hostname: firstText(nvram.computer_name, nvram.lan_hostname, "router"),
    timezone: text(nvram.time_zone, "GMT0"),
    ntpServer: text(nvram.ntp_server0, "pool.ntp.org"),
    httpPort: num(nvram.http_lanport, 80),
    httpsEnabled: bool(nvram.http_enable, true),
    sshEnabled: bool(nvram.enable_sshd) || text(nvram.enable_sshd) === "LAN",
    sshPort: num(nvram.sshport, 22),
    telnetEnabled: bool(nvram.telnetd_enable),
    jffsEnabled: bool(nvram.jffs2_enable, true),
    ledEnabled: bool(nvram.led_disable) === false,
    fwUpdateCheck: bool(nvram.fw_check, true),
    smartConnect: bool(nvram.smart_connect, false),
    aimesh: {
      enabled: bool(nvram.cfg_master_x, true),
      role: text(nvram.cfg_wlc_bs, "0") === "0" ? "router" : "node",
      nodes: [1, 2, 3, 4].map((index) => ({
        index,
        mac: text(nvram[`cfg_client${index}_mac`], ""),
        name: text(nvram[`cfg_client${index}_name`], ""),
      })).filter((node) => node.mac),
    },
  };
}

// ------------------------------------------------------------------ bundle

export function deriveAll(nvram) {
  const lan = deriveLan(nvram);
  const radios = deriveRadios(nvram);
  const wan = deriveWan(nvram);
  const firewall = deriveFirewall(nvram);
  const diagnostics = collectDiagnostics({ nvram, lan, wan, radios, firewall });
  return {
    hostname: deriveSystem(nvram).hostname,
    system: deriveSystem(nvram),
    wan,
    lan,
    radios,
    firewall,
    vpn: deriveVpn(nvram),
    qos: deriveQos(nvram),
    parental: deriveParental(nvram),
    diagnostics,
    reality: {
      // What the person will actually observe once this change is applied.
      internet: wan.enabled && wan.missing.length === 0,
      wifiNetworks: radios.filter((r) => r.enabled && r.bssEnabled).length,
      guestNetworks: radios.reduce((total, r) => total + r.guests.filter((g) => g.enabled).length, 0),
      openForwards: firewall.forwards.filter((f) => f.enabled).length,
      dmzTarget: firewall.dmz,
      adminPortReachableFromWan: wan.adminFromWan ? wan.adminPort : null,
    },
  };
}

// A diagnostic is a plain statement of what the firmware would do, not advice.
export function collectDiagnostics({ nvram, lan, wan, radios, firewall }) {
  const out = [];

  if (lan.subnet && lan.dhcp.enabled) {
    if (!lan.dhcp.poolWithinSubnet) {
      out.push({
        level: "error",
        code: "dhcp-pool-outside-subnet",
        message: `The DHCP pool ${lan.dhcp.start}-${lan.dhcp.end} is outside ${lan.subnet.network}/${lan.subnet.prefix}, so clients get no address.`,
      });
    }
    if (lan.dhcp.routerInsidePool) {
      out.push({
        level: "error",
        code: "router-ip-in-pool",
        message: `The router address ${lan.ip} sits inside the DHCP pool, so the router can hand its own address to a client.`,
      });
    }
  }

  if (wan.enabled && wan.missing.length) {
    out.push({
      level: "error",
      code: "wan-fields-missing",
      message: `${wan.label} needs ${wan.missing.join(", ")} before it can come up.`,
    });
  }

  for (const radio of radios) {
    for (const warning of radio.warnings) {
      out.push({ level: "warning", code: `wifi-${radio.unit}`, message: `${radio.band}: ${warning}` });
    }
    if (radio.enabled && radio.guests.some((g) => g.enabled && !g.isolated)) {
      out.push({
        level: "warning",
        code: `wifi-guest-not-isolated-${radio.unit}`,
        message: `${radio.band}: a guest network is not isolated, so guests can reach the main network.`,
      });
    }
  }

  // Two radios interfere only when they share a frequency range and a channel.
  // Keying on the band label made every radio unique, so this check never fired.
  const FAMILY = { wl0: "2.4 GHz", wl1: "5 GHz", wl2: "5 GHz", wl3: "6 GHz" };
  const activeChannels = new Map();
  for (const radio of radios) {
    if (!radio.enabled || radio.channel === 0) continue;
    const family = FAMILY[radio.unit] ?? radio.band;
    const key = `${family}:${radio.channel}`;
    const entry = activeChannels.get(key) ?? { count: 0, units: [] };
    entry.count += 1;
    entry.units.push(radio.unit);
    activeChannels.set(key, entry);
  }
  for (const [key, entry] of activeChannels) {
    if (entry.count > 1) {
      out.push({
        level: "warning",
        code: "channel-duplicate",
        message: `${entry.units.join(" and ")} both use channel ${key.split(":")[1]} on ${key.split(":")[0]}.`,
      });
    }
  }

  if (firewall.dmz) {
    out.push({
      level: "warning",
      code: "dmz-open",
      message: `DMZ points at ${firewall.dmz}: every unsolicited inbound port goes to that device.`,
    });
  }
  if (wan.adminFromWan) {
    out.push({
      level: "warning",
      code: "wan-admin",
      message: `The router's web page answers from the internet on port ${wan.adminPort}.`,
    });
  }
  if (!wan.upnp) {
    out.push({ level: "info", code: "upnp-off", message: "UPnP is off, so games and call apps cannot open ports by themselves." });
  }
  if (text(nvram.enable_sshd) && text(nvram.enable_sshd) !== "0") {
    out.push({ level: "info", code: "ssh-on", message: "SSH is on. The sandbox does not open a real SSH port." });
  }
  if (text(nvram.time_zone) === "" || nvram.time_zone === undefined) {
    out.push({ level: "info", code: "tz-missing", message: "No time zone is set, so schedules run on UTC." });
  }
  return out;
}

// Validates a whole patch without mutating anything. Used by the apply preview.
export function validatePatch(nvram, patch) {
  const errors = [];
  const normalized = {};
  for (const [key, rawValue] of Object.entries(patch)) {
    if (!/^[A-Za-z0-9_.]{1,64}$/.test(key)) {
      errors.push({ key, message: "Setting names use letters, digits, dots and underscores." });
      continue;
    }
    const result = validateValue(key, rawValue);
    if (!result.ok) errors.push({ key, message: result.error });
    else normalized[key] = result.value;
  }
  const candidate = { ...nvram, ...normalized };
  const diagnostics = collectDiagnostics({
    nvram: candidate,
    lan: deriveLan(candidate),
    wan: deriveWan(candidate),
    radios: deriveRadios(candidate),
    firewall: deriveFirewall(candidate),
  });
  return { errors, normalized, diagnostics, candidate };
}

