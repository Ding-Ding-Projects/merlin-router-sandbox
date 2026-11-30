import { api } from "../api.js";
import { h } from "../core.js";
import { t } from "../i18n.js";
import { panel } from "./form.js";

let cache = null;

export default {
  id: "about",
  label: "about",
  icon: "ⓘ",
  description: "Where the defaults came from",
  async render(ctx) {
    if (!cache) cache = await api.source();
    const { provenance, baseline, server } = cache;
    const counts = provenance.counts ?? {};

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      h(
        "div",
        { class: "view-head" },
        h(
          "div",
          { class: "view-head__text" },
          h("h1", {}, t("about.title")),
          h("p", {}, t("about.subtitle")),
        ),
      ),
      panel(
        "The firmware this sandbox reads",
        "Nothing here is a guess about how a Merlin router behaves. The names, the defaults and the pages come from the source tree.",
        h(
          "dl",
          { class: "kv" },
          row(t("about.upstream"), h("a", { href: provenance.upstream, rel: "noreferrer noopener", target: "_blank" }, provenance.upstream)),
          row(t("about.tag"), provenance.tag),
          row(t("about.commit"), h("code", {}, String(provenance.commit).slice(0, 12))),
          row(t("about.licence"), provenance.license),
          row("Profile", baseline.profile),
          row("Rows evaluated", String(baseline.rows)),
          row("Server", `${server.version} · up ${server.uptimeSeconds}s`),
        ),
      ),
      panel(
        t("about.counts"),
        "Extracted once from the source tree and checked in, so the sandbox runs without the firmware.",
        h(
          "div",
          { class: "grid grid--3" },
          stat(t("about.defaults"), counts.nvramDefaults),
          stat(t("about.pages"), counts.pageInventory),
          stat(t("about.menu"), counts.menuItems),
          stat("Interface strings", counts.strings),
        ),
      ),
      baseline.unresolvedConditions?.length
        ? panel(
            "Conditions the sandbox could not decide",
            "The defaults table wraps many rows in preprocessor conditions. These ones use something other than defined() and integer tests, so the row is left out rather than guessed.",
            h(
              "ul",
              { class: "stack--tight mono" },
              ...baseline.unresolvedConditions.slice(0, 20).map((condition) => h("li", {}, condition)),
            ),
          )
        : null,
      panel(
        "What this sandbox is not",
        "Honest limits matter more than a longer feature list.",
        h(
          "ul",
          { class: "stack--tight" },
          h("li", {}, "It does not run the router firmware. It reproduces the settings model and the behaviour those settings produce."),
          h("li", {}, "It cannot produce a Merlin settings backup file. That format is encrypted and is not reproduced here."),
          h("li", {}, "It never contacts a real router, and it never opens a real SSH or web port on your network."),
          h("li", {}, "Values you export are real firmware variable names, so a reviewed export can be applied to hardware."),
        ),
      ),
    );
  },
};

function row(label, value) {
  return h("div", { class: "kv__row" }, h("dt", {}, label), h("dd", {}, value));
}

function stat(label, value) {
  return h(
    "div",
    { class: "stat" },
    h("span", { class: "stat__label" }, label),
    h("span", { class: "stat__value" }, String(value ?? "—")),
  );
}
