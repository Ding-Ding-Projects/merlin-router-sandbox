#!/usr/bin/env node
// Boots the sandbox.

import { createServer } from "node:http";
import path from "node:path";

import { createApp } from "./app.mjs";
import { profileNames, PROFILES } from "./engine/nvram.mjs";

const port = Number(process.env.PORT ?? 8791);
const bind = process.env.BIND_ADDRESS ?? "0.0.0.0";
const dataDir = path.resolve(process.env.DATA_DIR ?? "data");
const version = process.env.APP_VERSION ?? "0.1.0";
const requestedProfile = process.env.SANDBOX_PROFILE ?? "RT-BE88U";

const profile = profileNames().includes(requestedProfile) ? requestedProfile : "RT-BE88U";

const handler = createApp({ dataDir, version, profile });
const server = createServer(handler);

server.listen(port, bind, () => {
  const label = PROFILES[profile]?.label ?? profile;
  console.log(`Merlin Router Sandbox ${version}`);
  console.log(`Listening on http://${bind}:${port} (${label})`);
  console.log(`Data directory: ${dataDir}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
