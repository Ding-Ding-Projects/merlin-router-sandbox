#!/usr/bin/env node
// One command to configure the container-hosted sandbox.
//
//   node deploy/setup.mjs            interactive
//   node deploy/setup.mjs --yes      accept the defaults, no questions
//
// It writes .env beside compose.yaml, keeps any value it already finds, and
// prints the address to open when it is done.

import { createInterface } from "node:readline";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { createConnection } from "node:net";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const ENV_PATH = path.join(ROOT, ".env");
const args = process.argv.slice(2);
const autoYes = args.includes("--yes") || args.includes("-y");

const DEFAULTS = {
  SANDBOX_PORT: "8791",
  SANDBOX_CONTAINER: "merlin-router-sandbox",
  SANDBOX_VOLUME: "merlin-router-sandbox-data",
  SANDBOX_PROFILE: "RT-BE88U",
  SANDBOX_TAG: "latest",
};

const PROFILES = {
  "RT-BE88U": "ASUS RT-BE88U, Wi-Fi 7, the default",
  "RT-AX88U": "ASUS RT-AX88U, Wi-Fi 6",
  "GT-AX11000": "ASUS GT-AX11000, Wi-Fi 6 tri-band",
};

function readEnv() {
  if (!existsSync(ENV_PATH)) return {};
  const out = {};
  for (const line of readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) out[match[1]] = match[2];
  }
  return out;
}

function writeEnv(values) {
  const lines = [
    "# Written by deploy/setup.mjs. Safe to edit.",
    ...Object.entries(values).map(([key, value]) => `${key}=${value}`),
    "",
  ];
  const temp = `${ENV_PATH}.tmp`;
  writeFileSync(temp, lines.join("\n"), "utf8");
  renameSync(temp, ENV_PATH);
}

function lanAddress() {
  const candidates = [];
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family !== "IPv4" || address.internal) continue;
      if (/^169\.254\./.test(address.address)) continue;
      candidates.push({ name, address: address.address });
    }
  }
  const preferred = candidates.find((entry) => /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(entry.address));
  return preferred ?? candidates[0] ?? null;
}

function portFree(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port: Number(port) });
    socket.setTimeout(600);
    socket.on("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("error", () => resolve(true));
  });
}

async function nextFreePort(start) {
  for (let port = start; port < start + 40; port += 1) {
    if (await portFree(port)) return port;
  }
  return start;
}

const ESC = "\u001b[";
const clear = () => process.stdout.write(`${ESC}2J${ESC}H`);
const bold = (text) => `${ESC[1m${text}${ESC[0m`;
const dim = (text) => `${ESC[2m${text}${ESC[0m}`);
const cyan = (text) => `${ESC[36m${text}${ESC[0m}`);
const green = (text) => `${ESC[32m${text}${ESC[0m}`;
const red = (text) => `${ESC[31m${text}${ESC[0m}`;

function isInteractive() {
  return process.stdin.isTTY && process.stdout.isTTY && !autoYes;
}

