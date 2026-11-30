import { h } from "../core.js";
import { t } from "../i18n.js";
import { field, panel, toggle } from "./form.js";

export default {
  id: "vpn",
  label: "vpn",
  icon: "⛨",
  description: "Tunnels in and out",
  render(ctx) {
    const { state, editor } = ctx;
    const { vpn } = state.config;
    const nvram = state.nvram;
    const patch = (key) => (value) => editor.set(key, value);

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      h(
        "div",
        { class: "view-head" },
        h(
          "div",
          { class: "view-head__text" },
          h("h1", {}, t("vpn.title")),
          h("p", {}, t("vpn.subtitle")),
        ),
      ),
      panel(
        t("vpn.server"),
        "Accept a tunnel from a phone or a laptop away from home.",
        toggle({
          key: "vpn_server_enable",
          label: t("vpn.server"),
          value: nvram.vpn_server_enable ?? "0",
          onChange: patch("vpn_server_enable"),
        }),
        h(
          "div",
          { class: "field-row" },
          field({
            key: "vpn_server_port",
            label: t("vpn.port"),
            value: nvram.vpn_server_port ?? "1194",
            type: "number",
            onChange: patch("vpn_server_port"),
          }),
          field({
            key: "vpn_server_proto",
            label: "Protocol",
            value: nvram.vpn_server_proto ?? "udp",
            options: [
              { value: "udp", label: "UDP" },
              { value: "tcp", label: "TCP" },
            ],
            onChange: patch("vpn_server_proto"),
          }),
        ),
        field({
          key: "vpn_server_subnet",
          label: t("vpn.subnet"),
          value: nvram.vpn_server_subnet ?? "",
          placeholder: "10.8.0.0",
          onChange: patch("vpn_server_subnet"),
        }),
        toggle({
          key: "vpn_server_localonly",
          label: "Reach only the router, not the network behind it",
          value: nvram.vpn_server_localonly ?? "0",
          onChange: patch("vpn_server_localonly"),
        }),
      ),
      panel(
        t("vpn.clients"),
        "Tunnels this router opens to somewhere else.",
        h(
          "div",
          { class: "table-wrap" },
          h(
            "table",
            { class: "table" },
            h(
              "thead",
              {},
              h("tr", {}, h("th", {}, "Slot"), h("th", {}, "On"), h("th", {}, "Server"), h("th", {}, "Port"), h("th", {}, "Protocol")),
            ),
            h(
              "tbody",
              {},
              ...vpn.openvpnClient.units.map((unit) =>
                h(
                  "tr",
                  {},
                  h("td", {}, `Client ${unit.unit}`),
                  h("td", {}, unit.enabled ? "yes" : "no"),
                  h("td", { class: "mono" }, unit.address || "—"),
                  h("td", { class: "mono" }, String(unit.port)),
                  h("td", {}, unit.proto),
                ),
              ),
            ),
          ),
        ),
      ),
      panel(
        t("vpn.wireguard"),
        "A lighter tunnel with a fixed set of peers.",
        toggle({
          key: "wgc_enable",
          label: t("vpn.wireguard"),
          value: nvram.wgc_enable ?? "0",
          onChange: patch("wgc_enable"),
        }),
        field({
          key: "wgc_port",
          label: t("vpn.port"),
          value: nvram.wgc_port ?? "51820",
          type: "number",
          onChange: patch("wgc_port"),
        }),
      ),
    );
  },
};
