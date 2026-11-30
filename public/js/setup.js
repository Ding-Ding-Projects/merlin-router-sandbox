import { api } from "./api.js";
import { h, mount, toast } from "./core.js";
import { setLanguage } from "./i18n.js";
import { applyTheme, getPrefs } from "./prefs.js";

const root = document.getElementById("setup-root");
const form = document.getElementById("setup-form");
const stepsEl = document.getElementById("steps");
const backButton = document.getElementById("back");
const nextButton = document.getElementById("next");
const errorEl = document.getElementById("setup-error");
const summary = document.getElementById("setup-summary");

const PROFILES = [
  { id: "RT-BE88U", title: "ASUS RT-BE88U", detail: "Wi-Fi 7, quad-band radio set, HND platform." },
  { id: "RT-AX88U", title: "ASUS RT-AX88U", detail: "Wi-Fi 6, dual band, the common Merlin default." },
  { id: "GT-AX11000", title: "ASUS GT-AX11000", detail: "Wi-Fi 6, tri-band gaming router." },
];

const state = { step: 1, profile: "RT-BE88U" };

applyTheme();
setLanguage(getPrefs().language);

const grid = document.getElementById("profile-grid");
for (const profile of PROFILES) {
  grid.append(
    h(
      "label",
      { class: `choice ${profile.id === state.profile ? "is-selected" : ""}` },
      h("input", {
        type: "radio",
        name: "profile",
        value: profile.id,
        checked: profile.id === state.profile,
        onchange: () => {
          state.profile = profile.id;
          for (const node of grid.querySelectorAll(".choice")) node.classList.remove("is-selected");
          grid.querySelector(`input[value="${profile.id}"]`)?.closest(".choice")?.classList.add("is-selected");
        },
      }),
      h("span", {}, h("strong", {}, profile.title), h("span", {}, profile.detail)),
    ),
  );
}

function show(step) {
  state.step = step;
  for (const body of form.querySelectorAll("[data-body]")) {
    body.hidden = Number(body.dataset.body) !== step;
  }
  for (const item of stepsEl.querySelectorAll(".step")) {
    const value = Number(item.dataset.step);
    item.classList.toggle("is-current", value === step);
    item.classList.toggle("is-done", value < step);
  }
  backButton.hidden = step === 1;
  nextButton.textContent = step === 4 ? "Open the sandbox" : "Continue";
  errorEl.hidden = true;
  if (step === 4) renderSummary();
}

function renderSummary() {
  const data = new FormData(form);
  mount(
    summary,
    row("Owner", data.get("username") || "—"),
    row("Router", PROFILES.find((p) => p.id === state.profile)?.title ?? state.profile),
    row("Network name", data.get("ssid") || "unchanged"),
    row("Password", data.get("wifiPassword") ? "set" : "open network"),
  );
}

function row(label, value) {
  return h("div", {}, h("dt", {}, label), h("dd", {}, String(value)));
}

function fail(message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
}

function validateStep() {
  const data = new FormData(form);
  if (state.step === 1) {
    if (String(data.get("username")).trim().length < 3) return "Use a name of at least 3 characters.";
    if (String(data.get("password")).length < 12) return "The password needs at least 12 characters.";
    if (data.get("password") !== data.get("confirm")) return "The two passwords do not match.";
  }
  if (state.step === 3) {
    const password = String(data.get("wifiPassword") ?? "");
    if (password && password.length < 8) return "A Wi-Fi password needs at least 8 characters, or leave it empty.";
  }
  return null;
}

backButton.addEventListener("click", () => show(Math.max(1, state.step - 1)));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const problem = validateStep();
  if (problem) {
    fail(problem);
    return;
  }
  if (state.step < 4) {
    show(state.step + 1);
    return;
  }

  nextButton.disabled = true;
  nextButton.textContent = "Building…";
  const data = new FormData(form);
  try {
    await api.claim({
      username: String(data.get("username")).trim(),
      password: String(data.get("password")),
    });
    await api.setProfile(state.profile);

    const patch = {};
    const ssid = String(data.get("ssid") ?? "").trim();
    const password = String(data.get("wifiPassword") ?? "");
    if (ssid) {
      patch.wl0_ssid = ssid;
      patch.wl1_ssid = ssid;
      patch.wl2_ssid = ssid;
      patch.wl3_ssid = ssid;
    }
    if (password) {
      for (const unit of ["wl0", "wl1", "wl2", "wl3"]) {
        patch[`${unit}_wpa_psk`] = password;
        patch[`${unit}_auth_mode_x`] = "6";
        patch[`${unit}_crypto`] = "aes";
      }
    }
    if (Object.keys(patch).length) {
      await api.bulk(patch, "First-run wireless setup");
    }
    location.href = "/";
  } catch (error) {
    nextButton.disabled = false;
    nextButton.textContent = "Open the sandbox";
    fail(error.message);
    toast(error.message, { tone: "bad" });
  }
});

show(1);
