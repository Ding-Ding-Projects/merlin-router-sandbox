// Preferences live in this browser only. Nothing here reaches the server.

const KEY = "merlin-sandbox.prefs.v2";

export const DEFAULT_PREFS = {
  theme: "dark", // dark | light | system
  language: "en", // en | zh-HK | bilingual
  accentHue: 205,
  density: "comfortable", // comfortable | dense
  funny: 2, // 0 plain, 1 light, 2 dry, 3 playful
  motion: {
    enabled: true,
    speed: 1,
    kinds: {
      "page-entry": { on: true, duration: 380, delay: 0, easing: "standard" },
      "list-stagger": { on: true, duration: 240, delay: 30, easing: "standard" },
      cards: { on: true, duration: 280, delay: 0, easing: "emphasized" },
      dialog: { on: true, duration: 280, delay: 0, easing: "spring" },
      toast: { on: true, duration: 260, delay: 0, easing: "spring" },
      "live-pulse": { on: true, duration: 2400, delay: 0, easing: "standard" },
      "hover-lift": { on: true, duration: 130, delay: 0, easing: "emphasized" },
    },
  },
  sounds: { enabled: true, volume: 0.35 },
  notifications: true,
  tourSeen: false,
  tourSkip: false,
  openTabs: null,
  closedTabs: [],
};

const LEGACY_KEY = "merlin-sandbox.prefs.v1";

function read() {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return structuredClone(DEFAULT_PREFS);
    return merge(structuredClone(DEFAULT_PREFS), JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_PREFS);
  }
}

function merge(base, patch) {
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (
      value && typeof value === "object" && !Array.isArray(value) &&
      base[key] && typeof base[key] === "object" && !Array.isArray(base[key])
    ) {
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
  const root = document.documentElement;
  root.dataset.theme = resolvedTheme();
  root.dataset.motion = prefs.motion.enabled ? "on" : "off";
  root.dataset.density = prefs.density === "dense" ? "dense" : "comfortable";
  root.style.setProperty("--hue", String(prefs.accentHue));
  const speed = prefs.motion.enabled ? Math.min(3, Math.max(0.2, Number(prefs.motion.speed) || 1)) : 0.2;
  root.style.setProperty("--speed", String(speed));
  for (const [kind, value] of Object.entries(prefs.motion.kinds ?? {})) {
    if (!value?.on) {
      root.style.setProperty(`--anim-${kind}`, "0ms");
      continue;
    }
    root.style.setProperty(`--anim-${kind}`, `${value.duration}ms`);
    root.style.setProperty(`--anim-${kind}-delay`, `${value.delay}ms`);
  }
}

export const EASINGS = {
  standard: "cubic-bezier(0.22, 0.9, 0.24, 1)",
  emphasized: "cubic-bezier(0.05, 0.7, 0.1, 1)",
  spring: "cubic-bezier(0.34, 1.4, 0.64, 1)",
  linear: "linear",
};

export const MOTION_KINDS = [
  { id: "page-entry", label: "Page entry" },
  { id: "list-stagger", label: "List stagger" },
  { id: "cards", label: "Cards" },
  { id: "dialog", label: "Dialogs" },
  { id: "toast", label: "Toasts" },
  { id: "live-pulse", label: "Live pulses" },
  { id: "hover-lift", label: "Hover lift" },
];

export const MOTION_PROFILES = {
  calm: { speed: 0.75, kinds: { "page-entry": { duration: 420, delay: 0, easing: "standard" }, "list-stagger": { duration: 180, delay: 10, easing: "standard" } } },
  standard: { speed: 1, kinds: {} },
  expressive: { speed: 1.15, kinds: { "page-entry": { duration: 300, delay: 0, easing: "emphasized" }, cards: { duration: 320, delay: 20, easing: "spring" } } },
  playful: { speed: 1.4, kinds: { "page-entry": { duration: 360, delay: 0, easing: "spring" }, "list-stagger": { duration: 200, delay: 50, easing: "spring" } } },
};
