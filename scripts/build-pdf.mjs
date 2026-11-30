#!/usr/bin/env node
// Builds site/merlin-router-sandbox-docs.pdf from docs/.
//
// No dependencies. The PDF is written by hand: one phone-sized page size, a
// cover, a tappable table of contents, bookmarks, internal link annotations and
// the full English article and wiki text. Text is limited to the WinAnsi range
// that the base-14 fonts cover; the three Chinese translations are named on a
// closing page and are not typeset, because no CJK font is embedded.

import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const DOCS = path.join(ROOT, "docs");
const SITE = path.join(ROOT, "site");
const OUT_FILE = path.join(SITE, "merlin-router-sandbox-docs.pdf");

const MM = 72 / 25.4;
const PAGE_W = 90 * MM;
const PAGE_H = 160 * MM;
const MARGIN_X = 16;
const TOP = PAGE_H - 22;
const BOTTOM = 26;
const TEXT_W = PAGE_W - MARGIN_X * 2;

const BODY_SIZE = 7.6;
const BODY_LEADING = 10.2;

// ------------------------------------------------------------------ fonts

const HELV = {
  " ": 278, "!": 278, '"': 355, "#": 556, $: 556, "%": 889, "&": 667, "'": 191,
  "(": 333, ")": 333, "*": 389, "+": 584, ",": 278, "-": 333, ".": 278, "/": 278,
  0: 556, 1: 556, 2: 556, 3: 556, 4: 556, 5: 556, 6: 556, 7: 556, 8: 556, 9: 556,
  ":": 278, ";": 278, "<": 584, "=": 584, ">": 584, "?": 556, "@": 1015,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500,
  K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611,
  U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  "[": 278, "\\": 278, "]": 278, "^": 469, _: 556, "`": 333,
  a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222,
  k: 500, l: 222, m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278,
  u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
  "{": 334, "|": 260, "}": 334, "~": 584,
};

const HELV_BOLD = {
  " ": 278, "!": 333, '"': 474, "#": 556, $: 556, "%": 889, "&": 722, "'": 238,
  "(": 333, ")": 333, "*": 389, "+": 584, ",": 278, "-": 333, ".": 278, "/": 278,
  0: 556, 1: 556, 2: 556, 3: 556, 4: 556, 5: 556, 6: 556, 7: 556, 8: 556, 9: 556,
  ":": 333, ";": 333, "<": 584, "=": 584, ">": 584, "?": 611, "@": 975,
  A: 722, B: 722, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 556,
  K: 722, L: 611, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611,
  U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  "[": 333, "\\": 278, "]": 333, "^": 584, _: 556, "`": 333,
  a: 556, b: 611, c: 556, d: 611, e: 556, f: 333, g: 611, h: 611, i: 278, j: 278,
  k: 556, l: 278, m: 889, n: 611, o: 611, p: 611, q: 611, r: 389, s: 556, t: 333,
  u: 611, v: 556, w: 778, x: 556, y: 556, z: 500,
  "{": 389, "|": 280, "}": 389, "~": 584,
};

const FONTS = {
  normal: { key: "F1", width: HELV },
  bold: { key: "F2", width: HELV_BOLD },
  code: { key: "F3", width: null },
  italic: { key: "F4", width: HELV },
  link: { key: "F1", width: HELV },
  boldlink: { key: "F2", width: HELV_BOLD },
};

const fontOf = (style) => FONTS[style] ?? FONTS.normal;

function measure(text, style, size) {
  const font = fontOf(style);
  let total = 0;
  for (const ch of text) {
    total += font.width ? font.width[ch] ?? 500 : 600;
  }
  return (total * size) / 1000;
}

// ------------------------------------------------------------------ text

const REPLACEMENTS = new Map([
  ["\u2018", "'"], ["\u2019", "'"], ["\u201c", '"'], ["\u201d", '"'],
  ["\u2013", "-"], ["\u2014", "-"], ["\u2026", "..."], ["\u00b7", "-"],
  ["\u2192", "->"], ["\u00a0", " "], ["\u200b", ""], ["\u2265", ">="],
  ["\u2264", "<="], ["\u00d7", "x"],
]);

let replacedCount = 0;

function sanitize(text) {
  let out = "";
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    if (code === 9) {
      out += "    ";
      continue;
    }
    if (code >= 32 && code <= 126) {
      out += ch;
      continue;
    }
    if (REPLACEMENTS.has(ch)) {
      out += REPLACEMENTS.get(ch);
      continue;
    }
    replacedCount += 1;
    out += "?";
  }
  return out;
}

function pdfString(text) {
  return sanitize(text)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/\r?\n/g, " ");
}

function num(value) {
  return Number(value).toFixed(2);
}

// ------------------------------------------------------------------ markdown

