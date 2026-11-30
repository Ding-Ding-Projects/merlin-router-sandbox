// Preferences live in this browser only. Nothing here reaches the server.

const KEY = "merlin-sandbox.prefs.v1";

export const DEFAULT_PREFS = {
  theme: "system", // system | dark | light
  language: "en",
  motion: {
    enabled: true,
    speed: 1,
    kinds: {
      "page-entry": { on: true, duration: 320, delay: 0, easing: "standard" },
      "list-stagger": { on: true, duration: 240, delay: 30, easing: "standard" },
      cards: { on: true, duration: 260, delay: 0, easing: "emphasized" },
      dialog: { on: true, duration: 220, delay: 0, easing: "emphasized" },
      toast: { on: true, duration: 220, delay: 0, easing: "standard" },
      "live-pulse": { on: true, duration: 1800, delay: 0, easing: "standard" },
      "hover-lift": { on: true, duration: 120, delay: 0, easing: "standard" },
    },
  },
  sounds: { enabled: true, volume: 0.35 },
  openTabs: null, // null means "offer every tab" on first run
  closedTabs: [],
  railCollapsed: false,
};

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT_PREFS);
    const parsed = JSON.parse(raw);
    return merge(structuredClone(DEFAULT_PREFS), parsed);
  } catch {
    return structuredClone(DEFAULT_PREFS);
  }
}

function merge(base, patch) {
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (value && typeof value === "object" && !Array.isArray(value) && base[key] && typeof base[key] === "object" && !Array.isArray(base[key])) {
      base[key] = merge(base[key], value);
    } else if (value !== undefined) {
      base[key] = value;
    }
  }
  return base;
}

let prefs = read();
const listeners = new Set();

export function getPrefs() {
  return prefs;
}

export function setPref(value) {
  prefs = merge(prefs, value);
  localStorage.setItem(KEY, JSON.stringify(prefs));
  for (const listener of listeners) listener(prefs);
  return prefs;
}

export function resetPrefs() {
  prefs = structuredClone(DEFAULT_PREFS);
  localStorage.setItem(KEY, JSON.stringify(prefs));
  for (const listener of listeners) listener(prefs);
  return prefs;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resolvedTheme() {
  if (prefs.theme === "dark" || prefs.theme === "light") return prefs.theme;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function applyTheme() {
  document.documentElement.dataset.theme = resolvedTheme();
  document.documentElement.dataset.motion = prefs.motion.enabled ? "on" : "off";
  const speed = prefs.motion.enabled ? Math.min(3, Math.max(0.2, Number(prefs.motion.speed) || 1)) : 0.2;
  document.documentElement.style.setProperty("--speed", String(speed));
  for (const [kind, value] of Object.entries(prefs.motion.kinds ?? {})) {
    if (!value?.on) {
      document.documentElement.style.setProperty(`--anim-${kind}`, "0ms");
      continue;
    }
    document.documentElement.style.setProperty(`--anim-${kind}`, `${value.duration}ms`);
    document.documentElement.style.setProperty(`--anim-${kind}-delay`, `${value.delay}ms`);
  }
}

export const EASINGS = {
  standard: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  emphasized: "cubic-bezier(0.05, 0.7, 0.1, 1)",
  spring: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  linear: "linear",
};

export const MOTION_KINDS = [
  { id: "page-entry", label: "Page entry" },
  { id: "list-stagger", label: "List stagger" },
  { id: "cards", label: "Cards" },
  { id: "dialog", label: "Dialogs" },
  { id: "toast", label: "Toasts" },
  { id: "live-pulse", label: "Live values" },
  { id: "hover-lift", label: "Hover lift" },
];

export const MOTION_PROFILES = {
  calm: { speed: 0.75, kinds: { "page-entry": { duration: 420, delay: 0, easing: "standard" }, "list-stagger": { duration: 180, delay: 10, easing: "standard" } } },
  standard: { speed: 1, kinds: {} },
  expressive: { speed: 1.15, kinds: { "page-entry": { duration: 300, delay: 0, easing: "emphasized" }, cards: { duration: 320, delay: 20, easing: "spring" } } },
  playful: { speed: 1.4, kinds: { "page-entry": { duration: 360, delay: 0, easing: "spring" }, "list-stagger": { duration: 200, delay: 50, easing: "spring" } } },
};
