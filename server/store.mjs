// Durable storage for one sandbox. A single JSON document, written atomically,
// so a host restart never leaves half a router behind.

import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

export function createStore(directory, fileName = "sandbox.json") {
  const dir = path.resolve(directory);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, fileName);
  const temp = `${file}.tmp`;

  function read() {
    if (!existsSync(file)) return null;
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch {
      return null;
    }
  }

  function write(value) {
    writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
    renameSync(temp, file);
    return value;
  }

  return { read, write, path: file };
}