function parseFrontMatter(text, file) {
  const normalised = text.replace(/\r\n/g, "\n");
  if (!normalised.startsWith("---\n")) throw new Error(`${file}: missing front matter`);
  const end = normalised.indexOf("\n---\n", 3);
  if (end < 0) throw new Error(`${file}: front matter is not closed`);
  const block = normalised.slice(4, end);
  const body = normalised.slice(end + 5);
  const data = {};
  for (const rawLine of block.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    let value = line.slice(colon + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    data[line.slice(0, colon).trim()] = value;
  }
  return { data, body };
}

function stripLeadingH1(markdown) {
  return markdown.replace(/^\s*#\s+[^\n]+\n+/, "");
}

function isBlockStart(line) {
  const trimmed = line.trim();
  return (
    /^#{1,4}\s+/.test(trimmed) ||
    /^```/.test(trimmed) ||
    /^>\s?/.test(trimmed) ||
    /^\|/.test(trimmed) ||
    /^-{3,}$/.test(trimmed) ||
    /^\s*[-*]\s+/.test(line) ||
    /^\s*\d+[.)]\s+/.test(line)
  );
}

function parseBlocks(source) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = line.match(/^\s*```(\S*)\s*$/);
    if (fence) {
      const code = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push({ type: "code", lines: code });
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2].trim() });
      i += 1;
      continue;
    }

    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push({ type: "rule" });
      i += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quoted = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoted.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "quote", text: quoted.join(" ") });
      continue;
    }

    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
      const splitRow = (row) =>
        row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
      const header = splitRow(lines[i]);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", header, rows });
      continue;
    }

    const unordered = /^\s*[-*]\s+(.*)$/.exec(line);
    const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (unordered || ordered) {
      const itemRe = ordered ? /^\s*(\d+)[.)]\s+(.*)$/ : /^\s*[-*]\s+(.*)$/;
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
      blocks.push({ type: "list", ordered: Boolean(ordered), items });
      continue;
    }

    const paragraph = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    if (paragraph.length) {
      blocks.push({ type: "p", text: paragraph.join(" ") });
      continue;
    }
    blocks.push({ type: "p", text: line.trim() });
    i += 1;
  }

  return blocks;
}

// Inline text to runs. Supported: code, bold, italic, links.
function inlineRuns(text) {
  const runs = [];
  const scanner = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let match;
  const pushText = (value, style = "normal", href = null) => {
    if (value) runs.push({ text: value, style, href });
  };
  while ((match = scanner.exec(text)) !== null) {
    if (match.index > last) pushText(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("**")) {
      pushText(token.slice(2, -2), "bold");
    } else if (token.startsWith("`")) {
      pushText(token.slice(1, -1), "code");
    } else if (token.startsWith("[")) {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
      if (link) {
        const style = runs.length && runs[runs.length - 1].style === "bold" ? "boldlink" : "link";
        runs.push({ text: link[1], style, href: link[2] });
      } else {
        pushText(token);
      }
    } else {
      pushText(token.slice(1, -1), "italic");
    }
    last = match.index + token.length;
  }
  if (last < text.length) pushText(text.slice(last));
  return runs;
}

// ------------------------------------------------------------------ layout

class Doc {
  constructor() {
    this.pages = [];
    this.current = null;
    this.y = TOP;
  }

  page() {
    this.current = { ops: [], links: [] };
    this.pages.push(this.current);
    this.y = TOP;
    return this.current;
  }

  ensure(height) {
    if (!this.current) this.page();
    if (this.y - height < BOTTOM) this.page();
  }

  text(x, y, value, style, size, color) {
    const font = fontOf(style);
    const rgb = color ?? (style === "link" || style === "boldlink" ? "0.12 0.37 0.65" : "0.11 0.11 0.13");
    this.current.ops.push(
      `${rgb} rg BT /${font.key} ${num(size)} Tf 1 0 0 1 ${num(x)} ${num(y)} Tm (${pdfString(value)}) Tj ET`,
    );
  }

  rect(x, y, w, h, gray) {
    this.current.ops.push(`q ${gray} g ${num(x)} ${num(y)} ${num(w)} ${num(h)} re f Q`);
  }

  line(x1, y1, x2, y2, gray, width = 0.6) {
    this.current.ops.push(
      `q ${gray} RG ${num(width)} w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S Q`,
    );
  }

  link(rect, target) {
    this.current.links.push({ rect, target });
  }
}

function trimLine(line) {
  while (line.runs.length) {
    const last = line.runs[line.runs.length - 1];
    const stripped = last.text.replace(/\s+$/, "");
    if (stripped === last.text) break;
    line.width -= measure(last.text.slice(stripped.length), last.style, line.size);
    if (stripped) {
      last.text = stripped;
      break;
    }
    line.runs.pop();
  }
}

