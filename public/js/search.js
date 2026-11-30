// The one search surface: navigation, settings keys, devices and scenarios.
// Typing filters in plain text; the builder beside it can take over with a pattern.

import { h, mount } from "./core.js";
import { t } from "./i18n.js";
import { compile, createRegexBuilder, matchAll } from "./regex.js";

let panel = null;
let builder = null;
let sources = { views: [], settings: [], devices: [], scenarios: [] };
let results = [];
let active = 0;
let mode = "plain";
let lastQuery = "";

function buildIndex(state, viewList) {
  sources = {
    views: viewList.map((view) => ({
      kind: "view",
      title: view.label,
      detail: view.description,
      action: view.id,
      icon: view.icon,
    })),
    settings: Object.keys(state?.nvram ?? {}).map((key) => ({
      kind: "setting",
      title: key,
      detail: `${String(state.nvram[key]).slice(0, 80) || "(empty)"}`,
      action: key,
      icon: "⚙",
    })),
    devices: (state?.world?.devices ?? []).map((device) => ({
      kind: "device",
      title: device.name,
      detail: `${device.ip ?? "no address"} · ${device.mac}`,
      action: device.id,
      icon: "◍",
    })),
    scenarios: [],
  };
}

export function configureSearch({ state, views, scenarios }) {
  buildIndex(state, views);
  sources.scenarios = (scenarios ?? []).map((scenario) => ({
    kind: "scenario",
    title: scenario.title,
    detail: scenario.summary,
    action: scenario.id,
    icon: "⚠",
  }));
}

function matches(item, query, regex) {
  if (!query) return true;
  if (regex) {
    regex.lastIndex = 0;
    return regex.test(item.title) || regex.test(item.detail ?? "");
  }
  const needle = query.toLowerCase();
  return item.title.toLowerCase().includes(needle) || String(item.detail ?? "").toLowerCase().includes(needle);
}

export function runQuery(query) {
  lastQuery = query;
  let regex = null;
  if (mode === "regex") {
    const compiled = compile(query, builder?.value.flags ?? "gi");
    if (compiled.ok) regex = compiled.regex;
  }
  const all = [...sources.views, ...sources.devices, ...sources.scenarios, ...sources.settings];
  results = all.filter((item) => matches(item, query, regex)).slice(0, 60);
  render();
  return { count: results.length, regex: Boolean(regex) };
}

function render() {
  if (!panel) return;
  const list = panel.querySelector("#search-results");
  if (!list) return;
  mount(
    list,
    ...(results.length
      ? results.map((item, index) =>
          h(
            "button",
            {
              type: "button",
              class: "result",
              "aria-selected": String(index === active),
              onclick: () => choose(item),
            },
            h("span", { "aria-hidden": "true" }, item.icon ?? "•"),
            h(
              "span",
              { class: "result__body" },
              h("strong", {}, item.title),
              h("span", {}, `${item.kind} · ${String(item.detail ?? "").slice(0, 90)}`),
            ),
          ),
        )
      : [h("p", { class: "result" }, lastQuery ? `Nothing matches “${lastQuery}”.` : "Type to search views, settings and devices.")]),
  );
  const status = panel.querySelector("#search-status");
  if (status) {
    status.textContent = lastQuery
      ? `${results.length} result${results.length === 1 ? "" : "s"}${mode === "regex" ? " (regular expression)" : ""}`
      : "Settings, devices and pages";
  }
}

function choose(item) {
  if (!item) return;
  close();
  window.dispatchEvent(new CustomEvent("sandbox:search-select", { detail: item }));
}

export function openSearch() {
  if (!panel) return;
  panel.hidden = false;
  const input = panel.querySelector("#search-input");
  input.value = "";
  active = 0;
  runQuery("");
  input.focus();
  builder?.focus();
}

export function close() {
  if (panel) panel.hidden = true;
}

export function isOpen() {
  return Boolean(panel && !panel.hidden);
}

export function createSearchPanel() {
  const input = h("input", {
    id: "search-input",
    type: "search",
    placeholder: "Search settings, devices, pages…",
    autocomplete: "off",
    spellcheck: "false",
    "aria-label": "Search the sandbox",
    "aria-controls": "search-results",
  });
  const status = h("span", { id: "search-status", class: "faint" });
  const list = h("div", { id: "search-results", class: "searchpanel__results", role: "listbox" });

  builder = createRegexBuilder({
    id: "search-regex",
    getQuery: () => input.value,
    initialFlags: "gi",
    onMode: (value) => {
      mode = value;
      runQuery(input.value);
    },
    onFlags: () => runQuery(input.value),
    onPattern: (value) => {
      if (value.commit && value.pattern) {
        input.value = value.pattern;
        mode = "regex";
        runQuery(value.pattern);
      }
    },
  });

  input.addEventListener("input", () => {
    active = 0;
    runQuery(input.value);
    builder.refresh();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      active = Math.min(results.length - 1, active + 1);
      render();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      active = Math.max(0, active - 1);
      render();
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(results[active]);
    } else if (event.key === "Escape") {
      close();
    }
  });

  panel = h(
    "div",
    {
      class: "searchpanel",
      hidden: true,
      onclick: (event) => {
        if (event.target === panel) close();
      },
    },
    h(
      "div",
      { class: "searchpanel__card", role: "dialog", "aria-modal": "true", "aria-label": "Search" },
      h(
        "div",
        { class: "searchpanel__input" },
        h("span", { "aria-hidden": "true" }, "⌕"),
        input,
        h("kbd", { class: "faint" }, "Esc"),
      ),
      list,
      builder.root,
      h("div", { class: "searchpanel__foot" }, status, h("span", { class: "spacer" }), h("span", {}, "↑↓ to move · Enter to open")),
    ),
  );

  document.body.append(panel);
  render();
  return panel;
}

export function searchMatches(pattern, flags, text) {
  const compiled = compile(pattern, flags);
  if (!compiled.ok) return { ok: false, error: compiled.error };
  return { ok: true, ...matchAll(compiled.regex, text) };
}

export { t };
