import { h, formatTime, relative } from "../core.js";
import { t } from "../i18n.js";
import { panel, statusChip } from "./form.js";

export default {
  id: "overview",
  label: "overview",
  icon: "◉",
  description: "Health, address and what changed",
  render(ctx) {
    const { state } = ctx;
    const { config, world, health } = state;
    const admin = world.admin;

    const hero = h(
      "section",
      { class: "hero reveal" },
      h(
        "div",
        { class: "hero__top" },
        h(
          "div",
          { class: "hero__name" },
          h("p", { class: "eyebrow" }, state.profile),
          h("strong", {}, config.hostname),
          h("span", {}, `${config.lan.ip}/${config.lan.prefix} · ${config.wan.label}`),
        ),
        h("span", { class: "spacer" }),
        statusChip(health.state === "healthy" ? "ok" : health.state === "attention" ? "warn" : "bad", t(`status.${health.state}`)),
        statusChip(world.internet ? "ok" : "bad", world.internet ? t("status.internet") : t("status.noInternet")),
        statusChip(admin.reachable ? "ok" : "bad", admin.reachable ? t("status.reachable") : t("status.lockedOut")),
      ),
      admin.reachable
        ? null
        : h(
            "div",
            { class: "notice notice--bad" },
            h("span", { class: "notice__icon" }, "✕"),
            h(
              "span",
              { class: "notice__text" },
              h("strong", {}, t("rescue.title")),
              h("span", {}, admin.reason),
            ),
            h("span", { class: "spacer" }),
            h(
              "button",
              { class: "btn btn--sm", type: "button", onclick: () => ctx.navigate("rescue") },
              "Open the rescue console",
            ),
          ),
    );

    const stats = h(
      "div",
      { class: "grid grid--3" },
      stat(t("status.internet"), world.internet ? "Up" : "Down", `${config.wan.label}${config.wan.missing.length ? ` · needs ${config.wan.missing.join(", ")}` : ""}`),
      stat(t("overview.clients"), String(world.totals.online), `${world.devices.length} known devices`),
      stat(t("overview.wifi"), String(config.reality.wifiNetworks), `${config.reality.guestNetworks} guest networks`),
      stat(t("overview.lan"), `${config.lan.ip}`, `pool ${config.lan.dhcp.start}–${config.lan.dhcp.end}`),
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
        : [h("p", { class: "muted" }, "Nothing to report. The router is behaving itself.")]),
    );

    const changes = state.changesSinceBoot.length
      ? h(
          "div",
          { class: "table-wrap" },
          h(
            "table",
            { class: "table" },
            h("thead", {}, h("tr", {}, h("th", {}, "Setting"), h("th", {}, "From the defaults"), h("th", {}, "Now"))),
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

    const radios = h(
      "div",
      { class: "grid grid--3" },
      ...config.radios.map((radio) =>
        h(
          "div",
          { class: "stat" },
          h("span", { class: "stat__label" }, radio.band),
          h("span", { class: "stat__value" }, radio.ssid),
          h(
            "span",
            { class: "stat__meta" },
            `${radio.enabled ? radio.security : "off"} · ${radio.autoChannel ? "auto channel" : `channel ${radio.channel}`} · ${radio.width} MHz`,
          ),
        ),
      ),
    );

    const recent = state.history.slice(0, 6);

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      hero,
      stats,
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
            ...(recent.length
              ? recent.map((entry) =>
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
      panel("Wireless", "One card per radio, as the firmware models them.", radios),
      panel("Changes from the factory defaults", "The baseline the sandbox started from.", changes),
      h(
        "p",
        { class: "faint", style: { textAlign: "center" } },
        `Started ${formatTime(state.createdAt)} · revision ${state.revision} · seed ${state.seed.slice(0, 8)}`,
      ),
    );
  },
};

function stat(label, value, meta) {
  return h(
    "div",
    { class: "stat" },
    h("span", { class: "stat__label" }, label),
    h("span", { class: "stat__value" }, value),
    meta ? h("span", { class: "stat__meta" }, meta) : null,
  );
}
