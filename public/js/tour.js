// A short first-run tour of the three things that make this sandbox different.
// It is skippable, keyboard driven, remembered per browser, and never blocks work.

import { h, mount } from "./core.js";
import { getPrefs, setPref } from "./prefs.js";

const STEPS = [
  {
    target: ".stage",
    title: "This is the router, live",
    body: "The core is the router. Every device sits on a ring around it, and a dashed link carries its traffic. Select a device to see the lease, the signal and what it has moved.",
  },
  {
    target: ".nav-item[aria-label='Break it lab'], .nav-item[aria-label='Break it lab']",
    title: "Break it on purpose",
    body: "The lab applies a documented failure in one click: a lockout, a guest network that leaks, a DMZ pointing at a laptop. Undo it from the banner or from History.",
  },
  {
    target: ".tabs",
    title: "Nothing is hidden behind a wizard",
    body: "Every page is a tab. Open the catalogue with Ctrl Shift B to find a destination, close what you do not need, and reselect a tab to return to it.",
  },
];

export function tourSeen() {
  return Boolean(getPrefs().tourSeen);
}

export function startTour() {
  const seen = getPrefs().tourSeen;
  if (seen && getPrefs().tourSkip) return;

  let index = 0;
  const card = h("div", { class: "tour", role: "dialog", "aria-modal": "false", "aria-live": "polite" });
  document.body.append(card);

  function finish() {
    document.querySelectorAll(".tour__target").forEach((el) => el.classList.remove("tour__target"));
    card.remove();
    setPref({ tourSeen: true });
    document.removeEventListener("keydown", onKey);
  }

  function render() {
    const step = STEPS[index];
    const target = document.querySelector(step.target);
    document.querySelectorAll(".tour__target").forEach((el) => el.classList.remove("tour__target"));
    if (target) {
      target.classList.add("tour__target");
      target.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    mount(
      card,
      h("p", { class: "eyebrow" }, `Step ${index + 1} of ${STEPS.length}`),
      h("h2", {}, step.title),
      h("p", { class: "muted" }, step.body),
      h(
        "div",
        { class: "row" },
        h(
          "button",
          {
            class: "btn btn--ghost btn--sm",
            type: "button",
            onclick: () => {
              setPref({ tourSeen: true, tourSkip: true });
              finish();
            },
          },
          "Skip",
        ),
        h("span", { class: "spacer" }),
        index > 0
          ? h(
              "button",
              {
                class: "btn btn--sm",
                type: "button",
                onclick: () => {
                  index -= 1;
                  render();
                },
              },
              "Back",
            )
          : null,
        h(
          "button",
          {
            class: "btn btn--primary btn--sm",
            type: "button",
            onclick: () => {
              index += 1;
              if (index >= STEPS.length) finish();
              else render();
            },
          },
          index === STEPS.length - 1 ? "Done" : "Next",
        ),
      ),
    );
    card.querySelector(".btn--primary")?.focus();
  }

  function onKey(event) {
    if (event.key === "Escape") finish();
    if (event.key === "ArrowRight") {
      index = Math.min(STEPS.length - 1, index + 1);
      render();
    }
    if (event.key === "ArrowLeft") {
      index = Math.max(0, index - 1);
      render();
    }
  }

  document.addEventListener("keydown", onKey);
  render();
}
