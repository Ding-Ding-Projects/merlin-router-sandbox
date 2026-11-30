import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import { createApp } from "../server/app.mjs";
import { tempDir } from "./helpers.mjs";

async function start() {
  const { dir, cleanup } = tempDir("mrs-api-");
  const handler = createApp({ dataDir: dir, version: "test", profile: "RT-BE88U" });
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  let cookie = "";
  async function call(path, options = {}) {
    const response = await fetch(`${base}${path}`, {
      ...options,
      redirect: options.redirect ?? "follow",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(options.headers ?? {}),
      },
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    const type = response.headers.get("content-type") ?? "";
    const body = type.includes("application/json") ? await response.json() : await response.text();
    return { status: response.status, body, headers: response.headers };
  }
  async function stop() {
    await new Promise((resolve) => server.close(resolve));
    cleanup();
  }
  return { call, stop };
}

test("health answers before anyone signs in", async () => {
  const app = await start();
  try {
    const result = await app.call("/health");
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
  } finally {
    await app.stop();
  }
});

test("the API refuses every protected route without a session", async () => {
  const app = await start();
  try {
    for (const route of ["/api/sandbox", "/api/settings", "/api/source", "/api/pages"]) {
      const result = await app.call(route);
      assert.equal(result.status, 401, `${route} should be closed`);
    }
    const apply = await app.call("/api/sandbox/apply", { method: "POST", body: JSON.stringify({ patch: {} }) });
    assert.equal(apply.status, 401);
  } finally {
    await app.stop();
  }
});

test("the first account becomes the owner and cannot be taken twice", async () => {
  const app = await start();
  try {
    const state = await app.call("/api/auth/state");
    assert.equal(state.body.hasOwner, false);

    const claim = await app.call("/api/auth/claim", {
      method: "POST",
      body: JSON.stringify({ username: "owner", password: "correct horse battery staple" }),
    });
    assert.equal(claim.status, 200);
    assert.equal(claim.body.ok, true);

    const second = await app.call("/api/auth/claim", {
      method: "POST",
      body: JSON.stringify({ username: "someone", password: "another long password" }),
    });
    assert.equal(second.status, 400);
    assert.match(second.body.error, /already has an owner/);
  } finally {
    await app.stop();
  }
});

test("a short password is refused at setup", async () => {
  const app = await start();
  try {
    const claim = await app.call("/api/auth/claim", {
      method: "POST",
      body: JSON.stringify({ username: "owner", password: "short" }),
    });
    assert.equal(claim.status, 400);
    assert.match(claim.body.error, /at least 12/);
  } finally {
    await app.stop();
  }
});

test("a signed-in owner can read, preview and apply", async () => {
  const app = await start();
  try {
    await app.call("/api/auth/claim", {
      method: "POST",
      body: JSON.stringify({ username: "owner", password: "correct horse battery staple" }),
    });

    const view = await app.call("/api/sandbox");
    assert.equal(view.status, 200);
    assert.equal(view.body.config.lan.ip, "192.168.50.1");

    const blocked = await app.call("/api/sandbox/preview", {
      method: "POST",
      body: JSON.stringify({ patch: { lan_ipaddr: "nonsense" } }),
    });
    assert.equal(blocked.body.ok, false);

    const applied = await app.call("/api/sandbox/apply", {
      method: "POST",
      body: JSON.stringify({ patch: { wl1_ssid: "API Name" } }),
    });
    assert.equal(applied.status, 200);
    assert.equal(applied.body.ok, true);

    const after = await app.call("/api/sandbox");
    assert.equal(after.body.nvram.wl1_ssid, "API Name");
    assert.ok(after.body.revision > 1);
  } finally {
    await app.stop();
  }
});

test("sign out closes the session", async () => {
  const app = await start();
  try {
    await app.call("/api/auth/claim", {
      method: "POST",
      body: JSON.stringify({ username: "owner", password: "correct horse battery staple" }),
    });
    const before = await app.call("/api/sandbox");
    assert.equal(before.status, 200);

    await app.call("/api/auth/sign-out", { method: "POST" });
    const after = await app.call("/api/sandbox");
    assert.equal(after.status, 401);
  } finally {
    await app.stop();
  }
});

test("a wrong password is refused and does not create a session", async () => {
  const app = await start();
  try {
    await app.call("/api/auth/claim", {
      method: "POST",
      body: JSON.stringify({ username: "owner", password: "correct horse battery staple" }),
    });
    await app.call("/api/auth/sign-out", { method: "POST" });
    const bad = await app.call("/api/auth/sign-in", {
      method: "POST",
      body: JSON.stringify({ username: "owner", password: "wrong password here" }),
    });
    assert.equal(bad.status, 401);
    const view = await app.call("/api/sandbox");
    assert.equal(view.status, 401);
  } finally {
    await app.stop();
  }
});

test("responses carry the security headers the app relies on", async () => {
  const app = await start();
  try {
    const result = await app.call("/health");
    assert.equal(result.headers.get("x-content-type-options"), "nosniff");
    assert.equal(result.headers.get("x-frame-options"), "DENY");
    assert.match(result.headers.get("content-security-policy") ?? "", /default-src 'self'/);
  } finally {
    await app.stop();
  }
});

test("an unknown API route is a clean 404", async () => {
  const app = await start();
  try {
    await app.call("/api/auth/claim", {
      method: "POST",
      body: JSON.stringify({ username: "owner", password: "correct horse battery staple" }),
    });
    const result = await app.call("/api/nope");
    assert.equal(result.status, 404);
    assert.equal(result.body.error, "No such endpoint.");
  } finally {
    await app.stop();
  }
});

test("the setup page is served before the app becomes usable", async () => {
  const app = await start();
  try {
    const root = await app.call("/", { redirect: "manual" });
    assert.equal(root.status, 302);
    assert.match(root.headers.get("location") ?? "", /setup/);
    const setup = await app.call("/setup");
    assert.equal(setup.status, 200);
    assert.match(setup.body, /Build a router you can break/);
  } finally {
    await app.stop();
  }
});
