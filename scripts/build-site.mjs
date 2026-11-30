#!/usr/bin/env node
// Builds the documentation site from site-src/ and docs/ into site/.
//
// No dependencies, no network, no timestamp: the same input always produces the
// same bytes. Everything is escaped; the only trusted HTML is site-src/home.html.

import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SRC = path.join(ROOT, "site-src");
const DOCS = path.join(ROOT, "docs");
const OUT = path.join(ROOT, "site");

const GROUPS = [
  {
    id: "everyday",
    title: "Everyday changes",
    intro:
      "The changes a person makes on a working router: a new wireless password, a setting that only exists as a raw key. Each guide names the keys it touches and the validation that will stop a mistake.",
  },
  {
    id: "network",
    title: "Network and firewall",
    intro:
      "Addresses and exposure. These guides cover the two changes most likely to disconnect you or open something you did not mean to open.",
  },
  {
    id: "safety",
    title: "Safety and recovery",
    intro:
      "When a change goes wrong. Read the diagnostics, get back in after a lockout, and run the deliberate failures so the real ones are less frightening.",
  },
  {
    id: "reference",
    title: "Data, limits and provenance",
    intro:
      "What leaves the sandbox, what it cannot do, and where every default came from. These pages are the ones to quote when somebody asks whether the model is trustworthy.",
  },
];

const SITE_NAME = "Merlin Router Sandbox";
const PDF_NAME = "merlin-router-sandbox-docs.pdf";

// ------------------------------------------------------------------ helpers

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/<[^>]*>/g, "")
    .replace(/[`*_]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70) || "section";
}

function uniqueId(base, used) {
  let id = base;
  let n = 2;
  while (used.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  used.add(id);
  return id;
}

function parseFrontMatter(text, file) {
  const normalised = text.replace(/\r\n/g, "\n");
  if (!normalised.startsWith("---\n")) {
    throw new Error(`${file}: missing front matter`);
  }
  const end = normalised.indexOf("\n---\n", 3);
  if (end < 0) throw new Error(`${file}: front matter is not closed`);
  const block = normalised.slice(4, end);
  const body = normalised.slice(end + 5);
  const data = {};
  for (const rawLine of block.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const colon = line.indexOf(":");
    if (colon < 0) throw new Error(`${file}: front matter line is not key: value (${line})`);
    const key = line.slice(0, colon).trim();
    let value = line.slice(colon + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    data[key] = value;
  }
  return { data, body };
}

function stripLeadingH1(markdown) {
  return markdown.replace(/^\s*#\s+[^\n]+\n+/, "");
}

function countWords(text) {
  const latin = text.match(/[A-Za-z0-9_'-]+/g) ?? [];
  const cjk = text.match(/[\u3400-\u9fff]/g) ?? [];
  return latin.length + cjk.length;
}

function htmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// ------------------------------------------------------------------ markdown

function inline(text) {
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (match, code) => {
    codes.push(code);
    return `\u0000${codes.length - 1}\u0000`;
  });

  s = escapeHtml(s);

  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, href) => {
    const safe = href.replace(/&amp;/g, "&").replace(/"/g, "%22");
    return `<a href="${safe}">${label}</a>`;
  });

  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*/g, "$1<em>$2</em>");

  s = s.replace(/\u0000(\d+)\u0000/g, (match, index) => {
    return `<code>${escapeHtml(codes[Number(index)])}</code>`;
  });

  return s;
}

function isBlockStart(line) {
  const trimmed = line.trim();
  return (
    /^#{1,4}\s+/.test(trimmed) ||
    /^```/.test(trimmed) ||
    /^>\s?/.test(trimmed) ||
    /^\|/.test(trimmed) ||
    /^-{3,}$/.test(trimmed) ||
    /^\*\*\*$/.test(trimmed) ||
    /^\s*[-*]\s+/.test(line) ||
    /^\s*\d+[.)]\s+/.test(line)
  );
}

