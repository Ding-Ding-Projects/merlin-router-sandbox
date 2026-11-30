// One owner account, created by the first person who finishes setup, plus
// signed cookie sessions. Passwords are stored as scrypt hashes.
//
// This is the same shape the rest of the family uses: no anonymous control of a
// router-shaped surface, and no second owner.

import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SESSION_COOKIE = "mrs_session";
const sessionLifetime = 1000 * 60 * 60 * 12;

function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  const digest = scryptSync(password, salt, 64).toString("hex");
  return { salt, digest };
}

function verifyPassword(password, record) {
  const candidate = scryptSync(password, record.salt, 64);
  const expected = Buffer.from(record.digest, "hex");
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

export function createAuth(store) {
  function read() {
    return (
      store.read() ?? {
        owner: null,
        sessions: {},
        attempts: {},
      }
    );
  }

  function write(value) {
    return store.write(value);
  }

  function state() {
    const data = read();
    return { hasOwner: Boolean(data.owner) };
  }

  function claimOwner({ username, password }) {
    const data = read();
    if (data.owner) return { ok: false, error: "This sandbox already has an owner." };
    const name = String(username ?? "").trim();
    if (name.length < 3 || name.length > 32) {
      return { ok: false, error: "Use a name of 3 to 32 characters." };
    }
    if (String(password ?? "").length < 12) {
      return { ok: false, error: "Use a password of at least 12 characters." };
    }
    const record = hashPassword(String(password));
    data.owner = { username: name, salt: record.salt, digest: record.digest, createdAt: new Date().toISOString() };
    write(data);
    return { ok: true, username: name };
  }

  function signIn({ username, password, address }) {
    const data = read();
    const now = Date.now();
    data.attempts ??= {};
    const attempt = data.attempts[address ?? "local"] ?? { count: 0, at: 0 };
    if (attempt.count >= 8 && now - attempt.at < 15 * 60 * 1000) {
      return { ok: false, error: "Too many attempts. Wait fifteen minutes." };
    }
    if (!data.owner || data.owner.username !== String(username ?? "").trim() || !verifyPassword(String(password ?? ""), data.owner)) {
      attempt.count += 1;
      attempt.at = now;
      data.attempts[address ?? "local"] = attempt;
      write(data);
      return { ok: false, error: "That name and password do not match." };
    }
    data.attempts[address ?? "local"] = { count: 0, at: now };
    const token = randomBytes(32).toString("hex");
    data.sessions[token] = { username: data.owner.username, createdAt: now, expiresAt: now + sessionLifetime };
    // Drop expired sessions on each successful sign-in.
    for (const [key, value] of Object.entries(data.sessions)) {
      if (value.expiresAt < now) delete data.sessions[key];
    }
    write(data);
    return { ok: true, token };
  }

  function signOut(token) {
    const data = read();
    if (token && data.sessions[token]) {
      delete data.sessions[token];
      write(data);
    }
  }

  function session(token) {
    if (!token) return null;
    const data = read();
    const found = data.sessions[token];
    if (!found) return null;
    if (found.expiresAt < Date.now()) {
      delete data.sessions[token];
      write(data);
      return null;
    }
    return { username: found.username };
  }

  function cookie(token) {
    return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(sessionLifetime / 1000)}`;
  }

  function clearedCookie() {
    return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  }

  return { state, claimOwner, signIn, signOut, session, cookie, clearedCookie, SESSION_COOKIE };
}

export function sessionTokenFrom(request) {
  const header = request.headers.cookie ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return rest.join("=");
  }
  return null;
}

export function csrfToken(secret, session, timestamp) {
  return createHmac("sha256", secret).update(`${session}:${timestamp}`).digest("hex").slice(0, 32);
}
