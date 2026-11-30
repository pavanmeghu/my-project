// The round table: 20 seats on a circle around a table whose centre shows what is happening.
// Seat positions come from two CSS variables (--cx, --cy); the stylesheet decides the radius, so the ring can grow on phones.

import { h } from "./dom.js";

const STATE_TEXT = {
  idle: "waiting",
  thinking: "speaking now",
  spoke: "has spoken",
  voted: "has cast a ballot",
  approve: "voted approve",
  conditional: "voted approve with conditions",
  reject: "voted reject",
  abstain: "abstained",
  error: "could not answer",
};

// Name labels sit outside the ring: above or below near the top and bottom, beside the seat on the left and right.
const sideOf = (cx, cy) => (Math.abs(cx) > 0.55 ? (cx > 0 ? "right" : "left") : cy < 0 ? "top" : "bottom");

export function createTable(root, members, { onSeatClick, roster }) {
  root.replaceChildren();
  roster?.replaceChildren();

  const kicker = h("p", { class: "center-kicker" });
  const title = h("p", { class: "center-title" });
  const sub = h("p", { class: "center-sub" });
  const fill = h("span", { class: "center-bar-fill" });
  const bar = h("div", { class: "center-bar", hidden: true }, fill);
  const center = h("div", { class: "table-center", "aria-live": "polite" }, kicker, title, sub, bar);
  root.append(h("div", { class: "table" }, center));

  const seats = new Map();
  members.forEach((member, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / members.length;
    const cx = Math.cos(angle);
    const cy = Math.sin(angle);
    const seat = h(
      "button",
      {
        type: "button",
        class: "seat",
        title: member.role,
        "aria-label": `${member.role}: ${STATE_TEXT.idle}`,
        dataset: { id: member.id, state: "idle", side: sideOf(cx, cy) },
        onclick: () => onSeatClick(member.id),
      },
      h("span", { class: "avatar", "aria-hidden": "true" }, member.emoji),
      h("span", { class: "seat-name", "aria-hidden": "true" }, member.short),
    );
    seat.style.setProperty("--cx", cx.toFixed(4));
    seat.style.setProperty("--cy", cy.toFixed(4));
    root.append(seat);

    // On phones the names do not fit around the table, so the same seats are also listed below it.
    const chip = roster
      ? h(
          "button",
          { type: "button", class: "roster-chip", title: member.role, dataset: { id: member.id, state: "idle" }, onclick: () => onSeatClick(member.id) },
          h("span", { "aria-hidden": "true" }, member.emoji),
          h("span", {}, member.short),
        )
      : null;
    if (chip) roster.append(chip);
    seats.set(member.id, { seat, chip, member });
  });

  function setState(id, state) {
    const entry = seats.get(id);
    if (!entry) return;
    entry.seat.dataset.state = state;
    if (entry.chip) entry.chip.dataset.state = state;
    entry.seat.setAttribute("aria-label", `${entry.member.role}: ${STATE_TEXT[state] ?? state}`);
  }

  function setAll(state) {
    for (const id of seats.keys()) setState(id, state);
  }

  function setCenter({ kicker: k = "", title: t = "", sub: s = "", progress = null, tone = "" } = {}) {
    kicker.textContent = k;
    title.textContent = t;
    sub.textContent = s;
    center.dataset.tone = tone;
    bar.hidden = !progress;
    if (progress) fill.style.width = `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`;
  }

  return { setState, setAll, setCenter };
}
