#!/usr/bin/env node
// Builds the sandbox data pack from an Asuswrt-Merlin source checkout.
//
// The pack is checked in so the sandbox never needs the firmware tree at runtime,
// and the provenance file records the exact upstream tag, commit and file hashes.
//
// Usage:
//   node scripts/extract-merlin-source.mjs --source <checkout> --tag 3006.102.9 --commit <sha>
//
// <checkout> must contain release/src/router/{shared/defaults.c,www/EN.dict,www/*.asp}.

import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const OUT_DIR = path.resolve("source-data", "merlin");

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i];
    if (!key.startsWith("--")) continue;
    args[key.slice(2)] = argv[i + 1];
    i += 1;
  }
  return args;
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

// Upstream files are normally UTF-8. A UTF-16 copy (for example one produced by a
// Windows shell redirect) would parse as noise, so the BOM decides the decoder.
function decodeText(buffer) {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString("utf16le");
  }
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString("utf8");
  }
  return buffer.toString("utf8");
}

// ---------------------------------------------------------------- defaults.c

// Recognises one router_defaults[] tuple and the type/size tokens that follow
// the name and value. The table is the firmware's own list of NVRAM defaults.
const TUPLE = /\{\s*"((?:[^"\\]|\\.)*)"\s*,\s*((?:"(?:[^"\\]|\\.)*"\s*)+|NULL|[A-Z0-9_]+)\s*,([^}]*)\}/g;

function decodeCString(chunk) {
  if (chunk.trim() === "NULL") return null;
  const pieces = [...chunk.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) =>
    m[1].replace(/\\(.)/g, (_, c) => (c === "n" ? "\n" : c === "t" ? "\t" : c)),
  );
  if (pieces.length === 0) return chunk.trim();
  return pieces.join("");
}

