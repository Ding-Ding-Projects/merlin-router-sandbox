import { api } from "../api.js";
import { h, openDialog, toast, formatBytes } from "../core.js";
import { t } from "../i18n.js";
import { sound } from "../sound.js";
import { panel, statusChip } from "./form.js";

function blockKeyFor(state, mac) {
  for (let index = 1; index <= 16; index += 1) {
    if (state.nvram[`fw_lw_enable_x${index}`] === mac) return `fw_lw_enable_x${index}`;
  }
  for (let index = 1; index <= 16; index += 1) {
    if (!state.nvram[`fw_lw_enable_x${index}`]) return `fw_lw_enable_x${index}`;
  }
  return null;
}

export default {
  id: "devices",
  label: "devices",
  icon: "◍",
  description: "The simulated household",
  render(ctx) {
    const { state, refresh } = ctx;
    const devices = state.world.devices;

    async function block(device) {
      const key = blockKeyFor(state, device.mac);
      if (!key) {
        toast("Every firewall slot is full.", { tone: "bad" });
        return;
      }
      try {
        await api.apply({ [key]: device.mac, fw_enable_x: "1" }, `Blocked ${device.name}`);
        sound.saved();
        toast(`${device.name} is blocked.`, { tone: "ok" });
        refresh();
      } catch (error) {
        sound.failed();
        toast(error.message, { tone: "bad" });
      }
    }

    async function unblock(device) {
      const patch = {};
      for (let index = 1; index <= 16; index += 1) {
        if (state.nvram[`fw_lw_enable_x${index}`] === device.mac) patch[`fw_lw_enable_x${index}`] = "";
      }
      if (!Object.keys(patch).length) return;
      try {
        await api.apply(patch, `Unblocked ${device.name}`);
        sound.saved();
        toast(`${device.name} is allowed again.`, { tone: "ok" });
        refresh();
      } catch (error) {
        sound.failed();
        toast(error.message, { tone: "bad" });
      }
    }

    function detail(device) {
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
          row("State", device.online ? t("status.online") : t("status.offline")),
          row("Static lease", device.static ? "yes" : "no"),
        ),
        actions: [{ label: t("action.close"), variant: "primary" }],
      });
    }

    const rows = devices.map((device) =>
      h(
        "tr",
        {},
        h(
          "td",
          {},
          h(
            "button",
            { class: "btn btn--ghost btn--sm", type: "button", onclick: () => detail(device) },
            device.name,
          ),
        ),
        h("td", { class: "mono" }, device.ip ?? "—"),
        h("td", { class: "mono" }, device.mac),
        h("td", {}, device.link === "wired" ? "Ethernet" : `${device.link} ${device.band ?? ""}`),
        h("td", { class: "num" }, device.rssi === null ? "—" : `${device.rssi} dBm`),
        h("td", { class: "num" }, `${formatBytes(device.rx)} ↓`),
        h(
          "td",
          {},
          statusChip(device.online ? "ok" : "bad", device.online ? t("status.online") : t("status.offline")),
        ),
        h(
          "td",
          {},
          h(
            "button",
            {
              class: "btn btn--sm",
              type: "button",
              onclick: () => (device.online ? block(device) : unblock(device)),
            },
            device.online ? t("devices.block") : t("devices.unblock"),
          ),
        ),
      ),
    );

    const blocked = state.config.firewall.rules;

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      h(
        "div",
        { class: "view-head" },
        h(
          "div",
          { class: "view-head__text" },
          h("h1", {}, t("devices.title")),
          h("p", {}, t("devices.subtitle")),
        ),
      ),
      panel(
        "Devices",
        `${devices.filter((d) => d.online).length} of ${devices.length} are online.`,
        h(
          "div",
          { class: "table-wrap" },
          h(
            "table",
            { class: "table" },
            h(
              "thead",
              {},
              h(
                "tr",
                {},
                h("th", {}, t("devices.name")),
                h("th", {}, t("devices.address")),
                h("th", {}, "MAC"),
                h("th", {}, t("devices.link")),
                h("th", {}, t("devices.signal")),
                h("th", {}, t("devices.traffic")),
                h("th", {}, t("devices.state")),
                h("th", {}, ""),
              ),
            ),
            h("tbody", {}, ...rows),
          ),
        ),
      ),
      blocked.length
        ? panel(
            "Blocked by the firewall",
            "A device in this list is refused at the router.",
            h(
              "div",
              { class: "stack--tight" },
              ...blocked.map((rule) =>
                h(
                  "div",
                  { class: "kv__row" },
                  h("dt", {}, `Rule ${rule.index}`),
                  h("dd", {}, rule.local || rule.remote || "—"),
                ),
              ),
            ),
          )
        : null,
    );
  },
};

function row(label, value) {
  return h("div", { class: "kv__row" }, h("dt", {}, label), h("dd", {}, value));
}