function renderMarkdown(source) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  const headings = [];
  const plain = [];
  const usedIds = new Set();
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = line.match(/^\s*```(\S*)\s*$/);
    if (fence) {
      const language = fence[1] || "";
      const code = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      const className = language ? ` class="language-${escapeHtml(language)}"` : "";
      out.push(`<pre><code${className}>${escapeHtml(code.join("\n"))}</code></pre>`);
      plain.push(code.join("\n"));
      continue;
    }

    const heading = line.trim().match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      const id = uniqueId(slugify(text), usedIds);
      out.push(`<h${level} id="${id}">${inline(text)}</h${level}>`);
      headings.push({ level, text: htmlToText(inline(text)), id });
      plain.push(heading[2]);
      i += 1;
      continue;
    }

    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      out.push("<hr />");
      i += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quoted = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoted.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      out.push(`<blockquote><p>${inline(quoted.join(" "))}</p></blockquote>`);
      plain.push(quoted.join(" "));
      continue;
    }

    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
      const splitRow = (row) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((cell) => cell.trim());
      const header = splitRow(lines[i]);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      const head = header.map((cell) => `<th>${inline(cell)}</th>`).join("");
      const body = rows
        .map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`)
        .join("");
      out.push(
        `<div class="table-wrap"><table class="data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`,
      );
      plain.push(header.join(" "), ...rows.map((row) => row.join(" ")));
      continue;
    }

    const unordered = /^\s*[-*]\s+(.*)$/.exec(line);
    const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (unordered || ordered) {
      const isOrdered = Boolean(ordered);
      const itemRe = isOrdered ? /^\s*(\d+)[.)]\s+(.*)$/ : /^\s*[-*]\s+(.*)$/;
      const startNumber = isOrdered ? Number(ordered[1]) : 1;
      const items = [];
      while (i < lines.length) {
        const match = itemRe.exec(lines[i]);
        if (match) {
          items.push(match[match.length - 1].trim());
          i += 1;
          continue;
        }
        if (!lines[i].trim()) {
          let j = i + 1;
          while (j < lines.length && !lines[j].trim()) j += 1;
          if (j < lines.length && itemRe.test(lines[j])) {
            i = j;
            continue;
          }
          break;
        }
        if (!isBlockStart(lines[i]) && items.length) {
          items[items.length - 1] += ` ${lines[i].trim()}`;
          i += 1;
          continue;
        }
        break;
      }
      const tag = isOrdered ? "ol" : "ul";
      const startAttr = isOrdered && startNumber !== 1 ? ` start="${startNumber}"` : "";
      out.push(
        `<${tag}${startAttr}>${items.map((item) => `<li>${inline(item)}</li>`).join("")}</${tag}>`,
      );
      plain.push(...items);
      continue;
    }

    const paragraph = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    if (paragraph.length) {
      out.push(`<p>${inline(paragraph.join(" "))}</p>`);
      plain.push(paragraph.join(" "));
    } else {
      // A line that looked like a block start but was not handled: keep it as text.
      out.push(`<p>${inline(line.trim())}</p>`);
      plain.push(line.trim());
      i += 1;
    }
  }

  return { html: out.join("\n"), headings, plain: plain.join("\n") };
}

// ------------------------------------------------------------------ content

async function readSiteSrc() {
  const files = {
    home: await readFile(path.join(SRC, "home.html"), "utf8"),
    app: await readFile(path.join(SRC, "app.js"), "utf8"),
    style: await readFile(path.join(SRC, "style.css"), "utf8"),
    favicon: await readFile(path.join(SRC, "favicon.svg"), "utf8"),
  };
  const features = JSON.parse(await readFile(path.join(SRC, "features.json"), "utf8"));
  const i18n = JSON.parse(await readFile(path.join(SRC, "i18n.json"), "utf8"));
  if (!features || !Array.isArray(features.features)) {
    throw new Error("site-src/features.json: expected a features array");
  }
  if (!i18n || !i18n.strings || !i18n.strings.en || !i18n.strings["zh-HK"]) {
    throw new Error("site-src/i18n.json: expected strings.en and strings.zh-HK");
  }
  return { ...files, features, i18n };
}

async function readMarkdownDir(dir, kind) {
  let names;
  try {
    names = await readdir(dir);
  } catch (error) {
    throw new Error(`Cannot read ${path.relative(ROOT, dir)}: ${error.message}`);
  }
  const pages = [];
  for (const name of names.sort()) {
    if (!name.endsWith(".md") || name === "README.md") continue;
    const file = path.join(dir, name);
    const raw = await readFile(file, "utf8");
    const { data, body } = parseFrontMatter(raw, path.relative(ROOT, file));
    if (!data.title) throw new Error(`${name}: missing title`);
    const markdown = stripLeadingH1(body);
    const rendered = renderMarkdown(markdown);
    const slug = name.replace(/\.md$/, "");
    pages.push({
      kind,
      file: name,
      slug,
      dir: path.relative(ROOT, dir).split(path.sep).join("/"),
      lang: data.lang === "zh-HK" ? "zh-HK" : "en",
      title: data.title,
      summary: data.summary || "",
      group: data.group || "",
      category: data.category || "",
      order: data.order ? Number(data.order) : 999,
      updated: data.updated || "",
      translation: data.translation || "",
      translationOf: data.translationOf || "",
      html: rendered.html,
      headings: rendered.headings,
      plain: rendered.plain,
      words: countWords(rendered.plain),
    });
  }
  return pages;
}

