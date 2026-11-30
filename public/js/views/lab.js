import { api } from "../api.js";
import { h, openDialog, toast } from "../core.js";
import { t } from "../i18n.js";
import { sound } from "../sound.js";
import { panel } from "./form.js";

let cached = null;

export default {
  id: "lab",
  label: "lab",
  icon: "⚠",
  description: "Known failures on purpose",
  async render(ctx) {
    if (!cached) cached = (await api.scenarios()).scenarios;
    const { refresh } = ctx;

    async function run(scenario) {
      openDialog({
        title: scenario.title,
        body: h(
          "div",
          { class: "stack" },
          h("p", {}, scenario.summary),
          h("p", { class: "faint" }, "The change is applied like any other. Undo it from the banner or from History."),
        ),
        actions: [
          { label: t("action.cancel"), variant: "ghost" },
          {
            label: t("lab.apply"),
            variant: "danger",
            onClick: async () => {
              try {
                await api.scenario(scenario.id);
                sound.saved();
                toast(`${scenario.title} applied.`, { tone: "ok" });
                refresh();
              } catch (error) {
                sound.failed();
                toast(error.message, { tone: "bad" });
              }
            },
          },
        ],
      });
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
          h("h1", {}, t("lab.title")),
          h("p", {}, t("lab.subtitle")),
        ),
      ),
      h(
        "div",
        { class: "grid grid--2" },
        ...cached.map((scenario) =>
          panel(
            scenario.title,
            scenario.summary,
            h(
              "div",
              { class: "row" },
              h("button", { class: "btn btn--danger btn--sm", type: "button", onclick: () => run(scenario) }, t("lab.apply")),
            ),
          ),
        ),
      ),
    );
  },
};
