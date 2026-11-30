import { h, toast } from "../core.js";
import { t } from "../i18n.js";
import { panel } from "./form.js";

export default {
  id: "parental",
  label: "parental",
  icon: "◔",
  description: "Time windows per device",
  render(ctx) {
    const { state, editor } = ctx;
    const { parental } = state.config;
    const nvram = state.nvram;

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      h(
        "div",
        { class: "view-head" },
        h(
          "div",
          { class: "view-head__text" },
          h("h1", {}, t("parental.title")),
          h("p", {}, t("parental.subtitle")),
        ),
      ),
      panel(
        "Schedules",
        parental.controls.length ? `${parental.controls.length} device(s) on a schedule.` : t("parental.none"),
        parental.controls.length
          ? h(
              "div",
              { class: "table-wrap" },
              h(
                "table",
                { class: "table" },
                h("thead", {}, h("tr", {}, h("th", {}, "Device"), h("th", {}, "Window"), h("th", {}, "State"))),
                h(
                  "tbody",
                  {},
                  ...parental.controls.map((control) =>
                    h(
                      "tr",
                      {},
                      h("td", { class: "mono" }, control.mac),
                      h("td", {}, control.timemode || "—"),
                      h("td", {}, control.enable ? "enforcing" : "off"),
                    ),
                  ),
                ),
              ),
            )
          : h("p", { class: "muted" }, t("parental.none")),
      ),
      panel(
        "Put a device on a schedule",
        "The sandbox stores the rule exactly as the firmware does.",
        h(
          "div",
          { class: "field-row" },
          h(
            "label",
            { class: "field" },
            h("span", {}, "Device MAC"),
            h("input", {
              type: "text",
              placeholder: "AA:BB:CC:DD:EE:FF",
              oninput: (event) => (state.__parentalMac = event.target.value),
            }),
          ),
          h(
            "label",
            { class: "field" },
            h("span", {}, "Window"),
            h("input", {
              type: "text",
              placeholder: "Mon-Fri 08:00-20:00",
              oninput: (event) => (state.__parentalWindow = event.target.value),
            }),
          ),
          h(
            "button",
            {
              class: "btn btn--sm",
              type: "button",
              onclick: () => {
                const mac = state.__parentalMac;
                const window = state.__parentalWindow;
                if (!mac) {
                  toast("Enter a device MAC first.", { tone: "bad" });
                  return;
                }
                const index = parental.controls.length;
                editor.set(`MULTIFILTER_MAC${index}`, mac);
                editor.set(`MULTIFILTER_TIME${index}`, window ?? "");
                editor.set(`MULTIFILTER_ENABLE${index}`, "Enable");
              },
            },
            "Add",
          ),
        ),
        nvram.dnsfilter_enable_x
          ? h("p", { class: "faint" }, `DNS filter: ${nvram.dnsfilter_enable_x === "1" ? "on" : "off"}`)
          : null,
      ),
    );
  },
};
