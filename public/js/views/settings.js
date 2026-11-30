import { api } from "../api.js";
import { h, mount, toast } from "../core.js";
import { LANGUAGES, setLanguage, t } from "../i18n.js";
import {
  EASINGS,
  MOTION_KINDS,
  MOTION_PROFILES,
  applyTheme,
  getPrefs,
  resetPrefs,
  setPref,
} from "../prefs.js";
import { createRegexBuilder, compile, matchAll } from "../regex.js";
import { sound } from "../sound.js";
import { applyWording, currentWording, restoreWording, validateWording, celebrate } from "../vocab.js";
import { FUNNY_LABELS, line } from "../voice.js";
import { info, panel } from "./form.js";

export default {
  id: "settings",
  label: "settings",
  icon: "⚙",
  description: "Appearance, wording, every setting",
  render(ctx) {
    const { state, editor, refresh } = ctx;
    const prefs = getPrefs();

    const motionHost = h("div", { class: "stack" });
    const searchHost = h("div", { class: "stack" });
    const wordingStatus = h("p", { class: "faint" });

    function updateWordingStatus() {
      const stored = currentWording();
      wordingStatus.textContent = stored && Object.keys(stored).length
        ? `${Object.keys(stored).length} phrase(s) replaced in this browser.`
        : "No personal wording is loaded.";
    }

    function renderMotion() {
      const current = getPrefs().motion;
      const kinds = MOTION_KINDS.map((kind) => {
        const value = current.kinds[kind.id] ?? { on: true, duration: 240, delay: 0, easing: "standard" };
        return h(
          "div",
          { class: "kv__row" },
          h(
            "dt",
            { style: { minWidth: "150px" } },
            h("strong", { style: { display: "block", color: "var(--text)", fontWeight: 500 } }, kind.label),
          ),
          h(
            "dd",
            { style: { display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" } },
            h("input", {
              type: "checkbox",
              checked: value.on,
              "aria-label": `${kind.label} motion on`,
              onchange: (event) => {
                setPref({ motion: { kinds: { [kind.id]: { on: event.target.checked } } } });
                applyTheme();
              },
            }),
            h("input", {
              type: "range",
              min: "0",
              max: "900",
              step: "20",
              value: String(value.duration),
              "aria-label": `${kind.label} duration`,
              oninput: (event) => {
                setPref({ motion: { kinds: { [kind.id]: { duration: Number(event.target.value) } } } });
                applyTheme();
              },
            }),
            h("span", { class: "faint mono" }, `${value.duration} ms`),
            h(
              "select",
              {
                "aria-label": `${kind.label} easing`,
                onchange: (event) => {
                  setPref({ motion: { kinds: { [kind.id]: { easing: event.target.value } } } });
                },
              },
              ...Object.keys(EASINGS).map((name) =>
                h("option", { value: name, selected: value.easing === name }, name),
              ),
            ),
          ),
        );
      });

      mount(
        motionHost,
        h(
          "div",
          { class: "row" },
          h(
            "label",
            { class: "check" },
            h("input", {
              type: "checkbox",
              checked: current.enabled,
              onchange: (event) => {
                setPref({ motion: { enabled: event.target.checked } });
                applyTheme();
              },
            }),
            h("span", {}, "Animate this app"),
          ),
          h(
            "label",
            { class: "row", style: { gap: "8px" } },
            h("span", { class: "faint" }, "Speed"),
            h("input", {
              type: "range",
              min: "0.5",
              max: "2",
              step: "0.05",
              value: String(current.speed),
              oninput: (event) => {
                setPref({ motion: { speed: Number(event.target.value) } });
                applyTheme();
              },
            }),
            h("span", { class: "faint mono" }, `${current.speed}×`),
          ),
        ),
        h(
          "div",
          { class: "row" },
          ...Object.entries(MOTION_PROFILES).map(([name, profile]) =>
            h(
              "button",
              {
                class: "btn btn--sm",
                type: "button",
                onclick: () => {
                  for (const [kind, value] of Object.entries(profile.kinds)) {
                    setPref({ motion: { kinds: { [kind]: value } } });
                  }
                  setPref({ motion: { speed: profile.speed } });
                  applyTheme();
                  renderMotion();
                  toast(`${name} motion applied.`);
                },
              },
              name[0].toUpperCase() + name.slice(1),
            ),
          ),
          h("span", { class: "spacer" }),
          h("span", { class: "faint" }, "Reduced-motion always wins over these."),
        ),
        h("div", { class: "kv" }, ...kinds),
      );
    }

    function renderSearch() {
      const input = h("input", {
        type: "search",
        placeholder: "Filter every setting, for example wl1_ or dhcp",
        "aria-label": "Filter settings",
      });
      const rows = h("div", { class: "table-wrap", style: { maxHeight: "340px" } });
      let mode = "plain";
      let pattern = "";
      let flags = "i";

      function filter() {
        let regex = null;
        if (mode === "regex" && pattern) {
          const compiled = compile(pattern, flags);
          if (compiled.ok) regex = compiled.regex;
        }
        const query = input.value.trim();
        const keys = Object.keys(state.nvram).sort();
        const shown = keys
          .filter((key) => {
            if (regex) {
              const { matches } = matchAll(regex, `${key} ${state.nvram[key]}`, { limit: 2 });
              return matches.length > 0;
            }
            if (!query) return true;
            return key.toLowerCase().includes(query.toLowerCase()) || String(state.nvram[key]).toLowerCase().includes(query.toLowerCase());
          })
          .slice(0, 300);
        mount(
          rows,
          h(
            "table",
            { class: "table" },
            h("thead", {}, h("tr", {}, h("th", {}, "Setting"), h("th", {}, "Value"), h("th", {}, ""))),
            h(
              "tbody",
              {},
              ...shown.map((key) =>
                h(
                  "tr",
                  {},
                  h("td", {}, h("code", {}, key)),
                  h(
                    "td",
                    {},
                    h("input", {
                      type: "text",
                      value: state.nvram[key],
                      "aria-label": key,
                      onchange: (event) => editor.set(key, event.target.value),
                    }),
                  ),
                  h("td", {}, state.baseline?.derivedKeys?.includes(key) ? h("span", { class: "chip" }, "derived") : null),
                ),
              ),
            ),
          ),
        );
      }

      const builder = createRegexBuilder({
        id: "settings-regex",
        getQuery: () => input.value,
        initialFlags: "i",
        onMode: (value) => {
          mode = value;
          filter();
        },
        onFlags: (value) => {
          flags = value;
          filter();
        },
        onPattern: (value) => {
          if (value.pattern) {
            pattern = value.pattern;
            mode = "regex";
            filter();
          }
        },
      });

      input.addEventListener("input", filter);
      filter();
      mount(
        searchHost,
        h("div", { class: "row" }, input, h("span", { class: "faint" }, `${Object.keys(state.nvram).length} settings`)),
        builder.root,
        rows,
      );
    }

    const fileInput = h("input", {
      type: "file",
      accept: "application/json,.json",
      onchange: async (event) => {
        const chosen = event.target.files?.[0];
        if (!chosen) return;
        const text = await chosen.text();
        const result = validateWording(text);
        if (!result.ok) {
          sound.failed();
          toast(result.error, { tone: "bad" });
          return;
        }
        applyWording(result.mapping);
        celebrate(result.headline);
        updateWordingStatus();
      },
    });

    renderMotion();
    renderSearch();
    updateWordingStatus();

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      h(
        "div",
        { class: "view-head" },
        h("div", { class: "view-head__text" }, h("h1", {}, t("settings.title"))),
      ),
      panel(
        t("settings.appearance"),
        "Stored in this browser only.",
        h(
          "div",
          { class: "field-row" },
          h(
            "label",
            { class: "field" },
            h("span", {}, t("settings.theme")),
            h(
              "select",
              {
                onchange: (event) => {
                  setPref({ theme: event.target.value });
                  applyTheme();
                },
              },
              ...[
                ["system", "Follow this device"],
                ["dark", "Dark"],
                ["light", "Light"],
              ].map(([value, label]) => h("option", { value, selected: getPrefs().theme === value }, label)),
            ),
          ),
          h(
            "label",
            { class: "field" },
            h("span", {}, t("settings.language")),
            h(
              "select",
              {
                onchange: (event) => {
                  setPref({ language: event.target.value });
                  setLanguage(event.target.value);
                  refresh({ nav: true });
                },
              },
              ...LANGUAGES.map((entry) => h("option", { value: entry.code, selected: prefs.language === entry.code }, entry.label)),
            ),
          ),
          h(
            "label",
            { class: "field" },
            h(
              "span",
              {},
              t("app.density"),
              info("Dense removes about a sixth of the vertical spacing. Nothing is hidden, only tightened."),
            ),
            h(
              "select",
              {
                onchange: (event) => {
                  setPref({ density: event.target.value });
                  applyTheme();
                },
              },
              h("option", { value: "comfortable", selected: getPrefs().density === "comfortable" }, "Comfortable"),
              h("option", { value: "dense", selected: getPrefs().density === "dense" }, "Dense"),
            ),
          ),
        ),
        h(
          "div",
          { class: "field" },
          h("span", {}, t("app.accent")),
          h(
            "div",
            { class: "row" },
            h("input", {
              type: "range",
              min: "0",
              max: "359",
              step: "1",
              value: String(getPrefs().accentHue),
              "aria-label": t("app.accent"),
              style: { flex: "1" },
              oninput: (event) => {
                setPref({ accentHue: Number(event.target.value) });
                applyTheme();
                document.body.style.background = "";
              },
            }),
            h("span", { class: "faint mono" }, String(getPrefs().accentHue)),
            ...[0, 60, 120, 205, 280, 330].map((hue) =>
              h("button", {
                class: "flag",
                type: "button",
                title: "Accent " + hue,
                style: { background: "oklch(0.72 0.16 " + hue + ")", width: "22px", minWidth: "22px", height: "22px", padding: "0" },
                "aria-label": "Accent hue " + hue,
                onclick: () => {
                  setPref({ accentHue: hue });
                  applyTheme();
                  refresh();
                },
              }),
            ),
          ),
        ),
        h(
          "label",
          { class: "check" },
          h("input", {
            type: "checkbox",
            checked: getPrefs().notifications,
            onchange: (event) => setPref({ notifications: event.target.checked }),
          }),
          h("span", {}, "Show the notification count in the top bar"),
        ),
        h(
          "div",
          { class: "row" },
          h(
            "button",
            {
              class: "btn btn--ghost btn--sm",
              type: "button",
              onclick: () => {
                const payload = {
                  kind: "merlin-router-sandbox-preferences",
                  version: 1,
                  prefs: getPrefs(),
                  wording: currentWording() ?? {},
                };
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
                const link = document.createElement("a");
                link.href = URL.createObjectURL(blob);
                link.download = "merlin-sandbox-preferences.json";
                link.click();
                URL.revokeObjectURL(link.href);
              },
            },
            "Export preferences",
          ),
          h(
            "label",
            { class: "btn btn--ghost btn--sm", style: { cursor: "pointer" } },
            "Import preferences",
            h("input", {
              type: "file",
              accept: "application/json,.json",
              style: { display: "none" },
              onchange: async (event) => {
                const chosen = event.target.files?.[0];
                if (!chosen) return;
                try {
                  const parsed = JSON.parse(await chosen.text());
                  if (parsed.kind !== "merlin-router-sandbox-preferences" || !parsed.prefs) {
                    throw new Error("That file is not a preferences export.");
                  }
                  setPref(parsed.prefs);
                  if (parsed.wording && Object.keys(parsed.wording).length) {
                    applyWording(parsed.wording, { silent: true });
                  }
                  applyTheme();
                  setLanguage(parsed.prefs.language ?? "en");
                  refresh({ nav: true });
                  toast("Preferences imported.", { tone: "ok" });
                } catch (error) {
                  sound.failed();
                  toast(error.message, { tone: "bad" });
                } finally {
                  event.target.value = "";
                }
              },
            }),
          ),
          h(
            "button",
            {
              class: "btn btn--ghost btn--sm",
              type: "button",
              onclick: () => {
                resetPrefs();
                applyTheme();
                setLanguage("en");
                refresh({ nav: true });
                toast("Preferences reset.", { tone: "ok" });
              },
            },
            t("app.resetPreferences"),
          ),
        ),
      ),
      panel(
        t("app.funny"),
        "Changes the small lines the app writes, never the facts.",
        h(
          "div",
          { class: "row" },
          h("input", {
            type: "range",
            min: "0",
            max: "3",
            step: "1",
            value: String(getPrefs().funny),
            "aria-label": t("app.funny"),
            style: { flex: "1" },
            oninput: (event) => {
              setPref({ funny: Number(event.target.value) });
              refresh();
            },
          }),
          h("span", { class: "chip" }, FUNNY_LABELS[Math.min(3, Math.max(0, Number(getPrefs().funny) || 0))]),
        ),
        h("p", { class: "muted", "aria-live": "polite" }, line("diagnostics.clear")),
      ),
      panel(
        t("settings.motion"),
        "Every kind can be tuned, and reduced-motion overrides all of it.",
        h(
          "p",
          { class: "faint" },
          "The operating system preference always wins. If it asks for reduced motion, the switches here cannot re-enable it.",
        ),
        motionHost,
      ),
      panel(
        t("settings.sounds"),
        t("settings.soundsHelp"),
        h(
          "label",
          { class: "check" },
          h("input", {
            type: "checkbox",
            checked: getPrefs().sounds.enabled,
            onchange: (event) => setPref({ sounds: { enabled: event.target.checked } }),
          }),
          h("span", {}, "Play a short cue on save and on failure"),
        ),
        h(
          "label",
          { class: "row" },
          h("span", { class: "faint" }, "Volume"),
          h("input", {
            type: "range",
            min: "0",
            max: "1",
            step: "0.05",
            value: String(getPrefs().sounds.volume),
            oninput: (event) => setPref({ sounds: { volume: Number(event.target.value) } }),
          }),
        ),
        h("button", { class: "btn btn--sm", type: "button", onclick: () => sound.saved() }, "Test the sound"),
      ),
      panel(
        t("settings.wording"),
        t("settings.wordingHelp"),
        fileInput,
        wordingStatus,
        h(
          "div",
          { class: "row" },
          h(
            "button",
            {
              class: "btn btn--sm",
              type: "button",
              onclick: () => {
                restoreWording();
                updateWordingStatus();
                refresh({ nav: true });
                toast("Original wording restored.", { tone: "ok" });
              },
            },
            t("settings.wordingClear"),
          ),
        ),
      ),
      panel(t("settings.regex"), "Search every setting, with the builder beside it.", searchHost),
      h(
        "div",
        { class: "row", style: { justifyContent: "center" } },
        h("button", { class: "btn btn--danger btn--sm", type: "button", onclick: async () => {
          await api.signOut();
          location.href = "/login";
        } }, t("action.signOut")),
      ),
    );
  },
};
