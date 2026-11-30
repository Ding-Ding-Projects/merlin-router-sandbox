import { api } from "../api.js";
import { h, toast } from "../core.js";
import { t } from "../i18n.js";
import { sound } from "../sound.js";
import { field, panel, toggle } from "./form.js";

export default {
  id: "network",
  label: "network",
  icon: "⌗",
  description: "Address, DHCP and leases",
  render(ctx) {
    const { state, editor, refresh } = ctx;
    const { lan } = state.config;
    const nvram = state.nvram;
    const patch = (key) => (value) => editor.set(key, value);

    const leases = state.world.leases ?? [];

    async function renew() {
      try {
        await api.renewLease();
        sound.saved();
        toast("This device asked for a new address.", { tone: "ok" });
        refresh();
      } catch (error) {
        sound.failed();
        toast(error.message, { tone: "bad" });
      }
    }

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      h(
        "div",
        { class: "view-head" },
        h(
          "div",
          { class: "view-head__text" },
          h("h1", {}, t("network.title")),
          h("p", {}, t("network.subtitle")),
        ),
        h(
          "div",
          { class: "view-head__actions" },
          h("button", { class: "btn btn--sm", type: "button", onclick: renew }, t("action.renew")),
        ),
      ),
      h(
        "div",
        { class: "grid grid--2" },
        panel(
          "Router address",
          "Changing this moves the router. Devices keep their old address until they renew.",
          field({
            key: "lan_ipaddr",
            label: t("network.lanIp"),
            value: nvram.lan_ipaddr ?? lan.ip,
            onChange: patch("lan_ipaddr"),
            explain:
              "Devices keep the address they already hold. Changing this moves the router away from them until each one renews, which is why the preview warns before it applies.",
          }),
          field({
            key: "lan_netmask",
            label: t("network.mask"),
            value: nvram.lan_netmask ?? lan.mask,
            onChange: patch("lan_netmask"),
          }),
          field({
            key: "lan_hostname",
            label: "Host name",
            value: nvram.lan_hostname ?? lan.hostname,
            onChange: patch("lan_hostname"),
          }),
          field({
            key: "lan_domain",
            label: t("network.domain"),
            value: nvram.lan_domain ?? lan.domain,
            onChange: patch("lan_domain"),
          }),
        ),
        panel(
          t("network.dhcp"),
          "The window the router hands addresses from.",
          toggle({
            key: "dhcp_enable_x",
            label: t("network.dhcp"),
            value: nvram.dhcp_enable_x ?? "1",
            onChange: patch("dhcp_enable_x"),
          }),
          h(
            "div",
            { class: "field-row" },
            field({
              key: "dhcp_start",
              label: t("network.poolStart"),
              value: nvram.dhcp_start ?? lan.dhcp.start,
              onChange: patch("dhcp_start"),
            }),
            field({
              key: "dhcp_end",
              label: t("network.poolEnd"),
              value: nvram.dhcp_end ?? lan.dhcp.end,
              onChange: patch("dhcp_end"),
            }),
          ),
          field({
            key: "dhcp_lease",
            label: t("network.lease"),
            value: nvram.dhcp_lease ?? String(lan.dhcp.lease),
            type: "number",
            onChange: patch("dhcp_lease"),
            help: "Seconds. 86400 is one day.",
          }),
        ),
      ),
      panel(
        t("network.leases"),
        `${leases.length} device${leases.length === 1 ? "" : "s"} hold an address.`,
        h(
          "div",
          { class: "table-wrap" },
          h(
            "table",
            { class: "table" },
            h("thead", {}, h("tr", {}, h("th", {}, "Device"), h("th", {}, "Address"), h("th", {}, "MAC"))),
            h(
              "tbody",
              {},
              ...(leases.length
                ? leases.map((lease) =>
                    h(
                      "tr",
                      {},
                      h("td", {}, lease.hostname),
                      h("td", { class: "mono" }, lease.ip),
                      h("td", { class: "mono" }, lease.mac),
                    ),
                  )
                : [h("tr", {}, h("td", { colspan: "3" }, "No device holds a lease right now."))]),
            ),
          ),
        ),
      ),
      panel(
        "Computed subnet",
        "What the router derives from the two values above.",
        h(
          "dl",
          { class: "kv" },
          h("div", { class: "kv__row" }, h("dt", {}, "Network"), h("dd", {}, lan.subnet ? `${lan.subnet.network}/${lan.prefix}` : "invalid")),
          h("div", { class: "kv__row" }, h("dt", {}, "Usable range"), h("dd", {}, lan.subnet ? `${lan.subnet.first} – ${lan.subnet.last}` : "—")),
          h("div", { class: "kv__row" }, h("dt", {}, "Broadcast"), h("dd", {}, lan.subnet?.broadcast ?? "—")),
          h("div", { class: "kv__row" }, h("dt", {}, "Addresses"), h("dd", {}, lan.subnet?.size ?? "—")),
        ),
      ),
    );
  },
};
