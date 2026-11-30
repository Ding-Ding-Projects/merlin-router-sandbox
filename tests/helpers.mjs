// Shared helpers for the engine tests.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { createSandbox } from "../server/engine/sandbox.mjs";

export function makeSandbox(overrides = {}) {
  return createSandbox({ seed: "test-seed-fixed", profile: "RT-BE88U", ...overrides });
}

export function tempDir(prefix = "mrs-test-") {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export function applyOrThrow(box, patch) {
  const result = box.apply(patch, { reason: "test" });
  if (!result.ok) {
    throw new Error(`apply refused: ${JSON.stringify(result.errors)}`);
  }
  return result;
}
