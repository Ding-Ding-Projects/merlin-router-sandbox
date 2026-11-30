// Small DOM helpers. No framework, no build step.

const SVG_NS = "http://www.w3.org/2000/svg";

export function h(tag, props = {}, ...children) {
  // An SVG element built with createElement() is an unknown HTML element that
  // serialises like SVG and renders nothing, so the namespace has to be explicit.
  const namespace = props.ns === "svg" ? SVG_NS : null;
  const element = namespace ? document.createElementNS(namespace, tag) : document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (key === "ns") continue;
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") {
      if (namespace) element.setAttribute("class", value);
      else element.className = value;
    }
    else if (key === "html") element.innerHTML = value;
    else if (key === "dataset") Object.assign(element.dataset, value);
    else if (key === "style" && typeof value === "object") Object.assign(element.style, value);
    else if (key.startsWith("on") && typeof value === "function") {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === "value") element.value = value;
    else if (value === true) element.setAttribute(key, "");
    else element.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return element;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function mount(node, ...children) {
  clear(node).append(...children.flat().filter(Boolean));
  return node;
}

export function toast(message, { tone = "info", timeout = 4200 } = {}) {
  const host = document.getElementById("toasts");
  if (!host) return;
  const node = h(
    "div",
    { class: `toast toast--${tone}`, role: "status" },
    h("span", {}, tone === "ok" ? "✓" : tone === "bad" ? "!" : "•"),
    h("span", {}, message),
  );
  host.append(node);
  const remove = () => node.remove();
  setTimeout(remove, timeout);
  node.addEventListener("click", remove);
}

export function announce(message) {
  const region = document.getElementById("live-region");
  if (region) region.textContent = message;
}

export function formatBytes(value) {
  const bytes = Number(value) * 1024 * 1024;
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[unit]}`;
}

export function formatDuration(seconds) {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total <= 0) return "0 s";
  if (total < 60) return `${Math.round(total)} s`;
  if (total < 3600) return `${Math.round(total / 60)} min`;
  if (total < 86400) return `${(total / 3600).toFixed(1)} h`;
  return `${(total / 86400).toFixed(1)} d`;
}

export function formatTime(iso, locale = "en") {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale === "zh-HK" ? "zh-HK" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function relative(iso) {
  if (!iso) return "—";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "—";
  const seconds = Math.round((then - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 60) return rtf.format(seconds, "second");
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), "hour");
  return rtf.format(Math.round(seconds / 86400), "day");
}

export function debounce(fn, wait = 200) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function openDialog({ title, body, actions = [] }) {
  const previous = document.activeElement;
  const dialog = h("dialog", { "aria-label": title });
  const foot = h("div", { class: "dialog__foot" });
  for (const action of actions) {
    foot.append(
      h(
        "button",
        {
          class: `btn ${action.variant ? `btn--${action.variant}` : ""}`,
          type: "button",
          onclick: async () => {
            const result = await action.onClick?.();
            if (result !== false) dialog.close();
          },
        },
        action.label,
      ),
    );
  }
  dialog.append(
    h("div", { class: "dialog__head" }, h("h2", {}, title)),
    h("div", { class: "dialog__body" }, body),
    foot,
  );
  document.body.append(dialog);
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (previous && typeof previous.focus === "function") previous.focus();
  });
  dialog.showModal();
  return dialog;
}
