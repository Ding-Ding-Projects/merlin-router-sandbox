import { h } from "../core.js";
import { t } from "../i18n.js";
import { field, panel, toggle } from "./form.js";

const SECURITY_OPTIONS = [
  { value: "0", label: "Open" },
  { value: "2", label: "WPA2-Personal" },
  { value: "3", label: "WPA/WPA2-Personal" },
  { value: "5", label: "WPA3-Personal" },
  { value: "6", label: "WPA2/WPA3-Personal" },
  { value: "4", label: "WPA2-Enterprise" },
];

export default {
  id: "wireless",
  label: "wireless",
  icon: "))",
  description: "Radios, names and guest networks",
  render(ctx) {
    const { state, editor } = ctx;
    const { radios } = state.config;
    const nvram = state.nvram;
    const patch = (key) => (value) => editor.set(key, value);

    const cards = radios.map((radio) => {
      const channelOptions = [
        { value: "0", label: t("wireless.autoChannel") },
        ...radio.supportedChannels.map((channel) => ({ value: String(channel), label: String(channel) })),
      ];
      const widthOptions = radio.supportedWidths.map((width) => ({ value: String(width), label: `${width} MHz` }));
      return panel(
        `${radio.band} · ${radio.short}`,
        `${radio.maxThroughput.toLocaleString()} Mbps class · ${radio.band === "2.4 GHz" ? "longer reach" : "more speed"}`,
        toggle({
          key: `${radio.unit}_radio`,
          label: t("wireless.enabled"),
          value: nvram[`${radio.unit}_radio`] ?? "1",
          onChange: patch(`${radio.unit}_radio`),
        }),
        field({
          key: `${radio.unit}_ssid`,
          label: t("wireless.ssid"),
          value: nvram[`${radio.unit}_ssid`] ?? radio.ssid,
          onChange: patch(`${radio.unit}_ssid`),
        }),
        field({
          key: `${radio.unit}_wpa_psk`,
          label: t("wireless.password"),
          value: nvram[`${radio.unit}_wpa_psk`] ?? "",
          type: "password",
          onChange: patch(`${radio.unit}_wpa_psk`),
          help: "8 to 64 characters. Empty keeps the network open.",
        }),
        h(
          "div",
          { class: "field-row" },
          field({
            key: `${radio.unit}_auth_mode_x`,
            label: t("wireless.security"),
            value: nvram[`${radio.unit}_auth_mode_x`] ?? "2",
            options: SECURITY_OPTIONS,
            onChange: patch(`${radio.unit}_auth_mode_x`),
          }),
          field({
            key: `${radio.unit}_channel`,
            label: t("wireless.channel"),
            value: nvram[`${radio.unit}_channel`] ?? "0",
            options: channelOptions,
            onChange: patch(`${radio.unit}_channel`),
          }),
          field({
            key: `${radio.unit}_bw`,
            label: t("wireless.width"),
            value: nvram[`${radio.unit}_bw`] ?? "0",
            options: widthOptions,
            onChange: patch(`${radio.unit}_bw`),
          }),
        ),
        toggle({
          key: `${radio.unit}_closed`,
          label: t("wireless.hidden"),
          value: nvram[`${radio.unit}_closed`] ?? "0",
          help: "Hidden networks still broadcast to anyone listening; they are not a security measure.",
          onChange: patch(`${radio.unit}_closed`),
        }),
        radio.warnings.length
          ? h(
              "div",
              { class: "diag-list" },
              ...radio.warnings.map((warning) =>
                h("div", { class: "diag diag--warning" }, h("span", {}, "!"), h("span", {}, warning)),
              ),
            )
          : null,
        guestSection(radio, editor, nvram),
      );
    });

    return h(
      "div",
      { class: "stack", style: { gap: "18px" } },
      h(
        "div",
        { class: "view-head" },
        h(
          "div",
          { class: "view-head__text" },
          h("h1", {}, t("wireless.title")),
          h("p", {}, t("wireless.subtitle")),
        ),
      ),
      ...cards,
    );
  },
};

function guestSection(radio, editor, nvram) {
  const existing = radio.guests;
  const nextIndex = [1, 2, 3].find((index) => nvram[`${radio.unit}.${index}_ssid`] === undefined);

  return h(
    "details",
    { class: "guest" },
    h("summary", {}, `${t("wireless.guests")} (${existing.length})`),
    h(
      "div",
      { class: "stack" },
      ...existing.map((guest) => {
        const prefix = `${radio.unit}.${guest.index}`;
        return h(
          "div",
          { class: "panel", style: { padding: "12px" } },
          toggle({
            key: `${prefix}_bss_enabled`,
            label: `Guest ${guest.index}`,
            value: nvram[`${prefix}_bss_enabled`] ?? "1",
            onChange: (value) => editor.set(`${prefix}_bss_enabled`, value),
          }),
          field({
            key: `${prefix}_ssid`,
            label: t("wireless.ssid"),
            value: nvram[`${prefix}_ssid`] ?? guest.ssid,
            onChange: (value) => editor.set(`${prefix}_ssid`, value),
          }),
          field({
            key: `${prefix}_wpa_psk`,
            label: t("wireless.password"),
            value: nvram[`${prefix}_wpa_psk`] ?? "",
            onChange: (value) => editor.set(`${prefix}_wpa_psk`, value),
          }),
          toggle({
            key: `${prefix}_ap_isolate`,
            label: t("wireless.isolated"),
            value: nvram[`${prefix}_ap_isolate`] ?? "0",
            onChange: (value) => editor.set(`${prefix}_ap_isolate`, value),
          }),
        );
      }),
      nextIndex
        ? h(
            "button",
            {
              class: "btn btn--sm",
              type: "button",
              onclick: () => {
                const prefix = `${radio.unit}.${nextIndex}`;
                editor.set(`${prefix}_bss_enabled`, "1");
                editor.set(`${prefix}_ssid`, `${radio.ssid} Guest`);
                editor.set(`${prefix}_auth_mode_x`, "2");
                editor.set(`${prefix}_ap_isolate`, "0");
              },
            },
            `${t("action.add")} guest ${nextIndex}`,
          )
        : h("p", { class: "faint" }, "All three guest slots on this radio are used."),
    ),
  );
}
