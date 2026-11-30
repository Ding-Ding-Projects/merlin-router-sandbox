import { api, setUnauthorizedHandler } from "./api.js";
import { announce, clear, h, mount, toast } from "./core.js";
import { setLanguage, t } from "./i18n.js";
import { applyTheme, getPrefs, setPref, subscribe } from "./prefs.js";
import { createSearchPanel, configureSearch, openSearch } from "./search.js";
import { setWordingChangeHandler, installDropTarget, loadStoredWording } from "./vocab.js";
import { primeAudio } from "./sound.js";
import { createEditor } from "./views/form.js";
import { startTour, tourSeen } from "./tour.js";

import overview from "./views/overview.js";
import devices from "./views/devices.js";
import internet from "./views/internet.js";
import network from "./views/network.js";
import wireless from "./views/wireless.js";
import firewall from "./views/firewall.js";
import vpn from "./views/vpn.js";
import qos from "./views/qos.js";
import parental from "./views/parental.js";
import lab from "./views/lab.js";
import history from "./views/history.js";
import move from "./views/move.js";
import settings from "./views/settings.js";
import about from "./views/about.js";
import rescue from "./views/rescue.js";

const VIEWS = [
  overview, devices, internet, network, wireless, firewall, vpn, qos, parental,
  lab, rescue, history, move, settings, about,
];

const GROUPS = [
  { label: "group.router", items: ["overview", "devices", "internet", "network", "wireless", "firewall", "vpn", "qos", "parental"] },
  { label: "group.safety", items: ["lab", "rescue", "history", "move"] },
  { label: "group.app", items: ["settings", "about"] },
];

const viewById = new Map(VIEWS.map((view) => [view.id, view]));

const state = {
  sandbox: null,
  scenarios: [],
  activeTab: null,
  tabs: [],
  editor: null,
};

const app = document.getElementById("app");
let railEl;
let tabsEl;
let contentEl;
let titleEl;
let pulseEl;

function tabTitle(id) {
  const view = viewById.get(id);
  return view ? t(`nav.${view.label}`, view.label) : id;
}

function initialTabs() {
  const prefs = getPrefs();
  if (Array.isArray(prefs.openTabs)) return prefs.openTabs.filter((id) => viewById.has(id));
  return VIEWS.map((view) => view.id).filter((id) => !prefs.closedTabs.includes(id));
}

function buildShell() {
  railEl = h("nav", { class: "rail", "aria-label": "Sections" });
  tabsEl = h("div", { class: "tabs", role: "tablist", "aria-label": "Open pages" });
  contentEl = h("main", { class: "content", id: "main", tabindex: "-1" });
  titleEl = h("div", { class: "topbar__title" }, h("strong", {}, t("app.name")), h("span", {}, t("app.tagline")));
  pulseEl = h("span", { class: "pulse", "aria-live": "polite" }, h("i", { class: "pulse__dot" }), h("span", {}, "…"));

  const searchButton = h(
    "button",
    { class: "searchbar", type: "button", onclick: () => openSearch(), "aria-label": t("action.search") },
    h("span", { "aria-hidden": "true" }, "⌕"),
    h("span", {}, "Search settings, devices, pages…"),
    h("kbd", {}, "Ctrl K"),
  );

  const topbar = h(
    "header",
    { class: "topbar" },
    h(
      "button",
      { class: "icon-btn", id: "rail-toggle", type: "button", "aria-label": "Sections", onclick: () => toggleRail() },
      "☰",
    ),
    titleEl,
    h("span", { class: "spacer" }),
    pulseEl,
    searchButton,
    h(
      "button",
      { class: "icon-btn", type: "button", "aria-label": t("app.notifications"), onclick: () => openNotifications() },
      "🔔",
    ),
    h(
      "button",
      { class: "icon-btn", type: "button", "aria-label": t("app.shortcuts"), onclick: () => openShortcuts() },
      "?",
    ),
  );

  mount(app, railEl, h("div", { class: "main" }, topbar, tabsEl, contentEl));
  app.dataset.rail = "closed";
}

function toggleRail() {
  app.dataset.rail = app.dataset.rail === "open" ? "closed" : "open";
}

