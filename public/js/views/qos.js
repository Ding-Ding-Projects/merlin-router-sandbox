import { h } from "../core.js";
import { t } from "../i18n.js";
import { field, panel, toggle } from "./form.js";

export default {
  id: "qos",
  label: "qos",
  icon: "▚",
  description: "Shaping and priority",
  render(ctx) {
    const { state, editor } = ctx;
    const { qos } = state.config;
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
          h("h1", {}, t("qos.title")),
          h("p", {}, t("qos.subtitle")),
        ),
      ),
      panel(
        "Shaping",
        "The router only shapes what it knows the line can carry.",
        toggle({
          key: "qos_enable",
          label: t("qos.enabled"),
          value: nvram.qos_enable ?? "0",
          onChange: patch("qos_enable"),
        }),
        h(
          "div",
          { class: "field-row" },
          field({
            key: "qos_obw",
            label: `${t("qos.download")} (Mbps)`,
            value: nvram.qos_obw ?? "0",
            type: "number",
            onChange: patch("qos_obw"),
          }),
          field({
            key: "qos_ibw",
            label: `${t("qos.upload")} (Mbps)`,
            value: nvram.qos_ibw ?? "0",
            type: "number",
            onChange: patch("qos_ibw"),
          }),
        ),
        h(
          "p",
          { class: "faint" },
          "Set both a little below the line's real speed. A limit above it does nothing.",
        ),
      ),
      panel(
        t("qos.priority"),
        "Rules are matched in order; the first match wins.",
        h(
          "div",
          { class: "table-wrap" },
          h(
            "table",
            { class: "table" },
            h("thead", {}, h("tr", {}, h("th", {}, "Slot"), h("th", {}, "Name"), h("th", {}, "Address"), h("th", {}, "Ports"), h("th", {}, "Priority"))),
            h(
              "tbody",
              {},
              ...qos.priorities.map((rule) =>
                h(
                  "tr",
                  {},
                  h("td", {}, String(rule.index)),
                  h("td", {}, rule.name || "—"),
                  h("td", { class: "mono" }, rule.ip || "—"),
                  h("td", { class: "mono" }, rule.port || "—"),
                  h("td", {}, rule.priority || "default"),
                ),
              ),
            ),
          ),
        ),
        h(
          "div",
          { class: "field-row" },
          field({
            key: "qos_rule1_name",
            label: "Rule 1 name",
            value: nvram.qos_rule1_name ?? "",
            onChange: patch("qos_rule1_name"),
          }),
          field({
            key: "qos_rule1_ip",
            label: "Rule 1 address",
            value: nvram.qos_rule1_ip ?? "",
            onChange: patch("qos_rule1_ip"),
          }),
          field({
            key: "qos_rule1_prio",
            label: "Rule 1 priority",
            value: nvram.qos_rule1_prio ?? "0",
            options: [
              { value: "0", label: "Highest" },
              { value: "1", label: "High" },
              { value: "2", label: "Medium" },
              { value: "3", label: "Low" },
            ],
            onChange: patch("qos_rule1_prio"),
          }),
        ),
      ),
    );
  },
};
