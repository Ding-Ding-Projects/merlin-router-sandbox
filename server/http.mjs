// Minimal HTTP plumbing: JSON bodies, static files with ETags, no framework.

import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

export function sendJson(response, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
    ...headers,
  });
  response.end(payload);
}

export function sendText(response, status, text, headers = {}) {
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(text),
    ...headers,
  });
  response.end(text);
}

export function sendDownload(response, filename, contentType, text) {
  const buffer = Buffer.isBuffer(text) ? text : Buffer.from(text, "utf8");
  response.writeHead(200, {
    ...SECURITY_HEADERS,
    "Content-Type": contentType,
    "Content-Length": buffer.length,
    "Content-Disposition": `attachment; filename="${filename.replace(/["\\]/g, "")}"`,
    "Cache-Control": "no-store",
  });
  response.end(buffer);
}

export function redirect(response, location, headers = {}) {
  response.writeHead(302, { ...SECURITY_HEADERS, Location: location, ...headers });
  response.end();
}

export async function readJson(request, limit = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error("Request body is too large.");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Request body is not valid JSON.");
  }
}

export function createStatic(root) {
  const base = path.resolve(root);
  const etags = new Map();
  // During development an ES module edited on disk must not be served from the
  // browser's module cache, so the whole static surface opts out of caching.
  const development = process.env.NODE_ENV !== "production";

  return async function serve(request, response, pathname) {
    const relative = decodeURIComponent(pathname).replace(/^\/+/, "");
    const target = path.resolve(base, relative);
    if (!target.startsWith(base)) {
      sendText(response, 403, "Forbidden");
      return true;
    }
    let stat;
    try {
      stat = await fs.stat(target);
    } catch {
      return false;
    }
    const file = stat.isDirectory() ? path.join(target, "index.html") : target;
    let info;
    try {
      info = await fs.stat(file);
    } catch {
      return false;
    }
    if (!info.isFile()) return false;

    const extension = path.extname(file).toLowerCase();
    const isHtml = extension === ".html";
    const etag = `W/"${info.size}-${Math.floor(info.mtimeMs)}"`;
    etags.set(file, etag);

    const headers = {
      ...SECURITY_HEADERS,
      "Content-Type": TYPES[extension] ?? "application/octet-stream",
      ETag: etag,
      "Cache-Control": development ? "no-store" : isHtml ? "no-cache" : "public, max-age=300, must-revalidate",
      "Last-Modified": new Date(info.mtimeMs).toUTCString(),
    };

    if (request.headers["if-none-match"] === etag) {
      response.writeHead(304, headers);
      response.end();
      return true;
    }

    response.writeHead(200, { ...headers, "Content-Length": info.size });
    if (request.method === "HEAD") {
      response.end();
      return true;
    }
    createReadStream(file).pipe(response);
    return true;
  };
}