function parseDefaults(source) {
  const lines = source.split(/\r?\n/);
  const conditions = [];
  const entries = [];
  const seen = new Set();

  const stack = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (/^#\s*if/.test(line)) {
      stack.push(line);
      conditions.push(line);
    } else if (/^#\s*elif/.test(line)) {
      stack.pop();
      stack.push(line);
    } else if (/^#\s*else/.test(line)) {
      stack.pop();
      stack.push("!(previous)");
    } else if (/^#\s*endif/.test(line)) {
      stack.pop();
    }
  }

  // Second pass: walk with a live condition stack so each entry is tagged.
  let open = [];
  let index = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (/^#\s*if/.test(line)) open.push(line);
    else if (/^#\s*elif/.test(line)) open[open.length - 1] = line;
    else if (/^#\s*else/.test(line)) open[open.length - 1] = "!(previous)";
    else if (/^#\s*endif/.test(line)) open.pop();

    for (const match of line.matchAll(TUPLE)) {
      const name = match[1].replace(/\\(.)/g, "$1");
      if (!name || seen.has(name)) continue;
      const value = decodeCString(match[2]);
      const rest = match[3];
      const sizeMatch = rest.match(/CKN_STR(\d+)/);
      const typeMatch = rest.match(/CKN_TYPE_([A-Z0-9_]+)/);
      const flagsMatch = rest.match(/CKN_ACC_LEVEL_([A-Z0-9_]+)/);
      seen.add(name);
      entries.push({
        name,
        value,
        size: sizeMatch ? Number(sizeMatch[1]) : null,
        kind: typeMatch ? typeMatch[1].toLowerCase() : "default",
        access: flagsMatch ? flagsMatch[1].toLowerCase() : "default",
        conditional: open.length > 0 ? open.join(" && ") : null,
        order: index,
      });
      index += 1;
    }
  }
  return entries;
}

// ---------------------------------------------------------------- EN.dict

function parseDict(text) {
  const entries = new Map();
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1);
    value = value.replace(/<br\s*\/?>/gi, "\n").replace(/\\"/g, '"');
    entries.set(key, value);
  }
  return entries;
}

// ---------------------------------------------------------------- pages

const WEB_TITLE = /<title>([\s\S]*?)<\/title>/i;
const PLACEHOLDER = /<#([^#>]+)#>/g;

function pageTitle(html) {
  const match = html.match(WEB_TITLE);
  if (!match) return null;
  return match[1].replace(/\s+/g, " ").trim();
}

function titleKeys(title) {
  return [...title.matchAll(PLACEHOLDER)].map((m) => m[1]);
}

// Menu grouping: Merlin keys every menu label as menu<group>[_<sub>]*.
function menuTree(dict) {
  const items = [];
  for (const [key, value] of dict) {
    const m = key.match(/^menu(\d+)((?:_\d+)*)$/);
    if (!m) continue;
    items.push({ key, label: value, group: Number(m[1]), depth: 1 + (m[2].split("_").length - 1) });
  }
  items.sort((a, b) => a.group - b.group || a.depth - b.depth);
  return items;
}

// Pages whose title placeholder resolves into the menu tree are navigable pages.
function classifyPage(relative, title, dict) {
  const keys = titleKeys(title ?? "");
  const nonWebTitle = keys.filter((k) => k !== "Web_Title");
  const menuKey = nonWebTitle.find((k) => /^menu\d/.test(k));
  const parts = nonWebTitle.map((k) => dict.get(k) ?? null).filter(Boolean);
  return {
    path: relative,
    titleTemplate: title,
    titleKeys: nonWebTitle,
    title: parts.length ? parts.join(" - ") : null,
    menuKey: menuKey ?? null,
    isMobile: /_m\.asp$/i.test(relative),
  };
}

async function walkAsp(root) {
  const out = [];
  async function walk(dir) {
    const children = await readdir(dir, { withFileTypes: true });
    for (const child of children) {
      const full = path.join(dir, child.name);
      if (child.isDirectory()) await walk(full);
      else if (child.name.toLowerCase().endsWith(".asp")) out.push(full);
    }
  }
  await walk(root);
  return out.sort();
}

// ---------------------------------------------------------------- main

async function main() {
  const args = parseArgs(process.argv);
  const source = args.source && path.resolve(args.source);
  if (!source) {
    console.error("Missing --source <asuswrt-merlin checkout>");
    process.exit(2);
  }
  const tag = args.tag ?? "unknown";
  const commit = args.commit ?? "unknown";

  const routerDir = path.join(source, "release", "src", "router");
  const defaultsPath = path.join(routerDir, "shared", "defaults.c");
  const wwwDir = path.join(routerDir, "www");
  const dictPath = path.join(wwwDir, "EN.dict");

  const defaultsBuf = await readFile(defaultsPath);
  const dictBuf = await readFile(dictPath);
  const dict = parseDict(decodeText(dictBuf));
  const defaults = parseDefaults(decodeText(defaultsBuf));

  const aspFiles = await walkAsp(wwwDir);
  const pages = [];
  for (const file of aspFiles) {
    const rel = path.relative(wwwDir, file).split(path.sep).join("/");
    const buf = await readFile(file);
    const html = decodeText(buf);
    pages.push({ ...classifyPage(rel, pageTitle(html), dict), bytes: buf.length, sha256: sha256(buf) });
  }

  const menu = menuTree(dict);
  const strings = Object.fromEntries(
    [...dict].filter(([key]) => !/^menu\d/.test(key)),
  );

  await mkdir(OUT_DIR, { recursive: true });
  const written = {};

  async function emit(name, data) {
    const text = `${JSON.stringify(data, null, 2)}\n`;
    await writeFile(path.join(OUT_DIR, name), text);
    written[name] = sha256(Buffer.from(text));
  }

  await emit("nvram-defaults.json", {
    schemaVersion: 1,
    source: "release/src/router/shared/defaults.c",
    count: defaults.length,
    entries: defaults.map(({ name, value, size, kind, access, conditional }) => ({
      name,
      value,
      size,
      kind,
      access,
      conditional,
    })),
  });

  await emit("pages.json", {
    schemaVersion: 1,
    source: "release/src/router/www/**/*.asp",
    count: pages.length,
    pages,
  });

  await emit("menu.json", {
    schemaVersion: 1,
    source: "release/src/router/www/EN.dict (menu* keys)",
    count: menu.length,
    items: menu,
  });

  await emit("strings-en.json", {
    schemaVersion: 1,
    source: "release/src/router/www/EN.dict",
    count: Object.keys(strings).length,
    strings,
  });

  const provenance = {
    schemaVersion: 1,
    upstream: "https://github.com/RMerl/asuswrt-merlin.ng",
    license: "GPL-2.0",
    tag,
    commit,
    extractedAt: new Date().toISOString(),
    inputs: {
      "release/src/router/shared/defaults.c": sha256(defaultsBuf),
      "release/src/router/www/EN.dict": sha256(dictBuf),
    },
    outputs: written,
    counts: {
      nvramDefaults: defaults.length,
      pageInventory: pages.length,
      menuItems: menu.length,
      strings: Object.keys(strings).length,
    },
  };
  await writeFile(path.join(OUT_DIR, "provenance.json"), `${JSON.stringify(provenance, null, 2)}\n`);

  console.log(
    `Extracted ${defaults.length} NVRAM defaults, ${pages.length} pages, ${menu.length} menu labels, ` +
      `${Object.keys(strings).length} strings from ${tag} (${commit.slice(0, 12)}).`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