function flowRuns(runs, width, size) {
  const lines = [];
  let current = { runs: [], width: 0, size };
  const flush = () => {
    trimLine(current);
    lines.push(current);
    current = { runs: [], width: 0, size };
  };
  const append = (run, w) => {
    const last = current.runs[current.runs.length - 1];
    if (last && last.style === run.style && last.href === run.href) last.text += run.text;
    else current.runs.push({ ...run });
    current.width += w;
  };

  for (const run of runs) {
    const parts = String(run.text).split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        if (current.runs.length) append({ ...run, text: " " }, measure(" ", run.style, size));
        continue;
      }
      let remaining = part;
      while (remaining) {
        const w = measure(remaining, run.style, size);
        if (w <= width - current.width) {
          append({ ...run, text: remaining }, w);
          remaining = "";
          continue;
        }
        if (current.runs.length) {
          flush();
          continue;
        }
        // A single unbroken token wider than the line (a hash, a path, a URL):
        // split it at the last character that still fits.
        let take = remaining.length - 1;
        while (take > 1 && measure(remaining.slice(0, take), run.style, size) > width) take -= 1;
        const piece = remaining.slice(0, Math.max(1, take));
        append({ ...run, text: piece }, measure(piece, run.style, size));
        remaining = remaining.slice(piece.length);
        if (remaining) flush();
      }
    }
  }
  if (current.runs.length) flush();
  return lines;
}

function drawLines(doc, lines, { x, size, leading, linkTargets }) {
  for (const line of lines) {
    if (doc.y - leading < BOTTOM) doc.page();
    doc.y -= leading;
    let cursor = x;
    for (const run of line.runs) {
      doc.text(cursor, doc.y, run.text, run.style, size);
      const w = measure(run.text, run.style, size);
      if (run.href && linkTargets) {
        const target = linkTargets(run.href);
        if (target) {
          doc.link([cursor, doc.y - 1.6, cursor + w, doc.y + size + 1.2], target);
        }
      }
      cursor += w;
    }
  }
}

function drawParagraph(doc, text, options = {}) {
  const size = options.size ?? BODY_SIZE;
  const leading = options.leading ?? BODY_LEADING;
  const indent = options.indent ?? 0;
  const after = options.after ?? 5;
  const width = (options.width ?? TEXT_W) - indent;
  const runs = options.runs ?? inlineRuns(text);
  const lines = flowRuns(runs, width, size);
  if (!lines.length) return;
  doc.ensure(leading + after);
  drawLines(doc, lines, { x: MARGIN_X + indent, size, leading, linkTargets: options.linkTargets });
  doc.y -= after;
}

function drawHeading(doc, level, text, linkTargets) {
  const sizes = { 2: 10.4, 3: 8.7, 4: 7.9 };
  const size = sizes[level] ?? 8;
  const before = level === 2 ? 9 : 6;
  const after = 2.5;
  doc.y -= before;
  doc.ensure(size + 18);
  const runs = inlineRuns(text).map((run) => ({ ...run, style: "bold" }));
  const lines = flowRuns(runs, TEXT_W, size);
  for (const line of lines) {
    if (doc.y - (size + 3) < BOTTOM) doc.page();
    doc.y -= size + 2.2;
    let cursor = MARGIN_X;
    for (const run of line.runs) {
      doc.text(cursor, doc.y, run.text, "bold", size);
      cursor += measure(run.text, "bold", size);
    }
  }
  doc.y -= after;
}

function drawCode(doc, lines) {
  const size = 6.3;
  const leading = 8;
  const pad = 4;
  const width = TEXT_W - pad * 2;
  const wrapped = [];
  for (const raw of lines) {
    let rest = sanitize(raw).replace(/\t/g, "    ");
    if (!rest) {
      wrapped.push("");
      continue;
    }
    while (rest.length) {
      let take = rest.length;
      while (take > 1 && measure(rest.slice(0, take), "code", size) > width) take -= 1;
      wrapped.push(rest.slice(0, take));
      rest = rest.slice(take);
    }
  }
  let index = 0;
  while (index < wrapped.length) {
    const available = doc.y - BOTTOM - pad * 2;
    let count = Math.floor(available / leading);
    if (count < 3) {
      doc.page();
      continue;
    }
    count = Math.min(count, wrapped.length - index);
    const height = count * leading + pad * 2;
    doc.rect(MARGIN_X, doc.y - height, TEXT_W, height, "0.945");
    let y = doc.y - pad - leading + 2;
    for (let n = 0; n < count; n += 1) {
      const text = wrapped[index + n];
      if (text) doc.text(MARGIN_X + pad, y, text, "code", size);
      y -= leading;
    }
    doc.y -= height + 4;
    index += count;
    if (index < wrapped.length) doc.page();
  }
}

function drawQuote(doc, text, linkTargets) {
  const size = BODY_SIZE;
  const leading = BODY_LEADING;
  const indent = 8;
  const runs = inlineRuns(text).map((run) => ({ ...run, style: run.style === "normal" ? "italic" : run.style }));
  const lines = flowRuns(runs, TEXT_W - indent - 6, size);
  const height = lines.length * leading + 8;
  doc.ensure(height + 5);
  doc.rect(MARGIN_X, doc.y - height, TEXT_W, height, "0.955");
  doc.rect(MARGIN_X, doc.y - height, 2, height, "0.55");
  const top = doc.y - 4;
  doc.y = top;
  drawLines(doc, lines, { x: MARGIN_X + indent, size, leading, linkTargets });
  doc.y -= 6;
}

