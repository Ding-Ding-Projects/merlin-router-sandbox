// Personal wording: a local file replaces interface phrases. It is validated in
// full before anything is applied, nothing is sent anywhere, and clearing it
// restores the shipped wording immediately.

import { clearOverrides, overrideCount, setOverrides, t } from "./i18n.js";
import { sound } from "./sound.js";

const STORAGE_KEY = "merlin-sandbox.wording.v1";
const MAX_BYTES = 256 * 1024;
const MAX_ENTRIES = 2000;

let onChange = () => {};

export function setWordingChangeHandler(handler) {
  onChange = handler;
}

export function currentWording() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    return null;
  }
}

export function applyWording(mapping, { silent = false } = {}) {
  setOverrides(mapping);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(mapping ?? {}));
  onChange(overrideCount());
  if (!silent) sound.celebration();
}

export function restoreWording() {
  clearOverrides();
  localStorage.removeItem(STORAGE_KEY);
  onChange(0);
}

export function loadStoredWording() {
  const stored = currentWording();
  if (stored && typeof stored === "object") {
    setOverrides(stored);
    onChange(overrideCount());
    return true;
  }
  return false;
}

// The file is data, never instructions: unknown fields are ignored, values are
// strings, and the whole document must parse before a single phrase changes.
export function validateWording(text) {
  if (typeof text !== "string" || !text.trim()) {
    return { ok: false, error: "That file is empty." };
  }
  if (new TextEncoder().encode(text).length > MAX_BYTES) {
    return { ok: false, error: "That file is larger than 256 KB." };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "That file must contain a JSON object." };
  }
  const source = parsed.terms ?? parsed.replacements ?? parsed;
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return { ok: false, error: "That file has no phrase list." };
  }
  const entries = Object.entries(source);
  if (entries.length === 0) {
    return { ok: false, error: "That file contains no phrases." };
  }
  if (entries.length > MAX_ENTRIES) {
    return { ok: false, error: `That file has more than ${MAX_ENTRIES} phrases.` };
  }
  const mapping = {};
  for (const [key, value] of entries) {
    if (typeof key !== "string" || !key.trim()) {
      return { ok: false, error: "Every phrase needs a name." };
    }
    if (typeof value !== "string") {
      return { ok: false, error: `The phrase "${key}" is not text.` };
    }
    if (value.length > 400) {
      return { ok: false, error: `The phrase "${key}" is longer than 400 characters.` };
    }
    mapping[key] = value;
  }
  const headline =
    Object.entries(mapping).find(([key]) => key.trim().toLowerCase() === "private vocabulary")?.[1] ??
    null;
  return { ok: true, mapping, headline };
}

export function celebrate(headline) {
  const overlay = document.createElement("div");
  overlay.className = "celebrate";
  overlay.setAttribute("role", "presentation");
  const stage = document.createElement("div");
  stage.className = "celebrate__stage";
  const title = document.createElement("p");
  title.className = "celebrate__title";
  title.textContent = headline || t("settings.wordingApplied", "Personal wording applied");
  stage.append(title);
  overlay.append(stage);
  document.body.append(overlay);
  const region = document.getElementById("live-region");
  if (region) region.textContent = title.textContent;
  const remove = () => overlay.remove();
  overlay.addEventListener("click", remove);
  setTimeout(remove, 3200);
}

// Drop anywhere on the window.
export function installDropTarget() {
  let depth = 0;
  window.addEventListener("dragenter", (event) => {
    if (!event.dataTransfer?.types?.includes("Files")) return;
    depth += 1;
    document.documentElement.dataset.dropping = "true";
  });
  window.addEventListener("dragleave", () => {
    depth = Math.max(0, depth - 1);
    if (depth === 0) delete document.documentElement.dataset.dropping;
  });
  window.addEventListener("dragover", (event) => {
    if (event.dataTransfer?.types?.includes("Files")) event.preventDefault();
  });
  window.addEventListener("drop", async (event) => {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    depth = 0;
    delete document.documentElement.dataset.dropping;
    const file = event.dataTransfer.files[0];
    const text = await file.text();
    const result = validateWording(text);
    if (!result.ok) {
      sound.failed();
      import("./core.js").then(({ toast }) => toast(result.error, { tone: "bad" }));
      return;
    }
    applyWording(result.mapping);
    celebrate(result.headline);
  });
}
