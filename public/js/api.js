// One place for every request, so a stale session is a single redirect.

let onUnauthorized = () => {
  location.href = "/login";
};

export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers ?? {}),
    },
    ...options,
  });
  if (response.status === 401) {
    onUnauthorized();
    throw new Error("unauthorized");
  }
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) {
    const text = await response.text();
    throw new Error(text || `Request failed (${response.status})`);
  }
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error || body.message || "Request failed");
    error.body = body;
    throw error;
  }
  return body;
}

export const api = {
  authState: () => request("/api/auth/state"),
  claim: (payload) => request("/api/auth/claim", { method: "POST", body: JSON.stringify(payload) }),
  signIn: (payload) => request("/api/auth/sign-in", { method: "POST", body: JSON.stringify(payload) }),
  signOut: () => request("/api/auth/sign-out", { method: "POST" }),
  state: (params = "") => request(`/api/sandbox${params}`),
  preview: (patch) => request("/api/sandbox/preview", { method: "POST", body: JSON.stringify({ patch }) }),
  apply: (patch, reason) =>
    request("/api/sandbox/apply", { method: "POST", body: JSON.stringify({ patch, reason }) }),
  undo: () => request("/api/sandbox/undo", { method: "POST" }),
  reset: () => request("/api/sandbox/reset", { method: "POST" }),
  snapshot: (label) => request("/api/sandbox/snapshot", { method: "POST", body: JSON.stringify({ label }) }),
  restore: (id) => request("/api/sandbox/restore", { method: "POST", body: JSON.stringify({ id }) }),
  renewLease: () => request("/api/sandbox/renew-lease", { method: "POST" }),
  setProfile: (profile) => request("/api/sandbox/profile", { method: "POST", body: JSON.stringify({ profile }) }),
  scenario: (name) => request("/api/sandbox/scenario", { method: "POST", body: JSON.stringify({ name }) }),
  scenarios: () => request("/api/scenarios"),
  testPort: (port, proto = "tcp") =>
    request("/api/sandbox/test-port", { method: "POST", body: JSON.stringify({ port, proto }) }),
  settings: (query = "") => request(`/api/settings${query}`),
  setSetting: (key, value) =>
    request("/api/settings", { method: "PUT", body: JSON.stringify({ key, value }) }),
  bulk: (patch, reason) => request("/api/settings/bulk", { method: "POST", body: JSON.stringify({ patch, reason }) }),
  source: () => request("/api/source"),
  pages: () => request("/api/pages"),
  menu: () => request("/api/menu"),
  importJson: (payload) => request("/api/sandbox/import", { method: "POST", body: JSON.stringify(payload) }),
};

export function downloadUrl(format) {
  return `/api/sandbox/export?format=${encodeURIComponent(format)}`;
}
