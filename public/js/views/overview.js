import { h, formatBytes, relative, openDialog } from "../core.js";
import { t } from "../i18n.js";
import { panel, statusChip } from "./form.js";
import { line } from "../voice.js";

const GLYPHS = {
  phone: "\u{1F4F1}",
  laptop: "\u{1F4BB}",
  tv: "\u{1F4FA}",
  console: "\u{1F3AE}",
  storage: "\u{1F5C4}",
  printer: "\u{1F5A8}",
  camera: "\u{1F4F7}",
  iot: "\u{1F321}",
  tablet: "\u{25AD}",
};

function glyphFor(device) {
  return GLYPHS[device.kind] ?? device.name.slice(0, 2).toUpperCase();
}

function layout(devices) {
  // Two full rings, offset from each other, so the stage is used evenly instead of
  // leaving a dead half. The inner ring holds the busiest devices.
  const total = devices.length;
  const innerCount = Math.min(total, Math.ceil(total / 2));
  return devices.map((device, index) => {
    const ring = index < innerCount ? 0 : 1;
    const ringIndex = ring === 0 ? index : index - innerCount;
    const ringCount = ring === 0 ? innerCount : total - innerCount;
    const offset = ring === 0 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / Math.max(1, ringCount);
    const angle = offset + (ringIndex / Math.max(1, ringCount)) * Math.PI * 2;
    const radiusX = ring === 0 ? 27 : 43;
    const radiusY = ring === 0 ? 26 : 40;
    return {
      device,
      x: 50 + Math.cos(angle) * radiusX,
      y: 50 + Math.sin(angle) * radiusY,
      ring,
    };
  });
}