function drawTable(doc, block, linkTargets) {
  for (const row of block.rows) {
    const cells = row.filter((cell, index) => index < row.length);
    if (!cells.some((cell) => cell)) continue;
    const first = cells[0] ?? "";
    const rest = cells.slice(1).filter((cell) => cell);
    const runs = [];
    if (first) runs.push({ text: first, style: "bold" });
    if (rest.length) runs.push({ text: `${first ? ": " : ""}${rest.join(" | ")}`, style: "normal" });
    drawParagraph(doc, "", { runs, after: 2.4, indent: 4, linkTargets });
  }
  doc.y -= 3;
}

function drawList(doc, block, linkTargets) {
  const indent = 10;
  block.items.forEach((item, index) => {
    const marker = block.ordered ? `${index + 1}.` : "-";
    const size = BODY_SIZE;
    const leading = BODY_LEADING;
    const runs = inlineRuns(item);
    const lines = flowRuns(runs, TEXT_W - indent, size);
    if (!lines.length) return;
    doc.ensure(leading);
    doc.y -= leading;
    doc.text(MARGIN_X + 2, doc.y, marker, "normal", size);
    let cursor = MARGIN_X + indent;
    for (const run of lines[0].runs) {
      doc.text(cursor, doc.y, run.text, run.style, size);
      const w = measure(run.text, run.style, size);
      if (run.href && linkTargets) {
        const target = linkTargets(run.href);
        if (target) doc.link([cursor, doc.y - 1.6, cursor + w, doc.y + size + 1.2], target);
      }
      cursor += w;
    }
    drawLines(doc, lines.slice(1), { x: MARGIN_X + indent, size, leading, linkTargets });
    doc.y -= 3;
  });
  doc.y -= 2;
}

// ------------------------------------------------------------------ content

function slugOf(file) {
  return file.replace(/\.md$/, "");
}

async function readCollection(dir) {
  const names = (await readdir(dir)).filter((name) => name.endsWith(".md") && name !== "README.md").sort();
  const pages = [];
  for (const name of names) {
    const full = path.join(dir, name);
    const raw = await readFile(full, "utf8");
    const { data, body } = parseFrontMatter(raw, name);
    const source = `docs/${path.basename(dir)}/${name}`;
    const blocks = parseBlocks(stripLeadingH1(body));
    pages.push({
      slug: slugOf(name),
      title: data.title || name,
      summary: data.summary || "",
      category: data.category || "",
      group: data.group || "",
      lang: data.lang === "zh-HK" ? "zh-HK" : "en",
      order: data.order ? Number(data.order) : 999,
      updated: data.updated || "",
      translationOf: data.translationOf || "",
      source,
      blocks,
    });
  }
  return pages;
}

