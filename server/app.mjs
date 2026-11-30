// The sandbox's HTTP surface: a small JSON API and the built UI.

import path from "node:path";
import { fileURLToPath } from "node:url";

import { createAuth, sessionTokenFrom } from "./auth.mjs";
import { createSandbox } from "./engine/sandbox.mjs";
import { deriveAll } from "./engine/derive.mjs";
import { loadEnglishStrings, loadMenu, loadPageInventory, loadProvenance, profileNames } from "./engine/nvram.mjs";
import {
  createStatic,
  readJson,
  redirect,
  SECURITY_HEADERS,
  sendDownload,
  sendJson,
  sendText,
} from "./http.mjs";
import { createStore } from "./store.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(HERE, "..", "public");

export function createApp({ dataDir, version = "0.1.0", profile = "RT-BE88U", boundAt = new Date() }) {
  const sandboxStore = createStore(dataDir, "sandbox.json");
  const authStore = createStore(dataDir, "auth.json");

  let sandbox;
  const auth = createAuth(authStore);
  const serveStatic = createStatic(PUBLIC_DIR);

  function save() {
    sandboxStore.write(sandbox.state);
  }

  function ensureSandbox() {
    if (sandbox) return sandbox;
    const existing = sandboxStore.read();
    sandbox = createSandbox({ state: existing ?? undefined, profile });
    if (!existing) save();
    return sandbox;
  }

  function actorFor(request) {
    const token = sessionTokenFrom(request);
    const session = auth.session(token);
    return session ? { name: session.username } : null;
  }

  async function handleApi(request, response, url) {
    const route = url.pathname.replace(/^\/api/, "");
    const method = request.method ?? "GET";

    if (route === "/auth/state" && method === "GET") {
      return sendJson(response, 200, {
        ...auth.state(),
        signedIn: Boolean(actorFor(request)),
        version,
        profile,
      });
    }

    if (route === "/auth/claim" && method === "POST") {
      const body = await readJson(request);
      const result = auth.claimOwner(body);
      if (!result.ok) return sendJson(response, 400, result);
      const signIn = auth.signIn({ ...body, address: clientAddress(request) });
      if (!signIn.ok) return sendJson(response, 200, result);
      return sendJson(response, 200, { ok: true, username: result.username }, {
        "Set-Cookie": auth.cookie(signIn.token),
      });
    }

    if (route === "/auth/sign-in" && method === "POST") {
      const body = await readJson(request);
      const result = auth.signIn({ ...body, address: clientAddress(request) });
      if (!result.ok) return sendJson(response, 401, result);
      return sendJson(response, 200, { ok: true }, { "Set-Cookie": auth.cookie(result.token) });
    }

    if (route === "/auth/sign-out" && method === "POST") {
      auth.signOut(sessionTokenFrom(request));
      return sendJson(response, 200, { ok: true }, { "Set-Cookie": auth.clearedCookie() });
    }

    if (route === "/health" && method === "GET") {
      return sendJson(response, 200, { ok: true, version, profile, revision: ensureSandbox().state.revision });
    }

    // Everything below needs the owner.
    const actor = actorFor(request);
    if (!actor) return sendJson(response, 401, { error: "Sign in first." });

    const box = ensureSandbox();

    if (route === "/sandbox" && method === "GET") {
      const testPort = url.searchParams.get("port");
      const view = box.view(
        testPort ? { testPort: { port: Number(testPort), proto: url.searchParams.get("proto") ?? "tcp" } } : {},
      );
      return sendJson(response, 200, { ...view, actor: actor.name });
    }

    if (route === "/sandbox/preview" && method === "POST") {
      const body = await readJson(request);
      return sendJson(response, 200, box.preview(body.patch ?? {}));
    }

    if (route === "/sandbox/apply" && method === "POST") {
      const body = await readJson(request);
      const result = box.apply(body.patch ?? {}, { reason: body.reason ?? `Applied by ${actor.name}` });
      if (result.ok) save();
      return sendJson(response, result.ok ? 200 : 400, result);
    }

    if (route === "/sandbox/renew-lease" && method === "POST") {
      const result = box.renewAdminLease();
      save();
      return sendJson(response, 200, result);
    }

    if (route === "/sandbox/undo" && method === "POST") {
      const result = box.undoLast();
      if (result.ok) save();
      return sendJson(response, result.ok ? 200 : 400, result);
    }

    if (route === "/sandbox/reset" && method === "POST") {
      const result = box.factoryReset();
      save();
      return sendJson(response, 200, result);
    }

    if (route === "/sandbox/snapshot" && method === "POST") {
      const body = await readJson(request);
      const snapshot = box.snapshot(body.label ?? "");
      save();
      return sendJson(response, 200, { ok: true, snapshot });
    }

    if (route === "/sandbox/restore" && method === "POST") {
      const body = await readJson(request);
      const result = box.restore(body.id);
      if (result.ok) save();
      return sendJson(response, result.ok ? 200 : 404, result);
    }

    if (route === "/sandbox/profile" && method === "POST") {
      const body = await readJson(request);
      if (!profileNames().includes(body.profile)) {
        return sendJson(response, 400, { ok: false, error: "Unknown profile." });
      }
      const result = box.factoryResetToProfile?.(body.profile);
      if (result?.ok) {
        save();
        return sendJson(response, 200, result);
      }
      return sendJson(response, 400, { ok: false, error: "Profile switching is not available yet." });
    }

    if (route === "/sandbox/scenario" && method === "POST") {
      const body = await readJson(request);
      const result = box.runScenario(body.name);
      if (result.ok) save();
      return sendJson(response, result.ok ? 200 : 400, result);
    }

    if (route === "/scenarios" && method === "GET") {
      const { buildScenarios } = await import("./engine/sandbox.mjs");
      return sendJson(
        response,
        200,
        { scenarios: buildScenarios(box.state.nvram).map(({ patch, ...rest }) => rest) },
      );
    }

    if (route === "/sandbox/test-port" && method === "POST") {
      const body = await readJson(request);
      const { testInbound } = await import("./engine/world.mjs");
      return sendJson(response, 200, testInbound(box.simulation(), { port: Number(body.port), proto: body.proto ?? "tcp" }));
    }

    if (route === "/sandbox/export" && method === "GET") {
      const format = url.searchParams.get("format") ?? "json";
      if (format === "nvram") {
        return sendDownload(response, "sandbox-nvram.txt", "text/plain; charset=utf-8", box.exportNvram());
      }
      if (format === "shell") {
        return sendDownload(response, "sandbox-apply.sh", "text/x-shellscript; charset=utf-8", box.exportShellScript());
      }
      return sendDownload(response, "sandbox-export.json", "application/json; charset=utf-8", box.exportJson());
    }

    if (route === "/sandbox/import" && method === "POST") {
      const body = await readJson(request, 4_000_000);
      const result = box.importJson(body);
      if (result.ok) save();
      return sendJson(response, result.ok ? 200 : 400, result);
    }

    if (route === "/settings" && method === "GET") {
      const query = url.searchParams.get("q") ?? "";
      const prefix = url.searchParams.get("prefix") ?? "";
      const limit = Math.min(Number(url.searchParams.get("limit") ?? 200), 2000);
      const view = box.view();
      const rows = Object.keys(box.state.nvram)
        .filter((key) => (prefix ? key.startsWith(prefix) : true))
        .filter((key) => (query ? key.toLowerCase().includes(query.toLowerCase()) || String(box.state.nvram[key]).toLowerCase().includes(query.toLowerCase()) : true))
        .sort()
        .slice(0, limit)
        .map((key) => ({ key, value: box.state.nvram[key], baseline: box.state.baselineSnapshot?.[key] ?? null }));
      return sendJson(response, 200, {
        total: Object.keys(box.state.nvram).length,
        returned: rows.length,
        rows,
        derived: view.config,
      });
    }

    if (route === "/settings" && method === "PUT") {
      const body = await readJson(request);
      if (!body.key) return sendJson(response, 400, { ok: false, error: "A key is required." });
      const result = box.apply({ [body.key]: body.value }, { reason: body.reason ?? `Set ${body.key}` });
      if (result.ok) save();
      return sendJson(response, result.ok ? 200 : 400, { ...result, derived: result.ok ? deriveAll(box.state.nvram) : undefined });
    }

    if (route === "/settings/bulk" && method === "POST") {
      const body = await readJson(request);
      const result = box.apply(body.patch ?? {}, { reason: body.reason ?? "Bulk edit" });
      if (result.ok) save();
      return sendJson(response, result.ok ? 200 : 400, result);
    }

    if (route === "/source" && method === "GET") {
      return sendJson(response, 200, {
        provenance: loadProvenance(),
        profiles: Object.fromEntries(profileNames().map((name) => [name, name])),
        baseline: box.state.baseline,
        server: { version, profile, startedAt: boundAt.toISOString(), uptimeSeconds: Math.round((Date.now() - boundAt.getTime()) / 1000) },
      });
    }

    if (route === "/pages" && method === "GET") {
      return sendJson(response, 200, loadPageInventory());
    }

    if (route === "/menu" && method === "GET") {
      return sendJson(response, 200, loadMenu());
    }

    if (route === "/strings" && method === "GET") {
      return sendJson(response, 200, { strings: loadEnglishStrings() });
    }

    return sendJson(response, 404, { error: "No such endpoint." });
  }

  return async function handle(request, response) {
    const url = new URL(request.url ?? "/", "http://sandbox.local");
    try {
      if (url.pathname === "/health") return sendJson(response, 200, { ok: true, version });

      if (url.pathname.startsWith("/api/")) {
        return await handleApi(request, response, url);
      }

      if (url.pathname === "/" && !auth.state().hasOwner) {
        return redirect(response, "/setup");
      }

      const pages = {
        "/setup": "/setup.html",
        "/login": "/login.html",
        "/setup/": "/setup.html",
        "/login/": "/login.html",
      };
      if (pages[url.pathname]) {
        const served = await serveStatic(request, response, pages[url.pathname]);
        if (served) return;
      }

      const served = await serveStatic(request, response, url.pathname);
      if (served) return;

      // Unknown page: send the app shell so client routes can resolve, but only
      // for navigation requests, not for missing assets.
      if (!path.extname(url.pathname)) {
        const shell = await serveStatic(request, response, "/index.html");
        if (shell) return;
      }
      return sendText(response, 404, "Not found");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unexpected error";
      if (String(message).includes("not valid JSON") || String(message).includes("too large")) {
        return sendJson(response, 400, { error: message });
      }
      console.error(error);
      return sendJson(response, 500, { error: "The sandbox hit an error.", detail: message });
    }
  };
}

function clientAddress(request) {
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded) return forwarded.split(",")[0].trim();
  return request.socket?.remoteAddress ?? "local";
}

export { SECURITY_HEADERS };

