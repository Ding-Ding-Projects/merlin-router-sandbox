import { api, setUnauthorizedHandler } from "./api.js";
import { announce, clear, h, mount, toast } from "./core.js";
import { language, setLanguage, t } from "./i18n.js";
import { applyTheme, getPrefs, setPref, subscribe } from "./prefs.js";
import { createSearchPanel, configureSearch, openSearch } from "./search.js";
import { setWordingChangeHandler, installDropTarget, loadStoredWording } from "./vocab.js";
import { primeAudio } from "./sound.js";
import { createEditor } from "./views/form.js";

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
  overview,
  devices,
  internet,
  network,
  wireless,
  firewall,
  vpn,
  qos,
  parental,
  lab,
  rescue,
  history,
  move,
  settings,
  about,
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

function tabTitle(id) {
  const view = viewById.get(id);
  return view ? t(`nav.${view.label}`, view.label) : id;
}

function initialTabs() {
  const prefs = getPrefs();
  if (Array.isArray(prefs.openTabs)) return prefs.openTabs.filter((id) => viewById.has(id));
  // A fresh install opens every page once; a closed tab stays closed.
  return VIEWS.map((view) => view.id).filter((id) => !prefs.closedTabs.includes(id));
}

function buildShell() {
  railEl = h("nav", { class: "rail", "aria-label": "Sections" });
  tabsEl = h("div", { class: "tabs", role: "tablist", "aria-label": "Open pages" });
  contentEl = h("main", { class: "content", id: "main", tabindex: "-1" });
  titleEl = h("div", { class: "topbar__title" }, h("strong", {}, t("app.name")), h("span", {}, t("app.tagline")));

  const searchButton = h(
    "button",
    { class: "searchbar", type: "button", onclick: () => openSearch(), "aria-label": "Search the sandbox" },
    h("span", { "aria-hidden": "true" }, "⌕"),
    h("span", { class: "faint" }, "Search settings, devices, pages…"),
    h("kbd", { class: "faint" }, "Ctrl K"),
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
    searchButton,
    h("span", { class: "spacer" }),
    h(
      "button",
      { class: "btn btn--sm", type: "button", onclick: () => navigate("rescue") },
      "Rescue",
    ),
  );

  mount(
    app,
    railEl,
    h("div", { class: "main" }, topbar, tabsEl, contentEl),
  );
  app.dataset.rail = "closed";
}

function toggleRail() {
  app.dataset.rail = app.dataset.rail === "open" ? "closed" : "open";
}

function renderRail() {
  const state_ = state.sandbox;
  const warningCount = state_?.config?.diagnostics?.filter((d) => d.level === "error").length ?? 0;
  clear(railEl).append(
    h(
      "div",
      { class: "brand" },
      h("span", { class: "brand__mark", "aria-hidden": "true" }, "MS"),
      h(
        "span",
        { class: "brand__text" },
        h("strong", {}, t("app.name")),
        h("span", {}, state_?.profile ?? t("app.tagline")),
      ),
    ),
    ...GROUPS.map((group) =>
      h(
        "div",
        { class: "nav-group" },
        h("p", { class: "nav-group__label" }, t(group.label)),
        ...group.items.map((id) => {
          const view = viewById.get(id);
          const current = state.activeTab === id;
          return h(
            "button",
            {
              class: "nav-item",
              type: "button",
              "aria-current": current ? "page" : null,
              onclick: () => navigate(id),
            },
            h("span", { class: "nav-item__icon", "aria-hidden": "true" }, view.icon),
            h("span", {}, t(`nav.${view.label}`, view.label)),
            id === "rescue" && warningCount
              ? h("span", { class: "nav-item__badge", "aria-label": `${warningCount} errors` }, String(warningCount))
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
        { class: "nav-item", type: "button", onclick: () => navigate("history") },
        h("span", { class: "nav-item__icon", "aria-hidden": "true" }, "↺"),
        h("span", {}, t("action.undo")),
        h(
          "span",
          { class: "faint mono", style: { marginLeft: "auto" } },
          `r${state_?.revision ?? "—"}`,
        ),
      ),
      h(
        "p",
        { class: "rail__note" },
        state_ ? `${state_.world.totals.online} devices online` : "",
      ),
    ),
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
  if (state.activeTab === id) {
    state.activeTab = state.tabs[Math.max(0, index - 1)];
  }
  renderTabs();
  renderView();
}

function openCatalog() {
  const input = h("input", {
    type: "search",
    placeholder: "Search the catalogue",
    "aria-label": "Search the catalogue",
  });
  const list = h("div", { class: "stack--tight" });
  const labelFor = (view) => t(`nav.${view.label}`, view.label);
  function filter() {
    const needle = input.value.toLowerCase();
    mount(
      list,
      ...VIEWS.filter((view) => !needle || labelFor(view).toLowerCase().includes(needle) || view.description.toLowerCase().includes(needle)).map((view) =>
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
    h(
      "div",
      { class: "dialog__foot" },
      h("button", { class: "btn", type: "button", onclick: () => dialog.close() }, t("action.close")),
    ),
  );
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
  input.focus();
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
  const node = await view.render(ctx);
  mount(contentEl, state.editor.bar, node);
  state.editor.refresh();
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
  if (window.innerWidth <= 900) app.dataset.rail = "closed";
  renderTabs();
  renderRail();
  renderView();
}

async function reload({ keepEditor = false, nav = false } = {}) {
  try {
    const [sandbox, scenarios] = await Promise.all([
      api.state(),
      state.scenarios.length ? Promise.resolve({ scenarios: state.scenarios }) : api.scenarios(),
    ]);
    state.sandbox = sandbox;
    state.scenarios = scenarios.scenarios ?? state.scenarios;
    state.editor = createEditor({
      getState: () => state.sandbox,
      refresh: (options) => reload(options),
    });
    configureSearch({ state: sandbox, views: VIEWS.map((view) => ({ ...view, label: tabTitle(view.id) })), scenarios: state.scenarios });
    if (nav) renderRail();
    else renderRail();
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
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openSearch();
    }
    if (event.key === "Escape" && document.querySelector(".searchpanel:not([hidden])")) {
      document.querySelector(".searchpanel").hidden = true;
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
      }, 120);
    }
  });

  document.addEventListener("pointerdown", primeAudio, { once: true });
  subscribe(() => applyTheme());
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", applyTheme);

  await reload();
  renderRail();
}

boot();
