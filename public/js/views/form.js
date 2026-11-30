// Staged editing: a field only writes to a patch. Nothing reaches the router
// until the person looks at the preview and applies it.

import { api } from "../api.js";
import { h, mount, openDialog, toast } from "../core.js";
import { t } from "../i18n.js";
import { sound } from "../sound.js";
import { line } from "../voice.js";

export function createEditor({ getState, refresh }) {
  const patch = new Map();
  let bar = null;

  function set(key, value) {
    const current = getState().nvram[key] ?? "";
    if (String(value) === String(current)) patch.delete(key);
    else patch.set(key, String(value));
    updateBar();
  }

  function discard() {
    patch.clear();
    refresh({ keepEditor: false });
  }

  function count() {
    return patch.size;
  }

  function patchObject() {
    return Object.fromEntries(patch);
  }

  function updateBar() {
    if (!bar) return;
    bar.hidden = patch.size === 0;
    const label = bar.querySelector("[data-count]");
    if (label) {
      label.textContent =
        patch.size === 0
          ? ""
          : `${patch.size} pending change${patch.size === 1 ? "" : "s"}`;
    }
  }

  async function previewAndApply() {
    if (!patch.size) return;
    let preview;
    try {
      preview = await api.preview(patchObject());
    } catch (error) {
      toast(error.message, { tone: "bad" });
      return;
    }
    if (!preview.ok) {
      openDialog({
        title: "These values cannot be applied",
        body: h(
          "ul",
          { class: "stack--tight" },
          ...preview.errors.map((entry) => h("li", {}, h("code", {}, entry.key), ` ${entry.message}`)),
        ),
        actions: [{ label: t("action.close"), variant: "primary" }],
      });
      return;
    }
    if (!preview.changes.length) {
      toast(line("save.nothing"));
      patch.clear();
      updateBar();
      return;
    }

    const body = h(
      "div",
      { class: "stack" },
      preview.addressChange
        ? h(
            "div",
            { class: `notice ${preview.addressChange.sameSubnet ? "notice--warn" : "notice--bad"}` },
            h("span", { class: "notice__icon" }, preview.addressChange.sameSubnet ? "!" : "✕"),
            h(
              "span",
              { class: "notice__text" },
              h("strong", {}, "The router address moves"),
              h("span", {}, preview.addressChange.message),
            ),
          )
        : null,
      h(
        "table",
        { class: "table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Setting"), h("th", {}, "Now"), h("th", {}, "After"))),
        h(
          "tbody",
          {},
          ...preview.changes.slice(0, 30).map((change) =>
            h(
              "tr",
              {},
              h("td", {}, h("code", {}, change.key)),
              h("td", { class: "mono" }, change.before || "—"),
              h("td", { class: "mono" }, change.after || "—"),
            ),
          ),
        ),
      ),
      preview.diff?.length
        ? h(
            "div",
            { class: "stack--tight" },
            h("h3", {}, "What changes in the world"),
            h(
              "ul",
              { class: "stack--tight" },
              ...preview.diff.map((entry) =>
                h("li", {}, `${entry.label}: ${entry.before} → ${entry.after}`),
              ),
            ),
          )
        : null,
      preview.diagnostics?.length
        ? h(
            "div",
            { class: "stack--tight" },
            h("h3", {}, "Diagnostics after applying"),
            h(
              "div",
              { class: "diag-list" },
              ...preview.diagnostics.map((diag) =>
                h(
                  "div",
                  { class: `diag diag--${diag.level}` },
                  h("span", {}, diag.level === "error" ? "✕" : diag.level === "warning" ? "!" : "i"),
                  h("span", {}, diag.message),
                ),
              ),
            ),
          )
        : null,
    );

    openDialog({
      title: "Apply these changes?",
      body,
      actions: [
        { label: t("action.cancel"), variant: "ghost" },
        {
          label: t("action.apply"),
          variant: "primary",
          onClick: async () => {
            sound.applyStart();
            try {
              const result = await api.apply(patchObject(), "Applied from the sandbox");
              patch.clear();
              updateBar();
              sound.saved();
              toast(line("apply.saved"), { tone: "ok" });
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

  bar = h(
    "div",
    { class: "applybar", hidden: true },
    h("span", { "data-count": true }),
    h("span", { class: "spacer" }),
    h("button", { class: "btn btn--ghost btn--sm", type: "button", onclick: discard }, t("action.cancel")),
    h(
      "button",
      { class: "btn btn--primary btn--sm", type: "button", onclick: previewAndApply },
      t("action.apply"),
    ),
  );

  return {
    set,
    discard,
    count,
    patchObject,
    bar,
    refresh() {
      updateBar();
    },
  };
}

// A labelled input bound to one NVRAM key.
// A small help bubble beside a label. It is a real button so it reaches the help
// text by keyboard, and the text is always present in the accessibility tree.
export function info(text) {
  const id = `info-${Math.random().toString(36).slice(2, 9)}`;
  const bubble = h("span", { class: "info__bubble", id, role: "note", hidden: true }, text);
  const button = h(
    "button",
    {
      class: "info__button",
      type: "button",
      "aria-label": "More about this setting",
      "aria-expanded": "false",
      "aria-controls": id,
      onclick: (event) => {
        event.preventDefault();
        const open = bubble.hidden;
        bubble.hidden = !open;
        button.setAttribute("aria-expanded", String(open));
        button.closest(".field")?.classList.toggle("is-explained", open);
      },
    },
    "i",
  );
  return h("span", { class: "info" }, button, bubble);
}

export function field({ key, label, value, type = "text", help, placeholder, options, onChange, disabled, explain }) {
  let control;
  if (options) {
    control = h(
      "select",
      { id: `f-${key}`, onchange: (event) => onChange?.(event.target.value) },
      ...options.map((option) =>
        h(
          "option",
          { value: option.value, selected: String(option.value) === String(value) },
          option.label,
        ),
      ),
    );
  } else {
    control = h("input", {
      id: `f-${key}`,
      type,
      value: value ?? "",
      placeholder: placeholder ?? "",
      autocomplete: "off",
      spellcheck: "false",
      disabled,
      oninput: (event) => onChange?.(event.target.value),
    });
  }
  return h(
    "label",
    { class: "field", for: `f-${key}` },
    h("span", {}, label, explain ? info(explain) : null),
    control,
    help ? h("small", {}, help) : null,
  );
}

export function toggle({ key, label, value, help, onChange, disabled }) {
  const input = h("input", {
    type: "checkbox",
    id: `t-${key}`,
    checked: String(value) === "1",
    disabled,
    onchange: (event) => onChange?.(event.target.checked ? "1" : "0"),
  });
  return h(
    "label",
    { class: "check", for: `t-${key}` },
    input,
    h("span", {}, h("strong", { style: { display: "block", fontWeight: 500 } }, label), help ? h("small", { class: "faint" }, help) : null),
  );
}

export function statusChip(kind, label) {
  return h("span", { class: `chip chip--${kind}` }, h("span", { class: "chip__dot" }), label);
}

export function panel(title, subtitle, ...body) {
  return h(
    "section",
    { class: "panel reveal" },
    h("div", { class: "panel__head" }, h("div", {}, h("h2", {}, title), subtitle ? h("p", {}, subtitle) : null)),
    h("div", { class: "panel__body" }, ...body),
  );
}

export function emptyState(text) {
  return h("p", { class: "muted" }, text);
}

export { mount };