// ------------------------------------------------------------------ layout

function navMarkup(base, current) {
  const items = [
    { href: "index.html", key: "nav.home", label: "Home", id: "home" },
    { href: "guides.html", key: "nav.guides", label: "Guides", id: "guides" },
    { href: "wiki.html", key: "nav.wiki", label: "Wiki", id: "wiki" },
    { href: "features.html", key: "nav.features", label: "Feature status", id: "features" },
  ];
  return items
    .map(
      (item) =>
        `<a href="${base}${item.href}"${item.id === current ? ' aria-current="page"' : ""} data-i18n="${item.key}">${item.label}</a>`,
    )
    .join("");
}

function toolsMarkup(i18n) {
  const options = i18n.languages
    .map((entry) => `<option value="${escapeHtml(entry.code)}">${escapeHtml(entry.label)}</option>`)
    .join("");
  return `
<div class="tools" role="group" data-i18n-label="settings.label" aria-label="Display settings">
  <label class="tool"><span data-i18n="settings.language">Language</span>
    <select id="site-language">${options}</select>
  </label>
  <label class="tool"><span data-i18n="settings.theme">Theme</span>
    <select id="site-theme">
      <option value="system" data-i18n="settings.themeSystem">Follow this device</option>
      <option value="light" data-i18n="settings.themeLight">Light</option>
      <option value="dark" data-i18n="settings.themeDark">Dark</option>
    </select>
  </label>
  <label class="tool tool--check"><input type="checkbox" id="site-motion" />
    <span data-i18n="settings.motion">Reduce motion</span>
  </label>
</div>`;
}

function searchMarkup() {
  const flags = ["g", "i", "m", "s", "u"]
    .map(
      (flag) =>
        `<button type="button" class="flag" data-flag="${flag}" aria-pressed="${flag === "i"}" aria-label="Flag ${flag}">${flag}</button>`,
    )
    .join("");
  const tokens = [
    ["\\d", "a digit"],
    ["\\w", "a word character"],
    ["\\s", "whitespace"],
    [".", "any character"],
    ["*", "zero or more"],
    ["+", "one or more"],
    ["?", "optional"],
    ["(a|b)", "a or b"],
    ["[abc]", "one of a, b, c"],
    ["^", "start of line"],
    ["$", "end of line"],
    ["{2,5}", "between 2 and 5 times"],
  ]
    .map(([token, detail]) => `<li><code>${escapeHtml(token)}</code> ${escapeHtml(detail)}</li>`)
    .join("");

  return `
<section class="search" aria-labelledby="search-heading">
  <label class="search__label" id="search-heading" for="site-search-input" data-i18n="search.label">Search this documentation</label>
  <div class="search__row">
    <input class="search__input" id="site-search-input" type="search" autocomplete="off" spellcheck="false"
      data-i18n-placeholder="search.placeholder"
      placeholder="Search titles and page text, for example dhcp or port forward"
      aria-controls="site-search-results" aria-describedby="site-search-status" />
    <button class="search__clear" id="site-search-clear" type="button"
      data-i18n-label="search.clear" aria-label="Clear the search" title="Clear the search">&#215;</button>
  </div>
  <p class="search__status" id="site-search-status" role="status" aria-live="polite" data-i18n="search.hint">Type to search every page. Press Control and K to jump here.</p>
  <div class="search__results" id="site-search-results" aria-label="Search results"></div>
  <details class="regex" id="site-regex">
    <summary data-i18n="regex.summary">Regular expression builder</summary>
    <div class="regex__grid">
      <div class="regex__row" role="group" aria-label="Regular expression mode">
        <button type="button" class="flag flag--mode" id="site-regex-plain" aria-pressed="true" data-i18n="regex.plain">Plain</button>
        <button type="button" class="flag flag--mode" id="site-regex-mode" aria-pressed="false" data-i18n="regex.mode">Regex</button>
        <span class="regex__hint" data-i18n="regex.flags">Flags</span>
        ${flags}
      </div>
      <div class="regex__row">
        <label class="visually-hidden" for="site-regex-pattern" data-i18n="regex.pattern">Pattern</label>
        <input class="regex__pattern" id="site-regex-pattern" type="text" autocomplete="off" spellcheck="false" disabled
          data-i18n-placeholder="regex.patternPlaceholder" placeholder="dhcp_(start|end)" />
      </div>
      <p class="regex__status" id="site-regex-status" role="status" aria-live="polite"></p>
      <p class="regex__matches" id="site-regex-matches"></p>
      <p class="regex__hint" id="site-regex-hint" data-i18n="regex.syncPlain">The pattern follows the plain query.</p>
      <details>
        <summary data-i18n="regex.cheat">Pattern cheat sheet</summary>
        <ul class="token-list">${tokens}</ul>
      </details>
    </div>
  </details>
</section>`;
}