export default {
  id: "overview",
  label: "overview",
  icon: "◉",
  description: "Live topology, health and what changed",
  render(ctx) {
    const { state } = ctx;
    const { config, world, health } = state;
    const admin = world.admin;
    const placed = layout(world.devices);

    function inspect(device) {
      openDialog({
        title: device.name,
        body: h(
          "dl",
          { class: "kv" },
          row("Address", device.ip ?? "none"),
          row("MAC", device.mac),
          row("Link", device.link === "wired" ? "Ethernet" : `${device.link} · ${device.band ?? ""}`),
          row("Vendor", device.vendor),
          row("Signal", device.rssi === null ? "wired" : `${device.rssi} dBm`),
          row("Received", formatBytes(device.rx)),
          row("Sent", formatBytes(device.tx)),
          row("State", device.online ? t("status.online") : device.stale ? t("status.stale") : t("status.offline")),
          row("Static lease", device.static ? "yes" : "no"),
        ),
        actions: [
          { label: t("action.close"), variant: "primary" },
          {
            label: t("devices.block"),
            variant: "danger",
            onClick: () => {
              ctx.navigate("devices");
              return true;
            },
          },
        ],
      });
    }

    const links = placed.map(({ device, x, y }) =>
      h("line", {
        ns: "svg",
        x1: 50,
        y1: 50,
        x2: x,
        y2: y,
        class: device.online ? "" : "is-idle",
        "vector-effect": "non-scaling-stroke",
      }),
    );

    const stage = h(
      "section",
      { class: "stage reveal", "aria-label": t("overview.live") },
      h("div", { class: "stage__grid", "aria-hidden": "true" }),
      h("div", { class: "stage__rings", "aria-hidden": "true" }),
      h(
        "svg",
        {
          ns: "svg",
          class: "link",
          "aria-hidden": "true",
          viewBox: "0 0 100 100",
          preserveAspectRatio: "none",
          focusable: "false",
        },
        ...links,
      ),
      h(
        "div",
        { class: "core" },
        h(
          "div",
          { class: "core__orb", "aria-hidden": "true" },
          h("span", { class: "core__mark" }, markFor(state.profile)),
        ),
        h("span", { class: "core__label" }, config.hostname),
        h("span", { class: "core__meta" }, `${config.lan.ip}/${config.lan.prefix} · ${config.wan.label}`),
      ),
      ...placed.map(({ device, x, y }) =>
        h(
          "button",
          {
            class: `node ${device.online ? "" : "node--off"}`,
            type: "button",
            style: { left: `${x}%`, top: `${y}%` },
            "data-name": `${device.name} · ${device.ip ?? "no address"}`,
            "aria-label": `${device.name}, ${device.ip ?? "no address"}, ${device.online ? t("status.online") : t("status.offline")}`,
            onclick: () => inspect(device),
          },
          h("span", { class: "node__dot", "aria-hidden": "true" }),
          h("span", { class: "node__glyph", "aria-hidden": "true" }, glyphFor(device)),
          h("span", { class: "sr-only" }, device.name),
        ),
      ),
      h(
        "div",
        { class: "legend" },
        h("span", {}, h("i", { style: { background: "var(--ok)" } }), `${world.totals.online} ${t("status.online").toLowerCase()}`),
        h("span", {}, h("i", { style: { background: "var(--bad)" } }), `${world.devices.length - world.totals.online} ${t("status.offline").toLowerCase()}`),
        h("span", { class: "faint" }, t("overview.tapHint")),
      ),
    );

    const kpis = h(
      "div",
      { class: "grid grid--3" },
      stat(t("status.internet"), world.internet ? "Up" : "Down", `${config.wan.label}${config.wan.missing.length ? ` · needs ${config.wan.missing.join(", ")}` : ""}`),
      stat(t("overview.clients"), String(world.totals.online), `${world.devices.length} known devices`),
      stat(t("overview.flowIn"), formatBytes(world.totals.rx), `${formatBytes(world.totals.tx)} ${t("overview.flowOut").toLowerCase()} since boot`),
      stat(t("overview.wifi"), String(config.reality.wifiNetworks), `${config.reality.guestNetworks} guest networks`),
      stat("Port forwards", String(config.reality.openForwards), config.firewall.dmz ? `DMZ → ${config.firewall.dmz}` : "no DMZ"),
      stat("Revision", String(state.revision), `${state.snapshots.length} snapshots`),
    );

    const diagnostics = h(
      "div",
      { class: "diag-list" },
      ...(config.diagnostics.length
        ? config.diagnostics.map((diag) =>
            h(
              "div",
              { class: `diag diag--${diag.level}` },
              h("span", {}, diag.level === "error" ? "✕" : diag.level === "warning" ? "!" : "i"),
              h("span", {}, diag.message),
              h("span", { class: "spacer" }),
              h("code", {}, diag.code),
            ),
          )
        : [h("p", { class: "muted" }, line("diagnostics.clear"))]),
    );

    const changes = state.changesSinceBoot.length
      ? h(
          "div",
          { class: "table-wrap" },
          h(
            "table",
            { class: "table" },
            h("thead", {}, h("tr", {}, h("th", {}, "Setting"), h("th", {}, "Factory value"), h("th", {}, "Now"))),
            h(
              "tbody",
              {},
              ...state.changesSinceBoot.slice(0, 25).map((change) =>
                h(
                  "tr",
                  {},
                  h("td", {}, h("code", {}, change.key)),
                  h("td", { class: "mono" }, change.before || "—"),
                  h("td", { class: "mono" }, change.after || "—"),
                ),
              ),
            ),
          ),
        )
      : h("p", { class: "muted" }, t("overview.none"));

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      h(
        "div",
        { class: "view-head" },
        h(
          "div",
          { class: "view-head__text" },
          h("p", { class: "eyebrow" }, state.profile),
          h("h1", {}, config.hostname),
          h("p", {}, t("overview.subtitle")),
        ),
        h(
          "div",
          { class: "view-head__actions" },
          statusChip(health.state === "healthy" ? "ok" : health.state === "attention" ? "warn" : "bad", t(`status.${health.state}`)),
          admin.reachable
            ? statusChip("ok", t("status.reachable"))
            : h(
                "button",
                { class: "btn btn--danger btn--sm", type: "button", onclick: () => ctx.navigate("rescue") },
                t("status.lockedOut"),
              ),
        ),
      ),
      admin.reachable
        ? null
        : h(
            "div",
            { class: "notice notice--bad reveal" },
            h("span", { class: "notice__icon" }, "✕"),
            h("span", { class: "notice__text" }, h("strong", {}, t("rescue.title")), h("span", {}, admin.reason)),
            h("span", { class: "spacer" }),
            h("button", { class: "btn btn--sm", type: "button", onclick: () => ctx.navigate("rescue") }, "Rescue console"),
          ),
      stage,
      kpis,
      h(
        "div",
        { class: "grid grid--wide" },
        panel("Diagnostics", "What the firmware would do with the current settings.", diagnostics),
        panel(
          "Recent changes",
          "Newest first. Every entry came from this sandbox.",
          h(
            "div",
            { class: "stack--tight" },
            ...(state.history.slice(0, 6).length
              ? state.history.slice(0, 6).map((entry) =>
                  h(
                    "div",
                    { class: "kv__row" },
                    h("dt", {}, `${entry.kind} · ${relative(entry.at)}`),
                    h("dd", {}, entry.reason || `${entry.changes.length} settings`),
                  ),
                )
              : [h("p", { class: "muted" }, "No changes yet.")]),
          ),
        ),
      ),
      panel("Changes from the factory defaults", "The baseline the sandbox started from.", changes),
    );
  },
};

function markFor(profile) {
  // The model is the useful identity here; the host name is already printed below.
  const model = String(profile).replace(/^[A-Z]+-/, "");
  return model.slice(0, 2).toUpperCase();
}

function row(label, value) {
  return h("div", { class: "kv__row" }, h("dt", {}, label), h("dd", {}, value));
}

function stat(label, value, meta) {
  return h(
    "div",
    { class: "stat reveal" },
    h("span", { class: "stat__label" }, label),
    h("span", { class: "stat__value" }, value),
    meta ? h("span", { class: "stat__meta" }, meta) : null,
  );
}
