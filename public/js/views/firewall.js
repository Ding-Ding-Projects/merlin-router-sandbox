import { api } from "../api.js";
import { h, toast } from "../core.js";
import { t } from "../i18n.js";
import { sound } from "../sound.js";
import { field, panel, toggle } from "./form.js";

export default {
  id: "firewall",
  label: "firewall",
  icon: "▤",
  description: "Port forwards, DMZ and filters",
  render(ctx) {
    const { state, editor, refresh } = ctx;
    const { firewall } = state.config;
    const nvram = state.nvram;
    const patch = (key) => (value) => editor.set(key, value);

    const testBox = h("input", { type: "number", min: "1", max: "65535", value: "8080", "aria-label": "Port to test" });
    const testOut = h("div", { class: "notice", hidden: true });

    async function runTest() {
      try {
        const result = await api.testPort(Number(testBox.value));
        testOut.hidden = false;
        testOut.className = `notice ${result.reachable ? "notice--ok" : "notice--warn"}`;
        testOut.replaceChildren(
          h("span", { class: "notice__icon" }, result.reachable ? "✓" : "!"),
          h(
            "span",
            { class: "notice__text" },
            h("strong", {}, result.reachable ? `${t("firewall.passed")} ${result.target ?? "a device"}` : t("firewall.blocked")),
            h("span", {}, result.path),
          ),
        );
      } catch (error) {
        toast(error.message, { tone: "bad" });
      }
    }

    const forwardRows = firewall.forwards.map((forward) =>
      h(
        "tr",
        {},
        h("td", {}, forward.name || `Rule ${forward.index}`),
        h("td", { class: "mono" }, forward.port),
        h("td", { class: "mono" }, forward.ipaddr),
        h("td", {}, forward.proto),
        h(
          "td",
          {},
          h(
            "button",
            {
              class: "btn btn--ghost btn--sm",
              type: "button",
              onclick: () => {
                editor.set(`vts_port_x${forward.index}`, "");
                editor.set(`vts_ipaddr_x${forward.index}`, "");
                editor.set(`vts_name${forward.index}`, "");
              },
            },
            t("action.delete"),
          ),
        ),
      ),
    );

    const nextSlot = findNextForwardSlot(nvram);

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      h(
        "div",
        { class: "view-head" },
        h(
          "div",
          { class: "view-head__text" },
          h("h1", {}, t("firewall.title")),
          h("p", {}, t("firewall.subtitle")),
        ),
      ),
      panel(
        "Policy",
        "The master switch and the two rules that catch most problems.",
        toggle({
          key: "fw_enable_x",
          label: t("firewall.enabled"),
          value: nvram.fw_enable_x ?? "1",
          onChange: patch("fw_enable_x"),
        }),
        toggle({
          key: "fw_dos_x",
          label: t("firewall.dos"),
          value: nvram.fw_dos_x ?? "0",
          onChange: patch("fw_dos_x"),
        }),
        field({
          key: "dmz_ipaddr",
          label: t("firewall.dmz"),
          value: nvram.dmz_ipaddr ?? "",
          placeholder: "0.0.0.0",
          onChange: patch("dmz_ipaddr"),
          help: "An address here receives every unsolicited inbound port.",
        }),
      ),
      panel(
        t("firewall.forwards"),
        "A forward beats the DMZ and the default drop.",
        h(
          "div",
          { class: "table-wrap" },
          h(
            "table",
            { class: "table" },
            h(
              "thead",
              {},
              h("tr", {}, h("th", {}, "Rule"), h("th", {}, t("firewall.port")), h("th", {}, t("firewall.target")), h("th", {}, t("firewall.proto")), h("th", {}, "")),
            ),
            h("tbody", {}, ...(forwardRows.length ? forwardRows : [h("tr", {}, h("td", { colspan: "5" }, "No forwards."))])),
          ),
        ),
        nextSlot
          ? h(
              "div",
              { class: "field-row" },
              field({
                key: `vts_name${nextSlot}`,
                label: "New rule name",
                value: nvram[`vts_name${nextSlot}`] ?? "",
                onChange: patch(`vts_name${nextSlot}`),
              }),
              field({
                key: `vts_port_x${nextSlot}`,
                label: t("firewall.port"),
                value: nvram[`vts_port_x${nextSlot}`] ?? "",
                placeholder: "8080",
                onChange: patch(`vts_port_x${nextSlot}`),
              }),
              field({
                key: `vts_ipaddr_x${nextSlot}`,
                label: t("firewall.target"),
                value: nvram[`vts_ipaddr_x${nextSlot}`] ?? "",
                onChange: patch(`vts_ipaddr_x${nextSlot}`),
              }),
              field({
                key: `vts_proto_x${nextSlot}`,
                label: t("firewall.proto"),
                value: nvram[`vts_proto_x${nextSlot}`] ?? "TCP",
                options: [
                  { value: "TCP", label: "TCP" },
                  { value: "UDP", label: "UDP" },
                  { value: "BOTH", label: "Both" },
                ],
                onChange: patch(`vts_proto_x${nextSlot}`),
              }),
            )
          : h("p", { class: "faint" }, "All 32 forward slots are in use."),
      ),
      panel(
        t("firewall.test"),
        "Ask the router what it would do with a packet from outside.",
        h(
          "div",
          { class: "row" },
          testBox,
          h("button", { class: "btn btn--sm", type: "button", onclick: runTest }, t("firewall.test")),
        ),
        testOut,
      ),
      panel(
        "Filters",
        "URL and keyword filtering runs on the DNS and HTTP paths.",
        toggle({
          key: "url_enable_x",
          label: "URL filter",
          value: nvram.url_enable_x ?? "0",
          onChange: patch("url_enable_x"),
        }),
        field({
          key: "url_list",
          label: "Blocked addresses",
          value: nvram.url_list ?? "",
          onChange: patch("url_list"),
          help: "Separate entries with <.",
        }),
        toggle({
          key: "keyword_enable",
          label: "Keyword filter",
          value: nvram.keyword_enable ?? "0",
          onChange: patch("keyword_enable"),
        }),
        field({
          key: "keyword_list",
          label: "Blocked words",
          value: nvram.keyword_list ?? "",
          onChange: patch("keyword_list"),
        }),
      ),
    );

    function findNextForwardSlot(values) {
      for (let index = 1; index <= 32; index += 1) {
        if (!values[`vts_port_x${index}`] && !values[`vts_ipaddr_x${index}`]) return index;
      }
      return null;
    }
  },
};