function layout({ title, description, base, current, content, site, contentLang = "en", bodyClass = "" }) {
  const fullTitle = title === SITE_NAME ? SITE_NAME : `${title} · ${SITE_NAME}`;
  return `<!doctype html>
<html lang="${contentLang === "zh-HK" ? "zh-Hant-HK" : "en"}" data-base="${base}" data-content-lang="${contentLang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(fullTitle)}</title>
<meta name="description" content="${escapeHtml(description)}" />
<meta name="color-scheme" content="light dark" />
<link rel="icon" href="${base}favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="${base}style.css" />
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
<a class="skip-link" href="#main" data-i18n="skip">Skip to content</a>
<header class="site-header">
  <div class="header-inner">
    <div class="header-top">
      <a class="brand" href="${base}index.html">
        <span class="brand__mark" aria-hidden="true">MS</span>
        <span class="brand__text">
          <strong>${escapeHtml(SITE_NAME)}</strong>
          <span data-i18n="site.tagline">A disposable Asuswrt-Merlin router built from the firmware's own settings data</span>
        </span>
      </a>
      <nav class="nav" aria-label="Sections" data-i18n-label="nav.label">${navMarkup(base, current)}</nav>
      ${toolsMarkup(site.i18n)}
    </div>
    ${searchMarkup()}
  </div>
</header>
<main id="main">
${content}
</main>
<footer class="site-footer">
  <div class="footer-inner">
    <p data-i18n="footer.built">Built from site-src and docs by scripts/build-site.mjs. No external assets, fonts or scripts.</p>
    <p>Content updated ${escapeHtml(site.contentDate)}. <a href="${base}${PDF_NAME}">PDF edition</a>.</p>
    <p><a href="${base}guides.html" data-i18n="nav.guides">Guides</a> · <a href="${base}wiki.html" data-i18n="nav.wiki">Wiki</a> · <a href="${base}features.html" data-i18n="nav.features">Feature status</a></p>
  </div>
</footer>
<script src="${base}i18n.js"></script>
<script src="${base}app.js"></script>
</body>
</html>
`;
}

// ------------------------------------------------------------------ pages

function breadcrumb(base, items) {
  const parts = items.map((item, index) => {
    const last = index === items.length - 1;
    if (last || !item.href) return `<li aria-current="page">${escapeHtml(item.label)}</li>`;
    return `<li><a href="${base}${item.href}">${escapeHtml(item.label)}</a></li>`;
  });
  return `<ol class="breadcrumb">${parts.join("")}</ol>`;
}

function pageHead({ eyebrow, title, lede, meta }) {
  return `<section class="page-head">
  ${eyebrow ? `<p class="eyebrow">${escapeHtml(eyebrow)}</p>` : ""}
  <h1>${escapeHtml(title)}</h1>
  ${lede ? `<p class="lede">${escapeHtml(lede)}</p>` : ""}
  ${meta ? `<p class="meta">${meta}</p>` : ""}
</section>`;
}

function articleCard(article, base) {
  return `<a class="card" href="${base}articles/${escapeHtml(article.slug)}.html">
  <span class="card__title">${escapeHtml(article.title)}</span>
  <p class="card__text">${escapeHtml(article.summary)}</p>
  <span class="card__meta">${escapeHtml(article.category)} · ${Math.max(1, Math.round(article.words / 220))} min${article.lang === "zh-HK" ? " · 繁體中文" : ""}</span>
</a>`;
}

function tocMarkup(headings) {
  const entries = headings.filter((heading) => heading.level === 2 || heading.level === 3);
  if (entries.length < 2) return "";
  return `<nav class="toc" aria-label="On this page">
  <p data-i18n="toc.title">Contents</p>
  <ol>${entries
    .map(
      (heading) =>
        `<li${heading.level === 3 ? ' style="margin-left:1em"' : ""}><a href="#${heading.id}">${escapeHtml(heading.text)}</a></li>`,
    )
    .join("")}</ol>
</nav>`;
}

function featureChip(status) {
  const done = status === "done";
  return `<span class="chip chip--${done ? "done" : "unfinished"}" data-i18n="${done ? "features.statusDone" : "features.statusUnfinished"}">${done ? "Built" : "Not built"}</span>`;
}

function featureCounts(features) {
  const done = features.filter((feature) => feature.status === "done").length;
  return { done, unfinished: features.length - done, total: features.length };
}