function renderRail() {
  const sandbox = state.sandbox;
  const errors = sandbox?.config?.diagnostics?.filter((d) => d.level === "error").length ?? 0;
  clear(railEl).append(
    h(
      "div",
      { class: "brand" },
      h("span", { class: "brand__mark", "aria-hidden": "true" }, "MS"),
      h("span", { class: "brand__text" }, h("strong", {}, t("app.name")), h("span", {}, t("app.tagline"))),
    ),
    ...GROUPS.map((group) =>
      h(
        "div",
        { class: "nav-group" },
        h("p", { class: "nav-group__label" }, t(group.label)),
        ...group.items.map((id) => {
          const view = viewById.get(id);
          return h(
            "button",
            {
              class: "nav-item",
              type: "button",
              "aria-current": state.activeTab === id ? "page" : null,
              "aria-label": t(`nav.${view.label}`, view.label),
              onclick: () => navigate(id),
            },
            h("span", { class: "nav-item__icon", "aria-hidden": "true" }, view.icon),
            h("span", {}, t(`nav.${view.label}`, view.label)),
            id === "rescue" && errors
              ? h("span", { class: "nav-item__badge", "aria-label": `${errors} errors` }, String(errors))
              : null,
          );
        }),
      ),
    ),
    h(
      "div",
      { class: "rail__foot" },
      h(
        "button",
        {
          class: "nav-item",
          type: "button",
          "aria-label": t("action.undo"),
          onclick: () => navigate("history"),
        },
        h("span", { class: "nav-item__icon", "aria-hidden": "true" }, "↺"),
        h("span", {}, `${t("action.undo")} · r${sandbox?.revision ?? "—"}`),
      ),
    ),
  );
}

function renderPulse() {
  if (!pulseEl || !state.sandbox) return;
  const { health, world } = state.sandbox;
  const bad = health.state === "broken" || !world.admin.reachable;
  const warn = health.state === "attention";
  pulseEl.className = `pulse ${bad ? "pulse--bad" : warn ? "pulse--warn" : ""}`;
  pulseEl.replaceChildren(
    h("i", { class: "pulse__dot" }),
    h("span", {}, bad ? t("status.broken") : warn ? t("status.attention") : t("status.healthy")),
  );
}

function renderTabs() {
  clear(tabsEl).append(
    ...state.tabs.map((id) =>
      h(
        "button",
        {
          class: "tab",
          type: "button",
          role: "tab",
          "aria-selected": String(state.activeTab === id),
          onclick: () => navigate(id),
        },
        h("span", {}, tabTitle(id)),
        h(
          "span",
          {
            class: "tab__close",
            role: "button",
            tabindex: "0",
            "aria-label": `Close ${tabTitle(id)}`,
            onclick: (event) => {
              event.stopPropagation();
              closeTab(id);
            },
            onkeydown: (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                closeTab(id);
              }
            },
          },
          "×",
        ),
      ),
    ),
    h(
      "button",
      { class: "tab", type: "button", onclick: () => openCatalog(), "aria-label": "New tab" },
      "＋ New tab",
    ),
  );
}

function closeTab(id) {
  if (state.tabs.length === 1) return;
  const index = state.tabs.indexOf(id);
  state.tabs = state.tabs.filter((entry) => entry !== id);
  const prefs = getPrefs();
  setPref({ openTabs: state.tabs, closedTabs: [...new Set([...prefs.closedTabs, id])] });
  if (state.activeTab === id) state.activeTab = state.tabs[Math.max(0, index - 1)];
  renderTabs();
  renderView();
}