async function askTui(values) {
  const steps = [
    {
      key: "SANDBOX_PORT",
      title: "Port on this computer",
      help: "The sandbox answers here. Default 8791.",
      validate: async (value) => {
        if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) return "Enter a port between 1 and 65535.";
        if (!(await portFree(value))) return `Port ${value} is already in use.`;
        return null;
      },
    },
    {
      key: "SANDBOX_CONTAINER",
      title: "Container name",
      help: "Used by docker compose. Existing containers are never replaced silently.",
      validate: (value) => (/^[a-z0-9][a-z0-9_.-]{1,62}$/.test(value) ? null : "Use lowercase letters, digits, dot or dash."),
    },
    {
      key: "SANDBOX_VOLUME",
      title: "Volume name",
      help: "Holds the sandbox state. Changing it starts from an empty router.",
      validate: (value) => (/^[a-z0-9][a-z0-9_.-]{1,62}$/.test(value) ? null : "Use lowercase letters, digits, dot or dash."),
    },
    {
      key: "SANDBOX_PROFILE",
      title: "Router model",
      help: Object.entries(PROFILES).map(([id, text]) => `${id}: ${text}`).join("\n      "),
      validate: (value) => (PROFILES[value] ? null : `Choose one of: ${Object.keys(PROFILES).join(", ")}`),
    },
    {
      key: "SANDBOX_TAG",
      title: "Image tag",
      help: "Use latest, or a specific release such as 0.1.0.",
      validate: (value) => (/^[A-Za-z0-9._-]{1,64}$/.test(value) ? null : "Use letters, digits, dot, dash or underscore."),
    },
  ];

  let index = 0;
  let error = null;

  return new Promise((resolve) => {
    const render = () => {
      clear();
      process.stdout.write(`${bold("Merlin Router Sandbox setup")}\n`);
      process.stdout.write(`${dim("It writes .env beside compose.yaml. Nothing else is changed.")}\n\n`);
      steps.forEach((step, position) => {
        const marker = position === index ? cyan(">") : position < index ? green("✓") : " ";
        const value = values[step.key];
        const label = position === index ? bold(step.title) : step.title;
        process.stdout.write(`${marker} ${label}${value ? dim(`  [${value}]`) : ""}\n`);
      });
      const step = steps[index];
      process.stdout.write(`\n${bold(step.title)}\n${dim(step.help)}\n`);
      if (error) process.stdout.write(`${red(error)}\n`);
      process.stdout.write(`\nValue (Enter keeps ${step.defaultValue ?? values[step.key]}): `);
    };

    const save = () => {
      clear();
      process.stdout.write(`${bold("Review")}\n\n`);
      for (const [key, value] of Object.entries(values)) process.stdout.write(`  ${key} = ${value}\n`);
      const address = lanAddress();
      process.stdout.write(`\n  Reachable at ${cyan(`http://${address?.address ?? "127.0.0.1"}:${values.SANDBOX_PORT}/`)}\n`);
      writeEnv(values);
      process.stdout.write(`${green("\n.env written.")} Start it with: docker compose up -d\n`);
      process.stdout.write(`Or run host.bat --detached.\n`);
      process.stdin.setRawMode?.(false);
      process.stdin.pause();
      resolve(values);
    };

    const onLine = async (line) => {
      const step = steps[index];
      const value = line.trim() || values[step.key] || step.defaultValue;
      const problem = await step.validate(value);
      if (problem) {
        error = problem;
        render();
        return;
      }
      error = null;
      values[step.key] = value;
      index += 1;
      if (index >= steps.length) return save();
      render();
    };

    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.on("line", (line) => {
      onLine(line).catch((error_) => {
        process.stdout.write(`${red(String(error_))}\n`);
      });
    });
    render();
  });
}

async function askPlain(values) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (question, fallback) =>
    new Promise((resolve) => rl.question(`${question} (${fallback}): `, (answer) => resolve(answer.trim() || fallback)));

  values.SANDBOX_PORT = await ask("Port", values.SANDBOX_PORT);
  values.SANDBOX_CONTAINER = await ask("Container name", values.SANDBOX_CONTAINER);
  values.SANDBOX_VOLUME = await ask("Volume name", values.SANDBOX_VOLUME);
  values.SANDBOX_PROFILE = await ask(`Router model (${Object.keys(PROFILES).join("/")})`, values.SANDBOX_PROFILE);
  values.SANDBOX_TAG = await ask("Image tag", values.SANDBOX_TAG);
  rl.close();
  writeEnv(values);
  return values;
}

async function main() {
  const existing = readEnv();
  const values = { ...DEFAULTS, ...existing };
  if (!Object.keys(existing).length) {
    values.SANDBOX_PORT = String(await nextFreePort(Number(DEFAULTS.SANDBOX_PORT)));
  }

  if (!isInteractive()) {
    writeEnv(values);
    const address = lanAddress();
    console.log(`Wrote ${ENV_PATH}`);
    console.log(`Reachable at http://${address?.address ?? "127.0.0.1"}:${values.SANDBOX_PORT}/ after docker compose up -d`);
    return;
  }

  if (process.stdin.isTTY && process.stdin.setRawMode) process.stdin.setRawMode(false);
  await askTui(values);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