function featuresPage(site, base) {
  const counts = featureCounts(site.features.features);
  const areas = [];
  for (const feature of site.features.features) {
    let area = areas.find((entry) => entry.name === feature.area);
    if (!area) {
      area = { name: feature.area, items: [] };
      areas.push(area);
    }
    area.items.push(feature);
  }
  const sections = areas
    .map(
      (area) => `<section class="section">
  <h2>${escapeHtml(area.name)}</h2>
  <div class="table-wrap">
    <table class="data">
      <thead><tr><th>Feature</th><th>Status</th><th>Evidence</th><th>Status note</th></tr></thead>
      <tbody>${area.items
        .map(
          (feature) => `<tr id="feature-${escapeHtml(feature.id)}">
        <td><strong>${escapeHtml(feature.name)}</strong></td>
        <td>${featureChip(feature.status)}</td>
        <td><code>${escapeHtml(feature.evidence)}</code></td>
        <td class="note">${escapeHtml(feature.note)}</td>
      </tr>`,
        )
        .join("")}</tbody>
    </table>
  </div>
</section>`,
    )
    .join("\n");

  return `${breadcrumb(base, [{ label: "Home", href: "index.html" }, { label: "Feature status" }])}
${pageHead({
  eyebrow: "Catalogue",
  title: "Feature status",
  lede: "Every capability this documentation describes, with the code that proves it and an honest status. Anything not built says so.",
  meta: `<span>${counts.done} built</span><span>${counts.unfinished} not built</span><span>${counts.total} entries</span>`,
})}
<p class="status-line"><span class="chip chip--done"><span data-i18n="features.statusDone">Built</span> ${counts.done}</span><span class="chip chip--unfinished"><span data-i18n="features.statusUnfinished">Not built</span> ${counts.unfinished}</span></p>
${sections}
<p class="meta">Source: <code>site-src/features.json</code>. Status is a claim about code that exists in this repository, not about hardware.</p>`;
}

// ------------------------------------------------------------------ main

