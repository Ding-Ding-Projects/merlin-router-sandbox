// The writing style control. Four levels, each a real alternative sentence rather
// than the same line with an exclamation mark bolted on.

import { getPrefs } from "./prefs.js";
import { t } from "./i18n.js";

const LINES = {
  "diagnostics.clear": [
    "No diagnostics. Every value is inside the range the firmware expects.",
    "No diagnostics. Nothing here needs a decision.",
    "No diagnostics. The router is behaving itself, for now.",
    "No diagnostics. Suspiciously calm in here.",
  ],
  "apply.saved": [
    "Changes applied.",
    "Changes applied and checked against the firmware's own rules.",
    "Changes applied. The router took it without argument.",
    "Changes applied. Nobody had to reach for the paperclip.",
  ],
  "save.nothing": [
    "Nothing to apply.",
    "Every field already holds that value.",
    "Nothing changed, so nothing was sent.",
    "You typed it twice and meant it both times. Nothing to apply.",
  ],
  "devices.empty": [
    "No devices are connected.",
    "Nothing is connected right now.",
    "The household is offline. Quiet, at least.",
    "Not one device. Either the wireless is off or everyone gave up.",
  ],
  "export.done": [
    "Export ready.",
    "Export ready. Review it before it goes near real hardware.",
    "Export ready. It is real variable names, so read it first.",
    "Export ready. It will happily rewrite a real router, so read it twice.",
  ],
};

export function line(key) {
  const variants = LINES[key];
  if (!variants) return t(key, key);
  const level = Math.min(3, Math.max(0, Number(getPrefs().funny) || 0));
  return variants[level];
}

export const FUNNY_LABELS = ["Plain", "Light", "Dry", "Playful"];