// Maps a Markdown href to a PDF section key, or to an external URI.
function makeLinkResolver(pages, kindOfPage) {
  const keys = new Set(pages.map((page) => page.key));
  return (href) => {
    if (/^https?:/.test(href)) return { uri: href };
    const clean = href.split("#")[0];
    if (!clean || clean.endsWith(".md")) return null;
    let file = clean.replace(/^\.\.\//, "").replace(/^\.\//, "");
    if (file.startsWith("articles/")) {
      const key = `article:${file.slice("articles/".length).replace(/\.html$/, "")}`;
      return keys.has(key) ? { key } : null;
    }
    if (file.startsWith("wiki/")) {
      const key = `wiki:${file.slice("wiki/".length).replace(/\.html$/, "")}`;
      return keys.has(key) ? { key } : null;
    }
    if (file.endsWith(".html")) {
      const slug = file.replace(/\.html$/, "");
      const local = `${kindOfPage}:${slug}`;
      return keys.has(local) ? { key: local } : null;
    }
    return null;
  };
}

// ------------------------------------------------------------------ pages

function drawCover(doc, info) {
  doc.page();
  doc.y = PAGE_H - 40;
  doc.text(MARGIN_X, doc.y, "Documentation", "normal", 8);
  doc.y -= 30;
  doc.text(MARGIN_X, doc.y, "Merlin Router", "bold", 21);
  doc.y -= 22;
  doc.text(MARGIN_X, doc.y, "Sandbox", "bold", 21);
  doc.y -= 18;
  doc.line(MARGIN_X, doc.y, PAGE_W - MARGIN_X, doc.y, "0.3", 1);
  doc.y -= 16;
  drawParagraph(
    doc,
    "A disposable Asuswrt-Merlin router you can break on purpose, built from the firmware's own settings table.",
    { size: 9, leading: 12.4, after: 12 },
  );
  drawParagraph(
    doc,
    "This edition contains every English task guide and every wiki reference page. Each guide names the NVRAM keys it changes, the validation that can stop a mistake, and the part the sandbox cannot simulate.",
    { size: 8, leading: 11, after: 8 },
  );
  drawParagraph(
    doc,
    `Content updated ${info.contentDate}. ${info.articleCount} guides, ${info.wikiCount} reference pages. ${info.featureDone} documented features built, ${info.featureUnfinished} not built.`,
    { size: 8, leading: 11, after: 8 },
  );
  drawParagraph(
    doc,
    "Page size 90 mm by 160 mm. Table of contents entries and cross references in this file are tappable. Use the bookmarks panel to jump to a guide or a reference page.",
    { size: 8, leading: 11, after: 8 },
  );
  doc.y -= 10;
  doc.rect(MARGIN_X, doc.y - 62, TEXT_W, 62, "0.955");
  doc.y -= 6;
  drawParagraph(
    doc,
    "Translation note: the three Traditional Chinese (Hong Kong) guides are published in the HTML edition at site/articles/<name>.zh-HK.html. They are not typeset here because this file embeds no CJK font. See the last page.",
    { size: 7.2, leading: 9.6, after: 4, indent: 7, width: TEXT_W - 14 },
  );
}

function layoutToc(offset, sections, entries) {
  const doc = new Doc();
  doc.page();
  doc.y = PAGE_H - 34;
  doc.text(MARGIN_X, doc.y, "Contents", "bold", 15);
  doc.y -= 8;
  doc.line(MARGIN_X, doc.y, PAGE_W - MARGIN_X, doc.y, "0.4", 0.8);
  doc.y -= 12;

  let part = null;
  for (const entry of entries) {
    if (entry.part && entry.part !== part) {
      part = entry.part;
      doc.y -= 9;
      doc.ensure(20);
      doc.text(MARGIN_X, doc.y, part, "bold", 8.6);
      doc.y -= 12;
    }
    const pageIndex = sections.get(entry.key);
    const number = pageIndex === undefined ? "-" : String(pageIndex + offset + 1);
    const numberWidth = 16;
    const runs = [{ text: entry.title, style: "normal" }];
    const lines = flowRuns(runs, TEXT_W - numberWidth, 7.6);
    if (!lines.length) continue;
    doc.ensure(lines.length * 9.6 + 3);
    const firstLineY = doc.y;
    drawLines(doc, lines, { x: MARGIN_X + 4, size: 7.6, leading: 9.6 });
    const top = firstLineY;
    const bottom = top - lines.length * 9.6;
    doc.link([MARGIN_X, bottom, PAGE_W - MARGIN_X, top], { key: entry.key });
    doc.text(PAGE_W - MARGIN_X - numberWidth, top - 9.6, number, "normal", 7.6);
    doc.link([PAGE_W - MARGIN_X - numberWidth, top - 11, PAGE_W - MARGIN_X, top], { key: entry.key });
    doc.y -= 2.4;
  }
  if (doc.y < BOTTOM + 10) {
    // A final short page is fine; nothing else is needed here.
  }
  return doc.pages;
}

function drawSectionHeader(doc, page, kindLabel) {
  doc.page();
  doc.y = PAGE_H - 30;
  doc.text(MARGIN_X, doc.y, kindLabel, "normal", 7.2);
  doc.y -= 16;
  const runs = inlineRuns(page.title).map((run) => ({ ...run, style: "bold" }));
  const lines = flowRuns(runs, TEXT_W, 13);
  for (const line of lines) {
    doc.y -= 15;
    let cursor = MARGIN_X;
    for (const run of line.runs) {
      doc.text(cursor, doc.y, run.text, "bold", 13);
      cursor += measure(run.text, "bold", 13);
    }
  }
  doc.y -= 4;
  doc.text(MARGIN_X, doc.y, `${page.source}  |  updated ${page.updated}`, "normal", 6.8);
  doc.y -= 5;
  doc.line(MARGIN_X, doc.y, PAGE_W - MARGIN_X, doc.y, "0.35", 0.8);
  doc.y -= 8;
}

function layoutBody(articles, wiki, resolveLinks) {
  const doc = new Doc();
  const sections = new Map();

  for (const page of articles) {
    sections.set(page.key, doc.pages.length);
    drawSectionHeader(doc, page, `Guide  |  ${page.category}`);
    if (page.summary) {
      drawParagraph(doc, page.summary, { size: 8, leading: 11, after: 7, italics: false });
    }
    for (const block of page.blocks) {
      drawBlock(doc, block, resolveLinks);
    }
  }

  for (const page of wiki) {
    sections.set(page.key, doc.pages.length);
    drawSectionHeader(doc, page, "Reference");
    if (page.summary) {
      drawParagraph(doc, page.summary, { size: 8, leading: 11, after: 7 });
    }
    for (const block of page.blocks) {
      drawBlock(doc, block, resolveLinks);
    }
  }

  // Closing page about this edition.
  sections.set("edition", doc.pages.length);
  doc.page();
  doc.y = PAGE_H - 34;
  doc.text(MARGIN_X, doc.y, "About this edition", "bold", 15);
  doc.y -= 14;
  doc.line(MARGIN_X, doc.y, PAGE_W - MARGIN_X, doc.y, "0.4", 0.8);
  doc.y -= 12;
  drawParagraph(
    doc,
    "This PDF is generated by scripts/build-pdf.mjs from the same Markdown files that produce the HTML documentation site. It carries every English article and every wiki page, a table of contents with page numbers, bookmarks, and internal links between sections.",
    { size: 8, leading: 11, after: 7 },
  );
  drawParagraph(
    doc,
    "The three Traditional Chinese (Hong Kong) guides are part of the HTML edition only:",
    { size: 8, leading: 11, after: 4 },
  );
  for (const line of [
    "Change your Wi-Fi password: site/articles/change-wifi-password.zh-HK.html",
    "Read the diagnostics: site/articles/read-the-diagnostics.zh-HK.html",
    "Recover from a lockout: site/articles/recover-from-lockout.zh-HK.html",
  ]) {
    drawParagraph(doc, line, { size: 7.4, leading: 10, after: 2, indent: 8, runs: [{ text: line, style: "code" }] });
  }
  drawParagraph(
    doc,
    "They are not typeset here because this file embeds no CJK font, and a base-14 font cannot represent Chinese text honestly. The HTML edition carries the full text.",
    { size: 8, leading: 11, after: 7 },
  );
  drawParagraph(
    doc,
    "Captures of the running sandbox are to be captured. No screenshots are included in this edition.",
    { size: 8, leading: 11, after: 7 },
  );
  drawParagraph(
    doc,
    "Sources: docs/articles, docs/wiki, site-src. Build: node scripts/build-site.mjs, then node scripts/build-pdf.mjs. No dependencies, no network access at build time.",
    { size: 8, leading: 11, after: 7 },
  );
  return { pages: doc.pages, sections };
}

function drawBlock(doc, block, resolveLinks) {
  if (block.type === "heading") {
    drawHeading(doc, block.level, block.text, resolveLinks);
    return;
  }
  if (block.type === "p") {
    drawParagraph(doc, block.text, { linkTargets: resolveLinks });
    return;
  }
  if (block.type === "list") {
    drawList(doc, block, resolveLinks);
    return;
  }
  if (block.type === "code") {
    drawCode(doc, block.lines);
    return;
  }
  if (block.type === "quote") {
    drawQuote(doc, block.text, resolveLinks);
    return;
  }
  if (block.type === "table") {
    drawTable(doc, block, resolveLinks);
    return;
  }
  if (block.type === "rule") {
    doc.ensure(12);
    doc.y -= 4;
    doc.line(MARGIN_X, doc.y, PAGE_W - MARGIN_X, doc.y, "0.8", 0.5);
    doc.y -= 6;
  }
}

// ------------------------------------------------------------------ writer

function createWriter() {
  const objects = [];
  const setObject = (number, body) => {
    objects[number - 1] = body;
  };
  return { objects, setObject };
}

function pageObjectNumber(index) {
  return 10 + index * 2;
}

function serialize({ pages, outline, info, pageKeyToIndex }) {
  const { objects, setObject } = createWriter();

  const pageCount = pages.length;
  const outlineStart = 10 + pageCount * 2;
  let nextOutline = outlineStart;

  // Assign outline object numbers up front.
  const assign = (node) => {
    node.obj = nextOutline;
    nextOutline += 1;
    if (node.children) node.children.forEach(assign);
  };
  const root = { children: outline };
  root.children.forEach(assign);

  const destFor = (pageIndex) =>
    `[${pageObjectNumber(pageIndex)} 0 R /XYZ 0 ${num(PAGE_H)} 0]`;

  const targetDest = (target) => {
    if (!target || !target.key) return null;
    const index = pageKeyToIndex.get(target.key);
    if (index === undefined) return null;
    return destFor(index);
  };

  setObject(1, `<< /Type /Catalog /Pages 2 0 R /Outlines 3 0 R /PageMode /UseOutlines /PageLayout /SinglePage >>`);
  setObject(
    2,
    `<< /Type /Pages /Count ${pageCount} /Kids [${pages.map((_, index) => `${pageObjectNumber(index)} 0 R`).join(" ")}] >>`,
  );
  setObject(
    3,
    `<< /Type /Outlines /First ${root.children[0].obj} 0 R /Last ${root.children[root.children.length - 1].obj} 0 R /Count ${nextOutline - outlineStart} >>`,
  );
  setObject(4, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`);
  setObject(5, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`);
  setObject(6, `<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>`);
  setObject(7, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>`);
  setObject(8, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique /Encoding /WinAnsiEncoding >>`);
  setObject(
    9,
    `<< /Title (${pdfString(info.title)}) /Author (${pdfString(info.author)}) /Subject (${pdfString(info.subject)}) /Creator (${pdfString(info.creator)}) /Producer (${pdfString(info.producer)}) /CreationDate (D:${info.date}) >>`,
  );

  // Pages and content streams.
  pages.forEach((page, index) => {
    let content = page.ops.join("\n");
    // Footer: stable text plus the page number.
    content += `\n0.45 0.45 0.5 rg BT /F1 6.4 Tf 1 0 0 1 ${num(MARGIN_X)} 15 Tm (Merlin Router Sandbox documentation) Tj ET`;
    const label = `${index + 1} / ${pageCount}`;
    const labelWidth = measure(label, "normal", 6.4);
    content += `\n0.45 0.45 0.5 rg BT /F1 6.4 Tf 1 0 0 1 ${num(PAGE_W - MARGIN_X - labelWidth)} 15 Tm (${pdfString(label)}) Tj ET`;
    content += "\n";

    const annots = [];
    for (const link of page.links) {
      const rect = `[${link.rect.map(num).join(" ")}]`;
      const dest = targetDest(link.target);
      if (dest) {
        annots.push(`<< /Type /Annot /Subtype /Link /Rect ${rect} /Border [0 0 0] /Dest ${dest} >>`);
      } else if (link.target && link.target.uri) {
        annots.push(
          `<< /Type /Annot /Subtype /Link /Rect ${rect} /Border [0 0 0] /A << /S /URI /URI (${pdfString(link.target.uri)}) >> >>`,
        );
      }
    }

    const contentObj = pageObjectNumber(index) + 1;
    setObject(
      contentObj,
      `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}endstream`,
    );
    const annotsPart = annots.length ? ` /Annots [${annots.join(" ")}]` : "";
    setObject(
      pageObjectNumber(index),
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 7 0 R /F5 8 0 R >> >> /Contents ${contentObj} 0 R${annotsPart} >>`,
    );
  });

  // Outline items.
  const writeNode = (node, parentObj, prevObj, nextObj) => {
    const parts = [
      `<< /Title (${pdfString(node.title)})`,
      `/Parent ${parentObj} 0 R`,
      `/Dest ${destFor(pageKeyToIndex.get(node.key) ?? 0)}`,
    ];
    if (prevObj) parts.push(`/Prev ${prevObj} 0 R`);
    if (nextObj) parts.push(`/Next ${nextObj} 0 R`);
    if (node.children && node.children.length) {
      parts.push(`/First ${node.children[0].obj} 0 R`);
      parts.push(`/Last ${node.children[node.children.length - 1].obj} 0 R`);
      parts.push(`/Count ${node.children.length}`);
    }
    parts.push(">>");
    setObject(node.obj, parts.join(" "));
    node.children?.forEach((child, index) => {
      writeNode(
        child,
        node.obj,
        index > 0 ? node.children[index - 1].obj : null,
        index < node.children.length - 1 ? node.children[index + 1].obj : null,
      );
    });
  };
  root.children.forEach((node, index) => {
    writeNode(
      node,
      3,
      index > 0 ? root.children[index - 1].obj : null,
      index < root.children.length - 1 ? root.children[index + 1].obj : null,
    );
  });

  // Serialize with a cross-reference table.
  const chunks = ["%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n"];
  let offset = Buffer.byteLength(chunks[0], "latin1");
  const offsets = [];
  for (let index = 0; index < objects.length; index += 1) {
    const body = objects[index];
    if (body === undefined) throw new Error(`object ${index + 1} was never written`);
    offsets[index] = offset;
    const chunk = `${index + 1} 0 obj\n${body}\nendobj\n`;
    chunks.push(chunk);
    offset += Buffer.byteLength(chunk, "latin1");
  }
  const xrefStart = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 0; index < objects.length; index += 1) {
    xref += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  chunks.push(xref);
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 9 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  );

  return { buffer: Buffer.from(chunks.join(""), "latin1"), pageCount, outlineCount: nextOutline - outlineStart };
}

// ------------------------------------------------------------------ main

async function main() {
  await mkdir(SITE, { recursive: true });

  const articles = (await readCollection(path.join(DOCS, "articles")))
    .filter((page) => page.lang === "en" && !page.translationOf)
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  const translations = (await readCollection(path.join(DOCS, "articles"))).filter(
    (page) => page.lang === "zh-HK" || page.translationOf,
  );
  const wiki = (await readCollection(path.join(DOCS, "wiki"))).sort(
    (a, b) => a.order - b.order || a.title.localeCompare(b.title),
  );

  for (const page of articles) page.key = `article:${page.slug}`;
  for (const page of wiki) page.key = `wiki:${page.slug}`;

  const featureData = JSON.parse(await readFile(path.join(ROOT, "site-src", "features.json"), "utf8"));
  const features = featureData.features ?? [];
  const featureDone = features.filter((feature) => feature.status === "done").length;
  const featureUnfinished = features.length - featureDone;

  const dates = [...articles, ...wiki].map((page) => page.updated).filter(Boolean).sort();
  const contentDate = dates.at(-1) || "unknown";

  const allPages = [...articles, ...wiki];
  const resolveFor = (kind) => makeLinkResolver(allPages, kind);

  // Body first: it determines section pages.
  const body = layoutBody(articles, wiki, (href) => {
    const resolver = resolveFor("article");
    const direct = resolver(href);
    if (direct) return direct;
    return resolveFor("wiki")(href) ?? (href.startsWith("http") ? { uri: href } : null);
  });

  // TOC entries.
  const entries = [];
  for (const page of articles) entries.push({ part: "Guides", key: page.key, title: page.title });
  for (const page of wiki) entries.push({ part: "Reference", key: page.key, title: page.title });
  entries.push({ part: "About this edition", key: "edition", title: "About this edition" });

  // Iterate until the TOC page count is stable.
  let offset = 1;
  let tocPages = layoutToc(offset, body.sections, entries);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const next = layoutToc(1 + tocPages.length, body.sections, entries);
    if (next.length === tocPages.length) {
      offset = 1 + tocPages.length;
      tocPages = next;
      break;
    }
    tocPages = next;
  }
  offset = 1 + tocPages.length;

  const cover = new Doc();
  drawCover(cover, {
    contentDate,
    articleCount: articles.length,
    wikiCount: wiki.length,
    featureDone,
    featureUnfinished,
  });

  const pages = [...cover.pages, ...tocPages, ...body.pages];
  const shift = 1 + tocPages.length;

  // Final section page map for annotation and outline resolution.
  const pageKeyToIndex = new Map();
  for (const [key, index] of body.sections) pageKeyToIndex.set(key, index + shift);

  // Link targets on TOC pages and body pages are stored as {key} or {uri}.
  // The serializer resolves keys through the map supplied below.
  const outline = [
    { title: "Contents", key: "contents", children: [] },
    {
      title: "Guides",
      key: "guides",
      children: articles.map((page) => ({ title: page.title, key: page.key })),
    },
    {
      title: "Reference",
      key: "reference",
      children: wiki.map((page) => ({ title: page.title, key: page.key })),
    },
    { title: "About this edition", key: "edition" },
  ];
  pageKeyToIndex.set("contents", 1);
  pageKeyToIndex.set("guides", pageKeyToIndex.get(articles[0].key) ?? shift);
  pageKeyToIndex.set("reference", pageKeyToIndex.get(wiki[0].key) ?? shift);
  pageKeyToIndex.set("edition", body.sections.get("edition") + shift);

  const info = {
    title: "Merlin Router Sandbox documentation",
    author: "Merlin Router Sandbox contributors",
    subject: "Task guides and reference for the Merlin Router Sandbox",
    creator: "scripts/build-pdf.mjs",
    producer: "scripts/build-pdf.mjs",
    date: "20261130000000Z",
  };

  // Resolve every stored link target before writing the file.
  const result = serialize({ pages, outline, info, pageKeyToIndex });

  await writeFile(OUT_FILE, result.buffer);

  // ------------------------------------------------------------ self-check
  const bytes = await readFile(OUT_FILE);
  const header = bytes.subarray(0, 8).toString("latin1");
  const text = bytes.toString("latin1");
  const pageObjects = (text.match(/\/Type \/Page[^s]/g) ?? []).length;
  const linkCount = (text.match(/\/Subtype \/Link/g) ?? []).length;
  const outlineItems = (text.match(/\/Type \/Outlines/g) ?? []).length;
  const hasStartxref = text.includes("startxref");
  const hasEof = text.trimEnd().endsWith("%%EOF");

  console.log(`Wrote site/${path.basename(OUT_FILE)}`);
  console.log(`  header:        ${JSON.stringify(header)}`);
  console.log(`  bytes:         ${bytes.length}`);
  console.log(`  pages:         ${pageObjects} (declared ${result.pageCount})`);
  console.log(`  link annots:   ${linkCount}`);
  console.log(`  outlines:      ${outlineItems} root(s), ${result.outlineCount} items`);
  console.log(`  startxref:     ${hasStartxref ? "present" : "MISSING"}`);
  console.log(`  %%EOF:         ${hasEof ? "present" : "MISSING"}`);
  console.log(`  content:       ${articles.length} guides, ${wiki.length} reference pages`);
  console.log(`  translations:  ${translations.length} named on the closing page, not typeset`);
  console.log(`  non-ASCII:     ${replacedCount} character(s) replaced with "?"`);

  if (header !== "%PDF-1.4" || !hasStartxref || !hasEof || pageObjects !== result.pageCount) {
    throw new Error("PDF self-check failed");
  }
}

main().catch((error) => {
  console.error(`build-pdf failed: ${error.message}`);
  process.exitCode = 1;
});
