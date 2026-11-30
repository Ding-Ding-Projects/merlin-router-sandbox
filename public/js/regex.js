// A regex builder that stays in step with the search box beside it.
//
// The builder is independent: it owns its pattern, its flags and its validation,
// and it can drive the plain query (or be driven by it) without either one
// silently overwriting the other.

import { h } from "./core.js";

const MAX_PATTERN = 500;
const MAX_INPUT = 20_000;

const FLAG_INFO = [
  { flag: "g", title: "Global", detail: "Find every match, not just the first." },
  { flag: "i", title: "Ignore case", detail: "Treat A and a as the same." },
  { flag: "m", title: "Multiline", detail: "^ and $ match at line breaks." },
  { flag: "s", title: "Dot matches newline", detail: "Let . cross line breaks." },
  { flag: "u", title: "Unicode", detail: "Full Unicode matching." },
];

const TOKENS = [
  { token: "\\d", detail: "a digit" },
  { token: "\\w", detail: "a word character" },
  { token: "\\s", detail: "whitespace" },
  { token: ".", detail: "any character" },
  { token: "*", detail: "zero or more" },
  { token: "+", detail: "one or more" },
  { token: "?", detail: "optional" },
  { token: "(a|b)", detail: "a or b" },
  { token: "[abc]", detail: "one of a, b, c" },
  { token: "^", detail: "start of line" },
  { token: "$", detail: "end of line" },
  { token: "{2,5}", detail: "between 2 and 5 times" },
];

export function compile(pattern, flags) {
  if (!pattern) return { ok: true, regex: null };
  if (pattern.length > MAX_PATTERN) {
    return { ok: false, error: `Patterns are limited to ${MAX_PATTERN} characters.` };
  }
  try {
    return { ok: true, regex: new RegExp(pattern, flags) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

// Bounded matching: a pathological pattern gets a small budget, not the tab.
export function matchAll(regex, text, { budgetMs = 40, limit = 200 } = {}) {
  if (!regex || !text) return { matches: [], truncated: false, timedOut: false };
  const input = text.length > MAX_INPUT ? text.slice(0, MAX_INPUT) : text;
  const matches = [];
  const global = regex.global || regex.sticky;
  const started = performance.now();
  let guard = 0;
  if (!global) {
    const match = regex.exec(input);
    if (match) matches.push(match);
    return { matches, truncated: false, timedOut: false };
  }
  regex.lastIndex = 0;
  let match;
  while ((match = regex.exec(input)) !== null) {
    matches.push(match);
    if (match[0] === "") regex.lastIndex += 1;
    guard += 1;
    if (guard > limit) return { matches, truncated: true, timedOut: false };
    if ((guard & 0x3f) === 0 && performance.now() - started > budgetMs) {
      return { matches, truncated: true, timedOut: true };
    }
  }
  return { matches, truncated: false, timedOut: false };
}

const SAVED_KEY = "merlin-sandbox.patterns.v1";

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function writeSaved(list) {
  localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 40)));
}

