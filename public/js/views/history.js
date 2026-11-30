import { api } from "../api.js";
import { h, openDialog, toast, formatTime, relative } from "../core.js";
import { t } from "../i18n.js";
import { sound } from "../sound.js";
import { panel } from "./form.js";

export default {
  id: "history",
  label: "history",
  icon: "◷",
  description: "Every change and snapshot",
  render(ctx) {
    const { state, refresh } = ctx;

    async function snapshot() {
      const label = `Revision ${state.revision}`;
      try {
        await api.snapshot(label);
        sound.saved();
        toast("Snapshot taken.", { tone: "ok" });
        refresh();
      } catch (error) {
        sound.failed();
        toast(error.message, { tone: "bad" });
      }
    }

    async function restore(id) {
      try {
        await api.restore(id);
        sound.saved();
        toast("Snapshot restored.", { tone: "ok" });
        refresh();
      } catch (error) {
        sound.failed();
        toast(error.message, { tone: "bad" });
      }
    }

    async function reset() {
      openDialog({
        title: t("action.reset"),
        body: h("p", {}, "Every setting returns to the firmware's own defaults. Snapshots and history stay."),
        actions: [
          { label: t("action.cancel"), variant: "ghost" },
          {
            label: t("action.reset"),
            variant: "danger",
            onClick: async () => {
              try {
                await api.reset();
                sound.saved();
                toast("Back to factory defaults.", { tone: "ok" });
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
          h("h1", {}, t("history.title")),
          h("p", {}, t("history.subtitle")),
        ),
        h(
          "div",
          { class: "view-head__actions" },
          h("button", { class: "btn btn--sm", type: "button", onclick: snapshot }, t("action.snapshot")),
          h("button", { class: "btn btn--danger btn--sm", type: "button", onclick: reset }, t("action.reset")),
        ),
      ),
      panel(
        t("history.snapshot"),
        state.snapshots.length ? `${state.snapshots.length} saved states.` : t("history.none"),
        h(
          "div",
          { class: "stack--tight" },
          ...(state.snapshots.length
            ? [...state.snapshots].reverse().map((snapshot) =>
                h(
                  "div",
                  { class: "kv__row" },
                  h("dt", {}, `${snapshot.label} · ${relative(snapshot.at)}`),
                  h(
                    "dd",
                    {},
                    h(
                      "button",
                      { class: "btn btn--sm", type: "button", onclick: () => restore(snapshot.id) },
                      t("action.restore"),
                    ),
                  ),
                ),
              )
            : [h("p", { class: "muted" }, t("history.none"))]),
        ),
      ),
      panel(
        "Timeline",
        "Newest first.",
        h(
          "div",
          { class: "stack--tight" },
          ...state.history.map((entry) =>
            h(
              "div",
              { class: "timeline" },
              h(
                "div",
                { class: "timeline__head" },
                h("strong", {}, entry.kind),
                h("span", { class: "faint" }, relative(entry.at)),
              ),
              h("p", {}, entry.reason || `${entry.changes.length} settings`),
              entry.changes.length
                ? h(
                    "details",
                    {},
                    h("summary", {}, `${entry.changes.length} setting${entry.changes.length === 1 ? "" : "s"}`),
                    h(
                      "table",
                      { class: "table" },
                      h("tbody", {}, ...entry.changes.map((change) =>
                        h("tr", {}, h("td", {}, h("code", {}, change.key)), h("td", { class: "mono" }, change.before || "—"), h("td", { class: "mono" }, change.after || "—")),
                      )),
                    ),
                  )
                : null,
            ),
          ),
        ),
      ),
      h("p", { class: "faint", style: { textAlign: "center" } }, `Created ${formatTime(state.createdAt)}`),
    );
  },
};
