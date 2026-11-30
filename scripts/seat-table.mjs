// The "20 seats" table in the README is generated from the code so the docs cannot drift from it.
// Regenerate it with `npm run docs` after editing src/members.js or src/models.js (a test fails if you forget).

import { MEMBERS } from "../src/members.js";
import { SEAT_MODELS } from "../src/models.js";

const cell = (text) => String(text).replace(/\|/g, "\\|");

export function seatTable() {
  const rows = MEMBERS.map((m, i) => {
    const seat = SEAT_MODELS[m.id];
    return `| ${i + 1} | ${m.emoji} **${m.role}** | ${cell(m.field)} | \`${seat.best}\` | ${cell(seat.why)} |`;
  });
  return ["| # | Seat | Field | Default AI (Best plan) | Why this model |", "| --- | --- | --- | --- | --- |", ...rows].join("\n");
}