export function createRegexBuilder({ id, getQuery, onPattern, onFlags, onMode, initialPattern = "", initialFlags = "gi" }) {
  const pattern = h("input", {
    type: "text",
    id: `${id}-pattern`,
    name: `${id}-pattern`,
    placeholder: "^wan0_.*",
    spellcheck: "false",
    autocomplete: "off",
    value: initialPattern,
    "aria-label": "Regular expression pattern",
  });
  const status = h("p", { class: "regex__status", id: `${id}-status`, role: "status" });
  const preview = h("div", { class: "regex__matches", id: `${id}-matches`, "aria-live": "off" });
  const flagButtons = new Map();
  let flags = initialFlags;
  let mode = "plain";

  const flagsRow = h("div", { class: "flags", role: "group", "aria-label": "Regular expression flags" });
  for (const info of FLAG_INFO) {
    const button = h(
      "button",
      {
        type: "button",
        class: "flag",
        title: `${info.title}: ${info.detail}`,
        "aria-label": `${info.title}. ${info.detail}`,
        "aria-pressed": String(flags.includes(info.flag)),
        onclick: () => {
          flags = flags.includes(info.flag)
            ? flags.replace(info.flag, "")
            : `${flags}${info.flag}`;
          button.setAttribute("aria-pressed", String(flags.includes(info.flag)));
          update();
          onFlags?.(flags);
        },
      },
      info.flag,
    );
    flagButtons.set(info.flag, button);
    flagsRow.append(button);
  }

  const modeButtons = ["plain", "regex"].map((value) =>
    h(
      "button",
      {
        type: "button",
        class: "flag",
        "aria-pressed": String(value === mode),
        onclick: () => setMode(value),
      },
      value === "plain" ? "Plain" : "Regex",
    ),
  );

  const replaceInput = h("input", {
    type: "text",
    placeholder: "Replacement, for example $1 or a name",
    "aria-label": "Replacement text",
    spellcheck: "false",
  });
  const replaceOut = h("div", { class: "regex__matches", "aria-live": "off" });
  const savedList = h("div", { class: "saved-patterns" });
  const copyStatus = h("span", { class: "regex__status" });

  function currentSample() {
    return getQuery?.() ?? "";
  }

  function renderReplace() {
    const compiled = compile(pattern.value, flags);
    if (!compiled.ok || !compiled.regex || !replaceInput.value) {
      replaceOut.textContent = "";
      return;
    }
    try {
      const sample = currentSample();
      const replaced = sample.replace(compiled.regex, replaceInput.value);
      replaceOut.textContent = replaced.slice(0, 400);
    } catch (error) {
      replaceOut.textContent = String(error.message);
    }
  }

  function renderSaved() {
    const list = readSaved();
    savedList.replaceChildren(
      ...(list.length
        ? list.map((entry) =>
            h(
              "span",
              { class: "saved-pattern" },
              h(
                "button",
                {
                  type: "button",
                  class: "saved-pattern__load",
                  title: "Load this pattern",
                  onclick: () => {
                    pattern.value = entry.pattern;
                    flags = entry.flags;
                    for (const [flag, button] of flagButtons) {
                      button.setAttribute("aria-pressed", String(flags.includes(flag)));
                    }
                    update();
                  },
                },
                entry.pattern,
              ),
              h(
                "button",
                {
                  type: "button",
                  class: "saved-pattern__remove",
                  "aria-label": `Remove ${entry.pattern}`,
                  onclick: () => {
                    writeSaved(readSaved().filter((item) => item.pattern !== entry.pattern));
                    renderSaved();
                  },
                },
                "×",
              ),
            ),
          )
        : [h("span", { class: "faint" }, "No saved patterns yet.")]),
    );
  }

  function copy(text, label) {
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        copyStatus.textContent = `${label} copied.`;
        copyStatus.className = "regex__status is-ok";
      })
      .catch(() => {
        copyStatus.textContent = "The clipboard is not available here.";
        copyStatus.className = "regex__status is-bad";
      });
  }

  replaceInput.addEventListener("input", renderReplace);

  const tokens = h(
    "details",
    { class: "regex__tokens" },
    h("summary", {}, "Pattern cheat sheet"),
    h(
      "ul",
      { class: "token-list" },
      ...TOKENS.map((entry) => h("li", {}, h("code", {}, entry.token), ` ${entry.detail}`)),
    ),
  );

  function setMode(next) {
    mode = next;
    modeButtons.forEach((button, index) => {
      button.setAttribute("aria-pressed", String(["plain", "regex"][index] === mode));
    });
    pattern.disabled = mode !== "regex";
    update();
    onMode?.(mode);
  }

  function update() {
    const result = compile(pattern.value, flags);
    if (!result.ok) {
      status.textContent = `Not a valid pattern: ${result.error}`;
      status.className = "regex__status is-bad";
      preview.textContent = "";
      onPattern?.({ pattern: pattern.value, flags, valid: false });
      return;
    }
    if (!pattern.value) {
      status.textContent = mode === "regex" ? "Type a pattern. The search box follows it." : "Plain search is on.";
      status.className = "regex__status";
      preview.textContent = "";
      onPattern?.({ pattern: "", flags, valid: true });
      return;
    }
    const sample = getQuery?.() ?? "";
    const { matches, truncated, timedOut } = matchAll(result.regex, sample, { limit: 20 });
    status.textContent =
      matches.length === 0
        ? `Valid pattern. No match in "${sample || "an empty search"}".`
        : `Valid pattern. ${matches.length} match${matches.length === 1 ? "" : "es"} in the search text${truncated ? (timedOut ? " (stopped early)" : " (list truncated)") : ""}.`;
    status.className = "regex__status is-ok";
    preview.textContent = matches
      .slice(0, 8)
      .map((match) => `“${match[0].slice(0, 80)}” at ${match.index}`)
      .join("\n");
    onPattern?.({ pattern: pattern.value, flags, valid: true });
  }

  pattern.addEventListener("input", update);
  pattern.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      update();
      onPattern?.({ pattern: pattern.value, flags, valid: true, commit: true });
    }
  });

  const root = h(
    "div",
    { class: "regex", id, "aria-label": "Regular expression builder" },
    h(
      "div",
      { class: "regex__row" },
      h("span", { class: "faint" }, "Regex builder"),
      modeButtons[0],
      modeButtons[1],
      flagsRow,
    ),
    h("div", { class: "regex__row" }, pattern),
    status,
    preview,
    h(
      "details",
      { class: "regex__tokens" },
      h("summary", {}, "Replace and reuse"),
      h(
        "div",
        { class: "stack--tight", style: { paddingTop: "8px" } },
        replaceInput,
        replaceOut,
        h(
          "div",
          { class: "regex__row" },
          h(
            "button",
            {
              type: "button",
              class: "btn btn--sm",
              onclick: () => {
                writeSaved([{ pattern: pattern.value, flags }, ...readSaved().filter((entry) => entry.pattern !== pattern.value)]);
                renderSaved();
                copyStatus.textContent = "Pattern saved in this browser.";
                copyStatus.className = "regex__status is-ok";
              },
            },
            "Save pattern",
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn btn--ghost btn--sm",
              onclick: () => copy(`/${pattern.value}/${flags}`, "Pattern"),
            },
            "Copy pattern",
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn btn--ghost btn--sm",
              onclick: () => copy(`new RegExp(${JSON.stringify(pattern.value)}, ${JSON.stringify(flags)})`, "JavaScript"),
            },
            "Copy as JavaScript",
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn btn--ghost btn--sm",
              onclick: () => copy(`re.compile(r${JSON.stringify(pattern.value)})`, "Python"),
            },
            "Copy as Python",
          ),
          copyStatus,
        ),
        savedList,
      ),
    ),
    tokens,
  );

  pattern.disabled = true;
  renderSaved();

  return {
    root,
    get value() {
      return { mode, pattern: pattern.value, flags };
    },
    setPattern(value) {
      pattern.value = value;
      update();
    },
    setMode,
    focus() {
      pattern.focus();
    },
    refresh: update,
  };
}
