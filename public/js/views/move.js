import { api, downloadUrl } from "../api.js";
import { h, toast } from "../core.js";
import { t } from "../i18n.js";
import { sound } from "../sound.js";
import { panel } from "./form.js";

export default {
  id: "move",
  label: "move",
  icon: "⇱",
  description: "Take settings out, bring them back",
  render(ctx) {
    const { refresh } = ctx;

    const file = h("input", {
      type: "file",
      accept: "application/json,.json",
      onchange: async (event) => {
        const chosen = event.target.files?.[0];
        if (!chosen) return;
        try {
          const text = await chosen.text();
          const parsed = JSON.parse(text);
          const result = await api.importJson(parsed);
          if (!result.ok) throw new Error(result.error ?? "Import refused");
          sound.saved();
          toast(`Imported ${result.applied ?? 0} settings.`, { tone: "ok" });
          refresh();
        } catch (error) {
          sound.failed();
          toast(error.message, { tone: "bad" });
        } finally {
          event.target.value = "";
        }
      },
    });

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      h(
        "div",
        { class: "view-head" },
        h(
          "div",
          { class: "view-head__text" },
          h("h1", {}, t("move.title")),
          h("p", {}, t("move.subtitle")),
        ),
      ),
      h(
        "div",
        { class: "grid grid--2" },
        exportCard("nvram", t("move.nvram"), t("move.nvramHelp"), "sandbox-nvram.txt"),
        exportCard("shell", t("move.shell"), t("move.shellHelp"), "sandbox-apply.sh"),
        exportCard("json", t("move.json"), t("move.jsonHelp"), "sandbox-export.json"),
      ),
      panel(
        "Import a sandbox export",
        "Only a file this sandbox produced is accepted.",
        file,
        h("p", { class: "faint" }, "An import is applied like any other change, and it appears in History."),
      ),
      panel(
        "What a real router accepts",
        "Two of these are usable on hardware, one is not.",
        h(
          "ul",
          { class: "stack--tight" },
          h("li", {}, h("code", {}, "nvram restore"), " reads the plain file on the router itself."),
          h("li", {}, "The shell script sets values with ", h("code", {}, "nvram set"), " and ends with a commit. Review it first: it overwrites what is there."),
          h("li", {}, "The JSON export is only for this sandbox. A real Merlin settings backup is a different, encrypted format."),
        ),
      ),
    );
  },
};

function exportCard(format, title, help, filename) {
  return panel(
    title,
    help,
    h(
      "div",
      { class: "row" },
      h(
        "a",
        { class: "btn btn--primary btn--sm", href: downloadUrl(format), download: filename },
        t("action.export"),
      ),
      h("span", { class: "faint mono" }, filename),
    ),
  );
}
