// The documentation site's only script.
//
// It does four jobs and nothing else:
//   1. remembers the reader's language, theme and motion choice;
//   2. translates the interface through the generated i18n bundle;
//   3. searches the generated index, filtering titles and page text;
//   4. runs the regex builder beside the search box, in both directions.
//
// There is no framework, no network call at load time and no build step here.

(function () {
  "use strict";

  var BASE = document.documentElement.getAttribute("data-base") || "";
  var PREF_KEY = "mrs-docs-prefs-v1";
  var PATTERN_LIMIT = 500;
  var MATCH_BUDGET_MS = 60;
  var RESULT_LIMIT = 20;

  // ---------------------------------------------------------------- prefs

  var defaults = { theme: "system", language: "en", motion: "full" };
  var prefs = readPrefs();

  function readPrefs() {
    var stored = {};
    try {
      stored = JSON.parse(window.localStorage.getItem(PREF_KEY) || "{}") || {};
    } catch (error) {
      stored = {};
    }
    return {
      theme: ["system", "light", "dark"].indexOf(stored.theme) >= 0 ? stored.theme : defaults.theme,
      language: typeof stored.language === "string" ? stored.language : defaults.language,
      motion: stored.motion === "reduce" ? "reduce" : "full"
    };
  }

  function writePrefs() {
    try {
      window.localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
    } catch (error) {
      /* A blocked storage area is not a reason to break the page. */
    }
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", prefs.theme);
  }

  function applyMotion() {
    document.documentElement.setAttribute("data-motion", prefs.motion === "reduce" ? "reduce" : "full");
  }

  // ---------------------------------------------------------------- i18n

  var bundle = window.__I18N__ || { languages: [], strings: { en: {} } };

  function languageMeta(code) {
    var list = bundle.languages || [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].code === code) return list[i];
    }
    return { code: "en", label: "English", htmlLang: "en" };
  }

  function t(key, vars) {
    var table = (bundle.strings && bundle.strings[prefs.language]) || {};
    var fallback = (bundle.strings && bundle.strings.en) || {};
    var text = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : fallback[key];
    if (typeof text !== "string") return key;
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, function (match, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match;
    });
  }

  function applyI18n() {
    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i += 1) {
      nodes[i].textContent = t(nodes[i].getAttribute("data-i18n"));
    }
    var placeholders = document.querySelectorAll("[data-i18n-placeholder]");
    for (var j = 0; j < placeholders.length; j += 1) {
      placeholders[j].setAttribute("placeholder", t(placeholders[j].getAttribute("data-i18n-placeholder")));
    }
    var labels = document.querySelectorAll("[data-i18n-label]");
    for (var k = 0; k < labels.length; k += 1) {
      labels[k].setAttribute("aria-label", t(labels[k].getAttribute("data-i18n-label")));
    }
  }

  function applyContentLanguage() {
    // The document language describes the article, not the interface. Chrome
    // elements carry the interface language so a screen reader pronounces the
    // navigation correctly without relabelling the page content.
    var meta = languageMeta(prefs.language);
    var chrome = document.querySelectorAll(".site-header, .site-footer");
    for (var i = 0; i < chrome.length; i += 1) {
      chrome[i].setAttribute("lang", meta.htmlLang);
    }
  }

  // ---------------------------------------------------------------- search

  var input = document.getElementById("site-search-input");
  var status = document.getElementById("site-search-status");
  var results = document.getElementById("site-search-results");
  var clearButton = document.getElementById("site-search-clear");
  var builderRoot = document.getElementById("site-regex");
  var patternInput = document.getElementById("site-regex-pattern");
  var regexStatus = document.getElementById("site-regex-status");
  var regexMatches = document.getElementById("site-regex-matches");
  var regexHint = document.getElementById("site-regex-hint");
  var modePlain = document.getElementById("site-regex-plain");
  var modeRegex = document.getElementById("site-regex-mode");
  var flagButtons = document.querySelectorAll("[data-flag]");

  var state = {
    mode: "plain",
    flags: "i",
    index: null,
    loading: false,
    failed: false
  };

  function loadIndex() {
    if (state.index) return Promise.resolve(state.index);
    if (window.__SEARCH_INDEX__) {
      state.index = window.__SEARCH_INDEX__;
      return Promise.resolve(state.index);
    }
    if (state.pending) return state.pending;
    state.pending = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = BASE + "search-index.js";
      script.async = true;
      script.onload = function () {
        if (window.__SEARCH_INDEX__) {
          state.index = window.__SEARCH_INDEX__;
          resolve(state.index);
        } else {
          reject(new Error("empty index"));
        }
      };
      script.onerror = function () {
        reject(new Error("index unavailable"));
      };
      document.head.appendChild(script);
    });
    return state.pending;
  }

  function escapeRegex(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function compile(pattern, flags) {
    if (!pattern) return { ok: true, regex: null };
    if (pattern.length > PATTERN_LIMIT) {
      return { ok: false, error: t("regex.limit", { n: PATTERN_LIMIT }) };
    }
    try {
      return { ok: true, regex: new RegExp(pattern, flags) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  function haystack(entry) {
    if (!entry.__hay) {
      entry.__hay = (entry.title + " " + entry.summary + " " + entry.body).toLowerCase();
      entry.__bodyLower = (entry.summary + " " + entry.body).toLowerCase();
      entry.__titleLower = entry.title.toLowerCase();
    }
    return entry.__hay;
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderResults(entries, matcher, query) {
    if (!results) return;
    results.textContent = "";
    if (!query) return;
    entries.slice(0, RESULT_LIMIT).forEach(function (entry) {
      var link = document.createElement("a");
      link.className = "result";
      link.href = BASE + entry.url;
      var title = document.createElement("strong");
      title.innerHTML = matcher.highlight(entry.title);
      var detail = document.createElement("span");
      var where = matcher.where(entry);
      var snippet = matcher.snippet(entry);
      detail.innerHTML = escapeHtml(entry.kind + " · " + entry.category + " · " + where) +
        (snippet ? ": " + snippet : "");
      link.appendChild(title);
      link.appendChild(detail);
      results.appendChild(link);
    });
  }

  function plainMatcher(query) {
    var needle = query.toLowerCase();
    return {
      test: function (entry) {
        return haystack(entry).indexOf(needle) >= 0;
      },
      where: function (entry) {
        if (entry.__titleLower.indexOf(needle) >= 0) return t("search.inTitle");
        return t("search.inBody");
      },
      snippet: function (entry) {
        var text = entry.summary + " " + entry.body;
        return excerpt(text, text.toLowerCase().indexOf(needle), needle.length);
      },
      highlight: function (text) {
        if (!needle) return escapeHtml(text);
        var lower = text.toLowerCase();
        var index = lower.indexOf(needle);
        if (index < 0) return escapeHtml(text);
        return escapeHtml(text.slice(0, index)) + "<mark>" +
          escapeHtml(text.slice(index, index + needle.length)) + "</mark>" +
          escapeHtml(text.slice(index + needle.length));
      }
    };
  }

  function regexMatcher(regex) {
    return {
      test: function (entry) {
        regex.lastIndex = 0;
        return regex.test(entry.title) || regex.test(entry.summary + " " + entry.body);
      },
      where: function (entry) {
        regex.lastIndex = 0;
        return regex.test(entry.title) ? t("search.inTitle") : t("search.inBody");
      },
      snippet: function (entry) {
        var text = entry.summary + " " + entry.body;
        var match = text.match(regex);
        if (!match) return "";
        return excerpt(text, match.index, match[0].length);
      },
      highlight: function (text) {
        var flags = regex.flags.indexOf("g") >= 0 ? regex.flags : regex.flags + "g";
        var global = new RegExp(regex.source, flags);
        var out = "";
        var last = 0;
        var match;
        var guard = 0;
        while ((match = global.exec(text)) !== null && guard < 20) {
          if (match[0] === "") {
            global.lastIndex += 1;
            continue;
          }
          out += escapeHtml(text.slice(last, match.index)) + "<mark>" + escapeHtml(match[0]) + "</mark>";
          last = match.index + match[0].length;
          guard += 1;
        }
        return out + escapeHtml(text.slice(last));
      }
    };
  }

  function excerpt(text, index, length) {
    if (index < 0) return "";
    var start = Math.max(0, index - 60);
    var end = Math.min(text.length, index + length + 80);
    var piece = text.slice(start, end).replace(/\s+/g, " ").trim();
    return escapeHtml((start > 0 ? "…" : "") + piece + (end < text.length ? "…" : ""));
  }

  var runToken = 0;

  function run() {
    if (!input) return;
    var query = input.value.trim();
    var token = ++runToken;

    if (!query) {
      if (status) status.textContent = t("search.hint");
      if (results) results.textContent = "";
      renderRegexState(null);
      return;
    }

    if (!state.index) {
      if (status) status.textContent = t("search.loading");
      loadIndex()
        .then(function () {
          if (token === runToken) run();
        })
        .catch(function () {
          if (token !== runToken) return;
          state.failed = true;
          if (status) status.textContent = t("search.error");
        });
      return;
    }

    var matcher;
    var matches = 0;
    if (state.mode === "regex") {
      var compiled = compile(query, state.flags.indexOf("g") >= 0 ? state.flags : state.flags + "g");
      if (!compiled.ok) {
        if (status) status.textContent = t("regex.invalid", { error: compiled.error });
        if (results) results.textContent = "";
        renderRegexState({ valid: false, error: compiled.error, matches: 0, pages: 0 });
        return;
      }
      matcher = regexMatcher(compiled.regex);
      var started = performance.now();
      var truncated = false;
      var matched = [];
      for (var i = 0; i < state.index.length; i += 1) {
        var entry = state.index[i];
        if (!matcher.test(entry)) continue;
        matched.push(entry);
        var text = entry.title + " " + entry.summary + " " + entry.body;
        compiled.regex.lastIndex = 0;
        var found = text.match(compiled.regex);
        matches += found ? found.length : 0;
        if (performance.now() - started > MATCH_BUDGET_MS) {
          truncated = true;
          break;
        }
      }
      renderResults(matched, matcher, query);
      if (status) {
        status.textContent = (matched.length === 1
          ? t("search.regexResultsOne")
          : t("search.regexResultsMany", { n: matched.length })) +
          " · " +
          (matches === 1 ? t("regex.matchOne") : matches === 0 ? t("regex.noMatch") : t("regex.matchMany", { n: matches })) +
          (truncated ? " · stopped early to stay responsive" : "");
      }
      renderRegexState({ valid: true, matches: matches, pages: matched.length });
      return;
    }

    matcher = plainMatcher(query);
    var hits = state.index.filter(function (item) {
      return matcher.test(item);
    });
    renderResults(hits, matcher, query);
    if (status) {
      status.textContent = hits.length === 0
        ? t("search.none")
        : hits.length === 1
          ? t("search.resultsOne")
          : t("search.resultsMany", { n: hits.length });
    }
    renderRegexState(null);
  }

  function renderRegexState(result) {
    if (!regexStatus) return;
    if (!patternInput || !patternInput.value) {
      regexStatus.textContent = state.mode === "regex" ? t("regex.valid") : t("regex.syncPlain");
      regexStatus.className = "regex__status";
    } else if (result && result.valid === false) {
      regexStatus.textContent = t("regex.invalid", { error: result.error });
      regexStatus.className = "regex__status is-bad";
    } else {
      regexStatus.textContent = t("regex.valid");
      regexStatus.className = "regex__status is-ok";
    }
    if (regexHint) {
      regexHint.textContent = state.mode === "regex" ? t("regex.syncRegex") : t("regex.syncPlain");
    }
    if (regexMatches) {
      if (result && typeof result.matches === "number" && patternInput && patternInput.value) {
        regexMatches.textContent = result.matches === 1
          ? t("regex.matchOne")
          : result.matches === 0
            ? t("regex.noMatch")
            : t("regex.matchMany", { n: result.matches });
      } else {
        regexMatches.textContent = "";
      }
    }
  }

  function setMode(mode) {
    state.mode = mode;
    if (modePlain) modePlain.setAttribute("aria-pressed", String(mode === "plain"));
    if (modeRegex) modeRegex.setAttribute("aria-pressed", String(mode === "regex"));
    if (patternInput) {
      patternInput.disabled = mode !== "regex";
      if (mode === "plain") {
        patternInput.value = input ? escapeRegex(input.value.trim()) : "";
      } else if (input) {
        patternInput.value = input.value.trim();
      }
    }
    run();
  }

  if (input) {
    input.addEventListener("input", function () {
      if (state.mode === "regex") {
        // Editing the plain box takes control back: the box is the query again.
        setMode("plain");
        return;
      }
      if (patternInput) patternInput.value = escapeRegex(input.value.trim());
      run();
    });
    input.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        input.value = "";
        if (patternInput) patternInput.value = "";
        run();
      }
    });
  }

  if (clearButton) {
    clearButton.addEventListener("click", function () {
      if (input) input.value = "";
      if (patternInput) patternInput.value = "";
      setMode("plain");
      if (input) input.focus();
    });
  }

  if (patternInput) {
    patternInput.addEventListener("input", function () {
      state.mode = "regex";
      if (modePlain) modePlain.setAttribute("aria-pressed", "false");
      if (modeRegex) modeRegex.setAttribute("aria-pressed", "true");
      if (input) input.value = patternInput.value;
      run();
    });
    patternInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") event.preventDefault();
    });
  }

  if (modePlain) modePlain.addEventListener("click", function () { setMode("plain"); });
  if (modeRegex) modeRegex.addEventListener("click", function () { setMode("regex"); });

  Array.prototype.forEach.call(flagButtons, function (button) {
    button.addEventListener("click", function () {
      var flag = button.getAttribute("data-flag");
      var present = state.flags.indexOf(flag) >= 0;
      // g and i are always allowed to toggle; y is not offered.
      state.flags = present ? state.flags.replace(flag, "") : state.flags + flag;
      button.setAttribute("aria-pressed", String(!present));
      run();
    });
  });

  if (builderRoot) {
    builderRoot.addEventListener("toggle", function () {
      if (builderRoot.open) loadIndex().catch(function () {});
    });
  }

  // ---------------------------------------------------------------- wiring

  function wireControls() {
    var themeSelect = document.getElementById("site-theme");
    if (themeSelect) {
      themeSelect.value = prefs.theme;
      themeSelect.addEventListener("change", function () {
        prefs.theme = themeSelect.value;
        writePrefs();
        applyTheme();
      });
    }
    var languageSelect = document.getElementById("site-language");
    if (languageSelect) {
      languageSelect.value = prefs.language;
      languageSelect.addEventListener("change", function () {
        prefs.language = languageSelect.value;
        writePrefs();
        applyI18n();
        applyContentLanguage();
        run();
      });
    }
    var motionBox = document.getElementById("site-motion");
    if (motionBox) {
      motionBox.checked = prefs.motion === "reduce";
      motionBox.addEventListener("change", function () {
        prefs.motion = motionBox.checked ? "reduce" : "full";
        writePrefs();
        applyMotion();
      });
    }
    document.addEventListener("keydown", function (event) {
      if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === "k") {
        event.preventDefault();
        if (input) {
          input.focus();
          input.select();
        }
        if (builderRoot) builderRoot.open = true;
      }
    });
  }

  applyTheme();
  applyMotion();
  applyI18n();
  applyContentLanguage();
  wireControls();
  if (patternInput) patternInput.disabled = state.mode !== "regex";
  if (status) status.textContent = t("search.hint");
  renderRegexState(null);

  // Load the index when the reader shows intent, not on every page load.
  if (input) {
    input.addEventListener("focus", function once() {
      input.removeEventListener("focus", once);
      loadIndex().catch(function () {});
    });
  }
})();
