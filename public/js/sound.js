// Short cues for meaningful actions. Web Audio only, created on first use, and
// never on the critical path of a save.

import { getPrefs } from "./prefs.js";

let context = null;

function ensure() {
  if (!getPrefs().sounds.enabled) return null;
  if (!context) {
    const Ctor = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
  }
  if (context.state === "suspended") context.resume().catch(() => {});
  return context;
}

function tone(frequency, start, duration, gainValue, type = "sine") {
  const ac = ensure();
  if (!ac) return;
  const oscillator = ac.createOscillator();
  const gain = ac.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, ac.currentTime + start);
  gain.gain.setValueAtTime(0, ac.currentTime + start);
  gain.gain.linearRampToValueAtTime(gainValue, ac.currentTime + start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + start + duration);
  oscillator.connect(gain).connect(ac.destination);
  oscillator.start(ac.currentTime + start);
  oscillator.stop(ac.currentTime + start + duration + 0.02);
}

function volume() {
  return Math.min(1, Math.max(0, Number(getPrefs().sounds.volume) || 0.35)) * 0.16;
}

export const sound = {
  saved() {
    tone(523.25, 0, 0.16, volume());
    tone(783.99, 0.06, 0.2, volume() * 0.85);
  },
  failed() {
    tone(220, 0, 0.18, volume(), "triangle");
    tone(164.81, 0.08, 0.22, volume() * 0.9, "triangle");
  },
  applyStart() {
    tone(392, 0, 0.09, volume() * 0.6);
  },
  celebration() {
    tone(523.25, 0, 0.18, volume());
    tone(659.25, 0.09, 0.18, volume());
    tone(783.99, 0.18, 0.26, volume());
  },
};

export function primeAudio() {
  ensure();
}