async function main() {
  const site = await readSiteSrc();
  const articles = await readMarkdownDir(path.join(DOCS, "articles"), "article");
  const wiki = await readMarkdownDir(path.join(DOCS, "wiki"), "wiki");

  if (articles.length < 9) {
    throw new Error(`Expected at least 9 articles, found ${articles.length}`);
  }

  const primaries = articles.filter((article) => article.lang === "en" && !article.translationOf);
  const translations = articles.filter((article) => article.lang !== "en" || article.translationOf);
  const byFile = new Map(articles.map((article) => [article.file, article]));

  for (const article of articles) {
    if (article.translation) {
      const target = byFile.get(article.translation);
      if (!target) throw new Error(`${article.file}: translation points at missing file ${article.translation}`);
    }
  }

  const contentDates = [...articles, ...wiki].map((page) => page.updated).filter(Boolean).sort();
  site.contentDate = contentDates.at(-1) || "unknown";
  const counts = featureCounts(site.features.features);

  // Clean only the paths this script owns. The PDF is written by
  // scripts/build-pdf.mjs into the same directory and must survive a rebuild of
  // the HTML, so it is deliberately not removed here.
  for (const dir of ["articles", "wiki", "guides"]) {
    await rm(path.join(OUT, dir), { recursive: true, force: true });
  }
  for (const file of [
    "index.html",
    "guides.html",
    "wiki.html",
    "features.html",
    "style.css",
    "app.js",
    "i18n.js",
    "favicon.svg",
    "search.json",
    "search-index.js",
    "sitemap.xml",
  ]) {
    await rm(path.join(OUT, file), { force: true });
  }
  await mkdir(OUT, { recursive: true });
  await mkdir(path.join(OUT, "articles"), { recursive: true });
  await mkdir(path.join(OUT, "wiki"), { recursive: true });
  await mkdir(path.join(OUT, "guides"), { recursive: true });

  const searchIndex = [];
  const sitemap = [];
  const addSearch = (entry) => searchIndex.push(entry);
  const addSitemap = (url, lastmod) => sitemap.push({ url, lastmod });

  // ---------------------------------------------------------- home
  const homeBody = site.home
    .replace(/\{\{generated\}\}/g, `Content updated ${escapeHtml(site.contentDate)}`)
    .replace(
      /\{\{feature-summary\}\}/g,
      `${counts.done} documented features built, ${counts.unfinished} not built`,
    )
    .replace(/\{\{base\}\}/g, "");
  const homePage = layout({
    title: SITE_NAME,
    description:
      "Documentation for the Merlin Router Sandbox: task guides, a reference wiki, honest limits and feature status.",
    base: "",
    current: "home",
    site,
    content: `<div class="home">${homeBody}</div>`,
  });
  await writeFile(path.join(OUT, "index.html"), homePage, "utf8");
  addSearch({
    title: SITE_NAME,
    url: "index.html",
    kind: "page",
    category: "Home",
    summary: "Documentation home: what the sandbox is, how to use this site, where to start.",
    body: htmlToText(homeBody).slice(0, 6000),
  });
  addSitemap("index.html", site.contentDate);

  // ---------------------------------------------------------- guides index
  const groupSections = GROUPS.map((group) => {
    const items = primaries
      .filter((article) => article.group === group.id)
      .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
    return { group, items };
  });

  const guidesContent = `${breadcrumb("", [{ label: "Home", href: "index.html" }, { label: "Guides" }])}
${pageHead({
  eyebrow: "Task guides",
  title: "Guides",
  lede: "Ten walkthroughs organised by the job you are doing. Each one names the NVRAM keys it changes, the validation that can stop you, and the part the sandbox cannot show.",
  meta: `<span>${primaries.length} English guides</span><span>${translations.length} translated</span><span>Updated ${escapeHtml(site.contentDate)}</span>`,
})}
<nav class="toc" aria-label="Guide groups">
  <p>Groups</p>
  <ol>${groupSections
    .map(
      ({ group, items }) =>
        `<li><a href="#${group.id}">${escapeHtml(group.title)}</a> <span class="card__meta">${items.length} guides</span></li>`,
    )
    .join("")}</ol>
</nav>
${groupSections
  .map(
    ({ group, items }) => `<section class="section" id="${group.id}">
  <h2>${escapeHtml(group.title)}</h2>
  <p class="intro">${escapeHtml(group.intro)}</p>
  <div class="card-grid">${items.map((article) => articleCard(article, "")).join("")}</div>
  <p class="meta"><a href="guides/${group.id}.html">Open the ${escapeHtml(group.title)} index</a></p>
</section>`,
  )
  .join("\n")}
${
  translations.length
    ? `<section class="section">
  <h2>Translations</h2>
  <p class="intro">Traditional Chinese (Hong Kong) versions, kept beside their English originals.</p>
  <div class="card-grid">${translations.map((article) => articleCard(article, "")).join("")}</div>
</section>`
    : ""
}`;
  await writeFile(
    path.join(OUT, "guides.html"),
    layout({
      title: "Guides",
      description: "Task-led guides for the Merlin Router Sandbox, grouped by the job you are doing.",
      base: "",
      current: "guides",
      site,
      content: guidesContent,
    }),
    "utf8",
  );
  addSearch({
    title: "Guides",
    url: "guides.html",
    kind: "index",
    category: "Guides",
    summary: "Ten task-led guides grouped into four themes.",
    body: htmlToText(guidesContent).slice(0, 6000),
  });
  addSitemap("guides.html", site.contentDate);

  // ---------------------------------------------------------- group pages
  for (const { group, items } of groupSections) {
    const content = `${breadcrumb("../", [
      { label: "Home", href: "index.html" },
      { label: "Guides", href: "guides.html" },
      { label: group.title },
    ])}
${pageHead({
  eyebrow: "Guide group",
  title: group.title,
  lede: group.intro,
  meta: `<span>${items.length} guides</span>`,
})}
<div class="card-grid">${items.map((article) => articleCard(article, "../")).join("")}</div>
<p class="meta"><a href="../guides.html">All guides</a></p>`;
    await writeFile(
      path.join(OUT, "guides", `${group.id}.html`),
      layout({
        title: group.title,
        description: group.intro,
        base: "../",
        current: "guides",
        site,
        content,
      }),
      "utf8",
    );
    addSearch({
      title: group.title,
      url: `guides/${group.id}.html`,
      kind: "index",
      category: "Guides",
      summary: group.intro,
      body: `${group.intro} ${items.map((article) => `${article.title}. ${article.summary}`).join(" ")}`,
    });
    addSitemap(`guides/${group.id}.html`, site.contentDate);
  }

  // ---------------------------------------------------------- articles
  const ordered = primaries.slice().sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  for (const article of articles) {
    const isTranslation = article.lang !== "en" || Boolean(article.translationOf);
    const base = "../";
    const minutes = Math.max(1, Math.round(article.words / 220));
    const englishOriginal = article.translationOf ? byFile.get(article.translationOf) : null;
    const translationTarget = article.translation ? byFile.get(article.translation) : null;

    let translationNote = "";
    if (translationTarget) {
      translationNote = `<a href="${base}articles/${escapeHtml(translationTarget.slug)}.html" hreflang="zh-Hant-HK" lang="zh-Hant-HK">繁體中文（香港）</a>`;
    } else if (englishOriginal) {
      translationNote = `<a href="${base}articles/${escapeHtml(englishOriginal.slug)}.html" hreflang="en" lang="en">English original</a>`;
    } else if (!isTranslation) {
      translationNote = `<span data-i18n="article.englishOnly">Only the English version of this page exists so far. The interface is translated; this article is not.</span>`;
    }

    let pager = "";
    if (!isTranslation) {
      const index = ordered.indexOf(article);
      const previous = ordered[index - 1];
      const next = ordered[index + 1];
      pager = `<nav class="pager" aria-label="Article navigation">
  ${previous ? `<a href="${base}articles/${escapeHtml(previous.slug)}.html"><span>Previous</span><strong>${escapeHtml(previous.title)}</strong></a>` : "<span></span>"}
  ${next ? `<a href="${base}articles/${escapeHtml(next.slug)}.html"><span>Next</span><strong>${escapeHtml(next.title)}</strong></a>` : "<span></span>"}
</nav>`;
    } else if (englishOriginal) {
      pager = `<nav class="pager" aria-label="Article navigation">
  <a href="${base}articles/${escapeHtml(englishOriginal.slug)}.html"><span>English</span><strong>${escapeHtml(englishOriginal.title)}</strong></a>
  <a href="${base}guides.html"><span data-i18n="breadcrumb.guides">Guides</span><strong>${escapeHtml(site.i18n.strings["zh-HK"]["nav.guides"] ?? "指南")}</strong></a>
</nav>`;
    }

    const content = `${breadcrumb(base, [
      { label: "Home", href: "index.html" },
      { label: "Guides", href: "guides.html" },
      { label: article.category, href: article.group ? `guides/${article.group}.html` : "guides.html" },
      { label: article.title },
    ])}
<article class="article" lang="${article.lang === "zh-HK" ? "zh-Hant-HK" : "en"}">
  <p class="eyebrow">${escapeHtml(article.category || "Reference")} · ${isTranslation ? "繁體中文（香港）" : "Guide"}</p>
  <h1>${escapeHtml(article.title)}</h1>
  <p class="meta">
    <span><span data-i18n="meta.updated">Updated</span> ${escapeHtml(article.updated)}</span>
    <span><span data-i18n="meta.reading">About</span> ${minutes} <span data-i18n="meta.minutes">minutes to read</span></span>
    ${translationNote}
  </p>
  ${tocMarkup(article.headings)}
  ${article.html}
</article>
${pager}`;

    await writeFile(
      path.join(OUT, "articles", `${article.slug}.html`),
      layout({
        title: article.title,
        description: article.summary || article.title,
        base,
        current: "guides",
        site,
        contentLang: article.lang,
        content,
      }),
      "utf8",
    );

    addSearch({
      title: article.title,
      url: `articles/${article.slug}.html`,
      kind: isTranslation ? "translation" : "article",
      category: article.category || "Article",
      summary: article.summary,
      body: article.plain.slice(0, 8000),
    });
    addSitemap(`articles/${article.slug}.html`, article.updated);
  }

  // ---------------------------------------------------------- wiki
  const wikiSorted = wiki.slice().sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  const wikiContent = `${breadcrumb("", [{ label: "Home", href: "index.html" }, { label: "Wiki" }])}
${pageHead({
  eyebrow: "Reference",
  title: "Wiki",
  lede: "Six reference pages: running the sandbox, the shape of the settings map, every diagnostic code, the export formats, troubleshooting, and the architecture.",
  meta: `<span>${wiki.length} pages</span><span>Updated ${escapeHtml(site.contentDate)}</span>`,
})}
<div class="card-grid">
${wikiSorted
  .map(
    (page) => `<a class="card" href="wiki/${escapeHtml(page.slug)}.html">
  <span class="card__title">${escapeHtml(page.title)}</span>
  <p class="card__text">${escapeHtml(page.summary)}</p>
  <span class="card__meta">Reference · ${Math.max(1, Math.round(page.words / 220))} min</span>
</a>`,
  )
  .join("")}
</div>
<div class="callout callout--note">
  <strong>Publication status</strong>
  The GitHub wiki for this repository has not been created yet. These pages are complete in this site
  and in the PDF edition. The intended wiki inventory is recorded in
  <code>docs/wiki/pending/README.md</code>.
</div>`;
  await writeFile(
    path.join(OUT, "wiki.html"),
    layout({
      title: "Wiki",
      description: "Reference pages for the Merlin Router Sandbox.",
      base: "",
      current: "wiki",
      site,
      content: wikiContent,
    }),
    "utf8",
  );
  addSearch({
    title: "Wiki",
    url: "wiki.html",
    kind: "index",
    category: "Wiki",
    summary: "Index of the six reference pages.",
    body: htmlToText(wikiContent).slice(0, 6000),
  });
  addSitemap("wiki.html", site.contentDate);

  for (const page of wikiSorted) {
    const base = "../";
    const index = wikiSorted.indexOf(page);
    const previous = wikiSorted[index - 1];
    const next = wikiSorted[index + 1];
    const content = `${breadcrumb(base, [
      { label: "Home", href: "index.html" },
      { label: "Wiki", href: "wiki.html" },
      { label: page.title },
    ])}
<article class="article">
  <p class="eyebrow">Reference</p>
  <h1>${escapeHtml(page.title)}</h1>
  <p class="meta">
    <span><span data-i18n="meta.updated">Updated</span> ${escapeHtml(page.updated)}</span>
    <span><span data-i18n="meta.reading">About</span> ${Math.max(1, Math.round(page.words / 220))} <span data-i18n="meta.minutes">minutes to read</span></span>
  </p>
  ${tocMarkup(page.headings)}
  ${page.html}
</article>
<nav class="pager" aria-label="Wiki navigation">
  ${previous ? `<a href="${base}wiki/${escapeHtml(previous.slug)}.html"><span>Previous</span><strong>${escapeHtml(previous.title)}</strong></a>` : "<span></span>"}
  ${next ? `<a href="${base}wiki/${escapeHtml(next.slug)}.html"><span>Next</span><strong>${escapeHtml(next.title)}</strong></a>` : "<span></span>"}
</nav>`;
    await writeFile(
      path.join(OUT, "wiki", `${page.slug}.html`),
      layout({
        title: page.title,
        description: page.summary,
        base,
        current: "wiki",
        site,
        content,
      }),
      "utf8",
    );
    addSearch({
      title: page.title,
      url: `wiki/${page.slug}.html`,
      kind: "wiki",
      category: "Wiki",
      summary: page.summary,
      body: page.plain.slice(0, 8000),
    });
    addSitemap(`wiki/${page.slug}.html`, page.updated);
  }

  // ---------------------------------------------------------- features
  const featuresContent = featuresPage(site, "");
  await writeFile(
    path.join(OUT, "features.html"),
    layout({
      title: "Feature status",
      description: "Every documented feature with an honest built or not built status and its evidence.",
      base: "",
      current: "features",
      site,
      content: featuresContent,
    }),
    "utf8",
  );
  addSearch({
    title: "Feature status",
    url: "features.html",
    kind: "page",
    category: "Catalogue",
    summary: "Feature catalogue with built and not built status.",
    body: htmlToText(featuresContent).slice(0, 8000),
  });
  addSitemap("features.html", site.contentDate);

  // ---------------------------------------------------------- assets and indexes
  await writeFile(path.join(OUT, "style.css"), site.style, "utf8");
  await writeFile(path.join(OUT, "app.js"), site.app, "utf8");
  await writeFile(path.join(OUT, "favicon.svg"), site.favicon, "utf8");
  await writeFile(
    path.join(OUT, "i18n.js"),
    `window.__I18N__ = ${JSON.stringify(site.i18n)};\n`,
    "utf8",
  );

  const json = `${JSON.stringify(searchIndex, null, 0)}\n`;
  await writeFile(path.join(OUT, "search.json"), json, "utf8");
  await writeFile(
    path.join(OUT, "search-index.js"),
    `window.__SEARCH_INDEX__ = ${JSON.stringify(searchIndex)};\n`,
    "utf8",
  );

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- No canonical origin is configured for this repository yet, so every location below is
     root-relative. Prefix each one with the deployed origin when the site is hosted. -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap
  .map(
    (entry) =>
      `  <url><loc>/${escapeHtml(entry.url)}</loc>${entry.lastmod ? `<lastmod>${escapeHtml(entry.lastmod)}</lastmod>` : ""}</url>`,
  )
  .join("\n")}
</urlset>
`;
  await writeFile(path.join(OUT, "sitemap.xml"), sitemapXml, "utf8");

  // ---------------------------------------------------------- report
  const files = [];
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else files.push(path.relative(OUT, full).split(path.sep).join("/"));
    }
  }
  await walk(OUT);

  console.log(`Built ${files.length} files into site/`);
  console.log(`  home:        index.html`);
  console.log(`  guides:      guides.html + ${GROUPS.length} group pages`);
  console.log(`  articles:    ${articles.length} (${primaries.length} English, ${translations.length} translated)`);
  console.log(`  wiki:        wiki.html + ${wiki.length} pages`);
  console.log(`  features:    features.html (${counts.done} built, ${counts.unfinished} not built)`);
  console.log(`  search:      search.json, search-index.js (${searchIndex.length} entries)`);
  console.log(`  sitemap:     sitemap.xml (${sitemap.length} urls)`);
  console.log(`  content date: ${site.contentDate}`);
}

main().catch((error) => {
  console.error(`build-site failed: ${error.message}`);
  process.exitCode = 1;
});
