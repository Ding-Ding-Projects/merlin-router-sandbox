import { h } from "../core.js";
import { t } from "../i18n.js";
import { field, panel, toggle } from "./form.js";

const PROTOCOLS = [
  { value: "dhcp", label: "Automatic IP" },
  { value: "static", label: "Static IP" },
  { value: "pppoe", label: "PPPoE" },
  { value: "pptp", label: "PPTP" },
  { value: "l2tp", label: "L2TP" },
];

export default {
  id: "internet",
  label: "internet",
  icon: "⇄",
  description: "WAN, DNS and what is exposed",
  render(ctx) {
    const { state, editor } = ctx;
    const { wan } = state.config;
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
          h("h1", {}, t("internet.title")),
          h("p", {}, t("internet.subtitle")),
        ),
      ),
      wan.missing.length
        ? h(
            "div",
            { class: "notice notice--bad" },
            h("span", { class: "notice__icon" }, "✕"),
            h(
              "span",
              { class: "notice__text" },
              h("strong", {}, "The internet cannot come up"),
              h("span", {}, `${t("internet.missing")}: ${wan.missing.join(", ")}`),
            ),
          )
        : null,
      h(
        "div",
        { class: "grid grid--2" },
        panel(
          "Connection",
          "How the router asks the provider for an address.",
          field({
            key: "wan0_proto",
            label: t("internet.mode"),
            value: nvram.wan0_proto ?? "dhcp",
            options: PROTOCOLS,
            onChange: patch("wan0_proto"),
            explain:
              "The firmware only brings the WAN up when the fields this mode needs are filled. Switch to a mode and the missing fields appear as a diagnostic.",
          }),
          field({
            key: "wan0_hostname",
            label: t("internet.hostname"),
            value: nvram.wan0_hostname ?? "",
            onChange: patch("wan0_hostname"),
            help: "Sent with the DHCP request.",
          }),
          field({
            key: "wan0_mtu",
            label: t("internet.mtu"),
            value: nvram.wan0_mtu ?? "1500",
            type: "number",
            onChange: patch("wan0_mtu"),
            help: "1492 for PPPoE. Lower values often fix a stuck video call.",
            explain:
              "A packet larger than the path allows is dropped rather than fragmented on some providers, which shows up as a page that half-loads.",
          }),
        ),
        panel(
          t("internet.dns"),
          "Automatic uses the provider's servers.",
          field({
            key: "wan0_dns_x",
            label: "Mode",
            value: nvram.wan0_dns_x ?? "1",
            options: [
              { value: "1", label: "Automatic" },
              { value: "0", label: "Manual" },
            ],
            onChange: patch("wan0_dns_x"),
          }),
          field({
            key: "wan0_dns1_x",
            label: "Primary",
            value: nvram.wan0_dns1_x ?? "",
            onChange: patch("wan0_dns1_x"),
          }),
          field({
            key: "wan0_dns2_x",
            label: "Secondary",
            value: nvram.wan0_dns2_x ?? "",
            onChange: patch("wan0_dns2_x"),
          }),
        ),
      ),
      panel(
        "Exposure",
        "Every switch here opens something to the outside world.",
        toggle({
          key: "misc_http_x",
          label: t("internet.adminFromWan"),
          value: nvram.misc_http_x ?? "0",
          help: "A real router warns hard about this. The sandbox lets you do it and shows the result.",
          onChange: patch("misc_http_x"),
          explain:
            "Opening the page to the internet exposes the sign-in to every scanner on the network. The sandbox reports it as a diagnostic, not a suggestion.",
        }),
        field({
          key: "http_wanport",
          label: `${t("internet.adminFromWan")} · port`,
          value: nvram.http_wanport ?? "8443",
          type: "number",
          onChange: patch("http_wanport"),
        }),
        toggle({
          key: "upnp_enable_x",
          label: t("internet.upnp"),
          value: nvram.upnp_enable_x ?? "1",
          help: "When on, games and call apps open ports without asking.",
          onChange: patch("upnp_enable_x"),
        }),
        toggle({
          key: "dnssec_enable",
          label: "DNSSEC",
          value: nvram.dnssec_enable ?? "0",
          onChange: patch("dnssec_enable"),
        }),
      ),
      panel(
        t("internet.dualWan"),
        "A second uplink, and which one is preferred.",
        h(
          "dl",
          { class: "kv" },
          h("div", { class: "kv__row" }, h("dt", {}, "Enabled"), h("dd", {}, wan.dualWan.enabled ? "yes" : "no")),
          h("div", { class: "kv__row" }, h("dt", {}, "Primary"), h("dd", {}, wan.dualWan.primary || "none")),
          h("div", { class: "kv__row" }, h("dt", {}, "Secondary"), h("dd", {}, wan.dualWan.secondary || "none")),
        ),
      ),
    );
  },
};