function openCatalog() {
  const input = h("input", { type: "search", placeholder: "Search the catalogue", "aria-label": "Search the catalogue" });
  const list = h("div", { class: "stack--tight" });
  const labelFor = (view) => t(`nav.${view.label}`, view.label);
  function filter() {
    const needle = input.value.toLowerCase();
    mount(
      list,
      ...VIEWS.filter(
        (view) => !needle || labelFor(view).toLowerCase().includes(needle) || view.description.toLowerCase().includes(needle),
      ).map((view) =>
        h(
          "button",
          {
            class: "result",
            type: "button",
            onclick: () => {
              if (!state.tabs.includes(view.id)) {
                state.tabs.push(view.id);
                setPref({ openTabs: state.tabs, closedTabs: getPrefs().closedTabs.filter((id) => id !== view.id) });
              }
              navigate(view.id);
              dialog.close();
            },
          },
          h("span", { "aria-hidden": "true" }, view.icon),
          h("span", { class: "result__body" }, h("strong", {}, labelFor(view)), h("span", {}, view.description)),
        ),
      ),
    );
  }
  input.addEventListener("input", filter);
  filter();
  const dialog = h(
    "dialog",
    { "aria-label": "New tab" },
    h("div", { class: "dialog__head" }, h("h2", {}, "New tab")),
    h(
      "div",
      { class: "dialog__body" },
      input,
      list,
      h(
        "button",
        {
          class: "btn btn--ghost btn--sm",
          type: "button",
          onclick: () => {
            state.tabs = VIEWS.map((view) => view.id);
            setPref({ openTabs: state.tabs, closedTabs: [] });
            renderTabs();
            dialog.close();
          },
        },
        "Open every tab",
      ),
    ),
    h("div", { class: "dialog__foot" }, h("button", { class: "btn", type: "button", onclick: () => dialog.close() }, t("action.close"))),
  );
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
  input.focus();
}

function openNotifications() {
  const sandbox = state.sandbox;
  const items = [
    ...(sandbox?.config?.diagnostics ?? []).map((diag) => ({
      tone: diag.level === "error" ? "bad" : diag.level === "warning" ? "warn" : "info",
      title: diag.message,
      detail: diag.code,
    })),
    ...(sandbox?.history ?? []).slice(0, 6).map((entry) => ({
      tone: "info",
      title: entry.reason || `${entry.changes.length} settings`,
      detail: entry.kind,
    })),
  ];
  const body = items.length
    ? h(
        "div",
        { class: "stack--tight" },
        ...items.map((item) =>
          h(
            "div",
            { class: `notice notice--${item.tone === "bad" ? "bad" : item.tone === "warn" ? "warn" : ""}` },
            h("span", { class: "notice__icon" }, item.tone === "bad" ? "✕" : item.tone === "warn" ? "!" : "i"),
            h("span", { class: "notice__text" }, h("strong", {}, item.title), h("span", {}, item.detail)),
          ),
        ),
      )
    : h("p", { class: "muted" }, t("app.noNotifications"));
  const dialog = h(
    "dialog",
    { "aria-label": t("app.notifications") },
    h("div", { class: "dialog__head" }, h("h2", {}, t("app.notifications"))),
    h("div", { class: "dialog__body" }, body),
    h("div", { class: "dialog__foot" }, h("button", { class: "btn", type: "button", onclick: () => dialog.close() }, t("action.close"))),
  );
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
}

function openShortcuts() {
  const rows = [
    ["Ctrl K", t("shortcuts.search")],
    ["↑ ↓", t("shortcuts.nav")],
    ["Enter", t("action.open")],
    ["Esc", t("shortcuts.cancel")],
    ["Ctrl Shift B", t("shortcuts.tabs")],
    ["?", t("shortcuts.help")],
  ];
  const dialog = h(
    "dialog",
    { "aria-label": t("shortcuts.title") },
    h("div", { class: "dialog__head" }, h("h2", {}, t("shortcuts.title"))),
    h(
      "div",
      { class: "dialog__body" },
      h(
        "dl",
        { class: "kv" },
        ...rows.map(([keys, label]) =>
          h("div", { class: "kv__row" }, h("dt", {}, label), h("dd", {}, h("kbd", {}, keys))),
        ),
      ),
    ),
    h("div", { class: "dialog__foot" }, h("button", { class: "btn", type: "button", onclick: () => dialog.close() }, t("shortcuts.close"))),
  );
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
}

async function renderView() {
  const view = viewById.get(state.activeTab);
  if (!view || !state.sandbox) return;
  titleEl.replaceChildren(
    h("strong", {}, t(`nav.${view.label}`, view.label)),
    h("span", {}, `${t("app.name")} · ${state.sandbox.profile}`),
  );
  const ctx = {
    state: state.sandbox,
    editor: state.editor,
    refresh: (options = {}) => reload(options),
    navigate,
    openSearch,
  };
  let node;
  try {
    node = await view.render(ctx);
  } catch (error) {
    console.error(error);
    node = h(
      "div",
      { class: "panel" },
      h(
        "div",
        { class: "panel__body" },
        h("h2", {}, "This page could not draw itself"),
        h("p", { class: "muted" }, error.message),
        h(
          "button",
          { class: "btn btn--sm", type: "button", onclick: () => reload() },
          "Try again",
        ),
      ),
    );
  }
  mount(contentEl, state.editor.bar, node);
  state.editor.refresh();
  renderPulse();
  document.title = `${t(`nav.${view.label}`, view.label)} · ${t("app.name")}`;
  announce(`${t(`nav.${view.label}`, view.label)} opened`);
}

