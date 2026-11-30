import { api } from "../api.js";
import { h, toast } from "../core.js";
import { t } from "../i18n.js";
import { sound } from "../sound.js";
import { panel } from "./form.js";

export default {
  id: "rescue",
  label: "rescue",
  icon: "⛑",
  description: "Get back in after a lockout",
  render(ctx) {
    const { state, refresh } = ctx;
    const admin = state.world.admin;

    async function renew() {
      try {
        const result = await api.renewLease();
        sound.saved();
        toast(`This device now holds ${result.ip}.`, { tone: "ok" });
        refresh();
      } catch (error) {
        sound.failed();
        toast(error.message, { tone: "bad" });
      }
    }

    async function undo() {
      try {
        const result = await api.undo();
        if (!result.ok) throw new Error(result.error ?? "Nothing to undo");
        sound.saved();
        toast("The last change was undone.", { tone: "ok" });
        refresh();
      } catch (error) {
        sound.failed();
        toast(error.message, { tone: "bad" });
      }
    }

    async function reset() {
      try {
        await api.reset();
        sound.saved();
        toast("Factory defaults restored.", { tone: "ok" });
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
          h("h1", {}, t("rescue.title")),
          h("p", {}, t("rescue.body")),
        ),
      ),
      h(
        "div",
        { class: `notice ${admin.reachable ? "notice--ok" : "notice--bad"}` },
        h("span", { class: "notice__icon" }, admin.reachable ? "✓" : "✕"),
        h(
          "span",
          { class: "notice__text" },
          h("strong", {}, admin.reachable ? `${t("status.reachable")} at ${admin.ip}` : t("status.lockedOut")),
          h("span", {}, admin.reason ?? "This device sits on the router's own subnet."),
        ),
      ),
      panel(
        "Three ways back",
        "A real router offers none of these without a paperclip.",
        h(
          "div",
          { class: "row" },
          h("button", { class: "btn btn--primary btn--sm", type: "button", onclick: renew }, t("rescue.renew")),
          h("button", { class: "btn btn--sm", type: "button", onclick: undo }, t("rescue.undo")),
          h("button", { class: "btn btn--danger btn--sm", type: "button", onclick: reset }, t("rescue.reset")),
        ),
        h(
          "dl",
          { class: "kv" },
          h("div", { class: "kv__row" }, h("dt", {}, "This device"), h("dd", {}, admin.ip ?? "no address")),
          h("div", { class: "kv__row" }, h("dt", {}, "Router address"), h("dd", {}, `${state.config.lan.ip}/${state.config.lan.prefix}`)),
          h("div", { class: "kv__row" }, h("dt", {}, "Same subnet"), h("dd", {}, admin.reachable ? "yes" : "no")),
        ),
      ),
      panel(
        "Why this happens",
        "The mistake is common and worth seeing once.",
        h(
          "p",
          {},
          "Changing the router address moves the router. Every device keeps the address it already holds until its lease renews or it rejoins the network. On a real router that means the page you were using is now at an address your computer does not know how to reach.",
        ),
      ),
    );
  },
};