function navigate(id) {
  if (!viewById.has(id)) return;
  if (!state.tabs.includes(id)) {
    state.tabs.push(id);
    setPref({ openTabs: state.tabs, closedTabs: getPrefs().closedTabs.filter((entry) => entry !== id) });
  }
  state.activeTab = id;
  if (window.innerWidth <= 1000) app.dataset.rail = "closed";
  renderTabs();
  renderRail();
  renderView();
}

async function reload({ nav = true } = {}) {
  try {
    const [sandbox, scenarios] = await Promise.all([
      api.state(),
      state.scenarios.length ? Promise.resolve({ scenarios: state.scenarios }) : api.scenarios(),
    ]);
    state.sandbox = sandbox;
    state.scenarios = scenarios.scenarios ?? state.scenarios;
    state.editor = createEditor({ getState: () => state.sandbox, refresh: (options) => reload(options) });
    configureSearch({
      state: sandbox,
      views: VIEWS.map((view) => ({ ...view, label: tabTitle(view.id) })),
      scenarios: state.scenarios,
    });
    if (nav) {
      renderRail();
      renderPulse();
    }
    state.activeTab ??= initialTabs()[0] ?? "overview";
    if (!state.tabs.includes(state.activeTab)) state.tabs.push(state.activeTab);
    renderTabs();
    await renderView();
  } catch (error) {
    if (error.message === "unauthorized") return;
    mount(
      contentEl,
      h(
        "div",
        { class: "panel" },
        h("div", { class: "panel__body" }, h("h2", {}, "The sandbox did not answer"), h("p", { class: "muted" }, error.message)),
      ),
    );
  }
}

async function boot() {
  applyTheme();
  setLanguage(getPrefs().language);
  loadStoredWording();
  setWordingChangeHandler((count) => {
    if (count) toast(`${count} phrase(s) replaced.`, { tone: "ok" });
  });
  installDropTarget();
  setUnauthorizedHandler(() => {
    location.href = "/login";
  });

  let auth;
  try {
    auth = await api.authState();
  } catch {
    location.href = "/login";
    return;
  }
  if (!auth.hasOwner) {
    location.href = "/setup";
    return;
  }
  if (!auth.signedIn) {
    location.href = "/login";
    return;
  }

  buildShell();
  createSearchPanel();
  state.tabs = initialTabs();
  state.activeTab = state.tabs[0] ?? "overview";
  if (!state.tabs.length) state.tabs = ["overview"];

  window.addEventListener("keydown", (event) => {
    const openDialog = document.querySelector("dialog[open]");
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openSearch();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "b") {
      event.preventDefault();
      openCatalog();
      return;
    }
    if (event.key === "Escape") {
      const panel = document.querySelector(".searchpanel:not([hidden])");
      if (panel) panel.hidden = true;
    }
    if (event.key === "?" && !openDialog) {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      event.preventDefault();
      openShortcuts();
    }
  });

  window.addEventListener("sandbox:search-select", (event) => {
    const item = event.detail;
    if (item.kind === "view") navigate(item.action);
    else if (item.kind === "scenario") navigate("lab");
    else if (item.kind === "device") navigate("devices");
    else if (item.kind === "setting") {
      navigate("settings");
      setTimeout(() => {
        const input = contentEl.querySelector(`input[aria-label="${CSS.escape(item.action)}"]`);
        input?.focus();
        input?.scrollIntoView({ block: "center" });
      }, 160);
    }
  });

  document.addEventListener("pointerdown", primeAudio, { once: true });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && document.querySelector("dialog[open]")) return;
  });
  subscribe(() => applyTheme());
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", applyTheme);

  await reload();
  if (!tourSeen()) startTour();
}

boot();
